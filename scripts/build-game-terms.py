"""Build the wiki's trilingual name index from versioned LATAM inputs and reviewed exceptions."""
import argparse
import hashlib
import html
import json
import re
import tomllib
from collections import defaultdict
from pathlib import Path

from reviewed_database import REVIEWED_DATABASE_LINKS, database_label

DATA = Path(__file__).resolve().parents[1] / "data"
LANGUAGES = ("pt", "es", "en")
DATABASE = re.compile(r'/database/(item|monster|skill)/(\d+)(?:[/#?"<]|$)')
COORD = re.compile(r'<span>([\w@-]+)</span>\s*<span>(\d+)</span>\s*<span>(\d+)</span>')
ANCHOR = re.compile(r'<a\b[^>]*\bhref="(?:https?:)?//(?:www\.)?divine-pride\.net/database/(item|monster|skill)/(\d+)(?:[^"]*)"[^>]*>(.*?)</a>', re.I | re.S)
NAME = re.compile(r"(?:\(Visual\) )?[\wÀ-ÿ][\wÀ-ÿ '\u2019./:+!?()-]{0,68}", re.UNICODE)
COLOR = re.compile(r"\^[0-9A-Fa-f]{6}")


def load(path):
    return json.loads(path.read_bytes())


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def named(raw, evidence="client"):
    return {lang: [raw[lang].strip(), evidence] for lang in LANGUAGES if raw.get(lang, "").strip()}


