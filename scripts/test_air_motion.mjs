// The aircraft's motion (site/aircraft.mjs) run without a browser over a recording of readings (adsb.fi's answers,
// one a line, as relay/air.mjs replays them with AIR_REPLAY), on a clock of our own at 30 or 60 frames a second:
// every aircraft's drawn place, height and heading each frame, and what must hold:
//   never a step backwards along its heading; no jump; the speed, climb, turn and their changes bounded; on a runway
//   (drawn on the ground while the runway has it) within its width and between its ends.
//
//   deno run --allow-read scripts/test_air_motion.mjs recording.jsonl [--fps 30|60] [--drop HEX:FROM:TO]... [--trace HEX] [--late 0.3] [--repeat 2] [--world]
// --drop leaves an aircraft's readings out from FROM to TO seconds into the recording (late or missing data);
// --trace prints one aircraft frame by frame (CSV). Exits 1 if an invariant fails.
import { ingest, advance, newPlane, prepareRunways, addRunways } from "../site/aircraft.mjs";
import RUNWAYS from "../site/runways.mjs";
import AIRPORTS from "../relay/airports.json" with { type: "json" };
import { normalise } from "../relay/air.mjs";

const args = Deno.args, file = args[0];
const opt = (k, d) => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : d; };
const fps = Number(opt("--fps", "30")), late = Number(opt("--late", "0.3")), traceHex = opt("--trace", ""), repeat = Number(opt("--repeat", "1"));
const drops = args.flatMap((a, i) => (a === "--drop" ? [args[i + 1].split(":")] : [])).map(([h, a, b]) => ({ hex: h, from: Number(a), to: Number(b) }));
const R = Math.PI / 180, FT = 0.3048;
const frames = (await Deno.readTextFile(file)).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
  .map((j) => ({ t: Number(j.now) > 1e12 ? Number(j.now) / 1000 : Number(j.now), ac: j.ac || j.aircraft || [] })).sort((a, b) => a.t - b.t);
const apts = prepareRunways(RUNWAYS);
// (--world: and the world's airports beyond the 46, site/data/runways, as a page that has loaded them all)
if (args.includes("--world")) {
  const dir = new URL("../site/data/runways/", import.meta.url);
  for await (const f of Deno.readDir(dir)) if (/^-?\d+_-?\d+\.json$/.test(f.name)) addRunways(apts, JSON.parse(await Deno.readTextFile(new URL(f.name, dir))));
}
const t0 = frames[0].t, tEnd = frames.at(-1).t + 10;

// a reading as the relay hands it on: [hex, callsign, type, registration, lat, lon, alt ft (null on the ground), speed
// kt, track, climb ft/min, age s, class, state, ground height m] (see relay/air.mjs inView; the class is not used here
// beyond helicopters, the state not at all)
const groundOf = (a) => { let best = 0, bd = 40000; for (const ap of AIRPORTS) { const d = Math.hypot((a.lat - ap.lat) * 111320, (a.lon - ap.lon) * 111320 * Math.cos(a.lat * R)); if (d < bd) { bd = d; best = Math.round(ap.ft * FT); } } return best; };
function rows(f) {
  const out = [];
  for (const raw of f.ac) {
    const a = normalise(raw, f.t, "rec");
    if (!a) continue;
    if (drops.some((d) => d.hex === a.hex && f.t - t0 >= d.from && f.t - t0 <= d.to)) continue;
    out.push([a.hex, a.cs, a.t, a.r, a.lat, a.lon, a.ground ? null : a.alt, a.gs == null ? null : Math.round(a.gs), a.trk, a.vr == null ? null : Math.round(a.vr),
      Math.round((f.t - a.pt) * 100) / 100, a.cls, "", groundOf(a)]);
  }
  return out;
}

