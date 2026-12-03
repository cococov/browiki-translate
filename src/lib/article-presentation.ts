import source from "../../data/article-presentation.json" with { type: "json" };
import navigation from "../../data/article-navigation.json" with { type: "json" };
import labels from "../../data/navigation-labels.json" with { type: "json" };
import type { ReadingLocale } from "./locales.ts";

export type Presentation = {
  rightFigures?: number[];
  collapsedTables?: number[];
  sectionTables?: number[];
  tints?: [number, string][];
  inks?: [number, string][];
  coordinates?: [number, [string, string, string]][];
  nav?: string[];
  archivedNavigation?: boolean;
};

type NavigationHeading = { label: string; id?: number; icon?: string };
type NavigationRow = NavigationHeading & { links: [number, string][] };
export type NavigationGroup = NavigationRow | (NavigationHeading & { rows: NavigationRow[] });
type RelatedNavigation = { title: string; groups: NavigationGroup[] };

const notes = source as unknown as Record<number, Presentation>;
const boxes = navigation as unknown as Record<string, RelatedNavigation>;
const names: Record<string, string[]> = labels;

export const getPresentation = (revision: number) => notes[revision];
export const getNavigation = (presentation?: Presentation) => (presentation?.nav ?? []).flatMap(key => boxes[key] ? [boxes[key]] : []);
export const getNavigationLabel = (label: string, locale: ReadingLocale) => names[label]?.[locale === "en" ? 0 : 1] ?? label;
