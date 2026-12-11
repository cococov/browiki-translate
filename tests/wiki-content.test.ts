import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import type { Element, ElementContent, Root } from "hast";
import { getEntry, getTranslation } from "../src/lib/catalog.ts";
import { getInfoboxes, getRevisionDate } from "../src/lib/article-revisions.ts";
import { getNavigation, getNavigationLabel, getPresentation } from "../src/lib/article-presentation.ts";
import { copy, type ReadingLocale } from "../src/lib/locales.ts";
import { layoutWikiContent } from "../src/lib/wiki-content.ts";

const txt = (value: string): ElementContent => ({ type: "text", value });
const el = (tagName: string, children: ElementContent[] = [], properties: Element["properties"] = {}): Element =>
  ({ type: "element", tagName, properties, children });
const table = (...rows: Element[]) => el("table", [el("tbody", rows)]);
const row = (...cells: Element[]) => el("tr", cells);
const cell = (...children: ElementContent[]) => el("td", children);
const link = (href: string, label: string) => el("a", [txt(label)], { href });

function visit(root: Element | Root): Element[] {
  return root.children.flatMap(child => child.type === "element" ? [child, ...visit(child)] : []);
}

function arrange(tree: Root, infoboxes: number[] = [0], locale: ReadingLocale = "es") {
  layoutWikiContent({
    locale, infoboxes, index: "En esta página", start: "Inicio",
    details: "Ficha", overview: "Información", mount: "Montura",
  })(tree);
  return visit(tree);
}

test("layout preserves heading fragments, extracts the source infobox, and preserves regular tables", () => {
  const heading = el("h2", [el("span", [txt("Habilidades")], { id: "user-content-Habilidades" })]);
  const info = table(row(cell(txt("Resumen de la clase"))));
  const normal = table(row(cell(txt("Dato"))));
  const tree: Root = { type: "root", children: [el("div", [info, heading, normal])] };
  const nodes = arrange(tree);

  const aside = nodes.find(node => node.tagName === "aside");
  assert.ok(aside);
  assert.ok(visit(aside).includes(info));
  assert.ok(!visit(aside).includes(normal));
  assert.equal(nodes.filter(node => node.tagName === "table").length, 2);
  const contents = nodes.find(node => node.tagName === "nav");
  assert.ok(contents);
  assert.ok(visit(contents).some(node => node.properties.href === "#user-content-Habilidades"));
  assert.ok(visit(contents).some(node => node.properties.href === "#wiki-details"));
});

test("standalone availability marks in tables have distinct styling hooks", () => {
  const positive = cell(el("span", [txt(" ✔ ")]));
  const negative = cell(txt("✘"));
  const description = cell(txt("✔ Disponible"));
  const tree: Root = { type: "root", children: [table(row(positive, negative, description))] };
  arrange(tree, []);
  assert.equal(positive.properties.dataWikiMark, "positive");
  assert.equal(negative.properties.dataWikiMark, "negative");
  assert.equal(description.properties.dataWikiMark, undefined);
});

test("numeric table intervals receive a hook to keep their bounds together", () => {
  const points = cell(txt("100-299"));
  const quantity = cell(txt("2 ~ 5"));
  const prose = cell(txt("Stage 1–2 rewards"));
  const tree: Root = { type: "root", children: [table(row(points, quantity, prose))] };
  arrange(tree, []);
  assert.equal(points.properties.dataWikiRange, true);
  assert.equal(quantity.properties.dataWikiRange, true);
  assert.equal(prose.properties.dataWikiRange, undefined);
});

