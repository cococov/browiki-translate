"""Translate the text of an authorized bROWiki HTML export without changing its structure."""
import argparse
import json
import re
import sqlite3
import time
from copy import deepcopy
from itertools import batched
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import ctranslate2
import sentencepiece
from lxml import etree, html

from reviewed_database import REVIEWED_DATABASE_LINKS, database_label, item_icon
from translation_case import capitalize_title, restore_capitalization

PROJECT = Path(__file__).resolve().parents[1]
SOURCE = "https://browiki.org"
ITEM_ICON = re.compile(r"https?://static\.divine-pride\.net/images/items/item/[1-9]\d*\.png")
LANGUAGES = ("en", "es")
LETTER = re.compile(r"[^\W\d_]", re.UNICODE)
NUMBER = re.compile(r"\d+(?:[\s.,]\d+)*")
MARKUP = ("script", "style", "noscript", "iframe", "form", "object", "svg", "math")
SKIP_TEXT = {"code", "kbd", "pre", "samp"}
CATALOG = json.loads((PROJECT / "data/catalog.json").read_text())
TERMINOLOGY = json.loads((PROJECT / "data/terminology.json").read_text())
ARTICLES = {row["id"]: row for row in CATALOG["pages"] if not row.get("redirect") and row["id"] != CATALOG["home"]}
PAGE_IDS = {row["title"]: (row["id"] if row.get("fragment") else row.get("target", row["id"])) for row in CATALOG["pages"]}
GAME_TERMS = {
    "Aprendiz": ("Novice", "Principiante"),
    "Efeito": ("Effect", "Efecto"),
    "Instância": ("Instance", "Instancia"),
    "Instâncias": ("Instances", "Instancias"),
    "Modo": ("Mode", "Modo"),
    "Requisitos": ("Requirements", "Requisitos"),
    "Notas": ("Notes", "Notas"),
    "Conjuração": ("Cast time", "Casteo"),
    "Pós-conjuração": ("After-cast delay", "Delay global"),
    "Recarga": ("Cooldown", "Recarga"),
}


def normalize(value):
    return re.sub(r"\s+", " ", value).strip()


def literal(value):
    return not LETTER.search(value) or bool(re.fullmatch(r"(?:[a-z]+_\w+|[A-Z]{1,4})(?:\s+\d+)*", value))


def numbers(value):
    return [re.sub(r"[\s.,]", "", token) for token in NUMBER.findall(value)]


def is_infobox(element):
    return (
        "infobox" in element.get("class", "").split()
        or bool(re.search(r"(?:^|;)\s*float\s*:\s*right\b", element.get("style", ""), re.IGNORECASE))
    )


def localize_links(document, mark_infoboxes=False, preserve_presentation=False):
    for element in document.iter():
        if not isinstance(element.tag, str):
            continue
        href = element.get("href")
        src = element.get("src")
        keep = {key: value for key, value in element.attrib.items()
                if key in {"alt", "colspan", "height", "id", "rowspan", "scope", "width"}}
        if preserve_presentation:
            keep.update({key: value for key, value in element.attrib.items()
                         if key in {"class", "style", "bgcolor"}})
        if mark_infoboxes and element.tag == "table" and is_infobox(element):
            keep["class"] = "wiki-infobox"
        element.attrib.clear()
        element.attrib.update(keep)
        if href and not href.startswith("#"):
            absolute = urljoin(SOURCE, href)
            url = urlsplit(absolute)
            if url.netloc == "browiki.org" and url.path.startswith("/wiki/"):
                title = unquote(url.path.removeprefix("/wiki/")).replace("_", " ")
                page_id = PAGE_IDS.get(title)
                if page_id:
                    absolute = f"/wiki/{page_id}" + (f"#{url.fragment}" if url.fragment else "")
            element.set("href", absolute)
        elif href:
            element.set("href", href)
        if src:
            absolute = urljoin(SOURCE, src)
            if element.tag == "img" and ITEM_ICON.fullmatch(absolute):
                element.set("src", "https:" + absolute.split(":", 1)[1])
                element.set("alt", "")
                element.set("width", "24")
                element.set("height", "24")
            elif urlsplit(absolute).netloc == "media.browiki.org":
                element.set("src", absolute.replace("http://", "https://", 1) if absolute.startswith("http://") else absolute)
            elif element.tag == "img":
                element.drop_tree()


NOVICE_REWARD_PAGES = {2324, 2325, *range(4875, 4882)}
FORGING_REVISIONS = {539: 46755, 541: 46757, 542: 46758, 543: 46756, 544: 46759, 545: 46754, 546: 46760}
REVIEWED_DESTINATION_PAGES = FORGING_REVISIONS.keys() | {93, 119, 123, 124, 1998, 2127, 2133, 2247, 2293, 2300, 2326, 3021, 4874, 6358, 7549, 8818, 8934, 9242, 9902, 9983, 9986, 10011, 10050, 10053, 10102, 10506, 10512, 10517, 10957, 11068, 11069, 11070, 11071, 11072, 11073, 11881, 11898} | NOVICE_REWARD_PAGES


