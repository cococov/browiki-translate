import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { articleImageSource } from "@/lib/article-images";
import { articlePath, getEntry, sourceSite } from "@/lib/catalog";
import type { ReadingLocale } from "@/lib/locales";

export function ArticleBody({ markdown, locale }: { markdown: string; locale: ReadingLocale }) {
  return <div className="prose">
    <Markdown remarkPlugins={[remarkGfm]} skipHtml
      urlTransform={(url, key) => {
        if (key === "src") return articleImageSource(url);
        const internal = /^\/wiki\/(\d+)(#.*)?$/.exec(url);
        if (internal && getEntry(internal[1])) return articlePath(locale, Number(internal[1])) + (internal[2] ?? "");
        if (url.startsWith("/wiki/")) return sourceSite + url;
        return defaultUrlTransform(url);
      }}
      components={{
        h1: ({ children }) => <h2>{children}</h2>,
        table: ({ children }) => <div className="table-scroll" tabIndex={0}><table>{children}</table></div>,
        img: ({ src, alt }) => src ? <img src={src} alt={alt ?? ""} loading="lazy" decoding="async" /> : alt,
      }}>
      {markdown}
    </Markdown>
  </div>;
}
