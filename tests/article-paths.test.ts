import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("renaming a page keeps its old URL even if another page takes the same title", t => {
  const root = mkdtempSync(join(tmpdir(), "wiki-routes-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of ["src/lib", "scripts", "data"]) mkdirSync(join(root, directory), { recursive: true });
  for (const path of ["package.json", "scripts/article-paths.mjs", "src/lib/catalog.ts", "src/lib/heading-slug.ts",
    "src/lib/locales.ts", "src/lib/references.ts", "data/catalog.json", "data/terminology.json",
    "data/search-game-names.json", "data/translations.json", "data/previous-article-paths.json"]) {
    cpSync(new URL(`../${path}`, import.meta.url), join(root, path));
  }
  const run = (mode: string) => execFileSync(process.execPath, ["scripts/article-paths.mjs", mode, "routes.json"], { cwd: root });
  run("snapshot");
  const before = JSON.parse(readFileSync(join(root, "routes.json"), "utf8")) as Record<string, number>;
  const old = Object.keys(before).find(path => before[path] === 2320)!;
  const translations = join(root, "data/translations.json");
  const editions = JSON.parse(readFileSync(translations, "utf8"));
  const former = editions.find((entry: { id: number; locale: string }) => entry.id === 2320 && entry.locale === "en");
  const other = editions.find((entry: { id: number; locale: string }) => entry.id === 2323 && entry.locale === "en");
  other.title = former.title;
  other.automatic = false;
  former.title = "Updated Archer Guide for the Route Test";
  former.automatic = false;
  writeFileSync(translations, JSON.stringify(editions));
  assert.notEqual(spawnSync(process.execPath, ["scripts/article-paths.mjs", "check", "routes.json"], { cwd: root }).status, 0);
  run("update");
  run("check");
  assert.equal(JSON.parse(readFileSync(join(root, "data/previous-article-paths.json"), "utf8"))[old], 2320);
});