def reviewed_article_href(page, label, href, revision=None):
    if (page, revision) == (10957, 52140):
        destinations = {
            "missões diárias de Imril": "Labirinto_de_Oz",
            "missões diárias de Ezekiel": "Onde_Fica_Minha_Casa",
            "missões diárias de Budan": "Abastecimento_de_%C3%81gua",
            "missões diárias de Eruin": "P%C3%A3o_Nosso_de_Cada_Dia",
        }
        if label in destinations:
            return "/wiki/10966#" + destinations[label]
    if (page, revision) == (10050, 52362):
        return {"#Encantamentos": "#Encantamento", "#Equipamentos": "#Equipamentos_de_Apoio"}.get(href, href)
    if (page, revision) == (10011, 49012) and label in {"Mana Coagulada", "Mana Sombria"}:
        item = 6608 if label == "Mana Coagulada" else 6755
        return href.replace("/item/25739/", f"/item/{item}/")
    if (page, revision, label) == (8934, 52353, "Bellare"):
        return href.replace("/monster/20361/", "/monster/20355/")
    if (page, revision, label) == (9983, 43602, "Búfalo Bandido"):
        return href.replace("/monster/3738/", "/monster/3736/")
    if (page, revision, label) == (9986, 47342, "Carne"):
        return href.replace("/item/516/", "/item/517/")
    if (page, revision, label) == (8818, 45122, "Melão Suspeito"):
        return href.replace("/item/23321/", "/item/25320/")
    if (page, revision, label) == (9242, 51969, "(Evento) Docinho Dasik"):
        return href.replace("/item/12122/", "/item/22551/")
    if (page, revision, label) == (10053, 52057, "Armazém Tártaro - 1º andar"):
        return href.replace("/map/ba_2whs02/", "/map/ba_2whs01/")
    if (page, revision, label, href) == (11068, 48923, "Mestres Taekwons", "/wiki/1792"):
        return "/wiki/8556"
    if (page, revision, label, href) == (11069, 48925, "Espiritualistas", "/wiki/1793"):
        return "/wiki/8557"
    if (page, revision, label, href) == (11070, 48929, "Aprendizes", "/wiki/1794"):
        return "/wiki/1795"
    if (page, revision, label, href) == (11071, 48928, "Justiceiros", "/wiki/1790"):
        return "/wiki/6804"
    if label == "Ninjas" and href == "/wiki/1791":
        if (page, revision) == (11072, 52016):
            return "/wiki/1796"
        if (page, revision) == (11073, 49751):
            return "/wiki/1797"
    if (page == 93 and revision == 27814 and label == "Raydric Arqueiro"
            and href == "http://www.divine-pride.net/database/monster/1176/"):
        return "http://www.divine-pride.net/database/monster/1276/"
    if (page, revision, label) == (11881, 52348, "Planície Congelada"):
        return href.replace("/map/jor_back1/", "/map/jor_back2/")
    if ((page, revision) in {(11898, 52345), (11881, 52348)} and label == "Geleira Congelada"
            and href == "http://www.divine-pride.net/database/map/jor_back2/"):
        return "http://www.divine-pride.net/database/map/jor_back3/"
    if (page == 124 and revision == 52166 and label == "Labirinto da Floresta"
            and href == "http://www.divine-pride.net/database/map/com_d02_i/"):
        return "http://www.divine-pride.net/database/map/prt_mz03_i/"
    if (page == 119 and revision == 42666 and label == "Geffenia - 4º andar"
            and href == "http://www.divine-pride.net/database/map/gefenia03/"):
        return "http://www.divine-pride.net/database/map/gefenia04/"
    if (page == 123 and revision == 42647 and label == "Ventos Ancestrais"
            and href == "http://www.divine-pride.net/database/map/gld2_gef/"):
        return "http://www.divine-pride.net/database/map/gld2_pay/"
    if (page == 10517 and revision == 46158 and label == "Flauta de Águia"
            and href == "http://www.divine-pride.net/database/item/6124/"):
        # Hawk Mastery requires the hawk whistle. The source links to the wolf flute.
        return "http://www.divine-pride.net/database/item/1000311/"
    if ((page, revision) in {(10506, 52025), (10512, 52026)} and label == "Dom Infernal"
            and href == "http://www.divine-pride.net/database/item/312014/"):
        # The bow skills name Evil Spell, but the link points to Good Spell.
        return "http://www.divine-pride.net/database/item/312021/"
    if page == 2247 and revision == 47706 and label in {"Relíquia Desconhecida", "Relíquias Desconhecidas"}:
        if href == "http://www.divine-pride.net/database/item/6304/":
            # Unknown Relics (6308) are turned in for Sapha Certifications (6304).
            return "http://www.divine-pride.net/database/item/6308/"
    if page == 2127 and revision == 21469:
        # The warrior's two escort labels are correct; their monster links are swapped.
        for name, wrong, right in (("Leão de Vinhas", 1989, 1991), ("Leão da Montanha", 1991, 1989)):
            if label == name and href == f"http://www.divine-pride.net/database/monster/{wrong}/":
                return f"http://www.divine-pride.net/database/monster/{right}/"
    if (page == 2127 and revision == 21469 and label == "Cavaleiro da Tempestade"
            and href == "http://www.divine-pride.net/database/monster/1252/"):
        # The next row is Hatii (1252). This row names Stormy Knight (1251).
        return "http://www.divine-pride.net/database/monster/1251/"
    if (page in FORGING_REVISIONS and FORGING_REVISIONS[page] == revision
            and label == "Fragmento Estelar" and href == "http://www.divine-pride.net/database/item/100/"):
        # The same forging article identifies Star Crumb (1000) in its materials table.
        return "http://www.divine-pride.net/database/item/1000/"
    if (page == 7549 and label == "Manopla Sombria da Fauna"
            and href == "http://www.divine-pride.net/database/item/24286/"):
        # The Fauna gauntlet grants attack speed with Power of Life. Its Jungle counterpart affects other skills.
        return "http://www.divine-pride.net/database/item/24287/"
    if page == 4874 and revision == 44262:
        # Spino's collection rows reuse the preceding Jellopy link. The archer's Poring uses an item URL.
        if href == "http://www.divine-pride.net/database/item/909/" and label in ("Cenoura", "Felpa"):
            item = 515 if label == "Cenoura" else 914
            return f"http://www.divine-pride.net/database/item/{item}/"
        if label == "Porings" and href == "http://www.divine-pride.net/database/item/1002/":
            return "http://www.divine-pride.net/database/monster/1002/"
    if (page == 4875 and label == "Familiar"
            and href == "http://www.divine-pride.net/database/monster/1175/"):
        # Luna's second hunt is for Familiars (1005). The source links to the first hunt, Tarou.
        return "http://www.divine-pride.net/database/monster/1005/"
    if page == 1998 and href == "http://www.divine-pride.net/database/item/7312/":
        # The reward table identifies both potions. The quest step links both to Jubilee.
        item = {"Poções Vermelhas": 501, "Poção Laranja": 502}.get(label)
        if item:
            return f"http://www.divine-pride.net/database/item/{item}/"
    # The quest lists its Old Purple Box (617) in the reward table but links the same payment to 0000 in the steps.
    if page == 2300 and label == "Velha Caixa Roxa" and href == "http://www.divine-pride.net/database/item/0000/":
        return "http://www.divine-pride.net/database/item/617/"
    # The fairy quest repeats the same reward names in its infobox. The steps
    # link Splendide Coins to Witch Starsand and Slapping Herb to Weapon Polish.
    if page == 2293:
        if label == "Moedas Esplendor" and href == "http://www.divine-pride.net/database/item/1061/":
            return "http://www.divine-pride.net/database/item/6081/"
        if label == "Erva-Mate" and href == "http://www.divine-pride.net/database/item/12514/":
            return "http://www.divine-pride.net/database/item/12814/"
    # The third-round thug is GEFFEN_MAGE_3_2 (2552). The source reuses the
    # pre-tournament thief link (2914, E_GEFFEN_MAGE_3_1) in this one round.
    if page == 6358 and label == "Valentão de Geffen" and href == "http://www.divine-pride.net/database/monster/2914/":
        return "http://www.divine-pride.net/database/monster/2552/"
    # The source links six different species to Dustiness in the Knight exam.
    species = {"Andres": 1095, "Pieres": 1160, "Deniros": 1105, "Argos": 1100,
               "Frilldoras": 1119, "Drainliares": 1111}
    if page == 2326 and href == "http://www.divine-pride.net/database/monster/1114/" and label in species:
        return f"http://www.divine-pride.net/database/monster/{species[label]}/"
    # This headgear recipe also links the two weapons to Jellopy.
    if page == 2133 and href == "http://www.divine-pride.net/database/item/909/":
        if item := {"Machado Orc": 1304, "Espada Orc": 1124}.get(label):
            return f"http://www.divine-pride.net/database/item/{item}/"
    # Lukie's four Freezing Traps are item 1000100. The reward later in the
    # guide genuinely uses Varmeal Tickets, whose URL this label shares.
    if (page == 10102 and label == "Armadilhas Congeladoras"
            and href == "http://www.divine-pride.net/database/item/1000103/"):
        return "http://www.divine-pride.net/database/item/1000100/"
    if page == 9902:
        # Slider's ingredient is Fluorescent Liquid (7326); the weekly target is Teddy Bear (1622).
        if label == "Líquido Fluorescente" and href == "http://www.divine-pride.net/database/item/7317/":
            return "http://www.divine-pride.net/database/item/7326/"
        if label == "Ursinhos" and href == "http://www.divine-pride.net/database/monster/1002/":
            return "http://www.divine-pride.net/database/monster/1622/"
    if page in NOVICE_REWARD_PAGES and href == "http://www.divine-pride.net/database/item/7059/":
        # Four reward labels share the storage ticket's link in the source.
        rewards = {"Poção de Aprendiz": 569, "Asa de Borboleta de Iniciante": 12324, "Vale-Teleporte": 7060}
        if item := rewards.get(label):
            return f"http://www.divine-pride.net/database/item/{item}/"
    if (page == 3021 and label == "Beijo do Inverno"
            and href == "http://www.divine-pride.net/database/skill/664"):
        # NPC_WIDEFREEZE2 (763), as identified in the skill's own infobox.
        return "http://www.divine-pride.net/database/skill/763"
    return href


def clan_ingredient_icon(node):
    # The wiki also reuses the Rusty Screw icon beside one different ingredient.
    if node.tag != "img" or node.get("src") != "https://static.divine-pride.net/images/items/item/7317.png":
        return None
    following = node.getnext()
    if following is not None and following.xpath('descendant-or-self::a[normalize-space()="Líquido Fluorescente"]'):
        return "https://static.divine-pride.net/images/items/item/7326.png"
    return None


# Registered by page and exact Portuguese revision. Both links in the same
# prerequisite row (icon and label) should lead to the skill the client lists.
REVIEWED_PREREQUISITES = {
    (8574, 50595): (8567, 8573, "6/62/Absorver_Esp%C3%ADrito.png", "e/e7/Uni%C3%A3o_Espiritual.png"),
    (8575, 50592): (8567, 8573, "6/62/Absorver_Esp%C3%ADrito.png", "e/e7/Uni%C3%A3o_Espiritual.png"),
    (9812, 46342): (601, 604, "1/18/Bio%C3%A9tica.png", "a/a6/Vaporizar.png"),
}


