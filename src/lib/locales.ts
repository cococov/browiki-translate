export const readingLocales = ["es", "en"] as const;
export const locales = [...readingLocales, "pt"] as const;
export type Locale = (typeof locales)[number];
export type ReadingLocale = (typeof readingLocales)[number];

export type EditionKind = "automaticTranslation" | "reviewedTranslation" | "summary" | "sourceOnly";

export const languages = {
  es: { label: "Español", tag: "es", flag: "es" },
  en: { label: "English", tag: "en", flag: "gb" },
  pt: { label: "Português", tag: "pt-BR", flag: "br" },
};

export const isLocale = (value: string): value is Locale =>
  locales.some(locale => locale === value);

export const copy = {
  es: {
    skip: "Saltar al contenido", language: "Idioma", theme: "Cambiar tema",
    credit: "El contenido original es de",
    role: "ROLA Tools publica las versiones en español e inglés.",
    sourceImported: "Última actualización desde bROWiki",
    wikiModified: "Última modificación de la wiki", articleModified: "Última modificación en ROLA Tools",
    contributors: "Colaboradores",
    original: "Leer en bROWiki", revision: "Revisión original", home: "Inicio",
    boosterPremiumNote: "El equipo Automatron de apoyo es exclusivo de Booster Premium.",
    contents: "En esta página", top: "Inicio", details: "Ficha", overview: "Información", mount: "Montura",
    sourceModified: "Fecha de la revisión en bROWiki", sourceChecked: "Origen comprobado el",
    newerRevision: "Hay una revisión más reciente en bROWiki",
    title: "Wiki de Ragnarok Online LATAM",
    description: "Consulta clases, habilidades, instancias y sistemas de juego. Explora las guías de bROWiki y lee las referencias disponibles en español.",
    featured: "Destacados", quickGuides: "Accesos rápidos", update: "Actualización", eventEnded: "Finalizó el", eventCalendar: "Calendario de eventos",
    topics: "Guías principales", otherGuides: "Otras guías", catalog: "Índice",
    relatedNavigation: "Navegación relacionada", archivedNavigation: "Navegación de la revisión archivada", copyNavigation: "Copiar comando de navegación",
    navigationCopied: "Copiado", navigationCopyFailed: "No se pudo copiar el comando",
    copyHeading: "Copiar enlace", headingCopied: "Enlace copiado", headingCopyFailed: "No se pudo copiar el enlace",
    index: "Índice de bROWiki",
    search: "Buscar en la wiki", placeholder: "Busca una clase, habilidad o guía…",
    searchButton: "Buscar", results: "Resultados", noResults: "No encontramos artículos con esa búsqueda.",
    previous: "Anterior", next: "Siguiente", pagination: "Páginas del índice",
    sourceOnly: "Original en portugués", summary: "Referencia breve",
    automaticTranslation: "Traducción automática", reviewedTranslation: "Traducción revisada", unavailable: "Este artículo aún no tiene traducción al español.",
    count: (shown: string, total: string) => total === "1" ? "1 entrada" : total === "0" ? "0 entradas" : `${shown} de ${total} entradas`,
  },
  en: {
    skip: "Skip to content", language: "Language", theme: "Switch theme",
    credit: "Original content by",
    role: "ROLA Tools publishes the Spanish and English editions.",
    sourceImported: "Last update from bROWiki",
    wikiModified: "Last wiki modification", articleModified: "Last modified on ROLA Tools",
    contributors: "Contributors",
    original: "Read on bROWiki", revision: "Source revision", home: "Home",
    boosterPremiumNote: "Automatron support equipment is exclusive to Premium Booster.",
    contents: "On this page", top: "Overview", details: "Quick facts", overview: "Details", mount: "Mount",
    sourceModified: "bROWiki revision date", sourceChecked: "Source checked on",
    newerRevision: "A newer revision is available on bROWiki",
    title: "Ragnarok Online LATAM Wiki",
    description: "Look up classes, skills, instances, and game mechanics. Browse the bROWiki catalog and read the references available in English.",
    featured: "Featured", quickGuides: "Quick links", update: "Update", eventEnded: "Ended on", eventCalendar: "Event calendar",
    topics: "Main guides", otherGuides: "Other guides", catalog: "Index",
    relatedNavigation: "Related navigation", archivedNavigation: "Navigation from the archived revision", copyNavigation: "Copy navigation command",
    navigationCopied: "Copied", navigationCopyFailed: "Could not copy the command",
    copyHeading: "Copy link", headingCopied: "Link copied", headingCopyFailed: "Could not copy the link",
    index: "bROWiki index",
    search: "Search the wiki", placeholder: "Search for a class, skill, or guide…",
    searchButton: "Search", results: "Search results", noResults: "No articles matched your search.",
    previous: "Previous", next: "Next", pagination: "Index pages",
    sourceOnly: "Portuguese original", summary: "Quick reference",
    automaticTranslation: "Machine translation", reviewedTranslation: "Reviewed translation", unavailable: "An English translation is not available yet.",
    count: (shown: string, total: string) => total === "1" ? "1 entry" : total === "0" ? "0 entries" : `${shown} of ${total} entries`,
  },
  pt: {
    skip: "Ir para o conteúdo", language: "Idioma", theme: "Alternar tema",
    credit: "O conteúdo original é do",
    role: "O ROLA Tools publica as versões em espanhol e inglês.",
    sourceImported: "Última atualização do bROWiki",
    wikiModified: "Última alteração na wiki", articleModified: "Última alteração no ROLA Tools",
    original: "Ler no bROWiki",
    copyHeading: "Copiar link", headingCopied: "Link copiado", headingCopyFailed: "Não foi possível copiar o link",
  },
};
