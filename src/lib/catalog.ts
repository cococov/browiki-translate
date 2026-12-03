import previousPaths from "../../data/previous-article-paths.json" with { type: "json" };
import snapshot from "../../data/catalog.json" with { type: "json" };
import terminology from "../../data/terminology.json" with { type: "json" };
import imported from "../../data/translations.json" with { type: "json" };
import gameNames from "../../data/search-game-names.json" with { type: "json" };
import { headingSlug } from "./heading-slug.ts";
import { readingLocales, type EditionKind, type Locale, type ReadingLocale } from "./locales.ts";
import { references } from "./references.ts";

export type Entry = { id: number; title: string; redirect?: boolean; target?: number; fragment?: string };
export type Translation = {
  id: number;
  locale: ReadingLocale;
  sourceRevision: number;
  sourceImportedAt?: string;
  localModifiedAt?: string;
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
const editions = imported as Translation[];
const pageNames: Record<string, string[]> = gameNames.pages;
const selectedTitles: Record<string, number[]> = gameNames.titles;
const translations = new Map(editions.map(article => [`${article.id}:${article.locale}`, article]));
export const latestLocalModification = editions.reduce<string | undefined>((latest, { localModifiedAt }) =>
  localModifiedAt && (!latest || localModifiedAt > latest) ? localModifiedAt : latest, undefined);
// The original bROWiki editions were published in commit 9ac5cb45.
const initialSourceImport = "2026-12-01T04:49:03.000Z";
export const lastSourceImport = editions.reduce(
  (latest, edition) => edition.sourceImportedAt && edition.sourceImportedAt > latest ? edition.sourceImportedAt : latest,
  initialSourceImport,
);
// bROWiki still redirects to these older section names.
const sectionCorrections: Record<string, [number, string]> = {
  "72/equipamentos-sombrios": [72, "Equipamentos"],
  "74/ferimento-critico": [6892, "Ferimento_Crítico"],
  "96/terceira-edicao": [96, "Guerra_do_Emperium:_Terceira_Edição"],
  "8168/manufatura": [8168, "Lista_de_Combinadores"],
  "10275/stamina": [10275, "Estâmina"],
};

export const getEntry = (id: string | number) => byId.get(Number(id));
export const home = byId.get(snapshot.home)!;
export const sourceUrl = (entry: Entry) => `${sourceSite}/wiki/${encodeURIComponent(entry.title.replaceAll(" ", "_"))}`;
export const historyUrl = (entry: Entry) => `${sourceSite}/index.php?curid=${entry.id}&action=history`;
export const revisionUrl = (revision: number) => `${sourceSite}/index.php?oldid=${revision}`;
export const articlePath = (locale: Locale, id: number) =>
  id === home.id ? `/${locale}` : `/${locale}/wiki/${encodeURIComponent(articleSegment(id))}`;
export function getDestination(entry: Entry, fragment = "") {
  const visited = new Set<number>();
  while (entry.target && !visited.has(entry.id)) {
    visited.add(entry.id);
    const target = getEntry(entry.target);
    if (!target || visited.has(target.id)) break;
    fragment ||= entry.fragment ?? "";
    entry = target;
  }
  const corrected = fragment && sectionCorrections[`${entry.id}/${headingSlug(fragment)}`];
  return corrected ? { entry: getEntry(corrected[0]) ?? entry, fragment: corrected[1] } : { entry, fragment };
}

export function entryPath(locale: Locale, entry: Entry, fragment = "") {
  const destination = getDestination(entry, fragment);
  if (destination.entry.redirect) return locale === "pt" ? articlePath(locale, entry.id) : sourceUrl(entry);
  const hash = destination.fragment ? `#${encodeURIComponent(destination.fragment.replaceAll(" ", "_"))}` : "";
  return articlePath(locale, destination.entry.id) + hash;
}

export const getTranslation = (id: number, locale: ReadingLocale) => translations.get(`${id}:${locale}`);
export function getLocalModification(id: number, locale: Locale) {
  if (locale !== "pt") return getTranslation(id, locale)?.localModifiedAt;
  const spanish = getTranslation(id, "es")?.localModifiedAt;
  const english = getTranslation(id, "en")?.localModifiedAt;
  return spanish && english ? (spanish > english ? spanish : english) : (spanish ?? english);
}
export const getReference = (id: number, locale: ReadingLocale) => references[id]?.[locale];

export function editionKind(translation: Pick<Translation, "automatic"> | undefined, hasReference: boolean): EditionKind {
  if (translation) return translation.automatic ? "automaticTranslation" : "reviewedTranslation";
  return hasReference ? "summary" : "sourceOnly";
}

export function getPublishedArticles(locale: ReadingLocale) {
  return entries.filter(({ id }) => id !== home.id && (getTranslation(id, locale) || getReference(id, locale)));
}

export function articleLanguages(id: number): Record<string, string> | undefined {
  if (id !== home.id && !readingLocales.every(locale => getTranslation(id, locale) || getReference(id, locale))) return;
  const languages = Object.fromEntries(readingLocales.map(locale => [locale, wikiSite + articlePath(locale, id)]));
  if (id === home.id) languages["x-default"] = languages.es;
  return languages;
}

export function getTitle(entry: Entry, locale: Locale) {
  if (locale === "pt") return entry.title;
  if (entry.target) entry = getDestination(entry).entry;
  const edition = getTranslation(entry.id, locale);
  if (edition && !edition.automatic) return edition.title;
  const selected = selectedTitles[entry.id];
  if (edition && selected?.[0] === edition.sourceRevision) {
    return pageNames[entry.id][selected[locale === "en" ? 1 : 2]];
  }
  return getReference(entry.id, locale)?.title ?? skillTitles[entry.id]?.[locale] ?? edition?.title ?? entry.title;
}

const segments = new Map<number, string>();
// Previously published English titles.
const bySegment = new Map<string, Entry>([
  ...Object.entries(previousPaths).map(([path, id]): [string, Entry] => [path, byId.get(id)!]),
  ["the-real-clans", byId.get(6752)!],
  ["the-empire-war", byId.get(96)!],
  ["the-slot", byId.get(2619)!],
]);
export const previousArticleSegments = [...bySegment.keys()];

// Canonical articles get first choice of slug. Redirects have no edition of their own.
for (const entry of [...entries].sort((a, b) => Number(Boolean(a.redirect)) - Number(Boolean(b.redirect)) || a.id - b.id)) {
  const title = headingSlug(entry.redirect ? entry.title : getTitle(entry, "en"));
  const base = title || "wiki";
  // Reserve numeric paths for previously shared links.
  let segment = !title || /^\d+$/.test(base) || bySegment.has(base) ? `${base}~${entry.id}` : base;
  while (bySegment.has(segment) && bySegment.get(segment) !== entry) segment += `~${entry.id}`;
  segments.set(entry.id, segment);
  bySegment.set(segment, entry);
}

export const articleSegment = (id: number) => segments.get(id) ?? String(id);
export const getEntryBySegment = (segment: string) =>
  bySegment.get(segment) ?? (/^[1-9]\d*$/.test(segment) ? getEntry(segment) : undefined);

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

type SearchSection = { fragment: string; title: string; aliases: string[] };
type SearchArticle = { entry: Entry; title: string; key: string; exact: string[]; terms: string; sections: SearchSection[] };
type SearchResult = { entry: Entry; title: string; linkEntry: Entry; fragment?: string; section?: string };

const sectionNames = gameNames.sections as unknown as Record<string, [string, string, string, string[]][]>;
const aliasTargets = new Map<string, Map<number, Entry>>();
const aliasTitles = new Map<number, string[]>();
for (const entry of entries) {
  if (!entry.target || entry.target === entry.id) continue;
  const { entry: destination } = getDestination(entry);
  if (destination.redirect) continue;
  const aliases = aliasTitles.get(destination.id) ?? [];
  aliases.push(normalize(entry.title));
  aliasTitles.set(destination.id, aliases);
  const key = normalize(entry.title);
  const targets = aliasTargets.get(key) ?? new Map<number, Entry>();
  targets.set(destination.id, entry);
  aliasTargets.set(key, targets);
}

export const pageSize = 24;
const indexedEntries = entries.filter(entry => entry.id !== home.id && !entry.target);
function buildIndex(locale: ReadingLocale): SearchArticle[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const articles = indexedEntries.map(entry => {
    const title = getTitle(entry, locale);
    const key = normalize(title);
    const exact = [...new Set([entry.title, getTitle(entry, "es"), getTitle(entry, "en"),
      ...(pageNames[entry.id] ?? [])].map(normalize))];
    const sections = (sectionNames[entry.id] ?? []).map(([fragment, en, es, names]) => ({
      fragment, title: locale === "es" ? es : en, aliases: [...new Set(names.map(normalize))],
    }));
    const terms = [...exact, ...(aliasTitles.get(entry.id) ?? []), ...sections.flatMap(section => section.aliases)].join(" ");
    return { entry, title, key, exact, terms, sections };
  });
  return articles.sort((left, right) => collator.compare(left.title, right.title) || left.entry.id - right.entry.id);
}
const indexes = { en: buildIndex("en"), es: buildIndex("es") };

export function searchCatalog(locale: ReadingLocale, query: string, requestedPage: number) {
  const normalized = normalize(query);
  const tokens = normalized.split(" ").filter(Boolean);
  const matches: (SearchResult & { rank: number })[] = [];
  const targets = aliasTargets.get(normalized);
  for (const { entry, title, key, exact, terms, sections } of indexes[locale]) {
    if (tokens.some(token => !terms.includes(token))) continue;
    const alias = targets?.get(entry.id);
    const byTitle = exact.includes(normalized);
    const matchedSections = tokens.length ? sections.filter(section => section.aliases.includes(normalized)) : [];
    if (!matchedSections.length || byTitle) {
      const rank = key === normalized ? 0 : byTitle || alias ? 1 : key.startsWith(normalized) ? 2 : 3;
      matches.push({ entry, title, rank, linkEntry: byTitle ? entry : alias ?? entry });
    }
    for (const section of matchedSections) {
      const exactAlias = alias && getDestination(alias).fragment.replaceAll(" ", "_") === section.fragment;
      const ambiguous = matchedSections.some(other => other !== section && normalize(other.title) === normalize(section.title));
      const context = ambiguous ? `${section.title} (${section.fragment.replaceAll("_", " ")})` : section.title;
      matches.push({ entry, title, rank: 1, linkEntry: exactAlias ? alias : entry,
        fragment: section.fragment, section: context });
    }
  }
  if (tokens.length) matches.sort((left, right) => left.rank - right.rank);
  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageCount, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const start = (page - 1) * pageSize;
  return { results: matches.slice(start, start + pageSize), total, pageCount, page, start };
}
