"""Compare published skill-level SP cost tables with the matching LATAM skill IDs."""
import argparse
import ast
import json
import operator
import re
from fractions import Fraction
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


COST_OPERATIONS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}
LEVEL_NAME = re.compile(r"skill level|nivel de (?:la )?habilidad|Nv\. (?:da\s*|de )?habilidade[s]?|Nv\. da hab\.", re.I)
NUMERIC_RANGE = re.compile(r"(\d+)\s*(?:a|to|~|–|-)\s*(\d+)(?: \(see table\)| \(ver tabla\))?", re.I)
CLIENT_NOTE = re.compile(r"^(?:The LATAM client lists |El cliente LATAM indica |LATAM activation cost: |Coste de activación en LATAM: )(\d+(?:, \d+)*) SP\b")


def evaluate_cost(node, level):
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return Fraction(str(node.value))
    if isinstance(node, ast.Name) and node.id == "n":
        return level
    if isinstance(node, ast.BinOp) and type(node.op) in COST_OPERATIONS:
        return COST_OPERATIONS[type(node.op)](evaluate_cost(node.left, level), evaluate_cost(node.right, level))
    raise ValueError("Unsupported cost expression")


def infobox_values(text, maximum):
    """Return either exact per-level costs or the advertised endpoints of a range."""
    if note := CLIENT_NOTE.match(text):
        costs = [int(number) for number in note[1].split(", ")]
        return "exact", costs * maximum if len(costs) == 1 else costs
    if span := NUMERIC_RANGE.fullmatch(text):
        return "range", sorted([int(span[1]), int(span[2])])
    formula = LEVEL_NAME.sub("n", text).replace("×", "*").replace("÷", "/").replace("−", "-")
    formula = re.sub(r"(?<=\s)x(?=\s*\d)", "*", formula)
    formula = formula.replace("[", "(").replace("]", ")").replace(",", ".")
    if not re.fullmatch(r"[0-9n.*+/()\s-]+", formula):
        return None
    try:
        expression = ast.parse(formula, mode="eval").body
        return "exact", [evaluate_cost(expression, level) for level in range(1, maximum + 1)]
    except (ValueError, SyntaxError, ZeroDivisionError):
        return None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--client-manifest", required=True, type=Path)
    args = cli.parse_args()
    data = PROJECT / "data"
    skills = {str(r["id"]): r for r in json.loads(args.client_manifest.read_bytes())["records"] if r["kind"] == "skill"}
    editions = {(e["id"], e["locale"]): e for e in json.loads((data / "translations.json").read_bytes())}
    checked = levels = 0
    infoboxes = ranges = 0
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
        original = prepare(raw)
        targets = {}
        for locale in ("en", "es"):
            edition = editions[page, locale]
            if edition["sourceRevision"] != raw["sourceRevision"]:
                raise ValueError(f"{page}/{locale}: edition and Portuguese revision differ")
            targets[locale] = html.fromstring((data / "article-bodies" / edition["htmlFile"]).read_text())

        rows = original.xpath(".//tr[td[1][normalize-space(.)='SP']]/td[2]")
        if len(rows) == 1 and infobox_values(label(rows[0]), maximum):
            position = list(original.iter()).index(rows[0])
            for locale, body in targets.items():
                cell = list(body.iter())[position]
                cost = infobox_values(label(cell), maximum)
                expected = [costs[i] for i in range(1, maximum + 1)]
                if cost and cost[0] == "range":
                    ranges += 1
                    expected = [min(expected), max(expected)]
                else:
                    infoboxes += 1
                if not cost or cost[1] != expected:
                    errors.append(f"{page}/{locale} {key}: infobox {label(cell)!r}, LATAM {expected}")
        for index, table in enumerate(original.xpath(".//table")):
            candidates = sp_rows(table, maximum)
            if not candidates:
                continue
            checked += 1
            levels += len(candidates)
            for locale, body in targets.items():
                cells, _ = table_grid(body.xpath(".//table")[index])
                for row, column, level in candidates:
                    value = label(cells[row, column])
                    if value != str(costs[level]):
                        errors.append(f"{page}/{locale} {key} level {level}: {value!r}, LATAM {costs[level]} SP")
    print(f"{checked} SP cost tables, {levels} skill levels compared in both locales, {len(errors)} mismatches.")
    print(f"{infoboxes} localized infoboxes compared by level and {ranges} by range endpoints.")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
