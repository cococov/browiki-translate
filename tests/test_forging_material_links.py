from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from translate_articles import FORGING_REVISIONS, prepare, reviewed_article_href


class ForgingMaterialTests(unittest.TestCase):
    def test_star_crumb_destinations_and_untouched_links(self):
        wrong = "http://www.divine-pride.net/database/item/100/"
        correct = "http://www.divine-pride.net/database/item/1000/"
        for page, revision in FORGING_REVISIONS.items():
            doc = prepare({"id": page, "sourceRevision": revision, "html": (
                f'<div><p><a href="{wrong}">Fragmento Estelar</a></p>'
                f'<p><a href="{wrong}">Fragmento Estelar</a></p>'
                f'<p><a href="{wrong}">Outro material</a></p>'
                f'<table><tr><td>3 <a href="{correct}">Fragmento Estelar</a></td></tr></table></div>'
            )})
            self.assertEqual(doc.xpath(".//a/@href"), [correct, correct, wrong, correct])
            for source_revision in (None, revision + 1):
                self.assertEqual(reviewed_article_href(page, "Fragmento Estelar", wrong, source_revision), wrong)
        self.assertEqual(reviewed_article_href(547, "Fragmento Estelar", wrong, 46761), wrong)
