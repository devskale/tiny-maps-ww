// The aircraft relay: one small server that asks an open ADS-B service for the aircraft around fixed circles, at most
// once per AIR_GAP_MS for everyone, and hands the map's visitors what lies in their view, plus a board of the arrivals
// and departures it saw at an airport. No visitor ever asks the ADS-B service directly (docs/aircraft.md).
//
// What it reads: the fast regions (Vienna's airport, Austria and its neighbours, 22 European capitals) at their own
// rates while someone looks at them closely, and in the gaps between those the circles of a fixed world grid
// (relay/grid.json, scripts/air_grid.py) that someone's view covers, the busiest and those nearest the view's middle
// first. Between readings it keeps every aircraft and moves it on along its track (or its known route), for a few
// minutes. Nobody looking: no request at all.
//
//   deno run --allow-net --allow-env --allow-read relay/air.mjs
//   AIR_PORT=8790                         port (127.0.0.1 unless AIR_HOST says otherwise)
//   AIR_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at   the pages allowed to read it (CORS)
//   AIR_ALWAYS=wien                       regions read even when nobody looks (their boards keep their history)
//   AIR_GAP_MS=1100                       the least time between two requests to the primary source
//   AIR_GRID=off                          no world grid: only the fast regions, as before 2026-12-06
//   AIR_FALLBACK_PER_DAY=100              how many requests a day the fallback may take (adsb.lol: 500 a day per address,
//                                         shared with the traces below: these keep 100 of them)
//   AIR_TRACE_PER_DAY=400                 how many aircraft traces a day the cards may ask adsb.lol for (earlier legs today)
//   AIR_LOL_PER_DAY=450                   all requests to adsb.lol in a day together (fallback, traces, searches): the
//                                         three budgets above add up to 650, adsb.lol allows 500 a day per address
//                                         without a key; whichever comes first stops, as does adsb.lol's own count
//   AIR_STATE_DIR=/var/lib/air            where the relay keeps what it learns (take-off and landing times, 45 days);
//                                         none: kept in memory only
//   ADSBLOL_KEY=...                       a key for adsb.lol, if one was given (more requests a day, see its terms)
//   AIR_REPLAY=reading.json               no network: a recorded reading (adsb.fi's format), moved on along each track
//   AIR_SYNTH=world                       no network: made-up traffic between the world's hubs (relay/synth.mjs), for tests
//   AIR_NO_ROUTES=1                       no route lookups (standing-data files from GitHub)
//   AIR_GLOBAL=                           a source of all aircraft worldwide in one call (none yet: see GLOBAL below)
//   AIR_METAR=off                         no METARs (the airports' QNH for the cockpit, from aviationweather.gov)
// local/serve.mjs runs the same code inside the portable app, under /air on its own address.

import AIRPORTS from "./airports.json" with { type: "json" };
import GRID from "./grid.json" with { type: "json" };
import WORLD_AIRPORTS from "./world-airports.json" with { type: "json" };

const R = Math.PI / 180, NM = 1852, FT = 0.3048, KT = NM / 3600;
const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };
// The visitor's address only as a pseudonym (as relay/api.mjs counts): a hash with a key that lives in memory alone and
// is new every day and at every start; one IPv6 subscriber, a whole /64, is one. No address is kept anywhere, only the
// counts under the pseudonym, and those are dropped as soon as they have run out
function ipv6Prefix(ip) {
  const s = ip.split("%")[0].toLowerCase();
  const [l, r] = s.split("::");
  const lp = l ? l.split(":") : [], rp = r !== undefined ? (r ? r.split(":") : []) : [];
  if (r !== undefined && lp.length + rp.length <= 8) {
    const full = [...lp, ...Array(8 - lp.length - rp.length).fill("0"), ...rp];
    return full.slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
  }
  return lp.slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
}
export function pseudonyms(clock = Date.now) {
  let key = null, day = NaN;
  return async (ip) => {
    ip = String(ip || "?").trim();
    if (ip.includes(":")) ip = ipv6Prefix(ip);
    const d = Math.floor(clock() / 86400000);
    if (d !== day || !key) { key = crypto.getRandomValues(new Uint8Array(32)); day = d; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([...key, ...new TextEncoder().encode(ip)])));
    return "p" + [...h.subarray(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
}

// the regions the relay reads: a middle and a radius (at most 250 nautical miles, the sources' limit) and how often
// while someone looks at them. Vienna's airport often, all Austria and its neighbours every few seconds, the other
// European capitals less often
export const REGIONS = [
  { id: "wien", lat: 48.11, lon: 16.57, nm: 60, every: 2000 },
  { id: "at", lat: 47.6, lon: 13.6, nm: 250, every: 6000 },
  ...[["berlin", 52.5, 13.4], ["paris", 48.86, 2.35], ["london", 51.5, -0.12], ["madrid", 40.4, -3.7], ["rom", 41.9, 12.5],
    ["warschau", 52.2, 21.0], ["amsterdam", 52.37, 4.9], ["kopenhagen", 55.68, 12.57], ["stockholm", 59.33, 18.07],
    ["oslo", 59.9, 10.75], ["helsinki", 60.17, 24.94], ["lissabon", 38.72, -9.14], ["athen", 37.98, 23.73],
    ["bukarest", 44.43, 26.1], ["sofia", 42.7, 23.3], ["belgrad", 44.8, 20.46], ["dublin", 53.35, -6.26],
    ["kyjiw", 50.45, 30.52], ["istanbul", 41.0, 28.98], ["riga", 56.95, 24.1], ["budapest", 47.5, 19.04], ["zuerich", 47.4, 8.55]]
    .map(([id, lat, lon]) => ({ id, lat, lon, nm: 200, every: 15000 })),
];
// the world grid: circles of 250 nautical miles over land with cities, busy airspace and busy sea lanes (no empty
// ocean, no polar caps, no empty deserts), each with a prior weight of the traffic to expect there. Made once by
// scripts/air_grid.py. Read only while a view covers a circle and in the gaps the fast regions leave
export const CELLS = GRID.map(([lat, lon, w], i) => ({ id: "g" + i, lat, lon, nm: 250, prior: w, cell: true }));
for (const g of [...REGIONS, ...CELLS]) {
  const dLat = (g.nm * NM) / 111320, dLon = dLat / Math.max(0.05, Math.cos(g.lat * R));
  g.box = [g.lon - dLon, g.lat - dLat, g.lon + dLon, g.lat + dLat];
}
// a fast region counts as close-up demand only from a view at this zoom or closer: a world or continent view would
// otherwise want all 24 at their rates (1.5 requests a second, three times the budget); far out the grid covers them
export const FAST_ZOOM = 5;
// a grid circle: read at most every CELL_MIN ms (one a ride along is in: RIDE_MIN), at least every CELL_MAX ms while
// it is wanted (then before any busier one), and one whose middle lies this deep inside a fast region that is read
// is left to that region (150 nm deep: most of the circle inside it; one at a region's edge, as Frankfurt in the
// Austria and Zurich regions, is read on its own)
const CELL_MIN = 6000, RIDE_MIN = 3000, CELL_MAX = 600000, COVER_NM = 150, SPARSE = 10;
// how long an aircraft is kept without a reading: moved on along its way meanwhile. A fast region's aircraft that
// its region's next readings no longer have is gone after MISSING s (as before: the boards' landings rely on it); any
// other after KEEP s (the grid's circles come round every few minutes); one standing on the ground after GROUND_KEEP s
export const MISSING = 60, KEEP = 270, GROUND_KEEP = 90, MISSING_LOW = 25;
// (low near an airport: under 3,000 ft within 15 km of one: an aircraft gone from a reading there has most likely
// landed or dropped below the receivers; it goes after MISSING_LOW s, not flown on at its last height)

// what kind of model an aircraft gets: S small (propeller, business jet), R regional, N narrow body, W wide body,
// H helicopter. By its type code first, by its emitter category only where the type says nothing (a Cessna 441
// sent with the helicopter category stays a small plane)
const WIDE = new Set("A306 A30B A310 A332 A333 A338 A339 A342 A343 A345 A346 A359 A35K A388 B742 B744 B748 B762 B763 B764 B772 B773 B77L B77W B778 B779 B788 B789 B78X MD11 DC10 IL96 IL76 A400 C17 A124 A225 B74S BLCF A3ST".split(" "));
const REGIONAL = new Set("E170 E175 E190 E195 E290 E295 E75L E75S CRJ1 CRJ2 CRJ7 CRJ9 CRJX AT43 AT44 AT45 AT46 AT72 AT73 AT75 AT76 DH8A DH8B DH8C DH8D SF34 F70 F100 RJ70 RJ85 RJ1H B461 B462 B463 SB20 D328 J328 E135 E145 SU95 AN24 AN26 L410".split(" "));
const NARROW = /^(A31[89]|A32[01]|A[12]\dN|B73\d|B3[789]M|B3XM|B75[23]|B712|BCS[13]|MD[89]\d|C919|T204|A21N)$/;
const HELI = new Set("EC20 EC30 EC35 EC45 EC55 EC75 H125 H130 H135 H145 H160 H175 AS50 AS55 AS65 AS32 A109 A119 A139 A169 A189 AW139 R22 R44 R66 B06 B407 B412 B429 S76 S92 MI8 NH90 BK17 UH1 H47 EH10".split(" "));
const SMALL = /^(C1\d\d|C2\d\d|C3\d\d|C4\d\d|C5\d\d|C6\d\d|C7\d\d|C25.|C5..|C6..|C68A|C700|PA\d\d|P28.|P32.|P46.|DA\d\d|DV20|BE\d\d|B350|SR2\d|PC\d\d|TBM\d|M20.|G115|WT9|EV97|SIRA|ULAC|GLID|E50P|E55P|LJ\d\d|GLF\d|GL\d.|FA\d.|F2TH|F900|CL30|CL35|CL60|H25.|PRM1|BE40|PC24|DHC\d|DH8.|AN2|Z42|ZLIN|TB\d\d|RV\d+|C42|DR40|SAVG|CRUZ|SF25|ASK.|DG\d+)/;
export function modelClass(t, cat) {
  if (t) {
    if (HELI.has(t)) return "H";
    if (WIDE.has(t)) return "W";
    if (REGIONAL.has(t)) return "R";
    if (NARROW.test(t)) return "N";
    if (SMALL.test(t)) return "S";
  }
  return { A1: "S", A2: "S", A3: "N", A4: "N", A5: "W", A6: "N", A7: "H", B1: "S", B4: "S", B6: "S" }[cat] || (t ? "S" : "N");
}

// one aircraft of a source's answer in our form, or null for what is no aircraft (a tower, a ground vehicle, a
// position that is too old)
const NOT_PLANES = new Set(["TWR", "GND", "SERV", "EMER", "BALL", "SHIP"]);
export function normalise(a, now, src) {
  if (!a || typeof a.hex !== "string" || !Number.isFinite(a.lat) || !Number.isFinite(a.lon)) return null;
  const t = typeof a.t === "string" ? a.t.trim().toUpperCase() : "";
  if (NOT_PLANES.has(t) || /^C\d/.test(a.category || "")) return null;
  const age = Number.isFinite(a.seen_pos) ? a.seen_pos : Number.isFinite(a.seen) ? a.seen : 0;
  if (age > 40) return null;
  let cs = typeof a.flight === "string" ? a.flight.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{2,8}$/.test(cs) || /^0+$/.test(cs)) cs = "";
  const ground = a.alt_baro === "ground";
  // the height above the sea, in feet. The barometric altitude is counted from standard pressure (1013.25 hPa): on
  // 2026-12-05 the pressure over Vienna was 1037 hPa and it read about 650 ft low (an Embraer rolling out on a field
  // at 600 ft reported -50). So the satellite height, less the geoid's 150 ft or so over Central Europe; without it
  // the barometric one corrected by the pressure the crew set, where it is sent; else as it is
  const alt = ground ? null : Number.isFinite(a.alt_geom) ? a.alt_geom - 150
    : Number.isFinite(a.alt_baro) ? a.alt_baro + (Number.isFinite(a.nav_qnh) && Math.abs(a.nav_qnh - 1013.25) < 60 ? (a.nav_qnh - 1013.25) * 27.3 : 0) : null;
  const num = (v) => (Number.isFinite(v) ? v : null);
  return {
    hex: a.hex.toLowerCase().replace(/[^0-9a-f~]/g, "").slice(0, 7), cs, t, r: typeof a.r === "string" ? a.r.trim().slice(0, 10) : "",
    desc: typeof a.desc === "string" ? a.desc.slice(0, 40) : "", lat: a.lat, lon: a.lon, ground: ground || (alt == null && num(a.gs) != null && a.gs < 40),
    // (on the ground the track is often the last one from the air, frozen, while the heading turns with the aircraft:
    // seen on 2026-12-06 at VIE, an A319 turning off the runway kept "track 295.66" for half a minute)
    alt, gs: num(a.gs), trk: ground ? num(a.true_heading) ?? num(a.track) : num(a.track) ?? num(a.true_heading), vr: num(a.baro_rate) ?? num(a.geom_rate),
    pt: now - age, cat: a.category || "", cls: modelClass(t, a.category), src,
    // (the transponder code it sends, four octal digits)
    sq: typeof a.squawk === "string" && /^[0-7]{4}$/.test(a.squawk) ? a.squawk : "",
    // (what the crew set on the autopilot, where it is sent: the selected altitude and heading, the pressure set, the
    // engaged modes, and the barometric altitude as the altimeter reads it; for the cockpit's instruments, see /flight)
    nav: navOf(a, num),
    // (the cruise level its flight management system has, where it is sent: how far it means to fly, see guessRoute)
    fms: num(a.nav_altitude_fms),
  };
}

// the autopilot's settings in a reading (readsb's nav_* fields), null when none came
function navOf(a, num) {
  const alt = num(a.nav_altitude_mcp) ?? num(a.nav_altitude_fms), hdg = num(a.nav_heading), qnh = num(a.nav_qnh);
  const modes = Array.isArray(a.nav_modes) ? a.nav_modes.filter((m) => typeof m === "string").slice(0, 8) : null;
  const baro = num(a.alt_baro);
  // (and the speeds the aircraft reports itself, where it does: indicated and true airspeed in knots, the Mach number)
  const ias = num(a.ias), tas = num(a.tas), mach = num(a.mach);
  if (alt == null && hdg == null && qnh == null && !modes && ias == null && tas == null && mach == null) return null;
  return { alt, hdg, qnh, modes, baro, ias, tas, mach };
}

// distances on the sphere, in metres, and bearings in degrees
export function dist(lat1, lon1, lat2, lon2) {
  const a = Math.sin(((lat2 - lat1) * R) / 2) ** 2 + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.sin(((lon2 - lon1) * R) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * R) * Math.cos(lat2 * R);
  const x = Math.cos(lat1 * R) * Math.sin(lat2 * R) - Math.sin(lat1 * R) * Math.cos(lat2 * R) * Math.cos((lon2 - lon1) * R);
  return (Math.atan2(y, x) / R + 360) % 360;
}
const angle = (a, b) => { const d = Math.abs((((a - b) % 360) + 540) % 360 - 180); return d; };
// the distance of a point from the great circle between two others (metres), and whether it lies between them
function crossTrack(lat, lon, a, b) {
  const d13 = dist(a.lat, a.lon, lat, lon) / 6371000, t13 = bearing(a.lat, a.lon, lat, lon) * R, t12 = bearing(a.lat, a.lon, b.lat, b.lon) * R;
  const xt = Math.asin(Math.sin(d13) * Math.sin(t13 - t12)) * 6371000;
  const along = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt / 6371000)))) * 6371000;
  return { xt: Math.abs(xt), along, len: dist(a.lat, a.lon, b.lat, b.lon) };
}

// the point a distance d (metres) from a place along the great circle that starts out on bearing b (degrees)
export function travel(lat, lon, b, d) {
  const k = d / 6371000, p1 = lat * R, l1 = lon * R, t = b * R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(k) + Math.cos(p1) * Math.sin(k) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(k) * Math.cos(p1), Math.cos(k) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 / R, lon: ((l2 / R + 540) % 360) - 180 };
}

// where an aircraft is s seconds after its reading, as far as can be told without a new one: standing on the ground
// it stays; in the air it flies on at its ground speed, along the great circle to its destination when its checked
// route is known and it is heading there (within 30 degrees), else along the great circle its track starts; climbing or
// sinking at its rate for at most two minutes (then level), never below 2,000 ft unless it was lower, never above its
// height or 41,000 ft, whichever is more; and never past its destination. Returns place, height (ft) and track
export function moveOn(a, s, route = null) {
  if (!(s > 0) || a.ground || !(a.gs > 30)) return { lat: a.lat, lon: a.lon, alt: a.alt, trk: a.trk };
  // (low and coming down: about to land; not flown on past half a minute, it would sail over the field at its height)
  if (a.alt != null && a.alt < 3000 && (a.vr ?? 0) < -300) s = Math.min(s, 30);
  let d = a.gs * KT * s, trk = a.trk ?? 0, at;
  const to = route?.to;
  if (to && Number.isFinite(to.lat) && a.trk != null) {
    const left = dist(a.lat, a.lon, to.lat, to.lon), b0 = bearing(a.lat, a.lon, to.lat, to.lon);
    if (left > 20000 && angle(a.trk, b0) < 30) {
      d = Math.min(d, left * 0.97);
      at = travel(a.lat, a.lon, b0, d);
      trk = bearing(at.lat, at.lon, to.lat, to.lon);
    }
  }
  if (!at) {
    at = travel(a.lat, a.lon, trk, d);
    // (the bearing at the end of that great circle: the track it then flies)
    trk = (bearing(at.lat, at.lon, a.lat, a.lon) + 180) % 360;
  }
  let alt = a.alt;
  if (alt != null && a.vr) {
    alt += (a.vr / 60) * Math.min(s, 120);
    alt = Math.max(Math.min(a.alt, 2000), Math.min(Math.max(a.alt, 41000), alt));
  }
  return { lat: at.lat, lon: at.lon, alt, trk };
}

