import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

type Locale = "pt" | "en" | "es";
type Term = {
  names: Partial<Record<Locale, [string, string]>>;
  pending?: Locale[];
  page?: number;
  revision?: number;
  witnesses?: Record<string, [number, number][]>;
};

const read = (name: string) => JSON.parse(readFileSync(new URL("../data/" + name, import.meta.url), "utf8"));
const glossary = read("game-terms.json") as {
  provenance: { sources: Record<string, object> };
  entities: Record<string, Term>;
};
const editions = read("translations.json") as { id: number; sourceRevision: number }[];

test("every name declares its evidence or pending locales and points to the published source revision", () => {
  const revisions = new Map(editions.map(entry => [entry.id, entry.sourceRevision]));
  for (const [key, term] of Object.entries(glossary.entities)) {
    const langs = [...Object.keys(term.names), ...(term.pending ?? [])].sort();
    assert.deepEqual(langs, ["en", "es", "pt"], key);
    if (term.page !== undefined) assert.equal(term.revision, revisions.get(term.page), key);
    for (const [name, source] of Object.values(term.names)) {
      assert.ok(name.trim() && (glossary.provenance.sources[source] || source.startsWith("https://")), key);
      if (source === "provisional") assert.ok(term.witnesses?.[name]?.length, key);
    }
  }
});

test("skill and item indexes agree with the trilingual entities on the player-facing names", () => {
  const { skillTitles, skillPages } = read("terminology.json");
  for (const [skill, page] of Object.entries<number>(skillPages)) {
    const record = glossary.entities["skill:" + skill];
    assert.equal(record.page, page);
    for (const locale of ["es", "en"] as const) {
      assert.equal(record.names[locale]?.[0], skillTitles[page][locale], skill);
    }
  }
  for (const [id, item] of Object.entries<Record<"es" | "en", string>>(read("item-names.json"))) {
    for (const locale of ["es", "en"] as const) {
      assert.equal(glossary.entities["item:" + id].names[locale]?.[0], item[locale], id);
    }
  }
});
