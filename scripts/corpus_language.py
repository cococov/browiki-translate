"""Source-aligned terminology for monster classifications, skill measurements and formulas."""

import re
from urllib.parse import unquote, urlsplit

from translate_articles import CATALOG, LANGUAGES, normalize, preserve_space


# Gravity LATAM, Game Guide 1-33, sections 2–4 in /en, /es and /pt.
MONSTER_TERMS = {
    "Tamanho": {
        "Pequeno": ("Small", "Pequeño"), "Médio": ("Medium", "Mediano"), "Grande": ("Large", "Grande"),
    },
    "Propriedade": {
        "Neutro": ("Neutral", "Neutral"), "Fogo": ("Fire", "Fuego"), "Água": ("Water", "Agua"),
        "Terra": ("Earth", "Tierra"), "Vento": ("Wind", "Viento"), "Sombrio": ("Dark", "Oscuro"),
        "Sagrado": ("Holy", "Sagrado"), "Veneno": ("Poison", "Veneno"),
        "Fantasma": ("Ghost", "Fantasma"), "Maldito": ("Undead", "Muerto viviente"),
    },
    "Raças": {
        "Amorfo": ("Formless", "Amorfo"), "Anjo": ("Angel", "Ángel"), "Bruto": ("Animal", "Animal"),
        "Demônio": ("Demon", "Demonio"), "Dragão": ("Dragon", "Dragón"), "Humanoide": ("Demi-Human", "Humano"),
        "Inseto": ("Insect", "Insecto"), "Morto-Vivo": ("Undead", "Muerto viviente"),
        "Peixe": ("Fish", "Pez"), "Planta": ("Plant", "Planta"),
    },
}
SECTIONS = {f"/wiki/{page['id']}": page["fragment"] for page in CATALOG["pages"]
            if page.get("target") == 77 and page.get("fragment") in MONSTER_TERMS}
SECTIONS.update({"/wiki/77#" + name: name for name in MONSTER_TERMS})
SECTION_LABELS = {section: {pt.casefold(): pair for pt, pair in labels.items()}
                  for section, labels in MONSTER_TERMS.items()}
LABELS = {pt: pair for labels in SECTION_LABELS.values() for pt, pair in labels.items()}

# Match the *whole* expression. Unknown words (including commands, scripts and
# named equipment) keep their existing translation.
OPERANDS = {
    "Nv. da habilidade": ("Skill Level", "nivel de habilidad"),
    "Nv. de habilidade": ("Skill Level", "nivel de habilidad"),
    "Nv. de habilidades": ("Skill Level", "nivel de habilidad"),
    "Nv. habilidade": ("Skill Level", "nivel de habilidad"),
    "Nv. da hab.": ("Skill Level", "nivel de habilidad"),
    "Nv. de base": ("Base Level", "nivel base"), "Nv. base": ("Base Level", "nivel base"),
    "Nv. de classe": ("Job Level", "nivel de clase"),
    "HP máx.": ("max HP", "HP máx."), "SP máx.": ("max SP", "SP máx."),
    "segundos": ("seconds", "segundos"), "minutos": ("minutes", "minutos"),
    "células": ("cells", "celdas"),
}
WORDS = re.compile("|".join(re.escape(k) for k in sorted(OPERANDS, key=len, reverse=True)), re.I)
OPERANDS_FOLDED = {key.casefold(): value for key, value in OPERANDS.items()}
ARITHMETIC = re.compile(r"[\d.,+%×÷*/~−–(){}\[\]\s=-]+")
AREA = re.compile(r"(\d+(?:x\d+)?)(?: a (\d+(?:x\d+)?))? células?", re.I)
PERCENT = re.compile(r"([+−-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)(\s*%)")
DURATION = re.compile(r"(\d+(?:,\d+)?) segundos?")
LEVEL_RANGE = re.compile(r"\[Nv\.\s*(\d+)\s*~\s*(\d+)\]")
BLOCK_TAGS = {"td", "th", "li", "span", "p", "b", "i", "code", "small", "font", "em", "strong"}


