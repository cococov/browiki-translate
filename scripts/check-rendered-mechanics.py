"""Check critical mechanics in the original revision, imported HTML and production build."""
import argparse
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
# Each expression belongs to one row or paragraph in the cited revision.
CASES = (
    (10970, 50773, "link:1000405", r"8 Fragmentos de Ametistas", r"8 Amethyst Fragments", r"8 Fragmentos de Amatista"),
    (6987, 51770, "link:6909", r"^2 MiauMiau$", r"^2 Nyangvine$", r"^2 Miaufrutos$"),
    (6987, 51770, "link:6909", r"^3 MiauMiau$", r"^3 Nyangvine$", r"^3 Miaufrutos$"),
    (180, 47137, "td", r"5\s*% por segundo", r"5\s*% per second", r"5\s*% por segundo"),
    (2341, 47253, "li", r"arma.{0,60}não poderá ultrapassar 400", r"weapon must weigh 400 or less", r"arma debe pesar 400 o menos"),
    (98, 37447, "block", r"Não funciona dentro de instâncias", r"cannot transfer leadership inside instances", r"no puedes transferir el liderazgo dentro de las instancias"),
    (6358, 47509, "link:2564", r"Fenr", r"^Fenrir$", r"^Fenrir$"),
)


def texts(tree, selector):
    if selector.startswith("link:"):
        suffix = "/" + selector.split(":")[1]
        elements = [node for node in tree.iter("a") if node.get("href", "").rstrip("/").endswith(suffix)]
    elif selector == "block":
        elements = tree.xpath(".//p|.//li|.//td")
    else:
        elements = tree.iter(selector)
    return (" ".join(e.text_content().split()) for e in elements)


def check(tree, selector, pattern, location):
    if not any(re.search(pattern, s, re.I) for s in texts(tree, selector)):
        raise ValueError(f"{location}: missing {pattern!r} in {selector}")


def check_coordinates(editions, originals, build):
    pages = sorted({page for page, _ in editions})
    slugs = article_slugs(pages)
    checked = 0
    missing = []
    for page, slug in zip(pages, slugs, strict=True):
        source = json.loads((originals / f"{page}.json").read_text())
        tree = html.fromstring(source["html"])
        expected = Counter()
        for node in tree.xpath('//span[contains(concat(" ", normalize-space(@class), " "), " navi-copy ")]'):
            parts = [child.text_content().strip() for child in node if child.tag == "span"]
            if len(parts) == 3 and re.fullmatch(r"[a-zA-Z0-9_@-]{1,32}", parts[0]) and all(
                    re.fullmatch(r"\d{1,4}", n) for n in parts[1:]):
                expected[f"/navi {parts[0]} {parts[1]}/{parts[2]}"] += 1
        for locale in ("en", "es"):
            edition = editions[page, locale]
            tree = html.fromstring((build / locale / "wiki" / (slug + ".html")).read_text())
            article, = tree.xpath('//main//article[@class="article"]')
            if edition["sourceRevision"] != source["sourceRevision"]:
                raise ValueError(f"Wrong Portuguese revision: {page}/{locale}")
            actual = Counter(article.xpath('.//button[starts-with(@title,"/navi ")]/@title'))
            if actual != expected:
                missing.append((locale, page, dict(expected - actual), dict(actual - expected)))
            checked += sum(actual.values())
    if missing:
        raise ValueError(f"Coordinate discrepancies on {len(missing)} editions: {missing[:12]}")
    print(f"{len(editions)} rendered editions checked, including {checked} navigation commands.")


def article_slugs(pages):
    js = "import {articleSegment} from './src/lib/catalog.ts'; console.log(JSON.stringify(process.argv.slice(1).map(n=>articleSegment(Number(n)))))"
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, *map(str, pages)], cwd=ROOT))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, help="Authorized Portuguese source cache")
    cli.add_argument("--build", type=Path, default=ROOT / ".next/server/app")
    args = cli.parse_args()
    editions = {(e["id"], e["locale"]): e for e in json.loads((ROOT / "data/translations.json").read_text())}
    slugs = article_slugs(c[0] for c in CASES)
    for slug, (page, rev, selector, pt, en, es) in zip(slugs, CASES, strict=True):
        source = json.loads((args.source / f"{page}.json").read_text())
        if rev and source["sourceRevision"] != rev:
            raise ValueError(f"Source revision changed: {page}. Recheck this mechanic.")
        check(html.fromstring(source["html"]), selector, pt, f"Portuguese source {page}")
        for locale, pattern in (("es", es), ("en", en)):
            edition = editions[page, locale]
            if edition["sourceRevision"] != source["sourceRevision"]:
                raise ValueError(f"Revision mismatch: {page}/{locale}")
            stored = html.fromstring((ROOT / "data/article-bodies" / edition["htmlFile"]).read_text())
            check(stored, selector, pattern, f"{locale}/{page} imported")
            built = html.fromstring((args.build / locale / "wiki" / (slug + ".html")).read_text())
            check(built.xpath("//main//article")[0], selector, pattern, f"{locale}/{page} rendered")
    check_coordinates(editions, args.source, args.build)
    print(f"{len(CASES)} mechanics verified in Portuguese and both stored and rendered translations.")


if __name__ == "__main__":
    main()
