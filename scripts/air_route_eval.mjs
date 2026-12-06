// How many airliners in view have a route, and how often a guessed destination is right: a recording (JSON Lines, one
// adsb.fi answer a line) played through the relay on its own clock, the route files from a local copy of
// vradarserver/standing-data (git clone --depth 1 https://github.com/vradarserver/standing-data). No network.
//   deno run -A scripts/air_route_eval.mjs <recording.jsonl> <standing-data dir> [every s = 60]
// Prints, per snapshot every `every` s of the recording: the airborne airliners (an airline callsign, a regional, narrow
// or wide body) and how many have a checked route (standing data or a flight the relay saw), a departure the relay saw,
// a guessed destination shown (confident enough); and how often a shown guess is right where the truth is known: the
// callsign's own checked route (withheld from the guess), or a landing later in the recording.
import { createRelay, airportNear, GUESS } from "../relay/air.mjs";

const [file, sd, everyArg] = Deno.args;
if (!file || !sd) { console.error("usage: air_route_eval.mjs <recording.jsonl> <standing-data dir> [every s]"); Deno.exit(2); }
const every = Number(everyArg) || 60;
let now = 0;
const sdSource = async (path) => { try { return await Deno.readTextFile(`${sd}/${path}`); } catch { return null; } };
const relay = createRelay({ manual: true, clock: () => now, origins: "", log: () => {}, sdSource, grid: "off" });

// the callsigns standing data lists at all (to tell "not listed" from "listed but does not fit")
const listed = new Map();
async function isListed(cs) {
  const m = /^([A-Z]{3})(\d)/.exec(cs);
  if (!m) return false;
  for (const f of [`${m[1]}-all.csv`, `${m[1]}-${m[2]}.csv`]) {
    if (!listed.has(f)) {
      const t = await sdSource(`routes/schema-01/${m[1][0]}/${f}`);
      listed.set(f, t ? new Set(t.split(/\r?\n/).slice(1).map((l) => l.split(",")[0])) : null);
    }
    if (listed.get(f)) return listed.get(f).has(cs);
  }
  return false;
}

