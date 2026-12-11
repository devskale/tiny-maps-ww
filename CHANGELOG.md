# Changelog

What changed on maps.nenaj.at and in the app for your own computer, newest first. Every change to the maps goes out
at once as a release of its own (v1.0.1, v1.0.2 ...), often several a day, so the changes are grouped here by day.

<!--
How to keep this file current:
- Add a short line for every change a visitor can see or use, under the heading of the day it ships: a new day gets
  its own heading at the top, the date and nothing else (two hash marks, a space, YYYY-MM-DD).
- There is no "unreleased" heading: every push to main that changes the maps is released within minutes, so today's
  heading is where the new lines go.
- Group the lines under bold labels as below (Maps, Public transport, Trains, Aircraft, Cockpits, Sound, Offline,
  Everywhere, Run it yourself, Fixes). Say what a visitor sees or can do; no file names, settings keys or commit ids.
- Write the line in the same push as the change: the release workflow puts the top section of this file into that
  release's notes as "Latest changes".
- Under a day's opening sentence, name its releases: "Releases from v1.0.x on." while the day is open, closed to
  "Releases v1.0.x to v1.0.y." when the next day's heading is added (the tags are on the releases page).
- Highlights for the map's "what's new" (docs/whats-new.md): right under a day's heading, an HTML comment whose first
  word is "highlights", hidden here and in the release notes. Three to six short lines for visitors, each a "de:"
  line followed by an "en:" line (one line each, no full stop at the end). "big" before "de:" marks one of the one or
  two big things of the day: only those bring the small "Neu in dieser Version" note at the top of the map; the others
  are listed quietly under "Was ist neu" in the settings. New highlights of a day go at the top of its block (the map
  counts the lines a visitor has seen; a reworded line is not shown again). scripts/whatsnew.py reads them at every
  deploy.
-->

## 2026-12-11

<!-- highlights
big de: Wiens Gemeindebauten seit 2019 sind auf der Karte
en: Vienna's municipal housing built since 2019 is on the map
de: Gemeindebauten in Bau oder Planung stehen in Lila auf der Karte
en: Municipal housing under construction or planned is on the map in purple
de: Bei jedem Gemeindebau steht ab Straßennähe Bezirk, Baujahr und Name
en: From street level every municipal housing estate shows its district, year and name
big de: 48 weitere Gemeindebauten sind auf der Karte, aus Wiener Wohnens eigener Liste
big en: 48 more municipal housing estates are on the map, from Wiener Wohnen's own list
-->

- **Maps:** Wien's Gemeindebauten built since 2019 are on the map too, 17 of them in red (Barbara-Prammer-Hof, Willi-Resetarits-Hof, Lotte-Brainin-Hof, Eisring Süd ...), each with its card: name, address, year, flats, the Bezirk and where the footprint is from. Where the Gemeindebau is only a part of a larger building, the card says so.
- **Maps:** Gemeindebauten under construction or planned are on the map in purple, eight for now: the house where one is captured, else the building site, else a purple marker at the address; the card says the status and the year it is to be finished, and the legend counts them in a line of their own.
- **Maps:** From street level every Gemeindebau shows its Bezirk in Roman numerals, the year it was built and its name ("X. 2019 Barbara-Prammer-Hof"); an Anlage without a name of its own shows its address.
- **Maps:** 48 more Gemeindebauten are on the map, from Wiener Wohnen's own list "Wohnen in Wien" (1,690 objects, updated monthly) where no other list had them: the Otto-Probst-Straße blocks, Heinz-Nittel-Hof, Ernst-Theumer-Hof, Ella-Lingens-Hof, Laaer-Berg-Straße 67-69 and the new Schäffergasse 10 among them: 42 finished in red, 6 under construction or planned in purple (Bernoullistraße 2, to be finished in 2028, among them). The number of Wiener Wohnen's object is now part of every Anlage's data where it is known.
- **Maps:** Eight Gemeindebauten that no official list has are on the map too (Karl-Swoboda-Hof with 589 flats, Lobmeyrhof, Engerthstraße 37, Landwehrstraße 3 and 5, Rinnböckstraße 21, Weyringergasse 16-18, Steudelgasse 12-18): corrections by hand now live in a file with their reason and source and survive every build.

## 2026-12-10

- **Maps:** Wien's Gemeindebauten on the map: every Anlage of Wiener Wohnen as a warm red, a blip from afar, its houses whole in the colour from street level, and a card with name, address, year, flats and the data sheet ([docs/gemeindebauten.md](docs/gemeindebauten.md)). The map opens over the Reumannplatz's Anlagen in 3D and shows the public transport and the Gemeindebauten by default; the other kinds wait for a click in the legend.
- **Maps:** "Detaillierte Gebäude in Wien" is shown only once the city's building model is all there (a missing or unfinished download keeps the map tiles' houses).
- **Fixes:** A click on a blip in a tilted view no longer hit a blip far away (a bare point as query made MapLibre answer with every blip of the tile).

<!-- highlights
big de: Fünf neue Kartenstile: Vektor, Pergament, Aufbau, Kartentisch und Pixel
    en: Five new map styles: Vector, Parchment, Builder, Map table and Pixel
big de: Berlin: U-Bahn, S-Bahn, Tram und Bus fahren live auf der Karte, inklusive gelber Doppeldecker-Busse und Tunnel
    en: Berlin: U-Bahn, S-Bahn, trams and buses move live on the map, including yellow double-decker buses and tunnels
-->

Berlin live public transport and five new map styles. Releases from v1.0.100 on.

**Maps**
- Five new map styles in the settings (`Kartenstil`), each with its own map palette, building roofs, radar and matching HUD: Vektor (glowing phosphor lines on black), Pergament (hand-coloured cadastral plan with carmine roofs and a red dashed route), Aufbau (pastel blocks whose roof colour shows building height), Kartentisch (printed topographic map with wooden blocks and index-card panels) and Pixel (chunky 16-bit pixels with classic RPG dialogue boxes). All five are drawn directly from the map tiles and load no extra data
- Berlin live public transport (`/berlin`): U-Bahn, S-Bahn, trams and buses across Berlin move by their real-time delays from VBB's open data (CC BY 4.0), with BVG yellow vehicles (including double-decker buses), classic S-Bahn colours, official U-Bahn and S-Bahn line colours, underground tunnel outlines and live stop departure boards

**Fixes**
- Realistic look (`Realistisch`): hid misaligned vector tram tracks, U-Bahn ballast/rails, airport paving, cartoon underlay and street ribbons over the real aerial photo, added a ground-comparison guard so street and ground pixels can never be corrupted by roof reprojection, kept lower-zoom aerial tiles underneath while Vienna's close-up tiles load, and softened foreground roof transitions near the screen edge
- Desktop windows with low height: the right-side control rail compacts and wraps cleanly above the bottom edge, and the street/district label steps beside it so they never overlap
- Hardened the server, relays, offline cache and apps against abusive traffic and malformed inputs: stricter query allowlists, bounded rate-limit and cache memory, proper IPv6 `/64` rate limiting, stronger security headers (also for offline cached pages and link previews), bounded stream/decompression reads, safer link/file handling in the native apps, and legal-sheet link navigation inside the iPhone app

## 2026-12-09

<!-- highlights
de: Events auf der Karte: Weihnachtsmärkte, Silvesterpfad und große Termine, solange sie laufen
en: Events on the map: Christmas markets, the New Year's Eve trail and big dates while they are on
-->

Events on the map. Releases v1.0.86 to v1.0.99.

**Maps**
- Events: Vienna's Christmas and New Year's Eve markets and the Silvesterpfad's stages (Stadt Wien's open data), the
  flea market at the Naschmarkt and a short list of big dates (Christmas markets in Salzburg, Innsbruck and Linz, the
  Wiener Eistraum, the Opernball, the Vienna City Marathon, the Donauinselfest, the Salzburg and Bregenz festivals) each
  with their own map blip in the same line-art style as the rest of the map (pine tree, sparkles, snowflake, crown,
  flag, tag, tent), only while they are on or about to begin: "bis 21:00" while open, "ab 19:30" within the hour, "Morgen
  ab 10:00" the day before. A tap shows today's hours, the dates, the place and the organiser's page, with the route
  there and sharing; the search finds them by name, "In der Nähe" lists them first. A row "Events" in the legend and
  a switch in the settings, on by default
- "In der Nähe" keeps a hyphenated name ("Maria-Theresien-Platz") whole on its line

