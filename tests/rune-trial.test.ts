import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { getTranslation } from "../src/lib/catalog.ts";
import { copy, type ReadingLocale } from "../src/lib/locales.ts";
import { layoutWikiContent } from "../src/lib/wiki-content.ts";

function renderArticle(id: number, locale: ReadingLocale) {
  const file = getTranslation(id, locale)?.htmlFile;
  assert.ok(file);
  const html = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
  const { contents: index, top: start, details, overview, mount } = copy[locale];
  return renderToStaticMarkup(createElement(Markdown, {
    children: html,
    rehypePlugins: [rehypeRaw, rehypeSanitize, [layoutWikiContent,
      { locale, infoboxes: [], index, start, details, overview, mount }]],
  }));
}

// LATAM furnace dialogue and in-game reference book. Position matters because bROWiki
// repeats Ehwaz for the gray diamond and the red spiral in two different tables.
const runes = [
  ["Turisus", "Yellow circle", "Círculo amarillo"],
  ["Teiwaz", "Gold circle", "Círculo dorado"],
  ["Fehu", "Silver circle", "Círculo plateado"],
  ["—", "Red circle (bROWiki", "Círculo rojo (bROWiki"],
  ["Gebo", "Yellow cone", "Cono amarillo"],
  ["Laguz", "Yellow diamond", "Diamante amarillo"],
  ["Arwez", "Gray diamond", "Diamante gris"],
  ["Kano", "Red diamond", "Diamante rojo"],
  ["Ingz", "Burgundy-red diamond", "Diamante rojo burdeos"],
  ["Ansuz", "Green circle", "Círculo verde"],
  ["Mannaz", "Green diamond", "Diamante verde"],
  ["Algiz", "Green oblique line", "Línea oblicua verde"],
  ["Pertz", "Silver spiral", "Espiral plateada"],
  ["Ehwaz", "Red spiral", "Espiral roja"],
  ["Urj", "Purple oblique line", "Línea oblicua morada"],
  ["Hagalas", "Light blue star", "Estrella azul claro"],
  ["Wunjo", "Green star", "Estrella verde"],
  ["Verkana", "Gold star", "Estrella dorada"],
  ["Dagaz", "Green spiral", "Espiral verde"],
  ["Rhydo", "Light blue oblique line", "Línea oblicua azul claro"],
  ["Isia", "Burgundy-red spiral", "Espiral rojo burdeos"],
  ["Osilia", "Burgundy-red oblique line", "Línea oblicua rojo burdeos"],
  ["Jera", "Yellow circle in the in-game book", "Espiral amarilla según el libro"],
  ["Nosiege", "Yellow fan", "Abanico amarillo"],
  ["Sowilo", "Light blue fan", "Abanico azul claro"],
] as const;

for (const locale of ["en", "es"] as const) {
  test(`rune trial renders all 25 clue and answer pairs in ${locale}`, () => {
    const html = renderArticle(2341, locale);
    const matches = Array.from(html.matchAll(/<tr\b[^>]*>\s*<td\b[^>]*>([^<]*)<\/td>\s*<td\b[^>]*>([^<]*)<\/td>\s*<\/tr>/gu),
      ([, answer, clue]) => [answer.trim(), clue.trim()]);
    const rows = matches.filter(([answer]) => runes.some(([name]) => name === answer));
    assert.equal(rows.length, runes.length);
    for (const [index, [answer, english, spanish]] of runes.entries()) {
      assert.equal(rows[index][0], answer);
      const clue = locale === "en" ? english : spanish;
      if (answer === "—" || answer === "Jera") {
        assert.ok(rows[index][1].startsWith(clue));
      } else {
        assert.equal(rows[index][1], clue);
      }
    }
  });

  test(`rune trial preserves hunt counts, key NPC names and weight limits in ${locale}`, () => {
    const text = renderArticle(2341, locale).replace(/<[^>]*>/gu, "").replace(/\s+/gu, " ");
    const terms = locale === "en" ? [
      "Cohort Captain Tigris", "Red Lotus Rune Knight Lenore", "Raven Rune Knight Belfino",
      "10 Quve", "1 Executioner", "Raydric Archer", "Create 20 runestones",
      "60 runes, 30 for attack and 30 for defense", "weapon must weigh 400 or less",
      "carried weight does not exceed 400",
    ] : [
      "Capitán Tigris", "Caballera rúnica Renoa", "Caballero rúnico Velpino",
      "10 Quve", "1 Verdugo", "Arquero Raydric", "Crea 20 piedras rúnicas",
      "60 runas, 30 de ataque y 30 de defensa", "arma debe pesar 400 o menos",
      "el peso que lleves no supere 400",
    ];
    for (const term of terms) assert.ok(text.includes(term), term);
  });

  test(`Igrid is the returning instructor and Avant receives three crystals in ${locale}`, () => {
    const text = renderArticle(2310, locale).replace(/<[^>]*>/gu, "").replace(/\s+/gu, " ");
    assert.match(text, locale === "en" ? /Return to Instructor Igrid\./u : /Vuelve a hablar con el instructor Igrid\./u);
    assert.match(text, locale === "en" ? /Give 3 Mana Crystals to Avant/u : /Entrega 3 Cristales de maná a Avant/u);
    assert.match(getTranslation(180, locale)?.description ?? "", /\bSP\b/u);
  });
}
