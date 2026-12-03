import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { articleSegment, entries, getEntry, getEntryBySegment } from "../src/lib/catalog.ts";

const [mode, file] = process.argv.slice(2);
if (!["snapshot", "check", "update"].includes(mode) || !file) {
  throw new Error("Usage: node scripts/article-paths.mjs snapshot|check|update /path/to/prior-routes.json");
}

if (mode === "snapshot") {
  const paths = Object.fromEntries(entries.map(({ id }) => [articleSegment(id), id]));
  await writeFile(file, JSON.stringify(paths, null, 2) + "\n", { flag: "wx" });
  console.log(`Saved ${entries.length} article routes.`);
} else {
  const previous = JSON.parse(await readFile(file, "utf8"));
  if (!previous || typeof previous !== "object" || Array.isArray(previous) || !Object.keys(previous).length) {
    throw new Error("Expected a non-empty object mapping previous article segments to page IDs.");
  }
  const missing = Object.entries(previous).filter(([segment, id]) => {
    if (!Number.isSafeInteger(id) || !getEntry(id) || !segment || /[/#?]/.test(segment)) {
      throw new Error(`Invalid published route: ${segment} (page ${id})`);
    }
    return getEntryBySegment(segment)?.id !== id;
  });
  if (!missing.length) {
    console.log(`Verified ${Object.keys(previous).length} previous article routes.`);
  } else if (mode === "check") {
    throw new Error(`${missing.length} routes lost their original page: ${missing.map(([path]) => path).join(", ")}`);
  } else {
    const target = new URL("../data/previous-article-paths.json", import.meta.url);
    const aliases = JSON.parse(await readFile(target, "utf8"));
    for (const [segment, id] of missing) {
      if (Object.hasOwn(aliases, segment) && aliases[segment] !== id) throw new Error(`Conflicting historical route: ${segment}`);
      aliases[segment] = id;
    }
    const temporary = new URL(`./previous-article-paths.${randomUUID()}.tmp`, target);
    await writeFile(temporary, JSON.stringify(aliases, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, target);
    const check = spawnSync(process.execPath, [process.argv[1], "check", file], { stdio: "inherit" });
    if (check.error) throw check.error;
    process.exitCode = check.status ?? 1;
  }
}
