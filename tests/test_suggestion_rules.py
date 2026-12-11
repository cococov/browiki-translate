import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from suggestion_rules import apply_suggestions, apply_rule, digest


class SuggestionsTest(unittest.TestCase):
    def test_reviewed_edition_repeated_text_and_language(self):
        body = "<p>🧭 <b>A &amp; B</b><i> A &amp; B </i></p>\n"
        source = " A &amp; B "
        start = len(body[:body.index(source)].encode("utf-16-le")) // 2
        expected = body.replace(source, " &lt;A&gt; &amp; B ")
        rule = {"version": 1, "articleId": 1, "locale": "es", "revision": 42,
                "input": digest(body), "output": digest(expected),
                "edits": [{"start": start, "end": start + len(source), "source": source, "after": "<A> & B"}]}
        with tempfile.TemporaryDirectory() as scratch:
            data = Path(scratch)
            out = data / "candidate"
            (data / "article-bodies").mkdir()
            (data / "article-bodies/body.html").write_text(body)
            entries = [{"id": 1, "locale": lang, "htmlFile": "body.html", "sourceRevision": 42}
                       for lang in ("es", "en")]
            (data / "translations.json").write_text(json.dumps(entries))
            (data / "suggestion-rules.json").write_text(json.dumps([rule]))
            apply_suggestions(data, out)
            apply_suggestions(data, out)
            self.assertEqual(json.loads((out / "es/1.json").read_text())["html"], expected)
            self.assertFalse((out / "en/1.json").exists())
            with self.assertRaises(ValueError):
                apply_rule(body + "changed", rule)
            with self.assertRaises(ValueError):
                apply_rule(body, {**rule, "edits": rule["edits"] * 2})
            with self.assertRaises(ValueError):
                apply_rule(body, {**rule, "output": "wrong"})
            entries[0]["sourceRevision"] += 1
            (data / "translations.json").write_text(json.dumps(entries))
            apply_suggestions(data, data / "other")
            self.assertFalse((data / "other").exists())


if __name__ == "__main__":
    unittest.main()
