#!/usr/bin/env python3
"""What's new after an update (docs/whats-new.md): the hand-written highlights of CHANGELOG.md's newest day sections,
in German and English, to site/data/whats-new.json. Run by scripts/deploy.sh before stamp.py.

A day section of CHANGELOG.md may hold one HTML comment that starts with "<!-- highlights" (hidden on GitHub and in
the release notes). Each highlight is a "de:" line followed by an "en:" line, one line each; "big" before "de:" marks
a big one, the only kind that brings the "Neu in dieser Version" pill. New highlights of a day go at the top of its
block: the page remembers how many of the newest day's lines a visitor has seen, so a line added later counts as new
and a reworded one does not. Days without a block are left out.

The file depends on CHANGELOG.md alone (no build stamp), so a deploy that changes nothing there writes the same
file. A block that cannot be read is named on stderr and left out, never stops the deploy."""
import json, os, re, sys

REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(REPO, "CHANGELOG.md")
OUT = os.path.join(REPO, "site", "data", "whats-new.json")
DAYS = 7          # the newest days with highlights the file keeps ("Was ist neu" in the settings lists them all)
PER_DAY = 8       # more than this in one day is a changelog, not highlights


def parse(text):
    """[(day, [{"de", "en", "big"}])] newest first, and the problems found."""
    days, problems = [], []
    # (the day sections: "## YYYY-MM-DD" up to the next "## "; other headings, such as "## 1.0.0", have none)
    for m in re.finditer(r"^## (\d{4}-\d{2}-\d{2})\s*\n(.*?)(?=^## |\Z)", text, re.M | re.S):
        day, body = m.group(1), m.group(2)
        block = re.search(r"<!--\s*highlights\b[^\n]*\n(.*?)-->", body, re.S)
        if not block:
            continue
        items, de, big = [], None, False
        for n, raw in enumerate(block.group(1).splitlines(), 1):
            line = raw.strip()
            if not line:
                continue
            g = re.fullmatch(r"(big\s+)?de:\s*(.+)", line)
            if g:
                if de is not None:
                    problems.append(f"{day}: a German line without its English one: {de[:50]}")
                de, big = g.group(2).strip(), bool(g.group(1))
                continue
            g = re.fullmatch(r"en:\s*(.+)", line)
            if g and de is not None:
                items.append({"de": de, "en": g.group(1).strip(), **({"big": 1} if big else {})})
                de, big = None, False
                continue
            problems.append(f"{day}, line {n} of its highlights: not a de: or en: line: {line[:50]}")
        if de is not None:
            problems.append(f"{day}: a German line without its English one: {de[:50]}")
        for it in items:
            for k in ("de", "en"):
                if it[k].endswith("."):
                    problems.append(f"{day}: a highlight ends with a full stop (they are list lines): {it[k][:50]}")
        if len(items) > PER_DAY:
            problems.append(f"{day}: {len(items)} highlights, only the first {PER_DAY} kept")
            items = items[:PER_DAY]
        if items:
            days.append({"d": day, "items": items})
    days.sort(key=lambda x: x["d"], reverse=True)
    return days[:DAYS], problems


def main():
    try:
        text = open(SRC, encoding="utf-8").read()
    except OSError as e:
        print(f"whatsnew: {e}", file=sys.stderr)
        return 1
    days, problems = parse(text)
    for p in problems:
        print(f"whatsnew: {p}", file=sys.stderr)
    out = json.dumps({"days": days}, ensure_ascii=False, separators=(",", ":")) + "\n"
    old = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else None
    if out != old:
        with open(OUT, "w", encoding="utf-8") as f:
            f.write(out)
    print(f"whatsnew: {sum(len(d['items']) for d in days)} highlights of {len(days)} days, "
          f"{sum(1 for d in days for i in d['items'] if i.get('big'))} big")
    return 0


if __name__ == "__main__":
    sys.exit(main())