**Everywhere**
- The apps and desktop/portable builds ask my server first for routes, search, departures and live times (including
  background ride-along checks and locked-screen rerouting), and the open services themselves only while it cannot be
  reached (never Nominatim); address lookups of a Google import go through my server only
- Fairer to the open services: worldwide search and reverse address lookups now go through my own geocoder (Tachyon) on my server first (komoot's Photon and Nominatim only as fallback), world-map typing suggestions now respond in 150 ms instead of 600 ms, sources credit Tachyon, no Wiener Linien stop is asked more often than every 20 seconds, and the Google import never asks Nominatim
- OpenStreetMap attribution stays visible above the navigation bar in every map style and under an open place card or
  route on phones

- Offline maps: the package list in settings now shows the OpenStreetMap and OpenMapTiles licence credit directly
- Sources: updated Austria's terrain model licence to CC BY 4.0 and added the maps.eox.at link for EOxCloudless 2016

**Fixes**
- Events: events opening within the next 24 hours (such as Christmas markets in the early morning or late evening after closing) now stay visible as "Heute ab ..." / "Morgen ab ...", keep their opening-time pill to street zoom so it disappears cleanly when zooming out, and respect map collision so event blips never stack over U-Bahn, S-Bahn or other blips
- Public transport routes on the map now label boarding, transfer (larger ring) and alighting stops with stop names, times and line badges; on the world and Austria pages, the public transport mode now appears immediately without GPS whenever the destination, start or map view is in Vienna
- Zooming and navigation start: larger multi-zoom tile cache, continuous tile streaming while zooming, cached close-up textures and deferred building re-tesselation keep rapid zoom-in/out and navigation start animations smooth
- Realistic look: shows the real aerial orthophoto unobstructed on the ground (Vienna's 15 cm imagery from zoom 16.2) with calm shaded limestone/plaster walls, clean photo roofs without screen-edge smearing or church-spire keying speckles, dynamic sky-reflecting water and multi-cluster 3D trees — no overlapping vector streets, no ground shadow flicker and no shimmering window patterns
- Desktop place cards: by default, a clicked place or event card opens right beside the blip without moving the map when both fit cleanly; dragging the card saves your preferred spot as before, and double-clicking its header resets back to beside the blip
- Tapping a place or event blip now always centres it cleanly in the free map area above or beside the open detail card, staying centred as details load
- Route planner (including public transport): swiping down from full or half height always folds cleanly into the compact bar instead of closing and clearing the route, and a fold button now minimizes and expands the route details on both phones and computers
- 3D landmarks in the default map look: brighter stone and slate tones harmonized with surrounding 3D buildings, and smooth fade-out at the same zoom level as regular 3D buildings instead of lingering solid while zooming out
- Location button without GPS: the internet-location fallback now frames known cities cleanly centered in the free map area instead of landing off-center behind the legend or controls
- Large text on narrow phones (320 px, largest text): fixed horizontal overflow in "In der Nähe" and fixed zoomed width measurement so hyphenated place card titles no longer shrink or break prematurely
- Route planner on phones: long transit stop names and the departure time picker no longer widen or scroll the sheet horizontally
- Confirmations (such as saving a favourite) now always sit above an open place card instead of behind it
- 2D top-down view: Vienna's 3D landmarks and detailed building models step aside like the rest of the 3D buildings, leaving uniform flat footprints
- Apps: the vehicles on the map move by their real times again when my server answers, instead of by the timetable
- The weather warning pill steps aside while flying or riding along, where it lay behind their bar
- iPhone home-screen apps: rolled out the fullscreen standalone fix across all city, Austria and world pages (standalone manifest, no sea-blue theme-color tint, safe top clearance below the status-bar edge so the city badge and 3D button stay sharp)

## 2026-12-08

<!-- highlights
big de: Zagreb und Krefeld: Straßenbahnen und Busse fahren live auf der Karte
    en: Zagreb and Krefeld: trams and buses move live on the map
big de: Unwetterwarnungen und Pegelstände in Österreich, auch als Hinweis auf deiner Route
    en: Weather warnings and river levels in Austria, also as a note on your route
de: Entdeckt: Auf Wunsch lichtet sich der Nebel überall, wo du schon warst. Es bleibt auf deinem Gerät
en: Explored: if you like, the fog lifts wherever you have been. It stays on your device
de: Flugzeuge landen an rund 2.800 weiteren Flughäfen weltweit auf der Piste
en: Aircraft land on the runway at about 2,800 more airports around the world
de: Miniatur malt Flüsse, Seen und das Meer in ruhigem Blau
en: Miniatur paints rivers, lakes and the sea in a calm blue
de: Parlament, Rathaus und Hofburg in Wien als eigene 3D-Modelle
en: Vienna's Parliament, City Hall and Hofburg as 3D models of their own
-->

Entdeckt, Miniatur's water, a sharper 3D cockpit, landings on the runway at airports all over the world, Zagreb with
its trams and buses live, Krefeld, and small fixes. Releases v1.0.67 to v1.0.85.

**Public transport**
- On a public holiday Vienna's Öffis (and Zagreb's) run the Sunday timetable on the map, as Wiener Linien do that day:
  the vehicles drawn by the timetable, a stop's departures and the trip planner (holidays from the OpenHolidays API)
- Zagreb at maps.nenaj.at/zagreb: ZET's trams and buses move where they really are, live from ZET's open data (Open
  Licence of the Republic of Croatia), by the timetable where a vehicle has no live position. In ZET's blue, the
  low-floor and the older high-floor trams in about the share ZET runs them. A tap on a tram stop shows the next
  hour's departures per line, the live ones in green, each leading to its tram or bus. Zagreb is in the city switcher
  under "Öffis in Europa" and in the sources. Zagreb in tiny maps is its own implementation, built from ZET's open
  data. Thanks to Karta by Guest Buddy (karta.guestbuddy.co, [@go_dr8](https://x.com/go_dr8) on X), whose Zagreb
  version of tiny maps gave the idea.
- Krefeld at maps.nenaj.at/krefeld: SWK's trams and buses, and the U70 and U76 from Düsseldorf, move by their
  real-time delays from Transitous where it has them (DELFI's real-time data, CC BY-SA), by the timetable everywhere
  else (gtfs.de, data by DELFI e.V., CC BY 4.0), on OpenStreetMap's route lines. In SWK's red. A tap on a tram stop
  shows the next hour's departures per line, the live ones in green. Krefeld is in the city switcher and in the
  sources, with a link to Transitous's sources. Krefeld was proposed in
  [issue #6](https://github.com/marselnenaj/tiny-maps/issues/6) by xMasterChiefx.

**Maps**
- Official weather warnings in Austria from GeoSphere Austria: the areas warned now, faint in yellow, orange or red; a
  small note at the top while you look at one ("Orange: Glatteis"), and a tap shows every warning there with its
  times. A switch in the settings, on by default
- River levels in Austria from eHYD: a dot per gauge in its class, raised water and the three flood stages from far
  out, the calm ones close up; a tap shows the level or discharge, rising or falling, when it was read and a link to
  the Land's own page. A switch in the settings, on by default
- Opening hours that say "closed on public holidays" now show a place as closed on an Austrian public holiday
- Entdeckt (explored places): an opt-in fog of war. Turned on in the settings, the map remembers the places you have been on foot, by
  bike or by car (squares of about 30 metres, never the route or the times) and, behind a new button, lays a dark
  veil over the rest. A panel shows the district in the middle of the map with its share of streets walked, the next
  milestone, every district of the nine cities by its share with your first and last day there, and the kilometres by
  foot, bike and car
- Entdeckt records from the positions the map already has (your location shown, a navigation) and never turns the
  GPS on by itself; "Record on the move" adds a battery-light recording of its own that pauses while you stand still
- Entdeckt stays on your device only: save it as a file, load it on another device, or delete everything in the
  settings. A picture to share shows the city's districts lit by their share, with the area around home left dark
- Miniatur paints its water: rivers, lakes, harbours and the sea are one calm blue with lighter banks and soft
  ripples close up, instead of the photo's brown or black water under a blue veil, which showed square patches in
  the Elbe, the Alster and other dark water; bridges and piers over the water stay as the photo shows them
- Landmarks in 3D in Vienna: the Parlament (its portico open between the columns, the ramps, the Athene fountain,
  the statues and flags), the Rathaus with its tower, the Hofburg and the Bundeskanzleramt are drawn as models of
  their own instead of plain blocks, built from the city's building model and OpenStreetMap. A tap opens their card.
  In Miniatur and Realistisch their roofs wear the aerial photo as the houses' do, at Realistisch's light of the hour

**Aircraft**
- Landings come down onto the runway at about 2,800 more airports with scheduled service all over the world, not only
  at the 46 the map knew: elsewhere an aircraft was drawn its airport's height too high (389 m at Stuttgart, 1,655 m
  at Denver) and passed over the runway in the air; now it crosses the threshold at 15 m, touches down and rolls out,
  and the gear, the cockpit's approach display and its map know the runway there too. At about 370 more, whose
  runways are not in the data, aircraft at least come down to their airport's height
- Those airports' runways are drawn on the map, with their centreline close up and their lights at dusk
- White liveries read white by day also on the side away from the sun (in the chase and side views it looked light
  grey against the map); the sunlit tops stay just under full white, so no white aircraft burns out
- The 747's nose ends in a smooth round tip, as on the real radome, instead of a small corner at its point
- Lining up and turning off the runway: the nose now follows the way the aircraft moves and stands along the runway's
  centreline once it is on it, turning smoothly onto and off the runway as a taxiing aircraft does. Before, an
  aircraft often stood lined up a few metres beside the line with its nose up to 50 degrees off and then snapped onto
  it as the take-off roll began, slid sideways across the grass after turning off, or (at the world's airports) kept
  the taxiway's heading on the runway for seconds

**Everywhere**
- "Sources" in the footer opens a panel of its own (a sheet on a phone): a thank-you with every group of sources and
  how many there are, then the sources behind what is on the map now (by place, map style, zoom, the layers that are
  on and the language), and all of them by group. Each source says what it gives the map, with the credit its licence
  asks for word for word and a link to its licence; "Improve the map" and the legal links at the end
- What's new after an update: when an update brings something big, a small note "Neu in dieser Version" comes once
  at the top of the map and opens the big new things first, then the smaller ones; never on a first visit, while
  navigating, riding or flying along. "Was ist neu" in the settings lists the recent days, and a switch turns the
  note off

**Cockpits**
- The world seen from the 3D cockpit is much sharper: the land ahead comes in finer detail (at cruise about two
  levels finer, villages on final with their houses), the aerial photo of Miniatur no longer smeared, and on phones
  the view is drawn at the map's full resolution while the phone keeps up; Sparsam and the heat protection on
  Automatisch still save power

**Route planner**
- A route that crosses an official weather warning before you arrive says so under its time ("Unwetterwarnung auf dem
  Weg: Orange, Glatteis"); a tap shows the warning
- Start and goal take voice input: a microphone in each field, in the languages that have a speech model, with the
  same short list of what was heard as in the search; a tap on a row sets that end of the route. Nothing heard, or
  another field's microphone, leaves the field as it was
- The route planner's microphone asks for a place or an address while it listens, not for a flight

**Fixes**
- Places say "Closes at 18:00" within the last hour before they close and "Opens at 9:00" within the hour before they open, in their card and in "In der Nähe"
- On a phone the route planner folds down to its row of ways and time (swipe down), so the whole route shows on the map; a tap unfolds it
- The share menu on a computer: the QR code without a coloured frame, under the link, with what it is for ("Continue on your phone"), and a Share button where the browser has one
- A vehicle's card: the line of stops no longer shows its dots through the buttons at the foot
- A place picked from the search lands in the middle of the map's free part, above its card, not under it
- A train's or tram's card says its terminus and when it gets there at the top, also when the list of stops is long
- The ULF trams' portals are wide light grey shells again that reach over the ends of the modules, so the tram's
  body line stays closed from every side, also from the tilted map view and in Wien's tightest curves (no dark gaps
  beside the portals); the ULF's modules have their real lengths now (A 24.21 m, B 35.47 m, a portal every 5.63 m)
- iPhone app: riding along, the Dynamic Island shows the direction and the next stop in full instead of "Richtung..."
- The sources panel no longer ends with a line of screen sizes
- Close in at an airport far from the relay's grid centres (Palma, Denver, Hong Kong and some 1,400 more) the aircraft come in now, and the relay's ground height is the nearest airport's anywhere in the world
- A tap on the map during a navigation no longer sets a new destination
- The speed camera question says only what the map does (announcements in Austria only), no statements about the law
- "In der Nähe" has a location button: one tap finds you and the list shows what is around you
- A place picked in "In der Nähe" comes to the middle of the map, and the place whose card is open is marked with a
  pink ring, its blip drawn on top a little larger (also where other blips would have hidden it)
- Realistisch zoomed out: day where it is day and night where it is night, with the dusk in between, instead of
  the whole earth as dark as the hour at the view's middle; the light follows the view as it moves; no blue seam
  round the coasts any more (the map's water only close up, the game look's shallow-water band off)
- The cities' and capitals' markers are part of the map now: an aircraft flies over a city's pin and name
  instead of under them, the markers keep out of each other's way as before, and panning the world far out takes
  about half the work per frame; the keyboard still reaches every marker on the map
- The aircraft's red beacons a step less bright, with a smaller halo; zoomed far out the lights fade and stop
  flashing, so a sky full of aircraft over a country is no longer a field of blinks
- On a phone, a long line of photo sources (Hamburg's, for one) wraps inside its box instead of running under the
  buttons on the right
- On a phone the route planner stays above the keyboard: pulled up, its fields no longer slid above the top of the
  screen while typing, it no longer dipped under the keyboard for a moment as the keyboard came, and with a larger
  text size it stands right on the keyboard instead of leaving a gap
- iOS app: tapping the microphone a second time no longer closes the app. Each listening turn now gets its own
  recognisers from Apple's speech recognition (the second turn took over the first turn's, which iOS stops the app
  for), the app takes the page's start, stop and end messages one at a time, and taps closer than 0.3 s count once
- iOS app: a new version of the map reaches the app within minutes instead of hours. The app looks each time it
  comes to the front (at most every 3 minutes, before at most every 6 hours, also across reinstalls) and switches
  over when it goes to the background; a map that is slow to start after the switch gets a second chance instead of
  that version being refused for good; a new install of the app no longer mixes in an update fetched for the one
  before; and a development build counts as old as the newest main commit it holds, so it no longer holds back
  later deploys
- iOS app: updates of the map could not be fetched at all: the website answered the app's own pages with a
  redirect and nothing in it. They are now published as plain files named by their content, which the website hands
  out as they are, and the app follows no redirect for them

## 2026-12-07

<!-- highlights
big de: Züge in ganz Europa: Deutschland, Frankreich, Eurostar, Finnland, Norwegen, Irland und Luxemburg
    en: Trains across Europe: Germany, France, Eurostar, Finland, Norway, Ireland and Luxembourg
de: Mitfahren im Führerstand: Railjet, Cityjet, U-Bahn, E2 und die Wiener Busse in 3D
en: Ride in the driver's cab: Railjet, Cityjet, U-Bahn, E2 and Vienna's buses in 3D
de: Straßenbahnen und Gelenkbusse biegen sich in Kurven wie die echten
en: Trams and articulated buses bend in curves like the real ones
de: Flugzeuge tragen ihre echten Lichter, mit Blinklicht, Blitzen und Landescheinwerfern
en: Aircraft carry their real lights: beacons, strobes and landing lights
de: Flugzeuge nach Kennzeichen oder Rufzeichen suchen und ihren ganzen Tag sehen
en: Search aircraft by registration or callsign and see their whole day
-->

Trains across Europe: Germany, France, Eurostar, Finland, Norway, Ireland and Luxembourg, and more of Vienna's
vehicles get a driver's cab in 3D. Releases v1.0.46 to v1.0.66.

**Notices**
- Before your first navigation a short notice says what the map can and cannot promise: routes, limits and times
  without guarantee, traffic rules and the police first, and set the destination before you drive. One "Got it" and
  it does not come again; the navigation settings keep a short line of it
- Speed camera announcements are off until you switch them on and, the first time, confirm a short question. They speak only
  when navigating by car in Austria, at least a kilometre from the border, never in Germany or Switzerland, where such
  warnings are forbidden; driving there, the map also hides the camera symbols
- Small "without guarantee" lines where live data appear: departures and disruptions in Vienna, opening hours and
  wheelchair access, vehicles' times, aircraft (received by volunteers, not for aviation) and flying along
- The legal notice has a new section, "Terms of use and liability"; "?quellen" in a map's address opens its sources

**Trains**
- Trains stay on their rails: two trains meeting are no longer pushed aside onto the ballast between the tracks, and
  a train that finds its platform taken moves to a real track of the station, not beside it
- France's TGV INOUI, OUIGO, Lyria, Intercités and night trains, and Eurostar from London, Paris and Brussels to
  Amsterdam and Köln, run on the map: TGV Duplex in their colours, the TGV M, the red Eurostar sets and the e320
- Finland's trains (Pendolino, the double-deck InterCity, Helsinki's commuter FLIRTs), Norway's (Vy, Flytoget,
  Go-Ahead, SJ Nord), Ireland's (DART, InterCity railcars, Enterprise) and Luxembourg's CFL trains join them, each as
  the type that runs it, at its real size
- A train crossing a border is drawn once from both countries' timetables, and two portions of one train run
  coupled end to end; Eurostar's trains listed under two numbers are drawn once
- The sources page names every timetable and its licence
- Germany's long-distance trains (ICE, IC, EC and the neighbours' trains on German timetables) run beside Austria's;
  a train crossing the border is drawn once, from both timetables
- Each as the type that really runs it, at its real size and in its colours: ICE 1, 2, 3, 3neo, 4, ICE T and ICE L,
  IC1 and the IC2 double-deck trains, and the neighbours' EuroCity trains (Giruno, Astoro, ComfortJet, the Talgo,
  PKP Intercity coaches); the card names the type
- In Germany's big stations (Frankfurt, Köln, Leipzig, München, Hamburg, Berlin) every train stands at a platform
  track of its own and runs in and out over the switches
- Long-distance trains seen from far out load about a fifth of the data they did
- Trains at their true size all over Europe (in Hamburg they came out too short from east to west)
- When a timetable runs out, its last week runs on until the new one is out, and the card says so: ÖBB's 2026
  timetable ends on 12 December and the 2027 one is not published yet
- Vienna's tram rails meet at the switches, and crossovers lie on the main track's sleepers

**Trams and buses in bends**
- Articulated trams and buses bend as the real ones do: the ULF's modules hang between its portals, which turn
  halfway with the bend; the Flexity's modules 1, 3 and 5 ride on their bogies with 2 and 4 hung between them; the E2's
  halves share a bogie under the joint; the articulated bus's rear section is pushed round its turntable. Neighbours
  always meet in their joint, their ends are rounded, and the bellows stretch on the outside of a bend and fold on the
  inside, so no module runs into the next one any more. Trams also run on a smoothed track (no jolts at the points of
  the course), lean a little in fast bends, and show their wheels close up

**Driver's cabs**
- Taking the driver's view folds the ride's card down to its head and buttons, for every vehicle, so the view out is
  free; "Von oben" opens it again as it was
- The camera in the cabs sits where a driving game's cockpit camera does, a little behind and below the driver's eyes:
  the road at a natural height and the speed display in the picture, on an upright phone too
- The switch between the driver's cab and the passenger room is a seat button in the card's row of buttons, no longer
  in the middle of the screen
- Nur Aussicht: one button, top right, hides everything over the view while riding or flying along (the card, the
  stop sign, the strips, the buttons); a tap on the view brings it all back
- Riding a Vienna tram in the cab or beside it, the rails ahead stay calm: they no longer flicker, crawl or break
  up toward the horizon, on phones too. They lie at their real gauge and thin out into the street in the distance
- ÖBB's Railjet from its cab car and every train with a Taurus in front: the driver's desk in 3D with the speed and
  traction dials, the ETCS display and the distance to the next stop live; the Railjet's passenger room car by car
  (Economy, restaurant, First)
- The Railjet's cab car with its Business compartments: two for four, two for three and two single ones, glass
  walls to the corridor
- Vienna's E2 tram: the driver's cab in 3D behind its orange partition with the IBIS display live, and the passenger
  room of the E2 and its c5 trailer
- The Talent's cab, the live dials and displays, and its passenger room in the red of the refitted trains
- In a tunnel the cab steps aside for the view from outside and comes back at the portal
- The U-Bahn's V and X trains above ground: the driver's view from inside the cab in 3D, the speedometer and the
  displays live, and a switch to a passenger seat in the second car
- Wien's Citaro buses, the articulated one too: the cab with its live dials, the small display and the stop request
  lamp, and a seat in the rear section looking ahead through the bending joint
- ÖBB's Cityjet, the first train with a cab: its ETCS display live (speed, target speed and the distance to the next
  stop), and the passenger room

