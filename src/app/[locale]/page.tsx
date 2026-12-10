import { socialMetadata } from "@/lib/social-cards";
import { ArrowRight, ArrowUpRight, BookOpen, Castle, Gem, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CatalogSearch } from "@/components/catalog-search";
import { WikiHeading } from "@/components/wiki-heading";
import { SourceLink, WikiShell } from "@/components/wiki-shell";
import { articleLanguages, articlePath, entryPath, getEntry, home, sourceSite } from "@/lib/catalog";
import { headingSlug } from "@/lib/heading-slug";
import { copy, isLocale } from "@/lib/locales";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
};

const wikiMedia = "https://media.browiki.org/";

const featuredGuides = [
  {
    id: 9242, image: "6/6f/HarvestFestival.jpg", endedOn: "2026-11-23",
    es: { title: "Festival de la Cosecha", description: "Consulta las misiones y recompensas del festival de Alberta." },
    en: { title: "Harvest Festival", description: "Browse the quests and rewards from Alberta’s Harvest Festival." },
  },
  {
    id: 64, image: "thumb/2/2a/Classes4EX.png/640px-Classes4EX.png",
    es: { title: "Rebalanceo de habilidades", description: "La actualización ajustó más de 153 habilidades y añadió 6 nuevas." },
    en: { title: "Skill rebalance", description: "The update rebalanced more than 153 skills and added 6 new ones." },
  },
  {
    id: 11849, image: "thumb/2/23/CastelodeGelo.png/640px-CastelodeGelo.png",
    es: { title: "Episodio 19 · Issgard", description: "Explora Issgard y consulta las misiones principales del episodio." },
    en: { title: "Episode 19 · Issgard", description: "Explore Issgard and find the episode’s main quests." },
  },
] as const;

const quickGuides = [
  [64, "thumb/6/69/Profiss%C3%B5es2.jpg/250px-Profiss%C3%B5es2.jpg", "Clases", "Jobs"],
  [88, "6/6a/Inicial_Eden.png", "Grupo del Edén", "Eden Group"],
  [89, "thumb/4/4a/Airplane.png/250px-Airplane.png", "Instancias", "Instances"],
  [81, "e/ea/MvPlro.png", "MVP", "MVP"],
  [96, "1/19/Fotogde00.jpg", "Guerra del Emperium", "War of Emperium"],
] as const;

const mainGuides = [
  [66, "3/35/Bt_status.png", "Atributos", "Stats"],
  [72, "a/a8/Bt_equip.png", "Inventario", "Inventory", "Inventário"],
  [67, "a/a7/Bt_skill.png", "Habilidades", "Skills"],
  [7422, "0/0d/Bt_booking.png", "Dónde subir de nivel", "Where to level", "Mapas_para_evoluir"],
  [82, "0/0c/Bt_status_doram.png", "Mascotas", "Pets"],
  [2682, "f/ff/Bt_item.png", "Kafra", "Kafra", "Corporação_Kafra"],
  [7422, "e/e9/Bt_map.png", "Mapas", "Maps"],
  [87, "c/c7/Bt_quest.png", "Misiones", "Quests"],
  [97, "7/72/Bt_guild.png", "Clan", "Guild"],
  [98, "6/69/Bt_party.png", "Grupo", "Party"],
  [7224, "d/df/Bt_archievment.png", "Logros", "Achievements"],
  [99, "6/63/Bt_battle.png", "Batallas campales", "Battlegrounds"],
  [6772, "3/3c/Bt_interface.png", "Interfaz", "Interface"],
  [60, "9/92/Bt_option.png", "Comandos", "Commands"],
  [6970, "f/f2/Bt_mail.png", "RODEX", "RODEX"],
  [7703, "2/2a/Bt_attendance.png", "Recompensas de inicio de sesión", "Login rewards"],
  [4883, "0/0e/Bt_navigation.png", "Navegación", "Navigation"],
  [9793, "c/cc/Bt_bank.png", "Banco", "Banking"],
  [9680, "c/c0/Bt_shop.png", "JoyCoins", "JoyCoins"],
  [10055, "d/d5/Bt_talentpoint.png", "Liga de Exploradores", "Explorers League"],
  [63, "4/44/Bt_tips.png", "Glosario", "Glossary"],
  [10940, "2/2c/Bt_repute.png", "Reputación", "Reputation"],
  [103, "f/fd/Bt_rune_press.png", "Refinamiento", "Refinement"],
  [6987, "9/91/Bt_probability.png", "Bonificaciones aleatorias", "Random Options"],
  [61, "9/91/Bt_adventureguide_press.png", "Episodios", "Episodes"],
  [73, "2/2e/Bt_rec.png", "Replay", "Replay"],
  [10095, "3/39/Bt_sns.png", "Builds", "Builds"],
] as const;

