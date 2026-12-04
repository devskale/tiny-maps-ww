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
| Tram ULF A / A1 (1997-2015) | see line assignment | 5 car-body modules, 24.21 m; width 2.40 m; height 3.615 m [11]; wheels and vertical motors in 4 narrow portals between the modules [11] | 1 double door per module, 5 [11]; right side only (unverified) | Dark windows, graphite surround (model photo [14]) | Black rounded front, large windscreen, light grey cap (model photo [14]); Porsche Design [11] | Most auxiliaries on the roof [11]: light grey boxes; single-arm pantograph behind the cab (model photo [14]) | Red, grey-black and white like Flexity [15]; model photo [14]: graphite sides, red band low on the body, light grey portals and roof |
| Tram ULF B / B1 | see line assignment | 7 modules, 35.47 m, 6 portals [11]; rest as A | 7 double doors [11] | as A | as A | as A | as A |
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
