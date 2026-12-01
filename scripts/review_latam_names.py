"""Apply verified LATAM names and editorial corrections to matching source text."""
import argparse
import json
import re
import tomllib
from pathlib import Path

from lxml import html

from audit_translations import protected_attrs
from translate_articles import ARTICLES, CATALOG, LANGUAGES, PROJECT, SKIP_TEXT, TERMINOLOGY, normalize, numbers, prepare, preserve_space

GUIDES = {
    72: ("Manage items, compare gear, and learn how equipment and inventory work.",
         "Gestiona objetos, compara equipo y consulta cómo funcionan el equipamiento y el inventario."),
    64: ("Classes, job changes, and transcendent jobs in Ragnarok Online LATAM.",
         "Clases, cambios de clase y renacimiento en Ragnarok Online LATAM."),
    67: ("The Skill Window, shortcuts, skill reset, casting, cooldowns, and status icons.",
         "La ventana de habilidades, los atajos, el reinicio, la conjuración, la recarga y los íconos de estado."),
    89: ("Instance entry, level requirements, rewards, and cooldowns.",
         "Acceso a instancias, niveles requeridos, recompensas y tiempos de recarga."),
}
LINK = re.compile(r"^/wiki/([1-9]\d*)(?:#.*)?$")
SKILL_LINK = re.compile(r"^https?://(?:www\.)?divine-pride\.net/database/skill/([1-9]\d*)(?:[/?#]|$)", re.IGNORECASE)
SKILL_CODE = re.compile(r"[A-Z][A-Z0-9]+_[A-Z0-9_]+ \([1-9]\d*\)")
SKILL_TITLES = {int(key): value for key, value in TERMINOLOGY["skillTitles"].items()}
SKILL_PAGES = TERMINOLOGY["skillPages"]
STAT_MODIFIER = re.compile(r"^(.+?)(?:\s+|(?=[+−-]))([+−-]?\s*\d[\d.,%~+−– -]*\.?)$")


def stat_correction(source, order, stats):
    if source in stats["short"]:
        return stats["short"][source][order]
    if pair := stats["labels"].get(source.casefold()):
        return pair[order]
    if match := STAT_MODIFIER.fullmatch(source):
        pair = stats["short"].get(match[1]) or stats["labels"].get(match[1].casefold())
        if pair:
            return f"{pair[order]} {match[2]}"
    return None


def read(path):
    return json.loads(path.read_text())


def edition_fields(old, new):
    yield "text", old.text, new.text
    yield "tail", old.tail, new.tail
    yield "alt", old.get("alt"), new.get("alt")


def canonical_names():
    names = dict(SKILL_TITLES)
    for section in read(PROJECT / "data/latam-names.json").values():
        names.update({int(key): value for key, value in section.items()})
    aliases = {key: {normalize(value.get("pt", "")).casefold()} for key, value in names.items()}
    for entry in CATALOG["pages"]:
        target = entry.get("target", entry["id"])
        if target in aliases and not entry.get("fragment"):
            aliases[target].add(normalize(entry["title"]).casefold())
    return names, aliases


def linked_page(node):
    if node.tag != "a":
        return None
    href = node.get("href", "")
    if match := LINK.fullmatch(href):
        return int(match[1])
    if match := SKILL_LINK.match(href):
        return SKILL_PAGES.get(match[1])
    return None


def review(entry, original, translated, names, aliases, phrases, stats=None):
    page_id, locale = entry["id"], entry["locale"]
    order = LANGUAGES.index(locale)
    corrections = {
        normalize(source): target[order]
        for source, target in {**phrases["shared"], **phrases.get(str(page_id), {})}.items()
    }
    folded = {source.casefold(): target for source, target in corrections.items()}
    changes = {}
    skill = SKILL_TITLES.get(page_id) if page_id in names else None
    first_table = next(original.iter("table"), None) if skill else None
    name_rows = set(first_table.xpath("./tbody/tr[position()<=3]/td/small")) if first_table is not None else set()

    for old, new in zip(original.iter(), translated.iter(), strict=True):
        if old.tag != new.tag or protected_attrs(old) != protected_attrs(new):
            raise ValueError(f"Source structure differs for {locale}/{page_id}")
        linked = linked_page(old)

        for attribute, source, current in edition_fields(old, new):
            if not source or not source.strip():
                continue
            normalized = normalize(source)
            key = normalized.casefold()
            label = corrections.get(normalized, folded.get(key))
            if label is None and stats and attribute != "alt" and (attribute == "tail" or old.tag not in SKIP_TEXT):
                label = stat_correction(normalized, order, stats)
            if label is None and skill and attribute in {"text", "tail"} and SKILL_CODE.fullmatch(normalized):
                label = normalized
            if label is None and old in name_rows and attribute == "text" and " / " in normalized:
                label = " / ".join(dict.fromkeys(skill[language] for language in LANGUAGES))
            if label is None and attribute == "text" and key in aliases.get(linked, ()):
                label = names[linked][locale]
            if label is None and key in aliases.get(page_id, ()):
                label = names[page_id][locale]
            if label is None or numbers(source) != numbers(label):
                continue
            updated = preserve_space(source, label)
            if label.startswith((".", ",")):
                updated = updated.lstrip()
            if current == updated:
                continue
            if attribute == "alt":
                new.set("alt", updated)
            else:
                setattr(new, attribute, updated)
            changes[key] = label
    return changes


