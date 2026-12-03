import sys
import unittest
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from corpus_language import active_skill_type, structured_term


class StructuredTermsTest(unittest.TestCase):
    def term(self, fragment, locale, page=81):
        node = html.fromstring(fragment)
        return structured_term(page, node, "text", node.text, locale)

    def test_active_type_and_verb_in_frenzy(self):
        row = html.fromstring('<tr><td><b>Tipo</b></td><td>Ativa</td></tr>')
        self.assertEqual(active_skill_type(row[1], "Ativa", "en"), "Active")
        self.assertEqual(active_skill_type(row[1], "Ativa", "es"), "Activa")
        effect = html.fromstring('<li>Ativa <a href="/wiki/855">Vigor</a>.</li>')
        self.assertIsNone(active_skill_type(effect, effect.text, "en"))

    def test_monster_section_and_label_must_match(self):
        self.assertEqual(self.term('<a href="/wiki/77#Tamanho">Médio</a>', "es"), "Mediano")
        self.assertEqual(self.term('<a href="/wiki/1848">Morto-Vivo</a>', "en"), "Undead")
        self.assertIsNone(self.term('<a href="/wiki/123">Grande</a>', "es"))
        self.assertIsNone(self.term('<a href="/wiki/77#Tamanho">Grande Poring</a>', "es"))

    def test_map_codes_match_the_database_destination(self):
        for code in ("amicitia2", "treasure02", "gld2_gef", "1@tower"):
            anchor = f'<a href="https://www.divine-pride.net/database/map/{code}/">{code}</a>'
            for locale in ("en", "es"):
                self.assertEqual(self.term(anchor, locale), code)
        self.assertIsNone(self.term('<a href="https://www.divine-pride.net/database/map/prontera/">Kafra</a>', "en"))

    def test_percentage_grouping_uses_the_source_locale(self):
        self.assertEqual(self.term("<td>1.000.000</td>", "en"), "1,000,000")
        self.assertIsNone(self.term("<code>1.000.000</code>", "en"))
        self.assertEqual(self.term("<td>1.000%</td>", "en"), "1,000%")
        self.assertEqual(self.term("<td>-1.000,5 %</td>", "es"), "-1.000,5 %")
        self.assertEqual(self.term("<td>0,1%</td>", "en"), "0.1%")

    def test_cast_components_keep_order_and_only_localize_skill_rows(self):
        row = html.fromstring('<tr><td><a href="/wiki/1811">Conjuração</a></td>'
                              '<td><span>0,2</span> + <span>0,2 + (Nv. × 0,3)</span> seg.</td></tr>')
        components = row.xpath("./td[2]/span")
        self.assertEqual([structured_term(873, el, "text", el.text, "en") for el in components],
                         ["0.2", "0.2 + (Skill Level × 0.3)"])
        self.assertEqual(structured_term(873, components[0], "text", components[0].text, "es"), "0,2")
        row[0][0].set("href", "/wiki/1234")
        self.assertIsNone(structured_term(873, components[0], "text", components[0].text, "en"))

    def test_dimensions_and_source_arithmetic(self):
        self.assertEqual(self.term("<td>5x5 a 9x9 células</td>", "es"), "5x5 a 9x9 celdas")
        self.assertEqual(self.term("<td>1,5 segundos</td>", "en"), "1.5 seconds")
        self.assertEqual(self.term("<code>1.000 × (Nv. da hab. + 0,5)</code>", "en"), "1,000 × (Skill Level + 0.5)")
        self.assertIsNone(self.term("<kbd>/navi gef_fild10 50 50</kbd>", "es"))
        self.assertIsNone(self.term("<td>Item 1 + (Nv. da hab. × 5)</td>", "es"))
