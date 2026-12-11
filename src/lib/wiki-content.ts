import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import itemNames from "../../data/item-names.json" with { type: "json" };
import terminology from "../../data/terminology.json" with { type: "json" };
import { copy, type ReadingLocale } from "./locales.ts";

import { decorateArticle, isExampleItemLink, linkedItemId } from "./article-inline.ts";
import { headingSlug } from "./heading-slug.ts";
import type { Presentation } from "./article-presentation.ts";

const skillTitles: Record<string, unknown> = terminology.skillTitles;
const names: Record<string, Partial<Record<ReadingLocale, string>>> = itemNames;
// These links illustrate equipment types in bROWiki's attack-speed tables.
const equipmentTypes: Record<string, Record<ReadingLocale, string>> = {
  2103: { en: "Shield", es: "Escudo" },
  13035: { en: "Dagger", es: "Daga" },
  1503: { en: "Mace", es: "Maza" },
  1101: { en: "Sword", es: "Espada" },
  1612: { en: "Staff", es: "Báculo" },
  1303: { en: "Axe", es: "Hacha" },
  2001: { en: "Two-handed Staff", es: "Báculo de dos manos" },
  1703: { en: "Bow", es: "Arco" },
  1362: { en: "Two-handed Axe", es: "Hacha de dos manos" },
  1550: { en: "Book", es: "Libro" },
  21042: { en: "Two-handed Sword", es: "Espada de dos manos" },
  1409: { en: "Spear", es: "Lanza" },
  1461: { en: "Two-handed Spear", es: "Lanza de dos manos" },
  1807: { en: "Knuckle", es: "Nudillera" },
  13034: { en: "Left-hand Dagger", es: "Daga en la mano izquierda" },
  13301: { en: "Huuma Shuriken", es: "Shuriken Huuma" },
  1903: { en: "Instrument", es: "Instrumento musical" },
  1261: { en: "Katar", es: "Katar" },
  1957: { en: "Whip", es: "Látigo" },
  13100: { en: "Revolver", es: "Pistola" },
  13153: { en: "Rifle", es: "Rifle" },
  13157: { en: "Gatling Gun", es: "Ametralladora" },
  13173: { en: "Shotgun", es: "Escopeta" },
  13162: { en: "Grenade Launcher", es: "Lanzagranadas" },
};

const equipmentRouteNames: Record<string, Record<ReadingLocale, string>> = {
  "/wiki/111": { en: "Eden Group Equipment", es: "Equipo del Edén" },
  "/wiki/9976": { en: "Starter Equipment", es: "Equipo inicial" },
  "/wiki/9906": { en: "Excelion Equipment", es: "Equipo Excelion" },
  "/wiki/110": { en: "Mora Relics", es: "Reliquias de Mora" },
  "/wiki/9090": { en: "Honor Equipment", es: "Equipo de Honor" },
  "/wiki/9684#Itens_Temporais": { en: "Temporal Boots", es: "Botas Temporales" },
  "/wiki/8944": { en: "Illusion Equipment", es: "Equipo Ilusión" },
  "/wiki/10097": { en: "Automatic Equipment", es: "Equipo Automatron" },
  "/wiki/11032": { en: "Gray Equipment", es: "Equipo Gris" },
  "/wiki/11875": { en: "Winter Equipment", es: "Equipo Invernal" },
};

const levelRange = /^\[(?:nv|nr|lv|lvl|levels?|nivel(?:es)?|nível|number)\.?\s+(?:(?:of|de)\s+)?(\d+)\s*(?:[~–—-]|to|a|até)\s*(\d+)\]$/iu;
const itemQuantity = /^(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:\s*[x×])?$/iu;
const inlineListMarkup = new Set(["a", "span", "b", "strong", "i", "em", "small", "img"]);

type Section = { id: string; label: string; level: number; children: Section[] };
type Options = {
  locale: ReadingLocale;
  infoboxes: readonly number[];
  index: string;
  start: string;
  details: string;
  overview: string;
  mount: string;
  titleId?: string;
  previousHeadings?: Record<string, string[]>;
  alphabetical?: boolean;
  presentation?: Presentation;
};

