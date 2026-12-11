"""Review localized text against the matching Portuguese revision and export changed editions."""
import argparse
import json
import re
import tomllib
from pathlib import Path

from lxml import html

from suggestion_rules import apply_suggestions
from prose_grammar import player_instruction, repair_agreement
from corpus_language import active_skill_type, class_table_label, structured_term
from game_terms import Glossary
from skill_columns import reviewed_skill_columns
from skill_sp_costs import reviewed_cost_cells
from item_label import item_count_separator, localized_item_label
from semantic_terms import BONUS, ClientNames, coordinate, experience, localized_fragment, reward_amount
from audit_translations import protected_attrs
from review_latam_names import edition_fields, read
from translate_articles import update_skill_prerequisite
from reviewed_database import reviewed_icon_change
from translate_articles import align_fatal_menace, LANGUAGES, PROJECT, REVIEWED_COORDINATES, REVIEWED_DESTINATION_PAGES, SKIP_TEXT, TERMINOLOGY, reviewed_article_href, reviewed_database_link, normalize, prepare, preserve_space

INLINE = {"a", "b", "strong", "em", "i", "span", "u", "small", "code", "font", "big"}
PETS = re.compile(r"\bmascot(?:tes?|es?|ts?|s)?\b", re.I)
with (PROJECT / "data/stat-terminology.toml").open("rb") as stream:
    stat_labels = tomllib.load(stream)["labels"]
EN_STATS = {key: en for key, (en, _) in stat_labels.items()
            if key != en and (key.isupper() or key == "C.Mais")}
EN_STATS["T.CRÍT"] = EN_STATS["T.CRIT"]
STAT = re.compile(r"(?<![\w.])(" + "|".join(map(re.escape, EN_STATS)) + r")(?!\w)")


def correct(source, current, locale, phrases):
    label = phrases.get(normalize(source))
    if label:
        return preserve_space(source, label[LANGUAGES.index(locale)])
    if match := BONUS.fullmatch(source.strip()):
        names = stat_labels.get(match[1], (match[1], match[1]))
        return preserve_space(source, names[LANGUAGES.index(locale)] + " " + match[2])
    if match := re.fullmatch(r"Nv\.\s*(\d+)", source.strip(), re.I):
        return preserve_space(source, ("Lv. " if locale == "en" else "Nv. ") + match[1])
    if match := re.fullmatch(r"(Caçar|Derrote) (\d+)", source.strip()):
        return preserve_space(source, ("Defeat " if locale == "en" else "Derrota a ") + match[2])
    if match := re.fullmatch(r":\s*(\d[.,\d]*z)", source.strip()):
        amount = match[1].replace(".", "," if locale == "en" else ".")
        return preserve_space(source, ": " + amount)
    if locale == "es":
        return re.sub(r"autoconstruc+ión", lambda m: "Autoconjuración" if m[0][0].isupper() else "autoconjuración", current, flags=re.I)
    result = PETS.sub(lambda m: ("Pet" if m[0][0].isupper() else "pet") + ("s" if m[0].lower().endswith("s") else ""), current)
    result = re.sub(r"\bself-(?:construction|conjuration)\b", lambda m: "Autocast" if m[0][0].isupper() else "autocast", result, flags=re.I)
    for ending, replacement in (("conjured", "autocast"), ("conjurate", "autocast"), ("conjuring", "autocasting")):
        result = re.sub(r"\bself-" + ending + r"\b", lambda m: replacement.capitalize() if m[0][0].isupper() else replacement,
                        result, flags=re.I)
    return STAT.sub(lambda m: m[0] if m[0] == "FOR" else EN_STATS[m[0]], result)


FORMULA_TERMS = {
    "Nv. de base": ("Base Level", "nivel base"), "Nv. base": ("Base Level", "nivel base"),
    "Nv. de classe": ("Job Level", "nivel de clase"), "Dano base": ("Base damage", "Daño base"),
    "Dano": ("Damage", "Daño"), "Fator": ("Factor", "Factor"),
}
FORMULA_WORD = re.compile(r"(?<!\w)(" + "|".join(map(re.escape, FORMULA_TERMS)) + r")(?!\w)")