// the world's airports with scheduled service (relay/world-airports.json, OurAirports, public domain; written by
// scripts/air_airports.py), by squares of a degree: the airport an aircraft took off from or landed at anywhere
export const WORLD = WORLD_AIRPORTS.map(([icao, iata, name, city, lat, lon, ft]) => ({ icao, iata, name, city, lat, lon, ft }));
const worldGrid = new Map(), worldByIata = new Map(), worldByIcao = new Map();
for (const a of WORLD) {
  const k = Math.floor(a.lat) + ":" + Math.floor(a.lon);
  (worldGrid.get(k) || worldGrid.set(k, []).get(k)).push(a);
  worldByIata.set(a.iata, a); worldByIcao.set(a.icao, a);
}
export function airportNear(lat, lon, within = 8000) {
  let best = null, bd = within;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const a of worldGrid.get((Math.floor(lat) + i) + ":" + (Math.floor(lon) + j)) || []) {
    const d = dist(lat, lon, a.lat, a.lon);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

// an aircraft's flights in a readsb trace (adsb.lol's /1/trace/full: { timestamp, trace: [[s after timestamp, lat, lon,
// altitude ft or "ground", ground speed, track, flags, ...]] }): each stretch in the air is a flight, split where the
// trace marks a new leg (flag 2) or where it was out of reach for over 20 minutes while low on both sides. Its take-off
// and landing at the airport nearest the last point on the ground before (the first after) it, or the first (last)
// point in the air when low. Times in seconds (UTC). The flight still under way (in the air at the trace's end) is last
export function legsOf(tr, near = airportNear) {
  const t0 = Number(tr?.timestamp) || 0, pts = Array.isArray(tr?.trace) ? tr.trace : [];
  const P = pts.filter((p) => Array.isArray(p) && Number.isFinite(p[1]) && Number.isFinite(p[2]))
    .map((p) => ({ t: t0 + p[0], lat: p[1], lon: p[2], ground: p[3] === "ground", alt: p[3] === "ground" ? 0 : Number(p[3]) || 0, leg: (p[6] & 2) !== 0 }));
  const legs = [];
  let cur = null, prev = null;
  for (const p of P) {
    const split = prev && (p.leg || (!p.ground && !prev.ground && p.t - prev.t > 1200 && p.alt < 10000 && prev.alt < 10000));
    if (!p.ground) {
      if (!cur || split || prev?.ground) { cur = { pts: [], before: prev?.ground && !split ? prev : null, after: null }; legs.push(cur); }
      cur.pts.push(p);
    } else if (cur && !cur.after && prev && !prev.ground) cur.after = p;
    prev = p;
  }
  return legs.map((L, i) => {
    const a = L.pts[0], b = L.pts.at(-1), last = i === legs.length - 1 && !L.after;
    const offAt = L.before || (a.alt < 3000 ? a : null), onAt = L.after || (!last && b.alt < 3000 ? b : null);
    return {
      from: offAt && near(offAt.lat, offAt.lon, L.before ? 8000 : 25000), off: offAt ? a.t : null,
      to: onAt && near(onAt.lat, onAt.lon, L.after ? 8000 : 25000), on: onAt ? (L.after ? L.after.t : b.t) : null, now: last,
      // (its places in the air: { t, lat, lon, alt (ft) }, see pathOfLeg)
      pts: L.pts,
    };
  });
}

// a flight's way from its trace, for the map's route: [t (s), lat, lon, ft] as the relay's trail, a place every 90 s
// or when the height changed by 1,000 ft, the last one always, 900 at most (a 13-hour flight at 90 s is 520)
export function pathOfLeg(pts) {
  const out = [];
  for (let i = 0; i < (pts || []).length; i++) {
    const q = pts[i], l = out[out.length - 1];
    if (l && i < pts.length - 1 && q.t - l[0] < 90 && Math.abs(q.alt - l[3]) < 1000) continue;
    out.push([Math.round(q.t), Math.round(q.lat * 1e4) / 1e4, Math.round(q.lon * 1e4) / 1e4, Math.round(q.alt)]);
  }
  while (out.length > 900) for (let i = out.length - 2; i > 0; i -= 2) out.splice(i, 1);
  return out;
}

// a flight's way for the day's map (/trace with paths=1): its places in the air ({ lat, lon }) simplified by
// Douglas-Peucker to within tol metres (200), as [lon, lat] (GeoJSON's order, 4 decimals, about 10 m); over cap places
// (300) the tolerance grows until it fits, so the shape stays (a long flight's straight cruise needs few, its turns more)
export function dayPath(pts, tol = 200, cap = 300) {
  const P = (pts || []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon));
  if (P.length < 3) return P.map((p) => [Math.round(p.lon * 1e4) / 1e4, Math.round(p.lat * 1e4) / 1e4]);
  // (metres east and north of the first place: flat enough for a tolerance of a few hundred metres; longitudes
  // unwrapped across 180 degrees)
  const k = 111320 * Math.cos((P[0].lat * Math.PI) / 180), X = new Float64Array(P.length), Y = new Float64Array(P.length);
  let lon0 = P[0].lon;
  for (let i = 0; i < P.length; i++) {
    let lon = P[i].lon;
    while (lon - lon0 > 180) lon -= 360;
    while (lon - lon0 < -180) lon += 360;
    lon0 = lon; X[i] = (lon - P[0].lon) * k; Y[i] = (P[i].lat - P[0].lat) * 111320;
  }
  const keep = (t) => {
    const K = new Uint8Array(P.length);
    K[0] = K[P.length - 1] = 1;
    const stack = [[0, P.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const dx = X[b] - X[a], dy = Y[b] - Y[a], L = Math.hypot(dx, dy);
      let far = -1, fd = t;
      for (let i = a + 1; i < b; i++) {
        const d = L < 1 ? Math.hypot(X[i] - X[a], Y[i] - Y[a]) : Math.abs(dx * (Y[a] - Y[i]) - dy * (X[a] - X[i])) / L;
        if (d > fd) { fd = d; far = i; }
      }
      if (far > 0) { K[far] = 1; stack.push([a, far], [far, b]); }
    }
    return K;
  };
  let K = keep(tol), n = K.reduce((s, v) => s + v, 0);
  for (let t = tol * 1.6; n > cap && t < 2e6; t *= 1.6) { K = keep(t); n = K.reduce((s, v) => s + v, 0); }
  const out = [];
  for (let i = 0; i < P.length; i++) if (K[i]) out.push([Math.round(P[i].lon * 1e4) / 1e4, Math.round(P[i].lat * 1e4) / 1e4]);
  return out;
}

// a US registration (N12345, N123AB, N1A) to its transponder address: the FAA gives them in order, so the address
// follows from the registration (the scheme as in the FAA registry; checked against pairs adsb.fi sent, see
// scripts/test_air_day.mjs). null for anything that is no valid N-number
const NL = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export function nToHex(reg) {
  const s = String(reg || "").toUpperCase().replace(/[\s-]/g, "");
  if (!/^N[1-9](\d{0,4}|\d{0,3}[A-HJ-NP-Z]{1,2})$/.test(s) || s.length > 6) return null;
  const n = s.slice(1), SUF = 1 + NL.length * (1 + NL.length), B4 = 1 + NL.length + 10, B3 = 10 * B4 + SUF, B2 = 10 * B3 + SUF, B1 = 10 * B2 + SUF;
  const suffix = (x) => (x.length ? NL.indexOf(x[0]) * (NL.length + 1) + 1 + (x.length === 2 ? NL.indexOf(x[1]) + 1 : 0) : 0);
  let out = 0xa00001 + (Number(n[0]) - 1) * B1;
  const steps = [B2, B3, B4];
  for (let i = 1; i < n.length; i++) {
    const c = n[i];
    if (/[A-Z]/.test(c)) {
      if (i === 4) { out += 1 + NL.indexOf(c); break; }
      out += suffix(n.slice(i)); break;
    }
    if (i === 4) { out += 1 + NL.length + Number(c); break; }
    out += Number(c) * steps[i - 1] + SUF;
  }
  return out.toString(16).padStart(6, "0");
}

// Avinor's flight feed (https://asrv.avinor.no/XmlFeed/v1.0, NLOD 2.0) as a list: flight number, airline, scheduled
// time, A(rrival) or D(eparture), the other airport (IATA), and its status: N new information, E new time, D departed,
// A arrived, C cancelled, with the status's time
export function parseAvinor(xml) {
  const out = [], tag = (s, n) => (new RegExp(`<${n}>([^<]*)</${n}>`).exec(s) || [])[1] || "";
  for (const m of xml.matchAll(/<flight\b[^>]*>([\s\S]*?)<\/flight>/g)) {
    const f = m[1], st = /<status\s+code="([A-Z])"(?:\s+time="([^"]+)")?/.exec(f);
    const sched = Date.parse(tag(f, "schedule_time"));
    if (!Number.isFinite(sched)) continue;
    out.push({ id: tag(f, "flight_id"), airline: tag(f, "airline"), sched: sched / 1000, dir: tag(f, "arr_dep"), other: tag(f, "airport"),
      st: st?.[1] || "", at: st?.[2] ? Date.parse(st[2]) / 1000 : null });
  }
  return out;
}

// METARs from the NOAA Aviation Weather Center's data API (https://aviationweather.gov/api/data/metar?ids=A,B&format=json,
// public domain) as station -> { icao, qnh (hPa), t (the observation, s) }, the newest per station. altim comes in hPa
// in the JSON, also for stations that report inches (KJFK's "A3023" came as 1023.8 on 2026-12-06); a value in inches
// is converted all the same, and without altim the report's own Q1039 or A3023 is read. Outside 870 to 1090 hPa: none
export function parseMetars(list) {
  const out = new Map();
  if (!Array.isArray(list)) return out;
  for (const m of list) {
    const icao = typeof m?.icaoId === "string" ? m.icaoId.trim().toUpperCase() : "", t = Number(m?.obsTime);
    if (!/^[A-Z0-9]{4}$/.test(icao) || !Number.isFinite(t)) continue;
    let q = Number.isFinite(m.altim) ? (m.altim < 100 ? m.altim * 33.8639 : m.altim) : null;
    if (q == null && typeof m.rawOb === "string") {
      const Q = /\sQ(\d{4})(?=\s|=|$)/.exec(m.rawOb), A = /\sA(\d{4})(?=\s|=|$)/.exec(m.rawOb);
      q = Q ? Number(Q[1]) : A ? (Number(A[1]) / 100) * 33.8639 : null;
    }
    if (q == null || q < 870 || q > 1090) continue;
    const was = out.get(icao);
    if (!was || t > was.t) out.set(icao, { icao, qnh: Math.round(q * 10) / 10, t });
  }
  return out;
}
// the airport whose pressure an aircraft's altimeter is set to below the transition: where it took off while it
// climbs within 100 km of there; where it goes while it comes down or within 60 km of it; else the nearest airport
// within 30 km while below 10,000 ft (or on the ground); else where it took off when within 100 km, else where it goes.
// from and to: places with icao, lat and lon (the route, else where the relay saw it take off, the guessed destination)
export function metarAirport(a, from = null, to = null, near = airportNear) {
  const d = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? dist(a.lat, a.lon, p.lat, p.lon) : Infinity), vr = a.vr ?? 0;
  if (from && vr > 300 && d(from) < 100000) return from;
  if (to && (vr < -300 || d(to) < 60000)) return to;
  if (a.ground || (a.alt != null && a.alt < 10000)) { const n = near(a.lat, a.lon, a.ground ? 8000 : 30000); if (n) return n; }
  if (from && d(from) < 100000) return from;
  return to || null;
}

// the usual time of a flight's take-off or landing, from what the relay saw on earlier days: events [{ t (s, UTC), f,
// o (the route then) }] of one callsign, one kind, one airport. Only those on the same route as now: at least three in
// the last 14 days (the newest not older than 21 days); the same weekday's of the last three weeks when there are three
// of them, else those of the 14 days. Their middle (median) time of day, their spread (median distance from it) under
// 15 minutes. A new schedule: when the newest three all lie over half an hour from that middle on the same side, only
// they count; when the newest two do, it is not clear yet (none). One late day on its own changes nothing. Returns that
// time of day on the day nearest `near` (s), or null
export function usualTime(events, from, to, nowS, near = nowS) {
  const day = 86400, route = events.filter((e) => e.f === from && e.o === to && e.t <= nowS && nowS - e.t < 21 * day).sort((p, q) => p.t - q.t);
  const list = route.filter((e) => nowS - e.t < 14 * day);
  if (list.length < 3) return null;
  const wd = new Date(near * 1000).getUTCDay(), same = route.filter((e) => new Date(e.t * 1000).getUTCDay() === wd);
  let use = same.length >= 3 ? same : list;
  // (times of day as seconds from the first one's, within half a day either way: a flight round midnight stays together)
  const ref = use[0].t % day, off = (e) => ((((e.t % day) - ref) % day) + day * 1.5) % day - day / 2;
  const mid = (L) => (L.length % 2 ? L[(L.length - 1) / 2] : (L[L.length / 2 - 1] + L[L.length / 2]) / 2);
  const middle = (L) => mid(L.map(off).sort((p, q) => p - q));
  let med = middle(use);
  const away = use.slice(-3).map((e) => off(e) - med), side = (L) => L.every((v) => v > 1800) || L.every((v) => v < -1800);
  if (away.length === 3 && side(away)) { use = use.slice(-3); med = middle(use); }
  else if (side(away.slice(-2))) return null;
  const x = use.map(off), mad = mid(x.map((v) => Math.abs(v - med)).sort((p, q) => p - q));
  if (mad >= 900) return null;
  const tod = (((ref + med) % day) + day) % day, base = Math.floor(near / day) * day;
  let best = base + tod;
  for (const k of [-1, 1]) if (Math.abs(base + k * day + tod - near) < Math.abs(best - near)) best = base + k * day + tod;
  return { t: Math.round(best), n: use.length, mad: Math.round(mad) };
}

// an airframe's airline from its sightings [[prefix, t (s)], ...] (a sighting a callsign, at most one an hour):
// each weighs less the older it is (half after three weeks); the airline with over 80 % of the weight and two
// sightings or more is its airline. A new owner (a sale, a lease return, a merger as Lauda into Ryanair): when the
// newest three or more sightings, on two days at least, all name another airline, that one, and the old one as
// `was`. One day under another callsign (a wet lease, a charter) changes nothing. Returns { owner, was } or null
export function ownerFrom(sightings, now) {
  if (!sightings?.length) return null;
  const w = new Map(), n = new Map();
  for (const [k, t] of sightings) { w.set(k, (w.get(k) || 0) + 0.5 ** ((now - t) / (21 * 86400))); n.set(k, (n.get(k) || 0) + 1); }
  let best = null, bw = 0, all = 0;
  for (const [k, v] of w) { all += v; if (v > bw) { bw = v; best = k; } }
  let owner = (n.get(best) || 0) >= 2 && bw > 0.8 * all ? best : null;
  // (the newest run of one airline, if it is not the owner: three sightings on two days or more switch it)
  const last = sightings[sightings.length - 1][0];
  let run = 0, days = new Set();
  for (let i = sightings.length - 1; i >= 0 && sightings[i][0] === last; i--) { run++; days.add(Math.floor(sightings[i][1] / 86400)); }
  if (last !== owner && run >= 3 && days.size >= 2) return { owner: last, was: owner && owner !== last ? owner : best !== last ? best : null };
  return owner ? { owner, was: null } : null;
}

// where an aircraft most likely flies to (and comes from) when no checked route is known. The hypotheses: every leg
// of its airline's network (pairs "FROM-TO" -> how many of its callsigns fly it), every airport the airline serves
// (ports icao -> weight) with an unknown start, and, for an airline with no network known, the world's airports. Each
// scored by how well the aircraft fits it: its track pointing at the destination (looser the nearer it is), the way it
// came (its trail) pointing there too, its distance from the leg's great circle, its height against the distance left
// (coming down: about 3 nautical miles per 1,000 ft, the top of descent rule; level at height: not that close yet), the
// range of its kind. A known start (`from`, seen by the relay) keeps only the legs from there. Returns the best
// destination and start with their share of all the weight (p, pf; a fixed weight stands for "somewhere else"), or
// null. G holds the weights (tuned on the 2026-12-06 recording, scripts/air_route_eval.mjs)
const WORLD_ONE = new Map(WORLD.map((x) => [x.icao, 1]));
export const GUESS = { single: 0.15, other: 0.6, otherFrom: 0.25, show: 0.7, showFrom: 0.7, sx: 0.05, sxMin: 30000, ang: 2500, angMin: 15, trail: 0.25, desc: 0.5, tod: 1.0, cauchy: 1 };
export function guessRoute(a, { pairs = new Map(), ports = new Map(), from = null, place = (icao) => worldByIcao.get(icao) || null, world = true, G = GUESS } = {}) {
  if (a.ground || a.trk == null || !(a.gs > 80) || a.alt == null) return null;
  const maxKm = { R: 3000, N: 7500, W: 17000, S: 3000, H: 600 }[a.cls] || 7500, vr = a.vr ?? 0;
  // (the height it means to fly at: its own, or the cruise level set when it is higher)
  const top = Math.max(a.alt, vr > -700 && a.fms > 0 && a.fms < 45000 ? a.fms : 0);
  // (the length of a flight for the kind: a wide body seldom flies under 2,500 km, a regional seldom over 1,500, a
  // narrow body seldom over 4,500)
  const stage = (km) => (a.cls === "W" && km < 2500 ? -0.5 * (Math.log(km / 2500) / 0.5) ** 2 : a.cls === "R" && km > 1500 ? -0.5 * (Math.log(km / 1500) / 0.4) ** 2
    : a.cls === "N" && km > 4500 ? -0.5 * (Math.log(km / 4500) / 0.3) ** 2 : 0);
  // (the way it came: the oldest place in the air of the last 25 minutes, 4 minutes back at least, 20 km away at least)
  let p0 = null;
  for (const q of a.trail || []) if (q[3] > 0 && a.pt - q[0] <= 1500 && a.pt - q[0] >= 240) { p0 = { lat: q[1], lon: q[2] }; break; }
  if (p0 && dist(p0.lat, p0.lon, a.lat, a.lon) < 20000) p0 = null;
  const seen = new Map();
  // (one destination's fit, without the leg: track, trail, height against the distance left, range)
  const dest = (icao) => {
    if (seen.has(icao)) return seen.get(icao);
    let out = null;
    const B = place(icao);
    if (B) {
      const d = dist(a.lat, a.lon, B.lat, B.lon), km = d / 1000, ang = angle(a.trk, bearing(a.lat, a.lon, B.lat, B.lon));
      const sg = Math.min(60, Math.max(G.angMin, G.ang / km));
      const pen = (x) => (G.cauchy ? Math.log1p(x * x) : 0.5 * x * x);
      if (km >= 15 && km <= maxKm && ang <= Math.min(100, (G.cauchy ? 6 : 3) * sg + 10)) {
        let s = -pen(ang / sg);
        if (p0) {
          const d0 = dist(p0.lat, p0.lon, B.lat, B.lon) / 1000, s2 = Math.min(60, Math.max(G.angMin - 2, (0.8 * G.ang) / d0));
          s -= 2 * G.trail * pen(angle(bearing(p0.lat, p0.lon, a.lat, a.lon), bearing(p0.lat, p0.lon, B.lat, B.lon)) / s2);
        }
        const h = Math.max(0, a.alt - (B.ft || 0)), tod = 3 * (h / 1000) * NM + 15000, ht = Math.max(0, top - (B.ft || 0)), todt = 3 * (ht / 1000) * NM + 15000;
        if (vr < -700) s -= 0.5 * (Math.log(d / tod) / G.desc) ** 2;
        else if (ht > 12000 && d < G.tod * todt) s -= 0.5 * (Math.log(d / (G.tod * todt)) / 0.3) ** 2;
        out = { B, d, s };
      }
    }
    seen.set(icao, out);
    return out;
  };
  const to = new Map(), fr = new Map();
  const add = (M, k, s, x) => { const o = M.get(k); if (!o) M.set(k, { w: Math.exp(s), x }); else o.w += Math.exp(s); };
  // (a leg: its great circle within a tenth of its length, 30 km at least, of the aircraft, which has not passed its end)
  const leg = (A, D, s0) => {
    const { xt, along, len } = crossTrack(a.lat, a.lon, A, D.B);
    const sx = Math.max(G.sxMin, G.sx * len);
    if (along > len + 30000 || xt > 4 * sx || len / 1000 > maxKm || D.B.icao === A.icao) return null;
    return s0 - 0.5 * (xt / sx) ** 2 - Math.log(sx / G.sxMin) + D.s + stage(len / 1000);
  };
  for (const [k, c] of pairs) {
    const [fi, ti] = k.split("-");
    if (from && fi !== from.icao) continue;
    const D = dest(ti), A = D && (from?.icao === fi ? from : place(fi));
    if (!D || !A) continue;
    const s = leg(A, D, Math.log(c));
    if (s == null) continue;
    add(to, ti, s, D.B); add(fr, fi, s, A);
  }
  // (an airport with the start unknown, or from the known start on a leg not in the network): weighed by its share of
  // the airline's network, or the same for each of the world's airports when the network is unknown
  let all = 0;
  for (const v of ports.values()) all += v;
  const singles = all > 0 ? ports : world ? WORLD_ONE : new Map();
  // (all of them together weigh `single` times the legs that count: those from the known start, else all)
  let legs = 0;
  for (const [k, c] of pairs) if (!from || k.startsWith(from.icao + "-")) legs += c;
  const tot = all > 0 ? all : singles.size || 1, n = Math.max(1, legs);
  for (const [icao, w] of singles) {
    const D = dest(icao);
    if (!D) continue;
    let s = Math.log(G.single * n * (w / tot));
    if (from) { s = leg(from, D, s); if (s == null) continue; } else s += D.s - 2.5 + stage(D.d / 1000);
    add(to, icao, s, D.B);
  }
  const best = (M) => { let b = null, sum = 0; for (const [k, o] of M) { sum += o.w; if (!b || o.w > b.w) b = { k, ...o }; } return b && { k: b.k, x: b.x, p: b.w / (sum + (from ? G.otherFrom : G.other)) }; };
  const bt = best(to), bf = from ? null : best(fr);
  if (!bt) return null;
  // (still climbing out under 10,000 ft: departures turn away from their course, Geneva's to Lisbon first heads for
  // Zurich; no destination yet)
  const early = vr > 500 && a.alt < 10000;
  return { to: bt.x, p: early ? 0 : bt.p, from: from || bf?.x || null, pf: from ? 1 : bf?.p ?? 0 };
}

