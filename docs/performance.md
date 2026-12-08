# Performance on a phone

How much work the map does per view, what it may cost at most, and how to check it before a deploy. Written after
the phone got warm while following a vehicle and while riding and flying along (December 2026).

A map like this heats a phone with three things: how many frames it draws, how many pixels each frame has, and how
much script runs per frame. The radio (requests) and timers come after that. So the budget below is in frames a
second and megapixels shaded a second first; draw calls and triangles per frame say how much room the scene has.

## Check it

```
python3 -I scripts/stamp.py && python3 -I scripts/pages.py
DENO_DIR=/tmp/deno NO_BROWSER=1 AIR=off PORT=9871 deno run -A local/serve.mjs &
CHROMIUM=$HOME/.local/bin/secure-chromium CHROMIUM_ARGS="--secure-local-port={port}" \
  node scripts/perf_check.mjs <playwright-core index.mjs> http://127.0.0.1:9871 [out dir]
```

`scripts/perf_check.mjs` opens the map on a phone's screen (390x844, 3 device pixels per CSS pixel, touch only) and
measures each view for six seconds: frames drawn a second and how many of them differ from the frame before,
megapixels shaded a second, draw calls and triangles per frame, the map's drawing time, script time, timers,
requests a minute, memory, and what still runs with the page hidden. It prints one line per view and fails (exit 1)
when a view is over its budget. It takes about three minutes; `VIEWS=follow,ride` runs only some.

- The aircraft views (`VIEWS=air,airfollow,chase,cockpit`) need the local server with its relay on (start it
  without `AIR=off`); they use the live readings around Vienna, so their triangles differ from run to run.
- `SHOTS=1` takes one picture per view with the timetable's clock stopped. The pictures are the same to the byte
  from run to run, so a change that must not alter the picture can be compared pixel by pixel before and after.
- `COOL=1` measures the cool mode (below).
- The counts (frames, pixels, draw calls, triangles, timers, requests) are what the page asks of any device. The
  milliseconds are the test computer's, a desktop graphics card: read them as relative, and only on a quiet machine.
- The page is "hidden" by telling it so; a real browser also stops a hidden page's frames and slows its timers.
  The check shows what the page itself still does.
- The test browser draws 60 frames a second. A phone's screen may give a page 120 (the comment above `flyGate`
  speaks of one that did), and 30 in a power saving mode: "every frame the screen has" below means that many.

## The budget

Per view on the phone's screen, at the default "30 fps" setting. The map is drawn with two device pixels per CSS
pixel (780x1688), flying along behind or beside the aircraft with one and a half (585x1266), the driver's view with
three (1170x2532).

| View | Frames/s | Megapixels/s | Draw calls | Triangles | Budget (fps, Mpx/s) |
| --- | --- | --- | --- | --- | --- |
| The map alone | 0.2 | 0.2 | 173 | 345,546 | 1, 2 |
| The opening view with vehicles (zoom 14.4) | 12.8 | 16.9 | 174 | 346,817 | 20, 27 |
| Vehicles close up (zoom 16.2, tilted) | 30.1 | 39.7 | 292 | 109,137 | 32, 45 |
| Following a bus (it stood; 30 while it moves) | 20.2 | 26.5 | 207 | 78,864 | 32, 45 |
| Riding along, from above | 30 | 39.4 | 222 | 36,558 | 32, 45 |
| The driver's view | 29.9 | 88.7 | 261 | 134,933 | 32, 95 |
| Navigating | 30 | 39.5 | 381 | 270,560 | 32, 45 |
| Aircraft around Vienna (zoom 9.2) | 10.7 | 14 | 129 | 173,636 | 16, 21 |
| Following an aircraft | 30 | 39.5 | 213 | 321,918 | 32, 45 |
| Flying along, behind | 29.9 | 22.2 | 424 | 188,481 | 32, 25 |
| Flying along, 3D cockpit | 30 | 39.7 | 515 | 293,233 | 32, 45 |

