"""Rebuild both translations from the pre-review Git snapshot and compare the published editions."""
import argparse
from contextlib import ExitStack, closing
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from audit_editions import Baseline, LEDGER
from translate_articles import PROJECT


def rebuild(scratch, revision, source, client_manifest):
    data = scratch / "data"
    data.mkdir(parents=True)
    for file in (PROJECT / "data").iterdir():
        if file.is_file() and file.name != "translations.json":
            shutil.copyfile(file, data / file.name)
    # Retain the original pre-review input for every unchanged Portuguese revision.
    # Later imports provide only new articles and revisions absent from that input.
    with ExitStack() as stack:
        inputs = {}
        for commit in [revision, *json.loads((data / "source-baselines.json").read_text())]:
            snapshot = stack.enter_context(closing(Baseline(commit)))
            for key, edition in snapshot.editions.items():
                if key not in inputs or edition["sourceRevision"] > inputs[key][0]["sourceRevision"]:
                    inputs[key] = (edition, snapshot)
        saved = [edition for edition, _ in inputs.values()]
        (data / "translations.json").write_text(json.dumps(saved, ensure_ascii=False))
        for edition, snapshot in inputs.values():
            if name := edition.get("htmlFile"):
                rel = "data/article-bodies/" + name
                target = scratch / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(snapshot.blob(rel))
    shutil.copytree(PROJECT / "scripts", scratch / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
    output = scratch / "regenerated"
    command = [sys.executable, "-B", "scripts/review_article_language.py", str(source), str(output)]
    if client_manifest:
        command += ["--client-manifest", str(client_manifest)]
    subprocess.run(command, cwd=scratch, check=True)
    if output.exists():
        subprocess.run(["node", "scripts/import-translations.mjs", str(output)], cwd=scratch, check=True)
    subprocess.run([sys.executable, "-B", "scripts/sign_editions.py"], cwd=scratch, check=True)
    return json.loads((data / "translations.json").read_text())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--client-manifest", type=Path)
    cli.add_argument("--baseline")
    cli.add_argument("--keep", type=Path, help="Build in a new directory and keep the result to inspect differences.")
    args = cli.parse_args()
    baseline = args.baseline or LEDGER.read_text().splitlines()[0].removeprefix("# baseline ")
    target = args.keep.resolve() if args.keep else None
    if target:
        target.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as tmp:
        generated = rebuild(target or Path(tmp), baseline, args.source.resolve(),
                            args.client_manifest.resolve() if args.client_manifest else None)
        actual = json.loads((PROJECT / "data/translations.json").read_text())
        def content_index(editions):
            return {(e["id"], e["locale"]): {k: v for k, v in e.items() if k != "localModifiedAt"}
                    for e in editions}
        wanted, got = content_index(actual), content_index(generated)
        if target:
            published_dates = {(e["id"], e["locale"]): e.get("localModifiedAt") for e in actual}
            for index, edition in enumerate(generated):
                key = (edition["id"], edition["locale"])
                if got[key] == wanted.get(key):
                    date = published_dates[key]
                    generated[index] = {**({"localModifiedAt": date} if date else {}), **got[key]}
            with (target / "data/translations.json").open("w") as stream:
                json.dump(generated, stream, ensure_ascii=False, indent=2)
                stream.write("\n")
        differences = [key for key in wanted.keys() | got.keys() if wanted.get(key) != got.get(key)]
        if differences:
            sample = ", ".join(f"{p}:{l}" for p, l in sorted(differences)[:15])
            raise SystemExit(f"{len(differences)} editions differ from a clean regeneration. First differences: {sample}")
        print(f"{len(actual)} published editions reproduced from {baseline}.")


if __name__ == "__main__":
    main()
