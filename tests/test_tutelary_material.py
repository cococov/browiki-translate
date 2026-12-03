import sys
import unittest
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from corpus_language import structured_term


class TutelaryMaterialTest(unittest.TestCase):
    def test_only_the_talisman_in_the_regional_skill_item_row_changes(self):
        for page, header, item, count, expected in (
            (11253, "Item", 1000563, "1", "10 ×"),
            (11253, "SP", 1000563, "1", None),
            (11253, "Item", 1000562, "1", None),
            (11253, "Item", 1000563, "4", None),
            (11254, "Item", 1000563, "1", None),
        ):
            table = html.fromstring(f'<table><tr><td>{header}</td><td><img> {count} '
                                    f'<span><a href="/database/item/{item}/">Talisman</a></span></td></tr></table>')
            icon = table.xpath(".//img")[0]
            for locale in ("en", "es"):
                value = structured_term(page, icon, "tail", icon.tail, locale)
                self.assertEqual(value.strip() if value is not None else None, expected)
