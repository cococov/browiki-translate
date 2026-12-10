import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { getPresentation } from "../src/lib/article-presentation.ts";
import { getTranslation } from "../src/lib/catalog.ts";
import { copy } from "../src/lib/locales.ts";
import { layoutWikiContent } from "../src/lib/wiki-content.ts";

const locations = [
  [12012, "52 62"], [12013, "58 62"], [12014, "52 54"], [12015, "58 54"],
] as const;

for (const locale of ["en", "es"] as const) {
  test(`Fantastic Books render the official LATAM navigation markers in ${locale}`, () => {
    for (const [page, point] of locations) {
      const edition = getTranslation(page, locale);
      assert.ok(edition?.htmlFile);
      const html = readFileSync(new URL(`../data/article-bodies/${edition.htmlFile}`, import.meta.url), "utf8");
      const { contents: index, top: start, details, overview, mount } = copy[locale];
      const rendered = renderToStaticMarkup(createElement(Markdown, {
        children: html,
        rehypePlugins: [rehypeRaw, rehypeSanitize, [layoutWikiContent, {
          locale, infoboxes: [], index, start, details, overview, mount,
          presentation: getPresentation(edition.sourceRevision),
        }]],
      }));
      const markers = [...rendered.matchAll(/data-wiki-navi="(prt_elib [^"]+)"/gu)].map(match => match[1]);
      assert.deepEqual(markers, [`prt_elib ${point}`], `Page ${page}`);
      assert.doesNotMatch(rendered, /\biRO\b/u, `Page ${page} still cites provisional coordinates`);
    }
  });
}