def class_table_label(node, field, source, locale, labels):
    """Class equipment icons, equipment rows and sprite tabs have their own vocabulary."""
    pair = labels.get(normalize(source))
    if pair is None:
        return None
    icon = field == "alt" and node.tag == "img" and "/W_" in node.get("src", "")
    tab = field == "text" and node.tag == "a" and node.get("href", "").startswith("#tabber-")
    # Attack-speed tables link to example items but display the weapon category.
    cell = field == "text" and node.tag in {"td", "a"} and node.xpath(
        "ancestor-or-self::td[1][not(preceding-sibling::*)]/ancestor::table[1]"
        "[./tbody/tr[1]/th/a[@href='/wiki/1834'] or ./tr[1]/th/a[@href='/wiki/1834']]"
    )
    if icon or tab or cell:
        return preserve_space(source, pair[LANGUAGES.index(locale)])
    return None


def active_skill_type(node, source, locale):
    if node.tag != "td" or len(node) or source.strip() != "Ativa":
        return None
    label = node.getprevious()
    if label is not None and label.tag in {"td", "th"} and normalize(label.text_content()) == "Tipo":
        return preserve_space(source, "Active" if locale == "en" else "Activa")
    return None


def cast_time_component(context, value, locale):
    # The two operands in a skill's casting row share a unit after their spans.
    if not ("," in value or "Nv." in value):
        return None
    cell = context if context.tag == "td" else next(context.iterancestors("td"), None)
    if cell is None:
        return None
    header = cell.getprevious()
    if header is None or not header.xpath(".//a[@href='/wiki/1811']"):
        return None
    if normalize(header.text_content()) != "Conjuração":
        return None
    # In these rows a bare Nv. is the skill level. Other numeric fields and
    # named entities retain their ordinary formatting.
    scrubbed = value.replace("Nv.", "")
    if not ARITHMETIC.fullmatch(scrubbed):
        return None
    if locale == "en":
        return value.replace("Nv.", "Skill Level").replace(",", ".")
    return value.replace("Nv.", "nivel de habilidad")


# Original maximum and LATAM maximum. These discrepancies are corroborated
# by the tooltips in all three languages and logged per revision in the ledger.
REGIONAL_LEVEL_CAPS = {
    564: ("1", "3"),   # NC_MAGNETICFIELD
    604: ("5", "1"),   # AM_REST
    815: ("1", "5"),   # KO_GENWAKU
    8570: ("4", "5"),  # SJ_LIGHTOFSUN
    8571: ("4", "5"),  # SJ_LIGHTOFSTAR
}