def formula_text(source, current, locale):
    # Limit substitutions to arithmetic. Other code spans contain commands, IDs or player input.
    if not re.search(r"[×÷=]", source):
        return current
    target = FORMULA_WORD.sub(lambda m: FORMULA_TERMS[m[0]][LANGUAGES.index(locale)], current)
    return STAT.sub(lambda m: EN_STATS[m[0]], target) if locale == "en" else target


def repair_tail(source, target, node):
    # Translation fragments beside inline markup can lose their leading delimiter.
    match = re.match(r'^([\]\)"][,.:;]?|[,;:.])\s+', source)
    if match and re.match(r"^[^\W_]", target) and not node.text_content().rstrip().endswith(match[1]):
        delimiter = match[1]
        if delimiter.startswith('"'):
            previous = node.getprevious()
            lead = (previous.tail if previous is not None else node.getparent().text) or ""
            # Match a translated opening quote if it survived in the preceding fragment.
            closing = next((close for opening, close in (("«", "»"), ("“", "”"), ('"', '"'), ("”", "”"))
                            if lead.rstrip().endswith(opening)), "")
            delimiter = closing + delimiter[1:]
        first = target.split(maxsplit=1)[0]
        if match[1] != "." and first in {"It", "The", "You", "But", "This", "El", "La", "Se", "Es", "Si", "De"}:
            target = target[:1].lower() + target[1:]
        return delimiter + " " + target
    if source.startswith(" ") and target[:1].isalnum():
        return " " + target
    return target


def skill_description(body):
    # The infobox has paragraphs for requirements. Only the article lead describes what the skill does.
    lead = []
    for el in body.iter("p", "h2"):
        if el.tag == "h2":
            break
        if any(parent.tag in {"table", "li"} for parent in el.iterancestors()):
            continue
        paragraph = normalize(el.text_content())
        if paragraph and any(char.isalpha() for char in paragraph):
            lead.append(paragraph)
    if not lead:
        return None
    result = lead[0]
    for paragraph in lead[1:]:
        if len(result) + len(paragraph) + 1 > 180:
            break
        result += " " + paragraph
    return result if len(result) <= 180 else result[:177].rsplit(" ", 1)[0] + "…"


# The baseline already contains signed editions with provisional iRO coordinates.
# Apply the LATAM correction to those editions without re-reviewing unrelated text.
FANTASY_BOOKS = {
    (12012, 52186): (54, 61),
    (12013, 52156): (59, 61),
    (12014, 52157): (54, 53),
    (12015, 52158): (59, 53),
}
FANTASY_BOOK_LOCATION_NOTES = {
    "en": (
        " The location below comes from iRO and has not been confirmed for LATAM.",
        "These coordinates come from iRO and have not been confirmed for LATAM.",
        "These coordinates are from iRO and have not been verified on the LATAM server.",
    ),
    "es": (
        " Las siguientes coordenadas corresponden a iRO y aún no se han confirmado en LATAM.",
        "Estas coordenadas corresponden a iRO y aún no se han confirmado en LATAM.",
        "Estas coordenadas corresponden a iRO y aún no se han verificado en el servidor LATAM.",
    ),
}