test("only the Booster Automatron figure gets the localized Premium restriction", () => {
  for (const locale of ["es", "en"] as const) {
    const { contents: index, top: start, details, overview, mount } = copy[locale];
    function renderArticle(id: number) {
      const file = getTranslation(id, locale)?.htmlFile;
      assert.ok(file);
      const html = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
      const rendered = renderToStaticMarkup(createElement(Markdown, {
        children: html,
        rehypePlugins: [rehypeRaw, [layoutWikiContent, { locale, infoboxes: [], index, start, details, overview, mount }]],
      }));
      return { html, rendered };
    }
    const { html, rendered } = renderArticle(10050);
    const note = locale === "es" ? "El equipo Automatron de apoyo es exclusivo de Booster Premium."
      : "Automatron support equipment is exclusive to Premium Booster.";
    assert.equal(rendered.split(note).length - 1, 1);
    assert.ok(!renderArticle(10097).rendered.includes(note));
    assert.ok(rendered.includes(`/Autobost.png"/></span><figcaption class="booster-premium-note">${note}</figcaption>`));
    assert.ok(rendered.includes('/Ilubost.png"/></span><figcaption></figcaption>'));
    const items = /href="[^"]*\/database\/item\/[^"]*"/g;
    assert.deepEqual(rendered.match(items), html.match(items));
  }
});

test("the Booster restriction requires both support figures and an empty caption", () => {
  const figure = (path: string, caption: Element) => el("figure", [
    el("span", [el("img", [], { src: "https://media.browiki.org/" + path })]), caption,
  ]);
  const original = el("figcaption", [txt("Original")]);
  const empty = el("figcaption");
  const pair = row(cell(figure("9/99/Ilubost.png", el("figcaption"))), cell(figure("3/34/Autobost.png", original)));
  const single = row(cell(figure("3/34/Autobost.png", empty)));
  arrange({ type: "root", children: [table(pair), table(single)] }, []);
  assert.deepEqual(original.children, [txt("Original")]);
  assert.deepEqual(empty.children, []);
});

test("source-aligned figures keep their placement after an introductory note", () => {
  const note = el("div", [txt("Nota sobre este clan")]);
  const image = el("img", [], { src: "https://media.browiki.org/example.jpg" });
  const figure = el("figure", [image, el("figcaption")]);
  const spacer = el("p", [el("br")]);
  const introduction = el("p", [el("br"), txt("Los clanes reúnen a varios personajes."), el("br"), txt("Más información.")]);
  const other = el("figure", [image, el("figcaption", [txt("Una captura")])]);
  const section = el("div", [note, figure, spacer, introduction, el("h2", [txt("Información")]), other]);
  const tree: Root = { type: "root", children: [section] };
  layoutWikiContent({
    locale: "es", infoboxes: [], index: "En esta página", start: "Inicio",
    details: "Ficha", overview: "Información", mount: "Montura", presentation: { rightFigures: [0] },
  })(tree);
  assert.deepEqual(figure.properties.className, ["wiki-right-figure"]);
  assert.equal(section.children[0], note);
  assert.equal(section.children[2], introduction);
  assert.deepEqual(introduction.children, [txt("Los clanes reúnen a varios personajes."), el("br"), txt("Más información.")]);
  assert.equal(other.properties.className, undefined);
});

test("the Clan and Party revisions record the right-aligned introductory image", () => {
  for (const id of [97, 98]) {
    const edition = getTranslation(id, "es");
    assert.ok(edition);
    assert.deepEqual(getPresentation(edition.sourceRevision).rightFigures, [0]);
  }
});

test("copyable titles keep existing IDs and distinguish repeated or reserved headings", () => {
  const first = el("h2", [el("span", [txt("Équipo")], { id: "user-content-Equipamento" })]);
  const second = el("h3", [txt("Equipo")], { id: "old-section" });
  const nearby = el("p", [txt("Existing target")], { id: "equipo" });
  const nodes = arrange({ type: "root", children: [first, second, nearby] }, []);
  const controls = nodes.filter(node => node.tagName === "button");
  assert.deepEqual(controls.map(node => node.properties.dataHeadingLink), ["equipo-2", "equipo-3"]);
  assert.ok(nodes.some(node => node.properties.id === "user-content-Equipamento"));
  assert.ok(nodes.some(node => node.properties.id === "old-section"));
  assert.ok(nodes.some(node => node.properties.id === "equipo-2"));
  assert.ok(nodes.some(node => node.properties.id === "equipo-3"));
});

