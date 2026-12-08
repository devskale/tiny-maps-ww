# Entdeckt: the places you have been, as fog of war

The owner asked for a "walkable map": opt-in, a clean interface, the areas you have already discovered. Built
2026-12-07 as "Entdeckt" (English "Explored"). Design: Bogen file "tiny vienna" (szjbxk3gj6), page "Entdeckt": the
opt-in sheet, the map with the fog (chosen) and with lit trails (rejected), the panel folded and open, the settings
group, the picture to share and the decisions.

Code: `site/explored.mjs` and `site/explored.css`, loaded only once the setting is on; the glue in `site/app.js`
(section "Entdeckt", and `exploredFix`, which hands the module every position the map already gets). The markup of the
settings group and of the camera button is in `site/index.html` (`grpExplored`, `exploredBtn`). Test:
`scripts/test_explored.mjs`.

## What a person sees

- **Off until turned on.** Settings, group "Entdeckt", switch "Entdeckte Gebiete aufzeichnen". The first time, a sheet
  says what it does and what is kept, offers "Unterwegs aufzeichnen" (off), and has "Einschalten" and "Nicht jetzt".
  "Einschalten" shows your position as the location button does (the location question comes from there, as
  always); "Nicht jetzt" leaves the switch off. Without "Unterwegs aufzeichnen" a walk is recorded only while the map
  has your position anyway: the location button gives one position per tap, a navigation one per fix.
- **The button.** Once on, a button joins the camera column (a dotted way to a light). It opens the view: the map
  under a veil in the panels' ink, clear where you have been, about 45 m around each square. The blips step aside;
  names, lines, vehicles and the route stay. On a phone the place label at the bottom gives way to the panel.
- **The panel, folded:** the district in the middle of the map, its share of streets walked in lamp yellow, a bar
  with a mark at the next milestone, "4,9 von 65 km Straße gegangen" and "10 % in 1,2 km". Outside the nine cities
  with districts: kilometres on the move and the area discovered.
- **The panel, open (the grip or a tap):** kilometres on the move, streets discovered, the share of the whole city;
  the ways by kind (on foot, by bike, by car) and since when; the switch "Unterwegs aufzeichnen"; the districts with
  the most first (the one on screen always listed, with its first and last day); milestones reached and the next one.
- **Milestones:** a district at 10, 25, 50, 75, 90 and 100 %, and 10, 50, 100, 250, 500 and 1000 km on foot. A new one
  shows once as a short note.
- **The picture to share** (the share button in the open panel): 1080 x 1350, the city's districts filled by their
  share from the fog's ink to lamp yellow, the squares as points of light, the city's share large, the district with
  the most, the kilometres of street and how many districts were visited, "maps.nenaj.at". On a phone the share
  sheet, on a computer a file.
- **Settings, once on:** "Unterwegs aufzeichnen", "Zuhause im Bild ausblenden", "Als Datei sichern", "Datei laden",
  "Alles löschen" (asks once more: the button changes to "Wirklich alles löschen?" for five seconds), and how many
  squares and kilobytes are on the device.

## Where the positions come from (battery)

Entdeckt never turns the GPS on by itself. By default it takes only the positions the map already has:

- the location button (its quick answer and the precise one after it),
- a navigation (every fix `onFix` gets),
- the GPS getting ready while a route waits for "Los" (`gpsWarm`).

