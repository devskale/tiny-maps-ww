// The map's sources, as data: what the "Quellen" panel shows (site/quellen.mjs; Bogen "tiny vienna", page "Quellen").
// Every source the map uses, grouped, each with what it gives here, its licence and the credit its licence asks for.
// No DOM here: the panel renders it, the legal pages can be checked against it.
//
// The fields of a source:
//   id      unique, stable
//   group   one of GROUPS
//   name    the source's own name (never translated)
//   short   its name in a group's line ("OpenStreetMap, OpenFreeMap, MapLibre GL JS und 2 weitere"): left out, the
//           name up to its first comma, bracket or slash (shortName)
//   icon    the Lucide sign in its blip (ICON_PATHS), the group's colour around it
//   href    its page (opens in a new tab)
//   what    what it gives on this map, in German: a key of the translation tables (i18n.js EN, scripts/i18n/source.json,
//           site/i18n/<lang>.json ui)
//   lic     { name, href }: the licence as it calls itself (never translated, except the words in TRANSLATED_LICENCES);
//           null for a service without one of its own
//   credit  the attribution its licence or terms require, word for word: never translated and never passed through
//           translatePage. null where the name and licence are the whole credit. OpenStreetMap's is the one exception:
//           OSM asks for "© OpenStreetMap contributors" in the reader's language (creditKey)
//   logo    an image that must be shown with it (E-Control: their logo as a link to www.e-control.at)
//   when    when it belongs to "what you see on the map now", any of (an empty list: only under "Alle"):
//             "always"           every page and look
//             "world"            the world page (maps.nenaj.at/ and the countries' and capitals' pages)
//             "austria"          an Austrian page (Austria, its cities) or the world page over Austria
//             "city:<slug>"      the page of that city, or its live vehicles on the map (vehCity)
//             "mini"             a photo look is on (Miniatur, Realistisch); "mini:at", "mini:wien", "mini:s2", "mini:bm",
//                                "mini:dem": that picture (or the heights) is on the screen (miniatur.mjs and
//                                realistisch.mjs onSources, app.js miniSrc); "mini:nat:<id>" see NATIONAL
//             "trains", "air", "charge", "radar", "bkm"   that layer is on the map (charge: E-Control's status dots,
//                                charging.mjs mapCredit; bkm: Vienna's building model)
//             "route"            a route is planned or a navigation runs
//             "warn", "pegel"    GeoSphere's warnings, eHYD's gauges are drawn in the view (live-at.mjs, the footer's credits)
//             "feiertage"        the timetables know this year's public holidays (app.js svcBit)
//             "lang:<code>"      the page's language (its voice)
//             "voice"            spoken announcements exist for the page's language (i18n.js HAS_VOICE)
//             "asr"              the voice search has a model for the page's language (app.js asrModel)
//   only    the source is listed at all only there: "world" (not on the Austrian pages), "austria" (not on the world's)
//
// Three lists are filled at runtime, as the map knows them:
//   - the train timetables: trains.sources (rail.mjs, from SOURCES.txt's build); RAIL_FALLBACK until they are loaded
//   - the countries' aerial photos: miniatur.mjs NATIONAL (credit: n.credit, full: n.full, href: n.href), "mini:nat:<id>"
//     for those whose id is in miniSrc.nat
//   - the cities' live transit: site/data/feeds.json (credit, licence) for the city on the screen