**Aircraft**
- The aircraft carry their real lights: red and green on the wingtips and white at the tail, the red beacons blinking
  from push-back until the engines are off, white strobes on the runway and in the air (a double flash on Airbus, a
  single one on the others), landing, taxi and turn-off lights as crews switch them, and the lit fin at night. Brighter
  at dusk and night where the aircraft is, seen from far out as small blinking dots and close up from the chase view
  and the cockpit. Never more than three flashes a second; with reduced motion they glow steadily
- Landing aircraft put their gear down on the way down at about 2,000 ft above the field, also at airports the map
  has no runways for (they lowered it only after the touchdown there), and raise it with a positive climb after
  take-off
- The aircraft card says what the aircraft does in the same words as flying along: on the runway with a transponder
  that already says "in the air" it shows the take-off roll or the landing roll, not cruising
- An aircraft rolling for take-off at the airport its flight starts from is drawn taking off, with the take-off's
  flaps and sounds, even when its transponder already says "in the air"; before it could be drawn braking as after a
  landing
- Flying along, the open strip names the aircraft data and its licence (adsb.fi, adsb.lol, ODbL), while the footer's
  sources step aside
- Flying along, the strip says what the aircraft really does: taxiing, lining up, the take-off roll, climbing,
  cruising, descending, on approach and the landing roll. An aircraft whose transponder already says "in the air" on
  the runway no longer shows as cruising
