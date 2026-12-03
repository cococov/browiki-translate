"""Build the compact trilingual search index from the editions and the identity-checked glossary."""
import json
import re
import tomllib
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote, urlparse

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
HEADINGS = {f"h{i}" for i in range(1, 7)}
DATABASE = re.compile(r"/database/(item|monster|skill)/([1-9]\d*)(?:/.*)?$")


def load(name):
    return json.loads((DATA / name).read_text())


def clean(label):
    return " ".join(label.replace("_", " ").split()).casefold()


def labels(row):
    names = {label for label, source in row["names"].values() if source not in {"editorial", "provisional"}}
    names.update(row.get("display", {}).values())
    names.update(row.get("ptAliases", []))
    for aliases in row.get("clientAliases", {}).values():
        names.update(aliases)
    for aliases in row.get("regionalAliases", {}).values():
        names.update(label for label, _ in aliases)
    for aliases in row.get("previousTitles", {}).get("names", {}).values():
        names.update(label for label, _ in aliases)
    if row.get("code"):
        names.add(row["code"])
    if row.get("wikiTitle"):
        names.add(row["wikiTitle"])
    return names


def headings(edition):
    tree = html.fromstring((DATA / "article-bodies" / edition["htmlFile"]).read_text())
    records = {}
    scopes = []
    for node in tree.iter():
        if node.tag in HEADINGS:
            level = int(node.tag[-1])
            while scopes and scopes[-1][0] >= level:
                scopes.pop()
            record = {"title": " ".join(node.text_content().split()), "links": set()}
            scopes.append((level, record))
            for heading_id in node.xpath("@id | .//@id"):
                records[heading_id] = record
        elif node.tag == "a" and scopes:
            url = urlparse(node.get("href", ""))
            match = DATABASE.fullmatch(url.path)
            if match and url.hostname in {"www.divine-pride.net", "divine-pride.net"}:
                scopes[-1][1]["links"].add(f"{match[1]}:{match[2]}")
    return records


def main():
    entities = load("game-terms.json")["entities"]
    pages = {row["page"]: labels(row) for row in entities.values() if row.get("page")}
    # A clan has a quest page, while its official name is recorded in the client dialogue.
    for key, row in entities.items():
        if key.startswith("clan:"):
            pages.setdefault(row["sourcePage"], set()).update(labels(row))
    named_sections = defaultdict(set)
    for row in entities.values():
        if "section" in row:
            named_sections[tuple(row["section"])].update(labels(row))
    # Keep revision-scoped title evidence separate from alternate spellings used in search.
    titles = {}
    for row in entities.values():
        if page := row.get("page"):
            preferred = [row.get("display", {}).get(lang) or row["names"].get(lang, [""])[0]
                         for lang in ("en", "es")]
            if all(preferred):
                titles[page] = [row["revision"], *preferred]
    catalog = tomllib.loads((DATA / "catalog-language.toml").read_text())
    for key, record in catalog.items():
        if "title" in record:
            titles[int(key)] = [record["revision"], *record["title"]]
    for page, (_, en, es) in titles.items():
        pages.setdefault(page, set()).update([en, es])
    pages = {page: sorted(names) for page, names in pages.items()}
    title_positions = {page: [rev, pages[page].index(en), pages[page].index(es)]
                       for page, (rev, en, es) in titles.items()}
    entries = {e["id"]: e for e in load("catalog.json")["pages"]}
    redirects = defaultdict(set)
    for entry in entries.values():
        fragment = entry.get("fragment")
        visited = {entry["id"]}
        target = entry
        while target.get("target") in entries and target["target"] not in visited:
            target = entries[target["target"]]
            visited.add(target["id"])
            fragment = fragment or target.get("fragment")
        if fragment and not target.get("redirect"):
            redirects[target["id"], unquote(fragment).replace(" ", "_")].add(entry["title"])

    editions = defaultdict(dict)
    for edition in load("translations.json"):
        if edition.get("htmlFile"):
            editions[edition["id"]][edition["locale"]] = edition
    sections = defaultdict(list)
    for page, locales in editions.items():
        if not {"en", "es"} <= locales.keys():
            continue
        english, spanish = (headings(locales[lang]) for lang in ("en", "es"))
        for fragment, en in english.items():
            if fragment not in spanish or not en["title"] or not spanish[fragment]["title"]:
                continue
            if re.search(r"\.[A-F\d]{2}\.[A-F\d]{2}", fragment):
                continue  # MediaWiki's second, byte-escaped anchor for the same heading.
            aliases = set(redirects.get((page, fragment), ()))
            aliases.update(named_sections.get((page, fragment), ()))
            pt = fragment.replace("_", " ")
            for key in en["links"]:
                row = entities.get(key)
                if not row:
                    continue
                names = row["names"]
                if names.get("pt", ["", "provisional"])[1] == "provisional":
                    continue
                attested = [names.get("pt", [""])[0], *row.get("clientAliases", {}).get("pt", []),
                            *row.get("ptAliases", [])]
                if any(clean(pt) == clean(name) for name in attested):
                    aliases.update(labels(row))
            if aliases:
                es = spanish[fragment]["title"]
                aliases.update([en["title"], es, pt])
                sections[page].append([fragment, en["title"], es, sorted(aliases)])
    index = {"pages": pages, "titles": title_positions, "sections": sections}
    (DATA / "search-game-names.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(pages)} pages and {sum(map(len, sections.values()))} named sections")


if __name__ == "__main__":
    main()
