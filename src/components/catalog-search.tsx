import { Search } from "lucide-react";
import { copy, type ReadingLocale } from "@/lib/locales";

export function CatalogSearch({ locale, query = "" }: { locale: ReadingLocale; query?: string }) {
  const text = copy[locale];
  return <form className="search" role="search" aria-label={text.search} action={`/${locale}/index`}>
    <div className="search-field">
      <Search size={19} aria-hidden="true" />
      <input name="q" type="search" aria-label={text.search} placeholder={text.placeholder} maxLength={120} defaultValue={query} />
    </div>
    <button className="button button-primary" type="submit">{text.searchButton}</button>
  </form>;
}
