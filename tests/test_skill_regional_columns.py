import sys
import unittest
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from skill_columns import reviewed_skill_columns


class RegionalColumnTests(unittest.TestCase):
    def setUp(self):
        self.root = html.fromstring("""<div><table><tr><td>EXAMPLE (9)</td></tr></table><table>
          <tr><th>Lv.</th><th>Attack<br>speed</th></tr>
          <tr><th>1</th><td rowspan="2">+1</td></tr><tr><th>2</th></tr>
          <tr><th>3</th><td>+2</td></tr></table></div>""")
        self.rule = dict(skill=9, revision=71, table=1, column=1, header="Attack speed",
                         source=["+1", "+1", "+2"], es=["+1", "+2", "+3"])

    def test_preserves_merged_cell_and_explicitly_names_each_level(self):
        actual = reviewed_skill_columns(self.root, [self.rule], 71, "es")
        self.assertEqual(list(actual.values()), ["Nv. 1: +1 / Nv. 2: +2", "+3"])
        self.assertEqual(next(iter(actual)).get("rowspan"), "2")

    def test_expires_with_source_revision_and_checks_source_values(self):
        self.assertEqual(reviewed_skill_columns(self.root, [self.rule], 72, "es"), {})
        with self.assertRaisesRegex(ValueError, "Changed source values"):
            reviewed_skill_columns(self.root, [dict(self.rule, source=["+2"] * 3)], 71, "es")

    def test_declines_wrong_column_or_skill(self):
        for rule in [dict(self.rule, header="Attack"), dict(self.rule, skill=10)]:
            with self.assertRaises(ValueError):
                reviewed_skill_columns(self.root, [rule], 71, "es")

    def test_infobox_updates_only_the_value_inside_formatting(self):
        root = html.fromstring("""<table><tbody><tr><td>ID</td><td>EXAMPLE (9)</td></tr>
          <tr><td><b>Custo de <a>AP</a></b></td><td><span><b>200</b></span></td></tr>
          <tr><td>SP</td><td>200</td></tr></tbody></table>""")
        container = html.Element("div")
        container.append(root)
        rule = dict(revision=71, skill=9, infobox="Custo de AP", source="200", es="160 AP")
        cells = reviewed_skill_columns(container, [rule], 71, "es")
        self.assertEqual(cells, {root.xpath(".//td/span/b")[0]: "160 AP"})
