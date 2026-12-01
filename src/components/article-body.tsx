import { ChevronDown, ListTree } from "lucide-react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { articleImageSource, isItemIconSource } from "@/lib/article-images";
import { articlePath, getEntry, sourceSite } from "@/lib/catalog";
import { copy, type ReadingLocale } from "@/lib/locales";
import { layoutWikiContent } from "@/lib/wiki-content";

const articleSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "article", "header", "nav", "section"],
};

const sanitizeArticle = () => rehypeSanitize(articleSchema);

function fragmentLink(fragment: string, html: boolean) {
  if (!html || fragment.startsWith("#user-content-") || fragment.startsWith("#wiki-")) return fragment;
  return `#user-content-${fragment.slice(1)}`;
}

export function ArticleBody({ content, locale, infoboxes = [], html = false }: {
  content: string;
  locale: ReadingLocale;
  infoboxes?: readonly number[];
  html?: boolean;
}) {
  const { contents: index, top: start, details, overview, mount } = copy[locale];

  return <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[
    ...(html ? [rehypeRaw, sanitizeArticle] : []),
    [layoutWikiContent, { locale, infoboxes, index, start, details, overview, mount }],
  ]} skipHtml={!html}
    urlTransform={(url, key) => {
      if (key === "src") return articleImageSource(url);
      const internal = /^\/wiki\/(\d+)(#.*)?$/.exec(url);
      if (internal && getEntry(internal[1])) {
        return articlePath(locale, Number(internal[1])) + (internal[2] ? fragmentLink(internal[2], html) : "");
      }
      if (url.startsWith("/wiki/")) return sourceSite + url;
      if (url.startsWith("#")) return fragmentLink(url, html);
      return defaultUrlTransform(url);
    }}
    components={{
      summary: ({ node, children, ...props }) => <summary {...props}>
        {props.className === "wiki-contents-title" && <ListTree size={16} aria-hidden="true" />}
        {children}<ChevronDown size={15} aria-hidden="true" />
      </summary>,
      img: ({ src, alt, width, height }) => src ? <img src={src} alt={alt ?? ""} width={width} height={height}
        className={typeof src === "string" && isItemIconSource(src) ? "wiki-item-icon" : undefined} loading="lazy" decoding="async" /> : alt,
    }}>
    {content}
  </Markdown>;
}
