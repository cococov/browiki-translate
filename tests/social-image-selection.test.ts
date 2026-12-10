import assert from "node:assert/strict";
import { test } from "node:test";
import { selectSocialImages } from "../src/lib/social-image-selection.ts";

const host = "https://media.browiki.org";
const map = `${host}/maps/Prontera.jpg`;
const portrait = `${host}/classes/Rune_Knight.png`;
const item = "https://static.divine-pride.net/images/items/item/501.png";

test("a featured figure and an infobox rank above general article images", () => {
  const html = `
    <img src="${map}" width="600" height="400">
    <figure><img src="${portrait}" width="120" height="210"></figure>
    <table><tr><td><img src="${host}/classes/Rune_Dragon.png"></td></tr></table>
  `;
  assert.deepEqual(selectSocialImages(html, "Rune Knight", [0], [0]), [
    `${host}/classes/Rune_Dragon.png`, portrait,
  ]);
});

test("decorative and unsupported sources are skipped, with small item sprites available as a fallback", () => {
  const html = `
    <img src="https://example.org/untrusted.png">
    <img src="${host}/icons/flag.png" width="24" height="16">
    <figure><img src="${host}/SC_ico.png"></figure>
    <figure><img src="${host}/SemImagem.png"></figure>
    <img src="${host}/separator.png" width="500" height="4">
    <img src="${item}" width="24" height="24">
  `;
  assert.deepEqual(selectSocialImages(html, "Equipment"), [item]);
  assert.deepEqual(selectSocialImages("Plain text", "Equipment"), []);
});

test("Markdown illustrations are recognized and duplicate URLs are removed", () => {
  const content = `![Map](${map} "Prontera")\n<img src="${map}" width="300" height="200">`;
  assert.deepEqual(selectSocialImages(content, "Prontera"), [map]);
});

test("a screenshot ranks above a reward icon from the infobox", () => {
  const html = `<table><tr><td><img src="${item}"></td></tr></table><img src="${map}" width="300" height="170">`;
  assert.deepEqual(selectSocialImages(html, "Prontera", [0]), [map, item]);
});
