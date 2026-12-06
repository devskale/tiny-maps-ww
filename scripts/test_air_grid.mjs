// The aircraft relay's budget and coverage, on made-up world traffic (relay/synth.mjs) and a clock of its own: ten
// minutes of each view in a second or two, no network. Counts every request the relay makes (failed ones too) and
// checks that no two are closer than AIR_GAP_MS, that nobody looking means no request, and that the fallback never
// reads a grid circle. Prints how often the circles in view were read.
//
//   deno run -A scripts/test_air_grid.mjs            (or a view's name: world europe vienna nobody asia americas ...)
import { createRelay, CELLS, REGIONS } from "../relay/air.mjs";
import { createSynth } from "../relay/synth.mjs";

const GAP = 2000, MINUTES = 10, T0 = 1.8e12;
const synth = createSynth();
const VIEWS = {
  // the world map's globe, all of it in view (zoom 1.5): MapLibre's bounds are the whole world; its middle and radius
  world: { b: [-180, -85, 180, 85], z: 2, c: [-30, 30], r: 9000, every: 8000 },
  "world-asia": { b: [-180, -85, 180, 85], z: 2, c: [110, 25], r: 9000, every: 8000 },
  "world-americas": { b: [-180, -85, 180, 85], z: 2, c: [-90, 20], r: 9000, every: 8000 },
  "globe-z3": { b: [-40, 15, 60, 75], z: 3, c: [10, 45], r: 4500, every: 8000 },
  // (what the page asked at zoom 2.6 over Europe in the browser: the whole width, the radius capped)
  "globe-z3-full": { b: [-180, -30, 180, 85], z: 3, c: [12, 48], r: 9000, every: 8000 },
  europe: { b: [-15, 33, 40, 64], z: 4, c: [12, 50], r: 2600, every: 8000 },
  "europe-close": { b: [2, 43, 22, 54], z: 5.5, c: [12, 48.5], r: 900, every: 4000 },
  austria: { b: [8.5, 45.7, 18, 49.6], z: 7, c: [13.3, 47.6], r: 450, every: 4000 },
  vienna: { b: [15.75, 47.75, 17.25, 48.5], z: 10, c: [16.5, 48.1], r: 60, every: 2000 },
  "new-york": { b: [-75.5, 40, -72.5, 41.5], z: 9, c: [-74, 40.7], r: 140, every: 2000 },
  // (Frankfurt close up: at the edge of the Zurich region, which reads it every 15 s at best)
  frankfurt: { b: [8.2, 49.8, 8.95, 50.25], z: 11, c: [8.57, 50.03], r: 40, every: 2000 },
  nobody: null,
};
const ARGS = Deno.args.length ? Deno.args : ["world", "world-asia", "world-americas", "globe-z3", "globe-z3-full", "europe", "europe-close", "austria", "vienna", "new-york", "nobody", "world-fallback", "ride"];

