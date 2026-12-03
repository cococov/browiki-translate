"""Compare published skill-level SP cost tables with the matching LATAM skill IDs."""
import argparse
import json
from pathlib import Path

from lxml import html

from skill_sp_costs import label, table_grid
from translate_articles import PROJECT, prepare


def sp_rows(table, max_level):
    grid, row_count = table_grid(table)
    if (0, 0) not in grid or label(grid[0, 0]) not in {"Nv.", "Nível", "Nível da habilidade"}:
        return []
    # A grouped SP heading can denote SP drained and absorbed. Only consider
    # the single column with the cost and a numeric value at every skill level.
    columns = [x for (y, x), cell in grid.items() if y == 0 and cell.tag == "th"
               and cell.get("colspan", "1") == "1" and label(cell) == "SP"]
    if len(columns) != 1:
        return []
    column, = columns
    result = []
    for row in range(1, row_count):
        if (row, 0) not in grid or (row, column) not in grid:
            return []
        text = label(grid[row, 0])
        if not text.isdecimal():
            if grid[row, column] is not grid[0, column]:
                return []
            continue
        level = int(text)
        if level != len(result) + 1 or not label(grid[row, column]).isdecimal():
            return []
        result.append((row, column, level))
    return result if len(result) == max_level else []


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--client-manifest", required=True, type=Path)
    args = cli.parse_args()
    data = PROJECT / "data"
    skills = {str(r["id"]): r for r in json.loads(args.client_manifest.read_bytes())["records"] if r["kind"] == "skill"}
    editions = {(e["id"], e["locale"]): e for e in json.loads((data / "translations.json").read_bytes())}
    checked = levels = 0
    errors = []
    for key, entity in json.loads((data / "game-terms.json").read_bytes())["entities"].items():
        if not key.startswith("skill:") or "page" not in entity:
            continue
        page = entity["page"]
        skill = skills.get(key.split(":")[1], {})
        costs = {row["level"]: row["sp"] for row in skill.get("levels", []) if row.get("sp") is not None}
        if not (maximum := skill.get("maxLevel")) or not all(i in costs for i in range(1, maximum + 1)):
            continue
        raw = json.loads((args.source / f"{page}.json").read_bytes())
        if raw["sourceRevision"] != entity["revision"]:
            raise ValueError(f"{key}: revision differs on page {page}")
        for index, table in enumerate(prepare(raw).xpath(".//table")):
            candidates = sp_rows(table, maximum)
            if not candidates:
                continue
            checked += 1
            levels += len(candidates)
            for locale in ("en", "es"):
                edition = editions[page, locale]
                if edition["sourceRevision"] != raw["sourceRevision"]:
                    raise ValueError(f"{page}/{locale}: edition and Portuguese revision differ")
                body = html.fromstring((data / "article-bodies" / edition["htmlFile"]).read_text())
                cells, _ = table_grid(body.xpath(".//table")[index])
                for row, column, level in candidates:
                    value = label(cells[row, column])
                    if value != str(costs[level]):
                        errors.append(f"{page}/{locale} {key} level {level}: {value!r}, LATAM {costs[level]} SP")
    print(f"{checked} SP cost tables, {levels} skill levels compared in both locales, {len(errors)} mismatches.")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
