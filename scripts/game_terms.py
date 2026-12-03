"""Look up LATAM entities by identity and by the Portuguese label at that location."""
import json
import re
import tomllib
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[1] / "data"
DB_PATH = re.compile(r"/database/(item|monster|skill)/([1-9]\d*)(?:/[^?#]*)?")
MAP_PATH = re.compile(r"/database/map/([a-z0-9_@-]+)/?")
WIKI_PATH = re.compile(r"/wiki/([1-9]\d*)")
SKILL_CODE = re.compile(r"[A-Za-z][A-Za-z0-9_]+ \(\d+\)")
SLOT = re.compile(r"(\s*\[[0-4]\])$")


def norm(text):
    return " ".join(text.split()).casefold()


def spaced(original, label):
    return original[:len(original) - len(original.lstrip())] + label + original[len(original.rstrip()):]


class Glossary:
    def __init__(self, directory=DATA):
        self.entities = json.loads((directory / "game-terms.json").read_text())["entities"]
        self.status_redirects = {r["redirectPage"]: key for key, r in self.entities.items() if "redirectPage" in r}
        self.by_page = {r["page"]: key for key, r in self.entities.items() if "page" in r}
        metadata = tomllib.loads((directory / "catalog-language.toml").read_text())
        published = json.loads((directory / "translations.json").read_text())
        revisions = {(e["id"], e["locale"]): e["sourceRevision"] for e in published}
        titles = {p["id"]: p["title"] for p in json.loads((directory / "catalog.json").read_text())["pages"]}
        self.article_titles = {
            int(key): (norm(row["source"]), row["title"])
            for key, row in metadata.items()
            if "title" in row and titles.get(int(key)) == row["source"]
            and all(revisions.get((int(key), lang)) == row["revision"] for lang in ("en", "es"))
        }
        self.status_headings = {(r["section"][0], norm(r["names"]["pt"][0])): r for r in self.entities.values()
                                if "redirectPage" in r}
        self.navigation = defaultdict(list)
        for k, r in self.entities.items():
            if k.startswith("npc:") and "at" in r:
                self.navigation[tuple(r["at"])].append(r)
        rules = json.loads((directory / "game-term-decisions.json").read_text())
        self.forms = {k: {norm(pt): pair for pt, pair in rows.items()} for k, rows in rules["linkedForms"].items()}
        self.fragments = {int(p): {norm(pt): pair for pt, pair in rows.items()} for p, rows in rules["inPage"].items()}

    def title(self, page, locale):
        row = self.entities.get(self.by_page.get(page), {})
        return row.get("display", {}).get(locale) or next(iter(row.get("names", {}).get(locale, [])), None)

    def on_page(self, page, source, locale):
        if row := self.status_headings.get((page, norm(source))):
            return spaced(source, row["names"][locale][0])
        if pair := self.fragments.get(page, {}).get(norm(source)):
            return spaced(source, pair[locale == "es"])
        if (entry := self.article_titles.get(page)) and norm(source) == entry[0]:
            return spaced(source, entry[1][locale == "es"])
        entity = self.by_page.get(page)
        if not entity:
            return None
        row = self.entities[entity]
        if norm(source) == norm(row["wikiTitle"]):
            title = self.title(page, locale)
            return spaced(source, title) if title else None
        return None

    def linked(self, node, source, locale):
        anchor = node if node.tag == "a" else node.getparent()
        if anchor is None or anchor.tag != "a" or norm(anchor.text_content()) != norm(source):
            return None
        url = urlsplit(anchor.get("href", ""))
        if not url.netloc and (page := WIKI_PATH.fullmatch(url.path)):
            if url.fragment:  # A section may refer to another concept on the same page.
                return None
            page_id = int(page[1])
            if (entry := self.article_titles.get(page_id)) and norm(source) == entry[0]:
                return spaced(source, entry[1][locale == "es"])
            entity = self.by_page.get(page_id) or self.status_redirects.get(page_id)
        elif url.hostname in {"www.divine-pride.net", "divine-pride.net"} and not url.fragment:
            if db := DB_PATH.fullmatch(url.path):
                entity = f"{db[1]}:{db[2]}"
            elif map_code := MAP_PATH.fullmatch(url.path):
                entity = "map:" + map_code[1]
            else:
                return None
        else:
            return None
        row = self.entities.get(entity)
        if not row:
            return None
        raw = source.strip()
        if form := self.forms.get(entity, {}).get(norm(raw)):
            return spaced(source, form[locale == "es"])
        slot = SLOT.search(raw) if entity.startswith("item:") else None
        text = raw[:slot.start()] if slot else raw
        allowed = {norm(value[0]) for value in row["names"].values()}
        allowed.update(norm(a) for a in row.get("ptAliases", []))
        allowed.update(norm(a) for a in row.get("clientAliases", {}).get("pt", []))
        if entity.split(":", 1)[0] in {"skill", "map", "instance", "guide", "quest"}:
            allowed.add(norm(row.get("wikiTitle", "")))
        if norm(text) not in allowed or locale not in row["names"]:
            return None
        label = row.get("display", {}).get(locale) or row["names"][locale][0]
        return spaced(source, label + (slot[1] if slot else ""))

    def infobox(self, page, node, source, locale):
        entity = self.by_page.get(page, "")
        if not entity.startswith("skill:") or len(node) or node.tag not in {"b", "small", "td", "th"}:
            return None
        tr = next(node.iterancestors("tr"), None)
        table = next(node.iterancestors("table"), None)
        if tr is None or table is None or table is not next(node.getroottree().getroot().iter("table"), None):
            return None
        row = self.entities[entity]
        if tr in table.xpath("./tbody/tr[position()<=5] | ./tr[position()<=5]"):
            if row.get("sourceCode") == source.strip():
                number = entity.split(":", 1)[1]
                return spaced(source, f"{row['code']} ({number})")
            if SKILL_CODE.fullmatch(source.strip()) or source.strip() == row.get("code"):
                return source
        if node.tag != "small" and not any(a.tag == "small" for a in node.iterancestors()):
            return None
        if tr not in table.xpath("./tbody/tr[position()<=3] | ./tr[position()<=3]"):
            return None
        if " / " not in source:
            native = row["names"]["en"]
            alternatives = row.get("clientAliases", {}).get("en", [])
            if (native[1] in {"client", "tooltip"} and source.strip() == native[0]) or source.strip() in alternatives:
                return source
            witness = row.get("browikiHeader", {}).get("en")
            return source if witness and source.strip() == witness else None
        if source.count(" / ") != 1:
            return None
        names = list(dict.fromkeys(row["names"][l][0] for l in ("en", "es")))
        return spaced(source, " / ".join(names))

    def at_navigation(self, node, attribute, source, locale):
        if attribute not in {"text", "tail"} or not source.strip():
            return None
        after = next(iter(node), None) if attribute == "text" else node.getnext()
        if after is None or after.tag != "span" or len(after) != 3 or any(c.tag != "span" for c in after):
            return None
        map_, x, y = (c.text or "" for c in after)
        if not x.isdecimal() or not y.isdecimal():
            return None
        candidates = self.navigation.get((map_, int(x), int(y)), [])
        result = set()
        statement = re.fullmatch(r"(?:Fale com (?:[ao] )?)?(.+?)[.:]?", source.strip(), re.IGNORECASE)
        if not statement:
            return None
        subject = norm(statement[1])
        for candidate in candidates:
            names = candidate["names"]
            known = [names["pt"][0]] if "pt" in names else []
            known += candidate.get("ptAliases", [])
            if subject not in {norm(label.strip("[]")) for label in known} or locale not in names:
                continue
            name = names[locale][0].strip("[]").removesuffix("#")
            if statement.start(1):
                name = ("Speak to " if locale == "en" else "Habla con ") + name
            result.add(name + (source.strip()[-1] if source.strip()[-1] in ".:" else ""))
        return spaced(source, result.pop()) if len(result) == 1 else None
