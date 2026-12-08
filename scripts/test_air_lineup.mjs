// Lining up and turning off: the drawn heading of an aircraft taxiing onto a runway for take-off and off it after a
// landing, on a real recording of adsb.fi answers (one JSON answer a line: { now, ac }), played through the page's own
// code (site/aircraft.mjs, site/ground.mjs, the airport's taxiway network where it has one, the world's runways) at 30
// frames a second, the relay's carried rows as the relay sends them. No browser. Per event:
// - line-up: from 20 s before the drawn aircraft comes onto the runway it takes off from (or onto one it then stands
//   or rolls on) to the lift-off; exit: from 25 s before it leaves the runway it landed on to 40 s after
// - "nose": the drawn heading against the way the drawn aircraft moves (over 2 m/s): along the taxiway's curve the
//   nose leads, never sideways
// - "line": on the runway's centreline (within 2 m), moving along it or standing there, the heading against the
//   runway's direction
// - the most it is off (degrees), how long over 10 degrees (s), and how fast the heading turns at most (deg/s)
// Exits 1 when an event breaks the limits (see LIM), unless --no-fail.
//   deno run -A scripts/test_air_lineup.mjs                (the made-up cases, see below; no recording needed)
//   deno run -A scripts/test_air_lineup.mjs REC.jsonl ICAO [--site DIR] [--fps 30] [--open 20] [--strips DIR]
//     [--only HEX] [--list] [--no-fail] [--label NAME] [--from S] [--to S] [--trace HEX:FROM:TO]
// --site: the page's modules from another checkout (to compare with main); the data always from this one
// --strips: per event a picture (jpg, through ImageMagick) of the drawn aircraft every second from above, with the
// runway, the network and the readings, and its heading error over time
import { normalise } from "../relay/air.mjs";

