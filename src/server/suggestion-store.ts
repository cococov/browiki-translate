import type { PoolClient } from "pg";
import { articlePath, getEntry, getTitle, revisionUrl } from "../lib/catalog.ts";
import type { Edition, Submission, Suggestion, User } from "../lib/suggestion-api.ts";
import { publishedEdition } from "../lib/suggestion-edition.ts";
import { blocked, Failure } from "./suggestion-db.ts";
import { check, field, uuid, validate } from "./suggestion-validation.ts";
import rules from "../../data/suggestion-rules.json" with { type: "json" };

export async function event(db: PoolClient, actor: string, author: string, id: string | null,
  action: string, reason = "", note = "", until: string | null = null) {
  await db.query(`INSERT INTO wiki_events(actor_id, author_id, proposal_id, action, reason, note, until_date)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [actor, author, id, action, reason, note, until]);
}

// The caller holds the account lock. Compare normalized changes as well as the
// request UUID, so double-clicks from two tabs cannot create two open proposals.
export async function submit(db: PoolClient, user: User, input: Submission) {
  const { changes, summary, label, requestId } = await validate(input);
  const { articleId, locale, sourceRevision, fingerprint, section } = input;
  const { rows: [existing] } = await db.query(`SELECT id, request_id=$2 AND changes=$5 AND fingerprint=$6
      AND article_id=$3 AND locale=$4 AND summary=$7 AS same FROM wiki_suggestions
    WHERE author_id=$1 AND (request_id=$2 OR (article_id=$3 AND locale=$4 AND changes=$5
      AND fingerprint=$6 AND status IN ('pending','accepted')))`,
    [user.id, requestId, articleId, locale, JSON.stringify(changes), fingerprint, summary]);
  if (existing) {
    if (!existing.same) throw new Failure(409, "duplicate");
    return { id: existing.id };
  }
  const { rows: [row] } = await db.query(`INSERT INTO wiki_suggestions
    (author_id,request_id,article_id,locale,revision,fingerprint,section,label,changes,summary)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [user.id, requestId, articleId, locale, sourceRevision, fingerprint, section, label, JSON.stringify(changes), summary]);
  await event(db, user.id, user.id, row.id, "submitted");
  return row;
}

const columns = `s.id, s.request_id AS "requestId", s.author_id AS "authorId", s.article_id AS "articleId",
  s.locale, s.revision AS "sourceRevision", s.fingerprint, s.section, s.label AS "sectionLabel",
  s.changes, s.summary, s.status, s.reason, s.created_at AS "createdAt"`;

type Rule = { ids: string[]; output: string };
async function refresh(db: PoolClient, row: Suggestion, edition: Edition | null) {
  if (!["accepted", "pending"].includes(row.status)) return;
  if (edition?.fingerprint === row.fingerprint && edition.sourceRevision === row.sourceRevision) return;
  // During rollout an exported correction may already be live but has not
  // been verified from the public URL by the publication command yet.
  if (row.status === "accepted" && (rules as Rule[]).some(rule =>
    rule.ids.includes(row.id) && rule.output === edition?.fingerprint && row.sourceRevision === edition.sourceRevision)) return;
  const update = await db.query(`UPDATE wiki_suggestions SET status='outdated'
    WHERE id=$1 AND status IN ('pending','accepted')`, [row.id]);
  if (update.rowCount) await event(db, "wiki", row.authorId, row.id, "outdated");
  row.status = "outdated";
}

