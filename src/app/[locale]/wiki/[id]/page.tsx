import { readFile } from "node:fs/promises";
import { CalendarDays, ChevronRight, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { ArticleBody } from "@/components/article-body";
import { ArticleNavigation } from "@/components/article-navigation";
import { getPresentation } from "@/lib/article-presentation";
import { SourceLink, WikiShell } from "@/components/wiki-shell";
import { articlePath, entries, entryPath, getEntry, getPublishedArticles, getReference, getTitle, getTranslation, historyUrl, home, license, revisionUrl } from "@/lib/catalog";
import { copy, isLocale, readingLocales } from "@/lib/locales";
import { getInfoboxes, getNewerRevision, getRevisionDate, revisionsCheckedAt } from "@/lib/article-revisions";

type Props = { params: Promise<{ locale: string; id: string }> };

export const dynamic = "force-static";

export function generateStaticParams() {
  const aliases = entries.filter(entry => entry.redirect && entry.target);
  return readingLocales.flatMap(locale => [...getPublishedArticles(locale), ...aliases]
    .map(({ id }) => ({ locale, id: String(id) })));
}

async function resolveArticle({ params }: Props) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !/^[1-9]\d*$/.test(id)) notFound();
  const entry = getEntry(id);
  if (!entry) notFound();
  return { locale, entry };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, entry } = await resolveArticle(props);
  const title = getTitle(entry, locale);
  if (locale === "pt") return { title, robots: { index: false, follow: true } };
  if (entry.redirect || entry.id === home.id) return {};

  const article = getTranslation(entry.id, locale) ?? getReference(entry.id, locale);
  const other = locale === "es" ? "en" : "es";
  const hasOther = getTranslation(entry.id, other) || getReference(entry.id, other);
  return {
    title,
    description: article?.description,
    robots: article ? undefined : { index: false, follow: true },
    alternates: article ? {
      canonical: articlePath(locale, entry.id),
      languages: hasOther ? { es: articlePath("es", entry.id), en: articlePath("en", entry.id) } : undefined,
    } : undefined,
  };
}

export default async function WikiArticle(props: Props) {
  const { locale, entry } = await resolveArticle(props);
  if (entry.id === home.id) permanentRedirect(articlePath(locale, entry.id));
  if (locale !== "pt" && entry.redirect) {
    const destination = entryPath(locale, entry);
    if (destination.startsWith("/")) permanentRedirect(destination);
    redirect(destination);
  }
  const text = copy[locale];
  if (locale === "pt") return <WikiShell entry={entry} locale={locale}>
    <div className="article-heading simple"><h1>{entry.title}</h1><SourceLink entry={entry} locale={locale} /></div>
  </WikiShell>;

  const reading = copy[locale];
  const title = getTitle(entry, locale);
  const translation = getTranslation(entry.id, locale);
  const guide = translation ?? getReference(entry.id, locale);
  const htmlFile = translation?.htmlFile;
  const presentation = translation && getPresentation(translation.sourceRevision);
  const modified = translation && getRevisionDate(translation.sourceRevision);
  const newer = modified && getNewerRevision(entry.id, modified);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const content = htmlFile
    ? await readFile(`${process.cwd()}/data/article-bodies/${htmlFile}`, "utf8")
    : guide?.markdown;
  const related = entry.target ? getEntry(entry.target) : undefined;

  return <WikiShell entry={entry} locale={locale}>
    <article className="article">
      <nav className="breadcrumb" aria-label={reading.index}>
        <Link href={articlePath(locale, home.id)}>{reading.home}</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <span aria-current="page" lang={!guide && title === entry.title ? "pt-BR" : undefined}>{title}</span>
      </nav>
      <div className="article-heading" id="wiki-start">
        {guide && !translation?.automatic && <p className="article-kind">{translation ? reading.translation : reading.summary}</p>}
        <h1 lang={!guide && title === entry.title ? "pt-BR" : undefined}>{title}</h1>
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
      {content && <ArticleBody content={content} locale={locale} html={Boolean(htmlFile)} alphabetical={entry.id === 63}
        infoboxes={translation && getInfoboxes(translation.sourceRevision)} presentation={presentation} />}
      <ArticleNavigation pageId={entry.id} presentation={presentation} locale={locale} />
      <aside className="source-note">
        <span>{text.credit} <a href={historyUrl(entry)} hrefLang="pt-BR">bROWiki · {reading.contributors}</a>. {text.role}</span>
        <a href={license} rel="license">CC BY 3.0</a>
        {translation && <a href={revisionUrl(translation.sourceRevision)} hrefLang="pt-BR">{reading.revision}</a>}
        {modified && <span>{reading.sourceChecked}{" "}
          <time dateTime={revisionsCheckedAt}>{dateFormat.format(new Date(revisionsCheckedAt))}</time>
        </span>}
      </aside>
    </article>
  </WikiShell>;
}