- Flying along, the screen is calmer: the city box at the top and the footer's links step aside (the map's sources
  stay, small), the buttons are one even row that never breaks a word and stays clear of the radar, and the radar
  shows the map around the aircraft, the whole airport on the ground and the country from cruise height
- The flown part of the route lies on the runway and ends behind the tail, instead of floating over the wing and
  starting in the middle of the aircraft
- A tapped aircraft or vehicle glides to the middle of the part of the map its card leaves free (above the card on a
  phone, beside it on a computer, clear of the top bar and the buttons) and stays there when the card is pulled to
  another height; a tapped place moves only when the card would hide it, and closing the card leaves the map as it is.
  Following keeps it in that same free part
- Norway's airport boards credit their times as "Flydata fra Avinor", in the words Avinor asks for
- The A380's window rows sit where Airbus draws them (the main deck's row was behind the wing root) and its doors
  are where they belong, the upper deck's three on the upper deck
- The aircraft whose card is open stays on the map when you zoom far out, also where a larger one flies nearby
- The aircraft you follow or whose card is open stays clearly visible far out: drawn larger, on a soft ring in its
  airline's colour with its callsign, above the city pins and place names that used to cover it
- Following an aircraft or with its card open, zoomed out it keeps one steady size and a softer ring, and the view
  round it is calmer: fewer other aircraft, drawn fainter, and none inside its ring
- Search by registration or callsign, even for aircraft parked or not seen for a while, and see an aircraft's day:
  all of today's flights as lines on the map, the airports with their times, tap a flight for its details or the
  live one to follow it; the card's "flown today" rows open it too
- The flight search also finds aircraft nobody is looking at right now (by callsign, registration or
  transponder address)
- A guessed destination shows only when it is surer, and no longer for a return flight (back to where the aircraft
  came from): that guess was wrong too often, it said Leipzig for a cargo flight from Porto to Linz
- Many more flights know where they go: routes learnt every night from adsb.lol's history of the last three weeks,
  by callsign and weekday, checked against where the aircraft flies (the Porto to Linz cargo flight from take-off);
  in a recording over Central Europe a route or a guess for 91 % of the airliners, was 84 %
- Flying along no longer ends with "out of range" after the page stood still for a moment
- Flying along a landing whose transponder goes quiet on the runway: the readings still to come are played first, then
  it rolls out on the centreline with reversers and spoilers, turns off at the next exit it can make and stops clear
  of the runway, and the ride ends after the arrival's sounds with "has landed, its transponder is now off" (it ended
  right after touchdown before); readings that come back take over from where it is drawn
- At every landing the hand-over from the runway to the taxiways no longer brakes the roll-out to a crawl or holds it
  still for a moment, turning off the runway no longer steps sideways, and the reversers stay out until 70 knots
- The 3D cockpit draws less than half the map tiles it did, so phones keep up better
- Looking around in the cockpits and dragging the chase view work with a finger on phones again (the drag stopped
  after a few pixels); the 2D cockpit turns back to ahead a few seconds after you let go