def update_fantasy_book_location(entry, body):
    key = (entry["id"], entry["sourceRevision"])
    old_x, old_y = FANTASY_BOOKS[key]
    _, x, y = REVIEWED_COORDINATES[key]["prt_fild05", "145", "235"]

    def marker(x, y):
        return f"<span><span>prt_elib</span><span>{x}</span><span>{y}</span></span>"

    old_marker, new_marker = marker(old_x, old_y), marker(x, y)
    if body.count(new_marker) == 1 and old_marker not in body:
        return body
    if body.count(old_marker) != 1:
        raise ValueError(f"Unexpected Fantastic Books marker: {key}/{entry['locale']}")
    inline, *footnotes = FANTASY_BOOK_LOCATION_NOTES[entry["locale"]]
    updated = body.replace(old_marker, new_marker).replace(inline, "")
    for note in footnotes:
        confirmed = "Coordinates published by Gravity LATAM." if entry["locale"] == "en" else "Coordenadas publicadas por Gravity LATAM."
        updated = updated.replace(f"<dd>{note}</dd>", f"<dd>{confirmed}</dd>")
    return updated


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--client-manifest", type=Path, help="Names from the ROLA Tools LATAM client asset export")
    args = cli.parse_args()
    client = ClientNames(args.client_manifest) if args.client_manifest else None
    with (PROJECT / "data/article-language.toml").open("rb") as stream:
        phrases = tomllib.load(stream)
    glossary = Glossary()
    with (PROJECT / "data/skill-sp-costs.toml").open("rb") as stream:
        reviewed_sp = tomllib.load(stream)
    with (PROJECT / "data/skill-regional-columns.toml").open("rb") as stream:
        regional_columns = tomllib.load(stream)
    for name in ("skill-prose.toml", "equipment-language.toml", "corpus-language.toml", "clan-language.toml",
                 "priority-quest-language.toml", "instance-priority.toml", "city-language.toml", "context-missions.toml",
                 "context-skills.toml", "context-guides.toml", "context-instructions.toml"):
        file = PROJECT / "data" / name
        if file.exists():
            with file.open("rb") as stream:
                for section, rules in tomllib.load(stream).items():
                    phrases.setdefault(section, {}).update(rules)
    catalog_path = PROJECT / "data/catalog-language.toml"
    catalog = tomllib.loads(catalog_path.read_text()) if catalog_path.exists() else {}
    reviewed_links = read(PROJECT / "data/reviewed-link-labels.json")
    changed = 0
    for entry in read(PROJECT / "data/translations.json"):
        if (entry["id"], entry["sourceRevision"]) in FANTASY_BOOKS and entry.get("htmlFile"):
            body = (PROJECT / "data/article-bodies" / entry["htmlFile"]).read_text()
            updated = update_fantasy_book_location(entry, body)
            if updated != body:
                edition = {k: v for k, v in entry.items() if k != "htmlFile"}
                edition["html"] = updated
                directory = args.output / entry["locale"]
                directory.mkdir(parents=True, exist_ok=True)
                (directory / f"{entry['id']}.json").write_text(json.dumps(edition, ensure_ascii=False) + "\n")
                changed += 1
            continue
        if not entry.get("automatic") or not entry.get("htmlFile"):
            continue
        page, locale = entry["id"], entry["locale"]
        source = read(args.source / f"{page}.json")
        if source["sourceRevision"] != entry["sourceRevision"]:
            raise ValueError(f"Revision mismatch for {page}")
        page_labels = phrases.get(str(page), {})
        if page in {9901, 9902, 9903, 9904}:
            page_labels = phrases.get("clans", {}) | page_labels
        is_skill = str(page) in TERMINOLOGY["skillTitles"] or glossary.by_page.get(page, "").startswith("skill:")
        class_labels = phrases.get("class_equipment", {}) if glossary.by_page.get(page, "").startswith("class:") else {}
        skill_labels = phrases.get("skills", {}) if is_skill else {}
        map_labels = phrases["map_services"] if glossary.by_page.get(page, "").startswith("map:") else {}
        labels = phrases["shared"] | map_labels | skill_labels | page_labels
        original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
        column_cells = reviewed_skill_columns(original, regional_columns.get(str(page), []), source["sourceRevision"], locale)
        cost_cells = {}
        if str(page) in reviewed_sp:
            rule = reviewed_sp[str(page)]
            skill = glossary.entities[f"skill:{rule['skill']}"]
            cost_cells = reviewed_cost_cells(original, rule, source["sourceRevision"], locale,
                                             client.skill_sp_costs if client else None, skill.get("sourceCode"))
        body = (PROJECT / "data/article-bodies" / entry["htmlFile"]).read_text()
        translated = html.fromstring(body)
        before_html = html.tostring(translated, encoding="unicode")
        before = [normalize(n.text_content()) for n in translated.iter("p")]
        dirty = update_skill_prerequisite(translated, page, source["sourceRevision"])
        dirty |= align_fatal_menace(translated, page, source["sourceRevision"])
        for old, new in zip(original.iter(), translated.iter(), strict=True):
            if page in REVIEWED_DESTINATION_PAGES and new.tag == "a" and new.get("href"):
                href = reviewed_article_href(page, old.text_content() if page == 10053 else old.text, new.get("href"), source["sourceRevision"])
                if href != new.get("href"):
                    new.set("href", href)
                    dirty = True
            if (old.tag == new.tag == "img" and new.get("src") != old.get("src")
                    and reviewed_icon_change((page, source["sourceRevision"]), new.get("src"), old.get("src"))):
                new.set("src", old.get("src"))
                dirty = True
            if (page == 9986 and old.tag == new.tag == "img"
                    and old.get("src", "").endswith("/517.png") and new.get("src", "").endswith("/516.png")):
                new.set("src", old.get("src"))
                dirty = True
            if (page == 9242 and old.tag == new.tag == "img"
                    and old.get("src", "").endswith("/22551.png") and new.get("src", "").endswith("/12122.png")):
                new.set("src", old.get("src"))
                dirty = True
            if (page == 9902 and old.tag == new.tag == "img"
                    and old.get("src", "").endswith("/7326.png") and new.get("src", "").endswith("/7317.png")):
                new.set("src", old.get("src"))
                dirty = True
            if ((page, source["sourceRevision"], old.tag) == (96, 49848, "a")
                    and old.get("href") == "http://www.divine-pride.net/database/map/arug_dun01/"
                    and new.get("href") == "http://www.divine-pride.net/database/map/teg_dun02/"):
                new.set("href", old.get("href"))
                new.text = old.text
                dirty = True
            if old.tag == new.tag == "a" and old.get("href") != new.get("href"):
                corrected = reviewed_database_link((page, source["sourceRevision"]), old, new.get("href"))
                if corrected and corrected == old.get("href"):
                    new.set("href", corrected)
                    dirty = True
            if (page, source["sourceRevision"], old.tag) == (2125, 27759, "a") and (
                    new.get("href"), old.get("href")) in {("/wiki/2002", "/wiki/2003"), ("/wiki/2129", "/wiki/2128")}:
                new.set("href", old.get("href"))
                dirty = True
            if old.tag != new.tag or protected_attrs(old) != protected_attrs(new):
                raise ValueError(f"Structure mismatch in {locale}/{page}")
            exp = experience(old, locale, combined_reward=(page, source["sourceRevision"]) == (9012, 41315))
            if (exp and (page, source["sourceRevision"]) == (7237, 34561)
                    and normalize(old.tail or "") == "base e 10"):
                exp = ("Job EXP" if locale == "en" else "EXP de clase", exp[1])
            anchor = old if old.tag == "a" else old.getparent()
            linked_labels = reviewed_links.get(anchor.get("href"), {}) if anchor is not None and anchor.tag == "a" else {}
            if page == 6752 and source["sourceRevision"] == 40378 and old.get("href") == "/wiki/97":
                linked_labels = {**linked_labels, "Clã": ("Guild", "Clan")}
            for attr, src, current in edition_fields(old, new):
                # The baseline can omit a quantity between its icon and the linked item.
                if (attr == "tail" and old.tag == "img" and not current and src
                        and normalize(src) in page_labels and re.fullmatch(r"[0-9.,]+", src.strip())):
                    new.tail = correct(src, "", locale, page_labels)
                    dirty = True
                    continue
                if not src or not current or not src.strip():
                    continue
                has_page_label = normalize(src) in page_labels
                if has_page_label:
                    target = correct(src, current, locale, page_labels)
                elif attr == "text" and old.tag in SKIP_TEXT and normalize(src) not in labels:
                    target = localized_fragment(src, formula_text(src, current, locale), locale) if old.tag == "code" else current
                else:
                    target = localized_fragment(src, correct(src, current, locale, labels), locale)
                if (not has_page_label and attr in ("text", "tail") and old.tag not in SKIP_TEXT
                        and (name := glossary.at_navigation(old, attr, src, locale))):
                    target = name
                elif not has_page_label:
                    target = structured_term(page, old, attr, src, locale) or target
                if attr == "tail" and old.tag in INLINE and normalize(src) not in labels:
                    target = repair_tail(src, target, new)
                if exp and attr in ("text", "tail"):
                    target = exp[0 if attr == "text" else 1]
                elif is_skill and attr == "text" and target.strip() in {"Activates", "Activa"} and (
                        category := active_skill_type(old, src, locale)):
                    target = category
                elif class_labels and (label := class_table_label(old, attr, src, locale, class_labels)):
                    target = label
                elif attr == "text" and coordinate(old):
                    target = src
                elif attr == "text" and old.tag in {"td", "th"} and not len(old) and normalize(src) == "Não":
                    target = preserve_space(src, "No")
                elif attr == "text" and not len(old) and (pair := linked_labels.get(normalize(src))):
                    target = preserve_space(src, pair[LANGUAGES.index(locale)])
                elif attr == "text" and not has_page_label and (name := glossary.infobox(page, old, src, locale)):
                    target = name
                elif attr == "text" and (name := localized_item_label(old, src, current, locale, client, glossary)):
                    target = name
                elif attr == "text" and not has_page_label and (name := glossary.linked(old, src, locale)):
                    target = name
                elif (attr in ("text", "tail") and old.tag not in SKIP_TEXT and normalize(src) not in labels
                      and (name := glossary.on_page(page, src, locale))):
                    target = name
                elif attr == "text" and not has_page_label and client and (name := client.linked(old, src, locale)):
                    target = name
                elif attr in ("text", "tail"):
                    anchor = old.getnext() if attr == "tail" else next(iter(old), None)
                    if anchor is not None and anchor.get("href") in {"/wiki/114", "/wiki/1831", "/wiki/3073", "/wiki/3074"}:
                        target = reward_amount(src, locale) or target
                if ((page, source["sourceRevision"]) == (11047, 51672) and attr == "text"
                        and old.get("href", "").endswith("/item/310736/") and src.strip() == "Encanto"):
                    target = "Nebula of Spell" if locale == "en" else "Nebulosa del Hechizo"
                if ((page, source["sourceRevision"]) == (103, 51787) and src.strip() == "A"
                        and attr in ("text", "tail")):
                    following = old.getnext() if attr == "tail" else next(iter(old), None)
                    if following is not None and following.xpath('.//a[contains(@href, "/item/6635/")]'):
                        target = "The " if locale == "en" else "La "
                if ((page, source["sourceRevision"]) == (10005, 52050) and locale == "es" and old.tag == "li"
                        and attr == "text" and src.strip() == "A" and "Máscara de Pesar" in old.text_content()):
                    target = "La "
                if (page, source["sourceRevision"]) == (63, 43931) and attr == "tail" and old.tag == "b":
                    # Articles in definitions share their spelling with index letters.
                    if (old.text, src.strip()) in {("Éden:", "O"), ("Nv:", "O")}:
                        target = " "
                    elif old.text == "Job:" and src.strip() == "A":
                        target = " A " if locale == "en" else " La "
                if ((page, source["sourceRevision"]) == (11032, 50747) and attr == "text"
                        and old.get("href", "").endswith("/item/310488/") and src.strip() == "Orbe Lupino - INT 2"):
                    target = preserve_space(src, "Wolf Orb - VIT 2" if locale == "en" else "Orbe Lupino - VIT 2")
                if (page, source["sourceRevision"]) == (2161, 44639) and attr == "tail" and src.strip() == ", 2":
                    if old.getnext() is not None and old.getnext().text_content() == "Martelo de Oridecon":
                        target = ", 2 × "
                if (page, source["sourceRevision"]) == (2161, 44639) and locale == "es":
                    if old.tag == "li" and attr == "text" and normalize(src) == "A" and "Mini-fornalha" in old.text_content():
                        target = "El "
                    if attr == "tail" and normalize(src) == "e a" and "Bigorna" in old.getparent().text_content():
                        target = " y el "
                # A and E are also Portuguese words. Keep the formula variables
                # and their definitions intact, including the nested bold labels.
                if (page, source["sourceRevision"]) == (66, 50300):
                    if old.tag == "b" and attr == "text" and src in {"A", "E"}:
                        target = src
                    elif old.tag == "p" and attr == "text" and normalize(src) == "Todo" and len(old) and old[0].text == "item":
                        target = preserve_space(src, "Every" if locale == "en" else "Todo")
                    elif old.tag == "a" and attr == "tail" and normalize(src) == "dado pela":
                        article = "la" if old.getnext() is not None and old.getnext().text == "FOR" else "el"
                        target = preserve_space(src, "from" if locale == "en" else "que aporta " + article)
                    elif old.tag == "th" and attr == "text" and normalize(src) == "Velocidade":
                        target = "Attack " if locale == "en" else "Velocidad "
                    if locale == "en" and re.fullmatch(r"[+]0,\d+%[.]?", src.strip()):
                        target = src.replace(",", ".")
                # Touha's three pledges reuse lines in bRO but differ in the LATAM client.
                if (page, source["sourceRevision"], old.tag, attr) == (2338, 49604, "li", "text"):
                    group = old.getparent()
                    heading = group.getprevious()
                    if heading is not None and heading.tag == "b" and normalize(heading.text or "") in {"Poema 1", "Poema 2", "Poema 3"}:
                        key = f"{normalize(heading.text)} / {group.index(old) + 1}"
                        if key in page_labels:
                            target = preserve_space(src, page_labels[key][LANGUAGES.index(locale)])
                if page == 73 and source["sourceRevision"] == 19413 and old.tag == "code" and src == "Replay":
                    target = src
                if attr == "text" and (separator := item_count_separator(page, old, src)):
                    target = preserve_space(src, separator + target.strip().removeprefix(separator))
                if page == 2341 and attr == "text" and old.tag == "td" and old.getprevious() is None:
                    clue = old.getnext()
                    if clue is not None and (answer := phrases["rune_answers"].get(normalize(clue.text_content()))):
                        target = preserve_space(src, answer)
                container = old.getparent() if attr == "tail" else old
                if container is not None and attr != "alt":
                    code = container if container.tag == "code" else next(container.iterancestors("code"), None)
                    if code is not None and re.fullmatch(r"[a-zA-Z0-9]+_[a-zA-Z0-9_@-]+", code.text_content().strip()):
                        target = src
                if (locale == "es" and attr == "text" and old.tag in {"p", "li", "td"}
                        and not any(a.tag in {"blockquote", "q", "code", "pre"} for a in old.iterancestors())):
                    target = player_instruction(src, target)
                if attr == "text" and old in column_cells:
                    target = preserve_space(src, column_cells[old])
                if attr == "text" and old in cost_cells:
                    target = preserve_space(src, cost_cells[old])
                if current == target:
                    continue
                dirty = True
                if attr == "alt":
                    new.set(attr, target)
                else:
                    setattr(new, attr, target)
        if locale == "es":
            dirty |= repair_agreement(translated)
        title = glossary.title(page, locale) or correct(source["title"], entry["title"], locale, labels)
        description = correct("", entry["description"], locale, {})
        for previous, node in zip(before, translated.iter("p"), strict=True):
            if previous and (previous == entry["description"] or
                             (entry["description"].endswith("…") and previous.startswith(entry["description"][:-1]))):
                paragraph = normalize(node.text_content())
                description = paragraph if len(paragraph) <= 180 else paragraph[:177].rsplit(" ", 1)[0] + "…"
                break
        if is_skill and (lead := skill_description(translated)):
            description = lead
        metadata = catalog.get(str(page), {})
        if metadata.get("revision") == source["sourceRevision"] and metadata.get("source") == source["title"]:
            if "title" in metadata:
                title = metadata["title"][LANGUAGES.index(locale)]
            if "description" in metadata:
                description = metadata["description"][LANGUAGES.index(locale)]
            if metadata.get("regionalOverview"):
                index = LANGUAGES.index(locale)
                wrapper, = translated
                overview = html.Element("p")
                overview.text = metadata["regionalOverview"][index]
                reference = html.Element("p")
                guide = html.Element("a", href=metadata["regionalGuide"])
                guide.text = metadata["regionalGuideLabel"][index]
                reference.append(guide)
                archive = html.Element("details")
                summary_node = html.Element("summary")
                summary_node.text = metadata["archiveLabel"][index]
                archive.append(summary_node)
                wrapper.insert(0, overview)
                wrapper.insert(1, reference)
                for node in list(wrapper)[2:]:
                    archive.append(node)
                wrapper.append(archive)
                dirty = True
        if summary := phrases.get("descriptions", {}).get(str(page)):
            description = summary[LANGUAGES.index(locale)]
        after_html = html.tostring(translated, encoding="unicode") if dirty else before_html
        if after_html != before_html or title != entry["title"] or description != entry["description"]:
            edition = {k: v for k, v in entry.items() if k != "htmlFile"}
            edition.update(title=title, description=description, html=after_html)
            directory = args.output / locale
            directory.mkdir(parents=True, exist_ok=True)
            (directory / f"{page}.json").write_text(json.dumps(edition, ensure_ascii=False) + "\n")
            changed += 1
    print(f"{changed} changed editions")
    apply_suggestions(PROJECT / "data", args.output)


if __name__ == "__main__":
    main()