const pct = (L, p) => { if (!L.length) return null; const s = [...L].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const fmt = (ms) => (ms == null ? "-" : ms >= 60000 ? (ms / 60000).toFixed(1) + " min" : (ms / 1000).toFixed(0) + " s");

async function run(name) {
  const view = name === "world-fallback" || name === "ride" ? VIEWS.world : VIEWS[name];
  let now = T0;
  const log = [];
  const relay = createRelay({ manual: true, clock: () => now, gap: GAP, origins: "", always: "", noRoutes: true, log: () => {},
    onRequest: (g, which, at) => log.push({ id: g.id, cell: !!g.cell, which, at }),
    // (the fallback check: adsb.fi refuses everything, so after the first failures only adsb.lol could be asked)
    source: async (g, which) => {
      if (name === "world-fallback" && which === "adsbfi") throw new Error("429");
      return synth.query(g.lat, g.lon, g.nm, now / 1000);
    } });
  const ask = async (v, extra = "") => {
    const u = `http://x/?b=${v.b.join(",")}&z=${v.z}&c=${v.c.join(",")}&r=${v.r}${extra}`;
    const r = await relay.handle(new Request(u), { remoteAddr: { hostname: "1." + Math.random() } });
    return r.json();
  };
  let nextPoll = now, last = null, rideHex = "";
  const end = T0 + MINUTES * 60000;
  const shown = [];
  while (now < end) {
    if (view && now >= nextPoll) {
      nextPoll = now + view.every;
      last = await ask(view, rideHex ? "&ride=" + rideHex : "");
      shown.push(last.ac.length);
      // (riding along: after the first minute, with an aircraft over the middle of the US)
      if (name === "ride" && !rideHex && now - T0 > 60000) rideHex = last.ac.find((r) => r[5] > -100 && r[5] < -85 && r[4] > 33 && r[4] < 42)?.[0] || "";
    }
    await relay._tick();
    now += 200;
  }
  relay.close();
  // the spacing between requests, and the grid circles' intervals
  let minGap = Infinity;
  for (let i = 1; i < log.length; i++) minGap = Math.min(minGap, log[i].at - log[i - 1].at);
  const per = new Map();
  for (const r of log) (per.get(r.id) || per.set(r.id, []).get(r.id)).push(r.at);
  const iv = [], ivW = [], firstAll = [];
  for (const [id, at] of per) {
    if (!id.startsWith("g")) continue;
    firstAll.push(at[0] - T0);
    for (let i = 1; i < at.length; i++) { iv.push(at[i] - at[i - 1]); ivW.push([at[i] - at[i - 1], relay._traffic.get(id) || 0]); }
  }
  // (traffic-weighted: the interval an aircraft sees, its circle's interval weighted by the aircraft in it)
  const wsum = ivW.reduce((s, [, w]) => s + w, 0), wmean = wsum ? ivW.reduce((s, [v, w]) => s + v * w, 0) / wsum : null;
  const cells = log.filter((r) => r.cell).length, fast = log.length - cells, lol = log.filter((r) => r.which === "adsblol"), lolCells = lol.filter((r) => r.cell).length;
  const wanted = CELLS.filter((g) => now - (relay._wantedAt.get(g.id) ?? -1e15) < 60000).length;
  const neverRead = CELLS.filter((g) => now - (relay._wantedAt.get(g.id) ?? -1e15) < 60000 && !relay._readAt.has(g.id)).length;
  const stale = last ? last.ac.map((r) => r[14]) : [];
  console.log(`${name.padEnd(15)} requests ${String(log.length).padStart(3)} (${(log.length / (MINUTES * 60)).toFixed(2)}/s; fast ${fast}, grid ${cells}, adsb.lol ${lol.length}, of them grid ${lolCells})` +
    `  min spacing ${log.length > 1 ? (minGap / 1000).toFixed(1) + " s" : "-"}  circles wanted ${wanted}, read ${per.size - [...per.keys()].filter((k) => !k.startsWith("g")).length}, never ${neverRead}` +
    `  first sweep ${fmt(pct(firstAll, 1))}  interval median ${fmt(pct(iv, 0.5))} p90 ${fmt(pct(iv, 0.9))} traffic-weighted ${fmt(wmean)}` +
    `  shown ${last ? last.ac.length : 0} (reading age median ${pct(stale, 0.5) ?? "-"} s, p90 ${pct(stale, 0.9) ?? "-"} s)` +
    (name === "ride" ? `  ride ${rideHex || "none"}` : ""));
  // the checks
  if (log.length > 1 && minGap < GAP) throw new Error(`${name}: two requests ${minGap} ms apart`);
  if (name === "nobody" && log.length) throw new Error("nobody looking, yet requests");
  if (lolCells) throw new Error(`${name}: the fallback read ${lolCells} grid circles`);
  if (name === "ride") {
    // (the circle read most: the ridden aircraft's; its interval once the ride began)
    const [id, at] = [...per].sort((p, q) => q[1].length - p[1].length)[0];
    const iv2 = at.slice(1).map((t, i) => t - at[i]).filter((_, i) => at[i] - T0 > 70000);
    console.log(`                ride circle ${id}: read ${at.length} times, interval median ${fmt(pct(iv2, 0.5))}, p90 ${fmt(pct(iv2, 0.9))}`);
  }
  if (Deno.env.get("MEM")) console.log(`                memory after ${name}: rss ${Math.round(Deno.memoryUsage().rss / 1e6)} MB, heap ${Math.round(Deno.memoryUsage().heapUsed / 1e6)} MB, aircraft kept ${relay._store.size}`);
  return { name, log, per };
}

const fastIds = new Set(REGIONS.map((g) => g.id));
console.log(`grid ${CELLS.length} circles, fast regions ${fastIds.size}, gap ${GAP} ms, ${MINUTES} minutes per view, synthetic flights ${synth.flights}`);
for (const a of ARGS) await run(a);
