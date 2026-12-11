import { readFile, rename, writeFile } from "node:fs/promises";
import { parseFragment } from "parse5";
import { articlePath, getTranslation } from "../src/lib/catalog.ts";
import type { ReadingLocale } from "../src/lib/locales.ts";
import type { Suggestion } from "../src/lib/suggestion-api.ts";
import { fingerprint, publishedEdition } from "../src/lib/suggestion-edition.ts";
import { database, transaction } from "../src/server/suggestion-db.ts";
import { event } from "../src/server/suggestion-store.ts";
import { validateChanges, uuid } from "../src/server/suggestion-validation.ts";
import { origin } from "../src/server/suggestion-auth.ts";

type Edit = { start: number; end: number; source: string; after: string };
type Rule = { version: 1; articleId: number; locale: ReadingLocale; revision: number;
  input: string; output: string; edits: Edit[]; ids: string[] };

const path = "data/suggestion-rules.json";
const read = async (file: string) => JSON.parse(await readFile(file, "utf8"));
const rules: Rule[] = await read(path);
const [command, ...ids] = process.argv.slice(2);

function escapeText(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function exportRules() {
  if (!ids.length) throw new Error("Pass the accepted proposal IDs for one article and language.");
  const { rows } = await database().query<Suggestion>(`SELECT id, article_id AS "articleId", locale,
    revision AS "sourceRevision", fingerprint, section, changes FROM wiki_suggestions
    WHERE status='accepted' AND id=ANY($1::uuid[]) ORDER BY id`, [ids.map(uuid)]);
  if (rows.length !== ids.length) throw new Error("Expected distinct accepted suggestions");
  const { articleId, locale } = rows[0];
  const edition = await publishedEdition(articleId, locale);
  const translation = getTranslation(articleId, locale);
  if (!edition || !translation?.htmlFile) throw new Error("Translation is not available");
  const input = edition.fingerprint;
  if (rules.some(r => r.ids.some(id => ids.includes(id)) || (r.input === input && r.articleId === articleId && r.locale === locale)))
    throw new Error("An export already exists for this edition. Review the batch before continuing.");
  let html = await readFile("data/article-bodies/" + translation.htmlFile, "utf8");
  const edits: Edit[] = [];
  for (const row of rows) {
    if (row.articleId !== articleId || row.locale !== locale || row.fingerprint !== input ||
        row.sourceRevision !== edition.sourceRevision) throw new Error("Incompatible or outdated suggestion");
    for (const change of validateChanges(edition, row.section, row.changes)) {
      const { end } = edition.blocks.find(b => b.id === change.id)!;
      const source = html.slice(change.id, end);
      if (source.includes("<")) throw new Error("Range contains markup");
      edits.push({ start: change.id, end, source, after: change.after });
    }
  }
  let limit = html.length;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    if (edit.end > limit) throw new Error("Overlapping proposals. Reconcile before publication.");
    const [node] = parseFragment(edit.source).childNodes;
    if (!node || !("value" in node)) throw new Error("Expected a text node");
    const replacement = node.value.replace(node.value.trim(), () => edit.after);
    html = html.slice(0, edit.start) + escapeText(replacement) + html.slice(edit.end);
    limit = edit.start;
  }
  rules.push({ version: 1, articleId, locale, revision: edition.sourceRevision,
    input, output: fingerprint(html), edits, ids: rows.map(row => row.id) });
  await writeFile(path + ".tmp", JSON.stringify(rules, null, 2) + "\n", { flag: "wx" });
  await rename(path + ".tmp", path);
  console.log(`Exported ${articleId}:${locale}. Regenerate, import, review and sign before deployment.`);
}

async function confirm() {
  const rule = rules.find(rule => rule.ids.includes(ids[0]));
  if (!rule || ids.length !== 1) throw new Error("Pass one proposal ID to verify its complete batch.");
  const { articleId, locale, revision, output } = rule;
  const entry = getTranslation(articleId, locale);
  const signatures = await read("data/editorial-signoffs.json");
  const signature = signatures[articleId + ":" + locale];
  if (!entry?.htmlFile || entry.automatic || entry.sourceRevision !== revision)
    throw new Error("Review and sign the current translation first.");
  const html = await readFile("data/article-bodies/" + entry.htmlFile, "utf8");
  const digest = fingerprint(JSON.stringify([articleId, locale, revision, entry.title, entry.description, html]));
  if (signature?.revision !== revision || signature.sha256 !== digest || fingerprint(html) !== output)
    throw new Error("Missing editorial signature or different edition");
  const page = new URL(articlePath(locale, articleId), origin());
  const response = await fetch(page, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !(await response.text()).includes(`<article class="article" data-edition="${output}"`))
    throw new Error("Public edition does not match the approved batch");
  await transaction(async db => {
    for (const id of rule.ids) {
      const result = await db.query(`UPDATE wiki_suggestions SET status='published'
        WHERE id=$1 AND article_id=$2 AND locale=$3 AND revision=$4 AND fingerprint=$5 AND status='accepted'
        RETURNING author_id`, [id, articleId, locale, revision, rule.input]);
      if (!result.rowCount) throw new Error("Batch is not awaiting publication");
      await event(db, "wiki", result.rows[0].author_id, id, "published", page.href + " " + output);
    }
  });
  console.log(`Verified ${page} · ${output}`);
}

try {
  if (command === "export") await exportRules();
  else if (command === "confirm") await confirm();
  else throw new Error("Usage: node scripts/suggestions.ts export ID... | confirm ID");
} finally {
  await database().end();
}