const text = (value: string): Text => ({ type: "text", value });
const element = (tagName: string, properties: Element["properties"] = {}, children: ElementContent[] = []): Element =>
  ({ type: "element", tagName, properties, children });

function textNodes(node: Element): Text[] {
  return node.children.flatMap(child => child.type === "text" ? [child] : child.type === "element" ? textNodes(child) : []);
}

function childId(node: Element): string | undefined {
  return typeof node.properties.id === "string" ? node.properties.id
    : node.children.filter((child): child is Element => child.type === "element").map(childId).find(Boolean);
}

function childrenOf(parent: Element, tag: string): Element[] {
  return parent.children.filter((child): child is Element => child.type === "element" && child.tagName === tag);
}

function allElements(parent: Element | Root): Element[] {
  const children: RootContent[] = parent.children;
  return children.filter((child): child is Element => child.type === "element");
}

function addBoosterNote(row: Element, locale: ReadingLocale) {
  const figures = childrenOf(row, "td").flatMap(cell => childrenOf(cell, "figure"));
  if (figures.length !== 2) return;
  const hasImage = (figure: Element, src: string) => childrenOf(figure, "span")
    .some(span => childrenOf(span, "img").some(image => image.properties.src === src));
  if (!figures.some(figure => hasImage(figure, "https://media.browiki.org/9/99/Ilubost.png"))) return;
  const automatron = figures.find(figure => hasImage(figure, "https://media.browiki.org/3/34/Autobost.png"));
  if (!automatron) return;
  const [caption] = childrenOf(automatron, "figcaption");
  if (!caption || caption.children.length) return;
  caption.properties.className = ["booster-premium-note"];
  caption.children = [text(copy[locale].boosterPremiumNote)];
}

function trimFigureSpacing(parent: Root | Element, figure: Element) {
  const blank = (node: RootContent) => (node.type === "text" && !node.value.trim())
    || (node.type === "element" && node.tagName === "br" && !node.properties.id);
  for (let index = parent.children.indexOf(figure) + 1; index < parent.children.length; index++) {
    const node = parent.children[index];
    if (node.type === "text" && !node.value.trim()) continue;
    if (node.type !== "element" || node.tagName !== "p" || node.properties.id) break;
    const firstContent = node.children.findIndex(child => !blank(child));
    if (firstContent >= 0) {
      node.children.splice(0, firstContent);
      break;
    }
    parent.children.splice(index--, 1);
  }
}

function isListDecoration(node: ElementContent): boolean {
  if (node.type === "text") return !node.value.trim();
  return node.type === "comment" || (node.type === "element" && inlineListMarkup.has(node.tagName)
    && node.children.every(isListDecoration));
}

function hasNamedListLink(node: ElementContent): boolean {
  if (node.type !== "element" || !inlineListMarkup.has(node.tagName)) return false;
  if (node.tagName === "a") return typeof node.properties.href === "string" && textNodes(node).some(part => part.value.trim());
  return node.children.some(hasNamedListLink);
}

function listLabel(row: Element, locale: ReadingLocale) {
  const index = row.children.findIndex(node => !isListDecoration(node));
  const first = row.children[index];
  if (first?.type !== "text") return;
  const prefix = first.value.trim();
  const range = levelRange.exec(prefix);
  const quantity = itemQuantity.test(prefix);
  if ((!range && !quantity) || !row.children.slice(index + 1).some(hasNamedListLink)) return;
  const label = range ? `${locale === "es" ? "Nv." : "Lv."} ${range[1]}–${range[2]}` : prefix.replace(/\s*[x×]$/iu, "×");
  return { row, index, label, kind: range ? "level" : "quantity" } as const;
}

