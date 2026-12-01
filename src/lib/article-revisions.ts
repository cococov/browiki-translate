import infoboxes from "../../data/infoboxes.json" with { type: "json" };
import snapshot from "../../data/revisions.json" with { type: "json" };

const layouts: Record<string, number[]> = infoboxes;
const timestamps: Record<string, string> = snapshot.timestamps;
const newer: Record<string, { id: number; timestamp: string }> = snapshot.newer;

export const getInfoboxes = (revision: number) => layouts[revision];
export const getRevisionDate = (revision: number) => timestamps[revision];
export const revisionsCheckedAt = snapshot.checkedAt;

export function getNewerRevision(id: number, publishedAt: string) {
  const revision = newer[id];
  return revision && revision.timestamp > publishedAt ? revision : undefined;
}
