// Aircraft over the map, where the ADS-B receivers saw them a moment ago (relay/air.mjs, one URL: docs/aircraft.md).
// A reading every few seconds; in between each aircraft flies on along its track (dead reckoning): on round the turn
// it is in, faster or slower as it was getting, and a new reading is blended in over three seconds, never backwards.
// Near an airport an aircraft on a runway's line is put onto the runway (site/runways.mjs, from OpenStreetMap): down
// the 3 degree glide path, the flare, the touchdown, the roll-out down to taxiing speed; the take-off roll, rotation,
// lift-off and the climb out on the runway's heading. Drawn straight onto the map's WebGL canvas:
// - a model per type (site/aircraft-shapes.mjs: from each type's published dimensions, A320 and 737 families, E-jets,
//   CRJ, turboprops with turning propellers, wide bodies, the A380 and 747, business jets, small single and twin
//   propeller planes, helicopters with their rotor) in its airline's livery, with cabin and cockpit windows and
//   doors, at its height above the ground, the gear down near the ground, its shadow and, in 3D, a line down to it
// - from mid zoom its callsign as a badge, in the airline's colour
// Far out a model keeps a least size on screen, so a jet stays a jet and not a dot.

const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600, EARTH = 40075016.686, G = 9.81;
// the globe as MapLibre draws it: the unit sphere (y to the north pole, z to 0 degrees east on the equator, x to 90
// degrees east), one unit the earth's radius RU; up: the height over the ground in those units
const RU = EARTH / (2 * Math.PI);
const sphere = (lon, lat, up) => { const a = lon * R, b = lat * R, k = (1 + up) * Math.cos(b); return [Math.sin(a) * k, Math.sin(b) * (1 + up), Math.cos(a) * k]; };
const ST = 24;   // floats per drawn instance (see INST)
// how many pixels long a model is at least, by its class from the relay (on the world map further out than zoom 6
// less, down to 60 % at 2: the whole globe is then only a few hundred pixels wide)
const MIN_PX = { S: 20, H: 22, R: 28, N: 32, W: 40 };
const farScale = (z) => Math.min(1, Math.max(0.6, 0.6 + (z - 2) * 0.1));
// the one aircraft in focus (its card open, followed or flown along with) far out at one steady size, 31 px from zoom 9
// out whatever its class (it no longer grows as one zooms out: a tick too big), so it stays readable among the cities'
// pins; from zoom 12 in its class's own least size again (blended in between, from `top`), so close up and from the
// cockpit nothing changes
const FOCUS_PX = 31;
const focusPx = (z, base, top = 12) => base + (FOCUS_PX - base) * Math.min(1, Math.max(0, (top - z) / 3));
// (its ring's radius by that length; the other aircraft within it and a little more are not drawn, see CALM)
const ringOf = (len) => Math.round(len * 0.72);
// with one in focus and zoomed out below 9, a calm view round it: the other aircraft thinned to one per 96 px square
// of the screen and drawn at 55 %, none inside its ring. The overview without one in focus stays as it was
const CALM_Z = 9, CALM_PX = 96, CALM_A = 0.55, CALM_RING = 8;
// further out than zoom 11 (to where the world's city tags reach) that aircraft is drawn as a page element over the
// map instead of in it: its outline from above with a soft ring in its airline's colour and its callsign, above the
// cities' pins and the place names, which otherwise covered it. Blended over half a zoom step. Flying along, where
// zoom 8 to 11 is still an ordinary view, only further out than 8, the view of the whole route (and its size grows
// from 8 out instead of from 12)
const MARK_Z = 11, MARK_RIDE_Z = 8, MARK_FADE = 0.5;
// the airlines' colours (by the callsign's first three letters), their livery's own: the tail, the badge over the map
// and the head of the aircraft's card. The text on them is white or ink, whichever reads (inkOn)
const AIRLINE = {
  AUA: "#C8102E", DLH: "#05164D", GEC: "#05164D", RYR: "#073590", RUK: "#073590", MAY: "#073590", LDM: "#D81E05", EZY: "#FF6600", EJU: "#FF6600", EZS: "#FF6600",
  EIN: "#006E4A", SHT: "#1B3A70", WZZ: "#C6007E", WMT: "#C6007E", WUK: "#C6007E", BAW: "#075AAA", AFR: "#002157", KLM: "#00A1DE", SWR: "#E2001A", EDW: "#E2001A", AEE: "#0B3E7B",
  TAP: "#C8102E", IBE: "#D7192D", VLG: "#FFCC00", SAS: "#000F4D", FIN: "#0B1560", LOT: "#1A3B73", CSA: "#B0001A", TRA: "#00D66C", TVF: "#00D66C",
  TVS: "#0071A4", THY: "#C70A0C", UAE: "#D71921", QTR: "#5C0632", ETD: "#BD8B13", EVA: "#00704A", ELY: "#003F87", CFG: "#FFCC00", SXS: "#FBB900",
  BTI: "#4F6B08", ROT: "#002B7F", ASL: "#1E3C78", CTN: "#00337F", ITY: "#0A3279", EWG: "#A6005B", OCN: "#13294B", BEL: "#B5121B", NOZ: "#D81939", NAX: "#D81939",
  ENT: "#B5121B", DAL: "#003268", UAL: "#002244", AAL: "#36495A", AIC: "#B5121B", CCA: "#B5121B", SIA: "#0A2E6E",
  ICE: "#003A70", AEA: "#0B2C5F", VOE: "#B00045", AHY: "#3A3A3A", MSR: "#002F6C", RJA: "#7A1F2B", KAL: "#1E5AA8", JAL: "#B5121B", ANA: "#13448F",
  SVA: "#00573F", GWI: "#A6005B", HOP: "#002157", CLH: "#05164D", DLA: "#05164D", WIF: "#9E1B32", NSZ: "#D81939", SBI: "#4F6B08", PGT: "#FDC400",
  ABY: "#B5121B", LGL: "#B5121B", KZR: "#4A2A6A", UZB: "#0068A8", FDB: "#0A4D8C", OAW: "#00337F", TOM: "#0076B6", EXS: "#B5121B", BBD: "#3A3A3A",
  // cargo: FedEx, DHL (its airlines: DHL Air UK, European Air Transport Leipzig, Aero Express, DHL Aviation), UPS
  FDX: "#4D148C", DHK: "#FFCC00", BCS: "#FFCC00", DAE: "#FFCC00", DHX: "#FFCC00", DHL: "#FFCC00", UPS: "#644117",
};
const NONE = "#556479";
// an airline's colour by a callsign (an airline's: three letters and a number), else the slate of no airline
export const airlineColour = (cs) => AIRLINE[/^[A-Z]{3}\d/.test(cs || "") ? cs.slice(0, 3) : ""] || NONE;
// the text on a colour: white where it reads at WCAG AA (4.5:1), else ink
export function inkOn(hex) {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const n = parseInt(hex.slice(1), 16), L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (L + 0.05) >= 4.5 ? "#FFFFFF" : "#0A121E";
}

/* ---------- the models: their types, shapes and liveries are in site/aircraft-shapes.mjs (loaded with this file's
   version: the .mjs files are cached for a year). SPEC per model id its numbers (kind, cls, L, S, sw, lof, fixed ...),
   modelOf an ICAO type code's model ---------- */
// (and their exterior lights, site/aircraft-lights.mjs, fetched alongside)
const [SHAPES, LIGHTS] = await Promise.all(["./aircraft-shapes.mjs", "./aircraft-lights.mjs"].map((f) => import(new URL(f + new URL(import.meta.url).search, import.meta.url).href)));
export const { SPEC, modelOf, freighterOf } = SHAPES;
// the models of site/aircraft-shapes.mjs, and on top: each model's shadow, its outline from above as flat triangles
// (from its `plans`; the normal's z the strength there), and the strip a route is drawn with (material 10)
export function geometry() {
  const g = SHAPES.geometry(), S = g.stride, verts = [], ix = [], meshes = [];
  let n = g.v.length / S;
  const vert = (x, y, k, m) => { const a = new Float32Array(S); a[0] = x; a[1] = y; a[5] = k; a[6] = m; verts.push(a); return n++; };
  const shadowOf = {}, sh0 = g.meshes.length;
  let at = g.ix.length;
  for (const [id, pieces] of Object.entries(g.plans || {})) {
    const first = at;
    for (const { pts, k } of pieces) {
      const i = pts.map(([x, y]) => vert(x, y, k, 5));
      for (let j = 1; j + 1 < i.length; j++) { ix.push(i[0], i[j], i[j + 1]); at += 3; }
    }
    shadowOf[id] = sh0 + meshes.length;
    meshes.push({ first, count: at - first });
  }
  // (a model without a plan of its own: the plain one's, or the A320's)
  for (const id of Object.keys(SPEC)) shadowOf[id] ??= shadowOf.a320 ?? sh0;
  const sh1 = sh0 + meshes.length, first = at;
  { const a = vert(0, -0.5, 1, 10), b = vert(1, -0.5, 1, 10), c = vert(1, 0.5, 1, 10), d = vert(0, 0.5, 1, 10); ix.push(a, b, c, a, c, d); at += 6; }
  meshes.push({ first, count: at - first });
  const v = new Float32Array(g.v.length + verts.length * S); v.set(g.v); verts.forEach((a, i) => v.set(a, g.v.length + i * S));
  const ii = new Uint32Array(g.ix.length + ix.length); ii.set(g.ix); ii.set(ix, g.ix.length);
  return { ...g, v, ix: ii, meshes: [...g.meshes, ...meshes], spins: [...g.spins, ...meshes.map(() => false)], shadowOf, sh0, sh1, route: sh1 };
}
const { liveryOf, aftSteer, PAINT_GLSL, GEAR_GLSL, SURF_GLSL } = SHAPES;