function equipmentRouteTitle(previous?: Element) {
  if (previous?.tagName !== "p") return;
  const [bold, extra] = allElements(previous);
  if (!bold || extra || (bold.tagName !== "b" && bold.tagName !== "strong")) return;
  const label = textNodes(previous).map(part => part.value).join("").trim();
  if (/^(?:basic routes? of equipment|equipment progression|ruta básica de equipos|progresión de equipo):?$/iu.test(label)) return bold;
}

function alignArticleList(list: Element, locale: ReadingLocale, previous?: Element) {
  const rows = allElements(list);
  if (rows.length < 2 || rows.some(row => row.tagName !== "li")) return;
  const entries = rows.map(row => listLabel(row, locale)).filter(entry => entry !== undefined);
  const kind = entries[0]?.kind;
  if (entries.length !== rows.length || entries.some(entry => entry.kind !== kind)) return;
  const routeTitle = kind === "level" ? equipmentRouteTitle(previous) : undefined;
  if (routeTitle) routeTitle.children = [text(locale === "es" ? "Progresión de equipo" : "Equipment Progression")];

  list.properties.className = ["wiki-aligned-list", `wiki-${kind}-list`];
  list.properties.role = "list";
  for (const { row, index, label } of entries) {
    const details = row.children.filter((_, position) => position !== index);
    const links = details.filter((node): node is Element => node.type === "element" && node.tagName === "a");
    if (routeTitle) {
      for (const link of links) {
        const name = equipmentRouteNames[String(link.properties.href)]?.[locale];
        const labels = textNodes(link).filter(part => part.value.trim());
        if (name && labels.length === 1) labels[0].value = name;
      }
    }
    const alternatives = kind === "level" && links.length > 1 && details.every(node =>
      node.type === "element" ? node.tagName === "a" : node.type === "text" && /^\s*(?:\/\s*)?$/u.test(node.value));
    row.children = [
      element("span", { className: ["wiki-list-label"] }, [text(label)]),
      element("div", { className: ["wiki-list-content", ...(alternatives ? ["wiki-list-options"] : [])] }, alternatives ? links : details),
    ];
  }
}

function normalizeSpritePanels(node: Element, group: string, mount: string) {
  if (node.tagName !== "div") return false;
  const [header] = childrenOf(node, "header");
  const [section] = childrenOf(node, "section");
  if (!header || !section || allElements(node).length !== 2) return false;
  const [navigation] = childrenOf(header, "nav");
  const panels = childrenOf(section, "article");
  if (!navigation || !panels.length || panels.length !== allElements(section).length) return false;

  const labels = new Map(childrenOf(navigation, "a").flatMap(link => {
    const href = link.properties.href;
    if (typeof href !== "string" || !href.startsWith("#tabber-")) return [];
    const label = href === "#tabber-Montaria" ? mount : textNodes(link).map(part => part.value).join("").trim();
    return [[`user-content-${href.slice(1)}`, label]];
  }));
  if (panels.some(panel => typeof panel.properties.id !== "string" || !labels.get(panel.properties.id))) return false;

  node.properties.className = ["wiki-sprites"];
  node.children = panels.map((panel, index) => {
    const id = String(panel.properties.id);
    return element("details", { id, name: group, open: index === 0 }, [
      element("summary", { className: ["wiki-sprite-toggle"] }, [text(labels.get(id)!)]),
      ...panel.children,
    ]);
  });
  return true;
}

