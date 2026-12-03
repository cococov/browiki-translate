import sys
import unittest
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from skill_sp_costs import reviewed_cost_cells


class SkillSPCostsTest(unittest.TestCase):
    def setUp(self):
        self.original = html.fromstring("""
            <div>
            <table><tr><td>ID</td><td>TEST_SKILL (123)</td></tr>
                   <tr><td>SP</td><td>10 + level</td></tr></table>
            <table><thead>
            <tr><th rowspan="2">Nv.</th><th colspan="2">SP</th><th rowspan="2">SP</th></tr>
            <tr><th>Drenado</th><th>Absorvido</th></tr></thead><tbody>
            <tr><th>1</th><td rowspan="2">10</td><td>10</td><td>10</td></tr>
            <tr><th>2</th><td>10</td><td>10</td></tr>
            </tbody></table><p>10</p></div>""")
        self.rule = {"revision": 20, "table": 1, "skill": 123, "browiki": [10, 10], "latam": [12, 14]}
        self.manifest = {123: {1: 12, 2: 14}}

    def test_cost_corrections_do_not_change_drain_absorption_or_prose(self):
        labels = reviewed_cost_cells(self.original, self.rule, 20, "es", self.manifest)
        for cell, value in labels.items():
            cell.text = value
        self.assertEqual(self.original.xpath(".//tbody/tr/td/text()"), ["10", "10", "12", "10", "14"])
        self.assertEqual(self.original.xpath(".//p/text()"), ["10"])
        self.assertIn("12, 14 SP", self.original.xpath(".//table[1]/tr[2]/td[2]")[0].text)
        self.assertIn("revisión 20 indica 10, 10 SP", self.original.xpath(".//table[1]/tr[2]/td[2]")[0].text)

    def test_rejects_unconfirmed_numbers_even_if_positions_match(self):
        for rule, revision, manifest in [
            (self.rule, 21, self.manifest),
            (dict(self.rule, skill=124), 20, None),
            (dict(self.rule, browiki=[10, 11]), 20, self.manifest),
            (self.rule, 20, {123: {1: 14, 2: 12}}),
        ]:
            with self.subTest(rule=rule, revision=revision, manifest=manifest), self.assertRaises(ValueError):
                reviewed_cost_cells(self.original, rule, revision, "en", manifest)

    def test_costs_can_be_reproduced_without_external_manifest(self):
        a = reviewed_cost_cells(self.original, self.rule, 20, "en")
        b = reviewed_cost_cells(self.original, self.rule, 20, "en", self.manifest)
        self.assertEqual(a, b)

    def test_infobox_only_preserves_other_numeric_rows(self):
        rule = {"revision": 20, "skill": 123, "infobox": "10 + level", "latam": [12, 14]}
        result = reviewed_cost_cells(self.original, rule, 20, "es", self.manifest)
        self.assertEqual(len(result), 1)
        self.assertIn("12, 14 SP", result[self.original.xpath(".//table[1]/tr[2]/td[2]")[0]])
        self.assertIn("10 + level", next(iter(result.values())))
        with self.assertRaisesRegex(ValueError, "Source infobox"):
            reviewed_cost_cells(self.original, dict(rule, infobox="12"), 20, "es", self.manifest)

    def test_grouped_sp_heading_is_not_a_cost_column(self):
        table = self.original.xpath(".//table")[1]
        header = table.xpath("./thead/tr[1]/th[last()]")[0]
        header.text = "Outros"
        with self.assertRaisesRegex(ValueError, "unambiguous"):
            reviewed_cost_cells(self.original, self.rule, 20, "en", self.manifest)
