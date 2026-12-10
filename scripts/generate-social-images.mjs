import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { entries, getEntry, getReference, getTranslation } from "../src/lib/catalog.ts";
import { readingLocales } from "../src/lib/locales.ts";
import { articleImageSource } from "../src/lib/article-images.ts";
import { getPresentation } from "../src/lib/article-presentation.ts";
import { getInfoboxes } from "../src/lib/article-revisions.ts";
import { selectSocialImages } from "../src/lib/social-image-selection.ts";
import overrides from "../data/social-image-overrides.json" with { type: "json" };

for (const [id, source] of Object.entries(overrides)) {
  if (!/^\d+$/.test(id) || !getEntry(id) || typeof source !== "string" || !articleImageSource(source)) {
    throw new Error(`Invalid social image override for article ${id}`);
  }
}

const cards = {};
for (const entry of entries) {
  if (entry.redirect) continue;
  for (const locale of readingLocales) {
    const translation = getTranslation(entry.id, locale);
    const article = translation ?? getReference(entry.id, locale);
    if (!article) continue;
    const content = article.htmlFile ? await readFile(`data/article-bodies/${article.htmlFile}`, "utf8") : article.markdown;
    const revision = translation?.sourceRevision;
    const images = selectSocialImages(content, entry.title, getInfoboxes(revision), getPresentation(revision)?.rightFigures);
    cards[`${locale}:${entry.id}`] = images;
  }
}

const hash = createHash("sha256");
for (const file of [
  "public/Barlow-ExtraBold.ttf", "public/brand-mark.svg",
  "src/app/api/og/[locale]/[id]/route.tsx", "src/lib/social-cards.ts",
]) hash.update(await readFile(file));
const assets = {};
for (const source of new Set([...Object.values(overrides), ...Object.values(cards).flat()])) {
  if (!source.startsWith("/media/")) continue;
  const bytes = await readFile(`public${source}`).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (bytes) assets[source] = createHash("sha256").update(bytes).digest("hex");
}

await mkdir(".cache", { recursive: true });
const destination = ".cache/social-images.json";
const temporary = `${destination}.${process.pid}.tmp`;
await writeFile(temporary, JSON.stringify({ template: hash.digest("hex"), cards, assets }));
await rename(temporary, destination);
