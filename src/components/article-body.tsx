import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { articleImageSource } from "@/lib/article-images";
import { articlePath, getEntry, sourceSite } from "@/lib/catalog";
import type { ReadingLocale } from "@/lib/locales";

export function ArticleBody({ content, locale, html = false }: { content: string; locale: ReadingLocale; html?: boolean }) {
  return <div className="prose">
    <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={html ? [rehypeRaw, rehypeSanitize] : []} skipHtml={!html}
      urlTransform={(url, key) => {
        if (key === "src") return articleImageSource(url);
        const internal = /^\/wiki\/(\d+)(#.*)?$/.exec(url);
        if (internal && getEntry(internal[1])) {
          const fragment = internal[2];
          const anchor = html && fragment ? `#user-content-${fragment.slice(1)}` : fragment;
          return articlePath(locale, Number(internal[1])) + (anchor ?? "");
        }
        if (url.startsWith("/wiki/")) return sourceSite + url;
        if (html && url.startsWith("#")) return `#user-content-${url.slice(1)}`;
        return defaultUrlTransform(url);
      }}
      components={{
        h1: ({ children }) => <h2>{children}</h2>,
        table: ({ children }) => <div className="table-scroll" tabIndex={0}><table>{children}</table></div>,
        img: ({ src, alt, width, height }) => src ? <img src={src} alt={alt ?? ""} width={width} height={height} loading="lazy" decoding="async" /> : alt,
      }}>
      {content}
    </Markdown>
  </div>;
}
