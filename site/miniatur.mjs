/* ---------- Miniatur: Austria as a painted model city, from open data and on the device ----------
   The ground is the orthophoto of basemap.at (all Austria, 30 cm, CC BY 4.0) and, close up in Wien, the City of
   Vienna's own (to zoom 21, CC BY 4.0). MapLibre draws those tiles as usual (the browser caches them); layers of our
   own then take the picture that is on the screen at that point and draw it again through a shader:
   - "mini-paint", right over the photo and under every road, label and house: every colour of the photo moves to
     its pot in a small paint box (greens, terracotta, slate, sandstone...), the photo's hard shadows turn soft and
     bluish, flat patches flatten, edges get a fine line. Only the ground is painted, the map's own lines stay as drawn.
     The water is not the photo's (brown, black or green, and its JPEG blocks read as roofs): where the map has water
     the pass paints one surface of its own, with soft banks and, close up, ripples (see WATER_KEY); its bridges and
     piers stay the photo's.
   - "mini-roof", over the houses: houses are toy blocks with light plaster walls and a roof lid, and every lid
     wears the painted photo of the roof straight under it (see ROOF).
   - "mini-lens", over the houses and under the labels, blips and vehicles: the warm grade of a photo of a
     model; its tilt-shift blur (a sharp band in the middle) runs only in the photo mode, the map itself stays sharp.
   How much of it runs follows the power setting (tier): "60" the full lens, "30" (the default) a lens with half the
   samples, "eco" (or data saving) no lens and a smaller brush. Nothing runs on its own: the passes run only when
   MapLibre draws a frame, so a hidden page costs nothing. */

export const BASEMAP = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg";
export const WIEN = "https://mapsneu.wien.gv.at/wmts/lb/farbe/google3857/{z}/{y}/{x}.jpeg";
const AT = [9.4, 46.3, 17.3, 49.1], WB = [16.17, 48.1, 16.58, 48.33];
/* the whole world (the world map, maps.nenaj.at/): far out NASA's Blue Marble (a cloudless picture of the earth from
   MODIS, 2004, public domain, to zoom 8: about 600 m a pixel), from zoom 5.5 to 7 blended into EOX's Sentinel-2
   cloudless mosaic of 2016 (10 m, CC BY 4.0; EOX lets websites use the 2016 layer's tiles directly "provided traffic is
   reasonable", so nothing is fetched ahead, see app.js planBackground), and over Austria basemap.at and Vienna as on
   Austria's pages. Fetched from the browser as the map asks for them (both send CORS), kept by site/sw.js (ORTHO).
   The later years of the mosaic are CC BY-NC-SA: not for this site */
export const BLUE_MARBLE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg";
export const S2 = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
const S2_MAX = 13;   // (its 10 m are sharp to 13; closer, outside the countries with aerial photos, the map's own look returns: app.js)
/* the countries and regions that share their own aerial photos openly (a licence that lets a public website show them,
   a tile service without a key that sends CORS, Web Mercator tiles or a WMS that draws them): on the world map from
   zoom 10 (blended in to 11) over Sentinel-2, cut to their borders (site/data/ortho/<id>.json, scripts/ortho_borders.py,
   from OpenStreetMap), each border loaded with the first of its tiles, so only once its box is in view. Each with its
   credit as it asks for it: short for the footer, in full for the sources. filler: the service answers outside its
   photos (over the sea within the border) with one colour (its own if known), which is then left empty, also where
   it fills only part of a tile (a coast). coast: its border reaches into the sea, where it has no photos, so the
   satellite picture shows there (and keeps its credit). Austria's own,
   basemap.at, is not in this list (it has its own layers, see add).
   The large ones (the USA, Japan, Uruguay) take Natural Earth's coarse outlines of the world map (border: files of
   site/data/, only the rings that meet box) and are loose: a tile within loose km of that outline is the service's
   own, uncut, so the service's own 404s or filler draw the coast (its 1:50m line is off by up to a kilometre or two),
   and only tiles clearly beyond it are not fetched; cut: such a tile is cut along the outline widened by loose km
   instead (Uruguay's service answers outside its photos with a coarse patchwork, not one colour). from: the zoom its
   photos begin at, as the service counts its tiles (Japan's shows Landsat below 14, with credits of its own); its
   256-point tiles of zoom 14 are drawn from the map's zoom 13 on, so the layer starts one zoom earlier */
