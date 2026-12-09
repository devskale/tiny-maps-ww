#!/usr/bin/env python3
"""Event blips (docs/events.md): things that happen at a time and place, for the map's layer "Events".

Two sources, one small file for the page (site/data/events.json):
  - Stadt Wien's open data (CC BY 4.0, "Datenquelle: Stadt Wien – data.wien.gv.at"): the Christmas and New Year's Eve
    markets (WFS ogdwien:ADVENTMARKTOGD, with dates and opening hours as free text) and the stages of the
    Silvesterpfad (ogdwien:SILVESPFADPKTOGD, places only: its date comes from data/events.json). Downloaded into
    data/wien/events-*.ogd.json, again when older than MAX_AGE; a download that fails keeps the last one, and with
    none the last build's events of that source stay in the output. The deploy goes on in every case.
  - data/events.json: a short hand-kept list of big recurring events without a feed, each with the organiser's page
    it was read from and when.

Each event in the output:
  id   stable
  n    name, as its source writes it
  k    kind (KINDS): the blip's sign and the card's kind line
  p    [lon, lat]
  a    the place in words ("1., Rathausplatz")
  w    the organiser's page (may be missing)
  d    a short description in German (may be missing)
  t    the hours as the source words them (German, shown on the card as they are)
  g    the source: "wien" (Stadt Wien's open data) or "org" (the organiser's page, data/events.json)
  f, l first and last day (YYYY-MM-DD)
  r    the hours: [[from, to, days, spans], ...]; days a bit mask Monday (1) .. Sunday (64); spans [[start, end], ...]
       in minutes from midnight, end past 1440 when it runs into the night, end null when no end is published (the
       event then counts as on until midnight); spans [] closed. A later rule wins over an earlier one for its days.
       null: no hours published (the event is on all day, every day from f to l)
"""
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "wien")
CURATED = os.path.join(ROOT, "data", "events.json")
OUT = os.path.join(ROOT, "site", "data", "events.json")
# the markets' list changes a few times a season at most: one download per half day of deploys is plenty
MAX_AGE = 12 * 3600
UA = "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"
WFS = ("https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:{}"
       "&srsName=EPSG:4326&outputFormat=json")
LAYERS = {"advent": "ADVENTMARKTOGD", "silvesterpfad": "SILVESPFADPKTOGD"}
KINDS = {"advent", "silvester", "eis", "ball", "lauf", "floh", "fest", "markt"}

MONTHS = {"jänner": 1, "januar": 1, "februar": 2, "märz": 3, "april": 4, "mai": 5, "juni": 6, "juli": 7,
          "august": 8, "september": 9, "oktober": 10, "november": 11, "dezember": 12}
WEEKDAYS = {"montag": 0, "dienstag": 1, "mittwoch": 2, "donnerstag": 3, "freitag": 4, "samstag": 5, "sonntag": 6}
# Austria's public holidays on a fixed date (what "Feiertag" means for the winter markets; Easter's are never needed)
HOLIDAYS = [(1, 1), (1, 6), (5, 1), (8, 15), (10, 26), (11, 1), (12, 8), (12, 25), (12, 26)]
ALL = 127


