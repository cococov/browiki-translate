import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from xml.etree.ElementTree import fromstring

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from item_label import item_count_separator, localized_item_label


class ItemLabelTest(unittest.TestCase):
    def label(self, item, source, current, locale, names=None):
        anchor = fromstring(f'<a href="http://www.divine-pride.net/database/item/{item}/">{source}</a>')
        return localized_item_label(anchor, source, current, locale,
                                    SimpleNamespace(by_id={("item", item): names or {}}))

    def test_costs_and_plurals_from_the_published_sources(self):
        self.assertEqual(self.label(1000405, "8 Fragmentos de Ametistas", "8 Fragments of Ametists", "en"),
                         "8 Amethyst Fragments")
        self.assertEqual(self.label(1000405, "8 Fragmentos de Ametistas", "8 Fragmentos de Ametistas", "es"),
                         "8 Fragmentos de Amatista")
        self.assertEqual(self.label(6909, "1 MiauMiau", "1 MiauMiau", "es"), "1 Miaufruto")
        self.assertEqual(self.label(6909, "3 MiauMiau", "3 MiauMiau", "es"), "3 Miaufrutos")
        self.assertEqual(self.label(100023, "Joias Ancestrais do Poder", "The Pricestral Jewelry of Power", "en"),
                         "Ancestral Jewels of Power")
        self.assertEqual(self.label(100025, "Joias Ancestrais da Magia", "Juguetes Ancestral de la Magia", "es"),
                         "Joyas Ancestrales de Magia")

    def test_generic_equipment_keeps_one_refinement_after_the_name(self):
        for label in ("arma de nivel 4 +4", "arma de nivel 4 +4 [1]"):
            source = "+4 arma de nivel 4" + (" [1]" if label.endswith("[1]") else "")
            self.assertEqual(self.label(1232, source, label, "es"), label)
        self.assertEqual(self.label(1232, "+4 arma de nível 4", "arma de nivel 4", "es"), "+4 arma de nivel 4")

    def test_the_sign_and_slots_come_from_the_source(self):
        self.assertEqual(self.label(2354, "+9 Armadura de Goibne [1]", "9 Arms of Goibne [1]", "en",
                                    {"pt": "Armadura de Goibne"}), "+9 Goibne's Armor [1]")
        self.assertEqual(self.label(501, "3 Poção Vermelha", "Pociones", "es", {"pt": "Poção Vermelha"}),
                         "3 × Poción Roja")

    def test_duplicate_client_names_keep_the_variant_identified_by_id(self):
        self.assertEqual(self.label(13412, "Lâmina Gêmea Azul", "Blue", "en"),
                         "Twin Edge of Naght Sieger (blue blade)")
        self.assertEqual(self.label(13413, "Lâmina Gêmea Vermelha", "Red", "es"),
                         "Filo gemelo de Naght Sieger (hoja roja)")
        self.assertEqual(self.label(7357, "Pedaço de Crista", "Green", "en"),
                         "Crest Piece (Blue) [green variant]")

    def test_source_client_aliases_and_plurals(self):
        anchor = fromstring('<a href="https://www.divine-pride.net/database/item/400232/">(Visual) Homem de Neve</a>')
        glossary = SimpleNamespace(entities={"item:400232": {"names": {"pt": ["[Visual] Homem de Neve", "client-items"]}}})
        self.assertEqual(localized_item_label(anchor, anchor.text, "The Snow Man", "en", glossary=glossary),
                         "[Costume] Snowman")
        self.assertEqual(self.label(962, "Tentáculos", "The temptations", "en"), "Tentacles")
        self.assertEqual(self.label(505, "Poções Azuis", "Blue Potion", "es"), "Pociones Azules")
        self.assertEqual(self.label(2354, "+9 Armadura desconhecida [1]", "+8 Unverified Armor [1]", "en"),
                         "+9 Unverified Armor [1]")

    def test_percentages_missing_from_official_enchantment_names(self):
        self.assertEqual(self.label(310990, "HP máx. +3%", "MHP 1Lv", "en"), "MHP 1Lv (Max HP +3%)")
        self.assertEqual(self.label(4761, "ATQM +2%", "ATQM 2", "es"), "ATQM 2 (daño mágico +2%)")
        self.assertEqual(self.label(25015, "Pedra de EXP +2% (Baixo)", "EXP 1 Stone (Lower)", "en"),
                         "EXP 1 Stone (Lower) (Monster EXP +2%)")
        self.assertIsNone(self.label(310990, "+3%", "+3%", "es"))
        self.assertIsNone(self.label(4766, "ATQ +1%", "ATK +1%", "en"))
        self.assertIsNone(self.label(4869, "+2%", "+2%", "es"))

    def test_parenthesized_slot_only_for_confirmed_headgear(self):
        self.assertEqual(self.label(19118, "Super Óculos Poring (1)", "Las gafas", "es",
                                    {"pt": "Super Óculos Poring"}), "Gafas de sol Poring (1)")
        self.assertIsNone(self.label(6417, "Fruta dos Gatos (1)", "1", "en", {"pt": "Fruta dos Gatos"}))

    def test_recipe_count_applies_to_a_nested_item_name(self):
        try:
            from lxml import html
        except ImportError:
            self.skipTest("Recipe DOM requires lxml")
        row = html.fromstring(
            '<tr><td>5 <span><a href="http://www.divine-pride.net/database/item/7455/">'
            '<i>Molho Picante</i></a></span></td><td><a href="http://www.divine-pride.net/'
            'database/item/7455/">Molho Picante</a></td></tr>'
        )
        anchor, standalone = list(row.iter("a"))
        for node in (anchor, anchor[0]):
            self.assertEqual(item_count_separator(620, node, "Molho Picante"), "× ")
        self.assertEqual(item_count_separator(620, anchor[0], "Molho"), "")
        self.assertEqual(item_count_separator(620, standalone, "Molho Picante"), "")

    def test_uninflected_ingredient_uses_count_in_item_row_only(self):
        from lxml import html

        row = html.fromstring('<tr><td><b>Item</b></td><td><img> 2 <span>'
                              '<a href="http://www.divine-pride.net/database/item/523/">Água Benta</a></span></td></tr>')
        anchor = row.xpath(".//a")[0]
        self.assertEqual(item_count_separator(329, anchor, "Água Benta"), "× ")
        row[0][0].text = "Nível"
        self.assertEqual(item_count_separator(329, anchor, "Água Benta"), "")

    def test_count_before_link_selects_the_singular_or_plural_tendon(self):
        from lxml import html
        for count, source, expected in [(1, "Tendões", ("Tendon", "Tendón")),
                                        (5, "Tendão", ("Tendons", "Tendones")),
                                        (9, "Tendões", ("Tendons", "Tendones"))]:
            row = html.fromstring(f'<td>{count} <span><a href="https://www.divine-pride.net/database/item/1050/">{source}</a></span></td>')
            for locale, name in zip(("en", "es"), expected):
                self.assertEqual(localized_item_label(row[0][0], source, "", locale), name)

    def test_chorus_preserves_the_plural_client_label_even_for_one_lozenge(self):
        from lxml import html
        for count in (1, 2, 10):
            td = html.fromstring(f'<td>{count} <span><a href="https://www.divine-pride.net/database/item/11513/">Pastilha Refrescante</a></span></td>')
            self.assertEqual(item_count_separator(244, td[0][0], "Pastilha Refrescante"), "× ")
            self.assertEqual(item_count_separator(252, td[0][0], "Pastilha Refrescante"), "")

    def test_quantity_and_id_alone_do_not_identify_the_label(self):
        self.assertIsNone(self.label(6417, "2 MiauMiau", "2 MiauMiau", "es", {"pt": "Fruta dos Gatos"}))
        self.assertIsNone(self.label(12202, "30 minutos", "30 minutes", "en"))
        self.assertIsNone(self.label(100742, "Armas Primordiais", "Awakened Weapons", "en"))
        self.assertIsNone(self.label(4701, "+2", "+2", "es"))


if __name__ == "__main__":
    unittest.main()
