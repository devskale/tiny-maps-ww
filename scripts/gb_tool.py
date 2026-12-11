#!/usr/bin/env python3
"""Look at Wien's Gemeindebauten without reading the pipeline's code — a thin command line over scripts/wien_sources.py,
where `Place` and `Lists` know the sources (the address register, OpenStreetMap, the building model, Wiener Wohnen's list,
Wikipedia's) and keep every answer once asked.

  gb_tool.py address "Fontanastraße 3" [--radius 150]   what the sources know there: the register's points, Wiener Wohnen's
                                                        object, the Anlage in the built data, OpenStreetMap's houses around,
                                                        the building model, what the fetch made of it
  gb_tool.py point 48.1406 16.4101 [--radius 150]       the same around a point
  gb_tool.py map "Fontanastraße 3" [plan.png] [half m]  a plan of it (houses blue, the model grey, the city's list orange,
                                                        ours red, register points purple)
  gb_tool.py coverage                                  are they all on the map? the three lists against the built data
  gb_tool.py summary                                   the built data in numbers

usage: gb_tool.py <command> ...
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wien_sources as S


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("address"); p.add_argument("address"); p.add_argument("--radius", type=float, default=150); p.add_argument("--json", action="store_true")
    p = sub.add_parser("point"); p.add_argument("lat", type=float); p.add_argument("lon", type=float); p.add_argument("--radius", type=float, default=150); p.add_argument("--json", action="store_true")
    p = sub.add_parser("map"); p.add_argument("address"); p.add_argument("out", nargs="?", default="plan.png"); p.add_argument("half", nargs="?", type=float, default=130)
    sub.add_parser("coverage"); sub.add_parser("summary")
    args = ap.parse_args()
    if args.cmd in ("address", "point"):
        place = S.Place(address=args.address, radius=args.radius) if args.cmd == "address" else S.Place(lat=args.lat, lon=args.lon, radius=args.radius)
        if args.json:
            print(json.dumps({"points": place.points, "object": place.object, "anlage": place.anlage, "in_city_list": place.in_city_list,
                              "houses": [{k: v for k, v in h.items() if k != "rings"} for h in place.houses()],
                              "model": [{k: v for k, v in m.items() if k != "rings"} for m in place.model()]}, ensure_ascii=False, indent=1, default=str))
        else:
            print(place.report())
    elif args.cmd == "map":
        print(S.Place(address=args.address).plan(args.out, args.half))
    elif args.cmd == "coverage":
        print(S.Lists.report())
    else:
        print(json.dumps(S.summary(), ensure_ascii=False))


if __name__ == "__main__":
    main()
