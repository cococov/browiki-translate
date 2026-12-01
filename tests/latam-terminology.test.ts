import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getEntry, getTitle, getTranslation } from "../src/lib/catalog.ts";
import type { ReadingLocale } from "../src/lib/locales.ts";

function body(id: number, locale: ReadingLocale) {
  const file = getTranslation(id, locale)?.htmlFile;
  assert.ok(file);
  return readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
}

test("LATAM names are keyed to the same class, skill and instance across both reading languages", () => {
  const cases = [
    [1794, "Principiante", "Novice"],
    [10300, "Ejecutor", "Shadow Cross"],
    [849, "Golpe Fulminante", "Bash"],
    [11589, "Arena Nocturna de Geffen", "Geffen Night Arena"],
  ] as const;

  for (const [id, es, en] of cases) {
    const entry = getEntry(id);
    assert.ok(entry);
    assert.equal(getTitle(entry, "es"), es);
    assert.equal(getTitle(entry, "en"), en);
    assert.equal(getTranslation(id, "es")?.title, es);
    assert.equal(getTranslation(id, "en")?.title, en);
    assert.equal(getTitle(entry, "pt"), entry.title);
  }
});

test("the guides use LATAM class names and distinguish casting terminology from cooldown", () => {
  assert.match(body(64, "es"), /Caballero Dragón/);
  assert.match(body(64, "en"), /Dragon Knight/);
  assert.match(body(67, "es"), /Conjuración Fija y la Conjuración Variable/);
  assert.match(body(67, "es"), /Post-conjuración/);
  assert.match(body(67, "en"), /Fixed Casting and Variable Casting/);
  assert.match(body(67, "en"), /Post-cast Delay/);
  assert.match(body(89, "es"), /Arena Nocturna de Geffen/);
  assert.match(body(89, "en"), /Geffen Night Arena/);
});
