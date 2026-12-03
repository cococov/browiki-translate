"""Compare every published edition to its Portuguese revision and record actual review coverage."""
import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
import tomllib
from pathlib import Path

from lxml import html

from audit_translations import protected_attrs
from item_label import item_id
from translate_articles import ARTICLES, LANGUAGES, PROJECT, normalize, prepare

LEDGER = PROJECT / "data/editorial-review.tsv"
FIELDS = ("id", "locale", "source_revision", "edition_sha256", "source_fields",
          "changed_text", "changed_tails", "changed_alt", "changed_links", "metadata_changes", "decisions", "context_decisions", "context_notes", "provisional_terms", "editorial_status")
LOOP = re.compile(r"\b([^\W\d_]{2,})\b(?:[\s,;:!?.-]+\1\b){5,}", re.I)
PHRASE_LOOP = re.compile(r"\b((?:[^\W_]+[ \t,.!?¿¡:;-]+){2,9}?)\1{3,}", re.I)
DATABASE = re.compile(r"^https?://(?:www\.)?divine-pride\.net/database/(item|monster|skill)/([1-9]\d*)(?:[/?#]|$)")
INTERNAL = re.compile(r"^/wiki/([1-9]\d*)(?:#|$)")
with (PROJECT / "data/catalog-language.toml").open("rb") as stream:
    CATALOG_LANGUAGE = tomllib.load(stream)



def read_json(path):
    return json.loads(path.read_text())


