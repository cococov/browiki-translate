"""Record exactly which imported edition was read in full and mark it as reviewed."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from audit_editions import edition_digest, read_json
from translate_articles import PROJECT

SIGNOFFS = PROJECT / "data/editorial-signoffs.json"


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--record", nargs="+", metavar="ID:LOCALE",
                     help="Record the current content digest after checking the complete edition.")
    args = cli.parse_args()
    approved = read_json(SIGNOFFS) if SIGNOFFS.exists() else {}
    editions = {(e["id"], e["locale"]): e for e in read_json(PROJECT / "data/translations.json")}
    selected = set(args.record or ())
    if selected - {f"{page}:{locale}" for page, locale in editions}:
        cli.error("An edition selected for sign-off does not exist.")
    changes = []
    for (page, locale), edition in editions.items():
        key = f"{page}:{locale}"
        if key not in approved and key not in selected:
            continue
        body = ((PROJECT / "data/article-bodies" / edition["htmlFile"]).read_text()
                if edition.get("htmlFile") else edition["markdown"])
        signature = {"revision": edition["sourceRevision"], "sha256": edition_digest(edition, body)}
        if key in selected:
            approved[key] = signature
        if approved[key] != signature:
            if edition.get("automatic"):
                continue  # A sign-off applies only to the exact reviewed version.
            raise ValueError(f"{key}: body differs from the editorial sign-off")
        if edition.get("automatic"):
            reviewed = {k: v for k, v in edition.items() if k not in ("htmlFile", "automatic")}
            if edition.get("htmlFile"):
                reviewed["html"] = body
            changes.append(reviewed)
    if selected:
        tmp = SIGNOFFS.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(approved, ensure_ascii=False, indent=2) + "\n")
        tmp.replace(SIGNOFFS)
    if changes:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "reviewed.json"
            path.write_text(json.dumps(changes, ensure_ascii=False))
            subprocess.run(["node", "scripts/import-translations.mjs", str(path)], cwd=PROJECT, check=True)
    print(f"{len(changes)} matching editions marked as reviewed.")


if __name__ == "__main__":
    main()
