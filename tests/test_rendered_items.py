import sys
import unittest
from importlib import import_module
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
item_quantities = import_module("check-rendered-mechanics").item_quantities


class RenderedItemTest(unittest.TestCase):
    def test_reports_a_dropped_quantity_slot_or_refinement(self):
        link = '<a href="https://www.divine-pride.net/database/item/1/">{}</a>'
        for label in ("8 Amethyst Fragments", "Mail [1]", "+7 Mail"):
            with self.subTest(label=label):
                expected = item_quantities(html.fromstring(link.format(label)))
                self.assertTrue(expected - item_quantities(html.fromstring(link.format("Mail"))))

    def test_panel_requires_a_visible_quantity(self):
        link = '<a href="https://www.divine-pride.net/database/item/1/">8 Amethyst Fragments</a>'
        panel = html.fromstring('<details><summary>8 Amethyst Fragments</summary><div>'
                                '<a href="https://www.divine-pride.net/database/item/1/" '
                                'aria-label="Item details for 8 Amethyst Fragments">Item details</a></div></details>')
        expected = item_quantities(html.fromstring(link))
        self.assertEqual(item_quantities(panel), expected)
        panel.find("summary").text = "Amethyst Fragment"
        self.assertTrue(expected - item_quantities(panel))

    def test_first_quantity_and_exchange_result_have_independent_labels(self):
        ingredient = '<a href="https://www.divine-pride.net/database/item/1/">Ingredient</a>'
        reward = '<a href="https://www.divine-pride.net/database/item/2/">Reward</a>'
        stored = html.fromstring(f'<li><img> 50 <span>{ingredient}</span> =<img> 1 <span>{reward}</span></li>')
        shown = html.fromstring(f'<li><span class="wiki-list-label">50</span><div class="wiki-list-content">'
                                f'<img><span>{ingredient}</span> =<img> 1 <span>{reward}</span></div></li>')
        expected = item_quantities(stored)
        self.assertEqual(sum(expected.values()), 2)
        self.assertEqual(item_quantities(shown), expected)
        shown.xpath(".//img")[1].tail = " 3 "
        self.assertTrue(expected - item_quantities(shown))