Hidden, every view: no frames, under two timers a second, no requests. The aircraft views use live readings: by
the aircraft and the place, the cockpit drew 515 to 922 calls and 290,000 to 820,000 triangles per frame in four runs.

Before this work (same check, same screen):

| View | Frames/s | Megapixels/s | What was wrong |
| --- | --- | --- | --- |
| The opening view with vehicles | 60 | 79 | the vehicles' layer asked for every screen frame after one late frame, and while a badge faded |
| Vehicles close up | 60 | 79 | the same |
| Riding along, from above | 60 | 79 | the camera stepped on every screen frame |
| The driver's view | 60 | 178 | the same, at 1170x2532 |
| Navigating | 57.6 | 75.8 | the map's own frames were drawn between the camera's thirty steps; half the frames were the same picture |
| Following | 30 | 39.5 | nothing (already held to the camera's steps) |
| Flying along, cockpit | 30 | 22 | nothing |

Requests: the idle map's requests in its first minute are the tiles and places around the view, fetched once (up
to 8 MB per visit), not polling. Following an aircraft showed about 600 requests a minute for local data files in
the check, most likely the places' cells along the way as the camera crosses the country (flying along switches
them off, following does not): not looked into further.

## What keeps it there

- **One pace per view.** A camera that the map leads (following, riding along, flying along, navigating) steps
  thirty times a second on a phone and holds every other request for a frame until its next step (`followGate`,
  `flyGate` in `site/app.js`). A frame drawn between two steps costs a whole map and shows the same view. Every
  frame the screen has is drawn only under a finger, during the two seconds of the flight in as a navigation
  starts, or with "60 fps" chosen.
- **Never more frames than pixels moved.** The vehicles ask for a frame only as often as the fastest one in view
  crosses a pixel of the drawn picture (`site/vehicles.mjs`, the badges' `render`), the aircraft the same
  (`site/aircraft.mjs`, `pace`). Seen from far out that is ten to fifteen frames a second.
- **A camera that stands draws nothing.** Following and riding along place the camera only where it changed; at a
  stop the map is drawn ten times a second for the other vehicles, not thirty.
- **A fade or a hiccup is not a reason for sixty.** A badge fading in is drawn at the vehicles' pace. The screen's
  frame time is measured over several frames, so one late frame is not taken for a slow screen.
- **Pixels.** Two device pixels per CSS pixel at most; flying along behind or beside the aircraft one and a half on
  a phone, in the 3D cockpit two while its frames keep up (see "The view from the 3D cockpit"); edges are not
  smoothed on phones. The driver's view is the one view drawn at the phone's full three: 2.25 times the pixels.
- **Hidden means stopped.** Every loop checks `document.hidden`; polling stops; the sound's contexts are suspended.

## Cool mode

`cool()` in `site/app.js`. The led cameras step twenty times a second instead of thirty (as on "Sparsam") and the
driver's view is drawn at 780x1688, while

- the battery is under 20 % and not charging (where the browser tells: Chrome on Android; Safari does not), or
- the app says so: the page's `tinymaps` message `{ kind: "device.heat", cool: true }`. The apps do not send it
  yet. On iOS it belongs to `ProcessInfo.thermalState` at `.serious` or above and to `isLowPowerModeEnabled`, both
  with a notification when they change; a page cannot read either, or
- one of these views has run for ten minutes without a break on a phone.

"60 fps" in the settings is the visitor's word and stays. Measured (`COOL=1`): following 30 to 20 frames a second
(39.6 to 26.3 Mpx/s), the driver's view 89.3 to 26.5 Mpx/s.

## The flight in as a navigation starts

Zoom, turn and tilt in one move on one curve that starts and ends at rest (`navFrame`, `glide.intro`), 1.2 to
2.4 s by how far it goes, on every screen frame. What made it stutter before, and must stay out of it:

- several easings with their own pace, each fastest in its first frame;
- camera steps at thirty a second with the map's own frames in between;
- a layer shown or filtered during the move: MapLibre works every tile of that source through again
  (`setLayoutProperty`, `setFilter`). The houses now stand up with the tap (`navTilt`), together with the other
  changes of the style, while the curve is still at rest;
- tiles of the zoom levels on the way: none are asked for between the flight's second frame and two thirds of the
  way (`navTiles`; only when the flight starts over the place it lands in, else the ground would stay empty), and the tiles around the start are fetched into the browser's cache while the route is looked
  at (`navWarmTiles`). Released at the fastest part of the move, their arrival cost frames of 100 to 120 ms.

Before: 5.9 s, the largest step in one frame 6.6 degrees of turn; 339 tiles worked through while moving. After:
2.25 s, 1.6 degrees, 79 tiles (at the tap and at the landing), no frame longer than 26 ms on a quiet machine.

Then (December 7, evening), measured frame by frame on a phone's budget (390x844 at three device pixels, the CPU four
times slower, 20 Mbit/s with 40 ms, a 200 km route answered after 400 ms), what still ran in the move: the check
whether the route leaves Austria (the whole outline against every fourth point: 90 ms), the roadworks along the route
(50 ms), the blips' new filter (the map works their tiles through again), the microphone's button joining the bar,
the hidden minimap getting the route, and the audio context made in the tap's frame. Now the border check uses every
sixth corner of the outline and at most 300 points of the route, and the rest waits for the landing (`whenLanded`
in `site/app.js`: done one piece per frame once the curve has landed, at once when it is not flying); the audio
context is made while the route is looked at; a long frame moves the curve by two frames at most, so the camera
never jumps. Three runs each, back to back:

