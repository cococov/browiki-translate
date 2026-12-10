import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import overrides from "../../data/social-image-overrides.json";
import { articlePath, getEntry, getReference, getTitle, getTranslation, home, wikiSite } from "./catalog";
import { copy, type Locale } from "./locales";

const siteName = "ROLA Tools Wiki";
const locales = { es: "es_LA", en: "en_US", pt: "pt_BR" };
const homeDescription = "Consulte o conteúdo original da bROWiki em português.";
const indexDescriptions = {
  es: "Explora el catálogo de clases, habilidades, misiones y guías de bROWiki.",
  en: "Browse the bROWiki catalog of classes, skills, quests, and guides.",
};

type Manifest = { template: string; cards: Record<string, string[]>; assets: Record<string, string> };
let manifest: Promise<Manifest> | undefined;
function getManifest() {
  return manifest ??= readFile(join(process.cwd(), ".cache/social-images.json"), "utf8").then(JSON.parse);
}

export const socialImageSize = { width: 1200, height: 630 };

export async function getSocialCard(locale: Locale, id: string) {
  let title: string;
  let description: string;
  let path: string;
  let revision: number | undefined;
  const { template, cards, assets } = await getManifest();
  const sources: string[] = [];
  if (id === "home") {
    title = locale === "pt" ? home.title : copy[locale].title;
    description = locale === "pt" ? homeDescription : copy[locale].description;
    path = articlePath(locale, home.id);
  } else if (id === "index" && locale !== "pt") {
    title = copy[locale].index;
    description = indexDescriptions[locale];
    path = `/${locale}/index`;
  } else {
    if (!/^[1-9]\d*$/.test(id)) return;
    const entry = getEntry(id);
    if (!entry || entry.redirect || entry.id === home.id) return;
    const article = locale === "pt" ? undefined : getTranslation(entry.id, locale) ?? getReference(entry.id, locale);
    title = getTitle(entry, locale);
    description = article?.description ?? (locale === "pt" ? homeDescription : copy[locale].unavailable);
    revision = article && "sourceRevision" in article ? article.sourceRevision : undefined;
    path = articlePath(locale, entry.id);
    const override = (overrides as Record<string, string>)[id];
    if (override) sources.push(override);
    const primary = locale === "pt" ? "es" : locale;
    sources.push(...(cards[`${primary}:${id}`] ?? []), ...(cards[`${primary === "es" ? "en" : "es"}:${id}`] ?? []));
  }

  const images = [...new Set(sources)].slice(0, 3);
  const version = createHash("sha256")
    .update(JSON.stringify([template, title, revision, images.map(source => [source, assets[source]])]))
    .digest("hex").slice(0, 16);
  return { title, description, path, images, version };
}

export async function socialMetadata(locale: Locale, id: string): Promise<Metadata> {
  const card = await getSocialCard(locale, id);
  if (!card) return {};
  const { title, description, path, version } = card;
  const url = new URL(path, wikiSite);
  const image = new URL(`/api/og/${locale}/${id}?v=${version}`, wikiSite);
  const images = [{ url: image, alt: `${title} · ${siteName}`, ...socialImageSize, type: "image/png" }];
  return {
    openGraph: { title, description, url, siteName, locale: locales[locale], type: id === "home" || id === "index" ? "website" : "article", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
