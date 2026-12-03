"""Apply reviewed regional SP costs to their source table cells by skill level."""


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
    old = ", ".join(map(str, historical))
    last = len(costs)
    flat = len(set(costs)) == 1
    if locale == "es":
        regional = (f"{costs[0]} SP en todos los niveles" if flat
                    else f"{current} SP para los niveles 1–{last}, respectivamente")
        return f"El cliente LATAM indica {regional}. La tabla de bROWiki de la revisión {revision} indica {old} SP."
    regional = (f"{costs[0]} SP at every level" if flat
                else f"{current} SP at levels 1–{last}, respectively")
    return f"The LATAM client lists {regional}. The table in bROWiki revision {revision} lists {old} SP."


def reviewed_cost_cells(root, rule, revision, locale, manifest_costs=None):
    skill = rule["skill"]
    historical, costs = rule["browiki"], rule["latam"]
    if rule["revision"] != revision or not costs or len(costs) != len(historical):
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
    if "ID" not in values or not label(values["ID"]).endswith(f"({skill})"):
        raise ValueError(f"SP cost review does not match the source skill ID {skill}")
    if "SP" not in values or len(values["SP"]):
        raise ValueError(f"Unrecognized SP infobox for skill {skill}")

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