| | Frames drawn | Moving: 95th percentile | Moving: longest | Frames over 33 ms | Long tasks |
| --- | --- | --- | --- | --- | --- |
| Phone budget, before | 90 to 94 | 17 to 33 ms | 133 to 167 ms | 2 to 3 | 184 to 366 ms |
| Phone budget, after | 102 to 108 | 17 ms | 50 ms (one run 117) | 1 to 2 | 0 to 51 ms |
| Desktop, before | 86 to 91 | 17 ms | 33 to 83 ms | 0 to 1 | 0 to 117 ms |
| Desktop, after | 92 to 96 | 17 ms | 17 to 33 ms | 0 | 50 to 58 ms |

Still in the flight: the houses standing up with the tap (their layer shown makes the map work the tiles again, and
the graphics chip compiles their program: 30 to 80 ms in the first quarter second, while the curve is still nearly
at rest) and the route's own line arriving. Waiting at rest through those frames was tried and dropped: on the
phone's budget the frames are 33 ms long anyway, so the camera started up to 0.7 s late, into the route's arrival.

The end of the flight (a lag just before it lands, reported on an iPhone). Measured from the whole route on the
screen, as the route's preview shows it, in the last 30 % of the move and the half second after it: two things came
in there. The tiles, let go at 68 % of the way, all arrived in its slowest part, and as the zoom passed 15 every
tile was worked through once more for the closer zoom; and the trains, not drawn while navigating, loaded and worked
through the courses of the regions coming into view (60 to 80 ms). Now the tiles are held to the landing with short
pulses from 40 to 65 % of the way (the map asks for the tiles of its view for 0.12 s, then waits 0.12 s), the trains
load nothing while a navigation runs (their `hold`), no places are fetched during the flight, and what waited for the
landing starts 0.4 s after it. Phone budget, three runs each: the longest frame in the last 30 % went from 67 ms (two
frames over 33 ms) to 17 to 33 ms (none over 33 ms), after the landing from 33 to 67 ms to 17 ms; desktop 17 ms
before and after. The view late in the flight still shows the streets and houses of the landing (the pulses fetched
them); the traffic lights come with the landing.

## The view from the 3D cockpit

