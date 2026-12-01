import type { MetadataRoute } from "next";
import { articlePath, getPublishedArticles, home, wikiSite } from "@/lib/catalog";
import { readingLocales } from "@/lib/locales";

export default function sitemap(): MetadataRoute.Sitemap {
  return readingLocales.flatMap(locale => [home, ...getPublishedArticles(locale)]
    .map(({ id }) => ({ url: wikiSite + articlePath(locale, id) })));
}
