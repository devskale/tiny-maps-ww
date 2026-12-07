# Accessibility: audit, needs and plan

As of 7 December 2026. This page says where tiny maps stands for people with disabilities and other limitations, what
they need from a map, and what I plan to build, in order. It covers the website first (the map in the browser and as a
home-screen app, the world, country and city pages, the plain list pages under `/orte/`, the 404 page, the pixel
page, the desktop launcher), then the iOS app.

The short version:

- The page's controls are in better shape than I expected: every button has a name, the keyboard reaches everything
  that is HTML, panels are labelled, reduced motion is respected almost everywhere, the language of the page is set.
- The map itself is the gap. A blind person gets "Karte von Wien" and a sentence about the mouse. Nothing says what
  is on the map, what is nearby, or where a vehicle is. The plain list pages are a real text alternative, but the map
  hardly links to them.
- Data I already ship is not shown: 48 % of Vienna's places with details carry OpenStreetMap's `wheelchair` tag
  (8,107 of 16,932), and the place card does not say so.
- The step-free mode exists (wheelchair routes on foot, lifts and low-floor vehicles on public transport, lift
  outages at the stations of a trip), but the walking router only penalises steps instead of excluding them, and it
  knows nothing about kerbs, rest stops or toilets.

## 1. Audit

### How I checked

- **axe-core 4.10.3** (pinned, npm tarball sha1 `04145965ac7894faddbac30861e5d8f11bfd14fc`), rules tagged WCAG 2.0 to
  2.2 A and AA plus best practice, run in Chromium on each screen at 390 x 844 (touch) and 1440 x 900.
- **Accessibility tree**: Playwright's ARIA snapshot of each screen, which is what a screen reader is given.
- **Keyboard**: Tab pressed up to 60 times per screen, logging each stop, its computed outline, whether it is in view
  and whether something covers it. Escape and where focus goes after a panel closes.
- **Contrast, measured**: the visible HTML text runs against the pixels really behind them. The text is made
  transparent, the screen photographed, and the text colour compared with the median background pixel in its box.
  axe cannot judge text on a translucent HUD over a map ("incomplete" for 8 to 102 nodes per screen); this can. It
  compares the fill colour only: an outline or shadow around the letters is not counted, as WCAG does not count it.
  Text drawn inside the map (street names, vehicle displays, labels of blips) is not HTML and was not measured. The
  table's counts leave out the street sign and district name, which a first version of the script skipped; they are
  under F.
- **Target sizes**: the box of every visible button, link, input, select and summary.
- **Flashing**: the wanted level's animations stepped by hand, 25 ms a frame over 2 s, every pixel's luminance and
  red saturation followed over time (WCAG 2.3.1).
- **Static reading** of the code for motion, sound, time limits, language, and of the iOS sources on `ios-app`.

Screens reached: map and HUD, search with results, place card, route planner (car, on foot, public transport),
settings (all groups), station card with live departures, vehicle card, charging card, world, country, a second city,
list pages for a city and a kind, 404, pixel page, text size "very large", reduced motion, English.

Each screen was measured in the game look; the Miniatur look only on the map screen, at the end. Screen "charging
card" is a charger's place card, not the charging sheet of the route planner. The "before" picture of the focus ring
is today's page with the new rim switched off by a style, not the old build.

Not reached, and so not measured: **navigation while moving** (it needs a moving position; read from the markup and
code instead), the cockpits and cabins, the voice search dialog (needs a microphone), the photo mode, the legal pages
(they are not in the repository), the `/orte/` and `/en/places/` index pages (not built in a plain checkout), the
desktop launcher in its window (read from its HTML and CSS) and the iOS app on a device.

### Results by screen

"axe" lists rule violations other than `region` (see below). Targets: all, under 24 px, under 44 px. Contrast: text
runs measured, runs below their WCAG AA ratio.

| Screen | Width | axe | Targets | < 24 | < 44 | Text runs | Low contrast |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Map and HUD | 390 | none | 12 | 2 | 11 | 5 | 0 |
| Map and HUD | 1440 | none | 47 | 3 | 46 | 55 | 8 |
| Search with results | 390 | 4 rules, 8 nodes | 18 | 2 | 16 | 11 | 0 |
| Place card | 390 | color-contrast 1 | 17 | 0 | 14 | 10 | 1 |
| Route planner, public transport | 390 | color-contrast 1 | 26 | 0 | 23 | 15 | 1 |
| Settings, map group | 390 | none | 23 | 0 | 16 | 15 | 0 |
| Station card, live | 390 | color-contrast 8, target-size 1 | 24 | 0 | 22 | 44 | 8 |
| Vehicle card | 390 | color-contrast 1 | 14 | 0 | 13 | 35 | 5 |
| Charging card | 390 | none | 13 | 0 | 12 | 11 | 0 |
| World | 390 | none | 12 | 2 | 11 | 4 | 0 |
| Country (Austria) | 390 | none | 14 | 4 | 13 | 6 | 1 |
| List page, city | 390 | none | 18 | 12 | 18 | 33 | 1 |
| List page, kind | 390 | color-contrast 3 | 33 | 3 | 33 | 45 | 4 |
| 404 | 390 | color-contrast 1 | 1 | 0 | 0 | 5 | 1 |
| Pixel page | 390 | none | 3 | 0 | 2 | 8 | 1 |
| Settings, text "very large" | 390 | none | 17 | 0 | 10 | 11 | 0 |

