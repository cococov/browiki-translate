"""Run with python -m unittest discover -s tests -p 'game_terms_test.py'."""
import json
import sys
import unittest
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from game_terms import Glossary


class GameTermsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.terms = Glossary()

    def test_three_locales_and_source_are_recorded_per_entity(self):
        registry = self.terms.entities
        self.assertEqual(registry["skill:15"]["names"]["en"], ["Frost Diver", "tooltip"])
        self.assertEqual(registry["skill:15"]["clientAliases"]["en"], ["Frost Driver"])
        self.assertEqual(registry["skill:751"]["names"]["en"], ["All Stats Down", "editorial"])
        self.assertEqual(registry["skill:201"]["names"]["pt"], ["Resguarda", "browiki"])
        self.assertEqual(registry["item:501"]["names"]["es"], ["Poción Roja", "client"])
        self.assertEqual(registry["class:JT_SUPERNOVICE"]["names"]["en"], ["Super Novice", "client"])
        self.assertEqual(registry["monster:2564"]["names"]["pt"], ["Fenris Fenrir", "gravity-fenrir"])
        for key, row in registry.items():
            self.assertEqual(set(row["names"]) | set(row.get("pending", [])), {"en", "es", "pt"}, key)
            if any(label[1] == "provisional" for label in row["names"].values()):
                self.assertTrue(row.get("witnesses"), key)

    def test_status_effects_keep_the_item_and_skill_names_attested_by_the_client(self):
        record = self.terms.entities["status:1205"]
        self.assertEqual(record["section"], [74, "Escuridão"])
        self.assertEqual(record["names"]["es"], ["Oscuridad Profunda", "client-items"])
        self.assertEqual(record["clientAliases"]["es"], ["Oscuridad"])
        self.assertEqual(record["iconNames"]["en"], ["Pitch Black", "client-status-icon"])
        poison = self.terms.entities["status:1214"]
        self.assertEqual(poison["iconNames"]["en"][0], "Reading")
        self.assertEqual(poison["names"]["en"][0], "Severe Poison")
        self.assertEqual(self.terms.entities["status:1151"]["names"]["es"][0], "Céfiro")
        node = html.fromstring('<a href="/wiki/10800">Azar</a>')
        self.assertEqual(self.terms.linked(node, "Azar", "en"), "Unlucky")
        self.assertEqual(self.terms.linked(node, "Azar", "es"), "Infortunio")
        self.assertIsNone(self.terms.linked(node, "Otra cosa", "es"))

    def test_named_links_do_not_change_contextual_labels_or_skills_with_the_same_name(self):
        for path, pt, es in [
            ("/wiki/150", "Lutie", "Lutie"),
            ("https://www.divine-pride.net/database/map/ayo_dun01/", "Labirinto do Santuário Ancestral", "Laberinto del antiguo santuario de Ayothaya"),
            ("https://www.divine-pride.net/database/map/gon_dun02/", "Tabuleiro de Go", "Damas del ermitaño de Kunlun"),
            ("https://www.divine-pride.net/database/map/gon_dun02/", "Barqueiro de Kunlun", None),
            ("https://www.divine-pride.net/database/map/gon_dun02/#NPCs", "Tabuleiro de Go", None),
            ("/wiki/150", "Papai Noel", None),
            ("/wiki/150#Natal", "Lutie", None),
            ("/wiki/10108", "Salvando Elyumina", "Rescatar a Elyumina"),
            ("/wiki/10108", "Recompensas", None),
            ("/wiki/10108#Misión", "Salvando Elyumina", None),
            ("/wiki/1795", "Superaprendizes EX", "Superprincipiante Ex."),
            ("/wiki/1793", "Espiritualistas", "Vinculadores de Almas"),
            ("/wiki/8214", "Perda Total", "Reducción de atributos"),
            ("/wiki/404", "Remoção Total", "Despojo Total"),
            ("https://www.divine-pride.net/database/monster/2564/", "Fenris Fenrir", "Fenrir"),
            ("https://www.divine-pride.net/database/item/501/", "Poção Vermelha [1]", "Poción Roja [1]"),
            ("https://www.divine-pride.net/database/item/1000405/", "8 Fragmentos de Ametistas", None),
        ]:
            node = html.fromstring(f'<a href="{path}"><b>{pt}</b></a>')[0]
            self.assertEqual(self.terms.linked(node, pt, "es"), es, (path, pt))

    def test_alternate_names_only_apply_to_skill_header(self):
        markup = '<table><tbody><tr><td><small><b>First Aid / Primeros Auxilios</b></small></td></tr></tbody></table>'
        root = html.fragment_fromstring(markup + markup, create_parent="div")
        first, second = root.xpath(".//small/b")
        self.assertEqual(self.terms.infobox(2569, first, first.text, "es"), "First Aid / Primeros Auxilios")
        self.assertIsNone(self.terms.infobox(2569, second, second.text, "en"))
        self.assertIsNone(self.terms.infobox(2320, first, first.text, "en"))
        for page, label in [(965, "Tomahawk Throwing"), (963, "Return to Eclage"), (971, "Peony Mommy")]:
            first.text = label
            self.assertEqual(self.terms.infobox(page, first, label, "es"), label)
        self.assertIsNone(self.terms.infobox(965, first, "Unrelated caption", "es"))

    def test_client_identity_repairs_copied_and_malformed_skill_headers(self):
        body = html.fromstring("""<table><tbody><tr><td>Title</td></tr><tr><td></td></tr>
                <tr><td><small><b>Jawaii Serenade / Serenata de Jawaii</b></small></td></tr>
                <tr><td><small>TR_JAWAII_SERENADE (5362)</small></td></tr></tbody></table>""")
        name, code = body.xpath(".//small/b | .//tr[4]//small")
        self.assertEqual(self.terms.infobox(10553, name, name.text, "en"), "Prontera March / Marcha de Prontera")
        self.assertEqual(self.terms.infobox(10553, code, code.text, "es"), "TR_PRON_MARCH (5364)")
        self.assertEqual(self.terms.infobox(10551, code, code.text, "es"), "TR_JAWAII_SERENADE (5362)")
        code.text = "NW_SPIRAL_SHOOTING (i5407)"
        self.assertEqual(self.terms.infobox(11219, code, code.text, "es"), "NW_SPIRAL_SHOOTING (5407)")
        self.assertEqual(self.terms.entities["skill:2544"]["page"], 4420)
        self.assertEqual(self.terms.entities["skill:2455"]["page"], 9805)

    def test_catalog_metadata_is_bound_to_the_wiki_snapshot(self):
        import tomllib
        catalog = tomllib.loads((ROOT / "data/catalog-language.toml").read_text())
        wiki = {p["id"]: p["title"] for p in json.loads((ROOT / "data/catalog.json").read_text())["pages"]}
        revisions = {p["id"]: p["sourceRevision"] for p in json.loads((ROOT / "data/translations.json").read_text())}
        for page, row in catalog.items():
            self.assertEqual(row["source"], wiki[int(page)], page)
            self.assertEqual(row["revision"], revisions[int(page)], page)
            self.assertTrue("title" in row or "description" in row)
            fields = {"title", "description"}
            technical = {"source", "revision"}
            if row.get("archiveMaestroPlaceholder"):
                fields.update(("regionalOverview", "regionalGuideLabel", "archiveLabel"))
                technical.update(("archiveMaestroPlaceholder", "regionalGuide"))
                self.assertTrue(row["regionalGuide"].startswith("https://ragnarokonline.gungho.jp/"))
                self.assertTrue(fields - {"title", "description"} <= set(row), page)
            for key in set(row) - technical:
                self.assertIn(key, fields)
                self.assertEqual(len(row[key]), 2, page)
                self.assertTrue(all(isinstance(t, str) and t.strip() for t in row[key]))
        self.assertEqual(catalog["10108"]["title"], ["Saving Elyumina", "Rescatar a Elyumina"])
        self.assertEqual(catalog["9133"]["title"], ["Para Market", "Mercado de Edén"])
        self.assertIn("Peco Peco", catalog["1744"]["description"][1])

    def test_quest_actors_keep_the_mismatched_navigation_label_separate(self):
        for number, name, label, point in [(14194, "Brian", "John", ["dic_dun01", 205, 43]),
                                           (14303, "Euridi", "Amiga de Euridi", ["mora", 117, 66])]:
            row = self.terms.entities[f"npc:{number}"]
            self.assertEqual(row["at"], point)
            self.assertEqual(row["names"]["es"], [name, "client-quest-log"])
            self.assertEqual(row["navigationLabels"]["es"], [label, "client"])
            element = html.fromstring(f"<li>Fale com {name} <span><span>{point[0]}</span>"
                                      f"<span>{point[1]}</span><span>{point[2]}</span></span></li>")
            self.assertEqual(self.terms.at_navigation(element, "text", element.text, "es"), f"Habla con {name} ")
        self.assertIn("es", self.terms.entities["npc:14321"]["pending"])
        self.assertNotIn("es", self.terms.entities["npc:14321"]["names"])

    def test_source_page_and_navigation_identify_speakers(self):
        element = html.fromstring('<li>Fale com Kyulnari <span><span>moc_ruins</span><span>118</span><span>99</span></span></li>')
        self.assertEqual(self.terms.at_navigation(element, "text", element.text, "es"), "Habla con Gyeolnari ")
        element[0][1].text = "119"
        self.assertIsNone(self.terms.at_navigation(element, "text", element.text, "es"))
        self.assertEqual(self.terms.title(2320, "es"), "Habilidades de misión de la rama de Arquero")
        self.assertEqual(self.terms.title(142, "en"), "Brasilis")
        self.assertEqual(self.terms.title(138, "es"), "Mora")
        self.assertEqual(self.terms.title(130, "en"), "Lighthalzen")
        self.assertEqual(self.terms.title(2221, "es"), "El fantasma del baño")

    def test_dialogue_and_item_tooltip_witnesses_identify_names_by_locale(self):
        mage = self.terms.entities["monster:2555"]
        self.assertEqual(mage["names"]["es"], ["Ordre", "client-dialogue"])
        self.assertEqual(mage["code"], "GEFFEN_MAGE_5")
        self.assertNotEqual(self.terms.entities["monster:2552"]["names"]["en"][0], "Ordre")
        self.assertIn("Wei", [pair[0] for pair in self.terms.entities["monster:2557"]["regionalAliases"]["es"]])
        stat = self.terms.entities["attribute:FEI"]
        self.assertEqual(stat["names"]["es"], ["HEC", "client-items"])
        self.assertEqual(stat["tooltipItems"], [311080, 311081])
        self.assertEqual(self.terms.entities["attribute:T.CRIT"]["names"]["pt"][0], "T.CRÍT")

    def test_actor_name_when_the_guide_points_near_the_navigation_position(self):
        actor = self.terms.entities["npc:14437"]
        self.assertEqual(actor["at"], ["eclage", 137, 169])
        self.assertEqual(actor["navigationLabels"]["es"][0], "Moreng")
        self.assertEqual(actor["names"]["es"], ["Tato", "client-quest-log"])
        self.assertEqual(actor["journal"]["quest"], 11320)

    def test_existing_item_records_are_covered(self):
        names = json.loads((ROOT / "data/item-names.json").read_text())
        for item_id, current in names.items():
            row = self.terms.entities["item:" + item_id]
            for locale in ("en", "es"):
                self.assertEqual(row["names"][locale][0], current[locale], (item_id, locale))


if __name__ == "__main__":
    unittest.main()
