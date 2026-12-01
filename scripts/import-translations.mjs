import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";

const catalogPath = new URL("../data/catalog.json", import.meta.url);
const storePath = new URL("../data/translations.json", import.meta.url);

const [input] = process.argv.slice(2);
if (!input) throw new Error("Usage: pnpm content:import /path/to/reviewed-translations.json");

const [catalog, imported, saved] = await Promise.all(
  [catalogPath, input, storePath].map(path => readFile(path, "utf8").then(JSON.parse)),
);
if (!Array.isArray(imported) || !imported.length) throw new Error("Expected a non-empty array of translations.");

const allowedPages = new Set(catalog.pages.filter(page => !page.redirect && page.id !== catalog.home).map(page => page.id));
const seen = new Set();
const translations = new Map(saved.map(article => [`${article.id}:${article.locale}`, article]));
const filled = (value) => typeof value === "string" && value.trim().length > 0;

for (const article of imported) {
  if (!article || typeof article !== "object") throw new Error("Each translation must be an object.");
  const { id, locale, sourceRevision, title, description, markdown } = article;
  const key = `${id}:${locale}`;
  if (
    !allowedPages.has(id) ||
    !["es", "en"].includes(locale) ||
    !Number.isSafeInteger(sourceRevision) || sourceRevision < 1 ||
    ![title, description, markdown].every(filled) ||
    seen.has(key)
  ) throw new Error(`Invalid or duplicate translation: ${key}`);
  seen.add(key);
  translations.set(key, { id, locale, sourceRevision, title: title.trim(), description: description.trim(), markdown: markdown.trim() });
}

const merged = [...translations.values()].sort((left, right) => left.id - right.id || left.locale.localeCompare(right.locale));
const temporary = new URL(`./translations.${randomUUID()}.tmp`, storePath);
try {
  await writeFile(temporary, JSON.stringify(merged, null, 2) + "\n", { flag: "wx" });
  await rename(temporary, storePath);
} finally {
  await rm(temporary, { force: true });
}
console.log(`Imported ${seen.size} editions, ${merged.length} total.`);