# The source and localized lists share the icon and URL. Check the skill label
# too before replacing a prerequisite level in either document.
REVIEWED_PREREQUISITE_LEVELS = {
    (9115, 48544): (666, "Oratio.png", {"Oratio"}, 1, 5),
    (11380, 51517): (11382, "Maestria_Celestial.png",
                     {"Maestria Celestial", "Maestría Celestial", "Sky Mastery"}, 3, 5),
}


def update_skill_prerequisite(document, page, revision):
    level_rule = REVIEWED_PREREQUISITE_LEVELS.get((page, revision))
    if level_rule:
        skill_page, icon, labels, old_level, new_level = level_rule
        changed = False
        links = document.xpath(".//li[.//a/img[contains(@src,$icon)]]/a[@href=$href]",
                               icon="/" + icon, href=f"/wiki/{skill_page}")
        for link in links:
            if link.text in labels and (link.tail or "").strip() in {f"Nv. {old_level}", f"Lv. {old_level}"}:
                link.tail = link.tail.replace(f". {old_level}", f". {new_level}")
                changed = True
        return changed
    rule = REVIEWED_PREREQUISITES.get((page, revision))
    if not rule:
        return False
    previous, corrected, old_icon, new_icon = rule
    old_href = f"/wiki/{previous}"
    selector = ".//li[a[@href=$url]][.//a/img[@src=$icon]]//a[@href=$url]"
    anchors = document.xpath(selector, url=old_href, icon="https://media.browiki.org/" + old_icon)
    for anchor in anchors:
        anchor.set("href", f"/wiki/{corrected}")
        for icon in anchor.xpath("./img[@src=$url]", url="https://media.browiki.org/" + old_icon):
            icon.set("src", "https://media.browiki.org/" + new_icon)
    return bool(anchors)


