"""Apply reviewed regional SP costs to their source table cells by skill level."""
import re


def table_grid(table):
    """Return logical cells including merged headers, without entering nested tables."""
    grid = {}
    rows = table.xpath("./tr | ./thead/tr | ./tbody/tr | ./tfoot/tr")
    for index, row in enumerate(rows):
        column = 0
        for cell in row.xpath("./th | ./td"):
            while (index, column) in grid:
                column += 1
            width = int(cell.get("colspan", "1"))
            for y in range(index, index + int(cell.get("rowspan", "1"))):
                for x in range(column, column + width):
                    grid[y, x] = cell
            column += width
    return grid, len(rows)


def label(cell):
    return " ".join(cell.text_content().split())


def cost_note(costs, historical, revision, locale):
    current = ", ".join(map(str, costs))
    last = len(costs)
    if last == 1:
        regional = f"{costs[0]} SP"
    elif len(set(costs)) == 1:
        regional = (f"{costs[0]} SP en todos los niveles" if locale == "es"
                    else f"{costs[0]} SP at every level")
    else:
        regional = (f"{current} SP para los niveles 1–{last}, respectivamente" if locale == "es"
                    else f"{current} SP at levels 1–{last}, respectively")
    if isinstance(historical, str):
        level = "nivel de habilidad" if locale == "es" else "skill level"
        old = re.sub(r"Nv\. da\s*habilidade", level, historical, flags=re.I)
        if locale == "es":
            return f"Coste de activación en LATAM: {regional}. La ficha de bROWiki (rev. {revision}) indica {old} SP."
        return f"LATAM activation cost: {regional}. The bROWiki infobox (rev. {revision}) lists {old} SP."
    old = ", ".join(map(str, historical))
    if locale == "es":
        return f"El cliente LATAM indica {regional}. La tabla de bROWiki de la revisión {revision} indica {old} SP."
    return f"The LATAM client lists {regional}. The table in bROWiki revision {revision} lists {old} SP."


def reviewed_cost_cells(root, rule, revision, locale, manifest_costs=None, source_code=None):
    skill = rule["skill"]
    costs = rule["latam"]
    historical = rule.get("browiki")
    if (rule["revision"] != revision or not costs
            or (historical is not None and len(costs) != len(historical))):
        raise ValueError(f"Invalid or stale SP cost review for skill {skill}, revision {revision}")
    if manifest_costs is not None:
        expected = dict(enumerate(costs, start=1))
        if manifest_costs.get(skill) != expected:
            raise ValueError(f"SP cost review for skill {skill} does not match the supplied client manifest")

    tables = root.xpath(".//table")
    infobox = tables[0]
    values = {}
    for row in infobox.xpath("./tr | ./tbody/tr"):
        cells = row.xpath("./td | ./th")
        if len(cells) == 2:
            values[label(cells[0])] = cells[1]
    identifier = label(values["ID"]) if "ID" in values else ""
    if not identifier or not (identifier.endswith(f"({skill})") or identifier == source_code):
        raise ValueError(f"SP cost review does not match the source skill ID {skill}")
    if "SP" not in values or len(values["SP"]):
        raise ValueError(f"Unrecognized SP infobox for skill {skill}")

    if "infobox" in rule:
        original = rule["infobox"]
        if label(values["SP"]) != original or "table" in rule:
            raise ValueError(f"Source infobox cost changed for skill {skill}")
        return {values["SP"]: cost_note(costs, original, revision, locale)}

    grid, row_count = table_grid(tables[rule["table"]])
    # A grouped SP heading (e.g. SP drained vs. absorbed) does not name the cost.
    headers = [x for (y, x), cell in grid.items() if y == 0 and cell.tag == "th"
               and cell.get("colspan", "1") == "1" and label(cell) == "SP"]
    if len(headers) != 1 or label(grid[0, 0]) not in {"Nv.", "Nível", "Nível da habilidade"}:
        raise ValueError(f"No unambiguous level and SP cost columns for skill {skill}")
    column = headers[0]
    result = {values["SP"]: cost_note(costs, historical, revision, locale)}
    seen = set()
    for row in range(1, row_count):
        level_text = label(grid[row, 0])
        if not level_text.isdecimal():
            if grid[row, column] is not grid[0, column]:
                raise ValueError(f"The SP heading has subcolumns for skill {skill}")
            continue
        level = int(level_text)
        if not 1 <= level <= len(costs) or level in seen:
            raise ValueError(f"Unexpected or duplicate level {level} for skill {skill}")
        cell = grid[row, column]
        if cell.tag != "td" or len(cell) or label(cell) != str(historical[level - 1]):
            raise ValueError(f"The original SP cost does not match for skill {skill} level {level}")
        value = str(costs[level - 1])
        if cell in result and result[cell] != value:
            raise ValueError(f"Conflicting SP costs in a shared cell for skill {skill} level {level}")
        result[cell] = value
        seen.add(level)
    if len(seen) != len(costs):
        raise ValueError(f"Incomplete SP cost table for skill {skill}")
    return result