const LAND = (...ids) => ids.map((id) => `welt/land/${id}.json`);
export const NATIONAL = [
  { id: "by", url: "https://wmtsod1.bayernwolke.de/wmts/by_dop/smerc/{z}/{x}/{y}", box: [8.9, 47.2, 13.9, 50.6], max: 19,
    credit: "Bayerische Vermessungsverwaltung", href: "https://geodaten.bayern.de/opengeodata/",
    full: "Luftbild Bayern: Datenquellen: Bayerische Vermessungsverwaltung, \u00A9\uFE0E Europäische Union, enthält Copernicus Sentinel-2 Daten 2018, verarbeitet durch das Bundesamt für Kartographie und Geodäsie (BKG), CC BY 4.0" },
  { id: "ch", url: "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg", box: [5.9, 45.8, 10.5, 47.85], max: 20,
    credit: "\u00A9\uFE0E swisstopo", href: "https://www.swisstopo.admin.ch/",
    full: "SWISSIMAGE \u00A9\uFE0E swisstopo, Bundesamt für Landestopografie (freie Geodaten)" },
  { id: "cz", url: "https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}", box: [12.0, 48.5, 18.9, 51.1], max: 20,
    credit: "ČÚZK", href: "https://geoportal.cuzk.gov.cz/",
    full: "Ortofoto ČÚZK \u2013 on-line, CC BY 4.0" },
  { id: "bz", url: "https://geoservices.buergernetz.bz.it/mapproxy/ows?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=p_bz-Orthoimagery:Aerial-2023-RGB&STYLE=default&TILEMATRIXSET=EPSG_3857&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png",
    box: [10.35, 46.2, 12.5, 47.1], max: 19,
    credit: "Provinz Bozen", href: "https://geokatalog.buergernetz.bz.it/",
    full: "Orthofoto 2023, Autonome Provinz Bozen \u2013 Südtirol, Amt für Landesplanung und Kartografie, CC BY 4.0" },
  { id: "nl", url: "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg", box: [3.2, 50.7, 7.3, 53.6], max: 20, coast: true, filler: [255, 255, 255],
    credit: "Beeldmateriaal.nl", href: "https://www.beeldmateriaal.nl/",
    full: "Luchtfoto Beeldmateriaal Nederland (Beeldmateriaal.nl, via PDOK), CC BY 4.0" },
  { id: "fr", url: "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM_0_19&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    box: [-5.3, 41.3, 9.6, 51.15], max: 19, coast: true,
    credit: "\u00A9\uFE0E IGN", href: "https://geoservices.ign.fr/bdortho",
    full: "\u00A9\uFE0E IGN \u2013 BD ORTHO, Licence Ouverte 2.0 (Etalab)" },
  { id: "es", url: "https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    box: [-9.4, 35.9, 4.4, 43.85], max: 20, coast: true, filler: true,
    credit: "PNOA CC BY 4.0 scne.es", href: "https://pnoa.ign.es/",
    full: "PNOA máxima actualidad, CC BY 4.0 scne.es" },
  { id: "lu", url: "https://wmts1.geoportail.lu/opendata/wmts/ortho_latest/GLOBAL_WEBMERCATOR_4_V3/{z}/{x}/{y}.jpeg", box: [5.7, 49.4, 6.55, 50.2], max: 20,
    credit: "geoportail.lu", href: "https://data.public.lu/",
    full: "Orthophoto 2025, \u00A9\uFE0E Administration du cadastre et de la topographie (geoportail.lu), CC0" },
  { id: "vl", url: "https://geo.api.vlaanderen.be/OMWRGBMRVL/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=omwrgbmrvl&STYLE=&FORMAT=image/png&TILEMATRIXSET=GoogleMapsVL&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    box: [2.5, 50.65, 5.95, 51.55], max: 19, coast: true,
    credit: "Digitaal Vlaanderen", href: "https://www.vlaanderen.be/digitaal-vlaanderen",
    full: "Orthofotomozaïek Vlaanderen 2025, \u00A9\uFE0E Digitaal Vlaanderen, Vlaamse Open Data Licentie" },
  { id: "bru", url: "https://geoservices-grid.irisnet.be/geoserver/urbisgrid/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [4.24, 50.76, 4.49, 50.92], max: 20,
    credit: "UrbIS", href: "https://datastore.brussels/",
    full: "UrbIS Ortho 2024, Région de Bruxelles-Capitale / Brussels Hoofdstedelijk Gewest (paradigm.brussels), CC0" },
  { id: "ee", url: "https://tiles.maaamet.ee/tm/wmts/1.0.0/foto/default/GMC/{z}/{y}/{x}.jpg", box: [21.7, 57.5, 28.3, 59.75], max: 18, coast: true,
    credit: "Maa- ja Ruumiamet", href: "https://geoportaal.maaamet.ee/",
    full: "Orthophoto, Republic of Estonia Land and Spatial Development Board (Maa- ja Ruumiamet), open data licence" },  { id: "be", url: "https://gdi.berlin.de/services/wms/dop_2025_fruehjahr?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=dop_2025&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [13.08, 52.33, 13.77, 52.68], max: 19,
    credit: "Geoportal Berlin", href: "https://gdi.berlin.de/",
    full: "Digitale Orthophotos 2025 (Frühjahr), Geoportal Berlin, dl-de/zero-2-0" },
  { id: "bb", url: "https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=bebb_dop20c&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [11.26, 51.35, 14.77, 53.56], max: 19,
    credit: "\u00A9\uFE0E GeoBasis-DE/LGB", href: "https://geobasis-bb.de/",
    full: "Digitale Orthophotos, \u00A9\uFE0E GeoBasis-DE/LGB, dl-de/by-2-0" },
  { id: "sn", url: "https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=sn_dop_020&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [11.87, 50.17, 15.04, 51.69], max: 19,
    credit: "GeoSN", href: "https://www.geodaten.sachsen.de/",
    full: "Digitale Orthophotos, Landesamt für Geobasisinformation Sachsen (GeoSN), dl-de/by-2-0" },
  { id: "th", url: "https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=th_dop&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [9.87, 50.2, 12.66, 51.65], max: 19,
    credit: "\u00A9\uFE0E GDI-Th", href: "https://www.geoportal-th.de/",
    full: "Digitale Orthophotos, \u00A9\uFE0E GDI-Th, CC BY 4.0" },
  { id: "ni", url: "https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ni_dop20&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [6.6, 51.29, 11.6, 53.9], max: 19, coast: true, filler: true,
    credit: "LGLN", href: "https://www.lgln.niedersachsen.de/",
    full: "Digitale Orthophotos, LGLN, CC BY 4.0" },
  { id: "rp", url: "https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=rp_dop20&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [6.11, 48.96, 8.51, 50.94], max: 19,
    credit: "\u00A9\uFE0E GeoBasis-DE / LVermGeoRP", href: "https://lvermgeo.rlp.de/",
    full: "Digitale Orthophotos, \u00A9\uFE0E GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]" },
  { id: "hb", url: "https://geodienste.bremen.de/wms_dop20_2023?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=DOP20_2023_HB,DOP20_2023_BHV&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [8.48, 53.0, 8.99, 53.61], max: 19, coast: true, filler: true,
    credit: "Landesamt GeoInformation Bremen", href: "https://www.geo.bremen.de/",
    full: "Digitale Orthophotos 2023, Landesamt GeoInformation Bremen, CC BY 4.0" },
  { id: "hh", url: "https://geodienste.hamburg.de/wms_dop_zeitreihe_belaubt?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=dop_zeitreihe_belaubt&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [8.1, 53.39, 10.33, 54.03], max: 19, coast: true, filler: true,
    credit: "Freie und Hansestadt Hamburg, LGV", href: "https://www.hamburg.de/bsw/landesbetrieb-geoinformation-und-vermessung/",
    full: "Digitale Orthophotos, Freie und Hansestadt Hamburg, LGV, dl-de/by-2-0" },
  { id: "nw", url: "https://www.wms.nrw.de/geobasis/wms_nw_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=nw_dop_rgb&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg",
    box: [5.86, 50.32, 9.47, 52.54], max: 19,
    credit: "\u00A9\uFE0E Land NRW", href: "https://www.bezreg-koeln.nrw.de/geobasis-nrw",
    full: "Digitale Orthophotos, \u00A9\uFE0E Land NRW (Geobasis NRW), dl-de/zero-2-0" },
  // (the 48 states, Hawaii, Puerto Rico and the US Virgin Islands; not Alaska: there the service shows 10 m SPOT
  // pictures under licence, no sharper than Sentinel-2, and no territory across the date line. From its tiles of 13:
  // further out its pictures are no sharper than Sentinel-2 and reach far into the sea, so a coast's large tiles
  // stood out in steps)
  { id: "us", url: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}", box: [-161, 17.5, -64.4, 49.5], max: 16, from: 13,
    border: LAND("USA", "PRI", "VIR"), loose: 3, coast: true,
    credit: "USGS The National Map", href: "https://www.usgs.gov/programs/national-geospatial-program/national-map",
    full: "USDA, USGS The National Map: Orthoimagery (public domain); map services and data available from U.S. Geological Survey, National Geospatial Program" },
  { id: "jp", url: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg", box: [123.5, 24.1, 146, 45.7], max: 18, from: 14,
    border: LAND("JPN"), loose: 3, coast: true,
    credit: "\u5730\u7406\u9662\u30BF\u30A4\u30EB", href: "https://maps.gsi.go.jp/development/ichiran.html",
    full: "\u5730\u7406\u9662\u30BF\u30A4\u30EB\uFF08\u5168\u56FD\u6700\u65B0\u5199\u771F\uFF08\u30B7\u30FC\u30E0\u30EC\u30B9\uFF09, \u56FD\u571F\u5730\u7406\u9662 / Geospatial Information Authority of Japan\uFF09" },
  { id: "uy", url: "https://mapas.ide.uy/geoserver-raster/gwc/service/wmts/rest/ortofotos:ORTOFOTOS_2019/raster/EPSG:3857/EPSG:3857:{z}/{y}/{x}?format=image/jpeg",
    box: [-58.55, -35.05, -53, -30], max: 19, border: LAND("URY"), loose: 1.5, cut: true, coast: true,
    credit: "IDE Uruguay", href: "https://www.gub.uy/infraestructura-datos-espaciales/",
    full: "Ortoim\u00E1genes nacional y urbana 2017-2018, Infraestructura de Datos Espaciales (IDE) del Uruguay, Licencia de Datos Abiertos \u2013 Uruguay (modificadas: pintadas en el navegador)" },
];
const NAT_FROM = 10;
const NEAR = 15;   // below it the same photo at half its resolution (tiles of 512 points): a quarter of the tiles to load
const WIEN_FROM = 18.6;   // the City's own photo from here (its tiles go to 21, basemap.at's to 19, in Wien 20)

// the paint box (the Bogen page "Miniatur" of the file tiny vienna)
const PAL = { rasen: "#8DB255", tanne: "#3F7A3A", terra: "#C8643C", alt: "#8E4A36", schiefer: "#6F7F8E", patina: "#5DB3A0",
  gelb: "#F2D58A", sand: "#E8D6B0", grau: "#A19C94", see: "#3FA7C4", schatten: "#4B4E6D", licht: "#FFF4DC" };