// an aircraft's state at an airport: "L" clearly landing there (on the runway's line, coming down along a glide
// path), "D" just taken off from there (climbing away, still low), "T" rolling on the ground there, "G" standing
// there; null for anything else. A light aircraft low near the field but not on a runway's line is none of them
export function stateAt(a, ap, route = null) {
  const d = dist(a.lat, a.lon, ap.lat, ap.lon) / 1000;
  if (d > 60) return null;
  const h = a.ground ? 0 : a.alt == null ? null : a.alt * FT - ap.ft * FT;
  if (h == null) return null;
  // (on the ground: "R" fast on the runway, landing or taking off, "T" taxiing, "G" standing)
  if (a.ground || (h < 60 && (a.gs ?? 0) < 90 && d < 6)) return d < 6 ? ((a.gs ?? 0) > 35 ? "R" : (a.gs ?? 0) > 3 ? "T" : "G") : null;
  if (a.trk == null || a.gs == null || a.gs < 50) return null;
  const to = bearing(a.lat, a.lon, ap.lat, ap.lon), vr = a.vr ?? 0;
  const runway = ap.rw.some((n) => angle(a.trk, n * 10 + 3) < 15 || angle(a.trk, n * 10 + 183) < 15);
  // (within 20 km: a light aircraft further out that happens to point at a runway is not landing yet)
  if (d < 20 && runway && angle(a.trk, to) < 15 && h < 300 + 60 * d && (vr < -150 || h < 400)) return "L";
  // (the route says it ends here and it comes down nearby: also landing, though it may still turn onto the line)
  if (route?.to?.icao === ap.icao && d < 50 && vr < -300 && h < 3500) return "L";
  if (d < 30 && angle(a.trk, (to + 180) % 360) < 40 && vr > 300 && h < 200 + 150 * d && h < 3500) return "D";
  if (route?.from?.icao === ap.icao && d < 40 && vr > 300 && h < 3500 && angle(a.trk, (to + 180) % 360) < 70) return "D";
  return null;
}

