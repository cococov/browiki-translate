import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { getPresentation } from "./article-presentation.ts";
import { getTranslation } from "./catalog.ts";
import { correctionBlocks } from "./correction-blocks.ts";
import type { Edition } from "./suggestion-api.ts";

export function fingerprint(content: string) {
  return createHash("sha256").update(content).digest("hex");
}

export async function publishedEdition(articleId: number, locale: string): Promise<Edition | null> {
  if (!Number.isSafeInteger(articleId) || (locale !== "es" && locale !== "en")) return null;
  const translation = getTranslation(articleId, locale);
  if (!translation?.htmlFile) return null;
  const { htmlFile, sourceRevision } = translation;
  const content = await readFile(`${process.cwd()}/data/article-bodies/${htmlFile}`, "utf8");
  return { articleId, locale, sourceRevision, fingerprint: fingerprint(content),
    blocks: correctionBlocks(content, getPresentation(sourceRevision)) };
}
