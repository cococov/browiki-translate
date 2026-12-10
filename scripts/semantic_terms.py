"""Source-aligned Ragnarok names, map coordinates and reward amounts."""
import json
import re
from collections import defaultdict
from urllib.parse import urlsplit

from translate_articles import normalize, preserve_space, TERMINOLOGY

DATABASE_LINK = re.compile(r"/database/(item|monster|skill)/([1-9]\d*)(?:/|$)")
SLOT = re.compile(r"\s*(\[[0-4]\])$")
EXP_LINKS = {"/wiki/114", "/wiki/1831"}
EXP_KIND = re.compile(r"^(?:de )?(base(?: e (?:de )?classe)?|classe)\b(.*)$", re.I)
NUMBER = r"\d+(?:\.\d{3})*"
BONUS = re.compile(r"(FOR|AGI|VIT|INT|DES|SOR|POD|SAB|FEI|CRV|CON|STA|CRI|CRIT|C\.Mais|T\.CRIT)\s*([+−-]\d+(?:~\d+)?%?\.?)")


def key(label):
    return normalize(label).casefold()


class ClientNames:
    def __init__(self, manifest):
        self.by_id = {}
        self.skill_sp_costs = {}
        candidates = defaultdict(set)
        for row in json.loads(manifest.read_text())["records"]:
            kind = row["kind"]
            if kind == "skill":
                self.skill_sp_costs[row["id"]] = {level["level"]: level.get("sp") for level in row.get("levels", [])
                                                 if level["level"] <= row.get("maxLevel", 0)}
            if kind not in {"monster", "item", "skill"}:
                continue
            names = {lang: value.strip() for lang, value in row.get("names", {}).items()}
            if not all(names.get(lang) for lang in ("pt", "en", "es")):
                continue
            self.by_id[kind, row["id"]] = names
            candidates[kind, key(names["pt"])].add((names["en"], names["es"]))
        self.unique = {k: dict(zip(("en", "es"), next(iter(v)))) for k, v in candidates.items() if len(v) == 1}

    def linked(self, node, source, locale):
        if node.tag != "a" or len(node):
            return None
        url = urlsplit(node.get("href", ""))
        if url.hostname not in {"divine-pride.net", "www.divine-pride.net"}:
            return None
        match = DATABASE_LINK.fullmatch(url.path.rstrip("/") + "/")
        if not match:
            return None
        kind, id_string = match.groups()
        text = source.strip()
        slot = SLOT.search(text) if kind == "item" else None
        name = text[:slot.start()] if slot else text
        record = self.by_id.get((kind, int(id_string)))
        if record and key(name) in {key(v) for v in record.values()}:
            target = record[locale]
            if kind == "skill":
                page = TERMINOLOGY["skillPages"].get(id_string)
                target = TERMINOLOGY["skillTitles"].get(str(page), {}).get(locale, target)
        elif not record and kind == "monster":
            # Instance versions often lack navigation records. Only reuse an unambiguous
            # client translation of the same species name, never its stats or its ID.
            target = self.unique.get((kind, key(name)), {}).get(locale)
        else:
            return None
        if target and slot:
            target += " " + slot[1]
        return preserve_space(source, target) if target else None


def coordinate(node):
    parent = node.getparent()
    if node.tag != "span" or parent is None or len(parent) != 3:
        return False
    return (all(child.tag == "span" and not len(child) for child in parent)
            and re.fullmatch(r"[a-zA-Z0-9_@-]{1,32}", (parent[0].text or "").strip())
            and all(re.fullmatch(r"\d{1,4}", (child.text or "").strip()) for child in list(parent)[1:]))


def amount(value, locale):
    return value.replace(".", ",") if locale == "en" else value