def editorial_edits(categories):
    return {
        int(page_id): {**category["shared"], **edits}
        for category in categories.values()
        for page_id, edits in category.items()
        if page_id != "shared"
    }


def prose_description(original, translated, corrections, fallback):
    keys = {normalize(source).casefold() for source in corrections}
    for source, localized in zip(original.xpath(".//p[not(ancestor::table)]"),
                                 translated.xpath(".//p[not(ancestor::table)]"), strict=True):
        if not any(normalize(fragment).casefold() in keys for fragment in source.xpath(".//text()")):
            continue
        description = normalize(localized.text_content())
        if description and len(description) <= 180:
            return description
    return fallback


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--prose", action="store_true", help="Only apply the editorial pass to selected articles")
    mode.add_argument("--skills", action="store_true", help="Review skill pages and exact skill names in links from other articles")
    mode.add_argument("--stats", action="store_true", help="Review stat labels and numeric modifiers by source, including Random Options")
    cli.add_argument("--ids", type=int, nargs="+")
    args = cli.parse_args()

    names, aliases = canonical_names()
    if args.skills:
        names = SKILL_TITLES
        aliases = {key: aliases[key] for key in names}
    stats = None
    if args.stats:
        names, aliases = {}, {}
        with (PROJECT / "data/stat-terminology.toml").open("rb") as file:
            terms = tomllib.load(file)
        stats = {
            "short": {key: pair for key, pair in terms["labels"].items() if key.isupper()},
            "labels": {key.casefold(): pair for key, pair in terms["labels"].items() if not key.isupper()}
                | {key.casefold(): pair for key, pair in terms["exact"].items()},
        }
    phrases = read(PROJECT / "data/latam-phrases.json")
    with (PROJECT / "data/latam-prose.toml").open("rb") as file:
        categories = tomllib.load(file)
    if args.stats:
        categories = {section: categories[section] for section in ("random_options", "statistics", "weapon_families")}
    editorial = editorial_edits(categories)
    skill_phrases = categories.get("skills", {}).get("shared", {})
    revisions = read(PROJECT / "data/translations.json")
    changed = dict.fromkeys(LANGUAGES, 0)
    labels = dict.fromkeys(LANGUAGES, 0)
    for locale in LANGUAGES:
        (args.output / locale).mkdir(parents=True, exist_ok=True)

    for entry in revisions:
        page_id, locale = entry["id"], entry["locale"]
        selected = args.stats or args.skills or page_id in editorial or (not args.prose and (page_id in GUIDES or page_id in names))
        if page_id not in ARTICLES or not selected or (args.ids and page_id not in args.ids):
            continue
        if not entry.get("automatic") or not entry.get("htmlFile"):
            continue
        source = read(args.source / f"{page_id}.json")
        if source["sourceRevision"] != entry["sourceRevision"]:
            raise ValueError(f"Source revision differs for {locale}/{page_id}")
        original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
        translated = html.fromstring((PROJECT / "data/article-bodies" / entry["htmlFile"]).read_text())
        key = str(page_id)
        if args.stats:
            edits = {"shared": {}, key: editorial.get(page_id, {})}
        elif args.skills and page_id not in SKILL_TITLES:
            edits = {"shared": {}, key: {}}
        else:
            common = {**phrases["shared"], **skill_phrases} if page_id in SKILL_TITLES else phrases["shared"]
            edits = {"shared": common, key: {**phrases.get(key, {}), **editorial.get(page_id, {})}}
        applied = review(entry, original, translated, names, aliases, edits, stats)

        title, description = entry["title"], entry["description"]
        if not args.stats and (not args.skills or page_id in SKILL_TITLES):
            title = {"en": "Items", "es": "Objetos"}[locale] if page_id == 72 else names.get(page_id, {}).get(locale, title)
            description = GUIDES[page_id][LANGUAGES.index(locale)] if page_id in GUIDES else description
        if page_id in editorial and (not args.skills or page_id in SKILL_TITLES):
            description = prose_description(original, translated, editorial[page_id], description)
        if not applied and title == entry["title"] and description == entry["description"]:
            continue
        updated = {key: value for key, value in entry.items() if key != "htmlFile"}
        updated.update(title=title, description=description, html=html.tostring(translated, encoding="unicode"))
        (args.output / locale / f"{page_id}.json").write_text(json.dumps(updated, ensure_ascii=False) + "\n")
        changed[locale] += 1
        labels[locale] += len(applied)

    for locale in LANGUAGES:
        print(f"{locale}: {changed[locale]} editions updated, {labels[locale]} distinct text fragments corrected")


if __name__ == "__main__":
    main()