# Coordinates from client Navi_Npc, keyed by the bROWiki page, revision and source marker.
# 17898 is the ruler of Moscovia. 21585 is Rachel's Madogear Manager.
REVIEWED_COORDINATES = {
    (9680, 52176): {
        ("itemmall", "35", "75", "Mister Pesoitemmall3575"): ("itemmall", "16", "78"),
        ("itemmall", "35", "75", "Abraitemmall3575"): ("itemmall", "40", "85"),
        ("itemmall", "19", "74"): ("itemmall", "19", "71"),
        ("rachel", "124", "144"): ("rachel", "128", "144"),
    },
    (9137, 50011): {
        ("einbroch", "240", "178"): ("einbroch", "244", "180"),
        ("lighthalzen", "220", "110"): ("lighthalzen", "220", "113"),
    },
    (2131, 50139): {
        ("prontera", "165", "232"): ("prontera", "172", "230"),
        ("payon_in01", "55", "12"): ("payon_in01", "56", "12"),
        ("xmas", "115", "295"): ("xmas", "117", "295"),
        ("alberta_in", "29", "139"): ("alberta_in", "29", "140"),
    },
    (82, 52082): {
        ("izlude_in", "55", "104"): ("izlude_in", "55", "105"),
    },
    (8933, 44611): {
        ("sp_cor", "255", "284"): ("sp_cor", "255", "285"),
        ("sp_cor", "137", "210"): ("sp_cor", "136", "210"),
        ("sp_cor", "122", "140"): ("sp_cor", "122", "141"),
        ("sp_os", "252", "358"): ("sp_os", "252", "359"),
        ("rgsr_in", "18", "49"): ("rgsr_in", "12", "46"),
        ("rgsr_in", "158", "83"): ("rgsr_in", "161", "85"),
    },
    (9684, 49011): {
        ("glast_01", "143", "288", "Completar a"): ("glast_01", "141", "291"),
    },
    (88, 50739): {
        ("comodo", "170", "346"): ("comodo", "170", "347"),
    },
    (69, 48364): {
        ("izlude", "47", "169"): ("izlude", "47", "170"),
    },
    (11589, 49930): {
        ("dali", "79", "60"): ("dali02", "84", "69"),
        ("geffen_in", "82", "62"): ("geffen_in", "82", "61"),
    },
    (2334, 40857): {
        ("alde_alche", "49", "104"): ("alde_alche", "145", "19"),
        ("alde_alche", "48", "77"): ("alde_alche", "79", "19"),
        ("alde_alche", "89", "64"): ("alde_alche", "13", "15"),
    },
    (11851, 52104): {
        ("aldebaran", "104", "105"): ("aldebaran", "102", "103"),
    },
    (9135, 49010): {
        ("hugel", "67", "66"): ("hugel", "66", "67"),
    },
    (9835, 50010): {
        ("prontera", "134", "304", "A Noviça Roam quer que você encontre 3 crianças nas seguintes localidades:"): ("prontera", "162", "324"),
        ("prontera", "134", "304", "Coloque um pôster nas Paredes de"): ("prontera", "133", "303"),
        ("prontera", "177", "294", "A Noviça Roam quer que você encontre 3 crianças nas seguintes localidades:"): ("prontera", "78", "104"),
        ("prontera", "177", "294", "Coloque um pôster nas Paredes de"): ("prontera", "179", "293"),
        ("prontera", "168", "305", "A Noviça Roam quer que você encontre 3 crianças nas seguintes localidades:"): ("prontera", "170", "183"),
        ("prontera", "168", "305", "Coloque um pôster nas Paredes de"): ("prontera", "168", "304"),
        ("rachel", "174", "199"): ("rachel", "176", "199"),
        ("rachel", "97", "45"): ("rachel", "97", "46"),
        ("rachel", "187", "120"): ("rachel", "187", "119"),
        ("lighthalzen", "205", "310"): ("lighthalzen", "248", "311"),
        ("einbroch", "168", "307"): ("einbroch", "168", "308"),
        ("aldebaran", "117", "168"): ("aldebaran", "117", "167"),
        ("glast_01", "212", "125"): ("glast_01", "212", "126"),
        ("morocc", "52", "294"): ("morocc", "50", "296"),
        ("morocc", "128", "80"): ("morocc", "128", "81"),
        ("in_orcs01", "20", "170"): ("in_orcs01", "20", "172"),
        ("alb2trea", "101", "69"): ("alb2trea", "102", "70"),
        ("iz_ac01", "116", "57"): ("iz_ac01", "117", "57"),
        ("izlude", "128", "147"): ("izlude", "128", "148"),
        ("prt_fild08", "160", "150"): ("prt_fild08", "260", "150"),
    },
    (2304, 41081): {
        ("gef_gld", "197", "242"): ("gef_fild13", "197", "242"),
        ("prt_gld", "125", "148"): ("prt_gld", "125", "149"),
    },
    (9153, 49866): {
        ("lasa_sea", "135", "170"): ("lasa_sea", "135", "70"),
    },
    (7075, 47345): {
        ("ma_fild01", "199", "190"): ("ma_fild01", "200", "190"),
    },
    (6504, 42637): {
        ("verus04", "69", "108"): ("verus04", "69", "106"),
        ("verus04", "75", "114"): ("verus04", "75", "112"),
        ("verus04", "63", "112"): ("verus04", "63", "110"),
        ("verus04", "164", "219"): ("verus04", "161", "222"),
    },
    (6360, 40637): {
        ("payon", "139", "89"): ("payon", "139", "68"),
    },
    (2333, 49105): {
        ("ein_in01", "18", "24"): ("ein_in01", "18", "28"),
    },
    (2175, 44235): {
        ("tha_t01", "136", "83"): ("tha_t01", "135", "83"),
    },
    (11838, 51768): {
        ("ba_in01", "252", "352"): ("ba_in01", "252", "353"),
    },
    (2321, 47932): {
        ("geffen", "173", "72"): ("geffen", "178", "72"),
        ("alberta", "232", "106"): ("alberta", "232", "103"),
    },
    (9134, 42617): {
        ("har_in01", "34", "81", "Capa dos Elementos"): ("har_in01", "24", "69"),
    },
    (150, 51158): {
        ("xmas", "183", "266"): ("xmas", "183", "267"),
        ("xmas", "114", "296"): ("xmas", "117", "295"),
    },
    (2345, 41012): {
        ("tur_dun01", "157", "36"): ("tur_dun01", "156", "36"),
    },
    (9014, 50028): {
        ("prt_fild01", "136", "370"): ("prt_maze01", "97", "26"),  # Navi_Npc 21874
    },
    (7231, 41067): {
        ("prt_cas_q", "13", "185"): ("prt_cas_q", "14", "184"),  # Navi_Npc 23631
        ("prt_pri00", "55", "119"): ("prt_pri00", "57", "119"),  # Navi_Npc 23634
        ("prt_cas_q", "94", "9"): ("prt_cas_q", "95", "9"),  # Navi_Npc 23639
    },
    (7470, 42627): {
        ("izlude", "198", "183"): ("izlude", "195", "213"),  # Navi_Npc 24636
        ("lasagna", "203", "188"): ("lasagna", "206", "188"),  # Navi_Npc 19077
        ("lasagna", "130", "244"): ("lasagna", "131", "245"),  # Navi_Npc 24775
        ("lasagna", "141", "244"): ("lasagna", "140", "245"),  # Navi_Npc 24774
    },
    (10957, 52140): {
        ("oz_dun01", "26", "184"): ("oz_dun01", "27", "184"),
        ("oz_dun02", "150", "275"): ("oz_dun02", "152", "276"),
        ("wolfvill", "103", "235"): ("wolfvill", "104", "234"),
        ("ra_in01", "388", "58"): ("ra_in01", "388", "59"),
        ("oz_dun01", "26", "184", "Encontre uma Caixa"): ("oz_dun01", "68", "284"),
        ("oz_dun02", "150", "275", "Fale com o Velho"): ("oz_dun02", "143", "231"),
        ("wolfvill", "140", "122"): ("wolfvill", "140", "112"),
        ("rachel", "108", "73"): ("rachel", "108", "74"),
        ("wolfvill", "173", "253"): ("wolfvill", "171", "253"),
        ("oz_dun01", "226", "118"): ("oz_dun01", "225", "119"),
    },
    (11881, 52348): {
        ("jor_nest", "257", "26", "Nosso Precioso Alimento"): ("jor_nest", "34", "79"),
        ("icas_in", "28", "119"): ("icas_in", "27", "122"),
        ("jor_ab01", "115", "14"): ("jor_ab01", "116", "10"),
        ("icas_in", "33", "56", "Diversão às Escondidas"): ("icas_in", "33", "53"),
        ("icas_in", "33", "56", "Materiais de Pesquisa"): ("icas_in", "185", "63"),
    },
    (8386, 52361): {
        ("pub_cat", "85", "105"): ("pub_cat", "86", "105"),
        ("einbroch", "168", "160"): ("einbroch", "167", "160"),
        ("einbroch", "163", "152"): ("einbroch", "162", "153"),
        ("einbroch", "255", "109"): ("ein_in01", "38", "21"),
        ("ein_fild09", "255", "282"): ("ein_fild09", "256", "282"),
        ("ein_fild09", "71", "106"): ("ein_fild09", "71", "109"),
    },
    # Fantasy Books 001–004. iRO update 414 lists the reading spots inside the library.
    (12012, 52186): {("prt_fild05", "145", "235"): ("prt_elib", "54", "61")},
    (12013, 52156): {("prt_fild05", "145", "235"): ("prt_elib", "59", "61")},
    (12014, 52157): {("prt_fild05", "145", "235"): ("prt_elib", "54", "53")},
    (12015, 52158): {("prt_fild05", "145", "235"): ("prt_elib", "59", "53")},
    (11901, 52343): {
        ("jor_nest", "34", "79", "Aceite ajudar Alleigand"): ("jor_nest", "74", "100"),
        ("jor_nest", "34", "79", "Entregue 10"): ("jor_nest", "74", "100"),
        ("jor_nest", "257", "26", "Nosso Precioso Alimento"): ("jor_nest", "34", "79"),
        ("jor_nest", "274", "256"): ("jor_nest", "277", "257"),
    },
    (2325, 38865): {
        ("que_ng", "31", "65"): ("que_ng", "30", "65"),
        ("einbroch", "172", "229"): ("einbroch", "173", "229"),
    },
    (2171, 40611): {
        ("lighthalzen", "266", "200"): ("lighthalzen", "267", "200"),
        ("lighthalzen", "340", "225"): ("lighthalzen", "341", "224"),
    },
    (2323, 49957): {
        ("monk_test", "316", "68"): ("monk_test", "316", "69"),
    },
    (90, 27756): {
        ("turbo_room", "107", "117"): ("turbo_room", "106", "117"),
    },
    (2000, 52168): {
        ("izlude", "213", "129"): ("izlude_in", "173", "88"),
        ("comodo", "188", "152"): ("comodo", "187", "153"),
        ("aldebaran", "45", "52"): ("aldebaran", "44", "53"),
        ("morocc", "201", "26"): ("morocc", "201", "30"),
        ("comodo", "234", "87"): ("comodo", "232", "87"),
    },
    (2324, 38861): {
        ("payon", "191", "67"): ("payon", "191", "66"),
        ("que_ng", "179", "31"): ("que_ng", "182", "30"),
    },
    (2227, 47714): {
        ("mid_camp", "61", "125"): ("mid_camp", "62", "125"),
        ("mid_camp", "71", "94"): ("mid_camp", "72", "94"),
    },
    (9906, 42590): {
        ("verus04", "164", "219"): ("verus04", "165", "217"),
        ("verus04", "165", "217"): ("verus04", "163", "219"),
    },
    (139, 42675): {
        ("ecl_in01", "47", "105"): ("ecl_in01", "47", "106"),
    },
    (10104, 47762): {
        ("ba_maison", "237", "47"): ("ba_maison", "239", "47"),
        ("ba_in01", "28", "255"): ("ba_maison", "239", "47"),
    },
    (6528, 47340): {
        ("ver_eju", "113", "39"): ("ver_eju", "114", "40"),
        ("verus04", "170", "148"): ("verus04", "172", "149"),
    },
    (6530, 39901): {("lhz_in01", "76", "207"): ("lhz_in01", "75", "209")},
    (9986, 47342): {
        ("harboro1", "335", "135"): ("harboro1", "334", "135"),
        ("harboro1", "357", "153"): ("harboro1", "357", "152"),
        ("rockrdg1", "264", "90"): ("rockrdg1", "262", "90"),
        ("rockrdg2", "297", "328"): ("rockrdg2", "295", "328"),
    },
    (10312, 49644): {("payon", "100", "177"): ("payon", "106", "176")},
    (11116, 49774): {("aldebaran", "110", "69"): ("aldebaran", "110", "70")},
    (7237, 34561): {
        ("prt_cas_q", "97", "6", "No quarto dos Wigner, fale com Katrin Wigner"): ("prt_cas_q", "96", "7"),
        ("prt_cas_q", "97", "6", "Converse com Jurgen Wigner, no Palácio"): ("prt_cas_q", "95", "9"),
    },
    (10100, 52352): {("pub_cat", "85", "105"): ("pub_cat", "86", "105")},
    (10053, 52057): {
        ("pub_cat", "85", "105"): ("pub_cat", "86", "105"),
        ("ba_in01", "87", "383", "Upsilon"): ("ba_in01", "87", "380"),
        ("ba_in", "30", "264"): ("ba_in01", "30", "264"),
        ("ba_in", "87", "389"): ("ba_in01", "87", "389"),
    },
    # Server and Landscape Painting, LATAM Navi_Npc 27807 and 27812.
    (11115, 49743): {
        ("payon", "195", "119"): ("payon", "197", "119"),
        ("payon_in01", "188", "93"): ("payon_in01", "189", "93"),
    },
    # QuestInfo 16029–16031 and Navi_Npc 23774, 23762 and 23743.
    (8388, 40822): {
        ("rebel_in", "70", "77"): ("rebel_in", "70", "78"),
        ("rebel_in", "91", "66"): ("rebel_in", "91", "67"),
        ("rebel_in", "88", "51"): ("rebel_in", "90", "51"),
    },
    # The quest log distinguishes the main quest (11796, 11810) from the daily (11812–11813).
    (11897, 52344): {
        ("icas_in", "162", "224", "Após o diálogo, volte a falar com Voglinde"): ("icas_in", "164", "228"),
        ("icecastle", "59", "212", "Vá ao quarto de Friederike"): ("icecastle", "59", "213"),
        ("icecastle", "59", "212", "Aceite ajudar Friederike"): ("icas_in", "32", "120"),
        ("icecastle", "59", "212", "Retorne a Friederike"): ("icas_in", "32", "120"),
    },
    # Friedrich S. Heine and Spica Nerius, Navi_Npc 23617 and 23626.
    (7230, 28609): {
        ("prt_cas_q", "19", "84"): ("prt_cas_q", "21", "83"),
        ("prt_cas_q", "18", "135"): ("prt_cas_q", "18", "136"),
    },
    # Kiddo, Uptight Librarian, and Maximilian Lugenburg, Navi_Npc 23343, 23344, 23335.
    (7236, 27867): {
        ("prontera", "270", "69"): ("prontera", "269", "69"),
        ("prt_cas", "343", "68"): ("prt_cas", "343", "67"),
        ("prt_cas_q", "90", "187"): ("prt_cas_q", "90", "186"),
        ("prontera", "267", "69"): ("prontera", "269", "69"),
    },
    # Client mapInfo names floor three of the Abyss Lake dungeon abyss_03.
    (10381, 49672): {("abyss03", "107", "114"): ("abyss_03", "107", "114")},
    # Rune Devices, Ornate Statues and Ornate Decorative Sword, Navi_Npc 16869–16873.
    (10217, 44236): {
        ("tha_t03", "66", "74"): ("tha_t03", "67", "70"),
        ("tha_t04", "199", "195"): ("tha_t04", "195", "195"),
        ("tha_t05", "61", "182"): ("tha_t05", "62", "179"),
        ("tha_t06", "225", "227"): ("tha_t06", "226", "230"),
        ("tha_t06", "202", "182"): ("tha_t06", "204", "181"),
    },
    # The Port Malaya ammunition dealer is Navi_Npc 19263.
    (147, 42655): {("ma_in01", "67", "13"): ("ma_in01", "67", "21")},
    # Reckless Explorer / Exploradora Temeraria, client Navi_Npc 24858.
    (9285, 38629): {("cmd_fild07", "54", "277"): ("cmd_fild07", "58", "278")},
    # Royal Chef, Head Chef, Grilled Griffon, Dyu Rianne, Mark Ishar and Dishwasher.
    (7232, 37393): {
        ("prt_cas", "213", "176"): ("prt_cas", "213", "177"),
        ("prt_cas", "308", "200"): ("prt_cas", "309", "200"),
        ("prt_cas", "361", "124"): ("prt_cas", "358", "124"),
        ("prt_cas", "110", "235"): ("prt_cas", "111", "235"),
        ("prt_cas", "82", "267"): ("prt_cas", "82", "268"),
        ("prt_cas", "302", "204"): ("prt_cas", "302", "205"),
    },
    (8371, 43648): {
        ("pub_cat", "85", "105"): ("pub_cat", "86", "105"),  # Court Magician Nillem (24489)
        ("ein_fild04", "281", "333"): ("ein_fild04", "281", "337"),  # Julian (23965)
    },
    (11114, 49732): {
        ("payon", "215", "202"): ("payon", "213", "202"),  # Signpost (27837)
        ("mjolnir_03", "283", "252"): ("mjolnir_03", "280", "252"),  # Eunha (27840)
        ("veins", "236", "110"): ("veins", "238", "110"),  # Veil (27844)
        ("einbech", "155", "243"): ("einbech", "156", "243"),  # Person in Need (27846)
        ("morroc", "235", "73"): ("morocc", "237", "73"),  # M (27849)
        # Marked sites from the in-game quest journal (17544).
        ("moc_fild12", "230", "227"): ("moc_fild12", "232", "228"),
        ("moc_fild12", "233", "61"): ("moc_fild12", "234", "59"),
        ("moc_fild18", "127", "222"): ("moc_fild18", "125", "222"),
        ("moc_fild18", "312", "191"): ("moc_fild18", "314", "192"),
        ("moc_fild17", "218", "258"): ("moc_fild17", "219", "258"),
    },
    (148, 49187): {("dali02", "46", "96"): ("dali02", "45", "96")},  # Continental Guard (14559)
    (11117, 49750): {("einbech", "236", "78"): ("einbech", "237", "79")},  # Elena, quest journal 16602–16604
    (146, 38924): {
        ("alberta", "246", "50"): ("alberta", "246", "51"),  # Moscovia Ambassador (17957)
        ("moscovia", "209", "182"): ("moscovia", "208", "182"),  # Acorn Dealer (17861)
    },
    (7227, 49047): {("prt_cas_q", "12", "83"): ("prt_cas_q", "21", "83")},  # Friedrich S. Heine (23617)
    (10101, 43690): {("ba_2whs02", "222", "257"): ("ba_2whs02", "239", "124")},  # Legs (24505)
    (8935, 43644): {("sp_cor", "164", "56"): ("sp_cor", "163", "56")},  # Est (24029)
    (10383, 49623): {
        ("prt_church", "114", "122"): ("prt_church", "184", "101"),  # Priest Jergus (27217)
        ("pay_dun00", "16", "30"): ("pay_dun00", "15", "31"),  # Book of Illusion Vol. 1 (27219)
        ("orcsdun01", "93", "169"): ("orcsdun01", "91", "170"),  # Book of Illusion Vol. 2 (27220)
    },
    (11118, 49766): {
        ("payon", "252", "197"): ("payon", "252", "297"),  # Carpentry Shop Employee (27864)
        ("payon", "232", "158"): ("payon", "233", "159"),  # Pile of Food (27884)
    },
    (9148, 41634): {("pay_dun03", "121", "62"): ("pay_dun03", "121", "65")},  # Public Notice, not Garam
    (6534, 39902): {
        ("verus04", "170", "148"): ("verus04", "172", "149"),  # Commander Arquien
        ("lhz_in01", "276", "234"): ("lhz_in01", "277", "234"),  # Rekenber Guard
    },
    (2152, 27827): {("lou_fild01", "225", "348"): ("lou_fild01", "224", "348")},  # Lady (17783)
    (10321, 49147): {
        ("gef_fild08", "54", "101", "Encontre Oscar"): ("gef_fild08", "55", "97"),  # Oscar 27224
        ("gef_fild08", "54", "101", "Nos arredores de"): ("gef_fild08", "58", "101"),  # Letizia 27225
    },
    (7235, 41088): {
        ("prt_q", "153", "323"): ("prt_q", "156", "324"),  # Guard Captain 23422
        ("prt_q", "235", "314"): ("prt_q", "235", "315"),  # Sanctuary Knight 23429
        ("prt_q", "76", "98"): ("prt_q", "77", "98"),  # Young Man 23425
        ("prt_q", "141", "304"): ("prt_q", "140", "304"),  # Soldier 23433
        ("prt_q", "67", "336"): ("prt_q", "68", "336"),  # Soldier 23434
        ("prt_q", "79", "103"): ("prt_q", "79", "102"),  # Soldier 23435
        ("prt_q", "39", "260"): ("prt_q", "38", "261"),  # Erros 23436
        ("prt_q", "231", "309"): ("prt_q", "231", "310"),  # Erros 23437
        ("prt_q", "109", "164", "Fale com a Moça atrás do prédio dos"): ("prt_q", "108", "164"),  # Woman 23438
        ("prt_q", "275", "242"): ("prt_q", "276", "242"),  # Girl 23426
        ("prt_q", "230", "316"): ("prt_q", "229", "317"),  # Girl 23428
        ("prt_q", "55", "346"): ("prt_q", "57", "346"),  # Girl 23431
    },
    (9886, 44312): {("verus03", "166", "258"): ("verus03", "167", "257")},  # Access Controller Damhwa 22849
    (9150, 39153): {("gef_fild10", "78", "340", "Fale com Cláudio"): ("glast_01", "205", "131")},  # Claude 21522, not the Raid Captain
    (11899, 51924): {("jor_ab01", "115", "14"): ("jor_ab01", "116", "10")},  # Alp 28192
    (2209, 40121): {("monk_test", "309", "145"): ("monk_test", "309", "146")},  # Friar Patrick 18625
    (9983, 43602): {
        ("alberta", "240", "104"): ("alberta", "240", "103"),  # Navi_Npc 26573
        ("har_in01", "90", "23"): ("har_in01", "89", "26"),  # Navi_Npc 26590
        ("rockrdg2", "279", "312"): ("rockrdg2", "279", "313"),  # Navi_Npc 26604
        ("rockmi2", "97", "119"): ("rockmi2", "97", "120"),  # Navi_Npc 26603
        ("rockrdg1", "264", "90"): ("rockrdg1", "262", "90"),  # Navi_Npc 26609
        ("rockrdg2", "297", "328"): ("rockrdg2", "295", "328"),  # Navi_Npc 26650
    },
    (2139, 27813): {
        ("gon_in", "18", "90"): ("gon_in", "17", "93"),  # Navi_Npc 17667
        ("gonryun", "100", "238"): ("gonryun", "100", "241"),  # Navi_Npc 17672
        ("prontera", "277", "86"): ("prontera", "275", "86"),  # Navi_Npc 17678
    },
    (64, 52106): {
        ("prt_cas", "181", "10"): ("prt_cas", "177", "31"),  # Navi_Npc 27178
        ("rachel", "181", "116"): ("s_atelier", "118", "59"),  # Navi_Npc 27179
        ("prt_church", "185", "98"): ("prt_church", "186", "98"),  # Navi_Npc 27174
        ("prt_in", "249", "132"): ("prt_in", "249", "133"),  # Navi_Npc 27180
        ("payon", "100", "177"): ("payon", "100", "183"),  # Navi_Npc 27177
        ("lighthalzen", "186", "124"): ("lighthalzen", "183", "123"),  # Navi_Npc 27184
        ("comodo", "142", "165"): ("comodo", "141", "162"),  # Navi_Npc 27183
        ("juno", "112", "208"): ("yuno", "108", "207"),  # Navi_Npc 27176
        ("verus04", "157", "165"): ("verus04", "160", "161"),  # Navi_Npc 27182
        ("ba_maison", "200", "266"): ("ba_maison", "203", "254"),  # Navi_Npc 27175
        ("geffen_in", "118", "29"): ("gef_tower", "121", "26"),  # Navi_Npc 27181
    },
    (2331, 39038): {
        ("xmas_in", "165", "173"): ("xmas_in", "167", "173"),  # Navi_Npc 20156
        ("xmas", "117", "303"): ("xmas", "117", "304"),  # Navi_Npc 20157
        ("xmas_in", "27", "102"): ("xmas_in", "27", "103"),  # Navi_Npc 20159
    },
    (153, 42587): {
        ("cmd_fild07", "375", "164"): ("cmd_fild07", "375", "167"),  # Navi_Npc 24860
    },
    (2245, 39925): {
        ("dic_fild01", "232", "175"): ("dic_fild01", "231", "174"),  # Navi_Npc 14132
        ("dic_in01", "39", "261"): ("dic_in01", "42", "264"),  # Navi_Npc 14114
        ("dic_in01", "138", "226"): ("dic_in01", "138", "225"),  # Navi_Npc 14119
        ("dic_in01", "265", "194"): ("dic_in01", "263", "193"),  # Navi_Npc 14122
    },
    (2351, 44630): {
        ("s_atelier", "26", "67"): ("s_atelier", "26", "68"),  # Navi_Npc 20553
    },
    (8934, 52353): {
        ("pub_cat", "85", "105"): ("pub_cat", "86", "105"),  # Navi_Npc 24489
    },
    (2249, 47347): {
        ("dic_in01", "43", "277"): ("dic_in01", "43", "273"),  # Navi_Npc 14076
        ("dic_in01", "37", "270"): ("dic_in01", "40", "270"),  # Navi_Npc 14078
        ("dic_in01", "54", "271"): ("dic_in01", "51", "270"),  # Navi_Npc 14072
        ("dic_in01", "49", "277"): ("dic_in01", "48", "273"),  # Navi_Npc 14074
        ("dic_in01", "49", "259"): ("dic_in01", "48", "263"),  # Navi_Npc 14068
        ("dic_in01", "54", "266"): ("dic_in01", "51", "266"),  # Navi_Npc 14070
    },
    (2356, 36878): {
        ("yuno_in03", "175", "24"): ("yuno_in03", "176", "24"),  # Navi_Npc 21140
        ("pay_arche", "122", "101"): ("pay_arche", "122", "100"),  # Navi_Npc 20309
        ("moc_ruins", "92", "150"): ("moc_ruins", "91", "150"),  # Navi_Npc 20310
        ("gef_tower", "116", "37"): ("gef_tower", "115", "36"),  # Navi_Npc 21039
        ("prt_in", "81", "98"): ("prt_in", "82", "98"),  # Navi_Npc 21040
        ("dic_fild01", "147", "280"): ("dic_fild01", "146", "281"),  # Navi_Npc 14108
    },
    (9235, 51864): {
        ("pub_cat", "85", "105"): ("pub_cat", "86", "105"),  # Navi_Npc 24489
    },
    (9233, 49692): {
        ("gef_tower", "56", "170"): ("gef_tower", "57", "170"),  # Navi_Npc 24880
    },
    (10054, 48705): {
        ("ba_maison", "70", "145", "Retorne à Gerente Alpha"): ("ba_maison", "74", "150"),
        ("ba_maison", "70", "145", "Cadastre-se como hóspede visitante com a Gerente Alpha"): ("ba_maison", "74", "150"),
        ("ba_maison", "333", "143"): ("ba_maison", "334", "143"),  # Navi_Npc 24440
        ("ba_maison", "246", "206"): ("ba_maison", "245", "206"),  # Navi_Npc 24443
        ("ba_maison", "104", "92"): ("ba_maison", "103", "92"),  # Navi_Npc 24255
        ("ba_maison", "33", "220"): ("ba_maison", "36", "221"),  # Navi_Npc 24477
    },
    (8380, 49084): {
        ("ein_fild04", "281", "333"): ("ein_fild04", "281", "337"),
        ("ein_in01", "274", "243"): ("ein_in01", "269", "285"),
        ("rebel_in", "209", "84"): ("rebel_in", "210", "89"),
        ("lighthalzen", "266", "200"): ("lighthalzen", "267", "200"),  # Navi_Npc 16436
        ("einbroch", "267", "266"): ("einbroch", "270", "267"),  # Navi_Npc 23814
        ("rebel_in", "69", "78"): ("rebel_in", "70", "78"),  # Navi_Npc 23743
    },
    (7640, 39852): {
        ("izlude", "198", "183"): ("izlude", "195", "213"),
        ("lasa_fild01", "53", "321"): ("lasa_fild01", "53", "322"),  # Navi_Npc 24730
        ("lasa_fild01", "55", "325"): ("lasa_fild01", "54", "325"),  # Navi_Npc 24732
        ("lasa_fild01", "104", "344"): ("lasa_fild01", "103", "344"),  # Navi_Npc 24720
        ("lasa_fild01", "132", "373"): ("lasa_fild01", "132", "374"),  # Navi_Npc 24722
        ("lasagna", "168", "126"): ("lasagna", "168", "125"),  # Navi_Npc 24724
        ("lasagna", "208", "189"): ("lasagna", "208", "188"),  # Navi_Npc 24729
        ("lasagna", "173", "161"): ("lasagna", "174", "160"),  # Navi_Npc 24694
        ("lasagna", "232", "198"): ("lasagna", "233", "197"),  # Navi_Npc 24702
        ("lasa_fild02", "341", "250"): ("lasa_fild02", "340", "251"),  # Navi_Npc 24715
        ("lasagna", "205", "326"): ("lasagna", "205", "325"),  # Navi_Npc 24564
        ("lasa_dun_q", "162", "157"): ("lasa_dun_q", "162", "158"),  # Navi_Npc 24609
    },
    (10939, 50140): {
        ("itemmall", "15", "50"): ("itemmall", "14", "50"),  # Navi_Npc 27398
        ("rgsr_in", "114", "180"): ("rgsr_in", "115", "180"),  # Navi_Npc 27413
    },
    (9133, 40473): {
        ("moc_para01", "106", "39"): ("moc_para01", "106", "38"),  # Navi_Npc 19419
    },
    (2619, 44537): {
        ("prt_in", "22", "61"): ("prontera", "244", "169"),  # Navi_Npc 21384
        ("moc_ruins", "154", "86"): ("morocc", "270", "159"),  # Navi_Npc 21385
    },
    (2202, 43891): {("mosk_in", "131", "192"): ("mosk_in", "131", "92")},
    (132, 47468): {("rachel", "106", "13"): ("rachel", "106", "134")},
    # 14208 is the Sapha who opens the Nightmare route.
    (134, 42653): {("dic_dun01", "266", "113"): ("dic_dun01", "284", "102")},
    (135, 32794): {
        ("dic_fild01", "239", "198"): ("dic_fild01", "240", "198"),  # Jalapeno (14062)
        ("dic_fild01", "232", "159"): ("dic_fild01", "228", "159"),  # Jahbong (14059)
        ("dic_fild01", "246", "182", "Mancho"): ("dic_fild01", "251", "183"),  # 14063
        ("dic_fild01", "246", "182", "Brare"): ("dic_fild01", "259", "172"),  # 14064
    },
    # Regional navigation markers for the quest actors Arorong, Knight of Armament, Rensiz and Nid.
    (11853, 52347): {("jor_nest", "65", "259"): ("jor_nest", "66", "260")},
    (10376, 49146): {("prontera", "277", "354"): ("prontera", "276", "355")},
    (124, 52166): {
        ("prt_cas", "166", "255"): ("prt_cas", "165", "255"),  # Commissary (23712)
        ("prt_cas", "180", "276"): ("prt_cas", "180", "275"),  # Logistics Manager (23713)
    },
    (127, 52056): {("pub_cat", "85", "105"): ("pub_cat", "86", "105")},  # Court Magician Nillem (24489)
    (116, 49188): {
        ("alberta", "26", "228"): ("alberta", "26", "229"),  # Kafra Employee (18782)
        ("alberta", "244", "118"): ("alberta", "247", "119"),  # Sailor (15731)
    },
    (118, 42688): {("comodo", "1206", "213"): ("comodo", "106", "213")},  # Tropical Fruit Merchant (18988)
    (7233, 41637): {("prt_pri00", "51", "117"): ("prt_pri00", "51", "116")},  # Ellond Lawrence (23358)
    (7304, 47337): {
        ("prt_cas", "308", "200"): ("prt_cas", "309", "200"),  # Royal Head Chef (23683)
        ("prt_cas", "302", "204"): ("prt_cas", "302", "205"),  # Dishwasher (23700)
        ("prt_cas", "361", "124"): ("prt_cas", "358", "124"),  # Grilled Griffon (23701)
    },
    (8940, 49584): {("sp_rudus", "228", "350"): ("sp_rudus", "227", "351")},  # Suspicious Trace (24200)
    (6531, 27840): {("verus03", "129", "22"): ("verus03", "129", "21")},  # Bard (22813)
    (10378, 49593): {("s_atelier", "123", "59"): ("s_atelier", "122", "59")},  # Vicente (27250)
    (10099, 43684): {
        ("ba_maison", "71", "145"): ("ba_maison", "70", "145"),  # Tamarin (24523)
        ("ba_lib", "157", "18"): ("ba_lib", "157", "19"),  # Library Manager Beta (24552)
    },
    (10108, 43711): {
        ("ba_pw02", "41", "267"): ("ba_pw02", "42", "267"),
        ("ba_maison", "170", "270"): ("ba_maison", "169", "270"),
    },
}


