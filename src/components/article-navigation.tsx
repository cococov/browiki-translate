import Link from "next/link";
import { ChevronDown, Network } from "lucide-react";
import { type NavigationGroup, type Presentation, getNavigation, getNavigationLabel } from "@/lib/article-presentation";
import { articleImageSource } from "@/lib/article-images";
import { entryPath, getDestination, getEntry, getTitle } from "@/lib/catalog";
import { copy, type ReadingLocale } from "@/lib/locales";

function NavigationGroups({ groups, pageId, locale, nested = false }: {
  groups: readonly NavigationGroup[]; pageId: number; locale: ReadingLocale; nested?: boolean;
}) {
  return <dl className={nested ? "article-navigation-subrows" : undefined}>{groups.map((group, index) => {
    const entry = group.id && getEntry(group.id);
    const image = group.icon && articleImageSource(group.icon);
    return <div className="article-navigation-row" key={`${group.label}-${index}`}>
      <dt>
        {image && <img src={image} width={24} height={24} alt="" loading="lazy" />}
        {entry ? getTitle(entry, locale) : getNavigationLabel(group.label, locale)}
      </dt>
      {"rows" in group ? <dd className="article-navigation-group"><NavigationGroups groups={group.rows} pageId={pageId} locale={locale} nested /></dd>
        : <dd><ul>{group.links.map(([id, fragment], position) => {
          const target = getEntry(id);
          if (!target) return null;
          const destination = getDestination(target, fragment);
          return <li key={`${id}-${position}`}>{destination.entry.id === pageId && !destination.fragment
            ? <strong aria-current="page">{getTitle(target, locale)}</strong>
            : <Link href={entryPath(locale, target, fragment)} prefetch={false}>{getTitle(target, locale)}</Link>}</li>;
        })}</ul></dd>}
    </div>;
  })}</dl>;
}

export function ArticleNavigation({ pageId, presentation, locale }: { pageId: number; presentation?: Presentation; locale: ReadingLocale }) {
  const boxes = getNavigation(presentation);
  if (!boxes.length) return null;
  const archived = presentation?.archivedNavigation;
  const label = archived ? copy[locale].archivedNavigation : copy[locale].relatedNavigation;
  return <nav className="article-navigation" aria-label={label}>
    {boxes.map(({ title, groups }, index) => <details key={`${title}-${index}`} open={!archived}>
      <summary>
        <Network size={16} aria-hidden="true" />
        {archived ? `${label} · ` : ""}{getNavigationLabel(title, locale)}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <NavigationGroups groups={groups} pageId={pageId} locale={locale} />
    </details>)}
  </nav>;
}
