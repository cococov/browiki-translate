import { parseFragment, type DefaultTreeAdapterTypes as HTML } from "parse5";
import type { Element, ElementContent, Root } from "hast";
import type { Presentation } from "./article-presentation.ts";
import type { CorrectionBlock } from "./suggestion-api.ts";

const excluded = new Set(["nav", "button", "summary", "script", "style", "template", "textarea", "select", "code", "pre", "kbd", "samp"]);

function label(node: HTML.ChildNode): string {
  if ("value" in node) return node.value;
  if (!("tagName" in node) || excluded.has(node.tagName)) return "";
  return node.childNodes.map(label).join("");
}

// Offsets are UTF-16 indices into the exact published file. Keep the full
// source range (including entities and whitespace) but edit only its text.
export function correctionBlocks(content: string, presentation?: Presentation): CorrectionBlock[] {
  const root = parseFragment(content, { sourceCodeLocationInfo: true });
  const coordinates = new Map(presentation?.coordinates);
  const blocks: CorrectionBlock[] = [];
  let section = -1;
  let sectionLabel = "";
  let span = 0;

  function visit(node: HTML.ChildNode, skip = false, inTable = false) {
    const position = node.sourceCodeLocation;
    if ("value" in node) {
      const text = node.value.trim();
      if (!skip && position && /[\p{L}\p{N}]/u.test(text)) {
        blocks.push({ id: position.startOffset, end: position.endOffset, section, sectionLabel, text });
      }
      return;
    }
    if (!("tagName" in node)) return;
    const tag = node.tagName;
    const coordinate = tag === "span" && coordinates.has(span++);
    const control = node.attrs.some(attr => attr.name === "class" && attr.value.split(/\s+/).includes("booster-premium-note"));
    skip ||= excluded.has(tag) || coordinate || control;
    if (!skip && !inTable && /^h[1-6]$/.test(tag) && position) {
      section = position.startOffset;
      sectionLabel = label(node).trim().replace(/\s+/g, " ");
    }
    for (const child of node.childNodes) visit(child, skip, inTable || tag === "table");
  }

  for (const child of root.childNodes) visit(child);
  return blocks;
}

// Run *after* the normal presentation pass. Navigation, synthetic text,
// translated item labels and other UI have no matching source text/range.
export function markCorrections(options: { blocks: CorrectionBlock[]; edit: string }) {
  const blocks = new Map(options.blocks.map(block => [block.id, block]));
  const sections = new Map(options.blocks.map(block => [block.section, block.sectionLabel]));
  function visit(node: Root | Element) {
    if (node.type === "element" && (excluded.has(node.tagName) || node.properties.dataWikiNavi)) return;
    const children: ElementContent[] = [];
    for (const child of node.children) {
      if (child.type === "element") visit(child);
      if (child.type === "doctype") continue;
      if (child.type !== "text") {
        children.push(child);
        continue;
      }
      const id = child.position?.start.offset;
      const block = id === undefined ? undefined : blocks.get(id);
      if (!block || block.text !== child.value.trim()) {
        children.push(child);
        continue;
      }
      const start = child.value.indexOf(block.text);
      const end = start + block.text.length;
      const editable: Element = {
        type: "element", tagName: "span", properties: { dataBlock: block.id, dataSection: block.section },
        children: [{ type: "text", value: block.text }],
      };
      // Keep surrounding spaces outside the editing host, even in links.
      if (start) children.push({ type: "text", value: child.value.slice(0, start) });
      children.push(editable);
      if (end < child.value.length) children.push({ type: "text", value: child.value.slice(end) });
    }
    node.children = children;
    const section = node.position?.start.offset;
    if (node.type === "element" && node.properties.dataHeading && section !== undefined && sections.has(section)) {
      node.children.push({
        type: "element", tagName: "button", properties: {
          type: "button", className: ["suggest-edit"], dataEdit: section,
          ariaLabel: `${options.edit} · ${sections.get(section)}`,
        }, children: [{ type: "text", value: options.edit }],
      });
    }
  }
  return (tree: Root) => visit(tree);
}