// Without arguments: made-up line-ups and exits, as adsb.fi would answer them, written to a temporary folder and each
// played through this script: at VIE with its network (onto 29 from taxiway A1 at its end, where OSM's way runs beside
// the line; off 34 by the way the network takes), and at Denver without one (onto 17L from a taxiway at right angles,
// off 16R at right angles). A reading every 3 s with its true heading, 2.5 m of scatter; the answers every 2 s. All
// four must keep to the limits, each with its event found
if (!Deno.args.length) {
  const { buildGraph, snap, route } = await import("../site/ground.mjs");
  const RW0 = (await import("../site/runways.mjs")).default;
  const DATA0 = new URL("../site/data/", import.meta.url), R0 = Math.PI / 180, FT0 = 0.3048, KT0 = 1852 / 3600;
  const world0 = [];
  for await (const f of Deno.readDir(new URL("runways/", DATA0))) if (/^-?\d+_-?\d+\.json$/.test(f.name)) world0.push(...JSON.parse(await Deno.readTextFile(new URL("runways/" + f.name, DATA0))));
  const apOf = (icao) => RW0.find((a) => a.icao === icao) || world0.find((a) => a.icao === icao);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  // a way as places (x, y metres from the airport), its corners rounded (a mean over 20 m), as [x, y, s] every metre
  const along = (pts) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum.at(-1), at = (s) => { s = Math.max(0, Math.min(L, s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; };
    const out = [];
    for (let s = 0; s <= L; s += 1) { let x = 0, y = 0; for (let k = -4; k <= 4; k++) { const q = at(s + k * 2.5); x += q[0]; y += q[1]; } out.push([x / 9, y / 9]); }
    return out;
  };
  // the truth along such a way: speed by distance (v(s), m/s), standing `stand` s at sStop, height by distance (h(s)),
  // sampled every 0.1 s: [t, x, y, h, heading, speed]
  const drive = (way, v, h, sStop = null, stand = 0) => {
    const out = [];
    let s = 0, t = 0, stood = 0;
    const hd = (i) => { const a = way[Math.max(0, i - 3)], b = way[Math.min(way.length - 1, i + 3)]; return (Math.atan2(b[0] - a[0], b[1] - a[1]) / R0 + 360) % 360; };
    while (s < way.length - 2) {
      const i = Math.floor(s), sp = sStop != null && s >= sStop && stood < stand ? 0 : v(s);
      out.push([t, way[i][0], way[i][1], h(s), hd(i), sp]);
      if (sp === 0) stood += 0.1;
      s += Math.max(sp, 0) * 0.1; t += 0.1;
      if (t > 900) break;
    }
    return out;
  };
  // adsb.fi answers from a truth: one every 2 s, the reading in it 0.3 to 1.5 s old, a new one every 3 s
  const answers = (ap, truth, hex, field) => {
    const kx = 111320 * Math.cos(ap.lat * R0), lines = [], t0 = 1.8e9;
    let last = null;
    for (let T = 3; T < truth.at(-1)[0]; T += 2) {
      const tr = Math.floor((T - 0.5) / 3) * 3, q = truth[Math.min(truth.length - 1, Math.round(tr * 10))], q1 = truth[Math.min(truth.length - 1, Math.round(tr * 10) + 10)];
      if (!last || last.tr !== tr) last = { tr, n: [rnd() * 2.5, rnd() * 2.5] };
      const lat = ap.lat + (q[2] + last.n[1]) / 111320, lon = ap.lon + (q[1] + last.n[0]) / kx, gnd = q[3] < 1;
      const a = { hex, type: "adsb_icao", flight: "TST" + hex.slice(-2) + "  ", t: "A320", category: "A3", lat, lon, gs: q[5] / KT0, seen_pos: T - tr, seen: T - tr,
        true_heading: Math.round(q[4] / 2.8125) * 2.8125, track: Math.round(q[4] * 10) / 10, alt_baro: gnd ? "ground" : Math.round((field + q[3]) / FT0), baro_rate: gnd ? 0 : Math.round(((q1[3] - q[3]) / FT0) * 60) };
      if (!gnd) a.alt_geom = Math.round((field + q[3]) / FT0 + 150);
      lines.push(JSON.stringify({ now: (t0 + T) * 1000, ac: [a] }));
    }
    return lines.join("\n") + "\n";
  };
  const local = (ap) => { const kx = 111320 * Math.cos(ap.lat * R0); return (lat, lon) => [(lon - ap.lon) * kx, (lat - ap.lat) * 111320]; };
  const rwOf = (ap, ref, end) => { const r = ap.rw.find((q) => q[5] === ref), xy = local(ap), A = xy(r[0], r[1]), B = xy(r[2], r[3]); const [P, Q] = end ? [B, A] : [A, B]; const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]); return { thr: P, u: [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], L }; };
  // speed by distance: taxi, slower into the turn onto the runway, the roll from where it stood
  const takeoff = (sLine) => (s) => (s < sLine - 60 ? 7 : s < sLine ? 3.5 : Math.min(78, Math.sqrt(9 + 2 * 2.2 * (s - sLine))));
  const climbH = (sLine) => (s) => { const v2 = 9 + 2 * 2.2 * (s - sLine); return v2 > 72 * 72 ? (Math.sqrt(v2) - 72) * 6 + (s - sLine - (72 * 72 - 9) / 4.4) * 0.12 : 0; };
  const cases = [];
  // VIE 29 from A1, with the network
  {
    const ap = apOf("LOWW"), G = buildGraph(JSON.parse(Deno.readTextFileSync(new URL("taxiways/LOWW.json", DATA0)))), r = rwOf(ap, "11/29", 1);
    const a = snap(G, 470, -54, 30), b = snap(G, r.thr[0] + r.u[0] * 2600, r.thr[1] + r.u[1] * 2600, 30);
    const way = along(route(G, a, b, 0, 135));
    // (where it is on the line: the first place within 2 m of it, and 30 m on)
    let sLine = way.findIndex((q) => Math.abs(-(q[0] - r.thr[0]) * r.u[1] + (q[1] - r.thr[1]) * r.u[0]) < 2) + 30;
    cases.push(["LOWW", "line-up", answers(ap, drive(way, takeoff(sLine), climbH(sLine), sLine, 20), "abc001", ap.m)]);
  }
  // VIE 34, off by the way the network takes to taxiway B
  {
    const ap = apOf("LOWW"), G = buildGraph(JSON.parse(Deno.readTextFileSync(new URL("taxiways/LOWW.json", DATA0)))), r = rwOf(ap, "16/34", 1);
    const td = [r.thr[0] + r.u[0] * 400, r.thr[1] + r.u[1] * 400], a = snap(G, td[0], td[1], 30, (Math.atan2(r.u[0], r.u[1]) / R0 + 360) % 360), b = snap(G, 690, 75, 30);
    const gw = route(G, a, b, a && G.edges[a.e].ux * r.u[0] + G.edges[a.e].uy * r.u[1] >= 0 ? 1 : -1, 100);
    const app = [[r.thr[0] - r.u[0] * 8000, r.thr[1] - r.u[1] * 8000], ...gw];
    const way = along(app), sTd = 8400;
    let sOff = way.findIndex((q, i) => i > sTd && Math.abs(-(q[0] - r.thr[0]) * r.u[1] + (q[1] - r.thr[1]) * r.u[0]) > 3);
    const v = (s) => (s < sTd ? 70 : Math.max(s < sOff ? 14 : 9, Math.sqrt(Math.max(0, 70 * 70 - 2 * 2 * (s - sTd)))));
    const h = (s) => (s < sTd ? (sTd - s) * Math.tan(3 * R0) * 0.95 : 0);
    cases.push(["LOWW", "exit", answers(ap, drive(way, v, h), "abc002", ap.m)]);
  }
  // Denver 17L from a taxiway at right angles, without a network
  {
    const ap = apOf("KDEN"), r = rwOf(ap, "17L/35R", 0), n = [-r.u[1], r.u[0]], T = r.thr;
    const p = (a, b) => [T[0] + r.u[0] * a + n[0] * b, T[1] + r.u[1] * a + n[1] * b];
    const pts = [p(20, 400), p(20, 40)];
    for (let k = 1; k <= 12; k++) { const th = (k / 12) * Math.PI / 2; pts.push(p(60 - 40 * Math.cos(th), 40 - 40 * Math.sin(th))); }
    pts.push(p(3200, 0));
    const way = along(pts), sLine = 400 - 40 + 63 + 30;
    cases.push(["KDEN", "line-up", answers(ap, drive(way, takeoff(sLine), climbH(sLine), sLine, 20), "abc003", ap.m)]);
  }
  // Denver 16R, off at right angles 2,300 m on, without a network
  {
    const ap = apOf("KDEN"), r = rwOf(ap, "16R/34L", 0), n = [r.u[1], -r.u[0]], T = r.thr;
    const p = (a, b) => [T[0] + r.u[0] * a + n[0] * b, T[1] + r.u[1] * a + n[1] * b];
    const pts = [p(-8000, 0), p(2300, 0)];
    for (let k = 1; k <= 12; k++) { const th = (k / 12) * Math.PI / 2; pts.push(p(2300 + 50 * Math.sin(th), 50 - 50 * Math.cos(th))); }
    pts.push(p(2350, 400));
    const way = along(pts), sTd = 8400, sOff = 10300;
    const v = (s) => (s < sTd ? 70 : s > sOff + 60 ? 9 : Math.max(s < sOff ? 13 : 10, Math.sqrt(Math.max(0, 70 * 70 - 2 * 1.6 * (s - sTd)))));
    const h = (s) => (s < sTd ? (sTd - s) * Math.tan(3 * R0) * 0.95 : 0);
    cases.push(["KDEN", "exit", answers(ap, drive(way, v, h), "abc004", ap.m)]);
  }
  const keep = Deno.env.get("LINEUP_KEEP"), dir = keep || (await Deno.makeTempDir({ prefix: "lineup-" }));
  if (keep) Deno.mkdirSync(keep, { recursive: true });
  let failed = 0;
  for (const [icao, kind, text] of cases) {
    const file = `${dir}/${icao}-${kind}.jsonl`;
    Deno.writeTextFileSync(file, text);
    const out = new Deno.Command(Deno.execPath(), { args: ["run", "-A", new URL(import.meta.url).pathname, file, icao, "--fps", "30", "--open", "0", "--list", "--label", `made-up ${icao} ${kind}`] }).outputSync();
    const txt = new TextDecoder().decode(out.stdout) + new TextDecoder().decode(out.stderr);
    const found = txt.split("\n").some((l) => l.includes(kind === "exit" ? " exit " : "line-up"));
    console.log(txt.split("\n").filter((l) => l.trim() && !/^ +(line-ups|exits|crossings)/.test(l) && l !== "ok").join("\n"));
    if (!out.success || !found) { failed++; console.log(`  FAILED: ${icao} ${kind}${found ? "" : " (no such event found)"}`); }
  }
  if (!keep) Deno.removeSync(dir, { recursive: true });
  console.log(failed ? `${failed} of ${cases.length} made-up cases FAILED` : `all ${cases.length} made-up cases ok`);
  Deno.exit(failed ? 1 : 0);
}

