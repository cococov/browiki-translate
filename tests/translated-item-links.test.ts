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

function labels(html: string, id: number) {
  const links = html.matchAll(/<a\b[^>]*\bhref="[^"]*\/database\/item\/(\d+)(?:\/[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gu);
  return new Set(Array.from(links).filter(match => Number(match[1]) === id)
    .map(match => match[2].replace(/<[^>]+>/gu, "").replaceAll("&#x27;", "'").trim()));
}

test("the rendered item links in Sanctuary Purification keep the eight-fragment reward and both four-fragment quests", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(10970, locale);
    const noun = locale === "en" ? "Amethyst Fragments" : "Fragmentos de Amatista";
    assert.ok(labels(dom, 1000405).has(`8 ${noun}`));
    const text = dom.replace(/<[^>]*>/gu, " ").replace(/\s+/gu, " ");
    assert.equal(text.split(`4 ${noun}`).length - 1, 2);
  }
});

test("Random Options keeps distinct prices and plural names linked to the same item", () => {
  for (const locale of ["en", "es"] as const) {
    const html = renderArticle(6987, locale);
    const price = labels(html, 6909);
    for (const amount of [1, 2, 3]) {
      const currency = locale === "en" ? "Nyangvine" : amount === 1 ? "Miaufruto" : "Miaufrutos";
      assert.ok(price.has(`${amount} ${currency}`));
    }
    assert.ok(labels(html, 19118).has(locale === "en" ? "Poring Super Glasses (1)" : "Gafas de sol Poring (1)"));
    assert.ok(labels(html, 410233).has(locale === "en" ? "Seal of Loki (1)" : "Sello de Loki (1)"));
    const text = html.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
    assert.ok(text.includes(locale === "en" ? "SPL +1~5" : "HEC +1~5"));
    assert.ok(text.includes(locale === "en" ? "H.PLUS +3~10" : "C.EXT +3~10"));
    assert.ok(text.includes(locale === "en" ? "50.0489%" : "50,0489%"));
    const power = labels(html, 100023);
    assert.ok(power.has(locale === "en" ? "Ancestral Jewel of Power" : "Joya Ancestral de Poder"));
    assert.ok(power.has(locale === "en" ? "Ancestral Jewels of Power" : "Joyas Ancestrales de Poder"));
  }
});

test("the render preserves refine grades and exact LATAM item names imported from Portuguese aliases", () => {
  for (const locale of ["en", "es"] as const) {
    assert.ok(labels(renderArticle(9013, locale), 2354).has(locale === "en" ? "+9 Goibne's Armor" : "+9 Armadura de Goibne"));
    assert.ok(labels(renderArticle(2208, locale), 6000).has(locale === "en" ? "Ashes of Darkness" : "Cenizas de oscuridad"));
  }
});

test("both Orc weapons point to their own database records in the Orc Hero headgear quest", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(2133, locale);
    assert.ok(labels(dom, 1304).has(locale === "en" ? "Orcish Axe" : "Hacha orca"));
    assert.ok(labels(dom, 1124).has(locale === "en" ? "Orcish Sword" : "Espada orca"));
    assert.ok(!labels(dom, 909).has(locale === "en" ? "Orcish Axe" : "Hacha orca"));
  }
});

test("academy rewards link to the transportation ticket, novice supplies and storage ticket separately", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(4881, locale);
    for (const [id, en, es] of [
      [7059, "Free Ticket for Kafra Storage", "Boleto gratis para el Almacén de Kafra"],
      [7060, "Free Ticket for Kafra Transportation", "Boleto gratis para transporte de Kafra."],
      [569, "Novice Potion", "Poción para Principiantes"],
      [12324, "Novice Butterfly Wing", "Ala de Mariposa de Principiante"],
    ] as const) {
      assert.ok(labels(dom, id).size);
      if (id === 7059 || id === 7060) assert.ok(labels(dom, id).has(locale === "en" ? en : es));
    }
  }
});

test("enchantment links retain the client name and the source's verified percentage", () => {
  for (const locale of ["en", "es"] as const) {
    const stats = renderArticle(108, locale);
    for (const [id, name, stat, rate] of [[310990, "MHP 1Lv", "HP", 3], [310991, "MHP 2Lv", "HP", 5],
      [310992, "MSP 1Lv", "SP", 3], [310993, "MSP 2Lv", "SP", 5]] as const) {
      const term = locale === "en" ? `Max ${stat}` : `${stat} máx.`;
      assert.ok(labels(stats, id).has(`${name} (${term} +${rate}%)`));
    }
    assert.ok(labels(renderArticle(109, locale), 4760).has(locale === "en" ? "MATK +1 (magic damage +1%)" : "ATQM 1 (daño mágico +1%)"));
    assert.ok(labels(renderArticle(8168, locale), 25015).has(locale === "en" ?
      "EXP 1 Stone (Lower) (Monster EXP +2%)" : "Piedra de EXP 1 (Parte Inferior) (EXP de monstruos +2%)"));
  }
});