def experience(node, locale, *, combined_reward=False):
    if node.tag != "a" or node.get("href") not in EXP_LINKS or key(node.text or "") not in {"exp", "experiência"}:
        return None
    tail = node.tail or ""
    match = EXP_KIND.fullmatch(normalize(tail))
    if not match:
        return None
    kind, rest = match.groups()
    kind = kind.lower()
    if kind == "base":
        label = "Base EXP" if locale == "en" else "EXP base"
    elif kind == "classe":
        label = "Job EXP" if locale == "en" else "EXP de clase"
    else:
        label = "Base and Job EXP" if locale == "en" else "EXP base y de clase"
    if rest not in {"", ".", ":"}:
        if count := re.fullmatch(rf"(, | e )({NUMBER})( de classe\.| de)?", rest):
            separator = ", " if count[1] == ", " else (" and " if locale == "en" else " y ")
            suffix = ""
            if count[3] == " de classe.":
                suffix = " Job EXP." if locale == "en" else " de EXP de clase."
            elif count[3] and locale == "es":
                suffix = " de"
            rest = separator + amount(count[2], locale) + suffix
        elif combined_reward and kind == "base" and (reward := re.fullmatch(rf", ({NUMBER}) de classe e (\d+)", rest)):
            unit = " Job EXP and " if locale == "en" else " de EXP de clase y "
            rest = ", " + amount(reward[1], locale) + unit + reward[2]
        elif level := re.fullmatch(r" \((?:Nv\.|Nível) (\d+)\)", rest):
            rest = (" (Lv. " if locale == "en" else " (Nv. ") + level[1] + ")"
        elif installments := re.fullmatch(r" parcelado em (\d+) vezes\.", rest):
            count = installments[1]
            rest = (f" per payout, across {count} payouts." if locale == "en"
                    else f" en cada una de las {count} entregas.")
        else:
            return None
    return preserve_space(node.text, label), rest + tail[len(tail.rstrip()):]


def reward_amount(source, locale):
    text = normalize(source)
    match = re.fullmatch(rf"(Você receberá |Você recebe |Receba )?({NUMBER}) de", text)
    if match:
        prefix = ("You receive " if locale == "en" else "Recibes ") if match[1] else ""
        return preserve_space(source, prefix + amount(match[2], locale) + (" de" if locale == "es" else ""))
    return None


def technical_literal(source):
    text = source.strip()
    return bool(re.fullmatch(r"/[a-z][a-z0-9_]*\+?|\.(?:dll|txt|jpg)|#[A-Fa-f0-9]{6}|(?:[A-F\d]{2} ){2}[A-F\d]{2}", text))


def localized_fragment(source, current, locale):
    text = normalize(source)
    if match := re.fullmatch(r"Dano físico contra (Normais e Chefes|Normais|Chefes) (\+\d+%)\.", text):
        targets = {"Normais": ("normal monsters", "monstruos normales"), "Chefes": ("boss monsters", "jefes"),
                   "Normais e Chefes": ("normal and boss monsters", "monstruos normales y jefes")}
        en, es = targets[match[1]]
        label = "Physical damage against " + en if locale == "en" else "Daño físico contra " + es
        return preserve_space(source, f"{label} {match[2]}.")
    if technical_literal(source):
        return source
    if match := re.fullmatch(r"(\d+)(x|z)", text):
        return preserve_space(source, match[1] + match[2])
    if match := re.fullmatch(r"Nv\.\s*(\d+)([.:])", text, re.I):
        return preserve_space(source, ("Lv. " if locale == "en" else "Nv. ") + match[1] + match[2])
    if match := re.fullmatch(r"(?:máx\.)\s*([+−-]\d+%?\.?)", text, re.I):
        return preserve_space(source, ("max. " if locale == "en" else "máx. ") + match[1])
    if re.search(r"\bzenys?\b", source, re.I):
        current = re.sub(r"\bzenys?\b", "Zeny", current, flags=re.I)
        current = re.sub(r"(\d) by Zeny\b", r"\1 Zeny", current)
    return current