Every map screen also has axe's `region` finding (moderate, best practice): the camera buttons, the street sign and
the footer are not inside a landmark, and the page has no `main` and no `h1`.

### What is good

- **Names and roles.** No visible control without an accessible name on any screen. Toggles carry `aria-pressed`,
  disclosure buttons `aria-expanded` and `aria-controls`, dialogs `role="dialog"` with a label, switches are native
  checkboxes inside labels, selects are native.
- **Keyboard.** Every HTML control is reached by Tab in a sensible order and shows a ring, with the exceptions listed
  below. The map moves with W A S D or the arrow keys, turns with Q and E, tilts with R and F. The single-key
  shortcuts can be changed in the settings and are off while a field has focus (WCAG 2.1.4).
- **Reduced motion.** `prefers-reduced-motion` stops the opening flight, every `flyTo` and `easeTo` I found (they
  jump instead), the sheets' slide, the police lights, the wobble, the blinking, the waypoint ring, the stop pulse,
  the polar lights and the voice meter, and slows the vehicles' frame rate.
- **Flashing.** By their keyframes the police lights at the screen edges flash 2.2 times a second on each side (a
  0.9 s cycle with two flashes per side), the blinking Würstel 2.5 times, the radar ring once: each under three a
  second. Measured frame by frame, no area of the screen flashed more than three times a second (0.0 % of the
  pixels on a phone and on a desktop); the lights cover 16 % of a phone's screen and 2.8 % of a desktop's, saturated
  red 0.2 to 0.3 %. Single pixels in the desktop run changed faster (up to 7 times a second): the map stayed live
  under the frames and they were JPEGs, so I read that as noise, not as flashing, but it is not proven. This passes
  WCAG 2.3.1 with little room, and the wanted level only starts when the visitor taps a police station five times
  (or drives over 140 km/h in the navigation).
- **Language.** `<html lang>` follows the chosen language (53 of them), right-to-left languages set `dir`, names of
  places carry `dir="auto"`.
- **Text size.** The setting scales the panels by 115 % or 130 % without clipping or sideways scrolling at 390 px.
- **Sound.** Nothing plays before a tap. Spoken directions have the same text on screen. Voice and chime can be
  switched off separately.