def build(manifest, navigation, originals, item_dir):
    wiki = load(DATA / "terminology.json")
    catalog = {p["id"]: p for p in load(DATA / "catalog.json")["pages"]}
    known = load(DATA / "latam-names.json")
    decisions = load(DATA / "game-term-decisions.json")
    client = {(r["kind"], r["id"]): r for r in manifest["records"]}
    entities = {}
    seen_in = defaultdict(set)
    header_names = {}
    witnesses = defaultdict(lambda: defaultdict(set))
    points = set()
    linked = defaultdict(set)
    quest_witness = {page: clue for page, clue in decisions["quests"].values()}
    revisions = {}
    for edition in load(DATA / "translations.json"):
        page, revision = edition["id"], edition["sourceRevision"]
        if revisions.setdefault(page, revision) != revision:
            raise ValueError(f"Published editions for {page} reference different Portuguese snapshots")
    linked_maps = set()
    for page, revision in revisions.items():
        original = load(originals / f"{page}.json")
        if original["id"] != page or original["sourceRevision"] != revision:
            raise ValueError(f"Source revision mismatch for {page}")
        if page in quest_witness and quest_witness[page].casefold() not in html.unescape(original["html"]).casefold():
            raise ValueError(f"Quest evidence absent from revision {revision}: {quest_witness[page]}")
        for map_code in re.findall(r'divine-pride\.net/database/map/([a-z0-9_@-]+)/', original["html"]):
            linked_maps.add(map_code)
        for kind, id_ in DATABASE.findall(original["html"]):
            linked[kind].add(int(id_))
            seen_in[kind, int(id_)].add((page, revision))
        # Preserve the source IDs and also index the verified destinations.
        for target in REVIEWED_DATABASE_LINKS.get((page, revision), {}).values():
            kind, number = target.split("/")
            linked[kind].add(int(number))
            seen_in[kind, int(number)].add((page, revision))
        # The Dasik Sweets link in this revision points to 12122. Include the corrected target too.
        if (page, revision) == (9242, 51969):
            linked["item"].add(22551)
            seen_in["item", 22551].add((page, revision))
        if info := decisions["additionalSkills"].get(str(page)):
            header_text = html.unescape(re.sub(r"<[^>]+>", "", original["html"].split("</table>", 1)[0]))
            if info["revision"] != revision or info["sourceCode"] not in header_text or info["sourceHeader"] not in header_text:
                raise ValueError(f"Skill-header witness changed on page {page}, revision {revision}")
        if str(page) in wiki["skillTitles"] or str(page) in decisions["additionalSkills"]:
            table = original["html"].split("</table>", 1)[0]
            for row in table.split("</tr>")[:3]:
                small = re.search(r"<small\b[^>]*>\s*<b\b[^>]*>([^<>]+)</b>\s*</small>", row, re.I)
                if not small:
                    continue
                pair = html.unescape(small[1]).strip().split(" / ")
                if len(pair) == 1 and page == 963 and pair[0] == "Return to Eclage":
                    header_names[page] = {"en": pair[0]}
                    break
                if len(pair) == 2:
                    header_names[page] = {"en": pair[0].strip(), "es": pair[1].strip()}
                    break
        previous = ""
        for kind, id_, label in ANCHOR.findall(original["html"]):
            text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", label)).split())
            if text:
                previous, text = text, database_label((page, revision), text, f"{kind}/{id_}", previous)
                corrected = REVIEWED_DATABASE_LINKS.get((page, revision), {}).get((text, f"{kind}/{id_}"))
                if corrected:
                    kind, id_ = corrected.split("/")
                witnesses[kind, int(id_)][text].add((page, revision))
        points.update((m, int(x), int(y)) for m, x, y in COORD.findall(original["html"]))

    def from_wiki(page):
        return {"page": page, "revision": revisions[page], "wikiTitle": catalog[page]["title"]}

    item_tables = {l: {r["id"]: r for r in load(item_dir / f"{l}.json")} for l in LANGUAGES}
    fallback_items = {l: {i: r["name"] for i, r in table.items() if r.get("name")}
                      for l, table in item_tables.items()}
    item_versions = {l: hashlib.sha256((item_dir / f"{l}.json").read_bytes()).hexdigest() for l in LANGUAGES}
    published_items = load(DATA / "item-names.json")
    for kind, ids in linked.items():
        if kind == "item":
            ids.update(map(int, published_items))
        for id_ in ids:
            record = client.get((kind, id_), {})
            names = named(record.get("names", {}))
            other_version = {}
            if kind == "item":
                for l in LANGUAGES:
                    term = fallback_items[l].get(id_)
                    current = published_items.get(str(id_), {}).get(l)
                    if term and (l not in names or current == term and names[l][0] != term):
                        if l in names:
                            other_version[l] = [names[l][0]]
                        names[l] = [term, "client-items"]
                    elif term and names.get(l, [None])[0] != term:
                        other_version[l] = [term]
            row = {"names": names}
            if kind == "skill" and record.get("code"):
                row["code"] = record["code"]
            if other_version:
                row["clientAliases"] = other_version
            missing = [lang for lang in LANGUAGES if lang not in names]
            if missing:
                row["seenIn"] = sorted(seen_in[kind, id_])
                evidence = witnesses[kind, id_]
                row["witnesses"] = {label: sorted(locations) for label, locations in sorted(evidence.items())}
                candidates = [label for label in evidence if NAME.fullmatch(label)
                              and not label[0].isdigit() and len(label.split()) <= 8
                              and label.casefold() not in {"aqui", "item", "monstro", "link", "imagem"}]
                # Only a single, non-contextual source label can stand in for an unattested name.
                if len(evidence) == len(candidates) == 1:
                    for lang in missing:
                        names[lang] = [candidates[0], "browiki" if lang == "pt" else "provisional"]
                else:
                    row["pending"] = missing
            entities[f"{kind}:{id_}"] = row

    for skill_id, page in wiki["skillPages"].items():
        record = client.get(("skill", int(skill_id)), {})
        client_names = record.get("names", {})
        tooltips = record.get("descriptions", {})
        labels = wiki["skillTitles"][str(page)]
        names = {}
        aliases = {}
        tooltip_aliases = {}
        for locale in LANGUAGES:
            canonical = client_names.get(locale, "").strip()
            tooltip = COLOR.sub("", (tooltips.get(locale) or [""])[0]).strip()
            alternate = re.fullmatch(re.escape(canonical) + r" \(([^()]+)\)", tooltip) if canonical else None
            if alternate and alternate[1].casefold() != canonical.casefold():
                tooltip_aliases[locale] = [[alternate[1], "tooltip"]]
            recorded_heading = decisions.get("skillTooltipHeadings", {}).get(skill_id, {}).get(locale)
            if recorded_heading:
                if recorded_heading != tooltip:
                    raise ValueError(f"Skill tooltip changed for {skill_id}/{locale}: {tooltip!r}")
                tooltip_aliases[locale] = [[tooltip, "tooltip"]]
            term = (canonical or catalog[page]["title"]) if locale == "pt" else labels[locale]
            status = "browiki" if locale == "pt" else "editorial"
            if canonical and term.casefold() == canonical.casefold():
                status = "client"
            elif tooltip and term.casefold() == tooltip.casefold():
                status = "tooltip"
            names[locale] = [term, status]
            if canonical and canonical != term:
                aliases[locale] = [canonical]
        result = entities[f"skill:{skill_id}"] = {**from_wiki(page), "names": names}
        previous = wiki.get("previousSkillTitles", {}).get(str(page))
        if previous:
            result["previousTitles"] = previous
        if tooltip_aliases:
            result["regionalAliases"] = tooltip_aliases
        if page in header_names:
            result["browikiHeader"] = header_names[page]
        if record.get("code"):
            result["code"] = record["code"]
        if aliases:
            result["clientAliases"] = aliases

    for page, info in decisions["additionalSkills"].items():
        page, number = int(page), info["id"]
        record = client["skill", number]
        if record["names"]["pt"] != catalog[page]["title"] or f"skill:{number}" in entities:
            raise ValueError(f"Ambiguous skill identity on page {page}")
        row = {**from_wiki(page), "names": named(record["names"]), "code": record["code"],
               "sourceCode": info["sourceCode"]}
        pair = info["sourceHeader"].split(" / ")
        row["browikiHeader"] = dict(zip(("en", "es"), pair))
        entities[f"skill:{number}"] = row

    for page_id, effect in decisions.get("equipmentEffects", {}).items():
        page = int(page_id)
        if effect["revision"] != revisions[page]:
            raise ValueError(f"Equipment effect revision changed for {page}")
        for item in effect["items"]:
            descriptions = client["item", item]["descriptions"]
            for lang, name in effect["names"].items():
                if f"[{name}]" not in COLOR.sub("", " ".join(descriptions[lang])):
                    raise ValueError(f"Missing equipment effect {name!r} on item {item}/{lang}")
        entities[f"effect:{page}"] = {**from_wiki(page), "names": named(effect["names"]),
                                     "sourceItems": effect["items"]}

    for section, group in known.items():
        for page_id, row in group.items():
            page = int(page_id)
            kind = {"classes": "class", "instances": "instance", "guides": "guide"}[section]
            key = row.get("client") or row.get("tracker") or page_id
            names = named(row, "editorial")
            if section == "classes":
                job_id = navigation["jobs"].get(key)
                job_names = client.get(("job", job_id), {}).get("names", {})
                for lang in LANGUAGES:
                    if job_names.get(lang) == row[lang]:
                        names[lang] = [row[lang], "client"]
            elif section == "instances" and (quest := decisions["instanceQuestNames"].get(page_id)):
                client_names = navigation["quests"][str(quest)]
                if any(client_names[lang] != row[lang] for lang in LANGUAGES):
                    raise ValueError(f"Instance name differs from QuestInfo {quest} on {page}")
                names = named(client_names)
            elif row.get("source"):
                # Existing citations attest the Spanish spelling; other locales require their own source.
                names["es"] = [row["es"], row["source"]]
            if names["pt"][1] == "editorial":
                names["pt"][1] = "browiki"
            entities[f"{kind}:{key}"] = {**from_wiki(page), "names": names}
            if section == "classes" and job_id is not None:
                entities[f"{kind}:{key}"]["gameId"] = job_id

    stat_labels = tomllib.loads((DATA / "stat-terminology.toml").read_text())["labels"]
    base_stats = {"FOR", "AGI", "VIT", "INT", "DES", "SOR"}
    for pt, (en, es) in {**{s: [s, s] for s in base_stats}, **stat_labels}.items():
        source = "gravity-stats" if pt in base_stats else "editorial"
        entities["attribute:" + pt] = {"names": named({"pt": pt, "en": en, "es": es}, source)}

    for label, info in decisions["statTooltips"].items():
        row = entities["attribute:" + label]
        for lang in LANGUAGES:
            witness = info.get("spelling", {}).get(lang, row["names"][lang][0])
            token = re.compile(r"(?<![\w.])" + re.escape(witness) + r"(?![\w.])", re.I)
            for item in info["items"]:
                description = COLOR.sub("", item_tables[lang][item]["description"])
                if not token.search(description):
                    raise ValueError(f"{lang} {label} absent from tooltip {item}")
            if lang == "pt" and witness != row["names"][lang][0]:
                row["ptAliases"] = [row["names"][lang][0]]
            row["names"][lang] = [witness, "client-items"]
        row["tooltipItems"] = info["items"]

    map_ids = {m for m, _, _ in points} | set(decisions["maps"]) | linked_maps
    for code in map_ids:
        if row := navigation["maps"].get(code):
            entities["map:" + code] = {"names": named(row)}
    for code, witness in decisions.get("linkedMapAliases", {}).items():
        page = witness["page"]
        original = load(originals / f"{page}.json")
        label = witness["pt"]
        anchor = re.compile(
            r'<a\b[^>]*\bhref="(?:https?:)?//(?:www\.)?divine-pride\.net/database/map/'
            + re.escape(code) + r'/"[^>]*>(.*?)</a>', re.I | re.S
        )
        source_labels = {" ".join(html.unescape(re.sub(r"<[^>]+>", "", text)).split())
                         for text in anchor.findall(original["html"])}
        if original["sourceRevision"] != witness["revision"] or label not in source_labels:
            raise ValueError(f"Map alias {label!r} no longer identifies {code} on page {page}")
        entities["map:" + code]["ptAliases"] = [label]
    for id_, row in navigation["npcs"].items():
        point = (row["map"], row["x"], row["y"])
        if point in points or id_ in decisions["npcs"] or id_ in decisions["npcNavigationConflicts"]:
            entities[f"npc:{id_}"] = {"at": list(point), "names": named(row["names"])}

    for id_, conflict in decisions["npcNavigationConflicts"].items():
        row = entities["npc:" + id_]
        if (row["at"] != conflict["at"] or row["names"]["pt"][0] != conflict["pt"]
                or row["names"]["es"][0] != conflict["esNavigation"]):
            raise ValueError(f"NPC navigation evidence changed at {id_}")
        row["navigationLabels"] = {"es": row["names"].pop("es")}
        if "quest" in conflict:
            witness = navigation["npcJournalNames"][id_]
            if (witness["name"], witness["quest"], witness["field"]) != (conflict["esActor"], conflict["quest"], conflict["field"]):
                raise ValueError(f"Spanish journal evidence changed at {id_}")
            row["names"]["es"] = [witness["name"], "client-quest-log"]
            row["journal"] = {"quest": witness["quest"], "field": witness["field"]}
        elif "dialogueKey" in conflict:
            witness = navigation["dialogue"][conflict["dialogueKey"]]
            if witness["names"].get("es") != conflict["esActor"] or witness["names"].get("pt") != conflict["pt"]:
                raise ValueError(f"NPC speaker header differs from the reviewed dialogue at {id_}")
            row["names"]["es"] = [conflict["esActor"], "client-dialogue"]
            row.update(dialogueKey=conflict["dialogueKey"], dialogueFile=witness["path"])
        else:
            row["pending"] = ["es"]

    for code, page in decisions["maps"].items():
        row = entities["map:" + code]
        row.update(from_wiki(page))
        row["display"] = {lang: value[0].split(",", 1)[0] for lang, value in row["names"].items()}
        for lang, label in decisions.get("mapShortNames", {}).get(code, {}).items():
            if label.casefold() not in row["names"][lang][0].casefold():
                raise ValueError(f"Map label {label} missing from {code}/{lang}")
            row["display"][lang] = label

    for quest_id, (page, witness) in decisions["quests"].items():
        names = named(navigation["quests"][quest_id])
        if catalog[page]["title"].casefold() not in {names["pt"][0].casefold(), decisions.get("questWikiAliases", {}).get(quest_id, "").casefold()}:
            raise ValueError(f"Quest title differs from the attested bROWiki source on {page}")
        entities[f"quest:{quest_id}"] = {**from_wiki(page), "names": names, "sourceWitness": witness}
    for number, info in decisions["monsterDialogue"].items():
        dialogue = navigation["dialogue"][info["key"]]
        if client["monster", int(number)]["code"] != info["code"] or dialogue["names"]["pt"] != info["pt"]:
            raise ValueError(f"Monster identity changed for {number}")
        row = entities["monster:" + number]
        # A trailing # separates the display name from an empty NPC suffix.
        labels = {lang: value.removesuffix("#") for lang, value in dialogue["names"].items()}
        row.update(names=named(labels, "client-dialogue"), code=info["code"],
                   sourcePage=info["sourcePage"], dialogueKey=info["key"], dialogueFile=dialogue["path"])
        row.pop("pending", None)
        for field in ("ptAliases", "databaseLabels", "section"):
            if field in info:
                row[field] = info[field]
        if "regionalNotice98" in info:
            row["regionalAliases"] = {lang: [[name, "gravity-fenrir"]] for lang, name in info["regionalNotice98"].items()
                                      if name != row["names"][lang][0]}
    for key, page in decisions["clanDialogue"].items():
        dialogue = navigation["dialogue"][key]
        entities["clan:" + key] = {"names": named(dialogue["names"], "client-dialogue"),
                                  "sourcePage": page, "dialogueFile": dialogue["path"]}

    for redirect, config in decisions["statusEffects"].items():
        entry = catalog[int(redirect)]
        names = config["names"]
        source_key = "client-items" if config["kind"] == "item" else "client-skill-description"
        if not entry.get("redirect") or entry.get("fragment") != names["pt"]:
            raise ValueError(f"Status effect redirect changed on {redirect}")
        record = {"names": named(names, source_key), "section": [entry["target"], entry["fragment"]],
                  "redirectPage": int(redirect), "tooltipEntity": f"{config['kind']}:{config['id']}"}
        witnesses = [(config["kind"], config["id"], names)]
        if variant := config.get("skillVariant"):
            witnesses.append(("skill", variant["id"], variant["names"]))
            record["variantSkill"] = variant["id"]
            record["clientAliases"] = {lang: [value] for lang, value in variant["names"].items()
                                       if value != names[lang]}
        for kind, number, labels in witnesses:
            for locale, label in labels.items():
                description = (item_tables[locale][number]["description"] if kind == "item"
                               else " ".join(client[kind, number]["descriptions"][locale]))
                if not re.search(r"(?<!\w)" + re.escape(label) + r"(?!\w)", COLOR.sub("", description), re.I):
                    raise ValueError(f"Missing status effect {label} in {locale}/{kind}:{number}")
        status_id = config["statusId"]
        icon = navigation["statusIcons"][str(status_id)]
        if icon["pt"] != names["pt"]:
            raise ValueError(f"Portuguese status icon {status_id} does not match {redirect}")
        record["code"] = client["status", status_id]["code"]
        record["iconNames"] = named(icon, "client-status-icon")
        for lang, label in icon.items():
            if label != names[lang]:
                aliases = record.setdefault("clientAliases", {}).setdefault(lang, [])
                if label not in aliases:
                    aliases.append(label)
        entities[f"status:{status_id}"] = record

    for status_id, code in decisions["nativeStatusCodes"].items():
        row = client["status", int(status_id)]
        names = navigation["statusIcons"][status_id]
        if row["code"] != code or names != row["names"]:
            raise ValueError(f"Status icon identity changed at {status_id}")
        entities["status:" + status_id] = {"code": code, "names": named(names, "client-status-icon")}


    ui_source = decisions["sources"]["client-interface"]
    ui_source["sha256"] = navigation["hashes"][ui_source["file"]]
    for key, config in decisions["interface"].items():
        messages = navigation["interfaceMessages"]
        record = {"names": named(messages[key], "client-interface"), "sourceFile": ui_source["file"],
                  "section": config["section"], "clientAliases": {}, "aliasKeys": {}}
        for lang, variants in config["variants"].items():
            for alias, message_key in variants.items():
                if alias not in messages[message_key][lang]:
                    raise ValueError(f"Missing UI variant {alias} in {message_key}/{lang}")
                record["clientAliases"].setdefault(lang, []).append(alias)
                record["aliasKeys"].setdefault(lang, {})[alias] = message_key
        entities["ui:" + key] = record

    for key, decision in decisions["entities"].items():
        row = entities.setdefault(key, {})
        if "page" in decision:
            row.update(from_wiki(decision["page"]))
        if key.startswith("instance:") and decision.get("dialogueKey") and "names" not in decision:
            witness = navigation["dialogue"][decision["dialogueKey"]]
            if any(row["names"][lang][0] != witness["names"][lang] for lang in LANGUAGES):
                raise ValueError(f"Instance name and entrance dialogue disagree for {key}")
            row.update(names=named(witness["names"], "client-dialogue"), dialogueFile=witness["path"])
        if key.startswith("class:") and decision.get("dialogueKey"):
            job_id = decision["gameId"]
            if navigation["jobs"].get(key.removeprefix("class:")) != job_id:
                raise ValueError(f"Unexpected client class ID for {key}")
            job = client["job", job_id]
            witness = navigation["dialogue"][decision["dialogueKey"]]
            for lang in LANGUAGES:
                term = decision["names"][lang][0]
                if term != job["names"][lang] or term != witness["names"][lang].strip("!¡ "):
                    raise ValueError(f"Client job name and class dialogue disagree for {key}/{lang}")
            row.update(dialogueFile=witness["path"], sourceFile=job["source"])
        row.update({k: v for k, v in decision.items() if k != "page"})
        if row.get("pending"):
            row["pending"] = [l for l in row["pending"] if l not in row["names"]]
            if not row["pending"]:
                del row["pending"]

    meta = {"clientItems": item_versions, "client": manifest["sourceHash"], "navigation": hashlib.sha256(compact(navigation["hashes"]).encode()).hexdigest(),
            "unreadableNavigationTables": navigation.get("unreadableLocaleFiles", []), "sources": decisions["sources"]}
    return '{\n"provenance":' + compact(meta) + ',\n"entities":{\n' + ",\n".join(
        compact(k) + ":" + compact(row) for k, row in sorted(entities.items())) + "\n}}\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("navigation", type=Path)
    parser.add_argument("originals", type=Path)
    parser.add_argument("item_dir", type=Path)
    parser.add_argument("--output", type=Path, default=DATA / "game-terms.json")
    options = parser.parse_args()
    content = build(load(options.manifest), load(options.navigation), options.originals, options.item_dir)
    options.output.write_text(content)
