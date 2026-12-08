# Zagreb

`maps.nenaj.at/zagreb`: the world page opening on Zagreb, with ZET's trams and buses moving where they really are, as
Helsinki, Oslo and London. Zagreb in tiny maps is its own implementation, built from ZET's open data and this
repository's own code.

## Sources and licence

ZET (Zagrebački električni tramvaj d.o.o.) publishes on
[zet.hr, "Datoteke u GTFS formatu"](https://www.zet.hr/odredbe/datoteke-u-gtfs-formatu/669) (read 8 Dec 2026):

- the timetable, GTFS: `https://www.zet.hr/gtfs-scheduled/latest` (every version also under
  `https://www.zet.hr/gtfs-scheduled/scheduled-000-000NNN.zip`; the list is the page's frame, `https://www.zet.hr/gtfs2`);
- the real time, GTFS-Realtime: `https://www.zet.hr/gtfs-rt-protobuf`, one reading with both TripUpdates and
  VehiclePositions (about 80 KB; 8 Dec at 17:25: 552 trip updates, 332 positions, every one naming a trip of the
  timetable of that day). The page heads it "*** TEST PURPOSE ONLY/SAMO ZA POTREBE TESTIRANJA ***".

The page says: "Podatci (GTFS static data i GTFS realtime data) čiji je autor tvrtka Zagrebački električni tramvaj
d.o.o., ustupljeni su pod Otvorenom dozvolom/Open Licence - The Republic of Croatia", linking
[data.gov.hr/otvorena-dozvola](https://data.gov.hr/otvorena-dozvola). That portal page is a script-only page; the text
read is the English copy the Croatian Bureau of Statistics publishes
([Open Licence - The Republic of Croatia, PDF](https://web.dzs.hr/Hrv/about_us/Legals/Open%20Licence.pdf), 2017). It
allows any re-use, commercial too, and asks the re-user to:

- "acknowledge the source of the Information by including the attribution statement as specified by the Information
  Provider/Producer, and include the date of its last update";
- where the provider gives no statement, use "Contains public sector information licensed under the Open Data
  Licence" and link the licence;
- "provide a link to the relevant data set (URI)";
- mark "Any amendments, editing, redesign or changes" in the attribution;
- not suggest an official endorsement.

No key, no registration and no request limit are stated. ZET's sentence names the author and the licence but is no
attribution statement of its own, so the licence's default statement is used, word for word as in the DZS copy read
(other copies word it slightly differently, "Open License"). The map credits (the Quellen panel, `site/sources.mjs`
"zet", and the photo's corner from `site/data/feeds.json` "credit", the same words, checked by `scripts/pages.py`):
"Zagrebački električni tramvaj d.o.o. (ZET). Contains public sector information licensed under the Open Data
Licence. Timetable of 2026-12-08, modified", linking ZET's page of the data sets and the licence. The date is the timetable's (the GTFS version used); a rebuild changes it in both
places. "Modified": cut to Zagreb, trips grouped by course, times smoothed (`scripts/transit.py`). Nothing says ZET
endorses the map. The real time is never stored, only handed on as read.

## Building the timetable

```
python3 -I scripts/transit.py <ZET's GTFS zip> zagreb <week's Monday>
```

(the zip downloaded to its own folder outside the repository; `TRANSIT_DATA` for the city's OpenStreetMap inputs, none
needed). The feed of 8 Dec 2026 (`scheduled-000-000399`) has a calendar that names none of its trips' days:
`calendar.txt` lists three other services with every day 0, `calendar_dates.txt` is empty, and the trips run on
services `0_20` to `0_27`. The versions before had dates (`calendar_dates.txt`, one service per day type). So the days
come from `site/data/feeds.json` "serviceDays", used only when the feed itself gives the week nothing:

| Service | Days | How it was told |
|---|---|---|
| `0_20` | Monday to Friday | ZET's real time on Tuesday 8 Dec named only `0_20` trips, all 557 in the feed |
| `0_22` | Saturday | its trips are the Saturday service's of the version before: 7,818 trip ids alike once the service part is left out (`0_22_X` and `0_7_X`), and `0_7` ran on Saturdays |
| `0_23` | Sunday | the same with the Sunday service (`0_8`, 5,417 alike without the service part) |
| `0_21`, `0_24`, `0_25`, `0_26`, `0_27` | none | weekday- (`0_21`, `0_24` to `0_26`) and Sunday-like (`0_27`) services of other days; their trip ids go into the real-time index only |

This is inferred, not stated by ZET. Each service's trips' ids in the real-time index mean a trip is matched whichever
of them ZET runs on a day; only the timetable fallback (no real time) runs `0_20` on every weekday. A feed naming a
service not in the table stops the build: look at its trips (as above) and write the table again. A feed with a
calendar of its own needs no table. Ten stop ids of that feed are not in its `stops.txt`: they are left out of their
trips. Route 35 has trips but no row in `routes.txt`: left out. Every line's colour in the feed is white
(`ffffff`), and OpenStreetMap's route relations in Zagreb have no colour tag either: the lines take ZET's blue
(`#1264AB`, the blue of zet.hr's own pages) for trams and buses ("colours", "noRouteColours").

Result (week of 2026-12-07): 1,829 stops, 152 lines, 490 courses, 30,365 trips a week (`transit2.json`, 960 KB), the
real-time index 2 MB (every service's trip ids).

## Live

The map reads ZET's real time only through the train relay (`relay/rail.mjs` `RAW` "hr-zet", `GET /raw/hr-zet`):
once every 30 s for every map together, and only while a map asked in the last minute and a half. ZET's server sends
no CORS header (checked 8 Dec with an `Origin` header: none in the answer), so no page could read it directly, and
the map never tries (`site/rt.mjs`: a feed without `rt.url`; no relay or no answer is no reading, and the vehicles run
by the timetable as when any source is down). Each trip in view whose vehicle has a position is drawn there (turned
into how late it runs, as Helsinki's); a position more than 60 m off the trip's course, and any trip with an update
but no position, runs by its delay at its next stop; the rest by the timetable. Checked on 8 Dec against the built
index: at 17:38 of 530 trip updates 528 named a trip of the index, of 333 positions 332; at 18:05 of 324 positions
with a known trip half lay within 3 m of its course, nine in ten within 40 m, 30 more than 60 m off (those take the
delay).

## The map

- Vehicles (`site/vehicles.mjs` `LIVERY.zagreb`): ZET's blue with a light grey roof. Of ZET's 259 tram cars 165 are
  low-floor (ZET's page "Vozni park", 8 Dec 2026): about two in three trams are drawn as the low-floor model (FLEXP),
  the rest as the high-floor model with its trailer (E2C5). No ZET type (TMK 2200, the Tatra sets, TMK 201) has a
  model of its own. Buses: 12 m and articulated, 60 to 40 (an estimate; ZET gives only the total, 482).
- Stops and departures: the world page's stops are the tiles' points (tram stops, stations). In Zagreb a tapped tram
  stop shows the next hour's departures per line and destination, from the timetable, shifted by how late each trip
  runs where the map has its reading (in green then), a row leading to its vehicle (`site/app.js`
  `capitalDepartures`, feeds.json "deps"). Bus-only stops are not among the tiles' points and have no card (as in
  every other city of the world page).
- Routing: the Öffi planner runs on the Austrian city pages only; the capitals' pages (Helsinki, Oslo, London, now
  Zagreb) have none.

## Deploying (not done with this change)

1. The train relay on the VPS: copy `relay/rail.mjs` to `/opt/rail/relay/`, add `www.zet.hr` to the unit's
   `--allow-net` (docs/trains-europe.md, "Deploying the train relay"), `systemctl daemon-reload`, restart
   `rail-relay.service`. No new variable. Check: `curl -sI -H 'Origin: https://maps.nenaj.at'
   https://rail.nenaj.at/raw/hr-zet` gives 200 `application/x-protobuf`, and `/health` lists `raw.hr-zet`.
2. Then the site (`scripts/deploy.sh`). Before the relay knows Zagreb, the map's question gets a 404 and Zagreb runs
   by the timetable; nothing else changes.
