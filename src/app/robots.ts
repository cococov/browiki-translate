import type { MetadataRoute } from "next";
import { wikiSite } from "@/lib/catalog";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: wikiSite + "/sitemap.xml" };
}
