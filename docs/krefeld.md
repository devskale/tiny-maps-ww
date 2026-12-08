# Krefeld

`maps.nenaj.at/krefeld`: the world page opening on Krefeld, with SWK's trams and buses (and Rheinbahn's U70 and U76
from Düsseldorf, and the regional buses through the city) moving by their real-time delays where Transitous has them,
by the timetable everywhere else. Krefeld was proposed in [issue #6](https://github.com/marselnenaj/tiny-maps/issues/6)
by xMasterChiefx. Krefeld in tiny maps is its own implementation, built from the official sources below and this
repository's own code.

## Sources and licences (read 2026-12-08)

- **Timetable**: gtfs.de's free local-transit feed for Germany,
  [`https://download.gtfs.de/germany/nv_free/latest.zip`](https://gtfs.de/en/feeds/de_nv/) (355 MB, of 5 Dec 2026).
  The page: "The feeds are published under a Creative Commons 4.0 license" (linked to CC BY 4.0), data source "NeTEx
  Datensatz, DELFI e.V.". No credit wording is given; the map credits "DELFI e.V., GTFS.de, CC BY 4.0", as the
  trains from gtfs.de already are. The feed has no `shapes.txt`: the courses come from OpenStreetMap's route relations
  (`feeds.json` "osmRoutes", as London's; `scripts/fetch_routes.py krefeld`, ODbL).
- **Real time**: [Transitous](https://transitous.org/), the community-run MOTIS 2 server, `/api/v5/map/trips`. Its
  [sources page](https://transitous.org/sources/) lists Krefeld's operators ("Städtische Werke Krefeld Strab", "...
  Bus") under DELFI, with its real time "sourced from germany.motis-project.org" under
  [these conditions](https://germany.motis-project.org/LICENSE.txt): "Deutschlandweite OEPNV-Prognosedaten im
  GFTS-RT-Format und passend zum DELFI-Timetabele GTFS (Solldaten). CC-BY-SA" (DELFI e.V.; Mobilithek's
  [offer](https://mobilithek.info/offers/858688352316981248): open data, public, no approval, licence "cc-by-sa"
  without a version). Every trip id of a test reading was a `de-DELFI_...` one. The real time is handed on as read
  (the relay keeps only the last reading in memory), so the share-alike asks nothing more than the credit and the
  licence's name: "Real time: DELFI e.V., CC BY-SA, via Transitous (transitous.org/sources)".
- **Transitous's [API usage policy](https://transitous.org/api/)**: "Go ahead if all of these points apply to your
  project: Your project is open-source; Your project is not commercial; Your project is light on our resources; Your
  project conforms to our usage policy below". It asks for a `User-Agent` with the application's name, version and "A
  way of contact (e-mail address or website URL)", and to "Link to https://transitous.org/sources/ in a visible
  place", and OpenStreetMap's attribution. On load: "Many requests (> 720 requests / 24h) of type /plan,
  /one-to-many, /one-to-all, many users and automated requests are the primary source of high resource usage on our
  side. Please coordinate with us if your use case requires any of this." Commercial use is not allowed. tiny maps is
  MIT, free, without ads or accounts. Transitous was not contacted (the owner's decision, 8 Dec 2026): the relay stays
  under the 720 a day the policy names, with a cap of its own and a pace that spreads it over the day (below).
- Credits on the map: the sources panel (`site/sources.mjs` "delfi-krefeld" and "transitous", the latter linking
  transitous.org/sources) and the photo's corner (`feeds.json` "credit": "DELFI e.V., GTFS.de, CC BY 4.0. Real time:
  DELFI e.V., CC BY-SA, via Transitous (transitous.org/sources)"), OpenStreetMap as on every page.

## Building the timetable

```
python3 -I scripts/fetch_routes.py krefeld            # with TRANSIT_DATA=<a folder outside the repository>
python3 -I scripts/transit.py <gtfs.de nv_free zip> krefeld 20261208
```

(`scripts/fetch_transit.py krefeld` does both, downloading into `TRANSIT_DATA`.) The box is
`[[6.47, 51.27], [6.7, 51.43]]`, the kinds tram, Stadtbahn (route type 1: U70, U76) and bus. Result (7 days from Tue 8
Dec 2026): 1,306 stops, 75 lines, 365 courses, 3,692 trips on a Tuesday (041 206, 042 219, 043 140, 044 150, U76
108: the same as the feed's own count for that day), 227 of the 365 courses on OpenStreetMap's own route lines (the
others, mostly variants and the regional buses, from stop to stop). The feed gives no line colours: SWK's red for its
trams and buses, Rheinbahn's red for the Stadtbahn (below). The real-time index holds no trip ids: Transitous's are
not the timetable's.

## Live

`relay/rail.mjs` `RAW["de-krefeld"]`, `GET /raw/de-krefeld`: Transitous's `map/trips` for the city's box, from a
minute ago to four minutes ahead (`zoom=16`, `precision=2`: about 15 KB with some 200 stretches in the evening),
handed on as it came for every Krefeld map together, only while a map asked in the last minute and a half. The user
agent: `tiny-maps-relay/1.0 (maps.nenaj.at; +https://github.com/marselnenaj/tiny-maps)`.

**The cap and the pace.** At most 700 readings a UTC day (`budget`), counted in the relay, failed ones too. After each
reading the pause before the next is worked out anew: `max(60 s, seconds left in the UTC day / readings left today)`
(`budgetGap`). So the relay reads every minute while the budget allows (someone looking from 18:00 UTC on: every
minute, about 360 readings), slows down evenly when it gets tight (someone looking all day: every 2 min 3 s, 86,400
s / 700), and never runs out before the day ends. With the budget spent (only possible at the very end of a day) it
makes no request until the next UTC day and answers 503 `{"error": "budget"}` once its last reading is over five
minutes old; the map then runs on its timetable at once, as Zagreb's does without its relay, and asks again after
ten minutes. The count lives in memory: a relay started in the middle of a UTC day (a restart, an update) counts
that day's share up to its start as spent (started at 12:00 UTC: 350), and the pace never runs ahead of that share
(with the minute's pause it is at most 700 minus the minutes left in the day), so restarts never give a day more than
700. The relay of the app on one's own computer (`local/serve.mjs`) leaves Krefeld out unless started with
`TRANSITOUS=on`, so no copy of it spends Transitous's requests under the project's name; Krefeld runs by its timetable
there. `/health` shows `raw.de-krefeld.today` (readings this UTC day), `budget` and `every` (the pause now, in
seconds). `scripts/test_rail_relay.mjs` simulates two busy days, an evening, a day of failures and days with four
restarts: never over 700 a day, never two readings within a minute, a reading in the last five minutes of a busy day.

**Matching** (`site/rt.mjs` `transitousFeed`). Transitous's trips are DELFI's, the timetable gtfs.de's: other ids. A
trip in view is the one of its line (leading zeros left out: "041" and "41") whose stretch leaves one of its stops
(within 200 m) at its time there (within 90 s) and reaches its next stop likewise, so a trip the other way at the same
stop at the same time is never taken for it. Anywhere on its course, so a trip far behind its timetable is found where
it really runs. Its delay is Transitous's (expected arrival minus its timetable) at the next stop of the stretch it runs
on now, else of the last one it ran. A trip without real time in the reading is drawn by the timetable, not marked live (`{plan: true}`, in
`vehicles.mjs` as Wien's trips without a reading). The map asks the relay every minute; the relay answers from its last
reading.

**Measured** (one reading, Tue 8 Dec 2026, 21:49 local time): 52 trips running in the box by the timetable (12 trams,
40 buses), 22 of them matched with real time (4 trams, 18 buses); of the 30 trips Transitous had real time for in the
box, 22 matched (the rest: a ring line starting and ending at one stop, and trips mostly outside the box). Delays
read: -60 to 540 s (a tram 9 minutes late, found three stops behind its timetable). An earlier reading at 21:20 had real time for 5 of 21 tram
stretches and 33 of 52 bus stretches.

## The map

- Vehicles (`site/vehicles.mjs` `LIVERY.krefeld`): SWK's red, `#E2001A`, the brand colour of swk.de's own stylesheet
  (its theme `[data-theme=swk]`, `--colors-brand: 226 0 26`, read 8 Dec 2026; not measured on a vehicle), roofs light
  grey. Trams: the low-floor Flexity shape (SWK runs Bombardier Flexity Outlook cars; its last high-floor M8 are not
  modelled). Buses: the 12 m and the articulated bus, 70 to 30 (an estimate). The U70 and U76 are Rheinbahn's: the
  high-floor E2 with its trailer stands in for its Stadtbahn cars, in Rheinbahn's red, `#E10025` (the `theme-color`
  of rheinbahn.de).
- Stops: a tapped tram stop shows the next hour's departures per line and destination from the timetable, the live
  ones in green and shifted by their delay (`feeds.json` "deps", as Zagreb's); the Stadtbahn with the trams.
- Routing: none (the capitals' pages have no Öffi planner).

## Deploying (not done with this change)

1. The train relay on the VPS: copy `relay/rail.mjs` to `/opt/rail/relay/`, add `api.transitous.org` to the unit's
   `--allow-net` (docs/trains-europe.md, "Deploying the train relay"), `systemctl daemon-reload`, restart
   `rail-relay.service`. No new variable. Check: `curl -sI -H 'Origin: https://maps.nenaj.at'
   https://rail.nenaj.at/raw/de-krefeld` gives 200 `application/json`, and `/health` lists `raw.de-krefeld` with
   `today` and `every`.
2. Then the site (`scripts/deploy.sh`). Before the relay knows Krefeld, the map's question gets a 404 and Krefeld runs
   by the timetable.

## Not verified

- Whether Transitous minds this use without being asked: the relay keeps under the figure its policy names, which it
  names for other endpoints.
- The SWK colours on the vehicles themselves (only the brand colour of SWK's site), the bus mix.
- Real-time coverage over a whole day: one reading was matched (more would have cost Transitous requests).
- A trip read live once keeps its last delay (and stays marked live) when a later reading has no real time for it.
- The U70 and U76 on the map close up (the Stadtbahn kind), and the Krefeld offline pack (not built).
- The 51 translations of "Öffis in Krefeld, live" follow those of Zagreb's line, with Krefeld's name per language.
