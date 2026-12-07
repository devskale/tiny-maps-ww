#!/usr/bin/env python3
"""Trains drawn twice in a build (docs/trains-europe.md): two trips of different sources leaving one station (within
300 m) in the same minute (+-1) for the same next station on a common day, not drawn coupled (cp, also through a third portion).
  python3 -I scripts/rail_dups.py BUILD_DIR"""
import json, glob, os, sys, collections
d = sys.argv[1]
pats = {}
for f in glob.glob(os.path.join(d, "l", "*.json")) + glob.glob(os.path.join(d, "r", "*.json")):
    j = json.load(open(f))
    for q in j["pats"]:
        if q["id"] in pats:
            continue
        st = [j["stops"][i] for i in q["s"]]
        pats[q["id"]] = (q, st)
ev = collections.defaultdict(list)
for pid, (q, st) in pats.items():
    src = tuple(q.get("src", [0]))
    for ti, (t0, m) in enumerate(q["t"]):
        for k in range(len(st) - 1):
            dep = t0 + q["o"][k]
            a, b = st[k], st[k + 1]
            ev[(round(a[1] * 300), round(a[2] * 300), round(b[1] * 300), round(b[2] * 300))].append((dep // 60, m, src, pid, ti, a[0], b[0], q["l"], q["n"][ti]))
# (coupled: one behind the other, also through a third: of three portions each is behind one other only)
par = {}
def find(x):
    while par.get(x, x) != x:
        par[x] = par.get(par[x], par[x])
        x = par[x]
    return x
for pid, (q, st) in pats.items():
    for ti, c in enumerate(q.get("cp") or []):
        for e in (c or []):
            par[find((pid, ti))] = find((e[0], e[1]))
cpl = type("C", (), {"__contains__": lambda self, k: find(k[0]) == find(k[1])})()
LONG = {"RJ", "RJX", "NJ", "EN", "EC", "ECE", "IC", "ICE", "D", "IR", "ECB", "TGV", "FR", "EuroNight", "OUIGO", "ICN", "EST", "PEN", "PYO", "F", "AVE", "AVLO", "AVANT", "EUROMED"}
dups = {}
for key, lst in ev.items():
    lst.sort()
    for i, x in enumerate(lst):
        for y in lst[i + 1:]:
            if y[0] - x[0] > 1:
                break
            if ((x[3], x[4]), (y[3], y[4])) not in cpl and x[2] != y[2] and x[1] & y[1] and (x[3], x[4]) != (y[3], y[4]) and x[7].split()[0] in LONG and y[7].split()[0] in LONG:
                dups.setdefault(tuple(sorted([(x[3], x[4], x[7], x[8]), (y[3], y[4], y[7], y[8])])), []).append((x[5], x[6]))
print(len(dups), "trip pairs drawn twice somewhere")
for t in sorted(dups)[:40]:
    print(" ", t, dups[t][0], len(dups[t]))
