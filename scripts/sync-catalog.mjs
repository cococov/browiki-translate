import { rename, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const api = "https://browiki.org/api.php";
const output = new URL("../data/catalog.json", import.meta.url);
const temporary = new URL("../data/catalog.json.tmp", import.meta.url);

async function request(query) {
  const response = await fetch(`${api}?${new URLSearchParams(query)}`, {
    headers: { "User-Agent": "ROLAToolsWiki/0.1 (+https://rolatools.com; catalog index)" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`MediaWiki HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.info);
  return payload;
}

async function* listed(list, parameters) {
  let continuation = {};
  do {
    const payload = await request({
      action: "query", format: "json", formatversion: "2", maxlag: "5",
      list, ...parameters, ...continuation,
    });
    yield* payload.query?.[list] ?? [];
    continuation = payload.continue;
    await delay(650);
  } while (continuation);
}

const pages = new Map();
for (const filter of ["nonredirects", "redirects"]) {
  for await (const page of listed("allpages", {
    apnamespace: "0", aplimit: "500", apfilterredir: filter,
  })) {
    pages.set(page.pageid, { id: page.pageid, title: page.title, ...(filter === "redirects" && { redirect: true }) });
  }
}

const idsByTitle = new Map([...pages.values()].map(({ id, title }) => [title, id]));
for await (const entry of listed("allredirects", { arnamespace: "0", arlimit: "500", arprop: "ids|title|fragment" })) {
  const page = pages.get(entry.fromid);
  const target = idsByTitle.get(entry.title);
  if (page?.redirect && target) {
    page.target = target;
    if (entry.fragment) page.fragment = entry.fragment;
  }
}

const home = idsByTitle.get("Página principal");
if (!home) throw new Error("Missing Página principal in the catalog.");
const entries = [...pages.values()].sort((left, right) => left.id - right.id);
const payload = { indexedAt: new Date().toISOString(), home, pages: entries };
await writeFile(temporary, JSON.stringify(payload, null, 2) + "\n");
await rename(temporary, output);
console.log(`Indexed ${entries.filter(page => !page.redirect).length} articles and ${entries.filter(page => page.redirect).length} redirects.`);