/* ---------- the motion (exported for scripts/test_air_motion.mjs: no DOM in here) ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => ((((a % 360) + 540) % 360) - 180);
const TAXI = 8;                         // m/s: rolled out, taxiing
// the gear (metres over the field, see attitude): lowered on the way down below 2,000 ft, at the latest descending
// through 1,000 ft, kept down below 2,500 ft, raised with a positive climb over 50 ft
const GEAR_DOWN = 2000 * FT, GEAR_LATEST = 1000 * FT, GEAR_KEEP = 760, GEAR_UP = 50 * FT;
const GS = Math.tan(3 * R), TCH = 15, TD = 400;   // the glide path: 3 degrees, over the threshold at 15 m, down 400 m on
// the height of a landing aircraft s metres past the threshold (before it: negative): the glide path, then the flare
// (a smooth curve from the path to the ground, level at touchdown), then on the ground
export function glide(s) {
  if (s <= 0) return TCH - s * GS;
  if (s >= TD) return 0;
  const u = s / TD;
  return (2 * u ** 3 - 3 * u * u + 1) * TCH + (u ** 3 - 2 * u * u + u) * (-TD * GS);
}
// the height of a departing aircraft d metres past its lift-off: the rotation's curve, then a steady climb
function climb(d, small) {
  const g = small ? 0.09 : 0.11, Dr = small ? 150 : 250;
  if (d <= 0) return 0;
  return d < Dr ? (g * d * d) / (2 * Dr) : g * (d - Dr / 2);
}
// the runways, ready for use: per airport flat metres around its middle, per runway both directions (from the end
// it starts at: unit vectors along and to the left, length, width, heading)
// aircraft on the ground along the taxiway network (site/ground.mjs, loaded with the runways; the checks set it)
let GROUND = null;
// (the aircraft flown along with: never started afresh, never faded out for an answer without it)
let RIDE = null;
export function useGround(g) { GROUND = g; }
// (the layer sets it, see ride(); the checks too)
export function useRide(hex) { RIDE = hex || null; }

// (one airport: the records of site/runways.mjs and of the world's, site/data/runways; flags (the runway's ninth value,
// world's only): 1 unpaved (not drawn as paving, no lights), 2 without lights)
function prepareAirport(a) {
  const kx = 111320 * Math.cos(a.lat * R), ky = 111320, dirs = [];
  const ap = { icao: a.icao, lat: a.lat, lon: a.lon, kx, ky, m: a.m ?? null, dirs };
  for (const [la1, lo1, la2, lo2, w, ref, e1 = 0, e2 = 0, f = 0] of a.rw) {
    const A = [(lo1 - a.lon) * kx, (la1 - a.lat) * ky], B = [(lo2 - a.lon) * kx, (la2 - a.lat) * ky], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    // (pre: paving before the threshold it starts at, post: beyond the far end)
    for (const [P, Q, pre, post] of [[A, B, e1, e2], [B, A, e2, e1]]) {
      const ux = (Q[0] - P[0]) / L, uy = (Q[1] - P[1]) / L;
      dirs.push({ ap, ref, ax: P[0], ay: P[1], ux, uy, vx: -uy, vy: ux, L, w, pre, post, hd: (Math.atan2(ux, uy) / R + 360) % 360, paved: !(f & 1), lit: !(f & 3) });
    }
  }
  return ap;
}
export function prepareRunways(list) {
  const apts = [];
  addRunways(apts, list);
  return apts;
}
// more airports into a prepared list (the world's, as their squares load): each prepared once and kept, so a runway
// that holds an aircraft stays the same object; an airport already in it is left as it is (the 46 from
// OpenStreetMap come first and are more precise). Also into the list's index by whole degrees (apts.grid), which the
// readings look airports up in. Returns the airports added
export function addRunways(apts, list) {
  const have = (apts.have ||= new Set()), grid = (apts.grid ||= new Map()), out = [];
  for (const a of list || []) {
    if (have.has(a.icao) || !Number.isFinite(a.lat) || !Number.isFinite(a.lon)) continue;
    const ap = prepareAirport(a);
    have.add(a.icao); apts.push(ap); out.push(ap);
    const k = `${Math.floor(a.lat)},${Math.floor(a.lon)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(ap);
  }
  return out;
}
// the airports of a prepared list within dLat and dLon degrees of a place (by the index: thousands of airports, only
// a few looked at; a list without one, a plain array, gone through whole)
function around(apts, lat, lon, dLat, dLon) {
  const grid = apts?.grid;
  if (!grid) return (apts || []).filter((ap) => Math.abs(ap.lat - lat) < dLat && Math.abs(ap.lon - lon) < dLon);
  const out = [];
  for (let i = Math.floor(lat - dLat); i <= Math.floor(lat + dLat); i++) {
    for (let j = Math.floor(lon - dLon); j <= Math.floor(lon + dLon); j++) {
      const c = grid.get(`${i},${((((j + 180) % 360) + 360) % 360) - 180}`);
      if (c) for (const ap of c) if (Math.abs(ap.lat - lat) < dLat && Math.abs(ap.lon - lon) < dLon) out.push(ap);
    }
  }
  return out;
}
// the height of the ground under a reading (m; the map is flat): the field of the runway whose approach or roll
// holds the aircraft, else the nearest airport's within 40 km (the relay's rule, over every airport the page knows:
// the relay knows only its 46 and sends 0, sea level, elsewhere), its whole height from 25 km in and less and less
// out to 40 km (no step there: a step of the field's height, blended in as a reading's height difference, was drawn
// as a climb or dive at up to 15 m/s), else
// what the relay sent
export function groundAt(p, apts, lat, lon, relay) {
  const w = p.rw?.target ? p.rw.r.ap : null;
  if (w?.m != null && Math.abs(w.lat - lat) < 0.2 && Math.abs(w.lon - lon) < 0.3) return w.m;
  const kx = 111320 * Math.cos(lat * R), dLon = Math.min(10, 0.37 / Math.max(0.05, Math.cos(lat * R)));
  let best = null, bd = 40000 ** 2;
  for (const ap of around(apts, lat, lon, 0.37, dLon)) {
    if (ap.m == null) continue;
    const d = ((ap.lon - lon) * kx) ** 2 + ((ap.lat - lat) * 111320) ** 2;
    if (d < bd) { bd = d; best = ap; }
  }
  return best ? Math.round(best.m * smooth(40000, 25000, Math.sqrt(bd))) : relay || 0;
}
// an aircraft's ground again once more airports came (the world's square under it, loaded after its readings: zoomed
// in from far out, where none load): its heights in the air moved by the difference at once, the base, the readings
// kept, the place it is drawn at. Blended in with the next readings instead, it was still drawn hundreds of metres
// too high a second later (1,881 m over Denver's field for 226 m, scripts/test_air_world.mjs LATE=60). Returns the
// difference (m)
export function reground(p, apts) {
  const b = p.base;
  if (!b) return 0;
  const g = groundAt(p, apts, b.lat, b.lon, p.gndRelay), d = g - (p.gnd || 0);
  if (Math.abs(d) < 1) return 0;
  p.gnd = g;
  if (!b.air) return 0;
  const down = (o) => { if (o && Number.isFinite(o.h)) o.h = Math.max(0, o.h - d); };
  for (const x of p.bh || []) if (x.air) down(x);
  if (!(p.bh || []).includes(b)) down(b);
  down(p.old); down(p.free); down(p.pose);
  return d;
}

// a new aircraft's state
export function newPlane(hex) {
  return { hex, base: null, err: { at: -1e9, hDur: 3 }, old: null, free: null, pose: null, hdg: 0, pitch: 0, roll: 0, gear: 1,
    vz: 0, vh: 0, om: 0, aoaW: 0, fade: 0, miss: 0, slot: -1, rw: null, fol: null, near: null, spec: SPEC.a320, model: "a320" };
}

// where a reading puts an aircraft at a time T (seconds, the relay's clock): on along its track at most 25 s, round
// the turn it was in (for at most 10 s, at most 60 degrees), faster or slower as it was getting (15 s at most); a
// roll-out slows to taxiing speed, a take-off roll gathers speed. Returns place, height, heading and speed
export function predict(b, T, mode = null) {
  // (25 s on at most, coming to that limit gently: no stop from one frame to the next. On a runway's approach
  // ("app") on for two and a half minutes, still coming down: low on final the readings thin out, and an aircraft
  // there must fly on to the runway, not stand in the air until the next one)
  // (on the ground, not on a runway's roll: on at its speed for 4 s, while the next reading is due, then easing to a
  // stop within 4 s more. Ground readings are sparse and aircraft there stop often: run on along a stale heading, one
  // ended up on the grass beside a taxiway at FRA. Easing from the start (5 s at most), an aircraft read every 4 s was
  // drawn slowing to a crawl before every reading and dashing after it, up to 52 m/s taxiing at KDEN)
  const ground = !b.air && mode !== "out" && mode !== "to";
  const raw = Math.max(0, T - b.t0), dt = ground ? (raw < 4 ? raw : 4 + 4 * (1 - Math.exp(-(raw - 4) / 4))) : mode === "app" ? Math.min(raw, 150) : raw < 18 ? raw : 18 + 7 * (1 - Math.exp(-(raw - 18) / 7));
  let acc = b.acc;
  if (mode === "out" && b.gs > TAXI) acc = Math.min(acc, b.air ? -1.2 : -1.5);
  if (!b.air && mode === "to") acc = Math.max(acc, 1.8);
  const lo = acc < 0 ? (b.air && mode !== "out" ? b.gs * 0.85 : Math.min(b.gs, TAXI)) : b.gs, hi = acc > 0 ? (b.air ? b.gs * 1.15 : Math.max(b.gs, 90)) : b.gs;
  const tt = b.om ? Math.min(dt, b.air ? 10 : 3, 60 / Math.abs(b.om)) : 0;
  const h = b.air ? Math.max(0, b.h + b.vr * (mode === "app" ? dt : Math.min(dt, 15))) : 0;
  const speed = (t) => clamp(b.gs + acc * Math.min(t, 15), lo, hi);
  let e = 0, n = 0;
  if (!b.om && !acc) { const d = b.gs * dt; e = d * Math.sin(b.trk * R); n = d * Math.cos(b.trk * R); }
  else {
    // (in eight steps, each at its middle's speed and heading: smooth in T, and close enough over 25 s)
    const N = 8, ds = dt / N;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) * ds, v = speed(t), hd = (b.trk + b.om * Math.min(t, tt)) * R;
      e += v * Math.sin(hd) * ds; n += v * Math.cos(hd) * ds;
    }
  }
  const lat = b.lat + n / 111320, lon = b.lon + e / (111320 * Math.cos(b.lat * R));
  return { lat, lon, h, hdg: b.trk + b.om * tt, v: speed(dt) };
}

// a reading for an aircraft: its new base, the turn rate and the change of speed from the reading before, the error
// to where it is drawn (fading out, see advance), and whether it is on a runway's line
// (Tans: the answer's time, its rows' ages count back from it; T: now, both on the relay's clock)
// Near an airport an aircraft is drawn a little behind real time (p.dly seconds), so that what it does next is
// already known from readings that came: on the approach it falls behind gradually (drawn 8 % slower, up to 20 s by
// touchdown), and the touchdown, roll-out and exit are played from readings already there (on the ground
// site/ground.mjs keeps the delay and runs it down while taxiing); after take-off the delay the ground playback had is
// kept through lift-off and worked off in the climb (drawn 6 % faster). In cruise none. A reading that comes while
// the aircraft is drawn behind waits in p.q until the drawn time reaches it; the last two minutes of readings stay in
// p.rx, to be played again when a delay is taken on at take-off
export function ingest(p, row, Tans, T, nowMs, apts = []) {
  p.apts = apts;
  const t0 = Tans - (row[10] || 0), lr = p.rx?.[p.rx.length - 1];
  // (a row the relay carried on (its reading over 15 s old, the place moved on or kept): for the aircraft flown along
  // with, landing or on the ground, no reading at all. Its guess flew it on at the touchdown's speed and height for
  // half a minute, or held it where the transponder fell silent; the landing is played on here instead, see rideCoast)
  const carried = (row[14] ?? 0) > 15;
  if (carried && p.hex === RIDE && landingish(p)) return false;
  // (a real reading: the drawn time reaching it is the end of what is known, see rideState)
  // (a new one ends the landing played on along the runway without a network; the same one sent again does not)
  if (!carried) { if (p.coastRw && t0 > (p.lastReal ?? -Infinity) + 0.05) p.coastRw = null; p.lastReal = Math.max(p.lastReal ?? -Infinity, t0); }
  if (lr && Math.abs(lr.t0 - t0) < 0.05 && lr.row[4] === row[4] && lr.row[5] === row[5]) return false;
  (p.rx ||= []).push({ row, Tans, t0 });
  while (p.rx.length > 1 && p.rx[0].t0 < t0 - 120) p.rx.shift();
  if ((p.dly || 0) > 0.05 || p.q?.length) { (p.q ||= []).push({ row, Tans, t0 }); return true; }
  return apply(p, row, Tans, T, nowMs, apts);
}
// how far behind real time an aircraft is drawn (see ingest): towards 20 s on an approach held by a runway, back to
// none otherwise, 8 % of the time going up and 6 % going down; on the ground the network keeps its own
// On the ground without the airport's network (the world's airports) a little behind too: the time its readings come
// apart and a second more (4 to 12 s), so that the next reading is known and the way is drawn between the two (see
// between) rather than guessed on from the last; built up at 0.4 s a second (drawn at 0.6 of real time)
function delayStep(p, T, dt) {
  if (p.gr?.active) return;
  const w = p.rw, app = p.base?.air && w?.target && w.mode === "app" && w.K > 0.2 && (p.pose?.h ?? 1e9) < 1200;
  const gnd = groundPlay(p) && !(p.base.mode === "to" && p.base.gs > 25), gd = clamp(1.4 * (p.ggap ?? 5) + 1, 4, 12);
  const want = app ? 20 : gnd ? gd : 0, d = p.dly || 0;
  p.dly = d < want ? Math.min(want, d + (gnd ? 0.4 : 0.08) * dt) : Math.max(want, d - 0.06 * dt);
  if (p.dly < 0.05 && !app && !gnd) p.dly = 0;
}
// (who is played so: read and drawn on the ground at an airport, not on the network, no helicopter)
// (an airport with the taxiway network leaves its aircraft to the network and the runway logic as before)
const netAt = (p) => !!(p.near && GROUND?.graphOf?.(p.near.icao));
const groundPlay = (p) => !!p.base && !p.base.air && !p.gr?.active && !!p.near && p.spec?.kind !== "heli" && (p.pose?.h ?? 0) < 0.1 && !(p.rw?.target && p.rw.mode === "app") && !netAt(p);
// the way on the ground between the reading drawn from (b) and the next one (e, waiting in p.q): a curve through both,
// leaving and reaching each along its heading at its speed (no longer than 1.2 times the way between, never against
// it), at the drawn time T. Returns place, heading and speed as predict does, or null without such a next reading
function between(p, b, T) {
  const e = (p.q || []).find((x) => (x.row[14] ?? 0) <= 15);
  if (!e || e.row[6] != null || b.air) return null;
  // (from the real reading's time: a row the relay carried on is the same place at a later time)
  const r = e.row, t0 = Math.min(b.t0, b.rt ?? b.t0), h = e.t0 - t0;
  if (!(h > 0.5 && h < 15) || T < t0) return null;
  const u = clamp((T - t0) / h, 0, 1), kx = 111320 * Math.cos(b.lat * R), ky = 111320;
  const dx = (r[5] - b.lon) * kx, dy = (r[4] - b.lat) * ky, D = Math.hypot(dx, dy);
  const tan = (gs, trk) => {
    let tx = Math.sin(trk * R) * gs * h, ty = Math.cos(trk * R) * gs * h;
    const m = Math.hypot(tx, ty), lim = 1.2 * D;
    if (m > lim && m > 0) { tx *= lim / m; ty *= lim / m; }
    return tx * dx + ty * dy < 0 ? [0, 0] : [tx, ty];
  };
  const [ax, ay] = tan(b.gs, b.trk), [cx, cy] = tan((r[7] || 0) * KT, r[8] ?? b.trk), u2 = u * u, u3 = u2 * u;
  const x = (u3 - 2 * u2 + u) * ax + (3 * u2 - 2 * u3) * dx + (u3 - u2) * cx, y = (u3 - 2 * u2 + u) * ay + (3 * u2 - 2 * u3) * dy + (u3 - u2) * cy;
  const vx = ((3 * u2 - 4 * u + 1) * ax + (6 * u - 6 * u2) * dx + (3 * u2 - 2 * u) * cx) / h, vy = ((3 * u2 - 4 * u + 1) * ay + (6 * u - 6 * u2) * dy + (3 * u2 - 2 * u) * cy) / h;
  // (the heading: the way it goes where it goes at speed, else the readings' own, from one to the next: near standing
  // the curve's direction is no heading)
  const v = Math.hypot(vx, vy), t1 = r[8] ?? b.trk, hr = b.trk + wrap(t1 - b.trk) * u;
  return { lat: b.lat + y / ky, lon: b.lon + x / kx, h: 0, hdg: v > 2 ? (Math.atan2(vx, vy) / R + 360) % 360 : (hr + 360) % 360, v };
}
// a delay taken on (at take-off, from the ground playback): the readings after the drawn time waiting again, the
// reading before it the one drawn from
function holdBack(p, T, d) {
  p.dly = (p.dly || 0) + d;
  const Td = T - p.dly, rx = p.rx || [];
  p.q = rx.filter((e) => e.t0 > Td + 0.05);
  const bh = (p.bh || []).filter((x) => x.t0 <= Td + 0.05);
  if (bh.length) p.base = bh[bh.length - 1];
  // (the ground readings played again are not the network's any more: it handed the aircraft over)
  if (p.gr) p.gr.noUntil = T;
  if (p.free) p.free.T = Td;
  if (p.old) p.old.T = Td;
}
function apply(p, row, Tans, T, nowMs, apts = []) {
  const [hex, cs, t, r, lat, lon, alt, gs, trk, vr, age, cls, st, ground, real] = row;
  const t0 = Tans - (age || 0), was = p.base;
  // (how old the real reading behind this row is: the relay moves an aircraft on along its way when its reading is
  // older than 15 s, the world's grid comes round every few minutes; an older relay sends no such column)
  const prevReal = p.real ?? 0;
  p.real = real ?? age ?? 0;
  // (the same reading again: compared with what came, not with the base the noise filter below made of it)
  if (was && Math.abs(was.t0 - t0) < 0.05 && was.rlat === lat && was.rlon === lon) return false;
  if (was && t0 < was.t0 - 0.05) return false;   // (older than the one it has: from a lagging source, left out)
  // (the ground under it: the relay's, or the field the page knows nearby, see groundAt)
  const gnd = groundAt(p, apts, lat, lon, ground);
  // (around lift-off transponders often still say "on the ground" for a reading or two after the first in the air, and
  // the aircraft was put back on the runway, rolled and rose again: a ground reading at flying speed right after air
  // ones, while the height carried on from those is still well above the ground, is taken as in the air, its height and
  // climb carried on. A real landing is slower or comes down to the ground on its own)
  let air = alt != null, held = null;
  if (!air && was?.air && (gs || 0) > 70 && t0 - was.t0 < 20) { const q = predict(was, t0); if (q.h > 8) held = q; }
  if (held) air = true;
  // (and the other way round: "in the air" from the ground at taxi or early roll speed, at the field's height, as some
  // transponders say once the take-off roll begins: still on the ground; a jet or airliner turboprop does not fly at
  // 78 kt. Only after a ground reading: one first seen low and slow is left as read)
  const big = p.spec?.kind === "jet" || (p.spec?.kind === "prop" && p.spec?.cls !== "S");
  if (air && was && !was.air && big && (gs || 0) * KT < 40 && alt * FT - gnd < 30) air = false;
  const b = { lat, lon, h: held ? held.h : air ? Math.max(0, alt * FT - gnd) : 0, gs: (gs || 0) * KT, trk: trk ?? was?.trk ?? p.hdg ?? 0,
    vr: held ? was.vr : air ? ((vr || 0) * FT) / 60 : 0, t0, air, om: 0, acc: 0, rlat: lat, rlon: lon, rtrk: trk ?? null, rt: t0 - Math.max(0, (real ?? 0) - (age || 0)) };
  // (on the ground: where it went since the last reading tells its course better than a track that may be stale)
  // (and standing, or barely moving, its heading stays as it was: a stale track or the scatter of positions is no turn;
  // but one the aircraft sends that turns from the one before is its heading turning (on the ground the relay sends the
  // heading it sends, which turns with it while a track stays frozen): lining up slowly onto a runway at KDEN the
  // readings turned 107, 129, 141 degrees at 1.4 to 0.7 m/s, and the drawn nose stayed at 90 until it rolled)
  if (!air && was && !was.air) {
    const de = (lon - was.lon) * 111320 * Math.cos(lat * R), dn = (lat - was.lat) * 111320;
    if (b.gs > 3 && Math.hypot(de, dn) > 20 && t0 - was.t0 > 0.8) { const c = (Math.atan2(de, dn) / R + 360) % 360; if (Math.abs(wrap(c - b.trk)) > 25) b.trk = c; }
    if (b.gs < 2 && !(trk != null && was.rtrk != null && Math.abs(wrap(trk - was.rtrk)) > 2)) b.trk = was.trk;
  }
  if (p.cls !== cls || p.t !== t || (cs && cs !== p.modelCs)) { p.cls = cls; p.t = t; p.modelCs = cs || p.modelCs; p.model = freighterOf(modelOf(t, cls), p.modelCs); p.spec = SPEC[p.model]; }
  if (was) {
    const dt = t0 - was.t0;
    if (dt > 0.8 && dt < 30) {
      // (turn rate and change of speed between two readings, a little smoothed; the noise of a reading is no turn)
      const heli = p.spec.kind === "heli", lim = air ? (heli ? 8 : 4) : 8;
      let om = trk != null && b.gs > (air ? 20 : 3) && was.gs > (air ? 20 : 3) ? clamp(wrap(b.trk - was.trk) / dt, -lim, lim) : 0;
      if (Math.abs(om) < 0.25) om = 0;
      b.om = om && Math.sign(om) === Math.sign(was.om) ? 0.7 * om + 0.3 * was.om : om;
      let acc = clamp((b.gs - was.gs) / dt, air ? -1.5 : -3.5, air ? 1.5 : 3.5);
      if (Math.abs(acc) < 0.15) acc = 0;
      b.acc = 0.7 * acc + 0.3 * was.acc;
    } else if (dt > -0.05) { b.om = was.om; b.acc = was.acc; }
    // (a reading close to where the one before says it should be is noise as much as news: a third of the difference
    // taken, more the larger it is; ADS-B positions scatter by 10 to 20 m along the way, heights step by 25 ft)
    if (dt > 0.8 && dt < 10 && b.air === was.air) {
      const q = predict(was, t0), de = (b.lon - q.lon) * 111320 * Math.cos(b.lat * R), dn = (b.lat - q.lat) * 111320, d = Math.hypot(de, dn);
      // (how far its readings usually land from the prediction: ADS-B 10 to 20 m, positions from multilateration (many
      // military aircraft, such as the C-17) 100 to 300 m. The noisier, the wider the band taken as noise: else every
      // reading pulled it back and forth along its way)
      p.noise = p.noise == null ? Math.min(d, 150) : p.noise * 0.8 + Math.min(d, 600) * 0.2;
      const lim = Math.max(70, p.noise * 3);
      if (d < lim) { const k = Math.min(1, 0.3 + d / (lim * 1.43)); b.lat = q.lat + (b.lat - q.lat) * k; b.lon = q.lon + (b.lon - q.lon) * k; }
      if (b.air && Math.abs(b.h - q.h) < 30) b.h = q.h + (b.h - q.h) * (0.5 + Math.abs(b.h - q.h) / 60);
    }
  }
  near(p, b, apts);
  assoc(p, b, apts, nowMs);
  // (how this reading is carried on: chosen now and kept until the next, so the way never changes under it)
  b.mode = rollMode(p);
  if (p.free && was) {
    // from where it is drawn, the old way on (where the old reading takes it, plus the difference it had when this one
    // came) gives way to the new one over three seconds: no jump and no kink, never back (see advance). A height
    // difference gives way the slower the larger it is (a ground to air switch, a corrected altitude). (Compared at the
    // time it was last drawn: the frame after this one goes on from there without a stop)
    const Ts = p.free.T ?? T, n = predict(b, Ts, b.mode), F = p.free;
    const off = Math.hypot((F.lon - n.lon) * 111320 * Math.cos(n.lat * R), (F.lat - n.lat) * 111320);
    // (where the relay had moved it on for minutes, the new place can be kilometres from where it is drawn: then it is
    // blended in slowly, so slowly that the drawn aircraft never goes back nor stands: the error a smooth step takes
    // away at most 1.5 times its share a second, kept under 60 % of the speed. Else as before: over 3 km taken at once)
    // (also while such a slow blend is still under way: the next reading takes over from where it is drawn, as slowly)
    const slow = p.err.pDur > 3 && nowMs - p.err.at < p.err.pDur * 1000;
    // (on a runway's line the runway follower draws it, not the free prediction this compares: a reading after a gap there
    // (it went on down the approach and landed meanwhile) is blended in as well, never taken at once)
    const onRw = !!p.fol && p.rw?.K > 0.5 && off < 20000;
    // (and in the air while drawn behind real time, after a take-off say: blended however far, never
    // started afresh there (that made it vanish and come back somewhere else, the gear coming down again))
    // (and in the air when flown along with, drawn behind real time, or above 3000 m: blended however far (over 3 km at
    // cruise speed is a 12 s gap), never started afresh: that made it vanish for a moment and appear elsewhere)
    const soft = (b.air && was.air && (Math.max(prevReal, p.real) > 15 || slow) && off < 150000) || onRw ||
      (b.air && off < 150000 && ((p.dly || 0) > 0.05 || p.hex === RIDE || (was.air && b.h > 3000)));
    // (a noisy one's difference given way more slowly, up to 8 s: see p.noise above)
    // (on the ground at least as long as the difference takes at its speed and 4 m/s more: a reading 90 m on after a
    // missed one was taken in 3 s, a taxiing aircraft dashing at 52 m/s)
    let pDur = soft && off > 300 ? clamp((2.5 * off) / Math.max(b.gs, 50), 3, 120) : clamp((p.noise || 0) / 25, 3, 8);
    if (!b.air && !was.air) pDur = Math.max(pDur, clamp(off / (b.gs + 4), 3, 15));
    if (off > 3000 && !soft) { p.old = null; p.free = null; p.rw = null; p.fol = null; }
    else {
      // (the old way: on from where it is drawn, at the speed, climb and turn it is drawn with; a runway's line and
      // profile come on top, see onRunway)
      p.old = { lat: F.lat, lon: F.lon, h: F.h, hdg: F.hdg, ve: F.ve || 0, vn: F.vn || 0, vz: F.vz || 0, om: F.om || 0, T: Ts };
      // (lifting off from a runway: the height from where it is drawn climbing, not from the ground the last reading
      // had it on)
      if (b.air && !was.air && p.pose && (p.rw?.mode === "to" || p.rw?.mode === "climb")) Object.assign(p.old, { h: p.pose.h, vz: p.vz });
      const dh = Math.abs(p.old.h - n.h);
      p.err = { at: nowMs, hDur: Math.max(pDur, clamp(dh / 4, 3, Math.max(10, dh / 12))), pDur };
    }
  }
  // (how far apart its readings on the ground come, for the delay there, see delayStep; first seen on the ground drawn
  // 4 s behind at once)
  if (!b.air && was && !was.air && t0 > was.t0 + 0.5) p.ggap = p.ggap == null ? Math.min(15, t0 - was.t0) : 0.7 * p.ggap + 0.3 * Math.min(15, t0 - was.t0);
  if (!was && !b.air && !(p.dly > 0) && !netAt(p)) p.dly = 4;
  // (on the ground at an airport with its network: where along the taxiways it heads, see site/ground.mjs)
  GROUND?.reading(p, b, nowMs);
  p.base = b;
  (p.bh ||= []).push(b);
  while (p.bh.length > 1 && p.bh[0].t0 < b.t0 - 120) p.bh.shift();
  p.gnd = gnd; p.gndRelay = ground || 0;
  return true;
}

// the nearest airport with runways within 15 km (for the gear), and per runway direction close by whether the aircraft
// is on it or on its line: landing ("app", in the air, on the extended centreline, below the glide path plus a margin,
// not climbing), rolling on it ("out" after a landing, "to" taking off) or climbing out after lift-off ("climb").
// Kept with looser limits once taken (parallel runways do not swap); none: the runway lets go of it (see advance)
function near(p, b, apts) {
  // (the nearest: with the world's airports two can lie that close, LaGuardia and JFK, Linate and its neighbours)
  p.near = null;
  let bd = Infinity;
  for (const ap of around(apts, b.lat, b.lon, 0.14, 0.2)) {
    const d = ((ap.lon - b.lon) * ap.kx) ** 2 + ((ap.lat - b.lat) * ap.ky) ** 2;
    if (d < bd) { bd = d; p.near = ap; }
  }
}
function assoc(p, b, apts, nowMs) {
  const cur = p.rw?.target ? p.rw : null, was = p.base;
  // (going around: in the air and, against the reading before, climbing, higher or faster; on short final that lets
  // go of the runway at once: no touchdown drawn, the climb-out followed as read)
  // (not a flare's blip, a few hundred feet a minute up for one reading, nor the barometric climb ground effect shows
  // in the flare and roll-out (up to 1,500 ft a minute while losing speed fast): a go-around does not slow down; the
  // approach kept through such a reading, see "app" below)
  const up = b.air && was?.air && b.acc > -0.5 && (b.vr > 1.5 || b.h > was.h + 8 || (b.acc > 0.3 && b.vr > -1));
  if (p.spec.kind === "heli") { if (p.rw) p.rw.target = 0; return; }
  let best = null, bs = Infinity, bm = null;
  // (the route the relay worked out, "LOWW-LFPO": at its start an aircraft rolling on a runway at the field's height,
  // not climbing yet, takes off, whatever its transponder says. Some switch to "in the air" as the take-off roll
  // begins, and it was taken for a landing: drawn braking as on a roll-out, the cabin's landing sounds, the strip's
  // "Landing roll". Its end, or no route, leaves the readings to decide as before)
  const [rtFrom, rtTo] = p.rt && p.rt !== "-" ? p.rt.split("-") : [];
  for (const ap of around(apts, b.lat, b.lon, 0.2, 0.3)) {
    const e = (b.lon - ap.lon) * ap.kx, n = (b.lat - ap.lat) * ap.ky;
    for (const r of ap.dirs) {
      // (a roll-out the runway let go of (see letGo), its readings played again: not taken onto that runway again)
      if (p.rwSkip && !b.air && b.t0 <= p.rwSkip.t + 1 && (r === p.rwSkip.r || (r.ap === p.rwSkip.r.ap && r.ref === p.rwSkip.r.ref))) continue;
      const dx = e - r.ax, dy = n - r.ay, s = dx * r.ux + dy * r.uy, x = Math.abs(dx * r.vx + dy * r.vy);
      const same = cur && cur.r === r, k = same ? 1.6 : 1, off = Math.abs(wrap(b.trk - r.hd)), before = Math.max(0, -s), past = Math.max(0, s - r.L);
      let mode = null;
      if (b.air) {
        const wasGround = same && (cur.mode === "to" || cur.mode === "climb");
        if (rtFrom === ap.icao && rtTo !== ap.icao && b.h < 15 && b.vr < 3 && b.gs > 5 && off < 25 * k && x < (r.w / 2 + 20) * k && s > -150 - r.pre && s < r.L + 150 + r.post)
          mode = same && cur.mode === "climb" ? "climb" : "to";
        else if (!wasGround && s > -16000 * k && s < r.L - 200 && off < 22 * k && x < (r.w / 2 + 40 + 0.09 * before) * k &&
          b.h < (TCH + GS * before + 180 + 0.03 * before) * k && (b.vr < 2.5 || (same && b.vr < 3.5 && s < -4000) || (same && !up && before < 2000)) && (b.gs > 25 || p.spec.kind === "single") &&
          !(up && before < 4000) && !(b.acc > 0.5 && s > 0)) mode = "app";
        // (first seen in the air over the runway, or taken for an approach: gaining speed past the threshold is a
        // take-off's climb, not a landing)
        else if ((wasGround || ((!cur || cur.mode === "app") && (b.vr > 2 || b.acc > 0.5) && b.h < 400 && s > 0)) && s < r.L + 6000 && off < (wasGround ? 35 : 15) && b.h < 900 &&
          x < r.w / 2 + 60 + 0.1 * past) mode = "climb";
      } else if (x < (r.w / 2 + 20) * k && s > -150 - r.pre && s < r.L + 150 + r.post) {
        if (b.gs > 14 && off < 25 * k) mode = same && (cur.mode === "to" || cur.mode === "climb") ? "to" : same ? "out" : !(nowMs - (p.landedAt ?? -1e9) < 120000) && (b.acc > 0.3 || (b.gs < 40 && s < r.L * 0.5)) ? "to" : "out";
        else if (same && off < 30 && x < r.w / 2 + 15) mode = cur.mode === "app" ? "out" : cur.mode;
        // (lined up by the network and rolling: kept whatever heading the readings send, often still the taxiway's)
        else if (same && cur.fromGround && cur.mode === "to" && x < r.w / 2 + 15) mode = "to";
        else if (b.gs <= 14 && off < 25 && s < r.L * 0.35 && !(nowMs - (p.landedAt ?? -1e9) < 120000)) mode = "to";   // (lined up, or about to roll)
      }
      if (!mode) continue;
      const score = x - (same ? 60 : 0);
      if (score < bs) { bs = score; best = r; bm = mode; }
    }
  }
  if (cur?.mode === "app" && up && bm !== "app") p.goAround = nowMs;
  if (!best) { if (p.rw) p.rw.target = 0; return; }
  if (p.rw && p.rw.r === best) {
    const w = p.rw;
    if (!w.target && w.K <= 0) Object.assign(w, { K: 0, cap: b.air ? 5000 : 0 });
    w.target = 1; w.mode = bm === "out" && w.mode === "app" ? "out" : bm;
    if (b.air && w.airAt == null && (bm === "climb" || bm === "to")) w.airAt = -1;
    return;
  }
  const fresh = { r: best, mode: bm, K: 0, target: 1, sLof: null, cap: b.air ? 5000 : 0, airAt: null };
  if (p.rw && p.rw.K > 0) { p.rw.target = 0; p.rw.next = fresh; }   // (another runway: the old lets go first)
  else { p.rw = fresh; p.fol = null; }
}

// where an aircraft is drawn against a runway's line: { xo across it (m, signed as onRunway's x), so along it }, for a
// hand-over that holds it on the line at once (see onRunway)
export function lineOff(p, r) {
  if (!p.pose) return {};
  const ap = r.ap, dx = (p.pose.lon - ap.lon) * ap.kx - r.ax, dy = (p.pose.lat - ap.lat) * ap.ky - r.ay;
  const xo = dx * r.vx + dy * r.vy;
  return Math.abs(xo) < 5 ? { xo, so: dx * r.ux + dy * r.uy, ho: clamp(wrap(p.hdg - r.hd), -5, 5) } : {};
}

// Rolling out without the airport's network, the runway lets go as the readings turn off it: the free way takes it from
// where it is drawn, at its speed and heading, at once. Let go over a second and a quarter (K), it slid across to where
// the readings put it: up to 76 m on along the exit, the drawn roll-out being slower than the real one (braked to the
// readings' speed, never faster), at up to 34 m/s, sideways to its nose. The drawn time is put back by that difference
// at its speed, so the readings played from there turn off where it is drawn (see holdBack), and the runway is not
// taken again by the readings played again (p.rwSkip, see assoc)
function letGo(p, w, P, dt, nowMs) {
  const r = w.r, ap = r.ap, at = (q) => { const dx = (q.lon - ap.lon) * ap.kx - r.ax, dy = (q.lat - ap.lat) * ap.ky - r.ay; return dx * r.ux + dy * r.uy; };
  const lag = at(P) - at(p.pose), v = Math.max(0, p.vh || 0), h = p.hdg, T = p.free?.T ?? 0;
  const ve = v * Math.sin(h * R), vn = v * Math.cos(h * R), cl = Math.cos(p.pose.lat * R);
  const lat = p.pose.lat + (vn * dt) / 111320, lon = p.pose.lon + (ve * dt) / (111320 * cl);
  p.old = { lat: p.pose.lat, lon: p.pose.lon, h: 0, hdg: h, ve, vn, vz: 0, om: 0, T: T - dt };
  p.free = { lat, lon, h: 0, hdg: h, v, T, ve, vn, vz: 0, om: 0 };
  p.err = { at: nowMs, hDur: 3, pDur: 4 };
  // (never back past its first reading on the ground: the readings before say "in the air" and took it up again)
  let t1 = T;
  for (let i = (p.bh || []).length - 1; i >= 0 && !p.bh[i].air; i--) t1 = p.bh[i].t0;
  const d = Math.min(20, lag / Math.max(3, P.v || v), T - t1 - 0.5);
  if (lag > 8 && d > 1 && !p.gr) p.holdD = d;
  p.rwSkip = { r, t: T };
  p.rw = w.next || null; p.fol = null;
  return { lat, lon, h: 0, hdg: h, v };
}

// how the runway has it for the prediction: rolling out once it is drawn on the ground past the touchdown (the readings
// often say "in the air" for another ten seconds), taking off, or nothing
const rollMode = (p) => (!(p.rw?.K > 0) ? null : p.rw.mode === "app" ? (p.fol && p.fol.s >= TD ? "out" : null) : p.rw.mode);

// Flying along, the end of a landing whose readings stopped (the transponder switched to standby on the runway, or
// the aircraft sank below the receivers' reach): it is drawn behind real time on the approach (see ingest), so the
// readings still to come are played first; once the drawn time has reached the last one and nothing newer came for
// 12 s (or one and a half times its readings' usual gap), an aircraft drawn on a runway's ground at over 3 m/s rolls
// on as a crew lands: braking to taxi speed along the centreline, off at the first exit it can take and to a stop clear
// of the runway (site/ground.mjs coast; without the airport's network braked to a stop on the runway, coastRw). A real
// reading again ends it from where it is drawn. Only the aircraft flown along with: every other one is as before
// (landing or on the ground, low on a runway's approach, or rolling out: the relay's carried rows mean nothing there)
function landingish(p) {
  if (!p.pose) return false;
  return !!(p.coastRw || p.gr?.active || (p.base && !p.base.air) || (p.pose.h < 600 && p.rw?.target && (p.rw.mode === "app" || p.rw.mode === "out")));
}
function rideCoast(p, T0, T, nowMs) {
  if (p.coastRw || GROUND?.coastOf?.(p) || !p.pose || p.q?.length || p.spec.kind === "heli" || p.pose.h > 0.5) return;
  const net = !!p.gr?.active, Td = net ? p.gr.tau : T, last = p.lastReal ?? -Infinity;
  // (on the network from a second and a half before the last reading's time: it brakes towards that as towards a hold,
  // and the roll-out dropped to a crawl for a moment before the landing was played on)
  if (Td < last - (net ? 1.5 : 0.05) || T0 - last < Math.max(12, 1.5 * (net ? p.gr.gap ?? 0 : 0))) return;
  const v = net ? p.gr.v : p.fol?.v ?? p.vh;
  if (!(v > 3)) return;
  // (on a runway: the network has it rolling out along one, or the runway logic holds it on one after the touchdown)
  const onRw = net ? !!(p.gr.landed && p.gr.rwS != null) : !!(p.fol && p.rw?.K > 0.5 && (p.rw.mode === "out" || (p.rw.mode === "app" && p.fol.s >= TD)));
  if (!onRw) return;
  // (from the drawn time of the frame before: this frame moves it on from there)
  if (GROUND?.coast?.(p, net ? p.gr.tau : p.free?.T ?? T, nowMs)) return;
  if (!net) p.coastRw = { T: p.free?.T ?? T, v: p.fol.v, done: false };
}
// for flying along: { ahead (seconds of real readings still to be played), coast (the landing played on, see above),
// done (and come to its stop), landing (on a runway's approach low down, the readings over: it flies on down to the
// runway, see predict's "app") }
export function rideState(p, T0) {
  const c = GROUND?.coastOf?.(p) || p.coastRw || null, Td = p.gr?.active ? p.gr.tau : T0 - (p.dly || 0), last = p.lastReal ?? -Infinity;
  const landing = !c && !!(p.pose && p.rw?.target && p.rw.mode === "app" && p.rw.K > 0.5 && p.pose.h < 600 && (p.onRw?.s ?? -1e9) > -12000 && Td - last < 150);
  return { ahead: last - Td, coast: !!c, done: !!c?.done, landing };
}

// every frame: an aircraft's pose (place, height, heading, pitch, bank, gear) at the relay's time T; nowMs is a
// steady clock in ms, dt the seconds since the last frame
export function advance(p, T0, nowMs, dt, stats = null) {
  // (the drawn time: real time less the delay; the readings it has reached played now; on the ground the network
  // takes the delay over (its own drawn time starts where this one is) and gets every reading at once)
  if (p.gr?.handTau != null) {
    const d = T0 - (p.dly || 0) - p.gr.handTau; p.gr.handTau = null;
    // (handed over for a take-off roll on a runway: the runway logic takes it on that runway's centreline at once,
    // even where the readings' heading (often still the taxiway's) gave it none)
    if (p.gr.handRoll && p.pose && !(p.rw?.target && p.rw.mode === "to")) {
      let best = null, bx = Infinity;
      for (const ap of around(p.apts, p.pose.lat, p.pose.lon, 0.1, 0.15)) {
        const e0 = (p.pose.lon - ap.lon) * ap.kx, n0 = (p.pose.lat - ap.lat) * ap.ky;
        for (const r of ap.dirs) {
          const dx = e0 - r.ax, dy = n0 - r.ay, sA = dx * r.ux + dy * r.uy, xA = Math.abs(dx * r.vx + dy * r.vy);
          if (xA < r.w / 2 + 10 && sA > -150 && sA < r.L && Math.abs(wrap(p.hdg - r.hd)) < 60 && xA < bx) { bx = xA; best = r; }
        }
      }
      // (held at once only when the network drew it lined up: on the centreline with its nose along it. Else (a minute
      // played on without lining up, see site/ground.mjs) blended onto the line: held at once, it was put onto the line
      // and its nose turned in one frame, 12 m and 49 degrees for AUA95E at VIE 29)
      const L1 = !!p.gr.handLined;
      if (best) { p.rw = { r: best, mode: "to", K: L1 ? 1 : 0, target: 1, sLof: null, cap: 0, airAt: null, fromGround: true, wl: L1 ? 1 : null, ...(L1 ? lineOff(p, best) : {}) }; p.fol = null; }
    }
    p.gr.handRoll = false;
    if (d > 1) holdBack(p, T0, d);
  }
  // (a roll-out let go from where it is drawn: the drawn time put back to where the readings have it there, see letGo)
  if (p.holdD) { holdBack(p, T0, p.holdD); p.holdD = 0; }
  if (!p.coastRw) delayStep(p, T0, dt);
  if (p.gr?.active && (p.dly > 0 || p.q?.length)) { p.dly = 0; while (p.q?.length) { const e = p.q.shift(); apply(p, e.row, e.Tans, T0, nowMs, p.apts || []); } }
  let T = T0 - (p.dly || 0);
  while (p.q?.length && p.q[0].t0 <= T) { const e = p.q.shift(); apply(p, e.row, e.Tans, T, nowMs, p.apts || []); }
  if (!p.base) return;
  if (p.hex === RIDE) rideCoast(p, T0, T, nowMs);
  const b = p.base, w = p.rw;
  // (on the ground without the network, drawn behind: between the reading drawn from and the next, see between; going
  // from that to the way on from the last reading or back (no next one waiting, or one again) is blended from where it
  // is drawn over 2 s: the two need not meet, and the place stepped up to 114 m in a frame)
  const nb = groundPlay(p) ? between(p, b, T) : null;
  const n = nb || predict(b, T, b.mode ?? (b.air && w?.target && w.mode === "app" ? "app" : null));
  if (p.nSrc != null && p.nSrc !== !!nb && p.free) {
    const F0 = p.free;
    p.old = { lat: F0.lat, lon: F0.lon, h: F0.h, hdg: F0.hdg, ve: F0.ve || 0, vn: F0.vn || 0, vz: F0.vz || 0, om: 0, T: F0.T };
    // (as long as a blend under way had still to go, a reading far from where it was drawn given way to slowly)
    const left = p.err ? (p.err.pDur || 3) - (nowMs - p.err.at) / 1000 : 0;
    p.err = { at: nowMs, hDur: 3, pDur: Math.max(2, left) };
  }
  p.nSrc = !!nb;
  let lat = n.lat, lon = n.lon, h = n.h, hdg = n.hdg;
  if (p.old) {
    const g = smooth(0, (p.err.pDur || 3) * 1000, nowMs - p.err.at), gh = smooth(0, p.err.hDur * 1000, nowMs - p.err.at), O = p.old, t = Math.max(0, T - O.T);
    // (the old way's velocity itself turning into the new one's as the blend goes on: what a blend added to the
    // speed is not carried into the next)
    const ve = O.ve + (n.v * Math.sin(n.hdg * R) - O.ve) * g, vn = O.vn + (n.v * Math.cos(n.hdg * R) - O.vn) * g;
    const vz = O.vz + ((b.air && T - b.t0 < 15 ? b.vr : 0) - O.vz) * gh;
    const oLat = O.lat + (vn * t) / 111320, oLon = O.lon + (ve * t) / (111320 * Math.cos(O.lat * R)), oH = Math.max(0, O.h + vz * t), oHdg = O.hdg + O.om * Math.min(t, 3);
    // (the heading the short way round, but keeping to the side it took: no flip when the two are near opposite)
    let dh = wrap(n.hdg - oHdg);
    if (O.dh != null && Math.abs(dh - O.dh) > 180) dh += 360 * Math.round((O.dh - dh) / 360);
    O.dh = dh;
    lat = oLat + (n.lat - oLat) * g; lon = oLon + (n.lon - oLon) * g; h = Math.max(0, oH + (n.h - oH) * gh); hdg = oHdg + dh * g;
    if (g >= 1 && gh >= 1) p.old = null;
  }
  const cl = Math.cos(lat * R);
  if (p.free && b.gs > 2 && !(p.fol && p.rw?.K > 0.95)) {
    // (never backwards along its way: it holds still a moment instead; on a runway the follower sees to that)
    const e = (lon - p.free.lon) * 111320 * cl, nn = (lat - p.free.lat) * 111320, ux = Math.sin(n.hdg * R), uy = Math.cos(n.hdg * R);
    const along = e * ux + nn * uy;
    if (along < 0 && along > -3000) {
      // (in the air it creeps on at a third of its speed instead: an aircraft never stands still in the air)
      const cut = along - (b.air ? Math.max(0, n.v) * dt * 0.35 : 0);
      lat -= (cut * uy) / 111320; lon -= (cut * ux) / (111320 * cl);
      if (stats && along < -0.5) stats.back++;
    }
  }
  const F = p.free, ft = F ? T - F.T : 0;
  p.free = { lat, lon, h, hdg, v: n.v, T };
  if (F && ft > 1e-4) Object.assign(p.free, { ve: ((lon - F.lon) * 111320 * cl) / ft, vn: ((lat - F.lat) * 111320) / ft, vz: (h - F.h) / ft, om: wrap(hdg - F.hdg) / ft });
  else if (F) Object.assign(p.free, { ve: F.ve, vn: F.vn, vz: F.vz, om: F.om });
  let P = { lat, lon, h, hdg, v: n.v };
  // (the runway logic, unless the taxiway network has it on the ground: then it waits, and starts afresh from where
  // the aircraft is drawn when it takes over)
  if (p.rw && !p.gr?.active) P = onRunway(p, P, n, dt, nowMs);
  if (GROUND) P = GROUND.step(p, P, b, T, nowMs, dt);
  // (on the ground without the taxiway network, see groundDrive)
  P = groundDrive(p, P, b, T, dt);
  // (on the network the nose wheel's angle comes from the radius of the rounded way, see site/ground.mjs)
  p.steerT = p.gr?.active && (p.gr.v || 0) > 0.3 ? p.gr.steer ?? null : null;
  // (the height drawn never moves faster than the reading's own climb or descent and 15 m/s more, except on a
  // runway's line held fully: letting go of a glide path, a go-around seen late climbs away, it does not jump)
  if (p.pose && dt > 0 && !(p.rw?.target && p.rw.K > 0.99)) {
    const lim = (Math.abs(b.vr || 0) + 15) * dt, dh = P.h - p.pose.h;
    if (Math.abs(dh) > lim) P = { ...P, h: p.pose.h + Math.sign(dh) * lim };
  }
  // (after a lift-off drawn on a take-off: for a minute and below 300 m the height never goes down again, unless the
  // readings show it descending: no dip and no second touchdown as a ground reading, a stale one or the barometric
  // heights' steps come in after the drawn lift-off)
  if (p.pose) {
    if (p.pose.h < 0.5 && P.h >= 0.5 && (p.rw?.mode === "to" || p.rw?.mode === "climb" || !p.rw)) p.liftT = T;
    if (p.liftT != null && T - p.liftT < 60 && p.pose.h < 300 && P.h < p.pose.h && !(b.air && (b.vr || 0) < -2.5 && T - b.t0 < 10)) P = { ...P, h: p.pose.h };
    if (p.liftT != null && T - p.liftT >= 60) p.liftT = null;
    // (and after a touchdown drawn on a landing: for a minute on the ground, whatever height the readings still say
    // "in the air" with (they do for up to 20 s, often tens of metres off): no hop back up; a go-around (climbing over
    // 4 m/s and 60 m up in a fresh reading) lets go)
    if (p.pose.h >= 0.5 && P.h < 0.5 && (p.rw?.mode === "app" || p.rw?.mode === "out")) p.tdT = T;
    if (p.tdT != null && T - p.tdT < 60 && p.pose.h < 0.5 && !(b.air && (b.vr || 0) > 4 && b.h > 60 && T - b.t0 < 10)) P = { ...P, h: 0 };
    if (p.tdT != null && T - p.tdT >= 60) p.tdT = null;
  }
  attitude(p, P, dt);
  drawnTrail(p, T);
}

// the way it was drawn, for the flown part of its route on the map (see flown): a place whenever the heading has
// turned by 3 degrees, the height changed by 25 m, or 15 s went by since the last (on the ground every 150 m), half an
// hour at most: [T, lat, lon, height, heading]. So the route drawn is the way the aircraft went on the map, on the
// taxiways it followed and at the heights it was drawn at, never the readings (which lie ahead of it, beside the
// taxiway, at the barometric height)
function drawnTrail(p, T) {
  const P = p.pose, tr = p.dtrail || (p.dtrail = []), lt = tr[tr.length - 1];
  if (lt) {
    if (T - lt[0] < 0.5) return;
    const m = Math.hypot((P.lon - lt[2]) * 111320 * Math.cos(P.lat * R), (P.lat - lt[1]) * 111320);
    if (m < 1.5 || !(Math.abs(wrap(p.hdg - lt[4])) >= 3 || Math.abs(P.h - lt[3]) >= 25 || T - lt[0] >= 15 || (P.h < 5 && m >= 150))) return;
  }
  tr.push([T, P.lat, P.lon, P.h, p.hdg]);
  while (tr.length > 700 || T - tr[0][0] > 1800) tr.shift();
}

// the flown part of an aircraft's route, as places { lat, lon, h } from its oldest to where it is drawn now: the
// relay's trail (its readings over the last half hour, relay/air.mjs) up to where this page started drawing it, then
// the way it was drawn (see drawnTrail). The relay's readings on the ground are put onto the taxiway network; the
// relay's trail ends where the drawn way begins (its readings after that point lie ahead of where it was first drawn,
// and drew a spike forward and back); its heights are eased into the drawn ones over the last 4 km before that
export function flown(p, trail = []) {
  if (!p.pose) return [];
  const mine = p.dtrail || [], first = mine[0], gnd = p.gnd || 0, out = [];
  // (the relay's places on the ground: only those on a runway (a take-off roll, a landing's roll-out), put onto its
  // centreline; taxiing they scatter beside the taxiways and drew a zigzag over the apron. Then no place that turns
  // back on the way by more than 120 degrees (a spike or a V), and climbing out after a take-off never lower than the
  // place before, up to 2 km: barometric heights step and scatter near the ground)
  const icao = p.near?.icao, raw = [];
  for (const q of trail) {
    if (first && q[0] >= first[0] - 1) continue;
    const o = { lat: q[1], lon: q[2], h: q[3] ? Math.max(0, q[3] * FT - gnd) : 0 };
    // (and those "in the air" but within 15 m of the field's height on a runway: a transponder that switched over as
    // its take-off roll began, the barometric height a step or two over the ground; they are on the runway too)
    if (!q[3] || o.h < 15) {
      const s = icao && GROUND?.runwayLL ? GROUND.runwayLL(icao, o.lat, o.lon) : null;
      if (s) { o.lat = s.lat; o.lon = s.lon; o.h = 0; } else if (!q[3]) continue;
    }
    raw.push(o);
  }
  const rel = [], kxy = (a, b2) => [(b2.lon - a.lon) * 111320 * Math.cos(a.lat * R), (b2.lat - a.lat) * 111320];
  for (const o of raw) {
    const last = rel[rel.length - 1];
    if (last) { const [dx, dy] = kxy(last, o); if (Math.hypot(dx, dy) < 5) continue; }
    while (rel.length >= 2) {
      const [ax, ay] = kxy(rel[rel.length - 2], rel[rel.length - 1]), [bx, by] = kxy(rel[rel.length - 1], o);
      if ((ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1)) < Math.cos(120 * R)) rel.pop(); else break;
    }
    rel.push(o);
  }
  for (let i = 1, up = false; i < rel.length; i++) {
    if (rel[i - 1].h <= 0 && rel[i].h > 0) up = true;
    else if (rel[i].h <= 0) up = false;
    if (up && rel[i].h < 2000) rel[i].h = Math.max(rel[i].h, rel[i - 1].h);
  }
  if (first && rel.length) {
    // (where the drawn way begins on the relay's line: the nearest point of its last pieces)
    const kx = 111320 * Math.cos(first[1] * R), f = { x: first[2] * kx, y: first[1] * 111320 };
    let best = null;
    for (let i = Math.max(1, rel.length - 25); i < rel.length; i++) {
      const a = rel[i - 1], b = rel[i], ax = a.lon * kx, ay = a.lat * 111320, dx = b.lon * kx - ax, dy = b.lat * 111320 - ay, L2 = dx * dx + dy * dy || 1;
      const t = clamp(((f.x - ax) * dx + (f.y - ay) * dy) / L2, 0, 1), d = Math.hypot(ax + dx * t - f.x, ay + dy * t - f.y);
      if (!best || d < best.d) best = { i, t, d };
    }
    const last = rel[rel.length - 1], dLast = Math.hypot((last.lon - first[2]) * kx, (last.lat - first[1]) * 111320);
    if (best && best.d < Math.min(300, dLast)) rel.length = best.t > 0.02 ? best.i : best.i - 1;
    // (the heights eased into the drawn one at the join)
    const j = rel[rel.length - 1];
    if (j) {
      const dh = first[3] - j.h;
      let along = 0;
      for (let i = rel.length - 1; i >= 0 && along < 4000; i--) {
        if (i < rel.length - 1) along += Math.hypot((rel[i + 1].lon - rel[i].lon) * kx, (rel[i + 1].lat - rel[i].lat) * 111320);
        if (rel[i].h > 0 || dh > 0) rel[i].h = Math.max(0, rel[i].h + dh * (1 - along / 4000));
      }
    }
  }
  out.push(...rel);
  for (const q of mine) out.push({ lat: q[1], lon: q[2], h: q[3] });
  out.push({ lat: p.pose.lat, lon: p.pose.lon, h: p.pose.h });
  return out;
}

// on (or on the line of) a runway: the pose drawn moves from the free one onto the runway's, by a weight that grows
// and shrinks smoothly in time (taken, let go) and with the distance from the runway; along the runway a follower of
// bounded acceleration carries it (no stop and go when a reading lags, no overshoot after touchdown)
function onRunway(p, P, n, dt, nowMs) {
  let w = p.rw;
  if (!w.target && w.K > 0 && w.mode === "out" && p.base && !p.base.air && p.pose && p.pose.h < 0.5) return letGo(p, w, P, dt, nowMs);
  // (taken or let go in a second and a quarter; slower the further that moves it: at most about 40 m a second)
  w.K = clamp(w.K + (w.target ? 1 : -1) * dt * clamp((0.4 * (p.free?.v || 0) + 6) / Math.max(1, w.D || 0), 0.06, 0.8), 0, 1);
  if (w.K <= 0 && !w.target) {
    p.rw = w.next || null; p.fol = null;
    if (!p.rw) return P;
    w = p.rw;
  }
  const r = w.r, ap = r.ap, K = smooth(0, 1, w.K), b = p.base;
  const dx = (P.lon - ap.lon) * ap.kx - r.ax, dy = (P.lat - ap.lat) * ap.ky - r.ay;
  const s = dx * r.ux + dy * r.uy, x = dx * r.vx + dy * r.vy;
  const along = Math.max(0, n.v * Math.cos((n.hdg - r.hd) * R));
  // (started where it is now, a frame back: it moves on below in this same frame)
  if (!p.fol && (w.mode !== "app" || s > -1500)) p.fol = { s: s - along * dt, v: along };
  let sR = s;
  if (p.fol) {
    const F = p.fol, landed = w.mode === "out" || (w.mode === "app" && F.s >= TD), flying = (w.mode === "app" && !landed) || w.mode === "climb";
    // (in steps of at most 50 ms: far out frames come a second apart, and one long step would overshoot; the target
    // moves on at its own speed within the frame)
    const n = Math.max(1, Math.ceil(dt / 0.05)), h = dt / n, s0 = s - along * dt;
    for (let i = 1; i <= n; i++) {
      const lagging = s0 + along * h * i - F.s;
      const a = clamp(0.5 * lagging + 1.4 * (along - F.v), flying ? -1.2 : -2.5, landed ? 0 : flying ? 2 : 3);
      F.v = Math.max(0, F.v + a * h);
      if (i < n) F.s += F.v * h;
    }
    // (on the ground after the drawn touchdown: never faster than the last reading's speed less braking at 1.8 m/s2
    // (1.5 for long bodies, 2.1 for small aircraft) from 2 s after it, down to taxi speed: the prediction no longer runs
    // on at approach speed while the readings say "on the ground" up to 20 s late. Drawn behind on the approach (see
    // ingest) the readings of the roll-out are mostly there in time, and this holds only when they are not; the network
    // takes it at the first ground reading, see site/ground.mjs, and turns it off where the readings did)
    if (landed) {
      const T = p.free?.T ?? 0, L = p.spec?.L || 38, aB = L > 50 ? 1.5 : L < 25 ? 2.1 : 1.8;
      // (braking towards that at most 3 m/s2: a reading slower than it is drawn is no step down in speed)
      if (!p.coastRw) F.v = Math.max(F.v - 3 * dt, Math.min(F.v, Math.max(TAXI, b.gs - aB * Math.max(0, T - b.t0 - 2))));
      else {
        // (the landing played on without the airport's network, see rideCoast: braking from the drawn speed to taxi
        // speed, then gently to a stop on the runway)
        const c = p.coastRw, t = Math.max(0, T - c.T), t1 = Math.max(0, (c.v - TAXI) / aB);
        F.v = Math.min(F.v, t < t1 ? c.v - aB * t : Math.max(0, Math.min(c.v, TAXI) - 0.7 * (t - t1)));
        if (F.v <= 0) { F.v = 0; c.done = true; }
      }
    }
    F.s += F.v * h;
    sR = F.s;
  }
  // how much the centreline and the profile take over: along the approach the closer the more, on the runway all, on
  // the climb out less and less past the runway's end
  let wl = 1, hT = P.h;
  if (w.mode === "app") {
    wl = smooth(-15000, -4000, sR);
    hT = P.h + (glide(sR) - P.h) * smooth(-12000, -3000, sR);
  } else if (w.mode === "to" || w.mode === "climb") {
    const F = p.fol, small = p.spec.cls === "S";
    if (F && w.sLof == null && F.v >= p.spec.lof && w.mode === "to") w.sLof = F.s;
    // (lining up from a taxiway the line lets go as the heading turns away; handed over by the network already lined
    // up on the centreline, it holds the line from the start: a reading's stale heading or scatter beside the line
    // no longer swerves it off at the start of the roll)
    if (w.mode === "to" && P.v < 25 && !b.air) wl = w.fromGround ? 1 : 1 - smooth(6, 22, Math.abs(wrap(P.hdg - r.hd)));
    if (b.air && w.airAt == null) w.airAt = nowMs; else if (w.airAt === -1) w.airAt = nowMs;
    // (lifted off before the readings say so: at most 25 m up; then on up with them, the profile fading in 10 s)
    // (no reading for a while after rotation: no reason to hold it down)
    const capT = b.air ? 5000 : F && F.v >= p.spec.lof * 0.97 ? (p.free.T - b.t0 > 4 ? 5000 : 25) : 0;
    w.cap += clamp(capT - w.cap, -12 * dt, (b.air ? 25 : 12) * dt);
    const fadeP = w.airAt != null && w.airAt >= 0 ? 1 - smooth(w.airAt + 3000, w.airAt + 12000, nowMs) : 1;
    // (the profile's lead over the readings given back slowly, at most 1 m/s and 5 % of it a second: faded with the
    // profile itself it pulled the climb from 10 down to 3 m/s and up again within ten seconds, just as the gear came
    // up, and the aircraft bobbed in the side view)
    const gapT = w.sLof != null ? Math.max(0, climb(sR - w.sLof, small) - P.h) * fadeP : 0;
    w.gap = w.gap == null || gapT >= w.gap ? gapT : Math.max(gapT, w.gap - (1 + 0.05 * w.gap) * dt);
    // (the height drawn follows that with bounded acceleration: no step in the climb when the readings switch to
    // "in the air", when the profile gives way to them; once well clear of the runway it no longer sinks back in the
    // climb-out)
    let H = Math.min(w.cap, P.h + w.gap);
    if (w.mode === "climb" && w.hPrev > 3 && H < w.hPrev) H = w.hPrev - Math.min(w.hPrev - H, 0.3 * dt);
    const Hv = w.hPrev == null ? 0 : clamp((H - w.hPrev) / Math.max(dt, 1e-3), -30, 30);
    w.hPrev = H;
    if (w.y == null) { w.y = H; w.yv = 0; }
    const n = Math.max(1, Math.ceil(dt / 0.05)), h = dt / n, H0 = H - Hv * dt;
    for (let i = 1; i <= n; i++) {
      w.yv = clamp(w.yv + clamp(1.2 * (H0 + Hv * h * i - w.y) + 2.2 * (Hv - w.yv), -4, 4) * h, -20, 30);
      w.y = Math.max(0, w.y + w.yv * h);
      if (w.y === 0 && w.yv < 0) w.yv = 0;
    }
    hT = w.y;
    // (on the runway's heading until it turns: then the line lets go)
    if (w.mode === "climb") { wl = (1 - smooth(r.L + 1500, r.L + 5000, sR)) * (1 - smooth(5, 20, Math.abs(wrap(P.hdg - r.hd)))); if (sR > r.L + 5000 || P.h > 900 || wl <= 0) w.target = 0; }
  } else {
    hT = 0;
    // (slow on the runway, turning off onto a taxiway or lining up: the line lets go as the heading turns away)
    if (P.v < 25) { wl = 1 - smooth(6, 22, Math.abs(wrap(P.hdg - r.hd))); if (wl <= 0 && w.mode === "out") w.target = 0; }
  }
  // (the line's weight never changes faster than it can move the aircraft sideways at 40 % of its speed plus 6 m/s)
  w.wl = w.wl == null ? wl : w.wl + clamp(wl - w.wl, -1, 1) * Math.min(1, (dt * (0.4 * (P.v || 0) + 6)) / Math.max(1, Math.abs(x) * Math.abs(wl - w.wl)));
  wl = w.wl;
  const s2 = s + (sR - s) * K;
  let x2 = x * (1 - K * wl);
  // (lined up by the network on its runway's line, which lies up to a metre or two beside this runway's (OSM's runway
  // way and the runway file's thresholds): that difference kept at the hand-over and let go over the first 60 m of the
  // roll, not stepped across in one frame)
  // (and the degree or two its nose was off the line's heading, let go the same way)
  let hof = 0;
  if (w.xo || w.ho) { const f = 1 - smooth(0, 60, sR - w.so); x2 += (w.xo || 0) * f * K; hof = (w.ho || 0) * f * K; if (f <= 0) w.xo = w.ho = 0; }
  // (on the approach: once the drawn way has come within 5 m of the centreline it stays on it, settling there over
  // 4 s: one capture, no S-turn across it as the readings scatter or the real aircraft corrects a little)
  // (and on through the touchdown and the roll-out)
  if (w.mode === "app" || w.mode === "out") {
    if (!w.capt && w.mode === "app" && K > 0.5 && Math.abs(x2) < 5) w.capt = true;
    // (in proportion to the runway's hold K: as the runway lets go after the roll-out the free place comes back smoothly)
    if (w.capt) { w.capK = Math.min(1, (w.capK || 0) + dt / 4); x2 *= 1 - smooth(0, 1, w.capK) * K; }
  } else w.capt = false;
  w.D = Math.abs(sR - s) + Math.abs(x * wl) + Math.abs(hT - P.h);
  const e = r.ax + r.ux * s2 + r.vx * x2, nn = r.ay + r.uy * s2 + r.vy * x2;
  // (the heading on the approach: the drawn way's own direction, smoothed over a second (we cannot know the wind: the
  // nose along the track), not a blend of the reading's heading and the runway's, which crabbed it sideways onto the
  // line; elsewhere on the runway's line as before)
  let hd = P.hdg + wrap(r.hd - P.hdg) * K * wl + hof;
  if (w.mode === "app" && w.ps2 != null && dt > 0) {
    const ds = s2 - w.ps2, dx = x2 - w.px2;
    if (ds > 0.5 * dt) {
      const tr = r.hd - Math.atan2(dx, ds) / R;
      w.trk = w.trk == null ? tr : w.trk + wrap(tr - w.trk) * Math.min(1, dt / 1);
      hd = P.hdg + wrap(w.trk - P.hdg) * K;
    }
  }
  if (w.mode === "app") { w.ps2 = s2; w.px2 = x2; } else { w.ps2 = null; w.trk = null; }
  p.onRw = { s: s2, x: x2, r, mode: w.mode, K, wl, sf: s, xf: x };
  if (w.mode === "out") p.landedAt = nowMs;
  return { lat: ap.lat + nn / ap.ky, lon: ap.lon + e / ap.kx, h: P.h + (hT - P.h) * K, hdg: hd, v: P.v };
}

// On the ground without the airport's taxiway network (the world's airports, and wherever the network does not have
// the aircraft) the place the readings and the runway logic give (P: between two readings or on from the last, blended
// from one to the next, pulled onto a runway's line) turned sharper than any aircraft can, and the nose, the readings'
// heading blended from one to the next, pointed elsewhere: lining up and turning off it was up to 68 degrees off the
// way it moved, for up to 24 s (KDEN), and on a runway's line it turned before the place left it. So the aircraft is
// driven after that place as a vehicle is: it rolls along its nose, which steers towards where the place will be a
// second on, turning no quicker than its speed over a radius of half its length allows, nor than 3 m/s2 sideways at
// speed; its speed follows the place's, braking and gathering at most 3 m/s2 (6 when far behind), and no faster than the
// readings say by much. Pushed back (slowly, the place moving against its nose and the heading it sends against the way
// it moves) it rolls tail first. Standing, the nose turns towards the heading it sends, at most 6 degrees a second.
// Where a runway holds it on its line (take-off roll, roll-out, lined up) the runway's place is drawn as it is, once
// the vehicle has come within a metre and 3 degrees of it; the network, the air and helicopters as before
function groundDrive(p, P, b, T, dt) {
  // (never a step back against the way the readings go while they say it moves, as the free way never goes back)
  const fwd = (mx, my) => {
    if (!(b && !b.air && b.gs > 2)) return [mx, my];
    const ux = Math.sin(b.trk * R), uy = Math.cos(b.trk * R), al = mx * ux + my * uy;
    return al < 0 ? [mx - al * ux, my - al * uy] : [mx, my];
  };
  const held = !!(p.rw?.target && p.onRw && p.onRw.K > 0.99 && p.onRw.wl > 0.99);
  // (on the ground by its readings too: one read in the air at the ground's height (a field's height wrong, a
  // barometric reading low) flies at its speed, it is not driven)
  // (and where it is no longer driven (lifted off, the network took it), the difference to where it was driven let go
  // over a second or so, not stepped: a take-off roll without a runway (none in the data) lagged up to 43 m behind)
  // (and only at an airport, at taxiing and rolling speeds: a light aircraft read "on the ground" in flight (no height
  // sent, under 40 kt) is left as it was)
  if (p.gr?.active || !p.pose || P.h > 0.5 || p.pose.h > 0.5 || !(dt > 0) || p.spec.kind === "heli" || !b || (b.air && !held) || !p.near || (!held && b.gs > 45) || netAt(p)) {
    const g0 = p.gd;
    if (g0 && !p.gr?.active && dt > 0) { const c0 = Math.cos(P.lat * R); p.gdo = { x: (g0.lon - P.lon) * 111320 * c0, y: (g0.lat - P.lat) * 111320 }; }
    p.gd = null;
    if (p.gdo && dt > 0) {
      const k = Math.exp(-dt / 0.8), c0 = Math.cos(P.lat * R);
      p.gdo.x *= k; p.gdo.y *= k;
      const o = p.gdo;
      if (Math.hypot(o.x, o.y) < 0.05) p.gdo = null;
      else return { ...P, lat: P.lat + o.y / 111320, lon: P.lon + o.x / (111320 * c0) };
    }
    return P;
  }
  p.gdo = null;
  const cl = Math.cos(P.lat * R), kx = 111320 * cl, ky = 111320, L = p.spec?.L || 38;
  let g = p.gd;
  // (begun where a runway holds it (a touchdown, a roll): on its place at once, held)
  if (!g) g = p.gd = held ? { lat: P.lat, lon: P.lon, hd: P.hdg, v: P.v || 0, tv: [0, 0], tl: null, held: true, ox: 0, oy: 0 }
    : { lat: p.pose.lat, lon: p.pose.lon, hd: p.hdg, v: Math.min(Math.max(0, p.vh || 0), 90), tv: [0, 0], tl: null, held: false };
  // (the place's velocity, over a third of a second)
  if (g.tl) { const a = Math.min(1, dt / 0.3), vx = ((P.lon - g.tl[1]) * kx) / dt, vy = ((P.lat - g.tl[0]) * ky) / dt; g.tv = [g.tv[0] + (vx - g.tv[0]) * a, g.tv[1] + (vy - g.tv[1]) * a]; }
  g.tl = [P.lat, P.lon];
  const tsp = Math.hypot(g.tv[0], g.tv[1]);
  const ex = (P.lon - g.lon) * kx, ey = (P.lat - g.lat) * ky, dist = Math.hypot(ex, ey);
  // (held on a runway's line: drawn there, once it is within a metre of it and 3 degrees of its heading)
  // (the metre and degrees left eased out over a second or so, not stepped)
  if (held && (g.held || (dist < Math.max(1, 3 * tsp * dt) && Math.abs(wrap(P.hdg - g.hd)) < 3))) {
    if (!g.held) { g.held = true; g.ox = -ex; g.oy = -ey; }
    const k = Math.exp(-dt / 0.7);
    g.ox *= k; g.oy *= k;
    g.hd = (g.hd + clamp(wrap(P.hdg - g.hd), -10 * dt, 10 * dt) + 360) % 360;
    Object.assign(g, { lat: P.lat + g.oy / ky, lon: P.lon + g.ox / kx, v: tsp });
    return { ...P, lat: g.lat, lon: g.lon, hdg: Math.abs(wrap(P.hdg - g.hd)) < 0.05 ? P.hdg : g.hd };
  }
  g.held = false;
  // (standing on a runway's line a few metres beside where it was driven to: eased across onto it, at most 0.4 m/s, the
  // nose turning to the line's heading; it cannot roll there sideways)
  if (held && tsp < 0.5 && dist < 10) {
    const k = Math.min(1, (0.4 * dt) / Math.max(dist, 1e-6));
    g.lat += (ey * k) / ky; g.lon += (ex * k) / kx; g.v = 0;
    g.hd = (g.hd + clamp(wrap(P.hdg - g.hd), -6 * dt, 6 * dt) + 360) % 360;
    return { ...P, lat: g.lat, lon: g.lon, hdg: g.hd, v: 0 };
  }
  // (far off, the place moved on by a jump of its own (a reading after a gap, taken in afresh): drawn moving across
  // to it in about a second, the nose along that way, as the free way blends a reading in)
  // (until within 8 m of it again; its own speed then the place's)
  if (dist > 60) g.far = true;
  if (g.far && dist < 8) g.far = false;
  if (g.far) {
    const k = 1 - Math.exp(-dt / 1.0), [mx, my] = fwd(ex * k, ey * k);
    g.lat += my / ky; g.lon += mx / kx; g.v = tsp;
    if (Math.hypot(mx, my) > 0.3 * dt) g.hd = (g.hd + clamp(wrap((Math.atan2(mx, my) / R + 360) % 360 - g.hd), -35 * dt, 35 * dt) + 360) % 360;
    return { ...P, lat: g.lat, lon: g.lon, hdg: g.hd, v: Math.hypot(mx, my) / dt };
  }
  const nx = Math.sin(g.hd * R), ny = Math.cos(g.hd * R);
  // (pushed back: slow, the place moving against the nose, and the heading it sends against the way it moves too; a
  // place pulled back a moment (a reading behind, a blend) is no pushback)
  const tb = (Math.atan2(g.tv[0], g.tv[1]) / R + 360) % 360;
  const rev = tsp > 0.3 && tsp < 4 && (g.tv[0] * nx + g.tv[1] * ny) < -0.3 * tsp && b?.rtrk != null && Math.abs(wrap(b.rtrk - tb)) > 120;
  // where it steers: the place a second on (a little more the faster), or the place itself close by; held by a runway,
  // that runway's line a little ahead of where it is, along the runway's heading
  const la = clamp(0.8 + tsp / 20, 0.8, 2);
  let lx = ex + g.tv[0] * la, ly = ey + g.tv[1] * la;
  if (held && p.rw?.r) {
    const r = p.rw.r, ap = r.ap, dx = (g.lon - ap.lon) * ap.kx - r.ax, dy = (g.lat - ap.lat) * ap.ky - r.ay, sx = dx * r.ux + dy * r.uy, cx = dx * r.vx + dy * r.vy;
    const ahead = Math.max(8, 0.6 * L, tsp * la);
    lx = -cx * r.vx + ahead * r.ux; ly = -cx * r.vy + ahead * r.uy;
    void sx;
  }
  let want = null;
  if (tsp > 0.3 || dist > 1.5) want = Math.hypot(lx, ly) > 0.5 ? (Math.atan2(lx, ly) / R + 360) % 360 : null;
  if (want != null && rev) want = (want + 180) % 360;
  // its speed: the place's along the nose, and the distance to it along the nose closed in about a second and a half;
  // no faster than the readings say by much (a place blended far on after a gap in the readings is no dash)
  const along = ex * nx + ey * ny, tAlong = g.tv[0] * nx + g.tv[1] * ny;
  let vWant = tAlong + along / 1.5;
  vWant = rev ? clamp(vWant, -4, 0) : clamp(vWant, 0, Math.max(12, (b?.gs || 0) * 1.4 + 4));
  if (tsp < 0.3 && dist < 1.5) vWant = 0;
  // (a roll, the place going over 25 m/s: as a take-off roll or a roll-out goes)
  const aMax = dist > 40 || tsp > 25 ? 6 : 3;
  g.v += clamp(vWant - g.v, -aMax * dt, aMax * dt);
  // its nose: towards that, no quicker than its speed over a radius of half its length, nor than 3 m/s2 sideways;
  // pushed back about its main gear; standing towards the heading it sends
  const sp = Math.abs(g.v);
  if (want != null && sp > 0.2) {
    const om = rev ? 8 : Math.max(2, Math.min(sp / Math.max(8, 0.5 * L), 3 / Math.max(sp, 1)) / R);
    g.hd = (g.hd + clamp(wrap(want - g.hd), -om * dt, om * dt) + 360) % 360;
  } else if (b && !b.air && T - b.t0 < 10 && b.rtrk != null && Math.abs(wrap(b.rtrk - g.hd)) < 120) {
    g.hd = (g.hd + clamp(wrap(b.rtrk - g.hd), -6 * dt, 6 * dt) + 360) % 360;
  }
  const [mx, my] = rev ? [Math.sin(g.hd * R) * g.v * dt, Math.cos(g.hd * R) * g.v * dt] : fwd(Math.sin(g.hd * R) * g.v * dt, Math.cos(g.hd * R) * g.v * dt);
  g.lat += my / ky; g.lon += mx / kx;
  return { ...P, lat: g.lat, lon: g.lon, hdg: g.hd, v: Math.abs(g.v) };
}

// pitch, bank and gear from the motion drawn: the path's angle plus the wing's angle of attack in the air (more when
// slow: nose up on the approach and more in the flare), the nose raised at rotation, lowered after touchdown; the
// bank of the turn being flown; the gear down on the way down below 2,000 ft and on the ground, up after take-off
function attitude(p, P, dt) {
  const prev = p.pose;
  if (prev && dt > 0) {
    const cl = Math.cos(P.lat * R), e = (P.lon - prev.lon) * 111320 * cl, n = (P.lat - prev.lat) * 111320;
    const vh = Math.hypot(e, n) / dt, vz = (P.h - prev.h) / dt, om = wrap(P.hdg - p.hdg) / dt, a = Math.min(1, dt / 0.35);
    p.vh += (Math.min(vh, 400) - p.vh) * a; p.vz += (clamp(vz, -40, 40) - p.vz) * a; p.om += (clamp(om, -30, 30) - p.om) * Math.min(1, dt / 0.5);
  }
  const up = P.h > 0.3, sp = p.spec;
  p.aoaW = clamp(p.aoaW + (up ? 2 : -0.7) * dt, 0, 1);
  let pitch, roll;
  if (sp.kind === "heli") { pitch = -clamp(p.vh / 12, 0, 7); roll = clamp(Math.atan((p.vh * p.om * R) / G) / R, -20, 20) * (up ? 1 : 0); }
  else {
    // (the path's angle from the climb or descent the readings report, eased over three seconds: from the drawn height
    // alone every blended-in reading was a bump, and on a steady descent the nose kept coming up. The drawn climb only
    // on the ground and for the first seconds after lift-off, before the readings report it)
    const vzT = up && p.base?.air && !(p.rw?.mode === "to") ? p.base.vr ?? p.vz : p.vz;
    p.vzS = p.vzS == null ? vzT : p.vzS + (vzT - p.vzS) * Math.min(1, dt / 3);
    const gam = Math.atan2(p.vzS, Math.max(p.vh, 15)) / R, aoa = clamp(6 - p.vh / 35, 1.5, 5) * p.aoaW;
    const rot = p.rw?.mode === "to" && p.fol ? smooth(sp.lof * 0.88, sp.lof, p.fol.v) * 8 * smooth(0, 1, p.rw.K) : 0;
    pitch = clamp(Math.max(gam + aoa, rot), -8, 18);
    // (near the ground the tail limits the nose: an airliner strikes it at about 12 degrees, a long one (A321, 737-900,
    // 777-300) already at 9 to 10; so below 30 m at most that less a margin, growing with the height gained)
    if (sp.kind !== "heli" && !sp.fixed) {
      const tail = clamp(12.5 - (sp.L - 33) * 0.12, 9.5, 12.5) - 1.5;
      pitch = Math.min(pitch, tail + Math.max(0, P.h) * 0.35);
    }
    // the bank of a coordinated turn, from the turn the readings show (their track rate, not the drawn heading's, which
    // also carries the small corrections as each reading is blended in and set the wings rocking), none under a slow
    // drift of the track, at most 25 degrees as airliners fly, and rolled in and out at an airliner's pace
    const turn = Math.abs(p.base?.om ?? p.om) < 0.4 ? 0 : (p.base?.om ?? p.om);
    roll = up ? clamp(Math.atan((Math.max(p.vh, 30) * turn * R) / G) / R, -25, 25) * smooth(0.3, 8, P.h) : 0;
  }
  if (!prev) { p.pitch = pitch; p.roll = roll; }
  // (in the air an airliner's nose moves slowly, at most 1.5 degrees a second; faster only at rotation and on the ground)
  const rate = up && !(p.rw?.mode === "to") ? 1.5 * dt : 99;
  p.pitch += clamp((pitch - p.pitch) * Math.min(1, dt / 0.4), -rate, rate);
  p.roll += clamp((roll - p.roll) * Math.min(1, dt / 1.5), -6 * dt, 6 * dt);
  // (the gear: a sequence of about nine seconds, doors and legs, as on the real ones.
  // gearDown and gearT (when it last started moving) for the cabin's sounds, see poseNow)
  // (on the ground: drawn so for over 2 s, not a frame's touch of the ground in the hand-overs around lift-off)
  p.gndT = up ? 0 : (p.gndT || 0) + dt;
  p.vzS = (p.vzS ?? p.vz) + (p.vz - (p.vzS ?? p.vz)) * Math.min(1, dt / 5);
  p.descT = up && p.vzS < -1.5 ? (p.descT || 0) + dt : 0;
  // (as crews do it, from the height over the field (the readings' ground, or the runway's own field nearby) and the
  // way it goes, not from a touchdown: down on the way down below 2,000 ft (descending for 3 s, or on an approach held
  // by a runway), and descending through 1,000 ft at the latest; down stays down below 2,500 ft; up with a positive
  // climb over 50 ft (after a take-off, or going around). Wherever the aircraft lands, also at a field the map has no
  // runway for (it waited for one before and came down only after the touchdown). Taken in afresh in the air (the
  // page opened, missed answers, flown along anew): low on the way down drawn down at once, else up at once)
  const vr = p.base?.air ? p.base.vr ?? p.vz : p.vz, app = !!(p.rw?.target && p.rw.mode === "app");
  // (the readings' ground is the nearest airport's; without one (0) the runway file's field nearby, if any)
  const hF = !p.gnd && p.near?.m != null && p.base?.air ? Math.max(0, P.h - p.near.m) : P.h;
  // (climbing: the readings say over 600 ft a minute for over 2 s, or the drawn height rises as fast for a while (an
  // initial climb or a go-around is 1,500 ft a minute and more) while they say it climbs at all (a corrected height
  // blended in is no climb); on an approach a runway holds both: one reading's blip up in the flare (they come, up to
  // 2.5 m/s, and stand for its 15 s when the next is late) does not raise it)
  p.climbT = up && vr > 3 ? (p.climbT || 0) + dt : 0;
  const climbing = app ? p.climbT > 2 && p.vzS > 3 : p.climbT > 2 || (p.vzS > 3 && vr > 1.5), desc = app || p.descT > 3 || (!prev && vr < -1.5);
  let want;
  if (sp.fixed) want = true;
  else if (!up) want = p.gndT > 2 || p.gearDown !== false;
  else if (climbing && P.h > GEAR_UP) want = false;
  // (and never while a runway holds the climb-out)
  else if (p.gearDown !== true) want = p.rw?.target && p.rw.mode === "climb" ? false : (desc && hF < GEAR_DOWN) || (hF < GEAR_LATEST && ((vr < -0.5 && p.vzS < -1) || app));
  else want = hF < GEAR_KEEP || app;
  // (a cycle once begun is finished before the gear is moved the other way: the two directions' motions differ, so
  // turning mid-travel jumped the legs)
  const down = prev && p.gearDown != null && p.gear > 0 && p.gear < 1 && up ? p.gearDown : want;
  if (!prev) p.gear = down ? 1 : 0;
  if (down !== p.gearDown) { if (p.gearDown != null) p.gearT = performance.now(); p.gearDown = down; }
  p.gear = clamp(p.gear + (down ? 1 : -1) * dt / 9, 0, 1);
  // (off the ground: the bogies hang tilted; at touchdown they come level as the rear or front wheels meet the runway)
  p.airS = prev ? clamp((p.airS ?? 0) + (up ? 1 : -1) * dt / 0.6, 0, 1) : up ? 1 : 0;
  // (the nose wheel's steering, degrees, right positive: on the ground and slow, the angle of the turn being drawn
  // (atan of the wheelbase over its radius, the radius from the turn rate and the speed), up to the tiller's limit;
  // eased so it does not twitch. A value set by the ground code this frame (p.steerT) wins)
  // (standing it keeps its angle; pushed back the turn is the other way round)
  // (below 1.5 m/s it keeps its angle: there the drawn heading's blends would read as tight turns; the radius from
  // no less than 3 m/s for the same reason. Pushed back: the ground segment's key says so)
  const pushed = !!(p.gr?.active && p.gr.keys?.[Math.min(p.gr.keys.length - 1, (p.gr.ki ?? 0) + 1)]?.rev);
  const stT = p.steerT != null ? p.steerT : up || sp.fixed || !(sp.wb > 0) || p.vh >= 15 ? 0 : p.vh < 1.5 ? p.steer ?? 0
    : clamp(Math.atan2(sp.wb * p.om * R, Math.max(p.vh, 3)) / R, -sp.steerMax, sp.steerMax) * (1 - smooth(10, 15, p.vh)) * (pushed ? -1 : 1);
  p.steer = prev ? (p.steer ?? 0) + (stT - (p.steer ?? 0)) * Math.min(1, dt / 0.5) : stT;
  moving(p, P, sp, dt, up, !prev);
  p.hdg = P.hdg;
  p.pose = { lat: P.lat, lon: P.lon, h: P.h };
}

// the wing's moving parts as crews use them: the flap lever per phase (the take-off setting taxiing out and on the
// roll, retracted in steps in the climb (300 and 900 m over the ground), set in steps on the approach as it slows (250,
// 195 and 165 kt, lower than 1,500 and 600 m) and to landing on short final, up once it has turned off the runway); the
// flaps run their travel in 14 s, the slats in 6. Ground spoilers up on the roll-out above taxi speed, the speed brake
// on a steep descent high up; reversers out from touchdown to 70 kt; the ailerons with the roll rate; the elevators with
// the pitch rate (up for the rotation and the flare, down as the nose wheel is lowered), the rudder a little with the
// yaw rate in turns and on the runway's centreline at speed. The values the cockpit and the cabin read: flap (share),
// flapDetent (the lever's label), spoiler, rev (see poseNow)
function moving(p, P, sp, dt, up, first) {
  const D = sp.det;
  if (!D || sp.fixed || sp.kind === "heli") { p.flap = p.slat = p.spoiler = p.rev = p.flapDetent = null; p.ail = p.elev = p.rud = 0; return; }
  p.tAcc = (p.tAcc || 0) + dt;
  const mode = p.rw?.mode, agl = Math.max(0, P.h), vz = p.vzS ?? p.vz ?? 0, near = !!(p.near || p.rw);
  // (rolling out: on the ground after the drawn touchdown, the runway still "app" for a moment or "out"; the ground
  // spoilers and reversers go once each, not again when the speed read wobbles round their limits)
  // (also while the taxiway network draws it on the runway it landed on: the reversers no longer stowed as it took over)
  const rolling = !up && (mode === "out" || mode === "app" || !!(p.gr?.active && p.gr.landed && p.gr.rwS != null));
  if (rolling) p.outAt = p.tAcc;
  if (up) p.rollDone = 0;
  else if (rolling) p.rollDone |= (p.vh < 12 ? 1 : 0) | (p.vh < 36 ? 2 : 0);
  let st = p.flapSt;
  if (!up) {
    // (on the ground: after a landing up once off the runway and slow; before a departure the take-off setting once it moves)
    if (p.tAcc - (p.outAt ?? -1e9) < 900) st = !rolling && p.vh < 14 ? 0 : st ?? 5;
    // (departing: the route starts here, or it is lined up or rolling; first seen taxiing in, or nothing known: up)
    else if (mode === "to" || (p.vh > 1 && p.near?.icao && (p.rt || "").startsWith(p.near.icao + "-"))) st = 2;
    else if (p.vh > 1 && p.near?.icao && (p.rt || "").endsWith("-" + p.near.icao)) st = 0;
    else st ??= 0;
  } else {
    const climbing = mode === "climb" || mode === "to" || (vz > 4 && mode !== "app");
    if (climbing) { const t = agl < 300 ? 2 : agl < 900 ? 1 : 0; st = first || st == null ? t : Math.min(st, t); }
    else {
      let t = !near || p.vh > 128 || agl > 3000 ? 0 : 1;
      if (near && p.vh < 100 && agl < 1500) t = 3;
      if (near && (p.vh < 85 || agl < 600) && agl < 1200) t = 4;
      if (mode === "app" && agl < 400) t = 5;
      st = first || st == null ? t : Math.max(st, t);
    }
  }
  p.flapSt = st;
  const [label, fT, sT] = D[st];
  p.flapDetent = label;
  const ease = (v, t, up_, down) => (first ? t : v + clamp(t - v, -down * dt, up_ * dt));
  p.flap = ease(p.flap || 0, fT, 1 / 14, 1 / 14); p.slat = ease(p.slat || 0, sT, 1 / 6, 1 / 6);
  const spT = !sp.spoil ? 0 : rolling && !(p.rollDone & 1) ? 1 : up && vz < -9 && agl > 2500 ? 0.4 : 0;
  p.spoiler = ease(p.spoiler || 0, spT, 2, 0.4);
  p.rev = ease(p.rev || 0, sp.rev && rolling && !(p.rollDone & 2) ? 1 : 0, 1 / 1.5, 1 / 2.5);
  const rr = first || !(dt > 0) ? 0 : (p.roll - (p.rollLast ?? p.roll)) / dt;
  p.rollLast = p.roll;
  p.ail = (p.ail || 0) + (clamp(rr / 6, -1, 1) * (up ? 1 : 0) - (p.ail || 0)) * Math.min(1, dt / 0.3);
  // (the elevators: full up at 3 degrees a second of pitching up (the rotation), part of it in the flare; the rudder
  // a quarter at 3 degrees a second of turn in the air, more on the runway at speed, where the centreline is held with
  // it; none taxiing, the nose wheel steers there. Crosswind is not known: no rudder for it)
  const qr = first || !(dt > 0) ? 0 : (p.pitch - (p.pitchLast ?? p.pitch)) / dt;
  p.pitchLast = p.pitch;
  let yr = first || !(dt > 0) ? 0 : ((P.hdg - (p.hdgLast ?? P.hdg) + 540) % 360 - 180) / dt;
  p.hdgLast = P.hdg;
  if (!Number.isFinite(yr)) yr = 0;
  const elT = clamp(qr / 3, -0.6, 1) * (up || p.vh > 25 ? 1 : 0), rdT = up ? clamp(yr / 3, -1, 1) * 0.25 : p.vh > 25 ? clamp(yr / 1.5, -1, 1) * 0.6 : 0;
  p.elev = (p.elev || 0) + (elT - (p.elev || 0)) * Math.min(1, dt / 0.35);
  p.rud = (p.rud || 0) + (rdT - (p.rud || 0)) * Math.min(1, dt / 0.5);
}

// keep(lon, lat): which aircraft to show at all (the Austria map: only those over Austria, the land around is sea there);
// one that leaves that area fades out like one gone from the readings
// where an airport's runways, taxiways and their markings go among the map's layers: over the streets, the tracks and
// the close-up ground (site/boden.mjs puts its streets right after "haupt"), so a road mapped across a runway or a
// taxiway (an airside road, crossing at its marked place) does not run over them; under the labels and everything
// added later. Also site/taxi-markings.mjs's
export function airportStackBefore(map) {
  const order = map.getLayersOrder();
  let i = -1;
  order.forEach((id, k) => { if (/^(piste|haupt|boden-|gleis|schienen|aircraft-runway|taxi-|runway-edges)/.test(id)) i = k; });
  return order[i + 1] ?? order.find((id) => map.getLayer(id)?.type === "symbol");
}

export function startAircraft(map, maplibregl, { base, fps = "30", paused = () => false, onTap = () => {}, onHover = () => {}, minZoom: minZoom0 = 6, beforeId, keep = null } = {}) {
  let minZoom = minZoom0;
  let on = true, fpsMode = fps, gl = null;
  const planes = new Map();              // hex -> its state, see newPlane()
  let offset = null;                     // the relay's clock minus ours, in seconds
  let sources = [], lastOk = 0, okN = 0, failing = 0, apts = [];
  const apInfo = new Map(), alInfo = new Map();   // ICAO -> { iata, city, name, lat, lon }; airline code -> its name
  const TEST = new URLSearchParams(location.search).has("test");
  const stats = { frames: 0, ms: 0, max: 0, drawn: 0, readings: 0, back: 0, verts: 0 };
  if (TEST) window.__airStats = stats;
  // the runways (OpenStreetMap, site/runways.mjs), with the same version as this file; then the world's beyond them
  // (OurAirports, site/world-runways.mjs) as the squares near the view or the aircraft in focus come. All into one
  // prepared list (apts, indexed by degrees): the readings' runway logic and ground height, the paving, the lights
  const ver = new URL(import.meta.url).search;
  apts = prepareRunways([]);
  let osmApts = [], WR = null;
  const worldIcao = new Set();
  import(new URL("./runways.mjs" + ver, import.meta.url).href).then((m) => { osmApts = addRunways(apts, m.default); pavement(m.default); lights(osmApts); markings(); }).catch(() => {});
  // (?test&airworld=0: without them, as before 2026-12-08, for comparing)
  const noWorld = TEST && new URLSearchParams(location.search).get("airworld") === "0";
  if (!noWorld) import(new URL("./world-runways.mjs" + ver, import.meta.url).href).then((m) => {
    WR = m;
    m.onAirports((list) => {
      for (const a of list) worldIcao.add(a.icao);
      const fresh = addRunways(apts, list);
      pavement(list); lights(fresh);
      // (the aircraft already taken in near them: on their fields' ground now, not after the next readings)
      if (fresh.length) { for (const p of planes.values()) reground(p, apts); map.triggerRepaint(); }
      if (TEST) window.__airApts = apts.length;
    });
    wantRunways();
  }).catch(() => {});
  // their lights (site/runway-lights.mjs, the same version): the PAPI of each landing direction, and at dusk and night
  // the edges and ends; a layer of their own under the aircraft, drawn with or without aircraft in view; started with
  // the first airports, given the others as they come
  let lightsP = null;
  function lights(list) {
    if (!list.length) return;
    if (!lightsP) {
      lightsP = import(new URL("./runway-lights.mjs" + ver, import.meta.url).href)
        .then((m) => m.startRunwayLights(map, list, { paused, beforeId: modelLayer.id })).catch(() => null);
    } else lightsP.then((L) => L?.add?.(list));
  }
  // the taxiway networks (OpenStreetMap, site/data/taxiways), an airport's when an aircraft is on the ground there (the
  // 46 only: the world's airports have none, and asking for one would be a request that fails at every airport)
  import(new URL("./ground.mjs" + ver, import.meta.url).href).then((m) => { useGround(m.createGround((icao) => worldIcao.has(icao) ? null :
    fetch(new URL(`./data/taxiways/${icao}.json${ver}`, import.meta.url)).then((r) => (r.ok ? r.json() : null)))); markings(); }).catch(() => {});
  // the airports' surface close up (site/taxi-markings.mjs): the taxiways paved at their width, their yellow lines and
  // holding positions, the runways' edge lines; from the same networks, once both they and the runways are there
  let marked = false;
  function markings() {
    if (marked || !GROUND || !osmApts.length) return;
    marked = true;
    import(new URL("./taxi-markings.mjs" + ver, import.meta.url).href).then((m) => m.startTaxiMarkings(map, osmApts, GROUND, { beforeId: modelLayer.id, stackBefore: airportStackBefore })).catch(() => {});
  }
  // which of the world's squares to load: those round the view from zoom 5 (and 40 km more each way, so an aircraft
  // coming in from beyond its edge has its field), and those round the aircraft followed, whose card is open or flown
  // along with, and its route's two ends (the cockpit's approach and map need the destination's runways)
  function wantRunways() {
    if (!WR) return;
    if (map.getZoom() >= 5) { const v = viewBox(0.25); WR.needBox(v[0] - 0.6, v[1] - 0.4, v[2] + 0.6, v[3] + 0.4); }
    for (const hex of new Set([rideHex, selHex, xrayHex])) {
      const p = hex && planes.get(hex), q = p?.pose || p?.base;
      if (!q) continue;
      WR.need(q.lat, q.lon, 0.5);
      for (const icao of (p.rt && p.rt !== "-" ? p.rt.split("-") : [])) { const a = apInfo.get(icao); if (a) WR.need(a.lat, a.lon, 0.3); }
    }
  }
  map.on("moveend", () => wantRunways());
  // the runways drawn on the map (the tiles have their aprons and taxiways but not the runways at most airports): the
  // paving in the aprons' colour over the roads (an airside road mapped across a runway does not run over it) and
  // under the labels, and close up the centreline the aircraft land on: ICAO's stripes, 30 m long with 20 m gaps, from
  // beyond the threshold markings and numbers (about 70 m from each threshold) on. Lines of their own, so they keep
  // their length in metres at every zoom (a dash pattern scales with the line's width and starts again on every tile:
  // its gaps came out uneven)
  // (every runway's paving a polygon and its centreline's stripes one multi-line, gathered as airports come: the
  // world's squares add theirs to the same source; unpaved ones, from the world's data, are not paved)
  const paveFs = [];
  let paveT = 0;
  function pavement(list) {
    for (const a of list) for (let [la1, lo1, la2, lo2, w, , e1 = 0, e2 = 0, f = 0] of a.rw) {
      if (f & 1) continue;
      const kx = 111320 * Math.cos(a.lat * R), dx = (lo2 - lo1) * kx, dy = (la2 - la1) * 111320, L = Math.hypot(dx, dy);
      const ox = ((-dy / L) * w) / 2 / kx, oy = ((dx / L) * w) / 2 / 111320;
      const at = (m) => [lo1 + ((dx / L) * m) / kx, la1 + ((dy / L) * m) / 111320], dash = [];
      for (let m = 70; m + 30 <= L - 70; m += 50) dash.push([at(m), at(m + 30)]);
      if (dash.length) paveFs.push({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: dash } });
      // (the paving beyond the thresholds too)
      lo1 -= ((dx / L) * e1) / kx; la1 -= ((dy / L) * e1) / 111320; lo2 += ((dx / L) * e2) / kx; la2 += ((dy / L) * e2) / 111320;
      paveFs.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[lo1 + ox, la1 + oy], [lo2 + ox, la2 + oy], [lo2 - ox, la2 - oy], [lo1 - ox, la1 - oy], [lo1 + ox, la1 + oy]]] } });
    }
    const data = () => ({ type: "FeatureCollection", features: paveFs });
    const add = () => {
      // (cheap first: this runs on every change of the style, and reading the whole style is not)
      if (map.getSource("aircraft-runways") || !map.getLayer("piste")) return;
      map.addSource("aircraft-runways", { type: "geojson", data: data() });
      const before = airportStackBefore(map);
      const colour = (map.getLayer("piste") && map.getPaintProperty("piste", "fill-color")) || "#AEB6C3";
      map.addLayer({ id: "aircraft-runways", type: "fill", source: "aircraft-runways", minzoom: 9, filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": colour } }, before);
      map.addLayer({ id: "aircraft-runway-centre", type: "line", source: "aircraft-runways", minzoom: 14, filter: ["!=", ["geometry-type"], "Polygon"], layout: { "line-cap": "butt" },
        paint: { "line-color": "#FFFFFF", "line-opacity": 0.85, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 0.6, 20, 18] } }, before);
    };
    // (more airports later: the source given them all once, a moment after the last square came)
    if (map.getSource("aircraft-runways")) { clearTimeout(paveT); paveT = setTimeout(() => map.getSource("aircraft-runways")?.setData(data()), 150); return; }
    add();
    if (!pavement.on) { pavement.on = true; map.on("styledata", add); }
  }

  /* ---------- the readings ---------- */
  // (selHex: the aircraft whose card is open: kept at every zoom, also further out than the others are shown, never
  // thinned out, and asked of the relay by name like the one flown along with)
  let pollTimer = 0, busy = false, lastInput = performance.now(), want = null, rideHex = null, selHex = null;
  // (the lines down to the ground left out: the look Realistisch while the land has its height, see groundLine)
  let noLine = false;
  // (the aircraft followed, see xray(); its model and its place in this frame's instances)
  let xrayHex = null, xrayMi = -1, xrayI = 0;
  const km = (la1, lo1, la2, lo2) => {
    const a = Math.sin(((la2 - la1) * R) / 2) ** 2 + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.sin(((lo2 - lo1) * R) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  };
  const relayNow = () => Date.now() / 1000 + (offset ?? 0);
  function every() {
    const z = map.getZoom();
    return z >= 9 ? 2000 : z >= 6 ? 4000 : 8000;
  }
  function schedule(ms = every()) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); }
  async function poll() {
    pollTimer = 0;
    // nothing while hidden, switched off, navigating, too far out, or left alone for a quarter of an hour
    if (!on || document.hidden || paused() || (map.getZoom() < minZoom && !selHex) || performance.now() - lastInput > 900000) { clear(); return; }
    if (busy) return schedule();
    busy = true;
    // (the world's runways round the view and the aircraft in focus, asked for before the readings: their fields' heights
    // are there by the time the answer is)
    wantRunways();
    try {
      const z = Math.round(map.getZoom());
      // the view and a quarter more on each side, on a grid of a quarter degree: the same question for nearby views
      const q = 4, v = viewBox(0.25);
      const box = [Math.floor(v[0] * q) / q, Math.floor(v[1] * q) / q, Math.ceil(v[2] * q) / q, Math.ceil(v[3] * q) / q];
      want = box;
      // (and the view's middle and how far its corners lie from it, in km: on the globe the box can be the whole world
      // while only the side turned to us is seen; the relay reads the world's grid by these. Rounded, so that nearby
      // views still ask the same question. ride=: the aircraft flown along with, its area read more often)
      const c = map.getCenter(), b = map.getBounds(), clon = ((((c.lng + 180) % 360) + 360) % 360) - 180;
      const far = Math.max(...[[b.getWest(), b.getSouth()], [b.getWest(), b.getNorth()], [b.getEast(), b.getSouth()], [b.getEast(), b.getNorth()]].map(([x, y]) => km(c.lat, c.lng, y, x)));
      const rk = Math.min(9000, Math.ceil((far * 1.25) / 50) * 50);
      const extra = `&c=${Math.round(clon * 2) / 2},${Math.round(c.lat * 2) / 2}&r=${rk}${rideHex || selHex ? "&ride=" + (rideHex || selHex) : ""}`;
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`${base}?b=${box.join(",")}&z=${z}${extra}`, { signal: ctl.signal, cache: "no-store" }).finally(() => clearTimeout(t));
      if (!r.ok) throw new Error(r.status);
      take(await r.json(), box);
      lastOk = Date.now(); okN++; failing = 0;
    } catch { failing++; }
    finally { busy = false; }
    // (failing: less often, up to once a minute)
    schedule(failing ? Math.min(60000, every() * 2 ** failing) : every());
  }
  function clear() { if (planes.size) { planes.clear(); map.triggerRepaint(); } }
  // the view as one box west, south, east, north (and pad of its size more on each side) within -180..180 and -85..85.
  // On the globe the bounds can run past 180 degrees (a view across the date line, or turned round the world) or
  // span it whole: a view across the date line asks for the whole width, still one question (the relay thins it)
  function viewBox(pad = 0) {
    const b = map.getBounds();
    let w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    if (e < w) e += 360;
    const px = (e - w) * pad, py = (n - s) * pad;
    w -= px; e += px; s = Math.max(-85, s - py); n = Math.min(85, n + py);
    const k = Math.floor((w + 180) / 360) * 360;
    w -= k; e -= k;
    if (e > 180) { w = -180; e = 180; }
    return [w, s, e, n];
  }
  // a reading: each aircraft's new base and the error to where it is drawn (see ingest)
  function take(j, box) {
    const localNow = Date.now() / 1000, off = j.now - localNow;
    offset = offset == null || Math.abs(off - offset) > 5 ? off : offset + (off - offset) * 0.2;
    sources = j.src || [];
    // (the airports and airlines the rows name: kept, a card needs them at once)
    for (const [k, v] of Object.entries(j.ap || {})) apInfo.set(k, v);
    for (const [k, v] of Object.entries(j.al || {})) alInfo.set(k, v);
    if (apInfo.size > 3000) apInfo.clear();
    stats.readings++;
    const seen = new Set(), T = relayNow(), nowMs = performance.now();
    for (const row of j.ac || []) {
      if (keep && !keep(row[5], row[4])) continue;
      const [hex, cs, t, r, , , alt, gs, , vr, , cls, st] = row;
      seen.add(hex);
      let p = planes.get(hex);
      if (!p) { p = newPlane(hex); planes.set(hex, p); }
      ingest(p, row, j.now, T, nowMs, apts);
      Object.assign(p, { cs, r, st, alt, gsKt: gs, vrFpm: vr, seen: Date.now(), miss: 0, colour: airlineColour(cs) });
      // (the route the relay worked out ahead, its take-off and landing: an older relay sends none of these)
      if (row.length > 15) { p.rt = row[15]; p.dep = row[16]; p.depEst = row[17]; p.eta = row[18]; p.usual = row[19] ?? null; p.lastCs = row[20] || null; p.lastCsT = row[21] || null; p.owner = row[22] || null; p.sq = row[23] || null; }
      // (no callsign now, parked: the airline's colour by the airframe's own airline, else by the last callsign)
      if (!cs && (p.owner || p.lastCs)) p.colour = airlineColour(p.owner || p.lastCs);
      if (p.label !== (cs || r || hex.toUpperCase())) { p.label = cs || r || hex.toUpperCase(); p.slot = -1; }
    }
    // one in the asked box but not in the answer: gone from the readings (landed out of reach, out of range); after
    // two such answers it fades out
    for (const [hex, p] of planes) {
      if (seen.has(hex)) continue;
      // (the one flown along with: the relay always sends it (ride=); missing from one answer it stays, faded only once
      // nothing came for 30 s)
      if (hex === rideHex) continue;
      const q = p.pose || p.base;
      if (q.lon >= box[0] && q.lon <= box[2] && q.lat >= box[1] && q.lat <= box[3]) p.miss++;
      else p.miss = 9;
    }
    map.triggerRepaint();
  }

  // every frame: each aircraft's pose (see advance)
  let lastPoseAt = performance.now(), stepped = false, lastRenderAt = 0, stepAt = -1e9, wallOff = null;
  // (the relay's time at the frame's own moment, now: the wall clock's lead on the frame clock kept smooth, so every
  // aircraft moves on by the frames' even time and not by the wall clock read during the frame, whole milliseconds and
  // late by whatever ran before in it; a few centimetres more or less per frame, seen against the runway close by)
  const relayAt = (now) => {
    const w = Date.now() - now;
    wallOff = wallOff == null || Math.abs(w - wallOff) > 250 ? w : wallOff + (w - wallOff) * 0.02;
    return (wallOff + now) / 1000 + (offset ?? 0);
  };
  function poses(now) {
    const T = relayAt(now), dt = Math.min(2, (now - lastPoseAt) / 1000);
    lastPoseAt = now;
    for (const [hex, p] of planes) {
      // (the one flown along with, while readings are still to be played, the landing is played on after they stopped,
      // or it flies on down a runway's approach: kept and drawn full, however long nothing came; see rideState)
      const rs = hex === rideHex ? (p.rs = rideState(p, T)) : null, held = !!rs && (rs.ahead > 0 || rs.coast || rs.landing);
      const stale = (Date.now() - p.seen > 30000 || p.miss >= 2) && !held;
      p.fade = Math.max(0, Math.min(1, p.fade + (stale ? -dt * 2 : dt * 3)));
      if (stale && p.fade <= 0) { planes.delete(hex); continue; }
      // (the older its real reading, the fainter: full for half a minute, then down to 40 % at about four and a half
      // minutes, when the relay lets it go; eased both ways, so a new reading brings it back without a flash)
      const old = p.real + (Date.now() - p.seen) / 1000, ageA = old > 30 && !held ? Math.max(0.3, 1 - (old - 30) / 150) : 1;
      p.ageA = p.ageA == null ? ageA : p.ageA + (ageA - p.ageA) * Math.min(1, dt * 0.7);
      p.alpha = p.fade * p.ageA;
      advance(p, T, now, dt, TEST ? stats : null);
    }
  }

  /* ---------- an aircraft's route over the map ---------- */
  // The flown part: its way as the relay kept it (half an hour, /flight's trail) and as this page read it since, at the
  // heights flown, a ribbon in the airline's colour four pixels wide with a line down to the ground now and then, up to
  // where it is drawn now. The rest, when its destination is known: the great circle on to it, dashed, rising to a
  // cruise level when it is climbing and coming down on a 3 degree path into the field. Before the flown part, when it
  // begins over 50 km from the airport the flight started at (no readings nor trace from there: the sea, Asia, the
  // traces' budget spent): the great circle from that airport to the flown part's first place, thin and dashed, rising
  // from the field; the card says it is estimated. Nothing guessed beyond that
  let routeSel = null, routeMpp = 1, hidden = null;
  const lastScale = new Map();
  function showRoute(sel) {
    routeSel = sel && sel.hex ? { hex: sel.hex, trail: sel.trail || [], to: sel.to || null, from: sel.from || null } : null;
    map.triggerRepaint();
  }
  const NONE_ROUTE = { pieces: [], drops: [] };
  function routePieces(gt, V) {
    const p = routeSel && planes.get(routeSel.hex);
    if (!p || !p.pose) return NONE_ROUTE;
    const col = hex3(p.colour || NONE), pieces = [], drops = [];
    // (the flown part: the relay's older places, then the way this page drew it, up to where it is drawn now)
    const pts = flown(p, routeSel.trail).map((q) => (q.h < 15 ? { ...q, h: 0 } : q));
    // (near the ground on the ground: a barometric height of a few metres over the runway (25 ft steps, a transponder
    // saying "in the air" on its take-off roll) lifted the ribbon over the wing. And it ends behind the tail, not under
    // the main gear in the middle of the model: from the side or from behind it came out of the fuselage)
    for (let cut = (p.spec?.L || 30) * 0.6; pts.length > 1 && cut > 0;) {
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const len = Math.hypot((b.lon - a.lon) * 111320 * Math.cos(b.lat * R), (b.lat - a.lat) * 111320);
      if (len <= cut) { pts.pop(); cut -= len; continue; }
      const k = 1 - cut / len;
      pts[pts.length - 1] = { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k, h: a.h + (b.h - a.h) * k };
      cut = 0;
    }
    const seg =(a, b, w, alpha, dash, along) => {
      const e = (b.lon - a.lon) * 111320 * Math.cos(a.lat * R), nn = (b.lat - a.lat) * 111320, len = Math.hypot(e, nn);
      if (len < 0.5) return 0;
      pieces.push({ lat: a.lat, lon: a.lon, h: a.h, h2: b.h, e: e / len, n: nn / len, len, w, col, a: alpha, dash, at: along });
      return len;
    };
    // (a place close to the one before is left out, at today's scale: no more than a piece every 3 px)
    let last = pts[0], along = 0, every = 0;
    const minM = routeMpp * 3, dropEvery = Math.max(6, Math.round(pts.length / 14));
    for (let i = 1; i < pts.length; i++) {
      const q = pts[i];
      if (i < pts.length - 1 && Math.hypot((q.lon - last.lon) * 111320 * Math.cos(q.lat * R), (q.lat - last.lat) * 111320) < minM) continue;
      along += seg(last, q, 4, 0.92 * (p.alpha ?? 1), false, along);
      if (++every % dropEvery === 0 && q.h > 30) drops.push({ lat: q.lat, lon: q.lon, h: q.h, col });
      last = q;
    }
    // (the way before, estimated: from the start's airport to the flown part's first place, dashed and thinner)
    const fr = routeSel.from, p0 = pts[0];
    if (fr && p0 && Number.isFinite(fr.lat) && p.base?.air && map.getZoom() < 12) {
      const d = gcDist(fr, p0);
      if (d > 50000) {
        const n = Math.min(120, Math.max(4, Math.ceil(d / 60000)));
        let prev = { lat: fr.lat, lon: fr.lon, h: 0 }, at0 = 0;
        for (let k = 1; k <= n; k++) {
          const f = k / n, q = gcAt(fr, p0, f, d);
          // (climbing out at about 1 in 20 until the flown part's height)
          const next = { lat: q[0], lon: q[1], h: Math.min(p0.h, f * d * 0.05) };
          at0 += seg(prev, next, 2, 0.6 * (p.alpha ?? 1), true, at0);
          prev = next;
        }
      }
    }
    // the rest: the great circle to the destination in pieces of at most 60 km, the height along a plausible profile
    // (only in the air above 1,000 m and on an overview, below zoom 12: on the ground, on take-off and landing and close
    // up behind the aircraft a line shooting off its nose to a far city tells nothing and is in the way)
    const to = routeSel.to;
    if (to && Number.isFinite(to.lat) && p.base?.air && p.pose.h > 1000 && map.getZoom() < 12) {
      const a = { lat: p.pose.lat, lon: p.pose.lon }, d = gcDist(a, to), n = Math.min(120, Math.max(4, Math.ceil(d / 60000)));
      const h0 = p.pose.h, climbing = (p.base?.vr || 0) > 2.5 && h0 < 9000, cruise = climbing ? Math.min(11000, Math.max(h0, 3000 + d / 40)) : h0;
      let prev = { lat: a.lat, lon: a.lon, h: h0 }, at2 = 0;
      for (let k = 1; k <= n; k++) {
        const f = k / n, q = gcAt(a, to, f, d), flown = f * d, left = d - flown;
        // (climbing at about 2,000 ft a minute at its speed, cruising, then 3 degrees down: whichever is lowest)
        const up = climbing ? h0 + (flown * 10) / Math.max(60, p.base?.gs || 200) : Infinity;
        const h = Math.max(0, Math.min(cruise, up, left * Math.tan(3 * R)));
        const next = { lat: q[0], lon: q[1], h };
        at2 += seg(prev, next, 2.5, 0.85 * (p.alpha ?? 1), true, at2);
        prev = next;
      }
    }
    return { pieces, drops };
  }
  const gcDist = (a, b) => {
    const h = Math.sin(((b.lat - a.lat) * R) / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(((b.lon - a.lon) * R) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const gcAt = (a, b, f, d) => {
    const k = d / 6371000;
    if (k < 1e-9) return [a.lat, a.lon];
    const A = Math.sin((1 - f) * k) / Math.sin(k), B = Math.sin(f * k) / Math.sin(k);
    const x = A * Math.cos(a.lat * R) * Math.cos(a.lon * R) + B * Math.cos(b.lat * R) * Math.cos(b.lon * R);
    const y = A * Math.cos(a.lat * R) * Math.sin(a.lon * R) + B * Math.cos(b.lat * R) * Math.sin(b.lon * R);
    const zz = A * Math.sin(a.lat * R) + B * Math.sin(b.lat * R);
    return [Math.atan2(zz, Math.hypot(x, y)) / R, Math.atan2(y, x) / R];
  };

  /* ---------- drawing ---------- */
  let geo = null, prog = null, progFar = null, progTag = null, vao = null, inst = new Float32Array(ST * 64), instBuf = null, tagBuf = null, tagIdx = null, tagCap = 0;
  let origin = [0, 0], nextFrame = 0, drawn = [], counts = null, starts = null;
  const t0Clock = performance.now();
  // the view's matrices, each with the middle of the view moved into it (the positions are written relative to it:
  // float32 is too coarse for whole coordinates close up). Flat (Mercator): m takes Mercator units. On the globe (the
  // world map below zoom 12, MapLibre's "globe": the sphere up to 11, blended into the flat map by 12) g takes the unit
  // sphere, t is the globe's share (1 the sphere, 0 flat; in between both are blended as MapLibre blends its tiles), m is
  // then the flat one to blend with, and plane the horizon: what lies behind it is on the far side
  const view = { t: 0, m: null, g: null, O: [0, 0, 0], plane: null };
  const fold = (M, c) => {
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c[0] + M[4 + i] * c[1] + M[8 + i] * c[2] + M[12 + i];
    return new Float32Array(out);
  };
  const viewOf = (o) => {
    const pd = o?.defaultProjectionData, t = pd && pd.projectionTransition > 0 ? Math.min(1, pd.projectionTransition) : 0;
    const ctr = map.getCenter(), c = maplibregl.MercatorCoordinate.fromLngLat(ctr, 0);
    origin = [c.x, c.y];
    view.t = t;
    view.m = fold((t ? pd.fallbackMatrix : pd?.mainMatrix) || o?.modelViewProjectionMatrix || o, [c.x, c.y, 0]);
    if (t) { view.O = sphere(ctr.lng, ctr.lat, 0); view.g = fold(pd.mainMatrix, view.O); view.plane = pd.clippingPlane || null; }
    return view;
  };
  const merc = (lon, lat) => [(180 + lon) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360];
  // (the clip coordinates x, y, w of a point by a matrix)
  const clip = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[3] * x + m[7] * y + m[11] * z + m[15]];
  // the height drawn: true up to 1000 m, above that 40 % of the rest (a jet at 11 km is drawn at 5 km, still below the
  // camera of a tilted city view; an approach looks as it is)
  const drawnHeight = (h) => (h < 1000 ? h : 1000 + (h - 1000) * 0.4);
  const metresPerPx = (lat, z) => (EARTH * Math.cos(lat * R)) / (512 * 2 ** z);

  const modelLayer = {
    id: "aircraft", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost, see app.js: what was made in the old one is void, made anew)
    onAdd(_, g) { if (gl) dropGl(false); gl = g; },
    onRemove() { dropGl(true); mk?.el.remove(); mk = null; },
    render(g, o) {
      drawn = [];
      const z = map.getZoom();
      if (!on || (z < minZoom && !selHex) || paused() || (!planes.size && !routeSel)) { placeMark(null); pace(0, 0); return; }
      // (further out than the aircraft are shown: only the one whose card is open)
      const only = z < minZoom ? selHex : null;
      const t0 = TEST ? performance.now() : 0;
      const now = performance.now();
      // (flying along, the camera has already moved the poses on for this frame, and stands where they are: moved on
      // again here, the aircraft would sit a little ahead of where the camera looks, and rock to and fro with the frames)
      // (and while the camera steps them every frame, a frame the layer's own timer asks for does not move them on either:
      // the aircraft would be drawn a few milliseconds ahead of where the camera stands, a metre or two at cruise)
      if (!stepped && now - stepAt > 150) poses(now);
      stepped = false;
      const V = viewOf(o), m = V.m, gt = V.t, gm = V.g, O = V.O, pl = V.plane;
      if (!prog) setup();
      const pitch = map.getPitch(), c = map.getCenter();
      const mpp = metresPerPx(c.lat, z), far = farScale(z), NM = geo.meshes.length, SHADOW = geo.shadow, STALK = geo.stalk, SH = geo.shadowOf, ROUTE = geo.route;
      routeMpp = mpp;
      // first which mesh each aircraft takes (its model, in detail once it is 70 px long or more), then the instances
      // written straight into one buffer, grouped by mesh: per aircraft its model, its shadow, and (tilted) the line
      counts.fill(0);
      let fastest = 0;
      // (far out, below zoom 6, one aircraft per small square of the screen, the others faded out softly over a third of
      // a second: the whole of Europe holds thousands; the one flown along with or whose card is open always shows)
      const thinPx = z < 3 ? 34 : z < 5 ? 28 : 22, thin = z < 6 ? new Set() : null, W0 = map.getCanvas().clientWidth, H0 = map.getCanvas().clientHeight;
      const fdt = Math.min(0.2, (now - (lastRenderAt || now)) / 1000); lastRenderAt = now;
      const stalks = pitch > 20 && z >= 9;
      // (far out a shadow is a smudge of a pixel or two under the plane and only costs: none below zoom 9)
      const shadows = z >= 9;
      // (and up to zoom 13, before the houses stand up, the planes, drawn many times their size, lie in layers of their
      // own instead of the map's depth: neighbours cut through each other there too)
      const sep = z < 13;
      // (the aircraft in focus, and how far it is drawn as the page element over the map, see placeMark: not in the
      // cockpit, and not while a photo is taken, which copies only the map's canvas)
      const focus = hidden ? null : xrayHex || rideHex || selHex;
      const riding = !!focus && focus === rideHex, mkZ = riding ? MARK_RIDE_Z : MARK_Z;
      const mkT = focus && !document.body.classList.contains("photo-mode") ? Math.min(1, Math.max(0, (mkZ - z) / MARK_FADE)) : 0;
      let focusD = null;
      // (the calm view round the one in focus: where its ring is on screen this frame, and the squares taken)
      const calm = focus && !riding && z < CALM_Z ? new Set() : null;
      let ringX = null, ringY = 0, ringR2 = 0;
      const fp = focus && (calm || mkT > 0) ? planes.get(focus) : null;
      if (fp?.pose) {
        const { lat, lon, h } = fp.pose, [mx, my] = merc(lon, lat), hm = drawnHeight(h);
        let [cx, cy, cw] = clip(m, mx - origin[0], my - origin[1], hm / (EARTH * Math.cos(lat * R)));
        if (gt) { const P = sphere(lon, lat, hm / RU), [gx, gy, gw] = clip(gm, P[0] - O[0], P[1] - O[1], P[2] - O[2]); cx += (gx - cx) * gt; cy += (gy - cy) * gt; cw += (gw - cw) * gt; }
        if (cw > 0) {
          ringX = ((cx / cw + 1) / 2) * W0; ringY = ((1 - cy / cw) / 2) * H0;
          const rr = ringOf(focusPx(z, (MIN_PX[fp.spec.cls] || 28) * far)) + CALM_RING; ringR2 = rr * rr;
          // (its own square is taken: no other one right beside it)
          if (calm) calm.add(Math.floor(ringX / CALM_PX) * 4096 + Math.floor(ringY / CALM_PX));
        }
      }
      for (const p of planes.values()) {
        if (!p.pose || (only && p.hex !== only)) continue;
        const { lat, lon, h } = p.pose, sp = p.spec;
        const [mx, my] = merc(lon, lat), mpu = EARTH * Math.cos(lat * R);   // metres per Mercator unit here
        // (true size from the cockpit: the view's middle lies far ahead there, and the least size meant for an overview made
        // the aircraft on the ground beside the window giants)
        const least = (MIN_PX[sp.cls] || 28) * far, px = p.hex === focus ? focusPx(z, least, riding ? MARK_RIDE_Z : 12) : least;
        const k = hidden ? 1 : Math.max(1, (px * mpp) / sp.L);
        // flat: in Mercator units from the middle of the view; on the globe on the unit sphere from the view's middle
        let x = mx - origin[0], y = my - origin[1], hz = drawnHeight(h) / mpu, s = k / mpu, u = 0;
        let [cx, cy, cw] = clip(m, x, y, hz);
        if (gt) {
          u = drawnHeight(h) / RU;
          const P = sphere(lon, lat, u);
          // (on the far side of the globe: behind the horizon)
          if (pl && P[0] * pl[0] + P[1] * pl[1] + P[2] * pl[2] + pl[3] < 0) continue;
          const [gx, gy, gw] = clip(gm, P[0] - O[0], P[1] - O[1], P[2] - O[2]);
          cx += (gx - cx) * gt; cy += (gy - cy) * gt; cw += (gw - cw) * gt;
          s = k / RU;
        }
        // out of sight: behind the camera or well beyond the screen's edges
        if (cw <= 0) continue;
        const sx = cx / cw, sy = cy / cw;
        // (flying along and zoomed far out, below zoom 8, to see the whole route: only that aircraft, the others faded out)
        if (rideHex && z < 8 && p.hex !== rideHex) p.thinA = (p.thinA ?? 1) * (1 - Math.min(1, fdt * 3));
        // (inside the ring of the one drawn as the page element over the map: not drawn at all)
        else if (ringX != null && mkT > 0 && p.hex !== focus && (((sx + 1) / 2) * W0 - ringX) ** 2 + (((1 - sy) / 2) * H0 - ringY) ** 2 < ringR2) { p.thinA = 0; continue; }
        else if (calm && p.hex !== focus && routeSel?.hex !== p.hex) {
          const key = Math.floor(((sx + 1) / 2) * W0 / CALM_PX) * 4096 + Math.floor(((1 - sy) / 2) * H0 / CALM_PX), show = calm.has(key) ? 0 : CALM_A;
          if (show) calm.add(key);
          p.thinA = (p.thinA ?? show) + (show - (p.thinA ?? show)) * Math.min(1, fdt * 3);
        } else if (thin && p.hex !== rideHex && p.hex !== selHex && routeSel?.hex !== p.hex) {
          const key = Math.floor(((sx + 1) / 2) * W0 / thinPx) * 4096 + Math.floor(((1 - sy) / 2) * H0 / thinPx), show = thin.has(key) ? 0 : 1;
          if (show) thin.add(key);
          p.thinA = (p.thinA ?? show) + (show - (p.thinA ?? show)) * Math.min(1, fdt * 3);
        } else p.thinA = 1;
        p.alpha = p.fade * (p.ageA ?? 1) * p.thinA;
        if (p.alpha < 0.02) continue;
        if (Math.abs(sx) > 1.3 || Math.abs(sy) > 1.3) continue;
        const mi = sp.L / mpp >= 70 ? geo.detail[p.model] : geo.low[p.model];
        if (p.hex === hidden) continue;
        if (routeSel?.hex === p.hex || rideHex === p.hex) lastScale.set(p.hex, k);
        // (where the top of its tail is on screen, flat map only: close up the badge goes above that, not onto the aircraft)
        let tsy = sy;
        if (!gt) { const [, ty, tw] = clip(m, x, y, hz + (sp.H || 10) * s); if (tw > 0) tsy = Math.max(sy, ty / tw); }
        const d = { p, sx, sy, tsy, x, y, hz, s, mi, mpu, u, k, px };
        drawn.push(d);
        fastest = Math.max(fastest, (p.base.gs || 0) / mpp);
        // (the one in focus far out: the page element instead, the model not drawn; still among the drawn, for a tap,
        // the frame rate and where it is on screen)
        if (p.hex === focus && mkT > 0) { d.mk = mkT; focusD = d; if (mkT >= 1) continue; }
        counts[mi]++; if (shadows) counts[SH[p.model]] += 2;
        if (stalks && h > 30) counts[STALK]++;
      }
      stats.drawn = drawn.length;
      placeMark(focusD, V, W0, H0, mpp);
      // the route of the aircraft whose card is open or that one flies along with (see showRoute): its pieces, and the
      // lines down to the ground from the flown part
      const rt = routePieces(gt, V);
      counts[ROUTE] += rt.pieces.length; counts[STALK] += rt.drops.length;
      let n = 0;
      for (let i = 0; i < NM; i++) { starts[i] = n; n += counts[i]; }
      if (inst.length < n * ST) inst = new Float32Array(n * ST * 2);
      const at = starts.slice();
      const tm = (now - t0Clock) / 1000;
      // (the unit of the positions: Mercator units flat, the earth's radius on the globe)
      const unit = gt ? RU : EARTH * Math.cos(c.lat * R);
      xrayMi = -1;
      for (const d of drawn) {
        if (d.mk >= 1) continue;
        const { p, x, y, hz, s, mi, mpu, u } = d, sp = p.spec, h = p.pose.h, lon = p.pose.lon * R, lat = p.pose.lat * R;
        // (faded out as its page element comes in, see placeMark)
        const al = p.alpha * (1 - (d.mk || 0));
        const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R), [cr, cg, cb] = hex3(p.colour);
        // (on the globe: the place on the sphere at that height from the view's middle, and per instance its longitude,
        // latitude and that height, for the frame of east, north and up there and the flat map it is blended with)
        const put = (i, up) => {
          if (gt) { const P = sphere(p.pose.lon, p.pose.lat, up); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
          inst[i + 16] = lon; inst[i + 17] = lat; inst[i + 18] = up;
        };
        if (p.hex === xrayHex && mi < SHADOW) { xrayMi = mi; xrayI = at[mi]; }
        let i = at[mi]++ * ST;
        d.ii = i;
        inst[i] = x; inst[i + 1] = y; inst[i + 2] = hz; put(i, u);
        inst[i + 3] = ux; inst[i + 4] = uy; inst[i + 5] = s;
        inst[i + 6] = p.pitch * R; inst[i + 7] = p.roll * R; inst[i + 8] = cr; inst[i + 9] = cg; inst[i + 10] = cb; inst[i + 11] = al;
        // (the gear: its share down, plus 2 while it comes up, see GEAR_GLSL; how far off the ground, for the bogies' tilt)
        inst[i + 12] = sp.fixed ? 1 : p.gear + (p.gearDown === false ? 2 : 0); inst[i + 13] = ((parseInt(p.hex, 16) || 0) % 9973) / 9973 * 7;
        // (and a steered rear axle's angle packed with it: the 777's main gear, the A380's body gear)
        inst[i + 14] = (p.airS ?? 0) + 2 * Math.round(aftSteer(sp, p.steer || 0) * 10); inst[i + 15] = -(p.steer || 0) * R;
        // (the wing's moving parts and the reversers, see SURF_GLSL)
        inst[i + 20] = (p.flap || 0) + 2 * Math.round((p.slat || 0) * 50); inst[i + 21] = (p.spoiler || 0) + 2 * Math.round(clamp(p.elev || 0, -1, 1) * 50); inst[i + 22] = p.ail || 0;
        inst[i + 23] = (p.rev || 0) + 2 * Math.round(clamp(p.rud || 0, -1, 1) * 50);
        inst[i + 19] = liveryOf(p.cs);
        // the shadow straight under it (from zoom 9: further out it is too small to see): its own outline from above
        // (wings, tail, engines), turned with its heading. Drawn twice: the core, darker, and a little wider and
        // fainter for a soft edge; the higher it flies the more of it is edge (the core fades out by 3 km)
        if (shadows) {
          const kh = Math.min(1, h / 3000), si = SH[p.model];
          for (const [spread, a] of [[1, 0.3 * (1 - kh)], [1.07 + 0.28 * kh, 0.1 + 0.05 * (1 - kh)]]) {
            i = at[si]++ * ST;
            inst[i] = x; inst[i + 1] = y; inst[i + 2] = 0.15 / mpu; put(i, 0.15 / RU);
            inst[i + 3] = ux; inst[i + 4] = uy; inst[i + 5] = s;
            inst[i + 6] = spread; inst[i + 7] = 0; inst[i + 8] = 0; inst[i + 9] = 0; inst[i + 10] = 0;
            inst[i + 11] = al * a; inst[i + 12] = 0; inst[i + 13] = 0;
          }
        }
        if (stalks && h > 30) {
          i = at[STALK]++ * ST;
          inst[i] = x; inst[i + 1] = y; inst[i + 2] = 0; put(i, 0);
          inst[i + 3] = 1; inst[i + 4] = 0; inst[i + 5] = (1.2 * mpp) / (gt ? RU : mpu);
          inst[i + 6] = 0; inst[i + 7] = 0; inst[i + 8] = 0.04; inst[i + 9] = 0.07; inst[i + 10] = 0.12; inst[i + 11] = al * 0.55; inst[i + 12] = gt ? u : hz; inst[i + 13] = 0;
        }
      }
      // (the route's pieces: from a place along its way east and north for a length, rising, so wide; dashed beyond
      // the aircraft; and the lines down from the flown part)
      for (const q of rt.pieces) {
        const i = at[ROUTE]++ * ST, k = gt ? 1 / RU : 1 / (EARTH * Math.cos(q.lat * R)), up = drawnHeight(q.h);
        if (gt) { const P = sphere(q.lon, q.lat, up / RU); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
        else { const [mx, my] = merc(q.lon, q.lat); inst[i] = mx - origin[0]; inst[i + 1] = my - origin[1]; inst[i + 2] = up * k; }
        inst[i + 3] = q.e; inst[i + 4] = q.n; inst[i + 5] = q.len * k;
        inst[i + 6] = q.w * mpp * k; inst[i + 7] = (drawnHeight(q.h2) - up) * k; inst[i + 8] = q.col[0]; inst[i + 9] = q.col[1]; inst[i + 10] = q.col[2]; inst[i + 11] = q.a;
        inst[i + 12] = q.dash ? 1 : 0; inst[i + 13] = q.at * k;
        inst[i + 16] = q.lon * R; inst[i + 17] = q.lat * R; inst[i + 18] = gt ? up / RU : up * k;
      }
      for (const q of rt.drops) {
        const i = at[STALK]++ * ST, k = gt ? 1 / RU : 1 / (EARTH * Math.cos(q.lat * R)), up = drawnHeight(q.h);
        if (gt) { const P = sphere(q.lon, q.lat, 0); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
        else { const [mx, my] = merc(q.lon, q.lat); inst[i] = mx - origin[0]; inst[i + 1] = my - origin[1]; inst[i + 2] = 0; }
        inst[i + 3] = 1; inst[i + 4] = 0; inst[i + 5] = 1.2 * mpp * k;
        inst[i + 6] = 0; inst[i + 7] = 0; inst[i + 8] = q.col[0]; inst[i + 9] = q.col[1]; inst[i + 10] = q.col[2]; inst[i + 11] = 0.4; inst[i + 12] = up * k; inst[i + 13] = 0;
        inst[i + 16] = q.lon * R; inst[i + 17] = q.lat * R; inst[i + 18] = 0;
      }
      // (far out, below zoom 9, the plain paint: its own program, see FAR in site/aircraft-shapes.mjs)
      const full = prog;
      if (!shadows && progFar) prog = progFar;
      if (n) {
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, n * ST), gl.DYNAMIC_DRAW);
        gl.useProgram(prog.p);
        gl.uniformMatrix4fv(prog.u.u_matrix, false, gt ? gm : m);
        gl.uniform1f(prog.u.u_globe, gt);
        if (gt) { gl.uniformMatrix4fv(prog.u.u_flat, false, m); gl.uniform2f(prog.u.u_morg, origin[0], origin[1]); }
        gl.uniform1f(prog.u.u_dash, (7 * mpp) / unit);
        gl.uniform1f(prog.u.u_noline, noLine ? 1 : 0);
        gl.uniform1f(prog.u.u_pxm, mpp / unit);
        // (far out a turning propeller only strobes at that size: it stands still there)
        if (prog.u.u_time) gl.uniform1f(prog.u.u_time, shadows ? tm % 600 : 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, palTex); gl.uniform1i(prog.u.u_pal, 0);
        gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(vao);
        // each model's outline first (no depth written), then the models (depth written), and only then the shadows and
        // lines (tested against that depth, none written): an aircraft is nearer than the ground under it, so its shadow
        // and line never lie on the aircraft itself (drawn before it, the soft shadow darkened the model as it moved)
        gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
        // (far out, below zoom 9, the planes are tested only against each other, not the map: a few pixels high over a
        // ground hundreds of kilometres away, their depth and the map's fought from frame to frame and every plane
        // flickered; up there nothing on the map stands in front of them (no houses that far out), and the far side of
        // the globe is left out before. Each plane still hides its own far wing)
        if (sep) { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false); }
        // (far out the outline is layered too, so it writes its depth: a lower plane's body then stays under it)
        gl.uniform1f(prog.u.u_sep, sep ? 1 : 0);
        // (the map gives each of its layers a thin slice of the depth range; far out the planes take all of it, the
        // depth already cleared, so their layers stay apart)
        // (no need to put the map's range back, and no asking the GPU for it, which made every frame wait: the map
        // sets its whole state afresh after a layer of its own)
        if (sep) { gl.depthRange(0, 1); gl.depthMask(true); }
        // (the outline is a pixel and a half wide at the view's middle; from the cockpit that middle lies far ahead and an
        // aircraft near the window got a border many pixels thick: none in the cockpit view, the aircraft are big there)
        if (!hidden) {
          gl.uniform1f(prog.u.u_outline, 1);
          // the aircraft followed, where a house (a terminal, a hangar) hides it: its outline's dark shape through the
          // house, at 60 %, as a followed vehicle's x-ray (vehicles.mjs)
          if (xrayMi >= 0 && !sep) {
            gl.depthFunc(gl.GREATER); gl.blendColor(0, 0, 0, 0.6); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
            drawMesh(xrayMi, xrayI, 1);
            gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          }
          for (let mi = 0; mi < SHADOW; mi++) drawMesh(mi, starts[mi], counts[mi]);
        }
        gl.uniform1f(prog.u.u_outline, 0);
        gl.depthMask(true);
        for (let mi = 0; mi < SHADOW; mi++) drawMesh(mi, starts[mi], counts[mi]);
        gl.depthMask(false);
        for (let mi = geo.sh0; mi < geo.sh1; mi++) drawMesh(mi, starts[mi], counts[mi]);
        drawMesh(STALK, starts[STALK], counts[STALK]);
        drawMesh(ROUTE, starts[ROUTE], counts[ROUTE]);
        gl.depthMask(true);
        gl.bindVertexArray(null);
        // their exterior lights over them (site/aircraft-lights.mjs): one draw
        const lc = lightCtx; lc.drawn = drawn; lc.inst = inst; lc.view = V; lc.sep = sep; lc.z = z; lc.origin = origin; lc.cssW = W0; lc.cssH = H0;
        exLights.frame(gl, lightCtx);
      }
      prog = full;
      if (TEST) { const dt = performance.now() - t0; stats.frames++; stats.ms += dt; stats.max = Math.max(stats.max, dt); }
      // (the fastest moves its pixels; a propeller or rotor close up turns: frames then as the setting allows)
      // (close up, a beacon or strobe flashing: at least 15 a second, a beacon's pulse in more than two steps)
      pace(drawn.length, shadows && drawn.some((d) => d.mi < SHADOW && geo.spins[d.mi]) ? Infinity : z >= 12 && exLights?.blinking() ? Math.max(fastest, 15) : fastest);
    },
  };
  /* ---------- the aircraft in focus far out: a page element over the map (see MARK_Z) ----------
     Its outline from above (the model's own plan, as its shadow has it) in white with a dark rim, laid onto the map as
     the model would lie there: turned to its heading and foreshortened by the tilt, by the screen's way along its nose
     and its left wing, projected as the layer projects it. On a soft ring in its airline's colour, its callsign above
     as the badge has it. Placed in the layer's own frame from the same pose as the model, so the two never part; only
     transform and opacity change from frame to frame, the rest when the aircraft, its label or the zoom does. Taps
     pass through it, as they did to the model */
  let mk = null;
  function placeMark(d, V, W, H, mpp) {
    const t0 = TEST ? performance.now() : 0;
    if (!d) { if (mk?.on) { mk.el.style.display = "none"; mk.on = false; } return; }
    const p = d.p;
    if (!mk) {
      const el = document.createElement("div"), ring = document.createElement("div"), chip = document.createElement("span");
      const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), g = document.createElementNS(NS, "g");
      el.className = "air-focus";
      el.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:1;pointer-events:none;will-change:transform;display:none";
      ring.style.cssText = "position:absolute;border-radius:50%";
      svg.setAttribute("width", "1"); svg.setAttribute("height", "1");
      svg.style.cssText = "position:absolute;left:0;top:0;overflow:visible";
      chip.style.cssText = "position:absolute;left:0;top:0;padding:2px 7px 1px;border-radius:4px;white-space:nowrap;"
        + "font:700 14px/1.1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.03em";
      svg.append(g); el.append(ring, svg, chip);
      mk = { el, ring, svg, g, chip, key: "", px: 0, tf: "", m: "", op: "", cop: "", on: false };
    }
    if (!mk.el.isConnected) map.getCanvasContainer().append(mk.el);
    // (made anew when the aircraft, its model, label or colour changes: the outline as two paths, the rim under the white)
    const sos = p.sq === "7700", key = `${p.hex}|${p.model}|${p.label}|${p.colour}|${sos}`;
    if (mk.key !== key) {
      mk.key = key;
      const plan = geo.plans?.[p.model] || geo.plans?.a320 || [];
      const path = (list) => list.map((q) => "M" + q.pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L") + "Z").join("");
      const solid = plan.filter((q) => q.k >= 0.9), faint = plan.filter((q) => q.k < 0.9);
      mk.g.innerHTML = `<path d="${path(solid)}" fill="#0A121E" stroke="#0A121E" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
        + (faint.length ? `<path d="${path(faint)}" fill="#F4F6F8" fill-opacity=".35"/>` : "")
        + `<path d="${path(solid)}" fill="#F4F6F8"/>`;
      const c = p.colour;
      mk.ring.style.background = `radial-gradient(closest-side, ${c}40, ${c}26 65%, ${c}00)`;
      mk.ring.style.boxShadow = `inset 0 0 0 1.5px ${c}CC, 0 0 0 1px rgb(10 18 30 / .3)`;
      mk.chip.textContent = p.label || p.cs || p.hex;
      mk.chip.style.background = c; mk.chip.style.color = inkOn(c);
      mk.chip.style.boxShadow = `0 0 0 2px ${sos ? "#E0242B" : "#0A121E"}`;
      mk.px = 0;
    }
    // (its size on screen: the ring round the model's length, the callsign above the ring)
    const len = d.px;
    if (Math.abs(len - mk.px) > 0.5) {
      mk.px = len;
      const r = ringOf(len);
      Object.assign(mk.ring.style, { left: -r + "px", top: -r + "px", width: 2 * r + "px", height: 2 * r + "px" });
      mk.chip.style.transform = `translate(-50%, calc(-100% - ${r + 5}px))`;
    }
    // where the layer draws it, and the screen's way along its nose and its left wing at its height (a few pixels out,
    // through the same projection as the layer: on the globe, tilted and turned alike)
    const ax = ((d.sx + 1) / 2) * W, ay = ((1 - d.sy) / 2) * H;
    const { m, t: gt, g: gm, O } = V, hm = drawnHeight(p.pose.h), lat0 = p.pose.lat, lon0 = p.pose.lon, cl = Math.cos(lat0 * R), DEG = EARTH / 360;
    const scr = (e, n) => {
      const lat = lat0 + n / DEG, lon = lon0 + e / (DEG * cl), [mx, my] = merc(lon, lat);
      let [cx, cy, cw] = clip(m, mx - origin[0], my - origin[1], hm / (EARTH * Math.cos(lat * R)));
      if (gt) { const P = sphere(lon, lat, hm / RU), [gx, gy, gw] = clip(gm, P[0] - O[0], P[1] - O[1], P[2] - O[2]); cx += (gx - cx) * gt; cy += (gy - cy) * gt; cw += (gw - cw) * gt; }
      return [((cx / cw + 1) / 2) * W, ((1 - cy / cw) / 2) * H];
    };
    const D = 6 * mpp, f = [Math.sin(p.hdg * R), Math.cos(p.hdg * R)], c0 = scr(0, 0), cf = scr(f[0] * D, f[1] * D), cs = scr(-f[1] * D, f[0] * D);
    // (seen along a steep tilt, nose to the camera, it is foreshortened: its longer side on screen kept at 90 % of its
    // least size at least)
    let q = d.k / D;
    const long = Math.max(Math.hypot(cf[0] - c0[0], cf[1] - c0[1]) * q * p.spec.L, Math.hypot(cs[0] - c0[0], cs[1] - c0[1]) * q * (p.spec.S || p.spec.L));
    if (long > 0 && long < 0.9 * d.px) q *= (0.9 * d.px) / long;
    const M = [(cf[0] - c0[0]) * q, (cf[1] - c0[1]) * q, (cs[0] - c0[0]) * q, (cs[1] - c0[1]) * q].map((v) => v.toFixed(4)).join(" ");
    if (M !== mk.m) { mk.m = M; mk.g.setAttribute("transform", `matrix(${M} 0 0)`); }
    // (the outline and ring blended with the model; the callsign whole at once, the badge gives way to it)
    const tf = `translate3d(${ax.toFixed(2)}px, ${ay.toFixed(2)}px, 0)`, op = (d.mk * p.alpha).toFixed(2), cop = p.alpha.toFixed(2);
    if (tf !== mk.tf) { mk.tf = tf; mk.el.style.transform = tf; }
    if (op !== mk.op) { mk.op = op; mk.ring.style.opacity = mk.svg.style.opacity = op; }
    if (cop !== mk.cop) { mk.cop = cop; mk.chip.style.opacity = cop; }
    if (!mk.on) { mk.el.style.display = ""; mk.on = true; }
    if (TEST) { stats.mkFrames = (stats.mkFrames || 0) + 1; stats.mkMs = (stats.mkMs || 0) + performance.now() - t0; stats.mk = [ax, ay]; stats.mkLong = [long, d.px]; }
  }
  function drawMesh(mi, start, count) {
    if (!count) return;
    const g = geo.meshes[mi];
    const baseOff = start * ST * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name, size, off] of INST) {
      const loc = prog.a[name];
      if (loc != null && loc >= 0) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, ST * 4, baseOff + off * 4);
    }
    gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.first * 4, count);
  }
  const INST = [["i_pos", 3, 0], ["i_dir", 2, 3], ["i_s", 1, 5], ["i_att", 2, 6], ["i_col", 4, 8], ["i_h", 1, 12], ["i_ph", 1, 13], ["i_x", 2, 14], ["i_ll", 3, 16], ["i_lv", 1, 19], ["i_ms", 4, 20]];
  let planeVb = null, planeIb = null, palTex = null, exLights = null;
  const lightCtx = { drawn: null, inst: null, view: null, sep: false, z: 0, origin: null, cssW: 0, cssH: 0 };
  // every GL object of the aircraft: deleted when the layer leaves the map, or only forgotten when the context they
  // were made in is lost (then made anew on first use, see setup and the badges' atlas)
  function dropGl(del) {
    if (del && gl) {
      for (const p of [prog, progFar, progTag]) if (p) gl.deleteProgram(p.p);
      for (const b of [instBuf, tagBuf, tagIdx, planeVb, planeIb]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
      for (const t of [atlasTex, palTex]) if (t) gl.deleteTexture(t);
    }
    exLights?.drop(del);
    prog = progFar = progTag = vao = instBuf = tagBuf = tagIdx = planeVb = planeIb = atlasTex = palTex = null;
    tagCap = 0; atlasDirty = true;
  }
  function setup() {
    geo ||= geometry();
    exLights ||= LIGHTS.createAircraftLights(geo, SPEC, { TEST });
    stats.verts = geo.v.length / geo.stride;
    counts ||= new Int32Array(geo.meshes.length); starts ||= new Int32Array(geo.meshes.length);
    // (the two programs share the attributes' places, so one vertex array serves both)
    const locs = [...geo.attribs.map(([n]) => n), ...INST.map(([n]) => n)];
    prog = program(gl, PLANE_VS, PLANE_FS, locs);
    progFar = program(gl, PLANE_VS, PLANE_FS.replace("#version 300 es", "#version 300 es\n#define FAR 1"), locs);
    progTag = program(gl, TAG_VS, TAG_FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = (planeVb = gl.createBuffer()), ib = (planeIb = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    for (const [name, size, off] of geo.attribs) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, geo.stride * 4, off * 4); gl.vertexAttribDivisor(loc, 0);
    }
    // the liveries' and models' table for the paint (a float texture, read texel by texel)
    palTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, geo.table.w, geo.table.h, 0, gl.RGBA, gl.FLOAT, geo.table.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.ix, gl.STATIC_DRAW);
    instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name] of INST) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    tagBuf = gl.createBuffer(); tagIdx = gl.createBuffer();
  }

  /* ---------- the badges: the callsign in the airline's colour, above the model, from mid zoom ---------- */
  // (drawn at twice the size on sharp screens, where a badge is shown at two or three device pixels per CSS pixel: AS)
  const AS = Math.min(devicePixelRatio || 1, 2) >= 1.5 ? 2 : 1, SW = 128 * AS, SH = 32 * AS, COLS = 8, ROWS = 32, slots = new Map();
  let atlas = null, atlasTex = null, atlasDirty = false, tagV = new Float32Array(64 * 32), slotUse = 0, groups = [];
  const more = new Map();   // the "+3" badges, one per count
  function slotFor(p) {
    const sos = p.sq === "7700";
    if (p.slot >= 0 && slots.get(p.slot)?.hex === p.hex && slots.get(p.slot)?.label === p.label && slots.get(p.slot)?.sos === sos) { slots.get(p.slot).seen = ++slotUse; return p.slot; }
    let slot = -1;
    if (slots.size < COLS * ROWS) slot = slots.size;
    else { let old = Infinity; for (const [k, v] of slots) if (v.seen < old) { old = v.seen; slot = k; } }
    slots.set(slot, { hex: p.hex, label: p.label, seen: ++slotUse, sos });
    if (!atlas) { atlas = document.createElement("canvas"); atlas.width = SW * COLS; atlas.height = SH * ROWS; }
    const g = atlas.getContext("2d"), x = (slot % COLS) * SW, y = Math.floor(slot / COLS) * SH;
    g.clearRect(x, y, SW, SH);
    g.font = `700 ${22 * AS}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    const w = Math.min(SW - 2 * AS, Math.ceil(g.measureText(p.label).width) + 16 * AS);
    p.tagW = w;
    // (squawking 7700, a general emergency: the rim red)
    g.fillStyle = sos ? "#E0242B" : "#0A121E"; rr(g, x + AS, y + AS, w, SH - 2 * AS, 6 * AS); g.fill();
    g.fillStyle = p.colour; rr(g, x + 3.5 * AS, y + 3.5 * AS, w - 5 * AS, SH - 7 * AS, 4 * AS); g.fill();
    g.fillStyle = inkOn(p.colour); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(p.label, x + AS + w / 2, y + SH / 2 + AS, w - 8 * AS);
    atlasDirty = true;
    p.slot = slot;
    return slot;
  }
  const badgeLayer = {
    id: "aircraft-badges", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 9 || !drawn.length || !progTag) { groups = []; return; }
      // (a badge only where it does not cover another: those in the air first, then the ones shown last frame, so the
      // set does not flicker as they move. Aircraft on the ground whose badge has no room join the nearest shown badge
      // of one on the ground as a "+3" beside it, the crowd at a gate; a tap on that zooms in until they part)
      const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, placed = [], ground = [];
      // (sc: CSS pixels per atlas pixel; flying along the other aircraft's badges a size smaller, the view is full enough)
      const sc = ((z < 11 ? 0.62 : 0.72) * (rideHex ? 0.8 : 1)) / AS, hh = (SH * sc) / 2 - 1, lift = 22 * (rideHex ? 0.8 : 1), pad = 3;
      const free = (r) => r[0] >= -40 && r[2] <= W + 40 && !placed.some((q) => r[0] < q[2] + pad && r[2] + pad > q[0] && r[1] < q[3] + pad && r[3] + pad > q[1]);
      const list = drawn.slice().sort((a, b) => (b.p.base.air - a.p.base.air) || ((b.p.tagOn ? 1 : 0) - (a.p.tagOn ? 1 : 0)) || (a.p.hex < b.p.hex ? -1 : 1));
      let n = 0;
      groups = [];
      if (tagV.length < list.length * 64) tagV = new Float32Array(list.length * 96);
      const quad = (d, slot, w, dx, a) => {
        const hw = (w * sc) / 2;
        const u0 = ((slot % COLS) * SW + AS) / atlas.width, u1 = ((slot % COLS) * SW + AS + w) / atlas.width;
        const v0 = (Math.floor(slot / COLS) * SH) / atlas.height, v1 = (Math.floor(slot / COLS) * SH + SH) / atlas.height;
        let i = n * 32;
        for (const [ox, oy, u, v] of [[dx - hw, -hh - lift, u0, v0], [dx + hw, -hh - lift, u1, v0], [dx + hw, hh - lift, u1, v1], [dx - hw, hh - lift, u0, v1]]) {
          tagV[i] = d.sx; tagV[i + 1] = d.sy; tagV[i + 2] = 0; tagV[i + 3] = ox; tagV[i + 4] = oy; tagV[i + 5] = u; tagV[i + 6] = v; tagV[i + 7] = a; i += 8;
        }
        n++;
      };
      for (const d of list) {
        const px = ((d.sx + 1) / 2) * W, py = ((1 - (d.tsy ?? d.sy)) / 2) * H;
        d.px = px; d.py = py;
        // (none on the aircraft flown along with: the camera is right behind it)
        if (d.p.hex === rideHex) continue;
        // (nor on the one drawn as the page element far out, also while it comes in: that carries its callsign itself)
        if (d.mk > 0) continue;
        const slot = slotFor(d.p), w = d.p.tagW || 80, hw = (w * sc) / 2;
        const r = [px - hw, py - lift - hh, px + hw, py - lift + hh];
        if (!free(r)) { d.p.tagOn = false; if (!d.p.base.air) ground.push(d); continue; }
        placed.push(r); d.p.tagOn = true;
        quad(d, slot, w, 0, d.p.alpha);
        d.tag = [r[0], r[1] - hh, r[2], r[3] + hh];
        if (!d.p.base.air) groups.push({ d, r, more: [] });
      }
      // (each crowded one to the nearest shown badge on the ground within a thumb's reach of it)
      for (const d of ground) {
        let best = null, bd = 90;
        for (const g of groups) { const dd = Math.hypot(g.d.px - d.px, g.d.py - d.py); if (dd < bd) { bd = dd; best = g; } }
        if (best) best.more.push(d);
      }
      groups = groups.filter((g) => g.more.length);
      for (const g of groups) {
        const k = "+" + g.more.length;
        let q = more.get(k);
        if (!q) more.set(k, (q = { hex: k, label: k, colour: "#26344A", slot: -1 }));
        const slot = slotFor(q), w = q.tagW || 40, bw = (w * sc) / 2, dx = (g.r[2] - g.r[0]) / 2 + pad + 1 + bw;
        const r = [g.d.px + dx - bw, g.r[1], g.d.px + dx + bw, g.r[3]];
        if (!free(r)) { g.rect = null; continue; }
        placed.push(r); g.rect = [r[0], r[1] - hh, r[2], r[3] + hh];
        quad(g.d, slot, w, dx, g.d.p.alpha);
      }
      if (!n) return;
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      if (!atlasTex) {
        atlasTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        atlasDirty = true;
      } else gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      if (atlasDirty) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        // (shrunk to half or less on screen: mipmaps, or the letters shimmer)
        if (AS > 1) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
        atlasDirty = false;
      }
      gl.useProgram(progTag.p);
      // (CSS pixels to clip space by the canvas's own size: the map draws at most two device pixels per CSS pixel, so on
      // a phone with three the device pixel ratio made every badge half as big again as meant)
      const cw = map.getCanvas().clientWidth || 1, ch = map.getCanvas().clientHeight || 1;
      gl.uniform2f(progTag.u.u_px, 2 / cw, 2 / ch);
      gl.uniform1i(progTag.u.u_tex, 0);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, tagBuf); gl.bufferData(gl.ARRAY_BUFFER, tagV.subarray(0, n * 32), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tagIdx);
      if (n > tagCap) {
        tagCap = Math.max(64, n * 2);
        const ix = new Uint16Array(tagCap * 6);
        for (let k = 0; k < tagCap; k++) { const a = k * 4; ix.set([a, a + 1, a + 2, a, a + 2, a + 3], k * 6); }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      }
      for (const [name, size, off] of [["a_pos", 3, 0], ["a_off", 2, 3], ["a_uv", 2, 5], ["a_alpha", 1, 7]]) {
        const loc = progTag.a[name];
        if (loc == null || loc < 0) continue;
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off * 4);
      }
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
    },
  };

  // the next frame: while aircraft are in view about 30 a second (60 if chosen), but never more often than they move a
  // pixel (far out a jet crosses a pixel in a quarter second or more); to save power at most 10 a second. None while
  // none is in view: the readings ask for a frame when they come
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  function pace(count, pxPerSec) {
    if (!count || nextFrame || document.hidden) return;
    let ms = fpsMode === "60" ? 1000 / 60 : 1000 / 30;
    // (slow on screen, far out: fewer frames, but never under 10 a second, so they still glide instead of stepping)
    // (nothing moving on screen, all parked: ten a second, as slow ones far out)
    ms = Math.max(ms, Math.min(100, pxPerSec > 0 ? 1000 / pxPerSec : 100));
    if (fpsMode === "eco" || calm.matches) ms = Math.max(ms, 100);
    nextFrame = setTimeout(() => { nextFrame = 0; if (!document.hidden) map.triggerRepaint(); }, Math.max(0, ms - 4));
  }

  map.addLayer(modelLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(badgeLayer);
  // (the badges stay the top layer: the blips, stations and other layers added after the aircraft started would
  // otherwise lie over them, a station's symbol over a badge, a café's blip over a "+3")
  map.on("styledata", () => {
    try {
      if (!map.getLayer(badgeLayer.id)) return;
      // (in the 3D cockpit its deck is the top layer and the badges right under it: seen through the windows only. Moved
      // only when not already in that exact place: with any third layer on top it moved on every change of the style,
      // each move one more change, and the page hung while looking round in the cockpit)
      const order = map.getLayersOrder(), i = order.indexOf(badgeLayer.id), deck = map.getLayer("cockpit3d") ? "cockpit3d" : null;
      if (deck ? order[i + 1] !== deck : i !== order.length - 1) map.moveLayer(badgeLayer.id, deck || undefined);
    } catch { /* the style is being replaced */ }
  });

  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, () => { lastInput = performance.now(); if (!pollTimer && !busy) schedule(0); });
  // a view somewhere else (a jump, a search): read at once, not after the pause
  map.on("moveend", () => {
    const b = viewBox();
    // (or no reading under way at all: zoomed in from too far out, the readings had stopped)
    if (!want || b[0] < want[0] || b[2] > want[2] || b[1] < want[1] || b[3] > want[3] || (!pollTimer && !busy)) schedule(150);
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { schedule(0); map.triggerRepaint(); } });
  schedule(0);

  // a tap: the nearest aircraft (its model or its badge) within a finger's width
  function nearest(point) {
    if (!on || !drawn.length) return null;
    const reach = matchMedia("(pointer: coarse)").matches ? 28 : 18;
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight;
    // (a "+3" beside a badge: in on the crowd, until there is room for each of their badges)
    for (const g of groups) {
      const r = g.rect;
      if (!r || point.x < r[0] || point.x > r[2] || point.y < r[1] || point.y > r[3]) continue;
      const all = [g.d, ...g.more].map((d) => [d.p.pose.lon, d.p.pose.lat]);
      const b = all.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
      map.fitBounds(b, { padding: 120, maxZoom: Math.max(17, map.getZoom() + 1), duration: 700 });
      return true;
    }
    let best = null, bd = reach;
    for (const d of drawn) {
      const px = ((d.sx + 1) / 2) * W, py = ((1 - d.sy) / 2) * H;
      let dd = Math.hypot(px - point.x, py - point.y);
      if (d.tag && point.x >= d.tag[0] && point.x <= d.tag[2] && point.y >= d.tag[1] && point.y <= d.tag[3]) dd = 0;
      if (dd < bd) { bd = dd; best = d.p; }
    }
    return best;
  }
  function hit(point) {
    const best = nearest(point);
    if (best) onTap(best.hex);
    return !!best;
  }
  // the pointer resting on an aircraft (a mouse, not a finger): its details asked for ahead of a click
  let hoverAt = 0, hovered = null;
  map.on("mousemove", (e) => {
    const now = performance.now();
    if (now - hoverAt < 150) return;
    hoverAt = now;
    const p = nearest(e.point);
    if (p && p.hex !== hovered) onHover(p.hex);
    hovered = p?.hex ?? null;
  });
  function get(hex) {
    const p = planes.get(hex);
    if (!p || !p.pose) return null;
    // (its route as the relay worked it out ahead: both airports with their places, or none that fits ("-"), or not
    // known yet (""); its take-off as seen by the relay and the landing it expects, in the relay's seconds)
    const [f, t] = p.rt && p.rt !== "-" ? p.rt.split("-") : [];
    const place = (icao) => (apInfo.has(icao) ? { icao, ...apInfo.get(icao) } : null);
    const route = f && place(f) && place(t) ? { from: place(f), to: place(t) } : null;
    // (the landing played on after its readings stopped (see rideCoast): on the ground at the speed it is drawn with)
    // (and the one flown along with drawn on the runway after its touchdown while the readings still say "in the air":
    // the strip said "Reiseflug, 580 ft" for the 15 s of its roll-out drawn behind them)
    const co = GROUND?.coastOf?.(p) || p.coastRw || null, down = !!co || (p.hex === rideHex && p.base.air && p.tdT != null && p.pose.h < 0.5);
    return { hex, cs: p.cs, t: p.t, r: p.r, cls: p.cls, model: p.model, st: p.st, alt: down ? null : p.alt, gs: down ? Math.round(((p.vh || 0) / KT) * 10) / 10 : p.gsKt,
      vr: down ? 0 : p.vrFpm, trk: down ? Math.round(((p.hdg % 360) + 360) % 360) : p.base.trk, ground: down ? true : !p.base.air, coast: !!co,
      lat: p.pose.lat, lon: p.pose.lon, colour: p.colour, label: p.label, age: Date.now() - p.seen, real: p.real,
      route, routeKnown: p.rt === "-" || !!route, airline: (p.cs || p.owner || p.lastCs) ? alInfo.get((p.cs || p.owner || p.lastCs).slice(0, 3)) || null : null,
      lastCs: p.cs ? null : p.lastCs || null, lastCsT: p.cs ? null : p.lastCsT || null, owner: p.owner || null, squawk: p.sq || null,
      // (another airline flying the airframe: a wet lease, whose aircraft it is)
      operator: p.owner && /^[A-Z]{3}\d/.test(p.cs || "") && p.cs.slice(0, 3) !== p.owner ? alInfo.get(p.owner) || p.owner : null, prop: p.spec.eng === "prop" || p.spec.kind !== "jet",
      dep: p.dep ? { t: p.dep, est: !!p.depEst } : null, eta: p.eta || null, usual: p.usual || null, relayOffset: offset ?? 0,
      goAround: performance.now() - (p.goAround ?? -1e9) < 90000,
      // (the runway logic's verdict while it holds the aircraft: "app" landing, "out" rolling out, "to" taking off, "climb")
      rwMode: p.rw?.target ? p.rw.mode : null };
  }
  // (?test: every aircraft, and where those drawn are on screen)
  if (TEST) window.__aircraft = () => {
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, at = new Map(drawn.map((d) => [d.p.hex, [((d.sx + 1) / 2) * W, ((1 - d.sy) / 2) * H]]));
    return [...planes.values()].map((p) => ({ hex: p.hex, cs: p.cs, cls: p.cls, t: p.t, model: p.model, st: p.st, pose: p.pose, hdg: p.hdg, trk: p.base?.trk, gs: p.base?.gs,
      pitch: p.pitch, roll: p.roll, gear: p.gear, elev: p.elev, rud: p.rud, ail: p.ail, air: p.base?.air, rw: p.rw ? { ref: p.rw.r.ref, icao: p.rw.r.ap.icao, hd: p.rw.r.hd, mode: p.rw.mode, K: p.rw.K, s: p.onRw?.s, x: p.onRw?.x } : null,
      screen: at.get(p.hex) || null, vh: p.vh, rev: p.rev, spoiler: p.spoiler, net: !!p.gr?.active, coast: GROUND?.coastOf?.(p) || p.coastRw || null, rs: p.rs || null }));
  };
  return {
    hit, get,
    show(v) { on = v; if (v) schedule(0); else { clearTimeout(pollTimer); pollTimer = 0; clear(); } map.triggerRepaint(); },
    fps(mode) { fpsMode = mode; map.triggerRepaint(); },
    // (flying along with an aircraft: the relay reads its area before others; null ends it)
    ride(hex) { rideHex = hex || null; useRide(rideHex); schedule(0); },
    // (flying along: whether readings are still to be played, the landing is played on after they stopped, and whether
    // that has come to its stop; null for any other aircraft. See rideState)
    rideState(hex) { const p = planes.get(hex); return hex && hex === rideHex && p?.rs ? { ...p.rs } : null; },
    // (the aircraft followed in app.js, or null: seen through the houses that hide it)
    xray(hex) { xrayHex = hex || null; map.triggerRepaint(); },
    // (the aircraft whose card is open, or null)
    select(hex) { const was = selHex; selHex = hex || null; if (selHex !== was) { schedule(0); map.triggerRepaint(); } },
    // (read only, for the departure's sounds in flying along, site/departure.mjs: where on its airport's taxiway network
    // the drawn aircraft is and where its latest reading is (a little ahead on the ground), the runway end that reading
    // is on, facing its way, and what the network made of the readings: pushed back, lined up, a take-off roll)
    groundOf(hex) {
      const p = planes.get(hex), ap = p?.near;
      if (!p?.pose || !p.base || !ap) return null;
      const st = p.gr || {}, at = (lat, lon) => GROUND?.edgeAt?.(ap.icao, lat, lon) || null;
      // (pushed back, from the readings themselves too: moving slowly against the heading the reading reports; kept
      // for 20 s. The network's own flag is set only where it has the aircraft on a stand's lead-in)
      const b = p.base, m = (p.depPush ??= { t0: null, lat: 0, lon: 0, at: -1e9 });
      if (b.t0 !== m.t0) {
        if (m.t0 != null && !b.air && b.gs > 0.3 && b.gs < 4 && b.rtrk != null) {
          const dx = (b.lon - m.lon) * ap.kx, dy = (b.lat - m.lat) * ap.ky, mv = Math.hypot(dx, dy);
          if (mv > 1.5 && Math.abs(((Math.atan2(dx, dy) / R - b.rtrk + 540) % 360) - 180) > 120) m.at = b.t0;
        }
        Object.assign(m, { t0: b.t0, lat: b.lat, lon: b.lon });
      }
      const end = (lat, lon, trk) => {
        const x = (lon - ap.lon) * ap.kx, y = (lat - ap.lat) * ap.ky;
        let best = null;
        for (const d of ap.dirs) {
          const s = (x - d.ax) * d.ux + (y - d.ay) * d.uy, c = Math.abs((x - d.ax) * d.vx + (y - d.ay) * d.vy);
          if (s < -60 || s > d.L + 60 || c > d.w / 2 + 25) continue;
          const off = Math.abs(((trk - d.hd + 540) % 360) - 180);
          if (off < 50 && (!best || off < best.off)) best = { d, off };
        }
        if (!best) return "";
        // (of "11/29" the end it faces: the number nearest its heading in tens of degrees)
        const parts = best.d.ref.split("/"), hd = best.d.hd / 10;
        return parts.sort((m, n) => Math.abs((((parseInt(m) - hd) % 36) + 54) % 36 - 18) - Math.abs((((parseInt(n) - hd) % 36) + 54) % 36 - 18))[0] || "";
      };
      return { icao: ap.icao,
        ends: [...new Set(ap.dirs.flatMap((d) => d.ref.split("/")))],
        here: at(p.pose.lat, p.pose.lon), ahead: at(p.base.lat, p.base.lon), rwAhead: end(p.base.lat, p.base.lon, p.base.trk ?? p.hdg),
        push: !!st.keys?.at(-1)?.rev || b.t0 - m.at < 20, lined: !!st.catchUp,
        // (the take-off roll: the network's own finding, or the runway logic's take-off once its reading runs faster than
        // 12 m/s; that logic's "to" alone also covers lining up and standing)
        roll: !!st.roll || (p.rw?.mode === "to" && (p.base.gs ?? 0) > 12), delay: GROUND?.delay?.(p, relayNow()) ?? 0 };
    },
    // (an aircraft's route over the map: { hex, trail (the relay's), to: { lat, lon } or null }; null takes it away)
    showRoute,
    // (where an aircraft is drawn right now, moved on from the last frame by the speed it is drawn with: for a camera
    // that follows it without lagging a frame behind; heading, pitch, height drawn, length)
    // (now: the display frame's time; never before the poses' last time, which a frame drawn just before may have set)
    step(now) { now = Math.max(now, lastPoseAt); poses(now); stepped = true; stepAt = now; },
    // (flying along a long route the camera goes far out: the aircraft still drawn and read there; null: as started)
    setMinZoom(z) { minZoom = z ?? minZoom0; },
    // (at: the moment the poses were stepped to (step(now)): the pose exactly as the layer draws it. Moved on to the clock's
    // reading instead, the camera stood ahead of the model by the time the step itself took, a few centimetres to a few
    // decimetres at cruise with the clock's ticks, different every frame: the aircraft jiggled along its path, most
    // seen from the side, where that path runs across the screen)
    poseNow(hex, at) {
      const p = planes.get(hex);
      if (!p?.pose || !p.free) return null;
      const dt = Math.max(0, Math.min(0.1, ((at ?? performance.now()) - lastPoseAt) / 1000)), F = p.free, cl = Math.cos(p.pose.lat * R);
      return { lat: p.pose.lat + ((F.vn || 0) * dt) / 111320, lon: p.pose.lon + ((F.ve || 0) * dt) / (111320 * cl), h: p.pose.h + (F.vz || 0) * dt,
        drawnH: drawnHeight(p.pose.h + (F.vz || 0) * dt), hdg: p.hdg + (F.om || 0) * dt, pitch: p.pitch, roll: p.roll, v: Math.hypot(F.ve || 0, F.vn || 0), L: p.spec.L,
        scale: lastScale.get(hex) || 1, alpha: p.alpha ?? 1, air: !!p.base?.air && !(GROUND?.coastOf?.(p) || p.coastRw), gear: p.gear ?? 1, gearDown: p.gearDown ?? true, gearT: p.gearT ?? null, steer: p.steer ?? 0,
        flap: p.flap ?? null, flapDetent: p.flapDetent ?? null, spoiler: p.spoiler ?? null, rev: p.rev ?? null, yawRate: p.om ?? 0 };
    },
    // (the aircraft flown along with in the cockpit view: not drawn, the camera is inside it)
    hide(hex) { hidden = hex || null; map.triggerRepaint(); },
    // the line from each aircraft down to its shadow, drawn or not: over land with its height (site/realistisch.mjs)
    // a straight line down ends in a slope or under a ridge
    groundLine(on) { if (noLine === !on) return; noLine = !on; map.triggerRepaint(); },
    sources: () => sources,
    colour: airlineColour, ink: inkOn,
    ok: () => Date.now() - lastOk < 30000,
    // (how many answers the relay has given so far: "gone" only counts once fresh answers came without it)
    answers: () => okN,
  };
}