"The world seen from the cockpit is very pixelated" (December 8). Shot at three fixed poses (parked at Schwechat,
on final about 300 m up, cruise with the eye 4.8 km up) against the same ground in the map's own camera, phone and
desktop, game look and Miniatur, each cause switched on its own:

- **The tiles' detail.** MapLibre picks a tile's zoom from its distance and how flat it is seen, taking the camera's
  height over the map's middle for its height over the ground. The cockpit's middle floats 300 m along the line of
  sight, so the eye was taken for 75 m up at any height. Measured at cruise (the tiles' median zoom by their
  distance): the game look's land 10 to 30 km ahead at z 8.5, now 11; Miniatur's photo 3 to 10 km ahead at z 11, now
  14, and under the aircraft at z 18, 4.8 km below, now 14 (before: 11 MB and 600 requests for one view). The fields as blocks with steps, the photo smeared,
  the villages on final without their houses. Now MapLibre's own sum with the eye's real height and half a level
  finer (`ckTileZoom` in `site/app.js`). This was the main cause in Miniatur and on final.
- **The pixel ratio.** A phone drew flying along at one and a half device pixels per CSS pixel; on a phone's screen
  every pixel of the map was two of the screen's. The cockpit now draws at two while the map's frames keep up with
  the camera's pace (`flyPace`: under four fifths of it over three seconds lowers it by quarter steps to one and a
  half). The main cause in the game look's cruise view, with the tiles.
- **Not a cause:** anisotropic filtering (MapLibre sets the graphics chip's maximum, 16 here, on the photo's
  mipmapped tiles past a tilt of 20 degrees), smoothed edges (`tv-aa` on changed nothing: the steps are in the tiles'
  shapes), Miniatur's paint pass (switched off, the photo no sharper).

Sparsam, the data saver and the cool mode while Hitzeschutz is on Automatisch keep one and a half and MapLibre's sum
without the extra half level. Measured (`AIR_REPLAY`, cockpit at rest; milliseconds are this desktop's graphics
card, the processor four times slower for the "CPU" column):

| Cockpit, phone screen | Pixels | Tiles | Fetched | CPU per frame, 4x slower | GPU per frame |
| --- | --- | --- | --- | --- | --- |
| Final, game look | 585x1266 to 780x1688 | 122 to 153 | 3.4 to 3.3 MB | 7.3 to 7.3 ms | 0.5 to 0.6 ms |
| Cruise, game look | the same | 264 to 253 | 3.1 to 3.2 MB | 10.7 to 9.8 ms | 1.0 to 1.2 ms |
| Final, Miniatur | the same | 187 to 191 | 4.8 to 5.2 MB | 7.8 to 7.6 ms | 0.5 to 1.2 ms |
| Cruise, Miniatur | the same | 286 to 260 | 11.4 MB, 612 requests, to 6.6 MB, 188 | 10.4 to 9.3 ms | 1.4 to 0.9 ms |

All at thirty frames a second before and after. The phone held sideways (844x390): 143 to 183 tiles on final,
346 to 319 at cruise, 7.9 to 8.1 and 12.4 to 11.1 ms on the slowed processor, thirty frames a second (one run had a
190 ms frame while tiles came in, not seen again). In Realistisch (`SETTINGS='{"tv-look":"real"}'`, its own check)
433 to 446 draw calls, 0.85 to 0.89 million triangles, heights 3.0 to 3.8 MB, within its budget. With Hitzeschutz on
"Nach 30 Min." and the app's heat note the cockpit stays at two (twenty frames a second, as the cool mode steps);
on Automatisch it goes to one and a half. Forced late frames (a 30 ms task in every frame, 16 frames a second)
lowered it to 1.75 and then 1.5 within ten seconds. On a computer's screen (1440x900, one device pixel) only the tiles
change: at cruise 278 to 517 tiles in the game look (its wider view reaches more of the far land), the graphics card
1.2 to 3.2 ms a frame. Looking 45 or 60 degrees down at cruise the tiles are the same as before (57, 30). The check
(`VIEWS=cockpit`, `AIR_FAKE="48.25,16.6,4800,450,270"`) went from 22.2 to 39.7 Mpx/s; its 1,427 to 1,463 draw calls
and 1.36 to 1.40 million triangles over the city were over their budget before this change too.

