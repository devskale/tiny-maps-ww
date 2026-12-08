// The map's sources, as data: what the "Quellen" panel shows (docs/sources.md is not needed: this file is the list).
// Every source the map uses, grouped, each with what it gives here, its licence and the credit its licence asks for.
// Bogen "tiny vienna", page "Quellen". No DOM here: the panel module renders it, the legal pages can be checked
// against it.
//
// The fields of a source:
//   id      unique, stable
//   group   one of GROUPS
//   name    the source's own name (never translated)
//   href    its page (opens in a new tab)
//   what    what it gives on this map, in German: a key of the translation tables (i18n.js EN, scripts/i18n/source.json,
//           site/i18n/<lang>.json ui)
//   lic     { name, href }: the licence as it calls itself (never translated, except the word "Gemeinfrei", see
//           TRANSLATED_LICENCES); null for a service without one of its own
//   credit  the attribution its licence or terms require, word for word: never translated and never passed through
//           translatePage. null where the name and licence are the whole credit. OpenStreetMap's is the one exception:
//           OSM asks for "© OpenStreetMap contributors" in the reader's language (creditKey)
//   logo    an image that must be shown with it (E-Control: their logo as a link to www.e-control.at)
//   when    when it belongs to "what you see on the map now", any of (an empty list: only under "Alle Quellen"):
//             "always"           every page and look
//             "world"            the world page (maps.nenaj.at/ and the countries' and capitals' pages)
//             "austria"          an Austrian page (Austria, its cities) or the world page over Austria
//             "city:<slug>"      the page of that city, or its live vehicles on the map (vehCity)
//             "mini"             the Miniatur look is on; "mini:at", "mini:wien", "mini:s2", "mini:bm": that picture is
//                                on the screen (miniatur.mjs onSources, app.js miniSrc); "mini:nat" see NATIONAL
//             "trains", "air", "charge", "radar", "bkm"   that layer is on the map (charge: E-Control's status dots,
//                                charging.mjs mapCredit; bkm: Vienna's building model)
//             "route"            a route is planned or a navigation runs
//             "lang:<code>"      the page's language (its voice)
//             "voice"            spoken announcements exist for the page's language (i18n.js HAS_VOICE)
//             "asr"              the voice search has a model for the page's language (app.js asrModel)
//   only    the source is listed at all only there: "world" (not on the Austrian pages), "austria" (not on the world's)
//
// Three lists are filled at runtime, as the map knows them:
//   - the train timetables: trains.sources (rail.mjs, from SOURCES.txt's build); RAIL_FALLBACK until they are loaded
//   - the countries' aerial photos: miniatur.mjs NATIONAL (credit: n.credit, full: n.full, href: n.href), "mini:nat"
//     for those whose id is in miniSrc.nat
//   - the cities' live transit: site/data/feeds.json (credit, licence) for the city on the screen

export const GROUPS = [
  { id: "karte", name: "Karte", icon: "map" },
  { id: "suche", name: "Adressen und Suche", icon: "map-pin" },
  { id: "routen", name: "Routen", icon: "route" },
  { id: "oeffis", name: "Öffis und Züge", icon: "tram-front" },
  { id: "flug", name: "Flugzeuge", icon: "plane" },
  { id: "laden", name: "Ladestationen", icon: "plug-zap" },
  { id: "luft", name: "Luftbilder", icon: "image" },
  { id: "stimme", name: "Stimmen und Sprache", icon: "audio-lines" },
  { id: "schrift", name: "Schriften und Icons", icon: "type" },
  { id: "idee", name: "Idee", icon: "lightbulb" },
];

