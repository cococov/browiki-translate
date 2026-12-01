import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { articlePath, home, license, sourceSite, sourceUrl, type Entry } from "@/lib/catalog";
import { copy, languages, locales, type Locale } from "@/lib/locales";
import { ThemeToggle } from "./theme-toggle";

export function SourceLink({ entry, locale }: { entry: Entry; locale: Locale }) {
  return <a className="button button-outline" href={sourceUrl(entry)} hrefLang="pt-BR">
    {copy[locale].original} <ArrowUpRight size={16} aria-hidden="true" />
  </a>;
}

export function WikiShell({ locale, entry = home, children }: {
  locale: Locale; entry?: Entry; children: ReactNode;
}) {
  const text = copy[locale];
  return <>
    <a className="skip-link" href="#content">{text.skip}</a>
    <header className="site-header">
      <div className="wrap header-inner">
        <Link className="brand" href={articlePath(locale, home.id)}>
          <img src="/brand-mark.svg" alt="" width={36} height={36} />
          <span>ROLA <small>TOOLS</small></span><strong>Wiki</strong>
        </Link>
        <div className="header-actions">
          <a className="platform-link" href="https://rolatools.com/">ROLATools.com <ArrowUpRight size={14} aria-hidden="true" /></a>
          <nav className="languages" aria-label={text.language}>
            {locales.map(lang => <Link key={lang} href={articlePath(lang, entry.id)}
              lang={languages[lang].tag} hrefLang={languages[lang].tag}
              aria-label={languages[lang].label} aria-current={lang === locale ? "page" : undefined}>
              {lang.toUpperCase()}
            </Link>)}
          </nav>
          <ThemeToggle label={text.theme} />
        </div>
      </div>
    </header>
    <main className="wrap page" id="content">{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <p>{text.credit} <a href={`${sourceSite}/wiki/BROWiki`} hrefLang="pt-BR">bROWiki</a>. {text.role}</p>
        <a href={license} rel="license">CC BY 3.0</a>
      </div>
    </footer>
  </>;
}
