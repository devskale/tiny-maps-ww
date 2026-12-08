# Aircraft over the map

Live aircraft over every map: small models at their real height, the airline's colour on the tail, the callsign as a
badge from zoom 9, a card on tap, and an arrivals and departures board in an airport's card. Design: Bogen file
"tiny vienna" (szjbxk3gj6), page "Flugzeuge".

The positions come from open ADS-B networks, read by one small relay (`relay/air.mjs`) that every visitor shares. No
visitor asks an ADS-B service directly, and nothing runs through the Cloudflare Worker (its 100,000 requests a day
are nearly used, and a reading every few seconds per visitor would use them up).

```
ADS-B network  <-- at most 1 request/s for everyone --  relay/air.mjs  <-- every 2 to 8 s per open map --  site/aircraft.mjs
(adsb.fi, adsb.lol)                                     (VPS or Pi)                                       (in the browser)
```

## Sources (checked 2026-12-05)

| Source | Licence and terms | Attribution | Limit | Key | Re-serving through a relay |
|---|---|---|---|---|---|
| **adsb.fi** open data, `opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm}` | "for personal, non-commercial use only"; no licensing, selling or renting of the data ([terms](https://github.com/adsbfi/opendata), README of 2026-05-17) | "cite adsb.fi and include a link to our home page" | 1 request/s per address; invalid requests can block the address for a while | none | not forbidden, not explicitly allowed: a public website may not count as "personal" |
| **adsb.lol**, `api.adsb.lol/v2/point/{lat}/{lon}/{nm}` | ODbL 1.0 for the API and all data it publishes ([OpenAPI](https://api.adsb.lol/api/openapi.json)) | the ODbL notice (no exact credit line asked) | 500 requests a day per address without a key (header `x-ratelimit-limit: 500, 500;w=86400`, checked), adhoc key 1,000/day, feeder key 7,200/day (personal use); paid tiers from 6,000/day | optional | not addressed; ODbL generally allows it with attribution |
| OpenSky Network | live product or automated system "requires a previous written agreement, even for non-profit"; no passing data on ([terms](https://opensky-network.org/about/terms-of-use)) | | 400 credits/day anonymous | OAuth2 | **no** |
| airplanes.live | paid plans from USD 25/month, "personal, non-commercial use" ([terms](https://airplanes.live/terms-of-use/)) | | | yes | no free route; 403 to a plain request |
| adsb.one | API repository archived on 2026-04-29, points to airplanes.live | | | | 403 |
| ADS-B Exchange | "Community API" USD 10/month for 10,000 requests, non-commercial | | | yes | paid |

Radius: both adsb.fi and adsb.lol answer up to 250 nautical miles around a point. Nothing free gives the whole world
in one answer.

Coverage: neither network publishes coverage per city. Around Vienna both see plenty (one reading on 2026-12-05 in 60
nautical miles round VIE: 39 aircraft from adsb.fi, 38 from adsb.lol, including the aircraft taxiing at VIE, so
there are feeders on or near the field; a live run of the relay held 691 aircraft after 25 s with the Vienna and
Austria regions read). For the other capitals coverage was **not checked**.

**Chosen:** adsb.fi as the primary source (the only free one with a rate of a request per second), adsb.lol as the
fallback (taken only when adsb.fi failed three times running or refused, for five minutes, at most 400 requests a day
by default so the 500 of an address are never reached; with a key more: `ADSBLOL_KEY` is sent as the `api-auth`
header, a name not verified against adsb.lol's documentation). At 400 a day the fallback reads a region about every
3.6 minutes, so during an adsb.fi outage aircraft show for half a minute and then fade until the next reading.
**Before going public, ask adsb.fi in
writing** whether a free, ad-free, open-source map site counts as "personal, non-commercial"; if they say no, run on
adsb.lol with a feeder key (an own receiver on the Pi: then also more data for Vienna) or a paid tier.

Credit on the cards: "Daten: adsb.fi" linked to https://adsb.fi (or "adsb.lol (ODbL)" linked to https://adsb.lol when
that is the source), and "standing data (CC0)" linked to the repository below.

### Routes, airlines, airports

[vradarserver/standing-data](https://github.com/vradarserver/standing-data), CC0 1.0, updated almost daily:

- routes per airline: `routes/schema-01/{first letter}/{ICAO code}-all.csv`, or `{code}-{first digit of the number}.csv`
  for airlines with more than 10,000 routes (Ryanair: `R/RYR-3.csv`); columns `Callsign,Code,Number,AirlineCode,AirportCodes`,
  airports hyphen-separated in flight order
- airlines: `airlines/schema-01/airlines.csv` (`Code,Name,ICAO,IATA,...`)
- airports: `airports/schema-01/{first char}/{first two}.csv` (`Code,Name,ICAO,IATA,Location,CountryISO2,Latitude,Longitude,AltitudeFeet`)

The relay fetches a file only when it sees an airline's callsign (one file at a time, a second apart, kept a day).
Callsign routes are often wrong (`RYR73TJ` is listed as `EGSS-LEBL`, but on 2026-12-05 it came down towards Vienna), so
a route is shown only when it fits: the aircraft within max(50 nautical miles, a fifth of the leg) of the leg's great
circle, heading towards the leg's end, not climbing over 1,000 ft a minute near the leg's end (nor sinking as fast
near its start), and the right way round when it is landing at or taking off from an airport.
adsb.lol's `POST /api/0/routeset` (callsigns with their positions; "x-quota: free" in its OpenAPI spec, ODbL) serves the
same data: its source (github.com/adsblol/api) loads `routes.csv.gz` from vrs-standing-data.adsb.lol and describes the
routes as "Data by https://github.com/vradarserver/standing-data/", with a plausibility flag like our check. It would
add no route we lack, so it is not used (checked 2026-12-06). Where standing data has no fitting route, see "Routes
without a route file" below.

`relay/airports.json`: 46 airports (Austria's six, the European capitals' main ones) from the same standing data,
with their runway numbers and time zones added by hand (the Austrian six checked: 11/29 and 16/34, 15/33, 17/35,
08/26, 08/26, 10/28; the others from memory, a wrong one only weakens the landing check there); German names for the
Austrian ones.

### Arrivals and departures

Vienna Airport has no open API; data.gv.at has no flight data from it; its website terms forbid automated reading
("Jeder automatisierte Zugriff auf die Website ... ist ausdrücklich untersagt") and its flight information is OAG's
(copyright). So the board is worked out from the ADS-B positions, in the relay (a page that just opened has no
history):

- **landing** ("in 4 min"): within 20 km, on the line of one of the runways (track within 15 degrees of
  a runway direction and of the bearing to the airport), below a 3 degree glide path plus 300 m, coming down; or
  its checked route ends there and it is below 3,500 m and sinking within 50 km. The time is distance over speed.
- **landed**: it was landing (or in the air close by) and is now on the ground there; or it vanished below 150 m
  within 5 km of the field.
- **taxiing** ("rollt"): first seen standing or taxiing there, moving, and not landed in the last 25 minutes.
- **taken off**: on the ground there before, now in the air; or first seen climbing away low within 30 km (the time
  then estimated back from distance and speed).

The relay keeps an hour of this per airport. VIE's region can be read all the time (`AIR_ALWAYS=wien`, about a
request every 2 s, half the budget), so its board has history whenever someone opens it; other airports have
history from when someone first looked at their region. A board never waits for route files: it shows the routes
already known, the rest are looked up in the background. The card says plainly: worked out from positions, not a
timetable, times are estimates, a callsign is not always the flight number.

## The relay (`relay/air.mjs`)

Deno, no dependencies. Next to it: `airports.json` (the 46 airports with boards), `grid.json` (the world grid),
`world-airports.json` (3,242 airports with scheduled service, OurAirports, public domain, written by
`scripts/air_airports.py`), and for tests only `synth.mjs`.

- **Fast regions** (fixed, so answers can be shared): `wien` (60 nm round VIE, every 2 s), `at` (250 nm round the
  middle of Austria, every 6 s), and 22 European capitals (200 nm, every 15 s). Wanted only by a close view: zoom 5
  or closer and a view radius at most six times the region's (a world or continent view would otherwise want all 24
  at their rates, three times the budget), or `AIR_ALWAYS`.
- **World grid** (2026-12-06): 272 fixed circles of 250 nm (`relay/grid.json`, `scripts/air_grid.py`). Laid out in
  hexagonal rows 232 nm apart between 56 S and 72 N (the farthest point of a kept circle is 231 nm from a kept
  middle), and kept where they cover land with one of the world map's 386 cities, land in a busy box (USA, Europe,
  East Asia, India, the Gulf ...), a busy sea lane (North Sea, Mediterranean, Gulf of Mexico, Caribbean, East and South
  China Sea, Persian Gulf ...) or one of 12 remote hubs (Anchorage, Honolulu, the Canaries, Mauritius, Guam ...):
  272 of 955. Empty ocean, the polar caps, empty deserts and tundra are left out. Each has a prior weight (cities,
  capitals, busy boxes); the relay then learns each circle's traffic from its readings (half old, half new), so one
  that keeps coming back empty is soon read seldom.
- **Demand and budget**: still one request per `AIR_GAP_MS` for everyone (the VPS: 2,000 ms, half adsb.fi's limit).
  A fast region that is due goes first. In the gaps a grid circle a view covered in the last minute: in the view's
  box and within its radius of its middle (the client sends `c=lon,lat` and `r=km`, capped at 8,000 km: on the globe
  only the side turned to the viewer), not read in the last 6 s, not lying 150 nm deep inside a fast region that is
  read; the one with the most time since its reading times its traffic times how near the view's middle it lies (1 in
  the middle, 0.3 at the edge). Never read or 10 minutes old: before all others. For a view over 5,000 km round
  (the whole globe), one circle per 10 degree square, the busiest: the answer holds one aircraft per square anyway.
  Nobody looking: no request. The fallback (adsb.lol) only ever reads the fast regions, never the grid.
- **Riding along** (`ride=hex`): the aircraft's fast region is wanted at its rate; outside them its grid circle is
  read at most every 3 s and weighs thirty times more.
- **Kept between readings**: every aircraft is kept and moved on (`moveOn`): along the great circle its track starts,
  or towards its destination when its checked route is already known and it heads there (no route lookups for
  that); climbing or sinking at its rate for two minutes at most, never below 2,000 ft (unless lower), never past its
  destination; a low descent (under 3,000 ft) not past 30 s; standing on the ground it stays. Gone after 270 s (90 s on
  the ground), or after 60 s once a circle that had it was read again without it (25 s when low near an airport:
  it landed or dropped below the receivers).
- **A worldwide source** (none yet): `GLOBAL` holds the interface (`fetchAll()` every 60 s at least, only while some
  view wants a grid circle; it then stands in for the grid). An OpenSky adapter is written and switched off: nothing
  calls it unless `AIR_GLOBAL=opensky` is set and `--allow-net` names its host; its licence for a live product is
  pending.
- **Routes ahead of time**: every aircraft with an airline's callsign gets its route worked out in the background as
  soon as it is seen (again after a new reading, at most once a minute), from the standing-data files already held;
  a missing file is fetched as before, one a second, by priority (an open card, aircraft handed out lately, then the
  rest), at most three waiting at a time for the background, 600 files kept. On the first view the relay warms the
  common airlines' route files (AUA DLH RYR EZY WZZ EWG ... UAE QTR) and the airport files of Europe, the Gulf and
  North Africa: about seventy files, a second apart.
- **Answers**: `GET /air?b=west,south,east,north&z=zoom&c=lon,lat&r=km[&ride=hex]` the aircraft in that box (far
  out, below zoom 8, one per square, the one shown before kept; at most 800), with `ap` (the airports the rows name:
  IATA, city, name, place) and `al` (the airlines' names). `GET /air/board?apt=` or `?lat=&lon=` an airport's board
  (with `avinor` at Norway's airports), `GET /air/flight?hex=` as before plus `trail` (its way over the last half
  hour: [time, lat, lon, ft], a place every 8 s or sooner in turns, 240 at most) and `usual` (below), `GET
  /air/trace?hex=` its earlier flights today, `GET /air/find?q=&c=lon,lat` the search (below), `GET /air/health` (with `grid`: circles wanted and the age of each).
- **Row**: `[hex, callsign, type, registration, lat, lon, altitude ft (null on the ground), ground speed kt, track,
  vertical rate ft/min, seconds since the position (0 when the relay moved it on), class S/R/N/W/H, state
  "L:"/"D:"/"G:" (going around) + ICAO or "", ground height m, seconds since the real reading, route "FROM-TO" | "-"
  (none fits) | "" (not known yet), take-off seen (s) or null, 1 when that take-off was worked out, expected landing
  (s) or null, usual landing time today (s) or null, with no callsign now its last airline callsign and when (s),
  the airframe's learnt airline (three letters) or null, its transponder code while the reading is at most a minute
  old or null]`. The columns after the 14th are new; an older client ignores them, a newer client copes without them.
- **Take-offs and landings per leg**: a new leg at an airport starts when the airframe is on the ground there 20
  minutes after it took off from there, or comes in to land there 10 minutes after (BUD-X-BUD-TLV kept its first
  take-off); a take-off is sent only while it can belong to the flight now (not older than the route at 150 m/s and
  an hour more).
- **The airline of an airframe**: the airline callsign prefixes each transponder (hex) sent, a sighting a callsign
  and at most one an hour (also the callsigns in an adsb.lol trace), each weighing half after three weeks; over 80 %
  of the weight and two sightings make it the airframe's airline (`ownerFrom`), kept 90 days. A new owner (a sale,
  a merger) after its newest three sightings on two days, the old one as `was`; one day under another callsign (a
  wet lease) changes nothing and shows as "betrieben von". A live callsign always wins. `callsigns.json` (the last
  callsign per hex, three days) and `owners.json` are kept in `AIR_STATE_DIR` next to the day files.
- **Earlier flights today** (`/trace`): adsb.lol's `/1/trace/full/{hex}` (readsb's trace format) through the relay,
  once per card, kept ten minutes, at most `AIR_TRACE_PER_DAY` (400) a day, and never when adsb.lol says fewer than
  100 of the address's 500 are left: the fallback keeps those (`AIR_FALLBACK_PER_DAY` now 100 by default, was 400).
  All requests to adsb.lol in a day together (fallback, traces, searches) stay within `AIR_LOL_PER_DAY` (450): the
  three budgets alone add up to 650.
  Each stretch in the air is a flight (split on the trace's new-leg flag or a gap of 20 minutes while low); its
  airports the world airport nearest its last point on the ground before (first after), or its first (last) point
  when low. Checked on one real trace (an A350-1000 in cruise: the stretch before has no airport, so it is left out)
  and on made-up ones; ODbL, the card credits "adsb.lol (ODbL)".
- **An aircraft's day** (`/trace?hex=&paths=1`, the page's "Tagesverlauf"): the same trace fetch (the same ten
  minutes, the same budget: `/trace` and `/trace?paths=1` share one cache entry) also answers `day`, every flight of
  the trace with its way simplified (Douglas-Peucker to 200 m, 300 places a flight, 2,000 a day, `[lon, lat]`), the
  flight under way included (`now`), its airports with their places, and `last`, where the trace last saw the
  aircraft. `/trace` without `paths` answers exactly as before. The page draws the flights of the viewer's day as
  lines (earlier ones muted, the one under way in the airline's colour), the airports as dots with their times, and
  credits "adsb.lol (ODbL)". The search (`/find`) lists under `seen` the aircraft the readings no longer hold (where
  each was when it left them, kept 36 hours, 60,000 at most, `lastseen.json` in `AIR_STATE_DIR`), those known only by
  registration (`owners.json`), and a US registration's address worked out from the N-number (the FAA's order,
  checked against 19 pairs adsb.fi sent); nothing is fetched for a search, the trace only when the day is opened.
- **Usual times**: the take-offs and landings the relay sees (board airports: from the boards, not worked-out ones;
  other airports: ground to air or back between two readings at most 90 s apart, within 6 km of a world airport),
  per callsign, with the route it had then; no extra request. Kept in memory for 21 days and, with `AIR_STATE_DIR`,
  in a file a day (`events-YYYY-MM-DD.ndjson`), those older than 45 days deleted, read back at start. A usual time
  only with at least three on the same route in the last 14 days, their spread (median distance from the median)
  under 15 minutes; the same weekday's when there are three in three weeks; a new schedule once its newest three all
  lie over half an hour away on one side (two: none yet); one late day changes nothing. A go-around is no landing.
- **Avinor** (NLOD 2.0): `https://asrv.avinor.no/XmlFeed/v1.0?TimeFrom=2&TimeTo=6&airport=OSL` per airport, only
  while someone looks at its board, every three minutes at most, kept: planned and new times, cancelled, departed,
  arrived, matched to what the relay saw by callsign (IATA flight number to ICAO by the airlines file). For OSL and
  Norway's other airports in the world list; each board says "Flydata fra Avinor", the words Avinor's terms ask for, with a link to avinor.no.
- **METARs** (NOAA Aviation Weather Center, public domain): the airports' QNH for the cockpit's altimeter below the
  transition, when the aircraft sends no pressure of its own (readsb's `nav_qnh`). Not per visitor and not per flight:
  a ride along (`/flight` with `path=2`) marks its start, its destination and the airport its altimeter goes by as
  wanted for half an hour; every wanted airport not asked for in the last 20 minutes goes into one request
  (`https://aviationweather.gov/api/data/metar?ids=LOWW,EDDF&format=json`, up to 100 stations), at most one every 5
  minutes, with the relay's own user agent (the API: 100 requests a minute at most, a user agent of one's own asked
  for). `altim` comes in hPa (also for American stations: KJFK's A3023 as 1023.8); inches are converted all the same,
  and without it the report's Q or A group is read. The airport (`metarAirport`): the start while climbing within
  100 km of it, the destination while coming down or within 60 km of it, else the nearest within 30 km below
  10,000 ft (8 km on the ground), else the start within 100 km, else the destination. `/flight` sends
  `metar: { icao, qnh, t }` (hPa, the observation in s) while the observation is at most two hours old, else null; a
  page from before ignores it. The cockpit shows `nav.qnh`, else below 10,000 ft and on the ground the METAR's QNH,
  unmarked; STD above as before. A failed request (also a host not in `--allow-net`) waits for the next slot and
  breaks nothing. `AIR_METAR=off` switches it off; with made-up or recorded traffic it asks nothing. Checked in
  `scripts/test_air_metar.mjs` (a recorded answer, `scripts/test_air_metar.json`, and the cache on its own clock).
- **Go-arounds**: an aircraft that was landing and climbs away low and close is marked "G:" for two minutes, counted
  neither as landed nor as departed, and not learnt as a landing.
- **Model class**, **replay**, **ages and ground tracks**: as before. `AIR_SYNTH=world` plays made-up traffic (9,000
  flights between 95 hubs, `relay/synth.mjs`) in adsb.fi's form, for tests and screenshots: no network.

### Routes without a route file (2026-12-06)

Low-cost airlines fly with alphanumeric callsigns (WZZ7EH, RYR4AB) that standing data often lists stale or not at all.
In the 2026-12-06 recording (24 min over Central Europe, 920 airborne airliners: an airline callsign and a regional,
narrow or wide body; a sample every 2 min) 79.6 % of the samples had a checked route; of the rest, 12.6 % of all had a
callsign standing data does not list and 7.8 % one whose route did not fit (WZZ 71 %, WMT 62 %, EJU 62 %, EZY 49 %
with a route; DLH 92 %, AUA 98 %). Three things fill the gap, all in `relay/air.mjs`:

- **The start the relay saw** (`deps`, per aircraft): where it last stood or rolled (within 5 km of a world airport),
  took off (the boards' take-offs and the ground-to-air changes elsewhere), first climbed out low (within 25 km,
  under 4,000 ft above the field, climbing away from it: estimated) or where its trace's flight under way started (the
  card asks adsb.lol for the trace anyway; /flight waits for that answer when the card asked). It counts as the
  flight's start while the aircraft is in the air, not longer than the way from there at 100 m/s plus half an hour,
  flying away from there; the next landing ends it. A checked route whose start lies over 30 km from a start seen
  (not an estimated one) is dropped. Kept a day in `deps.json` in `AIR_STATE_DIR`. An estimated start counts as a
  guess ("vermutlich aus"), never as seen, and teaches no route. In the recording the start seen matched the checked
  route's start in all 262 samples that had both.
- **Flights seen whole**: a start seen (not an estimated one), then a landing (or a reading on the ground) at another airport in a plausible
  time for the way between, is learnt as the callsign's route: an "F" event in the day files (`{c, k: "F", a, t, f,
  o}`; a relay from before ignores them, the usual times look at "L" and "D" only). For seven days the newest flight
  seen whole under a callsign is its route wherever it fits (the same check as standing data), before standing data.
  None in a 24-minute recording; checked on made-up days in `scripts/test_air_routes.mjs` (taken off in Vienna, on
  the ground in Palma, the next day after a restart the same callsign over northern Italy gets VIE-PMI; heading back
  it gets none).
- **The destination guessed** (`guessRoute`), only for /flight, never as a route: no moving along it, no landing told
  by it, no usual times, not in the rows. The hypotheses are the legs of the airline's network (every leg in its route
  files the relay holds, weighed by how many callsigns fly it, plus its flights seen whole) and every airport it serves
  with the start unknown (weighed by its share of the network, and the take-offs and landings seen there); an airline
  with no network known gets the world's 3,242 airports. Each is scored by the track and the way flown in the last 25
  minutes pointing at the destination (a heavy-tailed score, at least 15 degrees wide: airways bend, the true
  destination was often 20 to 30 degrees off the track), the distance from the leg's great circle (5 % of its length,
  30 km at least), the height against the distance left (coming down: about 3 nautical miles per 1,000 ft above the
  field, the top of descent rule; level, or climbing to the cruise level its flight management system sends: not
  closer than that), the kind's usual stage (a wide body under 2,500 km, a regional over 1,500, a narrow body over
  4,500 km weigh less), and a start seen keeps only its legs. The share of all weight on the best destination, with a
  fixed weight for "somewhere else", is its certainty `p`; climbing out under 10,000 ft gives no destination (Geneva's
  departures to Lisbon first head for Zurich). Shown from `p` 0.7 (0.6 until 2026-12-07: against nine days of real landings a guess between 0.6 and 0.7 was right
  in only three of four); the start guessed the same way from 0.7. Worked
  out only when a card asks, kept while the reading and the start are the same; for an airline whose route files go
  by the callsign's first digit (RYR, WZZ, EZY, EJU) the first card fetches the other nine as well (a second apart as
  ever, then kept with the other files); until they are there /flight sends no guess and says `pending` (the card asks
  again in five seconds), a part of the network would make a guess look surer than it is. `/flight` waits at most 1.5 s
  for a trace the card asked for. `/health` counts the flights seen whole (`flights`).

`/flight` sends, when there is no checked route, `seenFrom` (`{icao, iata, name, city, lat, lon, tz, t, est}`, `est`
when not the take-off itself) and `guess` (`{to, p, from, pf}`, `to` or `from` null when not sure enough, null when
neither is), and `routeSeen: true` when
the checked route comes from a flight seen whole; a page from before ignores them. The card then says "Ziel
vermutlich Palma" with a small "geschätzt" tag, and under it "Gestartet in Wien · 10:42" (the time only when the
relay saw the take-off) or "vermutlich aus Wien"; with neither, "Route nicht bekannt" as before, now only once
/flight has answered (no flicker from it to the guess). Four new texts in all 53 languages.

Measured with `scripts/air_route_eval.mjs` (the recording played through the relay on its own clock, the route files
from a local copy of standing data, no network; the truth is the checked route of callsigns that have one, with that
callsign's own legs taken out of the network first, or a landing later in the recording). The aircraft are split in
two halves by transponder address and both are reported; the weights were chosen while looking at both, so there is
no held-out set and the numbers are likely a little better than on another day. A sample every two minutes, so one
aircraft counts several times:

| | Half A (tuned on) | Half B |
|---|---|---|
| Guesses shown, right: cruise | 362/380, 95.3 % | 320/363, 88.2 % |
| climb (above 10,000 ft) | 83/90, 92.2 % | 48/51, 94.1 % |
| descent | 279/303, 92.1 % | 247/276, 89.5 % |
| all | 724/773, 93.7 % | 615/690, 89.1 % |
| shown at all (of the samples with a truth) | 28.4 % | 26.0 % |

Without a checked route, the guesses shown were right against the landing seen later in 36 of 41 samples (11
aircraft). The low-cost airlines alone fare worse than the whole: right in 302 of 361 shown samples (84 %; WZZ 35/41
from 10 aircraft, RYR 116/142 from 35, EJU 20/27, WUK 30/38, PGT 29/31, EWG 12/17), shown for about a fifth of them.
The start guessed (pf 0.7 or more, or estimated; no start seen) was right in 1049 of 1090. Overall: a checked route or
a shown guess for 84.8 % of the samples (was 79.6 %; WZZ 70.7 % to 78.0 %), with a start seen 86.1 %, with a start
guessed 88.4 %. The certainty is the limit: at
`p` 0.5 a third of the samples would get a guess, 87 to 88 % of them right; at 0.3 nearly 60 %, three in four right.
The flights seen whole are not in these numbers (24 minutes), nor is the trace's start (offline). In the Frankfurt
recording (22 min at the airport, 32 airliners in the air) every one without a checked route had its start seen or
estimated. Card stills: Azerbaijan Airlines AHY074 over Carinthia, "Ziel vermutlich Baku" (local replay).

### Routes learnt from adsb.lol's history (2026-12-07)

The case that started it: BCS238P (European Air Transport, a 737-800 freighter) flew Leipzig to Porto in the morning
and then Porto to Linz; the card said "Ziel vermutlich Leipzig". Standing data does not list BCS238P, the network
guess pointed at Leipzig (p 0.65 to 0.67: Leipzig lay 0 to 15 degrees off the track for most of the leg, Linz 23 to
30) and so did the return-flight rule (back to where the last leg came from). But BCS238P flew Porto to Linz on Monday
23 and Monday 30 November too, each time with another aircraft: a weekly callsign, not an aircraft's rotation. Its
real points of 2026-12-07 through `route()` with a table of the days before: LPPR-LOWL (learnt) every five minutes
from the take-off at 08:21 to the approach into Linz at 11:19; without the table no route at all. The
relay's own flights seen whole could not know it (it sees a whole flight only where someone looks, and keeps them
seven days, exactly the gap).

**The source**: adsb.lol publishes every day's traces of every aircraft it saw as GitHub releases
(`github.com/adsblol/globe_history_2026`, "made available under the Open Database License", about 3 GB a day in two
parts, published about 04:30 UTC the next day). No account, no key, no quota.

**The builder** (`relay/air-learn.mjs`, a systemd timer once a day on the relay's server): reads the day before's
archive as a stream (the tar read as it comes, never stored; non-trace files skipped), runs the relay's own `legsOf`
on every trace with an airline callsign (`ABC1...`), and keeps each flight with both ends: callsign, from, to,
take-off. A flight in the air at midnight UTC is finished from the next day's trace (its first flight began in the
air). A flight whose time does not fit the way (faster than 350 m/s, slower than 100 m/s and an hour: a gap in the
trace taken for one flight) is left out: 1.6 % of 2026-12-06's flights, 2.5 % of those over midnight. Files in `AIR_STATE_DIR`: `learnt/YYYY-MM-DD.json` per day (`legs: [[hex, callsign, from, to, off, on]]`,
`open: [[hex, callsign, from, off]]`), `learnt-routes.json` (per callsign `[[from, to, times seen, last take-off,
weekdays]]` over the last 21 days, older day files deleted) and `learnt-status.json` (the last run). Fail-safe: every
file is written to a temporary name and renamed; a run that fails (the archive not out yet, a broken download, fewer
than 1,000 traces) writes only the status, so the table from before stays; the next run (06:20 and 13:20 UTC) tries
the missing days of the last two again. One real day (2026-12-06): 49,415 traces, 45,021 airline flights
(3,420 finished over midnight), 52,616 callsigns over two days, a 2.5 MB table, 75 s (download included) and up to
390 MB of memory.

**The relay** reads `learnt-routes.json` at start and whenever it changes (looked at every ten minutes):

- `route()`: after its own flights seen whole and before standing data, the callsign's learnt legs, those flown on
  today's weekday (UTC) first, then the newest; taken where the aircraft fits the leg (`fitsLeg`, the same check as
  standing data), not when it was seen starting elsewhere (over 30 km away) and not the wrong way round at an
  airport. Such a route is a checked route like the others (moving along it, landing told, usual times). Where the
  two disagreed on the days measured, the learnt leg was right 85 times and standing data 14.
- `guess()`: with the start known, the callsign's learnt leg from there weighs in the network as much as all its other
  legs from there (three at least), for when the position did not fit it as a route.
- `/flight` sends `routeSrc` ("seen", "learnt" or "sd"; a page from before ignores it) and the card then credits
  "adsb.lol (ODbL)" beside the other sources. `/health` sends `learntRoutes` (days, newest day, callsigns, and the
  builder's last run: `ok`, `at`, `error`).

**Measured.** On nine days of the archive (2026-11-22, 23, 27, 29, 30, 12-03 to 06; Europe; flights by the same
`legsOf`), each test day predicted only from days before it (test days Friday 12-04 and Sunday 12-06):

| Flights standing data had wrong or missing | covered | right |
|---|---|---|
| the callsign's learnt leg from the same start, as such | 54 to 67 % | 90 to 91 % |
| the same, where it fits the aircraft's position (`fitsLeg`) | 61 to 72 % | 95 to 98 % |
| the same weekday a week before only | 42 to 48 % | 94 % |
| the same aircraft's earlier legs from that start | 45 to 56 % | 26 to 30 % |
| the same aircraft after the same previous stop | 10 to 13 % | 63 to 65 % |
| back to where the last leg came from (the return rule, within 20 degrees) | 14 to 20 % | 72 to 90 % |

Along the way (the start known, a sample at shares of each flight over 150 km): today's guess at `p` 0.6 showed the
right destination by a fifth of the flight for 16 to 17 % of these flights, 72 to 80 % right that early; with the
learnt routes and the learnt leg in the guess, from `p` 0.7, for 64 to 72 %, right 94 to 98 % throughout, a wrong one
after the right one in 0.7 %. The certainty against real landings, the guess alone: `p` 0.6 to 0.7 right 74 %, 0.7
to 0.8 85 to 87 %, 0.8 to 0.9 92 %, over 0.9 98 %; with the learnt leg 0.6 to 0.7 is 90 %. So the guess shows from
0.7 now (was 0.6) and the return rule is gone.

The 24-minute recording (2026-12-06) through `scripts/air_route_eval.mjs`, judged against where each flight really
landed (`EVAL_TRUTH`: that day's file from the builder; 72 % of the samples, 674 aircraft) with a table from the days
before only (`EVAL_LEARNT`):

| | before | with the learnt routes |
|---|---|---|
| a checked route or a guess shown (all samples) | 83.6 % | 91.4 % |
| the same, samples with a real landing | 87.3 %, right 97.5 % | 95.4 %, right 98.1 % |
| learnt routes among them | - | 91.6 %, right 98.7 % |
| standing data's routes, right | 97.5 % | 82.3 % (the 3.3 % the learnt ones did not cover) |
| guesses shown alone, right (p 0.7) | 98.6 % (143) | 96.4 % (28) |

Not measured: history beyond 15 days; flights over midnight (the measuring days lost both ends of those; the builder
finishes them); flights adsb.lol does not see both ends of (the numbers count only flights it saw take off and land,
so the share covered is likely lower elsewhere). The scripts and numbers of the research are kept in
`/mnt/linux-data/tiny-maps-air-research/` on the PC; `scripts/test_air_learn_routes.mjs` checks the builder (a tar
split anywhere, long names, staging when prod is missing, the flight over midnight, a broken download keeping the
table, 21 days) and the relay (learnt before standing data, the weekday, the start, `/flight`, `/health`, the guess).

ODbL: the card names adsb.lol (ODbL) where a route is learnt, the README lists the archive, and the derived table's
method is this file and `relay/air-learn.mjs` in the public repository (ODbL 4.6 lets the method stand for the
derived database).

Other sources looked at (terms read 2026-12-07): OpenSky's flights are only from the day before and need a written
licence for any live product; Linz Airport's website board may not be reused without written consent; Vienna has
no open API found (the permission request is still a draft); Schiphol, Fraport, Finavia, Munich, Zurich and
Flightradar24 could not be verified; EUROCONTROL's flight data is for research only; the free tiers of aviationstack,
AeroDataBox, FlightAware and Aviation Edge exclude this use (non-commercial or personal, no redistribution);
OpenFlights' routes end in 2014; adsb.lol's routeset is standing data again.

### The route from the take-off (2026-12-06)

The relay's trail is only what it read itself, in the areas someone looked at: a flight from Bangkok to Frankfurt
opened over Vienna drew its flown part from Budapest on. Now:

- **The way before the trail, from the trace**: whenever the relay reads an aircraft's adsb.lol trace (`/trace`, which
  the card asks for anyway, within `AIR_TRACE_PER_DAY`), it keeps the flight under way's places (`pathOfLeg`: a place
  every 90 s or 1,000 ft, 900 at most) for that flight, until it lands, a day at most. `GET /air/flight?hex=&path=1`
  (the card) sends them as `before` (the trail's form, only those older than the trail's first place) when the trail
  begins over 50 km from the start's airport or above 5,000 ft; it waits up to 2 s for a trace the card has asked for
  and asks adsb.lol nothing itself. `path=2` (flying along, which does not ask for the trace) lets it ask once, within
  the same budget; one trace per aircraft serves every visitor (kept ten minutes, the way for the flight). A page from
  before asks without `path` and gets the answer as before. The card asks /flight again once the trace has answered.
- **Where there is still nothing** (no receivers over the sea or much of Asia, the budget spent, a relay without
  traces): the map draws the stretch from the start's airport (the checked route's, else the one the relay saw) to
  the flown part's first place as a thin dashed great circle rising from the field, and the route row of the card
  adds "Strecke davor geschätzt". It is never drawn over a stretch the trace has: it only fills from the airport to
  the first place known. The flown part ends where the aircraft is drawn and the dashed way ahead starts there, so
  the two meet.

Checked in `scripts/test_air_routes.mjs` (a made-up Bangkok to Frankfurt trace, eleven hours: `path=1` asks nothing,
`path=2` asks once and sends 310 places from 15 km off Bangkok, a second ask uses the kept way, 14 kB answer) and in a
local replay with a made-up partial trace for QTR76W (Doha, nothing over the Gulf and Iraq, then readings to Austria;
`AIR_TRACE_DIR=<dir>` plays traces from `<dir>/<hex>.json` for such tests): solid from Iraq over Ankara to Austria,
dashed from Doha to there and on to Montreal, the card saying "Strecke davor geschätzt".

### Finding an aircraft in the search (2026-12-06)

The map's search field (the magnifier, "/") lists aircraft above the places, at most six, each with its flight number
where one is known, callsign (else its last one, registration or address), type, checked route and height or "am
Boden"; a tap flies the map there (zoom 9 at least) and opens its card once the aircraft layer has it, as a shared
link does (Mitfliegen on the card as ever). Only with the aircraft on and a relay that answers `GET /air/find?q=&c=lon,lat`
(an older relay answers 404 and the field shows places only). The relay searches only the aircraft it holds now (the
fast regions and grid circles someone looked at in the last minutes): a search never asks adsb.fi or adsb.lol, and
falls under the same ten questions a second per address. It matches

- an IATA flight number (`OS 123`, `os123`, `LH 0400`, `W6 2345`): the airline's ICAO prefixes from standing data's
  airlines file (IATA column) plus groups set by hand (FR: RYR RUK MAY LDM RYS, U2: EZY EJU EZS, LH: DLH CLH DLA, EW:
  EWG EWL), and the number as the callsign's number without leading zeros. Low-cost airlines fly alphanumeric
  callsigns (WZZ7EH) that are not their flight numbers; standing data's route files list such a callsign's "number"
  as the callsign's own tail (`WMT0AN,WMT,0AN,...`), and no open source the relay uses maps them to flight numbers. So
  for a flight number of an airline whose aircraft send such callsigns, when none matches, its aircraft nearest the
  view come instead with a note saying so;
- a callsign or its start (`AUA123`, `WZZ7EH`, `WZZ` for all of them), a registration (`OE-LBA` or `OELBA`), a
  transponder address (`440a01`), an airport (`VIE` or `LOWW`: checked routes from or to it, and those on the ground
  there).

Exact matches first, then the nearest to the view's middle; ten at most. When a flight number, callsign, registration
or address finds nothing: "Nicht in Reichweite: die Karte kennt nur Flugzeuge dort, wo gerade jemand hinsieht." Two
new texts in all 53 languages. Checked in `scripts/test_air_routes.mjs`.

### What it needs to run on a server

Deno 2 on the VPS (or the Pi), the files of `relay/` (`air.mjs`, `airports.json`, `grid.json`,
`world-airports.json`; `air.mjs` changed on 2026-12-06 for the routes above, no new host, the same unit; later that
day for the METARs: one new host, `aviationweather.gov`, in the unit's `--allow-net`, and `AIR_METAR=off` to switch
them off), outgoing HTTPS to `opendata.adsb.fi`, `api.adsb.lol`, `raw.githubusercontent.com`, `asrv.avinor.no` and
`aviationweather.gov`, a writable state directory, and a public HTTPS name in front of it (`air.nenaj.at`, proxying to
`127.0.0.1:8790`, with `AIR_TRUST_PROXY=1`). As its own unprivileged user under systemd, with `StateDirectory=air`:
`deno run --allow-net=opendata.adsb.fi,api.adsb.lol,raw.githubusercontent.com,asrv.avinor.no,aviationweather.gov,127.0.0.1:8790 --allow-env --allow-read=/opt/air,/var/lib/air --allow-write=/var/lib/air relay/air.mjs`
with `AIR_PORT=8790 AIR_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at AIR_GAP_MS=2000 AIR_STATE_DIR=/var/lib/air`,
`Restart=always`. Check whether the unit sets `AIR_FALLBACK_PER_DAY` itself: the default is now 100 (the traces take
up to 400 of adsb.lol's 500). `ADSBLOL_KEY`, when there is one, is sent with the traces and the fallback. Memory:
the grid test with 9,000 synthetic flights held 2,800 aircraft in a 22 to 98 MB heap (200 MB RSS with the test
around it); up to 600 standing-data files come on top, not measured. Site side as before (`AIR_ONLINE`, CSP).

The learnt routes (2026-12-07): `relay/air-learn.mjs` next to `air.mjs` (it imports it) and the units
`relay/systemd/air-learn.service` and `.timer` (06:20 and 13:20 UTC): the same `air` user and `StateDirectory=air`,
`ProtectSystem=strict`, network only to `github.com`, `objects.githubusercontent.com` and
`release-assets.githubusercontent.com` (GitHub's release downloads), writes only to `/var/lib/air`, `MemoryMax=768M`,
`Nice=10`, idle I/O. About 3 GB in a day, nothing stored but the table. The relay itself needs no new host or flag; it
reads the table when it appears. Check `journalctl -u air-learn` ("learnt-routes: ok table ...") and `/health`'s
`learntRoutes`. To fill the table at once, the unit's command once by hand with `--back 7` (the last seven days,
about 20 GB, a few minutes; up to `--back 21`), else it grows a day a night.

### On your own computer

`local/serve.mjs` runs the same relay inside the portable app under `/air` on both of its addresses and names it on
the map pages (`data-air="/air"`), so no CSP change and no CORS are needed there. So the portable app now contacts
adsb.fi (and GitHub for the routes) by default, each user's copy for itself, but only while a map looks at aircraft
(no region is read always); `deno compile` takes `relay/` in by the import. `AIR=off` leaves the aircraft out; `AIR_REPLAY=file` plays a recording.

## In the browser (`site/aircraft.mjs`)

- Loaded once the map is at zoom 6 or closer (all Austria in view), on the world map at every zoom (from its least,
  1.2). Not while
  navigating, not while the page is hidden, not after a quarter of an hour untouched.
- **Readings**: the view plus a quarter on each side, snapped to a quarter degree (nearby views ask the same question
  and the relay answers it once); on the globe the bounds can run past 180 degrees or across the date line: such a
  view asks for the whole width, still one question (the relay thins it); every 2 s from zoom 9, 4 s from zoom 6, 8 s further out; after a failure less often,
  up to once a minute.
- **Movement**: each reading is a base (place at the relay's time minus the position's age, speed, track, vertical
  rate, and from the reading before: the turn rate and the change of speed). In between the aircraft flies on round
  the turn it is in (for at most 10 s and 60 degrees, on the ground 3 s), faster or slower as it was getting, at most
  25 s, slowing gently into that limit. The relay's clock is used, not the visitor's. A reading close to where the one
  before predicts is only partly taken (ADS-B positions scatter 10 to 20 m along the way). A new reading takes over
  from where the aircraft is drawn, at the speed, climb and turn it is drawn with, over 3 s (a height difference
  slower, up to 10 s): no jump and no kink in the speed. Any step against its way is held (it stands a moment, it never
  goes back). Over 3 km off: taken at once. Bank from the turn drawn, pitch from the path drawn plus the wing's angle
  of attack (more when slow). A reading older than the one it has is left out. On the ground a stale track is replaced
  by the direction it moved, and standing it keeps its heading. Gone from two answers or 30 s without a reading: it
  fades out. The motion has no DOM in it and is exported; `scripts/test_air_motion.mjs` runs it over a recording.
- **Runways** (`site/runways.mjs`: the relay's 46 airports, 99 runways from OpenStreetMap, ODbL, written by
  `scripts/fetch_runways.py`; centreline ends, width, numbers, field height; beyond those the world's 3,161 airports
  with scheduled service from OurAirports, `site/data/runways`, loaded near the view, see "Runways and field heights
  worldwide" below). From each reading: an aircraft in the
  air within 16 km before a threshold, within 22 degrees of the runway's heading, inside a widening cone round the
  extended centreline, below the 3 degree glide path plus a margin and not climbing is landing on it; on the ground
  on the runway rolling out or taking off (lined up, or speeding up); climbing away from where it took off, climbing
  out. Kept with looser limits once taken (parallel runways do not swap). Drawn: onto the centreline (fully from 4 km
  out, nothing at 15 km), the height onto the glide path (over the threshold at 15 m, fully from 3 km), the flare to a
  touchdown 400 m past the threshold, then along the runway a follower of bounded acceleration (braking at most 2.5
  m/s2, never backwards, slowing as a roll-out does when no reading comes; readings often say "in the air" for ten
  more seconds after touchdown) down to taxiing speed, and the line lets go as the heading turns off onto a taxiway.
  Take-off: the roll along the centreline, the nose up from 88 % of lift-off speed, the lift-off at the type's speed
  even before the readings say so (at most 25 m up until they do; on up if no reading comes), the climb with bounded
  acceleration, gear up from 40 m, the runway's heading until it turns. Taken and let go smoothly, never faster than
  the move it makes allows (about 40 % of its speed plus 6 m/s sideways); a go-around climbs out of the glide path.
  Helicopters never. The paving beyond a threshold (a displaced threshold's, a stopway: LOWS 299 and 241 m beyond the
  numbered 2,311 m) is kept apart: drawn, and a take-off may line up on it; the landing aims at the numbered end. The
  runways are also drawn on the map: at most airports the tiles have them only as lines, without surface, which the
  style did not draw. The aircraft module paves the runways of `site/runways.mjs` (paved ones only) in the aprons'
  colour with ICAO's centreline from zoom 14 (30 m stripes, 20 m gaps, as lines of their own from about 70 m beyond
  each threshold: a dash pattern scaled with the zoom and restarted on every tile); `piste-linie` in `site/app.js`
  draws the tiles' taxiway lines at about their width from zoom 12 (not their runway lines: a grass strip would look
  paved). That is a change of the base map at every airport, made for the aircraft; it can go without them. The
  runways, the taxiway paving and their markings lie over the streets (`airportStackBefore`): an airside road mapped
  across a runway or a taxiway no longer runs over it. The rest of an airport's paved ground: see "Airport paving"
  below.
- **Runway lights** (`site/runway-lights.mjs`, loaded by the aircraft module with its version once it has the
  runways; a custom layer of its own, `runway-lights`, under the aircraft, drawn with or without aircraft in view).
  The PAPI of both landing directions of every runway: four units in a row at right angles to the runway on its left,
  the first 15 m from the edge, 9 m apart, 410 m past the threshold (the app's glide path crosses the threshold at
  15 m and an airliner's cockpit eye is about 6 m above and 16 m ahead of its wheels: that eye's 3 degree line meets
  the ground there; at most 30 % of the runway's length on short ones). Each unit is white above its angle and red
  below it as seen from where the camera stands right now, read back from the view's matrix (in the cockpit the
  captain's eye, in the chase view the chase camera): the ICAO settings for 3 degrees, 3.5, 3.17, 2.83 and 2.5 from
  the runway outward (the highest nearest the runway, as ICAO and the FAA have it), so on the path two white outside
  and two red by the runway, above all white, below all red; the change over 0.1 degree, pink in between. Each beam
  faces its own approach (full within 10 degrees of the centreline and from 0.5 to 10 degrees up, gone by 30 and 25):
  from behind only the unit's box shows, from the side or high above its lens faintly. At dusk and night (the sun at
  the airport under 4 degrees and sinking, out by -4; the same formula as the cockpit's light, copied, the cockpit
  module is too big to load for it) also the edge lights, white, every 60 m 1.5 m outside the paving, and a light every
  3 m across each end, green seen from before the threshold and red from the runway (one fixture for both). Drawn as
  small bright boxes (a metre for the PAPI, 35 cm for the others) with a glow that keeps a least size on screen (a core
  of 2.2 CSS px for the PAPI, 1.3 for the others), so a PAPI still shows 4 to 7 km out on final; tested against the
  map's depth, writing none. Only from zoom 12.5 or with the camera under 2.5 km, only for the airports within 25 km of
  the camera or 8 km of the view's middle; positions and colours worked out per frame in JS, one instanced draw.
  On the globe (the world map below zoom 12, where the cockpit lies 6 km out on final) their places are blended from
  the flat map's and the globe's as MapLibre blends its tiles; the angles are the flat camera's (the earth's curve over
  7 km lowers a PAPI 4 m, 0.03 degree). Not drawn: approach lights, centreline and touchdown zone
  lights, the yellow last 600 m of the edges, the real PAPI places (OpenStreetMap rarely has them). `?test`:
  `__papi()` lists each unit near the camera with its angle and share of white, `__lightStats` the time per frame,
  `__lightsSun = -10` makes it night, `__lightsOff` switches them off. Measured 2026-12-06 (headless Chromium,
  software GL, the cockpit on final to VIE 29): 0.08 ms per frame for VIE's 16 PAPI units by day, 0.09 ms for its 320
  lights at night; the frame interval with them on and off within the noise (64 to 71 ms either way).
- **Exterior lights** (`site/aircraft-lights.mjs`, loaded with the aircraft module's version beside the shapes; drawn
  in the aircraft layer's own frame after the models, one instanced draw of screen-facing squares for all of them).
  Where: read once off each detail model's corners by material (the wing's tip, leading and trailing edge, the tail
  cone, the fin's top and middle, the fuselage's top and belly line a few metres behind the wing root, the nose gear),
  the wing root's leading edge from the tip along the sweep and down the dihedral. Which, per family: navigation
  lights red left, green right (each into its sector, dead ahead to 110 degrees out, a few degrees across the nose
  softly), white aft on the tail cone (on Boeings on the wingtips' trailing edges); red beacons on top of the fuselage
  and under the belly (on the fin's top for ATR, Dash 8, CRJ, ERJ, RJ, business jets, light aircraft and helicopters;
  none under light aircraft and helicopters), a soft rotating pulse; white strobes on the wingtips and, on airliner
  jets, the tail cone, a double flash on Airbus (A220 included), single on the others; landing lights in the wing
  roots (light aircraft and helicopters: the nose), a bright wide glow straight ahead and only the lit fixture from
  the side; taxi and two turn-off lights on the nose gear (only with the gear down); the fin washed with light at
  night (airliners, from zoom 13). When, as crews switch them: beacons from the first movement in the readings
  (ground speed over 0.5 m/s, push-back included) until three minutes standing on the ground (one first seen
  standing is parked, engines off); strobes on a runway (the runway logic's take-off, roll-out or touchdown, or the
  taxiway network's runway stretch) and in the air, off once off the runway; landing lights on the runway with
  engines running and in the air below 10,000 ft; taxi and turn-off lights taxiing over 1.5 m/s and on the runway;
  logo light at night below 10,000 ft with engines running; navigation lights always. Each eased over a quarter
  second. Timing: per aircraft a cycle of 1.1 to 1.25 s and its phase from its address (no two in step); per cycle
  the strobes' flash (two for Airbus, 0.13 s apart) and one beacon pulse half a cycle later, top and belly taking
  turns (far out, below zoom 13, every pulse on the top one): at most three pulses a second per aircraft, measured
  over its lights' levels read every 25 ms of the lights' clock (`__lightsT`, `__airLightsOf`). A pulse that began and is already
  fading by the next frame is shown at its peak in it, so the layer's 10 frames a second far out miss none; close up
  (zoom 12 and more) a flashing beacon or strobe keeps the layer at 15 frames a second at least. Reduced motion
  (`prefers-reduced-motion`, read live): strobes and beacons glow steadily. Brightness: the sun at each aircraft's
  place (the cockpit's formula, worked out once a minute per aircraft), night from 4 degrees down to -6; by day the
  strobes still bright, the rest subtle. The map has no night style, so a light is a near-opaque core in its colour,
  white-hot in the middle, with a halo that tints what lies behind as well as adding to it; a least core of 1.35 to
  1.7 CSS px, the glow capped at 7 px round below zoom 9, growing to 70 px by zoom 13. Depth: close up (zoom 13 and
  more) tested against the map and the models (a belly beacon behind the fuselage, a light behind a hangar), moved a
  little towards the camera so the surface it sits on does not cut it; far out on top of the layered planes. On the
  globe placed by the same `place()` as the models (`PLACE_GLSL`, shared), without the facing rules. Not drawn: the
  lights' beams on the ground, wing scan lights, the aircraft flown along with in the cockpit view. `?test`:
  `__airLightsOf(hex)` an aircraft's levels last frame, `__airLightStats` the time per frame and the lights drawn,
  `__lightsT = s` sets the lights' clock (frame strips), `__lightsSun` as for the runway lights, `__airLightsOff`
  switches them off. Measured 2026-12-07 (headless Chromium on the GPU, AMD RX 6900 XT through ANGLE/Vulkan, 800
  replayed aircraft drawn at night at zoom 8.6, about 4,330 lights): 0.41 to 0.55 ms per frame for the lights (their
  JS and the upload; two runs of 8 s each), the aircraft layer 2.0 to 2.6 ms per frame with them off and 2.4 to 3.4 ms
  on; 86 aircraft at zoom 11.5 tilted, 485 lights: 0.12 ms.
- **Height**: the relay's height above the sea (the satellite altitude less about 150 ft of geoid, else the
  barometric one corrected by the crew's pressure setting: on 2026-12-05 at 1037 hPa the barometric altitude read
  about 650 ft low, an aircraft rolling out at VIE reported -50 ft) minus the height of the ground under it as the
  page knows it: the field of the runway holding it on an approach or roll, else the nearest airport's within 40 km
  (all of it from 25 km in, less and less out to 40 km), else what the relay sent (its own 46 airports, sea level
  elsewhere; the map is flat). The card shows the same height. Drawn true up to 1,000 m, above that 40 % of the rest (a jet at 11 km is drawn
  at 5 km, below the camera of a tilted city view).
- **Models**: 330 ICAO type codes onto 41 procedural models with real length, span and fuselage diameter (A319,
  A320, A321 and their neo; 737-700, -800, -900 and MAX; A220; E175, E190, E195 and E2; CRJ and Fokker with rear
  engines and T-tail; Dash 8-400, ATR 72 and ATR 42 high-winged with six-bladed propellers; A330-200/-300, A350-900/
  -1000, 777-200 and -300ER, 787-8/-9/-10, 767, 747 with its hump and four engines, A340, A380 with its double deck;
  three sizes of business jet; Caravan, Cessna 172, PA-28, DA40, PC-12, TBM; twins as a DA42 and a King Air; light
  and medium helicopters with main and tail rotor); other types by the relay's class. Engines under the wings at their
  span share, on the tail or on the nose; T-tails where true; winglets in the airline's colour; cabin windows and
  windscreen; propellers and rotors turning (blades over a faint disc, in the fragment shader). The gear folds into its
  bay below 300 m near an airport and on the ground (fixed on light aircraft and helicopters). The origin is the
  ground under the main gear, so it rotates about the wheels and stands on the ground. Each model also in a plain
  version (no gear, windows, pylons) used while it is under 70 px long; 55,730 corners in all (16-bit indices, checked).
  White with a light belly, the airline's colour on the fin, an ink outline about 1.5 px wide, the sun as on the
  vehicles. Real size close up; further out at least 20 to 40 px long by class. A soft shadow as long as the model and
  as wide as its wings, fainter the higher it flies, and in a tilted view a dashed line from the shadow up to the
  aircraft. All drawn instanced: per model in view two draws (outline, body), plus shadows and lines, one buffer
  upload a frame, written straight into one array.
- **Globe**: the world map is MapLibre's "globe" (the sphere up to zoom 11, blended into the flat map between 11 and
  12, flat from 12). Its custom-layer matrix then takes the unit sphere, not Mercator (until 2026-12-06 the aircraft
  were drawn through it in Mercator units: shrunk to nothing near the globe's middle, so none showed). On the globe
  each instance is placed on the unit sphere at its height (relative to the view's middle, for float precision) and
  carries its longitude and latitude, from which the vertex shader takes east, north and up there; between zoom 11
  and 12 the same point on the flat map is blended in by the projection's share, as MapLibre blends its tiles. An
  aircraft behind the globe's horizon (the projection's clipping plane) is left out. The badges are drawn at the
  screen place the models' pass worked out, flat or round. Far out on the world map the least size shrinks to 60 % at
  zoom 2 (the whole globe is a few hundred pixels wide then). Checked against `map.project` with aircraft standing
  on the ground: 0 px off on the sphere, at most 1.5 px while it blends (zoom 11.5 to 11.9, also tilted). Cost about
  as flat: 0.52 ms CPU a frame for 215 aircraft drawn at zoom 7 on the world map, 0.48 ms for 206 on the Austria map
  at the same view (a replay with 400 cloned aircraft, headless Chromium with software GL).
- **The aircraft in focus far out**: the one whose card is open, followed or flown along with keeps one steady size
  far out (31 px from zoom 9 out, whatever its class; blended back to its class's own from zoom 9 to 12). Below zoom 9
  (not while flying along) the view round it is calm: the other aircraft thinned to one per 96 px square of the screen
  and drawn at 55 %, and while its page element shows none inside its ring and 8 px more. Further out
  than zoom 11 (to where the world's city tags reach) it is a page element over the map instead of a model in it
  (`placeMark`): its outline from above (the model's plan, as the shadow has it) in white with a dark rim, laid onto
  the map by the screen's way along its nose and left wing projected as the layer projects it (heading, tilt, bearing
  and the globe alike), on a soft ring in its airline's colour, its callsign above in place of the badge. So the
  city pins, their tags and the place names, page elements and symbols above the canvas, no longer cover it, and the
  route stays under it. Placed in the layer's render from the frame's own pose (0 px from where the layer has it at
  every frame of a zoom ease while following), blended with the model over half a zoom step, left out while a photo is
  taken (that copies only the canvas). Taps pass through it. About 0.02 ms CPU a frame (headless Chromium).
- **Airline colours**: 90 airline codes by the callsign's first three letters, each its livery's colour (Austrian
  red, Ryanair blue, easyJet orange, Wizz magenta, DHL yellow, FedEx purple ...); the text on it is white where that
  reads at WCAG AA (4.5:1), else ink (`inkOn`). Used for the fin, the badge, the card's head and the board's badges.
- **Card**: the airline's colour as the whole head (the airline, the callsign, type and registration on it, in white or
  ink), no coloured edge. Under it the route: both airports' codes large with their city and name, the way flown as a
  bar with the aircraft on it (the share of the great circle flown), the take-off (seen by the relay, else worked out
  from the way flown at 85 % of today's ground speed, climbing out is slower) and the landing (the relay's when it is
  coming down, else the way left at that speed); every estimate says "ca.". No route that fits its course (the
  relay's checks): said so for an airline's callsign, with since when it is received; nothing for other aircraft.
  Then the live values and, folded away, its height and speed over the last half hour as two small charts. Design:
  Bogen page "Flugzeuge", "Flugzeug-Karte nach Airline" (desktop and phone).
- **Badges**: the callsign (else the registration, else the hex code) in white or ink on the airline's colour, an ink rim,
  from zoom 9; below zoom 12 only where it does not cover another. Drawn from one texture of 256 slots, a slot written
  when a new callsign shows.
- **Frames**: while aircraft are on screen about 30 a second (60 at the 60 fps setting), but never more often than the
  fastest of them moves a pixel (far out that is a few a second), at most 10 a second at the battery saver setting or
  with reduced motion. None while none is on screen. The vehicles' own frames come on top and share them.
- **Tap**: the nearest aircraft or badge within a finger's width (it is checked before the places' blips, after the
  vehicles).

Setting: "Flugzeuge auf der Karte" in the settings (on by default, shown only when a relay is configured), stored
as `tv-air`; the motion setting ("Bewegung der Öffis") applies to aircraft too. 25 new texts in all 53 languages, 11
more for the card's route and profiles (2026-12-06).

## Measured (local, replaying the 2026-12-05 reading, headless Chromium with software GL)

Frames the map drew per second, over 8 s, the view tilted south of VIE at zoom 11.4 with 13 to 14 aircraft drawn and
no transit vehicles in view (compare the numbers with each other, not with a phone: software GL tops out near 14
frames a second at this size, so the 30 and 60 settings could not be told apart here):

| Window | Aircraft | Setting | Frames/s | Aircraft drawing, CPU per frame |
|---|---|---|---|---|
| 1440 x 900 | on | 30 | 12.9 to 13.6 | 0.06 to 0.07 ms |
| 1440 x 900 | on | 60 | 12.5 to 13.6 | 0.05 to 0.11 ms |
| 1440 x 900 | on | battery saver | 10.5 to 10.7 | 0.05 to 0.07 ms |
| 1440 x 900 | off | 30 or 60 | 0 (the map stands still) | 0 |
| 1440 x 900, all Austria (zoom 7, 18 drawn) | on | 30 | 1.3 (paced by pixels moved) | |
| 480 x 320, zoom 11.4 (8 drawn) | on | 30, 60, battery saver | 5.6 to 5.7 (paced by pixels moved) | 0.05 to 0.09 ms |

The first frame with aircraft takes about 90 ms (the models built, the shaders compiled). Never backwards: every
aircraft's place sampled 10 times a second for 20 s across eleven readings and their blends (1,791 steps): no step
against its heading over 0.5 m, no jump; the hold that prevents it acted in 52 to 65 frames.

### 2026-12-06: runways, turns, models

Recordings: 25 minutes of adsb.fi answers round VIE (0:26 to 0:51, 750 answers, 12 aircraft, one landing on 29, no
take-off at that hour), and a synthetic one (`scen1`, 7 aircraft: landings on 29, 34 and 11, take-offs from 29 and 16,
a go-around, a circling E195) with ADS-B's faults: 6 m scatter, 25 ft steps, height bias of up to 60 ft, the ground flag
3 s late, ages 0.1 to 1.5 s, every seventh answer 4 s old, gaps of 12 to 14 s over a touchdown and a lift-off.
`scripts/test_air_motion.mjs` at 30 and 60 fps over both: no step backwards, no jump, on the ground on the runway always
within its width and between its ends. Without scatter the drawn speed of the circling E195 stays at 110 m/s except
where its turn reverses (up to 126 m/s for a few seconds); with the 6 m scatter 99 to 125 m/s; a real 777 in cruise
240 to 260 m/s (true 251). The real A319: over the threshold at 15.6 m, touchdown 400 m on, braking at most 2.5 m/s2.

Aircraft CPU per frame, the original and the new code back to back with 700 aircraft (a synthetic reading), the
machine busy (load 60 to 70 on 32 cores, so all numbers are higher than on 2026-12-05):

| View | Original | New |
|---|---|---|
| 1440 x 900, zoom 8, 700 drawn | 1.8 to 2.0 ms (3.4 forced) | 2.9 ms (4.3 forced) |
| 1440 x 900, zoom 10 tilted, 227 drawn | 0.9 to 1.0 ms (0.6 forced) | 1.7 to 3.0 ms (2.2 forced) |
| 480 x 320, zoom 8, 131 drawn | 0.3 to 0.9 ms (0.4 forced) | 0.6 to 1.0 ms (0.6 forced) |

Frames per second as fast as it can draw were within the noise of each other (2.7 and 2.7 at zoom 8). The motion
alone (Deno, 600 aircraft at 60 fps): 0.58 ms a frame, about 1 microsecond an aircraft; taking in a reading of 600
aircraft 2.8 ms. Building the models, once, on the first frame with aircraft: 47 to 136 ms (55,730 corners, 2.4 MB).
`scripts/test_air_motion.mjs` passes on both recordings at 60, 30, 2 and 1 frames a second, also with every answer
handed over twice (a client polls more often than the relay reads a region; a repeated answer is no new reading).

### 2026-12-06 (later): the world, the card, flying along

In the browser:

- **Readings far apart**: the page sends the view's middle and radius. A row the relay moved on comes with the age
  of its real reading: the aircraft fades from 30 s (to 40 % at about five minutes), and a reading kilometres from
  where it is drawn is blended in slowly, never faster than 60 % of its speed backwards, so it never goes back nor
  stands (an 8 km correction: never under 40 m/s, no step back).
- **On final**: on a runway's approach it flies on down the approach for up to two and a half minutes without a
  reading, still descending, to touchdown and roll-out (it stopped after 25 s and stood in the air); a reading after
  a gap there is blended in; the never-backwards hold lets an aircraft in the air creep on at a third of its speed.
  On the ground off a runway's roll a reading is carried on a few seconds only, easing to a stop.
- **Go-arounds**: a reading on short final that climbs, stands higher or speeds up releases the glide path at once;
  the drawn height never moves more than 15 m/s faster than the reading's climb or descent unless a runway's line
  holds it fully. The card says "Startet durch in ..." or "Durchstarten".
- **Shadow**: each model's own outline from above (fuselage strips, wings and tailplanes from its sides out, the
  engines' parts ahead of the wing, a rotor's disc faint), pieces that do not overlap, straight under the aircraft,
  turned with it, drawn twice (core and a wider fainter edge; the higher, the softer); after the models, depth tested.
- **Route on the map**: for the aircraft whose card is open (switch "Route auf der Karte", remembered in
  `tv-air-route`, on by default) or that one flies along with: the flown part (the relay's trail and the page's own
  readings) as a ribbon four pixels wide in the airline's colour at the heights flown, with lines down to the ground
  now and then; the rest to a known destination dashed along the great circle, climbing to a cruise level when it
  climbs, coming down on 3 degrees. Pieces of one strip mesh, flat or on the globe as the models.
- **Card**: whole at once from the row (route, airline, take-off, landing, usual time); /flight only adds the
  profiles (asked ahead when the pointer rests on an aircraft), their line keeps its place. A take-off not seen by the
  relay is worked out from a typical speed for the kind (780 km/h jets, 500 turboprops, 250 small and helicopters,
  plus 4 minutes), not from the ground speed (on final it made a 2 h 30 flight 7 h 50). Against the usual landing
  time: "voraussichtlich 15:12 · ca. 20 min später als üblich" (or "pünktlich wie üblich" within 5 minutes) with a
  "?"; nothing when the relay is not sure. "Heute schon geflogen" from the trace (the viewer's today only).
- **Card, redesigned** (Bogen, six states): what it does now first and large ("Landet in Frankfurt in 1 min",
  "Steigt nach dem Start in Wien", "Reiseflug", "Startet durch in Wien", "Parkt in Paris"); under it "aktualisiert vor
  3 s" from the real reading's age, ticking (amber over 20 s "vor 40 s, letzte Messung", red past 2 min "keine
  aktuellen Daten"); the route as one calm row; the values in a quiet grid (parked: no climb or course, the last
  landing from the trace); the times; "Transponder 2000 · Kennung 3C6444", 7700 "allgemeiner Notfall" red (and the
  badge's rim red), 7600 "Funkausfall" amber, 7500 "widerrechtlicher Eingriff". Without a callsign the airline comes
  from the airframe ("laut letztem Flug (AFR1234, 08:40)", "laut früheren Flügen dieses Flugzeugs").
- **The cabin's sound** (`site/cabin.mjs`, WebAudio only, no sound files): engines by type and phase (turbofan roar
  and whine, the neo's buzz, a wide body deeper, a turboprop's blade-pass drone, a business jet's whine, a rotor's
  thump; spool-up, cruise, idle, reverse on the roll-out, the A320ceo's PTU bark), a cabin hum, the two-tone chime,
  announcements at the real phases with only known facts through a PA filter (German or English pages; others the
  chime only), and in the cockpit view the autopilot's disconnect cue on final and height callouts as tones. Quiet;
  off with the map's sound switch and the strip's own button. Not yet listened to on real speakers.
- **Mitfliegen** (fly along): from the card (Mitfliegen, Cockpit, the side view) or a link `#...&flug=hex&mitfliegen`
  (`&cockpit`). The camera follows where the model is drawn (`air.poseNow`, a frame ahead), its heading eased:
  behind and above it, further back the faster and higher it flies; in the cockpit (model not drawn; round the view
  the family's cockpit from `cockpit(cockpitFamily(model))` in site/aircraft-shapes.mjs, the windscreen open, the
  camera's middle moved up into it, speed, height, heading and climb on the flight display, where to, how far and the
  track on the navigation display; on a phone cropped round the captain's displays, which end above the buttons); or
  beside it. The map's own drag and zoom are off meanwhile; a drag looks round. A strip at the top (callsign in the airline's
  colour, phase, route with progress and times, height, speed, course), the views, the route switch and Aussteigen at
  the bottom (Bogen, page "Flugzeuge"). Gone from the readings: out after 4 s with a note; not while readings drawn
  behind are still to be played, and a landing whose readings stop on the runway is played on to a stop (see "Flying
  along to the end of a landing").

Measured (made-up world traffic, the relay on a clock of its own, `scripts/test_air_grid.mjs`, 10 minutes each, gap
2 s): every view at most one request per 2 s (0.50 a second), never closer; nobody looking: none; adsb.fi refusing
during a world view: 2 requests in 10 minutes, none to adsb.lol for the grid.

| View | Requests (fast / grid) | Circles wanted | Interval median, p90, traffic-weighted | Readings shown, median / p90 age |
|---|---|---|---|---|
| Globe over the Atlantic (z 2) | 0 / 300 | 99 | 3.1, 4.8, 2.1 min | 88 / 216 s |
| Globe over Asia (z 2) | 0 / 300 | 76 | 2.1, 3.5, 1.9 min | 72 / 156 s |
| Globe over the Americas (z 2) | 0 / 300 | 64 | 1.8, 3.6, 1.2 min | 74 / 212 s |
| Globe at z 3, as the page asks it | 0 / 300 | 98 | 2.8, 4.8, 2.0 min | 80 / 206 s |
| Europe (z 4) | 0 / 300 | 35 | 50 s, 2.2 min, 42 s | 24 / 60 s |
| Central Europe (z 5.5) | 300 / 0 | 8 (left to the capitals) | - | 10 / 20 s |
| Austria (z 7) | 300 / 0 | 3 | - | 10 / 10 s |
| Vienna (z 10) | 300 / 0 | 0 | - | 2 / 2 s |
| Frankfurt (z 11, at two regions' edges) | 201 / 78 | 1 | 8 s | 2 / 4 s |
| New York (z 9) | 0 / 100 | 1 | 6 s | 4 / 4 s |
| Nobody | 0 | 0 | - | - |
| Globe with a ride along | 0 / 300 | 99 | the ridden circle 4 s | |

The globe's screenshots (`AIR_SYNTH=world`, headless Chromium) drew 108 aircraft over the Americas, 122 over Asia, 424
over Europe at zoom 2.6 and 508 at zoom 4. The route block of a card, from the tap to complete (replay round VIE, the
relay started 45 s before, six aircraft): median 10 ms, at most 0.7 s (was 32 ms and 2.4 s; aircraft near VIE had
their routes looked up in the background before as well, those en route did not). Flying along: the aircraft's drawing
0.08 ms CPU a frame (at most 2.2), 0.13 ms with the card open. Checks: `test_air_grid.mjs`, `test_air_learn.mjs` (17:
usual times with a late day, a new schedule, another route, round midnight; the relay learning over five days and
reading its state back; trace legs; Avinor's feed), `test_air_goaround.mjs` (VIE 29 and FRA 25C, readings every 2
and every 30 s: no touchdown, steps under 0.8 m a frame beyond the climb), `test_air_final.mjs` (readings every 10
s, every 30 s, none for 20 s, none after 8 km: never under 64 m/s in the air), `test_air_motion.mjs` (now fails any
aircraft standing in the air) on both recordings.

### On the ground: the taxiway network (2026-12-06)

ADS-B positions on the ground are tens of metres off and come seldom; drawn straight between them aircraft stood and
slid on the grass beside the taxiways. `site/ground.mjs` moves a ground aircraft along its airport's network:
`site/data/taxiways/<ICAO>.json` (OpenStreetMap, ODbL: taxiways, taxilanes, runways, stands' lead-in lines with their
heading, holding points; per airport 20 to 235 KB before compression, in decimetres from the airport), built offline
by `scripts/fetch_taxiways.py` for the relay's 46 airports; the site only serves the files, nothing asks Overpass when
a page is open. Ways that end a few metres short of another (a stand's lead-in line) are joined to it. Since
2026-12-06 (later) a file also has the taxiways' names (`r`, and `w` per edge); only LOWW and EDDF are fetched again
so far, the other 44 work without them.

#### Drawn a little behind real time (2026-12-06, later)

The first version guessed: between readings it ran on along the network and picked a branch at every fork. With
readings every 4 s at VIE it still took wrong exits ("er fährt da irgendwelche Ausfahrten"), turned round after
landing and rolled on past stops. Now nothing is guessed:

- What each edge is, from the network's shape for every airport (`buildGraph`, `cls`): taxiway, apron taxilane (or a
  taxiway named "TL ..."), a way off or onto a runway (a run of taxiway under 900 m between junctions that ends on a
  runway: exits, rapid exits, entries, crossings), runway, stand lead-in. Not by the name "Exit": at VIE OSM names the
  bends between the two parallel taxiways so.
- Each ground reading becomes a key on the way the aircraft took: the cheapest route from the last key (`route`: a
  metre of taxiway costs 1, taxilane 1.2, way to a runway 1.7, runway or lead-in 4 (a runway 1 when the way starts or
  ends on it), every turn over 35 degrees 0.25 m a degree; no U-turn: no turn over 135 degrees at a junction, over 100
  at speed; no detour over 1.6 times the straight line plus 40 m). The reading's place is chosen with the way: each
  edge within 60 m is scored by its distance, its angle to the track and its kind, plus half the route's cost beyond
  the straight line, so a reading beside a junction goes on the way the aircraft can come along.
- The aircraft is drawn at a time `tau` behind real time: 1.6 times the gap between its ground readings plus their
  age plus 3 s (5 to 30 s; at VIE 7 to 10 s). Between keys the distance runs as a cubic with the readings' speeds as
  slopes (never back); the drawn time runs at 0.6 to 1.35 times real time to keep the delay, up to 6 times where the
  readings show it standing (unseen); it never passes the last key: the aircraft brakes and holds there until the next
  reading. A standing aircraft is wound on in time at its place, and a reading that moves on gets its key after the
  drawn time.
- After landing the network takes the roll-out at the first ground reading after touchdown (the runway logic's
  roll-out, or simply the first ground reading after air ones: at VIE the runway logic sometimes called a landing a
  take-off), at any speed, from where the aircraft is drawn: 4 s guessed on along the runway braking at 2.5 m/s2,
  then the readings. The drawn time slows to 0.75 of real time over a few seconds, so the roll-out is drawn a little
  longer and gentler than the real one while the delay builds up, and the exit is known from the readings before the
  aircraft gets there: it turns off where the readings did, never rolls past it and never turns round on the runway.
  Rolling on the runway a reading counts on the runway rather than on an exit beside it. A reading behind where it is
  drawn on its own way is left out. When the network takes an aircraft from a free or runway-logic drawing past the
  exit it took (a page opened mid roll-out), it starts from the junction behind it (up to 80 m), as far along the exit
  as it had come, moved across over 3 s. Once the network has it, only a take-off roll (getting faster on a runway,
  not within 3 minutes of a landing) gives it back to the runway logic.
- Lining up (standing on a runway, or rolling on it over 13 m/s) the delay is worked off; the take-off roll goes to
  the runway logic from where it is drawn, blended into real time over 4 to 12 s (a slightly quicker roll). The hand-
  over sets the free prediction's last place to the drawn one too: before, the free prediction had already moved on
  to real time and "never backwards" pulled the aircraft there in one frame (a jump of up to 360 m at lift-off).
- Pushback: slowly (0.3 to 4 m/s) against the heading it reports (the relay sends the heading on the ground), from
  standing: drawn tail first until it stands again. A slow reading within 45 m of a stand: onto the stand, turned to
  its heading. Standing on a runway: lined up the way it faces. The nose turns at most 25 degrees a second.
- A reading after a long gap far along the network (over 400 m, or 40 s at its speed) starts it afresh there,
  blended over 5 s; one the network cannot explain is left out, the second running over 30 m off starts it afresh.
  After any gap over 20 s it sets off for the new reading only shortly before it (the wait skipped, unseen).
- Rows the relay carries on (a ground reading over 15 s old is sent again at the same place with the age 0 and the
  real age in the last column) are no new reading: taken as one, they put a key at "now" and squeezed the next real
  reading's way into a fraction of a second (drawn at up to 312 m/s). `scripts/test_air_real.mjs` sends rows as the
  relay does.
- The route ribbon's flown part (`flown()` in site/aircraft.mjs) is the way the aircraft was drawn (a place whenever
  the heading turned 3 degrees, the height changed 25 m or 15 s went by), after the relay's trail up to where the page
  started drawing it (its ground points put on the network, its heights eased into the drawn one over 4 km). Before,
  this page's readings were drawn into it: they lie ahead of the aircraft (seconds old, the aircraft drawn behind or
  braking), beside the taxiway and at barometric height, which drew the spike forward and back at taxi, take-off and
  landing.

#### Behind real time in the air too, near the ground (2026-12-06, evening)

The roll-out still went too far: the readings say "on the ground" up to 20 s after the drawn touchdown, and until
then the runway logic carried the aircraft on at the readings' approach speed (its brake limit never braked: a `max`
with the follower's own speed). Now the delayed playback reaches into the air:

- A reading that comes while the aircraft is drawn behind waits in `p.q`; `advance` plays it when the drawn time
  (real time less `p.dly`) reaches it. On an approach held by a runway's line, below 1200 m, the delay grows to 20 s,
  the drawn time running 8 % slower (unseen at approach speed); otherwise it shrinks, the drawn time 6 % faster; in
  cruise there is none (0.0 s above 3000 m in both recordings). So at touchdown the readings of the next 17 to 18 s
  are already there: the roll-out follows them, and the network takes it at the first ground reading with the delay
  it has, every later reading at once, so the exit it takes is known.
- After touchdown the drawn speed is never above the last reading's less 1.8 m/s2 (1.5 long bodies, 2.1 small) from
  2 s after it, and the follower never speeds up on the ground.
- Rolling on a runway with no newer reading, the network brakes on along the runway (4 s at a time) instead of
  holding there; a reading behind it on the runway lets it brake harder, one far ahead is reached along the runway.
- A take-off handed to the runway logic keeps the network's delay: the readings after the drawn time are played again
  (`p.rx`, the last two minutes of rows, `p.bh` of bases), the ground readings among them left to the runway logic;
  the delay is worked off in the climb. No catching up while lining up any more.
- The route ribbon's relay part (from before the page drew the aircraft): ground places only on a runway, on its
  centreline (the taxi part scattered over the apron, the V in the user's screenshot), no place turning back by more
  than 120 degrees, and climbing after a take-off never lower than the place before up to 2 km.

Vanishing for a moment (2026-12-06, late): a reading over 3 km from where the aircraft was drawn started it afresh
(no blend): it jumped, and the gear, judged by the drawn climb, came down and went up again. Now in the air it is
blended however far (up to 150 km) when it is drawn behind real time, flown along with, or above 3000 m; once the gear
is up in the air it comes down again only descending for some seconds (climb smoothed over 5 s) or on an approach held
by a runway. The aircraft flown along with is never counted missing from an answer, and the relay always sends it
(`ride=`), also outside the box asked: a replay check answered it 60 of 60 times from a box 100 km away (before 0 of
60). On the two VIE recordings: jumps in the air 0 and 2 (the 2 a reading 9 km off below 3000 m, not flown along
with), the gear down again while not descending 3 and 5 (was 23 and 12).

Roll-outs on the two VIE recordings (14 landings on runway 34, `--roll`): U-turns 0, back onto the runway 0, delay at
touchdown 17 to 18 s (6 s where the approach was short); the drawn exit against the readings' first place off the
runway p50 -68 / +17 m (14 m to 323 m early in 4 cases, where the drawn aircraft left the line in a blend); largest
acceleration within 15 s of touchdown p50 5.6 and 4.7 m/s2, of lift-off p50 4.5 m/s2. The drawn speed 500 m past the
drawn touchdown is still 5 to 15 m/s above the readings' (the drawn touchdown is 400 m past the threshold, the real
one often later). A still of a departure's card at VIE (local replay) shows the ribbon along the runway, no
apron zigzag.

Measured with `scripts/test_air_real.mjs REC.jsonl ICAO [--site DIR] [--sheets DIR] [--wrong]`: real adsb.fi
answers recorded on 2026-12-06 (VIE 10 nm and FRA 6 nm, each every 4 s, 22 min; and a second 24 min VIE recording),
played through the page's code at 10 frames a second, judged against the readings. Before = the round before
(2026-12-06, commit e2dd8bbc), after = now.

| VIE, 22 min, 36 aircraft | before | after |
| --- | --- | --- |
| drawn way to each taxiing reading (30 s before to 90 s after it), p95 / max | 13 / 57 m | 5 / 28 m |
| stretches of 30 m that no reading within 60 s shows | 19 | 8 |
| fastest drawn by the network (half second) | - | 77 m/s (a roll-out at touchdown speed) |
| U-turns / back onto the runway, 7 landings | 2 / 0 | 0 / 0 |
| back and forth (a half second's move against the one before) | 34 | 4 |
| rolled past a stop, max | 67 m | 0.3 m |
| pushbacks drawn tail first | 0 of 3 | 2 of 3 |
| heading rate max | 540 deg/s | 54 deg/s |
| ribbon off the drawn way p95 / max, height off max | 16 / 537 m, 108 m | 4 / 29 m, 2.5 m |
| largest acceleration within 15 s of touchdown, p50 / max | 5.5 / 51 m/s2 | 7.1 / 57 m/s2 |
| largest acceleration within 15 s of lift-off, p50 / max | 4.5 / 76 m/s2 | 4.5 / 59 m/s2 |
| delay while moving p50 / p95 / max | 0 | 10 / 21 / 56 s |
| holds (drawn standing while the readings at its time move) | 66 | 70, about 2 per aircraft |

Second VIE recording (24 min, 49 aircraft, 7 landings on 34): U-turns after landing 4 to 0, back onto the runway 0
to 0, back and forth 31 to 11, stretches no reading shows 20 to 8, rolled past a stop max 51 to 12 m, ribbon max 520
to 24 m, delay p50 7.5 s. FRA (readings on the ground 20 to 60 s apart): drawn way to each reading p95 170 to 23 m,
stretches no reading shows 50 to 22, U-turns after landing 2 to 1, back onto the runway 2 to 2, delay p50 20 s.

Stills of flying along at VIE with the route on (local replay of the recording): the ribbon comes along the entry
taxiway onto the runway and ends at the aircraft at line-up, climbs with it after lift-off, and follows runway 34 and
the exit after landing, without the spike.

`scripts/test_air_ground.mjs` (made-up readings) still runs; its "behind the truth" and the line-up and parking
checks are taken at the truth's moment and now count the delay.

#### Final approach, line-up and the hand-overs at touchdown and take-off (2026-12-06, night)

- On the final approach the runway logic captures the centreline once within 5 m (its offset damped out over 4 s and
  kept at zero while the runway holds it); the nose follows the drawn track there. Finals in both VIE recordings: 0 m
  and 0 degrees off from 2 NM in. The damping held the offset at zero even after the runway let go at the end of the
  roll-out, so the free place came back in one frame (the motion test's "440cab jump 28.8 m" and "4d22af jump 20.3
  m", from the same commit as the capture): it is now in proportion to the runway's hold.
- Lined up by the network the aircraft is drawn on the runway's centreline itself, the taxi rounding let go over the
  first 50 m on the runway; a take-off roll handed from there is held on that runway at once (taken off in both
  recordings within 1.5 m of the centreline from 50 m on, 20 take-offs). After lift-off the drawn height never goes down for 60 s
  (unless a fresh reading sinks over 2.5 m/s), after a drawn touchdown it stays on the ground for 60 s (unless a
  fresh one climbs over 4 m/s and is above 60 m).
- Touchdown, where the network takes the roll-out: the rounding of the taxi way's corners (a mean of places over a
  reach of 12 to 35 m, since the turns were drawn as arcs) held to the way's start drew the aircraft up to a quarter
  of that reach ahead of where the runway logic left it: a jump forward of about 6 m at every touchdown (22 to 47
  m/s2 within 15 s of touchdown, 5.6 before the arcs). A way begun rolling now goes on straight back before its start
  (not one begun standing: there the place would lie behind a short first piece). Older, from before the arcs: a
  reading behind the drawn place on the runway (the approach drawn behind is blended, not replayed) moves the drawn
  time on, up to 6 s, rather than braking hard to keep to it, and the key the roll-out's guess leaves is kept in the
  drawn time's speed (those two were the 14 to 25 m/s2 landings left).
- A flare's barometric blip (up to 1,500 ft a minute while losing speed fast, seen on two A320s at VIE 34) no longer
  counts as a go-around (one never slows down) and no longer lets go of the approach; that let go of the runway at
  touchdown and the aircraft sped up again on it. First seen in the air over the runway and gaining speed past the
  threshold is a take-off's climb, not an approach.
- Transponders that say "in the air" from the start of the take-off roll (an A320 at 42 kt and -100 ft at VIE): a jet
  or airliner turboprop below 78 kt at the field's height, after a ground reading, is still on the ground. With
  readings missing while it lined up, the network plays the aircraft on from the holding point onto the runway and
  30 m along it before the runway logic takes the roll (up to a minute), from the first reading ahead of it, not from
  the older ones at the holding point. That case at VIE: 20 m off the centreline before, 9 m with the first rule
  alone, 0.1 m with both.

| VIE, both recordings (22 and 24 min) | before | after |
|---|---|---|
| `test_air_motion.mjs` on the 2026-12-06 slice, 30 and 60 fps | 2 jumps (20 and 29 m) | ok |
| largest acceleration within 15 s of touchdown, p50 / max | 29 / 47 and 3.9 / 50 m/s2 | 3.9 / 5.6 and 3.9 / 4.0 m/s2 |
| largest acceleration within 15 s of lift-off, max | 19 and 224 m/s2 | 4.5 and 8.8 m/s2 |
| off the centreline from 50 m into the take-off roll, max | 1.1 and 20 m | 0.8 and 1.5 m |
| back and forth; ribbon points over 15 m off (max 17 m) | 3 and 9; 4 and 5 | 3 and 9; 5 and 1 |

The 233 m "off again after capture" of one final (4bcdee) was the real aircraft overshooting the localizer by 196 m
at 10 NM and coming back; the drawn one passed within 15 m of the centreline on the way through. Captured now means
10 s within 15 m (the readings: three in a row); measured so, the code before this round has 0 crossings and 8.6 and
7.7 m too: a change of the measure, not of the motion.

#### Spinning on the ground (2026-12-06, late)

Reported live: EXS45YF (A21N) turning in circles on the ground at VIE. Its relay trace has no places (one fetch, legs
only), so the case was looked for in the recordings and made up: `scripts/test_air_real.mjs` now counts the drawn
heading turning over 270 degrees within 60 s while the place moves under 30 m net. Found once at VIE (346185, an
A320 pushed back 120 s with a turn of about 250 degrees: 414 degrees in 60 s drawn), and in a made-up A21N standing
where EXS45YF stood with its readings scattered 15 m, 0 to 3 kt, any track (271 degrees on the code before).

- The way that may explain a reading is at most 1.25 times the straight line and 15 m while creeping or pushed back
  (under 3 m/s; 1.6 times and 40 m faster): the pushback's antenna swinging over to the next lane went round a block
  of stands, a 109 m way for a reading 40 m off, a circle drawn.
- Pushed back, or creeping with the way turning back on it (over 120 degrees off the nose), the heading turns no
  quicker than a radius of half the length allows (22 m for an A321); standing it turns only onto its stand, by
  under 20 degrees, or in its first half minute.

Spinning on the ground: 1 to 0 in the three VIE recordings, 1 to 0 in the made-up stand. The nose against the way
it moves (p95) 4.4 to 4.9, 7.9 to 8.3 and 16.6 to 20.4 degrees: an aircraft whose standing heading was wrong (none
read at the stand) now turns to its way over its radius as it starts, not on the spot.

#### The gear once up stays up (2026-12-06, late)

Reported: the gear came up after take-off and then retracted a second time passing 2,500 ft. Not in the recordings
as played (0 in 20 lift-offs), but at once when an aircraft is taken in afresh in the climb, as the page does after
missed answers or on opening, flying along anew: a new aircraft had no gear state, the "stays up" rule did not hold,
the gear was drawn down below 760 m (2,500 ft) near the airport and went up again there (`RENEW=40` in
`scripts/test_air_real.mjs`, the aircraft dropped and taken in again 40 s after lift-off: 11 of 12 and 5 of 8
departures).

- Taken in afresh in the air and not descending (nor on an approach a runway holds), or above 2,500 ft: drawn with
  the gear up at once, no movement, no sound.
- Once up it comes down only after descending for 4 s or more (smoothed under -1.5 m/s), on an approach a runway
  holds, or drawn on the ground for over 2 s (a frame's touch of the ground in the hand-overs around lift-off no
  longer counts).

Gear commanded down within 5 minutes of a lift-off: 0 in both VIE recordings, as played and with the aircraft taken
in afresh 10, 20, 40 or 90 s after lift-off (before, at 40 s: 11 of 12 and 5 of 8), 0 in the made-up EDDF departure; the gear down
at every drawn touchdown (7 and 6). The cabin's sounds follow p.gearDown and p.gearT, which no longer change on
such a re-take.

#### The gear down well before the touchdown (2026-12-07)

Reported: an aircraft landed and only then put its gear down. The gear came down in the air only with an airport of
the map's runways (site/runways.mjs) within about 15 km or a runway holding the approach; landing anywhere else it
waited until the aircraft had stood on the ground for 2 s and then ran its nine-second sequence on the runway.
Now it goes by the height over the field (the readings' ground, or the runway file's field height where one is near)
and the way the aircraft goes, as crews do it:

- Down on the way down below 2,000 ft (descending for 3 s, or on an approach a runway holds), and descending through
  1,000 ft at the latest; down stays down below 2,500 ft.
- Up with a positive climb over 50 ft (after a take-off, or going around).
- Taken in afresh in the air: low on the way down drawn down at once, else up at once (no movement, no sound).
- Fixed gear (light aircraft, helicopters) as before.

`scripts/test_air_gear.mjs` plays a 3 degree approach from 3,000 ft to VIE 29 and to a field without runway data
(readings every 2 and 15 s), one first seen at 800 ft on final, a Cessna 172 and a take-off: commanded down at
2,000 ft and fully down by 1,900 ft in every approach (before: at 2,493 ft at VIE, only after the touchdown at the
other field), down at once at 800 ft, up at 51 ft after the take-off and not down again. `test_air_ground.mjs`
(gear down again after lift-off: 0 in all twelve runs) and `test_air_real.mjs` on the VIE recording (also with
`RENEW=40`: 0 down again, 0 up at a touchdown) as before.

Still open: gaining speed past the threshold now turns an approach into a climb (needed for an aircraft first seen in
its take-off); a speed blip of a few knots between two readings in the flare would do the same, the 13 landings
recorded never did. A roll-out the network takes late still shows 56 m/s on the network (4bc8e2, first recording).

#### Flying along to the end of a landing (2026-12-07)

Reported: flying along with BCS238P into Linz, the ride ended on the runway right after touchdown: the transponder
went to standby (or the aircraft sank below the receivers), the relay carried the aircraft on for 25 s with its
touchdown speed and height (low near an airport: `MISSING_LOW`), and the page dropped it 30 s after the last answer
with it. Yet the aircraft is drawn about 20 s behind its readings on the approach, so readings were still to be played.
Now, for the aircraft flown along with only:

- Gone counts from the playback: while the drawn time has not reached its last real reading (`rideState().ahead`), or
  it flies on down a runway's approach below 600 m without readings (predict's "app"), the page keeps it, drawn in
  full, and the ride goes on. In the air elsewhere nothing changed (lost at altitude: out after fresh answers without it).
- The relay's carried rows (`real` over 15 s) are no readings for it while it lands or is on the ground: their guess
  flew it on at touchdown speed and held its speed on the runway.
- Once the drawn time has reached the last reading, nothing newer for 12 s, and it is drawn on a runway's ground at
  over 3 m/s, the landing is played on (`site/ground.mjs` coast): from where it is drawn and at its drawn speed along
  the runway's centreline, braking at 1.5 to 2.1 m/s2 (by length) to 21 kt for a rapid exit or 15 kt, off at the first
  exit it can make within that braking plus 0.4 m/s2 (12 kt through a sharp one), along it on the ways that turn least
  (at a T towards the stands) until 90 m and half its length from every runway centreline, and to a stop at 0.6 m/s2.
  The network draws it as any way with keys, at real time; reversers and spoilers as on a roll-out (now also while the
  network has it on the runway, so they no longer stow at the hand-over), the engines' sound and the strip from the
  drawn speed. Without the airport's network it brakes to a stop on the runway.
- A real reading again ends it where the aircraft is drawn (the way beyond cut, a key at the drawn place and speed),
  and is taken as any other from there.
- Stopped: the arrival's sounds (engines down, the seat belt sign, the door ...), then "{cs} ist gelandet, der
  Transponder ist jetzt aus. Mitfliegen beendet." in every language.
- Every landing, three hand-over glitches of the network found on the way: (1) where it takes the roll-out over from
  the runway logic with the aircraft drawn ahead of the first ground reading (the drawn touchdown earlier and faster
  than the real one), its drawn time now starts where the readings put the aircraft at the drawn place (up to 6 s on);
  (2) the key for the drawn place after the guess along the runway gave way lay 0.1 s after the drawn time and held
  the aircraft still for three to five frames (at 45 m/s); it now lies at the drawn time; (3) turning off the runway
  after a roll-out the corners' rounding came back at once, a step of up to half a metre; it is eased in over 40 m.
  AUA33QJ at VIE 34 (60 fps): the roll-out dropped from 90 to 9 kt and back to 80 within two seconds at the hand-over,
  now from 90 to about 50 within half a second.

`scripts/test_air_coast.mjs REC.jsonl ICAO HEX CUT [RESUME] [--no-net] [--no-ride]` plays one aircraft of a recording
as the one flown along with, its readings cut from CUT s on, the relay's carried rows as the relay sends them, at 60
frames a second. VIE 34 (2026-12-06 recording), cut at the first ground reading of AUA33QJ: the readings in hand
played to the end, the coast from 110 kt 17.7 s after the last reading, reversers stowed at 70 kt, off by B6 at 16 kt
(11 kt in its bends), stopped 106 m from the centreline 58 s later. Cut 8 s before touchdown, after two ground
readings, and RYR73TJ, QTR3M (B788): the same way (B5 or B6, 106 to 114 m from the centreline). Largest step change
from one frame to the next during the coasts 0.04 m, heading at most 22 deg/s, speed change over a second at most
3.6 m/s2. Without the network (`--no-net`): braked to a stop on the centreline. Readings back (cut from 208 to 236 s,
or 216 to 240 s): the coast gives way where it is drawn, without a step; what follows is the network's usual catch-up
after a gap, not smooth: about 16 s behind, it speeds up to 77 kt to the readings and, at their turn-off, starts
afresh once ("anchor"), slowing hard for a moment (29.8 m/s2 over a second; without the ride 16.8, where the network
also started afresh). Better catch-up after a gap is open. Against the code before, on the same recording:
`test_air_real.mjs` the same but for the roll-outs' exits (p50 13.1 to 12.1 m) and the ribbon's points (22,253 to
22,280); `test_air_motion.mjs` ok; `test_air_ground.mjs` the same but "behind the truth" max 183 to 176 m (EDDF 25C, a
reading every 2 s) and 182 to 171 m (LOWW 29). In the browser (local replay, phone viewport, chase and cockpit): the
drawn roll-out, B6, the stop 106 m off the centreline, the arrival's sounds and the note after them, 438 s after the
start; 45 to 65 frames a second.

### Runways and field heights worldwide (2026-12-08)

Reported: at many airports the aircraft did not land but passed over the runway in the air, and the runways were
missing. Two causes, both from the map knowing only the relay's 46 airports (`site/runways.mjs`):

- **The ground.** The relay's ground column (`groundOf`, the nearest of its 46 airports within 40 km, else 0) is sea
  level everywhere else, so an aircraft's height over the map was its height above the sea: at Stuttgart (389 m) it
  crossed the threshold at 404 m and was still 393 m up 400 m past it, at Denver (1,655 m) 1,588 m and 1,570 m (23
  real landings recorded 2026-12-08 from adsb.fi round KDEN, 15 minutes: 1,576 to 1,599 m over the threshold). The
  first "on the ground" reading then took it down over half a minute, 1.5 to 3.9 km along the runway.
- **No runways.** Without one the runway logic (approach, flare, touchdown, roll-out) never ran, and nothing was
  drawn where the tiles have the runways only as lines.

Now:

- **Data**: `scripts/world_runways.py` (OurAirports, public domain: `airports.csv` and `runways.csv`) takes the
  airports of `relay/world-airports.json` (`scripts/air_airports.py`'s choice: large and medium, scheduled service,
  an IATA code) less the 46, and writes them in the shape of `site/runways.mjs` into squares of 15 degrees,
  `site/data/runways/<south>_<west>.json`, with `index.json` naming the 153 squares that have any. 3,161 airports,
  2,789 with runways (3,807 runways), 372 with their field height only; 400 KB in all (133 KB gzipped), the largest
  square 27 KB (the south of the USA), Europe's 12 and 10 KB. Per runway: both thresholds, width, numbers, the
  paving beyond each threshold, and flags (1 unpaved, 2 without lights). OurAirports' ends are the paving's ends
  (against OpenStreetMap at the 46: thresholds within 4 m at the median); the displaced thresholds are moved in from
  them, the displacement kept as paving beyond, unless the ends' distance fits the length less the displacements
  better (70 runways, whose places are the thresholds already). Left out: closed (274), without places (416), not
  numbered 01 to 36 (15), water (13), under 400 m, over 8 km from the airport, a length that fits neither (52), and
  unpaved ones where the airport has a paved one (156). Widths outside 15 to 100 m are 45 m (over 2 km) or 30 m.
- **Loading** (`site/world-runways.mjs`, one instance for the page): the squares round the view from zoom 5 (the view
  and a quarter more each side, and 40 km beyond, at most 12 squares, those nearest the middle), asked for before
  each reading and after every move; and round the aircraft followed, whose card is open or flown along with, and
  both ends of its route, at any zoom. Each square once, kept.
- **The aircraft module** prepares each airport once (`addRunways`: the same objects stay, a held runway is never
  replaced), indexed by whole degrees: the readings look up the runways (`near`, now the nearest airport, not the
  first in the list; `assoc`; the take-off hand-over) only in the squares round them. The paving and centreline of
  every paved runway go into the same source as the 46's (the stripes as one multi-line per runway), the lights get
  the new airports (`add`) and work out an airport's lights the first time the camera comes near it; none for a
  runway without lights or unpaved. The taxiway networks are asked for only at the 46 (a world airport would be a
  404). The cockpit's approach and navigation display find the destination's runways there too.
- **Ground** (`groundAt`): the field of the runway holding the aircraft on an approach or roll, else the nearest
  airport the page knows within 40 km, its whole height from 25 km in and less and less out to 40 km, else the
  relay's. That is the relay's rule over all the airports, so at the 46 the same height within 25 km; the taper
  replaced the relay's step at 40 km, which was blended in as a climb or dive (`test_air_motion.mjs` on the
  2026-12-06 recording, code before: vertical speed changes of 460 to 490 m/s2 for 440605, 46b826, 501c08; now 5 to
  11). A square that comes after an aircraft's readings (zoomed in from far out) moves its heights at once
  (`reground`): `LATE=60`, a second after the square came drawn 226 m up as it really is; blended in with the next
  readings instead 615 m at EDDS, 1,881 m at KDEN, 2,774 m at SKBO (the approach logic then took it down by the
  threshold all the same).

| Airport (field) | before: over the threshold / 400 m past / first drawn on the ground | after |
|---|---|---|
| EDDS 07 (389 m) | 403.9 / 393.4 m / 1,654 m past | 15.0 / 0.0 m / 342 m past |
| LSGG 22 (430 m) | 445.0 / 434.4 m / 1,685 m | 15.0 / 0.0 m / 342 m |
| EDDH 23 (16 m) | 31.0 / 20.4 m / 1,338 m | 15.0 / 0.0 m / 342 m |
| LEPA 24R (8 m) | 22.9 / 12.4 m / 761 m | 15.0 / 0.0 m / 342 m |
| KDEN 16R (1,655 m) | 1,670.0 / 1,659.4 m / 2,609 m | 15.0 / 0.0 m / 341 m |
| VHHH 07R (9 m) | 24.1 / 13.5 m / 1,278 m | 15.0 / 0.0 m / 342 m |
| SKBO 14L (2,548 m) | 2,563.1 / 2,552.5 m / never | 15.0 / 0.0 m / 342 m |
| KDEN, 23 real landings | 1,576 to 1,599 / 1,559 to 1,580 m / 1,544 to 3,940 m, 4 not within the recording | 15.0 / 0.0 m / 341 to 343 m, all 23 on the approach logic |

`scripts/test_air_world.mjs` (the made-up approaches, a reading every 2 s, the relay's ground 0; `WORLD=0` as before,
`LATE=60` the square coming 60 s before the threshold): all pass. Heights are the drawn ones before the 40 % above
1,000 m. `test_air_motion.mjs` (now `--world` too) on the 2026-12-06 recording: the same jumps as the code before
(3004ed, 31d8d9 at 19.5 s), no new failure with the world's runways. Cost: all 3,207 airports prepared in 6 ms and
3.8 MB of heap (Deno); taking in an answer of 903 aircraft 2.2 ms with or without them.

In the browser (local replay of made-up landings, `?test&airworld=0` for the code without the world's runways; two
pages side by side, headless Chromium on the GPU): over the threshold and 400 m past it 404 and 396 m before, 14.7
and 0 m after at EDDS (seen from the side at zoom 15), 493 and 478 against 14.8 and 0 at LSGG, 31 and 19 against
14.7 and 0 at EDDH, 23 and 14 against 14.8 and 0 at LEPA (chase view), 1,670 and 1,662 against 15 and 0 at KDEN
(cockpit), 24 and 15 against 14.7 and 0 at VHHH (chase); the runway logic holding the approach in every "after",
none before. At LEPA the tiles have no runway surface: before, the chase view showed the aircraft over grass. The
squares asked for at zoom 5 to 7 (1440 and 2560 wide, flat and tilted 60 degrees, over Europe and the USA): 204 to
678 airports. Every square loaded at once: 5 ms to ask, the page's heap after a collection 66 to 89 MB (a page that
only waited: 66 to 66); at EDDS at night with all of them, zoom 13.5, 60 frames a second, the lights 0.12 ms a frame
(144 drawn), the aircraft layer 0.07 ms. Note: close up (a view's radius under about 150 km) at Palma, Denver or
Hong Kong the relay reads no circle of its grid (none has its middle within the view's radius plus half its own,
the nearest 352 to 378 km off); the pictures there were taken flying along, which reads the nearest circle.

### Lining up and turning off (2026-12-08)

Reported: aircraft taxiing onto the runway for take-off and leaving it after landing were drawn with a wrong heading
(still at the taxiway's angle on the runway, the runway's on the exit) and came right only seconds later.

`scripts/test_air_lineup.mjs REC.jsonl ICAO` plays a recording through the page's code (the network where the airport
has one, the world's runways, the relay's carried rows) and finds every line-up (from 20 s before the drawn aircraft
comes onto the runway it takes off from to the lift-off) and every exit (25 s before it leaves the runway it landed on
to 40 s after). Per event: the nose against the way the drawn aircraft moves (over 2 m/s), the heading against the
runway's on its centreline (within 2 m, moving along it or standing), both as most degrees off and seconds over 10,
the fastest turn, the heading against the readings' own at the place, and how far off the line it stands where its
readings stand on it. Limits: 20 degrees, 1 s over 10, 35 deg/s, 3 m. `--strips DIR` draws each event from above.
Without arguments it makes up four cases (VIE 29 from A1 and off 34 with the network, Denver 17L and 16R without)
and fails if one breaks a limit: all four break them on the code before, none now.

Causes, at the airports with a taxiway network (VIE, 24 min recording):

- The way of a line-up ended where the reading stood, a few metres past the corner onto the runway (or on OSM's
  entry, which at VIE 29's end runs 3 to 8 m beside the line), and the corners' rounding drew the aircraft back in the
  turn: AUA95E stood 12.6 m off the centreline with its nose 49 degrees off for 45 s. A standing reading within 25 m
  was scatter, and standing the nose turns only by under 20 degrees. Now a slow reading on a runway's paving that
  faces along it (within 30 degrees, by the heading it sends) is put on the runway's line, and the way is drawn on
  along the line (merging onto it where it ends beside it) until the rounding's reach and 8 m lie on it (`lineUp`);
  a lined-up aircraft only goes on along the line.
- The take-off roll was handed to the runway logic held at once (K = 1): from that place it was put onto the line
  and its nose turned in one frame (12.6 m and 49 degrees, 246 deg/s; 65 deg/s for AUA823H). Now the network plays it
  on until it is drawn lined up (within 1.5 m and 3 degrees of the line), only then is it held, and the metre or two
  between the network's runway line and the runway file's is let go over the first 60 m of the roll; not lined up
  within a minute it is blended.
- A reading on a rapid exit was put on the runway (rolling, the runway wins over an exit beside it), the next one on
  the exit could then not be reached without turning back, and the second such reading started the aircraft afresh
  where it was read: AUA33QJ slid 141 m across the grass with its nose still along the runway, 24 degrees off its
  way for 7.4 s. Now such a reading is routed from a place of the way not drawn yet, up to 250 m back.
- The nose came from the rounded way alone, not from the offsets that move the aircraft across (from where it was
  drawn when the network took it, a step of the way): now from the way it is drawn moving, while it moves.
- Turning off, the rounding came back only after the aircraft had left the runway, so the exit's corner was drawn
  unrounded: the nose turned through it at its limit, 28 degrees off for a second (QTR3M). Now the rounding comes back
  over its reach before the way leaves the runway.
- A reading that made the way longer moved the rounded place under the aircraft, up to 6 m forward in one frame
  (AUA823H): that step is now taken in and let go as it moves on.
- First seen on the network, the nose started from north (a new aircraft's 0) and turned at 10 deg/s: ACA887 was 43
  degrees off on the runway for 3.4 s. Now it starts with its stand's, its line's or its reading's heading.

Causes without a network (the world's runways; Denver, 15 min recording, 186 aircraft):

- The nose was the readings' heading blended from one reading to the next while the place went straight on from the
  last reading for 5 s (easing to a stop) and was blended to the next: lining up and turning off it was up to 68
  degrees off the way it moved, for up to 24 s, and the drawn speed went from a crawl to 52 m/s between readings.
- A slow reading's heading was ignored (under 2 m/s the old one was kept): lining up slowly, UAL273's readings
  turned 107, 129, 141 degrees and the drawn nose stayed at 90. Now a sent heading that turns is a turn.
- On the runway's line after a landing the heading turned with the line's weight while the place stayed captured on
  the line: 22 degrees off on the line; then the runway let go over a second and a quarter and the place slid across to
  the free way, which lay up to 195 m further on (the roll-out is drawn braking to the readings' speed, never faster),
  at up to 34 m/s sideways.

Now, without a network: the aircraft on the ground at an airport is drawn a little behind (the time its readings come
apart and a second, 4 to 12 s) and between two readings along a curve through them, leaving and reaching each along its
heading at its speed (`between`); that place is followed as a vehicle drives (`groundDrive`): it rolls along its
nose, which steers at the place a second on, turning no quicker than its speed over half its length (and 3 m/s2
sideways), braking and gathering at most 3 m/s2 (6 rolling or far behind), never back against the readings' way;
where a runway holds it the runway's place is drawn as it is. A roll-out the runway lets go of goes on from where it is
drawn and the drawn time is put back by its lag (`letGo`), its readings played again not taken by the runway again.
The airports with a network are left to it: the playback and the driving only where none is loaded.

Measured at 30 frames a second, before = main of 2026-12-08 (4e47f55a), after = now (`--site` runs main's modules):

| | VIE 24 min (9 line-ups, 8 exits) | VIE 14.5 min (3, 5) | Denver 15 min (17 to 18, 25) |
|---|---|---|---|
| line-ups: nose off its way, max; seconds over 10 degrees in all | 89.8; 18.9 s to 14.2; 0.2 s | 34.4; 3.9 s to 3.9; 0 s | 136.4; 97.7 s to 179.9 (one frame, UAL273); 1.0 s |
| line-ups: heading off the runway on its line, max | 43.7 to 9.9 | 43.7 to 9.6 | 90.5 to 11.7 |
| line-ups: fastest turn | 752 to 30 deg/s | 30 to 30 | 81 to 33.5 |
| line-ups: standing off the line where the readings stand on it, max | 12.6 to 1.6 m | 0 to 0 m | 6.3 to 11.6 m (UAL273; the others 1.2 m at most) |
| exits: nose off its way, max; seconds over 10 degrees in all | 32.6; 18.8 s to 26.4; 0.8 s | 32.6; 15.2 s to 26.4; 0.8 s | 68.5; 174.4 s to 74; 1.4 s |
| exits: heading off the runway on its line, max | 9.2 to 9.9 | 9.2 to 9.9 | 26.1 to 9.8 |
| events over the limits | 13 of 17 to 1 | 6 of 8 to 1 | 40 of 43 to 2 |

The made-up cases: all four over the limits before (nose 67 to 148 degrees off), none after. The heading against the
readings' own at the place (the grey line in the strips) stays at 30 to 60 degrees for some seconds per event, before
and after: see "Not done". Seconds turning faster than 20 deg/s grew at Denver (about 30 s in all from 13 to 17):
the driven nose turns as fast as the speed allows where the old one stood still.

The other checks against main: `test_air_motion.mjs` on the 2026-12-06 slice at 30 and 60 fps the same failures as
main (3004ed, 31d8d9 jumps, 3002e9 and 3009ef standing in the air); on Denver (`--world`) the aircraft that differ from main
(steps back / jumps): a1a7df 76 / 55 to 0 / 53, a236b7 0 / 37 to 0 / 45, a241c6 0 / 114 to 0 / 62, ad5a50 0 / 61 to
0 / 38, c05edd 0 / 39 to 0 / 0, a helicopter (ab8fc9) 119 / 512 to 223 / 31; `test_air_real.mjs` on both VIE recordings: corners over 10
degrees in 0.1 s 109 to 48 and 65 to 32, nose off the way p95 8.4 to 2.7 and 20.3 to 3.5 degrees, heading rate max
65 to 30 deg/s, touchdown and lift-off accelerations as before (3.9 / 4.4 and 4.5 / 8.8 m/s2), no spin; off the
network on the ground p95 2.1 to 3.1 m and 1.6 to 2.7 m (a step of the rounded way is now taken in and let go as it
moves on instead of jumping), rolled past a stop max 6.1 to 29.4 m in the long recording (the line-up drawn on along
the line past where the reading stood); `test_air_ground.mjs`: sideways speeds max 80 to 5 m/s, jumps 2.5 to 6 m
down to 0.2 to 0.8 m, lined up "180 degrees off" in four of its six take-offs to two (51 and 180 degrees left
with a reading every 30 s), but moved while standing up (LOWW 29 take-off every 10 s 63 to 94 m, EDDF 25C take-off
every 10 s 76 to 107 m, EDDF landing every 2 s 0.1 to 9.8 m and parked 6.3 m from the stand instead of on it: the
line-up drawn on along the line, the place's steps let go as it moves); `test_air_coast.mjs` with and without the network as main; `final`, `gear`, `goaround`,
`takeoff_flag`, `world` pass. Strips (before and after, from above) and a browser look of AUA95E lining up on VIE 29
(local replay): /mnt/linux-data/tiny-maps-air-lineup/.

Not done: the residual against the readings' own heading at the place (the grey line in the strips) stays at 30 to 60
degrees for some seconds per event at both airports: the drawn way follows OSM's taxiway centrelines (or, without a
network, a curve through the readings) while the real aircraft cuts the corners, and a standing aircraft at a holding
point is drawn along the taxiway where the real one stands at an angle. The VIE exit of RYR73TJ is still started afresh
once (it rolled past the exit before the readings showed it): 26 degrees off for 0.7 s. At Denver one exit (SKW4747)
26 to 75 degrees off for about 1.5 s where its readings jump. A take-off roll with no readings for 20 s (DAL840 at
Denver) still slows down on the runway before the lift-off. At Denver UAL273 lines up and stands 11.6 m beside the
line (its readings on it; the ease onto the line works only while the runway holds it), and UAL1587's way swings 35 m
across the line and back as it lines up (its nose follows the way, so the measure reads 2 degrees). The turn rate is
not yet a real aircraft's everywhere: on the network the nose still turns at its 30 deg/s limit in most events (the
rounded way turns sharper than an aircraft at its speed: drawn radius p10 6.7 m against 26.8 m read), and at Denver
the seconds turning over 20 deg/s grew. Measured on recordings only at VIE (the network) and Denver (without).

### Cockpits in 3D (2026-12-06)

The fly-along cockpit view (`&cockpit`) draws the aircraft's own flight deck in 3D from the captain's seat, the map
showing through the windows. Four modules, loaded only when someone takes the cockpit (nothing of it is fetched or
built for anyone else):

- `site/cockpit-kit.mjs`: the geometry kit. Frames, bevelled prisms over any outline (ear-clipped), rounded boxes,
  cylinders, tubes, smoothed grids; per corner its place, normal, colour, how open it is to the windows' light, a
  texture coordinate and a material (matte, painted panel, display, glass, lamp, metal, cloth).
- `site/cockpit-decks.mjs`: the families as numbers (metres, x forward of the eyes, y left, z up, the origin on the
  centreline at eye height) and the builder: the window ring from the posts (bars with depth, the glass, the top and
  sill frames), the roof and ceiling, the side walls and consoles, the rear wall and door, the floor, the glareshield
  (rounded lip, the autopilot panel with its knobs and windows, the EFIS panels), the main panel with every screen in
  its bezel and the standby instruments, the pedestal (flight computers or keyboards or touch screens, the levers'
  quadrant, the radio panels, trim wheels), the overhead panel, sidesticks and armrests or yokes on columns, the
  Airbus tables, the 787's folded head-up displays, the sun visors and window handles, the seats.
- `site/cockpit-paint.mjs`: the panels' faces painted into an atlas and its glow (switches, push buttons, toggles,
  knobs, annunciators, keypads; legends are bars of light, never words or a maker's art), and the display pages drawn
  from the flight: the flight display (attitude from the drawn pitch and bank, speed and height tapes, the climb, the
  heading tape or arc, the modes for the phase), the navigation display (arc, range rings, track line, the route's
  end on its bearing and distance), the engine display (fan speed, exhaust temperature, fuel flow: estimated from the
  phase, the engines' own readings are not in the data), the systems page, the flight computer's plan, the autopilot
  panel's windows, a small aircraft's six round instruments.
- `site/cockpit3d.mjs`: the renderer and the camera maths. Drawn as the map's top custom layer in MapLibre's own
  context, with its own projection (near plane 2 cm; the map's lies far beyond a cockpit) and its own cleared depth.
  The map's camera stands at the captain's eye (`calculateCameraOptionsFromCameraLngLatAltRotation`), turned by the
  aircraft's attitude (eased heading, pitch, bank) and the head's look (`camOrient`); the deck is drawn from the angles
  the map actually got (`viewAxes`), so the two never part. The head turns about the neck 10 cm behind the eyes and
  leans toward a side window: the near posts move against the far panel. The field of view is wider in the cockpit
  (62 degrees high on a wide screen, up to 96 on an upright phone so the windscreen keeps some 52 degrees across), the
  maximum pitch 150 so a drag up shows the overhead; both are put back on leaving. The flight and navigation displays
  are drawn every frame from the pose the map draws the aircraft at (`air.poseNow`), smooth as in a simulator, the
  climb from the drawn height's own change; the other pages a few times a second. Light from the sun at the
  aircraft's place (`sunAt`): sky through the windows and the sun on what faces it by day, warm at dusk, at night only
  the screens' glow, the backlit legends, faint floods, and the world outside darkened through the glass (the map
  itself has no night). If anything fails (no WebGL2, a shader that does not compile) the drawn 2D frame of before
  stays the fallback; `?cockpit=2d` forces it.

Families and what defines them (studied from photos of the real decks on Wikimedia Commons; proportions, layout and
colours only, nothing copied):

| family | types | what makes it |
| --- | --- | --- |
| a320 | A319/320/321, neo | 6 windows (2 flat windscreen panes, a sliding and a fixed side window a side); 6 square screens: PFD outboard, ND inboard, engine display over systems display in the middle, standby instruments beside; FCU with EFIS panels; sidesticks on the consoles, pull-out tables; 2 levers in detents; slate blue-grey |
| a330 | A330, A340 | the A320 layout wider, lighter blue-grey; 4 levers on the A340 |
| a350 | A350 | 6 large landscape screens in one row (outer ones side displays); the windscreen in a dark mask; keyboards with trackballs on the pedestal |
| a380 | A380 | 8 screens across, keyboards, 4 levers, sidesticks |
| a220 | A220 | 5 large landscape screens, white-grey lining, light seats, sidesticks |
| b737 | 737 NG, MD-80, 717, 707 | 3 windows a side; the deep glareshield hood with its ends curving down; MCP; 6 screens; yokes; black trim wheels with a white stripe each side of the pedestal; light Boeing grey |
| b737max | 737 MAX | 4 large landscape screens |
| b767 | 757, 767 | classic Boeing EFIS layout, round standby gauges, brown-grey |
| b777 | 777, MD-11 | 6 large square screens, beige-grey MCP, brown-grey panels, 3 flight computers |
| b747 | 747-400, -8, freighters | 6 screens, tan-brown, 4 levers, 3 flight computers, on the upper deck |
| b787 | 787 | 2 windows a side (windscreen, one large side window); 5 large landscape screens; dark panels in a light lining; folded head-up displays |
| ejet | E170 to E195-E2 | 5 screens in a row, grey-blue, yokes |
| crj | CRJ, ERJ, RJ85 | narrow and low; 6 small screens; teal grey; yokes with horns |
| atr, dh8 | ATR 42/72, Q400, C-130, A400M | 5 screens; power and condition levers on a broad pedestal; yokes |
| biz | business jets | large landscape screens, dark panels, cream headliner and seats, touch controllers |
| ga | Cessna 172 and kin (twins and helicopters share it) | one-piece windshield, the six round instruments live, radios' stack, yokes out of the panel |

Measured (headless Chromium, software GL, so the GPU's work is done by the CPU; no real phone was measured): 1,750
to 3,550 triangles a deck, 3 draw calls, the deck built in 60 to 900 ms (mostly painting the atlas; 1024 px atlas and
smaller pages on a phone). The deck's JavaScript a frame: about 1 ms on average, 4.8 ms at most, painting the flight
and map displays every frame included. In the app on a phone-sized viewport (390 x 844, two device pixels), cockpit
view, frames a second: 30 with the drawn 2D frame, 21 with the 3D camera but the deck left out (the wider view shows
more map), 9.5 with the deck. The difference is the deck's pixels shaded on the CPU by the software renderer; a
phone's GPU does that work itself, but it was not measured on one. The deck is drawn near to far so hidden walls are
not shaded, and the screens' glow on the panels is only computed from dusk on.

What the displays show and do not: speed is the ground speed (no airspeed in the data); the engine values are
estimates from the flight phase; height is the reported altitude, moved on smoothly by the drawn pose between
readings; attitude, heading and climb come from the drawn pose every frame.

Checking: `scripts/aircraft-cockpits.html` renders every family standalone over a painted sky and ground (`?f=a320`,
`&sun=-20` night, `&sun=1` dusk, `&yaw=`, `&pitch=`, `&fov=`, `&eye=x,y,z` a free eye for looking at the whole deck,
`&bare` for cutting stills). The Bogen file "tiny vienna", page "Cockpits 3D", keeps per family the notes, a drawn
study of the captain's view from the deck's numbers (every screen by its page) and the day and night renders.

Still missing (honestly): the overheads are painted modules, not each type's real layout; the side windows lack
their rails and the sliding window's mechanism; no tillers, oxygen boxes or flight bags; the A350's and 787's sculpted
glareshield ends, the E2's landscape screens, the Gulfstream's sidesticks, the Q400's striped lever gate, the
Cessna's wing roots over the doors are not modelled; helicopters use the small aircraft's deck; no shadows inside
(the light is per surface, an occlusion share per part and the glareshield's hood shading the panel).

Second round (2026-12-06, later):

- The panels as on the real decks (`site/cockpit-panels.mjs`): the Airbus FCU (speed, heading, altitude and vertical
  speed windows over their knobs, AP1, AP2, A/THR, LOC, EXPED, APPR, METRIC ALT) and EFIS panels (the pressure window,
  FD, LS, the map filters, the ND's mode and range rings); the Boeing MCP (course, IAS/MACH, heading, altitude,
  vertical speed windows; N1, SPEED, VNAV, LVL CHG, LNAV, VOR LOC, APP, HDG SEL, ALT HLD, V/S, CMD and CWS) and its
  EFIS panels; one layout for the paint and the 3D knobs and windows. The overheads with their systems in place and
  titled (Airbus: fire panel aft, ADIRS, hydraulics, fuel, electrics, air conditioning, the lights forward; Boeing:
  IRS, flight controls, fuel, electrics with meters, anti-ice, bleed, pressurization, the lights). The main panels'
  labelled controls round the screens, the gear lever, the master warning and caution lights.
- The instruments show what the aircraft sends and nothing made up: speed is labelled GS (ground speed); the altimeter
  reads on standard pressure above 10,000 ft (the barometric altitude), with STD or QNH under it; the selected altitude
  and heading as bugs and in the autopilot panel's windows (speed and vertical speed dashed, as when the flight
  computer flies them); the modes from the modes the aircraft sends; the climb as reported, eased; the squawk on the
  transponder; the gear as drawn. Dashes where nothing came. The relay passes the autopilot's settings in /flight
  (`nav`: readsb's nav_altitude_mcp or nav_altitude_fms, nav_heading, nav_qnh, nav_modes, alt_baro; only while the
  reading is a minute old at most); without it the windows show dashes. The made-up test traffic sends them too.
  (Since the later 2026-12-06 change: without `nav.qnh` the pressure window shows the QNH of the airport's METAR
  below 10,000 ft and on the ground, see METARs above.)
- The deck is cached: drawn into a texture only when the look, the light, a lever or the size changes; every frame
  only the screens and one copy of the texture. Phone-sized viewport, software GL: 23 frames a second with the 3D deck
  (9.5 before), 55 with the drawn frame; the deck's JavaScript 0.5 ms a frame.
- In the fly controls a 3D/2D switch while the cockpit is chosen (remembered as `tv-cockpit`; `?cockpit=2d` still
  forces 2D). A drag right in the cockpit looks right. The world map's purple sky and pink haze (blended in by zoom,
  so it came and went as one looked up and down) give way to a day's sky in the cockpit. The big place name is hidden
  there; the place below is a line in the strip ("über Liffol-le-Petit"). The strip folds to one slim line by a tap
  (remembered as `tv-fly-strip`), folded at first in the cockpit on a phone.

Third round (2026-12-06, evening):

- The Boeing flight and navigation displays drawn in their own manner (the large attitude with the L-shaped aircraft
  symbol, grey tapes, the vertical speed scale at the right edge, the heading arc, the green mode boxes and CMD; the
  map mode with the magenta route, its star, the track box, ground speed, the arrival time from distance and ground
  speed; the true airspeed and the wind dashed, not in the data). Airbus decks keep the Airbus style.
- The decks' colours and screens after the user's reference pictures: the 737 and 777 dark grey, the A320 a lighter
  blue-grey, the A350 near black with grey-blue autopilot panels, the A380 light with three more screens on the centre
  console, the business jet with six screens in a row and three flight computers.
- Fixed: the speed tape read 0 (the values started with an airspeed of 0, so the ground speed never showed). Each
  display is painted and uploaded again only when what it shows changes, at most 30 times a second.
- Outside: the cockpit windows with posts leaning aft, rounded panes with a dark rim, the 787's and A350's curved lower
  edge (CPW: lean, rad, rim, sag per family); the aft door kept ahead of the tailplane's root; Ryanair's and Wizz Air's
  colours that read from far away.

Fourth round (2026-12-06, night), per family against photos of the real decks:

- Glass: clear at every hour (the map has no night of its own, so any darkening or grey layer over it read as tinted
  glass or fog); the night lives inside, in the floods, the backlit legends and the screens; only the sky's faint
  reflection at grazing angles by day.
- Navigation display on the approach: one route, the active leg to the threshold of the runway the aircraft is lined
  up with (Airbus green, Boeing magenta, labelled RW34), that runway outlined with a dashed extended centreline, the
  others small and grey; nothing behind the aircraft (the dim line back to the departure is gone); the Airbus track a
  green diamond on the compass, not a line. On final it had shown three green lines (the route to the airport's
  reference point, the line back to the departure, the track line).
- Speeds as the aircraft reports them (ias, tas, mach from the relay); where not sent the indicated speed and Mach
  estimated from the ground speed and the standard atmosphere (`airData` in site/cockpit-paint.mjs). Mach under the
  speed tape (Airbus from .50, Boeing from .40), the true airspeed in the map's corner, the FCU's speed window dashed
  (managed) and the MCP's blank under VNAV, else the speed or Mach the aircraft holds.
- The instrument landing system from the geometry (`approach`): the destination's runway end within 30 degrees of the
  track, the aircraft within 12 degrees of its extended centreline and 20 NM; the localizer from the far end's antenna
  (2 dots = 2.5 degrees), the glideslope against 3 degrees from 300 m past the threshold (2 dots = 0.7 degrees), the
  height the drawn height over the ground (the reported altitude is a pressure altitude, hundreds of feet off). Airbus:
  the scales under and beside the sphere, magenta diamonds, ILS, course and distance bottom left; Boeing: the pointers
  and the information top left. No frequencies or idents (no open source has them). The deviations are in
  `ck.shown.app` (locDots, gsDots, dist) for the sound side.
- Radio altitude: the drawn height over the ground (`P.h`, the same the height callouts hear), from 2,500 ft (10 ft
  steps, 5 below 50, 1 below 10); the Airbus ground ribbon on the altitude tape below 570 ft. No decision height (not
  in the data).
- The Airbus flight display redrawn to fill its screen as the real one (the speed tape at the left edge, the vertical
  speed at the right edge, the heading tape along the bottom, the altitude window with its rolling drum).
- Standby instruments live at the flight display's rate: the integrated standby display (Airbus ISIS, Boeing ISFD:
  attitude, speed and altitude tapes, the pressure) or the 757/767's round horizon, airspeed indicator and altimeter
  (`standby: [y, z, kind]`, kinds isis, att, asi, alt).
- Flaps, gear, spoilers, reversers from the pose (`flap` 0-1, `flapDetent` as the crew reads it, `spoiler`, `rev`,
  `gearDown`); where the pose has none, the flap detent from the phase and the speed as crews set them. The flap lever
  in its detent, the ECAM's slats and flaps indicator or the EICAS flap tape, the gear lever up or down (now moving with
  the other levers), the speed brake lever with the spoilers, the thrust levers in reverse.
- A320 family, measured against photos from behind the seats and from the captain's seat: the screens' tops 9 cm under
  the glareshield's lip, the pilots' screens bezel to bezel, the lower ECAM right under the upper; the outer panels end
  under the screens (`panel.outerBot`), the knee recess dark, the tables stowed with only their edge showing; the
  pedestal's slope hangs from the panel's bottom down to the levers (`pedestal.zf`); the FCU and EFIS panels butted
  together (0.78 m); the glareshield's face painted with its buttons and lights (`glface` tile; Boeing decks: fire
  warning, master caution, the annunciators); the main panel painted at the real panel's scale (`mainReal`: legends
  about 4 mm, joints, fasteners, wear) with the type's controls in their places; posts darker with dark seals at the
  glass; the side consoles from the knees back (`console.x0`); the panel deeper in the glareshield's shade.
- Measured: the deck's frame on a phone-sized view with every display repainting (the preview page's `&bench=150`,
  software GL, the GPU's work waited for): A320 0.84 to 0.91 ms against 0.70 to 1.25 ms before, the 737 0.80 to 0.86
  against 0.74 to 0.79; triangles 5,074 (5,384 before); atlas and display texture the same sizes (phone: 1024 px
  atlas and glow, 11 MB with mipmaps; the display pages 1024 x 1024). The app's frame rate on this machine was too noisy
  to compare (load average about 70).
- Checking: `scripts/aircraft-cockpits.html` takes `&small` (the phone's atlas), `&app=6` (on final to Vienna 29, 6 NM
  out), `&pages=pfd,nd,isis,ewd` (the display pages flat; `&style=rose` one style) and `&bench=150`.
- 737 NG and MAX: the MCP some 0.6 m with its two narrow EFIS panels butted at its ends, the deep hood with its ends
  sweeping down, the NG's six screens bezel to bezel with the ISFD and standby RMI left of the upper screen and the gear
  lever right of it, the MAX's four 15-inch screens with the ISFD and gear lever between the inboard pair; light grey
  lining and posts, the tiller on the captain's side wall (`tiller`), the gear lever's place per family (`gear: [y, z]`).
- 777, 787, A350, A330: the 777's six square screens closer together with the round standby column left of the EICAS
  and the gear lever right; the 787's four large screens across and the fifth low in the middle; the A350's engine
  display back in the middle of its row of six (it was missing); the A330 in the A320's measured arrangement.
- A380, 747, 757/767, E-Jets, CRJ, ATR, Q400, A220: the A380's engine display alone in the middle, the systems display
  between the two multi-function displays on the pedestal; the 747-400 as the 777; the 757/767's classic deck (attitude
  over compass screen, the round airspeed indicator and altimeter beside); the E2's four screens with the standby
  display between; the CRJ's two EICAS stacked; the ATR in light blue-grey with Airbus-like displays; the Q400's five
  portrait screens in light grey. The display style per family (`th.dstyle`: airbus, boeing, rose): the CRJ's Pro
  Line 4 and the Q400's flight displays with the attitude over the compass rose.
- Still missing: each type's real overhead layout, the 777's tan panels where an airline has them, the A350's and
  787's sculpted glareshield ends, the E1's five portrait screens (the family draws the E2), real shadows inside.

### The 747 outside (2026-12-06)

Since the evening of 2026-12-06 the 747 is built from Boeing's dimensioned drawings, not by eye: "747-400 Airplane
Characteristics for Airport Planning" (D6-58326-1 rev F, December 2024; 2.2.1 general dimensions, 2.3.1 ground
clearances, 2.5.1 cabin cross-sections) and the 747-8's (D6-58326-3 rev E, 2.2.2), both free on boeing.com
(commercial/airports/plan-manuals). The side, top and front views were rendered at 600 dpi and measured at their
scale (32.1 px a metre); only numbers went into the code (`G747`, `body747` in site/aircraft-shapes.mjs):

- Fuselage 6.5 m wide and 7.22 m high (the drawing's main deck; the old model had 6.5 by 6.5). Per station of the
  nose (0 to 14 m, 26 stations) its top, bottom and half width from above: the radome's tip 0.26 m below the centre
  line (46 % of the height up), the lower contour reaching the belly only at 14 m, the upper one rising through the
  windscreen (steeper from 4 m) to the upper deck's top, 4.46 m over the centre line (0.85 m over the main deck's top)
  at 11 m. Full width at 13 m.
- Sections: below their widest height half an ellipse, above it narrowing toward the top as on the cross-section
  drawings (the forward cabin's at 5.5 m an egg pointed at the top, widest at 44 % of its height; the upper deck's a
  tall rounded arch). One surface from the nose to the tail cone, no separate hump, so no crease or notch.
- Upper deck level to 20.5 m, fairing down to the main deck's top at 29.8 m (slowly at first, as drawn); the -8's
  level to 27 m and down at 38 m; the freighters' short one 13 and 23 m.
- Tail cone: the underside straight and upswept from 40 m, the top level to 62 m, ending at 68.7 m (the fin overhangs
  to 70.67 m).
- Wing as drawn (root leading edge at the fuselage's side 21.1 m from the nose, root chord 15 m, tip leading edge 46.4
  m, the trailing edge's kink 12.8 m out); engines' inlets at 23.0 and 32.2 m, 11.68 and 21.0 m out, the inboard
  ones 1 m lower; nacelles 2.75 m across; fin root 54.6 m, chord 12 m, top 13.66 m over the centre line; tailplane
  root 58.8 m, span 22.17 m; nose gear 7.75 m from the nose, wing gear 33.35 m (track 11.0 m), body gear 3.07 m behind
  it (track 3.84 m); belly 1.95 m over the ground.
- The -8: 4.1 m longer ahead of the wing, 1.48 m behind it; its engines, gear and tail moved by them as drawn (inlets
  27.25 and 35.86 m, wheelbase 29.66 m).
- Windows as drawn: the main deck's from 2 m behind the nose (ahead of door 1 too) at the centre line, the upper
  deck's at 2.79 m from 9.6 to 21 m with the upper deck's exit at 15.3 m, doors at 9.5, 18.8, 30.6, 42.4 and 55.1 m;
  both rows and the cockpit windows placed by height (the paint gets the height on the 747: `surf` 4 and more), so
  they run level where the nose's sections change fast.

Checked by rendering the side view at the drawing's scale over it (scratch tool `overlay.py`): nose, upper deck,
fairing, tail cone, fin, engines and gear on the drawn lines.

Finished 2026-12-08 (the branch of the afternoon of 2026-12-06 that made the nose pointed by eye is merged, its shares
superseded by these measured stations):

- The radome's tip: the first metre of `G747` was read linearly between the stations at 0 and 0.1 m, a cone with
  a corner at its point (seen in the side view as a small notch at the tip). Now `tipT` reads the distance from the
  tip squared between the stations there, which is a round tip of about 0.7 m across, as the drawing's 0.1, 0.2 and
  0.35 m stations give; three more stations (0.012, 0.03, 0.06 m) carry it, the first at 0.002 m (detail model 111
  corners more; the far model keeps its stations). Checked against
  photos of Lufthansa's 747-400 (Wikimedia Commons, D-ABVE and D-ABVN, side and three-quarter): the tip rounded and
  low, the lower contour sweeping back to the belly, the upper one rising into the upper deck.
- White reading grey: the paint's light (`sunLit`, every aircraft, near and far) gave a white fuselage's side away
  from the sun 0.77 (sRGB about 205), which in the chase and side views over the map's light ground read as grey
  paint. The sky's light is now 0.79 to 0.84 (a little cool) plus 0.1 for facing up, so that side is 0.84 to 0.89
  (sRGB 220 to 230, measured on the map: 205 before), the belly 0.79 to 0.84; the sunlit top reaches about 1.14
  before the shoulder and comes out at 0.98 (sRGB 250, 247 before), never a flat 1. Coloured paint is about 7 %
  lighter on its shaded side, the contrast between sun and shade a little lower (1.34 against 1.40). Checked on the
  map with a replayed reading (a Lufthansa 747-400, a Cargolux 747-8F, an Austrian A320 and an Emirates 777 at
  Vienna's E and F stands, a Lufthansa 747-8 low over the city): straight down at zoom 17.5, tilted at 16 and 18 from
  both sides, the chase and side views, desktop and phone.

The freighters (-400F, -8F) are their own models (`b74f`, `b48f`): the short upper deck, no cabin windows, the main
deck's side cargo door (3.4 m by 3.1 m) aft of the wing. ADS-B gives the -8F and the -8I one type code, so the cargo
airlines' callsigns choose the freighter (`freighterOf` in site/aircraft-shapes.mjs: Cargolux, Kalitta, Atlas,
AirBridgeCargo, Nippon Cargo, Air China Cargo, UPS and others). Not done: the cargo door is painted on both sides (the
real one is on the left only), the nose cargo door's seam is not drawn.

### The A320 and 737 outside (2026-12-06, evening)

Measured the same way from Airbus's "A320 Aircraft Characteristics, Airport and Maintenance Planning" (2-2-0, rev. May
2023, airbus.com) and Boeing's D6-58325-7 (737NG, 2.2.6 the -800W): the A320's nose top and bottom per station (the tip
0.75 m below the centre line, the top climbing gently to the windscreen, steeply over it from 1.33 to 1.83 m), the nose
gear 5.07 m from the nose (was 3.2), the engines' inlets 6.05 m ahead of the main gear (were 1.8 m further aft), the
windows' row 0.32 of the half height up and the doors' middle 0.25 (both were 0.2 to 0.3 m too low), the overwing
exits at 38.6 and 41 % of the length, the tail cone 14 m long and upswept to 1.4 m over the centre line, the fin and
tailplane where drawn. The 737-800: the fuselage ends at 38.02 m (the fin and tailplane overhang to 39.47 m), the tail
cone 12.2 m with its high end, nose gear 4.09 m and main gear 19.69 m from the nose (wheelbase 15.6 m), the inlets
13.36 m, the fin 2 m further forward, the fuselage 3.88 m high.

Cockpit windows of both in metres over the centre line (the paint gets the height as on the 747): the A320's band
from 0.31-0.43 m to 0.86 m, the windscreen from 1.33 m with its post leaning back, side windows to 2.65 and 3.27 m,
the windscreen up to 1.15 m at the centre so its two panes meet at the centre post (by the section's own height the
crown always counted as the top, and from above the panes showed as two separate blotches); the 737's from 1.35 m,
the lower edge falling aft from 0.43 to 0.22 m. Other families keep their older numbers (shares of the half height).

### Airport surface close up (2026-12-06, late)

`site/taxi-markings.mjs`, started by site/aircraft.mjs once the runways and the ground module are there: from the
taxiway networks (an airport's file asked for when the map's middle is within about 15 km of it, from zoom 12; no
other download) one GeoJSON source with the taxiways' and taxilanes' runs, the stands' lead-in lines and the holding
positions before the runways, and these layers over the map's paving, under its labels and the aircraft:
`taxi-paving` and `taxi-paving-lane` (the runs drawn at 23 and 15 m in the map's paving colour: the tiles have the
aprons, but many taxiways only as thin lines, and the grass showed where aircraft taxi; hidden in the photo look),
`taxi-centre` (yellow centrelines and lead-ins, 0.7 to 2.5 px, fading in from zoom 13), `taxi-hold-solid` and
`taxi-hold-dashed` (two solid lines on the taxiway's side, two dashed ones on the runway's, across 23 m, from zoom 14)
and `runway-edges` (white edge lines on the runways' paving). Checked from above at VIE and FRA and from the cockpit
lining up on VIE 29 (local replay).

### Airport paving (2026-12-07)

The map showed grass where airports are paved (reported at Vienna twice). Checked against basemap.at's orthophoto on a
grid of points (the layers drawn there, from `queryRenderedFeatures`, against the photo's colour) at zoom 13 to 17:
almost all of it was not a grass polygon but nothing at all, the land's plain green: the aprons are mapped in pieces
with unmapped paving between them, and the paved shoulders along every runway and taxiway (7.5 m each side at a code
E airport) are not mapped either, so the land's green showed between the mapped grass and the paving drawn at its
nominal width (the dark bands along the taxiways). Two more: the close-up grass (`boden-gras`, `boden-wiese`,
setting "Boden") was drawn over everything up to the streets, aprons, runways and taxiways included; and an airside
roads mapped across runway 11/29 (six `highway=service`, `access=private`, none a tunnel; way 30182165 by the 29
threshold ends on the centreline, way 95126879 crosses the taxiways beside it) ran over the runway and taxiways, as
all roads were drawn over the airport's paving. On the photo they are narrow tracks across the grass, interrupted by
the runway.

- `piste-saum` (`site/app.js`, every airport, from the tiles): the aprons' outlines 15 m wide and the taxiway lines
  38 m wide, in the paving colour, under the grass and fields: where OpenStreetMap maps grass, the grass keeps its
  edge; where it maps nothing, the paving shows, as on the photo.
- `site/paving.mjs` with `site/data/paving/<ICAO>.json` (`scripts/fetch_paving.py`, from a Geofabrik extract cut
  with osmium, not Overpass), at the 46 airports: `piste-grund`, the ground inside the airport's fence (its
  `aeroway=aerodrome` polygon) in the paving colour under the blocks, fields and grass, so whatever OpenStreetMap maps
  there is drawn over it and only the unmapped ground turns to paving (of that ground, about nine tenths is paved on
  the photo at the Austrian airports and Munich, a twentieth grass); `piste-flaeche`, the airport's areas (aprons in
  full, every `area:aeroway`, helipads) and the paved car parks and road areas inside its fence, over the grass like
  the tiles' aprons; `piste-saum-osm`, the same halo as above from OpenStreetMap's own lines (taxiways, taxilanes,
  runways and stopways at their mapped width or ICAO's for the code letter, plus the shoulders) and areas, under the
  grass. Loads from zoom 11 near an airport, with or without the aircraft.
- Measured on a 10 px grid inside the fence against the photo (grey paving drawn green / green grass drawn as paving),
  Vienna at zoom 15 and 16: terminal 31 % / 9 % before, 0.3 % / 42 % of the few grass points after (grass islands by
  the piers, unmapped); west aprons 29 % / 7 % to 0.1 % / 15 %; east aprons 39 % / 3 % to 6 % / 5 %. At Graz,
  Klagenfurt, Linz and Salzburg the remaining "paving drawn green" is mostly the photo's dry, greyish grass under
  mapped grass, not paving. The tiles' own runway polygons are drawn paved even where they are grass (Graz's grass
  strip): the tiles carry no surface.
- The close-up grass sits right over the map's grass (under the pitches, water and paving); runways, the taxiway
  paving and markings over the streets. All of it is hidden in the photo look, which shows the photo's own paving
  (`piste-linie` was not hidden there before).

### Cockpit windows and noses of every airliner family (2026-12-06, night)

Measured the way the 747, A320 and 737 were. Each maker's dimensioned drawings were rendered at 600 to 2400 dpi and the
scale checked against two or more printed dimensions. The nose outline and every window pane's corners were then
found as drawn lines with a script, not read by eye. Only numbers went into `NOSE` and `CPW` in site/aircraft-shapes.mjs:
the nose's top and bottom per station as shares of the half height, its half width per station (`phw`, new), and
the panes in metres (`m: 1`, as the A320's).

| family | drawing | note |
| --- | --- | --- |
| 777 | Boeing D6-58329-2 rev G, 777-300ER (2.3.2 side, 2.2.2 front, 9.2.2 plan) | nose full at 10 m; centre post 0.36 m wide at its foot |
| 787 | Boeing 787 ACAP, 787-9 (raster scans: +-4 cm) | one side window; the windscreen's curved lower edge (sag) |
| 767 | Boeing 767 ACAP, 767-300ER (2.2) | drawn 2.5 % taller than the printed 5.41 m: heights scaled |
| 757 | Boeing 757 ACAP, 757-200 | the drooped nose, windows low on it; heights scaled 0.978 |
| A330, A340 | Airbus AC A330 rev 35 (2-2-0) | the A340's nose the same within 1 % |
| A350 | Airbus AC A350 rev 17 (2-7-0's larger nose) | rounded panes in the dark mask, +-5 to 10 cm |
| A380 | Airbus AC A380 rev 21 (2-7-0 fitted to 2-2-0) | between the decks, +-10 to 15 cm |
| A220 | Airbus A220 ACP issue 014-01 | fuselage 3.51 by 3.72 m as drawn |
| E-Jets | Embraer E190 APM-1901 rev 24 (the large nose on p19) | one side window |
| CRJ | CRJ900 APM CSP C-020 rev 11 | one band, a windscreen and one side window |
| ATR 72 | ATR's dimensioned three-view (no free planning manual) | +-3 cm |
| Dash 8 Q400 | De Havilland's specification sheet (8 cm a pixel) | the least sure, +-8 cm |

The MD-11, ERJ, RJ85, the business jets and the small aircraft keep their earlier shapes. Checked as hangar renders of
the noses (`scripts/aircraft-hangar.html?view=nose`); the drawings and measuring scripts are in the session's scratch
folder, not in the repository.

### Landing gear, steering and the wing's moving parts (2026-12-06, night)

- The gear (`GEAR_GLSL`, one motion for the map and the hangar page): coming up, the bay doors open (the first 13 % of
  the nine seconds), the legs fold with an ease in and out, the doors close. Going down, the doors open, the legs fall
  free (speeding up, the dampers slowing the last part), the doors close again. Doors: the nose gear's ahead of the
  strut and one riding on it, a door on each main strut, a wide body's wheel-well doors near the keel, the body
  gear's. Closed they are the belly's own skin and are not drawn. Every jet leg's folded wheels lie inside the belly.
- Nothing of the gear through the wing (2026-12-07): the wing legs were hinged high enough for their wheels to fold
  into the round belly (the models have no belly fairing; since 2026-12-07 the A380 has one), and on every low-wing jet that put the hinge 0.3 to 1.7 m
  above the wing's upper skin: with the gear down the leg's top and its light grey strut door stood out of the wing
  by the fuselage, stowed the folded leg and door lay on top of the wing root (A320 family 0.27 m, A330 1 m, 777 and
  A380 0.8 m and more). Now the hinge lies in the wing box: under the upper skin over the strut door's width and,
  folded, 0.16 m under it all the way across to the fuselage (`wingCap`, from the airfoil as the mesh has it). The
  part of the leg inside the fuselage moves up by the hinge's drop and in by 0.84 of it over the second half of the fold
  (packed in `a_z.w`, see `GEAR_GLSL`), so the wheels stow where the high hinge had them. The A380's body gear lies
  its six-wheel bogie flat as it folds aft (a stowing tilt over 45 degrees turns with the leg; standing on end its
  wheels came out of the fuselage's sides) and the body gear's doors are hinged under the belly, not on its side. The
  RJ85 (BAe 146) has its gear fairings low on the fuselage like the ATR (the legs hung from the high wing and their
  folded wheels stood out of its top; its track is now 3 m, not the real 4.7); flap track fairings are no thicker
  than 0.4 of the wing over them (on the small business jets they came through it), and their part behind the wing
  goes aft and down with the flap over it (material 14.2): fixed, the light fairings stood up through every jet's
  flaps once they were set.
- Checked with `scripts/aircraft-pierce.html`: every airliner model rendered by its parts' classes with and without
  the gear, doors and fairings, straight from above, the gear every 0.05 of its travel going down and coming up, down
  on the ground and in the air, up, with flaps up, half and full and spoilers down and up: nothing shows over the
  wing, the fuselage or the moving surfaces. Left: on the large business jet model, for about half a second of each
  cycle, the edge of a wheel at the wing root by the fuselage (dark, 10 to 30 pixels of 700 by 700 from above); one
  pixel of the MD-11's nose gear door; the 747's and A380's open body gear doors seen from above beside the set
  flaps, which is where they are.
- Bogies tilt about their pivot in the air and come level on the ground. Direction per type, from text sources
  (manuals quoted on forums, accident reports): 777 13 degrees toe up and 5 down to stow; 787 up to land and down to
  stow; 767 down; 757 and 747 up; A330/A340 wing gear up and level to stow; A340 centre gear, A350 and A380 down. The
  angles are unsure except the 777's.
- The take-off bob: the take-off profile's lead over the delayed readings is now given back at most 1 m/s. Faded
  with the profile, it pulled the climb from 10 to 3 m/s and back within ten seconds, just as the gear came up.
- Nose-wheel steering: on the ground and slow, the nose wheels, axle and torque links turn about the strut by
  atan(wheelbase / turn radius), with the radius from the drawn turn rate and speed. It stops at the tiller's limit
  (A320 75, 737 78, 777/747/A380/787/A350 70 degrees), keeps its angle standing, turns the other way when pushed
  back, and is none in the air. `p.steerT`, set by the ground code, wins.
- Steered rear axles (2026-12-07): the 777's main bogies' aft axle (up to 8 degrees) and the A380's body gear's aft
  axle (up to 15) turn the other way from the nose wheels, by atan(the axle's distance behind the turn's centre line
  times tan(the nose wheel's angle) / the wheelbase) (`aftSteer` in site/aircraft-shapes.mjs: the 777-300ER 4.6
  degrees at 60 of nose wheel, 7.3 at 70; the A380 10.9 and 15). Real systems switch in only above 13 (777) or 20
  (A380) degrees of nose wheel; drawn from the start they are under a degree there. The angle rides in the instance
  with the share off the ground (`i_x.x` plus 2 x tenths of a degree), its wheels are flagged in `a_z.w` (5e6). The
  hangar page turns them with `steer=` and has a view from below (`view=below&zoom=4&at=-2`).
- The wing's moving parts (`SURF_GLSL`, detail models; materials 14 to 18; the instance is 24 floats with `i_ms`):
  - Fowler flaps in two panels a wing, sliding aft and down, then turning down.
  - Slats forward and drooping.
  - Spoilers: full on the roll-out, 0.4 as a speed brake on a steep descent above 2,500 m, a little on the wing whose
    aileron rises in a roll.
  - Ailerons: the outboard trailing edge (the wing ends at 78 % of its chord there), deflecting with the roll rate.
  - Reversers: the sleeves slide aft by 16 % of the cowl and open the dark cascades. The A320's CFM pivoting doors
    are drawn as sleeves too.
  - Elevators (material 19, 2026-12-07): the tailplane's rear 30 % from the fuselage's side (a T-tail's fin) to the
    tip, up to 20 degrees, both up for the nose up: full up at 3 degrees a second of pitching up (the rotation, about
    0.9 of it on the VIE departure), part of it in the flare, down as the nose is lowered (at most 0.6), none
    standing or taxiing slowly.
  - Rudder (material 20): the fin's rear 30 % from just above its root (the MD-11 above its engine, the ATR above
    its tailplane) to under the tip (a T-tail's tailplane), up to 25 degrees about its leaning hinge line. A quarter
    at 3 degrees a second of turn in the air, more on the runway above 25 m/s where the centreline is held with it,
    none taxiing (the nose wheel steers). Painted as the fin (its `a_z` keeps the fin's chord and height shares, the
    hinge's lean in `a_z.z`), outlined along its own normals. The wind is not known, so no crosswind rudder or de-crab.
  - Both packed into the instance without growing it: `i_ms.y` the spoilers plus 2 x the elevator in fiftieths,
    `i_ms.w` the reversers plus 2 x the rudder (see `SURF_GLSL`). The hangar page takes `elev=` and `rud=` (-1 to 1).
  - Directions checked (2026-12-07), in the shaders and on zoomed hangar renders (the model's +y is its left wing, on
    the map as in the hangar): the elevator's trailing edge goes up for nose up (`elev=1`, 737-800 side view) and down
    for `elev=-1`; the rudder's trailing edge goes to the right for nose right (`rud=1`, view=top over the tail: the
    pitch rate and the heading's rate both feed them with that sign in `moving()`); with the nose wheels steered right
    (`steer=60`, view=below) the 777-300ER's aft main axles and the A380's aft body gear axles turn left, against the
    nose wheels, as they should. Nothing needed changing.
- Scheduled as crews use them (`moving()` in site/aircraft.mjs):
  - Flaps: the take-off setting once taxiing out; retracted in steps at 300 and 900 m in the climb; set in steps near
    an airport as it slows (250, 195, 165 kt) and lowers (1,500 and 600 m); landing flap on short final; up once
    slow off the runway.
  - Ground spoilers and reversers: once each on the roll-out, the reversers to 70 kt.
  - The speeds are ground speeds; the data has no airspeed.
- `poseNow` gives the cockpit and the cabin `flap` (share), `flapDetent` (the lever's label: Airbus 0, 1, 1+F, 2,
  3, FULL; Boeing UP, 1, 5, 15, 25, 30, the 747's 10 and 20; the regionals' own), `spoiler`, `rev` and `steer`. They
  are null on fixed-gear types and helicopters. The hangar page takes `gear=` (0 to 1 going down, 2 to 3 coming up),
  `air=`, `steer=`, `flap=`, `slat=`, `spoiler=`, `ail=`, `rev=`.
- Checked on the 2026-12-05 VIE recording, headless: landings at FULL or 30 with spoilers and reversers, departures
  at 1+F or 5, then 1, then 0.

### Proportions of the airliner families (2026-12-07)

Measured off the same drawings, with the printed dimensions taken where they are printed (gear track, wheelbase,
door positions). Two kinds of number go into site/aircraft-shapes.mjs:

- **Family-wide, so every variant gets them** (the A320's and 737's forms): the nose gear from the nose (`ngx`), the
  engines' inlets ahead of the main gear (`exm`) with their span share and height (`ey`, `ez`), nacelle size and core
  (`engT`), the tail cone's length and end (`ltm`, `tailZ`), the fuselage's end short of the overall length
  (`fusOver`), fin and tailplane from the fuselage's end (`finE`, `tpE`), the tailplane's span and dihedral (`tpS`,
  `tpDih`), wheel sizes (`wd`, `nwd`), the belly over the ground (`hb`) and the wing's dihedral.
- **Only the measured variant**, in its TYPES entry: the wing as drawn (`wg`), the gear's stations and track (`gx`,
  `gy`), the tail cone's top and bottom per station (`tcT`, `tcB`, new), the engines' inlets (`ex`), the tailplane
  (`tp`) and the doors. The measured variants are the A330-300, A350-900, A380, 777-300ER, 767-300ER, 757-200, E190,
  CRJ900, ATR 72 and Dash 8-400.
- New code for this, used only where a family has the numbers: `tcT`/`tcB`, `wd`/`nwd`, `tpDih`, turboprop nacelles
  at `ex`/`ez`, rear engines at `ex`/`ez`/`ery`.

Each family was checked side by side with its drawing (hangar side view over the measured drawing):

- On the drawn lines: the A330, A350, 757, 767, 777, A380, E190 and CRJ900.
- Close: the ATR.
- The Dash 8's nacelle height is as unsure as its drawing.
- The 777's and 787's raked tips are not drawn on a measured wing (`tipDy` needs no `wg`).

The sibling variants (A332, A346, 772, 788, E175, CRJ7 and so on) take the family-wide numbers. Their wing, track and
tail cone still follow the rules of thumb.

### Engine ground clearance (2026-12-07)

A user asked whether the A320neo's engines touch the ground. They nearly did: the nacelles' lowest point stood 0.23 m
over the ground (A20N, A19N) and 0.17 m (A21N), not the printed 0.46 to 0.56 m. The cause was the nacelle's height
rule, not the gear or the ground placement. Types without measured engine heights hung the nacelle a share of its own
diameter under the wing, so the neo's larger LEAP-1A and PW1100G (2.4 and 2.45 m against the CFM56's 2.0 m) came out
0.4 m lower. On the real aircraft they sit higher and further forward on new pylons.

Now `eg` (the nacelle's lowest point over the ground, inboard and outboard, metres) places the nacelle where the maker
prints it, standing at a usual weight. That is the middle of Boeing's minimum and maximum, or Airbus's MRW and light
figures. The nacelle's axis lies `eg` plus its largest radius under it (a flattened inlet's, or the reverser sleeve's)
over the ground; the pylon follows it. Measured in the model: the ground is z = 0 with the gear down (wheels on it).

| type | printed (source) | was | now |
| --- | --- | --- | --- |
| A320ceo CFM | MRW 0.58 to 0.59, light 0.67 (Airbus AC A320 2-3-0) | 0.61 | 0.62 |
| A320neo LEAP-1A and PW1100G | MRW 0.46 to 0.47, light 0.56 (same) | 0.23 | 0.50 (A20N; A19N and A21N take the A320's figure, their own documents not read) |
| 737-800, -900 | 0.48 to 0.64 (D6-58325-7 2.3.2) | 0.37 | 0.56 |
| 737-700 | 0.46 to 0.61 | 0.37 | 0.54 |
| 737 MAX 7, 8, 9, 10 | 0.43 to 0.56 (D6-38A004 rev K 2.3) | 0.33, 0.38 | 0.50 |
| A220-100, -300 | 0.50 to 0.61, 0.58 to 0.66 (A220 ACP 3.1) | 0.47 | 0.56, 0.62 |
| E190, E195 | 0.49 to 0.51 (E190 APM 2.3) | 0.68 | 0.50 |
| E190-E2, E195-E2 | 0.38 to 0.39 (E2 APM 2.3) | 0.61 | 0.38 |
| 757-200 | 0.74 to 0.86 (D6-58327 2.3.1) | 0.71 | 0.80 |
| 767-300ER | 0.56 to 1.12 (767 ACAP 2.3.2) | 0.91 | 0.84 |
| A330-200, -300 | MRW 0.69 to 0.72, light 0.87 (AC A330 2-3-0) | 0.91 | 0.79 |
| A330-800, -900 | MRW 0.65 to 0.67, light 0.82 to 0.85 | 0.76 | 0.75 |
| A340-300 | inboard 1.25 to 1.42, outboard 2.35 to 2.59 (AC A340) | 1.60, 2.52 | 1.34, 2.47 |
| A380 | inboard 1.05 to 1.30, outboard 1.90 to 2.27 (AC A380 2-3-0) | 1.09, 2.28 | 1.18, 2.08 |
| 777-200LR, -300ER | 0.70 to 0.88, 0.73 to 0.99 (D6-58329-2 2.3) | 0.75 | 0.79, 0.86 |
| 777-9 | 0.84 to 0.86 (D6-86073 2.3.1) | 0.53 | 0.85 |
| 747-400 (and -400F) | inboard 0.71 to 0.93, outboard 1.32 to 1.80 (D6-58326-1) | 1.05, 2.09 | 0.82, 1.56 |
| 747-8 (and -8F) | inboard 0.73 to 0.96, outboard 1.90 to 2.07 (D6-58326-3) | 0.83, 1.86 | 0.85, 1.98 |
| 787-8, 787-10 | 0.71 to 1.07, 0.74 to 0.99 (D6-58333 rev Q 2.3) | 0.71 | 0.89, 0.86 |

Already within 5 cm and left as they were: A350-900 (0.82, printed 0.76 to 0.95), 787-9 (0.71, printed 0.61 to
0.79). Without a planning document here, left as they were: 737-300 (0.41), E170 and E175 (0.86), A340-600, 777-200
and -300 with the GE90-94 (0.93), MD-11, KC-135R (0.27, low), the rear-engined and high-wing types.
Checked with side and front hangar views before and after (A20N, A21N, B38M, B738, B77W, B779, A359, E290: the raised
nacelles stay under the wing; later B744, A343, A388, E190, A223, B738, B38M, B788 from the front). The pierce page
(gear, doors and fairings only, so no check of the nacelles) shows no change.

The 737NG and MAX also stood too low as a whole: the belly 1.15 m (NG) and 1.30 m (MAX) over the ground under the
wing, where the MAX document prints the fuselage's bottom at 1.27 to 1.55 m and its top at 5.08 to 5.51 m. The NG sits
a little nose down (its forward cargo door 0.18 m lower than the MAX's, the aft one 0.23 m higher), so at the main
gear its belly is the MAX's: both now 1.4 m (the MAX 10 1.45), the fuselage's top 5.28 m. The 737-300 keeps 1.15 m.
The 737 family's fin top is now pinned to the printed height like the measured families' (it stood at 12.70 m, the
-300's too, against 12.37 to 12.62 and 11.13).

The ground placement is not the cause: on the ground the model stands with its wheels at the drawn height 0 (the
reading's height minus the airport's, `drawnHeight(0)` is 0, and the per-aircraft lift that keeps two planes apart is
off below 5 m), and the model's own ground is its wheels' bottom.

### The A380 outside (2026-12-07)

A user saw the A380's wings cover part of the lower window row. Measured against Airbus's "A380 Aircraft
Characteristics, Airport and Maintenance Planning" (rev 21, December 2026): 2-2-0 (side, front and plan views, page 34
and 35, rendered at 600 to 2400 dpi, 42.34 px a metre at 600), 2-3-0 (ground clearances), 2-7-0 (door locations). Heights
are over the fuselage's centre line, midway between the printed crown and keel (8.41 m apart); the side view's frame
sits 0.075 m lower (its crown drawn 4.28 m over its middle). Expected (document) against the model before:

| item | document | before | now |
| --- | --- | --- | --- |
| main deck window row, middle | -0.41 m (drawn), 1.05 m over the sill | -1.18 m (behind the wing's root) | -0.41 m |
| upper deck window row, middle | +2.36 m (drawn), 1.07 m over the sill | +1.98 m | +2.36 m |
| window spacing | 0.634 to 0.66 m (drawn) | 0.533 m | 0.64 m |
| main row, first and last pane | 7.94 and 52.05 m from the nose | 7.36 (half pane) to 48.2 m | 7.94 to 52.1 m |
| upper row | 13.0 to 53.3 m | 9.45 to 54.8 m | 13.02 to 53.32 m |
| doors M1 to M5 | 6.32, 16.5, 32.68, 44.74, 53.63 m, sill 5.10 to 5.42 m over the ground | U1 to U3 drawn on the main deck too; sills 1.2 m low | as printed, sill 5.17 m |
| doors U1 to U3 | 20.94, 40.3, 49.19 m, sill 7.87 to 8.15 m | at 14.5, 37.8, 59.6 m (one on the tail cone), 1.54 m tall | as printed, sill 7.91 m, full size |
| fuselage | 7.14 by 8.41 m, an ellipse within 0.07 m on the front view | 6.78 m wide (a waist shaping) | 7.14 by 8.41 m |
| keel over the ground | MRW 2.34 to 2.38 m, 300 t 2.45 to 2.59 m (F1) | 2.29 m | 2.44 m (a usual weight, as the engines' `eg`) |
| belly fairing | 15.65 to 46.9 m (side view), BF1 1.66 m over the ground at about 28.7 m, 8.5 m wide (front view), not wider than the fuselage in the plan view ahead of the wing, 4.23 to 3.75 m half width behind it (38 to 42 m) | none | as drawn (`bf`): bottom 0.63 m under the keel at 28.7 m, its edge on the fuselage 1.55 m under the centre line by door M3 (its sill 1.48 m) |
| wing's upper skin at the fuselage | -1.52 m (front view) | -1.06 m | -1.52 m |
| wing's outline per span (front view) | top -1.04, -0.58, +0.22, +0.71 m at 8, 11.9, 20, 28 m; bottom -2.75, -1.80, -0.67, +0.05 m (drawn, unloaded) | 4.5 degrees throughout, 20 to 35 % too thick mid-span | as drawn inboard, bent down outboard to the standing heights: top +0.14, +0.42 m at 20 and 28 m (`wf`) |
| wing tip fence | W1 7.55 to 8.27 m, W2 5.27 to 5.97 m over the ground (2-3-0); 2.28 m tall, aft point 52.07 m | a sheet of no thickness from 6.0 to 8.5 m, in the plane of the wing's end | a plate 0.2 m thick from 5.60 to 7.90 m, aft point 52.03 m |

Notes:
- The drawn front view is the unloaded wing: its tip is 0.9 m higher than the printed standing heights (the A330's
  drawing does the same). The model takes the drawn outline inboard and bends it down outboard by 1.04 m x
  ((y - 3.6) / 36.1)^3.2 (0.89 m the drawing's unloaded tip, 0.15 m the keel standing that much higher than drawn),
  so the tip's fence stands at W1/W2 (the middle of MRW and 300 t); at the outer engine the bend is 0.2 m, as its
  printed height asks. One shape for the ground and the air: in cruise the real wing bends up, the model's outer
  wing stays level (a choice to revisit).
- The flaps, slats and spoilers are straight panels between the wing's measured stations, each turning about its own
  hinge (one panel bent across a station turned off its hinge, and a flap track fairing showed through the flaps half
  set); the flap track fairings are 0.34 of the wing's thickness there (0.4 elsewhere).
- The rows and doors are painted by height (`rowH`, `doorM`, the 747's way): by angle they sagged where the nose's
  sections still grow (M1 0.3 m low). Both rows' first and last panes are whole (`W3.z` 3), the windows keep 0.75 m
  clear of the doors' sides as drawn.
- The side view hides the main row behind the outer wing from about 29 to 46 m: in the model as on the drawing; the
  row runs on behind it.
- Engines (`eg` 1.18 and 2.08 m), gear, fin, tailplane, tail cone and the nose were already on the drawn lines and
  stayed; the gear's bays and doors now lie in the fairing's underside (`bellyZ`). The pierce page shows nothing of the
  A380's gear through the wing or the body from above or behind any more (before: the open body gear doors beside
  the flaps); from ahead 5 pixels of an open door against the fairing.
- Unchanged: the in-flight wing bend, the A380's 2-3-0 slat and flap heights. The fence's outline is an estimate: an
  arrowhead from the leading edge to a 0.8 m tip chord top and bottom, its height from 2-3-0 and its aft point from
  the plan view; the side view's drawn fence agrees roughly.
- The other wide bodies' main rows clear their wing's upper skin at the fuselage by 0.84 m (747-400, -8) to 1.27 m
  (787-9), the A380's now by 0.93 m (it overlapped by 0.29 m): none had the A380's defect.

Wing tips of every type (same date): the devices (sharklets, blended and canted winglets, the A350's curved tip, the
737 MAX's split tip, the A320's and A380's fences) flickered where the wing ends. The wing's end was a flat cap; the
fences were drawn as sheets of no thickness in the plane of that cap (z-fighting: the A380 fence's red and the wing's
grey alternated, the A320's fence was crossed by the wing's end), and every winglet's root was thinner than the cap,
which showed round it as a light step (no flicker seen on the 737 MAX in the chase view before or after). Now a device starts on the
wing's end section itself (the same corners), the wing's end has no cap, each winglet section keeps its thickness
across the device's own span as it turns up (it thinned to millimetres), and a fence is a vertical plate round the
wing's end (the wing ends in its middle plane). Every model with a device changed by those parts only (20 fewer
vertices, the fences 16 more); the B747-8, 777 and 787 (raked tips) did not change. Checked on the map with the local
replay of 2026-12-05 (UAE62T, an A380 at FL400): far out, in the chase and the side view, before and after.

Mesh size: the A380's detail model 6218 to 6781 vertices (the fairing 255, the wing's two new stations 36, the moving
parts split at the stations 160, the fence and the open wing end the rest), the far model 283 to 293 (one station).
Every other model with a tip device lost 20 vertices (the caps), the A320ceo family gained 16 (the fence).

The hangar page takes a free camera (`eye=x,y,z&tgt=x,y,z&fov=`, model metres) and `tip=distance,azimuth,elevation`
(a look at the right wing's tip); `at=` and `atz=` move the side and front views. Measuring scripts and renders are in
the session's scratch folder (`a380fix`), not in the repository.

## Weak points

- adsb.fi's terms ("personal, non-commercial") may not cover a public site; ask before going live.
- The board is inferred: no schedule, no flight numbers, times estimated, an aircraft that lands while the region is
  not read is missed, and the first minutes after the relay starts lack history.
- Routes from standing data are often stale; the plausibility check hides wrong ones, so many rows say "Herkunft offen".
  The guessed destination covers about a quarter of those (right in about nine of ten); in cruise over a dense
  low-cost network it often stays unsure, and two airports close together (Venice and Treviso, Linate and Malpensa)
  are told apart only on the approach. Flights seen whole need the relay to watch both ends.
- The model class comes from type lists; uncommon types fall back to their emitter category. Proportions beyond
  length, span and diameter (wing position, chord, fin, engine placement) are rules of thumb, not per type.
- Runways from OpenStreetMap without displaced thresholds or the elevation of each end (the world's from OurAirports
  have the displaced thresholds, not the slope either; 416 of their runways have no places and are left out, so 372
  airports have only their field height); the landing aims 400 m past
  the threshold whatever the type; the take-off does not know the intersection it starts from.
- A landing with readings late (the ground flag came 14 s after touchdown at VIE) is first drawn rolling too fast and
  then brakes harder than it did; a take-off whose readings stop at rotation climbs by a profile, not by its own rate.
- The aircraft code costs about 1.5 to 2.5 times the CPU per frame of 2026-12-05 (more per aircraft: turn, blend,
  runway, attitude).
- The world's runways are OurAirports' places: at the 46 where both exist, thresholds within 4 m of OpenStreetMap's
  at the median but a tenth of them over 100 m off (Skopje 519 m, Sofia 409 m at one end): there the aircraft lands
  beside or short of the tiles' runway. Its field heights are the airport's, not each threshold's.
- A close view (its radius under about 150 km) far from the middle of every circle of the relay's grid asks none: at
  1,862 of the 3,242 airports with scheduled service no circle's middle lies within 50 km (the least radius the page
  sends) plus half its radius (1,675 of them also outside every fast region; worked out from relay/air.mjs and
  relay/grid.json and seen in a local replay at Palma, Denver and Hong Kong, not checked on the live relay), so close up there no aircraft come unless the view was wider in the last
  minute or one is flown along with. The relay would need to ask the circles whose whole disc reaches the view.
- Ground height is the nearest airport's, so over the Alps planes are drawn above a flat map at their height above
  the sea.
- Far from the fast regions an aircraft is read every one to five minutes and flown on in between: a turn made
  meanwhile shows as a slow correction; where adsb.fi has no receivers (much of Africa, Siberia, the oceans) there are
  none, and the grid leaves empty ocean out.
- The usual times need three days of the same flight seen by the relay; the take-off where the relay did not see it
  is an estimate from a typical speed.
- On the ground at airports without a network file (beyond the relay's 46) aircraft are drawn along a curve through
  their readings, a few seconds behind, and driven along it (see "Lining up and turning off"), not along the taxiways:
  they cut corners the real ones go round, or round ones they cut, and a reading gap of half a minute is still a long
  straight blend.
- On the ground an aircraft is drawn 5 to 30 s behind real time (at VIE about 10 s) and holds when its next reading is
  late; where ground readings come a minute apart (FRA in the 2026-12-06 recording) it holds often and is re-anchored
  after long gaps; after landing at FRA (no ground readings during the roll-out there) it is still drawn back onto the
  runway or turned now and then. Near the ground in the air it is drawn up to 20 s behind as well; take-offs still
  show a hop now and then (up 20 m and down again before the climb: 3 per recording, on main before this round too),
  and a departure's card can say "Going around" (seen once at VIE). Holds: 70 in 22 min at VIE (a late reading), each a few seconds. The card's speed is the reading's,
  not the delayed drawn one.
- Only LOWW and EDDF have the taxiways' names in their network files; the classes come from the network's shape for
  all, but `python3 -I scripts/fetch_taxiways.py` (46 Overpass requests) would add names everywhere.
- Far out with many aircraft the frame cost has not been profiled with the grid's extra aircraft (no point sprites
  below a pixel size yet).
