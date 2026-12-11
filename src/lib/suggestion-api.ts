import type { ReadingLocale } from "./locales.ts";

export type CorrectionBlock = { id: number; end: number; text: string; section: number; sectionLabel: string };
export type Change = { id: number; before: string; after: string };
export type Edition = {
  articleId: number;
  locale: ReadingLocale;
  sourceRevision: number;
  fingerprint: string;
  blocks: CorrectionBlock[];
};
export type User = {
  id: string;
  name: string;
  role: "author" | "reviewer" | "admin";
  blockedUntil: string | null;
};
export type Session = { user: User | null; siteKey: string; csrf: string };
export type Status = "pending" | "accepted" | "rejected" | "outdated" | "published";
export type Submission = Omit<Edition, "blocks"> & {
  section: number;
  changes: Change[];
  summary: string;
  requestId: string;
};
export type Suggestion = Submission & {
  id: string;
  title: string;
  sectionLabel: string;
  articlePath: string;
  referenceUrl: string;
  authorId: string;
  authorName: string;
  blockedUntil: string | null;
  status: Status;
  reason: string;
  createdAt: string;
  // Current text around each edited fragment in the same section.
  context: CorrectionBlock[];
};
export type AuditEvent = {
  action: string;
  actorId: string;
  authorId: string;
  proposalId: string | null;
  reason: string;
  note: string;
  until: string | null;
  createdAt: string;
};
export type ApiError = { error: string; retryAfter?: number; edition?: Edition };
