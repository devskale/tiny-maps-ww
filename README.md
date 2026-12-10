<p align="center">
  <img src="docs/img/banner.webp" alt="tiny maps: the real world as an open-world game map" width="100%">
</p>

<p align="center">
  <b><a href="https://maps.nenaj.at/wien">Open Vienna</a></b> &nbsp;·&nbsp;
  <a href="https://maps.nenaj.at">The world</a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-FF3D8F?style=flat-square" alt="Code: MIT"></a>
  <a href="https://www.openstreetmap.org/copyright"><img src="https://img.shields.io/badge/data-ODbL-2E91B0?style=flat-square" alt="Data: ODbL"></a>
  <img src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers%20free-0A121E?style=flat-square" alt="Runs on the Cloudflare Workers free plan">
</p>

**tiny maps** turns the real world into an open-world game map. Every café, ATM and tram stop is a blip. Tap one for its
opening hours or the next departures, and get a route there. No ads, no cookies, no accounts.

## Every place is a blip

<img src="docs/img/map.webp" alt="Vienna's Innere Stadt in 3D with blips for every place, the legend with counts per kind and the minimap in the corner" width="100%">

- **Wiens Gemeindebauten** as a warm red: every Anlage of Wiener Wohnen with its houses whole in the colour from street level, a blip from afar, and a card with the year, the flats and Wiener Wohnen's data sheet ([docs/gemeindebauten.md](docs/gemeindebauten.md)).
- **56 kinds of places**, from coffee houses, wine taverns and sausage stands to ATMs, pharmacies, toilets, drinking
  fountains, garages, stations and taxi ranks. Filters for vegan, vegetarian, kosher and halal, and every filter lives in the link,
  so a shared map shows the same.
- **An info card for each place** with opening hours and "open now", address, phone and website, and whether you get in with a
  wheelchair where OpenStreetMap records it. Stations list every line.
- **The map as a list ("In der Nähe").** What is around, grouped by kind and nearest first, each with its distance
  and compass direction and an arrow pointing there: the next departures at the nearest stops, free chargers, open
  or closed, step-free or not. Made for screen readers and the keyboard (key I, or the first Tab stop), useful for
  anyone; a row opens the place's card, and the list follows the map (see [docs/accessibility-plan.md](docs/accessibility-plan.md)).
- **Routes** by car, bike or on foot, plus public transport trips in Vienna, leaving now or at a time you pick.
  Before the first navigation a short notice says that routes, limits and times come without guarantee and that the
  road and its rules come first. Fixed speed cameras in Austria show on the map; their announcement is off until you
  confirm a question about the law, and it only speaks in Austria, never in Germany or Switzerland.
- **Free chargers.** A charger's card says how many of its points are free right now ("2 von 2 frei") and the price
  when paying directly, from E-Control's register of Austria's public charge points; the car route planner and the
  navigation list the free ones near you, at the destination or on the way, and take one as a stop
  (see [docs/charging.md](docs/charging.md)).
- **Weather warnings and river levels in Austria.** GeoSphere Austria's official warnings as faint areas in their
  colour, a note at the top while you look at one, and a line in the route planner when a route crosses one before
  you arrive; eHYD's river gauges as dots in their class (raised water and flood stages from far out), each with its
  level, trend and the Land's own page. Both are switches in the settings
  (see [docs/live-at.md](docs/live-at.md), also why fuel prices are not on the map).
- **Events.** Christmas markets, the Silvesterpfad's stages, the flea market and a short list of big dates (the
  Eistraum, the Opernball, the Vienna City Marathon, festivals in Salzburg and Bregenz) as gold diamonds, only while
  they are on or about to begin, with a small label ("bis 21:00", "ab 19:30"). A tap shows today's hours, the dates,
  the place and the organiser's page; the search finds them by name and "In der Nähe" lists them first. A row in the
  legend and a switch in the settings (see [docs/events.md](docs/events.md)).
- **What's new, once.** After an update with something big, a small note at the top of the map opens the big new
  things first; never on a first visit or on the move, never twice. "Was ist neu" in the settings lists the recent
  days quietly, and the note can be switched off (see [docs/whats-new.md](docs/whats-new.md)).
