import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { articleSegment, getEntry, getEntryBySegment, getTitle, getTranslation } from "../src/lib/catalog.ts";
import type { ReadingLocale } from "../src/lib/locales.ts";

function body(id: number, locale: ReadingLocale) {
  const file = getTranslation(id, locale)?.htmlFile;
  assert.ok(file);
  return readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
}

test("Royal Clans and Clanes Reales are used in localized editions and guide links", () => {
  assert.equal(getTitle(getEntry(6752)!, "es"), "Clanes Reales");
  assert.match(getTranslation(6752, "es")?.description ?? "", /Clanes Reales/u);
  assert.ok(body(6752, "es").includes("<i>Clanes Reales</i>"));
  for (const id of [97, 96, 60]) {
    const clans = id === 96 ? "los clanes reales" : "Clanes Reales";
    assert.ok(body(id, "es").includes(`<a href="/wiki/6752">${clans}</a>`));
    assert.ok(body(id, "en").includes('<a href="/wiki/6752">Royal Clans</a>'));
  }
  assert.ok(body(6752, "en").includes('<a href="/wiki/97">Guild</a>'));
  assert.equal(getTitle(getEntry(6752)!, "en"), "Royal Clans");
  assert.match(getTranslation(6752, "en")?.description ?? "", /players who do not have a guild/u);
  assert.ok(body(6752, "en").includes('players without a <a href="/wiki/97">guild</a> meet'));
});

test("War of Emperium editions and the TE restriction use localized names", () => {
  const entry = getEntry(96)!;
  for (const [locale, title, second, third, te] of [
    ["en", "War of Emperium", "Second Edition", "Training Edition", "WoE TE"],
    ["es", "Guerra del Emperium", "Segunda edición", "Entrenamiento", "Guerra TE"],
  ] as const) {
    assert.equal(getTitle(entry, locale), title);
    const article = body(96, locale);
    assert.ok(article.includes(`>${title} — ${second}</span>`));
    assert.ok(article.includes(`>${title} — ${third}</span>`));
    assert.ok(article.includes(`<li>${te} (<span><a href="http://www.divine-pride.net/database/item/2181/">`));
    assert.ok(body(97, locale).includes(`<a href="/wiki/96">${title}</a>`));
  }
});

test("Episodes uses Gravity and links the localized socket update to Slot", () => {
  const english = body(61, "en");
  const spanish = body(61, "es");
  assert.match(english, /<i>Gravity<\/i>, updates on the Korean server/u);
  assert.match(spanish, /<i>Gravity<\/i>, los episodios/u);
  assert.match(spanish, /<a href="\/wiki\/72">objetos<\/a>/u);
  assert.match(spanish, />Bazar<\/a> de Payon/u);
  assert.ok(english.includes('Update to <a href="/wiki/2619">Slot</a> Enchant'));
  assert.ok(spanish.includes('Actualización del <a href="/wiki/2619">sistema de ranuras</a>'));
  assert.equal(articleSegment(2619), "slot");
  assert.equal(getEntryBySegment("the-slot")?.id, 2619);
  assert.equal(getTitle(getEntry(2619)!, "es"), "Slot");
  assert.match(body(4982, "es"), />Gravity Game Tech<\/a>/u);
  assert.match(body(11315, "es"), /Gravedad/u);
});

test("localized wiki blocks start with capitals and keep inline skill links intact", () => {
  for (const [locale, label, skill, difficulty] of [
    ["en", "Level of", "Relieve", "Difficulty"],
    ["es", "Nivel de", "Aliviar", "Dificultad"],
  ] as const) {
    const article = body(11047, locale);
    const skillLink = `<a href="/wiki/10110">${skill}</a>`;
    assert.ok(article.includes(`<th>${label} ${skillLink}`));
    assert.match(article, new RegExp(`<th colspan="6">${difficulty}\\s*</th>`, "u"));
    assert.ok(article.includes(` ${locale === "en" ? "the" : "el"} ${label.toLowerCase()} ${skillLink}`));
  }
  assert.ok(body(2147, "es").includes('son mortales. Si caes en uno, morirás.'));
  assert.ok(body(2147, "es").includes('>ayo_fild02</span>'));
  assert.match(body(87, "es"), /<th[^>]*>Recompensa/u);
});

