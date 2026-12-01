"""Restore sentence case where the original marks the same start of prose."""

import re

BLOCKS = frozenset("caption dd dt div figcaption h1 h2 h3 h4 h5 h6 li p summary td th".split())
INLINE = frozenset("a abbr b big del em font i ins label mark q s small span strike strong sub sup u".split())
VERBATIM = frozenset("code kbd pre samp".split())
OPENING = r"""[\s¿¡«“‘"'(\[—–-]*"""
WORD_START = re.compile(OPENING + r"([^\W\d_][\w.:/-]*)")
SENTENCE_END = r"""(?<!\.)([.?!])["')\]»”’]*"""
SENTENCE_BREAK = re.compile(SENTENCE_END + r"\s+(?=" + OPENING + r"[^\W\d_])")
TERMINATOR = re.compile(SENTENCE_END + r"\s*$")
ABBREVIATION = re.compile(
    r"\b(?:[^\W\d_]|aprx?|art|approx|att|atk|def|dr|dra|etc|ej|ex|fig|hab|hp|lv|lvl|"
    r"max|máx|min|mín|mr|mrs|ms|no|nro|núm|nv|prof|ref|regen|sp|sr|sra|st|vs)$",
    re.IGNORECASE,
)
PROSE_OR_LITERAL = re.compile(r"[\w/#@%+×]")


def first_letter(value, offset=0):
    match = WORD_START.match(value, offset)
    if not match:
        return None
    word = match[1].rstrip(".:")
    if any(char in word for char in ":_/") or (word[0].islower() and any(char.isupper() for char in word[1:])):
        return None
    return match.start(1)


def is_sentence_end(value, match):
    return match[1] != "." or not ABBREVIATION.search(value[:match.start()])


def sentence_offsets(value):
    return [match.end() for match in SENTENCE_BREAK.finditer(value) if is_sentence_end(value, match)]


def letter_offset(original, translated, original_offset=0, translated_offset=0):
    before = first_letter(original, original_offset)
    after = first_letter(translated, translated_offset)
    if before is not None and after is not None and original[before].isupper() and translated[after].islower():
        return after
    return None


def capitalize_title(original, translated):
    offset = letter_offset(original, translated)
    if offset is None:
        return translated
    return translated[:offset] + translated[offset].upper() + translated[offset + 1:]


def inline_fields(node):
    yield node, "text"
    for child in node:
        if child.tag in INLINE:
            yield from inline_fields(child)
        elif child.tag in VERBATIM:
            yield child, None
        elif child.tag not in ("img", "br", "wbr"):
            return
        yield child, "tail"


def mistranslated_label(original, translated, offset, locale):
    if locale != "en" or not translated.startswith("by ", offset):
        return None
    # A leading "by" is safe to remove when the original is a matching name or level.
    source = original.strip()
    remainder = translated[offset + 3:].strip()
    if source.casefold() == remainder.casefold():
        return source
    if (level := re.fullmatch(r"Nv\.\s*(\d+)", source)) and re.fullmatch(r"(?:Nv?\.?\s*)?" + level[1], remainder, re.I):
        return f"Lv. {level[1]}"
    return None


def restore_capitalization(original, translation, locale):
    corresponding = dict(zip(original.iter(), translation.iter(), strict=True))
    changes = []
    for block in original.iter():
        if block.tag not in BLOCKS:
            continue
        at_start, sentence_start = True, False
        for node, field in inline_fields(block):
            if field is None:
                at_start, sentence_start = False, False
                continue
            target = corresponding[node]
            source_text, target_text = getattr(node, field) or "", getattr(target, field) or ""
            if not (source_text.strip() or target_text.strip()):
                continue
            offsets = []
            if at_start or sentence_start:
                offset = letter_offset(source_text, target_text)
                if offset is not None:
                    if at_start and (replacement := mistranslated_label(source_text, target_text, offset, locale)):
                        setattr(target, field, target_text[:offset] + replacement + target_text[len(target_text.rstrip()):])
                        changes.append((block.tag, target_text, getattr(target, field)))
                        at_start = False
                        continue
                    offsets.append(offset)

            source_sentences, target_sentences = sentence_offsets(source_text), sentence_offsets(target_text)
            if len(source_sentences) == len(target_sentences):
                for source_offset, target_offset in zip(source_sentences, target_sentences):
                    offset = letter_offset(source_text, target_text, source_offset, target_offset)
                    if offset is not None:
                        offsets.append(offset)
            if offsets:
                edited = target_text
                for offset in sorted(set(offsets), reverse=True):
                    edited = edited[:offset] + edited[offset].upper() + edited[offset + 1:]
                setattr(target, field, edited)
                changes.append((block.tag, target_text, edited))

            at_start = at_start and not (PROSE_OR_LITERAL.search(source_text) or PROSE_OR_LITERAL.search(target_text))
            source_end, target_end = TERMINATOR.search(source_text), TERMINATOR.search(target_text)
            sentence_start = (
                source_end is not None and target_end is not None
                and is_sentence_end(source_text, source_end) and is_sentence_end(target_text, target_end)
            )
    return changes
