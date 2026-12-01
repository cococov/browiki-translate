import assert from "node:assert/strict";
import test from "node:test";
import type { Element, ElementContent, Root } from "hast";
import { getEntry, getTranslation } from "../src/lib/catalog.ts";
import { getInfoboxes, getRevisionDate } from "../src/lib/article-revisions.ts";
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

function arrange(tree: Root, infoboxes: number[] = [0]) {
  layoutWikiContent({
    locale: "es", infoboxes, index: "En esta página", start: "Inicio",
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

test("item names come from linked LATAM IDs while illustrative equipment and unknown IDs retain their labels", () => {
  const potion = link("http://www.divine-pride.net/database/item/501/", "Póción Rojiza");
  const unknown = link("http://www.divine-pride.net/database/item/999999999/", "Sin traducción");
  const external = link("https://example.com/database/item/501/", "Otra base");
  const shield = link("http://www.divine-pride.net/database/item/2103/", "Cubierta");
  const gear = table(row(el("th", [link("/wiki/1834", "Vel. de ataque")])), row(cell(shield)));
  arrange({ type: "root", children: [el("p", [potion, unknown, external]), gear] }, []);
  assert.deepEqual(potion.children, [txt("Poción Roja")]);
  assert.deepEqual(unknown.children, [txt("Sin traducción")]);
  assert.deepEqual(external.children, [txt("Otra base")]);
  assert.deepEqual(shield.children, [txt("Escudo")]);
  assert.equal(potion.properties.href, "http://www.divine-pride.net/database/item/501/");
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
