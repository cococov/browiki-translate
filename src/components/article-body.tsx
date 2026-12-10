import { ChevronDown, ListTree } from "lucide-react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { articleImageSource, isItemIconSource } from "@/lib/article-images";
import { entryPath, getEntry, sourceSite } from "@/lib/catalog";
import { copy, type ReadingLocale } from "@/lib/locales";
import { layoutWikiContent } from "@/lib/wiki-content";
import type { Presentation } from "@/lib/article-presentation";
import { markItemPreviews } from "@/lib/article-inline";
import { ItemPreviews } from "./item-preview";
import { previewCopy } from "@/lib/item-preview-copy";
import { ArticleAnchors, CopyNavi } from "./article-interactions";
import { HeadingLink } from "./wiki-heading";

const articleSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "article", "caption", "figure", "figcaption", "header", "nav", "section"],
};

const sanitizeArticle = () => rehypeSanitize(articleSchema);

function fragmentLink(fragment: string, html: boolean) {
  if (!html || fragment.startsWith("#user-content-") || fragment.startsWith("#wiki-")) return fragment;
  return `#user-content-${fragment.slice(1)}`;
}

export function ArticleBody({ content, locale, infoboxes = [], presentation, titleId, previousHeadings, html = false, alphabetical = false }: {
  content: string;
  locale: ReadingLocale;
  infoboxes?: readonly number[];
  presentation?: Presentation;
  titleId: string;
  previousHeadings?: Record<string, string[]>;
  html?: boolean;
  alphabetical?: boolean;
}) {
  const { contents: index, top: start, details, overview, mount } = copy[locale];

  return <><ArticleAnchors /><ItemPreviews key={titleId} locale={locale}><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[
    ...(html ? [rehypeRaw, sanitizeArticle] : []),
    [layoutWikiContent, { locale, infoboxes, index, start, details, overview, mount, presentation, alphabetical, titleId, previousHeadings }],
    markItemPreviews,
  ]} skipHtml={!html}
    urlTransform={(url, key) => {
      if (key === "src") return articleImageSource(url);
      const internal = /^\/wiki\/(\d+)(#.*)?$/.exec(url);
      const entry = internal && getEntry(internal[1]);
      if (entry) {
        let fragment = internal[2]?.slice(1) ?? "";
        try { fragment = decodeURIComponent(fragment); } catch {}
        return entryPath(locale, entry, fragment);
      }
      if (url.startsWith("/wiki/")) return sourceSite + url;
      if (url.startsWith("#")) return fragmentLink(url, html);
      return defaultUrlTransform(url);
    }}
    components={{
      button: ({ node, children, ...props }) => {
        const fragment = node?.properties.dataHeadingLink;
        const title = node?.properties.dataHeadingTitle;
        if (typeof fragment === "string" && typeof title === "string") {
          return <HeadingLink fragment={fragment} title={title} locale={locale} />;
        }
        return <button {...props}>{children}</button>;
      },
      summary: ({ node, children, ...props }) => <summary {...props}>
        {props.className === "wiki-contents-title" && <ListTree size={16} aria-hidden="true" />}
        {children}<ChevronDown size={15} aria-hidden="true" />
      </summary>,
      span: ({ node, children, ...props }) => {
        const coordinate = node?.properties.dataWikiNavi;
        if (typeof coordinate !== "string") return <span {...props}>{children}</span>;
        const [map, x, y] = coordinate.split(" ");
        const text = copy[locale];
        return <CopyNavi map={map} x={x} y={y} label={text.copyNavigation}
          copied={text.navigationCopied} failed={text.navigationCopyFailed} />;
      },
      a: ({ node, children, ...props }) => {
        const id = node?.properties.dataItemId;
        if (typeof id !== "string") return <a {...props}>{children}</a>;
        return <><a {...props} data-item-id={id}>{children}</a>
          <button type="button" className="wiki-item-touch" data-item-id={id}
            aria-label={previewCopy[locale].open}>ⓘ</button></>;
      },
      img: ({ node, src, alt, width, height }) => {
        if (!src) return alt;
        const icon = typeof src === "string" && isItemIconSource(src);
        const image = <img src={src} alt={alt ?? ""} width={width} height={height}
          className={icon ? "wiki-item-icon" : undefined} loading="lazy" decoding="async" />;
        const id = node?.properties.dataItemId;
        return typeof id === "string" ? <button type="button" className="wiki-item-icon-button" data-item-id={id}
          aria-label={alt ? `${previewCopy[locale].open} · ${alt}` : `${previewCopy[locale].open} · ${id}`}>{image}</button> : image;
      },
    }}>
    {content}
  </Markdown></ItemPreviews></>;
}