function skillList(table: Element) {
  const [body] = childrenOf(table, "tbody");
  if (!body || allElements(table).length !== 1) return undefined;
  const rows = childrenOf(body, "tr");
  if (rows.length !== allElements(body).length) return undefined;
  const skills: Element[] = [];

  for (const row of rows) {
    const cells = childrenOf(row, "td");
    if (cells.length < 2 || cells.length !== allElements(row).length) return undefined;
    for (let index = 0; index < cells.length; index += 2) {
      const marker = cells[index];
      if (allElements(marker).length || textNodes(marker).some(part => part.value.trim())) return undefined;
      const cell = cells[index + 1];
      if (!cell) continue;
      const [inner] = childrenOf(cell, "table");
      if (!inner && !allElements(cell).length && !textNodes(cell).some(part => part.value.trim())) continue;
      if (!inner || allElements(cell).length !== 1) return undefined;
      const [innerBody] = childrenOf(inner, "tbody");
      const [line] = innerBody ? childrenOf(innerBody, "tr") : [];
      if (!innerBody || !line || allElements(innerBody).length !== 1) return undefined;
      const [iconCell, labelCell] = childrenOf(line, "td");
      if (!iconCell || !labelCell || allElements(line).length !== 2) return undefined;
      const [label] = childrenOf(labelCell, "a");
      const href = label?.properties.href;
      const id = typeof href === "string" ? /^\/wiki\/([1-9]\d*)$/.exec(href)?.[1] : undefined;
      if (!id || !skillTitles[id] || allElements(labelCell).length !== 1) return undefined;
      const icon = allElements(iconCell).flatMap(node => node.tagName === "a" ? [node] : childrenOf(node, "a"))[0];
      if (!icon || icon.properties.href !== href || childrenOf(icon, "img").length !== 1) return undefined;
      skills.push(element("li", { dataWikiTint: marker.properties.dataWikiTint }, [
        element("a", { href }, [...icon.children, ...label.children]),
      ]));
    }
  }
  if (skills.length < 2) return undefined;
  return element("ul", { className: ["wiki-skill-list"] }, skills);
}

function onlyRows(table: Element) {
  const [body] = allElements(table);
  return body?.tagName === "tbody" && allElements(table).length === 1 ? childrenOf(body, "tr") : [];
}

const tableFrame = (table: Element) => element("div", { className: ["table-scroll"], tabIndex: 0 }, [table]);

const episodeBannerSource = "https://media.browiki.org/0/0a/SagaEpisodios.png";
const episodeSteps = [
  { id: 2243, number: "", en: "New World", es: "Nuevo Mundo" },
  { id: 7229, number: "16.1", en: "Royal Banquet", es: "Banquete Real" },
  { id: 8380, number: "16.2", en: "Terra Gloria", es: "Terra Gloria" },
  { id: 8933, number: "17.1", en: "Illusion", es: "Ilusión" },
  { id: 10054, number: "17.2", en: "The Sage’s Legacy", es: "Legado del Sabio" },
  { id: 10957, number: "18", en: "The Path of Prayer", es: "El Camino de la Oración" },
  { id: 11849, number: "19", en: "Issgard", es: "Issgard" },
];

function episodeBanner(node: Element): Element | undefined {
  if (node.tagName === "img" && node.properties.src === episodeBannerSource) return node;
  for (const child of allElements(node)) {
    const banner = episodeBanner(child);
    if (banner) return banner;
  }
}

function episodeNavigation(table: Element, locale: ReadingLocale) {
  const [caption] = childrenOf(table, "caption");
  const banner = caption && episodeBanner(caption);
  if (!banner) return;
  const [tbody] = childrenOf(table, "tbody");
  const steps = tbody && childrenOf(tbody, "tr")[1];
  if (!steps) return;
  const links = childrenOf(steps, "td").flatMap(cell => childrenOf(cell, "a"));
  if (links.length !== episodeSteps.length || links.some(({ properties }, i) =>
    properties.href && properties.href !== `/wiki/${episodeSteps[i].id}`)) return;

  const start = locale === "es" ? "Inicio" : "Start";
  return element("nav", {
    className: ["wiki-episode-nav"], ariaLabel: locale === "es" ? "Episodios" : "Episodes", id: table.properties.id,
  }, [
    element("img", { ...banner.properties, alt: "" }),
    element("ol", {}, episodeSteps.map((step, i) => {
      const href = links[i].properties.href;
      return element("li", {}, [element(href ? "a" : "span", href ? { href } : { ariaCurrent: "page" }, [
        element("span", { className: ["wiki-episode-number"] }, [text(step.number ? `Ep. ${step.number}` : start)]),
        element("span", { className: ["wiki-episode-title"] }, [text(step[locale])]),
      ])]);
    })),
  ]);
}

