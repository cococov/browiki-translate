import assert from "node:assert/strict";
import test from "node:test";
import type { Element, Root } from "hast";
import { markItemPreviews } from "../src/lib/article-inline.ts";
import { descriptionLines, parseItemPreview, validItemId } from "../src/lib/item-preview-data.ts";

test("marks item links and standalone icons while leaving example links alone", () => {
  const icon: Element = { type: "element", tagName: "img", properties: {
    src: "https://static.divine-pride.net/images/items/item/501.png",
  }, children: [] };
  const example: Element = { type: "element", tagName: "a", properties: {
    href: "https://www.divine-pride.net/database/item/100742",
  }, children: [{ type: "text", value: "Armas Primordiales" }, structuredClone(icon)] };
  const item: Element = { type: "element", tagName: "a", properties: {
    href: "https://ro.gnjoylatam.com/es/intro/database/consumable/detail/501",
  }, children: [structuredClone(icon), { type: "text", value: "Poción Roja" }] };
  const tree: Root = { type: "root", children: [example, item, icon] };
  markItemPreviews()(tree);
  assert.equal(example.properties.dataItemId, undefined);
  assert.equal(item.properties.dataItemId, "501");
  assert.equal(icon.properties.dataItemId, "501");
  for (const child of [...item.children, ...example.children]) {
    if (child.type === "element") assert.equal(child.properties.dataItemId, undefined);
  }
});

test("uses only same-origin catalog image paths and rejects placeholder items", () => {
  const record = { kind: "item", id: 501, name: "Poción Roja", description: ["Recupera HP."], descriptionLocale: "es" };
  const iconUrl = `/assets/images/ab/${"a".repeat(64)}.webp`;
  assert.deepEqual(parseItemPreview({ ...record, illustrationUrl: "//example.com/art.webp", iconUrl }, "501")?.images, [iconUrl]);
  assert.equal(parseItemPreview({ ...record, name: "item#501" }, "501"), null);
  assert.equal(parseItemPreview(record, "502"), null);
  assert.equal(validItemId("2147483647"), true);
  for (const value of ["0", "0501", "501/path", "2147483648"]) assert.equal(validItemId(value), false);
});

test("keeps text and line separators while interpreting only Ragnarok color codes", () => {
  assert.deepEqual(descriptionLines(["^0000ffHP", "bonus^000000 <b>7</b>", "-----"]), [
    [{ text: "HP", color: "#0000ff" }],
    [{ text: "bonus", color: "#0000ff" }, { text: " <b>7</b>", color: undefined }],
    null,
  ]);
});
