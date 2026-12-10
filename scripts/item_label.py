"""Localize a complete item label without replacing quantities or descriptive links."""
import json
import re
from pathlib import Path
from unicodedata import normalize
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[1] / "data"
NAMES = json.loads((DATA / "item-names.json").read_text())
DIVINE_ITEM = re.compile(r"/database/item/([1-9]\d*)(?:/.*)?$")
GRAVITY_ITEM = re.compile(r"/(?:(?:en|es|pt)/)?intro/database/(?:armor|weapon|consumable|card|etc|costume)/detail/([1-9]\d*)(?:/.*)?$")
SLOT = re.compile(r"\s*\[[0-4]\]$")
# These six headgear IDs display their single card slot as (1) on the source comparison table.
PARENTHESIZED_SLOT_ITEMS = {"19118", "410013", "400002", "410017", "410080", "410233"}
REFINEMENT = re.compile(r"(\+\d+)\s+(.+)")
QUANTITY = re.compile(r"(\d+(?:[.,]\d{3})*)\s*(?:[x×]\s*|\s+)(.+)", re.I)

# The source uses these plurals as item names, including in prices. The ID and
# the source label must both agree: one MiauMiau link actually points to 6417.
FORMS = {
    (item, source): dict(zip(("en", "es"), labels))
    for item, rows in json.loads((DATA / "item-label-forms.json").read_text()).items()
    for source, labels in rows.items()
}


# Refuse to guess when two accepted labels for an ID have different inflections.
# This covers source tables where the number is outside the link.
def counted_forms():
    candidates = {}
    for (item, _), pair in FORMS.items():
        noun = tuple(pair[locale] for locale in ("en", "es"))
        if noun != tuple(NAMES[item][locale] for locale in ("en", "es")):
            candidates.setdefault(item, set()).add(noun)
    return {item: dict(zip(("en", "es"), options.pop()))
            for item, options in candidates.items() if len(options) == 1}


COUNTED_FORMS = counted_forms()


# These three abbreviations label consumables in the class attack-speed tables.
ABBREVIATIONS = {("645", "concentração"), ("656", "despertar"), ("657", "fúria selvagem")}
# Confirmed source variants for the same object, including the singular of
# plural client names and equipment names used by specific bROWiki guides.
NAME_VARIANTS = {
    *((str(number), "lágrima de fada") for number in range(12876, 12883)),
    ("6000", "cinza da escuridão"), ("2255", "asa de demônio"), ("2286", "orelha de elfo"),
    ("660", "vela do marquês"), ("22515", "chave distorcida"), ("19097", "gravata macabra"),
    ("27020", "carta t_w_o"), ("20844", "sacola mágica do antonio"),
}


# The display names collide in iteminfo. Keep the client name and append the
# variant identified by the item ID, its tooltip and the Portuguese label.
VARIANT_SUFFIXES = {
    ("13412", "lâmina gêmea azul"): (" (blue blade)", " (hoja azul)"),
    ("13413", "lâmina gêmea vermelha"): (" (red blade)", " (hoja roja)"),
    ("7357", "pedaço de crista"): (" [green variant]", ""),
    ("7358", "pedaço de crista"): (" [orange variant]", ""),
    ("7359", "pedaço de crista"): (" [purple variant]", ""),
}