- Looking down from the 3D cockpit at cruising height no longer freezes the page (the map loaded some 10,000 tiles
  at full detail; now its detail follows the real distance to the ground)
- In the 3D cockpit the map reaches as far whether you look up, ahead or down: after take-off, on the approach and at
  cruise it no longer ends in a line well below the horizon with sky in between as you look down, and the far map's
  detail no longer changes as the head moves
- The cockpit and the fly-along no longer freeze for a second or more when trains of a new region come into view;
  trains are no longer loaded mid-flight
- Flying along runs smoother: the work meant for a finished map move (place names, roof heights, city labels, the
  trains' timetable) no longer runs on every frame, and no church models load mid-flight
- The A380 as Airbus draws it: the lower window row runs above the wing instead of behind it, both rows and all
  eight doors where they are, the full width of the fuselage, the belly fairing under the wing, the wing lower at
  the fuselage and bending out to its tips, and wingtip fences that no longer flicker
- The A320's wingtip fences no longer flicker either, and on aircraft with winglets (A320neo, 737, A330neo, A350,
  747 and others) the end of the wing no longer shows round the winglet's root

**Maps**
- **Realistisch, a third map look (settings):** the aerial photo as the ground, the sky, the haze and the light on
  the houses by where the sun stands at this hour, roofs that wear the photo from above, trees in the woods and
  parks around you, and streets and facades in real tones close up. Flying along with an aircraft the land has its
  height: mountains under the wing in the chase view and from the 3D cockpit. Made for riding and flying along; the
  game look stays the default
- The world zoomed out all the way, also from the 3D view: the globe lies flat, north up and whole in the middle of the
  free space instead of sliding down behind the bars. The tilt and the turn ease out with the zoom and come back as
  you zoom in again. On a phone the globe goes a little further out, clear of the buttons on the right. The radar
  fades out over the globe and comes back closer in
- Airports are paved where they are paved: Vienna's aprons in full, the shoulders along every runway and taxiway, the
  car parks inside the fence; the close-up grass no longer covers aprons and taxiways, roads no longer run across a
  runway, and the runway's centreline has evenly spaced 30 m stripes
- Navigating on a phone: the turn card sits on a band across the top, so no street names peek out round it; the
  houses stand lower (towers and landmarks as they are), so the road ahead is not hidden; a street's name shows once
  per stretch; and when you look around, an arrow at the edge points to where you are (a tap brings you back)
- The location button on a computer without GPS (or with the location not allowed) goes to your city instead of
  giving up: the map flies to the city your internet connection belongs to, as Cloudflare knows it, or to your
  country, and says that this is only approximate. No arrow is placed there and no route starts from it; nothing about
  it is stored
- Würstelstände have a new blip, a hot dog in two colours: a reddish-brown sausage longer than its yellow bun, both
  halves of the bun, a zigzag of mustard on top. It replaces the lone sausage with a line across it on the map, the
  radar, the legend, the cards and in link previews
- Kebab shops have a new blip too, a döner spit in two colours: an orange cone of meat with two brown roasted
  grooves, the skewer's tip above it and its foot below. It replaces the sandwich, which never read as a kebab, on the
  map, the radar, the legend, the cards, the list pages and in link previews
- The flight in as a navigation starts no longer stutters when the route arrives: the work that came with it (the
  roadworks along the way, the check for the border, the blips' filter, the microphone's button) waits until the
  camera has landed; on a phone-speed test its longest frame went from 130 to 170 ms to about 50 ms
- No more lag just before the navigation's flight in lands: the map's tiles come in the middle of the move, not at
  its end, and the trains (not shown while navigating) no longer load their regions then
- Tapping a city flies there in 1.6 to 2.4 s by how far it zooms, instead of 3.2 s always
- Navigation has six camera views, chosen with the new button over the bottom bar: automatic (further out on a long
  straight, closer before the next turn), 3D behind you as before, close-up (lower and steeper, more road ahead), 2D
  turned the way you go, 2D with north up, and the whole way still to go; the choice is kept, by car, bike and on foot
- Tapping a city anywhere in the world lands where its blips are: sights, viewpoints, museums, stations, cafés and
  restaurants are there when the flight ends, not only the U-Bahn; the rarer kinds keep their spot where blips meet.
  The landing view's map is fetched as you tap, so the first blips show within a fraction of a second of arriving,
  also when you tap a world city from a city page such as Vienna's
- Voice commands while navigating, in German and English: tap the microphone in the navigation's bar and say what you
  need. "Stopp Tankstelle" (or supermarket, pharmacy, toilet, cash machine, charger) offers up to three places on the
  way with their detour in minutes, read out once and chosen with "eins", "zwei", "drei" or a tap; the destination
  comes after the stop. Also: "Wie lange noch", "Wo bin ich", "Nochmal", "Zu Fuß weiter", "Nach Hause", "Zur Arbeit",
  "Teile meine Ankunftszeit", "Stimme aus", "Leiser", "Stopp überspringen" and "Navigation beenden" (asked back
  once). Recognised on the device, nothing is sent
- "Hey Maps", an experiment in the settings (off unless you switch it on): the two words wake the microphone without
  a tap. The microphone is then open only while a navigation runs, a small model on the device waits for the words,
  nothing is recorded or sent. It sometimes misses the words and may react to conversation
- A stop on the way without the voice: "Stopp am Weg" under "Mehr" in the navigation's bar, or a long press on the
  map and "Als Stopp hinzufügen". A reload on the way to the stop keeps the stop and the destination
- The empty search offers kinds of place to tap (fuel, chargers, supermarkets, pharmacies, cash machines, toilets:
  the nearest five), the places chosen last and, after a drive, where the car was parked; both are kept only on the
  device and can be forgotten with one tap
- The search in Austria is our own now and answers in a few milliseconds while you type: every address of the
  address register with its house numbers, streets, places and named places from OpenStreetMap, typos and spellings
  forgiven ("Stefansplatz", "Schoenbrunn", "Mariahilferstraße", "Daliastraße"), the street of the city you look at
  first; a town searched by its name is no longer put behind nearer places
- Navigation on phones, tidied up: the speed and the limit sign always sit above the bottom bar, never under it; the
  bar shows the time left on one line with arrival and distance under it ("18:29 · 201,6 km"); share and the
  charging stations go behind a "More" button where the row is short, and on a small phone with large text the bar
  takes two rows instead of squeezing. Long street names shrink to fit two lines, and by car the map shows only fuel
  and charging stations among the blips (by bike none), so cafés and shops no longer crowd the drive
- Navigation runs smoother on phones: while the camera follows you, the map no longer redoes the street readout, the
  place names, the roofs and the background loading with every frame, and the address bar is no longer rewritten
  several times a second (about a fifth less work per second on a phone-speed test)
- Navigation names a far destination's town when it isn't the one you start in: "Route gestartet. 2 Stunden bis zu
  deinem Ziel in Linz"
- Getting off an aircraft keeps it in sight: the view goes as far out as its height needs
- Voice search: tap the microphone in the search and say a place or an address, in German, English, Spanish,
  Japanese, Chinese, Vietnamese, Arabic and Filipino. It is recognised on the device; the speech model (about 30 MB)
  loads only after you agree, and the recording is never sent
- Voice search asks back, in German and English, without another tap: "Stephansplatz: die U-Bahn-Station oder der
  Platz?" when a name means several places, "Meinst du Plachutta?" when it was not heard clearly, and "Zu Fuß, mit
  den Öffis oder mit dem Auto?" after "navigiere zum ...", "bring mich zur ..." or "wie komm ich zum ..." (then the
  route starts). Answer with the word that tells them apart, a number, yes, no, "egal" or "abbrechen"; tapping a row
  works at any time. Only with the map's voice switched on and already on the device; the microphone is closed while
  the map speaks and open for one answer
- The typed search forgives misspellings ("Weiringergasse" finds the Weyringergasse)
- Voice search no longer guesses between street names that sound alike: both show in the first two rows, and where
  the recording does not tell them apart the map asks which one was meant; the typed search lists a street spelt the
  other way too
- Cards and sheets on phones can no longer be pulled up and away from the bottom of the screen
- A country page opened with a saved view that does not show its island now fits the island instead of leaving it
  somewhere on the globe
- The world view no longer shows Austria's state capitals over all of Europe: they come in like other countries'
  big cities, once the map is closer
