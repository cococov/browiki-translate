import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const readJson = name => readFile(new URL(`../data/${name}`, import.meta.url), "utf8").then(JSON.parse);
const output = new URL("../data/revisions.json", import.meta.url);
const editions = await readJson("translations.json");
const known = new Map(editions.map(({ id, sourceRevision }) => [sourceRevision, id]));
const currentIds = [...new Set(known.values())];
const previous = await readJson("revisions.json").catch(error => {
  if (error.code !== "ENOENT") throw error;
  return { timestamps: {} };
});
const timestamps = Object.fromEntries([...known.keys()]
  .filter(id => previous.timestamps[id])
  .map(id => [id, previous.timestamps[id]]));
const latest = new Map();

async function* getRevisions(parameter, ids) {
  for (let offset = 0; offset < ids.length; offset += 50) {
    const query = new URLSearchParams({
      action: "query", prop: "revisions", rvprop: "ids|timestamp", format: "json",
      formatversion: "2", maxlag: "5", [parameter]: ids.slice(offset, offset + 50).join("|"),
    });
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(`https://browiki.org/api.php?${query}`, {
          headers: { "User-Agent": "ROLAToolsWiki/0.1 (+https://rolatools.com; revision metadata)" },
          signal: AbortSignal.timeout(25_000),
        });
        if (!response.ok) throw new Error(`MediaWiki HTTP ${response.status}`);
        const payload = await response.json();
        if (payload.error) throw new Error(payload.error.info);
        yield* payload.query?.pages ?? [];
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await delay(1500 * (attempt + 1));
      }
    }
    await delay(350);
  }
}

for await (const page of getRevisions("pageids", currentIds)) {
  const revision = page.revisions?.[0];
  if (!revision?.timestamp) continue;
  latest.set(page.pageid, revision);
  if (known.get(revision.revid) === page.pageid) timestamps[revision.revid] = revision.timestamp;
}

for await (const page of getRevisions("revids", [...known.keys()].filter(id => !timestamps[id]))) {
  for (const revision of page.revisions ?? []) {
    if (known.get(revision.revid) === page.pageid && revision.timestamp) timestamps[revision.revid] = revision.timestamp;
  }
}

const newer = {};
for (const [revision, pageId] of known) {
  const remote = latest.get(pageId);
  if (timestamps[revision] && remote?.timestamp > timestamps[revision]) {
    newer[pageId] = { id: remote.revid, timestamp: remote.timestamp };
  }
}
const temporary = new URL(`./revisions.${randomUUID()}.tmp`, output);
const checkedAt = new Date().toISOString();
try {
  await writeFile(temporary, JSON.stringify({ checkedAt, timestamps, newer }, null, 2) + "\n", { flag: "wx" });
  await rename(temporary, output);
} finally {
  await rm(temporary, { force: true });
}
console.log(`${Object.keys(timestamps).length}/${known.size} published revisions dated; ${Object.keys(newer).length} pages with newer source revisions; ${latest.size}/${currentIds.length} pages checked.`);
