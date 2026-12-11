import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { fingerprint, publishedEdition } from "../src/lib/suggestion-edition.ts";
import { database } from "../src/server/suggestion-db.ts";
import { handle } from "../src/server/suggestion-handler.ts";
import { validate, validateChanges } from "../src/server/suggestion-validation.ts";
import { verifyToken } from "../src/server/suggestion-auth.ts";

const origin = "https://wiki.rolatools.com";
const edition = (await publishedEdition(10050, "es"))!;
const [first] = edition.blocks;
const change = { id: first.id, before: first.text, after: "Booster de prueba" };
const proposal = {
  articleId: edition.articleId, locale: edition.locale, section: first.section,
  sourceRevision: edition.sourceRevision, fingerprint: edition.fingerprint, summary: "Prueba",
  changes: [change], requestId: randomUUID(),
};

function call(path: string, session = "", body?: object, extra: Record<string,string> = {}) {
  return handle(new Request(origin + "/api/suggestions/" + path, {
    headers: { origin, cookie: `__Host-wiki-csrf=test; __Host-wiki-session=${session}`,
      "x-csrf-token": "test", "content-type": "application/json", ...extra },
    ...(body && { method: "POST", body: JSON.stringify(body) }),
  }), path.split("?")[0]);
}

test("published text, section, edition, unique blocks and size are checked server-side", async () => {
  assert.deepEqual((await validate(proposal)).changes, [change]);
  for (const invalid of [[change, change], [{ ...change, id: -99 }], [{ ...change, before: "wrong" }],
    [{ ...change, after: "" }], [{ ...change, after: "x".repeat(4001) }], [null], []])
    assert.throws(() => validateChanges(edition, first.section, invalid), /invalid/);
  assert.throws(() => validateChanges(edition, -999, [change]), /invalid/);
  await assert.rejects(validate({ ...proposal, fingerprint: "old" }), /conflict/);
  await assert.rejects(validate({ ...proposal, sourceRevision: 1 }), /conflict/);
  assert.equal(await publishedEdition(10050, "pt"), null);
  assert.equal(await publishedEdition(-1, "es"), null);
});

test("direct and cross-origin requests never grant access", async () => {
  for (const path of ["queue", "mine", "history"]) assert.equal((await call(path)).status, 401);
  const cases: Record<string, string>[] = [{ origin: "https://example.org" }, { "x-csrf-token": "no" }, { "sec-fetch-site": "cross-site" }];
  for (const extra of cases)
    assert.equal((await call("submit", "", proposal, extra)).status, 403);
  assert.equal((await call("callback?state=missing")).status, 403);
  const res = await call("session");
  assert.match(res.headers.get("set-cookie")!, /HttpOnly; Secure; SameSite=Lax/);
  assert.match(res.headers.get("cache-control")!, /no-store/);
});

test("Turnstile rejects missing, expired, wrong hostname/action and network failures", async t => {
  process.env.TURNSTILE_SECRET_KEY = "example";
  process.env.WIKI_ORIGIN = origin;
  let data: object | null = null;
  t.mock.method(globalThis, "fetch", async () => {
    if (!data) throw new Error();
    return Response.json(data);
  });
  await assert.rejects(verifyToken("", "login"), /challenge/);
  for (data of [null, { success: false }, { success: true, hostname: "example.org", action: "login" },
    { success: true, hostname: "wiki.rolatools.com", action: "submit" }])
    await assert.rejects(verifyToken("token", "login"), /challenge/);
});

