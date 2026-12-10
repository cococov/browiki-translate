"""Preserve links copied from translated headings when their wording changes."""
import argparse
import json
from pathlib import Path
from urllib.parse import unquote

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
ALIASES = ROOT / "data/previous-section-paths.json"


def headings(page):
    tree = html.fromstring(page.read_bytes(), parser=html.HTMLParser(encoding="utf-8"))
    toc = {unquote(href[1:]) for href in tree.xpath('//nav[@class="wiki-contents"]//a/@href') if href.startswith("#")}
    items = {}
    anchors = {}
    if top := tree.xpath('//article[@class="article"]//h1/@id'):
        items["wiki-start"] = top[0]
        anchors["wiki-start"] = set(tree.xpath('//div[@id="wiki-start"]/*/@id'))
    for node in tree.xpath('//*[@data-heading]'):
        ids = [key for key in node.xpath('descendant-or-self::*/@id') if key in toc]
        if not ids:
            ids = [n.get("id") for n in node.iterancestors() if n.get("id") in toc][:1]
        if len(ids) != 1 or ids[0] in items:
            raise ValueError(f"{page}: ambiguous source anchor {ids} for {node.get('data-heading')}")
        items[ids[0]] = node.get("data-heading")
        anchors[ids[0]] = set(node.xpath('descendant-or-self::*/@id'))
    return items, anchors


def collect(build, routes):
    pages = {}
    available = {}
    for slug, page in json.loads(routes.read_text()).items():
        for locale in ("en", "es"):
            file = build / locale / "wiki" / f"{slug}.html"
            if file.exists():
                section, anchors = headings(file)
                if section:
                    pages[f"{page}:{locale}"] = section
                    available[f"{page}:{locale}"] = anchors
    return pages, available


def section_target(key, section, current, aliases):
    if section in current:
        return section
    # When bROWiki merges headings, register the former Portuguese ID as
    # an alias of the replacement section. Never guess from translated text.
    targets = [target for target, values in aliases.get(key, {}).items()
               if target in current and section in values]
    if len(targets) != 1:
        raise ValueError(f"{key}: expected one replacement for retired section {section}, got {targets}")
    return targets[0]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("mode", choices=["snapshot", "update", "check"])
    cli.add_argument("build", type=Path)
    cli.add_argument("routes", type=Path)
    cli.add_argument("snapshot", type=Path)
    args = cli.parse_args()
    current, available = collect(args.build, args.routes)
    if args.mode == "snapshot":
        with args.snapshot.open("x") as file:
            json.dump(current, file, ensure_ascii=False)
        return
    before = json.loads(args.snapshot.read_text())
    aliases = json.loads(ALIASES.read_text()) if ALIASES.exists() else {}
    failures = []
    for key, old in before.items():
        now = current[key]
        for section, previous in old.items():
            section = section_target(key, section, now, aliases)
            if args.mode == "check" and previous not in available[key][section]:
                failures.append(f"{key}#{previous} missing from rendered section {section}")
            if previous == now[section]:
                continue
            aliases.setdefault(key, {}).setdefault(section, [])
            if previous not in aliases[key][section]:
                if args.mode == "check":
                    failures.append(f"{key}#{previous}")
                aliases[key][section].append(previous)
    if args.mode == "check":
        for key, sections in aliases.items():
            for section, values in sections.items():
                rendered = available.get(key, {}).get(section, set())
                for anchor in values:
                    if anchor not in rendered:
                        failures.append(f"{key}#{anchor} missing from rendered section {section}")
    if failures:
        raise ValueError(f"Missing {len(failures)} historical heading links: {failures[:10]}")
    if args.mode == "update":
        ALIASES.write_text(json.dumps(aliases, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(before)} editions checked, {sum(len(p) for p in aliases.values())} headings with historical anchors.")


if __name__ == "__main__":
    main()