// (the file line by line: a recording can be hundreds of megabytes)
async function* readLines(path) {
  let rest = "";
  for await (const chunk of (await Deno.open(path)).readable.pipeThrough(new TextDecoderStream())) {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}
const lines = readLines(file);
const G = Deno.env.get("EVAL_G") ? { ...GUESS, ...JSON.parse(Deno.env.get("EVAL_G")) } : GUESS;
const samples = [], landed = new Map(), last = new Map();
let t0 = null, tEnd = 0, nextSnap = null, frames = 0;
for await (const line of lines) {
  if (!line.trim()) continue;
  const j = JSON.parse(line);
  let t = Number(j.now); if (t > 1e12) t /= 1000;
  now = t * 1000;
  t0 ??= t; nextSnap ??= t + every; tEnd = t;
  relay._merge(j.ac || j.aircraft || [], t, "replay", null);
  relay._track();
  frames++;
  // (the landings the recording shows: on the ground at an airport after being seen in the air)
  for (const a of relay._store.values()) {
    if (a.pt < t - 3) continue;
    if (a.ground && a.wasAir && !landed.has(a.hex)) { const ap = airportNear(a.lat, a.lon, 6000); if (ap) landed.set(a.hex, { icao: ap.icao, t }); }
    if (!a.ground) { a.wasAir = true; last.set(a.hex, { lat: a.lat, lon: a.lon, alt: a.alt, vr: a.vr, t: a.pt }); }
  }
  if (t < nextSnap) continue;
  nextSnap = t + every;
  for (const a of relay._store.values()) {
    if (a.ground || t - a.pt > 10 || !/^[A-Z]{3}\d/.test(a.cs) || !"NWR".includes(a.cls)) continue;
    const rt = await relay._route(a, 2);
    // (EVAL_FROM=1: the start taken as known, the checked route's, as the card's trace gives it)
    const g = await relay._guess(a, { withhold: true, wait: true, G, fromIcao: Deno.env.get("EVAL_FROM") && rt ? rt.from.icao : undefined });
    samples.push({ hex: a.hex, cs: a.cs, al: a.cs.slice(0, 3), t, phase: (a.vr ?? 0) < -500 ? "descent" : (a.vr ?? 0) > 500 ? "climb" : "cruise",
      half: parseInt(a.hex.slice(-2), 16) % 2 ? "B" : "A", rt: rt?.to?.icao || null, rtFrom: rt?.from?.icao || null, rtSrc: rt ? rt.src || "sd" : null,
      listed: rt ? true : await isListed(a.cs), dep: g?.seen?.ap?.icao || null, depEst: !!g?.seen?.est,
      best: g?.best?.icao || null, p: g?.p || 0, bestFrom: g?.bestFrom?.icao || null, pf: g?.pf || 0,
      at: [Math.round(a.lat * 1e3) / 1e3, Math.round(a.lon * 1e3) / 1e3, Math.round(a.alt), Math.round(a.trk ?? -1), a.vr ?? 0, a.fms ?? null, a.t] });
  }
}
// (gone low and coming down near an airport, a minute or more before the recording's end: landed there)
for (const [hex, q] of last) {
  if (landed.has(hex) || tEnd - q.t < 60 || q.alt == null || (q.vr ?? 0) > -200) continue;
  const ap = airportNear(q.lat, q.lon, 12000);
  if (ap && q.alt - ap.ft < 2500) landed.set(hex, { icao: ap.icao, t: q.t });
}
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + " %" : "-");
const S = samples, N = S.length, cnt = (f, L = S) => L.filter(f).length;
console.log(`${frames} frames over ${Math.round(tEnd - t0)} s, snapshots every ${every} s; weights ${JSON.stringify(G)}`);
console.log(`airborne airliners (samples): ${N}, distinct ${new Set(S.map((x) => x.hex)).size}; landings seen ${landed.size}`);
const none = S.filter((x) => !x.rt);
console.log(`checked route: ${pct(cnt((x) => x.rtSrc === "sd"), N)} standing data, ${pct(cnt((x) => x.rtSrc === "seen"), N)} flights seen whole`);
console.log(`no checked route: ${pct(none.length, N)} (callsign not listed ${pct(cnt((x) => !x.listed, none), N)}, listed but not fitting ${pct(cnt((x) => x.listed, none), N)})`);
console.log(`  of these: start seen by the relay ${pct(cnt((x) => x.dep && !x.depEst, none), none.length)}, estimated ${pct(cnt((x) => x.dep && x.depEst, none), none.length)}`);
const shown = (x, th = G.show) => x.best && x.p >= th;
console.log(`  destination guess shown (p >= ${G.show}): ${pct(cnt((x) => shown(x), none), none.length)}`);
console.log(`route or guess: ${pct(cnt((x) => x.rt || shown(x)), N)} (was ${pct(cnt((x) => x.rtSrc === "sd"), N)}); route, guess or start seen: ${pct(cnt((x) => x.rt || shown(x) || x.dep), N)}; or start guessed: ${pct(cnt((x) => x.rt || shown(x) || x.dep || x.pf >= G.showFrom), N)}`);
// right or wrong: the withheld checked route's destination; for those without one, a landing later in the recording
const truthOf = (x) => x.rt || (landed.get(x.hex)?.t > x.t ? landed.get(x.hex).icao : null);
const judge = (L, th = G.show) => { const k = L.filter((x) => shown(x, th) && truthOf(x)); const ok = cnt((x) => x.best === truthOf(x), k); return `${ok}/${k.length} ${pct(ok, k.length)}`; };
console.log("guess right where the truth is known (half A | half B of the aircraft):");
for (const ph of ["cruise", "climb", "descent", null]) {
  const L = S.filter((x) => !ph || x.phase === ph);
  console.log(`  ${ph || "all"}: ${judge(L.filter((x) => x.half === "A"))} | ${judge(L.filter((x) => x.half === "B"))}`);
}
const hexes = (L) => new Set(L.map((x) => x.hex)).size;
const landedNone = none.filter((x) => shown(x) && truthOf(x));
console.log(`  no checked route, by the landing seen later: ${judge(none)} (${hexes(landedNone)} aircraft)`);
// the low-cost airlines the complaint was about, and a few others: shown and right where the truth is known
console.log(`per airline, guesses shown (p >= ${G.show}) where the truth is known: right/shown (aircraft), shown share`);
for (const code of ["WZZ", "WMT", "WUK", "RYR", "EZY", "EJU", "EZS", "PGT", "EWG", "VLG", "DLH", "AUA"]) {
  const L = S.filter((x) => x.al === code && truthOf(x)), k = L.filter((x) => shown(x));
  if (L.length) console.log(`  ${code}: ${cnt((x) => x.best === truthOf(x), k)}/${k.length} (${hexes(k)} aircraft), shown ${pct(k.length, L.length)} of ${L.length}`);
}
console.log("threshold sweep (all samples with a truth: shown share, right share), half A | half B:");
for (const th of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
  const row = ["A", "B"].map((h) => { const L = S.filter((x) => x.half === h && truthOf(x)); const k = L.filter((x) => shown(x, th)); return `${pct(k.length, L.length)} shown, ${pct(cnt((x) => x.best === truthOf(x), k), k.length)} right`; });
  console.log(`  p >= ${th}: ${row.join(" | ")}`);
}
const fromOk = S.filter((x) => x.rtFrom && x.bestFrom && x.pf >= G.showFrom && !x.dep);
console.log(`start guessed (pf >= ${G.showFrom}, no start seen): right ${cnt((x) => x.bestFrom === x.rtFrom, fromOk)}/${fromOk.length}`);
const depOk = S.filter((x) => x.rtFrom && x.dep);
console.log(`start seen vs checked route's start: same ${cnt((x) => x.dep === x.rtFrom, depOk)}/${depOk.length}`);
const al = {};
for (const x of S) { const o = (al[x.al] ||= { n: 0, route: 0, guess: 0 }); o.n++; if (x.rt) o.route++; else if (shown(x)) o.guess++; }
console.log("per airline: samples, checked route, + guess shown");
for (const [k, v] of Object.entries(al).sort((p, q) => q[1].n - p[1].n).slice(0, 14)) console.log(`  ${k} ${v.n}  ${pct(v.route, v.n)}  + ${pct(v.guess, v.n)}`);
if (Deno.env.get("EVAL_DUMP")) await Deno.writeTextFile(Deno.env.get("EVAL_DUMP"), JSON.stringify({ samples, landed: [...landed] }));
relay.close();