// Create and remove only a disposable schema. Never fall back to the production URL.
const url = process.env.WIKI_TEST_DATABASE_URL;
test("PostgreSQL • OAuth, isolation, simultaneous writes, sanctions, conflicts and audit", { skip: !url }, async t => {
  const admin = new Pool({ connectionString: url });
  const schema = "test_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE SCHEMA " + schema);
  const conn = new URL(url!);
  conn.searchParams.set("options", "-c search_path=" + schema);
  process.env.WIKI_DATABASE_URL = conn.href;
  t.after(async () => {
    await database().end();
    await admin.query("DROP SCHEMA " + schema + " CASCADE");
    await admin.end();
  });
  const sql = await readFile("database/suggestions.sql", "utf8");
  const db = database();
  await db.query(sql);
  await db.query(sql);
  Object.assign(process.env, { DISCORD_CLIENT_ID: "client", DISCORD_CLIENT_SECRET: "secret",
    WIKI_ADMIN_IDS: "3", WIKI_REVIEWER_IDS: "2,4", WIKI_IP_PER_MINUTE: "100", WIKI_SUBMISSIONS_PER_HOUR: "100",
    TURNSTILE_SECRET_KEY: "example", WIKI_ORIGIN: origin });
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url.endsWith("siteverify")) return Response.json({ success: true, hostname: "wiki.rolatools.com",
      action: (options.body as URLSearchParams).get("response")!.split(":")[0] });
    if (url.endsWith("/token")) return Response.json({ access_token: "test" });
    if (url.endsWith("/users/@me")) return Response.json({ id: "1", username: "reader" });
    throw new Error();
  });
  const login = { token: "login:1", returnTo: "/es/wiki/booster#resume-edit" };
  assert.equal((await call("login", "", { ...login, token: "login:0", returnTo: "//example.org" })).status, 400);
  const response = await call("login", "", login);
  assert.equal(response.status, 200);
  const state = new URL((await response.json()).url).searchParams.get("state")!;
  const callback = () => call("callback?code=abc&state=" + state, "", undefined, { cookie: "__Host-wiki-state=" + state });
  const signed = await callback();
  assert.equal(signed.headers.get("location"), origin + login.returnTo);
  const reader = signed.headers.get("set-cookie")!.match(/__Host-wiki-session=([0-9a-f]+)/)![1];
  assert.equal((await callback()).status, 403);
  assert.equal((await call("login", "", login)).status, 403);
  for (const id of ["2", "3", "4"]) {
    await db.query("INSERT INTO wiki_accounts(id,name) VALUES ($1,$1)", [id]);
    await db.query("INSERT INTO wiki_sessions VALUES ($1,$2,now()+interval '1 hour')", [fingerprint(id), id]);
  }
  assert.equal((await call("queue", reader)).status, 403);
  assert.equal((await call("history?authorId=2", reader)).status, 403);
  assert.equal((await call("submit", "", proposal)).status, 401);
  assert.equal((await call("submit", reader, { x: "a".repeat(66000) })).status, 413);
  const send = (who = reader, requestId = proposal.requestId, after = change.after) =>
    call("submit", who, { ...proposal, requestId, changes: [{ ...change, after }], token: "submit:" + randomUUID() });
  const [one, two] = await Promise.all([send(), send()]);
  assert.equal(one.status, 200);
  const { id } = await one.json();
  assert.equal((await two.json()).id, id);
  assert.equal((await send(reader, randomUUID())).status, 409);
  assert.equal((await (await call("mine", "2")).json()).items.length, 0);
  const reject = { id, status: "rejected", note: "private", reason: "public" };
  assert.equal((await call("decision", "2", { ...reject, reason: "" })).status, 400);
  assert.equal((await call("decision", "2", reject)).status, 200);
  const mine = await (await call("mine", reader)).json();
  assert.equal(mine.items[0].reason, "public");
  assert.ok(!JSON.stringify(mine).includes("private"));
  assert.ok(JSON.stringify(await (await call("history?authorId=1", "2")).json()).includes("private"));
  process.env.WIKI_REVIEWER_IDS = "1,2,4";
  assert.ok(!JSON.stringify(await (await call("history?authorId=1", reader)).json()).includes("private"));
  process.env.WIKI_REVIEWER_IDS = "2,4";
  const next = (await (await send(reader, randomUUID())).json()).id;
  const accept = { id: next, status: "accepted" };
  const decisions = await Promise.all([call("decision", "2", accept), call("decision", "4", accept)]);
  assert.deepEqual(decisions.map(r => r.status).sort(), [200, 409]);
  assert.equal((await db.query("SELECT * FROM wiki_events WHERE action='accepted'")).rowCount, 1);
  const own = (await (await send("2")).json()).id;
  assert.equal((await call("decision", "2", { id: own, status: "accepted" })).status, 403);
  const sanction = { authorId: "2", reason: "test", until: "infinity", proposalId: own };
  assert.equal((await call("sanction", "4", sanction)).status, 403);
  assert.equal((await call("sanction", "3", sanction)).status, 200);
  assert.equal((await call("queue", "2")).status, 403);
  assert.equal((await send("2")).status, 403);
  assert.equal((await (await call("queue?authorId=2&locale=es&articleId=10050", "4")).json()).items[0].blockedUntil, "infinity");
  assert.equal((await call("sanction", "3", { ...sanction, until: null })).status, 200);
  assert.equal((await call("queue", "2")).status, 200);
  assert.equal((await call("sanction", "3", { ...sanction, until: new Date(Date.now()+60000).toISOString() })).status, 200);
  assert.equal((await call("queue", "2")).status, 403);
  await db.query("UPDATE wiki_accounts SET blocked_until=now()-interval '1 second' WHERE id='2'");
  assert.equal((await call("queue", "2")).status, 200);
  await db.query("UPDATE wiki_suggestions SET fingerprint='old' WHERE id=$1", [own]);
  assert.equal((await call("decision", "4", { ...accept, id: own })).status, 409);
  assert.equal((await (await call("mine", "2")).json()).items[0].status, "outdated");
  assert.equal((await publishedEdition(10050, "es"))!.fingerprint, proposal.fingerprint);
  process.env.WIKI_SUBMISSIONS_PER_HOUR = "1";
  const limited = await send();
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await call("logout", reader, {})).status, 200);
  assert.equal((await call("mine", reader)).status, 401);
  process.env.WIKI_IP_PER_MINUTE = "1";
  assert.equal((await call("login", "", login)).status, 429);
});
