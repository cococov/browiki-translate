import assert from "node:assert/strict";
import test from "node:test";
import { articlePath, entries, entryPath, getEntry, getPublishedArticles, getReference, getTitle, getTranslation, home, pageSize, searchCatalog, sourceUrl } from "../src/lib/catalog.ts";
import { readingLocales } from "../src/lib/locales.ts";

test("page IDs are unique and the source is the LATAM wiki", () => {
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length);
  assert.equal(home.title, "Página principal");
  assert.equal(articlePath("pt", home.id), "/pt");
  assert.equal(sourceUrl(home), "https://browiki.org/wiki/P%C3%A1gina_principal");
  assert.equal(getEntry("999999999"), undefined);
});

test("search handles accents, translated titles and Portuguese aliases", () => {
  assert.equal(searchCatalog("es", "GRUPO DEL EDEN", 1).results[0]?.entry.id, 88);
  assert.equal(searchCatalog("en", "stats", 1).results[0]?.entry.id, 66);
  assert.equal(searchCatalog("es", "instancias", 1).results[0]?.entry.id, 89);
  assert.ok(searchCatalog("es", "Refino", 1).results.some(result => result.entry.id === 103));
  assert.equal(searchCatalog("es", "Propriedade", 1).results[0]?.entry.id, 77);
  assert.equal(searchCatalog("en", "zxq404unmatchedgg", 1).total, 0);
});

test("pagination clamps out-of-range input", () => {
  const first = searchCatalog("es", "", -1);
  const last = searchCatalog("es", "", Number.MAX_SAFE_INTEGER);
  assert.equal(first.page, 1);
  assert.equal(first.results.length, pageSize);
  assert.equal(last.page, first.pageCount);
  assert.equal(last.start + last.results.length, first.total);
});

test("all locales share the article ID and Portuguese keeps the source title", () => {
  const entry = getEntry(89)!;
  assert.equal(articlePath("en", entry.id), "/en/wiki/89");
  assert.equal(articlePath("pt", entry.id), "/pt/wiki/89");
  assert.equal(getTitle(entry, "pt"), "Instâncias");
  assert.equal(getReference(entry.id, "en")?.title, "Instances");
  assert.equal(sourceUrl(entry), "https://browiki.org/wiki/Inst%C3%A2ncias");
});

test("the build only selects articles with an edition in the requested reading language", () => {
  for (const locale of readingLocales) {
    const published = new Set(getPublishedArticles(locale).map(({ id }) => id));
    assert.ok(published.has(66));
    assert.ok(!published.has(home.id));
    for (const { id } of entries) {
      if (id === home.id) continue;
      assert.equal(published.has(id), Boolean(getReference(id, locale) || getTranslation(id, locale)));
    }
  }
});

test("resolved equipment aliases lead to the relevant localized article section", () => {
  const equipment = getEntry(2066)!;
  assert.equal(entryPath("es", equipment), "/es/wiki/72#Equipamentos");
  assert.equal(entryPath("en", equipment, "Armas"), "/en/wiki/72#Armas");
  assert.equal(entryPath("pt", equipment), "/pt/wiki/2066");
  const result = searchCatalog("es", "Equipamento", 1).results[0];
  assert.equal(entryPath("es", result.linkEntry), "/es/wiki/72#Equipamentos");
  assert.equal(entryPath("en", getEntry(1820)!), "/en/wiki/66#Velocidade_de_Ataque");
  assert.equal(entryPath("es", getEntry(6378)!), "/es/wiki/72#Equipamentos");
  assert.equal(entryPath("en", getEntry(7748)!), "/en/wiki/6892#Ferimento_Cr%C3%ADtico");
  assert.equal(entryPath("es", getEntry(10745)!), "/es/wiki/10275#Est%C3%A2mina");
});
