"""Apply verified LATAM names and editorial corrections to matching source text."""
import argparse
import json
import re
import tomllib
from pathlib import Path

from lxml import html

from audit_translations import protected_attrs
from translate_articles import ARTICLES, CATALOG, LANGUAGES, PROJECT, TERMINOLOGY, normalize, numbers, prepare, preserve_space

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


def read(path):
    return json.loads(path.read_text())


def edition_fields(old, new):
    yield "text", old.text, new.text
    yield "tail", old.tail, new.tail
    yield "alt", old.get("alt"), new.get("alt")


def canonical_names():
    names = {int(key): value for key, value in TERMINOLOGY["skillTitles"].items()}
    for section in read(PROJECT / "data/latam-names.json").values():
        names.update({int(key): value for key, value in section.items()})
    aliases = {key: {normalize(value.get("pt", "")).casefold()} for key, value in names.items()}
    for entry in CATALOG["pages"]:
        target = entry.get("target", entry["id"])
        if target in aliases:
            aliases[target].add(normalize(entry["title"]).casefold())
    return names, aliases


def review(entry, original, translated, names, aliases, phrases):
    page_id, locale = entry["id"], entry["locale"]
    order = LANGUAGES.index(locale)
    corrections = {
        normalize(source): target[order]
        for source, target in {**phrases["shared"], **phrases.get(str(page_id), {})}.items()
    }
    folded = {source.casefold(): target for source, target in corrections.items()}
    changes = {}

    for old, new in zip(original.iter(), translated.iter(), strict=True):
        if old.tag != new.tag or protected_attrs(old) != protected_attrs(new):
            raise ValueError(f"Source structure differs for {locale}/{page_id}")
        anchor = LINK.match(old.get("href", "")) if old.tag == "a" else None
        linked = int(anchor[1]) if anchor else None

        for attribute, source, current in edition_fields(old, new):
            if not source or not source.strip():
                continue
            normalized = normalize(source)
            key = normalized.casefold()
            label = corrections.get(normalized, folded.get(key))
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


def editorial_edits():
    with (PROJECT / "data/latam-prose.toml").open("rb") as file:
        categories = tomllib.load(file)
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
    cli.add_argument("--prose", action="store_true", help="Only apply the editorial pass to selected articles")
    cli.add_argument("--ids", type=int, nargs="+")
    args = cli.parse_args()

    names, aliases = canonical_names()
    phrases = read(PROJECT / "data/latam-phrases.json")
    editorial = editorial_edits()
    revisions = read(PROJECT / "data/translations.json")
    changed = dict.fromkeys(LANGUAGES, 0)
    labels = dict.fromkeys(LANGUAGES, 0)
    for locale in LANGUAGES:
        (args.output / locale).mkdir(parents=True, exist_ok=True)

    for entry in revisions:
        page_id, locale = entry["id"], entry["locale"]
        selected = page_id in editorial or (not args.prose and (page_id in GUIDES or page_id in names))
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
        edits = {**phrases, key: {**phrases.get(key, {}), **editorial.get(page_id, {})}}
        applied = review(entry, original, translated, names, aliases, edits)

        title = {"en": "Items", "es": "Objetos"}[locale] if page_id == 72 else names.get(page_id, {}).get(locale, entry["title"])
        description = GUIDES[page_id][LANGUAGES.index(locale)] if page_id in GUIDES else entry["description"]
        if page_id in editorial:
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