function formatNextEpisode(item: Element) {
  const [label, other] = allElements(item);
  if (label?.tagName !== "span" || other || childId(label)) return;
  if (item.children.some(node => node.type === "text" && node.value.trim())
      || label.children.some(node => node.type !== "text")) return;
  const match = /^(Próximo episodio|Next episode): (.+)$/u.exec(textNodes(label).map(node => node.value).join("").trim());
  if (!match) return;
  item.properties.className = ["wiki-next-episode"];
  item.children = [
    element("span", {}, [text(match[1])]), text(" "),
    element("strong", {}, [text(match[2])]),
  ];
}

function collapsedItemTable(table: Element, locale: ReadingLocale) {
  const [head, body, extra] = onlyRows(table);
  if (!head || !body || extra) return;
  const [label, extraLabel] = allElements(head);
  const [content, extraContent] = allElements(body);
  if (!label || extraLabel || !content || extraContent || !childrenOf(content, "table").length) return;

  const links = allElements(label).flatMap(node => node.tagName === "a" ? [node] : childrenOf(node, "a"));
  const [link, otherLink] = links;
  if (!link || otherLink || !linkedItemId(link.properties.href)) return;
  const title = textNodes(label).map(part => part.value).join("").trim();
  if (!title) return;
  const itemLink = element("a", { ...link.properties, ariaLabel: (locale === "es" ? "Ficha del objeto " : "Item details for ") + title }, [
    text(locale === "es" ? "Ficha del objeto" : "Item details"),
  ]);
  const blocks = content.children.map(block => block.type === "element" && block.tagName === "table"
    ? tableFrame(block) : block);
  return tableDisclosure(table.properties.id, label, title, [itemLink, ...blocks], content.properties.id);
}

function collapsedSectionTable(table: Element) {
  const [head, firstRow] = onlyRows(table);
  if (!head || !firstRow) return;
  const [label, extra] = allElements(head);
  if (!label || extra || !(Number(label.properties.colSpan) > 1) || !childrenOf(label, "img").length) return;
  const title = textNodes(label).map(part => part.value).join("").trim();
  if (!title) return;

  const [body] = childrenOf(table, "tbody");
  body.children.splice(body.children.indexOf(head), 1);
  const { id, ...properties } = table.properties;
  table.properties = properties;
  return tableDisclosure(id, label, title, [tableFrame(table)]);
}

function tableDisclosure(id: Element["properties"]["id"], label: Element, title: string,
  content: ElementContent[], contentId?: Element["properties"]["id"]) {
  return element("details", { className: ["wiki-item-panel"], id }, [
    element("summary", { id: label.properties.id }, [
      element("span", { className: ["wiki-item-panel-title"] }, [...childrenOf(label, "img"), text(title)]),
    ]),
    element("div", { className: ["wiki-item-panel-body"], id: contentId }, content),
  ]);
}

function formatReferences(list: Element, locale: ReadingLocale) {
  const notes = childrenOf(list, "li");
  if (!notes.length || notes.some(note => !String(note.properties.id).startsWith("user-content-cite_note-"))) return;
  list.properties.className = ["wiki-references"];
  for (const note of notes) {
    const [backlinks] = childrenOf(note, "span");
    if (!backlinks) continue;
    const links = allElements(backlinks).flatMap(node => node.tagName === "a" ? [node] : childrenOf(node, "a"));
    if (!links.length || links.some(a => !String(a.properties.href).startsWith("#cite_ref-"))) continue;
    backlinks.properties.className = ["wiki-reference-links"];
    backlinks.children = links.map((link, i) => element("a", {
      ...link.properties, ariaLabel: (locale === "es" ? "Volver a la mención " : "Back to reference ") + (i + 1),
    }, [text(links.length === 1 ? "↩" : `↩${i + 1}`)]));
    note.children = [...note.children.filter(node => node !== backlinks), backlinks];
  }
}

