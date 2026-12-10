import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getTranslation } from "../src/lib/catalog.ts";
import type { ReadingLocale } from "../src/lib/locales.ts";

function articleText(id: number, locale: ReadingLocale) {
  const file = getTranslation(id, locale)?.htmlFile;
  assert.ok(file, `Missing edition ${id}/${locale}`);
  return readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8")
    .replace(/<[^>]+>/gu, "").replace(/\s+/gu, " ");
}

test("Electric Shock keeps each level's percentage of SP drained per second", () => {
  for (const locale of ["en", "es"] as const) {
    const text = articleText(180, locale);
    for (const rate of [5, 10, 15, 20, 25]) {
      const unit = locale === "en" ? "per second" : "por segundo";
      assert.ok(text.includes(`${rate}% ${unit}`));
    }
  }
});

test("quest instructions keep who, when, and the applicable weight limit", () => {
  assert.match(articleText(2310, "es"), /Entrega 3 [^.]* a Avant\./u);
  assert.match(articleText(2310, "en"), /Give 3 [^.]* to Avant\./u);
  assert.match(articleText(2321, "en"), /until his answer stops changing/u);
  assert.match(articleText(2321, "es"), /hasta que deje de darte respuestas distintas/u);
  assert.match(articleText(2341, "es"), /El arma debe pesar 400 o menos/u);
  assert.match(articleText(2341, "en"), /weapon must weigh 400 or less/u);
  assert.match(articleText(8108, "es"), /baja las escaleras/u);
  assert.match(articleText(8108, "en"), /inside the airship/u);
});

test("Poison King preserves all dialogue choices in the four stanzas", () => {
  for (const locale of ["en", "es"] as const) {
    const file = getTranslation(2152, locale)?.htmlFile;
    assert.ok(file);
    const html = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
    const stanzas = Array.from(html.matchAll(/<li[^>]*>([^<>]*→[^<>]*)<\/li>/gu), (m) => m[1]);
    assert.deepEqual(stanzas.map(line => line.split("→").length), [6, 5, 5, 5]);
    assert.match(stanzas[0], /JuMaGanSan/u);
  }
});

test("MVP metadata and rewards refer to monsters and the player's reward", () => {
  const english = articleText(81, "en");
  const spanish = articleText(81, "es");
  assert.match(english, /title awarded to the character who defeats the most powerful monsters/u);
  assert.match(spanish, /vence a los monstruos más poderosos/u);
  assert.match(english, /drops to the ground belongs to the MVP winner/u);
  assert.match(spanish, /que cae al suelo le corresponde al ganador/u);
  assert.match(getTranslation(81, "es")?.description ?? "", /monstruos MVP/u);
  assert.doesNotMatch(spanish, /NBA/u);
});

test("Demonic Mass Freeze links to the same skill ID as its infobox", () => {
  for (const locale of ["en", "es"] as const) {
    const file = getTranslation(3021, locale)?.htmlFile;
    assert.ok(file);
    const html = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
    assert.match(html, /NPC_WIDEFREEZE2 \(763\)/u);
    assert.match(html, /href="https?:\/\/www\.divine-pride\.net\/database\/skill\/763\/?"/u);
  }
});

test("Stone Curse consumes a gemstone on success from level 6 onward", () => {
  assert.match(articleText(874, "en"), /From level 6 onward, the .+ is only consumed if the spell succeeds/u);
  assert.match(articleText(874, "es"), /A partir del nivel 6, la .+ solo se consume si el hechizo tiene éxito/u);
});

test("Energy Coat charges SP on each hit received", () => {
  assert.match(articleText(875, "en"), /consumes SP each time the user is hit/u);
  assert.match(articleText(875, "es"), /consume (?:SP|PM) cada vez que el usuario recibe un golpe/u);
});

test("guild auras benefit nearby members and exclude the guild leader", () => {
  for (const [page, english, spanish] of [
    [983, "STR", "FUE"], [984, "VIT", "VIT"], [985, "AGI", "AGI"], [986, "DEX", "DES"],
  ] as const) {
    assert.ok(articleText(page, "en").includes(`near their leader receive a bonus to ${english}`));
    assert.ok(articleText(page, "es").includes(`cerca de su líder reciben una bonificación de ${spanish}`));
    assert.ok(articleText(page, "en").includes("does not apply to the leader"));
    assert.ok(articleText(page, "es").includes("no se aplica al propio líder"));
  }
});