const planes = new Map(), stats = { back: 0 }, track = new Map();
const dt = 1 / fps;
// (--repeat n: every answer handed over n times, a second apart, as a client polls more often than the relay reads a
// region and gets the same positions again)
const deliveries = frames.flatMap((f) => Array.from({ length: repeat }, (_, k) => ({ f, at: f.t + late + k }))).sort((a, b) => a.at - b.at);
let fi = 0, failures = [];
const fail = (hex, what) => { if (failures.length < 40) failures.push(`${hex} ${what}`); };
if (traceHex) console.log("t,mode,K,s,x,h,v,hdg,pitch,roll,gear,air,step,sf,xf");
for (let T = t0; T < tEnd; T += dt) {
  const nowMs = (T - t0) * 1000;
  while (fi < deliveries.length && deliveries[fi].at <= T) {
    const f = deliveries[fi++].f;
    for (const row of rows(f)) {
      let p = planes.get(row[0]);
      if (!p) { p = newPlane(row[0]); planes.set(row[0], p); }
      ingest(p, row, f.t, T, nowMs, apts);
      p.seenT = T;
    }
  }
  for (const [hex, p] of planes) {
    // (one no longer read stands still after 25 s and fades out: left out once 20 s without a reading)
    if (T - p.seenT > 30) continue;
    const prev = p.pose && { ...p.pose }, prevHdg = p.hdg;
    advance(p, T, nowMs, dt, stats);
    // (in the air it never stands still, however late the next reading: on final the readings thin out)
    if (prev && p.base.air && p.pose.h > 5 && p.base.gs > 30) {
      const step = Math.hypot((p.pose.lon - prev.lon) * 111320 * Math.cos(p.pose.lat * R), (p.pose.lat - prev.lat) * 111320) / dt;
      if (step < 1) fail(hex, `stands in the air at ${(T - t0).toFixed(1)} s (${(T - p.base.t0).toFixed(0)} s after its reading, ${p.pose.h.toFixed(0)} m up)`);
    }
    if (T - p.base.t0 > 18) { const m = track.get(hex); if (m) m.last = null; continue; }
    const q = p.pose;
    let m = track.get(hex);
    if (!m) track.set(hex, (m = { n: 0, maxA: 0, maxV: 0, maxVz: 0, maxAz: 0, maxTurn: 0, jumps: 0, back: 0, offRw: 0, last: null, cs: p.cs || hex, model: p.model, modes: [], since: T, accs: [] }));
    m.cs = p.cs || m.cs;
    if (prev) {
      const cl = Math.cos(q.lat * R), e = (q.lon - prev.lon) * 111320 * cl, n = (q.lat - prev.lat) * 111320, vz = (q.h - prev.h) / dt;
      const v = [e / dt, n / dt], speed = Math.hypot(...v);
      // (against its track, as the hold in advance() has it: a heading may lag the track, standing to rolling)
      const along = e * Math.sin(p.base.trk * R) + n * Math.cos(p.base.trk * R);
      if (along < -0.5 && p.base.gs > 2) { m.back++; fail(hex, `back ${along.toFixed(2)} m at ${(T - t0).toFixed(1)} s`); }
      if (Math.hypot(e, n) > (p.base.gs + 40) * dt * 3 + 3) { m.jumps++; fail(hex, `jump ${Math.hypot(e, n).toFixed(1)} m at ${(T - t0).toFixed(1)} s`); }
      if (m.last && T - m.since > 3) {
        const a = Math.hypot(v[0] - m.last.v[0], v[1] - m.last.v[1]) / dt, az = Math.abs(vz - m.last.vz) / dt;
        if (a > m.maxA) { m.maxA = a; m.maxAt = T - t0; } m.maxAz = Math.max(m.maxAz, az); m.accs.push(a);
      }
      m.maxV = Math.max(m.maxV, speed); m.maxVz = Math.max(m.maxVz, Math.abs(vz));
      m.maxTurn = Math.max(m.maxTurn, Math.abs(((((p.hdg - prevHdg) % 360) + 540) % 360) - 180) / dt);
      m.last = { v, vz };
    }
    const w = p.rw;
    if (w && p.onRw && p.onRw.K > 0.99 && p.onRw.wl > 0.99 && q.h < 0.5) {
      const { s, x, r } = p.onRw;
      if (Math.abs(x) > r.w / 2 || s < -60 - r.pre || s > r.L + 60 + r.post) { m.offRw++; fail(hex, `on the ground off runway ${r.ap.icao} ${r.ref}: s ${s.toFixed(0)} x ${x.toFixed(1)}`); }
    }
    const mode = w ? `${w.mode}:${w.r.ref}` : "-";
    if (m.modes.at(-1)?.[0] !== mode) m.modes.push([mode, Math.round(T - t0)]);
    if (hex === traceHex) console.log([(T - t0).toFixed(2), w ? w.mode : "", w ? w.K.toFixed(2) : "", p.onRw?.s?.toFixed(1) ?? "", p.onRw?.x?.toFixed(1) ?? "", q.h.toFixed(1),
      p.vh.toFixed(1), p.hdg.toFixed(1), p.pitch.toFixed(1), p.roll.toFixed(1), p.gear.toFixed(2), p.base.air ? 1 : 0,
      prev ? (Math.hypot((q.lon - prev.lon) * 111320 * Math.cos(q.lat * R), (q.lat - prev.lat) * 111320) / dt).toFixed(2) : "", p.onRw?.sf?.toFixed(1) ?? "", p.onRw?.xf?.toFixed(1) ?? ""].join(","));
  }
}
if (!traceHex) {
  const pct = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  console.log(`${file.split("/").pop()} at ${fps} fps: ${planes.size} aircraft, ${frames.length} readings, backward holds ${stats.back}`);
  for (const [hex, m] of track) {
    const ms = m.modes.filter((x) => x[0] !== "-").map((x) => `${x[0]}@${x[1]}`).join(" ");
    console.log(`${(m.cs || hex).padEnd(8)} ${m.model.padEnd(7)} accel p99 ${pct(m.accs, 0.99).toFixed(2)} max ${m.maxA.toFixed(1)} m/s2 (at ${(m.maxAt ?? 0).toFixed(1)} s), climb max ${m.maxVz.toFixed(1)} m/s (change max ${m.maxAz.toFixed(1)}), turn max ${m.maxTurn.toFixed(1)} deg/s, back ${m.back}, jumps ${m.jumps}, off runway ${m.offRw}${planes.get(hex)?.goAround != null ? ", GO-AROUND" : ""}${ms ? "  " + ms : ""}`);
  }
  if (failures.length) { console.log("FAILED:\n  " + failures.join("\n  ")); Deno.exit(1); }
  console.log("ok");
}
