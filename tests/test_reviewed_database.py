from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from translate_articles import prepare

DATABASE = "http://www.divine-pride.net/database/item/"
ICONS = "https://static.divine-pride.net/images/items/item/"


class ReviewedDatabaseTests(unittest.TestCase):
    def test_mora_uses_the_attribute_before_an_abbreviated_bonus(self):
        markup = "".join(
            f'<span><a href="{DATABASE}{number}/">{label}</a></span>'
            for number, label in [(4710, "INT +1"), (4713, "+2"), (4720, "DES +1"),
                                  (4713, "+2"), (4713, "+4")]
        )
        doc = prepare({"id": 110, "sourceRevision": 51783, "html": markup})
        self.assertEqual(doc.xpath(".//a/@href"), [
            f"{DATABASE}{i}/" for i in (4710, 4711, 4720, 4721, 4713)
        ])

    def test_copy_error_changes_only_the_matching_item_and_icon(self):
        markup = "".join(
            f'<img src="{ICONS}23153.png"><span><a href="{DATABASE}23153/">{label}</a></span>'
            for label in ("Combinador de Sombrios", "Combinador de Mascotes")
        )
        for rev, expected in ((51601, 22529), (51602, 23153)):
            doc = prepare({"id": 8168, "sourceRevision": rev, "html": markup})
            self.assertEqual(doc.xpath(".//a/@href"), [f"{DATABASE}{expected}/", f"{DATABASE}23153/"])
            self.assertEqual(doc.xpath(".//img/@src"), [f"{ICONS}{expected}.png", f"{ICONS}23153.png"])
