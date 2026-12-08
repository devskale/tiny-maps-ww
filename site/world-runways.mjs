// The runways of the world's airports with scheduled service beyond the 46 of site/runways.mjs: OurAirports (public
// domain, https://ourairports.com/data/), written by scripts/world_runways.py into squares of 15 degrees under
// site/data/runways (about 400 KB for 3,161 airports in 153 squares, the largest 27 KB), each airport in the shape of
// site/runways.mjs: its field height, and per runway both thresholds, width, numbers and the paving beyond each.
// Loaded only where a page needs them: the squares round its view (site/aircraft.mjs, from zoom 5) and round the
// aircraft followed or flown along with and its destination. One instance for the page (every module imports it
// with the same ?v=): the aircraft layer prepares what comes, the cockpit's navigation display and approach find a
// destination's runways here by its ICAO code.
const ver = new URL(import.meta.url).search;
const base = new URL("./data/runways/", import.meta.url);
let index = null, indexP = null, cell = 15;
const cells = new Map();          // "south_west" -> "loading" | true
const byIcao = new Map();         // ICAO -> its record
const subs = new Set();

// fn(list): called with every airport record that has come, now (all so far) and as more come
export function onAirports(fn) {
  subs.add(fn);
  if (byIcao.size) fn([...byIcao.values()]);
  return () => subs.delete(fn);
}
// an airport's record, if its square has come
export function airport(icao) { return byIcao.get(icao) || null; }

function loadIndex() {
  indexP ||= fetch(new URL("index.json" + ver, base)).then((r) => (r.ok ? r.json() : null)).then((j) => { index = j?.n || {}; cell = j?.cell || 15; return index; })
    .catch(() => { indexP = null; return null; });
  return indexP;
}
function load(key) {
  if (cells.has(key) || !index?.[key]) return;
  cells.set(key, "loading");
  fetch(new URL(key + ".json" + ver, base)).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((list) => {
    cells.set(key, true);
    const fresh = list.filter((a) => a?.icao && !byIcao.has(a.icao));
    for (const a of fresh) byIcao.set(a.icao, a);
    if (fresh.length) for (const fn of subs) { try { fn(fresh); } catch (e) { console.warn(e); } }
  }).catch(() => cells.delete(key));
}
// the squares a box west, south, east, north (degrees; east may lie past 180) touches: at most `most` of them, those
// nearest its middle (zoom 5 on a wide screen touches 15)
export async function needBox(w, s, e, n, most = 12) {
  if (!index && !(await loadIndex())) return;
  if (e < w) e += 360;
  const i0 = Math.floor(Math.max(-90, s) / cell), i1 = Math.floor(Math.min(89.99, n) / cell), j0 = Math.floor(w / cell), j1 = Math.floor(e / cell);
  const ci = (s + n) / 2 / cell - 0.5, cj = (w + e) / 2 / cell - 0.5, keys = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const lon = ((((j * cell + 180) % 360) + 360) % 360) - 180, key = `${i * cell}_${lon}`;
    if (index[key]) keys.push([key, (i - ci) ** 2 + (j - cj) ** 2]);
  }
  keys.sort((a, b) => a[1] - b[1]).slice(0, most).forEach(([key]) => load(key));
}
// round a place, pad degrees of latitude each way (and as many kilometres east and west)
export function need(lat, lon, pad = 0.5) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const k = pad / Math.max(0.1, Math.cos(lat * Math.PI / 180));
  return needBox(lon - Math.min(k, 30), lat - pad, lon + Math.min(k, 30), lat + pad);
}
