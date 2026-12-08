# Vienna public transport vehicles (state late 2026)

Reference for the procedural vehicle models in `site/vehicles.mjs`: the real dimensions, door layouts, fronts, roofs
and liveries of the vehicles Wiener Linien and the Badner Bahn run in 2026, and which line gets which model. Facts
from a source are cited as [n]. "Drawing" means read off a manufacturer or model-kit drawing in that source (rough,
positions about +-0.5 m). "Photo" means seen in a photo or model photo in that source. "Unverified" means from
memory, check against photos before relying on it.

## Vehicles

| Type | Lines (2026) | Length per unit, cars or modules | Doors per side (where) | Window band | Front | Roof | Livery |
|---|---|---|---|---|---|---|---|
| U-Bahn X (Siemens Inspiro, from 2023) | U2, U3 [2]; U1, U4 planned, no date [2]; U5 not open | 6 cars T-M-M-M-M-T, 111.25 m over couplers [1][2]; end car 19.125 m, middle car 18.25 m; bogie centres 3.125 m from the car end, 12.0 m (M) / 12.2 m (T) apart [1]; width 2.85 m [1]; height 3.626 m [2] (drawing [1] also shows 3.545 m, reference not stated); floor 1.0 m [1] | 3 double sliding doors per car, both sides [1]; centres about 3.4 m from each car end (over the bogies) and at mid-car; end car also a narrow cab door (drawing [1][8]) | Separate rounded-rectangle windows, 2 between doors, 1 beyond each outer door, black frames (drawing [8]) | Black front and rear; near full-width windscreen, orange LED destination display at its top; full-width light bar under the windscreen, white ahead, red at the rear [2][8]; white car number below (photo [1]) | Light grey, one AC unit at each end of every car (drawing [8]); third rail, no pantograph [1] | Silver-grey aluminium, one thin red line along the side at light-bar height, doors body colour with black outline (photo and drawing [1][8]) |
| U-Bahn V (2000-2017, 62 trains) | U1, U2, U3, U4 [3] | 6 cars v-V-V-V-V-v, 111.22 m, width 2.85 m [3]; height about 3.6 m (unverified) | 3 double doors per car, 18 per side per train [6]; layout as X (drawing [7]) | Separate dark windows (drawing [7]) | Porsche Design exterior [3]; dark-tinted windscreen (unverified) | Light grey, AC units (unverified) | Same paint as T/T1 [3]: silver-grey with one thin red line (drawing [7]) |
| U-Bahn U11 / U2 "Silberpfeil" | U11: U1, U4, rarely U3; U2: U3 [4] | Married pairs 36.8 m, width 2.8 m [30]; 3 pairs per train | 6 doors per pair [6], so 3 per car | Separate windows | unverified | Third rail | Silver-grey; U2 repainted all grey [4] |
| U6 T / T1 (Bombardier, T 1992-2000, T1 2008-2014) | U6 only [5] | 3-section low-floor unit, T 27.3 m, T1 26.8 m (conflict in [5]); width 2.65 m; height 3.4 m (T) / 3.65 m (T1) [5]; 4 units per train [5], so about 108 m | 1 double door per section, 3 per unit [5][6], both sides; end sections: door nearer the articulation, middle section: centred (drawing [9]) | Graphite band with separate windows (drawing [9]) | Grey front, large windscreen, LED destination display at top, red band across the lower front, headlights in a black band (drawing [9]); one full cab per unit, coupled cab-out [5] | Pantograph on the middle section, equipment boxes on the end sections (drawing [9]) | Light grey (T originally white) [5]; red doors, red line under the windows (drawing [9]) |
| Tram Flexity Wien, type D (from 2018) | see line assignment | 5 modules, 33.8 m [10] (34 m [13]); width 2.38 m [10] (2.40 m [13]); height 3.40 m [10]; single-ended [10]; bogies under modules 1, 3, 5, modules 2 and 4 suspended (drawing [13]) | 6 double doors [10], right side only: 1 behind the cab, 2 in module 2, none in module 3, 2 in module 4, 1 at the rear end (drawing [13]) | Graphite-black over the full window height, thin white line between red and black (drawing and photo [13]) | Flatter, narrower nose than ULF [15]; black mask, large raked windscreen with destination display, red lower front, slim LED headlights in the lower corners (photo [13]) | White roof edge; boxes and round AC units; pantograph on the front module (drawing and photo [13]) | Red, graphite-black and white [15] |
| Tram ULF A / A1 (1997-2015) | see line assignment | 5 car-body modules, 24.21 m; width 2.40 m; height 3.615 m [11]; wheels and vertical motors in 4 portals between the modules [11]; a portal every 5.63 m, the noses 3.66 m from the outer portals' middles (3660 + 3 x 5630 + 3660 = 24,210 mm), the portals about 1.1 m long (scaled from that drawing, +-5 cm, not dimensioned there) [34]; in the model the portal a shell 1.3 m long over the modules' ends, which meet under it 0.66 m apart: the end modules 3.33 m and the middle ones 4.97 m | 1 double door per module, 5 [11]; right side only (unverified) | Dark windows, graphite surround (model photo [14]) | Black rounded front, large windscreen, light grey cap (model photo [14]); Porsche Design [11] | Most auxiliaries on the roof [11]: light grey boxes; single-arm pantograph behind the cab (model photo [14]) | Red, grey-black and white like Flexity [15]; model photo [14]: graphite sides, red band low on the body, light grey portals and roof |
| Tram ULF B / B1 | see line assignment | 7 modules, 35.47 m, 6 portals [11]; 3660 + 5 x 5630 + 3660 = 35,470 mm [34]; rest as A | 7 double doors [11] | as A | as A | as A | as A |
| Tram E2 + c5 (1978-1990) | up to 34 sets, Nov 2025: 6, 11, 25, 26, 27, 30, 71 [33] | High-floor six-axle articulated E2, single-ended [33], plus trailer c5; lengths unverified (about 19.5 m + 14.5 m) | unverified | unverified | unverified | unverified | Red with white band, grey roof (unverified) |
| Badner Bahn TW 400 (2000-2010) | WLB [18] | 26.942 m, width 2.50 m, height 3.40 m [16]; based on U6 type T [16] | 2 double doors per side (T has 3) [16]; cabs at both ends [16] | unverified | unverified | Pantograph [16] | unverified |
| Badner Bahn TW 500 (Flexity 2, 2021-2025, 34 units) | WLB [17] | 27.82 m, width 2.5 m [17] (2.55 m [32]); Bo'2'Bo', 3 bogies [20]; normally 2 units coupled [18] | unconfirmed | unverified | Large windscreen [19]; hinged coupler cover [17] | Pantograph [17] | "Bold blue tones" [19]; layout unverified |
| Bus Citaro solo / eCitaro | most lines, see below [22] | 12 m [23]; width 2.55 m (unverified); 96 diesel, 60 eCitaro [21] | 3 doors (unverified) | Black glazing | Citaro front, destination display above the windscreen | AC unit; eCitaro: batteries and rails for the 300 kW pantograph chargers at Oberlaa [24] | Red, light grey roof (unverified) |
| Bus Citaro G (articulated) | see below [22] | 18 m [23]; 230 in fleet [21] | 4 doors [31] (search summary, page not read) | as solo | as solo | AC unit | as solo |
| Bus CapaCity (XL articulated) | 11A, 26A, 48A [22] | 19.7 m [23]; 62 in fleet [21] | 4 doors (unverified) | as solo | as solo | AC unit | as solo |
| Bus Rampini Hydron (H2 range extender) | 2A, 3A since Sep 2025 [25] | 8 m, width 2.2 m, height 3.25 m [25]; 10 buses [21] | unconfirmed | unverified | unverified | 3 hydrogen tanks on the roof [25] | unverified |

Conflicts in the sources: X length 111.25 m [1][2] vs 111.22 m (Railway Gazette); X order 34 + 10 trains [1] vs
34 + 11 / 45 [2]; T length 27.3 vs 26.8 m [5]; Flexity 33.8 m / 2.38 m [10] vs 34 m / 2.40 m [13]; E2 retirement
"by 2030" vs "date not known" [12]; 34A run with MAN Lion's City G or Citaro G [21][22]; Silberpfeil and E2 status
rest on undated Wikipedia text, not a late-2026 source.

## Line assignment

Where a line runs several types, each trip gets one by a share, chosen from the trip's own key (the number in a shared
link), so the same trip always shows the same vehicle. The shares are estimates from the fleet sizes and the line
tables, not counts: public sources list which types run on a line, not how often.

- U-Bahn [2][3][4][5]: U1 and U4 V 80 %, Silberpfeil U11 20 %; U2 X 60 %, V 40 % (X since April 2024 [2]); U3 X 65 %,
  V 20 %, U11 15 % (X since June 2023 [2]); U6 four T1 units (T and T1 are both light grey since the T's overhaul [5]
  and are drawn alike).
- Trams carry mixed fleets [12]. Flexity where it has run for about a year or more [10]: 1, 18, 43, 46, 49, 52, 60,
  D; with E2 + c5 still on 6, 11 and 71 [33]: Flexity 80 %, E2 + c5 20 %.
- ULF B/B1: 12, 31; 2 and O ULF B 75 %, Flexity 25 % (Flexity there since autumn 2026 [10]); 25, 26, 27, 30 ULF B
  70 %, E2 + c5 30 % [12][33].
- ULF A/A1: 5, 9, 10, 37, 38, 40, 41, 42, 44, 62 [12].
- Badner Bahn (WLB): two coupled TW 500 75 %, two coupled TW 400 25 % [16][17][18].
- Articulated Citaro G: 7A, 10A, 13A, 14A, 15A, 24A, 29A, 29B, 31A, 32A, 35A, 40A, 62A, 63A, 66A, 69A, 74A;
  contractor articulated: 34A, 68A, 68B, 73A, 92A, 92B [21][22]; CapaCity (11A, 26A, 48A [22]) drawn as the Citaro G.
- eCitaro: 9A, 17A, 57A, 61A, 61B, 64A, 64B, 70A, 71A, 71B, 73B [21][22]. Rampini Hydron: 2A, 3A [22][25].
- All other bus lines (12 m Citaro, also the MAN Lion's City hybrids of 20A, 33A, 56A, 58A [21][22] and the night
  buses): the 12 m Citaro. 39A lost its hydrogen buses after a roof fire in June 2026 [27].

## In the models

Simplified on purpose (site/vehicles.mjs, TYPES): the T is drawn as the T1 and the U2 Silberpfeil as the U11 (both
look alike since their repaints); the CapaCity as the Citaro G, the MAN Lion's City and Citaro K as the 12 m Citaro,
the minibuses of the B lines as 12 m Citaros. Drawn after photos and model sheets rather than a written source: the
bus livery and door counts, the TW 500's and TW 400's doors and colours, the E2's livery, the V and Silberpfeil
fronts. The colours below are eyeballed.

## Articulation (December 2026)

How the articulated vehicles are carried, and so how they bend (site/vehicles.mjs, `articulate`; each part's `run`
and `sup`, its supports in metres from its back):

| Type | What carries each part | In the model |
|---|---|---|
| ULF A / B | Modules hung on portals between them; each portal carries one pair of independent wheels and is steered radially; the bow and stern portals are pivoted, the end modules are carried at their portal only ("Je ein Modul ist an einem Portal aufgehängt, das nächste an diesem aufgesattelt", de.wikipedia "Ultra Low Floor") | Portals on the track along the course's way at their middles (radial: half the bend on a steady curve), each module hung on a pivot at the end of the portal's shell at each of its ends (`placePortals`); end modules turned from their portal as far as their neighbour on the other side is; the modules' ends under the shells (below) |
| Flexity Wien (D) | Five modules, bogies under 1, 3 and 5, 2 and 4 hung between them (drawing [13]); the bogies turn at most 2.5 degrees against their bodies (de.wikipedia "Straßenbahn Wien Type D (2017)"), so a bogie module points along the track at its bogie | 1, 3, 5 `one` (bogie at 3.2, 2.35 and 4.1 m from the module's back: estimated), 2 and 4 `hung` between the joints of their neighbours |
| E2 + c5 | Six-axle articulated car after the Duewag type: front bogie, a shared (Jakobs) bogie under the joint, rear bogie (de.wikipedia "Straßenbahn Wien Type E"); the c5 a trailer on two bogies, coupled | A on its front bogie and the joint, B on the joint and its rear bogie; the c5 on its own two bogies, found from the coupler |
| TW 500 (Flexity 2) | Bo'2'Bo', bogies under modules 1, 3, 5 [20] | As the Flexity Wien; two units coupled |
| TW 400, U6 T1 | Unverified (three sections; the T1 has bogies under its middle section in the model) | Simplified: each end section on its outer bogie and the joint, the middle section on both joints |
| Citaro G | Front (steered) and middle axle under the front section, the rear section on one driven axle pushing at the turntable behind the middle axle | Front section on its two axles; rear section pulled at the turntable as a trailer (its axle rolls towards it), the joint stopping at 50 degrees |
| U-Bahn V, X, U11 | Cars on two bogies each (bogie centres 3.125 m from the car ends [1]), coupled | Each car on its two bogies, the next one found from the coupler behind |
| Trains (site/trains.mjs) | Cars on two bogies, or on shared bogies | As before: each car on two axles of its own by distance along its track (wide curves; their shared-bogie cars are drawn with the bogies at their ends, which a chain from the joints would swing out of line); only their gangways now bend |

Supports are put on the course by straight distance (chord) from the front, so neighbours always meet in their joint's
middle and a rigid part never stretches in a bend. A city's vehicles drive on a smoothed course (rail: averaged over
1.5 m, buses 2.5 m as before); where the drawn course turns tighter than the vehicle can (a track under 14 m, a bus
course under 6 m, measured over 4 m: corners cut short in the timetable's shapes), it is eased until it does not. Of
Wien's 1,873 km of tram courses 0.04 % move more than 25 cm, at seven corners more than a metre (line 10 at 16.2984,
48.1864 3.9 m; line 9 at 16.3275, 48.2188 and 16.3316, 48.2261 2.1 m; lines 11, 18, 12, 62 1.1 to 1.4 m); of the bus
courses 0.7 % more than 25 cm (most of it the smoothing as before). A course turning back on itself (a stub or a
hairpin at a terminus, as line 18's at 16.3390, 48.1964) is left as it is: a vehicle on it folds as before.

The joints: 0.5 m between the Flexity's, the E2's and the Badner Bahn's modules (the modules shortened to keep their
lengths), the ends there rounded in plan so that two modules clear each other up to the bend they must take (36 to 38
degrees on a 14 m course), the bellows 1.48 m wide inside them (the Flexity's gangway opening is 1.44 m); the ULF's
ends under its portals' shells (see below); the articulated bus 0.8 m with its ends rounded for 50 degrees. Every joint's bellows
is drawn bent (CAR_VS): stretched on the outside of the bend, folded on the inside. Between coupled cars (the
U-Bahn's gangways) the two ends do not meet in one point, as a coupler has a pivot at each car: the gangway is bent
about the gap's middle and stands up to 0.36 m out of line with the car behind on the U-Bahn's tightest drawn curve
(about 43 m; not fixed: the instance has no room for the offset). Bodies lean a little out of a bend
(at most 1.7 degrees, by speed and curvature). Wheels: the Flexity's and the TW 500's bogies show under their skirts
close up, the E2's shared bogie sits under its joint (drawn with B: its wheels and a short frame only, which stay
under A's rounded end in a bend).

Checked by `node scripts/test_articulation.mjs [old vehicles.mjs]`: every type through the tightest curves of its own
lines (and drawn arcs of 18 and 15 m, a bus's of 10 and 8 m, six train types on arcs of 150 and 300 m), every 10 cm:
no two parts' outlines (from their built shapes) overlap, neighbours meet in their joint, no bellows folds inside out,
no part turns more than 1.5 degrees per 5 cm, nothing NaN past the courses' ends; and every metre of every tram and
bus course against the drawn one. Before (December 2026, the old placement on the old shapes): the Flexity's modules
overlapped in 12,190 of 23,623 frames (up to 0.61 m deep) and its joints came up to 0.75 m apart, the E2's 4,745 of
15,767 (0.43 m), the TW 500's and TW 400's about 6,300 each, the Citaro G's 4,059 of 17,311 (1.18 m, its joint bent to
99 degrees), the ULF's joints up to 0.59 m apart; after: none (the Citaro G's joint stops at 50).
`scripts/articulation_shots.mjs` draws frame strips of the same curves (scripts/articulation.html).

The ULF's portals (2026-12-08). The first pass made the portal a 0.36 m frame with 0.27 m of dark bellows each side,
which looked nothing like the real one: its portals are wide light grey blocks the full height, and from outside the
body line runs on through them with only a narrow dark seam. Siemens' data sheet [34] dimensions the side views of
both types: a portal every 5.63 m and the noses 3.66 m from the outer portals' middles (24.21 and 35.47 m, the total
the table rounds to 24.2 and 35.5 m). The portal's own length is not dimensioned; scaled off the drawing (pixel rows
across the portals' tops, 50.8 mm a pixel) it is 21 to 22 pixels, about 1.1 m. A second pass the same day (a flush
1.1 m portal, the modules' ends drawn in to a point in plan to clear its corners) still read as a grey box between
the cars from the map's usual tilted view, with dark V-shaped gaps beside it: a module that turns about the
portal's middle moves sideways at the portal's ends by up to 0.18 m in Wien's tightest curves, which no flush portal
can hide.