def reviewed_database_link(key, link, href):
    prefix = "http://www.divine-pride.net/database/"
    if not href or not href.startswith(prefix):
        return None
    original = href[len(prefix):].removesuffix("/")
    label = normalize(link.text_content())
    if key == (110, 51783) and label == "+2" and original == "item/4713":
        previous = link.xpath("preceding::a[1]")
        if previous:
            label = database_label(key, label, original, normalize(previous[0].text_content()))
    corrected = REVIEWED_DATABASE_LINKS.get(key, {}).get((label, original))
    return f"{prefix}{corrected}/" if corrected else None


def reviewed_coordinate(page, revision, marker, point):
    corrections = REVIEWED_COORDINATES.get((page, revision), {})
    if not corrections:
        return point
    if (page, revision, point) == (9133, 40473, ("paramk", "87", "101")):
        # The source repeats the cooking shop location for Madoca (Navi_Npc 19434).
        heading = marker.xpath("preceding::h2[1]")
        if heading and normalize(heading[0].text_content()).removesuffix("[editar]") == "Catalisadores":
            return ("paramk", "95", "102")
    row = next(marker.iterancestors("tr"), None)
    if row is not None and len(row):
        label = normalize(row[0].text_content())
        if location := corrections.get((*point, label)):
            return location
    for step in marker.iterancestors("li"):
        lead = normalize(step.text or "")
        if location := corrections.get((*point, lead)):
            return location
    return corrections.get(point, point)