- **Step-free mode.** One switch in the planner and in the settings: wheelchair routing on foot (Valhalla, type
  wheelchair; it never falls back to the plain walking router), public transport without fixed stairs and
  escalators and with low-floor vehicles only (Wiener Linien's own planner), lifts out of order shown at the stations
  where a ride starts or ends, low-floor and air-conditioning on every vehicle card. See finding Q for its limits.
- **List pages.** `/orte/<city>/<kind>/` are plain HTML with `header`, `main`, `nav`, one `h1`, a heading per district
  and real lists. They work without JavaScript and read well in a screen reader.

### What is wrong

Ordered by how much it shuts people out. This is the state before the branch; C, D, E and parts of F and G are
fixed on it (see "Quick wins" at the end).

**A. The map has no text alternative (WCAG 1.1.1, 4.1.2).** The canvas is announced as "Karte von Wien. Ziehen zum
Verschieben, Mausrad zum Zoomen, rechte Maustaste zum Drehen und Kippen. Klick setzt einen Wegpunkt." That names the
mouse only, not the keys that already work, and says nothing of the content. Blips, vehicles, aircraft, lines and the
route are pixels. A screen reader user can search for a name they already know and plan a route, but cannot ask
"what is around me", cannot open a vehicle, and cannot follow the map's own notices: the district and street sign
change silently. The link to the list pages sits behind "Quellen" in the footer.

**B. Things only a finger or a mouse can do (WCAG 2.1.1, 2.5.7).** Opening a blip, a vehicle or an aircraft, setting
a waypoint, the long-press menu ("Start hier", "Ziel hier") and dragging the player arrow have no keyboard path. A
place or station can be reached through the search instead; a vehicle only through a station's departures.

**C. Search results are not a proper list for assistive technology (WCAG 1.3.1, 4.1.2).** axe: `aria-required-children`,
`aria-required-parent` (3), `listitem` (3), `aria-input-field-name`. The `ul role="listbox"` has no name and `li`
children between it and its `role="option"` buttons; the input does not say it controls a list, has no
`aria-expanded` and no `aria-activedescendant`, so the arrow keys move a highlight a screen reader never hears.
Nothing announces that results arrived or that there are none. Tab picks the first result instead of moving on.
An aircraft's row in the flight search has a second button ("Tagesverlauf") inside the list; I could not test it
(aircraft were off in the test) and did not change it.

**D. Focus is lost (WCAG 2.4.3).** After picking a search result, focus is on `body`, not on the card that opened.
The settings open without taking focus and close (Escape or the button) leaving it on `body`. Cards and the settings
are not modal, so Tab walks on into the HUD behind them; on a phone the first stop after the settings is the north
button, which the sheet covers (WCAG 2.4.11).

**E. Focus rings that cannot be seen (WCAG 2.4.7, 1.4.11).** The ring is pink `#FF3F9B`, drawn 2 px outside the
control, so on the map it stands on land or water: 1.18 to 1 against the land's green, 1.11 to 1 against the water.
The departure rows of a station (`.dep.is-link`) and the day's flights remove the outline and only lighten their
background. The search and planner inputs remove it too (`outline: none`), leaving the caret.

**F. Contrast (WCAG 1.4.3).**
- White on the action pink `#FF3D8F`: 3.32 to 1 at 13 to 18 px. That is every primary button ("Route hierher",
  "Mitfahren", "Los", "Mein Standort", "Jetzt zur Karte" on the 404 page, the current kind and "Auf der Karte zeigen"
  on the list pages). Dark ink on the same pink gives 5.65 to 1; white needs a pink no lighter than `#DB2777` (4.6).
- Legend rows that are switched off: the name 3.3 to 1, the count 2.4 to 1 (48 runs on the desktop legend).
- Line badges in the official colours with white letters: U4 3.86, U2 4.24, Badner Bahn 4.36 to 1.
- Stops a vehicle has yet to reach, their times: 2.85 to 1 on the vehicle card on a phone.
- Country name on the map ("Österreich", white 13 px on the map itself): 2.77 to 1.
- Pixel page, "Zur Karte": 4.25 to 1.
- The street sign and the district name stand on the map itself, white with a dark outline and shadow: the fill
  against the ground is 1.4 to 2.5 to 1 in the game look (district name 52 px: 2.45; street on a phone: 1.98) and
  4.0 to 4.3 to 1 in Miniatur. The outline carries them, WCAG's ratio does not count it.

**G. Target sizes (WCAG 2.5.8 AA: 24 px; 2.5.5 AAA and the platforms: 44 to 48 px).** Below 24 px: the footer links
(22 px high), on a country's map the chips and "Nachbarn dazu", "Ganze Welt" (21 to 22 px) and the city marks
(16 px), the kind links on a city's list page (20 px). Between 24 and 44 px: all camera buttons (40 px), the legend
rows (25 to 29 px on desktop), most buttons in cards. Only the settings rows reach 44 px.

**H. Text size stops at 130 % (WCAG 1.4.4 asks for 200 %).** The setting scales the panels, not the map's labels,
the vehicle displays or the street sign. Browser zoom works on desktop; on a phone pinch-zoom belongs to the map.
The apps pin the WebView's text zoom to 100 % (`docs/apps.md`), so the system's text size has no effect there.

**I. Sound without a visual, visuals without sound.**
- The wanted level's police radio lines (`sfx/r1a.mp3` ...) are speech with no caption (WCAG 1.2.1). An easter egg,
  but the only audio content without text.
- The chime before a turn has a visual twin (the turn banner). The reverse is missing: a lift outage, a disruption, a
  delay, "GPS schwach" appear without any sound or vibration, so a blind user in navigation does not learn of them.
- The web app never vibrates. The iOS app vibrates three times at the stop where you get off (ride along).

**J. Time limits (WCAG 2.2.1).** The 404 page sends the visitor to the map after five seconds with no way to stop
it. Notices disappear after a few seconds (8 s with a link); they are `role="status"`, so they are read out, but a
slow reader loses them.

**K. Live regions.** `#navTop` (the turn banner) is `aria-live="polite"` as a whole, so every change of the distance
would be read out during navigation; the district sign is not announced at all. Neither is tuned. Not verified with
a screen reader, since I could not reach a moving navigation in the test.

**L. Structure.** No `main`, no `h1`, the vehicle card's stops are one run of text instead of a list ("Südtiroler Pl.
- Hbf. 18:14 Taubstummengasse 18:16 ..."), the legend puts 57 tab stops before the camera buttons on desktop with no
way to skip them.

**M. Colour as the only carrier (WCAG 1.4.1).** Lines are told apart by colour on the map (the badges carry the
name, the drawn lines do not). Live versus timetable, late versus on time and open versus closed all have words
beside the colour, which is right. Blips are icons, not colours. The red and green of the route's traffic and of
"frei / belegt" at chargers are paired with text.

**N. Plain language.** The interface is short German, but leans on words like "Blip", "Orbit", "Kreisen", "Miniatur",
"Fahndungsstufe", and on icons without visible labels in the camera column (names only on hover or to a screen
reader). There is no simpler wording to switch to.

**O. The iOS app** (static reading of `apps/ios` on `ios-app`): it is the same page in a WKWebView, so everything
above applies. Native parts: three SwiftUI sheets with system fonts (they follow Dynamic Type) and three
accessibility modifiers; no check of `UIAccessibility.isReduceMotionEnabled`, `isVoiceOverRunning`, bold text or
"Differentiate Without Colour" is passed to the page. `prefers-reduced-motion` reaches the WebView by itself. Haptics
exist only for the ride along's stop.

**P. Desktop launcher** (`desktop/ui`): one `main`, an `h1`, `role="status"` on the progress line, `role="alert"` on
the failure, radio group and switch with roles, focus ring on everything. The picture has `role="img"` with a label
set by script. The pace buttons are 36 px high. I found nothing blocking.

**Q. The wheelchair route promises more than the router keeps.** `worker.js` asks Valhalla for
`type: "wheelchair", max_grade: 8`, and the button's tooltip says "ohne Stufen". Valhalla's source on master gives
steps in wheelchair mode a penalty of 600 seconds, not an exclusion, and parses `max_grade` without applying it (the
check is commented out); it reads the `wheelchair` access tag and wants at least a compacted surface, but knows
nothing of kerbs, `smoothness` or `incline` tags. So a route can still contain steps where the way round is more than
ten minutes longer, and steepness is only steered by `use_hills`. The page does not look at the returned route for
steps. Until it does, "ohne Stufen" is a promise I cannot fully keep. (The FOSSGIS server may run another version;
this is from the code, not from a failing route.)

## 2. What each group needs, and what I have

Sources are listed at the end. "Have" means the data or feature is in the repository today.

| Group | Needs from a map | Have | Missing |
| --- | --- | --- | --- |
| Wheelchair users | Routes without steps, known gradient, kerbs lowered, surface, width; step-free entrances; accessible toilets; working lifts; low-floor vehicles and where to board | Wheelchair routing (steps heavily penalised, see Q), lifts and low-floor on public transport, lift outages, `wheelchair` tag in the data (hidden) | Surface, kerb and width in routing; entrance and toilet facts on the card; filters; lift state on the map |
| Rollator users, older people, limited stamina, chronic illness | Short ways, few and low steps with a handrail, benches to rest, toilets on the way, shade, less walking in transfers, time to read | Step-free mode (stricter than they need) | A gentler profile ("few steps"), rest stops and toilets along a route, walking pace setting, transfer effort shown |
| Prams | Like wheelchair, but one or two steps are fine; lifts; space in the vehicle | Step-free mode | A "pram" strictness; `ramp:stroller` |
| Blind people (screen reader) | Everything as text: what is around, in which direction and how far; turn by turn in words; where exactly the stop, the door, the entrance is; tactile paving and sounding traffic lights; announcements for every change | Spoken directions, voice search with a spoken dialog, list pages, ride along announcing stops | A list of what is around, announced notices, keyboard access to map objects, crossing and paving data, any test with VoiceOver or TalkBack |
| Low vision | 200 % text, strong contrast, no text on busy ground, visible focus, no reliance on thin lines | Text size to 130 %, dark solid panels | 200 %, contrast fixes, a high-contrast map, larger map labels |
| Deaf and hard of hearing | Everything spoken also written; alerts that can be felt or seen | Directions on screen; the voice is optional | Captions for the radio lines; vibration for turns and alerts |
| Cognitive and learning disabilities | One thing at a time, plain words, visible labels, no time pressure, the same place for the same thing, undo | Few screens, consistent sheets | Plain-language texts, labels under icons, calmer default, no auto-dismissing notices, the 404 timer |
| Neurodivergent, sensory overload | No sudden movement, flashing or sound; fewer things on the map; predictable | Reduced motion from the system; sound off by default until a tap | A switch in the app (many do not know the system setting), a calm map with fewer blips and no moving vehicles |
| Limited dexterity, tremor | Large targets with gaps, no drag or long press as the only way, no precise taps on moving things, voice | Voice search; remappable keys | 48 px targets, alternatives to long press and drag, opening a vehicle from a list |
| Colour-blind people | Never colour alone; line names on lines; patterns | Text beside every status | Line names along the drawn lines, a checked palette for the map |
| Limited German | Their language, simple words, icons with labels | 53 languages, spoken directions in 7 | Plain language in each, more voices |
| Assistance animals | Dog-friendly or not, green space and water nearby, relief areas | Drinking fountains and parks as blips | `dog=*` on the card |

What the operators and the city publish (fetched 7 December 2026, links under "Sources"):

- **Wiener Linien, real time**: `trafficInfoList` has the category `aufzugsinfo` with the lift's id, station,
  place, from and until, lines and stops (I use it), and `fahrtreppeninfo` for escalators (I do not). Departures
  carry `barrierFree` per vehicle (I show it as "Niederflur"). Their site says: only low-floor buses, two of three
  trams low-floor, every U-Bahn station step-free and with tactile guidance, and POPTIS, spoken route descriptions
  inside U-Bahn stations for blind riders. Their own barrier-free site closes on 31 December 2026 in favour of
  WienMobil.
- **City of Vienna, open geodata (WFS)**, none of it used yet: 307 Wiener Linien lifts as points (`AUFZUGOGD`),
  39,089 lowered kerbs with their height class (`SISGEHSTEIGABSOGD`), 1,119 traffic lights with sound
  (`AKUSTISCHEAMPELOGD`), the tactile guidance on streets as 25,774 polygons (`BLINDENLEITSYSOGD`), pavement widths
  (`GSTGBREITEOGD`), 191 toilets with a cabin for disabled people and Euro-Key (`WCANLAGEOGD`), 3,887 disabled
  parking spaces (`BEHINDERTENPARKPLATZOGD`). Whether a lift's id there matches the id in an outage is not settled
  ("AD A02" against "AE 02" in the samples).
- **ÖBB**: the GTFS timetable I already load has no `wheelchair_boarding` and no `wheelchair_accessible`, but it has
  `pathways.txt` with 1,169 lifts, 2,395 stairs and 373 escalators inside stations. Station pages list lifts and a
  barrier-free class from 1 (independent use) to 3 (not recommended). I found no open lift status. The mobility
  service wants 12 hours' notice within Austria, 3 hours between the main stations, 24 hours across borders.
- **OpenStreetMap** tags worth reading, with how many objects carry them in Austria: `wheelchair` (82,295),
  `toilets:wheelchair` (3,723), `tactile_paving` (95,090), `kerb` (23,655), `incline` (51,041), `ramp` (10,965),
  `ramp:wheelchair` (698), `ramp:stroller` (750), `handrail` (14,683), `step_count` (11,123), `smoothness`
  (118,324), `surface` (1,072,280), `lit` (304,897), `bench` (40,084), `highway=elevator` (2,788),
  `traffic_signals:sound` (8,739), `traffic_signals:vibration` (7,957), `automatic_door` (261),
  `wheelchair:description` (1,208), `changing_table` (1,668). Of these the build keeps only `wheelchair` (and kerbs
  at traffic signals, to draw them). `wheelchair=yes` means stepless, `limited` a step up to 7 cm or partial access,
  `no` a higher step.
- **Thresholds from the literature**: slope along the way up to 3 % (to 6 % with places to rest), cross slope 2 %,
  kerbs and thresholds at most 3 cm, ramps at most 6 %, 90 cm clear width at least, a firm surface (OpenStreetMap's
  wheelchair routing page after DIN 18024-1). openrouteservice's wheelchair profile takes exactly these as options
  (surface, smoothness, kerb 3 / 6 / 10 cm, incline 3 / 6 / 10 / 15 %, width); Valhalla's does not.
- **Standards**: WCAG 2.2 AA is the bar I measure against. EN 301 549 is at V4.1.1 (September 2026), whose clause 9
  equals WCAG 2.2 AA; beyond WCAG it asks web content to respect the platform's settings (11.7) and to document its
  accessibility (12.1). The European Accessibility Act and Austria's BaFG exclude online maps when the essential
  information for navigation is given in an accessible digital form, and exempt microenterprises that provide
  services. I read that as: not a legal duty here, and the condition they name (the essentials in an accessible
  form) is the right goal anyway. Not legal advice.
- **For blind map users there is no standard** (W3C's research wiki says so). W3C asks for a short and a long text
  alternative for a map; its cognitive guidance ("Making Content Usable") asks for clear words, one thing at a time,
  no reliance on memory, and personalisation. The Netzwerk Leichte Sprache rules ask for short sentences with one
  statement each and for testing by people from the group.

## 3. Plan

Value is how many people it unblocks and how badly they are blocked today. Effort: S under a day, M a few days, L a
week or more.

### Done on this branch (quick wins)

See "Quick wins" at the end of this page for what was changed and the numbers before and after.

### Next, in this order

| # | What | For whom | Value | Effort |
| --- | --- | --- | --- | --- |
| 1 | **"In der Nähe": a list of what is around** (built, see "In der Nähe, as built" below): name, kind, distance with the compass direction, open or closed, step-free or not, next departures at the nearest stops, free chargers; filters by kind; each row opens the card. Reached from the HUD, the key I and a skip link. This is the map's text alternative. | Blind, low vision, keyboard, tremor, cognitive | Very high | M |
| 2 | **Announce what changes**: one polite live region for the district and street when they change (throttled), results of a search, a route's summary when it arrives, lift outages and disruptions on a trip; an assertive one only for "off the route" and "GPS weak". Turn banner: announce the instruction once, not every distance. Test with VoiceOver and TalkBack. | Blind | High | S to M |
| 3 | **Access facts on the place card**: wheelchair yes / limited / no (done on this branch), then toilets, entrance steps, automatic door from new tags; the "Stimmt etwas nicht?" report gets "Angabe zur Barrierefreiheit" as a reason. | Wheelchair, rollator, prams | High | S for the first line, M with new tags |
| 4 | **Filters**: "nur rollstuhlgerecht" for any kind, accessible toilets as their own kind, in the link like every filter. | Wheelchair, rollator | High | S |
| 5 | **A profile "Barrierefreiheit" in the settings**, first group, one master switch and its parts: calm look (no flashing, sirens, camera flights, auto-zoom; fewer moving things), large buttons (48 px), strong contrast (solid panels, ink on pink), plain language, ways without steps, text size up to 200 %, feel the turns. Opens by itself when the system reports reduced motion or more contrast. | Everyone above | High | M |
| 6 | **Keyboard and switch access to map objects**: Tab into the map steps through the blips and vehicles in view (nearest first), Enter opens the card, the menu key or Shift+F10 opens "Start hier / Ziel hier"; a visible menu button replaces the long press. | Keyboard, tremor, switch users | High | M |
| 7 | **Action colour**: ink on pink for every primary button (5.65 to 1) or a darker pink with white. A brand decision; the options are on the Bogen page. | Low vision | Medium | S |
| 8 | **A step-free route that keeps its word** (finding Q): check the returned route for steps and say so plainly when there are some ("1 Stiege, 9 Stufen, bei ..."), raise the step penalty, and try openrouteservice's wheelchair profile, which takes kerb height, incline, surface, smoothness and width. Then the gentler profiles on top: "few steps" for rollators and prams, walking pace (Valhalla `walking_speed`), "avoid cobbles". | Wheelchair, rollator, stamina, prams | Very high | S for the check, L for the profiles |
| 9 | **Rest stops and toilets along a route**: benches, toilets and drinking water within 30 m of the line, listed as optional stops, like chargers on a car route. | Stamina, older people, chronic illness | High | M |
| 10 | **Lift state as a layer and in routing**: every lift as a blip with "in Betrieb / außer Betrieb" (the city's 307 lift points, the real-time outages, escalator outages too; ÖBB's lifts from the GTFS pathways without a state); a step-free trip that depends on a broken lift is flagged before you leave, with the other exit if there is one. | Wheelchair, prams | High | M |
| 11 | **Vibration for turns** (Android browsers, the apps): two short for left, one long for right, three for arrival; off by default. iOS Safari has no vibration; the iOS app can do it natively. | Deaf, blind, loud streets | Medium | S |
| 12 | **Text to 200 %**, including the map's labels, the vehicle displays and the street sign; panels reflow instead of zoom. | Low vision | Medium | M |
| 13 | **Plain language** ("Einfache Sprache") as its own text set for German first, then English: every label, note and spoken instruction; visible labels under the camera icons. | Cognitive, limited German | Medium | M |
| 14 | **For blind pedestrians and riders**: crossings with sound (the city's 1,119 signals, `traffic_signals:sound`), tactile guidance and lowered kerbs along a route (the city's layers), Valhalla's `type: "blind"` instructions (crossed streets, stairs, gates, bollards, signals); at the stop which platform and direction. In-station guidance is not open data; POPTIS has it as speech. | Blind | Medium | L (data) |
| 15 | **Colour-blind check of the map**: line names along the lines, the palette checked for the three common types, the route line with a dark casing everywhere (it has one). | Colour-blind | Medium | S to M |
| 16 | **Captions for the radio lines**, in the wanted level's banner. | Deaf | Low | S |
| 17 | **404**: no automatic redirect, or one that stops on any key, tap or focus. | Cognitive, screen reader | Low | S |
| 18 | **iOS app**: pass VoiceOver, Reduce Motion, Bold Text, Increase Contrast and Dynamic Type's size to the page so the profile switches itself on; native haptics for turns; VoiceOver rotor entry for "In der Nähe". | iOS users | Medium | M |
| 19 | **Structure**: `main`, an `h1`, the vehicle's stops as a list, a skip link past the legend. | Screen reader | Medium | S |
| 20 | **An accessibility statement** on the site, with what works, what does not, and how to tell me. | Everyone | Medium | S |

### What I will not promise

- OpenStreetMap's access data is uneven. Where a tag is missing the page will say "keine Angabe" and never count it
  as step-free.
- I cannot test with every assistive technology. Before I call anything "works with VoiceOver", someone who uses it
  daily should try it.

## In der Nähe, as built

`site/near.mjs` and `site/near.css`, loaded on first use; Bogen "tiny vienna", page "Barrierefreiheit", the artboards
"In der Nähe" (phone, desktop, specification). What changed from the draft:

- **Compass, not the clock.** "120 m nordöstlich" instead of "auf 2 Uhr": the clock needs to know which way the phone
  faces, the compass does not. Eight directions, each a whole phrase per language, so a language puts the distance
  where it belongs. The arrow in each row points to the place on the screen and turns with the map; it has a shaft,
  since the player's notched arrow, turned, read as pointing elsewhere.
- **No benches.** The build has no bench kind (OpenStreetMap's `amenity=bench` is not kept); the groups are stops,
  sights, food, toilets, pharmacies, chargers and "Mehr" (every other kind but the diet kinds, which repeat places).
  Entrance steps, Eurokey and lift states are not in the data either; a row says what the `wheelchair` tag says.
- **Where it looks.** Around your position when the map's middle is within 400 m of it, else around the middle; 1.5
  km for all kinds (three of each), 3 km for one kind (up to 25), further in a far view (up to 25 km). Outside
  Austria there is no place list: it says so ("Die Liste kennt bisher nur Orte in Österreich.").
- **Quiet updates.** 1.5 s after a move ends, never while following, riding, flying along or navigating. When the rows
  are made anew the focus stays on the same place's row (or the panel). One polite status line (not the list itself) says what is nearest, at
  most every 10 s and only when that changed. Departures: only the two nearest stations, through the page's own
  memory of answers (45 s) and its day's limit, asked again once a minute for three minutes and then dropped, as a
  station's card does. Chargers: E-Control's status with their source beside it, asked
  again three times when the relay had not read the station yet.
- **Line badges** whose colour is too light for white letters (U3's orange, 2.8 to 1) get dark letters in the list.
- **Under the card and the planner.** On a computer the panel lies under a card and the route planner; on a phone
  it steps aside while either is open and comes back when they close.
- **Focus.** A row opens the card and the focus goes to it; Esc closes the card and the focus is on the row again;
  Esc again closes the list and the focus is on its button. On a phone the buttons the half sheet would cover are
  hidden while it is open (axe's target-size).

Checked on 7 December 2026 at 390 x 844 (touch) and 1440 x 900, against the local server: axe-core 4.10.3 with the
list open, no violation on either (after two fixes: the U3 badge's contrast and the settings button half under the
sheet); Playwright's ARIA snapshot (a region "In der Nähe", a group "Arten" of toggle buttons, one list per kind,
each row a button named "Stephansplatz, U-Bahn, 170 m nördlich, U1, U3, rollstuhlgerecht, U1 Leopoldau in 1 min,
..."); the keyboard path (Tab: the skip link first; I opens; Tab to a row, Enter, Esc, Esc); one status change after
a pan; English and Arabic; widths 320 to 1600 without overflow; the world page, Austria's page and Graz; the finger
on a phone (half to full, back, a flick closes it); the planner and a card over it at 390, 768, 1100 and 1360;
"around you" with a position near the middle; chargers against the made-up E-Control of `scripts/fake_econtrol.mjs`
only; a far view (zoom 11.5): picking a kind takes 13 ms. Not tested:
VoiceOver and TalkBack on a device.

## Designs

Bogen file "tiny vienna", page "Barrierefreiheit": the specification of the visible quick wins (focus ring, small
targets, legend), and three drafts not built yet: the settings group "Barrierefreiheit", the place card with access
facts and the list "In der Nähe", and a route without steps with rest stops and a lift outage.

## Sources

- WCAG 2.2: https://www.w3.org/TR/WCAG22/ (2.3.1 and its flash definitions, 2.5.8, 2.5.5, 2.4.11, 2.5.7, 2.1.4,
  1.4.3, 1.4.4, 1.4.10, 1.4.11, 2.2.1, 2.2.2, 3.1.1, 3.1.2)
- EN 301 549: https://www.etsi.org/deliver/etsi_en/301500_301599/301549/ (V3.2.1 and V4.1.1)
- European Accessibility Act, Directive (EU) 2019/882, Articles 2(4)(c), 3(23), 4(5):
  http://publications.europa.eu/resource/celex/32019L0882 ; Austria's BaFG, BGBl. I Nr. 76/2023:
  https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20012316
- Wiener Linien: https://www.wienerlinien.at/barrierefreiheit ,
  https://www.wienerlinien.at/ogd_realtime/doku/ogd/wienerlinien-echtzeitdaten-dokumentation.pdf ,
  https://www.wienerlinien.at/ogd_realtime/trafficInfoList , https://www.wl-barrierefrei.at/
- City of Vienna WFS: https://data.wien.gv.at/daten/geo?service=WFS&request=GetCapabilities&version=1.1.0
- ÖBB: https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~ , https://bahnhof.oebb.at/de/wien/wien-hauptbahnhof ,
  https://www.oebb.at/de/reiseplanung-services/barrierefrei-reisen/mobilitaetsservice
- OpenStreetMap: https://wiki.openstreetmap.org/wiki/Key:wheelchair (and the other keys' pages),
  https://wiki.openstreetmap.org/wiki/Wheelchair_routing , counts from https://taginfo.geofabrik.de/europe:austria
- Valhalla: https://valhalla.github.io/valhalla/api/route/api-reference/ and `src/sif/pedestriancost.cc` on master;
  openrouteservice: https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/routing-options
- W3C: https://www.w3.org/WAI/RD/wiki/Accessible_Maps , https://www.w3.org/WAI/tutorials/images/complex/ ,
  https://www.w3.org/TR/coga-usable/
- Netzwerk Leichte Sprache, rules:
  https://www.netzwerk-leichte-sprache.de/fileadmin/content/documents/regeln/Regelwerk_NLS_web.pdf
- Vibration on the web: https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate (limited availability)

Not verified: POPTIS's own site (certificate error), ÖBB's station register and NeTEx data, whether the FOSSGIS
Valhalla server runs the code I read.

## Evidence

The audit's scripts and raw results are not in the repository (they are large and tied to one machine). To repeat
it: axe-core 4.10.3, Playwright's `ariaSnapshot()`, and the three measurements described under "How I checked".

## Quick wins

Small fixes made on the branch of this plan, one commit each, measured before and after with the same scripts as
the audit, at 390 x 844 and 1440 x 900. Anything visible was drawn first on the Bogen page.

| Change | Finding | Before | After |
| --- | --- | --- | --- |
| The search and planner fields are comboboxes, their result list a proper listbox; the number of results or "Nichts gefunden." is announced | C | axe on the open search: 4 rules, 8 nodes; no `aria-expanded`, no active row, nothing announced | axe: none of them; `aria-expanded` true while open, `aria-activedescendant` follows the arrow keys, "Treffer: 3" in a status region |
| Focus follows what opens | D | focus on `body` after picking a result, after opening and after closing the settings | on the card (named after the place), on the settings, back on the settings button |
| Focus ring: pink on a dark rim; rings on departure rows and on the search and planner fields | E | ring against the map beside it 1.08 to 1 (desktop), 2.37 to 1 (phone); no ring on departure rows and fields | ring to rim 5.76 to 1, rim to map 4.77 to 1 and 13.65 to 1; 2 px rings where there were none |
| Small targets reach 24 px | G | footer links 22 px; a country's chip and buttons 21 to 22 px; country names 17 to 22 px | 24 px and more, the GitHub mark that came in from main included (28 x 24); under 24 px on the map screens: none (from 3 and 2). A country's name keeps its box (the map's labels make room by it) and takes the tap 4 px above and below it: 25 to 30 px |
| Legend: kinds that are off stay readable | F | name 3.26 to 1, count 2.37 to 1 | 5.6 to 1 and 5.08 to 1 or more (Miniatur: 6.02 and 5.28) |
| The place card says whether a wheelchair gets in | plan item 3 | the `wheelchair` tag in the data, not shown | a line in words: accessible, partly accessible, not accessible; nothing without a tag |

Not changed, on purpose:

- **The police lights.** Measured under the limit (2.2 flashes a second per side), still under reduced motion.
  Slowing them changes how the wanted level feels; that belongs to the "calm look" switch of the profile.
- **The action pink.** White on it is 3.32 to 1 everywhere. Dark ink on pink or a darker pink is a brand decision.
- **The camera buttons' size** (40 px): above WCAG's 24, below the platforms' 44 to 48. Part of the profile.
- **The 404 page's redirect** and the map's label naming only the mouse: both need new wording in 53 languages.
- The links to a place's website and phone are 21 px high in rows 29 px apart, which WCAG's spacing exception
  allows; larger with the profile.
- On a phone the open route planner covers part of the north button (axe: `target-size`, 40 x 17.6 px left free).
  It was so before; the button belongs above the sheet or hidden under it.
- The street sign's and district name's contrast (see F): their look is the map's signature; a darker plate behind
  them belongs to "strong contrast" in the profile.

New strings ("Treffer: {n}" and the three wheelchair lines) are German and English. The other 51 languages show the
English until they are translated, as other recent strings do.

For the changelog on the day this ships, under **Everywhere**:

- A place's card says whether you get in with a wheelchair: accessible, partly accessible or not accessible, where
  OpenStreetMap records it.
- For screen readers and the keyboard: the search announces how many results it found and which one the arrow keys
  are on, the focus moves to the card or the settings that open and back again, and the focus ring is visible on
  any map (pink on a dark rim), also on a station's departures and in the search field.
- Easier to hit and to read: the links under the map and the buttons on a country's map are 24 px high, and kinds
  switched off in the legend are no longer too pale to read.
