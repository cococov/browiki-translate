import type { Change, Edition, Submission } from "../lib/suggestion-api.ts";
import { publishedEdition } from "../lib/suggestion-edition.ts";
import { Failure } from "./suggestion-db.ts";

export function check(ok: unknown): asserts ok {
  if (!ok) throw new Failure(400, "invalid");
}

export function uuid(input: unknown) {
  check(typeof input === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input));
  return input;
}

export function field(input: unknown, max = 1000, required = false) {
  check(typeof input === "string" && input.length <= max && !input.includes("\0") && input.isWellFormed());
  check(!required || input.trim());
  return input.trim();
}

export function validateChanges(edition: Edition, section: number, input: unknown) {
  check(Array.isArray(input) && input.length && input.length <= 50);
  const blocks = new Map(edition.blocks.filter(b => b.section === section).map(b => [b.id, b]));
  const changes: Change[] = [];
  for (const change of input) {
    const block = blocks.get(change?.id);
    check(block && block.text === change.before);
    const after = field(change.after, 4000, true);
    check(after !== block.text && !after.includes("\r"));
    changes.push({ id: block.id, before: block.text, after });
    blocks.delete(block.id);
  }
  return changes.sort((a, b) => a.id - b.id);
}

export async function validate(input: Submission) {
  const edition = await publishedEdition(input.articleId, input.locale);
  check(edition);
  if (input.fingerprint !== edition.fingerprint || input.sourceRevision !== edition.sourceRevision)
    throw new Failure(409, "conflict", { edition });
  const changes = validateChanges(edition, input.section, input.changes);
  return {
    changes, label: edition.blocks.find(b => b.section === input.section)!.sectionLabel,
    summary: field(input.summary ?? "", 500), requestId: uuid(input.requestId),
  };
}