def align_fatal_menace(document, page, revision):
    """Fatal Menace (SC_FATALMENACE) belongs to Shadow Chaser, not Guillotine Cross."""
    if (page, revision) != (11875, 52188):
        return False
    link, = document.xpath('.//a[contains(@href, "/item/311218/")]')
    row = next(link.iterancestors("tr"))
    if len(row) == 4 and row[0].get("rowspan") == "4":
        return False
    previous = row.xpath("preceding-sibling::tr[4]")[0][0]
    following = row.getnext()[0]
    if (previous.get("rowspan"), following.get("rowspan"), len(row)) != ("5", "3", 3):
        raise ValueError("Unexpected class groups around Fatal Menace")
    previous.set("rowspan", "4")
    following.set("rowspan", "4")
    row.insert(0, following)
    return True


def prepare(source, *, mark_infoboxes=False, preserve_presentation=False):
    document = html.fragment_fromstring(source["html"], create_parent="div")
    etree.strip_elements(document, etree.Comment, *MARKUP, with_tail=False)
    chrome = "contains(concat(' ', normalize-space(@class), ' '), ' {} ')"
    excluded = " or ".join(chrome.format(name) for name in ("mw-editsection", "navbox", "toc"))
    for element in document.xpath(f".//*[{excluded}]"):
        element.drop_tree()
    if (source.get("id"), source.get("sourceRevision")) in REVIEWED_COORDINATES:
        for marker in document.xpath('.//span[contains(concat(" ", normalize-space(@class), " "), " navi-copy ")]'):
            point = tuple((child.text or "").strip() for child in marker)
            location = reviewed_coordinate(source["id"], source["sourceRevision"], marker, point)
            if location != point:
                for part, value in zip(marker, location, strict=True):
                    part.text = value
    localize_links(document, mark_infoboxes, preserve_presentation)
    update_skill_prerequisite(document, source.get("id"), source.get("sourceRevision"))
    if (source.get("id"), source.get("sourceRevision")) == (96, 49848):
        for row in document.xpath('.//tr[.//a[.="Mardol"]]'):
            for link in row.xpath('.//a[@href="http://www.divine-pride.net/database/map/teg_dun02/"]'):
                link.set("href", "http://www.divine-pride.net/database/map/arug_dun01/")
                link.text = "arug_dun01"
    database_key = (source.get("id"), source.get("sourceRevision"))
    if database_key in REVIEWED_DATABASE_LINKS:
        for link in document.iter("a"):
            if href := reviewed_database_link(database_key, link, link.get("href")):
                before = item_icon(link.get("href").split("/database/")[-1].rstrip("/"))
                icon = link.getparent().getprevious()
                if before and icon is not None and icon.tag == "img" and icon.get("src") == before:
                    icon.set("src", item_icon(href.split("/database/")[-1].rstrip("/")))
                link.set("href", href)
    if (source.get("id"), source.get("sourceRevision")) == (2125, 27759):
        # Two copied links contradict the seal named in the announcement column.
        for row in document.iter("tr"):
            message = normalize(row.text_content())
            for lead, old, new, title in (
                ("O selo de [Megingjard] foi liberado.", 2002, 2003, "Selo de Megingjard"),
                ("A quest do terceiro selo, [Brisingamen], foi liberada.", 2129, 2128, "Selo de Brisingamen"),
            ):
                if message.startswith(lead):
                    for link in row.xpath(f'.//a[@href="/wiki/{old}"]'):
                        link.set("href", f"/wiki/{new}")
                        link.text = title
    if (source.get("id"), source.get("sourceRevision")) == (11838, 51768):
        # The recipe repeats the label of item 2745 on the link to 2787.
        for link in document.iter("a"):
            if link.get("href", "").endswith("/item/2787/") and link.text == "Broche de Pinguicula":
                link.text = "Broche da Gota d'Água"
    if source.get("id") in REVIEWED_DESTINATION_PAGES:
        for link in document.iter("a"):
            href = link.get("href")
            if href:
                link.set("href", reviewed_article_href(source["id"], link.text_content() if source["id"] == 10053 else link.text, href, source.get("sourceRevision")))
    if (source.get("id"), source.get("sourceRevision")) == (9242, 51969):
        for image in document.iter("img"):
            if image.get("src", "").endswith("/12122.png"):
                image.set("src", image.get("src").replace("/12122.png", "/22551.png"))
    if (source.get("id"), source.get("sourceRevision")) == (9986, 47342):
        for image in document.xpath('.//li[./span/a[text()="Carne"]]/img'):
            image.set("src", image.get("src", "").replace("/516.png", "/517.png"))
    if source.get("id") == 9902:
        for image in document.iter("img"):
            if url := clan_ingredient_icon(image):
                image.set("src", url)
    if (source.get("id"), source.get("sourceRevision")) == (7224, 45518):
        # achievement_list.lub 128039 and 128038 share a label in this revision.
        for row in document.xpath('.//tr[.//a[contains(@href, "/monster/3188/")]]'):
            for cell in row:
                if normalize(cell.text or "") == "Mostre ao Capitão quem manda":
                    cell.text = preserve_space(cell.text, "Mostre ao Capitão Fraco Quem Manda")
    align_fatal_menace(document, source.get("id"), source.get("sourceRevision"))
    return document