test("Constellation Tower uses a single format for point bands and names the summon chance in both languages", () => {
  for (const locale of ["en", "es"] as const) {
    const article = body(11047, locale);
    const summoning = locale === "en" ? "Chance to <br>summon <i>souls</i>" : "Posibilidad de <br>invocar <i>almas</i>";
    assert.ok(article.includes(summoning));
    const stars = locale === "en" ? "In the game, the ★ appear as" : "En el juego, las ★ aparecen como";
    assert.ok(article.includes(`<li>${stars} <b>•</b></li>`));
    for (const band of ["100-299", "300-399", "400-599", "600-699", "700-799", "800-849", "850-899", "900-999"]) {
      assert.ok(article.includes(`<th>${band}\n</th>`));
    }
    assert.match(article, /<td>2 ~ 5<\/td>/u);
    assert.match(article, /<td>65%/u);
  }
});

test("the Maps guide uses the same form of address and keeps its navigation link", () => {
  const article = body(7422, "es");
  assert.ok(article.includes('Para orientarte, usa la <a href="/wiki/4883">Navegación</a>'));
  assert.match(article, /Midgard, el mundo de los humanos, es uno de los nueve mundos/);
  assert.doesNotMatch(article, /Para (?:orientarte|no perderte|no perderse), utilice/);
  assert.ok(body(7422, "en").includes('To find your way, use <a href="/wiki/4883">Navigation</a>'));
});

