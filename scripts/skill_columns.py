"""Apply reviewed client mechanics to logical level columns of a Portuguese skill table."""

from collections import defaultdict

from skill_sp_costs import label, table_grid


def reviewed_skill_columns(document, rules, revision, locale):
    values = {}
    for rule in rules:
        if rule["revision"] != revision:
            continue
        tables = document.xpath(".//table")
        source_id = f"({rule['skill']})"
        if not any(source_id in label(row) for row in tables[0].xpath(".//tr")):
            raise ValueError(f"Wrong skill ID for regional column {source_id}")
        if "infobox" in rule:
            matches = [row[-1] for row in tables[0].xpath("./tr|./tbody/tr")
                       if len(row) == 2 and label(row[0]) == rule["infobox"]]
            if len(matches) != 1 or label(matches[0]) != rule["source"]:
                raise ValueError(f"Changed infobox value for {source_id}, {rule['infobox']!r}")
            cell = matches[0]
            while len(cell) == 1 and not (cell.text or "").strip() and not (cell[0].tail or "").strip():
                if cell[0].tag not in {"b", "strong", "span", "i"}:
                    break
                cell = cell[0]
            if len(cell):
                raise ValueError(f"Unexpected markup inside {source_id}, {rule['infobox']!r}")
            values[cell] = rule[locale]
            continue
        grid, rows = table_grid(tables[rule["table"]])
        column = rule["column"]
        header = " ".join(" ".join(grid[rule.get("header_row", 0), column].itertext()).split())
        if header != rule["header"]:
            raise ValueError(f"Expected {rule['header']!r} in {source_id}, found {header!r}")
        levels = [r for r in range(rows) if label(grid[r, 0]).isdecimal()]
        source_cells = [grid[r, column] for r in levels]
        if ([int(label(grid[r, 0])) for r in levels] != list(range(1, len(levels) + 1))
                or [label(cell) for cell in source_cells] != rule["source"]
                or len(rule[locale]) != len(levels)
                or any(cell.tag != "td" or len(cell) for cell in source_cells)):
            raise ValueError(f"Changed source values for {source_id}, column {header!r}")
        merged = defaultdict(list)
        for level, (cell, value) in enumerate(zip(source_cells, rule[locale]), 1):
            merged[cell].append((level, value))
        for cell, entries in merged.items():
            unique = {value for _, value in entries}
            prefix = "Nv." if locale == "es" else "Lv."
            values[cell] = (entries[0][1] if len(unique) == 1 else
                            " / ".join(f"{prefix} {level}: {value}" for level, value in entries))
    return values