class Baseline:
    """Read immutable published bodies from one Git revision using one process."""
    def __init__(self, revision):
        self.revision = subprocess.check_output(
            ["git", "rev-parse", "--verify", revision + "^{commit}"], cwd=PROJECT, text=True).strip()
        self.git = subprocess.Popen(["git", "cat-file", "--batch"], cwd=PROJECT, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        try:
            self.editions = {(e["id"], e["locale"]): e for e in json.loads(self.blob("data/translations.json"))}
        except Exception:
            self.close()
            raise

    def blob(self, path):
        self.git.stdin.write(f"{self.revision}:{path}\n".encode())
        self.git.stdin.flush()
        header = self.git.stdout.readline().split()
        if len(header) != 3 or header[1] != b"blob":
            raise ValueError(f"Missing file in baseline: {path}")
        blob = self.git.stdout.read(int(header[2]))
        if self.git.stdout.read(1) != b"\n":
            raise ValueError(f"Incomplete Git object: {path}")
        return blob

    def close(self):
        self.git.stdin.close()
        self.git.wait()
        self.git.stdout.close()


def edition_digest(edition, body):
    values = [edition["id"], edition["locale"], edition["sourceRevision"], edition["title"], edition["description"], body]
    return hashlib.sha256(json.dumps(values, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def field_values(node):
    return (node.text or "", node.tail or "", node.get("alt", ""))


def evidence_keys(record):
    locales = record["locales"]
    if (type(record["page"]) is not int or record["page"] < 1 or type(record["revision"]) is not int
            or record["revision"] < 1 or not locales or len(locales) != len(set(locales))
            or not set(locales) <= set(LANGUAGES)):
        raise ValueError(f"Invalid editorial evidence scope: {record}")
    return [(record["page"], record["revision"], locale) for locale in locales]


class ReviewEvidence:
    def __init__(self):
        catalog = read_json(PROJECT / "data/game-terms.json")
        self.entities = catalog["entities"]
        self.sources = catalog["provenance"]["sources"]
        self.pages = {r["page"]: key for key, r in self.entities.items() if "page" in r}
        self.pending_npcs = {}
        for term, record in self.entities.items():
            if term.startswith("npc:") and record.get("pending") and "at" in record:
                point = tuple(map(str, record["at"]))
                self.pending_npcs.setdefault(point, set()).add(term)
        self.notes = {}
        self.provisional_notes = {}
        for record in read_json(PROJECT / "data/editorial-uncertainties.json"):
            page, revision = record["page"], record["revision"]
            notes = record["notes"]
            provisional = set(record.get("provisionalTerms", ()))
            if not provisional <= notes.keys() or not all(isinstance(text, str) and text.strip() for text in notes.values()):
                raise ValueError(f"Incomplete contextual note on {page}@{revision}")
            for key in evidence_keys(record):
                terms = self.notes.setdefault(key, set())
                if terms & notes.keys():
                    raise ValueError(f"Duplicate contextual note on {key}")
                terms.update(notes)
                self.provisional_notes.setdefault(key, set()).update(provisional)
        signatures = PROJECT / "data/editorial-signoffs.json"
        self.signoffs = read_json(signatures) if signatures.exists() else {}
        self.decisions = {}
        for decision in read_json(PROJECT / "data/semantic-review.json"):
            for key in evidence_keys(decision):
                entries = self.decisions.setdefault(key, [])
                if any(normalize(previous["source"]) == normalize(decision["source"]) for previous in entries):
                    raise ValueError(f"Duplicate semantic decision for {key}: {decision['source']}")
                entries.append(decision)
        self.context_decisions = {}
        for check in read_json(PROJECT / "data/context-review.json"):
            key = (check["page"], check["revision"], check["locale"])
            if (key[2] not in LANGUAGES or check["decision"] not in {"corrected", "already-corrected", "equivalent"}
                    or check["field"] not in {"text", "tail", "alt"} or not check["source"].strip()
                    or not check["translation"].strip() or (check["decision"] == "equivalent" and not check.get("reason"))):
                raise ValueError(f"Incomplete contextual decision on {key}")
            self.context_decisions.setdefault(key, []).append(check)
        self.pending = {}
        for key, record in self.entities.items():
            for locale in LANGUAGES:
                entry = record.get("names", {}).get(locale)
                status = self.sources.get(entry[1], {}).get("status") if entry else None
                if not entry or locale in record.get("pending", []) or status in {"community", "provisional", "source"}:
                    self.pending[key, locale] = True

    def check_term(self, term, locale, pending):
        if term and (term not in self.entities or (term, locale) in self.pending):
            pending.add(term)

    def linked(self, href):
        if item := item_id(href):
            return f"item:{item}"
        if match := DATABASE.match(href):
            return f"{match[1]}:{match[2]}"
        if match := INTERNAL.match(href):
            return self.pages.get(int(match[1]))
        return None


def verify_regional_overview(target, metadata, locale):
    wrapper, = target
    overview, reference, archive = wrapper
    guide, = reference
    summary = archive[0]
    language = LANGUAGES.index(locale)
    if (overview.tag != "p" or len(overview) or overview.text != metadata["regionalOverview"][language]
            or reference.tag != "p" or guide.tag != "a" or len(guide)
            or guide.get("href") != metadata["regionalGuide"] or guide.text != metadata["regionalGuideLabel"][language]
            or archive.tag != "details" or "open" in archive.attrib
            or summary.tag != "summary" or len(summary) or summary.text != metadata["archiveLabel"][language]):
        raise ValueError(f"Invalid regional overview or archive for {locale}/{metadata['source']}")
    summary.drop_tree()
    overview.drop_tree()
    reference.drop_tree()
    archive.drop_tag()


def audit(edition, source, original, baseline, evidence, differences=None):
    page, locale = edition["id"], edition["locale"]
    if (source["id"], source["sourceRevision"]) != (page, edition["sourceRevision"]):
        raise ValueError(f"Source revision mismatch: {locale}/{page}")
    if "htmlFile" in edition:
        body = (PROJECT / "data/article-bodies" / edition["htmlFile"]).read_text()
        digest = hashlib.sha256(body.encode()).hexdigest()[:20]
        if edition["htmlFile"] != f"{locale}/{page}-{digest}.html":
            raise ValueError(f"Body fingerprint mismatch: {locale}/{page}")
    else:
        body = edition["markdown"]
    row = dict(id=page, locale=locale, source_revision=source["sourceRevision"], edition_sha256=edition_digest(edition, body))
    signature = evidence.signoffs.get(f"{page}:{locale}")
    signed = (signature is not None and signature["revision"] == edition["sourceRevision"]
              and signature["sha256"] == row["edition_sha256"])
    if signed == bool(edition.get("automatic")):
        raise ValueError(f"Inconsistent sign-off and review status: {locale}/{page}")
    old = baseline.editions.get((page, locale))
    same_revision = old and old["sourceRevision"] == edition["sourceRevision"]
    meta = [k for k in ("title", "description") if not old or edition[k] != old[k]]
    row["metadata_changes"] = ",".join(meta)
    if differences is not None:
        for key in meta:
            differences.append({"field": key, "pt": source.get(key), "before": old.get(key) if old else None,
                                "after": edition[key]})
    row["editorial_status"] = "reviewed" if signed else "screened"
    scope = (page, edition["sourceRevision"], locale)
    decisions = evidence.decisions.get(scope, [])
    if decisions:
        source_fields = {normalize(value) for node in original.iter() for value in field_values(node)}
        for entry in decisions:
            if not entry["source"].strip() or normalize(entry["source"]) not in source_fields:
                raise ValueError(f"Semantic decision has no Portuguese witness on {scope}: {entry['source']}")
    row["decisions"] = ",".join(f"{k}={sum(d['decision'] == k for d in decisions)}" for k in
                                sorted({d["decision"] for d in decisions}))
    context = evidence.context_decisions.get(scope, [])
    for entry in context:
        nodes = original.xpath(entry["node"])
        if len(nodes) != 1:
            raise ValueError(f"Missing contextual witness on {scope}: {entry['node']}")
        node = nodes[0]
        value = node.get("alt") if entry["field"] == "alt" else getattr(node, entry["field"])
        if normalize(value or "") != entry["source"]:
            raise ValueError(f"Contextual witness changed on {scope}: {entry['source']}")
    row["context_decisions"] = ",".join(f"{k}={sum(d['decision'] == k for d in context)}"
                                        for k in sorted({d["decision"] for d in context}))
    pending = set()
    evidence.check_term(evidence.pages.get(page), locale, pending)
    row["context_notes"] = ",".join(sorted(evidence.notes.get(scope, ())))
    pending.update(evidence.provisional_notes.get(scope, ()))
    if "htmlFile" not in edition:
        row.update(source_fields="", changed_text="", changed_tails="", changed_alt="", changed_links="", provisional_terms=",".join(sorted(pending)))
        return row
    target = html.fromstring(body)
    metadata = CATALOG_LANGUAGE.get(str(page), {})
    if metadata.get("archiveMaestroPlaceholder") and metadata["revision"] == source["sourceRevision"]:
        verify_regional_overview(target, metadata, locale)
    comparison = same_revision and old.get("htmlFile")
    if comparison and old["htmlFile"] != edition["htmlFile"]:
        before = html.fromstring(baseline.blob("data/article-bodies/" + old["htmlFile"]).decode())
    else:
        before = target
    fields = 0
    changes = [0, 0, 0]
    links = 0
    for a, b, previous in zip(original.iter(), target.iter(), before.iter(), strict=True):
        if a.tag != b.tag or protected_attrs(a) != protected_attrs(b):
            raise ValueError(f"Changed markup, link or identifier in {locale}/{page}: {a.tag}")
        if b.get("href") != previous.get("href"):
            links += 1
            if differences is not None:
                differences.append({"node": original.getroottree().getpath(a), "field": "href",
                                    "pt_label": a.text_content(), "before": previous.get("href"), "after": b.get("href")})
        if a.tag == "span" and len(a) == 3 and all(child.tag == "span" for child in a):
            point = tuple(child.text or "" for child in a)
            for npc in evidence.pending_npcs.get(point, ()):
                evidence.check_term(npc, locale, pending)
        if a.tag == "a" and a.text_content().strip():
            evidence.check_term(evidence.linked(a.get("href", "")), locale, pending)
        for index, (pt, translated, prior) in enumerate(zip(field_values(a), field_values(b), field_values(previous))):
            fields += bool(pt.strip())
            changes[index] += translated != prior
            if translated != prior and differences is not None:
                differences.append({"node": original.getroottree().getpath(a), "field": ("text", "tail", "alt")[index],
                                    "pt": pt, "before": prior, "after": translated})
            if translated != pt and any(pattern.search(translated) and not pattern.search(pt)
                                         for pattern in (LOOP, PHRASE_LOOP)):
                raise ValueError(f"Introduced text repetition in {locale}/{page}: {pt[:100]}")
    row.update(source_fields=fields, changed_links=links if comparison else "", changed_text=changes[0] if comparison else "",
               changed_tails=changes[1] if comparison else "", changed_alt=changes[2] if comparison else "",
               provisional_terms=",".join(sorted(pending)))
    return row


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--baseline", help="Git commit preceding the review. Defaults to the recorded baseline.")
    output = cli.add_mutually_exclusive_group()
    output.add_argument("--diff", metavar="ID:LOCALE", help="Show the original, before and after for one edition.")
    output.add_argument("--write", action="store_true", help="Update the versioned review ledger after verification.")
    cli.add_argument("--require-reviewed", action="store_true", help="Require full editorial sign-off for every edition before publication.")
    args = cli.parse_args()
    if args.require_reviewed and args.diff:
        cli.error("--require-reviewed checks the complete corpus.")
    old_ledger = LEDGER.read_text() if LEDGER.exists() else ""
    first_line = old_ledger.splitlines()[:1]
    revision = args.baseline or (first_line[0].removeprefix("# baseline ") if first_line else None)
    if not revision:
        cli.error("Supply the Git baseline on the first run.")
    baseline = Baseline(revision)
    try:
        editions = read_json(PROJECT / "data/translations.json")
        keyed = {(e["id"], e["locale"]): e for e in editions}
        expected = {(page, locale) for page in ARTICLES for locale in LANGUAGES}
        if len(keyed) != len(editions) or keyed.keys() != expected:
            raise ValueError(f"Duplicate, missing or unknown editions: {expected ^ keyed.keys()}")
        evidence = ReviewEvidence()
        if args.diff:
            pid, _, language = args.diff.partition(":")
            if not pid.isdecimal() or (int(pid), language) not in keyed:
                cli.error("Expected an existing page ID and locale, for example 180:en")
            page = int(pid)
            source = read_json(args.source / f"{page}.json")
            original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
            changes = []
            row = audit(keyed[page, language], source, original, baseline, evidence, changes)
            print(json.dumps({"edition": row, "changes": changes}, ensure_ascii=False, indent=2))
            return
        buf = io.StringIO()
        buf.write("# baseline " + baseline.revision + "\n")
        writer = csv.DictWriter(buf, fieldnames=FIELDS, delimiter="\t", lineterminator="\n")
        writer.writeheader()
        reviewed = 0
        for page in sorted(ARTICLES):
            source = read_json(args.source / f"{page}.json")
            original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
            for locale in LANGUAGES:
                row = audit(keyed[page, locale], source, original, baseline, evidence)
                writer.writerow(row)
                reviewed += row["editorial_status"] == "reviewed"
        ledger = buf.getvalue()
    finally:
        baseline.close()
    if args.write:
        tmp = LEDGER.with_suffix(".tsv.tmp")
        tmp.write_text(ledger)
        tmp.replace(LEDGER)
    elif ledger != old_ledger:
        raise SystemExit("Editorial review ledger is out of date. Inspect the editions and regenerate it.")
    print(f"{len(editions)} editions verified against {len(ARTICLES)} Portuguese revisions. "
          f"{reviewed} have full editorial sign-off.")
    if args.require_reviewed and reviewed != len(editions):
        raise SystemExit(f"Publication pending: {len(editions) - reviewed} editions still need a full reading.")


if __name__ == "__main__":
    main()