const args = Deno.args, opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const [REC, ICAO] = args;
const SITE = new URL(opt("--site", new URL("../site/", import.meta.url).pathname).replace(/\/?$/, "/"), "file:///");
const DATA = new URL("../site/data/", import.meta.url);
const A = await import(new URL("aircraft.mjs", SITE).href), GR = await import(new URL("ground.mjs", SITE).href);
const RUNWAYS = (await import(new URL("../site/runways.mjs", import.meta.url).href)).default;
const R = Math.PI / 180, FT = 0.3048;
const fps = Number(opt("--fps", "30")), step = 1 / fps, label = opt("--label", ""), ONLY = opt("--only", ""), STRIPS = opt("--strips", "");
const FROM = Number(opt("--from", "0")), TO = Number(opt("--to", "1e9"));
const TRACE = opt("--trace") ? opt("--trace").split(":").map((v, i) => (i ? Number(v) : v)) : null;
// limits per event: the nose against the way, and the heading on the centreline against the runway, at most LIM.max
// degrees off for at most LIM.over seconds over 10 degrees; the heading never turning faster than LIM.rate deg/s
const LIM = { max: 20, over: 1.0, rate: 35, off: 3 };
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// the runways: the map's 46, and the world's (all of them, as a page that has loaded them)
const world = [];
for await (const f of Deno.readDir(new URL("runways/", DATA))) if (/^-?\d+_-?\d+\.json$/.test(f.name)) world.push(...JSON.parse(await Deno.readTextFile(new URL("runways/" + f.name, DATA))));
let apts = A.prepareRunways(RUNWAYS);
if (A.addRunways) A.addRunways(apts, world); else apts = A.prepareRunways([...RUNWAYS, ...world]);
const AP = RUNWAYS.find((a) => a.icao === ICAO) || world.find((a) => a.icao === ICAO);
if (!AP) { console.log(`no runways for ${ICAO}`); Deno.exit(2); }
const field = AP.m ?? 0;
// (the taxiway network, where the airport has one)
let net = null;
try { net = JSON.parse(Deno.readTextFileSync(new URL(`taxiways/${ICAO}.json`, DATA))); } catch { /* none: a world airport */ }
const ground = GR.createGround((icao) => (icao === ICAO ? net : null));
A.useGround(ground);
ground.graphOf(ICAO);
await new Promise((r) => setTimeout(r, 20));
const G = net ? (await import("../site/ground.mjs")).buildGraph(net) : null;
const kx = 111320 * Math.cos(AP.lat * R), xy = (lat, lon) => [(lon - AP.lon) * kx, (lat - AP.lat) * 111320];
// the runways in metres from the airport: both ends, its direction (A to B), width
const RW = AP.rw.map(([la1, lo1, la2, lo2, w, ref, e1 = 0, e2 = 0]) => {
  const a = xy(la1, lo1), b = xy(la2, lo2), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  return { ref, a, b, L, ux, uy, w, e1, e2, hd: (Math.atan2(ux, uy) / R + 360) % 360 };
});
// (where a place lies to a runway: along from end a, across (signed))
const onRw = (r, x, y) => { const dx = x - r.a[0], dy = y - r.a[1]; return { s: dx * r.ux + dy * r.uy, x: -dx * r.uy + dy * r.ux }; };
function rwAt(x, y, pad = 0) {
  let best = null;
  for (const r of RW) {
    const q = onRw(r, x, y);
    if (Math.abs(q.x) < r.w / 2 + pad && q.s > -r.e1 - 60 && q.s < r.L + r.e2 + 60 && (!best || Math.abs(q.x) < Math.abs(best.x))) best = { r, ...q };
  }
  return best;
}