/* ---------- shaders ---------- */
// one corner of a model: in its own metres (x forward, y left, z up; the origin on the ground under the main gear),
// banked (roll about x), pitched (about y), turned to its heading (i_dir: east and north of its nose) and moved to its
// place (i_pos: Mercator, relative to the middle of the view; i_s: Mercator units per model metre, already enlarged far
// out; on the globe i_pos is on the unit sphere, i_s in its units, and east, north and up are those at i_ll, its
// longitude and latitude, see place()). The gear (material 8) folds to its bay (a_o) as i_h goes to 0; a propeller or rotor disc (9) carries its own
// flat coordinates and blade count in a_o. The shadow is a quad stretched to the wings' width (i_att.x); the line down
// to the shadow a unit box stretched to the height (i_h). The outline pass pushes every corner out along its normal and
// paints it in ink (not the gear, not the discs)
const PLANE_VS = `#version 300 es
uniform mat4 u_matrix; uniform float u_outline; uniform float u_pxm; uniform float u_sep;
uniform float u_globe; uniform mat4 u_flat; uniform vec2 u_morg;
in vec3 a_p; in vec3 a_n; in float a_m; in vec3 a_o; in vec4 a_z;
in vec3 i_pos; in vec2 i_dir; in float i_s; in vec2 i_att; in vec4 i_col; in float i_h; in float i_ph; in vec2 i_x; in vec3 i_ll; in float i_lv; in vec4 i_ms;
out vec3 v_n; out vec3 v_c; out float v_a; out float v_m; out float v_z; out vec2 v_uv; out float v_bl; out vec4 v_q; flat out int v_lv;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
${GEAR_GLSL}
${SURF_GLSL}
// a point L east, north and up of i_pos (in i_pos's units) on the screen. Flat: Mercator (y to the south). On the
// globe: along east, north and up at i_ll on the unit sphere; while the globe turns into the flat map (u_globe between
// 0 and 1) blended with the same point on the flat map (Mercator units are the sphere's over 2 pi cos(latitude); i_ll.z
// the height of i_pos), as MapLibre blends its tiles
${LIGHTS.PLACE_GLSL}
void main() {
  vec3 p = a_p, n = a_n;
  v_m = a_m; v_uv = a_p.xy; v_bl = 0.0; v_z = 0.0;
  v_c = i_col.rgb; v_a = i_col.a;
  vec2 f = i_dir, l = vec2(-i_dir.y, i_dir.x);
  if (a_m > 9.5 && a_m < 10.5) {
    // a piece of a route: from i_pos along i_dir for i_s, i_att.x wide, rising i_att.y; dashed when i_h is 1, its
    // length so far i_ph (for the dashes to run on from piece to piece)
    vec2 side = vec2(-i_dir.y, i_dir.x);
    v_z = i_ph + p.x * i_s; v_bl = i_h; v_n = vec3(0.0, 0.0, 1.0); v_m = 10.0;
    gl_Position = place(vec3(i_dir * (p.x * i_s) + side * (p.y * i_att.x), i_att.y * p.x));
    return;
  }
  if (a_m > 6.5 && a_m < 7.5) {
    // the line from the ground up to the aircraft
    v_z = p.z * i_h; v_n = vec3(0.0, 0.0, 1.0);
    gl_Position = place(vec3(p.x * i_s, p.y * i_s, p.z * i_h));
    if (u_sep > 0.5) gl_Position.z = 0.97 * gl_Position.w;
    return;
  }
  if (a_m > 4.5 && a_m < 5.5) {
    // (the shadow: the model's outline from above, in its own metres on the ground, spread by i_att.x; a_n.z its
    // strength there: a rotor's disc is fainter than the body)
    vec2 en = (f * p.x + l * p.y) * i_att.x;
    v_n = a_n;
    gl_Position = place(vec3(en * i_s, 0.0));
    // (layered: under every plane)
    if (u_sep > 0.5) gl_Position.z = 0.97 * gl_Position.w;
    return;
  }
  if (u_outline > 0.5 && (a_m > 7.5 && a_m < 9.5 || a_m > 13.5 && a_m < 18.5)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  // (the gear: legs, bogies and doors as it comes up and goes down, see GEAR_GLSL in site/aircraft-shapes.mjs)
  bool gear = a_m > 7.5 && a_m < 8.5;
  if (gear) { gearMove(p, n, v_m, a_o, a_z, i_h, i_x.x, i_x.y); }
  if (a_m > 8.5 && a_m < 9.5) { v_uv = a_o.xy; v_bl = a_o.z; v_z = i_ph; }
  // (the paint's coordinates and the livery, see site/aircraft-shapes.mjs)
  // (the wing's moving parts and the reversers' sleeves, see SURF_GLSL: painted as the wing, the sleeve as its nacelle)
  bool ms = a_m > 13.5 && a_m < 20.5;
  if (ms) surfMove(p, n, v_m, a_o, a_z, i_ms);
  v_q = gear ? vec4(0.0) : ms && (a_m < 17.5 || a_m > 18.5 && a_m < 19.5) ? vec4(0.5, 0.5, 0.0, 0.0) : a_z; v_lv = int(i_lv + 0.5);
  mat3 att = ry(-i_att.x) * rx(i_att.y);
  // (the outline about a pixel and a half wide, whatever the model's size, along the corner's normal averaged over
  // the faces that meet there, so the outline is one closed hull)
  // (the elevators and the rudder carry their hinge in a_o: pushed out along their own normal)
  if (u_outline > 0.5) p += (a_m > 18.5 && a_m < 20.5 ? n : a_o) * 1.5 * u_pxm / i_s;
  p = att * p; n = att * n;
  vec2 en = f * p.x + l * p.y;
  vec2 ne = f * n.x + l * n.y;
  v_n = vec3(ne, n.z);
  if (u_outline > 0.5) v_m = -1.0;
  // (close in, two planes standing over each other at a gate (drawn larger than they are, and their positions a
  // little off) have their wings at the same height, and the two fought over those pixels: each is lifted by its own
  // fraction of a metre, so one is always above)
  // (close up a little lift per aircraft keeps two in the same place from flickering through each other; only in the air,
  // on the ground it made them hover a metre or two over the runway)
  float lift = u_sep > 0.5 || i_ll.z * 6378137.0 < 5.0 ? 0.0 : fract(i_ph * 0.142857) * 1.5;
  gl_Position = place(vec3(en * i_s, (p.z + lift) * i_s));
  // (far out each plane is drawn many times its size, and two near each other then cut through one another in space,
  // a different part of each missing every frame as they move: there every plane gets its own thin layer of depth,
  // the higher one in front (a little spread for the same height), its own shape kept inside it, the outline just behind)
  if (u_sep > 0.5) {
    // (by height in steps of 300 m, and within a step by a number fixed per aircraft: two planes at the same flight
    // level keep their order, where a number from their positions swapped it as they moved and they flickered)
    float hm = floor(i_ll.z * 6378137.0 / 300.0) * 300.0 + fract(i_ph * 0.142857) * 299.0;
    float d = 0.9 - clamp(hm / 16000.0, 0.0, 1.0) * 0.8 - clamp(p.z / 40.0, -0.5, 0.5) * 4e-5 + (u_outline > 0.5 ? 4e-5 : 0.0);
    gl_Position.z = d * gl_Position.w;
  }
}`;
// the paint: the airline's livery, the windows, doors and cockpit windows (paint() in site/aircraft-shapes.mjs), lit by
// the sun from the north-east and high as on the vehicles; the shadow a soft dark patch, the line solid and faint; a propeller
// or rotor: its blades turning over a faint disc
const PLANE_FS = `#version 300 es
precision highp float; uniform float u_dash; uniform float u_time; uniform float u_noline;
in vec3 v_n; in vec3 v_c; in float v_a; in float v_m; in float v_z; in vec2 v_uv; in float v_bl; in vec4 v_q; flat in int v_lv; out vec4 o;
${PAINT_GLSL}
void main() {
  if (v_m < -0.5) { o = vec4(0.04, 0.07, 0.12, 1.0) * v_a; return; }
  int m = int(floor(v_m + 0.5));
  if (m == 5) { o = vec4(0.04, 0.07, 0.12, 1.0) * v_a * v_n.z; return; }
  // (the line down to the ground: solid and faint; dashed, its dashes slid along it with every change of zoom and
  // looked like falling rain)
  if (m == 7) { if (u_noline > 0.5) discard; o = vec4(v_c, 1.0) * v_a * 0.55; return; }
  if (m == 10) { if (v_bl > 0.5 && fract(v_z / max(u_dash * 1.8, 1e-12)) > 0.55) discard; o = vec4(v_c, 1.0) * v_a; return; }
  if (m == 9) {
    float r = length(v_uv);
    if (r > 1.0) discard;
    float nb = abs(v_bl), turn = v_bl > 0.0 ? 9.0 : 3.5;
    float a = atan(v_uv.y, v_uv.x) + u_time * turn + v_z;
    float fr = fract(a * nb / 6.2831853), d = min(fr, 1.0 - fr);
    if (d < 0.035 + 0.09 * (1.0 - r) || r < 0.12) { o = vec4(0.11, 0.12, 0.14, 1.0) * 0.9 * v_a; return; }
    o = vec4(0.5, 0.52, 0.55, 1.0) * 0.14 * v_a;
    return;
  }
  float gloss;
  o = vec4(paint(m, v_q, v_lv, v_c, normalize(v_n), gloss), 1.0) * v_a;
}`;
// (a badge: at its aircraft's place on the screen as the models' frame projected it, flat or on the globe)
const TAG_VS = `#version 300 es
uniform vec2 u_px; in vec3 a_pos; in vec2 a_off; in vec2 a_uv; in float a_alpha; out vec2 v_uv; out float v_alpha;
void main() {
  v_uv = a_uv; v_alpha = a_alpha;
  gl_Position = vec4(a_pos.xy + vec2(a_off.x, -a_off.y) * u_px, 0.0, 1.0);
}`;
const TAG_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_uv; in float v_alpha; out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_alpha; }`;

function program(gl, vs, fs, locs = null) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f);
  if (locs) locs.forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  // (the shaders go with the program: deleted with it in onRemove)
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
const hexCache = new Map();
function hex3(h) {
  let c = hexCache.get(h);
  if (!c) { c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); hexCache.set(h, c); }
  return c;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