The model now: the portal is a shell over the modules' ends, like a collar. 1.30 m long (the real 1.1 plus about 10 cm
over each module), 2.52 m wide (6 cm proud of the modules' sides), its roof 0.06 to 0.1 m over theirs with a larger
rounded edge (0.32 m), light grey from 0.22 m to the roof (a photo of car 15 on line 30: grey down to its rounded
foot, only the dark of its wheels under it), the motor box on its roof; its flat sides 1.3 x 2.8 m (room for a panel
of 1.0 x 2.7 m). Its wheels stand on the track and it is steered along the course's way at its middle (radial: half
the bend on a steady curve, close to it in a curve's transitions). Each module hangs from it on a pivot at the
shell's end (0.65 m from its middle), its end 0.33 m from the portal's middle, under the shell: 5.63 - 0.66 = 4.97 m
between two portals, 3.66 - 0.33 = 3.33 m at the ends, the cab's nose 1.45 m long in plan (was 1.7) so that the first
door fits behind the shell. With the pivot at the shell's end a module's side crosses the end plane 1.2 / cos(turn)
from the middle in any bend (1.240 m at 14.7 degrees, half the 29.4 of Wien's tightest curves on the smoothed
courses), within the shell's 1.26, and its end swings round inside the shell (its corners rounded 12 cm in plan, so
that two modules' ends pass each other there): from outside, straight or in the tightest curve, the body line stays
closed. How the real ULF's modules are hung in plan was not found in a source ("Je ein Modul ist im Portalfahrwerk
aufgehängt, wobei das andere an diesem aufgesattelt ist" [34]); the pivots at the shell's ends are the model's. The
portal is drawn as an instance of its own from its pose in `articulate` (not bent by the shader).

`placePortals`: the first portal where the nose ahead puts it, each next one found on the course so that the module
between reaches from the one pivot to the other (chord length, as the other types' supports), the end modules
mirrored about their portal's way. The test checks the ULF differently from the others: a module's end under a
portal's shell must stay within the shell's sides (each end's last metre as slices of 10 cm, clipped to the shell's
length, so a side sign's step is not bridged), the modules must not overlap each other, and their pivots must lie on
their portal's. Through all the curves: nothing out, at least 1.9 cm to spare, no overlap; it fails with a shell 2 cm
narrower (849 frames out), the pivots 10 cm in from the shell's ends (1,039) or the modules' ends 5 cm further in (19).
The side sign and the roof boxes stand 0.75 to 0.8 m from a module's end, beyond the reach of the shell in a bend.
Not changed: the cab's own model (the driver's eye 1.75 m behind the nose, its back wall 0.8 m behind that), which is
longer than the real cab (about 1.5 m on the drawing [34]) and reaches over the first door; it is drawn only in the
driver's view, where the door is not seen. The modules' livery is as before: the photo shows a dark grey skirt under
the red on the modules (and light grey over their windows), which the model does not draw (red to the foot, graphite
over the windows); open.

## Colours

No published Wiener Linien vehicle paint code was found. Anchors: City of Vienna red #FF0000, RAL 3028 [28] (city
corporate design, not vehicle paint); U-Bahn line colours U1 #E20613, U2 #A762A4, U3 #EF7C00, U4 #029540,
U5 #3F8D95, U6 #9C6830 [29]. Eyeballed from the drawings and photos in [1][8][9][13] (rough, not sampled): tram red
about #C8102E, window band #2B2D30, U-Bahn silver #B8BBBE, U-Bahn side line #E3001B, T1 grey #C9CBCC, ULF portal
and roof grey #B9BDC0. Bus red was not seen in any source: use the tram red.

## Sources

1. Siemens Mobility, X-Wagen data sheet: https://assets.new.siemens.com/siemens/assets/api/uuid:19f120020d743f93956865978d95df7507229375/siemens-mobility-xwagen-datasheet-en.pdf
2. de.wikipedia, U-Bahn Wien X: https://de.wikipedia.org/wiki/U-Bahn_Wien_X
3. de.wikipedia, U-Bahn Wien V: https://de.wikipedia.org/wiki/U-Bahn_Wien_V
4. de.wikipedia, U-Bahn Wien U: https://de.wikipedia.org/wiki/U-Bahn_Wien_U
5. de.wikipedia, U-Bahn Wien T und T1: https://de.wikipedia.org/wiki/U-Bahn_Wien_T_und_T1
6. H. Prillinger, technical specifications: https://homepage.univie.ac.at/horst.prillinger/ubahn/english/technical_specs.html
7. Halling, V-Wagen model sheet: https://www.halling.at/documents/Beipack-Nahverkehr/Beipack---WUV-xxx---Wien-V-Wagen2020.pdf
8. Halling, X-Wagen model sheet: https://halling.at/documents/Beipack-Nahverkehr/Beipack---WUX---X-Wagen-2022.pdf
9. Halling, U6 T1 grey model sheet: https://halling.at/documents/Beipack-Nahverkehr/Beipacktext-U6-T-2019_grau.pdf
10. de.wikipedia, Straßenbahn Wien Type D (2017): https://de.wikipedia.org/wiki/Alstom_Flexity_Wien
11. de.wikipedia, Ultra Low Floor: https://de.wikipedia.org/wiki/Niederstflurfahrzeug
12. de.wikipedia, Straßenbahn Wien (line table, fleet): https://de.wikipedia.org/wiki/Stra%C3%9Fenbahn_Wien
13. Halling, Flexity Wien model sheet: https://halling.at/documents/Beipack-Nahverkehr/Beipack---FLX---Flexity-Wien-2020.pdf
14. Halling, ULF model sheet: https://halling.at/documents/Beipack-Nahverkehr/Beipack---ULF-xxx---2023.pdf
15. Industriemagazin, Flexity design: https://industriemagazin.at/artikel/bombardier-stellt-die-neuen-flexity-strassenbahnen-fuer-wien-vor/
16. de.wikipedia, WLB-Reihe 400: https://de.wikipedia.org/wiki/WLB-Reihe_400
17. de.wikipedia, WLB-Reihe 500: https://de.wikipedia.org/wiki/WLB-Reihe_500
18. de.wikipedia, Lokalbahn Wien-Baden: https://de.wikipedia.org/wiki/Lokalbahn_Wien%E2%80%93Baden
19. Urban Transport Magazine, WLB Flexity design: https://www.urban-transport-magazine.com/en/new-design-of-bombardier-flexity-tram-unveiled-for-wiener-lokalbahn/
20. Railvolution, TW500 in service: https://www.railvolution.net/news/wlb-s-class-tw500-in-passenger-service
21. de.wikipedia, Busverkehr in Wien: https://de.wikipedia.org/wiki/Busverkehr_in_Wien
22. de.wikipedia, Liste der Wiener Autobuslinien: https://de.wikipedia.org/wiki/Liste_der_Wiener_Autobuslinien
23. Daimler Truck, Citaro order 2021: https://www.daimlertruck.com/en/newsroom/pressrelease/wiener-linien-continues-to-rely-on-evobus-austria-and-the-mercedes-benz-citaro-49589463
24. electrive, new e-bus lines 2025: https://www.electrive.net/2025/02/01/wiener-linien-nehmen-zwei-neue-elektrobus-linien-in-betrieb/
25. Sustainable Bus, Rampini Hydron: https://www.sustainable-bus.com/fuel-cell-bus/vienna-rampini-hydrogen-buses-wiener-linien/
26. electrive, H2 buses on 39A: https://www.electrive.net/2025/12/04/erste-h2-busse-wiener-linien-geben-ihr-wasserstoff-debuet/
27. vienna.at, hydrogen buses withdrawn (26 Jun 2026): https://www.vienna.at/brand-bei-wasserstoffbus-wiener-linien-ziehen-alle-fahrzeuge-ab/10280777
28. Stadt Wien, corporate design colours: https://www.wien.gv.at/spezial/cd-manual/grundelemente/farben/
29. de.wikipedia, U-Bahn Wien: https://de.wikipedia.org/wiki/U-Bahn_Wien
30. en.wikipedia, Vienna U-Bahn: https://en.wikipedia.org/wiki/Vienna_U-Bahn
31. vienna.at, history of Vienna buses: https://www.vienna.at/geschichte-der-wiener-oeffis-busse-von-omnibus-bis-mercedes-gelenkbus/4125976
32. en.wikipedia, Badner Bahn: https://en.wikipedia.org/wiki/Badner_Bahn
33. de.wikipedia, Straßenbahn Wien Type E (section E2): https://de.wikipedia.org/wiki/Stra%C3%9Fenbahn_Wien_Type_E
34. Siemens Transportation Systems, data sheet "Straßenbahnsystem - ULF Wien, Österreich, 150 Kurz- / Langzüge" (order of 2004, delivery 2006 to 2014; table: 24,200 / 35,500 mm long, 2,400 mm wide, 3,320 mm over the rail; dimensioned side views of the short and the long train), as hosted by trampicturebook.de: https://trampicturebook.de/tram/download/siemens/Wien+ULF+dt1101.pdf

# Austria's trains (state late 2026)

The trains of the ÖBB timetable, drawn by `site/rail.mjs` (a second set of `site/vehicles.mjs` beside the city's Öffis)
with the models of `site/trains.mjs`. They run by timetable only: no open real-time feed exists for them, and every
train's card says "Nach Fahrplan, nicht live". Sources as [Tn] below; "drawing" is read off a dimensioned maker's
drawing (about +-0.5 m), "photo" off a photo, "unverified" not confirmed by a source.

## The timetable

- "GTFS Fahrplan" of ÖBB-Personenverkehr AG, data.oebb.at [T1], licence CC BY 4.0. Covers ÖBB-Personenverkehr, City
  Air Terminal (CAT) and Montafonerbahn; not WESTbahn, GySEV/Raaberbahn, GKB, StLB, Salzburger Lokalbahn or
  Zillertalbahn (no open timetable of theirs exists; the full national feed of the Mobilitätsverbünde needs a
  registration and has its own licence). The download page asks to accept the portal's terms of use (CC BY 4.0, no
  unlawful, racist, discriminatory or pornographic use, ÖBB trademarks only with permission): accepted by the owner.
- One file per timetable year at a fixed address, `GTFS_Fahrplan_<year>.zip`; the 2026 file runs from 14 Dec 2025
  to 12 Dec 2026, about 175 MB, updated once a year. After its last day the map shows no trains and one quiet note
  ("Heute gibt es keinen Zugfahrplan.") until the next file is built. To build it once it is published (around the
  change of timetable in mid-December): `RAIL_DATA=/mnt/linux-data/tiny-maps/rail python3 -I scripts/fetch_rail.py`
  (tries next year's file, then this year's), then deploy `site/data/rail/`. Build it on or after the new
  timetable's first day: the map shows trains only from the file's first day on.
- `scripts/rail.py` keeps the trains (route type 2; the rail replacement buses left out) and one ordinary week (the
  first from today without an Austrian public holiday inside the feed, else the last before), each trip cut to
  Austria's box plus one stop either side (Nightjets to Hamburg run as far as Passau). Patterns: trips with the same
  line, category, headsign and stations, with the median times, the real dwell at each stop (arrival to departure)
  and every trip's number. The feed's courses (shapes.txt, 666 MB) are routed on one network: kept once as stretches
  between stations, each simplified to 2.5 m (`site/data/rail/net.json`, about 380 KB gzipped, loaded with the first
  trains), the long-distance trains in one file (30 KB), the regional ones per one-degree region (up to 45 KB, Wien).
  Tunnels: within 12 m of an OpenStreetMap railway tunnel. Diesel: a train whose course lies over 60 % on lines
  OpenStreetMap has as `electrified=no`.
- Platforms: the timetable gives each train its platform (a stop of its own per track, Wien Meidling 1 to 8; the
  course runs through it), and patterns are kept apart by platform. A station's platform points less than 3.5 m apart
  across the track and 400 m along it are one track. Where two trains would stand on one track at the same time
  going opposite ways, near enough along it to touch (a long-distance train taken as 210 m, any other as 150 m; a
  platform missing, or two given the same one: about 440 trips a day), the later one (by its time, then its number)
  moves to the station's nearest track that is free then (OpenStreetMap's tracks beside its stop point count, from
  `RAIL_DATA/tracks.json`), or with none free stays on the real track with the fewest trains then; it is drawn on
  that track from 170 m before the stop, easing back over the 250 m beyond. Trains going the same way may share a
  track: the one behind stops short of the one in front (`space` in site/vehicles.mjs). A train turning at its
  terminus shares its track with the trip it becomes. Two trains meeting going opposite ways stay on their courses
  (`passing`).
  Fixed 7 Dec: no build had been given OpenStreetMap's tracks, so a moved train had only the timetable's other stop
  points and, with none free, "a track of its own 5 m beside the outermost", often no track at all (282 trips a week
  in Austria and Germany; now 2,963 of 3,260 stop points have OSM tracks beside them, 1,392 trips moved onto real
  tracks, 169 found none free and stay on a real one). And two trains meeting were each moved 2.25 m to their left
  while they passed, meant for courses that draw a double track as one line between its tracks; measured in Wien
  (12:00 to 12:20, every 15 s) most such moves were of trains on two tracks of their own (an R 81 and a Railjet east
  of Wien Hauptbahnhof, both put on the ballast between, seen on a phone), and of two trains on one course nine in ten
  stood on a real track before the move and 2 m beside it after (in Wien 82 % of the courses lie within 1.5 m of an
  OSM track).