// playback, as scripts/test_air_real.mjs: the relay's store, a reading over 15 s old sent again as the relay does
const frames = Deno.readTextFileSync(REC).split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((j) => ({ t: (Number(j.now) > 1e12 ? j.now / 1000 : j.now), ac: j.ac || [] })).sort((a, b) => a.t - b.t);
const T0 = frames[0].t, pageOpen = T0 + Number(opt("--open", "20")), planes = new Map(), D = new Map();
const data = (hex) => D.get(hex) || D.set(hex, { hist: [], reads: [] }).get(hex);
let T = T0;
function stepTo(Tf) {
  while (T + step <= Tf + 1e-9) {
    T += step;
    for (const [hex, p] of planes) {
      A.advance(p, T, (T - T0) * 1000, step);
      if (!p.pose) continue;
      const [x, y] = xy(p.pose.lat, p.pose.lon);
      if (Math.hypot(x, y) > 8000 || p.pose.h > 300) { const d = D.get(hex); if (d?.hist.length) d.hist.push(null); continue; }
      // (the drawn time: real time less the delay in the air and on the network)
      const Td = T - (p.dly || 0) - (ground.delay ? ground.delay(p, T) : 0), why = p.grWhy ? Object.values(p.grWhy).reduce((a, b) => a + b, 0) : 0;
      data(hex).hist.push([T, x, y, p.pose.h, p.hdg, p.gr?.active ? 1 : 0, p.rw?.target ? p.rw.mode : "-", p.rw?.K ?? 0, p.base?.trk ?? 0, Td, why, JSON.stringify(p.grWhy || {})]);
      if (TRACE && TRACE[0] === hex && Deno.env.get("PATHAT") && Math.abs(T - T0 - Number(Deno.env.get("PATHAT"))) < step / 2 && p.gr?.active) { const g = p.gr; console.log("PATH", JSON.stringify(g.path.pts.slice(-14).map((q) => q.map((v) => Math.round(v)))), "len", g.path.len.toFixed(0), "s", g.s.toFixed(0), "keys", JSON.stringify(g.keys.slice(-8).map((k) => [+(k.t - T0).toFixed(1), Math.round(k.s), +k.v.toFixed(1), k.line != null ? Math.round(k.line) : null])), "tau", (g.tau - T0).toFixed(1), "end", JSON.stringify(g.end)); }
      if (TRACE && TRACE[0] === hex && T - T0 >= TRACE[1] && T - T0 <= TRACE[2]) {
        const g = p.gr, o = p.onRw, r0 = rwAt(x, y, 30), q = r0 ? r0 : null;
        console.log((T - T0).toFixed(1), "h", p.pose.h.toFixed(1), "xy", x.toFixed(1), y.toFixed(1), q ? `rw ${q.r.ref} s ${q.s.toFixed(0)} x ${q.x.toFixed(1)}` : "", "v", (p.vh || 0).toFixed(1), "hdg", p.hdg.toFixed(1),
          "base", p.base ? `trk ${p.base.trk.toFixed(0)} rtrk ${p.base.rtrk} gs ${p.base.gs.toFixed(1)} air ${p.base.air ? 1 : 0} age ${(T - p.base.t0).toFixed(1)}` : "",
          "rw", p.rw ? `${p.rw.mode} K ${p.rw.K.toFixed(2)} tg ${p.rw.target} wl ${(p.rw.wl ?? -1).toFixed(2)} fg ${p.rw.fromGround ? 1 : 0}` : "-",
          "free", p.free ? p.free.hdg.toFixed(0) + " @" + xy(p.free.lat, p.free.lon).map((v) => v.toFixed(0)).join(",") + " q" + (p.q?.length ?? 0) : "-", "old", p.old ? p.old.hdg.toFixed(0) : "-", "dly", (p.dly || 0).toFixed(1),
          g?.active ? `gr s ${g.s.toFixed(0)}/${g.path.len.toFixed(0)} v ${g.v.toFixed(1)} tau ${(T - g.tau).toFixed(1)} o ${g.oAt != null ? Math.hypot(g.ox, g.oy).toFixed(1) : "-"} j ${Math.hypot(g.jx || 0, g.jy || 0).toFixed(1)} rwS ${g.rwS ?? "-"} catch ${g.catchUp ? 1 : 0} roll ${g.roll ? 1 : 0} k.line ${g.keys[g.ki]?.line ?? "-"}` : "gr -", JSON.stringify(p.grWhy || {}));
      }
    }
  }
}
const store = new Map();
const raw0 = (hex, f) => f.ac.find((q) => q.hex === hex);
for (const f of frames) {
  if (f.t - T0 > TO) break;
  stepTo(f.t);
  for (const raw of f.ac) {
    const a = normalise(raw, f.t, "adsbfi");
    if (a) a.th = Number.isFinite(raw.true_heading) ? raw.true_heading : null;
    if (a && !(store.get(a.hex)?.pt > a.pt)) store.set(a.hex, a);
  }
  if (f.t < pageOpen || f.t - T0 < FROM) continue;
  for (const [hex0, a] of store) {
    const age = f.t - a.pt;
    if (age > (a.ground ? 90 : 15)) { if (age > 300) store.delete(hex0); continue; }
    if (ONLY && a.hex !== ONLY) continue;
    const carried = age > 15;
    let p = planes.get(a.hex);
    if (!p) { p = A.newPlane(a.hex); planes.set(a.hex, p); }
    const row = [a.hex, a.cs, a.t, a.r, Math.round(a.lat * 1e5) / 1e5, Math.round(a.lon * 1e5) / 1e5, a.ground ? null : a.alt == null ? null : Math.round(a.alt),
      a.gs == null ? null : Math.round(a.gs), a.trk == null ? null : Math.round(a.trk * 10) / 10, a.vr == null ? null : Math.round(a.vr), carried ? 0 : Math.round(age * 100) / 100, a.cls, "",
      G || RUNWAYS.some((q) => q.icao === ICAO) ? Math.round(field) : 0, Math.round(age * 10) / 10];
    const fresh = A.ingest(p, row, f.t, f.t, (f.t - T0) * 1000, apts);
    p.cs = a.cs || p.cs;
    if (fresh && !carried) { const [x, y] = xy(a.lat, a.lon); data(a.hex).reads.push([a.pt, x, y, (a.gs || 0) * 0.5144, a.trk, a.ground ? 1 : 0, a.th]); }
    if (TRACE && TRACE[0] === a.hex && f.t - T0 >= TRACE[1] - 30 && f.t - T0 <= TRACE[2]) { const [x, y] = xy(a.lat, a.lon), r0 = rwAt(x, y, 30); console.log("READ", (f.t - T0).toFixed(1), "pt", (a.pt - T0).toFixed(1), carried ? "carried" : fresh ? "fresh" : "same", a.ground ? "ground" : "air", "xy", x.toFixed(0), y.toFixed(0), r0 ? `rw ${r0.r.ref} s ${r0.s.toFixed(0)} x ${r0.x.toFixed(1)}` : "", "gs", ((a.gs || 0) * 0.5144).toFixed(1), "trk", a.trk, "track", raw0(a.hex, f)?.track, "th", raw0(a.hex, f)?.true_heading); }
  }
}
stepTo(frames.at(-1).t + 30);

