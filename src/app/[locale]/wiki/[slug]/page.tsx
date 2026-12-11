import { socialMetadata } from "@/lib/social-cards";
import { readFile } from "node:fs/promises";
import { CalendarDays, ChevronRight, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { ArticleBody } from "@/components/article-body";
import { CorrectionEditor } from "@/components/correction-editor";
import { fingerprint } from "@/lib/suggestion-edition";
import { ArticleNavigation } from "@/components/article-navigation";
import { WikiHeading } from "@/components/wiki-heading";
import { getPresentation } from "@/lib/article-presentation";
import { SourceLink, WikiShell } from "@/components/wiki-shell";
import { articleLanguages, articlePath, articleSegment, editionKind, entries, entryPath, getEntry, getEntryBySegment, getLocalModification, getPublishedArticles, getReference, getTitle, getTranslation, historyUrl, home, license, previousArticleSegments, revisionUrl } from "@/lib/catalog";
import { copy, isLocale, languages, readingLocales } from "@/lib/locales";
import { getInfoboxes, getNewerRevision, getRevisionDate, revisionsCheckedAt } from "@/lib/article-revisions";
import historicalSections from "../../../../../data/previous-section-paths.json";
import { headingSlug } from "@/lib/heading-slug";

const sectionAliases: Record<string, Record<string, string[]>> = historicalSections;

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-static";

export function generateStaticParams() {
  const aliases = entries.filter(entry => entry.redirect && entry.target);
  return readingLocales.flatMap(locale => {
    const published = [...getPublishedArticles(locale), ...aliases].map(({ id }) => articleSegment(id));
    return [...new Set([...published, ...previousArticleSegments])].map(slug => ({ locale, slug }));
  });
}

async function resolveArticle({ params }: Props) {
  const { locale, slug: segment } = await params;
  if (!isLocale(locale)) notFound();
  let slug: string;
  try { slug = decodeURIComponent(segment); } catch { notFound(); }
  const entry = getEntryBySegment(slug);
  if (!entry) notFound();
  return { locale, entry, slug };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, entry } = await resolveArticle(props);
  const title = getTitle(entry, locale);
  if (entry.redirect || entry.id === home.id) return {};
  const social = await socialMetadata(locale, String(entry.id));
  if (locale === "pt") return { ...social, title, robots: { index: false, follow: true } };

  const article = getTranslation(entry.id, locale) ?? getReference(entry.id, locale);
  return {
    ...social,
    title,
    description: article?.description,
    robots: article ? undefined : { index: false, follow: true },
    alternates: article ? {
      canonical: articlePath(locale, entry.id),
      languages: articleLanguages(entry.id),
    } : undefined,
  };
}