def fetch(name):
    """The features of one of Stadt Wien's layers: downloaded when the last download is older than MAX_AGE, else (or
    when the download fails) the last one. None when there has never been one."""
    path = os.path.join(RAW, f"events-{name}.ogd.json")
    if not (os.path.exists(path) and time.time() - os.path.getmtime(path) < MAX_AGE):
        try:
            req = urllib.request.Request(WFS.format(LAYERS[name]), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
            if not isinstance(json.loads(body).get("features"), list):
                raise ValueError("no features in the answer")
            os.makedirs(RAW, exist_ok=True)
            with open(path + ".tmp", "wb") as fh:
                fh.write(body)
            os.replace(path + ".tmp", path)
        except (OSError, ValueError) as e:
            print(f"events: {name} not downloaded ({e}), keeping the last one", file=sys.stderr)
    try:
        with open(path) as fh:
            return json.load(fh)["features"]
    except (OSError, ValueError, KeyError):
        return None


# ---------- the markets' hours, as Stadt Wien words them ----------
TIME = r"(\d{1,2})(?:[.:](\d{2}))?"
SPAN = re.compile(rf"(von\s+)?{TIME}\s*(uhr\s*)?bis\s+{TIME}(\s*uhr)?", re.I)
TOKEN = re.compile(r"(\d{1,2})\.(?:\s*(\d{1,2})\.(?:(\d{4}))?|\s*(" + "|".join(MONTHS) + r"))?|(" + "|".join(WEEKDAYS)
                   + r")|(bis)|(ab)|(feiertage?)|(täglich|und|handel|\(|\))", re.I)


def minutes(h, m):
    return int(h) * 60 + int(m or 0)


def parse_range(text):
    """Stadt Wien's DATUM ("13.11. bis 24.12.2026", "06.11. bis 06.01.2027", "05.12. bis 06.12.2026") -> two dates."""
    m = re.fullmatch(r"\s*(\d{1,2})\.(\d{1,2})\.(\d{4})?\s*bis\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*", text or "")
    if not m:
        return None
    sd, sm, sy, ed, em, ey = m.groups()
    end = dt.date(int(ey), int(em), int(ed))
    start_year = int(sy) if sy else (end.year if (int(sm), int(sd)) <= (end.month, end.day) else end.year - 1)
    return dt.date(start_year, int(sm), int(sd)), end


def near_year(day, month, lo, hi):
    """A date without a year: the year that puts it inside (or closest to) lo..hi."""
    best = None
    for y in (lo.year, hi.year):
        try:
            d = dt.date(y, month, day)
        except ValueError:
            continue
        gap = 0 if lo <= d <= hi else min(abs((d - lo).days), abs((d - hi).days))
        if best is None or gap < best[0]:
            best = (gap, d)
    return best[1] if best else None


def mask_of(days):
    return sum(1 << d for d in days)


def parse_hours(text, lo, hi):
    """The free text of OEFFNUNGSZEIT -> rules (see the module's docstring), plus the words it could not place.
    Each time span ("von 10 bis 22 Uhr") applies to the words before it: dates, date ranges, weekdays, "Feiertag";
    a span without words before it covers the whole run lo..hi; weekdays alone refer to the last date range named."""
    rules, unknown, ctx, pos = [], [], (lo, hi), 0
    for sp in SPAN.finditer(text):
        if not (sp.group(1) or sp.group(4) or sp.group(7)):
            continue  # (neither "von" nor "Uhr": not a time span)
        sel, pos = text[pos:sp.start()], sp.end()
        a, b = minutes(sp.group(2), sp.group(3)), minutes(sp.group(5), sp.group(6))
        if a > 24 * 60 or b > 24 * 60:
            unknown.append(sp.group(0))
            continue
        spans = [[a, b if b > a else b + 1440]]
        toks, rest = [], sel
        for t in TOKEN.finditer(sel):
            rest = rest.replace(t.group(0), " ", 1)
            if t.group(1):
                month = int(t.group(2)) if t.group(2) else MONTHS.get((t.group(4) or "").lower())
                toks.append(["date", int(t.group(1)), month])
            elif t.group(5):
                toks.append(["wd", WEEKDAYS[t.group(5).lower()]])
            elif t.group(6):
                toks.append(["bis"])
            elif t.group(7):
                toks.append(["ab"])
            elif t.group(8):
                toks.append(["hol"])
        if re.search(r"[A-Za-zÄÖÜäöüß]", rest):
            unknown.append(rest.strip(" ,;"))
        # a day without its month takes the month of the next date ("25. und 26.12.")
        for i, t in enumerate(toks):
            if t[0] == "date" and t[2] is None:
                t[2] = next((u[2] for u in toks[i + 1:] if u[0] == "date" and u[2]), None)
        dates, ranges, wds, hol, i = [], [], set(), False, 0
        while i < len(toks):
            t = toks[i]
            if t[0] == "ab" and i + 1 < len(toks) and toks[i + 1][0] == "date":
                d = near_year(toks[i + 1][1], toks[i + 1][2], lo, hi)
                ranges.append((d, hi))
                i += 2
                continue
            if t[0] == "date" and t[2]:
                d = near_year(t[1], t[2], lo, hi)
                if i + 2 < len(toks) and toks[i + 1][0] == "bis" and toks[i + 2][0] == "date" and toks[i + 2][2]:
                    ranges.append((d, near_year(toks[i + 2][1], toks[i + 2][2], lo, hi)))
                    i += 3
                    continue
                dates.append(d)
            elif t[0] == "wd":
                if i + 2 < len(toks) and toks[i + 1][0] == "bis" and toks[i + 2][0] == "wd":
                    d = t[1]
                    while True:
                        wds.add(d)
                        if d == toks[i + 2][1]:
                            break
                        d = (d + 1) % 7
                    i += 3
                    continue
                wds.add(t[1])
            elif t[0] == "hol":
                hol = True
            i += 1
        if ranges:
            ctx = ranges[-1]
        base = ranges or [ctx]
        if wds or hol:
            for r in base:
                if wds:
                    rules.append([r[0], r[1], mask_of(wds), spans])
                if hol:
                    for d in holidays_in(*r):
                        rules.append([d, d, ALL, spans])
        else:
            for r in ranges:
                rules.append([r[0], r[1], ALL, spans])
            if not ranges and not dates:
                rules.append([ctx[0], ctx[1], ALL, spans])
        for d in dates:
            rules.append([d, d, ALL, spans])
    if re.search(r"[A-Za-zÄÖÜäöüß]", text[pos:]):
        unknown.append(text[pos:].strip(" ,;"))
    # only the run named by DATUM counts (Stadt Wien's hours sometimes name days past it)
    out = []
    for f, t, m, s in rules:
        f, t = max(f, lo), min(t, hi)
        if f <= t:
            out.append([f, t, m, s])
    return out, [u for u in unknown if u and not re.fullmatch(r"(?i)handel(\s+bis\s+\d{1,2}(\s*uhr)?)?", u)]


def holidays_in(lo, hi):
    out = []
    for y in range(lo.year, hi.year + 1):
        for m, d in HOLIDAYS:
            x = dt.date(y, m, d)
            if lo <= x <= hi:
                out.append(x)
    return out


def spans_on(rules, day):
    """The spans of one day (None: no rule names it, closed)."""
    got = None
    for f, t, m, s in rules:
        if f <= day <= t and m & (1 << day.weekday()):
            got = s
    return got


def iso_rules(rules):
    return [[f.isoformat(), t.isoformat(), m, s] for f, t, m, s in rules]


# ---------- Stadt Wien ----------
def advent(feats):
    out = []
    for f in feats:
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        name, when = (p.get("BEZEICHNUNG") or "").strip(), parse_range(p.get("DATUM"))
        if not name or not when or g.get("type") != "Point":
            print(f"events: Stadt Wien market left out (no name, date or point): {name or p.get('OBJECTID')}", file=sys.stderr)
            continue
        lo, hi = when
        text = (p.get("OEFFNUNGSZEIT") or "").strip()
        rules, unknown = parse_hours(text, lo, hi) if text else ([], [])
        if unknown:
            print(f"events: {name}: words in the hours not understood, kept as text on the card: {unknown}", file=sys.stderr)
        if not rules:
            rules = None  # (no hours read: on all day of its run, the card shows the text)
        e = {"id": f"wien-advent-{p.get('OBJECTID')}", "n": name, "k": "advent", "p": [round(c, 5) for c in g["coordinates"][:2]],
             "a": (p.get("ADRESSE") or "").strip(), "t": text, "g": "wien", "f": lo.isoformat(), "l": hi.isoformat(),
             "r": iso_rules(rules) if rules else None}
        if p.get("WEBLINK1"):
            e["w"] = p["WEBLINK1"].strip()
        if p.get("SILVESTERMARKT") == 1:
            e["sv"] = 1
        out.append((e, rules, lo, hi))
    return out


def silvester_stages(feats, base):
    """The Silvesterpfad's stages from Stadt Wien (type 1, "Stand"), each an event of its own with the date and hours of
    the hand-kept entry (base)."""
    out = []
    for f in feats:
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        if p.get("TYP") != 1 or g.get("type") != "Point":
            continue
        place = re.sub(r"^\s*\d+\s*-\s*", "", p.get("BEZEICHNUNG") or "").strip()
        e = dict(base, id=f"wien-silvesterpfad-{p.get('STANDORT_ID') or p.get('OBJECTID')}", n=f"{base['n']}: {place}",
                 p=[round(c, 5) for c in g["coordinates"][:2]], a=f"1., {place}" if "Prater" not in place else "2., Riesenradplatz",
                 g="wien")
        if p.get("BESCHREIBUNG"):
            e["d"] = p["BESCHREIBUNG"].strip()
        if p.get("WEBLINK1"):
            e["w"] = p["WEBLINK1"].strip()
        out.append(e)
    return out


# ---------- the hand-kept list ----------
DAYS = {"Mo": 0, "Tu": 1, "We": 2, "Th": 3, "Fr": 4, "Sa": 5, "Su": 6}


def curated_rules(entry):
    """data/events.json's "hours": [[from, to, "Mo-Fr" | "Sa" | "Mo-Su", "10:00-22:00" | "20:15-" | "closed"], ...]"""
    if entry.get("hours") is None:
        return None
    rules = []
    for f, t, days, span in entry["hours"]:
        a, _, b = days.partition("-")
        ds, d = [], DAYS[a]
        while True:
            ds.append(d)
            if not b or d == DAYS[b]:
                break
            d = (d + 1) % 7
        if span == "closed":
            spans = []
        else:
            s, _, e = span.partition("-")
            sm = minutes(*s.split(":"))
            em = minutes(*e.split(":")) if e else None
            spans = [[sm, None if em is None else (em if em > sm else em + 1440)]]
        rules.append([dt.date.fromisoformat(f), dt.date.fromisoformat(t), mask_of(ds), spans])
    return rules


def main():
    today = dt.date.today()
    try:
        with open(OUT) as fh:
            last = json.load(fh).get("e", [])
    except (OSError, ValueError):
        last = []
    with open(CURATED) as fh:
        curated = json.load(fh)["events"]
    events, table = [], []

    feats = fetch("advent")
    if feats is None:
        print("events: no Stadt Wien market list at all, the last build's markets stay", file=sys.stderr)
        events += [e for e in last if e.get("g") == "wien" and e.get("k") == "advent"]
    else:
        for e, rules, lo, hi in advent(feats):
            events.append(e)
            table.append((e["n"], rules, lo, hi, e["t"]))

    stages = fetch("silvesterpfad")
    for c in curated:
        # (g: "wien" where the hours are Stadt Wien's own words, from wien.gv.at: its credit on the card)
        base = {"n": c["name"], "k": c["kind"], "a": c.get("place", ""), "g": c.get("source", "org"), "f": c["from"], "l": c["to"],
                "r": iso_rules(curated_rules(c)) if c.get("hours") is not None else None, "t": c.get("text", "")}
        for key in ("url", "desc"):
            if c.get(key):
                base["w" if key == "url" else "d"] = c[key]
        if c["kind"] not in KINDS:
            raise SystemExit(f"events: unknown kind {c['kind']} in {c['id']}")
        if c.get("places") == "wien:silvesterpfad":
            if stages is None:
                print("events: no Silvesterpfad stages, the last build's stay", file=sys.stderr)
                events += [e for e in last if e.get("id", "").startswith("wien-silvesterpfad-")]
            else:
                got = silvester_stages(stages, base)
                if not got:
                    print("events: the Silvesterpfad layer has no stages", file=sys.stderr)
                events += got
            continue
        events.append(dict(base, id=c["id"], p=c["at"]))

    # gone: what ended before yesterday (the page also checks the day itself)
    events = [e for e in events if e["l"] >= (today - dt.timedelta(days=1)).isoformat()]
    for e in events:
        assert e["k"] in KINDS and len(e["p"]) == 2 and e["f"] <= e["l"], e["id"]
    events.sort(key=lambda e: (e["f"], e["id"]))

    # the markets' days as read, for whoever runs this to check the reading (EVENTS_TABLE=1)
    if os.environ.get("EVENTS_TABLE"):
        for name, rules, lo, hi, text in table:
            print(f"\n{name}  {lo} .. {hi}\n  {text}")
            d, prev, start = lo, None, lo
            while d <= hi + dt.timedelta(days=1):
                s = spans_on(rules, d) if d <= hi else "END"
                key = json.dumps(s)
                if prev is not None and key != prev:
                    print(f"  {start} .. {d - dt.timedelta(days=1)}: {prev}")
                    start = d
                if key != prev and prev is None:
                    start = d
                prev = key
                d += dt.timedelta(days=1)

    # the most events on at one time in the next year: how busy the layer can get (docs/events.md, "Default")
    busiest = (0, None)
    for i in range(366):
        d = (today + dt.timedelta(days=i)).isoformat()
        n = sum(1 for e in events if e["f"] <= d <= e["l"])
        if n > busiest[0]:
            busiest = (n, d)

    # (no date of the build in it: the file changes only when an event does, and is in the repository as it is)
    doc = {"v": 1, "src": {"wien": "Datenquelle: Stadt Wien – data.wien.gv.at"}, "e": events}
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT + ".tmp", "w") as fh:
        fh.write(body)
    os.replace(OUT + ".tmp", OUT)
    print(f"events: {len(events)} ({sum(e['g'] == 'wien' for e in events)} from Stadt Wien), {len(body) // 1024} KB;"
          f" at most {busiest[0]} on one day ({busiest[1]})")


if __name__ == "__main__":
    main()