// the events
const events = [];
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : "-");
for (const [hex, d] of D) {
  // (the drawn way in runs without a gap)
  const runs = [];
  let cur = [];
  for (const q of d.hist) { if (!q) { if (cur.length) runs.push(cur); cur = []; } else cur.push(q); }
  if (cur.length) runs.push(cur);
  for (const h of runs) {
    if (h.length < fps * 5) continue;
    const n = h.length, k = Math.max(1, Math.round(0.2 * fps));
    // per frame: the drawn speed and the way it moves (over 0.4 s), the runway it is on
    const mv = h.map((q, i) => {
      const a = h[Math.max(0, i - k)], b = h[Math.min(n - 1, i + k)], dt = b[0] - a[0], m = Math.hypot(b[1] - a[1], b[2] - a[2]);
      return { v: dt > 0 ? m / dt : 0, brg: m > 0.3 ? (Math.atan2(b[1] - a[1], b[2] - a[2]) / R + 360) % 360 : null };
    });
    const rws = h.map((q) => (q[3] < 0.5 ? rwAt(q[1], q[2], 10) : null));
    const rate = h.map((q, i) => (i ? Math.abs(wrap(q[4] - h[i - 1][4])) / (q[0] - h[i - 1][0]) : 0));
    // (the reading for a drawn place: of its readings on the ground within 40 s of the drawn time, the nearest to the
    // place, within 12 m; its true heading where it sent one. By place, not by time alone: on the network the drawn time
    // is moved on at a roll-out and wound on while standing, and the place it was read at is what the nose should
    // match there)
    const R0 = d.reads.filter((r) => r[5]);
    const truth = (t, x, y) => {
      let best = null, bd = 12;
      for (const r of R0) { if (Math.abs(r[0] - t) > 40) continue; const dd = Math.hypot(r[1] - x, r[2] - y); if (dd < bd) { bd = dd; best = r; } }
      return best && { th: best[6], x: best[1], y: best[2], v: best[3] };
    };
    const judge = (kind, i0, i1, r, dirKnown, iK = i0) => {
      let turn20 = 0, noseAt = 0, nose = 0, noseS = 0, line = 0, lineS = 0, turn = 0, overS = 0, onLine = 0, standS = 0, tru = 0, truS = 0, truN = 0, off = 0, hop = 0;
      const err = [];
      for (let i = Math.max(1, i0); i <= i1; i++) {
        const q = h[i], m = mv[i];
        // (in the air inside a time on the ground: a hop; counted, not judged)
        if (q[3] > 0.5) { if (!/take/.test(kind) || i < i1) hop++; err.push([q[0], null, null, null]); continue; }
        // (against the readings at the drawn time: the heading they send, and standing or rolling along the line, how far
        // off the line it is drawn where they are on it)
        const tr = truth(q[9], q[1], q[2]);
        let eT = null;
        if (tr?.th != null) { eT = Math.abs(wrap(q[4] - tr.th)); tru = Math.max(tru, eT); truN++; if (eT > 10) truS += step; }
        if (tr) {
          const ot = onRw(r, tr.x, tr.y), od = onRw(r, q[1], q[2]);
          // (standing there: lined up, waiting; rolling the drawn turn off or onto it may begin a little before)
          if (Math.abs(ot.x) < 6 && ot.s > -r.e1 && ot.s < r.L + r.e2 && tr.v < 1 && m.v < 0.5) off = Math.max(off, Math.abs(od.x));
        }
        // (and by time: standing on the runway's paving while its reading at the drawn time stands on the line, however
        // far along: lined up short of where it was read, or beside the line)
        if (m.v < 0.5) {
          const rt = R0.find((x) => Math.abs(x[0] - q[9]) < 2.5), od = onRw(r, q[1], q[2]);
          if (rt && rt[3] < 1 && Math.abs(onRw(r, rt[1], rt[2]).x) < 6 && Math.abs(od.x) < r.w / 2 + 10) off = Math.max(off, Math.abs(od.x));
        }
        let eN = null, eL = null;
        if (m.v > 2 && m.brg != null) eN = Math.abs(wrap(q[4] - m.brg));
        const o = onRw(r, q[1], q[2]);
        if (Math.abs(o.x) < 2 && o.s > -r.e1 - 30 && o.s < r.L + r.e2 + 30) {
          const fwd = r.hd, back = (r.hd + 180) % 360;
          if (m.v > 2 && m.brg != null) {
            const dir = Math.abs(wrap(m.brg - fwd)) < 90 ? fwd : back;
            if (Math.abs(wrap(m.brg - dir)) < 10) { eL = Math.abs(wrap(q[4] - dir)); onLine++; }
          } else if (m.v < 0.5) {
            standS += step;
            // (standing on the line: against the way it takes off, where known, else the nearer of the two)
            const dir = dirKnown ?? (Math.abs(wrap(q[4] - fwd)) < 90 ? fwd : back);
            if (standS > 2) { eL = Math.abs(wrap(q[4] - dir)); onLine++; }
          }
        } else standS = 0;
        if (eN != null) { if (eN > nose) { nose = eN; noseAt = q[0] - T0; } if (eN > 10) noseS += step; }
        if (eL != null) { line = Math.max(line, eL); if (eL > 10) lineS += step; }
        if ((eN ?? 0) > 10 || (eL ?? 0) > 10) overS += step;
        turn = Math.max(turn, rate[i]);
        if (rate[i] > 20) turn20 += q[0] - h[i - 1][0];
        err.push([q[0], eN, eL, eT]);
      }
      const modes = [...new Set(h.slice(i0, i1 + 1).map((q) => (q[5] ? "net" : q[6])))].join(",");
      events.push({ hex, cs: planes.get(hex)?.cs || hex, kind, ref: r.ref, t: h[i0][0] - T0, t1: h[i1][0] - T0, turn20, noseAt, nose, noseS, line, lineS, turn, overS, onLine, tru, truS, truN, off, hop, modes,
        iK, why: h[i1][10] > h[i0][10] ? JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(h[i1][11])).map(([k, v]) => [k, v - (JSON.parse(h[i0][11])[k] || 0)]).filter((e) => e[1]))) : "", h, i0, i1, r, err,
        net: h.slice(i0, i1 + 1).some((q) => q[5]), reads: d.reads.filter((x) => x[0] > h[i0][0] - 30 && x[0] < h[i1][0] + 5) });
    };
    // take-offs: the lift-off, the runway it lifted off from, back to where it came onto it
    const used = new Set();
    for (let i = 1; i < n; i++) {
      if (!(h[i][3] >= 0.5 && h[i - 1][3] < 0.5 && mv[i].v > 15)) continue;
      const r0 = rws[i - 1]?.r;
      if (!r0) continue;
      let j = i - 1;
      while (j > 0 && h[j - 1][3] < 0.5 && Math.abs(onRw(r0, h[j - 1][1], h[j - 1][2]).x) < r0.w / 2 + 10) j--;
      for (let u = j; u < i; u++) used.add(u);
      const dir = mv[i].brg;
      judge(j === 0 ? "takeoff (on the runway from the start)" : "line-up + take-off", Math.max(0, j - Math.round(20 * fps)), i, r0, dir, j);
    }
    // landings: the touchdown, on along that runway until it leaves it
    for (let i = 1; i < n; i++) {
      if (!(h[i][3] < 0.5 && h[i - 1][3] >= 0.5)) continue;
      const r0 = rws[i]?.r;
      if (!r0) continue;
      let j = i;
      while (j < n - 1 && h[j + 1][3] < 0.5 && Math.abs(onRw(r0, h[j + 1][1], h[j + 1][2]).x) < r0.w / 2 + 5) j++;
      for (let u = i; u <= j; u++) used.add(u);
      if (j >= n - 1) { judge("landing (no exit drawn)", i, j, r0, null); continue; }
      judge("exit", Math.max(i, j - Math.round(25 * fps)), Math.min(n - 1, j + Math.round(40 * fps)), r0, null, j);
      for (let u = j; u <= Math.min(n - 1, j + Math.round(40 * fps)); u++) used.add(u);
    }
    // onto a runway on the ground without a lift-off or landing here: lining up (staying on its line), or crossing it
    for (let i = 1; i < n; i++) {
      if (used.has(i) || !rws[i] || rws[i - 1] || h[i][3] > 0.5) continue;
      const r0 = rws[i].r;
      let j = i, line = 0;
      while (j < n - 1 && h[j + 1][3] < 0.5 && Math.abs(onRw(r0, h[j + 1][1], h[j + 1][2]).x) < r0.w / 2 + 10) { j++; if (Math.abs(onRw(r0, h[j][1], h[j][2]).x) < 3) line += step; }
      for (let u = i; u <= j; u++) used.add(u);
      judge(line > 5 ? "line-up (no take-off drawn)" : "crossing", Math.max(0, i - Math.round(20 * fps)), Math.min(n - 1, j + Math.round(10 * fps)), r0, null, i);
    }
  }
}
events.sort((a, b) => a.t - b.t);
const why = (e) => [e.nose > LIM.max && "nose", e.line > LIM.max && "line", e.overS > LIM.over && "over", e.turn > LIM.rate && "turn", e.off > LIM.off && "off", e.hop > 0 && "hop"].filter(Boolean);
const bad = (e) => why(e).length > 0;
console.log(`${label ? label + ": " : ""}${REC.split("/").pop()} ${ICAO}${G ? " (network)" : " (no network)"}, ${fps} fps, ${planes.size} aircraft, ${events.length} events`);
const show = args.includes("--list") ? events : events.filter(bad);
for (const e of show) {
  console.log(`  ${bad(e) ? "! " + why(e).join("+") : " "} ${e.hex} ${String(e.cs).padEnd(8)} ${e.kind.padEnd(28)} ${e.ref.padEnd(8)} ${e.t.toFixed(0).padStart(5)} s  nose max ${f1(e.nose).padStart(5)} at ${e.noseAt.toFixed(0)} (${f1(e.noseS)} s > 10)  line max ${f1(e.line).padStart(5)} (${f1(e.lineS)} s > 10, ${e.onLine} frames)  over 10: ${f1(e.overS)} s  turn max ${f1(e.turn)} deg/s | vs readings ${f1(e.tru)} (${f1(e.truS)} s > 10), off line ${f1(e.off)} m${e.hop ? `, HOP ${e.hop}` : ""} | ${e.modes}${e.why ? " " + e.why : ""}`);
}
const sum = (kinds) => {
  const L = events.filter((e) => kinds.some((k) => e.kind.startsWith(k)));
  if (!L.length) return "none";
  const mx = (f) => Math.max(...L.map(f)), sm = (f) => L.reduce((a, e) => a + f(e), 0);
  return `${L.length}: nose max ${f1(mx((e) => e.nose))}, line max ${f1(mx((e) => e.line))}, over 10 deg ${f1(sm((e) => e.overS))} s in all (max ${f1(mx((e) => e.overS))} s), turn max ${f1(mx((e) => e.turn))} deg/s (${f1(sm((e) => e.turn20))} s over 20 in all); against the readings' heading max ${f1(mx((e) => e.tru))}, ${f1(sm((e) => e.truS))} s over 10 in all; off the line max ${f1(mx((e) => e.off))} m; hops ${sm((e) => e.hop)}; ${L.filter(bad).length} over the limits`;
};
console.log(`  line-ups ${sum(["line-up", "takeoff"])}`);
console.log(`  exits    ${sum(["exit", "landing"])}`);
console.log(`  crossings ${sum(["crossing"])}`);