"Unterwegs aufzeichnen" (off by default, with a note that it uses some battery) adds a watch of its own for walks
without a navigation: `watchPosition` without high accuracy (the phone's own mix of GPS, Wi-Fi and cells), positions
up to 15 s old accepted, only while the page is in front. After two minutes without 15 m of movement it stops; then
every three minutes one cheap question (no high accuracy, an answer up to a minute old) whether you moved more than
50 m, and the watch comes back when you did, or at once when the map gets a position that moved, or when the page
comes back to the front.

Open: without high accuracy, iOS (Safari, and the app's bridge.js) asks Core Location for about 100 m. Fixes worse
than 30 m are dropped, so on an iPhone the own watch may record little; check on a phone, and if so give that watch
`enableHighAccuracy` with its pause kept.

Nothing runs per frame. The data is written at most every 30 s, and when the page goes to the background. Measured in
the test (Chromium, a phone viewport): with the own watch on and a new position every second, 12 wakeups in 20 s,
one per position the browser handed over, plus one write every 30 s; standing still, after the pause, only the look
whether you moved (one per three minutes in use, 0.33 a minute) and a last write. With Entdeckt on and the own watch
off, it has no wakeups of its own at all.

The fog starts no drawing of its own: with the vehicles off and nothing moving, the map drew 0 frames in 4 s with the
fog as without it (with the vehicles on it keeps drawing for them either way). It is redrawn only when the map draws
anyway. With the worst year loaded (50,217 squares) the source held 9,197 points far out and 525 close up; a frame,
the render call plus the graphics chip finishing it (`gl.finish`), took 7.3 ms without the view and 3.9 ms with it at
zoom 13 over Vienna (cheaper, as the blips step aside; on this PC's graphics card). At a CPU four times slower the
longest task was 155 ms while the view opened, 67 ms when a new square came in and 54 ms when zooming in; on a run
with the PC busy with other work, up to 215 ms while opening (much of it MapLibre's own tile and symbol work). Not
measured on a phone.

## What is kept, and where

Only on this device: IndexedDB `tiny-explored` (store `kv`, record `data`), else localStorage `tv-explored-data`.
Nothing is sent, there is no server part and no analytics.

- **The squares:** Web Mercator tiles of zoom 20 (25.6 m in Vienna, 19 m in Helsinki), packed per zoom-14 tile: 4
  bytes for the tile, 2 for the count, 2 per square. No order, no times, so the way itself cannot be read back.
- **Kilometres** by kind: on foot (up to 2.8 m/s), by bike (up to 8.5 m/s), by car (faster).
- **The days** with a way (day numbers), the first and last day per district (`slug/name`).
- **Nights:** how many nights (22:00 to 05:00) each zoom-16 square (about 400 m) saw, at most the 40 most frequent;
  used only to hide home in the picture.
- **Milestones reached**, and a random offset made once per device for the hidden home block.

Two tabs of the map at once: each write first takes in what another tab wrote since (a revision number in the
record), and "Alles löschen" in one empties the others at their next write, so nothing deleted comes back.

Settings: `tv-explored` (on/off), `tv-explored-own` (Unterwegs aufzeichnen), `tv-explored-home` (hide home, default
on). Turning it off stops the recording and keeps the data; "Alles löschen" removes it.

Size, measured with `scripts/test_explored.mjs`: a year with 5 km of new streets every day (worst case, 1825 km, about
half of Vienna's streets) is 50,217 squares, 101 KB of squares plus 4 KB of the rest; a year of the same ways to work
with a new 4 km walk every week is 3,342 squares, 7 KB.

The file ("Als Datei sichern", `tiny-maps-entdeckt-YYYY-MM-DD.json`): `{ app, kind: "explored", v: 1, cells: <the
packed squares, base64>, stats }`. "Datei laden" adds a file to what is there (squares joined, the earliest first day
and the latest last day kept, kilometres the larger of the two).

## How a fix is used

- Worse than 30 m accuracy: left out.
- Older than or as old as the last one: left out (late batches from the app come with their own times).
- Faster than 70 m/s from the last fix: a jump, kept aside; it counts only when the next fix agrees with it (one wild
  fix marks nothing).
- Faster than 45 m/s: a train at speed or a plane, nothing marked, nothing counted.
- Within its own uncertainty of the last one (at least 8 m): standing still, only its square is marked.
- At most 30 s and 400 m from the last one: the squares between are filled every 8 m and the way is counted.
  Further apart: only the new square.

## The fog

A MapLibre heatmap layer `explored-fog` over a GeoJSON source of squares, placed right over the route's casing: above
the 3D houses, the churches and Miniatur's passes (veiled too), under the route, the names and the blips. Not between
Miniatur's lens and the casing: Miniatur keeps its passes right under the casing, would move them over the fog, and
its roofs would then take their colour from the fog (they came out purple). Checked tilted with the 3D houses in both
looks. Its colour at density 0 is the fog
(`rgba(22,30,48,.62)`), at 0.6 and more it is clear: MapLibre draws a heatmap into a framebuffer of a quarter of the
screen's size and lays it over the whole view, so the veil covers everything with no polygon with holes, and its
edges are soft. The radius is 45 m at the latitude of the view, at every zoom; the fog fades out below zoom 9.5.

The source holds only what the view needs: from zoom 14 in, the squares in the view and half a view around it;
further out one point per zoom-18 square (about 100 m), drawn half as wide again. It is built in slices of at most 8 ms
when the view opens, when the view leaves what was built or crosses zoom 14, and at most every 2 s while new squares
come in; closed, the layer and the source are removed.

Rejected: lit trails (the squares in yellow over the normal map): it reads as a marked route, and far out the trails
get lost in the streets (Bogen, "Variante B").

## Progress

The city's streets from `site/data/<slug>/roads.json` (motorways and trunk roads left out), each edge cut into
pieces of about 20 m with a sample in the middle of each, each edge in the district of its middle point
(`districts.json`). Samples within 15 m of a junction are left out and the others carry the edge's whole length, so a
walk along one street does not count the first metres of every street crossing it. A sample counts once its own
square or one beside it (not across a corner) was visited: about 25 m to either side, so a parallel street one block
away does not count. Shares are by street length, per district and for the city, worked out in slices of at most 8 ms
(`scheduler.yield`), once per city when the view opens and again 2 s after new squares.

In the test a walk of 5.9 km along Vienna's streets counted 7.5 km of street: a street with two carriageways (the
Ring, the Gürtel) counts both, and short edges in the old town lie within 25 m of each other.

Pedestrian zones and footpaths are not in `roads.json`; walking them reveals the fog but counts only for the streets
beside them. Outside the nine cities the panel shows kilometres and the area of the squares.

## Hiding home in the picture

With "Zuhause im Bild ausblenden" on (the default), the picture leaves out every square in a block of 3 x 3 zoom-16
squares (about 1.2 km a side in Vienna) around home, shifted by one square in one of eight directions picked once per
device, so home is never the middle square, and the block's edges lie on a fixed grid. Home is the saved place "Zuhause", else the
zoom-16 square most nights were spent in (at least three). The picture has no coordinates and no map tiles; at the
size of a city a square is about one pixel.

## The apps

The page tells the app whether Entdeckt is on: `window.__tinymaps.post({ op: "explored.state", on })`, at the start
and when it changes. The app may hand positions over with a `tinymaps` event:

```js
{ kind: "explored.fixes", fixes: [{ lat, lon, acc, t }, ...] }   // acc in metres, t in ms since 1970
```

They go through the same rules as the browser's own (a batch from the background with its own times is fine). Not
built natively yet. For background recording on iOS the cheap sources fit: significant-location changes
(`startMonitoringSignificantLocationChanges`, cell-tower level, about 500 m) and visits (`CLVisit`), kept by the app
and handed over when the page is in front; not continuous background GPS. On Android the same idea with the fused
provider at a low priority (`PRIORITY_BALANCED_POWER_ACCURACY`) and batched updates. Coarse fixes worse than 30 m are
dropped by the page, so such a source fills only where it is precise enough (visits usually are).

## Testing

`node scripts/test_explored.mjs <playwright-core index.mjs> <base url> <folder>` against a local stamped server:
the opt-in (sheet, "Nicht jetzt", "Einschalten"), a simulated walk of 6 km through the Innere Stadt fed through the
test hook (`window.__explored.feed`, as the app's positions come; a wild fix, an inaccurate one and a train at 60 m/s
among them), the fog, the panel, the picture, the file saved and loaded, "Alles löschen", a reload, "Unterwegs
aufzeichnen" with its pause and wakeups, the cost at a four times slower CPU, and two years of walking for the size.
The smoke gate (`scripts/smoke_start.mjs`) starts the pages once with Entdeckt on.

## Privacy texts

The paragraphs for `site/datenschutz.html` and `site/privacy.html` (written by hand, not in git):

DE:

> **Entdeckt.** Wenn du in den Einstellungen „Entdeckt“ einschaltest, merkt sich die Karte, wo du warst: Felder von
> etwa 30 Metern, durch die du gekommen bist, die gefahrenen Kilometer, die Tage, an denen du unterwegs warst, den
> ersten und letzten Tag in jedem Bezirk und, nur um dein Zuhause im geteilten Bild auszublenden, wie viele Nächte
> du in groben Feldern von etwa 400 Metern verbracht hast. Dafür verwendet die Karte die Standorte, die sie ohnehin
> hat (wenn sie deinen Standort zeigt oder du navigierst), und nur mit „Unterwegs aufzeichnen“ auch selbst deinen
> Standort, solange die Seite offen ist. Der Weg selbst, Uhrzeiten und genaue Positionen werden nicht gespeichert.
> Alles bleibt auf deinem Gerät, im Speicher deines Browsers bzw. der App; nichts davon wird an mich oder an Dritte
> übertragen, es gibt keine Auswertung. Du kannst es jederzeit ausschalten, als Datei sichern und in den
> Einstellungen mit „Alles löschen“ entfernen. Ein Bild zum Teilen entsteht nur, wenn du es selbst teilst.

EN:

> **Explored.** If you turn on "Explored" in the settings, the map remembers where you have been: squares of about 30
> metres you passed through, the distance travelled, the days you were out, the first and last day in each district
> and, only to hide your home in a shared picture, how many nights you spent in coarse squares of about 400 metres. For
> this the map uses the positions it already has (while it shows your location or you navigate), and only with
> "Record on the move" it also reads your location itself while the page is open. The route itself, times of day and
> exact positions are not stored. Everything stays on your device, in your browser's or the app's storage; none of it
> is sent to me or to anyone else, and there are no analytics. You can turn it off at any time, save it as a file, and
> remove it in the settings with "Delete everything". A picture is only shared when you share it yourself.

The existing sentence that the position "is never stored" needs this exception added next to it (it stays true for
the location button and navigation when Entdeckt is off).