def fields(document):
    for node in document.iter():
        if not isinstance(node.tag, str):
            continue
        if node.get("alt"):
            yield node, "alt", node.get("alt")
        if node.tag not in SKIP_TEXT and node.text:
            yield node, "text", node.text
        if node.tail:
            yield node, "tail", node.tail


class Translator:
    def __init__(self, model, locale, cache, threads, device):
        self.locale = locale
        self.prefix = f"__{locale}__"
        self.encoder = sentencepiece.SentencePieceProcessor(model_file=str(model / "sentencepiece.bpe.model"))
        self.engine = ctranslate2.Translator(str(model), device=device, compute_type="int8", inter_threads=threads, intra_threads=2)
        self.db = sqlite3.connect(cache)
        self.db.execute("create table if not exists segments (source text primary key, target text not null)")
        position = LANGUAGES.index(locale)
        self.exact = {key.casefold(): value[position] for key, value in TERMINOLOGY["phrases"].items() if value[position]}
        self.exact.update({key.casefold(): value[position] for key, value in GAME_TERMS.items()})
        self.names = {int(page_id): labels[locale] for page_id, labels in TERMINOLOGY["skillTitles"].items() if labels.get(locale)}
        for page_id, name in self.names.items():
            if page_id in ARTICLES:
                self.exact[ARTICLES[page_id]["title"].casefold()] = name

    def direct(self, inputs):
        if not inputs:
            return []
        tokens = self.encoder.encode(inputs, out_type=str)
        sources = [["__pt__", *words, "</s>"] for words in tokens]
        results = self.engine.translate_batch(
            sources, target_prefix=[[self.prefix]] * len(sources), beam_size=1,
            max_batch_size=2048, batch_type="tokens", max_input_length=400, max_decoding_length=400,
            repetition_penalty=1.05, return_end_token=False,
        )
        return [self.encoder.decode(result.hypotheses[0][1:]).strip() for result in results]

    def lookup(self, texts):
        pending = []
        translated = {}
        for source in set(map(normalize, texts)):
            exact = self.exact.get(source.casefold())
            if exact or literal(source):
                translated[source] = exact or source
            else:
                hit = self.db.execute("select target from segments where source = ?", (source,)).fetchone()
                if hit:
                    translated[source] = hit[0]
                else:
                    pending.append(source)
        pending.sort(key=lambda source: (len(source), source))
        for group in batched(pending, 768):
            candidates = self.direct(list(group))
            repairs = {}
            for source, candidate in zip(group, candidates, strict=True):
                if numbers(source) != numbers(candidate):
                    repairs[source] = list(re.split(r"(\d+(?:[\s.,]\d+)*)", source))
                else:
                    translated[source] = candidate or source
            parts = list(dict.fromkeys(normalize(part) for repair in repairs.values() for part in repair
                                       if LETTER.search(part) and not literal(normalize(part))))
            replacements = dict(zip(parts, self.direct(parts), strict=True))
            for source, repair in repairs.items():
                translated[source] = "".join(preserve_space(part, replacements.get(normalize(part), normalize(part))) for part in repair)
            self.db.executemany("insert or replace into segments values (?, ?)", ((source, translated[source]) for source in group))
            self.db.commit()
        return translated


