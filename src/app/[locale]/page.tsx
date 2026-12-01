import { ArrowRight, ArrowUpRight, Backpack, BookOpen, Castle, Compass, Gem, Map, Network, ScrollText, Sparkles, Swords, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CatalogSearch } from "@/components/catalog-search";
import { SourceLink, WikiShell } from "@/components/wiki-shell";
import { articlePath, entryPath, getEntry, getTitle, home, sourceSite } from "@/lib/catalog";
import { copy, isLocale, type ReadingLocale } from "@/lib/locales";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
};

const topics = [
  { id: 64, icon: Network, es: ["Clases", "Ramas de clase y progresión del personaje."], en: ["Jobs", "Job paths and character progression."] },
  { id: 66, icon: Swords, es: ["Atributos", "Estadísticas base y cómo afectan al combate."], en: ["Stats", "Base stats and how they affect combat."] },
  { id: 67, icon: Sparkles, es: ["Habilidades", "Conjuración, recarga e íconos de estado."], en: ["Skills", "Casting, cooldowns, and status icons."] },
  { id: 89, icon: Castle, es: ["Instancias", "Acceso, requisitos y tiempos de espera."], en: ["Instances", "Access, requirements, and cooldowns."] },
  { id: 88, icon: BookOpen, es: ["Grupo del Edén", "Misiones y equipo del Edén para progresar."], en: ["Eden Group", "Eden quests and equipment for leveling."] },
  { id: 72, icon: Backpack, es: ["Objetos", "Inventario, equipamiento y visuales."], en: ["Items", "Inventory, equipment, and costumes."] },
  { id: 2086, icon: ScrollText, es: ["Misiones", "Misiones para avanzar y obtener recompensas."], en: ["Quests", "Quests to progress and earn rewards."] },
  { id: 7422, icon: Map, es: ["Mapas", "Regiones y rutas de Rune-Midgard."], en: ["Maps", "Regions and routes across Rune-Midgard."] },
  { id: 4883, icon: Compass, es: ["Navegación", "Cómo encontrar mapas, NPC y coordenadas."], en: ["Navigation", "How to find maps, NPCs, and coordinates."] },
  { id: 98, icon: Users, es: ["Grupos", "Cómo jugar en grupo y compartir experiencia."], en: ["Parties", "Play in a party and share experience."] },
  { id: 103, icon: Gem, es: ["Refinamiento", "Materiales y riesgos al refinar equipo."], en: ["Refinement", "Materials and risks when refining gear."] },
  { id: 81, icon: Swords, es: ["MVP", "Jefes, recompensas y mecánicas de combate."], en: ["MVPs", "Bosses, rewards, and combat mechanics."] },
];

const guideGroups = [
  { es: "Mecánicas", en: "Mechanics", entries: [[6772, "Interfaz", "Interface"], [60, "Comandos", "Commands"], [74, "Efectos negativos", "Status Effects"], [72, "Inventario", "Inventory", "Inventário"], [97, "Clan", "Guild"], [63, "Glosario", "Glossary"], [82, "Mascotas", "Pets"]] },
  { es: "Objetos y mejoras", en: "Items and upgrades", entries: [[108, "Encantamiento", "Enchanting"], [102, "Cartas", "Cards"], [6987, "Bonificaciones aleatorias", "Random Options"], [76, "Culinaria", "Cooking"]] },
  { es: "Mapas y desafíos", en: "Maps and challenges", entries: [[77, "Monstruos", "Monsters"], [148, "Espacio Dimensional", "Dimensional Gap"], [11047, "Torre de la Constelación", "Constellation Tower"], [10940, "Reputación", "Reputation"]] },
] as const;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const path = articlePath(locale, home.id);
  if (locale === "pt") return { title: home.title, robots: { index: false, follow: true } };
  return {
    title: copy[locale].title,
    description: copy[locale].description,
    alternates: { canonical: path, languages: { es: "/es", en: "/en", "x-default": "/es" } },
    robots: query.q || query.page ? { index: false, follow: true } : undefined,
  };
}

export default async function WikiHome({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale === "pt") return <WikiShell locale={locale}>
    <div className="article-heading simple">
      <h1>{home.title}</h1>
      <SourceLink entry={home} locale={locale} />
    </div>
  </WikiShell>;

  const text = copy[locale];
  const legacy = await searchParams;
  const query = new URLSearchParams();
  if (typeof legacy.q === "string" && legacy.q) query.set("q", legacy.q);
  if (typeof legacy.page === "string" && legacy.page) query.set("page", legacy.page);
  if (query.size) redirect(`/${locale}/index?${query}`);

  return <WikiShell locale={locale}>
    <section className="hero">
      <div className="hero-content">
        <h1>{text.title}</h1>
        <p className="hero-description">{text.description}</p>
        <CatalogSearch locale={locale} />
        <p className="hero-credit">{text.credit} <a href={`${sourceSite}/wiki/BROWiki`} hrefLang="pt-BR">bROWiki <ArrowUpRight size={13} aria-hidden="true" /></a>. {text.role}</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orbit orbit-outer" /><div className="orbit orbit-inner" />
        <div className="book"><BookOpen size={88} strokeWidth={1.15} /></div>
        <span className="art-icon art-top"><Sparkles size={24} /></span>
        <span className="art-icon art-right"><Castle size={25} /></span>
        <span className="art-icon art-bottom"><Gem size={23} /></span>
      </div>
    </section>

    <section className="topic-section" aria-labelledby="topic-heading">
      <h2 id="topic-heading">{text.topics}</h2>
      <div className="topic-grid">
        {topics.map(({ id, icon: Icon, ...labels }) => {
          const entry = getEntry(id);
          if (!entry) return null;
          const [title, description] = labels[locale];
          return <Link className="topic-card" href={entryPath(locale, entry)} key={id}>
            <div className="topic-top"><span className="topic-icon"><Icon size={21} aria-hidden="true" /></span><ArrowRight size={17} className="topic-arrow" aria-hidden="true" /></div>
            <h3>{title}</h3>
            <p>{description}</p>
          </Link>;
        })}
      </div>
    </section>

    <section className="other-guides" aria-labelledby="other-guides-heading">
      <h2 id="other-guides-heading">{text.otherGuides}</h2>
      <div className="guide-groups">
        {guideGroups.map(group => <div key={group.en}>
          <h3>{group[locale]}</h3>
          <ul>{group.entries.map(([id, es, en, fragment]) => {
            const entry = getEntry(id);
            if (!entry) return null;
            return <li key={id}><Link href={entryPath(locale, entry, fragment)}>{locale === "es" ? es : en}</Link></li>;
          })}</ul>
        </div>)}
      </div>
    </section>
  </WikiShell>;
}