export const GROUPS = [
  { id: "karte", name: "Karte", short: "Karte", icon: "map", color: "#2E91B0" },
  { id: "suche", name: "Adressen und Suche", short: "Suche", icon: "map-pin", color: "#D96A00" },
  { id: "routen", name: "Routen", short: "Routen", icon: "route", color: "#FF3D8F" },
  { id: "oeffis", name: "Öffis und Züge", short: "Öffis", icon: "tram-front", color: "#D7141A" },
  { id: "flug", name: "Flugzeuge", short: "Flug", icon: "plane", color: "#4B3FB8" },
  { id: "laden", name: "Ladestationen", short: "Laden", icon: "plug-zap", color: "#2F8F45" },
  { id: "events", name: "Events", short: "Events", icon: "calendar", color: "#B35F00" },
  { id: "luft", name: "Luftbilder", short: "Luftbild", icon: "image", color: "#A4502F" },
  { id: "stimme", name: "Stimmen und Sprache", short: "Stimmen", icon: "audio-lines", color: "#A762A3" },
  { id: "schrift", name: "Schriften und Icons", short: "Schrift", icon: "type", color: "#4A5A75" },
  // (the one light colour: its sign in ink, not white)
  { id: "idee", name: "Idee", short: "Idee", icon: "lightbulb", color: "#FFA23D", ink: true },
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
export const TRANSLATED_LICENCES = new Set(["Gemeinfrei", "Nutzungsbedingungen"]);
// Stadt Wien's open data asks for this credit (data.wien.gv.at terms of use, docs/charging.md)
const WIEN = "Datenquelle: Stadt Wien – data.wien.gv.at";
// the heights of Realistisch (Terrain Tiles, Mapzen's, on AWS Open Data): the attribution its sources require when the
// hosted tiles are used, word for word from github.com/tilezen/joerd docs/attribution.md (one line each there, joined
// by semicolons here; a © followed by U+FE0E, as everywhere on the map)
const TERRAIN = ["Mapzen",
  "ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736",
  "Australia terrain data ©︎ Commonwealth of Australia (Geoscience Australia) 2017",
  "Austria terrain data ©︎ offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich",
  "Canada terrain data contains information licensed under the Open Government Licence – Canada",
  "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers",
  "Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration",
  "Mexico terrain data source: INEGI, Continental relief, 2016",
  "New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved)",
  "Norway terrain data ©︎ Kartverket",
  "United Kingdom terrain data ©︎ Environment Agency copyright and/or database right 2015. All rights reserved",
  "United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey."].join("; ");

export const SOURCES = [
  /* ---------- Karte ---------- */
  { id: "osm", group: "karte", name: "OpenStreetMap", icon: "map-pin", href: "https://www.openstreetmap.org/copyright",
    what: "Straßen, Gebäude, Orte und Haltestellen", lic: ODBL, credit: null, creditKey: "OpenStreetMap-Mitwirkende", when: ["always"] },
  { id: "tiles", group: "karte", name: "OpenFreeMap, OpenMapTiles", icon: "grid-3x3", href: "https://openfreemap.org/",
    what: "Die Kartenkacheln", lic: { name: "BSD-3, CC BY 4.0", href: "https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md" },
    credit: "©︎ OpenMapTiles", when: ["always"] },
  { id: "maplibre", group: "karte", name: "MapLibre GL JS", icon: "map", href: "https://maplibre.org/",
    what: "Zeichnet die Karte im Browser", lic: { name: "BSD-3", href: "/licenses/maplibre-gl.txt" }, credit: null, when: [] },
  { id: "naturalearth", group: "karte", name: "Natural Earth", icon: "globe", href: "https://www.naturalearthdata.com/",
    what: "Länder, Küsten und Städte der Weltkarte", lic: PD, credit: null, when: ["world"], only: "world" },
  // (the landmarks in 3D, site/landmarks.mjs, are built from this building model and OpenStreetMap: these two entries
  // credit them, on Wien's page where they are drawn; docs/landmarks.md)
  { id: "wien", group: "karte", name: "Stadt Wien", icon: "building-complex", href: "https://data.wien.gv.at/",
    what: "Bezirke, Baustellen und Baukörpermodell in Wien", lic: CC_BY, credit: WIEN, when: ["city:wien", "bkm"] },
  { id: "polygon", group: "karte", name: "polygon-clipping", icon: "pentagon", href: "https://github.com/mfogel/polygon-clipping",
    what: "Rechnet die Umrisse beim Größenvergleich", lic: MIT("polygon-clipping.txt"), credit: null, when: [] },
  // (the maps to take along, site/offline.mjs, docs/offline.md: built with it the way OpenFreeMap builds its tiles)
  { id: "planetiler", group: "karte", name: "Planetiler", icon: "grid-3x3", href: "https://github.com/onthegomap/planetiler",
    what: "Baut die Karten zum Mitnehmen", lic: { name: "Apache-2.0", href: "https://github.com/onthegomap/planetiler/blob/main/LICENSE" }, credit: null, when: [] },
  // (Realistisch: the land's heights while flying along; in Austria from the country's own model)
  { id: "terrain", group: "karte", name: "Terrain Tiles (Mapzen, AWS Open Data)", short: "Terrain Tiles", icon: "mountain",
    href: "https://registry.opendata.aws/terrain-tiles/", what: "Die Höhen des Geländes beim Mitfliegen in Realistisch", lic: null,
    credit: TERRAIN, when: ["mini:dem"] },
  { id: "dgm", group: "karte", name: "DGM Österreich", icon: "mountain", href: "https://www.data.gv.at/",
    what: "Die Höhen in Österreich, im 10-m-Raster", lic: { name: "CC BY 4.0", href: "https://creativecommons.org/licenses/by/4.0/deed.de" },
    credit: "©︎ offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich", when: ["mini:dem"] },

  /* ---------- Adressen und Suche ---------- */
  { id: "bev", group: "suche", name: "BEV, Adressregister", icon: "house", href: "https://www.bev.gv.at/Services/Produkte/Adressregister.html",
    what: "Adressen in Österreich, Koordinaten umgerechnet und ausgewählt", lic: { name: "CC BY 4.0", href: "https://creativecommons.org/licenses/by/4.0/deed.de" },
    credit: "©︎ Österreichisches Adressregister, Stichtagsdaten vom 01.10.2026", when: ["austria"] },
  { id: "tachyon", group: "suche", name: "Tachyon", icon: "search", href: "https://github.com/marselnenaj/tachyon",
    what: "Weltweite Adress- und Ortssuche", lic: { name: "MIT", href: "https://github.com/marselnenaj/tachyon/blob/main/LICENSE" }, credit: null, when: [] },
  { id: "photon", group: "suche", name: "Photon (komoot)", icon: "search", href: "https://photon.komoot.io/",
    what: "Ausfall-Reserve für Suche und Adressen", lic: ODBL, credit: null, when: ["world"] },
  { id: "nominatim", group: "suche", name: "Nominatim", icon: "map-pin", href: "https://nominatim.org/",
    what: "Ausfall-Reserve für Suche und Adressen", lic: ODBL, credit: null, when: ["world"] },

  /* ---------- Routen ---------- */
  { id: "osrm", group: "routen", name: "FOSSGIS OSRM", icon: "route", href: "https://routing.openstreetmap.de/about.html",
    what: "Auto-, Rad- und Fußrouten", lic: ODBL, credit: null, when: ["route"] },
  // (FOSSGIS's Valhalla server, valhalla1.openstreetmap.de, through worker.js /api/route: docs/api-relay.md)
  { id: "valhalla", group: "routen", name: "FOSSGIS Valhalla", icon: "route", href: "https://github.com/valhalla/valhalla",
    what: "Fuß- und Rollstuhlrouten und Tempolimits", lic: ODBL, credit: null, when: ["route"] },
  // (GeoSphere's Data Hub asks for exactly this credit, data.hub.geosphere.at/de/legal; eHYD's metadata for
  // "Datenquelle: ehyd.gv.at" linked to ehyd.gv.at; docs/live-at.md)
  { id: "geosphere", group: "karte", name: "GeoSphere Austria", icon: "triangle-alert", href: "https://data.hub.geosphere.at/",
    what: "Unwetterwarnungen in Österreich", lic: CC_BY, credit: "Datenquelle: GeoSphere Austria - https://data.hub.geosphere.at", when: ["warn"], only: "austria" },
  { id: "ehyd", group: "karte", name: "eHYD (BMLUK und Länder)", icon: "waves-horizontal", href: "https://ehyd.gv.at/",
    what: "Pegelstände an Österreichs Flüssen", lic: CC_BY, credit: "Datenquelle: ehyd.gv.at", when: ["pegel"], only: "austria" },
  { id: "radar", group: "routen", name: "OpenStreetMap", icon: "radar", href: "https://github.com/marselnenaj/tiny-maps/blob/main/scripts/fetch_speedcams.py",
    what: "Radarstandorte in Österreich", lic: ODBL, credit: null, when: ["radar"], only: "austria" },

  /* ---------- Öffis und Züge ---------- */
  { id: "wl", group: "oeffis", name: "Wiener Linien", icon: "tram-front", href: "https://www.wienerlinien.at/open-data",
    what: "Abfahrten, Störungen und Öffi-Routen in Wien", lic: CC_BY, credit: "Wiener Linien Open Data", when: ["city:wien"] },
  // (OpenHolidays' data is under the ODbL; the days only, nationwide, worker.js /api/feiertage)
  { id: "openholidays", group: "oeffis", name: "OpenHolidays API", icon: "calendar", href: "https://www.openholidaysapi.org/",
    what: "Feiertage für die Fahrpläne", lic: ODBL, credit: null, when: ["feiertage"] },
  { id: "wmr", group: "oeffis", name: "WienMobil Rad", icon: "bike", href: "https://www.wienmobilrad.at/",
    what: "Freie Leihräder in Wien", lic: CC0, credit: null, when: ["city:wien"] },
  { id: "hsl", group: "oeffis", name: "HSL", icon: "tram-front", href: "https://www.hsl.fi/en/hsl/open-data",
    what: "Öffis in Helsinki, live", lic: CC_BY, credit: "©︎ HSL 2026, CC BY 4.0", when: ["city:helsinki"] },
  { id: "entur-oslo", group: "oeffis", name: "Entur", icon: "tram-front", href: "https://developer.entur.org/",
    what: "Öffis in Oslo, live", lic: NLOD, credit: "Entur, NLOD", when: ["city:oslo"] },
  { id: "tfl", group: "oeffis", name: "Transport for London", icon: "tram-front", href: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
    what: "Öffis in London, live", lic: { name: "TfL Open Data", href: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service" },
    credit: "Powered by TfL Open Data. Contains OS data ©︎ Crown copyright and database rights 2016 and Geomni UK Map data ©︎ and database rights 2019",
    when: ["city:london"] },
  { id: "bods", group: "oeffis", name: "Bus Open Data Service", icon: "bus", href: "https://www.bus-data.dft.gov.uk/",
    what: "Busse in London", lic: OGL3, credit: null, when: ["city:london"] },
  // (ZET's GTFS and GTFS-Realtime under the Open Licence of the Republic of Croatia: the author, the licence, the date
  // of the timetable and that it is changed (cut to Zagreb, the trips grouped); the same words as feeds.json "credit",
  // checked by scripts/pages.py. href: ZET's page of the data sets, as the licence asks)
  { id: "zet", group: "oeffis", name: "ZET", icon: "tram-front", href: "https://www.zet.hr/odredbe/datoteke-u-gtfs-formatu/669",
    what: "Öffis in Zagreb, live", lic: { name: "Otvorena dozvola", href: "https://data.gov.hr/otvorena-dozvola" },
    credit: "Zagrebački električni tramvaj d.o.o. (ZET). Contains public sector information licensed under the Open Data Licence. Timetable of 2026-12-08, modified", when: ["city:zagreb"] },
  // (Krefeld: the timetable from gtfs.de's local-transit feed, DELFI's data, CC BY 4.0, as the trains' from gtfs.de; the
  // real time from Transitous, whose usage policy asks for a visible link to its sources page and whose sources name
  // DELFI's real time, CC BY-SA, for Krefeld's trips (Mobilithek's offer of it gives no version). The photo's corner
  // says both in one line, feeds.json "credit"; docs/krefeld.md)
  { id: "delfi-krefeld", group: "oeffis", name: "DELFI e.V., GTFS.de", icon: "tram-front", href: "https://gtfs.de/en/feeds/de_nv/",
    what: "Der Fahrplan der Öffis", lic: CC_BY, credit: "DELFI e.V., GTFS.de, CC BY 4.0", when: ["city:krefeld"] },
  { id: "transitous", group: "oeffis", name: "Transitous", icon: "tram-front", href: "https://transitous.org/sources/",
    what: "Öffis in Krefeld, live", lic: { name: "CC BY-SA", href: "https://mobilithek.info/offers/858688352316981248" },
    credit: "Real time: DELFI e.V., CC BY-SA, via Transitous (transitous.org/sources)", when: ["city:krefeld"] },
  // (Berlin: VBB's official GTFS timetable and GTFS-Realtime TripUpdates, both CC BY 4.0; docs/berlin.md)
  { id: "vbb", group: "oeffis", name: "VBB", icon: "tram-front", href: "https://www.vbb.de/vbb-services/api-open-data/datensaetze/",
    what: "Öffis in Berlin, live", lic: CC_BY, credit: "VBB Verkehrsverbund Berlin-Brandenburg GmbH", when: ["city:berlin"] },
  { id: "ovapi", group: "oeffis", name: "OVapi / NDOV Loket", icon: "tram-front", href: "https://gtfs.ovapi.nl/",
    what: "Öffis in Amsterdam, live", lic: CC0, credit: "OVapi / NDOV Loket, CC0 1.0", when: ["city:amsterdam"] },
  { id: "atac", group: "oeffis", name: "Roma Servizi per la Mobilità", icon: "tram-front", href: "https://romamobilita.it/it/tecnologie/open-data",
    what: "Öffis in Rom, live", lic: CC_BY, credit: "Roma Servizi per la Mobilità (ATAC), CC BY 4.0", when: ["city:rom"] },
  { id: "mbta", group: "oeffis", name: "MBTA / MassDOT", icon: "tram-front", href: "https://www.mbta.com/developers/gtfs-realtime",
    what: "Öffis in Boston, live", lic: { name: "MassDOT Open Data", href: "https://www.mass.gov/info-details/massdot-developers-license-agreement" },
    credit: "MBTA / MassDOT Open Data", when: ["city:boston"] },
  { id: "septa", group: "oeffis", name: "SEPTA", icon: "tram-front", href: "https://www3.septa.org/",
    what: "Öffis in Philadelphia, live", lic: { name: "SEPTA Open Data", href: "https://www3.septa.org/developer/" },
    credit: "SEPTA Open Data", when: ["city:philadelphia"] },
  { id: "rtd", group: "oeffis", name: "RTD Denver", icon: "tram-front", href: "https://www.rtd-denver.com/open-records/open-spatial-information/real-time-feeds",
    what: "Öffis in Denver, live", lic: { name: "RTD Open Data", href: "https://www.rtd-denver.com/open-records/open-spatial-information/real-time-feeds" },
    credit: "RTD Denver Open Data", when: ["city:denver"] },
  { id: "kcm", group: "oeffis", name: "King County Metro", icon: "bus", href: "https://kingcounty.gov/en/dept/metro/rider-tools/mobile-and-web-apps",
    what: "Öffis in Seattle, live", lic: { name: "King County Open Data", href: "https://kingcounty.gov/en/dept/metro/rider-tools/mobile-and-web-apps" },
    credit: "King County Metro Open Data", when: ["city:seattle"] },
  { id: "marta", group: "oeffis", name: "MARTA", icon: "tram-front", href: "https://www.itsmarta.com/app-developer-resources.aspx",
    what: "Öffis in Atlanta, live", lic: { name: "MARTA Open Data", href: "https://www.itsmarta.com/app-developer-resources.aspx" },
    credit: "MARTA Open Data", when: ["city:atlanta"] },
  { id: "rapidkl", group: "oeffis", name: "Prasarana / data.gov.my", icon: "bus", href: "https://developer.data.gov.my/realtime-api/gtfs-realtime",
    what: "Öffis in Kuala Lumpur, live", lic: CC_BY, credit: "Prasarana / Malaysia Open Data (data.gov.my), CC BY 4.0", when: ["city:kuala-lumpur"] },
  // (the train timetables: one row per feed of trains.sources at runtime, RAIL_FALLBACK before; and this one, the
  // whole set's own licence and list)
  { id: "rail-set", group: "oeffis", name: "SOURCES.txt", icon: "file-text", href: "/data/rail-eu/SOURCES.txt",
    what: "Alle Zugfahrpläne mit Zeitraum, die Strecken auf OpenStreetMap gelegt", lic: { name: "ODbL", href: "https://github.com/marselnenaj/tiny-maps/blob/main/docs/trains-europe.md#licences" },
    credit: null, when: ["trains"] },

  /* ---------- Flugzeuge ---------- */
  // (adsb.fi: free for personal, non-commercial use, cited with a link; no licence of the ODbL kind, its terms instead)
  { id: "adsbfi", group: "flug", name: "adsb.fi", icon: "plane", href: "https://adsb.fi", what: "Positionen der Flugzeuge",
    lic: { name: "Nutzungsbedingungen", href: "https://github.com/adsbfi/opendata#terms" }, credit: null, when: ["air"] },
  { id: "adsblol", group: "flug", name: "adsb.lol", icon: "plane", href: "https://adsb.lol", what: "Positionen und frühere Flüge", lic: ODBL, credit: null, when: ["air"] },
  { id: "standing", group: "flug", name: "standing data", icon: "route", href: "https://github.com/vradarserver/standing-data",
    what: "Flugstrecken", lic: CC0, credit: null, when: ["air"] },
  { id: "avinor", group: "flug", name: "Avinor", icon: "plane-landing", href: "https://www.avinor.no/",
    what: "Ankünfte in Norwegen", lic: NLOD, credit: "Flydata fra Avinor", when: [] },
  { id: "noaa", group: "flug", name: "aviationweather.gov (NOAA)", icon: "gauge", href: "https://aviationweather.gov/",
    what: "Luftdruck an den Flughäfen", lic: PD, credit: null, when: [] },
  // (the world's runways and field heights at every airport with scheduled service: scripts/world_runways.py,
  // site/data/runways, docs/aircraft.md; public domain, as site/data/runways/index.json names it)
  { id: "ourairports", group: "flug", name: "OurAirports", icon: "plane-landing", href: "https://ourairports.com/data/",
    what: "Start- und Landebahnen und Höhen der Flughäfen weltweit", lic: PD, credit: null, when: ["air"] },

  /* ---------- Ladestationen ---------- */
  // (E-Control's terms: their logo as an image link to www.e-control.at and "Datenquelle: E-Control" next to the data;
  // the liability text stands where the status is shown, charging.mjs LIABILITY)
  { id: "econtrol", group: "laden", name: "E-Control", icon: "plug-zap", href: "https://www.e-control.at/",
    what: "Status und Preise der Ladestationen in Österreich", lic: null, credit: "Datenquelle: E-Control",
    logo: { src: "/e-control.png", alt: "E-Control", width: 76, height: 20 }, when: ["charge"], only: "austria" },
  { id: "wien-laden", group: "laden", name: "Stadt Wien", icon: "plug-zap", href: "https://data.wien.gv.at/",
    what: "E-Ladestellen in Wien", lic: CC_BY, credit: WIEN, when: ["charge"], only: "austria" },
  // (the events' layer, site/events.mjs, docs/events.md: the markets and the Silvesterpfad's stages from Stadt Wien's
  // open data, the flea market's hours from its page on wien.gv.at; the other events' dates are facts from the
  // organisers' own pages, linked on each card)
  { id: "wien-events", group: "events", name: "Stadt Wien", icon: "calendar", href: "https://data.wien.gv.at/",
    what: "Weihnachtsmärkte, Silvesterpfad und Flohmarkt in Wien", lic: CC_BY, credit: WIEN, when: ["events"], only: "austria" },
  // (the hand-kept list, data/events.json: the dates as facts from each organiser's own page, linked on its card)
  { id: "events-list", group: "events", name: "tiny maps", icon: "calendar", href: "https://github.com/marselnenaj/tiny-maps/blob/main/data/events.json",
    what: "Termine großer Veranstaltungen, von den Seiten der Veranstalter", lic: null, credit: null, when: ["eventsorg"], only: "austria" },

  /* ---------- Luftbilder (Miniatur, Realistisch) ---------- */
  { id: "basemap", group: "luft", name: "basemap.at", icon: "image", href: "https://basemap.at/",
    what: "Luftbilder von Österreich", lic: CC_BY, credit: "Datenquelle: basemap.at", when: ["mini:at"] },
  { id: "wien-ortho", group: "luft", name: "Stadt Wien", icon: "image", href: "https://data.wien.gv.at/",
    what: "Das Luftbild von Wien, ganz nah", lic: CC_BY, credit: WIEN, when: ["mini:wien"] },
  { id: "eox", group: "luft", name: "EOxCloudless 2016", icon: "satellite", href: "https://maps.eox.at/",
    what: "Satellitenbilder der ganzen Welt", lic: CC_BY,
    credit: "EOxCloudless 2016 https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)",
    when: ["mini:s2"], only: "world" },
  { id: "bluemarble", group: "luft", name: "NASA Blue Marble", icon: "earth", href: "https://earthobservatory.nasa.gov/features/BlueMarble",
    what: "Die Erde von ganz weit oben", lic: PD, credit: "Blue Marble: NASA Earth Observatory, via NASA GIBS", when: ["mini:bm"], only: "world" },
  // (then one row per country of miniatur.mjs NATIONAL, only on the world page: name n.credit, href n.href, credit
  // n.full, what NATIONAL_WHAT, licence inside n.full)

  /* ---------- Stimmen und Sprache ---------- */
  { id: "tiny-voca-de", group: "stimme", name: "tiny-voca-de", icon: "audio-lines", href: "https://github.com/marselnenaj/tiny-voca-de",
    what: "Die deutsche Stimme der Ansagen", lic: APACHE("tiny-voca-de-NOTICE.txt"),
    credit: "Based on tiny-voca by Muhammed Nazeem (n4ze3m)", when: ["lang:de"] },
  { id: "vocos", group: "stimme", name: "Vocos", icon: "waves-horizontal", href: "https://github.com/gemelo-ai/vocos",
    what: "Der Klangfilter der deutschen Stimme", lic: MIT("vocos-LICENSE.txt"), credit: null, when: ["lang:de"] },
  { id: "tiny-voca-english", group: "stimme", name: "tiny-voca-english", icon: "audio-lines", href: "https://huggingface.co/oddadmix/tiny-voca-english",
    what: "Die englische Stimme der Ansagen", lic: APACHE("tiny-voca-english-NOTICE.txt"),
    credit: "tiny-voca-english by oddadmix, based on tiny-voca by Muhammed Nazeem (n4ze3m)", when: ["lang:en"] },
  { id: "tiny-voca", group: "stimme", name: "tiny-voca", icon: "cpu", href: "https://github.com/n4ze3m/tiny-voca",
    what: "Das Modell hinter beiden Stimmen", lic: APACHE("tiny-voca-LICENSE.txt"), credit: null, when: ["lang:de", "lang:en"] },
  { id: "cmudict", group: "stimme", name: "CMUdict", icon: "book-a", href: "https://github.com/cmusphinx/cmudict",
    what: "Die Aussprache der englischen Wörter", lic: { name: "BSD-2", href: "/licenses/cmudict-LICENSE.txt" }, credit: null, when: ["lang:en"] },
  { id: "dizione", group: "stimme", name: "dizione", icon: "book-a", href: "https://github.com/n4ze3m/dizione",
    what: "Die Lautschrift der englischen Stimme", lic: APACHE("tiny-voca-english-NOTICE.txt"), credit: null, when: ["lang:en"] },
  { id: "homographs", group: "stimme", name: "Homograph data", icon: "book-a", href: "/licenses/homograph-data-LICENSE.txt",
    what: "Gleich geschriebene englische Wörter richtig aussprechen", lic: APACHE("homograph-data-LICENSE.txt"), credit: null, when: [] },
  { id: "antalia", group: "stimme", name: "Antalia", icon: "audio-lines", href: "https://huggingface.co/ozgurguler/piper-tr-antalia-medium",
    what: "Die türkische Stimme", lic: CC_BY, credit: null, when: ["lang:tr"] },
  { id: "gosia", group: "stimme", name: "gosia", icon: "audio-lines", href: "https://huggingface.co/rhasspy/piper-voices/tree/main/pl/pl_PL/gosia/medium",
    what: "Die polnische Stimme", lic: CC0, credit: null, when: ["lang:pl"] },
  { id: "marko", group: "stimme", name: "Marko", icon: "audio-lines", href: "https://huggingface.co/phantom9623/piper-serbian-tts",
    what: "Die Stimme für Kroatisch, Bosnisch und Serbisch", lic: MIT("piper-voices-NOTICE.txt"), credit: null,
    when: ["lang:hr", "lang:bs", "lang:sr", "lang:sr-Latn"] },
  { id: "moonshine", group: "stimme", name: "Moonshine", icon: "mic", href: "https://github.com/moonshine-ai/moonshine",
    what: "Die Spracheingabe in der Suche, auf deinem Gerät", lic: MIT("moonshine-LICENSE.txt"), credit: null, when: ["asr"] },
  { id: "onnx", group: "stimme", name: "ONNX Runtime Web", icon: "cpu", href: "https://onnxruntime.ai/",
    what: "Lässt Stimmen und Spracheingabe auf deinem Gerät laufen", lic: MIT("onnxruntime-web-LICENSE.txt"), credit: null, when: [] },
  // (docs/wake-word.md: among the speech "Hey Maps" learnt not to react to)
  { id: "minds14", group: "stimme", name: "MInDS-14 (PolyAI)", icon: "mic", href: "https://huggingface.co/datasets/PolyAI/minds14",
    what: "Gesprochene Sätze, an denen „Hey Maps“ gelernt hat", lic: CC_BY, credit: null, when: [] },

  /* ---------- Schriften und Icons ---------- */
  { id: "barlow", group: "schrift", name: "Barlow Condensed", icon: "type", href: "https://github.com/jpt/barlow",
    what: "Die Schrift der Karte", lic: { name: "OFL 1.1", href: "/licenses/barlow-OFL.txt" }, credit: null, when: [] },
  { id: "yellowtail", group: "schrift", name: "Yellowtail", icon: "pen-line", href: "https://fonts.google.com/specimen/Yellowtail",
    what: "Die Schrift der Bezirksnamen", lic: APACHE("yellowtail-LICENSE.txt"), credit: null, when: [] },
  // (the names in the map tiles and the map's own labels: its glyphs come with the tiles from OpenFreeMap)
  { id: "noto", group: "schrift", name: "Noto Sans", icon: "type", href: "https://notofonts.github.io/",
    what: "Die Schrift der Namen auf der Karte", lic: { name: "OFL 1.1", href: "https://openfontlicense.org/open-font-license-official-text/" }, credit: null, when: [] },
  { id: "lucide", group: "schrift", name: "Lucide", icon: "shapes", href: "https://lucide.dev/",
    what: "Die Icons", lic: { name: "ISC", href: "/licenses/lucide.txt" }, credit: null, when: [] },

  /* ---------- Idee ---------- */
  { id: "tinylondon", group: "idee", name: "tiny.london", icon: "lightbulb", href: "https://tiny.london/",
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
export const railRow = (s, i) => ({ id: `rail-${i}`, group: "oeffis", icon: "train-front", name: s.credit, href: s.source, what: RAIL_WHAT,
  lic: { name: s.licence, href: s.licence_url }, credit: null, when: ["trains"] });
// a country's aerial photos (miniatur.mjs NATIONAL) as a source row, world page only
export const NATIONAL_WHAT = "Luftbilder des Landes, ganz nah";
export const nationalRow = (n) => ({ id: `nat-${n.id}`, group: "luft", icon: "image", name: n.credit.replace(/^©︎?\s*/, ""), href: n.href,
  what: NATIONAL_WHAT, lic: null, credit: n.full, when: [`mini:nat:${n.id}`], only: "world" });
// a source's name in its group's line: no comma in it, else the line counts wrong
export const shortName = (s) => s.short || s.name.split(/,| \(| \//)[0];

// The panel's own words (German keys of the translation tables)
export const UI = [
  "Quellen", "Danke", "Ich habe diese Karte aus {n} Quellen gebaut, die andere frei teilen.", "Jetzt auf der Karte", "Alle",
  "{place} im {look}-Look, Ansagen auf {language}", "{place} im {look}-Look", "{a}, {b}, {c} und {n} weitere",
  "Karte verbessern", "Ein Fehler in der Karte? Du behebst ihn direkt in OpenStreetMap, für alle.", "Lizenztexte",
  "Impressum", "Datenschutz", "Code auf GitHub", "Von Marsel Nenaj", "Alle Orte als Liste", "Innere Stadt in Pixeln (Probe)",
  "Schließen", "Ansicht", "Spiel", "Miniatur", "Realistisch", "Lizenz: {name}", "öffnet in neuem Tab", "{group}: {n}",
];
// every German text of this list that the translation tables must hold (group names and short names, what, the
// panel's words)
export const KEYS = [...new Set([...GROUPS.flatMap((g) => [g.name, g.short]), ...SOURCES.map((s) => s.what), RAIL_WHAT, NATIONAL_WHAT, ...UI,
  ...TRANSLATED_LICENCES, "OpenStreetMap-Mitwirkende"])];

// The English of the new texts (in i18n.js EN and scripts/i18n/source.json; the other 51 languages in site/i18n/)
export const EN = {
  "Adressen und Suche": "Addresses and search", "Routen": "Routes", "Öffis und Züge": "Transit and trains", "Ladestationen": "Charging stations",
  "Luftbilder": "Aerial photos", "Stimmen und Sprache": "Voices and speech", "Schriften und Icons": "Fonts and icons", "Idee": "Idea",
  "Flug": "Aircraft", "Laden": "Charging", "Events": "Events", "Weihnachtsmärkte, Silvesterpfad und Flohmarkt in Wien": "Christmas markets, the New Year's Eve trail and the flea market in Vienna", "Termine großer Veranstaltungen, von den Seiten der Veranstalter": "Dates of big events, from the organisers' own pages", "Luftbild": "Aerial", "Stimmen": "Voices", "Schrift": "Fonts",
  "Straßen, Gebäude, Orte und Haltestellen": "Streets, buildings, places and stops", "Die Kartenkacheln": "The map tiles",
  "Zeichnet die Karte im Browser": "Draws the map in the browser", "Länder, Küsten und Städte der Weltkarte": "Countries, coasts and cities of the world map",
  "Bezirke, Baustellen und Baukörpermodell in Wien": "Districts, roadworks and building model in Vienna",
  "Rechnet die Umrisse beim Größenvergleich": "Works out the outlines in the size comparison",
  "Die Höhen des Geländes beim Mitfliegen in Realistisch": "The land's heights when flying along in Realistic",
  "Die Höhen in Österreich, im 10-m-Raster": "The heights in Austria, on a 10 m grid",
  "Adressen in Österreich, Koordinaten umgerechnet und ausgewählt": "Addresses in Austria, coordinates converted and selected",
  "Fuß- und Rollstuhlrouten und Tempolimits": "Walking and wheelchair routes and speed limits", "Weltweite Adress- und Ortssuche": "Worldwide address and place search", "Ausfall-Reserve für Suche und Adressen": "Fallback for search and addresses", "Ortssuche außerhalb Österreichs": "Place search outside Austria", "Adressen außerhalb Österreichs": "Addresses outside Austria",
  "Radarstandorte in Österreich": "Speed cameras in Austria",
  "Unwetterwarnungen in Österreich": "Weather warnings in Austria", "Pegelstände an Österreichs Flüssen": "River levels in Austria",
  "Feiertage für die Fahrpläne": "Public holidays for the timetables",
  "Abfahrten, Störungen und Öffi-Routen in Wien": "Departures, disruptions and transit routes in Vienna", "Freie Leihräder in Wien": "Free bikes in Vienna",
  "Öffis in Helsinki, live": "Live transit in Helsinki", "Öffis in Oslo, live": "Live transit in Oslo", "Öffis in London, live": "Live transit in London", "Öffis in Zagreb, live": "Live transit in Zagreb", "Öffis in Krefeld, live": "Live transit in Krefeld", "Öffis in Berlin, live": "Live transit in Berlin",
  "Busse in London": "Buses in London", "Alle Zugfahrpläne mit Zeitraum, die Strecken auf OpenStreetMap gelegt": "Every train timetable with its dates, the courses laid on OpenStreetMap",
  "Zugfahrpläne, verändert": "Train timetables, modified",
  "Positionen der Flugzeuge": "Aircraft positions", "Positionen und frühere Flüge": "Positions and earlier flights",
  "Start- und Landebahnen und Höhen der Flughäfen weltweit": "Runways and airport heights all over the world", "Ankünfte in Norwegen": "Arrivals in Norway", "Luftdruck an den Flughäfen": "Air pressure at the airports",
  "Status und Preise der Ladestationen in Österreich": "Status and prices of the charging stations in Austria", "E-Ladestellen in Wien": "EV chargers in Vienna",
  "Luftbilder von Österreich": "Aerial photos of Austria", "Das Luftbild von Wien, ganz nah": "Vienna's aerial photo, close up",
  "Satellitenbilder der ganzen Welt": "Satellite pictures of the whole world", "Die Erde von ganz weit oben": "The Earth from far above",
  "Luftbilder des Landes, ganz nah": "The country's aerial photos, close up",
  "Die deutsche Stimme der Ansagen": "The German voice of the announcements", "Der Klangfilter der deutschen Stimme": "The German voice's sound filter",
  "Die englische Stimme der Ansagen": "The English voice of the announcements", "Das Modell hinter beiden Stimmen": "The model behind both voices",
  "Die Aussprache der englischen Wörter": "How the English words are pronounced", "Die Lautschrift der englischen Stimme": "The English voice's phonetic spelling",
  "Baut die Karten zum Mitnehmen": "Builds the maps to take along", "Gesprochene Sätze, an denen „Hey Maps“ gelernt hat": "Spoken sentences “Hey Maps” learnt from",
  "Die Schrift der Namen auf der Karte": "The typeface of the names on the map", "Gleich geschriebene englische Wörter richtig aussprechen": "Saying English words that are spelt alike the right way",
  "Die türkische Stimme": "The Turkish voice", "Die polnische Stimme": "The Polish voice", "Die Stimme für Kroatisch, Bosnisch und Serbisch": "The voice for Croatian, Bosnian and Serbian",
  "Die Spracheingabe in der Suche, auf deinem Gerät": "Voice input in the search, on your device", "Lässt Stimmen und Spracheingabe auf deinem Gerät laufen": "Runs the voices and voice input on your device",
  "Die Schrift der Karte": "The map's typeface", "Die Schrift der Bezirksnamen": "The typeface of the district names", "Die Icons": "The icons",
  "Idee und Farben nach tiny.london": "Idea and colours after tiny.london", "Gemeinfrei": "Public domain", "Nutzungsbedingungen": "Terms of use",
  "Danke": "Thanks", "Ich habe diese Karte aus {n} Quellen gebaut, die andere frei teilen.": "I built this map from {n} sources that others share freely.",
  "Jetzt auf der Karte": "On the map now", "{place} im {look}-Look, Ansagen auf {language}": "{place} in the {look} look, spoken announcements in {language}",
  "{place} im {look}-Look": "{place} in the {look} look", "{a}, {b}, {c} und {n} weitere": "{a}, {b}, {c} and {n} more",
  "Ein Fehler in der Karte? Du behebst ihn direkt in OpenStreetMap, für alle.": "A mistake on the map? You fix it right in OpenStreetMap, for everyone.",
  "Lizenztexte": "Licence texts", "Code auf GitHub": "Code on GitHub", "Lizenz: {name}": "Licence: {name}",
  "öffnet in neuem Tab": "opens in a new tab", "{group}: {n}": "{group}: {n}",
};

// Does a source belong to "what you see now"? ctx: { world, austria, city, vehCity, mini: { on, at, wien, s2, bm, dem,
// nat: [] }, trains, air, charge, radar, bkm, route, lang, voice, asr }
export function relevant(s, ctx) {
  return s.when.some((w) => {
    if (w === "always") return true;
    if (w === "world" || w === "austria" || w === "trains" || w === "air" || w === "charge" || w === "radar" || w === "bkm" || w === "route" || w === "voice" || w === "asr"
      || w === "warn" || w === "pegel" || w === "feiertage" || w === "events" || w === "eventsorg") return !!ctx[w];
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

// A source's blip (Bogen "Quellen", Blips der Gruppen): a square of 27 in 32 units, radius 6, an ink edge of 2.6, the
// group's colour, the source's Lucide sign at 70 % in white with a stroke of 2.7 (ink on the light colour)
export function blipSvg(group, icon) {
  const g = GROUPS.find((x) => x.id === group) || GROUPS[0], ink = g.ink ? "#0A121E" : "#FFFFFF";
  return `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><rect x="2.5" y="2.5" width="27" height="27" rx="6" fill="${g.color}" stroke="#0A121E" stroke-width="2.6"/>`
    + `<g transform="translate(7.6 7.6) scale(.7)" fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[icon] || ICON_PATHS[g.icon]}</g></svg>`;
}
// the signs: Lucide (ISC licence, lucide.dev, /licenses/lucide.txt), the inner parts of each 24 by 24 drawing
const ICON_PATHS = {
  "map": "<path d='M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z'/><path d='M15 5.764v15'/><path d='M9 3.236v15'/>",
  "map-pin": "<path d='M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0'/><circle cx='12' cy='10' r='3'/>",
  "grid-3x3": "<rect width='18' height='18' x='3' y='3' rx='2'/><path d='M3 9h18'/><path d='M3 15h18'/><path d='M9 3v18'/><path d='M15 3v18'/>",
  "building-complex": "<path d='M10 12h4'/><path d='M10 8h4'/><path d='M14 21v-3a2 2 0 0 0-4 0v3'/><path d='M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2'/><path d='M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16'/>",
  "globe": "<circle cx='12' cy='12' r='10'/><path d='M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20'/><path d='M2 12h20'/>",
  "pentagon": "<path d='M10.83 2.38a2 2 0 0 1 2.34 0l8 5.74a2 2 0 0 1 .73 2.25l-3.04 9.26a2 2 0 0 1-1.9 1.37H7.04a2 2 0 0 1-1.9-1.37L2.1 10.37a2 2 0 0 1 .73-2.25z'/>",
  "house": "<path d='M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8'/><path d='M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/>",
  "search": "<path d='m21 21-4.34-4.34'/><circle cx='11' cy='11' r='8'/>",
  "route": "<path d='M9 5h8.5a1 1 0 010 7h-11a1 1 0 000 7H15'/><circle cx='18' cy='19' r='3'/><circle cx='6' cy='5' r='3'/>",
  "radar": "<path d='M19.07 4.93A10 10 0 0 0 6.99 3.34'/><path d='M4 6h.01'/><path d='M2.29 9.62A10 10 0 1 0 21.31 8.35'/><path d='M16.24 7.76A6 6 0 1 0 8.23 16.67'/><path d='M12 18h.01'/><path d='M17.99 11.66A6 6 0 0 1 15.77 16.67'/><circle cx='12' cy='12' r='2'/><path d='m13.41 10.59 5.66-5.66'/>",
  "tram-front": "<rect width='16' height='16' x='4' y='3' rx='2'/><path d='M4 11h16'/><path d='M12 3v8'/><path d='m8 19-2 3'/><path d='m18 22-2-3'/><path d='M8 15h.01'/><path d='M16 15h.01'/>",
  "bike": "<circle cx='18.5' cy='17.5' r='3.5'/><circle cx='5.5' cy='17.5' r='3.5'/><circle cx='15' cy='5' r='1'/><path d='M12 17.5V14l-3-3 4-3 2 3h2'/>",
  "bus": "<path d='M8 6v6'/><path d='M15 6v6'/><path d='M2 12h19.6'/><path d='M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3'/><circle cx='7' cy='18' r='2'/><path d='M9 18h5'/><circle cx='16' cy='18' r='2'/>",
  "train-front": "<path d='M8 3.1V7a4 4 0 0 0 8 0V3.1'/><path d='m9 15-1-1'/><path d='m15 15 1-1'/><path d='M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z'/><path d='m8 19-2 3'/><path d='m16 19 2 3'/>",
  "file-text": "<path d='M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z'/><path d='M14 2v5a1 1 0 0 0 1 1h5'/><path d='M10 9H8'/><path d='M16 13H8'/><path d='M16 17H8'/>",
  "plane": "<path d='M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'/>",
  "plane-landing": "<path d='M2 22h20'/><path d='M3.77 10.77 2 9l2-4.5 1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6 1.05.53a2 2 0 0 1 1.09 1.52l.72 5.4a2 2 0 0 0 1.09 1.52l4.4 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38Z'/>",
  "triangle-alert": "<path d='m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'/><path d='M12 9v4'/><path d='M12 17h.01'/>",
  "calendar": "<path d='M8 2v4'/><path d='M16 2v4'/><rect width='18' height='18' x='3' y='4' rx='2'/><path d='M3 10h18'/>",
  "gauge": "<path d='m12 14 4-4'/><path d='M3.34 19a10 10 0 1 1 17.32 0'/>",
  "plug-zap": "<path d='M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z'/><path d='m2 22 3-3'/><path d='M7.5 13.5 10 11'/><path d='M10.5 16.5 13 14'/><path d='m18 3-4 4h6l-4 4'/>",
  "image": "<rect width='18' height='18' x='3' y='3' rx='2' ry='2'/><circle cx='9' cy='9' r='2'/><path d='m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'/>",
  "satellite": "<path d='m13.5 6.5-3.148-3.148a1.205 1.205 0 0 0-1.704 0L6.352 5.648a1.205 1.205 0 0 0 0 1.704L9.5 10.5'/><path d='M16.5 7.5 19 5'/><path d='m17.5 10.5 3.148 3.148a1.205 1.205 0 0 1 0 1.704l-2.296 2.296a1.205 1.205 0 0 1-1.704 0L13.5 14.5'/><path d='M9 21a6 6 0 0 0-6-6'/><path d='M9.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l4.296-4.296a1.205 1.205 0 0 0 0-1.704l-2.296-2.296a1.205 1.205 0 0 0-1.704 0z'/>",
  "earth": "<path d='M21.54 15H17a2 2 0 0 0-2 2v4.54'/><path d='M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17'/><path d='M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05'/><circle cx='12' cy='12' r='10'/>",
  "audio-lines": "<path d='M2 10v3'/><path d='M6 6v11'/><path d='M10 3v18'/><path d='M14 8v7'/><path d='M18 5v13'/><path d='M22 10v3'/>",
  "waves-horizontal": "<path d='M2 12q2.5 2 5 0t5 0 5 0 5 0'/><path d='M2 19q2.5 2 5 0t5 0 5 0 5 0'/><path d='M2 5q2.5 2 5 0t5 0 5 0 5 0'/>",
  "cpu": "<path d='M12 20v2'/><path d='M12 2v2'/><path d='M17 20v2'/><path d='M17 2v2'/><path d='M2 12h2'/><path d='M2 17h2'/><path d='M2 7h2'/><path d='M20 12h2'/><path d='M20 17h2'/><path d='M20 7h2'/><path d='M7 20v2'/><path d='M7 2v2'/><rect x='4' y='4' width='16' height='16' rx='2'/><rect x='8' y='8' width='8' height='8' rx='1'/>",
  "book-a": "<path d='M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20'/><path d='m8 13 4-7 4 7'/><path d='M9.1 11h5.7'/>",
  "mic": "<path d='M12 19v3'/><path d='M19 10v2a7 7 0 0 1-14 0v-2'/><rect x='9' y='2' width='6' height='13' rx='3'/>",
  "type": "<path d='M12 4v16'/><path d='M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2'/><path d='M9 20h6'/>",
  "pen-line": "<path d='M13 21h8'/><path d='M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'/>",
  "shapes": "<path d='M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z'/><rect x='3' y='14' width='7' height='7' rx='1'/><circle cx='17.5' cy='17.5' r='3.5'/>",
  "lightbulb": "<path d='M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5'/><path d='M9 18h6'/><path d='M10 22h4'/>",
  "mountain": "<path d='m8 3 4 8 5-5 5 15H2L8 3z'/>",
};
