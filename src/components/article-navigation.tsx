import Link from "next/link";
import { ChevronDown, Network } from "lucide-react";
import { type Presentation, getNavigation, getNavigationLabel } from "@/lib/article-presentation";
import { articleImageSource } from "@/lib/article-images";
import { entryPath, getDestination, getEntry, getTitle } from "@/lib/catalog";
import { copy, type ReadingLocale } from "@/lib/locales";

export function ArticleNavigation({ pageId, presentation, locale }: { pageId: number; presentation?: Presentation; locale: ReadingLocale }) {
  const boxes = getNavigation(presentation);
  if (!boxes.length) return null;
  const label = getNavigationLabel;
  return <nav className="article-navigation" aria-label={copy[locale].relatedNavigation}>
    {boxes.map(({ title, groups }, index) => <details key={`${title}-${index}`} open>
      <summary><Network size={16} aria-hidden="true" />{label(title, locale)}<ChevronDown size={16} aria-hidden="true" /></summary>
      <dl>{groups.map(({ label: group, id, icon, links }, row) => {
        const entry = id && getEntry(id);
        const image = icon && articleImageSource(icon);
        return <div className="article-navigation-row" key={`${group}-${row}`}>
          <dt>
            {image && <img src={image} width={24} height={24} alt="" loading="lazy" />}
            {entry ? getTitle(entry, locale) : label(group, locale)}
          </dt>
          <dd><ul>{links.map(([id, fragment], position) => {
            const target = getEntry(id);
            if (!target) return null;
            const destination = getDestination(target, fragment);
            return <li key={`${id}-${position}`}>{destination.entry.id === pageId && !destination.fragment
              ? <strong aria-current="page">{getTitle(target, locale)}</strong>
              : <Link href={entryPath(locale, target, fragment)} prefetch={false}>{getTitle(target, locale)}</Link>}</li>;
          })}</ul></dd>
        </div>;
      })}</dl>
    </details>)}
  </nav>;
}