function isLabelTable(table: Element) {
  const [row, extra] = onlyRows(table);
  if (!row || extra) return false;
  const [icon, name, other] = allElements(row);
  return icon?.tagName === "td" && name?.tagName === "td" && !other
    && !textNodes(icon).some(part => part.value.trim())
    && textNodes(name).some(part => part.value.trim());
}

function sideBySideTables(table: Element) {
  const [row, extra] = onlyRows(table);
  if (!row || extra || row.properties.id) return;
  const cells = allElements(row);
  if (cells.length < 2 || cells.length > 4) return;
  const tables = cells.flatMap(cell => {
    if (cell.tagName !== "td" || cell.properties.id || cell.properties.rowSpan || cell.properties.colSpan
        || cell.children.some(child => child.type === "text" && child.value.trim())) return [];
    const [inner, other] = allElements(cell);
    return inner?.tagName === "table" && !other ? [inner] : [];
  });
  return tables.length === cells.length ? tables : undefined;
}

function isAttackSpeedTable(table: Element): boolean {
  const header = table.children.find(child => child.type === "element" && child.tagName === "tbody");
  const row = header?.type === "element" && header.children.find(child => child.type === "element" && child.tagName === "tr");
  if (!row || row.type !== "element") return false;
  return row.children.some(cell => cell.type === "element" &&
    cell.children.some(part => part.type === "element" && part.properties.href === "/wiki/1834"));
}

function localizeItem(anchor: Element, locale: ReadingLocale, attackSpeed: boolean) {
  const item = linkedItemId(anchor.properties.href);
  if (!item) return;
  const terms = attackSpeed ? equipmentTypes[item] : names[item];
  const name = terms?.[locale];
  if (!name) return;
  const label = textNodes(anchor).filter(fragment => fragment.value.trim());
  if (label.length !== 1) return;
  const original = label[0].value;
  const bare = original.trim();
  if (!/\p{L}/u.test(bare) || isExampleItemLink(item, bare)) return;
  // A database link can label a price, a group or a modified item. Only the
  // source-aware importer can reconstruct those contexts from the Portuguese.
  if (!attackSpeed && !Object.values(terms).some(term => term?.toLowerCase() === bare.toLowerCase())) return;
  label[0].value = original.replace(bare, () => name);
}

function sectionList(sections: Section[]): Element {
  return element("ul", {}, sections.map(({ id, label, children }) => element("li", {}, [
    element("a", { href: `#${encodeURIComponent(id)}` }, [text(label)]),
    ...(children.length ? [sectionList(children)] : []),
  ])));
}

