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
adsb.lol's `/api/0/routeset` uses the same data (quota free, at most 100 callsigns a call); not used, our check is
the same and needs no second service.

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

Deno, no dependencies, one file plus `relay/airports.json`.

- **Regions** (fixed, not arbitrary points, so answers can be shared): `wien` (60 nm round VIE, every 2 s while
  wanted), `at` (250 nm round the middle of Austria: all of it and its neighbours up to Munich, Prague, Budapest,
  Zagreb, Venice, every 6 s), and 22 European capitals (200 nm, every 15 s).
- **Demand**: a region is read only while a map asked for a view touching it in the last minute (or it is listed in
  `AIR_ALWAYS`). Of the wanted regions the most overdue is read next; never more than one request per `AIR_GAP_MS`
  (1,100 ms) to adsb.fi. When many regions are wanted at once they are simply read less often.
- **Answers**: `GET /air?b=west,south,east,north&z=zoom` the aircraft in that box (far out, below zoom 8, one per grid
  cell, those in the air and the larger first; at most 800), `GET /air/board?apt=LOWW` or `?lat=&lon=` an airport's
  board, `GET /air/flight?hex=` one aircraft's airline, type, route and state, `GET /air/health`. JSON, gzip when
  asked, `Cache-Control: public, max-age=1` (board 5 s, flight 10 s), the same question within a second answered from
  memory, CORS only for the origins in `AIR_ORIGINS`, at most 10 questions a second per address.
- **Row**: `[hex, callsign, type, registration, lat, lon, altitude ft (null on the ground), ground speed kt, track,
  vertical rate ft/min, seconds since the position, model class S/R/N/W/H, state "L:LOWW"/"D:LOWW"/"", ground height m]`.
- **Model class**: by ICAO type code (lists of wide bodies, regional types, narrow bodies, helicopters, a pattern for
  small planes and business jets), by the emitter category only when the type says nothing (OE-XCH, a Cessna 441
  sent with the helicopter category, stays a small plane). Towers, ground vehicles and category C entries are dropped.
- **Replay**: `AIR_REPLAY=reading.json` plays a recorded adsb.fi answer: every aircraft flies on along its track,
  climbs or sinks at its rate, lands at VIE when it reaches the field, with a little jitter and every seventh reading
  4 s old (to test the smoothing). No ADS-B request at all; routes still come from standing data unless
  `AIR_NO_ROUTES=1`.

### What it needs to run on a server

Deno 2 on the VPS (or the Pi), the two files of `relay/`, outgoing HTTPS to `opendata.adsb.fi`, `api.adsb.lol` and
`raw.githubusercontent.com`, and a public HTTPS name in front of it (for example `air.nenaj.at` through Caddy or the
existing reverse proxy, proxying to `127.0.0.1:8790`, with `AIR_TRUST_PROXY=1` so the per-address limit sees the real
address). Run it as its own unprivileged user under systemd:
`deno run --allow-net=opendata.adsb.fi,api.adsb.lol,raw.githubusercontent.com,127.0.0.1:8790 --allow-env --allow-read=/opt/air relay/air.mjs`
with `AIR_PORT=8790 AIR_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at AIR_ALWAYS=wien`, `Restart=always`,
memory not measured (it holds a few thousand aircraft at most). Then on the site: set `AIR_ONLINE` in `site/app.js` to the relay's base URL (standalone it
answers at the root, so `https://air.nenaj.at`; the client asks `<base>?b=...`, `<base>/board` and `<base>/flight`),
and add that origin to `connect-src` in the three places that write
the pages' Content Security Policy: the `/*` rule in `site/_headers`, `scripts/pages.py` (the static pages' rules)
and `pageCsp()` in `worker.js`. Until `AIR_ONLINE` is set the feature stays dormant online: no setting, no request.
Later, an own receiver on the Pi (readsb) can feed the relay directly instead of adsb.fi for the `wien` region (and,
fed to adsb.lol, gives a feeder key with 7,200 requests a day).

### On your own computer

