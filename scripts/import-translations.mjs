import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const catalogPath = new URL("../data/catalog.json", import.meta.url);
const storePath = new URL("../data/translations.json", import.meta.url);
const bodiesDir = new URL("../data/article-bodies/", import.meta.url);
const [input, ...pageIds] = process.argv.slice(2);
if (!input) throw new Error("Usage: pnpm content:import /path/to/editions.json-or-directory [page IDs]");
const selected = new Set(pageIds.map(Number));
const readJson = path => readFile(path, "utf8").then(JSON.parse);
const locales = ["es", "en"];

async function readEditions() {
  if (!(await stat(input)).isDirectory()) return readJson(input);
  const files = [];
  for (const locale of locales) {
    const directory = join(input, locale);
    let contents;
    try {
      contents = await readdir(directory);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const file of contents) {
      const page = /^([1-9]\d*)\.json$/.exec(file);
      if (page && (!selected.size || selected.has(Number(page[1])))) files.push(join(directory, file));
    }
  }
  const editions = [];
  for (const file of files) editions.push(await readJson(file));
  return editions;
}

const [catalog, imported, saved] = await Promise.all([readJson(catalogPath), readEditions(), readJson(storePath)]);
if (!Array.isArray(imported) || !imported.length) throw new Error("Expected a non-empty array of translations.");
const allowedPages = new Set(catalog.pages.filter(page => !page.redirect && page.id !== catalog.home).map(page => page.id));
const seen = new Set();
const translations = new Map(saved.map(article => [`${article.id}:${article.locale}`, article]));
const publishedRevisions = new Map();
for (const { id, sourceRevision } of saved) {
  if (sourceRevision > (publishedRevisions.get(id) ?? 0)) publishedRevisions.set(id, sourceRevision);
}
const importedAt = new Date().toISOString();
const pendingBodies = new Map();
const filled = value => typeof value === "string" && value.trim().length > 0;
let written = 0;

for (const article of imported) {
  if (!article || typeof article !== "object") throw new Error("Each translation must be an object.");
  const { id, locale, sourceRevision, title, description, markdown, html, automatic } = article;
  if (selected.size && !selected.has(id)) continue;
  const key = `${id}:${locale}`;
  const isHtml = filled(html);
  if (
    !allowedPages.has(id) || !locales.includes(locale) ||
    !Number.isSafeInteger(sourceRevision) || sourceRevision < 1 ||
    !filled(title) || typeof description !== "string" ||
    isHtml === filled(markdown) || (!isHtml && !filled(description)) ||
    seen.has(key)
  ) throw new Error(`Invalid or duplicate translation: ${key}`);
  seen.add(key);

  const previous = translations.get(key);
  if (previous?.sourceRevision > sourceRevision || (automatic && previous && !previous.automatic)) continue;

  const sourceImportedAt = sourceRevision > (publishedRevisions.get(id) ?? 0) ? importedAt : previous?.sourceImportedAt;
  const common = {
    id, locale, sourceRevision, title: title.trim(), description: description.trim(),
    ...(automatic === true && { automatic: true }),
    ...(sourceImportedAt && { sourceImportedAt }),
  };
  let edition;
  if (isHtml) {
    const content = html.trim() + "\n";
    const digest = createHash("sha256").update(content).digest("hex").slice(0, 20);
    const htmlFile = `${locale}/${id}-${digest}.html`;
    pendingBodies.set(htmlFile, content);
    edition = { ...common, htmlFile };
  } else {
    edition = { ...common, markdown: markdown.trim() };
  }
  const unchanged = previous && Boolean(previous.automatic) === Boolean(edition.automatic)
    && ["sourceRevision", "title", "description", "htmlFile", "markdown"].every(field => previous[field] === edition[field]);
  const localModifiedAt = unchanged ? previous.localModifiedAt : importedAt;
  translations.set(key, { ...(localModifiedAt && { localModifiedAt }), ...edition });
  written++;
}

for (const locale of locales) await mkdir(new URL(`${locale}/`, bodiesDir), { recursive: true });
for (const [file, body] of pendingBodies) {
  try {
    await writeFile(new URL(file, bodiesDir), body, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

const merged = [...translations.values()].sort((left, right) => left.id - right.id || left.locale.localeCompare(right.locale));
const temporary = new URL(`./translations.${randomUUID()}.tmp`, storePath);
try {
  await writeFile(temporary, JSON.stringify(merged, null, 2) + "\n", { flag: "wx" });
  await rename(temporary, storePath);
} finally {
  await rm(temporary, { force: true });
}
console.log(`Imported ${written} editions, ${merged.length} total.`);