test("the old weapon and the resulting scroll keep their distinct refine levels", () => {
  const dom = renderArticle(8168, "es");
  assert.ok([...labels(dom, 100381)].some(label => /\+9.*Pergamino de Arma \+7/u.test(label)));
  assert.ok([...labels(dom, 100384)].some(label => /\+12.*Pergamino de Arma \+10/u.test(label)));
  assert.match(renderArticle(2357, "en").replace(/<[^>]+>/gu, ""), /Butcher\s*\[0\] to F\. Harrison/u);
});

test("Lukie's four freezing traps and the seven Varmeal Tickets have different item IDs", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(10102, locale);
    assert.ok(labels(dom, 1000100).has(locale === "en" ? "Freezing Traps" : "Trampas Congeladoras"));
    assert.ok(labels(dom, 1000103).size > 0);
    const text = dom.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
    assert.ok(text.includes(locale === "en" ? "4 Freezing Traps" : "4 Trampas Congeladoras"));
  }
});

test("the two fairy quest rewards link to their item IDs in the walkthrough and infobox", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(2293, locale);
    for (const id of [6081, 12814]) {
      assert.ok(dom.split(`/database/item/${id}/`).length >= 3);
    }
    assert.equal(labels(dom, 1061).size, 0);
    assert.equal(labels(dom, 12514).size, 0);
  }
});

test("quest passwords preserve the strings displayed by the regional client", () => {
  for (const locale of ["en", "es"] as const) {
    const zGang = renderArticle(2200, locale);
    assert.ok(zGang.includes("Weii arr prowd Z G gna"));
    assert.ok(zGang.includes("Aynoen hwo sspotp uys"));
    assert.ok(zGang.includes("wlil eb kckide on htier ssa!"));
    const emerald = renderArticle(2199, locale);
    assert.ok(emerald.includes(locale === "en" ? "UnlockTreasure" : "DesbloquearTesoro"));
    assert.ok(emerald.includes(locale === "en" ? "OpenSesame" : "ÁbreteSésamo"));
    const piano = renderArticle(2142, locale);
    assert.ok(piano.includes(locale === "en" ? "Where the purple dusk falls" : "Donde cae el crepúsculo púrpura"));
  }
});

test("Morgenstein and Java Dullihan show the regional mixture and dye requirements", () => {
  for (const locale of ["en", "es"] as const) {
    const html = renderArticle(2135, locale);
    const text = html.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
    assert.match(text, /1\s+Detrimindexta/u);
    assert.match(text, /0\s*×\s*Detrimindexta/u);
    assert.match(text, locale === "en" ? /0\s*×\s*Red Herbs/u : /0\s*×\s*Hierbas Rojas/u);
    assert.ok(text.includes(locale === "en" ? "3,500 Zeny" : "3.500 Zeny"));
  }
});

test("the bathroom and library quests preserve the exact regional input strings", () => {
  for (const locale of ["en", "es"] as const) {
    const bathroom = renderArticle(2221, locale);
    assert.ok(bathroom.includes(locale === "en" ? "Mother the water is flooding!" : "¡Madre, el agua se está desbordando!"));
    const library = renderArticle(2207, locale);
    assert.ok(library.includes(locale === "en" ? "The Crow of the Fate" : "El cuervo del destino"));
  }
});

test("the Sapha quest exchanges the relic item for the certification item", () => {
  for (const locale of ["en", "es"] as const) {
    const dom = renderArticle(2247, locale);
    assert.ok(labels(dom, 6308).has(locale === "en" ? "Unknown Relics" : "Reliquias desconocidas"));
    assert.ok(labels(dom, 6304).has(locale === "en" ? "Sapha Certifications" : "Certificaciones Sapha"));
    const text = dom.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
    assert.match(text, locale === "en"
      ? /30 Unknown Relics.*?11 Sapha Certifications/u
      : /30 Reliquias desconocidas.*?11 Certificaciones Sapha/u);
  }
});

test("the God item castle links both nightmare escorts and both MVPs to distinct monsters", () => {
  for (const locale of ["en", "es"] as const) {
    const html = renderArticle(2127, locale);
    const monsterLinks = [...html.matchAll(/<a\b[^>]*href="[^"]*\/database\/monster\/(\d+)\/?[^"]*"[^>]*>(.*?)<\/a>/gsu)]
      .map(([, id, content]) => [id, content.replace(/<[^>]+>/gu, "").trim()]);
    for (const [id, name] of (locale === "en"
      ? [["1989", "Hillslion"], ["1991", "Tendrilion"], ["1251", "Stormy Knight"], ["1252", "Hatii"]]
      : [["1989", "León de Montaña"], ["1991", "León Enredadera"], ["1251", "Caballero Tormentoso"], ["1252", "Hatii"]])) {
      assert.ok(monsterLinks.some(([key, text]) => key === id && text === name), id + " " + name);
    }
  }
});
