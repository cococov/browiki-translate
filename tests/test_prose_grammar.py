import sys
import unittest
from pathlib import Path
from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from prose_grammar import player_instruction, repair_agreement


class ProseGrammarTest(unittest.TestCase):
    def test_agreement_keeps_links_and_protected_names(self):
        tree = html.fromstring('<div><p>El daño de la <a href="a">Arma</a> del <i>carreta</i>.</p>'
                               '<p><a>La Arma</a> y <code>la arma</code>.</p><td>La</td><td>arma</td></div>')
        self.assertTrue(repair_agreement(tree))
        self.assertEqual(tree[0].text_content(), "El daño del Arma de la carreta.")
        self.assertEqual(tree[0][0].get("href"), "a")
        self.assertEqual(tree[1].text_content(), "La Arma y la arma.")
        self.assertEqual(tree[2].text, "La")
        self.assertFalse(repair_agreement(tree))

    def test_player_instruction_requires_source_verb(self):
        self.assertEqual(player_instruction("3. Fale com Maria", "3. Hable con María"), "3. Habla con María")
        self.assertEqual(player_instruction("Ele espera", "Espere un momento"), "Espere un momento")