def structured_term(page, node, field, source, locale):
    if field == "alt":
        return None
    context = node.getparent() if field == "tail" else node
    if context is None or context.tag not in BLOCK_TAGS | {"a"}:
        return None
    if any(part.tag in {"pre", "kbd", "samp"} for part in (context, *context.iterancestors())):
        return None
    value = normalize(source)
    order = LANGUAGES.index(locale)
    # SOA_TOTEM_OF_TUTELARY (5422) consumes 10 Spirit Talismans in all three LATAM tooltips.
    if (page == 11253 and field == "tail" and value == "1" and node.tag == "img"
            and context.tag == "td" and context.xpath(
                "preceding-sibling::td[1][normalize-space(.)='Item']"
                " and ./span/a[contains(@href, '/item/1000563/')]")):
        return preserve_space(source, "10 ×")
    # The regional NPC recipes (W+CyAQ and tOCyAQ) omit these two source ingredients.
    # Keep the source links while showing their actual required quantity.
    if page == 2135 and field == "text" and (
        (context.tag == "li" and value == "1" and context.xpath(
            "./span/a[contains(@href, '/item/971/')]"
            " and ../../span/a[contains(@href, '/item/974/')]"))
        or (context.tag == "td" and value == "20" and context.xpath(
            "./span/a[contains(@href, '/item/507/')]"
            " and ancestor::table[1]/parent::td/preceding-sibling::td[1]/span/a[contains(@href, '/item/979/')]"))
    ):
        return preserve_space(source, "0 ×")
    anchor = context if context.tag == "a" else next(context.iterancestors("a"), None)
    if anchor is not None:
        url = urlsplit(anchor.get("href", ""))
        # The database link can label a map by its literal code or by a place name.
        # Only the former must reproduce the identifier verbatim.
        if (url.hostname in {"www.divine-pride.net", "divine-pride.net"}
                and url.path.rstrip("/") == "/database/map/" + value
                and re.fullmatch(r"[a-z0-9_@]+", value)):
            return source
        section = SECTIONS.get(unquote(anchor.get("href", "")))
        pair = SECTION_LABELS.get(section, {}).get(value.casefold())
        if pair:
            label = pair[order]
            return preserve_space(source, label.lower() if value.islower() else label)
        return None
    # Check only the infobox row. A "4" in a skill-level table remains level 4.
    if field == "text" and context.tag == "td" and page in REGIONAL_LEVEL_CAPS:
        source_cap, regional_cap = REGIONAL_LEVEL_CAPS[page]
        if value == source_cap and context.xpath("preceding-sibling::td[1][normalize-space(.)='Níveis']"):
            return preserve_space(source, regional_cap)
    if page == 77 and value.casefold() in LABELS and (context.tag in {"th", "td"} or next(context.iterancestors("td", "th"), None) is not None):
        return preserve_space(source, LABELS[value.casefold()][order])
    if (page == 707 and context.tag == "td" and value == "1,2 segundos"
            and context.xpath("self::td[count(preceding-sibling::td)=3][../th[1][normalize-space(.)='7']]")):
        # SR_GATEOFHELL has a 2200 ms variable cast at level 7. Level 2 really is 1200 ms.
        return preserve_space(source, "2.2 seconds" if locale == "en" else "2,2 segundos")
    if label := cast_time_component(context, value, locale):
        return preserve_space(source, label)
    if (locale == "en" and context.tag == "td" and not len(context)
            and re.fullmatch(r"[+−-]?\d{1,3}(?:\.\d{3})+", value)):
        return preserve_space(source, value.replace(".", ","))
    if match := PERCENT.fullmatch(value):
        number = match[1]
        if locale == "en":
            number = number.translate(str.maketrans(".,", ",."))
        return preserve_space(source, number + match[2])
    if match := AREA.fullmatch(value):
        size = match[1]
        if match[2]:
            size += (" to " if locale == "en" else " a ") + match[2]
        if locale == "en":
            unit = "cell" if size == "1" else "cells"
        else:
            unit = "celda" if size == "1" else "celdas"
        return preserve_space(source, f"{size} {unit}")
    if match := DURATION.fullmatch(value):
        n = match[1]
        one = re.fullmatch(r"1(?:,0+)?", n)
        if locale == "en":
            label = n.replace(",", ".") + (" second" if one else " seconds")
        else:
            label = n + (" segundo" if one else " segundos")
        return preserve_space(source, label)
    if match := LEVEL_RANGE.fullmatch(value):
        prefix = "Lv." if locale == "en" else "Nv."
        return preserve_space(source, f"[{prefix} {match[1]} ~ {match[2]}]")
    formula = re.sub(r"(?<=\s)x(?=\s*\d)", "×", value)
    if "nv." in formula.casefold() and re.search(r"[+×÷*/−-]", formula) and ARITHMETIC.fullmatch(WORDS.sub("", formula)):
        label = WORDS.sub(lambda found: OPERANDS_FOLDED[found[0].casefold()][order], formula)
        if locale == "en":
            label = re.sub(r"\d+(?:[.,]\d+)*", lambda n: n[0].translate(str.maketrans(".,", ",.")), label)
        return preserve_space(source, label)
    return None
