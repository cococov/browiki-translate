import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_editions as audit


class EditorialEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.edition = dict(id=128, locale="es", sourceRevision=50041, title="Título",
                            description="Resumen", markdown="Contenido")
        self.baseline = SimpleNamespace(editions={})
        self.evidence = audit.ReviewEvidence()
        self.evidence.decisions = {}
        self.evidence.context_decisions = {}

    def row(self, markup="<p>Texto portugués</p>", **changes):
        edition = self.edition | changes
        source = {"id": edition["id"], "sourceRevision": edition["sourceRevision"]}
        return audit.audit(edition, source, html.fromstring(markup), self.baseline, self.evidence)

    def test_reviewed_requires_the_exact_revision_and_content(self):
        signature = dict(revision=50041, sha256=audit.edition_digest(self.edition, "Contenido"))
        with patch.dict(self.evidence.signoffs, {"128:es": signature}, clear=True):
            self.assertEqual(self.row()["editorial_status"], "reviewed")
            for changed in ({"sourceRevision": 50042}, {"description": "Otro resumen"},
                            {"title": "Otro título"}, {"markdown": "Otro contenido"}, {"locale": "en"}):
                with self.subTest(changed=changed), self.assertRaisesRegex(ValueError, "sign-off"):
                    self.row(**changed)
            self.assertEqual(self.row(sourceRevision=50042, automatic=True)["editorial_status"], "screened")
            with self.assertRaisesRegex(ValueError, "sign-off"):
                self.row(automatic=True)
        with patch.dict(self.evidence.signoffs, {}, clear=True):
            with self.assertRaisesRegex(ValueError, "sign-off"):
                self.row()
            self.assertEqual(self.row(automatic=True)["editorial_status"], "screened")

    def test_contextual_note_is_bound_to_the_witnessed_source_and_language(self):
        self.assertIn("item:4900", self.row(automatic=True)["context_notes"])
        self.assertNotIn("item:4900", self.row(automatic=True)["provisional_terms"])
        self.assertEqual(self.row(locale="en", automatic=True)["context_notes"], "")
        self.assertEqual(self.row(sourceRevision=50042, automatic=True)["context_notes"], "")

    def test_semantic_decision_requires_the_portuguese_fragment_in_that_revision(self):
        record = {"source": "Texto português", "decision": "corrected"}
        with patch.dict(self.evidence.decisions, {(128, 50041, "es"): [record]}, clear=True):
            self.assertEqual(self.row("<img alt='Texto português'>", automatic=True)["decisions"], "corrected=1")
            with self.assertRaisesRegex(ValueError, "Portuguese witness"):
                self.row("<p>Outro texto</p>", automatic=True)
            self.assertEqual(self.row(sourceRevision=50042, automatic=True)["decisions"], "")

    def test_context_decision_matches_the_field_at_its_original_location(self):
        entry = dict(node="/html/body/p/i", field="tail", source="alvo", decision="corrected")
        with patch.dict(self.evidence.context_decisions, {(128, 50041, "es"): [entry]}):
            row = self.row("<p><i>um</i> alvo </p>", automatic=True)
            self.assertEqual(row["context_decisions"], "corrected=1")
            self.assertEqual(row["editorial_status"], "screened")
            with self.assertRaisesRegex(ValueError, "witness"):
                self.row("<p>alvo<i>um</i> monstro</p>", automatic=True)
            self.assertEqual(self.row(sourceRevision=50042, automatic=True)["context_decisions"], "")

    def test_git_baseline_uses_the_pinned_revision_even_after_the_worktree_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            checkout = Path(tmp)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=checkout, text=True).strip()
            git("init", "-q", "-b", "main")
            path = checkout / "data/translations.json"
            path.parent.mkdir()
            path.write_text(json.dumps([self.edition]))
            git("add", "data/translations.json")
            git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
                "-c", "commit.gpgsign=false", "commit", "-qm", "original translation")
            rev = git("rev-parse", "HEAD")
            path.write_text(json.dumps([self.edition | {"sourceRevision": 50042}]))
            with patch.object(audit, "PROJECT", checkout):
                baseline = audit.Baseline(rev)
                try:
                    self.assertEqual(baseline.editions[128, "es"]["sourceRevision"], 50041)
                    self.assertNotEqual(baseline.blob("data/translations.json"), path.read_bytes())
                finally:
                    baseline.close()


if __name__ == "__main__":
    unittest.main()
