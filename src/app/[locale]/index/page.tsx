import { socialMetadata } from "@/lib/social-cards";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CatalogSearch } from "@/components/catalog-search";
import { WikiHeading } from "@/components/wiki-heading";
import { WikiShell } from "@/components/wiki-shell";
import { editionKind, entryPath, getReference, getTranslation, searchCatalog } from "@/lib/catalog";
import { headingSlug } from "@/lib/heading-slug";
import { copy, isLocale, type ReadingLocale } from "@/lib/locales";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
};

function catalogQuery(query: string, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  return params.size ? `?${params}` : "";
}

function indexPath(locale: ReadingLocale, query: string, page: number) {
  return `/${locale}/index${catalogQuery(query, page)}#index`;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  if (locale === "pt") redirect("/pt");
  return {
    ...await socialMetadata(locale, "index"),
    title: copy[locale].index,
    alternates: { canonical: `/${locale}/index`, languages: { es: "/es/index", en: "/en/index" } },
    robots: query.q || query.page ? { index: false, follow: true } : undefined,
  };
}

export default async function WikiIndex({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale === "pt") redirect("/pt");
  const text = copy[locale];
  const requested = await searchParams;
  const query = typeof requested.q === "string" ? requested.q.trim().slice(0, 120) : "";
  const requestedPage = typeof requested.page === "string" ? Number(requested.page) : 1;
  const { results, total, page, start, pageCount } = searchCatalog(locale, query, requestedPage);
  const numbers = new Intl.NumberFormat(locale);
  const startLabel = total ? `${numbers.format(start + 1)}–${numbers.format(start + results.length)}` : "0";
  const heading = query ? text.results : text.index;
  const headingId = headingSlug(heading);

  return <WikiShell locale={locale} indexQuery={catalogQuery(query, page)}>
    <div className="catalog-search"><CatalogSearch locale={locale} query={query} /></div>
    <section className="index-section" id="index" aria-labelledby={headingId}>
      <div className="section-heading">
        <WikiHeading as="h1" id={headingId} title={heading} locale={locale} />
        <p>{text.count(startLabel, numbers.format(total))}</p>
      </div>
      {results.length ? <ul className="index-list">
        {results.map(({ entry, title, linkEntry, fragment, section }) => {
          const translation = getTranslation(entry.id, locale);
          const kind = editionKind(translation, Boolean(getReference(entry.id, locale)));
          return <li key={`${entry.id}/${fragment ?? ""}`}><Link href={entryPath(locale, linkEntry, fragment)} prefetch={false}>
            <span lang={title === entry.title && kind === "sourceOnly" ? "pt-BR" : undefined}>{title}{section && ` › ${section}`}</span>
            <small>{text[kind]}</small>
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
