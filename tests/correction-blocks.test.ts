import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { correctionBlocks, markCorrections } from "../src/lib/correction-blocks.ts";
import { layoutWikiContent } from "../src/lib/wiki-content.ts";
import { difference, draftKey, editText, validChanges } from "../src/lib/correction-draft.ts";

const body = '<div><p>🧭 A &amp; B </p><h2>Botín <b>raro</b></h2><p>Busca <a href="/wiki/58">Poring</a></p>' +
  '<table><tbody><tr><td>Poring</td><td>100%</td></tr></tbody></table><h3>Otras áreas</h3><p>Poring</p></div>';

test("text ranges preserve HTML, UTF-16 offsets, entities and duplicate labels across sections", () => {
  const blocks = correctionBlocks(body);
  assert.equal(blocks[0].text, "🧭 A & B");
  assert.equal(blocks[0].section, -1);
  assert.equal(body.slice(blocks[0].id, blocks[0].end), "🧭 A &amp; B ");
  const duplicates = blocks.filter(b => b.text === "Poring");
  assert.equal(duplicates.length, 3);
  assert.deepEqual(duplicates.map(b => b.id), Array.from(body.matchAll(/Poring/g), m => m.index));
  assert.deepEqual(duplicates.map(b => b.section), [body.indexOf("<h2>"), body.indexOf("<h2>"), body.indexOf("<h3>")]);
  assert.equal(duplicates[1].sectionLabel, "Botín raro");
  assert.equal(blocks.find(b => b.text === "100%")?.section, duplicates[1].section);
});

test("navi, controls and generated captions are not editable, even via a direct request", () => {
  const html = '<nav>next</nav><button>copy</button><summary>details</summary><code>cmd</code>' +
    '<span><span>town</span><span>3</span><span>4</span></span><span>Texto</span>' +
    '<figure><img alt="icon"><figcaption class="booster-premium-note">Premium</figcaption></figure>';
  const blocks = correctionBlocks(html, { coordinates: [[0, ["town", "3", "4"]]] });
  assert.deepEqual(blocks.map(block => block.text), ["Texto"]);
});

test("rendered headings and editable hosts match the same source positions after layout", () => {
  const blocks = correctionBlocks(body);
  const html = renderToStaticMarkup(createElement(Markdown, {
    children: body, rehypePlugins: [
      rehypeRaw, rehypeSanitize,
      [layoutWikiContent, { locale: "es", infoboxes: [], index: "Índice", start: "Inicio", details: "Ficha", overview: "Vista", mount: "Montura" }],
      [markCorrections, { blocks, edit: "Editar" }],
    ],
  }));
  assert.deepEqual(Array.from(html.matchAll(/data-block="(\d+)"/g), m => Number(m[1])), blocks.map(b => b.id));
  assert.deepEqual(Array.from(html.matchAll(/data-edit="(\d+)"/g), m => Number(m[1])), [body.indexOf("<h2>"), body.indexOf("<h3>")]);
  assert.match(html, /<a href="\/wiki\/58"><span data-block="\d+" data-section="\d+">Poring<\/span><\/a>/);
  assert.doesNotMatch(html, /contenteditable|<nav[^>]*>.*data-block.*<\/nav>/i);
});

test("draft updates are isolated per language, reversible and bounded", () => {
  assert.notEqual(draftKey({ articleId: 1, locale: "es" }), draftKey({ articleId: 1, locale: "en" }));
  const first = editText([], 12, "Poring", " Póring ");
  const both = editText(first, 2, "Poring", "Porings");
  assert.equal(validChanges(both), true);
  assert.deepEqual(editText(both, 2, "Poring", "Poring"), first);
  assert.equal(validChanges(editText(both, 2, "Poring", " ")), false);
  assert.equal(validChanges(editText(both, 2, "Poring", "x".repeat(4001))), false);
  assert.equal(validChanges(Array(51).fill(first[0])), false);
  assert.equal(validChanges([]), false);
});

test("change highlighting keeps unchanged surrounding words and punctuation", () => {
  assert.deepEqual(difference({ before: "Obtén 100% de EXP", after: "Obtén 90% de EXP" }),
    { prefix: "Obtén ", removed: "100", added: "90", suffix: "% de EXP" });
  assert.deepEqual(difference({ before: "A B", after: "A más B" }),
    { prefix: "A ", removed: "", added: "más ", suffix: "B" });
});