test("source item panels start closed and keep each bonus pool in one table", () => {
  const href = "https://www.divine-pride.net/database/item/23720/";
  const bonuses = Array.from({ length: 13 }, (_, i) => row(cell(txt(`DEF +${i}`)), cell(txt(`${i}%`))));
  const pool = table(
    row(el("th", [txt("Items")]), el("th", [txt("1st bonus")]), el("th", [txt("Chance")])),
    row(el("td", [txt("Shadow equipment")], { rowSpan: 14 })), ...bonuses,
  );
  const card = table(row(cell(link(href, "Shadow enchanter"))), row(cell(pool)));
  const unmarked = table(row(cell(link(href, "Other item"))), row(cell(table(row(cell(txt("Other bonus")))))));
  const tree: Root = { type: "root", children: [card, unmarked] };
  layoutWikiContent({
    locale: "en", infoboxes: [], index: "On this page", start: "Overview",
    details: "Quick facts", overview: "Details", mount: "Mount", presentation: { collapsedTables: [0] },
  })(tree);
  const nodes = visit(tree);
  const panel = nodes.find(node => node.properties.className?.toString() === "wiki-item-panel");
  assert.ok(panel);
  assert.equal(panel.properties.open, undefined);
  assert.deepEqual(visit(panel).filter(node => node.tagName === "table"), [pool]);
  const headers = visit(panel).filter(node => node.tagName === "th");
  assert.deepEqual(headers.flatMap(node => node.children), [txt("Items"), txt("1st bonus"), txt("Chance")]);
  assert.deepEqual(visit(panel).filter(node => bonuses.includes(node)), bonuses);
  assert.ok(visit(panel).some(node => node.properties.href === href));
  assert.ok(nodes.includes(unmarked));
});

test("reform panels use the group title and icon while retaining item links in the table", () => {
  const href = "https://www.divine-pride.net/database/item/500024/";
  const icon = el("img", [], { src: "https://static.divine-pride.net/images/items/item/500024.png" });
  const heading = row(el("td", [icon, link(href, "Armas Grises")], { colSpan: 2 }));
  const labels = row(el("th", [txt("Objeto original")]), el("th", [txt("Objeto reformado")]));
  const item = link(href, "Espada Gris-AD");
  const source = table(heading, labels, row(cell(txt("Espada Gris")), cell(item)));
  const tree: Root = { type: "root", children: [source] };
  layoutWikiContent({
    locale: "es", infoboxes: [], index: "En esta página", start: "Inicio",
    details: "Ficha", overview: "Información", mount: "Montura", presentation: { sectionTables: [0] },
  })(tree);
  const panel = visit(tree).find(node => node.properties.className?.toString() === "wiki-item-panel");
  assert.ok(panel);
  assert.equal(panel.properties.open, undefined);
  const summary = visit(panel).find(node => node.tagName === "summary");
  assert.ok(summary);
  assert.deepEqual(visit(summary)[0]?.children, [icon, txt("Armas Grises")]);
  assert.ok(!visit(summary).some(node => node.tagName === "a"));
  assert.ok(visit(panel).includes(labels));
  assert.ok(visit(panel).includes(item));
  assert.ok(!visit(panel).includes(heading));
});

