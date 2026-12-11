"""Apply reviewed text edits to the final HTML, including already signed articles."""
from hashlib import sha256
from html import escape, unescape
import json


def digest(text):
    return sha256(text.encode()).hexdigest()


def apply_rule(body, rule):
    if digest(body) != rule["input"]:
        raise ValueError("Suggestion base changed. Review the new translation before exporting again.")
    # parse5 reports UTF-16 code units. Work backwards to keep offsets stable.
    raw = body.encode("utf-16-le")
    limit = len(raw)
    for edit in sorted(rule["edits"], key=lambda e: e["start"], reverse=True):
        start, end = edit["start"] * 2, edit["end"] * 2
        if not 0 <= start < end <= limit:
            raise ValueError("Overlapping or invalid suggestion ranges")
        fragment = raw[start:end].decode("utf-16-le")
        if fragment != edit["source"] or "<" in fragment:
            raise ValueError("Suggestion does not match a text fragment")
        text = unescape(fragment)
        prefix = text[:len(text)-len(text.lstrip())]
        suffix = text[len(text.rstrip()):]
        replacement = escape(prefix + edit["after"] + suffix, quote=False)
        raw = raw[:start] + replacement.encode("utf-16-le") + raw[end:]
        limit = start
    result = raw.decode("utf-16-le")
    if digest(result) != rule["output"]:
        raise ValueError("Suggestion output digest mismatch")
    return result


def apply_suggestions(data, output):
    path = data / "suggestion-rules.json"
    rules = json.loads(path.read_text()) if path.exists() else []
    if not rules:
        return
    editions = {(e["id"], e["locale"]): e for e in json.loads((data / "translations.json").read_text())}
    groups = {}
    for rule in rules:
        if rule["version"] != 1:
            raise ValueError("Unsupported suggestion rule")
        groups.setdefault((rule["articleId"], rule["locale"], rule["revision"]), []).append(rule)
    for (article, locale, revision), chain in groups.items():
        current = editions.get((article, locale))
        if not current or current["sourceRevision"] != revision:
            continue
        file = output / locale / f"{article}.json"
        if file.exists():
            edition = json.loads(file.read_text())
            body = edition["html"].strip() + "\n"
        else:
            edition = dict(current)
            body = (data / "article-bodies" / edition.pop("htmlFile")).read_text()
        # A later editorial run may start from any already imported link in the chain.
        start = next((i + 1 for i, r in enumerate(chain) if r["output"] == digest(body)), 0)
        if start == len(chain):
            continue
        for rule in chain[start:]:
            body = apply_rule(body, rule)
        file.parent.mkdir(parents=True, exist_ok=True)
        edition["html"] = body
        file.write_text(json.dumps(edition, ensure_ascii=False) + "\n")
        print(f"{article}:{locale} applied {len(chain)-start} suggestion batches")
