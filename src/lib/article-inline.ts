import type { Element, Root, RootContent, Text } from "hast";
import knownIcons from "../../data/article-item-icons.json" with { type: "json" };
import verifiedIcons from "../../data/verified-item-icons.json" with { type: "json" };
import { isItemIconSource } from "./article-images.ts";
import type { Presentation } from "./article-presentation.ts";

const icons = new Set([...knownIcons, ...verifiedIcons]);
const numericRange = /^\d+(?:[.,]\d+)*\s*(?:[-–—~])\s*\d+(?:[.,]\d+)*$/u;
const iconOrigin = "https://static.divine-pride.net/images/items/item/";
const itemLink = [
  /^https?:\/\/(?:www\.)?divine-pride\.net\/database\/item\/([1-9]\d*)(?:[/?#]|$)/i,
  /^https?:\/\/ro\.gnjoy(?:americas|latam)\.com\/(?:(?:en|es|pt)\/)?intro\/database\/(?:armor|weapon|consumable|card|etc|costume)\/detail\/([1-9]\d*)(?:[/?#]|$)/i,
];

// Some labels describe a family, a pet or a monster and link to an example item.
const exampleItemLabels: Record<string, readonly string[]> = {
  691: ["scrolls", "pergaminos"],
  1002: ["Porings"],
  9053: ["Golem", "Gólem"],
  9170: ["Angelgolt"],
  9187: ["Skeggiold"],
  23806: ["Ancestral Weapons", "Armas Ancestrales"],
  100742: ["Awakened Weapons", "Armas Primordiales"],
  510041: ["Awakened Weapons", "Armas Primordiales"],
};

export function isExampleItemLink(item: string, label: string) {
  return exampleItemLabels[item]?.includes(label.trim()) ?? false;
}

export function linkedItemId(href: unknown) {
  if (typeof href === "string") return itemLink.map(pattern => pattern.exec(href)?.[1]).find(Boolean);
}

function elements(node: Element | Root): Element[] {
  const contents: RootContent[] = node.children;
  return contents.filter((part): part is Element => part.type === "element");
}

function content(node: Element | Text): string {
  if (node.type === "text") return node.value;
  return node.children.map(child => child.type === "element" || child.type === "text" ? content(child) : "").join("");
}

function imageSource(node: Element) {
  return node.tagName === "img" && typeof node.properties.src === "string" ? node.properties.src : undefined;
}

function iconId(src?: string) {
  return src?.startsWith(iconOrigin) ? src.slice(iconOrigin.length, -4) : undefined;
}

export function markItemPreviews() {
  return (tree: Root) => {
    function visit(parent: Root | Element, insideLink = false) {
      for (const node of elements(parent)) {
        if (node.tagName === "a") {
          const id = linkedItemId(node.properties.href);
          if (id && !isExampleItemLink(id, content(node))) node.properties.dataItemId = id;
          visit(node, true);
        } else {
          const source = imageSource(node);
          if (!insideLink && source && isItemIconSource(source)) {
            node.properties.dataItemId = iconId(source);
          }
          visit(node, insideLink);
        }
      }
    }
    visit(tree);
  };
}

export function decorateArticle(tree: Root, presentation?: Presentation) {
  const tints = new Map(presentation?.tints);
  const inks = new Map(presentation?.inks);
  const coordinates = new Map(presentation?.coordinates);
  let rowCell = 0;
  let spanOffset = 0;

  function annotate(parent: Element | Root) {
    for (const node of elements(parent)) {
      if (node.tagName === "tr" || node.tagName === "td" || node.tagName === "th") {
        const tint = tints.get(rowCell++);
        if (tint) node.properties.dataWikiTint = tint;
        if (node.tagName !== "tr") {
          const label = content(node).trim();
          if (label === "✘" || label === "✔") node.properties.dataWikiMark = label === "✘" ? "negative" : "positive";
          if (numericRange.test(label)) node.properties.dataWikiRange = true;
        }
      }
      if (node.tagName === "span") {
        const ink = inks.get(spanOffset);
        if (ink) node.properties.dataWikiInk = ink;
        const coordinate = coordinates.get(spanOffset++);
        if (coordinate) {
          const parts = elements(node);
          if (parts.length === 3 && parts.every(part => part.tagName === "span")
              && parts.slice(1).every((part, i) => content(part).trim() === coordinate[i + 1])) {
            node.properties.dataWikiNavi = coordinate.join(" ");
          }
        }
      }
      annotate(node);
    }
  }
  annotate(tree);
  repairInline(tree);
}

type Token = { node: Element | Text; parent: Element | Root; value: string };
const inline = new Set(["span", "i", "em", "b", "strong", "u", "small", "del", "s", "mark", "abbr", "font"]);
const skip = new Set(["code", "kbd", "samp", "pre", "sup", "sub", "style", "script", "button"]);

function repairInline(root: Root) {
  let previous: Token | undefined;
  let precedingIcon: string | undefined;
  function insertSpace(token: Token) {
    if (token.node.type === "text") token.node.value = ` ${token.node.value}`;
    else token.parent.children.splice(token.parent.children.indexOf(token.node), 0, { type: "text", value: " " });
  }

  function visit(parent: Element | Root, rowIcons?: Set<string>, inCell = false) {
    for (const node of [...parent.children]) {
      if (node.type !== "element" && node.type !== "text") continue;
      if (node.type === "element" && !inline.has(node.tagName) && node.tagName !== "a" && node.tagName !== "img") {
        previous = undefined;
        precedingIcon = undefined;
        if (!skip.has(node.tagName)) {
          const row = node.tagName === "tr" ? new Set<string>() : rowIcons;
          if (node.tagName === "tr") {
            for (const cell of elements(node)) {
              if (elements(cell).some(child => child.tagName === "table")) continue;
              const images = elements(cell).flatMap(child => child.tagName === "img" ? [child] : elements(child));
              for (const image of images) {
                const id = iconId(imageSource(image));
                if (id) row?.add(id);
              }
            }
          }
          visit(node, row, inCell || ["td", "th", "li", "dd"].includes(node.tagName));
        }
        previous = undefined;
        precedingIcon = undefined;
        continue;
      }
      if (node.type === "element" && inline.has(node.tagName)) {
        if (node.properties.dataWikiNavi) {
          previous = undefined;
          precedingIcon = undefined;
        } else visit(node, rowIcons, inCell);
        continue;
      }

      const source = node.type === "element" ? imageSource(node) : undefined;
      if (source) {
        previous = undefined;
        precedingIcon = iconId(source);
        continue;
      }
      const value = content(node);
      const anchor = node.type === "element" && node.tagName === "a" ? node : undefined;
      const token = { node, parent, value };
      if (value && previous && (anchor || (previous.node.type === "element" && previous.node.tagName === "a"))
          && /[\p{L}\p{N}]$/u.test(previous.value) && /^[\p{L}]/u.test(value)
          && !/^s\b/u.test(value)) insertSpace(token);

      if (anchor && inCell && /\p{L}/u.test(value)) {
        const id = linkedItemId(anchor.properties.href);
        if (id && !isExampleItemLink(id, value) && icons.has(Number(id)) && precedingIcon !== id && !rowIcons?.has(id)
            && elements(anchor).every(child => child.tagName !== "img")) {
          anchor.children.unshift({
            type: "element", tagName: "img", children: [],
            properties: { src: `${iconOrigin}${id}.png`, width: 24, height: 24, alt: "" },
          });
        }
      }
      if (value) {
        previous = token;
        if (anchor || /\p{L}/u.test(value)) precedingIcon = undefined;
      }
    }
  }
  visit(root);
}
