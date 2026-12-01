"""Restore original item icons in published HTML editions from the matching source revisions."""

import argparse
from collections import Counter
from itertools import groupby
import json
from pathlib import Path
import re

from lxml import etree, html

from audit_translations import protected_attrs
from translate_articles import ITEM_ICON, LANGUAGES, PROJECT, prepare


def is_icon(node):
    return node.tag == "img" and bool(ITEM_ICON.fullmatch(node.get("src", "")))


def restore_group(icons, source_prefix, target, attribute, parent, position):
    remaining = getattr(target, attribute)
    previous_text = source_prefix or ""
    prefixes = []
    for icon in icons:
        prefixes.append(previous_text)
        previous_text += icon.tail or ""

    new_icons = []
    for icon, prefix in reversed(list(zip(icons, prefixes, strict=True))):
        restored = etree.Element("img", dict(icon.attrib))
        tail = (icon.tail or "").strip()
        if remaining and tail:
            # The old import merged text around removed icons into one slot.
            suffix = r"\s+".join(re.escape(word) for word in tail.split())
            match = re.search(rf"(?<!\w)\s*{suffix}\s*$", remaining)
            split = len(remaining)
            if not prefix.strip():
                split = 0
            elif match:
                split = match.start()
            restored.tail, remaining = remaining[split:], remaining[:split]
        new_icons.append(restored)

    setattr(target, attribute, remaining)
    for index, icon in enumerate(reversed(new_icons), start=position):
        parent.insert(index, icon)


def restore(original, translated):
    if original.tag != translated.tag or protected_attrs(original) != protected_attrs(translated):
        raise ValueError("Non-icon HTML differs from the original revision")

    position = 0
    original_previous = translated_previous = None
    for image_group, children in groupby(original, is_icon):
        if image_group:
            icons = list(children)
            target = translated if translated_previous is None else translated_previous
            attribute = "text" if translated_previous is None else "tail"
            prefix = original.text if original_previous is None else original_previous.tail
            restore_group(icons, prefix, target, attribute, translated, position)
            position += len(icons)
            continue
        for node in children:
            if position >= len(translated):
                raise ValueError("Edition is missing source HTML")
            current = translated[position]
            restore(node, current)
            original_previous, translated_previous = node, current
            position += 1
    if position != len(translated):
        raise ValueError("Edition contains unexpected HTML")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    data = PROJECT / "data"
    published = json.loads((data / "translations.json").read_text())
    counts = Counter()
    updated = Counter()
    for locale in LANGUAGES:
        (args.output / locale).mkdir(parents=True, exist_ok=True)
    for entry in published:
        if not entry.get("htmlFile"):
            continue
        page_id, locale = entry["id"], entry["locale"]
        source = json.loads((args.source / f"{page_id}.json").read_text())
        if (source["id"], source["sourceRevision"]) != (page_id, entry["sourceRevision"]):
            raise ValueError(f"Missing matching source revision for {locale}/{page_id}")
        original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
        urls = [node.get("src") for node in original.iter("img") if is_icon(node)]
        if not urls:
            continue
        translated = html.fromstring((data / "article-bodies" / entry["htmlFile"]).read_text())
        existing = [node.get("src") for node in translated.iter("img") if is_icon(node)]
        if existing:
            if existing != urls:
                raise ValueError(f"Existing icons differ in {locale}/{page_id}")
            continue
        original_text = translated.text_content()
        try:
            restore(original, translated)
        except ValueError as exc:
            raise ValueError(f"{locale}/{page_id}: {exc}") from exc
        if translated.text_content() != original_text:
            raise ValueError(f"Text changed in {locale}/{page_id}")
        if [node.get("src") for node in translated.iter("img") if is_icon(node)] != urls:
            raise ValueError(f"Incorrect icon list in {locale}/{page_id}")
        payload = {key: value for key, value in entry.items() if key != "htmlFile"}
        payload["html"] = html.tostring(translated, encoding="unicode", with_tail=False)
        target = args.output / locale / f"{page_id}.json"
        target.write_text(json.dumps(payload, ensure_ascii=False) + "\n")
        counts[locale] += len(urls)
        updated[locale] += 1
    for locale in LANGUAGES:
        print(f"{locale}: restored {counts[locale]} item icons in {updated[locale]} editions")


if __name__ == "__main__":
    main()
