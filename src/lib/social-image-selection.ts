import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { articleImageSource, isItemIconSource } from "./article-images.ts";

const decorative = /(?:^|[/_. -])(?:flag|band[eé]ira|button|bot[aã]o|separator|divider|logo|arrow|seta|bullet|warning|edit|loading|blank|spacer|transparent|icon|icone|ícone|ico|semimagem|skilldelayinfo|escbutau|emt)(?=[/_. -]|$)/iu;

function words(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [];
}

export function selectSocialImages(
  content: string,
  title: string,
  infoboxes: readonly number[] = [],
  rightFigures: readonly number[] = [],
) {
  const scores = new Map<string, number>();
  const titleWords = new Set(words(title));
  let table = 0;
  let figure = 0;
  let position = 0;

  function add(raw: string, width: number, height: number, context: number) {
    const source = articleImageSource(raw);
    if (!source) return;
    const name = new URL(source, "https://wiki.rolatools.com").pathname.split("/").pop()!;
    let filename: string;
    try { filename = decodeURIComponent(name); } catch { return; }
    const item = isItemIconSource(source);
    const tiny = width > 0 && height > 0 && Math.max(width, height) < 40;
    if (decorative.test(filename) || (width > 0 && height > 0 && Math.max(width, height) > 5 * Math.min(width, height))) return;
    const matches = words(filename).filter(word => titleWords.has(word)).length;
    if (tiny && !item && !matches && context === 0) return;
    const relevance = Math.min(matches, 3) * 25;
    const size = Math.min(50, Math.sqrt(width * height) / 6);
    const score = context + relevance + size - Math.min(position++, 100) / 2 - (item ? 400 : 0);
    scores.set(source, Math.max(scores.get(source) ?? -Infinity, score));
  }

  function visit(node: DefaultTreeAdapterTypes.Node, context = 0) {
    if ("tagName" in node) {
      if (node.tagName === "table" && infoboxes.includes(table++)) context = Math.max(context, 300);
      if (node.tagName === "figure") context = Math.max(context, rightFigures.includes(figure++) ? 220 : 120);
      if (node.tagName === "img") {
        const attr = (name: string) => node.attrs.find(attribute => attribute.name === name)?.value;
        const dimension = (name: string) => Math.max(0, Number.parseInt(attr(name) ?? "", 10) || 0);
        add(attr("src") ?? "", dimension("width"), dimension("height"), context);
      }
    }
    if ("childNodes" in node) for (const child of node.childNodes) visit(child, context);
  }

  visit(parseFragment(content));
  for (const match of content.matchAll(/!\[[^\]\n]*\]\(<?([^\s<>]+?)>?(?:\s+"[^"]*")?\)/g)) add(match[1], 0, 0, 0);
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([source]) => source);
}
