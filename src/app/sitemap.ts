import type { MetadataRoute } from "next";
import { articlePath, entries, getReference, getTranslation, home, wikiSite } from "@/lib/catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  return (["es", "en"] as const).flatMap(locale => entries
    .filter(entry => entry.id === home.id || getReference(entry.id, locale) || getTranslation(entry.id, locale))
    .map(entry => ({ url: wikiSite + articlePath(locale, entry.id) })));
}