export default async function WikiArticle(props: Props) {
  const { locale, entry, slug } = await resolveArticle(props);
  if (entry.id === home.id) permanentRedirect(articlePath(locale, entry.id));
  if (entry.redirect) {
    const destination = entryPath(locale, entry);
    if (!destination.startsWith("/")) redirect(destination);
    if (destination !== articlePath(locale, entry.id)) permanentRedirect(destination);
  }
  if (slug !== articleSegment(entry.id)) permanentRedirect(articlePath(locale, entry.id));
  const text = copy[locale];
  const title = getTitle(entry, locale);
  const titleSlug = headingSlug(title);
  const titleId = !titleSlug || ["wiki-start", "wiki-details", "wiki-overview"].includes(titleSlug) ? "wiki-title" : titleSlug;
  const dateFormat = new Intl.DateTimeFormat(languages[locale].tag, { dateStyle: "long", timeZone: "UTC" });
  const localModified = getLocalModification(entry.id, locale);
  const localDate = localModified && <span>{text.articleModified}{" "}
    <time dateTime={localModified}>{dateFormat.format(new Date(localModified))}</time>
  </span>;
  if (locale === "pt") return <WikiShell entry={entry} locale={locale}>
    <div className="article-heading simple">
      <WikiHeading as="h1" id={titleId} title={title} locale={locale} />
      <SourceLink entry={entry} locale={locale} />
    </div>
    {localDate && <aside className="source-note">{localDate}</aside>}
  </WikiShell>;

  const previousHeadings = sectionAliases[`${entry.id}:${locale}`];
  const reading = copy[locale];
  const translation = getTranslation(entry.id, locale);
  const guide = translation ?? getReference(entry.id, locale);
  const htmlFile = translation?.htmlFile;
  const presentation = translation && getPresentation(translation.sourceRevision);
  const modified = translation && getRevisionDate(translation.sourceRevision);
  const newer = modified && getNewerRevision(entry.id, modified);
  const content = htmlFile
    ? await readFile(`${process.cwd()}/data/article-bodies/${htmlFile}`, "utf8")
    : guide?.markdown;
  const edition = htmlFile && content ? fingerprint(content) : undefined;

  const related = entry.target ? getEntry(entry.target) : undefined;

  return <WikiShell entry={entry} locale={locale}>
    <article className="article" data-edition={edition}>
      <nav className="breadcrumb" aria-label={reading.index}>
        <Link href={articlePath(locale, home.id)}>{reading.home}</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <span aria-current="page" lang={!guide && title === entry.title ? "pt-BR" : undefined}>{title}</span>
      </nav>
      <div className="article-heading" id="wiki-start">
        {guide && <p className="article-kind">{reading[editionKind(translation, true)]}</p>}
        {previousHeadings?.["wiki-start"]?.filter(id => id !== titleId).map(id => <span key={id} id={id} />)}
        <WikiHeading as="h1" id={titleId} title={title} locale={locale} lang={!guide && title === entry.title ? "pt-BR" : undefined} />
        {guide ? (!htmlFile && <p className="article-description">{guide.description}</p>) : <p className="article-description">{reading.unavailable}</p>}
        <SourceLink entry={entry} locale={locale} />
        {modified && <div className="article-dates">
          <span><CalendarDays size={15} aria-hidden="true" />{reading.sourceModified}
            <time dateTime={modified}>{dateFormat.format(new Date(modified))}</time>
          </span>
          {newer && <a href={revisionUrl(newer.id)} hrefLang="pt-BR">
            <History size={15} aria-hidden="true" />{reading.newerRevision}
            <time dateTime={newer.timestamp}>{dateFormat.format(new Date(newer.timestamp))}</time>
          </a>}
        </div>}
        {!guide && related && <Link className="button button-outline related" href={articlePath(locale, related.id)}>{getTitle(related, locale)}</Link>}
      </div>
      {content && <CorrectionEditor key={edition} articleId={entry.id} locale={locale}
        sourceRevision={translation?.sourceRevision} fingerprint={edition}
        referenceUrl={translation && revisionUrl(translation.sourceRevision)}>
        <ArticleBody content={content} locale={locale} html={Boolean(htmlFile)} alphabetical={entry.id === 63}
          previousHeadings={previousHeadings} editable={Boolean(edition)} infoboxes={translation && getInfoboxes(translation.sourceRevision)}
          presentation={presentation} titleId={titleId} />
      </CorrectionEditor>}
      <ArticleNavigation pageId={entry.id} presentation={presentation} locale={locale} />
      <aside className="source-note">
        <span>{text.credit} <a href={historyUrl(entry)} hrefLang="pt-BR">bROWiki · {reading.contributors}</a>. {text.role}</span>
        <a href={license} rel="license">CC BY 3.0</a>
        {translation && <a href={revisionUrl(translation.sourceRevision)} hrefLang="pt-BR">{reading.revision}</a>}
        {localDate}
        {modified && <span>{reading.sourceChecked}{" "}
          <time dateTime={revisionsCheckedAt}>{dateFormat.format(new Date(revisionsCheckedAt))}</time>
        </span>}
      </aside>
    </article>
  </WikiShell>;
}
