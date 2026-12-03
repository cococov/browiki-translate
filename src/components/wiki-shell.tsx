import { ArrowUpRight, List } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { articlePath, home, lastSourceImport, latestLocalModification, license, sourceSite, sourceUrl, type Entry } from "@/lib/catalog";
import { copy, languages, type Locale } from "@/lib/locales";
import { ThemeToggle } from "./theme-toggle";
import { WikiHeader, WikiLanguages } from "./wiki-header";

export function SourceLink({ entry, locale }: { entry: Entry; locale: Locale }) {
  return <a className="button button-outline" href={sourceUrl(entry)} hrefLang="pt-BR">
    {copy[locale].original} <ArrowUpRight size={16} aria-hidden="true" />
  </a>;
}

export function WikiShell({ locale, entry = home, indexQuery, children }: {
  locale: Locale; entry?: Entry; indexQuery?: string; children: ReactNode;
}) {
  const text = copy[locale];
  const dateFormat = new Intl.DateTimeFormat(languages[locale].tag, { dateStyle: "long", timeZone: "UTC" });
  const paths = {
    es: indexQuery !== undefined ? `/es/index${indexQuery}` : articlePath("es", entry.id),
    en: indexQuery !== undefined ? `/en/index${indexQuery}` : articlePath("en", entry.id),
    pt: articlePath("pt", entry.id),
  };
  return <>
    <a className="skip-link" href="#content">{text.skip}</a>
    <WikiHeader>
      <div className="wrap header-inner">
        <Link className="brand" href={articlePath(locale, home.id)}>
          <img src="/brand-mark.svg" alt="" width={36} height={36} />
          <span>ROLA <small>TOOLS</small></span><strong>Wiki</strong>
        </Link>
        <div className="header-actions">
          <a className="platform-link" href="https://rolatools.com/">ROLATools.com <ArrowUpRight size={14} aria-hidden="true" /></a>
          {locale !== "pt" && <Link className="catalog-link" href={`/${locale}/index`} aria-current={indexQuery !== undefined ? "page" : undefined}>
            <List size={16} aria-hidden="true" />{copy[locale].catalog}
          </Link>}
          <WikiLanguages locale={locale} label={text.language} paths={paths} />
          <ThemeToggle label={text.theme} />
        </div>
      </div>
    </WikiHeader>
    <main className="wrap page" id="content">{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <p>{text.credit} <a href={`${sourceSite}/wiki/BROWiki`} hrefLang="pt-BR">bROWiki</a>. {text.role}</p>
        <div className="footer-meta">
          <p>{text.sourceImported}{" "}<time dateTime={lastSourceImport}>{dateFormat.format(new Date(lastSourceImport))}</time></p>
          {latestLocalModification && <p>{text.wikiModified}{" "}
            <time dateTime={latestLocalModification}>{dateFormat.format(new Date(latestLocalModification))}</time>
          </p>}
          <a href={license} rel="license">CC BY 3.0</a>
        </div>
      </div>
    </footer>
  </>;
}