- Coupled trains (`coupled` in scripts/rail.py): the timetable lists each portion of a train that splits or joins on
  its way ("Flügelzug") as a trip of its own with the same times. Two trips on the same day leaving one station from
  the same platform within a minute and reaching the next one so too run together as long as both keep stopping at
  the same stations at the same times (at the first station only the departures need to agree, at the last only the
  arrivals); kept where the platform is the same at every station of the run (or the feed's `block_id` is the same,
  which is empty for 72 % of trips and does not link portions as a rule) and both are long-distance or both regional
  trains. In the 2026 feed's week: 216 pairs, among them REX 63 and REX 64 from Wien Hbf to Neusiedl am See (then
  one to Pamhagen, the other to Eisenstadt; back the other way joined there), RJX 260 and RJX 19960 from Wien to
  Salzburg (then München and Bregenz), the Railjets parting in Kufstein and Innsbruck, the Steiermark's S 8, S 9 and
  R 9 at St. Michael. One train listed twice (all its stops on the map the same, or one number twice, one trip inside
  the other: IR 872 and D 872 from Šentilj) is drawn once with both numbers on its card (45 trips). On the map the
  portion behind runs end to end behind the one in front, by that one's place, 0.6 m apart: from where it has come
  up behind it (joining) or from the start, until the one in front leaves where they part; it stands where it was
  until its own time to leave, then closes up to its own place over a minute. In front: of two joining the one there
  first, of two parting the one that leaves first. The card says "Teil nach Pamhagen und Teil nach Eisenstadt,
  Trennung in Neusiedl am See" (until it has left there) or "Teil aus ... und Teil aus ..., vereint in ...", also
  where they part abroad. A ride stays with the portion it began in.
- Motion: between stations a train speeds up and brakes at 0.5 m/s^2 with an even pace between, timed so it arrives
  when its timetable says, and stands as long as the timetable's dwell.
- Zoom: S-Bahn and regional trains from zoom 10 on the city pages, 12 on the world page and the country pages
  (`/oesterreich` is the world page with Austria as an island). The long-distance trains (the patterns of
  `long.json`: RJ, RJX, ICE, EC, IC, IR, NJ, EN, D) already from 6.5 on the city pages and 4.5 on the world and
  country pages, so they show in the Austria page's first view (about zoom 4.8 on a phone, 6.8 on a desktop);
  smaller badges only, thinned where they would cover each other. Far out they need `net.json` and `long.json` only, no region's file, and the map is redrawn for them
  only as often as one moves a pixel (at 40 m/s), at most every 5 s.
- Loading: never during the page's first load. The trains' code and data (`rail.mjs`, `vehicles.mjs`,
  `trains.mjs`, `net.json`, `long.json`) come after the first touch of the map (drag, zoom, tap) or five seconds
  after its first idle, whichever is first; a shared train's link and the settings switch open them at once.

## Types