test("royal clan quests preserve client NPC locations and the identity of weekly materials", () => {
  for (const locale of ["en", "es"] as const) {
    assert.match(articleText(9901, locale), /prontera 32, 325/u);
    const file = getTranslation(9902, locale)?.htmlFile;
    assert.ok(file);
    const crossbow = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
    assert.match(crossbow, /hu_in01 239, 43/u);
    assert.match(crossbow, /\/monster\/1622\/"/u);
    assert.match(crossbow, /\/item\/7326\/"/u);
    assert.match(crossbow, /\/7326\.png"/u);
    const wand = articleText(9903, locale);
    assert.match(wand, /prt_in 35, 114/u);
    assert.match(wand, locale === "en" ? /123 × Sticky Mucus/u : /123 × Moco Pegajoso/u);
    assert.match(wand, locale === "en" ? /1 Empty Potion Bottle/u : /1 Botella para pociones vacía/u);
    assert.match(articleText(9904, locale), locale === "en" ? /Purple gem:/u : /Gema morada:/u);
  }
});

test("Geffen and the Airship preserve named opponents, the reset, and the two wyvern colors", () => {
  for (const locale of ["en", "es"] as const) {
    const geffen = articleText(6358, locale);
    assert.match(geffen, /Emmitt White/u);
    assert.match(geffen, /Kuro Akuma/u);
    assert.match(geffen, /Fei Kanabian/u);
    assert.match(geffen, locale === "en" ? /Indestructible armor/u : /Armadura indestructible/u);
    const airship = articleText(8108, locale);
    for (const guide of [geffen, airship]) {
      assert.match(guide, locale === "en" ? /Daily reset\s+4 a\.m\./u : /Reinicio diario\s+4 de la mañana/u);
    }
    assert.match(airship, locale === "en" ? /Dimensional Device/u : /Dispositivo Interdimensional/u);
    for (const color of locale === "en" ? ["blue wyvern", "golden wyvern"] : ["wyvern azul", "wyvern dorado"]) {
      assert.equal(airship.split(color).length - 1, 2);
    }
  }
});

test("MVP preserves each map code and the localized reward messages", () => {
  for (const locale of ["en", "es"] as const) {
    const file = getTranslation(81, locale)?.htmlFile;
    assert.ok(file);
    const html = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
    for (const code of ["treasure02", "slabw01", "gld2_prt", "gld2_pay", "gld2_gef", "amicitia2"]) {
      assert.ok(html.includes(`/database/map/${code}/">${code}</a>`));
    }
    for (const message of locale === "en"
      ? ["Your reward item is xxxx", "Your reward EXP Points are xxxxx"]
      : ["Tu objeto de premio es xxxx", "Adquiriste tus puntos de EXP xxxxx"]) {
      assert.ok(html.includes(message));
    }
  }
});

test("Soul buffs, Call Homunculus and Convenio link their regional prerequisites", () => {
  for (const locale of ["en", "es"] as const) {
    for (const [id, page, level] of [[8574, 8573, 5], [8575, 8573, 5], [8576, 8567, 2], [8577, 8567, 2], [9812, 604, 1], [9115, 666, 5], [9115, 655, 1]]) {
      const file = getTranslation(id, locale)?.htmlFile;
      assert.ok(file);
      const body = readFileSync(new URL(`../data/article-bodies/${file}`, import.meta.url), "utf8");
      if (id === 9812) {
        assert.match(body, /href="\/wiki\/604"><img[^>]+\/Vaporizar\.png">/u);
        assert.ok(body.includes(locale === "en" ? ">Vaporize</a>" : ">Evaporización</a>"));
      }
      assert.match(body, new RegExp(`href="/wiki/${page}">[^<]+</a> (?:Lv|Nv)\\. ${level}</li>`));
    }
  }
  assert.match(articleText(8572, "en"), /restore the target’s SP at the cost of your own HP/);
  assert.match(articleText(8572, "es"), /tus familiares/);
});

test("Shadow Chaser lists all eight shifts for each localized keyword", () => {
  for (const locale of ["en", "es"] as const) {
    const article = articleText(2351, locale);
    for (let shift = 1; shift <= 8; shift++) {
      const row = ["HONESTY", "HONESTIDAD", "HONESTIDADE"].map(word =>
        Array.from(word, c => String.fromCharCode(65 + (c.charCodeAt(0) - 65 + shift) % 26)).join("")
      ).join(" / ");
      assert.ok(article.includes(row), `Missing shift ${shift} in ${locale}`);
    }
  }
});
