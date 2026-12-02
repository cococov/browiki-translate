"""Snapshot source figure alignment, tables, coordinates, related navigation and inventory icons."""
import argparse
import colorsys
import hashlib
from itertools import islice
import json
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit

from lxml import html

from translate_articles import ITEM_ICON, PAGE_IDS, PROJECT, SOURCE, Translator, normalize, prepare

NAVBOX = "contains(concat(' ', normalize-space(@class), ' '), ' navbox ')"
BACKGROUND = re.compile(r"(?:^|;)\s*background(?:-color)?\s*:\s*([#\w]+)", re.IGNORECASE)
HEX = re.compile(r"#[0-9a-f]{3}(?:[0-9a-f]{3}(?:[0-9a-f]{2})?)?")
CSS_COLORS = {
    "black": "#000000", "pink": "#ffc0cb", "salmon": "#fa8072", "lightsalmon": "#ffa07a",
    "darksalmon": "#e9967a", "mistyrose": "#ffe4e1", "palegreen": "#98fb98",
    "lightgreen": "#90ee90", "lavender": "#e6e6fa", "thistle": "#d8bfd8",
    "wheat": "#f5deb3", "moccasin": "#ffe4b5", "lemonchiffon": "#fffacd",
    "navajowhite": "#ffdead", "lightblue": "#add8e6", "lightgrey": "#d3d3d3",
    "lightgray": "#d3d3d3", "palegoldenrod": "#eee8aa", "khaki": "#f0e68c",
    "lavenderblush": "#fff0f5", "aliceblue": "#f0f8ff", "silver": "#c0c0c0",
}
COLOR_NAMES = {
    "rose": "coral indianred lightcoral crimson red firebrick darkred tomato rosybrown brown maroon",
    "pink": "plum lightpink hotpink deeppink mediumvioletred palevioletred",
    "amber": "orange orangered darkorange yellow lightyellow gold lightgoldenrodyellow papayawhip darkkhaki peachpuff cornsilk blanchedalmond bisque burlywood tan sandybrown goldenrod darkgoldenrod peru chocolate saddlebrown sienna",
    "green": "greenyellow chartreuse lawngreen lime limegreen mediumspringgreen springgreen mediumseagreen seagreen forestgreen green darkgreen yellowgreen olivedrab olive darkolivegreen darkseagreen honeydew mintcream",
    "teal": "lightcyan aqua cyan paleturquoise aquamarine turquoise mediumturquoise darkturquoise darkcyan teal mediumaquamarine lightseagreen",
    "blue": "skyblue lightsteelblue cadetblue steelblue powderblue lightskyblue deepskyblue dodgerblue cornflowerblue royalblue blue mediumblue darkblue navy midnightblue azure aliceblue",
    "violet": "violet orchid fuchsia magenta mediumorchid mediumpurple blueviolet darkviolet darkorchid darkmagenta purple indigo slateblue darkslateblue mediumslateblue",
    "slate": "gainsboro darkgray gray dimgray lightslategray slategray darkslategray",
}
NAMED_TINTS = {name: tone for tone, names in COLOR_NAMES.items() for name in names.split()}
NAV_LABELS = {
    "Elementais": ("Elementals", "Elementales"), "Homunculus": ("Homunculus", "Homúnculos"),
    "Norte": ("North", "Norte"), "Fauna": ("Fauna", "Fauna"), "Forja": ("Forging", "Forja"),
    "Temporários": ("Temporary", "Temporales"),
    "Jogador contra Jogador em Ragnarök Online": ("Player vs. Player in Ragnarök Online", "Jugador contra jugador en Ragnarök Online"),
    "Bônus": ("Bonuses", "Bonos"), "Episódios": ("Episodes", "Episodios"),
    "Ilha-Nação": ("Island Nation", "Nación insular"), "Selva": ("Jungle", "Selva"),
    "Sistemas": ("Systems", "Sistemas"),
    "Monstros em Ragnarök Online": ("Monsters in Ragnarök Online", "Monstruos en Ragnarök Online"),
    "Ragnarök Online": ("Ragnarök Online", "Ragnarök Online"),
    "Classes de Ragnarök Online": ("Ragnarök Online Jobs", "Clases de Ragnarök Online"),
    "Aprendiz": ("Novice", "Principiante"),
    "Classe 1": ("First Jobs", "Primeras clases"),
    "Classe 2": ("Second Jobs", "Segundas clases"),
    "Classe 3": ("Third Jobs", "Terceras clases"),
    "Classe 4": ("Fourth Jobs", "Cuartas clases"),
    "Classe Transcendental": ("Transcendent Jobs", "Clases trascendentes"),
    "ClasseTranscendental": ("Transcendent Jobs", "Clases trascendentes"),
    "Classes Expandidas": ("Expanded Jobs", "Clases expandidas"),
    "Forma Inicial": ("Base form", "Forma inicial"),
    "Forma S": ("S form", "Forma S"),
    "Dano": ("Damage", "Daño"),
    "Efeitos negativos": ("Status Effects", "Efectos negativos"),
    "Eventos": ("Events", "Eventos"),
    "Evoluções": ("Job Progression", "Evoluciones"),
    "A Justiça em Ação": ("Justice in Action", "La justicia en acción"),
    "O Tiro Certeiro da Natureza": ("Nature’s Marksmen", "La puntería de la naturaleza"),
    "Instâncias em Ragnarök Online": ("Ragnarök Online Instances", "Instancias de Ragnarök Online"),
    "Itens em Ragnarök Online": ("Ragnarök Online Items", "Objetos de Ragnarök Online"),
    "Habilidades em Ragnarök Online": ("Ragnarök Online Skills", "Habilidades de Ragnarök Online"),
    "Quests em Ragnarök Online": ("Ragnarök Online Quests", "Misiones de Ragnarök Online"),
    "Mapas em Ragnarök Online": ("Ragnarök Online Maps", "Mapas de Ragnarök Online"),
    "A Arte da Alquimia e da Forja": ("The Art of Alchemy and Forging", "El arte de la alquimia y la forja"),
    "A Luz das Trevas": ("The Light of Darkness", "La luz de las tinieblas"),
    "O Eterno Aprendizado": ("Lifelong Learning", "Aprendizaje sin fin"),
    "Rápidos no Gatilho": ("Quick on the Draw", "Rápidos con el gatillo"),
    "Cavernas Ilusionais": ("Illusion Dungeons", "Mazmorras de Ilusión"),
    "Diárias": ("Daily", "Diarias"), "Mensais": ("Monthly", "Mensuales"),
    "Horárias": ("Hourly", "Por hora"), "Anuais": ("Annual", "Anuales"),
    "Início": ("Getting Started", "Inicio"), "Éden": ("Eden", "Edén"),
    "Passatempos": ("Pastimes", "Pasatiempos"), "Melhorias": ("Upgrades", "Mejoras"),
    "Principais": ("Main", "Principales"), "Runas": ("Runes", "Runas"),
    **{name: (name, name) for name in ["Cheol-ho", "Gwisul", "Hyunrok", "Rune-Midgard", "Schwartzwald", "Arunafeltz", "Maré"]},
}