const glossaryLetter = /^(?:user-content-)?([A-Z#])$/u;

function alphabeticalHeading(heading: Element) {
  for (const target of [heading, ...childrenOf(heading, "span")]) {
    const { id } = target.properties;
    const match = typeof id === "string" && glossaryLetter.exec(id);
    if (match) {
      target.children = [text(match[1])];
      heading.properties.className = ["wiki-glossary-letter"];
      return String(id);
    }
  }
}

function isAlphabeticalTable(table: Element) {
  const [row, extraRow] = onlyRows(table);
  if (!row || extraRow) return false;
  const [cell, extraCell] = allElements(row);
  if (cell?.tagName !== "th" || extraCell) return false;
  const [paragraph, extraContent] = allElements(cell);
  if (paragraph?.tagName !== "p" || extraContent) return false;
  const links = allElements(paragraph);
  return links.length >= 10 && links.every(link => link.tagName === "a" && /^#[A-Z#]$/u.test(String(link.properties.href)))
    && paragraph.children.every(child => child.type !== "text" || !child.value.trim());
}

export function layoutWikiContent(options: Options) {
  return (tree: Root) => {
    decorateArticle(tree, options.presentation);
    const offsets = new Set(options.infoboxes);
    const sections: Section[] = [];
    const ancestry: Section[] = [];
    const collapsedTables = new Set(options.presentation?.collapsedTables);
    const sectionTables = new Set(options.presentation?.sectionTables);
    const rightFigures = new Set(options.presentation?.rightFigures);
    const tables: { parent: Root | Element; table: Element; boxed: boolean; collapsed: boolean }[] = [];
    const headings: { node: Element; id: string; label: string }[] = [];
    let tableOffset = 0;
    let figureOffset = 0;
    let generatedHeading = 0;
    let spriteGroup = 0;

    function inspect(parent: Root | Element, insideTable = false, attackSpeed = false) {
      let previous: Element | undefined;
      for (const node of parent.children) {
        if (node.type !== "element") continue;
        if (node.tagName === "ul") alignArticleList(node, options.locale, previous);
        if (node.tagName === "ol") formatReferences(node, options.locale);
        if (!insideTable && node.tagName === "li") formatNextEpisode(node);
        if (insideTable && !previous && node.tagName === "tr") addBoosterNote(node, options.locale);
        if (node.tagName === "figure") {
          const rightAligned = rightFigures.has(figureOffset++);
          if (!insideTable && rightAligned) {
            node.properties.className = ["wiki-right-figure"];
            trimFigureSpacing(parent, node);
          } else if (!insideTable && !previous && childrenOf(node, "figcaption").length
              && allElements(parent)[1]?.tagName === "p") {
            node.properties.className = ["wiki-intro-figure"];
          }
        }
        previous = node;
        if (node.tagName === "table") {
          const offset = tableOffset++;
          const boxed = offsets.has(offset) && !(parent.type === "element" && parent.tagName === "details");
          const episodes = !boxed ? episodeNavigation(node, options.locale) : undefined;
          const section = !boxed && sectionTables.has(offset) ? collapsedSectionTable(node) : undefined;
          const replacement = episodes ?? section;
          if (replacement) parent.children[parent.children.indexOf(node)] = replacement;
          else if (!insideTable) tables.push({ parent, table: node, boxed, collapsed: collapsedTables.has(offset) });
          else if (isLabelTable(node)) node.properties.className = ["wiki-label-table"];
          inspect(node, true, attackSpeed || isAttackSpeedTable(node));
          continue;
        }
        if (node.tagName === "a") {
          localizeItem(node, options.locale, attackSpeed);
          if (attackSpeed && node.properties.href === "/wiki/1834") {
            node.children = [text(options.locale === "es" ? "Vel. de ataque" : "Attack Speed")];
          }
        }
        if (node.tagName === "th" && node.children.length === 1) {
          const [label] = node.children;
          if (label.type === "text" && label.value.trim() === "Sprita") label.value = "Sprite";
        }
        if (insideTable && normalizeSpritePanels(node, `wiki-sprites-${spriteGroup + 1}`, options.mount)) spriteGroup++;
        if (!insideTable && /^h[1-6]$/.test(node.tagName)) {
          if (node.tagName === "h1") node.tagName = "h2";
          const level = Number(node.tagName[1]);
          const letter = options.alphabetical && level === 2 ? alphabeticalHeading(node) : undefined;
          const label = textNodes(node).map(fragment => fragment.value).join("").trim().replace(/\s+/g, " ");
          if (label) {
            const existingId = letter ?? childId(node);
            const id = existingId ?? `wiki-heading-${++generatedHeading}`;
            if (!existingId) node.properties.id = id;
            headings.push({ node, id, label });
            const section = { id, label, level, children: [] };
            while (ancestry.length && ancestry[ancestry.length - 1].level >= level) ancestry.pop();
            (ancestry.at(-1)?.children ?? sections).push(section);
            ancestry.push(section);
          }
        }
        inspect(node, insideTable, attackSpeed);
      }
    }

    inspect(tree);
    const boxes = tables.filter(({ boxed }) => boxed);
    const primary = boxes.length === 1 ? boxes[0] : undefined;
    const alphabetTable = options.alphabetical ? tables.find(({ boxed, table }) => !boxed && isAlphabeticalTable(table)) : undefined;
    const letters = alphabetTable ? sections.filter(({ id }) => glossaryLetter.test(id)) : [];
    const alphabet = letters.length && element("nav", {
      className: ["wiki-glossary-index"], ariaLabel: options.locale === "es" ? "Índice alfabético" : "Alphabetical index",
    }, [sectionList(letters)]);
    for (const entry of tables) {
      const { parent, table, boxed, collapsed } = entry;
      const index = parent.children.indexOf(table);
      if (entry === primary) {
        parent.children.splice(index, 1);
      } else if (alphabet && entry === alphabetTable) {
        parent.children[index] = alphabet;
      } else {
        const group = boxed ? undefined : sideBySideTables(table);
        const panel = !boxed && collapsed ? collapsedItemTable(table, options.locale) : undefined;
        const frame = panel ?? (group ? element("div", { className: ["wiki-table-group"], id: table.properties.id }, group.map(tableFrame))
          : (boxed ? undefined : skillList(table)) ?? tableFrame(table));
        parent.children[index] = boxed ? element("div", { className: ["wiki-inline-facts"] }, [frame]) : frame;
      }
    }

    const hasProse = tree.children.some(node => node.type === "element" && textNodes(node).some(part => part.value.trim()));
    if (!sections.length && hasProse) {
      sections.push({ id: "wiki-overview", label: options.overview, level: 2, children: [] });
      if (primary) {
        const heading = element("h2", {}, [text(options.overview)]);
        headings.push({ node: heading, id: "wiki-overview", label: options.overview });
        tree.children.unshift(heading);
      }
    }
    const ids = new Set(["wiki-start", "wiki-details", "wiki-overview"]);
    if (options.titleId) ids.add(options.titleId);
    function collectIds(parent: Root | Element) {
      for (const node of allElements(parent)) {
        if (typeof node.properties.id === "string") ids.add(node.properties.id);
        collectIds(node);
      }
    }
    collectIds(tree);
    for (const alias of Object.values(options.previousHeadings ?? {}).flat()) ids.add(alias);
    for (const { node, id, label } of headings) {
      const previous = options.previousHeadings?.[id] ?? [];
      const base = headingSlug(label) || "wiki-section";
      let fragment = base;
      for (let suffix = 2; (fragment !== id && ids.has(fragment) && !previous.includes(fragment)) || ids.has(`user-content-${fragment}`); suffix++) {
        fragment = `${base}-${suffix}`;
      }
      if (fragment !== id) {
        if (node.properties.id) node.children.push(element("span", { id: fragment }));
        else node.properties.id = fragment;
      }
      ids.add(fragment);
      for (const alias of previous) {
        if (alias !== fragment && alias !== id) node.children.push(element("span", { id: alias }));
      }
      node.properties.dataHeading = fragment;
      node.children.push(element("button", { dataHeadingLink: fragment, dataHeadingTitle: label }));
    }
    const links = [
      { id: "wiki-start", label: options.start, level: 1, children: [] },
      ...sections,
      ...(primary ? [{ id: "wiki-details", label: options.details, level: 2, children: [] }] : []),
    ];
    const nav = element("nav", { className: ["wiki-contents"], ariaLabel: options.index }, [
      element("details", { open: true }, [
        element("summary", { className: ["wiki-contents-title"] }, [text(options.index)]),
        sectionList(links),
      ]),
    ]);
    const facts = primary && element("aside", {
      id: "wiki-details", className: ["wiki-facts", "prose"], ariaLabel: options.details,
    }, [tableFrame(primary.table)]);
    const prose = element("div", { className: ["wiki-prose", "prose"], id: "wiki-overview" },
      tree.children.filter((child): child is ElementContent => child.type !== "doctype"));
    tree.children = [element("div", {
      className: ["wiki-columns", ...(facts ? ["wiki-columns-with-facts"] : []), ...(alphabet ? ["wiki-glossary"] : [])],
    }, [nav, ...(facts ? [facts] : []), prose])];
  };
}