// the water's key colours: the map's water areas and streams are drawn in magenta between a copy of the ground
// ("mini-ground") and the paint pass, its bridges and piers over them in cyan; the pass paints its own water where the
// magenta is and the photo everywhere else (see PAINT, K). The photo's water under a 50 % blue fill, as it was, showed
// the paint box's roof patches through it in blocks, and the rivers' centre lines ran across the lakes
const WATER_KEY = "#FF00FF", BRIDGE_KEY = "#00FFFF";
// the water's ripples in units of the map (0 to 1 around the world) times this: about a metre at Hamburg's latitude.
// Their lengths (10, 25, 40, 50) all divide 1000, so the view's middle comes in as its place modulo 1000 (see wave)
const WAVE = 24e6;
const vec3 = (h) => `vec3(${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(",")})`;

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const PAINT = `#version 300 es
precision highp float;
uniform sampler2D src; uniform vec2 px; uniform float r; uniform float cheap; uniform float amount; uniform float city; uniform float dk; uniform float line; uniform float rn; uniform float hz; uniform float mip;
uniform sampler2D key; uniform float wr; uniform float tl; uniform float wv; uniform vec2 wo; uniform mat4 M;
in vec2 uv; out vec4 o;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
float L(vec3 c) { return dot(c, LUMA); }
// src: the ground as the photos left it; key: the screen a moment later, with the map's water drawn over it in the key
// colour (magenta) and its bridges and piers over that (see WATER_KEY). How much of a pixel is water: nothing in a
// photo is that magenta, and a smoothed edge (MSAA) mixes it with the ground and gives a part
float Kc(vec3 c) { return smoothstep(0.35, 0.85, min(c.r, c.b) - c.g); }
float K(vec2 p) { return Kc(texture(key, p).rgb); }
float R;   // (the brush here: r far off, growing to rn at the bottom of the screen, see hz)
// the brush's samples. A wide brush that picks single pixels so far apart lays copies of the photo's spots side by
// side, a mosaic as if blurred out for privacy (the driver's view, at the bottom of the screen): there it reads the
// screen's smaller copies instead, each pixel already the mean of its neighbourhood (mip: whether they are there)
float ML;
vec3 T(vec2 d) { return textureLod(src, uv + d * px * R, ML).rgb; }
float band(float h, float lo, float hi) { float x = mod(h - lo + 360.0, 360.0); x = x > 180.0 + (hi - lo) * 0.5 ? x - 360.0 : x;
  return clamp(min(x + 12.0, hi - lo + 12.0 - x) / 12.0, 0.0, 1.0); }
void main() {
  R = mix(r, max(r, rn), clamp((hz - uv.y) / hz, 0.0, 1.0));
  ML = mip * max(0.0, log2(R) - 1.0);
  // (the globe: the space around it is still empty here, the sky comes later behind it; an empty pixel stays empty, and
  // the globe's soft edge is painted as its own colour and given back with its coverage. The map's pixels are opaque)
  vec4 c4 = texture(src, uv);
  if (c4.a < 0.004) { o = vec4(0.0); return; }
  vec3 c = c4.rgb / c4.a;
  vec3 a = T(vec2(1, 0)), b = T(vec2(-1, 0)), d = T(vec2(0, 1)), e = T(vec2(0, -1));
  // (a soft bank: the pixel is water by its own share and its brush's, a few pixels of blend instead of a hard step)
  vec2 rs = px * R;
  vec3 kc = texture(key, uv).rgb;
  float k0 = Kc(kc), kn = (K(uv + vec2(rs.x, 0.0)) + K(uv - vec2(rs.x, 0.0)) + K(uv + vec2(0.0, rs.y)) + K(uv - vec2(0.0, rs.y))) * 0.25;
  float wet = clamp((2.0 * k0 + 4.0 * kn) / 6.0 * 1.4, 0.0, 1.0);
  // a bridge's key is a line about its width: where the photo under it is the colour of the water around it (the
  // photo's water at the water's key a little way off), it is the water beside the bridge or its shadow, and painted
  // as water; the bridge itself stays the photo's
  if (min(kc.g, kc.b) - kc.r > 0.5) {
    vec3 ref = vec3(0.0); float n = 0.0;
    for (int i = 0; i < 12; i++) {
      float an = float(i) * 1.0472 + (i < 6 ? 0.0 : 0.52);
      vec2 q = uv + vec2(cos(an), sin(an)) * px * wr * (i < 6 ? 1.5 : 3.5);
      float kq = K(q); ref += texture(src, q).rgb * kq; n += kq;
    }
    if (n > 0.5) wet = max(wet, 1.0 - smoothstep(0.07, 0.16, length(c - ref / n)));
  }
  vec3 f = c, g = c, h = c, k = c;
  if (cheap < 0.5) { f = T(vec2(1, 1)); g = T(vec2(-1, 1)); h = T(vec2(1, -1)); k = T(vec2(-1, -1)); }
  vec3 avg = cheap < 0.5 ? (a + b + d + e + f + g + h + k + c) / 9.0 : (a + b + d + e + c) / 5.0;
  // flat patches take their neighbourhood's colour, steps keep their own: the photo's grain goes, its shapes stay
  vec3 s = mix(avg, c, smoothstep(0.02, 0.12, abs(L(c) - L(avg))));
  float gx = L(a) - L(b) + 0.5 * (L(f) - L(g) + L(h) - L(k));
  float gy = L(d) - L(e) + 0.5 * (L(f) - L(h) + L(g) - L(k));
  float edge = sqrt(gx * gx + gy * gy);
  float detail = clamp(L(s) / max(L(avg), 0.03), 0.55, 1.6);
  // hue, saturation, value of the neighbourhood
  float mx = max(avg.r, max(avg.g, avg.b)), mn = min(avg.r, min(avg.g, avg.b)), dd = mx - mn + 1e-5;
  float hue = mx == avg.r ? mod((avg.g - avg.b) / dd, 6.0) : mx == avg.g ? (avg.b - avg.r) / dd + 2.0 : (avg.r - avg.g) / dd + 4.0;
  hue *= 60.0;
  float sat = dd / (mx + 1e-5), v = mx;
  // which pot: greens (but a dark shadow with a green tinge stays a shadow), red and brown roofs, copper patina, the rest by brightness
  float patina = band(hue, 160.0, 200.0) * smoothstep(0.15, 0.3, sat) * smoothstep(0.28, 0.45, v);
  float green = band(hue, 60.0, 165.0) * smoothstep(0.10, 0.22, sat - 0.9 * city * clamp(0.34 - v, 0.0, 1.0)) * (1.0 - patina);
  float roof = (hue < 38.0 || hue > 345.0 ? 1.0 : 0.0) * smoothstep(0.14, 0.30, sat) * city;
  float neutral = clamp(1.0 - green - roof - patina, 0.0, 1.0);
  float vv = clamp(v * 1.1 + 0.1, 0.0, 1.0);
  vec3 tGreen = mix(${vec3(PAL.tanne)}, ${vec3(PAL.rasen)}, smoothstep(0.22, 0.55, vv)) * (0.8 + 0.4 * smoothstep(0.5, 0.8, vv));
  vec3 tRoof = mix(${vec3(PAL.alt)}, ${vec3(PAL.terra)}, smoothstep(0.30, 0.62, vv));
  vec3 mid = mix(${vec3(PAL.schiefer)}, ${vec3(PAL.grau)}, smoothstep(-0.02, 0.04, avg.r - avg.b));
  vec3 tNeu = vv < 0.45 ? mix(${vec3(PAL.schatten)} * 1.45, mid, smoothstep(0.1, 0.42, vv))
                        : mix(mid, mix(${vec3(PAL.sand)}, ${vec3(PAL.licht)}, smoothstep(0.8, 0.95, vv)), smoothstep(0.45, 0.78, vv));
  vec3 target = (green * tGreen + roof * tRoof + patina * ${vec3(PAL.patina)} + neutral * tNeu) / (green + roof + patina + neutral + 1e-5);
  vec3 col = target * pow(detail, 0.9 * dk);
  col = mix(col, s * 1.15, 0.17);
  col = mix(col, ${vec3(PAL.schatten)} * 0.6, smoothstep(0.10, 0.32, edge) * line);
  vec3 outc = mix(c, clamp(col, 0.0, 1.0), amount);
  // the water: not the photo's (brown in the Elbe, black in the Alster, and the paint box read its JPEG blocks as
  // patches of roof), one painted surface like the resin water of a model: deeper blue in open water, lighter and a
  // little greener towards the banks (how much water lies wr pixels around), a fine light line right at the bank, and
  // tilted the far water a little lighter, the sky in it
  if (wet > 0.0) {
    float open = 0.0;
    for (int i = 0; i < 6; i++) { float an = float(i) * 1.0472 + 0.4; open += K(uv + vec2(cos(an), sin(an)) * px * wr); }
    open /= 6.0;
    vec3 wc = mix(mix(${vec3(PAL.see)}, ${vec3(PAL.patina)}, 0.3) * 1.04, mix(${vec3(PAL.see)}, ${vec3(PAL.schatten)}, 0.28), smoothstep(0.3, 1.0, open));
    wc = mix(wc, ${vec3(PAL.licht)}, 0.4 * (1.0 - kn) * k0);
    wc = mix(wc, mix(${vec3(PAL.see)}, ${vec3(PAL.licht)}, 0.45), 0.35 * tl * smoothstep(0.35, 1.0, uv.y));
    // close up a few soft ripples, fixed to the ground (the point under the pixel, as the roofs find theirs: the view's
    // matrix solved for the ground; q about a metre a unit, wo the view's middle there, see WAVE), out in open water
    // only, and none where they would be finer than a few pixels (wv: from the zoom; tilted, the far half)
    float amp = wv * open * (1.0 - tl * smoothstep(0.35, 0.85, uv.y));
    if (amp > 0.01) {
      vec2 n = uv * 2.0 - 1.0;
      vec4 r0 = vec4(M[0][0], M[1][0], M[2][0], M[3][0]), r1 = vec4(M[0][1], M[1][1], M[2][1], M[3][1]), r3 = vec4(M[0][3], M[1][3], M[2][3], M[3][3]);
      vec4 A = r0 - n.x * r3, B = r1 - n.y * r3;
      vec2 q = vec2(-A.w * B.y + A.y * B.w, -A.x * B.w + A.w * B.x) / (A.x * B.y - A.y * B.x) * ${WAVE.toFixed(1)} + wo;
      // (low wavy crests across the water, broken into short pieces)
      float rp = sin(6.2832 * (q.y / 8.0 + 0.35 * sin(6.2832 * q.x / 40.0))) * smoothstep(-0.3, 0.8, sin(6.2832 * (q.x / 25.0 + 0.2 * sin(6.2832 * q.y / 50.0))));
      wc = mix(wc, ${vec3(PAL.licht)}, 0.11 * amp * smoothstep(0.55, 0.95, rp));
      wc *= 1.0 - 0.04 * amp * smoothstep(0.55, 0.95, -rp);
    }
    outc = mix(outc, wc, wet);
  }
  o = vec4(outc * c4.a, c4.a);
}`;

const LENS = `#version 300 es
precision highp float;
uniform sampler2D src; uniform vec2 px; uniform float lod; uniform float band; uniform float focus; uniform float taps;
in vec2 uv; out vec4 o;
void main() {
  float y = uv.y - focus;
  // above the band (further away when tilted) a little more than below
  float b = smoothstep(band, band + 0.32, abs(y)) * (y > 0.0 ? 1.0 : 0.8);
  float l = b * lod;
  // (the space around the globe stays empty for the sky behind it, as in the paint pass)
  float cov = texture(src, uv).a;
  if (cov < 0.004) { o = vec4(0.0); return; }
  vec3 c;
  if (l < 0.05) c = texture(src, uv).rgb;
  else {
    float rr = exp2(l) * 0.9;
    c = textureLod(src, uv, l).rgb * 2.0;
    float n = 2.0;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= taps) break;
      float a = float(i) * 2.39996 + 0.5;
      vec2 off = vec2(cos(a), sin(a)) * rr * sqrt((float(i) + 0.5) / taps) * px;
      c += textureLod(src, uv + off, l).rgb; n += 1.0;
    }
    c /= n;
  }
  c /= cov;
  // the warm grade of a model photo: a little more colour and contrast, light corners darker
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 1.1);
  c = (c - 0.5) * 1.05 + 0.5;
  c *= vec3(1.03, 1.0, 0.95);
  vec2 q = uv - 0.5;
  c *= 1.0 - 0.22 * smoothstep(0.35, 0.85, dot(q, q) * 2.0);
  o = vec4(clamp(c, 0.0, 1.0) * cov, cov);
}`;

/* the lens as a layer of its own: Miniatur has one, and the photo mode puts one over any look. Its settings (p):
   focus and band (parts of the screen's height, from below; null: from the tilt), strength (1: as Miniatur has it)
   and force (on even to save power: the photo mode asks for it) */