// pictures: per event, the drawn aircraft every second from above and its errors over time
if (STRIPS) {
  Deno.mkdirSync(STRIPS, { recursive: true });
  for (const e of events) {
    if (!args.includes("--all-strips") && !bad(e) && !e.kind.startsWith("line-up") && e.kind !== "exit") continue;
    const H = e.h.slice(e.i0, e.i1 + 1);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    // (the window: round where it was drawn from 25 s before the moment it came onto the runway or left it to 15 s
    // after, 240 to 500 m across)
    const tK = e.h[e.iK][0];
    for (const q of H) { if (q[0] < tK - 25 || q[0] > tK + 15) continue; x0 = Math.min(x0, q[1]); x1 = Math.max(x1, q[1]); y0 = Math.min(y0, q[2]); y1 = Math.max(y1, q[2]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.min(500, Math.max(240, x1 - x0 + 60, y1 - y0 + 60));
    const W = 560, Hh = 560, sc = W / span, px = (x) => (x - cx) * sc + W / 2, py = (y) => Hh / 2 - (y - cy) * sc;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W + 420}" height="${Hh}"><rect width="100%" height="100%" fill="#eef0e6"/>`;
    for (const r of RW) {
      const nx = -r.uy * r.w / 2, ny = r.ux * r.w / 2, P = [[r.a[0] + nx, r.a[1] + ny], [r.b[0] + nx, r.b[1] + ny], [r.b[0] - nx, r.b[1] - ny], [r.a[0] - nx, r.a[1] - ny]];
      svg += `<polygon points="${P.map((q) => `${px(q[0]).toFixed(1)},${py(q[1]).toFixed(1)}`).join(" ")}" fill="#9aa0a6"/><line x1="${px(r.a[0])}" y1="${py(r.a[1])}" x2="${px(r.b[0])}" y2="${py(r.b[1])}" stroke="#fff" stroke-dasharray="6 6"/>`;
    }
    if (G) for (const ed of G.edges) {
      const ax = G.x[ed.a], ay = G.y[ed.a], bx = G.x[ed.b], by = G.y[ed.b];
      if (Math.max(Math.abs(ax - cx), Math.abs(bx - cx)) > span || Math.max(Math.abs(ay - cy), Math.abs(by - cy)) > span) continue;
      svg += `<line x1="${px(ax).toFixed(1)}" y1="${py(ay).toFixed(1)}" x2="${px(bx).toFixed(1)}" y2="${py(by).toFixed(1)}" stroke="${ed.k === 2 ? "#fff" : "#d9b84a"}" stroke-width="1.2"/>`;
    }
    for (const q of e.reads) svg += `<circle cx="${px(q[1]).toFixed(1)}" cy="${py(q[2]).toFixed(1)}" r="3" fill="${q[5] ? "#2a6fdb" : "#8a5cf6"}"/>` + (q[4] != null ? `<line x1="${px(q[1]).toFixed(1)}" y1="${py(q[2]).toFixed(1)}" x2="${(px(q[1]) + 9 * Math.sin(q[4] * R)).toFixed(1)}" y2="${(py(q[2]) - 9 * Math.cos(q[4] * R)).toFixed(1)}" stroke="#2a6fdb" stroke-width="1.5"/>` : "");
    // (the aircraft every second: a dart along its heading, red where it is over 10 degrees off)
    let lastT = -1e9;
    for (let i = 0; i < H.length; i++) {
      const q = H[i], er = e.err[i] || [], bad10 = (er[1] ?? 0) > 10 || (er[2] ?? 0) > 10;
      if (q[0] - lastT < 1 && !(bad10 && q[0] - lastT >= 0.5)) continue;
      lastT = q[0];
      const L = Math.max(7, 38 * sc), u = [Math.sin(q[4] * R), Math.cos(q[4] * R)], v = [u[1], -u[0]], X = px(q[1]), Y = py(q[2]);
      const pt = (a, b) => `${(X + (u[0] * a + v[0] * b) * L).toFixed(1)},${(Y - (u[1] * a + v[1] * b) * L).toFixed(1)}`;
      svg += `<polygon points="${pt(0.5, 0)} ${pt(-0.5, 0.25)} ${pt(-0.35, 0)} ${pt(-0.5, -0.25)}" fill="${bad10 ? "#d23" : "#111"}" fill-opacity="0.8"/>`;
    }
    svg += `<text x="8" y="18" font-family="sans-serif" font-size="13">${e.cs} ${e.kind} ${ICAO} ${e.ref} at ${e.t.toFixed(0)} s${label ? " (" + label + ")" : ""}</text>`;
    svg += `<text x="8" y="${Hh - 8}" font-family="sans-serif" font-size="11">${Math.round(span)} m across; dart every 1 s, red: over 10 deg off; dots: readings (blue on the ground) with their heading</text>`;
    // (the errors over time)
    const gx = W + 30, gw = 370, gy = 40, gh = 220, ta = H[0][0], tb = H.at(-1)[0], tx = (t) => gx + ((t - ta) / Math.max(1, tb - ta)) * gw, ey = (v) => gy + gh - Math.min(90, v) / 90 * gh;
    svg += `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#fff" stroke="#999"/><line x1="${gx}" x2="${gx + gw}" y1="${ey(10)}" y2="${ey(10)}" stroke="#d23" stroke-dasharray="4 3"/>`;
    for (const [c, idx] of [["#9a9a9a", 3], ["#2a6fdb", 1], ["#e08a00", 2]]) {
      let dpath = "", pen = false;
      for (const er of e.err) { if (er[idx] == null) { pen = false; continue; } dpath += `${pen ? "L" : "M"}${tx(er[0]).toFixed(1)},${ey(er[idx]).toFixed(1)}`; pen = true; }
      svg += `<path d="${dpath}" fill="none" stroke="${c}" stroke-width="1.5"/>`;
    }
    svg += `<text x="${gx}" y="${gy - 8}" font-family="sans-serif" font-size="12">heading error (deg, 0 to 90) over ${Math.round(tb - ta)} s: <tspan fill="#2a6fdb">nose vs way</tspan>, <tspan fill="#e08a00">vs runway on its line</tspan>, <tspan fill="#9a9a9a">vs the readings' heading</tspan></text>`;
    svg += `<text x="${gx}" y="${gy + gh + 22}" font-family="sans-serif" font-size="12">nose max ${f1(e.nose)}, line max ${f1(e.line)}, over 10 deg ${f1(e.overS)} s, turn max ${f1(e.turn)} deg/s</text>`;
    svg += "</svg>";
    const base = `${STRIPS.replace(/\/$/, "")}/${ICAO}-${e.kind.split(" ")[0]}-${e.hex}-${Math.round(e.t)}${label ? "-" + label : ""}`;
    Deno.writeTextFileSync(base + ".svg", svg);
    const c = new Deno.Command("magick", { args: [base + ".svg", "-quality", "78", base + ".jpg"] }).outputSync();
    if (c.success) Deno.removeSync(base + ".svg");
  }
}
if (!args.includes("--no-fail") && events.some(bad)) { console.log("FAILED"); Deno.exit(1); }
console.log("ok");