`local/serve.mjs` runs the same relay inside the portable app under `/air` on both of its addresses and names it on
the map pages (`data-air="/air"`), so no CSP change and no CORS are needed there. So the portable app now contacts
adsb.fi (and GitHub for the routes) by default, each user's copy for itself, but only while a map looks at aircraft
(no region is read always); `deno compile` takes `relay/` in by the import. `AIR=off` leaves the aircraft out; `AIR_REPLAY=file` plays a recording.

## In the browser (`site/aircraft.mjs`)

- Loaded once the map is at zoom 6 or closer (all Austria in view), on the world map from zoom 2. Not while
  navigating, not while the page is hidden, not after a quarter of an hour untouched.
- **Readings**: the view plus a quarter on each side, snapped to a quarter degree (nearby views ask the same question
  and the relay answers it once); every 2 s from zoom 9, 4 s from zoom 6, 8 s further out; after a failure less often,
  up to once a minute.
- **Movement**: each reading is a base (place at the relay's time minus the position's age, speed, track, vertical
  rate); in between the aircraft flies on along it, at most 25 s. The relay's clock is used, not the visitor's. A new
  reading puts the aircraft where the new base has it plus the difference to where it was drawn, and that difference
  fades out over 3 s (smoothstep); any step against the heading is held instead (it stands a moment, it never goes
  back). Over 3 km off: taken at once. The heading turns at most 12 degrees a second, and the turn banks the model.
  Gone from two answers or 30 s without a reading: it fades out.
- **Height**: the relay's height above the sea (the satellite altitude less about 150 ft of geoid, else the
  barometric one corrected by the crew's pressure setting: on 2026-12-05 at 1037 hPa the barometric altitude read
  about 650 ft low, an aircraft rolling out at VIE reported -50 ft) minus the height of the ground under it as the
  relay knows it (the nearest airport's within 40 km, else sea level: the map is flat). The card shows the same
  height. Drawn true up to 1,000 m, above that 40 % of the rest (a jet at 11 km is drawn
  at 5 km, below the camera of a tilted city view).
- **Models**: five shapes of a few dozen faces (small high-wing plane with a propeller, regional jet, narrow body,
  wide body, helicopter with its rotor disc), white with a light belly, dark windscreen, grey engines, the airline's
  colour on the fin, an ink outline about 1.5 px wide, the sun as on the vehicles. Real size close up; further out at
  least 20 to 40 px long by kind. A soft shadow on the ground under each, fainter the higher it flies, and in a tilted
  view a dashed line from the shadow up to the aircraft. All drawn instanced: three draws of instances plus the outline
  pass, one buffer upload a frame.
- **Badges**: the callsign (else the registration, else the hex code) in white on the airline's colour, an ink rim,
  from zoom 9; below zoom 12 only where it does not cover another. Drawn from one texture of 256 slots, a slot written
  when a new callsign shows.
- **Frames**: while aircraft are on screen about 30 a second (60 at the 60 fps setting), but never more often than the
  fastest of them moves a pixel (far out that is a few a second), at most 10 a second at the battery saver setting or
  with reduced motion. None while none is on screen. The vehicles' own frames come on top and share them.
- **Tap**: the nearest aircraft or badge within a finger's width (it is checked before the places' blips, after the
  vehicles).

Setting: "Flugzeuge auf der Karte" in the settings (on by default, shown only when a relay is configured), stored
as `tv-air`; the motion setting ("Bewegung der Öffis") applies to aircraft too. 25 new texts in all 53 languages.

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

## Weak points

- adsb.fi's terms ("personal, non-commercial") may not cover a public site; ask before going live.
- The board is inferred: no schedule, no flight numbers, times estimated, an aircraft that lands while the region is
  not read is missed, and the first minutes after the relay starts lack history.
- Routes from standing data are often stale; the plausibility check hides wrong ones, so many rows say "Herkunft offen".
- The model class comes from type lists; uncommon types fall back to their emitter category.
- Ground height is the nearest airport's, so over the Alps planes are drawn above a flat map at their height above
  the sea.
- Outside the configured regions (and far from European capitals) there are no aircraft.
