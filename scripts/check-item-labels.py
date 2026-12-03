"""Compare every published item label with its Portuguese source and the local client names."""
import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from lxml import html

from game_terms import Glossary
from item_label import NAMES, item_count_separator, item_id, localized_item_label
from translate_articles import PROJECT, prepare


def item_links(tree):
    return [a for a in tree.iter("a") if a.get("href") and item_id(a.get("href"))]


# Square brackets denote slots. A signed number may be a refine grade, a stat
# modifier or an extra price. Scan adjacent text, even when bROWiki wraps links.
MODIFIER = re.compile(r"\[\s*[0-4]\s*\]|\+\s*\d+(?:[.,]\d+)*")
LEADING = re.compile(r"^\s*(\[\s*[0-4]\s*\]|\+\s*\d+(?:[.,]\d+)*)")
TRAILING = re.compile(r"(\[\s*[0-4]\s*\]|\+\s*\d+(?:[.,]\d+)*)\s*$")


def modifiers(node):
    wrapper = node
    while wrapper.getparent() is not None and wrapper.getparent().tag in {"span", "i", "em", "b", "strong", "small"}:
        wrapper = wrapper.getparent()
    previous = wrapper.getprevious()
    before = previous.tail if previous is not None else wrapper.getparent().text
    left = TRAILING.search(before or "")
    right = LEADING.search(wrapper.tail or "")
    regions = (node.text_content(), left[1] if left else "", right[1] if right else "")
    return [Counter(re.sub(r"[\s.,]", "", match) for match in MODIFIER.findall(region)) for region in regions]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory of original Portuguese revisions")
    args = parser.parse_args()
    glossary = Glossary()
    report = Counter()
    ids = set()
    errors = []
    editions = json.loads((PROJECT / "data/translations.json").read_text())
    by_page = defaultdict(list)
    for edition in editions:
        if edition.get("htmlFile"):
            by_page[edition["id"]].append(edition)
    for page in sorted(by_page):
        source = json.loads((args.source / f"{page}.json").read_text())
        original = item_links(prepare(source))
        if not original:
            continue
        for entry in by_page[page]:
            lang = entry["locale"]
            path = PROJECT / "data/article-bodies" / entry["htmlFile"]
            if source["sourceRevision"] != entry["sourceRevision"]:
                raise ValueError(f"Revision mismatch: {page}/{lang}")
            actual = item_links(html.fromstring(path.read_text()))
            for pt, translated in zip(original, actual, strict=True):
                item = item_id(pt.get("href"))
                label = pt.text_content().strip()
                text = translated.text_content().strip()
                if not label or item not in NAMES:
                    continue
                report[lang, "total"] += 1
                ids.add(item)
                if item != item_id(translated.get("href")):
                    errors.append(f"{page}/{lang} {label!r}: expected item {item}, found {translated.get('href')}")
                    continue
                for earlier, later in zip(modifiers(pt), modifiers(translated), strict=True):
                    if earlier:
                        report[lang, "modifiers"] += 1
                    if lost := earlier - later:
                        errors.append(f"{page}/{lang} item {item} {label!r}: missing {dict(lost)}")
                expected = localized_item_label(pt, label, text, lang, glossary=glossary)
                if expected is not None:
                    report[lang, "recognized"] += 1
                    expected = item_count_separator(page, pt, label) + expected.strip()
                    if text != expected:
                        errors.append(f"{page}/{lang} item {item} {label!r}: {text!r}, expected {expected!r}")
    for lang in ("en", "es"):
        print(f"{lang}: {report[lang, 'total']} source links with text, {report[lang, 'recognized']} verified names and forms, {report[lang, 'modifiers']} modifier regions.")
    print(f"{len(ids)} distinct item IDs, {len(errors)} mismatches.")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