def preserve_space(source, replacement):
    if not source.strip():
        return source
    return source[:len(source) - len(source.lstrip())] + replacement + source[len(source.rstrip()):]


def save_editions(engine, batch, output):
    grouped = [(source, prepare(source)) for source in batch]
    useful = [source["title"] for source in batch]
    nodes = [list(fields(document)) for _, document in grouped]
    for selection in nodes:
        useful.extend(value for _, _, value in selection)
    translated = engine.lookup(useful)
    for (source, document), selection in zip(grouped, nodes, strict=True):
        original = deepcopy(document)
        for element, attribute, value in selection:
            result = preserve_space(value, translated[normalize(value)])
            if attribute == "alt":
                element.set(attribute, result)
            else:
                setattr(element, attribute, result)
        restore_capitalization(original, document, engine.locale)
        title = engine.names.get(source["id"]) or capitalize_title(source["title"], translated[normalize(source["title"])])
        paragraphs = [normalize(p.text_content()) for p in document.xpath(".//p")]
        description = next((p for p in paragraphs if len(p) >= 45), "")
        if len(description) > 180:
            description = description[:177].rsplit(" ", 1)[0] + "…"
        edition = {
            "id": source["id"], "locale": engine.locale, "sourceRevision": source["sourceRevision"],
            "title": title, "description": description, "html": html.tostring(document, encoding="unicode"),
            "automatic": True,
        }
        target = output / f'{source["id"]}.json'
        temporary = target.with_suffix(".tmp")
        temporary.write_text(json.dumps(edition, ensure_ascii=False) + "\n")
        temporary.replace(target)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("destination", type=Path)
    cli.add_argument("model", type=Path)
    cli.add_argument("locale", choices=LANGUAGES)
    cli.add_argument("--ids", type=int, nargs="+")
    cli.add_argument("--watch", action="store_true")
    cli.add_argument("--threads", type=int, default=4)
    cli.add_argument("--device", choices=("cpu", "mps"), default="cpu")
    args = cli.parse_args()

    output = args.destination / args.locale
    output.mkdir(parents=True, exist_ok=True)
    engine = Translator(args.model, args.locale, output / "segments.sqlite", args.threads, args.device)
    ids = sorted(args.ids or ARTICLES)
    remaining = set(ids)
    while remaining:
        batch = []
        for page_id in ids:
            if page_id not in remaining:
                continue
            path = args.source / f"{page_id}.json"
            if not path.is_file():
                continue
            source = json.loads(path.read_text())
            published = output / f"{page_id}.json"
            if published.is_file() and json.loads(published.read_text())["sourceRevision"] == source["sourceRevision"]:
                remaining.remove(page_id)
                continue
            batch.append(source)
            if len(batch) >= 8:
                break
        if batch:
            save_editions(engine, batch, output)
            remaining.difference_update(source["id"] for source in batch)
            print(f"{args.locale}: {len(ids) - len(remaining)}/{len(ids)}", flush=True)
        elif not args.watch or not remaining:
            break
        else:
            time.sleep(4)


if __name__ == "__main__":
    main()
