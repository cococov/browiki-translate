import sys
import unittest
from pathlib import Path

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from translate_articles import update_skill_prerequisite


class StarCannonPrerequisiteTest(unittest.TestCase):
    def test_limit_the_level_change_to_the_client_prerequisite(self):
        for label, level in (("Sky Mastery", "Lv."), ("Maestría Celestial", "Nv."), ("Maestria Celestial", "Nv.")):
            root = html.fromstring(f'<ul><li><a><img src="/i/Maestria_Celestial.png"></a>'
                                   f'<a href="/wiki/11382">{label}</a> {level} 3</li>'
                                   f'<li><a href="/wiki/11379">Star Burst</a> {level} 1</li></ul>')
            self.assertFalse(update_skill_prerequisite(root, 11380, 1))
            self.assertTrue(update_skill_prerequisite(root, 11380, 51517))
            self.assertEqual([a.tail for a in root.xpath("//a[@href]")], [f" {level} 5", f" {level} 1"])