- Speed cameras on the map can be switched off in the settings (the warning while driving has its own switch)
- Streets and facades in detail close up are now a setting, off by default
- Offline maps: "kept for good" shows as a check mark once the browser grants it; the cities fold into a list
- A charger's card can say how many of its points are free right now ("2 von 2 frei"), occupied, reserved or out of
  order, and the price when paying directly, from E-Control's register of Austria's charge points; the "free charger
  nearby" list shows only the free ones and their price. It switches on once our own relay for it is running;
  until then the status says it is not available
- Many more chargers get their live status: E-Control's stations are matched to the map's by where they are (the
  nearest within 40 to 50 metres, the operator taken into account), not only by the charge point's id, which only a
  quarter of the map's chargers knew; the card names the E-Control station the status comes from
- Chargers show their live status on the map itself: a green closed ring round the blip when a point is free, a
  yellow dashed ring when all are occupied, a red ring with a slash when out of order (shape and colour, so it reads
  without telling the colours apart), from the zoom the chargers appear; the card has the key
- Chargers in E-Control's register that OpenStreetMap does not have yet show on the map too, with their status, price
  and "Datenquelle: E-Control"
- A charger's card is calmer: one large line says how it is ("3 von 5 frei", "Alle besetzt", "Kein Live-Status"), one
  short row per plug, one price line, operator and address small; every point, every fee and the map's key are under
  "Details"; the source and E-Control's notice sit small at the bottom. The free-charger list shows the shorter price
- A charger's live status on the map is a coloured dot again instead of a ring, now larger and clearer: a solid dot
  at the blip's top right corner with a dark outline, green with a tick when a point is free, yellow with a bar when
  all are occupied, red with a cross when out of order; the card's key shows the dots
- A charger card's "Details" are easier to read: every charge point is a small tile with its number, a status dot,
  plug, power and status in words, grouped per station when several stand at one place (with operator and distance);
  a large site shows 12 and "Alle 24 anzeigen", and tapping a tile shows its full ID to copy. Prices come as a tidy
  table per kWh, per minute, start and blocking fee

**Sound**
- I gave the English announcements a new voice: tiny-voca-english by oddadmix, built on tiny-voca. In my tests it
  was understood more often than the old one, and its makers rate it more natural; it speaks at the same pace and
  loudness, and like before it is an AI voice that runs right on your device. The flight deck's English callouts use its male
  voice at the pitch and length they had before
- Pick the voice of the announcements in the settings (Navigation, Voice): German has a female and a male voice,
  English eight; each has a button to hear a turn spoken in it, and the choice stays per language. The speaking speed
  is slow, normal or fast for every voice. In English the captain and the cabin crew take your voice when it fits
  their role

**Everywhere**
- Impressum and Datenschutz (Legal notice and Privacy in English) open in a sheet over the map, on the website and in
  the iOS app: the map stays as it was, back or Esc closes the sheet, and the address shows /impressum while it is
  open so it can be shared. Opening the address directly still shows the page on its own
- The servers for aircraft, trains and charging stations no longer hold your IP address even in memory: like the
  others they count requests under a pseudonym with a key that changes every day, and every server drops a minute's
  counts within seconds of the minute's end (the aircraft search's hourly share after its hour)
- Navigating to a far destination, the map asks for your start's town only with your position rounded to about a
  kilometre
- The parking spot kept after a drive by car is deleted from the browser once it is a day old
- A shared link never carries your own position: a view around you, or framed on a route from where you are, goes in
  rounded to about a kilometre, and a place or route shared from it looks at the place or the goal instead (a parking
  spot you share yourself still names where you parked)
- "In der Nähe": what is around the map's middle (or around you) as a list instead of a picture, for screen readers,
  the keyboard and anyone who prefers reading. Grouped into stops, sights, food, toilets, pharmacies, chargers and the
  rest, nearest first, each with its distance and direction ("120 m nordöstlich") and an arrow that points there; the
  two nearest stops show their next departures, chargers whether they are free, places whether they are open and
  whether a wheelchair gets in. A row opens the place's card. Filters by kind; the list follows the map and says
  quietly, at most every ten seconds, what is nearest now. Open it with the list button under the search, the key I or
  the first Tab stop of the page; the map tells screen readers where to find it. In all 53 languages
- London's live buses come through our own server: TfL is asked once for every map together and within its limits,
  so the buses keep their live times when many people look at London at once
- Every card, list and dialog on a phone now behaves the same way: it slides up from the bottom, follows your finger
  between its heights (title, half, full), goes one step with a flick, gives a little when pulled past its top and
  closes when you swipe it down. That now includes "Stimmt etwas nicht?", the share menu, "Mitnehmen und sichern",
  the question before a navigation and the charging lists, which could not be swiped before
- Esc and the browser's back button (the back gesture on a phone) close the card or dialog on top first, then the
  one under it, and stay on the page
- A dialog opened from a card ("Stimmt etwas nicht?", share) dims the map behind it on a phone; a tap on the dimmed
  map closes the dialog and nothing else
- The route planner asks again in place: switching between Jetzt, Ab and An, another way to go, barrier-free or the
  half-minute refresh no longer closes the sheet and opens it again. The list stays, dimmed, a small spinner turns,
  and the sheet moves once when the answer is there
- In a card only the middle part scrolls: "Route hierher" and the ride buttons stay under it as a row of their own
- "Stimmt etwas nicht?" stands on the keyboard and keeps the text field and the send button in view
- On a computer the settings can be moved by their title bar
- A small GitHub mark in the footer links to the source code.
- Settings: under the map styles only the chosen style is described, the game look now with its own words.
- Settings: the iPhone group shows only in the iOS app again, not in the browser.
- Kebab shops that also sell sausages are kebab shops on the map, not Würstelstände (the name decides, else the main cuisine).
- A "Hitzeschutz" setting: automatic (as before), only after 30 minutes, or off; "60 fps" still always wins.
- On the place card "Stimmt etwas nicht?" sits under the route button instead of above it.
- A tram in the colours of one of my projects no longer adds a line about it to its card.
- Getting off a flight or a ride stops a sentence that was still being said.
- A place's card says whether you get in with a wheelchair: accessible, partly accessible or not accessible, where
  OpenStreetMap records it.
- For screen readers and the keyboard: the search announces how many results it found and which one the arrow keys
  are on, the focus moves to the card or the settings that open and back again, and the focus ring is visible on
  any map (pink on a dark rim), also on a station's departures and in the search field.
- Easier to hit and to read: the links under the map and the buttons on a country's map are 24 px high, and kinds
  switched off in the legend are no longer too pale to read.
- On a phone the place list and the search bar no longer lie on top of each other: opening one closes the other.
- On a phone the card no longer flashes its content below the "Route hierher" button while it scrolls.
- Route planner on a phone: the chosen connection's steps open right under it, and the planner scrolls as one column instead of a second panel lying over the list.
- A shared link shows what it opens: in WhatsApp, Telegram, iMessage, Signal, Slack, Discord, X and the like a place,
  a route, a navigation, a vehicle or a flight gets its own title ("Route nach Linz", "U6 Richtung Siebenhirten") and
  a picture of it on the real streets in the map's look, with the name in the lettering of the district names
- A city, a country or the world shared as it is gets the same kind of picture: its city map in the map's colours and
  its name in the middle, with "Stadtplan" or "Karte" above it
- Routes, the address search, departures, live times, disruptions, bikes and roadworks now come from my own server
  first (api.nenaj.at) and from Cloudflare only when it does not answer, so they no longer pause when Cloudflare's
  daily limit is reached