## Room for richer models

What a frame costs now, and what the views that matter have left. The numbers are per frame at thirty frames a
second on the phone's screen.

| View | Drawn now | Of that the vehicle or aircraft | Room |
| --- | --- | --- | --- |
| Following, riding along from above | 150 to 270 calls, 30,000 to 90,000 triangles | vehicles: 2 calls, about 3,500 triangles | a model ten times as fine adds about a third to the frame's triangles and no calls |
| The driver's view | 260 to 350 calls, 100,000 to 135,000 triangles | cab and rails: 1 call, about 9,000 triangles; vehicles 2 calls, 3,200 | the pixels are the cost here (1170x2532), not the triangles |
| Flying along, behind | 370 to 420 calls, about 180,000 triangles | not measured apart | room for a finer airliner; keep the calls |
| Flying along, 3D cockpit | 515 to 670 calls, 290,000 to 790,000 triangles | not measured apart (the deck and the far view through its windows) | the fullest view: a finer deck should not add calls |

Rules of thumb for a new model:

- Triangles are cheap next to pixels and frames: the opening view draws 350,000 triangles of streets and houses per
  frame; a current iPhone's graphics chip handles a few hundred thousand triangles at thirty frames a second (by
  general experience, not measured here). A tram of 3,000 to 5,000 triangles today could carry
  15,000 to 20,000 close up, an airliner 30,000 to 50,000, as long as models far away stay coarse (the vehicles'
  `MODELS_FROM` zoom, the aircraft's size on screen).
- Draw calls matter more than triangles: keep one call per material of a vehicle type, all vehicles of a type in
  one buffer, as now (the vehicles draw in 2 calls, the cab in 1). Stay under 500 calls per frame.
- No transparency over large areas, and no second pass over the whole picture (shadows, bloom): pixels are the
  phone's limit. A model's own windows and lights are fine.
- Textures: one atlas per family, not larger than 2048 px; a phone's web view has a few hundred megabytes for
  everything.
- Build a model's buffers once and move it with a matrix. Per frame, nothing is to be allocated: following
  allocates about 46 MB a second today, 21 MB of it in MapLibre's choice of tiles for every source and frame; that
  is garbage the phone has to collect, and the next thing to take out.
- Then run the check. A view that stays within its line of the table above keeps the phone cool.

## The look Realistisch

A look of its own with its own quality steps (`docs/realistisch.md`, with its numbers per view against the game
look). What holds it in the budget: no pass over the whole picture except the roofs' two from above (not in the
cab, not while flying); the land's height only while flying along, its mesh at a quarter of MapLibre's triangles
and drawn to 70 km from a cockpit; the photo at half its resolution while flying and to save power; trees in one
call, none to save power. Check it with `SETTINGS='{"tv-look":"real"}' SUN=38,150 DEM_CACHE=<dir>`, and the flight
views with `AIR_FAKE` (one aircraft on a fixed course, the same on every run).

## Not done, and why

- **Fewer pixels while moving.** Following and riding along at one and a half device pixels instead of two would
  save 44 % of the pixels, but the camera moves all the time in those views, so the map would be softer throughout,
  street names first. Flying along behind or beside the aircraft does it (the ground is far away and moves fast). It is what the cool mode would
  take next.
- **MapLibre's tile choice per source and frame** (see above): needs a change inside the library or fewer sources
  in use while a camera is led.
- **The app's side of the cool mode** (thermal state, Low Power Mode): the page listens, the apps do not send yet.
- **A real phone.** Everything here is measured in a desktop browser with a phone's screen. Frames, pixels and
  draw calls carry over; the graphics chip's time per frame does not and should be read once on the iPhone
  (`?perf` shows frame times on the page).