# The LATAM iteminfo descriptions confirm these effects. The localized
# display names omit the unit or use an ambiguous abbreviation. Only expand
# complete source labels: a separate '+3%' cell must remain just a percentage.
VERIFIED_EFFECTS = {
    ("310982", "p.atq +1"): ("P.ATK +1", "P.ATQ +1"),
    ("310983", "p.atq +2"): ("P.ATK +2", "P.ATQ +2"),
    ("310984", "s.atqm +1"): ("S.MATK +1", "S.ATQM +1"),
    ("310985", "s.atqm +2"): ("S.MATK +2", "S.ATQM +2"),
    ("311088", "t.crít +1"): ("C.RATE +1", None),
    ("311089", "t.crít +2"): ("C.RATE +2", None),
    ("311090", "c.mais +1"): ("H.PLUS +1", None),
    ("311091", "c.mais +2"): ("H.PLUS +2", None),
    ("4939", "crit +2"): (None, "CRÍT +2"),
    ("4940", "crit +4"): (None, "CRÍT +4"),
    ("4942", "esquiva perfeita +3"): (None, "Esquiva perfecta +3"),
    ("25068", "pedra de vel.atq +1 [topo]"): ("attack speed +1", "velocidad de ataque +1"),
    # The Spanish hammer names specify the input weapon's grade. The original
    # names describe the scroll produced, which the ES item description also confirms.
    ("100381", "conversor simples +7"): (None, "produce un Pergamino de Arma +7"),
    ("100384", "conversor simples +10"): (None, "produce un Pergamino de Arma +10"),
    ("100386", "conversor especial +9"): (None, "produce un Pergamino de Arma +9"),
    ("100387", "conversor especial +10"): (None, "produce un Pergamino de Arma +10"),
    ("310990", "hp máx. +3%"): ("Max HP +3%", "HP máx. +3%"),
    ("310991", "hp máx. +5%"): ("Max HP +5%", "HP máx. +5%"),
    ("310992", "sp máx. +3%"): ("Max SP +3%", "SP máx. +3%"),
    ("310993", "sp máx. +5%"): ("Max SP +5%", "SP máx. +5%"),
    ("4760", "atqm +1%"): ("magic damage +1%", "daño mágico +1%"),
    ("4761", "atqm +2%"): ("magic damage +2%", "daño mágico +2%"),
    ("4806", "atqm +3%"): ("magic damage +3%", "daño mágico +3%"),
    ("25015", "pedra de exp +2% [baixo]"): ("Monster EXP +2%", "EXP de monstruos +2%"),
    ("4900", "hp +5%"): (None, "HP máx. +5%"),
}


def name_key(label):
    label = normalize("NFKC", label).casefold().replace("\u00ad", "")
    label = re.sub(r"(?<=\w)-(?=\w)", " ", label)
    return " ".join(label.replace("(", "[").replace(")", "]").split())


def item_id(href):
    url = urlsplit(href)
    if url.scheme not in {"http", "https"}:
        return None
    if url.hostname in {"www.divine-pride.net", "divine-pride.net"}:
        match = DIVINE_ITEM.fullmatch(url.path)
    elif url.hostname in {"ro.gnjoyamericas.com", "ro.gnjoylatam.com"}:
        match = GRAVITY_ITEM.fullmatch(url.path)
    else:
        return None
    return match[1] if match else None


def preceding_count(anchor):
    # The source often wraps an item link in spans after a separate quantity.
    # Stop at the containing list item or cell, so adjacent rows never leak in.
    child = anchor
    while hasattr(child, "getparent") and (parent := child.getparent()) is not None:
        if parent.tag not in {"span", "i", "em", "b", "strong", "small", "li", "td", "p"}:
            return None
        previous = child.getprevious()
        text = previous.tail if previous is not None else parent.text
        if text and text.strip():
            value = text.strip()
            return int(value) if value.isascii() and value.isdecimal() else None
        if previous is not None or parent.tag in {"li", "td", "p"}:
            return None
        child = parent
    return None


def item_count_separator(page, node, source):
    # Recipe and clan lists put a plural quantity before the link. Keep an uninflected
    # client label readable, including mass nouns such as Sticky Mucus.
    chorus = 243 <= page <= 251
    anchor = node
    while anchor is not None and anchor.tag in {"span", "i", "em", "b", "strong", "small"}:
        anchor = anchor.getparent()
    if anchor is None or anchor.tag != "a" or source.strip() != "".join(anchor.itertext()).strip():
        return ""
    item = item_id(anchor.get("href", ""))
    count = preceding_count(anchor) or 0
    if page == 290 and item == "7221" and count == 1:
        return "× "  # Both client names for Tangled Chains are plural.
    if chorus:
        # The Spanish client names item 11513 in the plural even for one unit.
        return "× " if item == "11513" and count >= 1 else ""
    if not item or item in COUNTED_FORMS or count < 2:
        return ""
    if page in {290, 367, 616, 617, 620, 627, 2127, 2162, 2170, 2195, 2202, 2216, 2292, 2294,
                2318, 2330, 9242, 9973, 9901, 9902, 9903, 9904}:
        return "× "
    cell = next(anchor.iterancestors("td"), None)
    label = cell.getprevious() if cell is not None else None
    if label is not None and label.tag in {"td", "th"} and label.text_content().strip() == "Item":
        return "× "
    return ""


