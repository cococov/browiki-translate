import assert from "node:assert/strict";
import test from "node:test";
import names from "../data/search-game-names.json" with { type: "json" };
import { articleLanguages, articlePath, articleSegment, editionKind, entries, entryPath, getEntry, getEntryBySegment, getPublishedArticles, getReference, getTitle, getTranslation, home, pageSize, searchCatalog, sourceUrl } from "../src/lib/catalog.ts";
import { copy, readingLocales } from "../src/lib/locales.ts";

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

test("all locales use the English title in article paths and retain numeric lookup", () => {
  const entry = getEntry(89)!;
  assert.equal(articlePath("en", entry.id), "/en/wiki/instances");
  assert.equal(articlePath("pt", entry.id), "/pt/wiki/instances");
  assert.equal(getTitle(entry, "pt"), "Instâncias");
  assert.equal(getReference(entry.id, "en")?.title, "Instances");
  assert.equal(sourceUrl(entry), "https://browiki.org/wiki/Inst%C3%A2ncias");
  for (const locale of ["es", "en", "pt"] as const) {
    assert.equal(articlePath(locale, 10939), `/${locale}/wiki/reform`);
  }
  assert.equal(getTitle(getEntry(10939)!, "en"), "Reform");
  assert.equal(getEntryBySegment("talented"), getEntry(10275));
  assert.equal(getEntryBySegment("reform"), getEntryBySegment("10939"));
  assert.equal(getEntryBySegment("the-real-clans"), getEntryBySegment("royal-clans"));
  assert.equal(getEntryBySegment("royal-clans"), getEntry(6752));
  assert.equal(getEntryBySegment("the-empire-war"), getEntryBySegment("war-of-emperium"));
  assert.equal(getEntryBySegment("war-of-emperium"), getEntry(96));
  assert.equal(getEntryBySegment("instances"), entry);
  assert.equal(getEntryBySegment("19~11878"), getEntry(11878));
  assert.equal(getEntryBySegment("404-missing"), undefined);
  assert.equal(new Set(entries.map(({ id }) => articleSegment(id))).size, entries.length);
  for (const entry of entries) assert.equal(getEntryBySegment(articleSegment(entry.id)), entry);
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

test("language alternates pair canonical editions and use Spanish as the home fallback", () => {
  assert.deepEqual(articleLanguages(97), {
    es: "https://wiki.rolatools.com/es/wiki/guild",
    en: "https://wiki.rolatools.com/en/wiki/guild",
  });
  assert.deepEqual(articleLanguages(home.id), {
    es: "https://wiki.rolatools.com/es",
    en: "https://wiki.rolatools.com/en",
    "x-default": "https://wiki.rolatools.com/es",
  });
  assert.equal(articleLanguages(2066), undefined);
});

test("resolved equipment aliases lead to the relevant localized article section", () => {
  const equipment = getEntry(2066)!;
  assert.equal(entryPath("es", equipment), "/es/wiki/items#Equipamentos");
  assert.equal(entryPath("en", equipment, "Armas"), "/en/wiki/items#Armas");
  assert.equal(entryPath("pt", equipment), "/pt/wiki/items#Equipamentos");
  const result = searchCatalog("es", "Equipamento", 1).results[0];
  assert.equal(entryPath("es", result.linkEntry), "/es/wiki/items#Equipamentos");
  assert.equal(entryPath("en", getEntry(1820)!), "/en/wiki/stats#Velocidade_de_Ataque");
  assert.equal(entryPath("es", getEntry(6378)!), "/es/wiki/items#Equipamentos");
  assert.equal(entryPath("en", getEntry(7748)!), "/en/wiki/mortal-wound#Ferimento_Cr%C3%ADtico");
  assert.equal(entryPath("es", getEntry(10745)!), "/es/wiki/talents#Est%C3%A2mina");
  assert.equal(entryPath("en", getEntry(96)!, "Terceira_Edição"), "/en/wiki/war-of-emperium#Guerra_do_Emperium%3A_Terceira_Edi%C3%A7%C3%A3o");
});

test("exact names in any catalog language rank ahead of partial results", () => {
  for (const locale of readingLocales) {
    for (const query of ["Catnip Meteor", "CN Meteor", "Meteoro de Gatera", "Meteoros de Nepeta"]) {
      assert.equal(searchCatalog(locale, query, 1).results[0]?.entry.id, 7538);
    }
    for (const query of ["Novice", "Principiante", "Aprendizes"]) {
      assert.equal(searchCatalog(locale, query, 1).results[0]?.entry.id, 1794);
    }
    for (const query of ["Archer", "Arquero", "Arqueiros"]) {
      assert.equal(searchCatalog(locale, query, 1).results[0]?.entry.id, 1757);
    }
  }
});

test("result counts and article labels describe the actual editions", () => {
  assert.equal(copy.es.count("1–1", "1"), "1 entrada");
  assert.equal(copy.en.count("1–1", "1"), "1 entry");
  assert.equal(copy.es.count("0", "0"), "0 entradas");
  assert.equal(copy.en.count("1–24", "25"), "1–24 of 25 entries");
  assert.equal(editionKind({ automatic: true }, true), "automaticTranslation");
  assert.equal(editionKind({}, true), "reviewedTranslation");
  assert.equal(editionKind(undefined, true), "summary");
  assert.equal(editionKind(undefined, false), "sourceOnly");
});

test("full trilingual client names, tooltip variants and skill codes find the same page", () => {
  for (const locale of readingLocales) {
    for (const query of ["Esplendor", "Base avanzada de los laphines, Splendide", "Laphine Advanced Base Splendide"]) {
      assert.equal(searchCatalog(locale, query, 1).results[0]?.entry.id, 136);
    }
    for (const query of ["Rajada Congelante", "Congelación", "Frost Driver", "Frost Diver", "MG_FROSTDIVER"]) {
      assert.equal(searchCatalog(locale, query, 1).results[0]?.entry.id, 876);
    }
    for (const query of ["Tamanho", "Tamaño", "Size"]) {
      const match = searchCatalog(locale, query, 1).results.find(result => result.entry.id === 77);
      assert.ok(match);
      assert.ok(entryPath(locale, match.linkEntry, match.fragment).endsWith("#Tamanho"));
    }
  }
});

test("homonymous localized sections keep their separate destinations and distinguish the labels", () => {
  const matches = searchCatalog("es", "Silencio", 1).results.filter(result => result.entry.id === 74);
  assert.deepEqual(new Set(matches.map(result => result.fragment)), new Set(["Quietude", "Silêncio"]));
  assert.equal(new Set(matches.map(result => result.section)).size, 2);
});

test("regional clan names and the party agency menu point to their pages and section", () => {
  const clans = [
    [9901, ["Sword Clan", "Clan de la Espada", "Clã Espada Escarlate"]],
    [9902, ["Crossbow Clan", "Clan de la Ballesta", "Clã Balestra Esmeralda"]],
    [9903, ["Arc Wand Clan", "Clan del Báculo", "Clã Cajado Celeste"]],
    [9904, ["Golden Mace Clan", "Clan de la Maza Dorada", "Clã Maça Dourada"]],
  ] as const;
  for (const locale of readingLocales) {
    for (const [id, names] of clans) {
      for (const name of names) assert.equal(searchCatalog(locale, name, 1).results[0]?.entry.id, id);
    }
    for (const name of ["Adventurer Agency", "Agencia de trotamundos", "Agência de Aventura", "Billetera del aventurero"]) {
      const match = searchCatalog(locale, name, 1).results[0];
      assert.equal(match?.entry.id, 98);
      assert.equal(match?.fragment, "Agência_de_Aventuras");
    }
  }
});

test("every indexed trilingual name returns its exact page or section among the leading matches", () => {
  const expected = new Map<string, Set<string>>();
  const pages: Record<string, string[]> = names.pages;
  function add(name: string, destination: string) {
    const key = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!key) return;
    const matches = expected.get(key) ?? new Set<string>();
    matches.add(destination);
    expected.set(key, matches);
  }
  for (const entry of entries) {
    if (entry.id === home.id || entry.redirect) continue;
    for (const name of [entry.title, getTitle(entry, "en"), getTitle(entry, "es"), ...(pages[entry.id] ?? [])]) {
      add(name, String(entry.id));
    }
  }
  const sections = names.sections as unknown as Record<string, [string, string, string, string[]][]>;
  for (const [id, rows] of Object.entries(sections)) {
    for (const [fragment, , , aliases] of rows) {
      for (const name of aliases) add(name, id + "#" + fragment);
    }
  }
  for (const locale of readingLocales) {
    for (const [query, destinations] of expected) {
      const firstPage = searchCatalog(locale, query, 1).results.map(
        result => String(result.entry.id) + (result.fragment ? "#" + result.fragment : ""),
      );
      assert.ok(destinations.has(firstPage[0]), `${locale} / ${query}: first match ${firstPage[0]}`);
      for (const target of destinations) {
        assert.ok(firstPage.includes(target), `${locale} / ${query}: missing exact match ${target}`);
      }
    }
  }
});

test("player-facing names and regional variants find the tournament opponents table", () => {
  for (const locale of readingLocales) {
    for (const term of ["Kuro Akuma", "Wei", "Fei Kanabian", "Fei Canabian", "Fay Kanavion"]) {
      const result = searchCatalog(locale, term, 1).results[0];
      assert.equal(result?.entry.id, 6358);
      assert.equal(result?.fragment, "Oponentes");
    }
  }
});