- **Spoken directions in German, English, Turkish, Polish, Croatian, Bosnian and Serbian** that follow your position.
  The voices are [tiny-voca-de](https://github.com/marselnenaj/tiny-voca-de), [tiny-voca-english](https://huggingface.co/oddadmix/tiny-voca-english)
  and three open Piper-format voices (see [docs/voices.md](docs/voices.md)), small speech models that run inside the browser.
  The settings let you hear each voice and pick one (two in German, eight in English) and the speaking speed.
- **Voice commands while navigating** (German and English): tap the microphone, or say "Hey Maps" once you have
  switched that on, then "Stopp Tankstelle", "Wie lange noch", "Wo bin ich", "Zu Fuß weiter", "Nach Hause" or
  "Navigation beenden". A stop on the way is a choice of up to three places with their detour, answered by voice or a
  tap, and the destination comes after it. All of it is recognised on the device
  (see [docs/voice-commands.md](docs/voice-commands.md) and [docs/wake-word.md](docs/wake-word.md)).
- **The game look throughout:** 3D buildings and churches, a minimap that turns with you, and the district name in a
  brush script as you move. On a computer the map also moves with the keyboard, and the keys can be changed.
- **Landmarks in 3D:** in Vienna the Parlament (its portico, ramps, the Athene fountain, statues and flags), the
  Rathaus, the Hofburg and the Bundeskanzleramt are models of their own in place of plain blocks, in every look (their
  roofs wear the aerial photo in Miniatur and Realistisch), and a tap opens their card
  ([docs/landmarks.md](docs/landmarks.md)).
- **Realistisch, the look out of a window (settings):** the aerial photo as it is, the sky, haze and light by the
  sun's place at this hour, roofs wearing the photo, trees in the woods and parks, and the land's height while you fly
  along with an aircraft: for the driver's cab, the chase camera and the 3D cockpit
  ([docs/realistisch.md](docs/realistisch.md)).
- **Miniatur, the photo look (settings):** the map painted as a model world, in the browser's own shaders. Austria from
  basemap.at's aerial photos (Vienna from the City's own), the rest of the world from satellite pictures: NASA's Blue
  Marble on the globe, EOX's Sentinel-2 cloudless mosaic of 2016 closer in, and the aerial photos of the countries and
  regions that share theirs openly (so far Bavaria, Switzerland, Czechia, South Tyrol, the Netherlands, France, Spain,
  Luxembourg, Flanders, Brussels, Estonia, and in Germany besides Bavaria Berlin, Brandenburg, Saxony, Thuringia,
  Lower Saxony, Rhineland-Palatinate, Bremen, Hamburg and North Rhine-Westphalia; the USA without Alaska, Japan and
  Uruguay), each cut to its border. Where there are none, the game look comes back close up.

## Public transport, live

<img src="docs/img/live.webp" alt="A U6 train on the arches along the Gürtel in 3D, tapped: its line, where it is going, on time, low-floor, and the stops ahead with their times" width="100%">

- **Every tram, bus and U-Bahn train in view, where it really is.** Each one runs as a 3D model on its line's real
  course, timed by the Wiener Linien's real-time data, with its line and destination on the display above the
  windscreen. The U-Bahn has a track for each direction and crosses the Gürtel on its arches; underground you see
  it as an outline through the city.
- **Tap a vehicle** for its line, where it is going and how late it runs, whether it is air-conditioned or
  low-floor, and every stop ahead with the time it gets there. When it runs late, the timetable's time stands
  struck through beside the real one.
- **Ride along.** One tap and the camera follows the vehicle down its line, the next stop announced as on board
  (spoken too, with the voice on); the driver's view is one more tap away, the card folding down so the view is free.
  Nur Aussicht hides everything over the view, riding or flying along, until a tap on it. From a station's departures,
  a tap takes you to the vehicle on its way there.
- **From the driver's cab.** In a Flexity, a ULF or an E2, in the U-Bahn's V and X trains wherever they run above ground,
  in Wien's Citaro buses (the articulated one too), in ÖBB's Cityjet (Desiro ML) and Talent trains, in the Railjet's cab car and
  in the Taurus at the head of a Railjet, Nightjet or IC, the driver's view is from
  inside its cab in 3D, its screens live (speed, line, destination, next stop, the doors, the time; the V's and the
  bus's speedometers needles, the bus's stop request lit, the Cityjet's ETCS display with the target speed and the
  distance to the next stop, the Taurus's speed and traction force dials) and its light following the sun and the
  night; the seat button in the card moves you back to a passenger seat, the tram or the articulated bus bending through the curves ahead,
  the Railjet's Economy rows down the train to First.
- **Follow.** The Folgen button on any vehicle's or aircraft's card keeps it in the middle of the map as it moves,
  with your own zoom, tilt and turn; the card stays open and the map works as usual. A drag lets go (on a computer
  the V key starts and stops it).
- **Austria's trains, by timetable.** S-Bahn, regional and long-distance trains (Cityjet, Railjet, Nightjet and the
  rest) run all over Austria on their real tracks, at their timetable's pace, stopping as long as it says. Their card
  says it plainly: by timetable, not live (no open real-time feed for them yet). Ride along, the driver's and the side
  view work as for the trams. The long-distance trains show already on the map of all Austria, running between the
  cities. Trains that run in two portions (REX 63 and REX 64 from Wien, parting in Neusiedl am See for Pamhagen and
  Eisenstadt) run coupled end to end and part or join where the timetable says; the card names both destinations.
  Germany's long-distance trains (ICE, IC, EC and the trains of its neighbours on German timetables) join them, a
  train crossing the border drawn once from both timetables, and so do France's TGV, OUIGO and Intercités with
  Eurostar, Finland's, Norway's and Ireland's trains and Luxembourg's CFL, each
  as the type that runs it, at its size and in its colours.