| Type | Cars, length over couplers | Width, height, floor | Doors per side | Livery (colour zones) |
|---|---|---|---|---|
| Cityjet 4746 / 4744 (Siemens Desiro ML) [T2][T3] | 3 cars, 75.152 m; end cars about 24.6 m, middle about 26.0 m (drawing) | 2.82 m, 4.257 m, 600 mm | 4746: 2 per car, end car 8.1 and 17.3 m from the nose, middle car 7.3 m from its ends; 4744: 1 + 2 + 1, end car 8.0 m (drawing); double doors about 1.5 m | White, ÖBB red below the black window band, silver-grey doors, black skirt, light grey roof (photo) |
| Cityjet 4748 [T2][T4] | 4 cars, 101.25 m | as 4746 | as 4746 | as 4746 |
| Talent 4024 / 4124, 4023 (Bombardier) [T5] | 4 cars 66.87 m (end cars about 18.69 m, middle 14.75 m, Jakobs bogies); 4023: 3 cars 52.12 m | 2.925 m, height unverified (about 3.9 m), 590 mm | 1 per end car about 6.5 m from its joint, 2 per middle car about 4.5 m from its ends (photo, +-1 m) | Cityjet zones since 2024 [T4] |
| Desiro Classic 5022 (Siemens, diesel) [T6] | 2 cars on a Jakobs bogie, 41.70 m | 2.83 m, height unverified, 575 mm | 1 per car about mid-car (photo) | Cityjet zones |
| Taurus 1016 / 1116 / 1216 [T7] | 19.28 m (1216: 19.58 m), bogies 9.9 m apart | 3.0 m, 4.375 m | cab doors | Railjet's, Nightjet's or traffic red |
| 1144 [T8] | 16.10 m, bogies 8.0 m apart | 2.95 m, 4.505 m | cab doors | Traffic red with a light grey band (details unverified) |
| Railjet (1st generation) [T9] | Taurus + 7 cars: 26.45 m (end), 5 x 26.50 m, cab car 26.85 m; 205.08 m with a 1116; bogies 19.0 m apart | 2.825 m, 4.05 m, 1,250 mm | single-leaf 850 mm near the car ends (places unverified) | Wine red over a black window band, a thin bright red line, dark grey lower body, light grey sill (photo) |
| Railjet new generation (Viaggio Comfort) [T10] | 9 cars in 2026 (end 26.45 m, 7 x 26.50 m, cab car 26.80 m), 258 m with the loco | 2.85 m | not found | as the Railjet |
| Nightjet new generation [T11] | Taurus + 7 cars (2 sleepers, 3 couchettes, low-floor car, seating cab car), 185.75 m without loco | 2.825 / 4.05 m (unverified) | not found | Night blue, red line under the windows, light grey doors |
| Nightjet classic coaches [T11] | about 26.4 m each (unverified) | unverified | unverified | Night blue, red line |
| Double-deck push-pull set ("Wiesel") [T12] | cab car 27.1 m, intermediate cars 26.8 m, bogies 20 m apart | 2.8 m, 4.632 m | about 2, near the ends of the low section (unverified) | 42 of 67 in the Cityjet zones, the rest red and light grey (CRD 2000) |
| CityShuttle single-level coaches [T13] | 26.40 m, bogies 18.30 m apart | height given as 3.70 m (the model keeps 4.02 m, a coach's usual) | about 2 near the ends (unverified) | Traffic red and light grey, white doors |
| Cityjet double-deck 4734 / 4736 (Stadler KISS) [T14] | 4 cars 106.94 m, 6 cars 159.86 m (car split scaled from WESTbahn's drawing, unverified) | 2.8 m, 4.63 m, 440 mm | 2 per car: end car 8.2 and 18.0 m from the nose, middle cars 6.4 m from their ends (WESTbahn drawing) | Cityjet zones |
| IC double-deck (ex WESTbahn KISS) [T15] | 6 cars, 150.0 m (end cars about 25.3 m, middle about 24.8 m, drawing) | 2.8 m, 4.595 m, 570 mm | as above | White with a red line along the lower deck (photo) |
| WESTbahn KISS 3 [T15] | 6 cars, 150.0 m | as above | as above | White, sky blue below, sky blue doors (simplified: the diagonal and the lime band left out). Built, on no trip: no open WESTbahn timetable |
| DB ICE | 7 cars after the ICE T, about 184 m (unverified) | unverified | unverified | White with a red line |

In the models (`site/trains.mjs`): each car is its length over couplers less the 0.6 m gangway gap, so a train is
its real length less the coupler heads at its two ends (within 0.6 m on every type; `scripts/trains_depot.mjs`
draws each over its numbers, see Bogen file "tiny vienna", page "Züge"). Window bands, roof gear and noses are
simplified, one colour per zone. ÖBB red is the shader's fixed red line colour, so the roof keeps its grey.
Not modelled: the Raaberbahn's Desiro ML "Ventus" (not in the ÖBB timetable), Salzburger Lokalbahn, GKB, StLB,
Montafonerbahn (its trips run as Talents), the ATB car-carrying shuttle (drawn as a Taurus with coaches).

## Trains: which type where

Estimated shares from ÖBB's fleet counts [T4] and the networks' pages; each trip gets one by its own number, so a
shared link shows the same train.

- RJ, RJX: Railjet; to and from Italy (the Brenner line) half the trips the new generation, elsewhere 6 %. Half of
  them run with the cab car in front.
- NJ: new Nightjet 55 % on the Hamburg, Rome, Amsterdam, Bregenz, Zürich and Innsbruck lines, else 25 %; EN: classic.
- IC to and from Wien West, Linz, Salzburg, the Tauern line and Kärnten: IC double-deck 60 %, else Taurus with
  coaches; EC, D, IR: Taurus with coaches. ICE: the ICE.
- Any train running mostly on lines without wire: Desiro Classic 5022.
- CJX 9: Cityjet KISS (65 %) and double-deck sets; other CJX in Tirol and Vorarlberg: 4748; elsewhere double-deck
  sets and two coupled 4744.
- S-Bahn Wien (the Ostregion): 4746 (45 % single, 35 % two coupled), Talent 10 %, double-deck 10 %; S45, S50, S60,
  S80: Talent 60 %, 4746 20 %, double-deck 20 %. Tirol: 4748 50 %, Talent 50 %. Vorarlberg: 4748 85 %, double-deck
  15 %. Steiermark: 4744, Talent, double-deck, CityShuttle. Kärnten: Talent, 4746, CityShuttle. Elsewhere: Talent,
  4744, CityShuttle.
- R and REX in the Ostregion: double-deck sets 55 %, 4744 25 %, Talent 15 %, CityShuttle 5 %; to Znojmo, Retz and
  Břeclav the Cityjet KISS 70 %. Tirol and Vorarlberg: 4748 and Talent. Elsewhere: 4744, Talent, CityShuttle,
  double-deck.

## Train sources

T1. ÖBB Open Data, GTFS Fahrplan: https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~
T2. Siemens Mobility, Desiro ML ÖBB Cityjet data sheet and drawing: https://assets.new.siemens.com/siemens/assets/api/uuid:83670034-3a02-48be-9453-e48c8097f155/version:1536773689/desiro-ml-oebb-cityjet-en.pdf
T3. de.wikipedia, ÖBB 4744: https://de.wikipedia.org/wiki/ÖBB_4744
T4. ÖBB, Flotte (Dec 2025): https://presse.oebb.at/dam/jcr:f341a57e-8ccb-4122-bed2-0e34f35546f3/OEBB_Flotte_2025.pdf
T5. de.wikipedia, ÖBB 4024 and Bombardier Talent: https://de.wikipedia.org/wiki/ÖBB_4024 , https://de.wikipedia.org/wiki/Bombardier_Talent
T6. de.wikipedia, ÖBB 5022: https://de.wikipedia.org/wiki/ÖBB_5022
T7. de.wikipedia, Siemens ES64U2 and ES64U4: https://de.wikipedia.org/wiki/Siemens_ES64U2 , https://de.wikipedia.org/wiki/Siemens_ES64U4
T8. de.wikipedia, ÖBB 1144: https://de.wikipedia.org/wiki/ÖBB_1144
T9. de.wikipedia, Railjet 1. Generation: https://de.wikipedia.org/wiki/Railjet_1._Generation
T10. de.wikipedia, Railjet 2. Generation; Siemens Viaggio Comfort Railjet data sheet: https://de.wikipedia.org/wiki/Railjet_2._Generation , https://assets.new.siemens.com/siemens/assets/api/uuid:ab1e5333-84c6-4a40-84ad-ad60781ef609/siemens-mobility-viaggio-comfort-railjet-en.pdf
T11. de.wikipedia, Nightjet; Railvolution, new Nightjet design: https://de.wikipedia.org/wiki/Nightjet , https://www.railvolution.net/news/exterior-design-of-the-new-nightjet-trains
T12. de.wikipedia, ÖBB Nahverkehrs-Doppelstockwagen: https://de.wikipedia.org/wiki/%C3%96BB_Nahverkehrs-Doppelstockwagen
T13. de.wikipedia, ÖBB Inlandsreisezugwagen: https://de.wikipedia.org/wiki/ÖBB_Inlandsreisezugwagen
T14. de.wikipedia, ÖBB 4705/4706/4734/4736: https://de.wikipedia.org/wiki/ÖBB_4705/4706/4734/4736
T15. Stadler, KISS WESTbahn data sheet; de.wikipedia, Westbahn: https://stadlerrail.com/api/docs/x/331bca26ce/kiss_westbahn_de.pdf , https://de.wikipedia.org/wiki/Westbahn_(Unternehmen)

## The city's models against their sizes (checked with the trains, December 2026)

`scripts/trains_depot.mjs` over the published lengths: U-Bahn X and V 111.30 m (real 111.25 m), Flexity 33.90 m
(33.80 m), ULF A 24.21 m (24.21 m), ULF B 35.47 m (35.47 m; since 2026-12-08, from Siemens' drawing [34]), two TW 500 55.90 m (55.64 m): all within 0.3 m. Off:
the U6 T1 train is 109.65 m against four units of 26.8 m (107.2 m), 2.45 m too long (its gaps), and 3.40 m high
against the T1's 3.65 m; the U11 Silberpfeil is 111.40 m against three pairs of 36.8 m (110.4 m), 1 m too long. The
U-Bahn body is 3.55 m high against 3.626 m. Not changed yet.

# Cabs and passenger rooms (December 2026)

Riding along in the driver's view ("Fahrersicht"), a vehicle whose type has a cab is seen from inside it: the camera
stands at the driver's eye (`vehicles.cabAt`: an eye given as the part, metres behind its front, metres right of its
middle and the height over the track), the vehicle itself is not drawn meanwhile (`vehicles.hide`), and the cab is
drawn over the map as its top layer from the same angles, the windows open. Types without a cab keep the view of
before (the camera just ahead of the front). In a tunnel the view is from above as before, without the cab.

- `site/cab-decks.mjs`: the families as numbers (metres from the driver's eye, x forward, y left, z up) and the
  builder, on the aircraft decks' kit (`site/cockpit-kit.mjs`): floor, ceiling, back wall, the windscreen (bowed, raked)
  with its pillars running out to the side walls, the side walls built in bands round their windows (a window's front
  edge on the pillar), then the family's own parts: desk (plan outline), screen hood, painted panels with their screens,
  mushrooms, lamps and knobs, joystick, armrests, wiper, camera monitor, visor, dome light, wall panels, door, seat.
- `site/cabs.mjs`: the renderer (the aircraft cockpit's shading: sun and sky through the windows by day, warm at dusk,
  at night the dome light, the panels' own light and the screens' glow), the painted panels (legends as bars, no
  words, no maker's art), the live screens and the hook into the ride (`attach`, `pose`, `frame`, `detach`).
- What the screens show: the speed from the eye's own way (km/h, eased), the line, the destination and the next stops
  from the timetable, the doors (open after standing 1.2 s within 4 m of a stop, closing as it pulls away; the
  vehicles stand centred at their stops), the date and time. Painted again only when what they show changes.
- Cost: the cab is drawn into a cached texture once the look, the zoom, the light and the size have rested 180 ms
  (the same look within 0.01 degree); while the head turns or the view zooms it is drawn straight in one pass a frame,
  never from an input event; the cache is at most about two million pixels. The light is made anew only when the sun
  has moved a quarter of a degree up or five round. Wider view in the cab (58 degrees high on a wide screen, up to 84
  on an upright one), a wheel or a pinch zooms (narrows it, up to three times); a drag looks round (right looks
  right). On a phone the ride's card folds to its head while the cab is on (the person's own setting is kept) and the
  look rests 20 degrees down so the desk shows above it.
- The rails ahead (Wien's trams, the `bim` source): the map's line layers keep the width and gap they have in the
  middle of the picture, so from an eye 2 m up a rail became thinner than a pixel some 50 m out and broke into
  crawling dots toward the horizon (phones draw without MSAA; the cab's 1.5x drawing did not help), and their gap,
  in metres only up to zoom 21, came out 0.55 m in the cab. In the driver's and the side view `site/cab-rails.mjs`
  draws the same tracks as ribbons on the street instead (rail heads 1.5 m apart, 5 cm wide): each pixel takes the
  part of a rail that covers it, a rail thinner than a pixel is drawn a pixel wide and that much fainter, so the
  rails stay sharp close up and thin into the street far out; the map's `bim-schiene` layers are hidden meanwhile
  and the tiles' tram tracks put to no opacity (the boden module's filter stays its own). One draw a frame; the
  ribbons within 900 m are made anew after 150 m. Measured on 2026-12-07 (the eye moved 0.33 m a frame along the
  Universitätsring and through the bend at the Parlament, each frame compared with the same picture drawn at twice
  the pixels; on the track beyond 50 m, phone without MSAA): the frame-to-frame change the reference does not have
  fell from 0.59 to 0.34 on the straight and from 4.6 to 1.9 in the bend (pixels changing by more than 16 of 255:
  11.9 % to 3.1 %), the difference to the reference from 2.7 to 0.9; on a computer with MSAA the straight 0.65 to
  0.49. Not better: the curve's far end on a phone (1.12 to 1.31) and the bend on a computer with MSAA (0.81 to
  1.80, on 86 pixels), where the old rails, 0.55 m apart and thinner, hardly showed at all. (The reference of the new
  rails is the same drawing at twice the pixels, its thinnest rail half a pixel.) The map's drawing time while
  riding on a phone at 4x CPU throttle 7.9 to 6.0 ms (the two line layers gone); a rebuild under 4 ms there.
- Checking: `scripts/cabs.html` renders the families standalone (`?f=flexity`, `&sun=`, `&yaw=`, `&pitch=`, `&fov=`,
  `&eye=x,y,z` a free eye, `&alpha` without backdrop to lay over a photo, `&bench=`). The Bogen file "tiny vienna",
  page "Fahrerstände und Innenräume", keeps per family the photos (study only, credited), the render laid over the
  photo from the solved camera, and the renders by day, dusk and night.

| family | types | from what |
| --- | --- | --- |
| flexity | FLEX (not FLEXP, the Helsinki and Oslo trams) | photos of D 302 at the Remise (Paul Korecky, CC BY-SA 2.0) and of its panel (Linie29, CC BY-SA 4.0) on Wikimedia Commons. The camera of each photo solved from 14 picked points: the close one 33 px rms on 1280 with the cab as committed, the wide HDR one 57 px (no roll or lens distortion in the solve). Fitted: desk height, screen hood, panel, armrests, the windscreen foot (0.88 m half width). From the exterior model (FLEX_NOSE): windscreen top and width at the front, body width. Estimated: the eye (2.05 m over the rail), the ceiling, the fuse board, the room's 2+1 seating |
| ulf | ULFA, ULFB (Wien's own only: a tram of another city drawn as a ULF B keeps the view of before; `cabAt`'s `local`) | not fitted: no photo from the driver's seat with a free licence was found on Wikimedia Commons. The cab laid out from the exterior model (windscreen 1.0 to 2.75 m over the rail, 1.8 m wide, rounded nose), the figures in the German Wikipedia's ULF article (2.40 m wide, floor 220 mm over the rail, the cab raised, the setpoint controller and keys in the armrests) and a photo through the cab's back window (Wien IMG 7342, shinji_w, CC BY 2.0, Commons): light warm grey desk, the panel with two displays and the keys left of the driver, the roller blind half down, the mirror top right, the seat's ring headrest. Estimated: the eye (1.95 m over the rail), cab floor and ceiling, the desk's outline. The room after the photos in "Interiors of ULF in Vienna" (Zu Vienna Tram Type ULF A innen, Nxr-at, CC BY-SA 4.0, and others): the portals as full-width blocks with the keyhole opening (0.92 m wide over the wheel housings, 1.56 m at the shoulders, 2.02 m high: estimated by eye from that photo, not solved), a pole each side; red seats two abreast on the left, one on the right; a door a module on the right |
| ubahnV | V (Wien's own only: another city's metro drawn as a V keeps the view of before) | fitted: three photos from behind the driver's seat of a V on the U2 (Metroveturigista kajuto de la tipo V-v 2, 6 and 7, Tokfo, CC0, Wikimedia Commons; Canon EOS 500D at 18 mm). The three cameras and the desk solved together (scripts not in the repository: a Levenberg-Marquardt fit of 57 picked points: the middle panel's corners, its speedometer's square and 14 push buttons, the right panel's corners, the rails at 1.5 m between their middles for the scale, the dead man's pedal and the controller's knob seen from two of them), each focal length held near its photo's own (the fit ends within 6 %): 5.4, 6.5 and 8.8 px rms on 1280. The scale rests on the pedal's width, taken as 0.10 m: with it the floor comes out 1.03 m over the rail (the V's is about 1 m) and the middle panel 0.52 to 0.60 m wide over the solves tried (0.545 m as committed: the three cameras with the photos' focal lengths); without it the rails and the short baseline between the cameras alone give a 0.94 m panel and the pedal 0.6 m under the floor, so the pedal is what fixes the size. Solved: the middle panel 0.545 x 0.242 m, its middle 1.87 m over the rail, leaning back 30 degrees, the speedometer's square 0.116 m; the right panel 0.364 x 0.253 m, turned 23 degrees toward the driver; the pedal 1.13 m over the rail (the floor about 1.03); the controller's knob 0.66 m over the floor, left of the seat. Laid over photos 2, 6 and 7 from the solved cameras the panels, the speedometer, the buttons, the controller and the left windscreen pillar fall on the photo's. Estimated: the driver's eye (2.30 m over the rail, 0.5 m behind the middle panel), the left panel (as the right one mirrored, its display and plate placed by the overlay on photo 6), the windscreen's top, the ceiling, the back wall. The room after "U-Bahn Wien Typ V, Innenraum Wagen 3888-3889" (RealKaiserschmarren, CC BY-SA 4.0) and "Innenraum U-Bahn Wien Typ V" (My Friend, CC BY-SA 3.0): facing bays two abreast both sides, yellow poles and rails, three 1.4 m double doors a car each side (the exterior model's places; they open on both sides at every stop, not only on the platform's), walk-through gangways; estimated by eye, not solved |
| ubahnX | X (Wien's own only) | not fitted: no photo of the X's cab with a free licence was found on Wikimedia Commons (its category has the outside and the passenger room only). Estimated from the exterior model (the mask's windscreen, wider and taller than the V's) and the V's solved desk height and eye: one wrap-round desk with a hood of two screens (the speed; the line, destination and stops), the doors' display to the right, the controller on the left armrest. The room after "Wiener Linien X 3711 Innenraum" (Tobias b köhler, CC BY-SA 4.0): red seats, red door frames, light grey walls, wide open gangways; its seats laid out as the V's (the X's own plan is not taken from a photo) |
| citaro | BUSG, BUS12, EBUS (Wien's own only: another city's bus drawn as one keeps the view of before; the CapaCity and the contractors' Citaro G run as BUSG; BUS12 also stands for the MAN Lion's City lines, the Citaro K, the B lines' minibuses and the night buses, which so get the Citaro's cab too) | which articulated types Wien runs now: the Citaro G (NG 265, 230 from 2013 to 2026) and the CapaCity (62), both Mercedes-Benz Citaro C2; the contractors' Citaro II G on 34A, 68A, 68B, 73A, 92A, 92B (de.wikipedia, Busverkehr in Wien, read December 2026). No photo from a Wiener Linien bus's driver's seat with a free licence was found on Wikimedia Commons (its category "Interiors of Wiener Linien Mercedes-Benz Citaro C2 G" has the passenger room only), so the dash is fitted to three Citaro C2 of other operators (Kev22, CC BY-SA 4.0: "Mercedes-Benz Citaro C2 demo (poste de conduite) - STAR", Canon EOS 1100D at 18 mm; "... n°406 - TUB - Poste de conduite", Sony E2303; "... n°410 - TUB - Poste de conduite", a later dash in the same housing). The three cameras and the dash unit solved together (scripts not in the repository: a Levenberg-Marquardt fit of 10 points picked 28 times over the three photos (the hub, both dials, both vents, the four round door buttons, the side window's post), 20 picks on the wheel's rim fitted as the outline of a circle, 5 posts as uprights; photo 5's focal length its own (18 mm on APS-C), photo 6's fitted to 854 px and photo 8's to 1,111 px on 1280, about 31 mm equivalent): 2.8 px rms on 1280 for the points, 4.6 and 9.6 px for the rims. Forward is assumed: the way the wheel faces, which also sets the two dials level in depth. The side window's long lines, which should give it, disagree: with them the dash comes out turned 27 degrees (the wheel facing aside, the dials 0.12 m apart in depth), and in the frame taken they lie 8 to 14 degrees off the photos' bars (30 to 50 px), more than the lenses bend; the cause was not found. So the overlay checks the dash unit, not the body: the side wall's place is the least sure figure (the post 0.43 m left of the wheel's middle in the frame taken, 0.59 m in the one from the window lines; the bus's middle then 0.6 to 0.75 m right of the driver, 0.75 taken). The scale rests on the wheel's outer diameter taken as 0.45 m (the usual size of a bus's or truck's wheel by the cover makers; not found for the Citaro in a written source; a 0.50 m wheel makes everything 11 % larger); the round door buttons' rings then measure 27 mm, about the ring of a common 22 mm panel button (assumed to be what these are: a second, weak check). Solved, from the wheel's middle: the wheel 29 degrees from level; the dials 0.30 m ahead, 0.12 m under it, 0.27 m apart; the switch panel tilted back 40 degrees and turned 31 toward the driver, its round buttons 0.32 to 0.43 m right; the right vent 0.50 m right and 0.07 m ahead, the left one 0.27 m left and 0.23 m ahead; the side window's post 0.43 m left (so the driver sits about 0.75 m left of the bus's middle). Laid over photos 5 and 8 from the solved cameras the wheel, the vents, the buttons and the rocker strip fall on the photo's (the render has no roll: photo 8's 4 degrees show). The switch panel's keys placed on it by photo 5's rays meeting the panel's plane; the left console's keypad by those rays meeting the console's middle. Estimated: the eye (0.55 m behind and 0.52 m over the wheel's middle: 1.90 m over the road, 1.80 m behind the front), the platform (0.58 m over the road), the windscreen, ceiling and mirrors from the exterior model, the partition, the terminal. Wien's colours and fittings in the room from the NG 265 photos (Linie29, CC BY-SA 3.0 and CC BY 4.0): red shells with grey cushions facing forward, yellow poles, red loops, the red band under the ceiling, dark red stop buttons on the poles, blue validators by the doors, the display (light face in red, the line, destination and stops, the red field of the stop request); laid out by eye, not solved |
| cityjet | rlCJ46, rlCJ46x2, rlCJ44, rlCJ44x2, rlCJ48 (the trains' types of site/trains.mjs: ÖBB's Cityjet, Siemens Desiro ML, alone and coupled, and the four-car 4748; any train drawn as one gets the cab, also a regional train abroad for which the Cityjet stands in: the trains' set runs every line, so no `local`) | fitted to one photo: no photo from an ÖBB Cityjet's cab with a free licence was found on Wikimedia Commons, but GySEV's Desiro ML "Ventus" (4744 3xx, the same series and desk) has two: "Lokführer im Führerstand" (Raaberbahn AG, CC BY-SA 4.0; Canon EOS R5 at 24 mm, f = 853 px on 1280) from behind the driver, and "Detailaufnahme aus einem Führerstand des Ventus-Zuges" (the same, CC BY-SA 4.0) of the left desk. Scripts not in the repository, three stages. The camera's turn from the symmetric pairs (the glass's top corners, the display box's corners) and the own track's rails (the pairs' midpoints and the track's vanishing point both at x 591 to 592: the camera on the cab's middle line): 2.6 degrees right, 16.0 down, no roll; about 5 px rms. Its height from the own track's spread (gauge: the heads' middles 1.507 m apart) is unsure, because the track runs into a switch: the rail pairs tried give 2.3 to 3.3 m, 2.6 m taken. The scale rests on the ETCS DMI's screen taken as a 10.4 inch 4:3 panel (0.211 x 0.158 m, ERA's usual size), its dark blue face seen whole on its left: a rectangle of that size through its two left corners and along its top and bottom edges (six readings for five unknowns, so its fit says little) puts it 1.48 m ahead of the camera, tilted back 15 degrees. Checked by the driver's head: its back 165 px wide, taken as 0.155 m, 0.80 m ahead of the camera, so the DMI about 0.68 m ahead of the back of his head (0.56 m from his eyes). The size rests on that one assumed dimension and that one soft check: the overlay cannot test it (it looks the same at any scale about the camera), and two cues point about 1.6 times larger. Two cues disagree and were not used: the desk's lip ending at the right wall would put the wall only 0.86 m from the middle (the desk's sides likely fall away lower), and the exterior model's windscreen (2.04 m of black glass) is wider than the 1.26 m seen inside (the glass runs on behind the desk and the display box). What it gives, from the driver's eye (2.40 m over the rail; his ears 0.2 m under the camera): the DMI's middle 0.56 m ahead, 0.17 m left, 0.31 m under the eye; the desk's lip 0.17 m under the eye and 0.6 m ahead; the windscreen's black edges meeting the lip 0.62 m either side of the middle; the destination display's box over the glass; on the left, turned toward the driver (32 degrees, estimated), the key matrix, the round buttons and the radio, the second display lower down; on the right the large screen and the rotary switch's panel; the emergency stop on the lower desk; the items placed where the photo's rays meet those panels. Laid over the photo from the solved camera (`scripts/cabs.html?f=cityjet&w=640&h=427&alpha&eye=-0.92,0,0.2&yaw=2.62&pitch=-15.95&fov=53.1`) the windscreen's corners, the display box, the lip, the key matrix, the DMI, the second screen, the gauge, the large screen, the rotary panel and the emergency stop fall on the photo's. Estimated: the windscreen's top (only its rays are seen; the rake of the exterior model's nose, 0.47 m back per metre up, puts it 0.29 m over the eye), the walls (1.1 m from the middle), the side windows (seen in exterior photos behind the nose), the floor (1.2 m under the eye), the ceiling. The room after "ÖBB 4746 S-bahn interior 2026" (Smiley.toerist), "Innenansicht ÖBB cityjet" (Lukas3) and "Cityjet ÖBB Wien 2318", "2322", "2325" (Karl Gruber), all CC BY-SA 4.0: red seats with dark lower shells two abreast each side in facing bays, red poles, the blue screens; laid out by eye, not solved |
| taurus, taurusRj | rlRJ, rlRJNG (taurusRj: a Railjet with its Taurus in front, the Railjet's room behind), rlNJ, rlNJC, rlIC, rlDD (taurus: the cab only, no room yet); not PKP's EU44 (an ES64U4, another desk), the ComfortJet's Vectron, the double-deck set's cab car | fitted to one photo: "FST Taurus" (S. Terfloth, CC BY-SA 2.0 de; an ÖBB Taurus's cab, 1016 or 1116 (the file does not say), Canon EOS 350D at 18 mm, f = 811 px on 1000), from behind the desk's middle. Scripts not in the repository. The camera's turn from the rails' vanishing point (faint: the photo is overexposed through the glass) and the two dials as a symmetric pair: 0.8 degrees right, 32.9 down, 2 degrees of roll. The scale rests on the large display's glass taken as a 10.4 inch 4:3 panel (0.211 x 0.158 m, as the Cityjet's DMI): its four corners give its place, tilt (33 degrees) and turn (10 degrees toward the driver), 2.6 px rms. The middle panel through the display housing's left top corner, facing the camera (its dials look round, 87 x 87 px); the desk top through the panel's foot, the ledge through its top, the levers' plates and the switches on the desk top where the photo's rays meet it. A plausibility check, not an independent one (both scale with the assumed panel): the dials' faces come out 90 mm across (a usual 100 mm instrument) and the camera 0.50 m over the desk top, a seated eye's height, so the eye is taken at the camera. What it gives, from the eye: the middle panel 0.73 m ahead, 0.48 m wide and 0.175 m high, leaning back 30 degrees; the desk top 0.50 m under the eye, its near edge about 0.34 m ahead; the ledge 0.35 m under the eye; the windscreen's foot 0.95 m ahead; the display 0.69 m ahead, 0.37 m right, 0.44 m under the eye; the brake's levers' plate 0.45 m ahead and 0.23 m left, the drive's 0.46 m ahead and 0.26 m right. Laid over the photo from the solved camera (`scripts/cabs.html?f=taurus&eye=0,0,0&yaw=0.78&pitch=-32.9&fov=44.8&w=1000&h=667&alpha`) the dials, the distance bar, both rows of lamp buttons, the panel's edges, the display and the levers' plates fall on the photo's. Estimated: the eye's height over the rail (2.80 m, the glass's foot at the exterior model's 2.42 m; the rails' spread in the photo said 3.4 to 4.1 m, too faint to use), the windscreen's top and rake, the walls (1.38 m from the middle), the ceiling, the back wall, the seat. The photo is of 2005, before ETCS: the DMI the 1116 has had since is drawn left of the panel as the large display's mirror (where it really sits was not found) |
| railjet | rlRJp (a Railjet ridden from its cab car, Afmpz 80-90.7) | not fitted: no photo from the Railjet cab car's cab with a free licence was found on Wikimedia Commons (its categories have the outside and the passenger rooms only). Its front follows the Siemens ES64U2 and ES64U4 (de.wikipedia, Railjet 1. Generation), so the cab is the Taurus's desk as fitted above, the ETCS DMI as there; the eye 2.85 m over the rail from the exterior model's glass (2.5 to 3.5 m). Not the new Railjet's cab car (rlRJNGp), whose front is the Viaggio Comfort's. The room after "ÖBB railjet - Economy class (2nd class)" (Kecko, CC BY 2.0) and "RailJet Coach" (Clay Gilliland, CC BY-SA 2.0): see below |
| talent | rlTAL4, rlTAL4x2, rlTAL3 (ÖBB's Talent, Bombardier 4024 and 4124 alone and coupled, and the three-car 4023) | fitted to one photo: "Cockpit of an ÖBB 4024 at Mödling, Austria" (Florian Prischl, CC BY-SA 3.0; Sony DSLR-A100 at 18 mm, 27 mm in 35 mm terms, f = 960 px on 1280), taken standing behind the driver's seat. Scripts not in the repository. The camera's tilt from the vanishing point of the straight tracks on the right (the own track curves into a switch), its turn and the cab's middle from the windscreen's foot between the pillars taken as the exterior model's glass width (2.10 m), the display's place, tilt (34 degrees) and turn (10 toward the driver) from its glass's corners taken as a 10.4 inch 4:3 panel (0.6 px rms): 15.2 degrees down, 9.7 left, 3 of roll. The two scales each fit exactly, so the photo does not check one against the other; the display then stands 0.47 m behind the windscreen's foot and 0.05 m under it, as in the photo. The instrument band left of the display in the display's own plane, the desk top through the display's foot, the levers, switches and the second display where the photo's rays meet it. What it gives: the camera 0.67 m right of the cab's middle (the driver's side: the drive's levers and the display are there; the least sure figure: it rests on picks of the windscreen's foot at the pillars, and the seat's edge at the photo's right border says the driver may sit further right), 0.63 m over the desk top, the desk's near edge 1.04 m ahead of it. Laid over the photo from the solved camera (`scripts/cabs.html?f=talent&hide=seat,door&eye=-0.7,0,0.13&yaw=-9.72&pitch=-15.16&fov=48.1&w=1280&h=857&alpha`; `hide` new on the test page) the three gauges, the lamp row, the display, the radio's unit, the second display, the levers and the switches' plate fall on the photo's; the grey console about 60 px left (no roll in the test page's camera). Estimated: the seated driver's eye 0.70 m ahead of and 0.13 m under the camera, its height over the rail (2.15 m: the glass's foot then 1.78 m; the exterior model has 1.32 m, not changed), the windscreen's top and rake, walls, ceiling, the seat, the camera monitor's size (placed along its ray at an assumed 1.4 m) |
| e2 | E2C5 (Wien's own only, `local`) | not fitted from the driver's seat: no photo from it with a free licence was found on Wikimedia Commons (of the files the category "Driving cabs of trams in Austria" offers, "260er feiern 50er" and "Winterdienst-Einsatz 23.2.2013" are Graz's trams, "WTM-Museumsdepot-TdD2016 7775" a school car; the "Remise - Vienna" files show the museum's old cars). One photo shows the E2's cab from behind, "Rigardo el tramveturista fenestro" (Tokfo, CC0; E2 4052 on line 60, Canon EOS 500D at 28 mm, f about 1,640 px on 1280), taken standing by the first door over the partition's right. Its camera: the turn and tilt from the own track's vanishing point (about x 447, y 364 on 1280: 6.7 degrees right, 1.7 down), 0.28 m right of the track's middle by the two rails' lines; the rails' spread puts it 2.6 m over the track ahead (the gauge as the size: an eye 1.7 m over a 0.90 m floor), the glass's heights 2.3 m (below); which is right was not settled (a grade of the track ahead in the cutting would explain the difference, not checked), the glass's taken: the windscreen's foot 0.205 and its top 0.106 of the focal length under and over the horizon, with the foot taken at 1.75 m and the top at 2.6 m over the rail, puts the camera 2.3 m over the rail and 2.7 m behind the glass (in the doorway). Laid over the photo from there (`scripts/cabs.html?f=e2&w=1280&h=824&alpha&hide=seat&eye=-1.4,-0.73,0.21&yaw=6.7&pitch=-1.7&fov=28.3`) the ledge's top, the fan, the round housing, the small box, the convex mirror, the pane's right pillar and the partition fall on the photo's (the items were placed by that overlay). The driver's desk itself is not in the photo: laid out after the E1's ("E1 47xx Fahrerplatz", Linie29, CC BY-SA 4.0; another type of the same operator, taken as the pattern): a black panel of lamp buttons and switches (the battery's voltmeter, the doors' green, blue and red lamps, the dead man's amber lamp, the rotary switch), the IBIS keypad on a bracket over it with its display live, the gooseneck microphone on the left, the controller's lever on the right. Estimated: the eye (seated, 2.10 m over the rail, 0.45 m left of the middle, 1.40 m behind the front), the floor (0.90 m), the windscreen's foot and top (the exterior model's white band at 1.25 to 1.38 m would put the foot under the desk; not changed), walls, ceiling, the partition (orange to the shoulder, glass over it), the seat. The room after "Wien WL: Das Innere des Gelenktriebwagens E2 4313" (Vorderteil and hinterer Teil, Kurt Rasmussen, attribution), "Wenen traminterieur 2016" (Smiley.toerist, CC BY-SA 4.0) and "Innenraum c5" (My Friend, CC BY-SA 3.0): ochre lower walls, cream posts, cream over the windows and on the ceiling, brown seats in tan plywood shells facing ahead (two on the left, one on the right), light grey poles, orange loops, blue validators in the c5; the E2's two halves through their joint, the c5 a car of its own (the E2's back and the c5's front walls, no way through); doors as the exterior model; laid out by eye, not solved |

Measured (headless Chromium, software GL, 390 x 844 at two device pixels, riding a Flexity on line 31): the cab's
JavaScript 0.23 ms a frame, 2,613 triangles, built in about 0.6 s on first use; a quiet ride of 5 s drew the cab from
its cache in every frame (no redraw); a drag of 240 pointer moves drew it straight once a frame (243 frames) and into
the cache twice, when the pointer rested. Frames a second 5.0 with the cab against 5.4 in the driver's view without
one (the software renderer: the map's own pixels dominate); not measured on a real phone.

Passenger room (the Flexity, the ULF): a switch under the ride's sign while the cab is on ("Führerstand", "Fahrgastraum";
styled through the CSSOM, the pages' content security policy allows no style elements). The eye on a passenger seat
(`inside.eye`, 1.2 m over the floor), looking ahead along the aisle. Every module of the vehicle is its own section of
the room (`buildRoom` in `site/cab-decks.mjs`, per module its doors, seat runs and display from the exterior model's
door places), drawn in its own place and turn from `vehicles.cabAt`'s parts, so the joints ahead fold in a curve; the
door leaves slide open in the vertex shader by the doors' opening. Drawn straight every frame (the bends change with
every metre of a curve): 4,418 triangles, 0.3 ms of JavaScript a frame. The room's lights are on day and night.
The gap the exterior model leaves between two modules is closed by a gangway (`inside.gangway`): in the Flexity the
bellows round the portals' 1.44 m opening, in the ULF the portal itself, a block the full width whose opening is given
as a profile of half widths up its height. A family whose modules differ by their place (the ULF's end modules 3.33 m, its middle ones 4.97 m; five in an A,
seven in a B) gives its modules as a function of the module's place and length, and its passenger eye from the module's back
(`eye.fromBack`). `scripts/cabs.html?f=ulf&room` lays the modules out from `inside.sample`.

ULF, measured as the Flexity (headless Chromium, software GL, 390 x 844 at two device pixels, riding a ULF B on line
31): the cab 2,257 triangles, 0.15 ms of JavaScript a frame; a quiet ride of 5 s drew it from its cache in every frame;
a drag of 240 pointer moves drew it straight once a frame (240 in 242 frames) and into the cache once after. The ULF B's
room (seven modules, six portals) 6,474 triangles, 0.03 ms of JavaScript a frame (6,740 since its modules have their
real lengths, 2026-12-08).

U-Bahn V and X (December 2026): in the driver's view of a V or an X above ground (the U1 north of the Danube, the U2 on
its viaduct, the U3 and U4 where they run in the open) the view is from the cab; underground it stays from above, the
switch hidden, the field of view and the card as they were (checked on a U4 under the city: no cab, no switch, the
vehicle drawn; and on the U1 into the Kagraner Platz tunnel: the cab off as it goes in). The doors of the U-Bahn's
room open on both sides (`inside.doorsBoth`, `inside.doorW`); the last car, turned round, ends at its own cab
(`back`); the room's far plane at 130 m (a train is 111 m); a module whose bounding sphere lies outside the view is
not drawn (`stats.culled`, `stats.drawn`). The V's speedometer is a live page (`dial`: the needle at the speed), its
vehicle display shows the six cars with their doors each side, the train radio's display the line in its colour, the
destination and the next stops. Measured (headless Chromium, software GL, 390 x 844 at two device pixels, a V and an X
on the U2's viaduct, the timetable at Monday 13:20): the V's cab 4,144 triangles, 0.2 ms of JavaScript a frame; the
X's 1,477, 0.17 ms; a quiet ride of 5 s drew either from its cache (one cache pass and two straight draws, their cause not
isolated, 34 copies); a drag of 240 pointer moves drew it straight once a frame (243 in 247 frames) and
into the cache only where the pointer rested past the 180 ms (twice: the software renderer took 200 ms a frame) and
once after. Frames a second 7.2 with the cab (the map's own pixels dominate). The V's room (six cars) 14,080 triangles, of
which 4,592 drawn looking ahead from the second car (four cars outside the view), 0.1 ms of JavaScript a frame.

Citaro C2 (December 2026): riding a bus of Wien in the driver's view (a 12 m Citaro, an eCitaro or a Citaro G), the
view is from its driver's place on the left (`mid`: the vehicle's middle line across from the eye, the builder's walls,
windscreen and windows about it; windows and mullions can be given for one side, `side[i][4]`, `mullions[i][2]`). New
parts: the steering wheel (`wheel`: a ring of the outer radius round its middle in the plane of its normal, four
spokes, the hub, the column), round vents, plain blocks (`box`), the window's bar (`rail`), the validator, the outside
mirrors on their arms (`extMirror`, outside the glass: the exterior is hidden while the cab is on); on a panel round
unlit buttons (`push`), keys (`key`) and vents. Its screens: the speedometer (0 to 120 km/h, a needle) and the second
dial (the engine's turns from the speed), the small display between them (the line, the time, the next stop, the
doors, the stop request's lamp), the on-board terminal (the line, destination, stops, date and time), the mirrors' soft
picture. The stop request: nothing in the data says whether anyone pressed, and the timetable's buses call at every
stop, so it lights from 250 m before each stop the bus nears until its doors open there (`req`, in the cab's lamp and
the room's display). The passenger room (`buildRoom`): rows facing forward (`inside.facing`, `inside.pitch`), the wall
over the windows in its own colour (`c.upper`), the stop buttons on the poles, the validators by the doors, the front
open to the windscreen over the dash with the driver's partition (`cab`), the joint's bellows and turntable in halves
(`gangway.halves`: each section carries half the joint and 0.35 m more from its own end, so a bend of 35 degrees,
checked with `scripts/cabs.html?f=citaro&room&bend=35`, shows no gap; the test page now turns each module about its
joint), the display's page by the family (`inside.page`). Measured (headless Chromium, software GL, 390 x 844 at two
device pixels, the night of 7 December, every bus line run as a Citaro G): the cab 3,649 triangles, 0.32 ms of
JavaScript a frame; a quiet ride of 5 s drew it from its cache (one cache pass and two straight draws as it settled);
a drag of 240 pointer moves drew it straight once a frame (245 in 248 frames) and into the cache only where the
pointer rested past the 180 ms (twice: the software renderer took 400 ms a frame) and once after. The Citaro G's room
(two sections) 3,996 triangles, 0.34 ms of JavaScript a frame; the 12 m bus's 2,566.

# Germany's long-distance trains (December 2026)

The trains of the Europe build (docs/trains-europe.md) in Germany and on their runs abroad, modelled 1:1 in
`site/trains.mjs` and designed in Bogen first (file "tiny vienna", page "Züge Europa": the type table, the reference
sheets and the models over their drawings). Sources as [Dn] below; "sheet" a maker's or operator's data sheet,
"drawing" read off a dimensioned type drawing (DB's rescue data sheets show each type side-on with every door marked;
the cars scaled to their lengths, about +-0.2 to 0.5 m), "estimate" not confirmed. scripts/trains_ref.json holds the
cars for scripts/trains_depot.mjs.

## Types

| Type | Cars, length over couplers | Width, roof, floor | Doors | Notes |
|---|---|---|---|---|
| ICE 1 (BR 401) [D1][D2] | 2 power cars 20.56 m and 9 cars 26.40 m (since the redesign), 278.72 m | 3.02 m, 3.84 m (the restaurant car 4.295 m), 1.21 m | 1.12 m plug doors 1.36 and 25.11 m from a car's end (drawing); none on the restaurant car | pantograph over each power car's inner half (drawing) |
| ICE 2 (BR 402) [D1][D2] | power car, 6 cars 26.40 m, cab car 808 26.40 m: 205.36 m a half-set | as the ICE 1 | as the ICE 1; the cab car's 7.81 m from its tip and 1.32 m from its coupled end (drawing) | line 10's two portions coupled cab car to cab car |
| ICE 3 (BR 403) [D1][D3] | end cars 25.835 m, 6 middle cars 24.775 m: 200.32 m (200.84 m stated: conflict) | 2.95 m, 3.89 m, 1.25 m | 1.0 m, the end car's 8.78 m from the tip (drawing +-0.5 m) | pantographs on the transformer cars 2 and 7 |
| ICE 3 Velaro D (BR 407), ICE 3neo (BR 408) [D1][D4] | end cars 26.035 m, middle cars 24.775 m: 200.72 m (de.wikipedia's car bodies plus 0.6 m couplers: estimate) | 2.924 m, 3.89 m (one source 4.343 m), 1.24 m | as the 403 (drawing +-0.2 m) | the 3neo drawn as the Velaro D |
| ICE 4 (BR 412) [D1][D5] | end cars 29.106 m, middle cars 28.75 m: 7 cars 201.96 m, 12 cars 345.71 m, 13 cars 374.46 m | 2.852 m, 3.87 m, 1.22 m | 1.15 m, the end car's 8.48 and 27.65 m from the tip, the middle cars' 1.3 and 27.3 m; none on the restaurant car (drawing) | pantographs on cars 3 and 5 (7 cars) |
| ICE T (BR 411) [D1][D6] | end cars 27.45 m, 5 middle cars 25.90 m: 184.40 m (car lengths from one source) | 2.85 m, 3.91 m, 1.25 m | 1.0 m, the end car's 7.95 m from the tip (drawing +-0.5 m) | BR 415 retired in February 2026 |
| IC2 Twindexx [D1][D7] | BR 146.5 18.90 m, 4 double-deck cars 26.80 m, cab car 27.27 m: 153.37 m | 2.784 m, 4.632 m | 1.8 m in the low middle, the cab car's 1.3 m (drawing) | light grey, red band along the lower deck |
| IC2 KISS (BR 4110) [D7] | 4 cars, 100.36 m | 2.8 m, 4.595 m, 0.57 m | as the KISS above | sold to ÖBB in 2025; the CFL KISS on IC 37 on the same body |
| IC1 [D8] | BR 101 19.10 m (or a Vectron) and 7 IC coaches 26.40 m with the cab car | 2.825 m, 4.05 m | single 0.8 m near the car ends (estimate) | off DB's day lines since September 2026 |
| ICE L [D9] | Vectron 18.98 m, end cars 18.30 m, 15 Talgo cars 13.30 m on shared single axles: 255.08 m | 2.9 m, 3.6 m (end cars 3.8 m), 0.76 m | one a car (drawing +-0.5 m) | Westerland, Oberstdorf |
| Giruno (SBB RABe 501) [D10] | cab cars 22.25 m, 9 cars 17.50 m: 202.0 m | 2.90 m, 4.255 m, 0.94 m (1.20 m over the bogies) | one a car, none on the restaurant car (drawing) | ECE 20 two coupled |
| Astoro (SBB RABe 503) [D11] | end cars 28.2 m, 5 cars 26.2 m: 187.4 m | 2.83 m, 4.10 m | the end car's 6.5 m from the tip (estimate) | ECE München to Zürich |
| ČD ComfortJet [D12] | Vectron 18.98 m, 9 Viaggio Comfort cars (26.45, 7 x 26.50, cab car 26.85 m): 257.78 m | 2.825 m, 4.05 m, 1.25 m | 0.85 m near the car ends (drawing) | runs as RJ since December 2025 |
| DSB Talgo 230 [D13] | DSB Vectron (EB) and 15 Talgo cars: 228.48 m (209 m published for the rake: conflict) | as the ICE L | as the ICE L | ECE Hamburg to København |
| PKP Intercity EC [D14] | EU44 (a Taurus) 19.58 m and 6 coaches about 24.5 m (estimate) | estimate | estimate | EC Berlin to Warszawa, Kraków, Przemyśl |

Liveries as colour zones: DB light grey (RAL 7035) with the traffic red stripe under the black window band (ICE 1 and 2:
1.41 to 1.73 m, the rest 1.55 to 1.70 m; window band about 1.95 to 2.75 m), the IC2's red band along the lower deck;
SBB white with a dark window band and the red nose (the shader's fixed red line colour); ČD dark blue with a light blue
line along the sill; DSB light grey with red; PKP light grey with a navy band. No logos.

## Which type where

`site/trains.mjs` pickDb, by DB's line (gtfs.de has no train numbers), the route, ÖBB's train number where given, and
the share by the trip where only the rotation decides. From the end state of timetable 2026 per train number
(fernbahn.de ICE-Verzeichnis [D15]), the de.wikipedia line lists [D16] and DB's announcements for 2027 [D17]; lines new
in 2027 (ICE 3, 4, 5, 23, 40, IC 14, IC 60) are estimates.

- ICE 1 (9 cars): lines 1, 3, 13, 15, 18, 27, 50; line 1 to Rostock and line 18 München to Nürnberg alone ICE T; line 15
  to Paris the Velaro D; line 4 Hamburg to Frankfurt half ICE 1, half ICE 4 (12).
- ICE 4: 12 cars on lines 5, 11, 22, 25, 28; 13 cars on 12, 20, 42, 43 and on the ICE into Switzerland; 7 cars on 10
  (unless coupled: ICE 2), 62, 60 to Saarbrücken, 77 from Münster, ÖBB's ICE 116 to 119, 210, 211, 216 to 219 (Graz,
  Klagenfurt, the Arlberg).
- ICE T: lines 14, 16, 19, 24, 26, 33, 51, 90, 91 (Wien by Passau or Salzburg), ÖBB's ICE 20 to 29, 90 to 95, 228, 229,
  1185, 1200 to 1206, 1211 to 1215, 1220 to 1229; line 22 Hamburg to Hannover alone, 28 to Jena, 62 Frankfurt to
  Stuttgart alone; line 23 half and half with the ICE 4 (12).
- ICE 3: lines 6, 29, 60 (BR 403); 40 and 41 403 45 %, 3neo 35 %, Velaro D 20 %; 45 Velaro D; 49 3neo 60 %, Velaro D
  40 %; 47, 77, 78, 79 the 3neo; 82 by Saarbrücken to Paris the Velaro D; 83 (Stuttgart, München) SNCF's Euroduplex,
  82 by Strasbourg half and half (where SNCF's timetable is in the build, SNCF's category decides: see France below).
- ICE L: to Westerland and Oberstdorf (lines 14, 18, 24, 33, 55).
- IC2 Twindexx: IC 14, 17, 35, 55, 56, 57, 60, 61, 87 (and its Swiss part to Zürich), half with the cab car in front;
  IC 37 ("IC RE1"): the CFL KISS; other IC lines with a number: IC1. gtfs.de's "IC" over night from Basel: Nightjets.
- ECE 20 two Girunos, ECE 85 and the Gotthard ECs (EC 85, ECM) one; ECE 88 and the ECs Lindau to Zürich the Astoro;
  ECE 75 to København DSB's Talgo; EC 95 to 97 PKP; EC 12N (the night train Zürich to Praha) the classic Nightjet
  coaches; the RJ through Hamburg, Berlin, Dresden, Praha, Brno and to København the ČD ComfortJet (half with the cab
  car in front), ÖBB's Railjets elsewhere; EC 62 and 90 as before (a Taurus with coaches).

## Germany's sources

D1. DB, Einsatzmerkblätter (rescue data sheets: each type side-on with its doors marked), index: https://www.deutschebahn.com/de/hidden_notfallmanagement/notfallmanagement/einsatzmerkblaetter_notfallmanagement-1198340
D2. de.wikipedia, ICE 1, ICE 2: https://de.wikipedia.org/wiki/ICE_1 , https://de.wikipedia.org/wiki/ICE_2
D3. de.wikipedia, ICE 3: https://de.wikipedia.org/wiki/ICE_3
D4. de.wikipedia, Siemens Velaro (Velaro D, BR 408): https://de.wikipedia.org/wiki/DB-Baureihe_407 , https://de.wikipedia.org/wiki/DB-Baureihe_408
D5. de.wikipedia, ICE 4; Siemens Mobility, ICE 4 data sheet: https://de.wikipedia.org/wiki/ICE_4
D6. de.wikipedia, ICE T: https://de.wikipedia.org/wiki/ICE_T
D7. de.wikipedia, Intercity 2 (Deutsche Bahn), Stadler KISS: https://de.wikipedia.org/wiki/Intercity_2_(Deutsche_Bahn)
D8. de.wikipedia, DB-Baureihe 101, Intercity (Deutsche Bahn): https://de.wikipedia.org/wiki/DB-Baureihe_101
D9. de.wikipedia, ICE L: https://de.wikipedia.org/wiki/ICE_L
D10. Stadler, SMILE / Giruno data sheet; de.wikipedia, SBB RABe 501: https://de.wikipedia.org/wiki/SBB_RABe_501
D11. de.wikipedia, SBB RABe 503 / ETR 610: https://de.wikipedia.org/wiki/FS_ETR_610
D12. Siemens Mobility, Viaggio Comfort; de.wikipedia, ComfortJet: https://de.wikipedia.org/wiki/ComfortJet
D13. Railway Gazette, DSB's Talgo trains enter service on København to Hamburg: https://www.railwaygazette.com/traction-and-rolling-stock/dsbs-talgo-trains-enter-service-on-københavn-hamburg-route/69883.article
D14. de.wikipedia, PKP-Baureihe EU44: https://de.wikipedia.org/wiki/PKP-Baureihe_EU44
D15. fernbahn.de, ICE-Verzeichnis 2026: https://www.fernbahn.de/datenbank/suche/?fahrplan_jahr=2026&fv_suche_iceverzeichnis=1
D16. de.wikipedia, Liste der Intercity-Express-Linien, Liste der Intercity-Linien (Deutschland), EuroCity-Express: https://de.wikipedia.org/wiki/Liste_der_Intercity-Express-Linien
D17. Deutsche Bahn, Fahrplan 2027: https://www.deutschebahn.com/de/presse/pressestart_zentrales_uebersicht/Fahrplan-2027-stabile-Preise-neue-Sprinter-mehr-europaeische-Verbindungen-14065322

Cityjet (December 2026): the first train with a cab. Riding a Cityjet in the driver's view (an S-Bahn or regional train
drawn as a 4744, 4746 or 4748, alone or coupled), the view is from its cab above ground; in a tunnel from above as
before (the same `under` as the city's vehicles; checked since with an S45, see Railjet and Taurus). The trains' set of `site/vehicles.mjs` gives the eye by the same `cabAt` as the city's (no change there but
one field: `ahead`, the metres from the train's middle on to the next stop's place). The ETCS DMI (`etcs`, after ERA's
layout on 640 x 480): the circular speed gauge to 180 km/h with the speed in its hub, the permitted speed's band and
hook on its rim, the target speed and the target's distance (digits and bar) in area A, the planning area with its
distance scale to 4,000 m, the permitted speed ahead and the target marked, the next stop and the one after as text
lines, the time with seconds, the mode fields and soft keys. Nothing in the data gives signals or line speeds, so the
target is the next stop, where the train stops (as if its authority ended there): the permitted speed is the type's top
speed (`vmax`, 160 km/h) falling along a braking curve of 0.6 m/s² to the stop, watched (yellow band, target speed and
distance shown) once that curve is under the top speed and 20 km/h more. The second screen shows the unit's cars with
their doors, the speed and the next stop; the radio's small display the line and the trip; the display on the slope
the stops ahead; the brake gauge's cylinder needle rises while it stands. The speed eased from the eye's own way now up
to 260 km/h (it stopped at 120). The passenger room: the cars in a line through their gangways, doors both sides; a
module's layout may depend on its neighbours (`inside.modules(k, n, len, parts)`): a car whose neighbour is another
unit's end car ends at its cab's bulkhead (`back`: the back wall drawn there, no gangway behind), so two coupled units
are two rooms; the eye standing by the second car's first doors. Measured (headless Chromium, software GL, 390 x 844
at two device pixels, the timetable at Monday 13:20, a train at Wien Hauptbahnhof drawn as a Cityjet): the cab 2,731
triangles, built in about 0.45 s, 0.11 ms of JavaScript a frame; a quiet ride of 5 s drew it from its cache (22 copies,
no straight draw); a drag of 240 pointer moves drew it straight once a frame (246 in 250 frames) and into the cache
where the pointer rested past the 180 ms (three times: the software renderer took about 250 ms a frame) and once after.
Frames a second 4.4 with the cab (the map's own pixels dominate). In motion (an S80 drawn as a Cityjet braking into
Wien Matzleinsdorfer Platz): the target's distance 434, 290, 192, 118 m, the permitted speed 80, 65, 55, 45 km/h along
the curve with the speed just under it, after the stop the next one taken (Wien Hauptbahnhof, 1,147 m, 135 km/h); a
quiet 5 s 0.43 ms of JavaScript a frame, the DMI painted about eight times a second (41 page paints), the cab from its
cache (23 copies, one cache pass, one straight draw); a drag 244 straight draws in 251 frames. Two coupled 4746 (six cars) as a room: 18,164
triangles, of which 6,320 drawn looking ahead from the second car, about 0.3 ms of JavaScript a frame.

Railjet and Taurus (December 2026): riding a Railjet from its cab car in front (rlRJp), the view is from the cab car's
cab; from its Taurus in front (rlRJ, rlRJNG), from the locomotive's; a Nightjet, an IC, an EC or a double-deck set
with a Taurus in front, from the Taurus's too (its cab only, no room). One desk for both (`TAURUS_DESK` in
`site/cab-decks.mjs`), fitted to the Taurus's photo (the table above); the cab car's own cab not photographed with a
free licence, so it is the Taurus's (its front follows the ES64U2), the eye at its own height. Live: the speed dial (to
240 km/h, the train's top speed of 230 marked red), the traction force dial (-150 to 300 kN, from about 440 t times the
eased acceleration and the running resistance; braking under zero; held at zero for 3 s after the cab comes on), the distance bar between them (the distance to the
next stop, to 4,000 m), the large display (the four traction motors' force as bars, the line and destination, the time,
the speed and force), and the ETCS DMI as the Cityjet's, its dial now a linear one to 250 km/h for a train faster than
180 (`dialMax`, numbered every 50; ERA's own 250 km/h dial not checked). The Railjet's room (`rjRoom`): per car by its place from the cab car (the cab car with
its cab's bulkhead 2.6 m behind the nose, its doors 1.9 m from the inner end and 5.65 m from the nose, Business and a
little First; First; the restaurant car with its counter and tables in bays; Economy two and two in rows facing ahead; the end
car beside the locomotive with one door, away from it), light grey walls, the white ceiling's light bands, dark green-grey
seats with light grey head covers, the luggage racks over the windows, the blue displays over the cars' end doors, no
poles or straps; the gangways' openings 1.10 by 1.96 m (de.wikipedia). A locomotive has no room: its section is left
empty (`none`), the car beside it ends at its wall. The eye standing in the aisle 1.55 m over the floor (seated, the
high backs hide the car). New in the room builder: `none`, per module `first`, `facing`, `tables`, `bar`; per family
`poles: false`, `straps: false`, `racks`, `backTop`, `c.head`, `gangway.fit` (the end frames' opening the gangway's
own); the families of before unchanged. Business (December 2026): the cab car's six compartments as de.wikipedia gives
them ("zwei Vierer-, zwei Dreier- und zwei Einer-Abteile", the 16 Business seats all in the cab car, which has 27
seats), from the door behind the cab toward the inner end: four, four, three, three, one, one (the order and the
lengths, 2.05 m for four or three and 1.3 m for one, estimated: no plan or photo of the compartments was found with a
free licence); the corridor along the right as seen from the nose, 0.75 m wide; glass walls to the corridor with a
0.65 m door opening in each and glass partitions over a low panel, dark frames; four seats two facing two over a
table, three two facing one at the window, one at the window facing its table; then First two and one, four rows
(11 seats, one place free), the space by the inner door left empty. Room builder: per module `compartments`
([from, to, seats], from the module's back) and `corridor` (1 left, -1 right), per family `corridor` (its width);
`scripts/cabs.html?room&reye=part,fromBack,right` puts the eye elsewhere in the room
(`?room&f=railjet&reye=0,9,0.9` looks along the corridor). The Taurus and seven cars as a room now 17,942 triangles
(the earlier families' rooms unchanged: Flexity 4,450, ULF 6,474, V 14,080, Citaro G 3,996, Cityjet 9,082). Measured (headless Chromium, software GL, 390 x 844 at two device pixels, the
real clock on Monday 7 December about 11:20, every long-distance and REX train around Wien drawn as the type): from the
cab car (a REX 63 to Fertőszentmiklós), the cab 2,296 triangles, built in about 0.6 s; a quiet ride of 5 s drew it from
its cache (27 copies, no straight draw), 0.57 ms of JavaScript a frame with the live pages painted about 19 times a
second while it moved (the dials every 0.1 to 0.15 s, the DMI's clock every second); a drag of 240 pointer moves drew it
straight once a frame (242 in 243 frames) and into the cache once after. From the Taurus (a REX 7 to Wolfsthal) the
same cab; its room (a Taurus and seven cars) 17,714 triangles, of which 5,210 drawn looking ahead from the second car,
0.11 ms of JavaScript a frame. From the cab car's end (an EC to Bohumín, the eye in the fourth car) the room 17,986 triangles, 10,954
drawn looking ahead through the restaurant and First to the cab car, 0.06 ms. The earlier families' rooms render as
before (scripts/cabs.html?room: Flexity 4,450, ULF 6,474, V 14,080, Citaro G 3,996, Cityjet 9,082 triangles, the
same on the commit before). The cab in a tunnel, checked now (it was not for the Cityjet): an S45 drawn as a Cityjet
ridden from 310 m before the tunnel on its way to Hütteldorf (picked by the tunnel's place along its course: the test
hook `__vehPattern` now also gives `under`), 81 s in the cab, then 53 s underground with the cab off (3 cab frames, all
in the second it went in; the switch hidden, the field of view back from 84 to 37 degrees, the train drawn, the view
from above), then the cab on again at the portal (26 s, to the end of the test). A test with a fake clock (13:20) showed no
city vehicles: not a fault of the page. Wien's own vehicles are drawn from the Wiener Linien's real times only (a
timetable trip waits until a reading lists it, see `refreshLive`), and the readings are of the real time, so with
the page's clock an hour ahead no trip is ever matched and none is drawn (until three minutes of failed readings,
which never come while the readings answer). The trains have no readings here and run on any clock (checked: 16
trains on the real clock, 19 at 13:20 the same day and 19 at 13:20 the next day, with the Date replaced or with
Playwright's `page.clock.setSystemTime`). A visitor whose device clock is that far off would see no Wiener Linien
vehicles either (left as it is: a question for the owner).
A test that fakes the clock sets `window.__vehPlanOnly = true` too (the timetable's vehicles only, as
scripts/test_hit.mjs and scripts/test_spacing.mjs do): then 69 city vehicles at 13:20
(the city's middle at zoom 14; none without it). A ride started from a link while the train is underground (an S45
to Handelskai drawn as a Cityjet, 740 m before the portal, the link with `mitfahren` and `fahrersicht` opened by a
reload): from above for the 35 s underground, then the cab on at the portal (the switch shown, the field of view
84 degrees) to the end of the test, 105 s; so the cab does come after surfacing. The one ride seen without it (a
CJX 9 into Wien Hauptbahnhof, ended 27 s after the portal) is most likely its type: the CJX 9 is drawn as a KISS
(six or four cars), a double-deck set with its cab car in front or one with a Taurus in front (site/trains.mjs), and
only the last of these has a cab; the others keep the view of before, in a tunnel or not.

A ride along ends 3 s after its vehicle is gone (no place for it in vehicles.mjs `ride()`). A vehicle on its way was
taken off the map when a reading made it later than the time it had been on its way: the first reading of a trip
drawn by the timetable, of the trip a vehicle turned into at its terminus or from a station's departures, or one
reading five minutes off, saying it still waits at its first stop. It was gone until its late time came, and the ride
with it, a few seconds after the vehicle had left the stop where it waited. A trip drawn in the last minute
(`onItsWay`) now stands at its first stop until then, in the drawing and in `pose()`/`where()`. Checked by
scripts/test_ride.mjs (a phone, the timetable at three times the pace, a reading via `__vehLate`; failing before).

Talent (December 2026): riding a train drawn as a Talent (4024, 4124, 4023, alone or coupled) in the driver's view,
the view is from its cab, the driver right of the cab's middle (`mid`, as the bus's on the other side). Live: the speed
gauge (the Taurus's page to 160 km/h, `gauge`), the two brake gauges (the Cityjet's page), the vehicle's display (the
Taurus's motor bars), the radio's small display, the second display with the stops ahead. The passenger room
(added the same day), as refitted in the Cityjet's colours (the model's livery), after "Mürzzuschlag - interior of
Bombardier Talent 4024 047 unit" (Andrzej Otrębski), "Bahnhof Payerbach-Reichenau" 023 (Bybbisch94, Christian
Gebhardt) and "Interior of S1 Vorarlberg" (JIP), all CC BY-SA 4.0 on Wikimedia Commons ("ÖBB 4024 interior"; the
category also has the first fit's blue seats): red seats with high backs (1.22 m) over dark grey, two abreast each
side in facing bays, light grey walls, a grey ceiling with its light bands, the luggage racks over the windows with
their red edge, orange-red poles at the doors only (none at the seats, no straps: the room builder's new `poles:
"doors"`; the racks' own colours `c.rack`, `c.rackEdge`), the display over each car's end. The cars and doors as the
exterior model has them (site/trains.mjs: end cars 18.53 m with a door each side 6.5 m from the joint, middle cars
14.45 m with doors 4.5 m from each end); the end cars told by their length (over 16.5 m: the Cityjet's test, the
shorter car the end one, would not do), the cab's bulkhead 3.3 m behind the nose (estimated), the floor level at
0.59 m over the rail (the raised parts over the bogies not drawn); laid out by eye, not solved. Coupled units: a car
whose neighbour is another unit's end car ends at its cab's bulkhead. The eye standing by the second car's back
doors (2.2 m over the rail), looking ahead to the cab. Riding an S80 drawn as a Talent: the room 5,820 triangles,
2,904 drawn, 0.04 ms of JavaScript a frame. The earlier families' rooms unchanged. Measured (headless Chromium, software GL, 390 x 844 at two device pixels, the real clock, an S60 drawn as a
Talent into Wien Hauptbahnhof): the cab 2,321 triangles, built in about 0.6 s; a quiet ride of 5 s from its cache (22
copies, no straight draw), 0.58 ms of JavaScript a frame with the gauges painted while it braked; a drag of 240 pointer
moves drew it straight once a frame (247 in 248 frames) and into the cache once after.

E2 (December 2026): riding a tram drawn as an E2 with its c5 (Wien's own) in the driver's view, the view is from its
cab, the driver left of the middle (`mid` -0.45), the right half of the front open to the passengers behind the
orange partition (the shell reaches back past the first door; the driver's own back wall across the left half). Live:
the IBIS keypad's display (the Flexity's page: line, route, stops). The switch leads to the room of the E2 and its c5.
Room builder: `c.winPost` (the windows' posts and sill in their own colour). Measured (headless Chromium, real GPU,
390 x 844 at two device pixels, the real clock, a tram on line 1 drawn as an E2): the cab 2,660 triangles, a quiet
ride of 5 s from its cache at 0.02 ms of JavaScript a frame, a drag of 240 pointer moves drawn straight in 243 of 244
frames and into the cache once after; the room (line O) 5,090 triangles, 2,652 drawn, 0.01 ms. The earlier families'
rooms unchanged.

# Switzerland's trains (December 2026)

From the timetable year's GTFS of opentransportdata.swiss (docs/trains-europe.md), modelled in `site/trains.mjs`, Bogen
page "Züge Europa", section Switzerland. Sizes [C1] to [C5] (EPFL's dimensioned type sketches, the makers' sheets, DB's
rescue sheets for the Giruno; Wikipedia as a cross-check): Re 460 18.5 m with eight IC2000 double-deck cars of 26.80 m
(232.9 m; the formation varies), 2.825 m wide, 4.595 m high, doors 6.3 and 20.5 m from a car's end; FV-Dosto RABe 502
8 cars 200.6 m (end cars 25.6 m, middle 24.9 m), 4 cars 101.0 m, 2.80 m, 4.59 m, doors 1.6 m (end car 9.48 and 18.88 m
from the tip), a pantograph on each end car; ICN RABDe 500 7 cars 188.8 m (end cars 27.05 m), 2.83 m, 3.95 m,
pantographs on cars 3 and 5; FLIRT RABe 521 / 523 4 cars on shared bogies, 74.08 m (end cars 20.94 m, middle 16.10 m),
2.88 m, 3.85 m, floor 0.60 m; Giruno and Astoro as above. SBB white, dark window bands, the red front; red doors on the
double-deck trains, dark ones on the FLIRT. Which type: by SBB's line and category, estimates from the lines' usual
stock (not counted): IC2 and IC21 Giruno; IC5 and IC51 ICN; IC1 and IC3 IC2000 60 %, FV-Dosto 40 %; other IC the
IC2000; IR FV-Dosto 60 %, IC2000 40 %; RE and PE FLIRT 70 %, FV-Dosto (4 cars) 30 %; S and R FLIRT; EC to München the
Astoro, else the Giruno. Not modelled: the Regio-Dosto (RABe 511), the DTZ (RABe 514), the EW IV coaches, the
narrow-gauge railways.

C1. EPFL, type sketches of SBB rolling stock (dims research 2026-12-07)
C2. de.wikipedia, SBB Re 460, SBB IC2000: https://de.wikipedia.org/wiki/SBB_Re_460 , https://de.wikipedia.org/wiki/IC2000
C3. de.wikipedia, SBB RABe 502 (FV-Dosto): https://de.wikipedia.org/wiki/SBB_RABe_502
C4. de.wikipedia, SBB RABDe 500 (ICN): https://de.wikipedia.org/wiki/SBB_RABDe_500
C5. Stadler, FLIRT data sheets; de.wikipedia, SBB RABe 521: https://de.wikipedia.org/wiki/SBB_RABe_521

# France's and Eurostar's trains (December 2026)

From SNCF's timetable and Eurostar's (docs/trains-europe.md), modelled in `site/trains.mjs`, Bogen page "Züge Europa",
section France. Neither timetable names the rolling stock: the type by SNCF's service (the stop points' ids: TGV INOUI,
OUIGO, Intercités, Intercités de nuit, Lyria, ICE), Eurostar's agency (the Channel trains or the continental ones) and
the route. Sizes [F1] to [F5]; "estimate" where no source gave the number.

| Type | Cars, length over couplers | Width, roof, floor | Doors | Notes |
|---|---|---|---|---|
| TGV Duplex / Euroduplex (2N2) [F1] [F6] | 2 power cars 22.15 m, end trailers 21.845 m, 6 trailers 18.70 m on shared bogies: 200.19 m (SNCF's Euroduplex brochure: "200 mètres") | trailers 2.904 m, power cars 2.814 m; trailers 4.318 m (en.wikipedia, referenced: 4.303 m), power cars 4.10 m; lower deck about 0.6 m (estimate) | one a side per trailer, at its stairs' end (SNCF's seat plans) | inOui, OUIGO and Lyria the same sets; two coupled 400 m |
| TGV M (Avelia Horizon) [F2] | 2 power cars about 18.15 m, 7 double-deck trailers about 24.0 and 23.53 m: about 202 m (car lengths estimates) | 2.90 m, 4.32 m, entrance 430 to 617 mm | one wide door a side per trailer on the lower deck (estimate) | in service Paris to Marseille since November 2026, 13 sets by its end |
| Eurostar red sets (ex Thalys PBKA, PBA) [F3] | the TGV Réseau: power cars and trailers as the Duplex, single deck, 200.19 m | 2.904 m, about 3.42 m, floor about 1.1 m (estimate) | one a side per trailer | PBKA to Köln and Dortmund (15 kV), PBA with them to Brussels and Amsterdam |
| Eurostar e320 (Velaro, class 374) [F4] [F7] | 16 cars, 400 m (Siemens' sheet); end cars 25.7 m (en.wikipedia), the others 24.9 m from the total (en.wikipedia's 24.2 m add up to 390.2 m only) | 2.95 m, 3.89 m, 1.25 m (Velaro, estimate) | one a side per car | four pantographs; the e300 (class 373) not drawn |
| Intercités: BB 26000 and Corail [F5] | 17.71 m over buffers (en.wikipedia, referenced) and 7 coaches of 26.40 m (fr.wikipedia) | 2.825 m, 4.05 m | at both ends of a coach | the night trains 9 couchettes; OUIGO Train Classique the same coaches |
| Coradia Liner B 85000 [F5] | 6 cars on shared bogies, 109.98 m (fr.wikipedia, Régiolis; the split into 20.0 m end and 17.5 m middle cars estimated) | 2.85 m, 4.295 m, 0.6 m | one a side per car | Intercités Bordeaux to Marseille, Nantes to Bordeaux and Lyon, Paris to Troyes and Mulhouse |

Liveries as colour zones, no logos (estimates by eye): inOui (SNCF's Carmillon) pearl grey over a dark grey lower band;
OUIGO sky blue over pink; Lyria white over red; the red sets burgundy with a silver roof and a grey band; the e320 white
over navy; Intercités light grey over the Intercités blue (the night trains darker).

Which type (`pickFr`, estimates, not counted): TGV INOUI a Duplex, one set or two coupled, half and half; Paris to
Marseille 25 % the TGV M, 35 % one Duplex, 40 % two; to Stuttgart, München and Frankfurt (DB's lines 83 and 82 by
Strasbourg) the Euroduplex: where SNCF's timetable is in the build the category is SNCF's (a merged line 82 train SNCF
calls TGV is one), else line 83 the Euroduplex and line 82 by Strasbourg half and half with DB's Velaro D (until now all
of them were drawn as the Velaro D); SNCF's ICE Paris to Frankfurt by Saarbrücken DB's Velaro D; Lyria the Euroduplex in
its colours (70 % one, 30 % two); OUIGO the Duplex in its colours, from Paris Austerlitz and Bercy the Corail coaches;
Intercités by Clermont, Limoges and Toulouse (POLT) the BB 26000 with Corail, the other lines the Coradia Liner;
Intercités de nuit the couchettes; Eurostar's Channel trains the e320, the continental ones to Germany the PBKA (20 %
two coupled), to Brussels and Amsterdam the PBA 45 %, PBKA 40 %, two coupled 15 %. Not modelled: TGV Réseau and
Atlantique sets still in inOui service (drawn as Duplex), the e300, the Intercités Oxygène (CAF, not in service yet).

F1. fr.wikipedia, TGV 2N2 (length, width, height, fleet): https://fr.wikipedia.org/wiki/TGV_2N2 ; car lengths from the TGV Duplex's (22.15, 21.845, 18.70 m), adding up to the 200.19 m
F2. en.wikipedia, Avelia Horizon: https://en.wikipedia.org/wiki/Avelia_Horizon ; Euronews 6 Nov 2026, the TGV M's first service: https://fr.euronews.com/2026/11/06/sncf-le-tgv-m-nouveau-train-a-grande-vitesse-enfin-sur-les-rails
F3. en.wikipedia, Thalys PBKA (formation, 200 m, PBA): https://en.wikipedia.org/wiki/Thalys_PBKA
F4. en.wikipedia, British Rail Class 374 (16 cars, 25.7 and 24.2 m): https://en.wikipedia.org/wiki/British_Rail_Class_374
F5. en.wikipedia, SNCF BB 26000 (17.71 m, 3.026 m, 4.270 m, referenced); fr.wikipedia, Voiture Corail (26.40 m), Régiolis (109.98 m, 2.850 m, 4.295 m)
F6. SNCF, TGV Euroduplex brochure and seat plans: https://www.seat61.com/reference/trainseatplans/TGV-duplex-seat-plan.pdf
F7. Siemens Mobility, Velaro e320 sheet (16 cars, 400 m): https://assets.new.siemens.com/siemens/assets/api/uuid:530a948e-46a5-4dec-865f-7d861f468cee/velaro-e320-en.pdf

# Finland's trains (December 2026)

From Fintraffic's timetable (docs/trains-europe.md), modelled in `site/trains.mjs`, Bogen page "Züge Europa", section
Finland. On the 1,524 mm gauge, the cars 3.2 m wide. Sizes [N1] to [N5]; "estimate" where no source gave the number.

| Type | Cars, length over couplers | Width, roof, floor | Doors | Notes |
|---|---|---|---|---|
| Pendolino (VR Sm3) [N1] | 6 cars, 158.90 m over couplers (de, fi and en.wikipedia; the car split, end cars 27.15 m and middle 26.15 m, not found: estimate) | 3.2 m, 3.73 m, 1.27 m | one a side near one end of each car (estimate) | pantographs on the two middle cars |
| FLIRT (HSL Sm5) [N2] [N6] | 4 cars on shared bogies, 75.2 m (HSL's sheet; the car split estimated) | 3.2 m, 4.4 m, 0.6 m (1.12 m over the bogies) | 1.3 m doors, six a side: one per end car, two per middle car (HSL's sheet) | HSL's purple |
| Sm4 (CAF) [N3] | 2 cars of 26.45 m | 3.24 m, 4.4 m, 0.58 m | four a side | a pantograph on each car |
| Sm2 (Valmet) [N4] | motor car and driving trailer of 26.625 m: 53.25 m | 3.2 m, 3.9 m, about 1.1 m (estimate) | two a side per car (estimate) | white with a green lower band |
| InterCity double-deck (Ed, Eds, Edfs, the cab car Edo) [N5] | 26.40 m each; behind an Sr3 (Vectron, about 19 m) or an Sr2 (about 18.96 m: estimates) | 3.2 m, 5.2 m, entrance 550 mm | near both ends of the lower middle (estimate) | the night trains' double-deck sleepers the same body |

Which type (`pickFi`, estimates, not counted): S (VR's Pendolino, built as the category PEN, signed S) the Sm3, 30 %
two coupled; IC the Sr3 with six Ed coaches and the Edo cab car (half with the cab car in front) 70 %, the Sr2 30 %; P
(the night trains, category PYO) the Sr2 with sleepers; HSL's commuter lines (category HL, the line its letter) the Sm5
(one or two), on the R, Z, D and T 40 % the Sm4; the regional trains (H, HDM) the Sm4 60 %, the Sm2 40 %. Not modelled:
the Dm12 railbus (HDM lines: drawn as an Sm4), the Sm6 (Allegro, out of service), the single-deck blue coaches.

N1. en.wikipedia, VR Class Sm3: https://en.wikipedia.org/wiki/VR_Class_Sm3
N2. en.wikipedia, VR Class Sm5: https://en.wikipedia.org/wiki/VR_Class_Sm5
N3. en.wikipedia, VR Class Sm4: https://en.wikipedia.org/wiki/VR_Class_Sm4
N4. en.wikipedia, VR Class Sm2: https://en.wikipedia.org/wiki/VR_Class_Sm2
N5. Škoda Group, double-deck passenger cars (Finland) sheet: https://admin.skodagroup.com/wp-content/uploads/2024/09/DOUBLE-DECK-COACHES-EN.pdf
N6. HSL, Sm5 trains and maintenance: https://www.hsl.fi/sites/default/files/uploads/sm5_trains_and_maintenance_0.pdf

# Norway's trains (December 2026)

From Entur's timetables of Vy, Flytoget, Go-Ahead Norge and SJ Nord (docs/trains-europe.md), modelled in
`site/trains.mjs`, Bogen page "Züge Europa", section Norway. Sizes from [O1] to [O4]; the car splits mostly estimates.

| Type | Cars, length over couplers | Width, roof, floor | Doors | Notes |
|---|---|---|---|---|
| Class 73 (Adtranz "Signatur", tilting) [O1] | 4 cars: end cars 27.9 m, middle cars 26.32 m, 108.44 m (no.wikipedia; en.wikipedia 108.48 m) | about 3.07 m (estimate), 3.7 m (no.wikipedia), about 1.2 m (estimate) | near both ends of the end cars, one in the middle cars (estimate) | Vy, Go-Ahead (Sørlandsbanen), SJ Nord (Dovrebanen) |
| Class 74 / 75 (Stadler FLIRT) [O2] [O3] | 5 cars on shared bogies, 105.5 m (no and de.wikipedia; Stadler's sheet of the same FLIRT Nordic for MTR Express; the split, end cars 23.2 m and middle 19.7 m, estimated) | 3.2 m, 4.38 m, 0.8 m (1.18 m over the bogies) | one in the end cars, two in the middle cars | Vy; Go-Ahead's FLIRT on Jærbanen in its colours |
| Class 76 (FLIRT with a power car) [O2] | the Class 74 and a short diesel power car (about 4 m: estimate) | as the 74 | as the 74 | SJ Nord, Trønderbanen, Meråker and Røros lines |
| Flytoget Class 78 (CAF Oaris) [O4] | 4 cars, 102.25 m (CAF); cab cars 26.55 m and middle cars 24.575 m scaled from the Oaris brochure's 26.7 and 24.7 m | 2.954 m, 3.89 m (the Oaris brochure), 1.26 m (de.wikipedia) | two a side per car (estimate) | |
| El 18 and coaches | 18.5 m over buffers (no, de and en.wikipedia) and 7 coaches of about 26.5 m (estimate) | 3.0 m, 4.05 m | at both ends of a coach | Bergen line (F4), Flåm (R45), with Go-Ahead and SJ Nord too |
| Di 4 and coaches | 20.8 m (no and en.wikipedia; de.wikipedia 20.96 m) and 5 coaches (estimate) | as above | as above | Nordlandsbanen (F7), Raumabanen (R65) |

Which type (`pickNo`, by the line, which also names the operator; estimates, not counted): Flytoget's FLY1 and FLY2 the
Class 78; Go-Ahead's F5 half Class 73, half El 18 with coaches, R50 the Class 73, L5 the FLIRT; SJ Nord's F6 half and
half as Go-Ahead's, F7 and R65 the Di 4 with coaches, R60 and R70 to R75 the Class 76; Vy's F4 and R45 the El 18 with
coaches, R40, L4, RE20, RX20 and F1 the Class 73 (30 % two), the other RE and RX two Class 74 half the time, the L and R
lines the Class 74/75 (40 % two). Not modelled: the Class 72, the Class 93 diesel (R65: drawn as the Di 4), Vy Tåg's
Swedish trains (drawn as Vy's).

O1. en.wikipedia, NSB Class 73: https://en.wikipedia.org/wiki/NSB_Class_73
O2. en.wikipedia, NSB Class 74 (Classes 74, 75, 76): https://en.wikipedia.org/wiki/NSB_Class_74 ; no.wikipedia, Type 73, 74, 75
O3. Stadler, FLIRT for MTR Express (105,500 mm, 3,200 mm, 4,380 mm): https://www.stadlerrail.com/api/docs/x/dcf633deef/flirt-200_mtr_en.pdf
O4. CAF, Flytoget project page (102,250 mm): https://web.archive.org/web/20211018110717/https://www.caf.net/de/productos-servicios/proyectos/proyecto-detalle.php?p=276 ; CAF, Oaris brochure: https://admin.cafmobility.com/uploads/caf_alta_velocidad_oaris_flytoget_6f8a6cba6f.pdf

# Spain's long-distance trains (December 2026)

From Renfe's long-distance timetable (docs/trains-europe.md), modelled in `site/trains.mjs`, Bogen page "Züge Europa",
section Spain. The product (AVE, AVLO, AVANT, Euromed, Intercity) from the route's name; no rolling stock in the data.
Sizes from Renfe's fleet sheets [E1] where they exist, else Wikipedia.

| Type | Cars, length over couplers | Width, roof | Notes |
|---|---|---|---|
| AVE S-103 (Siemens Velaro E) [E1] | 8 cars, 200 m: end cars 25.675 m, the others 24.775 m | 2.95 m, 3.89 m | on the e320's Velaro body |
| AVE S-100 (Alstom) | 2 power cars of 22.13 m, trailers 21.845 and 18.70 m: 200.15 m (en.wikipedia) | 2.904 m, 4.28 m | on the TGV Réseau meshes (200.19 m) |
| AVE S-112 (Talgo 350) [E1] | 2 power cars, 10 Talgo cars of 13.14 m and 2 end cars of 13.89 m: 200 m (the power cars 20.41 m from the total; the sheet rounds them to 20 m) | power cars 2.96 m and 4.0 m, cars 2.942 m and 3.365 m, floor 0.756 m | the long "pato" nose |
| Alvia S-130 / S-730 (Talgo) [E1] | power cars 20.749 m, 9 Talgo cars of 13.14 m and 2 end cars of 12.20 m: 184.158 m (the S-730 186 m with its generator vans, not drawn apart) | power cars 2.96 m and 4.03 m, cars as the S-112, floor 0.76 m | no doors on the end cars |
| Avlo S-106 (Talgo Avril) | 2 power heads and 12 wide cars, 201.8 m (en.wikipedia; the split estimated) | 3.2 m (Railway Gazette) | violet |
| Avant S-104 / S-114 (Alstom) [E1] | 4 cars: end cars 27.6 m, middle 25.9 m, 107.1 m | 2.92 m, 4.123 m, floor 1.25 m | the Class 73's nose and doors |

Which type (`pickEs`, estimates, not counted): AVE Madrid to Barcelona S-103 60 %, S-112 40 %; to Sevilla, Málaga and
Granada S-100 50 %, S-112 30 %, S-103 20 %; to Valencia, Alicante and Murcia S-112 60 %, S-100 40 %; to France the S-100;
elsewhere S-103 and S-112 40 % each, S-100 20 %; AVLO the S-106; AVANT the S-104; Euromed S-100 60 %, Alvia 40 %;
Intercity the Alvia. Not modelled: the S-102 (drawn as the S-112, the same train), the S-120 / S-121, the S-114 apart,
Media Distancia and Cercanías (not in the build yet), Iryo and Ouigo España (no open timetable).

E1. Renfe's fleet sheets (renfeofamerica.com, Renfe's subsidiary; they write mm where they mean m): S-103 https://renfeofamerica.com/es/en/renfe-world-wide/fleet-of-trains/s-103 , S-102 / S-112 .../s-102-112 , S-130 .../s-130 , S-104 .../s-104

# Ireland's trains (December 2026)

From the NTA's GTFS of Irish Rail (docs/trains-europe.md), modelled in `site/trains.mjs` with `emu` (a multiple unit
from its totals: car lengths, width, height, floor, door places), Bogen page "Züge Europa", section Ireland. All sizes
from en.wikipedia (the 22000's and 8100's with references): 22000 InterCity railcars (Hyundai Rotem, not CAF: end cars
23.2 m, middle 22.4 m, 2.84 m wide, 3.985 m high; Rotem's own page 23.2 x 2.84 x 4.005 m; floor 1.1 m estimated; 3, 5 or
two 3-car sets), DART 8100 (2-car units of 2 x 20.49 m, 2.9 m wide; two or four coupled; the 8500 to 8520 are 4-car
units, drawn as two 8100), 29000 commuter railcars (CAF: 4 cars, 81.46 m, 2.9 m wide, 3.985 m high), the Enterprise
(a 201, 20.955 m, 2.64 m wide, and seven De Dietrich coaches of about 23.2 m: their length not found, estimate). Irish Rail green below and silver; the DART its green; the Enterprise grey over navy. Which type (`pickIe`): DART
two units 40 %, four 60 %; InterCity to Cork the 22000 of 6 or 5 cars, the other InterCity 3 cars 50 %, 6 cars 30 %, 5
cars 20 %; Dublin to Belfast the Enterprise; the commuter trains the 29000 70 %, a 3-car 22000 30 %. Not modelled: the
2600 and 2800 railcars, the new DART+ (Alstom), NI Railways' own trains (not in this feed).

# Luxembourg's trains (December 2026)

From the national GTFS on data.public.lu (docs/trains-europe.md): CFL's RE, RB and IC drawn as CFL's KISS (the 2300,
on the KISS meshes as the IC 37 in Germany); the 2200 (Alstom's Régio 2N) and the TER's Régio 2N from Metz are not
modelled and drawn as the KISS too (estimate); the TGV from Paris as SNCF's Duplex (`pickFr`).