test("the episode footer pairs its banner with an ordered navigation and highlights the next episode", () => {
  const ids = [2243, 7229, 8380, 8933, 10054, 10957, 11849];
  const banner = el("img", [], { src: "https://media.browiki.org/0/0a/SagaEpisodios.png", width: 750, height: 89 });
  const roadmap = el("table", [
    el("caption", [el("span", [banner])]),
    el("tbody", [row(), row(...ids.map(id => cell(id === 11849 ? el("a", [txt("Issgard")]) : link(`/wiki/${id}`, "Episode"))))]),
  ]);
  const notice = el("li", [el("span", [txt("Próximo episodio: Episodio 20: El Inmortal")])]);
  const nodes = arrange({ type: "root", children: [el("ul", [notice]), roadmap] }, []);

  const navigation = nodes.find(node => node.properties.ariaLabel === "Episodios");
  assert.ok(navigation);
  assert.equal(visit(navigation).find(node => node.tagName === "img")?.properties.src, banner.properties.src);
  assert.deepEqual(visit(navigation).filter(node => node.tagName === "a").map(node => node.properties.href),
    ids.slice(0, -1).map(id => `/wiki/${id}`));
  assert.ok(visit(navigation).some(node => node.properties.ariaCurrent === "page"));
  assert.ok(!nodes.includes(roadmap));
  assert.deepEqual(notice.properties.className, ["wiki-next-episode"]);
  assert.deepEqual(visit(notice).find(node => node.tagName === "strong")?.children, [txt("Episodio 20: El Inmortal")]);
});

test("item names come from linked LATAM IDs while illustrative equipment and unknown IDs retain their labels", () => {
  const potion = link("http://www.divine-pride.net/database/item/501/", "Red Potion");
  const unknown = link("http://www.divine-pride.net/database/item/999999999/", "Sin traducción");
  const external = link("https://example.com/database/item/501/", "Otra base");
  const shield = link("http://www.divine-pride.net/database/item/2103/", "Cubierta");
  const gear = table(row(el("th", [link("/wiki/1834", "Vel. de ataque")])), row(cell(shield)));
  arrange({ type: "root", children: [el("p", [potion, unknown, external]), gear] }, []);
  assert.deepEqual(potion.children, [txt("Poción Roja")]);
  assert.deepEqual(unknown.children, [txt("Sin traducción")]);
  assert.deepEqual(external.children, [txt("Otra base")]);
  assert.deepEqual(shield.children.at(-1), txt("Escudo"));
  assert.ok(visit(shield).some(node => node.properties.src === "https://static.divine-pride.net/images/items/item/2103.png"));
  assert.equal(potion.properties.href, "http://www.divine-pride.net/database/item/501/");
});

test("weapon family labels retain their source icons and individual item links retain their item names", () => {
  const href = "https://www.divine-pride.net/database/item/100742";
  const family = link(href, "Armas Primordiales");
  const box = link(href, "Primordial Weapon Box");
  const icon = el("img", [], { src: "https://static.divine-pride.net/images/items/item/620004.png" });
  const grid = table(row(cell(icon, family)), row(cell(box)));
  const nodes = arrange({ type: "root", children: [grid] }, []);

  assert.deepEqual(family.children, [txt("Armas Primordiales")]);
  assert.ok(nodes.includes(icon));
  assert.deepEqual(box.children.at(-1), txt("Caja de Armas Primordiales"));
});