- A phone stays cooler with trams, buses and trains on the map: the map is drawn thirty times a second as the
  settings say, where it was often drawn sixty times (after one slow frame, and while a line's badge faded in or out)
- Riding along on a phone draws thirty frames a second, as following and flying along do, instead of every frame
  the screen has: half the work from above and beside the vehicle and in the driver's view. Looking round or zooming
  is still drawn on every frame, and "60 fps" in the settings keeps every frame throughout
- Seen from further out, where a tram takes a tenth of a second to cross one pixel, the map is no longer drawn two
  or three times for the same picture: over the inner city it is drawn about thirteen times a second instead of
  sixty, close up as before. While the vehicle you ride along with stands at a stop, the camera stands too
- Starting a navigation flies in smoothly: the map zooms, turns and tilts in one move of about two seconds that
  starts and ends gently, drawn on every frame the screen has, where each eased on its own at thirty frames a second
  and jerked at the start. The houses stand up with the tap, and the tiles of the streets it lands in are fetched
  while you look at the route, so nothing loads in the middle of the move
- Navigating keeps a phone cooler: the map is drawn thirty times a second as the settings say, where it was drawn
  close to sixty times with every other picture the same
- Following, riding or flying along and navigating step down to twenty frames a second by themselves when the
  battery is low or when one of them has run for ten minutes without a break on a phone, so a long ride does not
  heat it up; "60 fps" in the settings keeps every frame

**Run it yourself**
- The program for your own computer still asks the open services itself; it can now be pointed at api.nenaj.at or at
  your own server for routes and search instead (see its README)
- The wanted level is counted in Würstel now: five Wiener Würstel with mustard instead of stars, and the newest one
  wobbles when the police step it up

**Fixes**
- Riding along no longer ends a few seconds after leaving a stop where the vehicle waited: when the live times
  say it is still standing at its first stop, it stays on the map there and the ride goes on
- Riding along with the card pulled up, the next stop's sign no longer lies over the card's head: the card ends under it
- "Wo steigst du aus?" in the apps: the whole row of a stop is the button, its name and time too, not only the dot
- A tap beside "Stimmt etwas nicht?" on a phone closed it and went on to the map under it as well
- Nothing flashes under "Route hierher" any more while a card scrolls
- Tapping places on a phone where blips lie close together: a tap looks round the finger and takes the named place
  where several are, no name label pops up over the card it opened, and no enlarged blip stays behind after a tap
  (a finger now skips the mouse's hover, which also laid out every blip of the city again on each tap)
- One blip per place: about 1,200 places in Austria (playgrounds, toilets, drinking fountains, chapels, viewpoints,
  the pools inside a bath ...) that OpenStreetMap has twice on one spot show once, the named one
- The share buttons work again (a tap on one did nothing)
- Sound comes back after the phone was locked: the first touch on the page wakes the audio again, and the voice no longer
  stays silent for good when the phone held its audio back
- The 3D cockpits are closed all round: no more slits where the ground showed through between the glareshield and
  the side wall, under the windscreen, beside the panel or where the walls meet the roof; the glareshield and the
  panel run into the side walls, in every aircraft type
- The language you pick in the settings is kept: the map no longer falls back to the phone's language on the next visit or in the app
- Voice search no longer fills the search with sentences nobody said: the microphone is now converted for the speech
  model on the page itself, the same in every browser (iPhones were the likely cause), and words that name no place
  and read like a sentence bring "Nicht verstanden" instead of going into the field
- Voice search takes "Navigiere zum Brandenburger Tor" and other ways of asking for a place to the search again,
  instead of "Nicht verstanden", and shows a phrase the speech model wrote twice only once
- Flying along over a town, the aircraft no longer jumps between a large and a small size (the camera was pushed
  away and back as it passed over the roofs below, in the side, chase and cockpit views)
- Twice today an update left the map unable to start: once in the night and once in the morning (the start-up code
  used a value before it was set). Both are fixed.
- Since then no deploy goes out unless the map starts: every deploy first opens the new site on /wien, /oesterreich
  and / with several saved settings and stops when the map does not come up
- A phone or computer whose clock is off (by an hour, or a few minutes) sees Vienna's live trams, buses and U-Bahn
  again: the map now goes by the server's time, not the device's (only when the two differ by more than half a minute)
- Charging stations brought up to date
- In the cockpits with wide screens (787, 737 MAX, A350, A220, E-Jets) the flight display no longer has a squeezed
  copy of the navigation display beside it, its figures written over each other; the strip there shows the route,
  the transponder code and the time, as on the 787, in the 3D and the drawn cockpit
- In the drawn (2D) cockpits the navigation display's top line (ground speed, track, destination) no longer runs
  together on the narrower screens (Q400, ATR, CRJ and others)
- Following a vehicle or an aircraft, a zoom step no longer makes the camera jump: after the mouse wheel's zoom the
  map stood still for a fifth of a second while the vehicle went on, then caught up with it, and the + and - keys and
  buttons first paused and then jumped half the way; a moment after the step the vehicle no longer shifts a little
  either, and a followed bus stays in the middle as drawn in its lane, not 1.6 m beside it
- Following an aircraft up high, zooming in now stops before the camera reaches it: it used to swell over the screen
  and vanish behind the camera; as it climbs the camera eases back
- A followed vehicle no longer disappears behind the houses: where a house hides it, it shows through in its line's
  colour, and where tilting the camera a little less (up to 20 degrees) or turning it a few degrees clears the view,
  the camera does so for a while and then goes back to your own tilt
- After following ended, a tilted camera could again go down between the houses: following switched off the rule
  that keeps the camera above the roofs for the rest of the visit

## 2026-12-06

Aircraft go online all over the world, with 3D cockpits; Austria's trains run by timetable, and the maps work
offline. Releases v1.0.31 to v1.0.45.

**Maps**
- The whole world is the start page at maps.nenaj.at, opening over your country; Austria moves to /oesterreich
- Every country as an island at its own address (/deutschland, /germany), every capital too (/rom, /rome)
- The Austrian cities' pages lie in the world around them, with the towns across the border named
- World capitals and big cities on every page when you zoom far out
- Miniatur on the whole world: NASA's Blue Marble on the globe, the Sentinel-2 cloudless mosaic closer in, and the
  aerial photos of Bavaria, Switzerland, Czechia, South Tyrol, the Netherlands, France, Spain, Luxembourg, Flanders,
  Brussels, Estonia, nine more German states, the USA, Japan and Uruguay, each cut to its border
- Taxi ranks as a kind of place
- No web of roads lighting up when zooming out, smoother edges on computers

**Aircraft**
- Live on maps.nenaj.at, all over the world and on the globe
- Models per type from the makers' published drawings, in their airline's livery
- Landings touch down on the runway's centreline, take-offs roll along it; on the ground at 46 airports the aircraft
  follow the taxiways to and from their stands, the nose wheel steering
- Airports close up: taxiways paved with their yellow centrelines and lead-in lines, holding positions, and the
  numbers of stands and gates
- Moving parts: the landing gear with its doors, flaps and slats in their real steps, spoilers, reversers, elevators
  and rudder
- Runway lights: the PAPI on every runway shows red or white as seen from your camera; edge and end lights at dusk
  and night
- The aircraft card in its airline's colours: the route at once, scheduled, estimated and usual times, earlier
  flights today, height, speed, climb and squawk
- The track since take-off on the map; where no receiver saw it, the stretch from the departure airport is dashed
  and marked as estimated. Where no timetable knows the route, a marked guess of the destination
- Search by flight number as on the ticket ("OS 123"), callsign, registration, transponder address or airport code
- Where the map is crowded, aircraft labels join into one "+3" that zooms in when tapped

**Flying along**
- Fly along behind, beside or from the cockpit; zoom out to thousands of kilometres to see a long flight's whole route
- 3D flight decks from the A320 and 737 to the 787, A350, 747 and A380, the regional jets, the ATR, the Dash 8 and the
  Cessna, their panels laid out as on the real ones, the light following the sun
- The instruments live: speed and Mach as the aircraft reports them, the selected altitude and heading, the radio
  altitude, an ILS worked out from the runway, the navigation display as a moving map, the airport's pressure from
  its weather report
- Where the 3D cockpit cannot run, a drawn one in the same colours with live screens
- Smoother and cooler on phones

**Sound**
- Engines per type, the landing gear, the altitude callouts, the take-off calls and the autopilot's disconnect warning
- Before take-off: the cabin's boarding announcements, the engines starting during the pushback and a simulated
  radio exchange naming the real runway
- Announcements through the whole flight, from the climb to the welcome at the gate and the cabin emptying
- Every sound stops when the page goes to the background (an iPhone kept playing with the app swiped away)

**Public transport**
- Austria's trains by timetable: S-Bahn, regional and long-distance trains on their real tracks, stopping at their
  own platforms; the card says plainly that it is the timetable, not live
- Train models at their real size: Cityjet, Talent, Desiro, Taurus, Railjet, Nightjet, double-deck sets, KISS, ICE
- Long-distance trains already on the map of all Austria and on the globe
- Trains that run in two portions run coupled and part or join where the timetable says (REX 63 and 64 from Wien,
  parting in Neusiedl am See); the card names both destinations
- Riding a Flexity or a ULF: the driver's view from inside its cab in 3D, its screens live, and a switch to a
  passenger seat
- Follow: a button on every vehicle's and aircraft's card keeps it in the middle of the map, with your own zoom, tilt
  and turn (key V on a computer)
- Riding along: the side view keeps the whole tram in view, the stop list folds, a drag in the driver's view looks
  around
- No rails under Salzburg's trolleybuses

**Offline**
- Offline maps to download in the settings: all of Austria with every place and Vienna's timetable, street detail,
  the whole world at overview zooms, the capitals and cities
- Each download shows its size first, can be paused and goes on after a reload; without a connection the search
  finds the downloaded places
- A download keeps everything the page needs to start without a network
- The offline maps are rebuilt once a month

**Everywhere**
- Settings in five groups, one open at a time, calmer on the eyes, folding smoothly
- Phone sheets glide like the phone's own
- The voice (about 35 MB) is no longer downloaded again after an update of the map's data
- A home-screen app that hangs between two versions after an update reloads itself once
- A double tap on a place no longer zooms the map

**Fixes**
- A city's page zoomed out to all of Austria wrote the world's address, so a reload opened the world
- A phone waking without a network kept the world's capitals away until a reload

## 2026-12-05

Aircraft arrive, public transport runs live in Helsinki, Oslo and London, plus favourites, the Miniatur look and
five more voices. Releases v1.0.10 to v1.0.30.

**Aircraft**
- Aircraft over the map in 3D at their real height, the airline's colour on the tail, the callsign beside them; first
  in the app for your own computer, online the next day
- The aircraft's card: airline, type, registration, route, height, speed, climb and course; an airport's board of
  arrivals and departures

**Public transport**
- Helsinki, Oslo and London live: Helsinki's trams, metro, local trains and buses, Oslo's T-bane, trams and buses,
  central London's buses, each in its own liveries (London's red double-deckers); in the city switcher
- Destination displays also on the side behind the front door
- Articulated buses bend like the real ones, buses turn evenly through corners
- Vehicles never drive into each other: they keep their distance at stops, termini and junctions
- A tap anywhere on a vehicle's model opens its card
- Bus stops as a kind of place, in every city and all Austria

**Maps**
- One address for everything: the world and the capitals move from world.nenaj.at to maps.nenaj.at (old links are
  handed over)
- Miniatur, a look in the settings: Austria's aerial photo painted as a model world, kept on the device like the
  map tiles
- Photo mode: a tilt-shift picture of the map, from a camera button
- Street names as a setting: streets, squares, parks and waters
- Town and village names on the world map and the Austria map
- Streets and facades close up: Austrian road markings, pavements, setts, zebra crossings, facades by style
- The camera stays above the roofs when zoomed in and tilted
- Orbit speed in the settings (slow, normal, fast)
- Traffic lights and speed cameras at their real height close up; traffic lights off the tram tracks

**Your places**
- Favourites: a heart in a place's card, hearts on the map (home and work with their own pictures) and a list in the
  legend
- Take them along by QR code, as a file or as a link; import your saved places from Google Maps, read on your device
- Report a problem: one-tap reasons and an optional text in a place's card, sent as an anonymous OpenStreetMap note,
  and a link to edit the place in OpenStreetMap
- Charging stations all over Austria with operator, plugs and power; "free charger nearby" in the planner and while
  driving, as a stop or the new destination. The live status is not known yet, and the card says so

**Getting around**
- Navigation: the position glides along the road, catches up smoothly after a GPS gap, and a running navigation can
  be shared and taken over
- Long street and destination names shrink to fit instead of breaking; a wheel zoom or a pinch is no longer cut off
  by the camera following you
- The route planner stands above the keyboard on phones

**Voices**
- Spoken directions in Turkish, Polish, Croatian, Bosnian and Serbian; Bosnian and Serbian in Latin letters as new
  languages of the map (53 now)
- German names of stops, streets and places said by the German voice in every language; outside Austria the voices
  say the names themselves
- The English voice about three times faster, and the voice no longer holds up the map while it speaks
- The settings say that the announcements come from an AI voice running on your device

**Run it yourself**
- The desktop app updates itself with one click when a new version is out

**Fixes**
- Swiping a phone sheet up works again
- Layers come back after the browser drops the map's graphics
- The loading screen shows only tips for the device in hand

## 2026-12-04

Vienna's public transport becomes live and 3D, every address in Austria is on the map, and the desktop app comes.
Releases v1.0.0 to v1.0.9; from today every change to the maps gets a release of its own.

**Public transport**
- Every tram, bus and U-Bahn train where it really is, from the Wiener Linien's real-time data
- Lines on their real courses from OpenStreetMap, bends as arcs, buses on the street
- Vehicle models after Vienna's real types (U-Bahn X, V, U11 and U6, Flexity, ULF, E2, Badner Bahn, Citaro), trams
  in Vienna's livery, destination displays amber on black
- The U-Bahn on a track for each direction, across the Gürtel on its arches and over its other viaducts in 3D,
  underground as an outline through the city
- Tram rails for every tram track
- The vehicle's card: every stop ahead with its time, the timetable's time struck through when it runs late
- Ride along: the camera follows the vehicle and the next stop is announced as on board (spoken with the voice on);
  the driver's view one tap away; a pinch zooms without getting off
- A station's departures with real-time countdowns and how late; a tap on one leads to its vehicle and follows it
- Vehicle motion in the settings: smooth, 60 fps or battery saver

**Maps**
- Vienna's own building model as a setting, every part of a building at its real height
- Houses lit from the side, so roofs and walls give the shape
- Traffic lights to scale at the kerb
- On a computer the map moves with the keyboard (W A S D or the arrows, Q E turn, R F tilt), and the keys can be
  changed
- A faster start on phones (about 4 instead of 9 seconds) and less data on mobile networks
- A not-found page in the map's look

**Places and addresses**
- Every address in Austria: a right-click or long press names the address there, a click copies it
- Saved places (home, work, marked) kept only in your browser and offered first in search and the planner
- Bike stations show how many of the free bikes are e-bikes
- Search prefers the city in view
- On a phone a tap on a free spot sets the destination again

**Sharing**
- Share the view, a place, a route, a vehicle or a ride, with a QR code in the map's colours

**Run it yourself**
- Every change to the maps gets a release with the app for Windows, macOS and Linux
- A desktop app: a small window that starts the maps, opens Austria, Vienna and the world in your browser and sets how
  often the live times are read (Live, Normal, Saver); installers for every system, in the map's 51 languages
- The app for your own computer answers only your own computer

**Voice**
- The German voice knows about 72,000 words, every stop of the timetables among them, and says Vienna's U-Bahn
  stations as Vienna does

**Fixes**
- When the free plan's daily limit is reached, the page says so calmly: search, routes and live data pause until
  midnight UTC, and the maps still open
- Browsers that cannot start the map (no WebGL 2, Opera Mini) get a note saying so, in every language

## 2026-12-03, after 1.0.0

**Public transport**
- Tap a tram, bus or U-Bahn anywhere on its body; its card lists the stops as a course and says whether it runs on
  time, is air-conditioned, low-floor or has a ramp
- Live positions: the vehicles in view glide to where the delay at their next stop puts them
- Vehicle models closer to the real ones, in the Wiener Linien's liveries

**Getting around**
- Fixed speed cameras on the map, with an optional warning while driving
- Navigation by car shows your speed and the speed limit, section controls and red light cameras

**Maps**
- Traffic lights hidden behind the buildings in front of them on a tilted map

## 1.0.0

The first release: the real world as an open-world game map, free, without an account or ads.

**Maps**
- maps.nenaj.at: all of Austria as one island, about 141,000 places in 52 kinds; every state capital at its own
  address (maps.nenaj.at/wien, /graz, /linz ...)
- world.nenaj.at: the world as a globe; countries you pick become one island, side by side at their true size
- 3D buildings and churches, tracks with rails, every traffic light in Austria, a minimap, district names

**Getting around**
- Search for places, addresses and streets; info cards with opening hours, lines and live departures
- Routes by car, bike, on foot and by Öffis in Vienna with real-time data, and a step-free mode (wheelchair routes,
  lifts and low-floor vehicles)
- Navigation with spoken directions in German and English; the German voice (tiny-voca-de) runs in the browser
- Live from Vienna: disruptions and lifts out of order, free WienMobil bikes, roadworks on car routes
- Trams, buses and the U-Bahn moving over the map by the timetable; tap one for its stops and times

**Everywhere**
- 51 languages, adjustable text size, settings for voice, chime and the moving Öffis
- A home-screen app that keeps code, data and seen tiles on the device and tells you about a new version
- A portable app for Windows, macOS and Linux: one file that runs the maps on your own computer
