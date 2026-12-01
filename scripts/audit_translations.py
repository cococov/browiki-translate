"""Check both editions against the source HTML and keep original values when a draft changes numbers."""
import argparse
import json
import re
from pathlib import Path

from lxml import html

from translation_case import restore_capitalization

from translate_articles import ARTICLES, GAME_TERMS, LANGUAGES, normalize, numbers, prepare, preserve_space

CORRECTIONS = {
    "Aprendizes": ("Novices", "Principiantes"),
    "Ragnarök Online": ("Ragnarök Online", "Ragnarök Online"),
    "Nível de base": ("Base Level", "Nivel base"),
    "Níveis de classe": ("Job Levels", "Niveles de clase"),
    "Basta falar com o": ("Talk to the", "Habla con el"),
    "de entrada e aguardar em uma fila.": ("at the entrance and wait in the queue.", "de entrada y espera en la fila."),
    "Assim que a instância abrir, fale com o": ("Once the instance opens, talk to the", "Cuando se abra la instancia, habla con el"),
    "novamente para entrar.": ("again to enter.", "de nuevo para entrar."),
    "Instâncias são mapas exclusivos para seu": ("Instances are maps reserved for your", "Las instancias son mapas reservados para tu"),
    "Elas precisam ser completadas dentro de um tempo.": ("They must be completed within a time limit.", "Debes completarlas dentro de un límite de tiempo."),
    "Essa janela divide-se em algumas abas laterais, que vão aumentando conforme seu personagem muda de": (
        "This window has tabs. More tabs become available as your character changes",
        "Esta ventana tiene pestañas. Se habilitan más cuando tu personaje cambia de",
    ),
    "Libera os controles básicos de interface.": ("Unlocks the basic interface controls.", "Desbloquea los controles básicos de la interfaz."),
    "grupo": ("party", "grupo"),
    "Nv.": ("Lv.", "Nv."),
    "ATQ": ("ATK", "ATQ"),
}
TERMS = {key.casefold(): value for key, value in (GAME_TERMS | CORRECTIONS).items()}

RANGE_BOUND = r"(\d+(?:[.,]\d+)*)"
SOURCE_RANGE = re.compile(rf"{RANGE_BOUND}\s*(a|até|[-–—~])\s*{RANGE_BOUND}", re.IGNORECASE)
LOCALIZED_RANGE = re.compile(
    rf"(?:(?:from|de|entre)\s+)?{RANGE_BOUND}\s*(a|até|to|through|hasta|and|e|y|[-–—~])\s*{RANGE_BOUND}",
    re.IGNORECASE,
)


def table_range(original, localized):
    source = SOURCE_RANGE.fullmatch(normalize(original))
    current = LOCALIZED_RANGE.fullmatch(normalize(localized))
    if not source or not current or (source[1], source[3]) != (current[1], current[3]):
        return localized
    if source[2] == "~":
        return localized if current[2] == "~" else preserve_space(localized, f"{current[1]} ~ {current[3]}")
    return preserve_space(localized, f"{current[1]}-{current[3]}")


def protected_attrs(element):
    return {key: value for key, value in element.attrib.items() if key != "alt"}


def inspect(source, edition, locale):
    original = html.fromstring(html.tostring(prepare(source), encoding="unicode"))
    result = html.fromstring(edition["html"])
    locale_index = LANGUAGES.index(locale)
    replacements = 0
    changed = False
    for old, new in zip(original.iter(), result.iter(), strict=True):
        if old.tag != new.tag or protected_attrs(old) != protected_attrs(new):
            raise ValueError("Translation changed the HTML structure or a link")
        for attribute, old_value, new_value in (
            ("text", old.text, new.text),
            ("tail", old.tail, new.tail),
            ("alt", old.get("alt"), new.get("alt")),
        ):
            if not old_value:
                continue
            target = new_value or ""
            term = TERMS.get(normalize(old_value).casefold())
            if term:
                target = preserve_space(old_value, term[locale_index])
            if numbers(old_value) != numbers(target):
                target = old_value
                replacements += 1
            if attribute == "text" and old.tag in {"th", "td"} and not len(old) and not len(new):
                target = table_range(old_value, target)
            if target == new_value:
                continue
            if attribute == "alt":
                new.set(attribute, target)
            else:
                setattr(new, attribute, target)
            changed = True
    case_changes = restore_capitalization(original, result, locale)
    changed = changed or bool(case_changes)
    if changed:
        edition["html"] = html.tostring(result, encoding="unicode")
        paragraphs = [normalize(p.text_content()) for p in result.xpath(".//p")]
        description = next((p for p in paragraphs if len(p) >= 45), "")
        edition["description"] = description if len(description) <= 180 else description[:177].rsplit(" ", 1)[0] + "…"
    return changed, replacements


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("editions", type=Path)
    cli.add_argument("--ids", type=int, nargs="+")
    args = cli.parse_args()
    ids = sorted(args.ids or ARTICLES)
    for locale in LANGUAGES:
        replacements = 0
        for page_id in ids:
            source = json.loads((args.source / f"{page_id}.json").read_text())
            path = args.editions / locale / f"{page_id}.json"
            edition = json.loads(path.read_text())
            if (edition["id"], edition["locale"], edition["sourceRevision"]) != (page_id, locale, source["sourceRevision"]):
                raise ValueError(f"Incorrect page or revision in {path}")
            try:
                changed, restored = inspect(source, edition, locale)
            except ValueError as exc:
                raise ValueError(f"{path}: {exc}") from exc
            replacements += restored
            if changed:
                temporary = path.with_suffix(".audit.tmp")
                temporary.write_text(json.dumps(edition, ensure_ascii=False) + "\n")
                temporary.replace(path)
        print(f"{locale}: {len(ids)} editions verified, {replacements} fragments restored to protect original values")


if __name__ == "__main__":
    main()