export async function decide(db: PoolClient, user: User, input: Record<string, unknown>) {
  const { status } = input;
  check(status === "accepted" || status === "rejected");
  const reason = field(input.reason ?? "", 1000, status === "rejected");
  const note = field(input.note ?? "");
  const { rows: [row] } = await db.query<Suggestion>(
    `SELECT ${columns} FROM wiki_suggestions s WHERE id=$1 FOR UPDATE`, [uuid(input.id)]);
  if (!row) throw new Failure(404, "invalid");
  if (row.authorId === user.id) throw new Failure(403, "forbidden");
  if (row.status !== "pending") throw new Failure(409, "conflict");
  const edition = await publishedEdition(row.articleId, row.locale);
  await refresh(db, row, edition);
  // Commit the outdated transition even when refusing the decision.
  if (row.status !== "pending") return null;
  await db.query("UPDATE wiki_suggestions SET status=$2,reason=$3 WHERE id=$1", [row.id, status, reason]);
  await event(db, user.id, row.authorId, row.id, status, reason, note);
  return { id: row.id };
}

export async function sanction(db: PoolClient, user: User, input: Record<string, unknown>) {
  const { authorId, until } = input;
  check(typeof authorId === "string" && authorId !== user.id);
  const reason = field(input.reason, 1000, true);
  const note = field(input.note ?? "");
  const id = input.proposalId == null ? null : uuid(input.proposalId);
  if (id) check((await db.query("SELECT 1 FROM wiki_suggestions WHERE id=$1 AND author_id=$2", [id, authorId])).rowCount);
  check(until === null || until === "infinity" ||
    (typeof until === "string" && Date.parse(until) > Date.now() && new Date(until).toISOString() === until));
  const result = await db.query("UPDATE wiki_accounts SET blocked_until=$2 WHERE id=$1", [authorId, until]);
  check(result.rowCount);
  await event(db, user.id, authorId, id, until === null ? "unblocked" : until === "infinity" ? "banned" : "suspended",
    reason, note, until);
  return { authorId };
}

export async function list(db: PoolClient, user: User, action: string, params: URLSearchParams) {
  const history = action === "history";
  const author = action === "mine" ? user.id : params.get("authorId") || null;
  if (history) check(author);
  const article = action === "queue" ? params.get("articleId") || null : null;
  const locale = action === "queue" ? params.get("locale") || null : null;
  const status = action === "queue" ? params.get("status") || "pending" : "all";
  check(!article || /^[1-9]\d{0,8}$/.test(article));
  check(!locale || ["es", "en"].includes(locale));
  const { rows } = await db.query<Suggestion>(`SELECT ${columns}, a.name AS "authorName", ${blocked}
    FROM wiki_suggestions s JOIN wiki_accounts a ON s.author_id=a.id
    WHERE ($1::text IS NULL OR s.author_id=$1) AND ($2::int IS NULL OR s.article_id=$2)
      AND ($3::text IS NULL OR s.locale=$3) AND (s.status=$4 OR $4='all'
        OR ($4='outdated' AND s.status IN ('pending','accepted')))
    ORDER BY s.created_at DESC`, [author, article, locale, status]);
  const items: Suggestion[] = [];
  let lastEdition: Edition | null = null;
  for (const row of rows) {
    if (lastEdition?.articleId !== row.articleId || lastEdition.locale !== row.locale)
      lastEdition = await publishedEdition(row.articleId, row.locale);
    const edition = lastEdition;
    await refresh(db, row, edition);
    if (status !== "all" && status !== row.status) continue;
    const entry = getEntry(row.articleId);
    const changed = new Set(row.changes.map(change => change.id));
    const blocks = edition?.blocks.filter(block => block.section === row.section) ?? [];
    const context = blocks.filter((_, i) => blocks.slice(Math.max(0, i - 2), i + 3).some(b => changed.has(b.id)));
    items.push({ ...row, context, title: entry ? getTitle(entry, row.locale) : row.sectionLabel,
      articlePath: articlePath(row.locale, row.articleId), referenceUrl: revisionUrl(row.sourceRevision) });
  }
  if (!history) return { items };
  if (author === user.id) return { items, events: [] };
  const { rows: events } = await db.query(`SELECT actor_id AS "actorId", author_id AS "authorId",
    proposal_id AS "proposalId", action, reason, note, until_date::text AS "until", created_at AS "createdAt"
    FROM wiki_events WHERE author_id=$1 ORDER BY created_at DESC`, [author]);
  return { items, events };
}
