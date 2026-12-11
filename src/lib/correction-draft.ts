import type { Change, Submission } from "./suggestion-api.ts";

export type Draft = Submission & { previous?: Change[] };

export const draftKey = ({ articleId, locale }: Pick<Draft, "articleId" | "locale">) =>
  `wiki-draft:${locale}:${articleId}`;

export function saveDraft(draft: Draft) {
  try {
    sessionStorage.setItem(draftKey(draft), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function readDraft(key: string): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? "null") as Draft | null;
    if (draft && draftKey(draft) === key && Number.isSafeInteger(draft.section) &&
      Array.isArray(draft.changes) && draft.changes.every(change => Number.isSafeInteger(change.id)
        && typeof change.before === "string" && typeof change.after === "string")) return draft;
  } catch {}
  return null;
}

export function editText(changes: Change[], id: number, before: string, value: string) {
  const after = value.trim();
  const next = changes.filter(change => change.id !== id);
  if (before !== after) next.push({ id, before, after });
  return next.sort((a, b) => a.id - b.id);
}

export function validChanges(changes: Change[]) {
  return changes.length > 0 && changes.length <= 50 && changes.every(({ after }) => after.length && after.length <= 4000);
}

// Keep common context around each change, including whitespace and punctuation.
export function difference({ before, after }: Pick<Change, "before" | "after">) {
  const split = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+|\s+|./gu) ?? [];
  const a = split(before);
  const b = split(after);
  let start = 0;
  let end = 0;
  const limit = Math.min(a.length, b.length);
  while (start < limit && a[start] === b[start]) start++;
  while (start + end < limit && a.at(-end - 1) === b.at(-end - 1)) end++;
  return {
    prefix: a.slice(0, start).join(""),
    removed: a.slice(start, a.length - end).join(""),
    added: b.slice(start, b.length - end).join(""),
    suffix: a.slice(a.length - end).join(""),
  };
}
