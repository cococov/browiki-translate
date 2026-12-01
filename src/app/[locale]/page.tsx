import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Castle, Gem, Network, Search, Sparkles, Swords } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceLink, WikiShell } from "@/components/wiki-shell";
import { articlePath, getEntry, getReference, getTitle, getTranslation, home, searchCatalog, sourceSite } from "@/lib/catalog";
import { copy, isLocale, type ReadingLocale } from "@/lib/locales";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
};

const topics = [
  { id: 64, icon: Network }, { id: 66, icon: Swords }, { id: 67, icon: Sparkles },
  { id: 89, icon: Castle }, { id: 88, icon: BookOpen }, { id: 103, icon: Gem },
];

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const path = articlePath(locale, home.id);
  if (locale === "pt") return { title: home.title, robots: { index: false, follow: true } };
  return {
    title: copy[locale].title,
    description: copy[locale].description,
    alternates: { canonical: path, languages: { es: "/es", en: "/en", "x-default": "/es" } },
    robots: query.q || query.page ? { index: false, follow: true } : undefined,
  };
}

function indexPath(locale: ReadingLocale, query: string, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  return `/${locale}${params.size ? `?${params}` : ""}#index`;
}

export default async function WikiHome({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale === "pt") return <WikiShell locale={locale}>
    <div className="article-heading simple">
      <h1>{home.title}</h1>
      <SourceLink entry={home} locale={locale} />
    </div>
  </WikiShell>;

  const text = copy[locale];
  const queryParams = await searchParams;
  const query = typeof queryParams.q === "string" ? queryParams.q.trim().slice(0, 120) : "";
  const requestedPage = typeof queryParams.page === "string" ? Number(queryParams.page) : 1;
  const { results, total, page, start, pageCount } = searchCatalog(locale, query, requestedPage);
  const numbers = new Intl.NumberFormat(locale);
  const startLabel = total > 0 ? `${numbers.format(start + 1)}–${numbers.format(start + results.length)}` : "0";

  return <WikiShell locale={locale}>
    <section className="hero">
      <div className="hero-content">
        <h1>{text.title}</h1>
        <p className="hero-description">{text.description}</p>
        <form className="search" role="search" aria-label={text.search} action={`/${locale}#index`}>
          <div className="search-field">
            <Search size={19} aria-hidden="true" />
            <input name="q" type="search" aria-label={text.search} placeholder={text.placeholder} maxLength={120} defaultValue={query} />
          </div>
          <button className="button button-primary" type="submit">{text.searchButton}</button>
        </form>
        <p className="hero-credit">{text.credit} <a href={`${sourceSite}/wiki/BROWiki`} hrefLang="pt-BR">bROWiki <ArrowUpRight size={13} aria-hidden="true" /></a>. {text.role}</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orbit orbit-outer" /><div className="orbit orbit-inner" />
        <div className="book"><BookOpen size={88} strokeWidth={1.15} /></div>
        <span className="art-icon art-top"><Sparkles size={24} /></span>
        <span className="art-icon art-right"><Castle size={25} /></span>
        <span className="art-icon art-bottom"><Gem size={23} /></span>
      </div>
    </section>

    {!query && page === 1 && <section className="topic-section" aria-labelledby="topic-heading">
      <h2 id="topic-heading">{text.topics}</h2>
      <div className="topic-grid">
        {topics.map(({ id, icon: Icon }) => {
          const entry = getEntry(id);
          const guide = getReference(id, locale) ?? getTranslation(id, locale);
          if (!guide || !entry) return null;
          return <Link className="topic-card" href={articlePath(locale, id)} key={id}>
            <div className="topic-top"><span className="topic-icon"><Icon size={21} aria-hidden="true" /></span><ArrowRight size={17} className="topic-arrow" aria-hidden="true" /></div>
            <h3>{getTitle(entry, locale)}</h3>
            <p>{guide.description}</p>
          </Link>;
        })}
      </div>
    </section>}

    <section className="index-section" id="index" aria-labelledby="index-heading">
      <div className="section-heading">
        <h2 id="index-heading">{query ? text.results : text.index}</h2>
        <p>{text.count(startLabel, numbers.format(total))}</p>
      </div>
      {results.length ? <ul className="index-list">
        {results.map(({ entry, title }) => {
          const translation = getTranslation(entry.id, locale);
          const edition = translation?.automatic ? text.machineTranslation : translation ? text.translation : getReference(entry.id, locale) ? text.summary : text.sourceOnly;
          return <li key={entry.id}><Link href={articlePath(locale, entry.id)} prefetch={false}>
            <span lang={title === entry.title && edition === text.sourceOnly ? "pt-BR" : undefined}>{title}</span>
            <small>{edition}</small>
            <ArrowRight size={15} aria-hidden="true" />
          </Link></li>;
        })}
      </ul> : <p className="empty-results">{text.noResults}</p>}
      {pageCount > 1 && <nav className="pagination" aria-label={text.pagination}>
        {page > 1 ? <Link className="button button-outline" href={indexPath(locale, query, page - 1)}><ArrowLeft size={16} aria-hidden="true" />{text.previous}</Link> : <span />}
        <span>{page} / {pageCount}</span>
        {page < pageCount ? <Link className="button button-outline" href={indexPath(locale, query, page + 1)}>{text.next}<ArrowRight size={16} aria-hidden="true" /></Link> : <span />}
      </nav>}
    </section>
  </WikiShell>;
}