test("LATAM names are keyed to the same class, skill and instance across both reading languages", () => {
  const cases = [
    [1794, "Principiante", "Novice"],
    [10300, "Ejecutor", "Shadow Cross"],
    [849, "Golpe Fulminante", "Bash"],
    [7538, "Meteoro de Gatera", "Catnip Meteor"],
    [11589, "Arena Nocturna de Geffen", "Geffen Night Arena"],
    [10116, "Lluvia de meteoros", "Rain of Meteor"],
    [10117, "Ruptura terrestre", "Ground Drive"],
    [10474, "Pneumaticus Procella", "Pneumaticus Procella"],
    [11255, "Talismán del Robo de Almas", "Talisman of Soul Stealing"],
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

test("meteor skill pages keep local names, the original IDs and the correct meteorite counts", () => {
  const samples = [
    ["en", "Rain of Meteor", "Meteorites", "1 Meteorite", "8 Meteorites"],
    ["es", "Lluvia de meteoros", "Meteoritos", "1 meteorito", "8 meteoritos"],
  ] as const;

  for (const [locale, name, column, one, eight] of samples) {
    const article = body(10116, locale);
    assert.ok(article.includes(`>${name}</a>`));
    assert.ok(article.includes("/database/skill/769"));
    assert.ok(article.includes(`<th>${column}</th>`));
    assert.ok(article.includes(`rowspan="5">${one}`));
    assert.ok(article.includes(`rowspan="5">${eight}`));
    assert.doesNotMatch(article, /RAIN OF METEOR|Meteorists|Meteorology|Meteoristas|Meteorología/);
    const storm = body(428, locale);
    assert.match(storm, locale === "en" ? /<th>Meteors<\/th>/u : /<th>Meteoros<\/th>/u);
    assert.match(storm, locale === "en" ? /Hits per meteor/u : /Golpes por meteoro/u);
    for (const id of [7538, 10432, 11311]) {
      assert.ok(body(id, locale).includes(column));
      assert.doesNotMatch(body(id, locale), /Meteorists|Meteoristas/);
    }
  }
});

test("random options use distinct local defense labels and exact source values", () => {
  for (const [locale, equipment, magic] of [
    ["en", "Shadow equipment", "MDEF"],
    ["es", "Equipo sombrío", "DEFM"],
  ] as const) {
    const article = body(6987, locale);
    assert.ok(article.includes(equipment));
    assert.ok(article.includes("DEF +10~25."));
    assert.ok(article.includes(`>${magic} +1~3.</td>`));
    const mace = locale === "en" ? "Crimson Mace [2] [1 RO]" : "Maza Rubí [2] [1 BA]";
    assert.ok(article.includes(`<code>${mace}</code>`));
    assert.doesNotMatch(article, /The DeF|The Dark Equipment/);
  }
  assert.match(body(66, "es"), /DEFM de atributos/);
  assert.match(body(11589, "en"), /Ignores 30% ~ 60% of boss monsters’ MDEF/);
});

test("both Awakened-LT weapon bonuses use the client’s localized family name", () => {
  for (const [locale, family] of [
    ["en", "Awakened-LT Weapons"],
    ["es", "Armas Primordiales-LT"],
  ] as const) {
    const article = body(6987, locale);
    assert.equal(article.split(`/database?q=primordial-lt">${family}</a>`).length - 1, 2);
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

test("edited class prose is also used in the localized article description", () => {
  const mage = [
    ["es", "Los Magos empuñan báculos"],
    ["en", "Mages wield staves"],
  ] as const;

  for (const [locale, phrase] of mage) {
    assert.ok(body(1767, locale).includes(phrase));
    assert.ok(getTranslation(1767, locale)?.description.startsWith(phrase));
  }
});

test("edited skill and instance prose preserves mechanics, commands and boss names", () => {
  assert.match(body(394, "en"), /Strike twice with a single bow attack\./);
  assert.match(body(394, "es"), /consume una sola flecha/);
  assert.match(body(977, "en"), />\/call<\/a>/);
  assert.match(body(977, "es"), />\/call<\/a>/);
  assert.match(body(8372, "es"), /Cuando los 2 dispositivos estén activos/);
  assert.match(body(8372, "es"), /La primera opción siempre es roja\. La segunda es azul\./);
  assert.match(body(8372, "es"), /Amanecer = <span>Azul<\/span>/);
  assert.match(body(8372, "es"), /Crepúsculo = <span>Rojo<\/span>/);
  assert.match(body(8372, "en").replace(/<[^>]+>/g, ""), /Choose «Battle» to fight Cutie/);
});

test("combo, autocast and talent guides retain the terms and punctuation across inline markup", () => {
  const en = body(72, "en");
  const es = body(72, "es");
  assert.match(en, />Combos<\/span>/);
  assert.match(en, /will <b>not<\/b> receive the combo bonus twice/);
  assert.match(en, /<i>Proc<\/i>\) is an effect/);
  assert.match(es, /<i>Proc<\/i>\) es un efecto/);
  assert.match(en, />Monster transformation Autocast</);
  assert.match(es, />Autoconjuración de habilidades</);
  assert.match(es, />Autoconjuración de efecto</);
  assert.equal(getTitle(getEntry(10275)!, "en"), "Talents");
  assert.doesNotMatch(body(10275, "en"), /T\.CR[IÍ]T/);
  assert.match(body(10275, "es"), /10 de T\.CRÍT/);
  assert.match(body(88, "en"), /Tart<br><span><span>tha_t01/);
});

test("Constellation Tower distinguishes Naght Sieger's soul from the reward chests", () => {
  for (const [locale, soul, chests] of [
    ["en", "rewards you with just 1×", "These reward chests do not appear when you defeat"],
    ["es", "te da únicamente 1×", "Estos cofres de recompensa no aparecen al derrotar a"],
  ] as const) {
    const article = body(11047, locale);
    assert.ok(article.includes(soul));
    assert.ok(article.includes(chests));
    assert.doesNotMatch(article, /by (?:zenys?|Naght Sieger)/iu);
  }
});

test("Knight exam monster names link to the correct species in both editions", () => {
  for (const locale of ["en", "es"] as const) {
    const guide = body(2326, locale);
    for (const [id, name] of [[1160, "Piere"], [1119, "Frilldora"]] as const) {
      assert.ok(guide.includes(`/database/monster/${id}/">${name}</a>`));
    }
    assert.ok(body(9374, locale).includes("ALL_LIGHTHALZEN_RECALL (3045)"));
  }
});
