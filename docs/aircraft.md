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
  board, `GET /air/flight?hex=` one aircraft's airline, type, route (both airports with their place), state, the
  relay's clock (`now`), since when it is in the readings (`first`), its take-off where the relay saw it at the
  airport it came from (`dep: {t, est}`, est when worked out from how far it had come when first seen climbing out),
  the landing it expects when it is coming down at the one it goes to (`eta`), and its height and speed over the last
  half hour (`hist`: [time, ft, kn], one every 30 s at most, 60 at most, kept with the aircraft and gone with it),
  and `pending` while its route and airline files are still being fetched (the card then asks again, and says no
  route only once it is not pending), `GET /air/health`. JSON, gzip when
  asked, `Cache-Control: public, max-age=1` (board 5 s, flight 10 s), the same question within a second answered from
  memory, CORS only for the origins in `AIR_ORIGINS`, at most 10 questions a second per address.
- **Row**: `[hex, callsign, type, registration, lat, lon, altitude ft (null on the ground), ground speed kt, track,
  vertical rate ft/min, seconds since the position, model class S/R/N/W/H, state "L:LOWW"/"D:LOWW"/"", ground height m]`.
- **Model class**: by ICAO type code (lists of wide bodies, regional types, narrow bodies, helicopters, a pattern for
  small planes and business jets), by the emitter category only when the type says nothing (OE-XCH, a Cessna 441
  sent with the helicopter category, stays a small plane). Towers, ground vehicles and category C entries are dropped.
- **Replay**: `AIR_REPLAY=reading.json` plays a recorded adsb.fi answer: every aircraft flies on along its track,
  climbs or sinks at its rate, lands at VIE when it reaches the field, with a little jitter and every seventh reading
  4 s old (to test the smoothing). A file of many answers, one a line (JSON Lines, as adsb.fi gave them every 2 s),
  is played as it was recorded, round and round, each aircraft as old as it was then (`AIR_REPLAY_AT=s` starts that
  many seconds in). No ADS-B request at all; routes still come from standing data unless `AIR_NO_ROUTES=1`.
- **Ages and ground tracks**: a row's age to 0.01 s (0.1 s was 5 m of scatter at jet speed). On the ground the
  heading, not the track: adsb.fi kept an A319 turning off the runway at VIE on "track 295.66", the one from the air,
  for half a minute while its heading turned with it.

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
  `scripts/fetch_runways.py`; centreline ends, width, numbers, field height). From each reading: an aircraft in the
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
  colour with a dashed centreline from zoom 14; `piste-linie` in `site/app.js` draws the tiles' taxiway lines at about
  their width from zoom 12 (not their runway lines: a grass strip would look paved). That is a change of the base
  map at every airport, made for the aircraft; it can go without them.
- **Height**: the relay's height above the sea (the satellite altitude less about 150 ft of geoid, else the
  barometric one corrected by the crew's pressure setting: on 2026-12-05 at 1037 hPa the barometric altitude read
  about 650 ft low, an aircraft rolling out at VIE reported -50 ft) minus the height of the ground under it as the
  relay knows it (the nearest airport's within 40 km, else sea level: the map is flat). The card shows the same
  height. Drawn true up to 1,000 m, above that 40 % of the rest (a jet at 11 km is drawn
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

## Weak points

- adsb.fi's terms ("personal, non-commercial") may not cover a public site; ask before going live.
- The board is inferred: no schedule, no flight numbers, times estimated, an aircraft that lands while the region is
  not read is missed, and the first minutes after the relay starts lack history.
- Routes from standing data are often stale; the plausibility check hides wrong ones, so many rows say "Herkunft offen".
- The model class comes from type lists; uncommon types fall back to their emitter category. Proportions beyond
  length, span and diameter (wing position, chord, fin, engine placement) are rules of thumb, not per type.
- Runways from OpenStreetMap without displaced thresholds or the elevation of each end; the landing aims 400 m past
  the threshold whatever the type; the take-off does not know the intersection it starts from.
- A landing with readings late (the ground flag came 14 s after touchdown at VIE) is first drawn rolling too fast and
  then brakes harder than it did; a take-off whose readings stop at rotation climbs by a profile, not by its own rate.
- The aircraft code costs about 1.5 to 2.5 times the CPU per frame of 2026-12-05 (more per aircraft: turn, blend,
  runway, attitude).
- Ground height is the nearest airport's, so over the Alps planes are drawn above a flat map at their height above
  the sea.
- Outside the configured regions (and far from European capitals) there are no aircraft.
