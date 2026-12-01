"""Extract article layout markers and match linked items to LATAM client names."""

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from lxml import html

from translate_articles import LANGUAGES, PROJECT, prepare


def read(path):
    return json.loads(path.read_text())


def write_index(path, data):
    rows = (f'  "{key}": {json.dumps(value, ensure_ascii=False)}' for key, value in data.items())
    path.write_text("{\n" + ",\n".join(rows) + "\n}\n")


def item_id(href):
    link = urlsplit(href)
    if link.scheme not in {"https", "http"}:
        return None
    if link.hostname in {"www.divine-pride.net", "divine-pride.net"}:
        pattern = r"/database/item/([1-9]\d*)(?:/|$)"
    elif link.hostname in {"ro.gnjoyamericas.com", "ro.gnjoylatam.com"}:
        pattern = r"/(?:(?:en|es|pt)/)?intro/database/(?:armor|weapon|consumable|card|etc|costume)/detail/([1-9]\d*)(?:/|$)"
    else:
        return None
    match = re.match(pattern, link.path)
    return int(match[1]) if match else None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("items", type=Path, help="Directory containing client item exports en.json and es.json")
    args = cli.parse_args()

    path = PROJECT / "data"
    editions = read(path / "translations.json")
    previous = read(path / "infoboxes.json") if (path / "infoboxes.json").exists() else {}
    layouts = {}
    mentions = {locale: Counter() for locale in LANGUAGES}
    for edition in editions:
        if not edition.get("htmlFile"):
            continue
        page_id, revision, locale = edition["id"], str(edition["sourceRevision"]), edition["locale"]
        body = html.fromstring((path / "article-bodies" / edition["htmlFile"]).read_text())
        mentions[locale].update(found for href in body.xpath(".//a/@href") if (found := item_id(href)))
        if revision in layouts:
            continue
        if revision in previous:
            layouts[revision] = previous[revision]
            continue
        source_file = args.source / f"{page_id}.json"
        if not source_file.exists():
            raise ValueError(f"Missing source of {page_id} at revision {revision}")
        source = read(source_file)
        if str(source["sourceRevision"]) != revision:
            raise ValueError(f"Source revision differs for {page_id}")
        original = prepare(source, mark_infoboxes=True)
        tables = original.xpath(".//table")
        if len(tables) != len(body.xpath(".//table")):
            raise ValueError(f"Table count differs in {page_id}/{locale}")
        layouts[revision] = [
            index for index, table in enumerate(tables)
            if table.get("class") == "wiki-infobox" and not table.xpath("ancestor::table")
        ]

    references = {}
    for locale in LANGUAGES:
        references[locale] = {
            item["id"]: name.strip()
            for item in read(args.items / f"{locale}.json")
            if (name := item.get("name")) and name.strip().casefold() not in {"unknown item", "item desconhecido", "objeto desconocido"}
        }
        total = sum(mentions[locale].values())
        matched = sum(count for item, count in mentions[locale].items() if item in references[locale])
        print(f"{locale}: {matched}/{total} item links matched ({len(mentions[locale].keys() & references[locale].keys())} IDs)")
    item_ids = sorted(set.union(*(set(counts) for counts in mentions.values())))
    names = {}
    for item in item_ids:
        labels = {locale: data[item] for locale, data in references.items() if item in data}
        if labels:
            names[item] = labels
    write_index(path / "item-names.json", names)
    write_index(path / "infoboxes.json", layouts)
    print(f"{len(names)} LATAM item IDs; {sum(bool(offsets) for offsets in layouts.values())}/{len(layouts)} revisions with infoboxes.")


if __name__ == "__main__":
    main()