export function makeLens(map, { id = "lens", low = () => false, taps = () => 8, pixelRatio = () => devicePixelRatio || 1, blur = true } = {}) {
  let prog;
  const st = {}, p = { focus: null, band: null, strength: 1, force: false };
  return { id, type: "custom", renderingMode: "2d", p,
    // (added again after the WebGL context was lost: the old texture is void, a new one is made on first use)
    onAdd(_, gl) { prog = program(gl, LENS); forget(st); },
    render(gl) {
      if ((low() && !p.force) || p.strength <= 0) return;
      const t = Math.min(1, map.getPitch() / 60), pr = Math.min(3, pixelRatio()), s = p.strength;
      // the blur's size in the screen's points, whatever its density
      // Miniatur itself stays sharp (blur: false); the photo mode (force) brings the tilt-shift blur
      const lod = blur || p.force ? ((1.0 + 3.0 * t) * s + Math.log2(pr)) * Math.min(1, s * 4) : 0;
      // (the screen's smaller copies only for the blur: without it, building them every frame was wasted work)
      const [w, h] = grab(gl, st, lod > 0);
      quad(gl, prog);
      gl.uniform2f(prog.u.px, 1 / w, 1 / h);
      gl.uniform1f(prog.u.lod, lod);
      gl.uniform1f(prog.u.band, p.band ?? 0.3 - 0.16 * t);
      gl.uniform1f(prog.u.focus, p.focus ?? 0.5 - 0.04 * t);
      gl.uniform1f(prog.u.taps, p.force ? 8 : taps());
      done(gl);
    },
    onRemove(_, gl) { gl.deleteProgram(prog.p); if (st.tex) gl.deleteTexture(st.tex); forget(st); } };
}
// a grabbed screen's texture let go of (deleted before, or void with a lost context): the next grab makes a new one
const forget = (st) => { st.tex = null; st.w = 0; st.h = 0; st.mips = null; };

/* the roofs: every roof lid is drawn in a key colour that carries its height (red and blue equal, green = height).
   Here each such pixel finds the point on the ground straight below it (the view's own matrix, solved for the lid's
   height) and takes the painted photo from there: the lids wear the real roofs, also when the map is tilted */
const ROOF = `#version 300 es
precision highp float;
uniform sampler2D src; uniform sampler2D ground; uniform mat4 M; uniform float mz; uniform float eye;
in vec2 uv; out vec4 o;
void main() {
  vec3 c = texture(src, uv).rgb;
  float ratio = c.g / max(c.r, 1e-3);
  // (a grey has green as high as red: the key's green stays well under it, so no street or shadow passes for a lid)
  // With smoothed edges (MSAA, on computers) a lid's edge pixels are mixed with what lies around it, and a far lid is
  // a few pixels, nearly all edge: their red and blue part a little (a quarter of a sandy field beside it: 0.06), so
  // they failed the key and showed its raw magenta, from an aircraft the far half of the city. Red and blue may part
  // by up to 0.12: on the painted ground, the walls and the churches no colour has them that close with green that low
  if (abs(c.r - c.b) > 0.12 || c.r < 0.42 || ratio < 0.33 || ratio > 0.86) discard;
  // (MapLibre adds 0.03 ambient light and then scales all three channels alike: the ratio keeps the height)
  float hm = clamp((ratio * 0.93 - 0.03 - 0.3) / 0.45, 0.0, 1.0) * 300.0;
  float z = hm * mz;
  vec2 n = uv * 2.0 - 1.0;
  vec4 r0 = vec4(M[0][0], M[1][0], M[2][0], M[3][0]), r1 = vec4(M[0][1], M[1][1], M[2][1], M[3][1]), r3 = vec4(M[0][3], M[1][3], M[2][3], M[3][3]);
  vec4 A = r0 - n.x * r3, B = r1 - n.y * r3;
  float ca = -(A.z * z + A.w), cb = -(B.z * z + B.w), det = A.x * B.y - A.y * B.x;
  vec2 p = vec2(ca * B.y - A.y * cb, A.x * cb - ca * B.x) / det;
  vec4 q = M * vec4(p, 0.0, 1.0);
  vec2 g = q.xy / q.w * 0.5 + 0.5;
  // close up and tilted, the ground under a near lid often lies below the screen's edge, where there is no photo to
  // take: such a lid gets a painted roof of its own, slate or terracotta by its height (neighbours mostly differ),
  // blended in just past the edge (the photo at the edge stretched over the first 4 %), so one lid shows no seam
  vec2 out2 = max(-g, g - 1.0);
  float off = q.w > 0.0 ? smoothstep(0.0, 0.04, max(out2.x, out2.y)) : 1.0;
  float pick = mod(floor(hm * 3.7), 4.0);
  vec3 own = pick < 1.0 ? ${vec3(PAL.terra)} * 0.92 : pick < 2.0 ? ${vec3(PAL.schiefer)} : pick < 3.0 ? mix(${vec3(PAL.terra)}, ${vec3(PAL.alt)}, 0.45) : ${vec3(PAL.grau)} * 0.95;
  // (from close above, where the camera stops over a roof, a lid of one tone read as a grey board: it gets the rows
  // of its tiles, about 32 cm apart, in metres on the map, and a joint every 25 cm, staggered row by row)
  vec2 mm = p / mz;
  float row = mm.y / 0.32, jx = mm.x / 0.25 + floor(row) * 0.5;
  own *= 1.0 - 0.12 * smoothstep(0.8, 0.97, fract(row)) - 0.06 * smoothstep(0.88, 0.98, fract(jx));
  vec3 col = mix(off < 1.0 ? texture(ground, clamp(g, 0.0, 1.0)).rgb : own, own, off);
  // seen from below (the driver's view) only the lid's edge shows, never its top: the photo "straight under" an edge
  // is a sliver of the street seen almost flat, and the tone picked by height changes with the light on that face
  // (the key's green on a side face is good to a few metres only), so the band at the top of every wall flickered as
  // the camera moved. From below every edge is one roof tone. (eye: the camera's height in metres)
  col = mix(col, mix(${vec3(PAL.terra)}, ${vec3(PAL.alt)}, 0.55), smoothstep(-1.0, 2.0, hm - eye));
  // a pixel on the lid's rim, mixed with the wall or the ground beside it (red and blue apart: the key has them equal),
  // carries a wrong height, so the photo "under" it came from somewhere else, often the bright water by the house: a
  // thin line of it ran round the roofs. The rim is a dark eave
  col = mix(col, mix(${vec3(PAL.grau)}, ${vec3(PAL.schatten)}, 0.4) * 0.9, smoothstep(0.012, 0.05, abs(c.r - c.b)));
  // the lid's thin edge (its walls, lit less than its top) a little darker, as an eave
  o = vec4(col * mix(0.8, 1.0, smoothstep(0.72, 0.9, c.r)), 1.0);
}`;

// the camera's height in metres: the point the view sends to x = y = w = 0 (its rows 0, 1 and 3, solved for z by
// Cramer's rule), in the map's units, mz of them to a metre
function eyeHeight(m, mz) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]], a = r(0), b = r(1), c = r(3);
  const det = (p, q, s) => p[0] * (q[1] * s[2] - q[2] * s[1]) - p[1] * (q[0] * s[2] - q[2] * s[0]) + p[2] * (q[0] * s[1] - q[1] * s[0]);
  const d = det(a, b, c);
  return d ? det([a[0], a[1], -a[3]], [b[0], b[1], -b[3]], [c[0], c[1], -c[3]]) / d / mz : 1e9;
}