- **Helsinki, Oslo, London, Zagreb and Krefeld too.** Helsinki's trams, metro, local trains and buses move live from HSL's open
  data, Oslo's T-bane, trams and buses by Entur's real-time delays, central London's buses by TfL's live arrival
  predictions, Zagreb's trams and buses live from ZET's open data, with a tram stop's next departures, and Krefeld's
  trams, Stadtbahn and buses by their real-time delays from Transitous where it has them, else by the timetable.
- **The city in detail, if you like.** A setting swaps the map's houses for Vienna's own building model, every part
  of a building at its real height.

## Aircraft, live, all over the world

- **Every aircraft in view, at its real height.** 3D models of about 70 aircraft types at their real size, from
  the Cessna to the A380, in their airline's livery, with the callsign above them. Far out they stay visible at a
  readable size, and the one you follow or select stays above the city pins on a ring in its airline's colour;
  close up they are as big as they really are, with their shadow on the ground.
- **On the real runway.** Landings touch down on the runway's centreline, take-offs roll along it and lift off,
  at about 2,800 airports with scheduled service all over the world (their runways drawn on the map with their
  lights), and at 46 airports the aircraft on the ground follow the taxiways from OpenStreetMap to and from their stands,
  in smooth turns with the nose wheel steering. Close up, the taxiways are paved with their yellow centrelines, the
  lead-in lines and the holding positions before the runways, and the stands and gates carry their numbers ("C35").
- **Moving parts.** The landing gear comes down below 2,500 ft with its doors, flaps and slats run out in their real
  steps, the spoilers come up at touchdown and the reversers open on the roll-out.
- **Runway lights.** Beside every runway the four PAPI lights show red or white as a pilot would see them from where
  your camera is: two red, two white on the 3 degree path. At dusk and night the edges and ends light up too.
- **Tap an aircraft** for its route, its scheduled and estimated times, height, speed and climb, and its track since
  take-off (where no receiver saw it, the stretch from the departure airport is drawn dashed and marked as estimated).
  Where no timetable knows the route, the departure the map saw and a marked guess of the destination stand in.
- **Search by flight number** as on the ticket ("OS 123", "LH 400"), by callsign, registration or airport code. Where the map is crowded, the labels of aircraft on the ground join into one "+3" that zooms in when tapped.
- **An aircraft's day.** Search its registration (OE-LBA, D-AIZA, N123AB) or callsign, also when it is parked, and
  open "Today's flights": every flight it made today drawn on the map, the airports with their times, the flight under
  way in its airline's colour. Tap a flight for its times; tap the live one to follow it.
