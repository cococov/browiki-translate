import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const data = new URL("../data/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, data), "utf8");

type Edition = {
  id: number; locale: string; sourceRevision: number; title: string; description: string;
  automatic?: boolean; htmlFile?: string; markdown?: string;
};
type Signature = { revision: number; sha256: string };

test("every published review has an exact sign-off for its locale, revision, metadata and body", () => {
  const editions: Edition[] = JSON.parse(read("translations.json"));
  const signatures: Record<string, Signature> = JSON.parse(read("editorial-signoffs.json"));
  for (const edition of editions) {
    const key = `${edition.id}:${edition.locale}`;
    const signature = signatures[key];
    if (edition.automatic && !signature) continue;
    const body = edition.htmlFile ? read("article-bodies/" + edition.htmlFile) : edition.markdown;
    const values = [edition.id, edition.locale, edition.sourceRevision, edition.title, edition.description, body];
    const digest = createHash("sha256").update(JSON.stringify(values)).digest("hex");
    const signed = signature?.revision === edition.sourceRevision && signature.sha256 === digest;
    assert.equal(signed, !edition.automatic, key);
  }
});