function program(gl, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("miniatur shader", gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  // (the shaders go with the program: deleted with it in onRemove)
  gl.deleteShader(v); gl.deleteShader(f);
  const u = {};
  for (const n of ["src", "px", "r", "cheap", "amount", "lod", "band", "focus", "taps", "ground", "M", "mz", "city", "dk", "line", "rn", "hz", "mip", "wr", "tl", "wv", "wo", "key"]) u[n] = gl.getUniformLocation(p, n);
  return { p, u };
}

// the screen as it is so far, into a texture (with smaller copies for the lens' blur)
function grab(gl, st, mips) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  gl.activeTexture(gl.TEXTURE0);
  if (!st.tex) st.tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, st.tex);
  if (st.w !== w || st.h !== h) {
    st.w = w; st.h = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    st.mips = null;
  }
  // (a texture told to use smaller copies it does not have would draw black)
  if (st.mips !== mips) { st.mips = mips; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); }
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  return [w, h];
}
function quad(gl, prog) {
  gl.useProgram(prog.p);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.uniform1i(prog.u.src, 0);
}
function done(gl) {
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

/* ---------- photos cut to a border ----------
   An aerial photo service covers its country and returns white, grey or nothing around it, in a box larger than the
   country; on the world map that box would lie over the neighbours' pictures. So such a source's tiles come through
   the protocol "mini-clip://<id>/{z}/{x}/{y}": a tile wholly inside the border is the service's own, untouched; one
   wholly outside is never fetched (an empty pixel); one on the border is drawn on a small canvas cut along the border
   (an even-odd path of its rings), the rest left empty, so the picture under it shows there. The border: a GeoJSON
   polygon, multipolygon or closed lines, turned into the map's own units (0 to 1, y down) once loaded */
const REGIONS = new Map();
let EMPTY = null, bordered = () => {};   // (a border arrived: which pictures are on the screen is looked at again, see onMove)
const merc = ([lon, lat]) => [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 360)) / Math.PI) / 2];
function ringsOf(g) {
  if (!g) return [];
  if (g.type === "FeatureCollection") return g.features.flatMap((f) => ringsOf(f.geometry));
  if (g.type === "Feature") return ringsOf(g.geometry);
  if (g.type === "Polygon" || g.type === "MultiLineString") return g.coordinates;
  if (g.type === "MultiPolygon") return g.coordinates.flat();
  if (g.type === "LineString") return [g.coordinates];
  if (Array.isArray(g.rings)) return g.rings;   // (the world map's own outlines, site/data/welt/land)
  return [];
}
// a region: its tiles' address (with {z}, {x}, {y}, or a WMS's {bbox-epsg-3857}) and its border's (one file or a
// list); the border is loaded once, with the first tile asked for (or the first look at whether a place lies in it, see sharp)
// (filler: true, or its colour when it is known: [r, g, b]. o: { loose, cut, box, from }, see NATIONAL)
export function region(id, url, border, filler = false, o = {}) {
  if (!REGIONS.has(id)) REGIONS.set(id, { url, border: [].concat(border), filler: !!filler, fill: Array.isArray(filler) ? filler : null, ready: null,
    loose: o.loose || 0, cut: !!o.cut, box: o.box || null, from: o.from || 0 });
  return `mini-clip://${id}/{z}/{x}/{y}`;
}
function load(R) {
  R.ready ??= Promise.all(R.border.map((u) => fetch(u).then((r) => r.json()))).then((gs) => {
    const k = R.box, near = (r) => !k || r.some(([x, y]) => x >= k[0] && x <= k[2] && y >= k[1] && y <= k[3]);
    R.rings = gs.flatMap(ringsOf).filter((r) => r.length > 2 && near(r)).map((r) => {
      const pts = r.map(merc), b = [1, 1, 0, 0];
      for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
      return { pts, b };
    });
    R.b = R.rings.reduce((a, r) => [Math.min(a[0], r.b[0]), Math.min(a[1], r.b[1]), Math.max(a[2], r.b[2]), Math.max(a[3], r.b[3])], [1, 1, 0, 0]);
    bordered();
  }).catch((e) => { R.ready = null; throw e; });
  return R.ready;
}
const meets = (b, t) => b[0] <= t[2] && b[2] >= t[0] && b[1] <= t[3] && b[3] >= t[1];
// whether the segment p-q passes through the box t (Liang-Barsky)
function crosses([px, py], [qx, qy], t) {
  let lo = 0, hi = 1;
  const dx = qx - px, dy = qy - py;
  for (const [p, q] of [[-dx, px - t[0]], [dx, t[2] - px], [-dy, py - t[1]], [dy, t[3] - py]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > hi) return false; if (r > lo) lo = r; } else { if (r < lo) return false; if (r < hi) hi = r; }
  }
  return true;
}
// a loose region's margin about its outline at the box t, in the map's units (its km at that latitude)
function margin(R, t) {
  if (!R.loose) return 0;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (t[1] + t[3]))));
  return (R.loose * 1000) / (40075016.686 * Math.max(0.05, Math.cos(lat)));
}
// "in", "out" or "edge" for the tile's box t (loose: "edge" within its margin of the outline, see NATIONAL)
function classify(R, tile) {
  const m = margin(R, tile), t = m ? [tile[0] - m, tile[1] - m, tile[2] + m, tile[3] + m] : tile;
  if (!meets(R.b, t)) return "out";
  for (const r of R.rings) {
    if (!meets(r.b, t)) continue;
    const p = r.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (crosses(p[j], p[i], t)) return "edge";
  }
  // no border through it: the tile's middle tells (even-odd over all rings)
  const cx = (t[0] + t[2]) / 2, cy = (t[1] + t[3]) / 2;
  let inside = false;
  for (const r of R.rings) {
    if (cx < r.b[0] || cx > r.b[2] || cy < r.b[1] || cy > r.b[3]) continue;
    const p = r.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if ((p[i][1] > cy) !== (p[j][1] > cy) && cx < ((p[j][0] - p[i][0]) * (cy - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
  }
  return inside ? "in" : "out";
}
async function empty() {
  // (a canvas without a context of its own cannot be turned into a picture: Chromium throws)
  if (!EMPTY) { const c = new OffscreenCanvas(1, 1); c.getContext("2d"); EMPTY = await (await c.convertToBlob({ type: "image/png" })).arrayBuffer(); }
  return EMPTY.slice(0);
}
// a tile of (nearly) one colour, what a service sends where it has no photo: its colour, or null
function blank(bmp) {
  const c = new OffscreenCanvas(8, 8), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data;
  let lo = 765, hi = 0;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return hi - lo < 9 ? [d[0], d[1], d[2]] : null;
}
// a tile half photo, half filler (a coast): the filler's own colour (learnt from the first tile all of it) made empty,
// pixel by pixel, where it covers at least a twentieth of the tile; a canvas, or null when there is none to take out
function keyed(bmp, fill) {
  const w = bmp.width, h = bmp.height, c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4)
    if (Math.abs(d[i] - fill[0]) <= 3 && Math.abs(d[i + 1] - fill[1]) <= 3 && Math.abs(d[i + 2] - fill[2]) <= 3) { d[i + 3] = 0; n++; }
  if (n < (w * h) / 20) return null;
  g.putImageData(img, 0, 0);
  return c;
}
// the picture cut along the border (or, wholly inside it, as it is: a tile with its filler taken out); a loose region
// with cut: along its outline widened by its margin (the outline filled and drawn round it with a line twice as wide)
async function cut(bmp, R, t, inside = false) {
  const w = bmp.width, h = bmp.height, c = new OffscreenCanvas(w, h), g = c.getContext("2d");
  const pad = R.cut ? margin(R, t) : 0, sx = w / (t[2] - t[0]), sy = h / (t[3] - t[1]), mx = (t[2] - t[0]) * 0.5 + pad, my = (t[3] - t[1]) * 0.5 + pad;
  const near = [t[0] - mx, t[1] - my, t[2] + mx, t[3] + my];
  if (!inside) g.beginPath();
  for (const r of inside ? [] : R.rings) {
    if (!meets(r.b, near)) continue;
    r.pts.forEach(([x, y], i) => (i ? g.lineTo((x - t[0]) * sx, (y - t[1]) * sy) : g.moveTo((x - t[0]) * sx, (y - t[1]) * sy)));
    g.closePath();
  }
  if (!inside && pad) {
    g.fillStyle = g.strokeStyle = "#000"; g.fill("evenodd");
    g.lineWidth = 2 * pad * sx; g.lineJoin = "round"; g.stroke();
    g.globalCompositeOperation = "source-in";
  } else if (!inside) g.clip("evenodd");
  g.drawImage(bmp, 0, 0);
  return (await c.convertToBlob({ type: "image/webp", quality: 0.9 })).arrayBuffer();
}
let protocol = false;
export function clipProtocol(addProtocol) {
  if (protocol || !addProtocol) return protocol;
  protocol = true;
  addProtocol("mini-clip", async (params, abort) => {
    const m = /^mini-clip:\/\/([\w-]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url), R = m && REGIONS.get(m[1]);
    if (!R) throw new Error("no such region");
    await load(R);
    const z = +m[2], x = +m[3], y = +m[4], n = 2 ** z, t = [x / n, y / n, (x + 1) / n, (y + 1) / n];
    // (a loose region's tiles by its outline are its service's own, uncut, unless it cuts them: see NATIONAL)
    let kind = z < R.from ? "out" : classify(R, t);
    if (kind === "edge" && R.loose && !R.cut) kind = "in";
    if (kind === "out") return { data: await empty() };
    const W = 20037508.342789244, box = [t[0] * 2 * W - W, W - t[3] * 2 * W, t[2] * 2 * W - W, W - t[1] * 2 * W].join(",");
    const res = await fetch(R.url.replace("{z}", z).replace("{x}", x).replace("{y}", y).replace("{bbox-epsg-3857}", box), { signal: abort?.signal });
    // (no photo there: a 404, a 400 or an error page instead of a picture; the picture under it shows)
    if (!res.ok || !/^image\//.test(res.headers.get("content-type") || "")) return { data: await empty() };
    const buf = await res.arrayBuffer();
    if (kind === "in" && !R.filler) return { data: buf };
    const bmp = await createImageBitmap(new Blob([buf], { type: res.headers.get("content-type") }));
    try {
      let src = bmp;
      if (R.filler) {
        const one = blank(bmp);
        if (one) { R.fill ??= one; return { data: await empty() }; }
        src = (R.fill && keyed(bmp, R.fill)) || bmp;
      }
      if (kind === "in" && src === bmp) return { data: buf };
      return { data: await cut(src, R, t, kind === "in") };
    } finally { bmp.close?.(); }
  });
  return true;
}

// outside: on the world map, which has no sea around Austria of its own (Austria's pages have "aussen"), the land
// beyond the border as { data, color }: drawn flat over the photo there (basemap.at has none outside Austria), so the
// neighbours read as plain map with their roads and names
// world: the whole world in the look (the world map), see BLUE_MARBLE. onSources: which pictures are on the screen
// ({ at, wien, s2, bm }: basemap.at, the City of Vienna, Sentinel-2, Blue Marble), for their credits (app.js)
// addProtocol (maplibregl's) and border (Austria's outline, GeoJSON): basemap.at cut to Austria on the world map
// data: a file of site/data/ by its path, as the deploy's address (the borders of NATIONAL)
export function startMiniatur(map, { tier = () => "30", pixelRatio = () => devicePixelRatio || 1, onSources = () => {}, outside = null, world = false, addProtocol = null, border = null, data = (p) => `/data/${p}` } = {}) {
  // (basemap.at's tiles reach beyond Austria, white there: on the world map cut to the border, see region)
  const clip = world && border && clipProtocol(addProtocol);
  const AT_TILES = clip ? region("at", BASEMAP, border) : BASEMAP;
  const nat = clip ? NATIONAL.map((r) => ({ ...r, tileFrom: r.from || 0, from: r.from ? r.from - 1 : NAT_FROM,
    tiles: region(r.id, r.url, (r.border || [`ortho/${r.id}.json`]).map(data), r.filler, { loose: r.loose, cut: r.cut, box: r.loose && r.box, from: r.from }) })) : [];
  const low = () => tier() === "eco";
  let on = false, paint, roof, fly = false;
  /* flying along with an aircraft (app.js flyQuiet): the map's middle is up at the aircraft, so the map's zoom tells
     how near the camera is to the aircraft, not to the ground: at cruise it reads 18 with the fields ten kilometres
     below, and a wheel or a pinch moved it by several levels while the ground hardly changed. Everything here that
     goes by the zoom then flipped as one zoomed: basemap.at's coarse and fine layers took turns (15 to 15.5), the
     City of Vienna's photo came and went (18.6), the brush grew fourfold past 18 and smeared the photo, the roads
     faded in and out. So while flying: one photo, basemap.at, at every zoom (its tiles still finer near the camera,
     as MapLibre picks them by distance), the roads at one strength, and the passes go by the zoom of the ground at
     the bottom of the screen, the nearest the camera sees (it changes smoothly with the camera's distance) */
  const zoomNow = () => {
    const z = map.getZoom();
    if (!fly) return z;
    try {
      const pos = map.getFreeCameraOptions().position, cam = pos.toLngLat(), alt = pos.toAltitude();
      const c = map.getCenter(), ce = map.getCenterElevation?.() ?? 0, cv = map.getCanvas();
      const g = map.unproject([cv.clientWidth / 2, cv.clientHeight - 1]);
      const flat = (a, b) => Math.hypot((b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 111320);
      const dc = Math.hypot(flat(cam, c), alt - ce), dg = Math.hypot(flat(cam, g), alt);
      if (dc > 1 && dg > dc && Number.isFinite(dg)) return z - Math.log2(dg / dc);
    } catch { /* as the map has it */ }
    return z;
  };
  const st0 = {}, st1 = {};
  const st3 = {}, st4 = {};
  // (only while lids are on the screen: the blocks are put away when the map looks straight down)
  const shown = (id) => map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") === "visible";
  const roofsOn = () => map.getZoom() >= 13.6 && Object.keys(HOUSES).some((id) => shown(id + "-dach"));
  // the view's matrix around the middle of the view (single precision on the GPU: small numbers stay exact), with
  // that middle in the map's units (cx, cy)
  const centred = (o) => {
    const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o, c = map.getCenter();
    const cx = (c.lng + 180) / 360, cy = (1 - Math.log(Math.tan(Math.PI / 4 + (c.lat * Math.PI) / 360)) / Math.PI) / 2;
    const m = new Float64Array(M);
    for (let i = 0; i < 4; i++) m[12 + i] = M[i] * cx + M[4 + i] * cy + M[12 + i];
    return { m, c, cx, cy };
  };
  // whether the paint pass runs in this frame (and the ground's copy for it): all Austria from afar is the map's own
  // picture, nothing to paint; the world's satellite picture at every zoom. Flying along, the ground can be that far
  // while the map's zoom is close: then the pass runs for the water only (far), whose key is on the screen from the
  // map's zoom 8, see WATER_KEY. (The driver's view: pitch past the map's usual 62; there the brush reads the screen's
  // smaller copies, see T)
  const passes = () => {
    const far = !world && zoomNow() < 8, pov = Math.min(1, Math.max(0, (map.getPitch() - 62) / 14));
    return { skip: far && map.getZoom() < 8, far, pov, mips: pov > 0 && !low() };
  };
  // the ground as the photos left it, before the water's key is drawn over it: what the paint pass paints
  const groundLayer = { id: "mini-ground", type: "custom", renderingMode: "2d",
    onAdd() { forget(st0); },
    render(gl) {
      const p = passes();
      if (p.skip) return;
      grab(gl, st0, p.mips); gl.bindTexture(gl.TEXTURE_2D, null);
      st0.fresh = true;
    },
    onRemove(_, gl) { if (st0.tex) gl.deleteTexture(st0.tex); forget(st0); } };
  const paintLayer = { id: "mini-paint", type: "custom", renderingMode: "2d",
    // (added again after the WebGL context was lost: the old textures are void, new ones are made on first use)
    onAdd(_, gl) { paint = program(gl, PAINT); forget(st1); forget(st3); },
    render(gl, o) {
      const { skip, far, pov, mips } = passes();
      if (skip) return;
      // the screen with the water's key; the ground under it from the pass before (or, had that not run, from here)
      const ground = st0.fresh && st0.tex;
      st0.fresh = false;
      const [w, h] = grab(gl, st1, !ground && mips);
      quad(gl, paint);
      gl.uniform1i(paint.u.key, 0);
      if (ground) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st0.tex); gl.uniform1i(paint.u.src, 1); gl.activeTexture(gl.TEXTURE0); }
      gl.uniform2f(paint.u.px, 1 / w, 1 / h);
      gl.uniform1f(paint.u.mip, mips ? 1 : 0);
      const z = zoomNow(), pr = Math.min(3, pixelRatio());   // (to 3: the driver's view is drawn finer than the screen, see egoSharp in app.js)
      // the brush grows with the screen's density and, past the photo's own finest level, with the zoom: its JPEG blocks
      // stay unseen. In the driver's view only towards the bottom of the screen, where the ground is near and large:
      // further up it lies far off and small, and samples that many pixels apart made it crawl as the camera moved
      // (from the horizon, hz, down to the bottom edge it grows to the full size). The edge line is lighter there too
      // (on ground seen that flat every kerb and shadow is an edge)
      const big = 1.5 * pr * Math.max(1, 2 ** (z - 18));
      gl.uniform1f(paint.u.r, big + (1.5 * pr - big) * pov);
      gl.uniform1f(paint.u.rn, big);
      // (the horizon's height on the screen, from below: MapLibre's field of view is 36.87 degrees)
      const tilt = Math.min(89, map.getPitch());
      gl.uniform1f(paint.u.hz, Math.min(1, 0.5 + 0.5 * Math.tan(((90 - tilt) * Math.PI) / 180) / Math.tan((18.435 * Math.PI) / 180)));
      gl.uniform1f(paint.u.line, 0.4 - 0.25 * pov);
      gl.uniform1f(paint.u.dk, 1 - 0.5 * Math.min(1, Math.max(0, (z - 17.5) / 1.5)));
      // far out (all Austria) the photo is a patchwork of flights: there the map keeps its own picture; red rock is no roof
      gl.uniform1f(paint.u.city, Math.min(1, Math.max(0, (z - 11.5) / 2)));
      gl.uniform1f(paint.u.cheap, low() ? 1 : 0);
      gl.uniform1f(paint.u.amount, world ? 1 : far ? 0 : Math.min(1, Math.max(0, (z - 8) / 1.5)));
      // the water's bank, wider close up, and its sky when tilted
      gl.uniform1f(paint.u.wr, pr * (6 + 8 * Math.min(1, Math.max(0, (z - 12) / 5))));
      gl.uniform1f(paint.u.tl, Math.min(1, tilt / 60));
      // the ripples: from where a ripple of 10 units is some 6 pixels long (about zoom 15.5 at Hamburg), not in the
      // driver's view (its near water would need them finer, its far water coarser) nor on the globe
      const upp = WAVE / (512 * 2 ** z * pr), wv = (1 - Math.min(1, Math.max(0, (upp - 0.9) / 0.9))) * (1 - pov);
      gl.uniform1f(paint.u.wv, map.getProjection?.()?.type === "globe" && z < 12 ? 0 : wv);
      if (wv > 0) {
        const { m, cx, cy } = centred(o), mod = (v) => ((v * WAVE) % 1000 + 1000) % 1000;
        gl.uniformMatrix4fv(paint.u.M, false, new Float32Array(m));
        gl.uniform2f(paint.u.wo, mod(cx), mod(cy));
      }
      done(gl);
      if (ground) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
      // the painted ground, for the roofs to take theirs from
      if (roofsOn()) { grab(gl, st3, false); gl.bindTexture(gl.TEXTURE_2D, null); }
    },
    onRemove(_, gl) { gl.deleteProgram(paint.p); for (const s of [st1, st3]) { if (s.tex) gl.deleteTexture(s.tex); forget(s); } } };
  const roofLayer = { id: "mini-roof", type: "custom", renderingMode: "2d",
    onAdd(_, gl) { roof = program(gl, ROOF); roof.eye = gl.getUniformLocation(roof.p, "eye"); forget(st4); },
    render(gl, o) {
      if (!roofsOn() || !st3.tex) return;
      grab(gl, st4, false);
      quad(gl, roof);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st3.tex);
      gl.uniform1i(roof.u.ground, 1);
      const { m, c } = centred(o);
      gl.uniformMatrix4fv(roof.u.M, false, new Float32Array(m));
      const mz = 1 / (40075016.686 * Math.cos((c.lat * Math.PI) / 180));
      gl.uniform1f(roof.u.mz, mz);
      gl.uniform1f(roof.eye, eyeHeight(m, mz));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    },
    onRemove(_, gl) { gl.deleteProgram(roof.p); if (st4.tex) gl.deleteTexture(st4.tex); forget(st4); } };
  const lensLayer = makeLens(map, { id: "mini-lens", low, taps: () => (tier() === "60" ? 8 : 4), pixelRatio, blur: false });

  /* the map's own layers, as the model shows them; what they were is kept to switch back */
  const kept = new Map();
  const keep = (id, kind, prop, value) => {
    if (!map.getLayer(id)) return;
    const k = `${id}|${kind}|${prop}`;
    if (!kept.has(k)) kept.set(k, kind === "paint" ? map.getPaintProperty(id, prop) : map.getLayoutProperty(id, prop));
    if (kind === "paint") map.setPaintProperty(id, prop, value); else map.setLayoutProperty(id, prop, value);
  };
  const restore = () => {
    for (const [k, v] of kept) {
      const [id, kind, prop] = k.split("|");
      if (!map.getLayer(id)) continue;
      if (kind === "paint") map.setPaintProperty(id, prop, v); else map.setLayoutProperty(id, prop, v);
    }
    kept.clear();
  };
  // the photo shows these itself: fields, forest, parks, blocks, flat roofs, small streets, the far view's thin tracks.
  // Close up the tracks stay: the clean streets (site/boden.mjs) cover the photo's, and the rails lie on top of them
  // in the model railway's colours (boden.mjs gives them those)
  const HIDE = ["block", "bahngrund", "acker", "weinberg", "wald", "wiese", "friedhof", "park", "sport", "haus", "ufer", "piste", "piste-linie", "piste-grund", "piste-saum", "piste-saum-osm", "piste-flaeche", "taxi-paving", "taxi-paving-lane",
    "weg", "gasse", "gleis", "bezirk-grenze"];
  const fade = (z0, a, z1) => ["interpolate", ["linear"], ["zoom"], z0, a, z1, 0];
  // a toy house: plaster walls in a few tones (picked from the height: the tiles' houses carry nothing else, and
  // neighbours mostly differ in height), and a roof lid that wears the photo's roof
  const pick = (h) => ["%", ["floor", ["*", h, 3.7]], 5];
  const walls = (h) => ["match", pick(h), 0, PAL.gelb, 1, "#EFE3C8", 2, PAL.sand, 3, "#F4ECDD", "#EAD3A2"];
  const keyed = (h) => ["rgb", 229.5, ["+", 76.5, ["*", 0.3825, ["min", ["max", h, 0], 300]]], 229.5];
  // (the churches keep their stone, their roofs wear the photo too: the Stephansdom its tiles)
  const HOUSES = { "haus-3d": ["coalesce", ["get", "render_height"], 12], "haus-wien": ["get", "h"], kirchen: ["get", "h"] };
  const BASES = { "haus-3d": ["coalesce", ["get", "render_min_height"], 0], "haus-wien": ["get", "b"], kirchen: ["get", "b"] };
  // (the lid: the top half metre of a house; the house itself ends where it begins)
  const lidBase = (id) => ["max", BASES[id], ["-", HOUSES[id], 0.5]];
  function restyle() {
    if (!on) return;
    for (const id of HIDE) keep(id, "layout", "visibility", "none");
    keep("bg", "paint", "background-color", "#6E8F55");
    // (the sea outside Austria is an opaque fill: MapLibre draws those before everything else, so the paint pass would
    // take it in too and turn it green; just under full opacity it is drawn in order, after the paint)
    keep("aussen", "paint", "fill-opacity", 0.999);
    // the water is painted by the paint pass from its key (see WATER_KEY); the map's own water only where that pass
    // does not run, on Austria's pages from afar (half see-through over the map's own picture, as before)
    const near = (a) => (world ? 0 : ["step", ["zoom"], a, 8, 0]);
    keep("wasser", "paint", "fill-color", PAL.see);
    keep("wasser", "paint", "fill-opacity", near(0.5));
    keep("bach", "paint", "line-color", PAL.see);
    keep("bach", "paint", "line-opacity", near(0.55));
    for (const id of ["wasser", "bach"]) keep(id, "layout", "visibility", world ? "none" : "visible");
    // the big roads stay as soft painted lines from afar; up close the photo's own streets are the streets
    // (flying along: at one strength, see fly)
    keep("strasse", "paint", "line-opacity", fly ? 0 : fade(13, 0.35, 15.5));
    keep("haupt", "paint", "line-opacity", fly ? 0.4 : ["interpolate", ["linear"], ["zoom"], 8, 0.7, 14, 0.4, 16.5, 0]);
    // the U-Bahn lines from afar only: close up the model shows the city as it is, and the trains ride on top. (A line
    // blended into the ground can match the roof key at its edges: from 13.6 on, where the lids are, there is none)
    // (and, as in the game look, only from the zoom where the U-Bahn blips come in: none on the map of all Austria)
    keep("ubahn", "paint", "line-opacity", fly ? 0 : ["interpolate", ["linear"], ["zoom"], 9.8, 0, 10.5, 0.8, 12, 0.8, 13.2, 0.5, 13.6, 0]);
    // (its track only where it runs above ground: what the game map shows faintly through the ground stays under it)
    const og = ["==", ["get", "og"], 1];
    keep("ubahn-bett", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, ["case", og, 0.9, 0]]);
    keep("ubahn-schwellen", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", og, 0.9, 0]]);
    for (const s of ["-1", "1"]) keep("ubahn-schiene" + s, "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", og, 1, 0]]);
    for (const [id, h] of Object.entries(HOUSES)) {
      if (!map.getLayer(id)) continue;
      if (id !== "kirchen") keep(id, "paint", "fill-extrusion-color", walls(h));
      // the house ends under its lid: drawn to its full height, its walls' top half metre lay in the same plane as the
      // lid's and the two fought over those pixels (a band that crawled along the top of every wall, worst seen flat
      // from the street), and its roof 5 cm under the lid's
      keep(id, "paint", "fill-extrusion-height", lidBase(id));
      const cap = id + "-dach";
      if (!map.getLayer(cap)) {
        const l = map.getLayer(id), order = map.getLayersOrder();
        // (the lid is opaque from its first zoom on: a key colour must not mix with what lies behind it)
        map.addLayer({ id: cap, type: "fill-extrusion", source: l.source, ...(l.sourceLayer ? { "source-layer": l.sourceLayer } : {}),
          minzoom: (l.minzoom || 0) + (id === "haus-3d" ? 0.6 : 0), ...(map.getFilter(id) ? { filter: map.getFilter(id) } : {}),
          paint: { "fill-extrusion-color": keyed(h), "fill-extrusion-height": h, "fill-extrusion-base": lidBase(id),
                   "fill-extrusion-vertical-gradient": false } }, order[order.indexOf(id) + 1]);
      }
    }
    syncHouses();
  }
  // the lids follow their houses (Wien's own model swaps the tiles' houses out, the flat view puts them away)
  function syncHouses() {
    if (!on) return;
    for (const id of Object.keys(HOUSES)) {
      const cap = id + "-dach";
      if (!map.getLayer(id) || !map.getLayer(cap)) continue;
      const f = map.getFilter(id), vis = map.getLayoutProperty(id, "visibility") || "visible";
      if (JSON.stringify(map.getFilter(cap) ?? null) !== JSON.stringify(f ?? null)) map.setFilter(cap, f);
      if ((map.getLayoutProperty(cap, "visibility") || "visible") !== vis) map.setLayoutProperty(cap, "visibility", vis);
    }
    // the passes sit right under the route, the labels and the vehicles, also after the city's model came in
    const order = map.getLayersOrder(), rc = order.indexOf("route-casing");
    // (not while a lost WebGL context has taken the passes away, until app.js puts them back)
    if (rc > 1 && map.getLayer("mini-roof") && map.getLayer("mini-lens") && (order[rc - 1] !== "mini-lens" || order[rc - 2] !== "mini-roof")) { map.moveLayer("mini-roof", "route-casing"); map.moveLayer("mini-lens", "route-casing"); }
  }
  // houses and the city's model arrive later (on demand): they get the same treatment
  const onStyle = () => {
    if (!on) return;
    // (so do the airports' paving and the close-up ground, added once the map is near them: hidden as they come)
    for (const id of HIDE) if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none") keep(id, "layout", "visibility", "none");
    if (Object.keys(HOUSES).some((id) => map.getLayer(id) && !map.getLayer(id + "-dach"))) restyle(); else syncHouses();
  };
  // in Wien the City's photo takes over close up, so basemap.at's tiles are not fetched under it as well
  const onMove = () => {
    if (!on || !map.getLayer("ortho")) return;
    // (flying along: basemap.at alone, at every zoom, see fly)
    const vis = (id, v) => { if (map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") !== v) map.setLayoutProperty(id, "visibility", v); };
    vis("ortho-far", fly ? "none" : "visible"); vis("ortho-wien", fly ? "none" : "visible");
    // (moveend comes with every frame while flying along: the range set only when it changes)
    const range = (lo, hi) => { const l = map.getLayer("ortho"); if (l.minzoom !== lo || l.maxzoom !== hi) map.setLayerZoomRange("ortho", lo, hi); };
    const z = map.getZoom(), b = map.getBounds(), over = (r) => b.getEast() > r[0] && b.getWest() < r[2] && b.getNorth() > r[1] && b.getSouth() < r[3];
    if (fly) range(0, 24);
    else {
      const c = map.getCenter(), wien = c.lng > WB[0] && c.lng < WB[2] && c.lat > WB[1] && c.lat < WB[3];
      range(NEAR, wien ? WIEN_FROM + 0.4 : 24);
    }
    // which pictures are on the screen: their credits show with them (see app.js). (On the globe the bounds are the
    // whole visible side.) A photo cut to a border is on it where its border meets the view (its box until the border
    // is loaded); Sentinel-2 is not where one such photo, fully in, covers the whole view. Flying along, moveend comes
    // with every frame: looked at twice a second
    if (fly && performance.now() - (onMove.at || 0) < 500) { syncHouses(); return; }
    onMove.at = performance.now();
    const [x0, y1] = merc([b.getWest(), b.getSouth()]), [x1, y0] = merc([b.getEast(), b.getNorth()]), view = [x0, y0, x1, y1];
    const meet = (id, box) => { const R = REGIONS.get(id); return R?.rings ? classify(R, view) !== "out" : over(box); };
    const fills = (id) => { const R = REGIONS.get(id); return !!R?.rings && classify(R, view) === "in"; };
    const shown = world ? nat.filter((r) => z >= r.from && meet(r.id, r.box)).map((r) => r.id) : [];
    // (a country by the sea leaves its sea, inside its border too, to Sentinel-2: see coast)
    const covered = world && ((z >= 9.5 && fills("at")) || (nat.some((r) => !r.coast && z >= r.from + 1 && shown.includes(r.id) && fills(r.id))));
    tell({ at: !world || (z >= 7.9 && meet("at", AT)), wien: !fly && z >= WIEN_FROM && over(WB), s2: world && (fly || z >= 5.5) && !covered, bm: world && !fly && z < 7.2, nat: shown });
    syncHouses();
  };
  bordered = () => { if (on) { onMove.at = 0; onMove(); } };
  let told = "";
  const tell = (s) => { const k = JSON.stringify(s); if (k !== told) { told = k; onSources(s); } };

  // (also after a lost WebGL context: the map keeps the photo layers and the lids, only the passes are gone; each
  // layer is added only where it is missing, the listeners never twice)
  function add() {
    if (world && !map.getSource("sat-bm")) {
      map.addSource("sat-bm", { type: "raster", tiles: [BLUE_MARBLE], tileSize: 256, maxzoom: 8, attribution: "" });
      map.addSource("sat-s2", { type: "raster", tiles: [S2], tileSize: 256, maxzoom: S2_MAX, attribution: "" });
    }
    if (!map.getSource("ortho")) {
      map.addSource("ortho", { type: "raster", tiles: [AT_TILES], tileSize: 256, maxzoom: 19, bounds: AT, attribution: "" });
      map.addSource("ortho-far", { type: "raster", tiles: [AT_TILES], tileSize: 512, maxzoom: 19, bounds: AT, attribution: "" });
      map.addSource("ortho-wien", { type: "raster", tiles: [WIEN], tileSize: 256, minzoom: 15, maxzoom: 21, bounds: WB, attribution: "" });
    }
    const before = map.getLayer("block") ? "block" : undefined;
    const put = (layer, at) => { if (!map.getLayer(layer.id)) map.addLayer(layer, at); };
    // (no fade-in: a reloaded tile shows at once, the coarser one under it stays until then)
    if (world) {
      for (const r of nat) if (!map.getSource("nat-" + r.id)) map.addSource("nat-" + r.id, { type: "raster", tiles: [r.tiles], tileSize: 256, minzoom: r.tileFrom, maxzoom: r.max, bounds: r.box, attribution: "" });
      if (REGIONS.has("at")) load(REGIONS.get("at")).catch(() => {});
      put({ id: "sat-bm", type: "raster", source: "sat-bm", maxzoom: 7.2, paint: { "raster-fade-duration": 0, "raster-resampling": "linear" } }, before);
      put({ id: "sat-s2", type: "raster", source: "sat-s2", minzoom: 5.5, paint: { "raster-fade-duration": 0, "raster-resampling": "linear", "raster-opacity": ["interpolate", ["linear"], ["zoom"], 5.5, 0, 7, 1] } }, before);
      for (const r of nat) put({ id: "nat-" + r.id, type: "raster", source: "nat-" + r.id, minzoom: r.from, paint: { "raster-fade-duration": 0, "raster-resampling": "linear", "raster-opacity": ["interpolate", ["linear"], ["zoom"], r.from, 0, r.from + 1, 1] } }, before);
    }
    put({ id: "ortho-far", type: "raster", source: "ortho-far", minzoom: 7.9, maxzoom: NEAR + 0.5, paint: { "raster-fade-duration": 0, "raster-resampling": "linear", "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 9.5, 1] } }, before);
    put({ id: "ortho", type: "raster", source: "ortho", minzoom: NEAR, paint: { "raster-fade-duration": 0, "raster-resampling": "linear" } }, before);
    put({ id: "ortho-wien", type: "raster", source: "ortho-wien", minzoom: WIEN_FROM, paint: { "raster-fade-duration": 0 } }, before);
    put(groundLayer, before);
    put(paintLayer, before);
    // the water's key, between the ground's copy and the paint pass: the map's water areas and streams in magenta,
    // which the pass turns into painted water (see PAINT), and over them the bridges and piers in another colour, which
    // the pass reads as dry: there it paints the photo's own bridge. (Just under full opacity, as "aussen": an opaque
    // layer is drawn before everything else)
    const keyed = (id, of, type, paint, o = {}) => {
      const l = map.getLayer(of);
      if (!l) return;
      // (already there, as after a lost WebGL context: kept right under the paint pass, over the ground's copy)
      if (map.getLayer(id)) { map.moveLayer(id, "mini-paint"); return; }
      map.addLayer({ id, type, source: l.source, "source-layer": o.layer || l.sourceLayer, filter: o.filter || map.getFilter(of) || true,
        minzoom: o.minzoom ?? (world ? 0 : 8), ...(type === "line" ? { layout: { "line-join": "round", "line-cap": o.cap || "round" } } : {}), paint }, "mini-paint");
    };
    keyed("mini-wasser", "wasser", "fill", { "fill-color": WATER_KEY, "fill-opacity": 0.999 });
    keyed("mini-bach", "bach", "line", { "line-color": WATER_KEY, "line-opacity": 0.999, "line-width": map.getPaintProperty("bach", "line-width") });
    // (a bridge about as wide as it is, in metres by its class, rather more than less: past its edge the photo's own
    // water is told apart by its colour, see PAINT. In points of the map at about 50 degrees north: 50300 m a point at
    // zoom 0)
    const cls = ["get", "class"], metres = (m) => ["interpolate", ["exponential", 2], ["zoom"], 12, ["*", m, 4096 / 50300], 22, ["*", m, 4194304 / 50300]];
    const wide = ["match", cls, ["motorway", "trunk"], 26, "primary", 20, ["secondary", "tertiary"], 16, ["rail", "transit"], 11, ["minor", "service"], 12, ["track", "path"], 6, 10];
    keyed("mini-bruecke", "wasser", "line", { "line-color": BRIDGE_KEY, "line-opacity": 0.999, "line-width": metres(wide) },
      { layer: "transportation", minzoom: 12, cap: "butt", filter: ["all", ["==", ["get", "brunnel"], "bridge"], ["!=", cls, "ferry"]] });
    keyed("mini-steg", "wasser", "line", { "line-color": BRIDGE_KEY, "line-opacity": 0.999, "line-width": metres(4) },
      { layer: "transportation", minzoom: 14, cap: "butt", filter: ["all", ["==", cls, "pier"], ["==", ["geometry-type"], "LineString"]] });
    if (outside) {
      if (!map.getSource("mini-mask")) map.addSource("mini-mask", { type: "geojson", data: outside.data });
      // (just under full opacity, as "aussen" above: an opaque fill would be drawn before the paint pass and painted)
      put({ id: "mini-aussen", type: "fill", source: "mini-mask", paint: { "fill-color": outside.color, "fill-opacity": 0.999, "fill-antialias": false } }, before);
    }
    const top = map.getLayer("route-casing") ? "route-casing" : undefined;
    put(roofLayer, top);
    put(lensLayer, top);
    restyle();
    onMove();
    map.off("styledata", onStyle); map.off("moveend", onMove);
    map.on("styledata", onStyle); map.on("moveend", onMove);
  }
  function remove() {
    map.off("styledata", onStyle); map.off("moveend", onMove);
    for (const id of ["mini-lens", "mini-roof", "mini-aussen", "mini-paint", "mini-wasser", "mini-bach", "mini-bruecke", "mini-steg", "mini-ground", "ortho-wien", "ortho", "ortho-far", ...nat.map((r) => "nat-" + r.id), "sat-s2", "sat-bm", ...Object.keys(HOUSES).map((h) => h + "-dach")]) if (map.getLayer(id)) map.removeLayer(id);
    restore();
    tell({ at: false, wien: false, s2: false, bm: false, nat: [] });
  }
  return {
    // (on again while on: its passes are put back where a lost WebGL context took them, see add)
    set(v) { if (v === on && !(v && !map.getLayer("mini-paint"))) return; on = v; if (v) add(); else remove(); map.triggerRepaint(); },
    get on() { return on; },
    // whether the roof pass gives key-coloured pixels the photo's roof in this frame (a model of its own, as the
    // landmarks' in site/landmarks.mjs, draws its roofs in the key then)
    get keyed() { return on && roofsOn(); },
    // whether a place has sharp photos (Austria's or one of NATIONAL's): close up there the look stays (app.js). Before
    // its border is loaded, a region's box answers, and the border is asked for
    sharp(lng, lat) {
      const [x, y] = merc([lng, lat]), t = [x, y, x, y];
      for (const [id, box] of [["at", AT], ...nat.map((r) => [r.id, r.box])]) {
        if (lng < box[0] || lng > box[2] || lat < box[1] || lat > box[3]) continue;
        const R = REGIONS.get(id);
        if (!R) continue;
        if (!R.rings) { load(R).catch(() => {}); return true; }
        if (classify(R, t) !== "out") return true;
      }
      return false;
    },
    national: nat,
    // flying along with an aircraft or not (app.js flyQuiet): see zoomNow
    fly(v) { v = !!v; if (v === fly) return; fly = v; if (on) { restyle(); onMove(); map.triggerRepaint(); } },
    // whether the look has this property of the map in hand (kept to give back when it is switched off): then others
    // leave it alone, and a value given here is what it comes back to (app.js dimForTrip, the U-Bahn during a trip)
    owns(id, kind, prop, original) {
      const k = `${id}|${kind}|${prop}`;
      if (!on || !kept.has(k)) return false;
      if (original !== undefined) kept.set(k, original);
      return true;
    },
    lens: lensLayer.p,
    // (the power setting changed: the passes follow it in the next frame)
    refresh() { if (on) map.triggerRepaint(); },
  };
}
