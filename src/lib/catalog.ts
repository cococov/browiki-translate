import snapshot from "../../data/catalog.json" with { type: "json" };
import terminology from "../../data/terminology.json" with { type: "json" };
import imported from "../../data/translations.json" with { type: "json" };
import { readingLocales, type Locale, type ReadingLocale } from "./locales.ts";
import { references } from "./references.ts";

export type Entry = { id: number; title: string; redirect?: boolean; target?: number };
export type Translation = {
  id: number;
  locale: ReadingLocale;
  sourceRevision: number;
  title: string;
  description: string;
  automatic?: boolean;
} & ({ markdown: string; htmlFile?: never } | { htmlFile: string; markdown?: never });

export const sourceSite = "https://browiki.org";
export const license = "https://creativecommons.org/licenses/by/3.0/";
export const wikiSite = "https://wiki.rolatools.com";
export const entries: readonly Entry[] = snapshot.pages;
const byId = new Map(entries.map(entry => [entry.id, entry]));
const skillTitles: Record<string, Record<ReadingLocale, string>> = terminology.skillTitles;
const translations = new Map((imported as Translation[]).map(article => [`${article.id}:${article.locale}`, article]));

export const getEntry = (id: string | number) => byId.get(Number(id));
export const home = byId.get(snapshot.home)!;
export const sourceUrl = (entry: Entry) => `${sourceSite}/wiki/${encodeURIComponent(entry.title.replaceAll(" ", "_"))}`;
export const historyUrl = (entry: Entry) => `${sourceSite}/index.php?curid=${entry.id}&action=history`;
export const revisionUrl = (revision: number) => `${sourceSite}/index.php?oldid=${revision}`;
export const articlePath = (locale: Locale, id: number) => id === home.id ? `/${locale}` : `/${locale}/wiki/${id}`;
export const getTranslation = (id: number, locale: ReadingLocale) => translations.get(`${id}:${locale}`);
export const getReference = (id: number, locale: ReadingLocale) => references[id]?.[locale];

export function getPublishedArticles(locale: ReadingLocale) {
  return entries.filter(({ id }) => id !== home.id && (getTranslation(id, locale) || getReference(id, locale)));
}

export function getTitle(entry: Entry, locale: Locale) {
  if (locale === "pt") return entry.title;
  const edition = getTranslation(entry.id, locale);
  if (edition && !edition.automatic) return edition.title;
  return getReference(entry.id, locale)?.title ?? skillTitles[entry.id]?.[locale] ?? edition?.title ?? entry.title;
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const aliasTitles = new Map<number, string[]>();
for (const entry of entries) {
  if (!entry.target || entry.target === entry.id) continue;
  const aliases = aliasTitles.get(entry.target) ?? [];
  aliases.push(entry.title);
  aliasTitles.set(entry.target, aliases);
}

export const pageSize = 24;
const indexedEntries = entries.filter(entry => entry.id !== home.id && !entry.target);
const indexes = Object.fromEntries(readingLocales.map(locale => {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const articles = indexedEntries.map(entry => {
    const title = getTitle(entry, locale);
    const key = normalize(title);
    const terms = normalize([entry.title, getTitle(entry, "es"), getTitle(entry, "en"), ...(aliasTitles.get(entry.id) ?? [])].join(" "));
    return { entry, title, key, terms };
  });
  articles.sort((left, right) => collator.compare(left.title, right.title) || left.entry.id - right.entry.id);
  return [locale, articles] as const;
})) as Record<ReadingLocale, { entry: Entry; title: string; key: string; terms: string }[]>;

export function searchCatalog(locale: ReadingLocale, query: string, requestedPage: number) {
  const normalized = normalize(query);
  const tokens = normalized.split(" ").filter(Boolean);
  const matches = tokens.length
    ? indexes[locale].filter(item => tokens.every(token => item.terms.includes(token)))
    : indexes[locale];

  const prioritize = (key: string) => key === normalized ? 0 : key.startsWith(normalized) ? 1 : 2;
  if (tokens.length) matches.sort((left, right) => prioritize(left.key) - prioritize(right.key));

  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageCount, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const start = (page - 1) * pageSize;
  const results = matches.slice(start, start + pageSize);
  return { results, total, pageCount, page, start };
}