const guideGroups = [
  { es: "Mecánicas", en: "Mechanics", entries: [[6772, "Interfaz", "Interface"], [60, "Comandos", "Commands"], [74, "Efectos negativos", "Status Effects"], [72, "Inventario", "Inventory", "Inventário"], [97, "Clan", "Guild"], [63, "Glosario", "Glossary"], [82, "Mascotas", "Pets"]] },
  { es: "Objetos y mejoras", en: "Items and upgrades", entries: [[108, "Encantamiento", "Enchanting"], [102, "Cartas", "Cards"], [6987, "Bonificaciones aleatorias", "Random Options"], [76, "Culinaria", "Cooking"]] },
  { es: "Mapas y desafíos", en: "Maps and challenges", entries: [[77, "Monstruos", "Monsters"], [148, "Espacio Dimensional", "Dimensional Gap"], [11047, "Torre de la Constelación", "Constellation Tower"], [10940, "Reputación", "Reputation"]] },
] as const;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const path = articlePath(locale, home.id);
  if (locale === "pt") return { ...await socialMetadata(locale, "home"), title: home.title, robots: { index: false, follow: true } };
  return {
    ...await socialMetadata(locale, "home"),
    title: copy[locale].title,
    description: copy[locale].description,
    alternates: { canonical: path, languages: articleLanguages(home.id) },
    robots: query.q || query.page ? { index: false, follow: true } : undefined,
  };
}

export default async function WikiHome({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale === "pt") return <WikiShell locale={locale}>
    <div className="article-heading simple">
      <WikiHeading as="h1" id={headingSlug(home.title)} title={home.title} locale={locale} />
      <SourceLink entry={home} locale={locale} />
    </div>
  </WikiShell>;

  const text = copy[locale];
  const legacy = await searchParams;
  const query = new URLSearchParams();
  if (typeof legacy.q === "string" && legacy.q) query.set("q", legacy.q);
  if (typeof legacy.page === "string" && legacy.page) query.set("page", legacy.page);
  if (query.size) redirect(`/${locale}/index?${query}`);
  const quests = getEntry(87);
  const eventDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });

  return <WikiShell locale={locale}>
    <section className="hero">
      <div className="hero-content">
        <WikiHeading as="h1" id={headingSlug(text.title)} title={text.title} locale={locale} />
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

    <section className="featured-guides" id="featured-heading" aria-labelledby={headingSlug(text.featured)}>
      <WikiHeading as="h2" id={headingSlug(text.featured)} title={text.featured} locale={locale} />
      <div className="featured-grid">
        {featuredGuides.map(guide => {
          const { id, image } = guide;
          const entry = getEntry(id);
          if (!entry) return null;
          const { title, description } = guide[locale];
          return <Link className="featured-card" href={entryPath(locale, entry)} key={id} prefetch={false}>
            <img className="featured-cover" src={wikiMedia + image} width={640} height={300} alt="" loading="lazy" decoding="async" />
            <div className="featured-body">
              <div className="featured-status">{"endedOn" in guide ? <>
                {text.eventEnded} <time dateTime={guide.endedOn}>{eventDate.format(new Date(guide.endedOn))}</time>
              </> : text.update}</div>
              <div className="featured-title"><h3>{title}</h3><ArrowRight size={19} aria-hidden="true" /></div>
              <p>{description}</p>
            </div>
          </Link>;
        })}
      </div>
      <ul className="quick-guides" aria-label={text.quickGuides}>
        {quickGuides.map(([id, image, es, en]) => {
          const entry = getEntry(id);
          if (!entry) return null;
          return <li key={id}><Link href={entryPath(locale, entry)} prefetch={false}>
            <img src={wikiMedia + image} width={250} height={86} alt="" loading="lazy" decoding="async" />
            <span>{locale === "es" ? es : en}</span>
          </Link></li>;
        })}
      </ul>
    </section>

    <section className="main-guides" id="main-guides-heading" aria-labelledby={headingSlug(text.topics)}>
      <div className="main-guides-heading">
        <WikiHeading as="h2" id={headingSlug(text.topics)} title={text.topics} locale={locale} />
        {quests && <Link href={entryPath(locale, quests, "Eventos")} prefetch={false}>
          {text.eventCalendar}<ArrowRight size={15} aria-hidden="true" />
        </Link>}
      </div>
      <ul className="main-guide-list">
        {mainGuides.map(([id, image, es, en, fragment]) => {
          const entry = getEntry(id);
          if (!entry) return null;
          return <li key={`${id}/${fragment ?? ""}`}><Link href={entryPath(locale, entry, fragment)} prefetch={false}>
            <img src={wikiMedia + image} width={30} height={30} alt="" loading="lazy" decoding="async" />
            <span>{locale === "es" ? es : en}</span>
          </Link></li>;
        })}
      </ul>
    </section>

    <section className="other-guides" id="other-guides-heading" aria-labelledby={headingSlug(text.otherGuides)}>
      <WikiHeading as="h2" id={headingSlug(text.otherGuides)} title={text.otherGuides} locale={locale} />
      <div className="guide-groups">
        {guideGroups.map(group => <div key={group.en}>
          <WikiHeading as="h3" id={headingSlug(group[locale])} title={group[locale]} locale={locale} />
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