def localized_item_label(node, source, current, locale, client=None, glossary=None):
    """Return the replacement only when the source identifies an item or modifier."""
    anchor = node
    while anchor is not None and anchor.tag in {"span", "i", "em", "b", "strong", "small"}:
        anchor = anchor.getparent()
    if anchor is None or anchor.tag != "a" or not anchor.get("href"):
        return None
    raw = source.strip()
    if not raw or "".join(anchor.itertext()).strip() != raw:
        return None
    item = item_id(anchor.get("href"))
    names = NAMES.get(item, {})
    canonical = names.get(locale)
    if not canonical:
        return None
    slot = SLOT.search(raw)
    if not slot and item in PARENTHESIZED_SLOT_ITEMS:
        slot = re.search(r"\s*\(1\)$", raw)
    suffix = slot[0] if slot else ""
    bare = raw[:slot.start()] if slot else raw
    plural = FORMS.get((item, bare.casefold()), {}).get(locale)
    client_names = client.by_id.get(("item", int(item)), {}) if client else {}
    attested = {name_key(value) for value in (*names.values(), *client_names.values())}
    if glossary:
        row = glossary.entities.get(f"item:{item}", {})
        attested.update(name_key(value[0]) for value in row.get("names", {}).values())
        attested.update(name_key(alias) for values in row.get("clientAliases", {}).values() for alias in values)
        attested.update(name_key(alias) for alias in row.get("ptAliases", []))
    effects = VERIFIED_EFFECTS.get((item, name_key(bare)))
    effect = effects[locale == "es"] if effects else None
    variant = VARIANT_SUFFIXES.get((item, name_key(bare)))
    if variant:
        label = canonical + variant[locale == "es"]
    elif effect:
        label = f"{canonical} ({effect})"
    elif plural:
        count = preceding_count(anchor)
        if count == 1:
            label = canonical
        elif count and count > 1 and plural == canonical:
            label = COUNTED_FORMS.get(item, {}).get(locale, plural)
        else:
            label = plural
    elif name_key(bare) in attested or (item, bare.casefold()) in ABBREVIATIONS | NAME_VARIANTS:
        label = canonical
        if (preceding_count(anchor) or 0) > 1:
            label = COUNTED_FORMS.get(item, {}).get(locale, canonical)
    elif (refine := REFINEMENT.fullmatch(bare)):
        # A leading +N modifies the named equipment. A standalone +N is a stat.
        if name_key(refine[2]) in attested:
            label = f"{refine[1]} {canonical}"
        else:
            # An unverified link can refer to a different item. Restore the
            # original refine grade without assigning the destination's name.
            body = re.sub(r"^(?:\+\d+|" + re.escape(refine[1][1:]) + r")\s+", "", current.strip())
            if suffix and body.endswith(suffix.strip()):
                body = body[:-len(suffix.strip())].rstrip()
            # Spanish descriptions can put the refinement after the equipment.
            label = body if body.endswith(" " + refine[1]) else f"{refine[1]} {body}"
    elif (qty := QUANTITY.fullmatch(bare)):
        amount, noun = qty.groups()
        plural = FORMS.get((item, noun.casefold()), {}).get(locale)
        if item == "6909" and noun.casefold() == "miaumiau":
            plural = {"en": "Nyangvine", "es": "Miaufrutos"}[locale]
        if plural:
            label = amount + " " + (canonical if amount == "1" else plural)
        elif name_key(noun) in attested:
            label = f"{amount} × {canonical}"
        else:
            return None
    else:
        return None
    return source[:len(source) - len(source.lstrip())] + label + suffix + source[len(source.rstrip()):]