const CC_BY = { name: "CC BY 4.0", href: "https://creativecommons.org/licenses/by/4.0/" };
const CC0 = { name: "CC0", href: "https://creativecommons.org/publicdomain/zero/1.0/" };
const ODBL = { name: "ODbL", href: "https://opendatacommons.org/licenses/odbl/" };
const NLOD = { name: "NLOD 2.0", href: "https://data.norge.no/nlod/en/2.0" };
const OGL3 = { name: "OGL v3.0", href: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" };
const PD = { name: "Gemeinfrei", href: "https://creativecommons.org/publicdomain/mark/1.0/" };
const APACHE = (file) => ({ name: "Apache-2.0", href: `/licenses/${file}` });
const MIT = (file) => ({ name: "MIT", href: file.startsWith("http") ? file : `/licenses/${file}` });
// (licence names that are words rather than names: translated like any other text)
export const TRANSLATED_LICENCES = new Set(["Gemeinfrei"]);
// Stadt Wien's open data asks for this credit (data.wien.gv.at terms of use, docs/charging.md)
const WIEN = "Datenquelle: Stadt Wien – data.wien.gv.at";

export const SOURCES = [
  /* ---------- Karte ---------- */
  { id: "osm", group: "karte", name: "OpenStreetMap", href: "https://www.openstreetmap.org/copyright",
    what: "Straßen, Gebäude, Orte und Haltestellen", lic: ODBL, credit: null, creditKey: "OpenStreetMap-Mitwirkende", when: ["always"] },
  { id: "tiles", group: "karte", name: "OpenFreeMap, OpenMapTiles", href: "https://openfreemap.org/",
    what: "Die Kartenkacheln", lic: { name: "BSD-3, CC BY 4.0", href: "https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md" },
    credit: "©︎ OpenMapTiles", when: ["always"] },
  { id: "maplibre", group: "karte", name: "MapLibre GL JS", href: "https://maplibre.org/",
    what: "Zeichnet die Karte im Browser", lic: { name: "BSD-3", href: "/licenses/maplibre-gl.txt" }, credit: null, when: [] },
  { id: "naturalearth", group: "karte", name: "Natural Earth", href: "https://www.naturalearthdata.com/",
    what: "Länder, Küsten und Städte der Weltkarte", lic: PD, credit: null, when: ["world"], only: "world" },
  { id: "wien", group: "karte", name: "Stadt Wien", href: "https://data.wien.gv.at/",
    what: "Bezirke, Baustellen und Baukörpermodell in Wien", lic: CC_BY, credit: WIEN, when: ["city:wien", "bkm"] },
  { id: "polygon", group: "karte", name: "polygon-clipping", href: "https://github.com/mfogel/polygon-clipping",
    what: "Rechnet die Umrisse beim Größenvergleich", lic: MIT("polygon-clipping.txt"), credit: null, when: [] },

  /* ---------- Adressen und Suche ---------- */
  { id: "bev", group: "suche", name: "BEV, Adressregister", href: "https://www.bev.gv.at/Services/Produkte/Adressregister.html",
    what: "Adressen in Österreich, Koordinaten umgerechnet und ausgewählt", lic: { name: "CC BY 4.0", href: "https://creativecommons.org/licenses/by/4.0/deed.de" },
    credit: "©︎ Österreichisches Adressregister, Stichtagsdaten vom 01.10.2026", when: ["austria"] },
  { id: "photon", group: "suche", name: "Photon (komoot)", href: "https://photon.komoot.io/",
    what: "Ortssuche außerhalb Österreichs", lic: ODBL, credit: null, when: ["world"] },
  { id: "nominatim", group: "suche", name: "Nominatim", href: "https://nominatim.org/",
    what: "Adressen außerhalb Österreichs", lic: ODBL, credit: null, when: ["world"] },

  /* ---------- Routen ---------- */
  { id: "osrm", group: "routen", name: "FOSSGIS OSRM", href: "https://routing.openstreetmap.de/about.html",
    what: "Auto-, Rad- und Fußrouten", lic: ODBL, credit: null, when: ["route"],
    extra: { text: "Karte verbessern", href: "https://www.openstreetmap.org/fixthemap" } },
  { id: "radar", group: "routen", name: "OpenStreetMap", href: "https://github.com/marselnenaj/tiny-maps/blob/main/scripts/fetch_speedcams.py",
    what: "Radarstandorte in Österreich", lic: ODBL, credit: null, when: ["radar"], only: "austria" },

  /* ---------- Öffis und Züge ---------- */
  { id: "wl", group: "oeffis", name: "Wiener Linien", href: "https://www.wienerlinien.at/open-data",
    what: "Abfahrten, Störungen und Öffi-Routen in Wien", lic: CC_BY, credit: "Wiener Linien Open Data", when: ["city:wien"] },
  { id: "wmr", group: "oeffis", name: "WienMobil Rad", href: "https://www.wienmobilrad.at/",
    what: "Freie Leihräder in Wien", lic: CC0, credit: null, when: ["city:wien"] },
  { id: "hsl", group: "oeffis", name: "HSL", href: "https://www.hsl.fi/en/hsl/open-data",
    what: "Öffis in Helsinki, live", lic: CC_BY, credit: "©︎ HSL 2026, CC BY 4.0", when: ["city:helsinki"] },
  { id: "entur-oslo", group: "oeffis", name: "Entur", href: "https://developer.entur.org/",
    what: "Öffis in Oslo, live", lic: NLOD, credit: "Entur, NLOD", when: ["city:oslo"] },
  { id: "tfl", group: "oeffis", name: "Transport for London", href: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
    what: "Öffis in London, live", lic: { name: "TfL Open Data", href: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service" },
    credit: "Powered by TfL Open Data. Contains OS data ©︎ Crown copyright and database rights 2016 and Geomni UK Map data ©︎ and database rights 2019",
    when: ["city:london"] },
  { id: "bods", group: "oeffis", name: "Bus Open Data Service", href: "https://www.bus-data.dft.gov.uk/",
    what: "Busse in London", lic: OGL3, credit: null, when: ["city:london"] },
  // (the train timetables: one row per feed of trains.sources at runtime, RAIL_FALLBACK before; and this one, the
  // whole set's own licence and list)
  { id: "rail-set", group: "oeffis", name: "SOURCES.txt", href: "/data/rail-eu/SOURCES.txt",
    what: "Alle Zugfahrpläne mit Zeitraum, die Strecken auf OpenStreetMap gelegt", lic: { name: "ODbL", href: "https://github.com/marselnenaj/tiny-maps/blob/main/docs/trains-europe.md#licences" },
    credit: null, when: ["trains"] },

  /* ---------- Flugzeuge ---------- */
  { id: "adsbfi", group: "flug", name: "adsb.fi", href: "https://adsb.fi", what: "Positionen der Flugzeuge", lic: ODBL, credit: null, when: ["air"] },
  { id: "adsblol", group: "flug", name: "adsb.lol", href: "https://adsb.lol", what: "Positionen und frühere Flüge", lic: ODBL, credit: null, when: ["air"] },
  { id: "standing", group: "flug", name: "standing data", href: "https://github.com/vradarserver/standing-data",
    what: "Flugstrecken", lic: CC0, credit: null, when: ["air"] },
  { id: "avinor", group: "flug", name: "Avinor", href: "https://www.avinor.no/",
    what: "Ankünfte in Norwegen", lic: NLOD, credit: "Flydata fra Avinor", when: [] },
  { id: "noaa", group: "flug", name: "aviationweather.gov (NOAA)", href: "https://aviationweather.gov/",
    what: "Luftdruck an den Flughäfen", lic: PD, credit: null, when: [] },

  /* ---------- Ladestationen ---------- */
  // (E-Control's terms: their logo as an image link to www.e-control.at and "Datenquelle: E-Control" next to the data;
  // the liability text stands where the status is shown, charging.mjs LIABILITY)
  { id: "econtrol", group: "laden", name: "E-Control", href: "https://www.e-control.at/",
    what: "Status und Preise der Ladestationen in Österreich", lic: null, credit: "Datenquelle: E-Control",
    logo: { src: "/e-control.png", alt: "E-Control", width: 76, height: 20 }, when: ["charge"], only: "austria" },
  { id: "wien-laden", group: "laden", name: "Stadt Wien", href: "https://data.wien.gv.at/",
    what: "E-Ladestellen in Wien", lic: CC_BY, credit: WIEN, when: ["charge"], only: "austria" },

  /* ---------- Luftbilder (Miniatur) ---------- */
  { id: "basemap", group: "luft", name: "basemap.at", href: "https://basemap.at/",
    what: "Luftbilder von Österreich", lic: CC_BY, credit: "Datenquelle: basemap.at", when: ["mini:at"] },
  { id: "wien-ortho", group: "luft", name: "Stadt Wien", href: "https://data.wien.gv.at/",
    what: "Das Luftbild von Wien, ganz nah", lic: CC_BY, credit: WIEN, when: ["mini:wien"] },
  { id: "eox", group: "luft", name: "EOxCloudless 2016", href: "https://cloudless.eox.at/",
    what: "Satellitenbilder der ganzen Welt", lic: CC_BY,
    credit: "EOxCloudless 2016 https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)",
    when: ["mini:s2"], only: "world" },
  { id: "bluemarble", group: "luft", name: "NASA Blue Marble", href: "https://earthobservatory.nasa.gov/features/BlueMarble",
    what: "Die Erde von ganz weit oben", lic: PD, credit: "Blue Marble: NASA Earth Observatory, via NASA GIBS", when: ["mini:bm"], only: "world" },
  // (then one row per country of miniatur.mjs NATIONAL, only on the world page: name n.credit, href n.href, credit
  // n.full, what NATIONAL_WHAT, licence inside n.full)

  /* ---------- Stimmen und Sprache ---------- */
  { id: "tiny-voca-de", group: "stimme", name: "tiny-voca-de", href: "https://github.com/marselnenaj/tiny-voca-de",
    what: "Die deutsche Stimme der Ansagen", lic: APACHE("tiny-voca-de-NOTICE.txt"),
    credit: "Based on tiny-voca by Muhammed Nazeem (n4ze3m)", when: ["lang:de"] },
  { id: "vocos", group: "stimme", name: "Vocos", href: "https://github.com/gemelo-ai/vocos",
    what: "Der Klangfilter der deutschen Stimme", lic: MIT("vocos-LICENSE.txt"), credit: null, when: ["lang:de"] },
  { id: "tiny-voca-english", group: "stimme", name: "tiny-voca-english", href: "https://huggingface.co/oddadmix/tiny-voca-english",
    what: "Die englische Stimme der Ansagen", lic: APACHE("tiny-voca-english-NOTICE.txt"),
    credit: "tiny-voca-english by oddadmix, based on tiny-voca by Muhammed Nazeem (n4ze3m)", when: ["lang:en"] },
  { id: "tiny-voca", group: "stimme", name: "tiny-voca", href: "https://github.com/n4ze3m/tiny-voca",
    what: "Das Modell hinter beiden Stimmen", lic: APACHE("tiny-voca-LICENSE.txt"), credit: null, when: ["lang:de", "lang:en"] },
  { id: "cmudict", group: "stimme", name: "CMUdict", href: "https://github.com/cmusphinx/cmudict",
    what: "Die Aussprache der englischen Wörter", lic: { name: "BSD-2", href: "/licenses/cmudict-LICENSE.txt" }, credit: null, when: ["lang:en"] },
  { id: "homographs", group: "stimme", name: "Homograph data", href: "/licenses/homograph-data-LICENSE.txt",
    what: "Gleich geschriebene englische Wörter richtig aussprechen", lic: APACHE("homograph-data-LICENSE.txt"), credit: null, when: [] },
  { id: "antalia", group: "stimme", name: "Antalia", href: "https://huggingface.co/ozgurguler/piper-tr-antalia-medium",
    what: "Die türkische Stimme", lic: CC_BY, credit: null, when: ["lang:tr"] },
  { id: "gosia", group: "stimme", name: "gosia", href: "https://huggingface.co/rhasspy/piper-voices/tree/main/pl/pl_PL/gosia/medium",
    what: "Die polnische Stimme", lic: CC0, credit: null, when: ["lang:pl"] },
  { id: "marko", group: "stimme", name: "Marko", href: "https://huggingface.co/phantom9623/piper-serbian-tts",
    what: "Die Stimme für Kroatisch, Bosnisch und Serbisch", lic: MIT("piper-voices-NOTICE.txt"), credit: null,
    when: ["lang:hr", "lang:bs", "lang:sr", "lang:sr-Latn"] },
  { id: "moonshine", group: "stimme", name: "Moonshine", href: "https://github.com/moonshine-ai/moonshine",
    what: "Die Spracheingabe in der Suche, auf deinem Gerät", lic: MIT("moonshine-LICENSE.txt"), credit: null, when: ["asr"] },
  { id: "onnx", group: "stimme", name: "ONNX Runtime Web", href: "https://onnxruntime.ai/",
    what: "Lässt Stimmen und Spracheingabe auf deinem Gerät laufen", lic: MIT("onnxruntime-web-LICENSE.txt"), credit: null, when: [] },

  /* ---------- Schriften und Icons ---------- */
  { id: "barlow", group: "schrift", name: "Barlow Condensed", href: "https://github.com/jpt/barlow",
    what: "Die Schrift der Karte", lic: { name: "OFL 1.1", href: "/licenses/barlow-OFL.txt" }, credit: null, when: [] },
  { id: "yellowtail", group: "schrift", name: "Yellowtail", href: "https://fonts.google.com/specimen/Yellowtail",
    what: "Die Schrift der Bezirksnamen", lic: APACHE("yellowtail-LICENSE.txt"), credit: null, when: [] },
  { id: "lucide", group: "schrift", name: "Lucide", href: "https://lucide.dev/",
    what: "Die Icons", lic: { name: "ISC", href: "/licenses/lucide.txt" }, credit: null, when: [] },

  /* ---------- Idee ---------- */
  { id: "tinylondon", group: "idee", name: "tiny.london", href: "https://tiny.london/",
    what: "Idee und Farben nach tiny.london", lic: null, credit: null, when: ["always"] },
];

// the train timetables until trains.sources is loaded (as SOURCES.txt of 2026-12-07 lists them; trains.sources has the
// same fields: credit, licence, licence_url, source)
export const RAIL_FALLBACK = [
  { credit: "ÖBB-Personenverkehr AG", source: "https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
  { credit: "DELFI e.V., GTFS.de", source: "https://gtfs.de/en/feeds/de_fv/", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
  { credit: "SNCF Voyageurs", source: "https://transport.data.gouv.fr/datasets/horaires-sncf", licence: "ODbL 1.0", licence_url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  { credit: "Eurostar", source: "https://transport.data.gouv.fr/datasets/eurostar-gtfs-plan-de-transport-et-temps-reel", licence: "Licence Ouverte 2.0", licence_url: "https://www.etalab.gouv.fr/licence-ouverte-open-licence/" },
  { credit: "Fintraffic / digitraffic.fi", source: "https://www.digitraffic.fi/en/railway-traffic/", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
  { credit: "Entur", source: "https://developer.entur.org/stops-and-timetable-data", licence: "NLOD 2.0", licence_url: "https://data.norge.no/nlod/en/2.0" },
  { credit: "National Transport Authority", source: "https://www.transportforireland.ie/transitData/PT_Data.html", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
  { credit: "Administration des transports publics (Luxembourg)", source: "https://data.public.lu/fr/datasets/horaires-et-arrets-des-transport-publics-gtfs/", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
];
// a timetable feed as a source row (group oeffis, relevant while the trains are on)
export const RAIL_WHAT = "Zugfahrpläne, verändert";
export const railRow = (s, i) => ({ id: `rail-${i}`, group: "oeffis", name: s.credit, href: s.source, what: RAIL_WHAT,
  lic: { name: s.licence, href: s.licence_url }, credit: null, when: ["trains"] });
// a country's aerial photos (miniatur.mjs NATIONAL) as a source row, world page only
export const NATIONAL_WHAT = "Luftbilder des Landes, ganz nah";
export const nationalRow = (n) => ({ id: `nat-${n.id}`, group: "luft", name: n.credit.replace(/^©︎\s*/, ""), href: n.href,
  what: NATIONAL_WHAT, lic: null, credit: n.full, when: [`mini:nat:${n.id}`], only: "world" });

// The panel's own words (German keys of the translation tables)
export const UI = [
  "Quellen", "Die Daten, Bilder und Stimmen hinter dieser Karte, jede mit ihrer Lizenz.", "Was du gerade auf der Karte siehst",
  "Alle Quellen", "Quelle oder Lizenz suchen", "1 Quelle gefunden", "{n} Quellen gefunden", "Code auf GitHub", "Spiel", "Miniatur",
  "Schließen", "Nichts gefunden.", "Von Marsel Nenaj", "Alle Orte als Liste", "Impressum", "Datenschutz", "Karte verbessern",
  "Innere Stadt in Pixeln (Probe)",
];
// every German text of this list that the translation tables must hold (group names, what, the panel's words)
export const KEYS = [...new Set([...GROUPS.map((g) => g.name), ...SOURCES.map((s) => s.what), RAIL_WHAT, NATIONAL_WHAT, ...UI,
  ...SOURCES.flatMap((s) => (s.extra ? [s.extra.text] : [])), ...[...TRANSLATED_LICENCES], "OpenStreetMap-Mitwirkende"])];

// The English of the new texts (to go into i18n.js EN and scripts/i18n/source.json with the panel; the other 51
// languages from those, once the wording is final)
export const EN = {
  "Adressen und Suche": "Addresses and search", "Routen": "Routes", "Öffis und Züge": "Transit and trains", "Ladestationen": "Charging stations",
  "Luftbilder": "Aerial photos", "Stimmen und Sprache": "Voices and speech", "Schriften und Icons": "Fonts and icons", "Idee": "Idea",
  "Straßen, Gebäude, Orte und Haltestellen": "Streets, buildings, places and stops", "Die Kartenkacheln": "The map tiles",
  "Zeichnet die Karte im Browser": "Draws the map in the browser", "Länder, Küsten und Städte der Weltkarte": "Countries, coasts and cities of the world map",
  "Bezirke, Baustellen und Baukörpermodell in Wien": "Districts, roadworks and building model in Vienna",
  "Rechnet die Umrisse beim Größenvergleich": "Works out the outlines in the size comparison",
  "Adressen in Österreich, Koordinaten umgerechnet und ausgewählt": "Addresses in Austria, coordinates converted and selected",
  "Ortssuche außerhalb Österreichs": "Place search outside Austria", "Adressen außerhalb Österreichs": "Addresses outside Austria",
  "Radarstandorte in Österreich": "Speed cameras in Austria",
  "Abfahrten, Störungen und Öffi-Routen in Wien": "Departures, disruptions and transit routes in Vienna", "Freie Leihräder in Wien": "Free bikes in Vienna",
  "Öffis in Helsinki, live": "Live transit in Helsinki", "Öffis in Oslo, live": "Live transit in Oslo", "Öffis in London, live": "Live transit in London",
  "Busse in London": "Buses in London", "Alle Zugfahrpläne mit Zeitraum, die Strecken auf OpenStreetMap gelegt": "Every train timetable with its dates, the courses laid on OpenStreetMap",
  "Zugfahrpläne, verändert": "Train timetables, modified",
  "Positionen der Flugzeuge": "Aircraft positions", "Positionen und frühere Flüge": "Positions and earlier flights", "Flugstrecken": "Flight routes",
  "Ankünfte in Norwegen": "Arrivals in Norway", "Luftdruck an den Flughäfen": "Air pressure at the airports",
  "Status und Preise der Ladestationen in Österreich": "Status and prices of the charging stations in Austria", "E-Ladestellen in Wien": "EV chargers in Vienna",
  "Luftbilder von Österreich": "Aerial photos of Austria", "Das Luftbild von Wien, ganz nah": "Vienna's aerial photo, close up",
  "Satellitenbilder der ganzen Welt": "Satellite pictures of the whole world", "Die Erde von ganz weit oben": "The Earth from far above",
  "Luftbilder des Landes, ganz nah": "The country's aerial photos, close up",
  "Die deutsche Stimme der Ansagen": "The German voice of the announcements", "Der Klangfilter der deutschen Stimme": "The German voice's sound filter",
  "Die englische Stimme der Ansagen": "The English voice of the announcements", "Das Modell hinter beiden Stimmen": "The model behind both voices",
  "Die Aussprache der englischen Wörter": "How the English words are pronounced", "Gleich geschriebene englische Wörter richtig aussprechen": "Saying English words that are spelt alike the right way",
  "Die türkische Stimme": "The Turkish voice", "Die polnische Stimme": "The Polish voice", "Die Stimme für Kroatisch, Bosnisch und Serbisch": "The voice for Croatian, Bosnian and Serbian",
  "Die Spracheingabe in der Suche, auf deinem Gerät": "Voice input in the search, on your device", "Lässt Stimmen und Spracheingabe auf deinem Gerät laufen": "Runs the voices and voice input on your device",
  "Die Schrift der Karte": "The map's typeface", "Die Schrift der Bezirksnamen": "The typeface of the district names", "Die Icons": "The icons",
  "Idee und Farben nach tiny.london": "Idea and colours after tiny.london", "Gemeinfrei": "Public domain",
  "Die Daten, Bilder und Stimmen hinter dieser Karte, jede mit ihrer Lizenz.": "The data, pictures and voices behind this map, each with its licence.",
  "Was du gerade auf der Karte siehst": "What you see on the map now", "Alle Quellen": "All sources", "Quelle oder Lizenz suchen": "Search a source or licence",
  "1 Quelle gefunden": "1 source found", "{n} Quellen gefunden": "{n} sources found", "Code auf GitHub": "Code on GitHub",
};

// Does a source belong to "what you see now"? ctx: { world, austria, city, vehCity, mini: { on, at, wien, s2, bm, nat: [] },
// trains, air, charge, radar, bkm, route, lang, voice, asr }
export function relevant(s, ctx) {
  return s.when.some((w) => {
    if (w === "always") return true;
    if (w === "world" || w === "austria" || w === "trains" || w === "air" || w === "charge" || w === "radar" || w === "bkm" || w === "route" || w === "voice" || w === "asr") return !!ctx[w];
    if (w.startsWith("city:")) return ctx.city === w.slice(5) || ctx.vehCity === w.slice(5);
    if (w.startsWith("lang:")) return ctx.lang === w.slice(5);
    if (w === "mini") return !!ctx.mini?.on;
    if (w.startsWith("mini:nat:")) return !!ctx.mini?.on && (ctx.mini.nat || []).includes(w.slice(9));
    if (w.startsWith("mini:")) return !!ctx.mini?.on && !!ctx.mini[w.slice(5)];
    return false;
  });
}
// Is it listed on this page at all?
export const listed = (s, ctx) => !s.only || (s.only === "world" ? ctx.world : !ctx.world || ctx.austria);