FOREGROUND = re.compile(r"(?:^|;)\s*color\s*:\s*([#\w]+)", re.IGNORECASE)

def tone(raw, *, foreground=False):
    raw = raw.lower()
    if foreground and raw in {"darkorange", "orangered", "orange", "coral"}:
        return "orange"
    if raw in NAMED_TINTS:
        return NAMED_TINTS[raw]
    raw = CSS_COLORS.get(raw, raw)
    if not HEX.fullmatch(raw):
        return None
    digits = raw[1:]
    if len(digits) == 3:
        digits = "".join(d * 2 for d in digits)
    rgb = [int(digits[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    hue, lightness, saturation = colorsys.rgb_to_hls(*rgb)
    if saturation < .17 or lightness < .20:
        if lightness > .9:
            return None
        return "slate"
    if foreground and 12 <= hue * 360 < 42:
        return "orange"
    return next((color for limit, color in [(18, "rose"), (69, "amber"), (160, "green"), (197, "teal"), (251, "blue"), (291, "violet"), (329, "pink")] if hue * 360 < limit), "rose")


def background(node):
    match = BACKGROUND.search(node.get("style", ""))
    return tone(match[1] if match else node.get("bgcolor", ""))


def wiki_destination(anchor, current):
    if "mw-selflink" in anchor.get("class", "").split():
        return [PAGE_IDS.get(normalize(anchor.text_content()), current), ""]
    url = urlsplit(urljoin(SOURCE, anchor.get("href", "")))
    if url.hostname != "browiki.org" or not url.path.startswith("/wiki/"):
        return None
    title = unquote(url.path.removeprefix("/wiki/")).replace("_", " ")
    if page_id := PAGE_IDS.get(title):
        return [page_id, unquote(url.fragment)]
    return None


def navigation_heading(heads, current, shared=False):
    parts = [normalize(" ".join(head.itertext()) if shared else head.text_content()) for head in heads]
    label = " · ".join(part for part in parts if part)
    link = next((target[0] for head in heads for a in head.xpath(".//a") if (target := wiki_destination(a, current))), None)
    icons = [src for head in heads for src in head.xpath(".//img/@src") if src.startswith("https://media.browiki.org/")]
    return {"label": label, **({"id": link} if link else {}), **({"icon": icons[0]} if icons else {})}


def navigation_row(row, heads, current):
    links = [target for anchor in row.xpath("./td//a") if (target := wiki_destination(anchor, current))]
    if links:
        return {**navigation_heading(heads, current), "links": links}
    return None


def navigation(document, current):
    for box in document.xpath(f".//table[{NAVBOX} and not(ancestor::table[{NAVBOX}])]"):
        rows = box.xpath("./tbody/tr|./tr")
        if not rows:
            continue
        title = normalize(rows[0].text_content())
        groups = []
        remaining = iter(rows[1:])
        for row in remaining:
            heads = row.xpath("./th")
            span = heads[0].get("rowspan", "1") if heads else "1"
            if span.isdecimal() and 1 < int(span) <= len(rows):
                children = [(row, heads[1:])] + [(child, child.xpath("./th")) for child in islice(remaining, int(span) - 1)]
                subrows = [result for child, labels in children if (result := navigation_row(child, labels, current))]
                if subrows:
                    groups.append({**navigation_heading(heads[:1], current, shared=True), "rows": subrows})
            elif result := navigation_row(row, heads, current):
                groups.append(result)
        if title and groups:
            yield {"title": title, "groups": groups}


def write(path, entries):
    rows = (f'  "{key}": {json.dumps(value, ensure_ascii=False, separators=(",", ":"))}' for key, value in entries.items())
    path.write_text("{\n" + ",\n".join(rows) + "\n}\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("model", type=Path)
    args = parser.parse_args()
    data = PROJECT / "data"
    translations = json.loads((data / "translations.json").read_text())
    notes, boxes, icon_ids = {}, {}, set()
    for page_id, revision in sorted({(row["id"], row["sourceRevision"]) for row in translations}):
        payload = json.loads((args.source / f"{page_id}.json").read_text())
        if payload["sourceRevision"] != revision:
            raise ValueError(f"Revision mismatch for {page_id}")
        original = html.fromstring(html.tostring(prepare(payload, preserve_presentation=True), encoding="unicode"))
        layout = {}
        if figures := [i for i, figure in enumerate(original.iter("figure"))
                       if "mw-halign-right" in figure.get("class", "").split()
                       and figure.xpath(".//img") and not figure.xpath("ancestor::table")]:
            layout["rightFigures"] = figures
        if collapsed := [i for i, table in enumerate(original.iter("table"))
                         if "mw-collapsed" in table.get("class", "").split()
                         and not table.xpath("ancestor::table")]:
            layout["sectionTables" if page_id == 10939 else "collapsedTables"] = collapsed
        if tones := [[i, tint] for i, node in enumerate(original.xpath(".//tr|.//th|.//td")) if (tint := background(node))]:
            layout["tints"] = tones
        if inks := [[i, ink] for i, node in enumerate(original.iter("span"))
                    if (match := FOREGROUND.search(node.get("style", ""))) and (ink := tone(match[1], foreground=True))]:
            layout["inks"] = inks
        coordinates = []
        for i, node in enumerate(original.iter("span")):
            if "navi-copy" not in node.get("class", "").split():
                continue
            tokens = [child.text_content().strip() for child in node if child.tag == "span"]
            if len(tokens) == 3 and re.fullmatch(r"[a-zA-Z0-9_@-]{1,32}", tokens[0]) and all(re.fullmatch(r"\d{1,4}", val) for val in tokens[1:]):
                coordinates.append([i, tokens])
        if coordinates:
            layout["coordinates"] = coordinates
        raw = html.fragment_fromstring(payload["html"], create_parent="div")
        keys = []
        for box in navigation(raw, page_id):
            key = hashlib.sha256(json.dumps(box, ensure_ascii=False).encode()).hexdigest()[:16]
            boxes[key] = box
            keys.append(key)
        if keys:
            layout["nav"] = keys
        for src in original.xpath(".//img/@src"):
            if ITEM_ICON.fullmatch(src):
                icon_ids.add(int(src.rsplit("/", 1)[-1].split(".", 1)[0]))
        if layout:
            notes[revision] = layout

    nav_text = {box["title"] for box in boxes.values()}
    for box in boxes.values():
        for group in box["groups"]:
            for row in [group, *group.get("rows", [])]:
                label = row["label"]
                if label and not label.isnumeric() and not row.get("id"):
                    nav_text.add(label)
    missing = nav_text - NAV_LABELS.keys()
    en = Translator(args.model, "en", ":memory:", 4, "cpu").lookup(missing)
    es = Translator(args.model, "es", ":memory:", 4, "cpu").lookup(missing)
    labels = {key: NAV_LABELS[key] if key in NAV_LABELS else [en[key], es[key]] for key in sorted(nav_text)}
    write(data / "article-presentation.json", notes)
    write(data / "article-navigation.json", boxes)
    write(data / "navigation-labels.json", labels)
    (data / "article-item-icons.json").write_text(json.dumps(sorted(icon_ids)) + "\n")
    print(f"{len(notes)} annotated articles, {len(boxes)} navigation groups, {len(labels)} labels, {len(icon_ids)} item icons.")
    print(f"{sum(len(note.get('coordinates', [])) for note in notes.values())} coordinate markers; {sum(len(note.get('tints', [])) for note in notes.values())} table colors.")


if __name__ == "__main__":
    main()
