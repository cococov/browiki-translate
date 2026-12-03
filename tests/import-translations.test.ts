import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("source imports and local modifications keep separate timestamps", () => {
  const root = mkdtempSync(join(tmpdir(), "wiki-source-import-"));
  try {
    const data = join(root, "data");
    const scripts = join(root, "scripts");
    mkdirSync(data);
    mkdirSync(scripts);
    const importer = join(scripts, "import-translations.mjs");
    copyFileSync(new URL("../scripts/import-translations.mjs", import.meta.url), importer);
    writeFileSync(join(data, "catalog.json"), JSON.stringify({ home: 1, pages: [{ id: 1 }, { id: 2 }] }));
    const translations = join(data, "translations.json");
    const input = join(root, "editions.json");
    const title = "Example";
    const first = new Date(0).toISOString();
    const english = { id: 2, locale: "en", title, description: "", html: "<p>Example</p>", sourceRevision: 10 };
    writeFileSync(translations, JSON.stringify([{ ...english, sourceImportedAt: first, localModifiedAt: first, htmlFile: "en/example.html" }]));

    function importEditions(editions: object[]) {
      writeFileSync(input, JSON.stringify(editions));
      execFileSync(process.execPath, [importer, input]);
      return JSON.parse(readFileSync(translations, "utf8"));
    }

    const spanish = { ...english, locale: "es", title: "Ejemplo" };
    let [en, es] = importEditions([{ ...english, title: "Edited example" }, spanish]);
    assert.equal(en.sourceImportedAt, first);
    assert.equal(es.sourceImportedAt, undefined);
    assert.ok(en.localModifiedAt > first);
    assert.ok(es.localModifiedAt > first);
    const localDates = [en.localModifiedAt, es.localModifiedAt];
    [en, es] = importEditions([{ ...english, title: "Edited example" }, spanish]);
    assert.deepEqual([en.localModifiedAt, es.localModifiedAt], localDates);

    [en, es] = importEditions([{ ...english, sourceRevision: 11 }]);
    assert.ok(en.sourceImportedAt > first);
    const updatedAt = en.sourceImportedAt;
    assert.equal(en.localModifiedAt, updatedAt);
    assert.equal(es.localModifiedAt, localDates[1]);
    [en, es] = importEditions([{ ...english, sourceRevision: 10 }, { ...spanish, sourceRevision: 11 }]);
    assert.equal(en.sourceRevision, 11);
    assert.equal(en.sourceImportedAt, updatedAt);
    assert.equal(en.localModifiedAt, updatedAt);
    assert.notEqual(es.localModifiedAt, localDates[1]);
    assert.equal(es.sourceImportedAt, undefined);

    const incoming = join(root, "incoming");
    mkdirSync(join(incoming, "es"), { recursive: true });
    writeFileSync(join(incoming, "es", "2.json"), JSON.stringify({ ...spanish, title: "Solo español", sourceRevision: 12 }));
    execFileSync(process.execPath, [importer, incoming]);
    [en, es] = JSON.parse(readFileSync(translations, "utf8"));
    assert.equal(es.title, "Solo español");
    assert.equal(en.sourceRevision, 11);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
