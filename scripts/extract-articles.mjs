import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const [directory, ...selectedIds] = process.argv.slice(2);
if (!directory) throw new Error("Usage: pnpm content:extract /path/to/export [page IDs]");
const snapshot = JSON.parse(await readFile(new URL("../data/catalog.json", import.meta.url), "utf8"));
const selected = new Set(selectedIds.map(Number));
const pages = snapshot.pages.filter(page => page.id !== snapshot.home && !page.redirect && (!selected.size || selected.has(page.id)));
if (selected.size && pages.length !== selected.size) throw new Error("Some requested IDs are missing or redirect to another page.");
await mkdir(directory, { recursive: true });
let nextRequest = 0;

async function extract(page) {
  const output = join(directory, `${page.id}.json`);
  try {
    const saved = JSON.parse(await readFile(output, "utf8"));
    if (saved.id === page.id && saved.title === page.title && saved.html && saved.sourceRevision) return;
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }

  const query = new URLSearchParams({
    action: "parse", pageid: String(page.id), prop: "text|revid", format: "json", formatversion: "2", maxlag: "5",
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const start = Math.max(nextRequest, Date.now());
    nextRequest = start + 300;
    await delay(start - Date.now());
    try {
      const response = await fetch(`https://browiki.org/api.php?${query}`, {
        headers: { "User-Agent": "ROLAToolsWiki/0.1 (+https://rolatools.com; authorized translation export)" },
        signal: AbortSignal.timeout(30_000),
      });
      const retryAfter = response.headers.get("retry-after");
      if (retryAfter) {
        const seconds = Number(retryAfter);
        const until = Number.isFinite(seconds) ? Date.now() + seconds * 1_000 : Date.parse(retryAfter);
        if (Number.isFinite(until)) nextRequest = Math.max(nextRequest, until);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { parse, error } = await response.json();
      if (error) throw new Error(`${error.code}: ${error.info}`);
      if (parse?.pageid !== page.id || !parse.text || !Number.isSafeInteger(parse.revid)) throw new Error("Missing or mismatched article");
      const data = { id: page.id, title: parse.title, sourceRevision: parse.revid, html: parse.text };
      await writeFile(output + ".tmp", JSON.stringify(data) + "\n");
      await rename(output + ".tmp", output);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await delay(1_000 * (attempt + 1));
    }
  }
}

let cursor = 0;
let completed = 0;
const failures = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < pages.length) {
    const page = pages[cursor++];
    try {
      await extract(page);
      if (++completed % 100 === 0) console.log(`${completed} / ${pages.length} articles exported`);
    } catch (error) {
      failures.push(page.id);
      console.error(`${page.id}: ${error.message}`);
    }
  }
}));
console.log(`${completed} / ${pages.length} articles exported`);
if (failures.length) {
  console.error("Failed article IDs:", failures.join(" "));
  process.exitCode = 1;
}