export function createRelay(opts = {}) {
  const O = {
    origins: (opts.origins ?? env("AIR_ORIGINS", "https://maps.nenaj.at,https://world.nenaj.at")).split(",").map((s) => s.trim()).filter(Boolean),
    always: new Set((opts.always ?? env("AIR_ALWAYS", "")).split(",").map((s) => s.trim()).filter(Boolean)),
    gap: Math.max(1000, Number(opts.gap ?? env("AIR_GAP_MS", "1100")) || 1100),
    fallbackPerDay: Math.max(0, Math.min(7000, Number(opts.fallbackPerDay ?? env("AIR_FALLBACK_PER_DAY", "100")) || 0)),
    lookupPerDay: Math.max(0, Math.min(400, Number(opts.lookupPerDay ?? env("AIR_LOOKUP_PER_DAY", "150")) || 0)),
    tracePerDay: Math.max(0, Math.min(7000, Number(opts.tracePerDay ?? env("AIR_TRACE_PER_DAY", "400")) || 0)),
    lolPerDay: Math.max(0, Math.min(7000, Number(opts.lolPerDay ?? env("AIR_LOL_PER_DAY", "450")) || 0)),
    stateDir: opts.stateDir ?? env("AIR_STATE_DIR", ""),
    lolKey: opts.lolKey ?? env("ADSBLOL_KEY", ""),
    replay: opts.replay ?? env("AIR_REPLAY", ""),
    // (for tests on your own computer: adsb.lol traces from files, <dir>/<hex>.json, in place of adsb.lol)
    traceDir: opts.traceDir ?? env("AIR_TRACE_DIR", ""),
    routes: !(opts.noRoutes ?? env("AIR_NO_ROUTES", "") === "1"),
    grid: (opts.grid ?? env("AIR_GRID", "on")) !== "off",
    synth: opts.synth ?? env("AIR_SYNTH", ""),
    global: opts.global ?? env("AIR_GLOBAL", ""),
    metar: (opts.metar ?? env("AIR_METAR", "on")) !== "off",
    ua: "tiny-maps-air-relay/1 (+https://github.com/marselnenaj/tiny-maps)",
    log: opts.log ?? ((...a) => console.error(new Date().toISOString(), ...a)),
  };
  // (the clock and, for the checks, a source in place of the network: opts.clock() in ms, opts.source(circle, which)
  // answering as adsb.fi does, { now, ac })
  const clock = opts.clock || (() => Date.now());
  const store = new Map();                 // hex -> the aircraft's latest reading
  const farShown = new Map();   // zoom -> hex -> when it was last handed out far out (see the cells below)
  const wantedAt = new Map();              // region or grid circle -> when someone last looked at it
  const readAt = new Map();                // region or grid circle -> when it was last read
  // per grid circle: how near the middle of a view it lay (1 in the middle, less to the view's edge; the most of the
  // last minute's views), when a ride along was in it, and how many aircraft its readings had (learnt, see merge)
  const centralOf = new Map(), rideAt = new Map(), traffic = new Map();
  // the last few minutes of readings: which circle, when (the pruning asks whether a circle was read again without
  // an aircraft it had)
  const reads = [];
  const stats = { primary: 0, fallback: 0, fails: 0, replay: 0, synth: 0, grid: 0, fast: 0, global: 0, lastError: "", lolRemaining: null };
  let primaryDownUntil = 0, primaryFails = 0, lastPrimary = 0, lastFallback = 0, lolResetAt = 0, busy = false, stopped = false;
  // every request to adsb.lol in a day, whatever it is for, within AIR_LOL_PER_DAY (UTC days)
  let lolDay = "", lolN = 0;
  const lolLeft = () => { const d = new Date(clock()).toISOString().slice(0, 10); if (d !== lolDay) { lolDay = d; lolN = 0; } return lolN < O.lolPerDay; };
  const lolSpend = () => { if (!lolLeft()) return false; lolN++; stats.lolToday = lolN; return true; };
  const cellsOn = O.grid ? CELLS : [];
  // (made-up world traffic in place of the network, AIR_SYNTH=world: relay/synth.mjs, loaded only then)
  let synth = null;
  const source = opts.source || (O.synth ? async (g) => {
    synth ||= (await import("./synth.mjs")).createSynth();
    stats.synth++;
    return synth.query(g.lat, g.lon, g.nm, clock() / 1000);
  } : null);

  /* ---------- the sources ---------- */
  const SOURCES = {
    // adsb.fi open data: 1 request a second, personal and non-commercial use, cite adsb.fi with a link
    adsbfi: { name: "adsb.fi", url: (g) => `https://opendata.adsb.fi/api/v3/lat/${g.lat}/lon/${g.lon}/dist/${Math.min(250, g.nm)}` },
    // adsb.lol: ODbL 1.0, 500 requests a day per address without a key
    adsblol: { name: "adsb.lol", url: (g) => `https://api.adsb.lol/v2/point/${g.lat}/${g.lon}/${Math.min(250, g.nm)}` },
  };
  async function fetchRegion(g, which) {
    const s = SOURCES[which];
    if (source) {
      const j = await source(g, which);
      merge(j.ac || [], Number(j.now) || clock() / 1000, s.name, g);
      readAt.set(g.id, clock());
      return true;
    }
    const headers = { "User-Agent": O.ua, "Accept-Encoding": "gzip" };
    if (which === "adsblol" && O.lolKey) headers["api-auth"] = O.lolKey;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(s.url(g), { headers, signal: ctl.signal });
      if (which === "adsblol") {
        const rem = Number(r.headers.get("x-ratelimit-remaining")), reset = Number(r.headers.get("x-ratelimit-reset"));
        if (Number.isFinite(rem)) stats.lolRemaining = rem;
        if (Number.isFinite(rem) && rem < 20 && Number.isFinite(reset)) lolResetAt = clock() + reset * 1000;
      }
      if (r.status === 429) { try { await r.body?.cancel(); } catch {} const ra = Number(r.headers.get("Retry-After")) || 60; if (which === "adsblol") lolResetAt = clock() + ra * 1000; throw new Error("429"); }
      if (!r.ok) { try { await r.body?.cancel(); } catch {} throw new Error("HTTP " + r.status); }
      const j = await r.json();
      let now = Number(j.now) || clock() / 1000;
      if (now > 1e12) now /= 1000;
      const list = j.ac || j.aircraft || [];
      merge(list, now, s.name, g);
      readAt.set(g.id, clock());
      return true;
    } finally { clearTimeout(timer); }
  }
  // a reading of the circle g (a fast region, a grid circle; none for a worldwide source): its aircraft into the store,
  // and for a grid circle how many it had, learnt (half the old number, half the new: a circle that keeps coming back
  // empty is soon read seldom)
  function merge(list, now, src, g = null) {
    let n = 0;
    if (g) { reads.push({ g, at: clock() / 1000 }); while (reads.length && reads[0].at < clock() / 1000 - KEEP - 30) reads.shift(); }
    for (const raw of list) {
      const a = normalise(raw, now, src);
      if (!a) continue;
      n++;
      a.via = g ? (g.cell ? "grid" : "fast") : "global";
      const was = store.get(a.hex);
      if (was && was.pt > a.pt) continue;
      if (was && !a.cs) a.cs = was.cs;
      // (its last airline callsign, kept three days with the learnt times: parked aircraft often send none, and the
      // card still knows whose it is: "laut letztem Flug")
      if (/^[A-Z]{3}\d/.test(a.cs)) { lastCs.set(a.hex, { cs: a.cs, t: Math.round(a.pt) }); sightAirline(a.hex, a.cs, a.pt, a.r); }
      // (from the ground into the air, or back, between two readings at most 90 s apart, at one of the world's
      // airports that has no board of its own: a take-off or a landing, learnt; the boards' airports learn above)
      if (was && was.ground !== a.ground && a.pt - was.pt < 90) {
        const ap = airportNear(a.lat, a.lon, 6000);
        if (ap && !apByIcao.has(ap.icao)) learn(a, a.ground ? "L" : "D", ap.icao, (a.pt + was.pt) / 2);
      }
      observeDep(a, was);
      a.seenAt = clock();
      // its height and speed over the last half hour, a reading every 30 s at most (60 at most, for the card's
      // profiles), and since when it is in the readings; gone with it from the store
      a.first = was?.first ?? a.pt;
      a.hist = was?.hist || [];
      const last = a.hist[a.hist.length - 1];
      if (!last || a.pt - last[0] >= 30) {
        a.hist.push([Math.round(a.pt), a.ground ? 0 : a.alt ?? null, a.gs == null ? null : Math.round(a.gs)]);
        if (a.hist.length > 60) a.hist.shift();
      }
      // (and its way over the last half hour, a place every 8 s at most or sooner in a turn, 240 at most: the flown
      // part of its route on the map, at the heights flown: [time, lat, lon, ft above the sea, 0 on the ground])
      a.trail = was?.trail || [];
      const lt = a.trail[a.trail.length - 1];
      if (!lt || a.pt - lt[0] >= 8 || (a.pt - lt[0] >= 2 && was?.trk != null && a.trk != null && angle(a.trk, was.trk) > 4)) {
        a.trail.push([Math.round(a.pt), Math.round(a.lat * 1e5) / 1e5, Math.round(a.lon * 1e5) / 1e5, a.ground ? 0 : Math.round(a.alt ?? 0)]);
        while (a.trail.length > 240 || (a.trail.length && a.pt - a.trail[0][0] > 1800)) a.trail.shift();
      }
      store.set(a.hex, a);
    }
    if (g?.cell) traffic.set(g.id, traffic.has(g.id) ? 0.5 * traffic.get(g.id) + 0.5 * n : n);
    if (g) stats[g.cell ? "grid" : "fast"]++;
  }

  // a recorded reading played back: every aircraft moves on along its track at its speed (and climbs or sinks at
  // its rate), a little jitter on every position, and now and then a reading a few seconds old, so that a client's
  // smoothing is tested against what the real sources do
  let replayBase = null, replayStart = 0, replayN = 0, replayFrames = null;
  async function replayRegion(g) {
    if (!replayBase) {
      const text = await Deno.readTextFile(O.replay);
      replayStart = clock() - (Number(opts.replayAt ?? env("AIR_REPLAY_AT", "0")) || 0) * 1000;   // (AIR_REPLAY_AT: start that many seconds in)
      // a recording of many readings, one answer a line (JSON Lines, as adsb.fi gave them): played as it was
      const lines = text.split("\n").filter((l) => l.trim());
      if (lines.length > 1) {
        replayFrames = lines.map((l) => JSON.parse(l)).map((j) => ({ t: (Number(j.now) > 1e12 ? Number(j.now) / 1000 : Number(j.now)), ac: j.ac || j.aircraft || [] }))
          .filter((f) => Number.isFinite(f.t)).sort((a, b) => a.t - b.t);
      }
      const j = replayFrames ? { ac: [] } : JSON.parse(text);
      replayBase = (j.aircraft || j.ac || []).map((a) => ({ ...a }));
    }
    replayN++;
    if (replayFrames) return replayRecording(g);
    const dt = ((clock() - replayStart) / 1000) % 900, now = clock() / 1000;
    const late = replayN % 7 === 0 ? 4 : 0;
    const out = [];
    for (const a of replayBase) {
      if (!Number.isFinite(a.lat)) continue;
      const b = { ...a }, t = Math.max(0, dt - late), gs = Number.isFinite(a.gs) ? a.gs * KT : 0, trk = (a.track ?? 0) * R;
      if (a.alt_baro !== "ground" && gs > 0) {
        const m = gs * t, jit = (Math.sin(replayN * 1.7 + a.lat * 1000) * 25);
        b.lat = a.lat + ((m * Math.cos(trk) + jit) / 111320);
        b.lon = a.lon + ((m * Math.sin(trk) + jit) / (111320 * Math.cos(a.lat * R)));
        if (Number.isFinite(a.alt_baro) && Number.isFinite(a.baro_rate)) {
          b.alt_baro = Math.round(a.alt_baro + (a.baro_rate / 60) * t);
          if (Number.isFinite(a.alt_geom)) b.alt_geom = b.alt_baro + (a.alt_geom - a.alt_baro);
          // (down at the field it lands and rolls on slowly; elsewhere it levels off)
          const msl = Number.isFinite(b.alt_geom) ? b.alt_geom - 150 : b.alt_baro;
          if (msl < 650 && a.baro_rate < 0) {
            if (dist(b.lat, b.lon, 48.1103, 16.5697) < 6000) { b.alt_baro = "ground"; b.gs = 25; } else { b.alt_baro = 650; b.baro_rate = 0; }
          }
        }
      }
      b.seen_pos = late + 0.3;
      if (dist(g.lat, g.lon, b.lat, b.lon) <= g.nm * NM) out.push(b);
    }
    merge(out, now, "replay", g);
    readAt.set(g.id, clock());
    stats.replay++;
  }
  // a recording of many readings: the one it had at this moment (from its start, round and round), each aircraft as
  // old as it was then. Its clock is moved to now: a lap later every time is a lap's length on, so nothing goes back
  function replayRecording(g) {
    const F = replayFrames, first = F[0].t, span = F.at(-1).t - first + 2;
    const run = (clock() - replayStart) / 1000, lap = Math.floor(run / span), into = run - lap * span;
    let i = 0;
    while (i + 1 < F.length && F[i + 1].t - first <= into) i++;
    const f = F[i], now = replayStart / 1000 + lap * span + (f.t - first);
    const out = f.ac.filter((a) => Number.isFinite(a.lat) && dist(g.lat, g.lon, a.lat, a.lon) <= g.nm * NM);
    merge(out, now, "replay", g);
    readAt.set(g.id, clock());
    stats.replay++;
  }

  // which fast region next: the one wanted (looked at closely in the last minute, or always read) that is most overdue
  const wanted = (g, now) => O.always.has(g.id) || now - (wantedAt.get(g.id) ?? -1e15) < 60000;
  function pickFast(now) {
    let best = null, bs = 1;
    for (const g of REGIONS) {
      if (!wanted(g, now)) continue;
      const due = (now - (readAt.get(g.id) ?? -1e15)) / g.every;
      if (due >= bs) { bs = due; best = g; }
    }
    return best;
  }
  // (a grid circle whose middle lies well inside a fast region that is wanted and read: left to that region)
  for (const g of CELLS) g.inside = REGIONS.filter((r) => dist(g.lat, g.lon, r.lat, r.lon) <= (r.nm - COVER_NM) * NM);
  const coveredByFast = (g, now) => g.inside.some((r) => wanted(r, now) && now - (readAt.get(r.id) ?? -1e15) < 3 * r.every);
  // how much traffic a circle has: what its readings had (learnt), else its prior
  const busyness = (g) => (traffic.has(g.id) ? 0.25 + Math.sqrt(traffic.get(g.id)) / 3 : 0.25 + g.prior / 2);
  // which grid circle next, in a gap the fast regions leave: of those a view covered in the last minute (not read in
  // the last CELL_MIN ms, not left to a fast region) the one with the most time since its reading times its traffic
  // times how near a view's middle it lay; a circle with a ride along in it thirty times that; one never read, or not
  // read for CELL_MAX, before all others
  function pickCell(now) {
    if (globalOn(now)) return null;
    let best = null, bs = 0;
    for (const g of cellsOn) {
      const w = wantedAt.get(g.id);
      if (w == null || now - w >= 60000) continue;
      const ride = now - (rideAt.get(g.id) ?? -1e15) < 60000, last = readAt.get(g.id);
      const age = last == null ? Infinity : now - last;
      if (age < (ride ? RIDE_MIN : CELL_MIN)) continue;
      if (!ride && coveredByFast(g, now)) continue;
      const k = busyness(g) * (centralOf.get(g.id)?.k ?? 0.5) * (ride ? 30 : 1);
      const score = (age >= CELL_MAX ? 1e9 : age) * k;
      if (score > bs) { bs = score; best = g; }
    }
    return best;
  }
  // the next circle to read: a fast region that is due, else a grid circle; during the fallback only fast regions
  // (adsb.lol's 400 a day are for them alone)
  function pick(fallback = false) {
    const now = clock();
    return pickFast(now) || (fallback ? null : pickCell(now));
  }
  let lastExpire = 0;
  async function tick() {
    if (stopped || busy) return;
    const now = clock();
    if (now - lastExpire > 5000) { lastExpire = now; expire(); }
    const usePrimary = now >= primaryDownUntil;
    const fallbackGap = O.fallbackPerDay ? 86400000 / O.fallbackPerDay : Infinity;
    if (O.replay) { if (now - lastPrimary < O.gap) return; }
    else if (usePrimary ? now - lastPrimary < O.gap : now - lastFallback < fallbackGap || now < lolResetAt || (!source && !lolLeft())) return;
    const g = pick(!O.replay && !usePrimary);
    if (!g) return;
    busy = true;
    opts.onRequest?.(g, O.replay ? "replay" : usePrimary ? "adsbfi" : "adsblol", now);
    try {
      if (O.replay) { lastPrimary = now; await replayRegion(g); }
      else if (usePrimary) {
        lastPrimary = now;
        try { await fetchRegion(g, "adsbfi"); stats.primary++; primaryFails = 0; }
        catch (e) {
          stats.fails++; stats.lastError = "adsb.fi: " + e.message; primaryFails++;
          // three failures running (or a refusal): the fallback for five minutes
          if (primaryFails >= 3 || e.message === "429") { primaryDownUntil = clock() + 300000; primaryFails = 0; O.log("adsb.fi failing, fallback for 5 min:", e.message); }
        }
      } else {
        lastFallback = now;
        if (!source) lolSpend();
        try { await fetchRegion(g, "adsblol"); stats.fallback++; } catch (e) { stats.fails++; stats.lastError = "adsb.lol: " + e.message; }
      }
    } finally { busy = false; }
    expire();
    track();
  }
  // an aircraft without a reading for MISSING s is gone once a circle that had it was read again without it (it landed
  // out of reach, or left the receivers' range: what the fast regions did before, the boards rely on it); without such
  // a reading it is kept, moved on, for KEEP s (GROUND_KEEP s standing on the ground)
  function expire() {
    const now = clock() / 1000;
    for (const [hex, a] of store) {
      const s = now - a.pt;
      const low = !a.ground && a.alt != null && a.alt < 3000 && airportNear(a.lat, a.lon, 15000);
      if (s <= (low ? MISSING_LOW : MISSING)) continue;
      let out = s > (a.ground ? GROUND_KEEP : KEEP);
      for (let i = reads.length - 1; i >= 0 && !out; i--) {
        const r = reads[i], gb = r.g.box;
        if (r.at < a.pt + 20) break;
        if (a.lon < gb[0] || a.lon > gb[2] || a.lat < gb[1] || a.lat > gb[3]) continue;
        if (dist(r.g.lat, r.g.lon, a.lat, a.lon) < r.g.nm * NM * 0.85) out = true;
      }
      if (out) { gone(a); noteSeen(a); store.delete(hex); }
    }
  }
  const loop = opts.manual ? 0 : setInterval(() => tick().catch((e) => O.log("tick", e)), 200);

  /* ---------- a worldwide source (none yet) ---------- */
  // A source that answers all aircraft worldwide in one call can stand in for the grid: polled at most every 60 s, and
  // only while some view wants a grid circle; the fast regions are still read from adsb.fi. Each entry: { name, every
  // (ms, 60,000 at least), fetchAll() -> { now (s), ac: [aircraft in adsb.fi's form] } }. OpenSky's /states/all would
  // be one, but its terms need a written agreement for a live product: the adapter is here, switched off, and nothing
  // calls it unless AIR_GLOBAL=opensky is set (and --allow-net names its host).
  const GLOBAL = {
    opensky: {
      name: "OpenSky", every: 60000,
      async fetchAll() {
        const r = await fetch("https://opensky-network.org/api/states/all", { headers: { "User-Agent": O.ua } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        // (a state vector: icao24, callsign, country, time_position, last_contact, lon, lat, baro_altitude m,
        // on_ground, velocity m/s, true_track, vertical_rate m/s, sensors, geo_altitude m, squawk, spi, source, category)
        const ac = (j.states || []).map((v) => ({ hex: v[0], flight: v[1] || "", lon: v[5], lat: v[6], alt_baro: v[8] ? "ground" : v[7] == null ? undefined : v[7] / FT,
          alt_geom: v[13] == null ? undefined : v[13] / FT + 150, gs: v[9] == null ? undefined : v[9] / KT, track: v[10] ?? undefined,
          baro_rate: v[11] == null ? undefined : (v[11] / FT) * 60, seen_pos: v[3] ? Math.max(0, j.time - v[3]) : 0 }));
        return { now: j.time, ac };
      },
    },
  };
  const globalSrc = opts.globalSource || GLOBAL[O.global] || null;
  let globalOkAt = -1e15, globalAt = -1e15, globalBusy = false;
  // (it stands in for the grid while its answers are fresh)
  function globalOn(now) { return !!globalSrc && now - globalOkAt < 3 * Math.max(60000, globalSrc.every || 0); }
  async function globalTick() {
    if (!globalSrc || stopped || globalBusy) return;
    const now = clock();
    if (now - globalAt < Math.max(60000, globalSrc.every || 0)) return;
    if (!cellsOn.some((g) => now - (wantedAt.get(g.id) ?? -1e15) < 60000)) return;
    globalAt = now; globalBusy = true;
    try { const j = await globalSrc.fetchAll(); merge(j.ac || [], Number(j.now) || now / 1000, globalSrc.name); globalOkAt = clock(); stats.global++; }
    catch (e) { stats.lastError = globalSrc.name + ": " + e.message; }
    finally { globalBusy = false; }
  }
  const globalLoop = globalSrc && !opts.manual ? setInterval(() => globalTick().catch(() => {}), 5000) : 0;

  /* ---------- the boards: what landed and took off at each airport, as the relay saw it ---------- */
  // per airport: per aircraft its state as last seen and what happened (landed, took off), kept for an hour
  const boards = new Map(AIRPORTS.map((ap) => [ap.icao, new Map()]));
  const apByIcao = new Map(AIRPORTS.map((ap) => [ap.icao, ap]));
  const near = (a, km) => AIRPORTS.filter((ap) => Math.abs(ap.lat - a.lat) < km / 111 && Math.abs(ap.lon - a.lon) < km / 60);
  function track() {
    const now = clock() / 1000;
    for (const a of store.values()) {
      if (a.trackedPt === a.pt) continue;
      a.trackedPt = a.pt;
      a.st = "";
      const close = near(a, 60);
      // (near an airport and in the air: its route looked up now, so the next reading can tell a landing by it)
      if (close.length && a.cs && !a.ground && !routeCache.has(a.cs)) route(a).catch(() => {});
      for (const ap of close) {
        const s = stateAt(a, ap, routeCache.get(a.cs)?.route);
        const B = boards.get(ap.icao), e = B.get(a.hex);
        if (!s && !e) continue;
        const d = dist(a.lat, a.lon, ap.lat, ap.lon);
        const x = e || { hex: a.hex, first: now, firstS: s, landed: 0, departed: 0, est: false, last: null };
        x.cs = a.cs || x.cs; x.t = a.t; x.at = now;
        const wasL = x.landed, wasD = x.departed;
        // (going around: it was coming down to land here and now climbs away low and close: no landing, no departure;
        // its state says so for two minutes)
        if (x.last === "L" && !x.landed && !a.ground && (a.vr ?? 0) > 500 && d < 15000 && s !== "L") x.goAround = now;
        if (s === "L" || s === "D") a.st = s + ":" + ap.icao;
        if (x.goAround && now - x.goAround < 120 && s !== "L") a.st = "G:" + ap.icao;
        const onGround = s === "T" || s === "G" || s === "R";
        // (a new leg at this airport: on the ground here again 20 minutes after it took off from here, or coming in to
        // land here after it took off from here: the old take-off and landing belong to an earlier leg; the same
        // airframe flies BUD-X-BUD-TLV, and its first take-off was shown hours later as the last one)
        if (x.departed && ((onGround && now - x.departed > 1200) || (s === "L" && now - x.departed > 600))) {
          if (x.landed && x.landed < x.departed) x.landed = 0;
          x.departed = 0; x.est = false; x.goAround = 0;
        }
        if (onGround && x.last && (x.last === "L" || x.lastAir) && !x.landed && d < 6000) x.landed = now;
        // (first seen rolling fast on the runway, nothing known before: landing or taking off, not told apart yet)
        if (s === "R" && !x.last && (a.vr ?? 0) <= 0) x.firstS = "R";
        if (!s && x.last === "L" && a.alt != null && (a.alt - ap.ft) * FT < 150 && d < 5000 && (a.vr ?? 0) <= 300) x.landed = now;
        if (s === "D" && !x.departed && !(x.goAround && now - x.goAround < 600)) {
          // seen on the ground here before: it took off now; else when it would have, from how far it has come
          if (x.last === "T" || x.last === "G" || x.last === "R") x.departed = now;
          else { x.departed = now - d / Math.max(60, (a.gs ?? 150) * KT); x.est = true; }
        }
        if (s === "L") x.eta = now + d / Math.max(50, (a.gs ?? 140) * KT * 0.85);
        x.lastAir = !a.ground && d < 8000 && !onGround;
        if (s) x.last = s;
        x.gs = a.gs;
        B.set(a.hex, x);
        // (a landing or a take-off seen here, not worked out backwards: learnt, see the usual times below)
        if (x.landed && !wasL) learn(a, "L", ap.icao, x.landed);
        if (x.departed && !wasD && !x.est) learn(a, "D", ap.icao, x.departed);
        if (x.departed && !wasD && x.est && !depOf(a)) setDep(a, ap.icao, x.departed, "E");
      }
    }
    for (const B of boards.values()) for (const [k, x] of B) if (now - x.at > 3600) B.delete(k);
  }
  // an aircraft that left the readings: one that was coming down onto the runway, low and close, has landed
  function gone(a) {
    const now = clock() / 1000;
    for (const ap of near(a, 10)) {
      const x = boards.get(ap.icao).get(a.hex);
      if (x && x.last === "L" && !x.landed && a.alt != null && (a.alt - ap.ft) * FT < 300 && dist(a.lat, a.lon, ap.lat, ap.lon) < 8000) { x.landed = now; x.est = true; learn(a, "L", ap.icao, a.pt + 30); }
    }
  }
  async function board(ap) {
    const now = clock() / 1000, B = boards.get(ap.icao) || new Map(), arr = [], dep = [];
    for (const x of B.values()) {
      const a = store.get(x.hex);
      if (x.landed && now - x.landed < 2400) arr.push({ x, st: "landed", time: x.landed });
      else if (!x.landed && x.last === "L" && a && now - x.at < 60) arr.push({ x, st: "approach", time: x.eta });
      if (x.departed && now - x.departed < 2400) dep.push({ x, st: "departed", time: x.departed });
      // (rolling, not having landed in the last 25 minutes: on its way to the runway)
      else if (!x.departed && x.last === "T" && (x.firstS === "T" || x.firstS === "G") && a && now - x.at < 60 && !(x.landed && now - x.landed < 1500)) dep.push({ x, st: "taxi", time: now });
    }
    const order = (L) => {
      const up = L.filter((r) => r.st === "approach" || r.st === "taxi").sort((p, q) => p.time - q.time).slice(0, 6);
      const past = L.filter((r) => r.st === "landed" || r.st === "departed").sort((p, q) => q.time - p.time).slice(0, 10 - up.length);
      return [...up, ...past];
    };
    const rows = async (L, side) => Promise.all(order(L).map(async ({ x, st, time }) => {
      // (what is known now: a board never waits for route files; those are fetched in the background, see track())
      const rt = x.cs ? routeCache.get(x.cs)?.route : null;
      // (once known, kept: a reading where the route does not fit for a moment does not take it off the board)
      const other = (side === "arr" ? (rt?.to?.icao === ap.icao ? rt.from : null) : (rt?.from?.icao === ap.icao ? rt.to : null)) || x[side];
      x[side] = other;
      return { hex: x.hex, cs: x.cs || "", t: x.t || "", st, time: Math.round(time), est: !!x.est || st === "approach", place: other ? { icao: other.icao, iata: other.iata, city: other.city } : null };
    }));
    return { apt: { icao: ap.icao, iata: ap.iata, name: ap.name, city: ap.city, tz: ap.tz }, tracked: REGIONS.some((g) => clock() - (readAt.get(g.id) || 0) < 120000 && dist(g.lat, g.lon, ap.lat, ap.lon) < g.nm * NM),
      now: Math.round(now), arr: await rows(arr, "arr"), dep: await rows(dep, "dep"), avinor: avinorBoard(ap, B, now) };
  }
  const regionOf = (ap) => REGIONS.find((g) => dist(g.lat, g.lon, ap.lat, ap.lon) < g.nm * NM * 0.8);
  // (a take-off that can belong to the leg flown now: not older than the whole route at 150 m/s and an hour more)
  const legOk = (x, r, now) => !!x?.departed && now - x.departed < dist(r.from.lat, r.from.lon, r.to.lat, r.to.lon) / 150 + 3600;

  /* ---------- the usual times: take-offs and landings seen, per callsign, kept 45 days ---------- */
  // Nothing is asked for this: it is what the readings already show. An event: callsign, D (take-off) or L (landing),
  // the airport, the time (s, UTC) and the route the callsign had then. With AIR_STATE_DIR a file a day of them
  // (JSON Lines, events-YYYY-MM-DD.ndjson), those older than 45 days deleted; read back at start
  const learnt = new Map();        // callsign -> [events]
  const lastEvent = new Map();     // hex -> { k, t }: one take-off or landing is learnt once
  const KEEP_DAYS = 45;
  let stateLines = [], stateTimer = 0;
  function remember(e) {
    const L = learnt.get(e.c) || learnt.set(e.c, []).get(e.c);
    L.push(e);
    const old = clock() / 1000 - 21 * 86400;
    while (L.length && L[0].t < old) L.shift();
    if (L.length > 120) L.shift();
  }
  function learn(a, k, icao, t) {
    if (Number.isFinite(t)) { if (k === "D") setDep(a, icao, t, "D"); else if (k === "L") arrive(a, icao, t); }
    if (!a.cs || !/^[A-Z]{3}\d/.test(a.cs) || !Number.isFinite(t)) return;
    const was = lastEvent.get(a.hex);
    if (was && was.k === k && Math.abs(was.t - t) < 1200) return;
    lastEvent.set(a.hex, { k, t });
    if (lastEvent.size > 50000) lastEvent.delete(lastEvent.keys().next().value);
    const r = routeCache.get(a.cs)?.route;
    const e = { c: a.cs, k, a: icao, t: Math.round(t), f: r?.from?.icao || "", o: r?.to?.icao || "" };
    remember(e);
    stats.learnt = (stats.learnt || 0) + 1;
    if (O.stateDir) { stateLines.push(e); if (!stateTimer) stateTimer = setTimeout(flushState, 10000); }
  }
  const dayFile = (t) => `${O.stateDir}/events-${new Date(t * 1000).toISOString().slice(0, 10)}.ndjson`;
  // hex -> { cs, t }: the last airline callsign each aircraft sent; with AIR_STATE_DIR kept in callsigns.json (every
  // ten minutes, three days)
  const lastCs = new Map();
  let csSavedAt = 0;
  // hex -> [registration, callsign, type, time (s), lat, lon, 1 on the ground]: where each aircraft was when it left the
  // readings (parked with the transponder off, out of every view), kept 36 hours, 60,000 at most; with AIR_STATE_DIR
  // in lastseen.json with the callsigns. The search finds it there (find, "seen"), its day comes from its trace
  const lastSeen = new Map();
  function noteSeen(a) {
    if (!a?.hex || !Number.isFinite(a.lat) || !Number.isFinite(a.lon)) return;
    lastSeen.delete(a.hex);
    lastSeen.set(a.hex, [a.r || "", a.cs || lastCs.get(a.hex)?.cs || "", a.t || "", Math.round(a.pt), Math.round(a.lat * 1e4) / 1e4, Math.round(a.lon * 1e4) / 1e4, a.ground ? 1 : 0]);
    if (lastSeen.size > 60000) lastSeen.delete(lastSeen.keys().next().value);
  }
  // the airline of each airframe (hex): the three-letter prefixes of the airline callsigns it sent, a sighting a
  // callsign (and at most one an hour); once one has two sightings or more and over 80 % of them, that is its airline,
  // also when it sends no callsign or another (a ferry, a test flight). Never over a live callsign: a different one
  // is a wet lease, the card then says whose aircraft it is. Kept 90 days, 200,000 airframes at most, in owners.json
  const owners = new Map();   // hex -> { s: [[prefix, t], ...] (the newest 40), cs, t, r }
  function sightAirline(hex, cs, t, reg = "") {
    const o = owners.get(hex) || { s: [], cs: "", t: 0, r: "" };
    if (o.cs !== cs || t - o.t > 3600) { o.s.push([cs.slice(0, 3), Math.round(t)]); o.s.sort((p, q) => p[1] - q[1]); if (o.s.length > 40) o.s.shift(); }
    o.cs = cs; o.t = Math.max(o.t, Math.round(t));
    // (a new registration for the same transponder: re-registered in another country; the newest one counts)
    if (reg) o.r = reg;
    owners.set(hex, o);
    if (owners.size > 200000) owners.delete(owners.keys().next().value);
  }
  const ownerInfo = (hex) => ownerFrom(owners.get(hex)?.s, clock() / 1000);
  const ownerOf = (hex) => ownerInfo(hex)?.owner || null;
  async function saveCallsigns() {
    if (!O.stateDir || clock() - csSavedAt < 600000) return;
    csSavedAt = clock();
    const old = clock() / 1000 - 3 * 86400, gone = clock() / 1000 - 90 * 86400;
    for (const [k, v] of lastCs) if (v.t < old) lastCs.delete(k);
    for (const [k, v] of owners) if (v.t < gone) owners.delete(k);
    try {
      await Deno.writeTextFile(`${O.stateDir}/callsigns.json`, JSON.stringify([...lastCs]));
      await Deno.writeTextFile(`${O.stateDir}/owners.json`, JSON.stringify([...owners]));
      const seenOld = clock() / 1000 - 36 * 3600;
      for (const [k, v] of lastSeen) if (v[3] < seenOld) lastSeen.delete(k);
      await Deno.writeTextFile(`${O.stateDir}/lastseen.json`, JSON.stringify([...lastSeen]));
      for (const [k, v] of deps) if (v.t < clock() / 1000 - 86400) deps.delete(k);
      await Deno.writeTextFile(`${O.stateDir}/deps.json`, JSON.stringify([...deps]));
    } catch (err) { stats.lastError = "state: " + err.message; }
  }
  async function flushState() {
    stateTimer = 0;
    const lines = stateLines; stateLines = [];
    const byFile = new Map();
    for (const e of lines) { const f = dayFile(e.t); byFile.set(f, (byFile.get(f) || "") + JSON.stringify(e) + "\n"); }
    for (const [f, text] of byFile) {
      try { await Deno.writeTextFile(f, text, { append: true }); } catch (err) { stats.lastError = "state: " + err.message; }
    }
  }
  async function loadState() {
    if (!O.stateDir) return;
    try {
      const now = clock() / 1000, files = [];
      for await (const f of Deno.readDir(O.stateDir)) {
        const m = /^events-(\d{4}-\d{2}-\d{2})\.ndjson$/.exec(f.name);
        if (!m) continue;
        const t = Date.parse(m[1] + "T00:00:00Z") / 1000;
        if (now - t > KEEP_DAYS * 86400) { await Deno.remove(`${O.stateDir}/${f.name}`).catch(() => {}); continue; }
        if (now - t <= 22 * 86400) files.push(f.name);
      }
      for (const name of files.sort()) {
        for (const l of (await Deno.readTextFile(`${O.stateDir}/${name}`)).split("\n")) {
          if (!l.trim()) continue;
          try { const e = JSON.parse(l); if (e.c && e.k && Number.isFinite(e.t)) remember(e); } catch { /* a torn line */ }
        }
      }
    } catch (err) { stats.lastError = "state: " + err.message; }
  }
  const stateReady = loadState().then(async () => {
    if (!O.stateDir) return;
    try { for (const [k, v] of JSON.parse(await Deno.readTextFile(`${O.stateDir}/callsigns.json`))) lastCs.set(k, v); } catch { /* none yet */ }
    try { for (const [k, v] of JSON.parse(await Deno.readTextFile(`${O.stateDir}/owners.json`))) owners.set(k, v); } catch { /* none yet */ }
    try { for (const [k, v] of JSON.parse(await Deno.readTextFile(`${O.stateDir}/lastseen.json`))) if (Array.isArray(v) && !lastSeen.has(k)) lastSeen.set(k, v); } catch { /* none yet */ }
    try { for (const [k, v] of JSON.parse(await Deno.readTextFile(`${O.stateDir}/deps.json`))) if (!deps.has(k)) deps.set(k, v); } catch { /* none yet */ }
    await loadLearnt(true);
  });
  // the usual landing time of an aircraft's flight today (s), for its route now; null when the checks are not met
  const usualCache = new Map();
  function usualOf(a, r, k = "L") {
    if (!a.cs || !r) return null;
    const key = a.cs + k + r.from.icao + r.to.icao, now = clock() / 1000, c = usualCache.get(key);
    if (c && now - c.at < 300) return c.u;
    const L = (learnt.get(a.cs) || []).filter((e) => e.k === k && e.a === (k === "L" ? r.to.icao : r.from.icao));
    const u = usualTime(L, r.from.icao, r.to.icao, now, now + (k === "L" ? dist(a.lat, a.lon, r.to.lat, r.to.lon) / Math.max(60, (a.gs || 200) * KT) : 0));
    usualCache.set(key, { at: now, u });
    if (usualCache.size > 20000) usualCache.clear();
    return u;
  }

  /* ---------- where it took off, flights seen whole, and the destination guessed ---------- */
  // Per aircraft (hex) the airport it was last seen at or leaving: standing or rolling there ("G", the time the last
  // such reading), taking off there ("D"), first seen climbing out low near it ("E", the time worked out), or its trace's
  // flight under way ("T", adsb.lol). It counts as this flight's start once the aircraft is in the air, not longer than
  // the way from there at 100 m/s and half an hour more, and gone with the next landing. Kept a day, in deps.json
  const deps = new Map();   // hex -> { icao, t, how, cs, air }
  const placeOf = (icao) => apByIcao.get(icao) || worldByIcao.get(icao) || null;
  function setDep(a, icao, t, how) {
    deps.set(a.hex, { icao, t: Math.round(t), how, cs: a.cs || "", air: how !== "G" });
    if (deps.size > 50000) deps.delete(deps.keys().next().value);
  }
  function depOf(a) {
    const d = deps.get(a.hex), A = d && d.air && placeOf(d.icao);
    if (!A || a.ground) return null;
    const D = dist(A.lat, A.lon, a.lat, a.lon), now = clock() / 1000;
    if (now - d.t > D / 100 + 1800 || d.t > now + 60) return null;
    // (flying away from there, unless still close)
    if (D > 30000 && a.trk != null && angle(a.trk, bearing(A.lat, A.lon, a.lat, a.lon)) > 100) return null;
    return { ...d, ap: A };
  }
  // a reading: standing or rolling at an airport (after flying from another one: a flight seen whole, see arrive),
  // in the air after that, or first seen climbing out low near one
  function observeDep(a, was) {
    const d = deps.get(a.hex);
    if (a.ground) {
      const ap = airportNear(a.lat, a.lon, 5000);
      if (!ap) return;
      if (d && d.air && d.icao !== ap.icao) arrive(a, ap.icao, a.pt);
      const e = deps.get(a.hex);
      if (e && e.icao === ap.icao && !e.air) { e.t = Math.round(a.pt); e.cs = a.cs || e.cs; } else setDep(a, ap.icao, a.pt, "G");
      return;
    }
    if (d && !d.air && a.pt - d.t < 6 * 3600) { d.air = true; return; }
    if (depOf(a) || a.alt == null || (a.vr ?? 0) < 500 || (was && (was.vr ?? 0) < -300)) return;
    const ap = airportNear(a.lat, a.lon, 25000);
    if (!ap || a.alt - ap.ft > 4000 || a.trk == null || angle(a.trk, bearing(ap.lat, ap.lon, a.lat, a.lon)) > 60) return;
    setDep(a, ap.icao, a.pt - dist(ap.lat, ap.lon, a.lat, a.lon) / Math.max(60, (a.gs ?? 150) * KT) - 30, "E");
  }
  // a landing (or a reading on the ground) at an airport: with a start seen at another one before, in a plausible time
  // for the way between, a flight seen whole: learnt as its callsign's route ("F" events, with the usual times' files;
  // a relay from before ignores them), used for the next seven days where it fits (see route)
  function arrive(a, icao, t) {
    const d = deps.get(a.hex);
    deps.delete(a.hex); paths.delete(a.hex);
    // (an estimated start, the airport nearest a first reading low and climbing, is no start seen: nothing learnt)
    if (!d || !d.air || d.icao === icao || d.how === "E") return;
    const A = placeOf(d.icao), B = placeOf(icao), cs = a.cs || d.cs;
    if (!A || !B || !/^[A-Z]{3}\d/.test(cs) || (d.cs && a.cs && d.cs !== a.cs)) return;
    const D = dist(A.lat, A.lon, B.lat, B.lon);
    if (t - d.t > D / 100 + 3600 || t - d.t < D / 350) return;
    const e = { c: cs, k: "F", a: icao, t: Math.round(t), f: d.icao, o: icao };
    remember(e);
    stats.flights = (stats.flights || 0) + 1;
    if (O.stateDir) { stateLines.push(e); if (!stateTimer) stateTimer = setTimeout(flushState, 10000); }
  }
  // the flights seen whole under a callsign in the last seven days, the newest first
  const flownOf = (cs) => (learnt.get(cs) || []).filter((e) => e.k === "F" && clock() / 1000 - e.t < 7 * 86400).sort((p, q) => q.t - p.t);
  // the routes learnt from adsb.lol's history (relay/air-learn.mjs, run once a day; ODbL): per callsign [[from, to, times
  // seen, last take-off (s), weekdays (bit 0 Sunday, UTC)]] over the last 21 days, read from learnt-routes.json in
  // AIR_STATE_DIR at start and again when the file changes (looked at every ten minutes), with the builder's last run
  // (learnt-status.json) for /health. opts.learntRoutes (the file's content) for the checks. No file: nothing learnt
  let learntTable = new Map(), learntInfo = null, learntStatus = null, learntMtime = 0, learntCheckedAt = -1e15;
  function setLearnt(j) {
    learntTable = new Map(Object.entries(j?.cs || {}));
    learntInfo = { days: j?.days?.length || 0, to: j?.days?.at(-1) || null, built: j?.built || null, callsigns: learntTable.size };
  }
  if (opts.learntRoutes) setLearnt(opts.learntRoutes);
  async function loadLearnt(force = false) {
    if (!O.stateDir || opts.learntRoutes || (!force && clock() - learntCheckedAt < 600000)) return;
    learntCheckedAt = clock();
    try {
      const m = (await Deno.stat(`${O.stateDir}/learnt-routes.json`)).mtime?.getTime() || 0;
      if (m !== learntMtime) {
        setLearnt(JSON.parse(await Deno.readTextFile(`${O.stateDir}/learnt-routes.json`)));
        learntMtime = m;
        O.log(`learnt routes: ${learntInfo.callsigns} callsigns, ${learntInfo.days} days to ${learntInfo.to}`);
      }
    } catch (err) { if (!(err instanceof Deno.errors.NotFound)) stats.lastError = "learnt routes: " + err.message; }
    try { learntStatus = JSON.parse(await Deno.readTextFile(`${O.stateDir}/learnt-status.json`)); } catch { /* none yet */ }
  }
  const learntLoop = opts.manual ? 0 : setInterval(() => loadLearnt().catch(() => {}), 600000);
  // a callsign's learnt legs, those flown on today's weekday first, then the newest; 22 days at most (the table may
  // be older when the builder stopped)
  function learntOf(cs) {
    const L = learntTable.get(cs);
    if (!Array.isArray(L) || !L.length) return [];
    const now = clock() / 1000, wd = 1 << new Date(clock()).getUTCDay();
    return L.filter((e) => Array.isArray(e) && now - e[3] < 22 * 86400)
      .map((e) => ({ from: e[0], to: e[1], n: e[2], last: e[3], same: e[4] & wd ? 1 : 0 }))
      .sort((p, q) => q.same - p.same || q.last - p.last);
  }
  // an airline's network: every leg of its route files held (how many callsigns fly it) and the flights seen whole, and
  // how often each airport comes up there and in the take-offs and landings seen; files not held yet are asked for
  const nets = new Map();
  function networkOf(code, prio = 0) {
    const paths = [`routes/schema-01/${code[0]}/${code}-all.csv`], missing = [], held = [];
    const fa = files.get(paths[0]);
    if (!fa) missing.push(paths[0]);
    else if (fa.rows) held.push(fa.rows);
    else for (let i = 0; i <= 9; i++) {
      const p = `routes/schema-01/${code[0]}/${code}-${i}.csv`, f = files.get(p);
      if (!f) missing.push(p); else if (f.rows) held.push(f.rows);
    }
    const waits = O.routes ? missing.map((p) => sdFile(p, routeParse, prio)) : [];
    const key = held.length + ":" + missing.length, c = nets.get(code);
    if (c && c.key === key && clock() - c.at < 600000) return { ...c, waits };
    const pairs = new Map(), ports = new Map(), inc = (M, k, v) => M.set(k, (M.get(k) || 0) + v);
    for (const rows of held) for (const codes of rows.values()) {
      const L = (codes || "").split("-");
      for (let i = 0; i + 1 < L.length; i++) { inc(pairs, L[i] + "-" + L[i + 1], 1); inc(ports, L[i], 1); inc(ports, L[i + 1], 1); }
    }
    for (const [cs, L] of learnt) {
      if (!cs.startsWith(code)) continue;
      for (const e of L) {
        if (e.k === "F") { inc(pairs, e.f + "-" + e.o, 1); inc(ports, e.f, 1); inc(ports, e.o, 1); }
        else if (e.a) inc(ports, e.a, 0.5);
      }
    }
    const n = { at: clock(), key, pairs, ports };
    nets.set(code, n);
    if (nets.size > 300) nets.delete(nets.keys().next().value);
    return { ...n, waits };
  }
  // the guess for an aircraft without a checked route: its start where the relay saw it, its destination (and start)
  // from guessRoute over its airline's network. Worked out when a card asks (/flight), kept while its reading is the
  // same. o.withhold: its own callsign's legs left out of the network (for the checks: no guessing what is known)
  const guessed = new Map();
  async function guess(a, o = {}) {
    const c = guessed.get(a.hex);
    const dep0 = deps.get(a.hex), dk = dep0 ? dep0.icao + dep0.t + dep0.how : "";
    if (c && c.pt === a.pt && c.dk === dk && !o.withhold) return c.g;
    const code = /^[A-Z]{3}\d/.test(a.cs) ? a.cs.slice(0, 3) : "";
    let net = code ? networkOf(code, o.prio ?? 0) : null;
    if (o.wait && net?.waits.length) { await Promise.all(net.waits); net = networkOf(code, o.prio ?? 0); }
    const d = o.fromIcao ? { ap: placeOf(o.fromIcao), t: 0, how: "T" } : depOf(a);
    // (estimated starts are a guess too: "probably from"; the others were seen)
    const seen = d && d.how !== "E" ? { ap: d.ap, t: d.t, est: d.how !== "D" } : null;
    // (the airline's route files still coming: no guess yet, a partial network would make it look surer than it is)
    if (net?.waits.length) return { seen, to: null, p: 0, from: null, pf: 0, best: null, bestFrom: null, waiting: true };
    let pairs = net?.pairs;
    if (pairs && o.withhold) {
      pairs = new Map(pairs);
      const legs = new Set();
      for (const f of files.values()) { const v = f.rows?.get?.(a.cs); if (typeof v === "string") { const L = v.split("-"); for (let i = 0; i + 1 < L.length; i++) legs.add(L[i] + "-" + L[i + 1]); } }
      for (const e of flownOf(a.cs)) legs.add(e.f + "-" + e.o);
      for (const k of legs) { const v = (pairs.get(k) || 0) - 1; if (v > 0) pairs.set(k, v); else pairs.delete(k); }
    }
    // (the callsign's route learnt from this start (learntOf), when its position did not fit it as a route: a strong leg
    // in the network, weighing as much as all the others from there (3 at least). Measured: a right guess shown by a
    // fifth of the flight for 64 to 72 % of flights standing data has wrong, was 16 %; right 94 to 98 % from p 0.7)
    const lt = code && d?.ap ? learntOf(a.cs).find((e) => e.from === d.ap.icao && e.to !== e.from) : null;
    if (lt) {
      pairs = new Map(pairs || []);
      let s = 0;
      for (const [k, c] of pairs) if (k.startsWith(lt.from + "-")) s += c;
      pairs.set(lt.from + "-" + lt.to, (pairs.get(lt.from + "-" + lt.to) || 0) + Math.max(3, s));
    }
    // (o.fromIcao, for the checks: the start taken as known, as a trace would give it)
    const r = guessRoute(a, { pairs, ports: net?.ports, from: d?.ap || null, place: placeOf, G: o.G || GUESS });
    const G = o.G || GUESS;
    const g = { seen, to: r && r.p >= G.show ? r.to : null, p: r ? Math.round(r.p * 100) / 100 : 0,
      from: !seen && (d?.how === "E" ? d.ap : r && r.pf >= G.showFrom ? r.from : null) || null, pf: d?.how === "E" ? 1 : r ? Math.round(r.pf * 100) / 100 : 0,
      best: r?.to || null, bestFrom: r?.from || null };
    guessed.set(a.hex, { pt: a.pt, dk, g });
    if (guessed.size > 5000) guessed.delete(guessed.keys().next().value);
    return g;
  }

  /* ---------- earlier flights today: adsb.lol's trace of an aircraft, asked for by its card ---------- */
  // Once per card per aircraft at most, kept ten minutes, at most AIR_TRACE_PER_DAY a day (400: adsb.lol allows 500 a
  // day per address without a key, and the fallback keeps its 100 of them), never when adsb.lol says fewer than 100 are
  // left. ODbL: the card says "adsb.lol (ODbL)" with a link
  const traces = new Map();
  // the way of each aircraft's flight under way from its trace (pathOfLeg), kept for the flight (until it lands, a day
  // at most), so the map draws its route from the take-off and not only from where the relay first read it
  const paths = new Map();   // hex -> { at, off, pts }
  const traceSrc = opts.traceSource || (O.traceDir ? async (hex) => { try { return JSON.parse(await Deno.readTextFile(`${O.traceDir}/${hex}.json`)); } catch { return null; } } : null);
  let traceDay = "", traceN = 0, traceStop = 0;
  async function traceOf(hex) {
    const c = traces.get(hex), now = clock();
    if (c && now - c.at < 600000) return c.p;
    const today = new Date(now).toISOString().slice(0, 10);
    if (today !== traceDay) { traceDay = today; traceN = 0; }
    const off = (why) => ({ hex, legs: null, unavailable: why });
    if (!traceSrc && (O.replay || source)) return off("offline");
    if (traceN >= O.tracePerDay) return off("budget");
    if (stats.lolRemaining != null && stats.lolRemaining < 100 && now < traceStop) return off("budget");
    traceN++; stats.traces = (stats.traces || 0) + 1;
    const p = (async () => {
      let tr = null;
      if (traceSrc) tr = await traceSrc(hex);
      else {
        const headers = { "User-Agent": O.ua, "Accept-Encoding": "gzip" };
        if (O.lolKey) headers["api-auth"] = O.lolKey;
        if (!lolSpend()) return off("budget");
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
        try {
          const r = await fetch(`https://api.adsb.lol/1/trace/full/${hex}`, { headers, signal: ctl.signal });
          const rem = Number(r.headers.get("x-ratelimit-remaining")), reset = Number(r.headers.get("x-ratelimit-reset"));
          if (Number.isFinite(rem)) stats.lolRemaining = rem;
          // (its own stop: the fallback's (lolResetAt) only when fewer than 20 are left or adsb.lol refuses, as before)
          if (Number.isFinite(rem) && Number.isFinite(reset)) traceStop = clock() + reset * 1000;
          if (Number.isFinite(rem) && rem < 20 && Number.isFinite(reset)) lolResetAt = clock() + reset * 1000;
          // (no trace today: nothing flown, said as such to the day's map too)
          if (r.status === 404) { await r.body?.cancel(); return { hex, legs: [], src: "adsb.lol", day: [], last: null }; }
          if (r.status === 429) { await r.body?.cancel(); lolResetAt = clock() + (Number(r.headers.get("Retry-After")) || 3600) * 1000; stats.lolRemaining = 0; return off("budget"); }
          if (!r.ok) { await r.body?.cancel(); return off("error"); }
          tr = await r.json();
        } catch { return off("error"); } finally { clearTimeout(timer); }
      }
      // (the callsigns it flew under today: each a sighting of its airline)
      const seen = new Set();
      for (const q of tr?.trace || []) { const f = typeof q?.[8]?.flight === "string" ? q[8].flight.trim().toUpperCase() : ""; if (/^[A-Z]{3}\d[A-Z0-9]*$/.test(f) && !seen.has(f)) { seen.add(f); sightAirline(hex, f, (tr.timestamp || 0) + q[0]); } }
      const place = (x) => x && { icao: x.icao, iata: x.iata, city: apByIcao.get(x.icao)?.city || x.city || x.name };
      // (the flights done today; the one under way is the card's own)
      const all = legsOf(tr), cur = all.at(-1);
      paths.set(hex, { at: clock(), off: cur?.now ? cur.off : null, pts: cur?.now ? pathOfLeg(cur.pts) : [] });
      if (paths.size > 3000) paths.delete(paths.keys().next().value);
      // (the flight under way: where it took off, as this aircraft's start when the relay saw none later)
      if (cur?.now && cur.from && cur.off) { const d = deps.get(hex); if (!d || d.t < cur.off - 600) setDep({ hex, cs: "" }, cur.from.icao, cur.off, "T"); }
      const legs = all.filter((l) => !l.now && (l.from || l.to) && (l.off || l.on))
        .map((l) => ({ from: place(l.from), to: place(l.to), off: l.off && Math.round(l.off), on: l.on && Math.round(l.on) }));
      // the day's map (/trace with paths=1; the same fetch, nothing more asked): every flight of the trace with its way
      // simplified (dayPath), the one under way too (now), its airports with where they are; and where the trace
      // last saw the aircraft (parked: where it stands)
      const at = (x) => x && { ...place(x), lat: x.lat, lon: x.lon };
      // (a trace that ends in the air is under way only while its last place is at most 20 minutes old: one that
      // landed where nobody receives the ground, or left all coverage, ended there, at the airport nearest its last
      // place when that was low, as the earlier flights do)
      const fresh = (l) => clock() / 1000 - l.pts.at(-1).t <= 1200;
      let day = all.filter((l) => l.pts.length > 1).map((l) => {
        const b = l.pts.at(-1), ended = l.now && !fresh(l), low = ended && b.alt < 3000;
        return { from: at(l.from), to: at(low ? airportNear(b.lat, b.lon, 25000) : l.to), off: l.off && Math.round(l.off),
          on: low ? Math.round(b.t) : l.on && Math.round(l.on), t0: Math.round(l.pts[0].t), t1: Math.round(b.t), now: !!l.now && !ended, path: dayPath(l.pts) };
      });
      // (2,000 places at most for the day: a day of many short hops is simplified harder)
      for (let tol = 400, n = day.reduce((s, l) => s + l.path.length, 0); n > 2000 && tol < 2e5; tol *= 2) {
        const keep = all.filter((l) => l.pts.length > 1);
        day = day.map((l, i) => ({ ...l, path: dayPath(keep[i].pts, tol, 300) }));
        n = day.reduce((s, l) => s + l.path.length, 0);
      }
      const P = (tr?.trace || []).filter((q) => Array.isArray(q) && Number.isFinite(q[1]) && Number.isFinite(q[2])).at(-1);
      const last = P ? { t: Math.round((Number(tr.timestamp) || 0) + P[0]), lat: Math.round(P[1] * 1e4) / 1e4, lon: Math.round(P[2] * 1e4) / 1e4,
        ground: P[3] === "ground", alt: P[3] === "ground" ? 0 : Math.round(Number(P[3]) || 0), near: place(airportNear(P[1], P[2], 8000)) } : null;
      const id = { r: typeof tr?.r === "string" ? tr.r : "", t: typeof tr?.t === "string" ? tr.t : "", desc: typeof tr?.desc === "string" ? tr.desc : "" };
      return { hex, legs, src: "adsb.lol", day, last, ...id };
    })();
    traces.set(hex, { at: now, p });
    if (traces.size > 500) traces.delete(traces.keys().next().value);
    return p;
  }

  /* ---------- Avinor: the Norwegian airports' own times (NLOD 2.0) ---------- */
  // Scheduled and new times and the status of every flight, per airport (IATA), asked for only while someone looks at
  // that airport's board, at most every three minutes, kept. The board says "Flydata fra Avinor" (Avinor's terms ask for
  // these words) with a link
  const avinor = new Map();
  function avinorOf(iata) {
    const c = avinor.get(iata), now = clock();
    if (c && (now - c.at < 180000 || c.busy)) return c.flights;
    const e = c || { at: 0, flights: null };
    e.at = now; e.busy = true;
    avinor.set(iata, e);
    (async () => {
      try {
        const text = opts.avinorSource ? await opts.avinorSource(iata) : await (async () => {
          const r = await fetch(`https://asrv.avinor.no/XmlFeed/v1.0?TimeFrom=2&TimeTo=6&airport=${iata}`, { headers: { "User-Agent": O.ua }, signal: AbortSignal.timeout(15000) });
          if (!r.ok) { await r.body?.cancel(); throw new Error("HTTP " + r.status); }
          return new TextDecoder("iso-8859-1").decode(await r.arrayBuffer());
        })();
        e.flights = parseAvinor(text); stats.avinor = (stats.avinor || 0) + 1;
      } catch (err) { stats.lastError = "avinor: " + err.message; }
      finally { e.busy = false; }
    })();
    return e.flights;
  }
  // the board's Avinor part: the hour before to the two hours after, by scheduled time, each with what the relay saw
  // of it (landed, departed, coming in) when its callsign matches the flight number
  function avinorBoard(ap, B, now) {
    const L = ap.icao.startsWith("EN") ? avinorOf(ap.iata) : null;
    if (!L) return null;
    const icaoOf = (iata) => { if (!airlines) return null; for (const [k, v] of airlines) if (v.iata === iata) return k; return null; };
    const seen = new Map();
    for (const x of B?.values() || []) if (x.cs) seen.set(x.cs, x);
    const rows = (dir) => L.filter((f) => f.dir === dir && f.sched > now - 3600 && f.sched < now + 7200)
      .sort((p, q) => p.sched - q.sched).slice(0, 10).map((f) => {
        const m = /^([A-Z0-9]{2})(\d+)([A-Z]?)$/.exec(f.id), icao = m && icaoOf(m[1]);
        const cs = icao ? icao + m[2] + m[3] : "", x = cs && seen.get(cs), o = worldByIata.get(f.other);
        return { flight: f.id, cs, sched: Math.round(f.sched), st: f.st, at: f.at && Math.round(f.at),
          seen: x ? (dir === "A" ? (x.landed ? "landed" : x.last === "L" ? "approach" : "") : x.departed ? "departed" : "") : "",
          place: { iata: f.other, city: apByIcao.get(o?.icao)?.city || o?.city || f.other } };
      });
    return { arr: rows("A"), dep: rows("D"), credit: { text: "Flydata fra Avinor", href: "https://avinor.no" } };
  }

  /* ---------- METARs: the airports' pressure (QNH), for the cockpit's altimeter below the transition ---------- */
  // Not per visitor and not per flight: an aircraft someone rides along with (/flight with path=2) marks the airports
  // it uses (its start, its destination, the one its altimeter goes by, see metarAirport) as wanted for half an hour.
  // All wanted airports not asked for in the last 20 minutes go in one request (up to 100 stations), at most one every
  // 5 minutes, to aviationweather.gov's data API (NOAA Aviation Weather Center, public domain; 100 requests a minute,
  // a user agent of one's own asked for). A station that has no METAR is asked again after 20 minutes like the others.
  // A failed request waits for the next slot. /flight hands out the kept observation while it is at most 2 hours old
  const metars = new Map();       // icao -> { icao, qnh, t }
  const metarAsked = new Map();   // icao -> when it was last asked for (ms), answered or not
  const metarWanted = new Map();  // icao -> when a ride along last needed it (ms)
  const METAR_EVERY = 1200000, METAR_GAP = 300000, METAR_WANT = 1800000, METAR_MAX = 100, METAR_OLD = 7200;
  let metarAt = -1e15, metarBusy = false;
  // (not with made-up or recorded traffic, nor with a source given in place of the network, unless a METAR source is)
  const metarOn = O.metar && (!!opts.metarSource || !(opts.source || O.synth || O.replay));
  function wantMetar(icao) { if (metarOn && typeof icao === "string" && /^[A-Z]{4}$/.test(icao)) metarWanted.set(icao, clock()); }
  async function metarFetch(ids) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${ids.join(",")}&format=json`,
        { headers: { "User-Agent": O.ua, Accept: "application/json" }, signal: ctl.signal });
      if (!r.ok) { await r.body?.cancel(); throw new Error("HTTP " + r.status); }
      const text = await r.text();
      return text.trim() ? JSON.parse(text) : [];
    } finally { clearTimeout(timer); }
  }
  async function metarTick() {
    if (!metarOn || stopped || metarBusy) return;
    const now = clock();
    if (now - metarAt < METAR_GAP) return;
    for (const [k, t] of metarWanted) if (now - t > METAR_WANT) metarWanted.delete(k);
    for (const [k, t] of metarAsked) if (now - t >= METAR_EVERY) metarAsked.delete(k);
    for (const [k, m] of metars) if (now / 1000 - m.t > METAR_OLD && !metarWanted.has(k)) metars.delete(k);
    const due = [...metarWanted].filter(([k]) => !metarAsked.has(k)).sort((p, q) => q[1] - p[1]).slice(0, METAR_MAX).map(([k]) => k);
    if (!due.length) return;
    metarAt = now; metarBusy = true;
    for (const k of due) metarAsked.set(k, now);
    try {
      const list = opts.metarSource ? await opts.metarSource(due) : await metarFetch(due);
      for (const [k, m] of parseMetars(list)) if (!metars.has(k) || m.t >= metars.get(k).t) metars.set(k, m);
      stats.metar = (stats.metar || 0) + 1;
    } catch (e) { stats.lastError = "metar: " + (e?.message || e); }
    finally { metarBusy = false; }
  }
  const metarLoop = metarOn && !opts.manual ? setInterval(() => metarTick().catch(() => {}), 30000) : 0;
  // the METAR an aircraft's altimeter goes by, as /flight sends it, or null; with want, its airports are marked wanted
  function metarOf(a, from, to, want) {
    const ap = metarAirport(a, from, to);
    if (want) {
      for (const p of [from, to, ap]) if (p) wantMetar(p.icao);
      if (!opts.manual) metarTick().catch(() => {});
    }
    const m = ap && metars.get(ap.icao);
    return m && clock() / 1000 - m.t <= METAR_OLD ? m : null;
  }

  /* ---------- routes and names: vradarserver's standing data (CC0), one file per airline, fetched when needed ---------- */
  const SD = "https://raw.githubusercontent.com/vradarserver/standing-data/main";
  const files = new Map();         // path -> { at, rows: Map | null } (null: not there)
  const routeCache = new Map();    // callsign -> { at, route }
  let airlines = null, airlinesAt = 0, sdQueued = 0, sdRunning = false, sdLast = 0;
  const sdWaiting = new Map();     // path -> its job while it waits (asked twice: queued once, at the higher priority)
  const sdQueue = [];
  // one file at a time, a second apart at least; kept a day (a missing one six hours). Waiting files go by priority:
  // 2 for a card that is open, 1 for an aircraft handed out lately, 0 for the warm-up and the rest; else in order
  function sdFile(path, parse, prio = 0) {
    const f = files.get(path);
    if (f && clock() - f.at < (f.rows ? 86400000 : 21600000)) return f.rows;
    if (!O.routes) return null;
    const w = sdWaiting.get(path);
    if (w) { w.prio = Math.max(w.prio, prio); return w.p; }
    const job = { path, parse, prio };
    job.p = new Promise((res) => { job.res = res; });
    sdWaiting.set(path, job); sdQueue.push(job); sdQueued++;
    sdPump();
    return job.p;
  }
  async function sdPump() {
    if (sdRunning) return;
    sdRunning = true;
    try {
      while (sdQueue.length && !stopped) {
        let k = 0;
        for (let i = 1; i < sdQueue.length; i++) if (sdQueue[i].prio > sdQueue[k].prio) k = i;
        const job = sdQueue.splice(k, 1)[0];
        const wait = opts.sdSource ? 0 : 1000 - (Date.now() - sdLast);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        let rows = null;
        try {
          // (for the checks: opts.sdSource(path) answers the file's text, or null for one that is not there)
          if (opts.sdSource) { const t = await opts.sdSource(job.path); if (t != null) rows = job.parse(t); }
          else {
            const r = await fetch(`${SD}/${job.path}`, { headers: { "User-Agent": O.ua }, signal: AbortSignal.timeout(30000) });
            if (r.ok) rows = job.parse(await r.text());
            else await r.body?.cancel();
          }
        } catch (e) { stats.lastError = "standing-data: " + e.message; }
        sdLast = Date.now();
        files.set(job.path, { at: clock(), rows });
        stats.standingData = (stats.standingData || 0) + 1;
        if (files.size > 600) files.delete(files.keys().next().value);
        sdWaiting.delete(job.path); sdQueued--;
        job.res(rows);
      }
    } finally { sdRunning = false; }
  }
  const csvRows = (text) => text.replace(/^﻿/, "").split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(","));
  async function airport(icao, prio = 0) {
    if (apByIcao.has(icao)) return apByIcao.get(icao);
    if (!/^[A-Z0-9]{4}$/.test(icao)) return null;
    const rows = await sdFile(`airports/schema-01/${icao[0]}/${icao.slice(0, 2)}.csv`, (t) => new Map(csvRows(t).map((c) => [c[2] || c[0], c])), prio);
    const c = rows?.get(icao);
    return c ? { icao, iata: c[3], name: c[1], city: c[4], lat: Number(c[6]), lon: Number(c[7]) } : null;
  }
  async function airline(code, prio = 0) {
    if (!airlines || clock() - airlinesAt > 86400000) {
      const rows = await sdFile("airlines/schema-01/airlines.csv", (t) => new Map(csvRows(t).filter((c) => c[2]).map((c) => [c[2], { name: c[1], iata: c[3] }])), prio);
      if (rows) { airlines = rows; airlinesAt = clock(); }
    }
    return airlines?.get(code) || null;
  }
  // a callsign's route, checked against where the aircraft is: within 50 nautical miles (or a fifth of the leg) of
  // the great circle of one of its legs, flying that leg's way. A route that does not fit is no route
  async function route(a, prio = 0) {
    const cs = a.cs, hit = routeCache.get(cs);
    if (hit && clock() - hit.at < 600000 && hit.pt === a.pt) return hit.route;
    const m = /^([A-Z]{3})(\d)[A-Z0-9]*$/.exec(cs);
    let out = null;
    // (a flight the relay saw whole under this callsign in the last seven days, the newest first, where it fits: callsigns
    // repeat on schedules, and these are newer than any file)
    for (const e of m ? flownOf(cs) : []) {
      const p = placeOf(e.f), q = placeOf(e.o);
      if (p && q && fitsLeg(a, p, q)) { out = { from: p, to: q, src: "seen" }; break; }
    }
    // (then its route learnt from adsb.lol's history (learntOf, 21 days, ODbL): today's weekday's first, then the newest,
    // where it fits, does not start away from where the relay saw it start and is the right way round at an airport;
    // before standing data, which it beat 85 to 14 where the two disagreed)
    if (m && !out) {
      const d0 = depOf(a), st = a.st || "";
      for (const e of learntOf(cs)) {
        const p = placeOf(e.from), q = placeOf(e.to);
        if (!p || !q || p.icao === q.icao) continue;
        if (d0 && d0.how !== "E" && d0.icao !== p.icao && dist(d0.ap.lat, d0.ap.lon, p.lat, p.lon) > 30000) continue;
        if ((st.startsWith("D:") && p.icao !== st.slice(2)) || (st.startsWith("L:") && q.icao !== st.slice(2))) continue;
        if (fitsLeg(a, p, q)) { out = { from: p, to: q, src: "learnt" }; break; }
      }
    }
    if (m && !out) {
      let rows = await sdFile(`routes/schema-01/${m[1][0]}/${m[1]}-all.csv`, routeParse, prio);
      if (!rows) rows = await sdFile(`routes/schema-01/${m[1][0]}/${m[1]}-${m[2]}.csv`, routeParse, prio);
      const codes = rows?.get(cs)?.split("-") || [];
      for (let i = 0; i + 1 < codes.length && !out; i++) {
        const [p, q] = await Promise.all([airport(codes[i], prio), airport(codes[i + 1], prio)]);
        if (p && q && fitsLeg(a, p, q)) out = { from: p, to: q };
      }
    }
    if (out) {
      // (taken off here but the route ends here, or landing here and it starts here: the wrong way round)
      const st = a.st || "";
      if (st.startsWith("D:") && out.from.icao !== st.slice(2)) out = null;
      if (out && st.startsWith("L:") && out.to.icao !== st.slice(2)) out = null;
      // (seen taking off, standing or in its trace at another airport, over 30 km from the route's start: not this route)
      const d = out && depOf(a);
      if (d && d.how !== "E" && d.icao !== out.from.icao && dist(d.ap.lat, d.ap.lon, out.from.lat, out.from.lon) > 30000) out = null;
    }
    routeCache.set(cs, { at: clock(), pt: a.pt, route: out });
    if (routeCache.size > 30000) routeCache.delete(routeCache.keys().next().value);
    return out;
  }
  const routeParse = (t) => new Map(csvRows(t).map((c) => [c[0], c[4]]));
  // whether the aircraft flies the leg p to q now: within 50 nautical miles (or a fifth of the leg) of its great circle,
  // not past its end, heading towards its end
  function fitsLeg(a, p, q) {
    const { xt, along, len } = crossTrack(a.lat, a.lon, p, q);
    if (xt > Math.max(50 * NM, 0.2 * len) || along > len + 50 * NM) return false;
    const dq = dist(a.lat, a.lon, q.lat, q.lon);
    if (a.trk != null && dq > 30000 && angle(a.trk, bearing(a.lat, a.lon, q.lat, q.lon)) > 90 && !a.ground) return false;
    // (near the leg's end and climbing, or near its start and coming down: the other way round, not this leg)
    // (a steady climb of over 1,000 ft a minute: a few hundred up or down is level flight's noise, or an
    // arrival levelling off for the runway's line)
    if (!a.ground && dq < 60000 && (a.vr ?? 0) > 1000) return false;
    if (!a.ground && dist(a.lat, a.lon, p.lat, p.lon) < 60000 && (a.vr ?? 0) < -1000 && dq > 60000) return false;
    return true;
  }
  // routes ahead of time: every aircraft with an airline's callsign gets its route worked out in the background as
  // soon as it is seen (again after a new reading, at most once a minute), those handed out in an answer lately first,
  // so that its card has the route at once. Worked out from the files already here; a file not here yet is fetched as
  // ever, one a second, and no more than three wait at a time
  let resolving = false;
  function resolveRoutes() {
    if (!O.routes || resolving || stopped) return;
    resolving = true;
    try {
      const now = clock(), todo = [];
      for (const a of store.values()) {
        if (!/^[A-Z]{3}\d/.test(a.cs)) continue;
        const hit = routeCache.get(a.cs);
        if (hit && (hit.pt === a.pt || now - hit.at < 60000)) continue;
        todo.push(a);
      }
      todo.sort((p, q) => (q.shownAt || 0) - (p.shownAt || 0));
      for (const a of todo.slice(0, 2000)) {
        const lately = now - (a.shownAt || -1e15) < 30000;
        if (sdQueued > (lately ? 40 : 3)) break;
        route(a, lately ? 1 : 0).catch(() => {});
      }
    } finally { resolving = false; }
  }
  const resolveLoop = opts.manual ? 0 : setInterval(resolveRoutes, 2000);
  // the files most needed, fetched once someone first looks (not at start: the portable app starts without anyone
  // looking at aircraft): the airlines' names, the routes of the airlines seen most over Austria and Europe, and the
  // airports of Europe, the Gulf and North Africa by their first two letters. Some seventy files, a second apart
  let warmed = false;
  const WARM_AIRLINES = "AUA DLH RYR EZY WZZ EWG EJU SWR AFR KLM BAW THY LOT SAS IBE VLG TAP AEE BEL FIN CSA TVS ITY UAE QTR".split(" ");
  const WARM_AIRPORTS = "LO ED ET LI LF EG LE EH EB LS EP LK LH LR LB LG LT EK EN ES EF EI LP LD LJ LY LZ LW LQ LA UK OM OT OE LL HE GM DT".split(" ");
  function warm() {
    if (warmed || !O.routes) return;
    warmed = true;
    airline("AUA").catch(() => {});
    for (const c of WARM_AIRLINES) sdFile(`routes/schema-01/${c[0]}/${c}-all.csv`, routeParse);
    for (let d = 0; d <= 9; d++) sdFile(`routes/schema-01/R/RYR-${d}.csv`, routeParse);
    for (const p of WARM_AIRPORTS) sdFile(`airports/schema-01/${p[0]}/${p}.csv`, (t) => new Map(csvRows(t).map((c) => [c[2] || c[0], c])));
  }

  /* ---------- the answers ---------- */
  const answers = new Map();   // the same question within a second: the same answer, zipped once
  const perIp = new Map();
  function cors(req) {
    const o = req.headers.get("Origin");
    return o && O.origins.includes(o) ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : { Vary: "Origin" };
  }
  // What one address may take of the two budgets everyone shares (adsb.lol's day's tracks and its search, see
  // traceOf and lookup): 40 new tracks and 30 searches an hour. Without it one caller asking for one made-up
  // aircraft after the other had the day's 400 tracks and 150 searches used up within a minute, for everyone
  // (counted under the visitor's pseudonym, see pseudonyms, never the address; an hour's count dropped once the hour is
  // over, see prune)
  const spent = new Map();
  function spend(ip, what, max) {
    const k = what + ip, now = clock();
    let c = spent.get(k);
    if (!c || now - c.at > 3600000) c = { at: now, n: 0 };
    c.n++;
    spent.delete(k); spent.set(k, c);
    if (spent.size > 5000) spent.delete(spent.keys().next().value);
    return c.n <= max;
  }
  // the counts that have run out dropped every ten seconds: a second's count of questions within seconds, an hour's
  // share of the tracks and searches once its hour is over
  const pseudonym = pseudonyms(clock), MAX_IP = 10000;
  let lastPrune = 0;
  function prune() {
    const now = clock(), sec = Math.floor(now / 1000);
    lastPrune = now;
    for (const [k, c] of perIp) if (c.sec !== sec) perIp.delete(k);
    for (const [k, c] of spent) if (now - c.at > 3600000) spent.delete(k);
    for (const [k, a] of answers) if (now - a.at >= 1000) answers.delete(k);
  }
  const pruneLoop = setInterval(prune, 10000);
  Deno.unrefTimer?.(pruneLoop);
  async function reply(req, body, maxAge, status = 200) {
    const headers = { "Content-Type": "application/json", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin", ...cors(req) };
    if (req.method === "HEAD") return new Response(null, { status, headers });
    const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
    let data = new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body));
    if (gz && data.length > 512) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
      headers["Content-Encoding"] = "gzip";
    }
    return new Response(data, { status, headers });
  }
  // the height of the ground under an aircraft, in metres, as far as the relay knows it: the nearest airport's within
  // 40 km (the map is flat; a plane on approach is drawn at its height above the field), else sea level
  function groundOf(a) {
    if (a.geo && Math.abs(a.geo.lat - a.lat) < 0.05 && Math.abs(a.geo.lon - a.lon) < 0.07) return a.geo.m;
    // (the nearest of all the world's airports with scheduled service, not only the 46 with their own data: an aircraft
    // landing elsewhere was drawn its field's height too high)
    const best = airportNear(a.lat, a.lon, 40000);
    a.geo = { lat: a.lat, lon: a.lon, m: best ? Math.round(best.ft * FT) : 0 };
    return a.geo.m;
  }
  function regionsFor(w, s, e, n) {
    return REGIONS.filter((g) => !(g.box[2] < w || g.box[0] > e || g.box[3] < s || g.box[1] > n));
  }
  // (a circle's box against a view's, also one round the world either way: circles at the date line reach past it)
  const hits = (gb, w, s, e, n) => gb[3] >= s && gb[1] <= n && [-360, 0, 360].some((k) => gb[2] + k >= w && gb[0] + k <= e);
  // where an aircraft is now: its reading, or after STALE s without one where it has flown since (moveOn, along its
  // route only when that is already known: no lookups for the world's aircraft). Worked out once a second at most
  const STALE = 15;
  function now_(a, now) {
    const s = now - a.pt;
    if (s <= STALE) return null;
    if (a.mv && Math.abs(a.mv.at - now) < 1) return a.mv.p;
    const p = moveOn(a, s, a.cs ? routeCache.get(a.cs)?.route : null);
    p.vr = s < 120 ? a.vr : 0;
    a.mv = { at: now, p };
    return p;
  }
  function inView(q) {
    const b = (q.get("b") || "").split(",").map(Number);
    if (b.length !== 4 || !b.every(Number.isFinite)) return null;
    let [w, s, e, n] = b;
    w = Math.max(-180, w); e = Math.min(180, e); s = Math.max(-85, s); n = Math.min(85, n);
    if (e <= w || n <= s) return null;
    const z = Math.max(0, Math.min(22, Number(q.get("z")) || 10)), nowMs = clock(), now = nowMs / 1000;
    // the fast regions: only for a view this close (see FAST_ZOOM), and not much larger than the region (Vienna's
    // airport is no close-up of a view of half of Europe)
    const vr = Number(q.get("r")) * 1000;
    if (z >= FAST_ZOOM) for (const g of regionsFor(w, s, e, n)) if (!(vr > 6 * g.nm * NM)) wantedAt.set(g.id, nowMs);
    // the grid's circles in the view: in its box and, on the globe, on the side turned to the viewer: within the
    // view's radius (c=lon,lat its middle, r= km to its farthest corner; else the box's) of its middle, at most 9,000 km
    if (cellsOn.length) {
      const c = (q.get("c") || "").split(",").map(Number);
      const [clon, clat] = c.length === 2 && c.every(Number.isFinite) ? c : [(w + e) / 2, (s + n) / 2];
      let rad = Number(q.get("r")) * 1000;
      if (!(rad > 0)) rad = Math.max(...[[w, s], [w, n], [e, s], [e, n]].map(([x, y]) => dist(clat, clon, y, x)));
      // (the whole globe in view: what lies beyond 8,000 km of its middle is a thin rim at its edge, 4 % of its radius)
      rad = Math.min(8000000, rad);
      // (far out the answer holds one aircraft per square of the thinning below, 8 degrees at zoom 2 and less: then one
      // circle per square of SPARSE degrees is enough, the busiest whose middle lies in it; a hemisphere is some 80 of
      // them instead of 150 circles, so a global view comes round in two to three minutes. The same for any view of
      // over 5,000 km round its middle: at zoom 3 the globe still fills the screen)
      const sq = z < 8 ? 0.125 * 2 ** (8 - z) : 0, best = new Map();
      for (const g of cellsOn) {
        if (!hits(g.box, w, s, e, n)) continue;
        const d = dist(clat, clon, g.lat, g.lon);
        // (a circle whose disc reaches the view at all: close in at an airport between the grid's centres there was no
        // circle otherwise; the requests still go out one per AIR_GAP_MS, only which circles are read changes)
        if (d > rad + g.nm * NM) continue;
        const k = 1 - 0.7 * Math.min(1, d / Math.max(rad, 1));
        if (sq >= 8 || rad >= 5000000) {
          const sq = SPARSE;
          const key = Math.floor(g.lon / sq) + ":" + Math.floor(g.lat / sq), o = best.get(key);
          if (!o || busyness(g) > busyness(o.g)) best.set(key, { g, k });
        } else best.set(g.id, { g, k });
      }
      for (const { g, k } of best.values()) {
        wantedAt.set(g.id, nowMs);
        const was = centralOf.get(g.id);
        centralOf.set(g.id, { k: was && nowMs - was.at < 60000 ? Math.max(was.k, k) : k, at: nowMs });
      }
    }
    // riding along with an aircraft (ride=hex): its fast region read at that region's rate, else the grid circle nearest
    // it before any other (within the same budget)
    const rideHex = (q.get("ride") || "").toLowerCase(), ra = rideHex && store.get(rideHex);
    if (ra) {
      const p = now_(ra, now) || ra, fast = REGIONS.find((g) => dist(g.lat, g.lon, p.lat, p.lon) < g.nm * NM * 0.85);
      if (fast) wantedAt.set(fast.id, nowMs);
      else if (cellsOn.length) {
        let best = null, bd = Infinity;
        for (const g of cellsOn) { const d = dist(g.lat, g.lon, p.lat, p.lon); if (d < bd) { bd = d; best = g; } }
        if (best && bd < best.nm * NM) { rideAt.set(best.id, nowMs); wantedAt.set(best.id, nowMs); centralOf.set(best.id, { k: 1, at: nowMs }); }
      }
    }
    // every aircraft where it is now (moved on when its reading is old), those not kept any longer left out
    let list = [];
    for (const a of store.values()) {
      const age = now - a.pt;
      if (age > (a.ground ? GROUND_KEEP : KEEP)) continue;
      const p = now_(a, now) || a;
      // (the aircraft ridden along with always, also outside the box asked: the page's view and the relay's place of it
      // can differ, and an answer without it faded it out)
      if ((p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n) || (rideHex && a.hex === rideHex)) list.push([a, p, age]);
    }
    // far out: one aircraft per cell of the view, those in the air and the larger first. One already shown at this
    // zoom in the last two minutes keeps its place before any other: as aircraft cross the cells' edges the choice
    // would otherwise jump from one to the next, and on the map they vanished and came back
    const cell = z < 8 ? 0.125 * 2 ** (8 - z) : 0, taken = new Set(), rank = { W: 0, N: 1, R: 2, S: 3, H: 4 };
    if (cell) {
      // (the zoom comes as the page has it, fractions and all: at most 48 of these tables are kept, the one asked
      // for longest ago dropped first. Kept one per value ever sent, a caller counting the zoom up in small steps
      // filled the memory with them)
      const shown = farShown.get(z) || new Map();
      farShown.delete(z); farShown.set(z, shown);
      if (farShown.size > 48) farShown.delete(farShown.keys().next().value);
      const kept = (a) => (nowMs - (shown.get(a.hex) || 0) < 120000 ? 0 : 1);
      // (the aircraft whose card is open or that is flown along with, ride=, always stays and takes its cell first: it was
      // dropped when a larger one flew in the same cell, and its card said "no current data" once zoomed out)
      const mine = (p) => (rideHex && p.hex === rideHex ? 0 : 1);
      list.sort(([p], [q2]) => mine(p) - mine(q2) || (p.ground - q2.ground) || kept(p) - kept(q2) || rank[p.cls] - rank[q2.cls] || (p.hex < q2.hex ? -1 : 1));
      list = list.filter(([a, p]) => { const k = Math.floor(p.lon / cell) + ":" + Math.floor(p.lat / cell); if (taken.has(k) && !(rideHex && a.hex === rideHex)) return false; taken.add(k); return true; });
      for (const [a] of list) shown.set(a.hex, nowMs);
      if (shown.size > 20000) for (const [hex, t] of shown) if (nowMs - t > 120000) shown.delete(hex);
    }
    const src = [...new Set(list.map(([a]) => a.src))];
    warm();
    // (the route as far as worked out: "FROM-TO" when one fits, "-" when none does, "" not known yet; the airports
    // and airlines the rows name, once each, so a card has all it shows at once)
    const aps = {}, als = {};
    const routeOf = (a) => {
      a.shownAt = nowMs;
      const hit = a.cs && routeCache.get(a.cs);
      if (!hit) return null;
      const r = hit.route;
      if (r) for (const x of [r.from, r.to]) aps[x.icao] ||= { iata: x.iata || "", city: x.city || "", name: x.name || "", lat: x.lat, lon: x.lon };
      const al = airlines?.get(a.cs.slice(0, 3));
      if (al) als[a.cs.slice(0, 3)] = al.name;
      return r;
    };
    // a row: as before, and last the seconds since its real reading. A row moved on by the relay (that reading more than
    // STALE s old) has the place, height and track of now and the age 0: the client carries it on from there and fades it
    // the older its reading is
    saveCallsigns();
    for (const [a] of list) for (const c of [lastCs.get(a.hex)?.cs?.slice(0, 3), ownerOf(a.hex)]) { const al = c && airlines?.get(c); if (al) als[c] = al.name; }
    const ac = list.slice(0, 800).map(([a, p, age]) => {
      const moved = p !== a, vr = moved ? p.vr : a.vr, hit = a.cs && routeCache.get(a.cs), r = routeOf(a);
      // (its take-off as the relay saw it at the airport it came from, est. when worked out; the landing it expects)
      const off0 = r && boards.get(r.from.icao)?.get(a.hex), on = r && boards.get(r.to.icao)?.get(a.hex), off = legOk(off0, r, now) ? off0 : null;
      return [a.hex, a.cs, a.t, a.r, Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, a.ground ? null : p.alt == null ? null : Math.round(p.alt),
        a.gs == null ? null : Math.round(a.gs), p.trk == null ? null : Math.round(p.trk * 10) / 10, vr == null ? null : Math.round(vr),
        moved ? 0 : Math.round(age * 100) / 100, a.cls, a.st || "", groundOf(a), Math.round(age * 10) / 10,
        r ? r.from.icao + "-" + r.to.icao : hit ? "-" : "", off?.departed ? Math.round(off.departed) : null, off?.departed && off.est ? 1 : 0,
        on?.eta && !on.landed ? Math.round(on.eta) : null, (!a.ground && usualOf(a, r)?.t) || null,
        // (no callsign now: the last one it sent, and when)
        !a.cs && lastCs.has(a.hex) ? lastCs.get(a.hex).cs : null, !a.cs && lastCs.has(a.hex) ? lastCs.get(a.hex).t : null, ownerOf(a.hex),
        // (its transponder code, only while the reading is at most a minute old)
        a.sq && age <= 60 ? a.sq : null];
    });
    return { now: Math.round(now * 1000) / 1000, src, ac, ap: aps, al: als };
  }
  // the map's search: the aircraft the relay holds now (only those: nothing is asked upstream for a search) by IATA
  // flight number ("OS 123": the airline's ICAO callsign prefixes, from the airlines file and the groups below, and
  // the number as the callsign's number; low-cost airlines' alphanumeric callsigns (WZZ7EH) are no flight numbers and
  // no open source tells them apart, so for those the airline's aircraft nearest the view come instead, said so), by
  // callsign (AUA123, also the start of one), registration (OE-LBA, with or without the hyphen), transponder address
  // (hex) or airport (VIE or LOWW: its checked routes from or to there, and those on the ground there). The ten best,
  // exact first, then nearest to c (lon, lat). kind: what the question looked like; none found for a flight, callsign,
  // registration or address: not in range, the relay holds only aircraft where someone looked lately
  const GROUPS = { FR: ["RYR", "RUK", "MAY", "LDM", "RYS"], U2: ["EZY", "EJU", "EZS"], LH: ["DLH", "CLH", "DLA"], EW: ["EWG", "EWL"], W6: ["WZZ"], OS: ["AUA"] };
  let byIata = null, byIataAt = null;
  function prefixesOf(iata) {
    if (airlines && byIataAt !== airlines) {
      byIata = new Map();
      for (const [icao, v] of airlines) if (v.iata) (byIata.get(v.iata) || byIata.set(v.iata, []).get(v.iata)).push(icao);
      byIataAt = airlines;
    }
    return [...new Set([...(GROUPS[iata] || []), ...(byIata?.get(iata) || [])])];
  }
  function find(raw, c) {
    const q = String(raw).toUpperCase().replace(/\s+/g, " ").trim().slice(0, 20), qc = q.replace(/[\s-]/g, "");
    if (qc.length < 2) return { q, kind: "", ac: [] };
    const now = clock() / 1000, hits = new Map();
    const add = (a, s) => { if (!hits.has(a.hex) || hits.get(a.hex) > s) hits.set(a.hex, s); };
    const live = [...store.values()].filter((a) => now - a.pt <= (a.ground ? GROUND_KEEP : KEEP));
    const csOf = (a) => a.cs || lastCs.get(a.hex)?.cs || "";
    let kind = "", al = null;
    if (/^[0-9A-F]{6}$/.test(qc)) { const a = store.get(qc.toLowerCase()); if (a) add(a, 0); kind = "hex"; }
    const fl = /^([A-Z0-9]{2}) ?0*(\d{1,4})([A-Z]?)$/.exec(q);
    if (fl && /[A-Z]/.test(fl[1])) {
      kind = "flight";
      const P = new Set(prefixesOf(fl[1])), num = fl[2] + fl[3];
      for (const a of live) { const cs = csOf(a); if (P.has(cs.slice(0, 3)) && cs.slice(3).replace(/^0+/, "") === num) add(a, a.cs ? 0 : 1); }
      al = [...P];
    }
    if (/^[A-Z]{3}[A-Z0-9]{0,5}$/.test(qc)) {
      if (/\d/.test(qc)) kind ||= "callsign";
      for (const a of live) { const cs = csOf(a); if (cs.startsWith(qc)) add(a, (cs === qc ? 0 : 2) + (a.cs ? 0 : 1)); }
    }
    if (qc.length >= 4) {
      if (/-/.test(q) || /^N\d/.test(qc)) kind ||= "reg";
      for (const a of live) { const r = (a.r || "").toUpperCase().replace(/[\s-]/g, ""); if (r && r.startsWith(qc)) add(a, r === qc ? 0 : 2); }
    }
    if (/^[A-Z]{3,4}$/.test(qc)) {
      const ap = (qc.length === 3 ? worldByIata.get(qc) : worldByIcao.get(qc)) || apByIcao.get(qc);
      if (ap) {
        kind ||= "airport";
        for (const a of live) {
          const rt = a.cs && routeCache.get(a.cs)?.route;
          if (rt && (rt.from.icao === ap.icao || rt.to.icao === ap.icao)) add(a, 3);
          else if (a.ground && dist(a.lat, a.lon, ap.lat, ap.lon) < 5000) add(a, 3);
        }
      }
    }
    // (a flight number of an airline whose callsigns are no flight numbers: its aircraft nearest the view)
    let note = "";
    if (kind === "flight" && !hits.size && al.length) {
      const mine = live.filter((a) => al.includes(csOf(a).slice(0, 3)));
      if (mine.some((a) => /\d[A-Z]/.test(csOf(a).slice(3)))) { note = "callsigns"; for (const a of mine) add(a, 5); }
    }
    const near = (a) => (c ? dist(c[1], c[0], a.lat, a.lon) : 0);
    const list = [...hits].map(([hex, s]) => [store.get(hex), s]).sort((x, y) => x[1] - y[1] || near(x[0]) - near(y[0])).slice(0, 10);
    const ac = list.map(([a]) => {
      const p = now_(a, now) || a, cs = csOf(a), rt = a.cs && routeCache.get(a.cs)?.route;
      const al3 = cs.slice(0, 3), info = airlines?.get(al3), digits = /^\d+[A-Z]?$/.test(cs.slice(3));
      return { hex: a.hex, cs: a.cs || "", last: a.cs ? "" : cs, flight: info?.iata && digits && a.cs ? info.iata + " " + cs.slice(3) : "", airline: info?.name || "",
        t: a.t || "", r: a.r || "", lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, ground: !!a.ground,
        alt: a.ground || p.alt == null ? null : Math.round(p.alt), route: rt ? [rt.from.iata || rt.from.icao, rt.to.iata || rt.to.icao] : null };
    });
    const seen = seenFor(qc, kind, new Set(hits.keys()));
    return { q, kind, note, ac, out: !ac.length && ["flight", "callsign", "reg", "hex"].includes(kind), ...(seen.length ? { seen } : {}) };
  }
  // the aircraft the readings have not now but the relay saw (lastSeen: where it was last, parked or out of view), by
  // registration, callsign or address; those it knows only by registration (owners: no place); and a US registration's
  // address worked out (nToHex) though never seen. For the day's map: the page asks their trace when one is tapped
  // (nothing is asked here). Six at most, exact first, then the newest. A page from before ignores them
  let regIdx = null, regIdxAt = -1e15;
  function seenFor(qc, kind, live) {
    const out = [], csQ = /^[A-Z]{3}[A-Z0-9]{1,5}$/.test(qc) && /\d/.test(qc), hexQ = /^[0-9A-F]{6}$/.test(qc), regQ = qc.length >= 4 && kind !== "airport";
    if (!csQ && !hexQ && !regQ) return out;
    const near = (lat, lon) => { const x = airportNear(lat, lon, 8000); return x ? { iata: x.iata, icao: x.icao, city: apByIcao.get(x.icao)?.city || x.city || x.name } : null; };
    for (const [hex, v] of lastSeen) {
      if (live.has(hex)) continue;
      const r = v[0].toUpperCase().replace(/[\s-]/g, ""), cs = v[1];
      let s = -1;
      if (hexQ && hex === qc.toLowerCase()) s = 0;
      else if (regQ && r && r.startsWith(qc)) s = r === qc ? 0 : 2;
      else if (csQ && cs.startsWith(qc)) s = cs === qc ? 1 : 3;
      if (s < 0) continue;
      out.push({ s, e: { hex, r: v[0], cs, t: v[2], seen: v[3], lat: v[4], lon: v[5], ground: !!v[6], near: near(v[4], v[5]) } });
    }
    // (by registration only, from the airframes' airlines (owners, 90 days): exact, no place)
    if (regQ && !out.some((x) => x.s === 0)) {
      if (clock() - regIdxAt > 600000) {
        regIdx = new Map();
        for (const [hex, o] of owners) if (o.r) regIdx.set(o.r.toUpperCase().replace(/[\s-]/g, ""), hex);
        regIdxAt = clock();
      }
      const hex = regIdx.get(qc), o = hex && owners.get(hex);
      if (o && !live.has(hex)) out.push({ s: 0, e: { hex, r: o.r, cs: o.cs || "", t: "", seen: o.t } });
    }
    // (a US registration: its address worked out, so its day can be asked for though the relay never saw it)
    const nh = !out.some((x) => x.s === 0) && nToHex(qc);
    if (nh && !live.has(nh)) out.push({ s: 0, e: { hex: nh, r: qc, cs: "", t: "", seen: null } });
    return out.sort((a, b) => a.s - b.s || (b.e.seen || 0) - (a.e.seen || 0)).slice(0, 6).map((x) => x.e);
  }
  // a search the store cannot answer (the aircraft is where nobody looks, outside the grid's last reading): asked of
  // adsb.lol by its callsign, registration or address, once, and the answer taken into the store, so the map can fly
  // to it. adsb.lol, not adsb.fi: adsb.fi allows one request a second and the regions take that rhythm already.
  // Within a budget of its own (AIR_LOOKUP_PER_DAY, 150), never under adsb.lol's own remaining 100, the same question
  // not again within a minute
  let lookupDay = "", lookupN = 0;
  const lookupAt = new Map();
  async function lookup(r, ip) {
    const qc = r.q.replace(/[\s-]/g, "");
    const kind = r.kind === "callsign" || r.kind === "flight" ? "callsign" : r.kind;
    if (!["callsign", "reg", "hex"].includes(kind) || (kind === "callsign" && !/^[A-Z]{3}[A-Z0-9]{1,5}$/.test(qc))) return false;
    if (kind === "flight") return false;
    // (a registration goes into the address asked upstream: letters, digits, "-" and "+" only, no "/", "?" or "..")
    if (kind === "reg" && !/^[A-Z0-9+-]{2,12}$/i.test(r.q.replace(/\s/g, ""))) return false;
    const day = new Date(clock()).toISOString().slice(0, 10);
    if (day !== lookupDay) { lookupDay = day; lookupN = 0; }
    const key = kind + ":" + qc;
    if (lookupN >= O.lookupPerDay || clock() - (lookupAt.get(key) ?? -1e15) < 60000) return false;
    if (clock() < lolResetAt || (stats.lolRemaining != null && stats.lolRemaining < 100)) return false;
    if (source || O.replay) return false;
    if (!lolLeft()) return false;
    // (the address's share of the hour, counted here: only a search that does go upstream costs one)
    if (!spend(ip, "find", 30)) return false;
    lookupAt.set(key, clock()); lookupN++; lolSpend(); stats.lookups = (stats.lookups || 0) + 1;
    if (lookupAt.size > 500) lookupAt.delete(lookupAt.keys().next().value);
    const path = kind === "hex" ? `hex/${qc.toLowerCase()}` : kind === "reg" ? `reg/${r.q.replace(/\s/g, "")}` : `callsign/${qc}`;
    const headers = { "User-Agent": O.ua, "Accept-Encoding": "gzip" };
    if (O.lolKey) headers["api-auth"] = O.lolKey;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    try {
      const res = await fetch(`https://api.adsb.lol/v2/${path}`, { headers, signal: ctl.signal });
      const rem = Number(res.headers.get("x-ratelimit-remaining"));
      if (Number.isFinite(rem)) stats.lolRemaining = rem;
      if (!res.ok) { await res.body?.cancel(); return false; }
      const j = await res.json();
      let now = Number(j.now) || clock() / 1000;
      if (now > 1e12) now /= 1000;
      const list = j.ac || j.aircraft || [];
      if (!list.length) return false;
      merge(list, now, "adsb.lol");
      return true;
    } catch { return false; } finally { clearTimeout(timer); }
  }
  async function handle(req, info) {
    const url = new URL(req.url), base = opts.base || "";
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("GET only", { status: 405 });
    // a guard against a script asking in a loop: at most 10 questions a second from one address
    // (behind a Cloudflare Tunnel every request comes from 127.0.0.1: AIR_TRUST_PROXY=1 takes the visitor's address
    // from Cloudflare's CF-Connecting-IP; X-Forwarded-For is caller-spoofable and ignored)
    const proxied = env("AIR_TRUST_PROXY") === "1" ? req.headers.get("CF-Connecting-IP")?.trim() : "";
    // (only its pseudonym is counted, see pseudonyms; one IPv6 subscriber holds a whole /64: counted as one, as the
    // Worker does)
    const ip = await pseudonym(proxied || info?.remoteAddr?.hostname || "?");
    const nowMs = clock(), sec = Math.floor(nowMs / 1000), c = perIp.get(ip);
    if (c && c.sec === sec) { perIp.delete(ip); perIp.set(ip, c); if (++c.n > 10) return reply(req, { error: "busy" }, 1, 429); }
    else { perIp.delete(ip); perIp.set(ip, { sec, n: 1 }); }
    if (perIp.size > MAX_IP) {
      if (nowMs - lastPrune >= 5000) prune();
      while (perIp.size > MAX_IP) perIp.delete(perIp.keys().next().value);
    }
    const qs = url.searchParams;
    const key = path === "/" || path === ""
      ? `/?b=${qs.get("b") || ""}&z=${qs.get("z") || ""}&c=${qs.get("c") || ""}&r=${qs.get("r") || ""}&ride=${qs.get("ride") || ""}`
      : path;
    const kept = (path === "/" || path === "") ? answers.get(key) : null;
    if (kept && clock() - kept.at < 1000) return reply(req, kept.body, 1);
    if (path === "/" || path === "") {
      const body = inView(qs);
      if (!body) return reply(req, { error: "b=west,south,east,north" }, 60, 400);
      const text = JSON.stringify(body);
      answers.delete(key); answers.set(key, { at: clock(), body: text });
      if (answers.size > 500) answers.delete(answers.keys().next().value);
      return reply(req, text, 1);
    }
    if (path === "/board") {
      let ap = apByIcao.get((url.searchParams.get("apt") || "").toUpperCase());
      const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
      if (!ap && Number.isFinite(lat) && Number.isFinite(lon)) ap = AIRPORTS.find((x) => dist(lat, lon, x.lat, x.lon) < 8000);
      // (Norway's other airports: Avinor's times only; the relay keeps no board of its own there)
      if (!ap && Number.isFinite(lat) && Number.isFinite(lon)) { const w = airportNear(lat, lon, 8000); if (w?.icao.startsWith("EN")) ap = { ...w, tz: "Europe/Oslo" }; }
      if (!ap) return reply(req, { apt: null }, 300);
      // looking at a board keeps its region read
      const g = regionOf(ap); if (g) wantedAt.set(g.id, clock());
      return reply(req, await board(ap), 5);
    }
    if (path === "/flight") {
      const a = store.get((url.searchParams.get("hex") || "").toLowerCase());
      if (!a) return reply(req, { hex: null }, 5);
      // (a lookup that has to fetch its files first answers without them after 2.5 s; it goes on, and the card asks again)
      // (no checked route: the start the relay saw and the destination guessed, see guess)
      const raceMs = (p, ms, fallback) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(() => r(fallback), ms); })]).finally(() => clearTimeout(t)); };
      const both = Promise.all([a.cs ? route(a, 2) : null, /^[A-Z]{3}\d/.test(a.cs) ? airline(a.cs.slice(0, 3), 2) : null]);
      const [rt, al, pending] = await raceMs(both, 2500, [null, null, true]);
      let gs = null;
      if (!pending && !rt && !a.ground) {
        // (the card asked for the aircraft's trace as well: its flight under way gives the start, see traceOf; 1.5 s at most)
        if (!depOf(a) && traces.has(a.hex)) await raceMs(traces.get(a.hex).p, 1500, null);
        gs = await guess(a, { prio: 2 });
        // (no "return flight" guess: back to where the trace's last leg came from was right in only 72 to 90 % of nine
        // days of adsb.lol's history, even within 20 degrees; BCS238P Porto to Linz headed straight for Leipzig)
      }
      // (path=1: the way before the relay's trail, from the flight's trace, when its trail begins far from the start
      // (over 50 km) or high (over 5,000 ft): the trace the card asked for (/trace), waited for 2 s at most; path=2 (a
      // ride along) asks adsb.lol for it as well, within the traces' budget and per-address share, once per aircraft)
      let before = null;
      const want = url.searchParams.get("path");
      if (want && !a.ground && a.trail?.length) {
        const t0 = a.trail[0], dep = rt?.from || depOf(a)?.ap || null;
        const far = t0[3] > 5000 || (dep && dist(dep.lat, dep.lon, t0[1], t0[2]) > 50000);
        let c = paths.get(a.hex);
        if (c && clock() - c.at > (c.pts.length ? 86400000 : 1800000)) { paths.delete(a.hex); c = null; }
        if (!c && far) {
          const hadTrace = traces.get(a.hex);
          const p = hadTrace ? hadTrace.p : want === "2" && spend(ip, "trace", 40) ? traceOf(a.hex) : null;
          if (p) { await raceMs(p, 2000, null); c = paths.get(a.hex); }
        }
        if (c?.pts.length) before = c.pts.filter((q) => q[0] < t0[0] - 5);
      }
      // (the time zone where it is known: the airports with boards; never guessed)
      const pl = (p) => p && { icao: p.icao, iata: p.iata, name: p.name, city: p.city, lat: p.lat, lon: p.lon, tz: apByIcao.get(p.icao)?.tz || null };
      // (its take-off, when the relay saw it at the airport it came from: then, or estimated from how far it had come
      // when first seen climbing out; and the landing it expects when it is coming down at the one it goes to)
      const off0 = rt && boards.get(rt.from.icao)?.get(a.hex), on = rt && boards.get(rt.to.icao)?.get(a.hex), off = legOk(off0, rt, clock() / 1000) ? off0 : null;
      return reply(req, { hex: a.hex, cs: a.cs, t: a.t, desc: a.desc, r: a.r, airline: al, route: rt && { from: pl(rt.from), to: pl(rt.to) }, st: a.st || "",
        at: a.st ? { [a.st.slice(2)]: apByIcao.get(a.st.slice(2))?.city } : {}, src: a.src, now: Math.round(clock() / 1000),
        first: Math.round(a.first ?? a.pt), dep: off?.departed ? { t: Math.round(off.departed), est: !!off.est } : null,
        eta: on?.eta && !on.landed ? Math.round(on.eta) : null, usual: rt && !a.ground ? usualOf(a, rt) : null, hist: a.hist || [], trail: a.trail || [], pending: !!pending || !!gs?.waiting,
        // (asked with path=: its way before the trail, from its trace, as the trail's places; a page from before ignores it)
        ...(before ? { before } : {}),
        // (with a checked route: whether it comes from a flight the relay saw whole, and where from (routeSrc: "seen",
        // "learnt" from adsb.lol's history, which the card then credits, or "sd" standing data); without: where the
        // relay saw it take off or stand (est. when not the take-off itself), and the destination (and start) guessed,
        // only when sure enough, with the share p of the guess's weight; a page from before ignores these)
        routeSeen: rt?.src === "seen", routeSrc: rt ? rt.src || "sd" : null, seenFrom: gs?.seen ? { ...pl(gs.seen.ap), t: gs.seen.t, est: gs.seen.est } : null,
        guess: gs?.to || gs?.from ? { to: gs.to ? pl(gs.to) : null, p: gs.to ? gs.p : null, from: gs.from ? pl(gs.from) : null, pf: gs.from ? gs.pf : null } : null,
        squawk: a.sq && clock() / 1000 - a.pt <= 60 ? a.sq : null,
        // (the METAR of the airport its altimeter goes by below the transition: station, QNH in hPa, observation time
        // (s); kept, never asked for per request (see metarOf); a page from before ignores it)
        metar: metarOf(a, rt?.from || depOf(a)?.ap || null, rt?.to || gs?.to || null, want === "2"),
        // (the autopilot's settings, while the reading is at most a minute old: the cockpit's instruments)
        nav: a.nav && clock() / 1000 - a.pt <= 60 ? a.nav : null,
        owner: ownerInfo(a.hex) ? { code: ownerInfo(a.hex).owner, name: airlines?.get(ownerInfo(a.hex).owner)?.name || null,
          was: ownerInfo(a.hex).was ? airlines?.get(ownerInfo(a.hex).was)?.name || ownerInfo(a.hex).was : null } : null }, pending || gs?.waiting ? 1 : 10);
    }
    if (path === "/find") {
      const c = (url.searchParams.get("c") || "").split(",").map(Number);
      const q = url.searchParams.get("q") || "", cc = c.length === 2 && c.every(Number.isFinite) ? c : null;
      let r = find(q, cc);
      if (r.out && await lookup(r, ip)) r = find(q, cc);
      return reply(req, r, 2);
    }
    if (path === "/trace") {
      const hex = (url.searchParams.get("hex") || "").toLowerCase();
      if (!/^[0-9a-f]{6}$/.test(hex)) return reply(req, { error: "hex=" }, 60, 400);
      // (paths=1: the day's map as well, from the same fetch; without it the answer as before)
      // (a track kept from the last ten minutes costs nothing; a new one counts against the address's share)
      const had = traces.get(hex);
      if (!(had && clock() - had.at < 600000) && !spend(ip, "trace", 40)) return reply(req, { hex, legs: null, unavailable: "budget" }, 0);
      const res = await traceOf(hex);
      if (url.searchParams.get("paths") === "1" || !res) return reply(req, res, 60);
      const { day: _d, last: _l, r: _r, t: _t, desc: _x, ...old } = res;
      return reply(req, old, 60);
    }
    if (path === "/health") {
      const now = clock(), wanted = [...wantedAt].filter(([id, t]) => now - t < 60000 && !id.startsWith("g")).map(([id]) => id);
      // the grid: how many circles a view wants now, and how long since each of those was read (s; null never)
      const cells = cellsOn.filter((g) => now - (wantedAt.get(g.id) ?? -1e15) < 60000);
      const ages = cells.map((g) => (readAt.has(g.id) ? Math.round((now - readAt.get(g.id)) / 1000) : null));
      const { lastError: _le, ...safeStats } = stats;
      return reply(req, { ok: true, aircraft: store.size, wanted, always: [...O.always], primaryDown: now < primaryDownUntil,
        grid: { circles: cellsOn.length, wanted: cells.length, ages, global: globalOn(now) },
        metars: { on: metarOn, wanted: metarWanted.size, kept: metars.size },
        // (the routes learnt from adsb.lol's history: the table's days and callsigns, and the builder's last run)
        learntRoutes: { ...(learntInfo || { days: 0, callsigns: 0 }), run: learntStatus ? { ok: !!learntStatus.ok, at: learntStatus.at ?? null, failed: !!learntStatus.error } : null },
        ...safeStats, lastError: stats.lastError ? true : null }, 1);
    }
    return reply(req, { error: "not here" }, 60, 404);
  }
  return { handle, close() { stopped = true; clearInterval(loop); clearInterval(globalLoop); clearInterval(resolveLoop); clearInterval(metarLoop); clearInterval(learntLoop); clearInterval(pruneLoop); }, _perIp: perIp, _spent: spent, _prune: prune, _store: store, _farShown: farShown, _boards: boards, _tick: tick, _track: track,
    _readAt: readAt, _wantedAt: wantedAt, _traffic: traffic, _globalTick: globalTick, _expire: expire, _learn: learn, _learnt: learnt, _usualOf: usualOf,
    _flushState: flushState, _stateReady: stateReady, _routeCache: routeCache, _merge: merge, _route: route, _guess: guess, _deps: deps, _depOf: depOf, _flownOf: flownOf, _learntOf: learntOf, _loadLearnt: loadLearnt, _saveCallsigns: saveCallsigns,
    _metarTick: metarTick, _metars: metars, _metarWanted: metarWanted };
}

if (import.meta.main) {
  const relay = createRelay();
  const port = Number(env("AIR_PORT", "8790")), hostname = env("AIR_HOST", "127.0.0.1");
  Deno.serve({
    port, hostname,
    onListen: () => console.error(`air relay on http://${hostname}:${port}`),
    onError: (e) => { console.error("air relay error:", e?.message || "internal"); return new Response("internal error", { status: 500, headers: { "X-Content-Type-Options": "nosniff" } }); },
  }, (req, info) => relay.handle(req, info));
  const stop = () => { relay.close(); Deno.exit(0); };
  for (const sig of ["SIGTERM", "SIGINT"]) try { Deno.addSignalListener(sig, stop); } catch {}
}