test("published revisions have their own source date and recorded infobox positions", () => {
  const entry = getEntry(10305);
  assert.ok(entry);
  const edition = getTranslation(entry.id, "es");
  assert.ok(edition);
  assert.match(getRevisionDate(edition.sourceRevision) ?? "", /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(getInfoboxes(edition.sourceRevision), [0]);
  assert.equal(getRevisionDate(0), undefined);
});

test("the job navigation keeps expanded jobs grouped under the source tier labels", () => {
  const edition = getTranslation(8556, "es");
  assert.ok(edition);
  const jobs = getNavigation(getPresentation(edition.sourceRevision)).find(box => box.title === "Classes de Ragnarök Online");
  const expanded = jobs?.groups.at(-1);
  assert.ok(expanded && "rows" in expanded);
  assert.equal(getNavigationLabel(expanded.label, "es"), "Clases expandidas");
  assert.equal(getNavigationLabel(expanded.label, "en"), "Expanded Jobs");
  assert.deepEqual(expanded.rows.map(row => getNavigationLabel(row.label, "es")), ["½", "3", "4"]);
  assert.deepEqual(expanded.rows.map(row => getNavigationLabel(row.label, "en")), ["½", "3", "4"]);
  assert.ok(expanded.rows[1].links.some(([id]) => id === 8556));
});

test("the glossary builds its index from the heading IDs and retains the symbol anchor", () => {
  const links = [..."ABCDEFGHZO#"].map(letter => link(`#${letter}`, "translated"));
  const legacyIndex = table(row(el("th", [el("p", links)])));
  const headings = [["A", "to"], ["E", "and"], ["O", "the"], ["Y", "Y"], ["#", "#"]].map(([id, label]) =>
    el("h2", [...(id === "#" ? [el("span", [], { id: "user-content-.23" })] : []),
      el("span", [txt(label)], { id: `user-content-${id}` })]));
  const tree: Root = { type: "root", children: [legacyIndex, ...headings] };
  layoutWikiContent({
    locale: "en", alphabetical: true, infoboxes: [], index: "On this page", start: "Overview",
    details: "Quick facts", overview: "Details", mount: "Mount",
  })(tree);

  const index = visit(tree).find(node => node.properties.ariaLabel === "Alphabetical index");
  assert.ok(index);
  const indexLinks = visit(index).filter(node => node.tagName === "a");
  assert.deepEqual(indexLinks.map(node => node.children), ["A", "E", "O", "Y", "#"].map(letter => [txt(letter)]));
  assert.deepEqual(indexLinks.map(node => node.properties.href), ["A", "E", "O", "Y", "%23"].map(letter => `#user-content-${letter}`));
  assert.deepEqual(headings[0].children[0], el("span", [txt("A")], { id: "user-content-A" }));
  assert.ok(!visit(tree).includes(legacyIndex));
});

test("wiki markup restores coordinates, table tints and spaces around links", () => {
  const tower = link("/wiki/11047", "Torre sin fin");
  const coordinates = el("span", [el("span", [txt("alberta")]), el("span", [txt("214")]), el("span", [txt("78")])]);
  const emphasis = el("span", [txt("Salud")]);
  const health = el("th", [emphasis]);
  const tree: Root = { type: "root", children: [el("p", [tower, txt("Naght Sieger"), coordinates]), table(row(health, cell(txt("200"))))] };
  layoutWikiContent({
    locale: "es", infoboxes: [], index: "En esta página", start: "Inicio", details: "Ficha", overview: "Guía",
    mount: "Montura", presentation: { coordinates: [[0, ["alberta", "214", "78"]]], tints: [[1, "teal"]], inks: [[4, "rose"]] },
  })(tree);
  const lead = visit(tree).find(node => node.tagName === "p");
  assert.deepEqual(lead?.children[1], txt(" Naght Sieger"));
  assert.equal(coordinates.properties.dataWikiNavi, "alberta 214 78");
  assert.equal(emphasis.properties.dataWikiInk, "rose");
  assert.equal(health.properties.dataWikiTint, "teal");
});

test("linked objects reuse adjacent icons without duplicating them", () => {
  const prior = el("img", [], { src: "https://static.divine-pride.net/images/items/item/501.png" });
  const potion = link("https://www.divine-pride.net/database/item/501/", "Poción Roja");
  const item = link("https://www.divine-pride.net/database/item/645/", "Poción Concentración");
  const tree: Root = { type: "root", children: [el("ul", [el("li", [prior, txt(" 2 "), potion]), el("li", [item])])] };
  arrange(tree, []);
  assert.equal(visit(potion).length, 0);
  assert.equal(visit(item).filter(node => node.tagName === "img").length, 1);
});

test("equipment routes align normalized ranges and preserve each alternative link", () => {
  const eden = link("/wiki/111", "Equipment of Eden");
  const honor = link("/wiki/9090", "Equipment of Honor");
  const boots = link("/wiki/9684#Itens_Temporais", "The temporary boats");
  const title = el("b", [txt("Basic Routes of Equipment:")]);
  const first = el("li", [txt("[Number 1 to 100] "), eden]);
  const second = el("li", [txt("[Number of 100 ~ 150] "), honor, txt(" / "), boots]);
  const route = el("ul", [first, second]);
  arrange({ type: "root", children: [el("p", [title]), route] }, [], "en");

  assert.deepEqual(route.properties.className, ["wiki-aligned-list", "wiki-level-list"]);
  assert.deepEqual(title.children, [txt("Equipment Progression")]);
  assert.deepEqual(first.children, [
    el("span", [txt("Lv. 1–100")], { className: ["wiki-list-label"] }),
    el("div", [eden], { className: ["wiki-list-content"] }),
  ]);
  assert.deepEqual(second.children[0], el("span", [txt("Lv. 100–150")], { className: ["wiki-list-label"] }));
  assert.deepEqual(second.children[1], el("div", [honor, boots], { className: ["wiki-list-content", "wiki-list-options"] }));
  assert.deepEqual(boots.children, [txt("Temporal Boots")]);
  assert.equal(boots.properties.href, "/wiki/9684#Itens_Temporais");
});

test("aligned quantity lists keep icons and nested details and leave mixed prose intact", () => {
  const icon = el("img", [], { src: "https://static.divine-pride.net/images/items/item/501.png" });
  const potion = link("https://www.divine-pride.net/database/item/501/", "Poción Roja");
  const note = el("ul", [el("li", [txt("Recompensa diaria")])]);
  const first = el("li", [icon, txt("10x "), potion, note]);
  const list = el("ul", [first, el("li", [txt("5.000 "), link("/wiki/1831", "EXP")])]);
  const prose = el("ul", [el("li", [txt("2 "), link("/wiki/66", "atributos")]), el("li", [txt("Otros efectos")])]);
  arrange({ type: "root", children: [list, prose] }, []);

  assert.deepEqual(list.properties.className, ["wiki-aligned-list", "wiki-quantity-list"]);
  assert.deepEqual(first.children, [
    el("span", [txt("10×")], { className: ["wiki-list-label"] }),
    el("div", [icon, potion, note], { className: ["wiki-list-content"] }),
  ]);
  assert.equal(prose.properties.className, undefined);
  assert.deepEqual(prose.children[0], el("li", [txt("2 "), link("/wiki/66", "atributos")]));
});

test("item links keep the authored quantity, refinements, slots, plurals and contextual labels", () => {
  const labels = [
    ["1000405", "8 Fragmentos de Amatista"],
    ["6909", "3 Miaufrutos"],
    ["100023", "Joyas Ancestrales de Poder"],
    ["2354", "+9 Armadura de Goibne [1]"],
    ["12202", "30 minutos"],
    ["501", "Dale una de estas pociones"],
  ];
  const links = labels.map(([id, label]) => link(`https://www.divine-pride.net/database/item/${id}/`, label));
  arrange({ type: "root", children: [el("p", [...links])] }, []);
  assert.deepEqual(links.map(node => node.children.at(-1)), labels.map(([, label]) => txt(label)));
});

test("a corrected section keeps its old translated anchor when another heading takes its former name", () => {
  const first = el("h2", [el("span", [txt("Etapas")], { id: "user-content-Fases" })]);
  const corrected = el("h2", [el("span", [txt("Requisitos")], { id: "user-content-Requisitos" })]);
  const tree: Root = { type: "root", children: [first, corrected] };
  layoutWikiContent({
    locale: "es", infoboxes: [], index: "Índice", start: "Inicio", details: "Ficha",
    overview: "Resumen", mount: "Montura", previousHeadings: { "user-content-Requisitos": ["etapas"] },
  })(tree);
  assert.equal(first.properties.dataHeading, "etapas-2");
  assert.equal(corrected.properties.dataHeading, "requisitos");
  assert.equal(visit(corrected).filter(node => node.properties.id === "etapas").length, 1);
});