- **Fly along**, behind it, beside it or from its cockpit: a 3D flight deck for 17 aircraft families, from the A320 and
  737 to the 787, A350, 747 and A380, the ATR, the Dash 8 and the Cessna, with the instruments moving live (speed
  and Mach as the aircraft reports them, the selected altitude, the radio altitude, an ILS worked out from the
  runway's geometry, the navigation display as a moving map) and the light following the sun. With the sound on: the
  engines per type, the altitude callouts, the radio before take-off and the cabin's announcements. A wheel or a pinch
  zooms out, the aircraft staying in the middle.
- The positions come from the community ADS-B networks adsb.fi and adsb.lol through one small relay, which asks only
  for the areas someone is looking at (see [docs/aircraft.md](docs/aircraft.md)).

## Made for the phone

<img src="docs/img/phones.webp" alt="Three phones: the Schottentor station card with live departures, a search listing every branch of a chain, nearest first, and the globe" width="100%">

- **Live departures** at every station in Vienna, grouped into U-Bahn, tram and bus.
- **Search by name or address.** Capitals, accents and apostrophes don't matter, chains list every branch with
  distance and address, and Enter takes the nearest. A misspelt name still finds its place: the city's names are on
  the device and compared by letters and by sound ("Weiringergasse" finds the Weyringergasse).
- **Search by voice.** Tap the microphone in the search field and say a place, an address, a stop or a flight
  ("Billa in der Nähe", "Flug OS 123"); a short list comes up to tap. The speech is recognised on the phone by a small
  model (about 30 MB, downloaded only after you say yes, then offline too); no recording leaves the device. In German,
  English, Spanish, Japanese, Chinese, Vietnamese, Arabic and Filipino ([how](docs/voice-search.md)). In German and
  English the map asks back with its own voice when it helps, and listens for the answer without another tap: which of
  several places of one name, whether it heard you right, and on foot, by transit or by car after "navigiere zu ...".
  The route planner's start and goal have the same microphone: say where from or where to and tap the row.
- **An app on your home screen** for every city, starting full screen like a native app.
- **Explored, if you want it.** Turn it on in the settings and the city becomes a fog of war: the streets you have
  walked, cycled or driven are clear, the rest lies under a dark veil, and a panel counts each district's share of
  streets walked, with milestones and a picture to share that keeps the area around your home dark. It uses the
  positions the map already has and never turns the GPS on by itself (unless you switch on "Record on the move"). It
  keeps squares of about 30 metres, not your route, only on your device ([how](docs/explored.md)).
- **Your places at hand.** Mark a place as home, work or a favourite; it stays on your device. Bike stations show
  how many bikes and e-bikes are there.
- **Works offline.** After the first visit the page, its code, the places and every map tile you have looked at stay
  on the device. Once you show your position, it quietly keeps what matters there: the streets around you down to
  street level, in Austria every place nearby with its hours and address, and your country at overview zooms. The
  same happens for a place you linger on. On the underground, in the mountains or abroad without roaming the map
  opens and works; only routes, departures and the address search need a connection.
- **Offline maps to download.** In the settings, under Offline maps: all of Austria with every place and the Vienna
  timetable (about 270 MB), street detail for Austria (about 400 MB more), the whole world at overview zooms (77 MB),
  every state capital, Helsinki, Oslo and London with their timetables, every address in Austria and the voice for
  your language. Each download shows its size first, can be paused and goes on after a reload. Without a connection
  the search finds the downloaded places.
  The maps are rebuilt once a month ([how](docs/offline.md)).

## From one city to the whole world

<img src="docs/img/scales.webp" alt="Austria as one island, Austria and its neighbours joined into one island, and the globe with every capital" width="100%">

| Map | What you get |
| --- | --- |
| [maps.nenaj.at](https://maps.nenaj.at) | the start page: the whole world, opening over your country. A globe that flattens as you zoom in, aircraft everywhere, all of Austria with about 182,000 places in 56 kinds; pick countries and they become one island, or line them up to compare their true sizes |
| [maps.nenaj.at/wien](https://maps.nenaj.at/wien) | Vienna with about 20,700 places, live departures and public transport trips with real-time data |
| [linz](https://maps.nenaj.at/linz) · [graz](https://maps.nenaj.at/graz) · [salzburg](https://maps.nenaj.at/salzburg) · [innsbruck](https://maps.nenaj.at/innsbruck) · [klagenfurt](https://maps.nenaj.at/klagenfurt) · [stpoelten](https://maps.nenaj.at/stpoelten) · [bregenz](https://maps.nenaj.at/bregenz) · [eisenstadt](https://maps.nenaj.at/eisenstadt) | the capital of every Austrian state, each with all its places |
| [helsinki](https://maps.nenaj.at/helsinki) · [oslo](https://maps.nenaj.at/oslo) · [london](https://maps.nenaj.at/london) · [zagreb](https://maps.nenaj.at/zagreb) | public transport live, in the city's own colours |
| [maps.nenaj.at/deutschland](https://maps.nenaj.at/deutschland) · [/rom](https://maps.nenaj.at/rom) | every country as an island at its own address, every capital seen from above (the English names work too: /germany, /rome) |

Every map speaks 53 languages, from Albanian to Vietnamese (it follows your browser, or add `?lang=ja`). Country and city
names on the globe come in 25 of them. Spoken directions are in German, English, Turkish, Polish, Croatian, Bosnian and
Serbian, and every map comes with plain
list pages per kind, town and district under `/orte/` and `/en/places/`.

## How it works

<img src="docs/img/how-it-works.webp" alt="Four steps along a route: open data, packed ahead into small files, one Cloudflare Worker, your device" width="100%">

- **Open data in, small files out.** Python scripts fetch OpenStreetMap through Overpass and pack the places into cells
  of about 19 by 28 km. The page loads only the cells on screen, plus streets, districts and lines.
- **One Worker.** The world, every country and every city live under maps.nenaj.at (`/`, `/oesterreich`, `/wien` ...).
  The pages and all other files are served as they are; `worker.js` asks the route, trip and address services, each behind a per-IP rate limit and a short cache. It all fits the free plan of
  Cloudflare Workers, and when its daily limit is reached the maps still open and say what is paused.
- **The same Worker on my own server, asked first.** `relay/api.mjs` (Deno) runs `worker.js` unchanged as
  `api.nenaj.at`, with one cache and one polite pace towards the open services for every visitor together. The maps
  ask it first, the Worker only when it does not answer, and come back to it when the Worker's daily limit is reached
  ([docs/api-relay.md](docs/api-relay.md)).
- **One relay for the aircraft.** `relay/air.mjs` (Deno) runs on a small server of mine and asks adsb.fi, at most once
  every two seconds for everyone together, about the areas maps are looking at; every open map reads from it.
- **One relay for the chargers.** `relay/charge.mjs` (Deno) holds the E-Control key on the same server, reads the
  charge points' status for everyone together (at most 1,500 requests an hour) and hands each map only the chargers
  it shows.
- **No build step for the page.** `site/app.js` is a plain ES module. Every deploy stamps the file addresses with a
  version, so browsers can keep files for a year and still get a new deploy at once.

## Run it yourself

tiny maps also runs on your own computer, as one small program for Windows, macOS and Linux, with no limit shared with
other visitors. Download it from the [latest release](https://github.com/marselnenaj/tiny-maps/releases/latest):
`tiny-maps-windows-x64.zip`, `tiny-maps-macos-arm64.zip` (Apple silicon), `tiny-maps-macos-x64.zip` (Intel),
`tiny-maps-linux-x64.zip` or `tiny-maps-linux-arm64.zip`. Every change to the maps gets a new release.
What changed, day by day, is in the [changelog](CHANGELOG.md).

Unzip the download and start `tiny-maps`. Your browser opens the world over Austria on `http://localhost:8787` (Vienna:
`/wien`; `COUNTRY=DE` opens it over another country); closing the window stops it. The program is not signed with a paid certificate,
so Windows and macOS ask once before the first start (Windows: More info, Run anyway; macOS: System Settings,
Privacy & Security, Open Anyway). The map tiles, departures, routes and the address search still
need the internet: by default the program asks [api.nenaj.at](docs/api-relay.md) first (shared cache and polite rate
limits) and falls back to the open services itself only while it cannot be reached (`API=<address>` uses your own
server running `relay/api.mjs`, `API=off` asks the open services directly).

## Run it from the source

You need Python 3 with numpy and Pillow, and Node 22 or newer, or [Deno](https://deno.com).

```sh
python3 -I scripts/pages.py               # write the map pages (site/c/, site/<city>.html)
npx wrangler@4.169.1 dev --port 8790      # then open http://localhost:8790/linz
deno run -A local/serve.mjs               # or this: the same Worker on http://localhost:8787 (the world, over Austria)
```

`/` is the world, `/oesterreich` Austria, every city has its own path, and the APIs run through the local Worker too
(`API=http://127.0.0.1:8796` with `API_ALLOW_LOCAL=1 deno run -A relay/api.mjs` beside it: the pages ask that relay
first, as online).
The local server also runs the aircraft relay (`AIR=off` turns it off, `AIR_REPLAY=<file>` plays a recording).
`local/serve.mjs` is what the portable app runs; `.github/workflows/portable.yml` compiles it for every system.
The Android and iOS apps carry the site as a bundle (`scripts/app_bundle.py`) and run `worker.js` inside the page,
without the Worker online: [docs/apps.md](docs/apps.md) is what each app implements.

<details>
<summary><b>Data, deploy and your own instance</b></summary>

<br>

```sh
python3 -I scripts/fetch_city.py bregenz 75073   # one city: slug and OpenStreetMap boundary relation
python3 -I scripts/addresses.py                  # every address in Austria, from the BEV's address register
python3 -I scripts/fetch_taxi.py                 # the taxi ranks of Austria and each city (one Overpass request)
python3 -I scripts/fetch_stands.py               # stand and gate numbers at the 46 airports (one request)
python3 -I scripts/fetch_paving.py               # the 46 airports' paved ground, from a Geofabrik extract (osmium)
sh scripts/deploy.sh                             # build all data, stamp versions, write pages, upload
sh scripts/deploy.sh none                        # code and pages only
```

`addresses.py` fetches the register (about 120 MB, a new extract every April and October) into a scratch directory
and writes `site/data/at/a/`, about 57 MB in some 1,200 files. Like Vienna's building model it is not in this
repository: run it once where you deploy from. A right-click or long press reads these files, so an address in Austria
costs no server request; outside Austria the relay asks our own geocoder (Tachyon, Photon as fallback).

`deploy.sh` needs the pictograms of [`lucide-static`](https://www.npmjs.com/package/lucide-static) unpacked
(`LUCIDE=<dir>`) and reads `CLOUDFLARE_ACCOUNT_ID` from a `.env` file. Deploy through it rather than with `wrangler
deploy` alone: it stamps new file versions, without which browsers keep the old code.

The hosts and city paths live in `worker.js` (`HOSTS`, `CITY_PATHS`) and in the routes of `wrangler.jsonc`. For your
own instance, add your own legal pages (`impressum.html`, `datenschutz.html`, `legal.html`, `privacy.html`) under
`site/`: mine are not in this repository, and without all four the pages show no legal links (the portable app runs
without them). The map opens them in a sheet over itself: each needs its text in a `<main>` with an `<h1>`, and only
plain text elements and links are taken over. Please keep the author credit in the footer.

Other scripts: `og.mjs` renders the link previews, `icons.mjs` the app icons, `shots.mjs` takes screenshots at several
widths, `seo.py` writes the list pages, `countries.py` and `borders.py` prepare the world and the borders, `sirens.py`
renders the sound effects. The browser scripts use Playwright's Chromium, or the one in `CHROMIUM`.

```
worker.js        the Worker: hosts, APIs, rate limits, link previews
relay/           my server's relays: api.mjs (worker.js's APIs as api.nenaj.at), og.mjs (link preview pictures), aircraft, trains, charging
wrangler.jsonc   Worker settings and custom domains
site/            everything the browser gets: page template, app.js, app.css, service worker, data, voice
scripts/         data pipeline, page generation, preview images, deploy
local/           the portable app (serve.mjs); phone/: the apps' layer, their native side for a desktop, its test
apps/android/    the Android app: one WebView with the bundle; .github/workflows/android.yml builds its APKs
data/            hand-made inputs
docs/apps.md     what the Android and iOS apps implement
docs/img/        the pictures in this file
```

</details>

## Privacy

No cookies, no ads, no accounts. Settings live in the link, and the voice switch and the preloaded data stay in the
browser's own storage. Route and search requests go through my own server (api.nenaj.at, or the Worker when it
does not answer) to the services named below, never with your IP address. The voice search
listens only after a tap on its microphone; the recording is recognised in the browser and then discarded, never sent
or stored, and what was heard goes into the search like typed text. "Hey Maps" is off until you switch it on; then the
microphone is open only while a navigation runs, a small model in the browser waits for the two words, and nothing is
recorded, stored or sent. The places you chose last in the search and where you parked are kept only in the browser.
When the browser cannot give a position and you press the location button, the map asks the Worker only for the city
your internet connection belongs to (Cloudflare's own data, rounded to a tenth of a degree, not stored) and shows that
city as approximate, never as your position.
A shared link carries the shared place (its name and point,
for a route from a chosen start also its line) in its address, so that messengers can show a preview of it; it never
carries your own position: a view around you goes in rounded to about a kilometre (only a parking spot you share
yourself names where you parked) ([docs/link-previews.md](docs/link-previews.md)).
"Entdeckt" (explored places) is off until you turn it on; then the squares you passed through stay in the browser's
storage on your device and are never sent anywhere.

## Not affiliated

tiny maps (maps.nenaj.at) is a free, open-source project by Marsel Nenaj. It is not affiliated with tinymaps.eu,
Tiny Prague or any other service with a similar name.

## Contributing

Bug reports and ideas are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Places that are missing or wrong are best
fixed directly in [OpenStreetMap](https://www.openstreetmap.org/fixthemap); the maps pick them up with the next data
build. Security issues go through [SECURITY.md](SECURITY.md).

## Credits and licences

On every map, "Sources" in the footer lists them all with what each gives, its licence and the credit it asks for,
the ones behind the current view first (the list is [`site/sources.mjs`](site/sources.mjs)).

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The files in `site/data/`
  derived from it are under the ODbL as well.
- Weather warnings: Datenquelle: GeoSphere Austria - [https://data.hub.geosphere.at](https://data.hub.geosphere.at),
  CC BY 4.0. River levels: Datenquelle: [ehyd.gv.at](https://ehyd.gv.at) (BMLUK and the Länder), CC BY 4.0. Public
  holidays for the timetables: [OpenHolidays API](https://www.openholidaysapi.org/), ODbL.
- Events: the Christmas and New Year's Eve markets ("Weihnachtsmärkte und Silvesterstände Standorte Wien") and the
  Silvesterpfad's stages, in `site/data/events.json`: Datenquelle: Stadt Wien – data.wien.gv.at, CC BY 4.0. The other
  dates are facts from each organiser's own page, kept by hand in [`data/events.json`](data/events.json) with the page
  and the day it was read.
- Vienna's districts, its building model (Baukörpermodell) and the EVSE ids of Wien Energie's chargers
  ("Elektroladestationen Standorte Wien", in `site/data/at/laden.json`): Stadt Wien, CC BY 4.0. Departures, trips and the
  live vehicles: Wiener Linien open data, CC BY 4.0. Helsinki: © HSL, CC BY 4.0. Oslo: Entur, NLOD. London: Powered
  by TfL Open Data (OGL). Zagreb: timetable and real time by Zagrebački električni tramvaj d.o.o. (ZET)
  ([zet.hr](https://www.zet.hr/odredbe/datoteke-u-gtfs-formatu/669)), under the
  [Open Licence of the Republic of Croatia](https://data.gov.hr/otvorena-dozvola) (Otvorena dozvola): contains public
  sector information licensed under the Open Data Licence; the timetable of 2026-12-08, changed: cut down to Zagreb,
  its trips grouped by course ([docs/zagreb.md](docs/zagreb.md)). Krefeld: the timetable from gtfs.de's local
  transit feed, data by DELFI e.V. ([gtfs.de](https://gtfs.de/en/feeds/de_nv/),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), changed: cut down to Krefeld, its trips grouped by
  course, laid on OpenStreetMap's route lines; the real-time delays through [Transitous](https://transitous.org/)
  ([its sources](https://transitous.org/sources/)), DELFI e.V.'s real-time data under CC BY-SA, handed on as read
  ([docs/krefeld.md](docs/krefeld.md)). Austria's trains: the "GTFS Fahrplan" of ÖBB-Personenverkehr AG
  ([data.oebb.at](https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), changed: cut down to one week and to Austria, its courses
  simplified and shared (`scripts/rail.py`); their tunnels from OpenStreetMap. Europe's other trains, each changed the
  same way (cut down to one week, a train listed by two timetables drawn once): Germany's long-distance trains from
  gtfs.de, data by DELFI e.V. ([gtfs.de](https://gtfs.de/en/feeds/de_fv/), CC BY 4.0); France: SNCF Voyageurs
  ([transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/horaires-sncf),
  [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): contains information from SNCF Voyageurs' timetables,
  made available under the ODbL; the train files built from it are a derived database, available under the ODbL
  too); Eurostar ([transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/eurostar-gtfs-plan-de-transport-et-temps-reel),
  [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)); Finland: Fintraffic /
  digitraffic.fi ([digitraffic.fi](https://www.digitraffic.fi/en/railway-traffic/), CC BY 4.0); Norway: Entur
  ([developer.entur.org](https://developer.entur.org/stops-and-timetable-data),
  [NLOD 2.0](https://data.norge.no/nlod/en/2.0)); Ireland: National Transport
  Authority ([transportforireland.ie](https://www.transportforireland.ie/transitData/PT_Data.html), CC BY 4.0);
  Luxembourg: Administration des transports publics
  ([data.public.lu](https://data.public.lu/fr/datasets/horaires-et-arrets-des-transport-publics-gtfs/), CC BY 4.0).
  CC BY 4.0: [creativecommons.org/licenses/by/4.0](https://creativecommons.org/licenses/by/4.0/). The courses of the
  timetables without their own are matched onto OpenStreetMap's railways with
  [pfaedle](https://github.com/ad-freiburg/pfaedle) (the courses © OpenStreetMap contributors, ODbL; the built files
  under the ODbL). Each build lists its sources in `SOURCES.txt` beside the data; see `docs/trains-europe.md`.
- Aircraft: positions from [adsb.fi](https://adsb.fi) open data (personal, non-commercial use) and
  [adsb.lol](https://adsb.lol) (ODbL); routes and aircraft data from
  [vradarserver/standing-data](https://github.com/vradarserver/standing-data) (CC0) and routes learnt from adsb.lol's
  daily history ([globe_history](https://github.com/adsblol/globe_history_2026), ODbL; the method in
  `relay/air-learn.mjs`); airports, and the runways and field heights beyond the 46 airports from OpenStreetMap, from
  [OurAirports](https://ourairports.com/data/) (public domain); flight times in Norway from Avinor (NLOD 2.0); runways and taxiways from OpenStreetMap; the
  airports' QNH in the cockpit from METARs of the [NOAA Aviation Weather Center](https://aviationweather.gov) (public
  domain, not subject to copyright).
- Chargers' live status and prices: Datenquelle: E-Control ([Ladestellenverzeichnis](https://www.ladestellen.at)),
  under E-Control's terms of use for its API, not an open licence: shown on these maps only, never passed on. The
  E-Control logo (`site/e-control.png`) is theirs, shown as their terms ask.
- The 3D landmarks (Parlament, Rathaus, Hofburg, Bundeskanzleramt) are built from Stadt Wien's building model (CC BY 4.0)
  and OpenStreetMap (ODbL) plus published facts, no third-party 3D model: see [docs/landmarks.md](docs/landmarks.md).
- Countries, coastlines and capitals: Natural Earth (public domain). Orthophoto for the pixel sample: basemap.at, CC BY 4.0.
- The Realistisch look: the same aerial and satellite photos as Miniatur (below), and while flying along the land's
  height from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen's, on AWS Open Data;
  [its sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)): in Austria © offene Daten
  Österreichs, Digitales Geländemodell (DGM) Österreich, elsewhere SRTM data courtesy of the U.S. Geological Survey
  and others.
- The Miniatur look: aerial photos from [basemap.at](https://basemap.at) and, in Vienna, Stadt Wien (both CC BY 4.0);
  on the world map [EOxCloudless](https://cloudless.eox.at) by EOX IT Services GmbH (Contains modified Copernicus
  Sentinel data 2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Blue Marble: NASA Earth
  Observatory, via [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/). The countries' own aerial photos: Bavaria
  (Bayerische Vermessungsverwaltung, CC BY 4.0), Switzerland (SWISSIMAGE © swisstopo, free geodata), Czechia (ČÚZK,
  CC BY 4.0), South Tyrol (Autonome Provinz Bozen, CC BY 4.0), the Netherlands (Beeldmateriaal.nl via PDOK, CC BY 4.0),
  France (© IGN BD ORTHO, Licence Ouverte 2.0), Spain (PNOA, CC BY 4.0 scne.es), Luxembourg (ACT, geoportail.lu, CC0),
  Flanders (Digitaal Vlaanderen, Vlaamse Open Data Licentie), Brussels (UrbIS, CC0), Estonia (Maa- ja Ruumiamet, open
  data licence), the German Länder's digital orthophotos (Berlin: Geoportal Berlin, dl-de/zero-2-0; Brandenburg:
  © GeoBasis-DE/LGB, dl-de/by-2-0; Saxony: GeoSN, dl-de/by-2-0; Thuringia: © GDI-Th, CC BY 4.0; Lower Saxony: LGLN,
  CC BY 4.0; Rhineland-Palatinate: © GeoBasis-DE / LVermGeoRP, dl-de/by-2-0; Bremen: Landesamt GeoInformation Bremen,
  CC BY 4.0; Hamburg: Freie und Hansestadt Hamburg, LGV, dl-de/by-2-0; North Rhine-Westphalia: © Land NRW,
  dl-de/zero-2-0), each cut to its border from OpenStreetMap
  (`scripts/ortho_borders.py`); the USA (USDA, USGS The National Map: Orthoimagery, public domain; the 48 states,
  Hawaii, Puerto Rico and the US Virgin Islands), Japan (地理院タイル, 全国最新写真（シームレス）, 国土地理院 /
  Geospatial Information Authority of Japan, [tile list](https://maps.gsi.go.jp/development/ichiran.html)) and Uruguay
  (ortoimágenes 2017-2018, IDE Uruguay, Licencia de Datos Abiertos – Uruguay), by Natural Earth's outlines, their
  coasts drawn by the services themselves. All of them painted over in the browser.
- Addresses in Austria: © Österreichisches Adressregister, Stichtagsdaten vom 01.10.2026 ([BEV](https://www.bev.gv.at/Services/Produkte/Adressregister.html),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), converted to WGS 84 and cut into cells by `scripts/addresses.py`.
- Tiles: [OpenFreeMap](https://openfreemap.org). Routes: FOSSGIS e.V. Search and reverse lookup: our own geocoder
  service (Tachyon, [docs/geocoder.md](docs/geocoder.md)) over the BEV's address register (above) and OpenStreetMap
  (© OpenStreetMap contributors, ODbL) as exported by GraphHopper for [Photon](https://github.com/komoot/photon)
  (Apache-2.0); no Photon code runs, its answers' format is kept. Photon (komoot) and Nominatim are used only as a
  reserve when our geocoder does not answer.
- Voices: tiny-voca-de with its Vocos post-filter ([Vocos](https://github.com/gemelo-ai/vocos), MIT) and [tiny-voca-english](https://huggingface.co/oddadmix/tiny-voca-english) by oddadmix (Apache-2.0), based on
  [tiny-voca](https://github.com/n4ze3m/tiny-voca) by n4ze3m (Apache-2.0), with its phonemizer dizione (Apache-2.0),
  dictionary from CMUdict (BSD-2-Clause).
- Voices for Turkish, Polish and Croatian/Bosnian/Serbian, in the Piper format: tr_TR-antalia-medium (CC BY 4.0, Antalia
  corpus by Patientdesk.ai), pl_PL-gosia-medium (CC0), sr_Marko_medium (MIT); details in
  [`site/licenses/piper-voices-NOTICE.txt`](site/licenses/piper-voices-NOTICE.txt) and [docs/voices.md](docs/voices.md).
- Wake word ("Hey Maps"): a small model of my own, trained on speech from the map's own voices; the speech it must not
  react to includes [MInDS-14](https://huggingface.co/datasets/PolyAI/minds14) recordings by PolyAI (CC BY 4.0)
- Voice search: [Moonshine Streaming](https://huggingface.co/moonshine-ai) tiny by Moonshine AI (MIT), one model per
  language, in the ONNX export by Masterx (MIT), checked against the official weights and made smaller by
  [`scripts/asr_models.py`](scripts/asr_models.py) ([docs/voice-search.md](docs/voice-search.md)).
- MapLibre GL (BSD-3-Clause), polygon-clipping (MIT), ONNX Runtime Web (MIT), Lucide (ISC), Barlow Condensed (OFL),
  Yellowtail (Apache 2.0). Full texts in [`site/licenses/`](site/licenses/).
- The idea and the colours go back to [tiny.london](https://tiny.london/) by [@ktoya_me](https://x.com/ktoya_me).
- Zagreb in tiny maps is its own implementation, built from ZET's open data. Thanks to Karta by Guest Buddy
  (karta.guestbuddy.co, [@go_dr8](https://x.com/go_dr8) on X), whose Zagreb version of tiny maps gave the idea.
- Krefeld was proposed in [issue #6](https://github.com/marselnenaj/tiny-maps/issues/6) by xMasterChiefx. Krefeld in
  tiny maps is its own implementation, built from the official sources (gtfs.de, DELFI, Transitous).

The code is under the [MIT licence](LICENSE).
