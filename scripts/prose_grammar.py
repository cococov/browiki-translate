"""Fix agreement across inline links and player instructions whose Portuguese verb is explicit."""
import re
from bisect import bisect_right
from itertools import accumulate

# Preserve the noun exactly as displayed in the game. The article can belong to
# an adjacent text node when the equipment name or mechanic is a link.
DETERMINERS = {
    "la": {
        "el": "arma alma tiempo grupo área polvo aura arte árbol chocolate agua salón ave",
        "las": "pilas",
        "los": "peces",
    },
    "el": {
        "la": "pesadilla arena gema tarjeta invitación campana",
        "las": "cartas aves",
        "los": "espíritus bonos estados",
    },
    "los": {
        "el": "tamaño cazador grupo punto alcohol",
        "las": "sillas estufas pesadillas almas comidas",
    },
    "las": {"la": "raza resonancia", "los": "mensajes consejos"},
    "un": {"una": "muerte rama canción"},
    "una": {"un": "cuchillo espejismo"},
    "del": {"de la": "aeronave carreta", "de las": "sales"},
    "su": {"sus": "atributos"},
}
AGREEMENT = {(article, noun): replacement for article, items in DETERMINERS.items()
             for replacement, nouns in items.items() for noun in nouns.split()}
ARTICLE = re.compile(r"\b(?:(?P<prep>de|a) )?(?P<article>" + "|".join(DETERMINERS) +
                     r")(?P<space>\s+)(?P<noun>" + "|".join(sorted({n for _, n in AGREEMENT}, key=len, reverse=True)) +
                     r")\b", re.I)
BLOCKS = {"div", "p", "li", "dt", "dd", "td", "th", "tr", "dl", "ul", "ol", "table", "section",
          "figcaption", "caption", "br", "h1", "h2", "h3", "h4", "h5", "h6"}
LITERAL = {"pre", "code", "samp", "kbd", "textarea", "option", "blockquote", "q"}
INSTRUCTIONS = {
    "fale": ("hable", "habla"), "converse": ("hable|converse", "habla"), "retorne": ("regrese|vuelva|retorne", "vuelve"),
    "volte": ("regrese|vuelva", "vuelve"), "clique": ("haga clic|clique", "haz clic"), "selecione": ("seleccione|elija", "elige"),
    "escolha": ("elija|seleccione", "elige"), "vá": ("vaya|diríjase", "ve"), "dirija-se": ("diríjase|vaya", "dirígete"),
    "siga": ("siga", "sigue"), "entregue": ("entregue", "entrega"), "aguarde": ("espere", "espera"),
    "espere": ("espere", "espera"), "entre": ("entre", "entra"), "procure": ("busque", "busca"),
    "use": ("use|utilice", "usa"), "utilize": ("use|utilice", "usa"), "encontre": ("encuentre", "encuentra"),
    "derrote": ("derrote", "derrota"), "elimine": ("elimine", "elimina"), "reúna": ("reúna", "reúne"),
    "leve": ("lleve", "lleva"), "repita": ("repita", "repite"), "visite": ("visite", "visita"),
    "digite": ("escriba|introduzca", "escribe"), "verifique": ("compruebe|verifique", "comprueba"),
    "leia": ("lea", "lee"), "escreva": ("escriba", "escribe"), "compre": ("compre", "compra"),
}
DIRECTIVE = re.compile(r"^\s*(?:\d+\.\s*)?(" + "|".join(INSTRUCTIONS) + r")\b", re.I)


def match_case(before, after):
    return after[:1].upper() + after[1:] if before[:1].isupper() else after


def player_instruction(pt, es):
    source = DIRECTIVE.match(pt)
    if not source:
        return es
    candidates, replacement = INSTRUCTIONS[source[1].lower()]
    return re.sub(r"^(\s*(?:\d+\.\s*)?)(" + candidates + r")\b",
                  lambda m: m[1] + match_case(m[2], replacement), es, count=1, flags=re.I)


def correct_article(group):
    if not group:
        return False
    parts = [getattr(node, field) for node, field, _ in group]
    line = "".join(parts)
    ends = list(accumulate(map(len, parts)))
    changed = False
    for match in reversed(list(ARTICLE.finditer(line))):
        target = AGREEMENT.get((match["article"].lower(), match["noun"].lower()))
        if not target:
            continue
        start, end = match.span("article")
        if match["prep"] and target == "el":
            start = match.start("prep")
            target = {"a": "al", "de": "del"}[match["prep"].lower()]
        first, last = bisect_right(ends, start), bisect_right(ends, end - 1)
        if any(not editable for _, _, editable in group[first:last + 1]):
            continue
        target = match_case(line[start:end], target)
        for index in range(first, last + 1):
            offset = ends[index - 1] if index else 0
            left = max(0, start - offset)
            right = min(len(parts[index]), end - offset)
            parts[index] = parts[index][:left] + (target if index == first else "") + parts[index][right:]
        changed = True
    if changed:
        for (node, field, _), value in zip(group, parts):
            setattr(node, field, value)
    return changed


def repair_agreement(root):
    group = []
    changed = False

    def flush():
        nonlocal changed
        changed |= correct_article(group)
        group.clear()

    def walk(node, can_edit):
        if node.tag in LITERAL:
            flush()
            return
        if node.tag in BLOCKS:
            flush()
        can_edit = can_edit and node.tag != "a"
        if node.text:
            group.append((node, "text", can_edit))
        for child in node:
            walk(child, can_edit)
            if child.tail:
                group.append((child, "tail", can_edit))
        if node.tag in BLOCKS:
            flush()

    walk(root, True)
    flush()
    return changed
