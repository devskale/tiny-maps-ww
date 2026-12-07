// The address search compared: engines that answer as Photon does (/api?q=...), asked with the questions of
// scripts/geocoder_queries.json, and judged on what the map shows: worker.js's /api/geocode run in this process with
// Photon's address pointed at each engine, so its own ranking and de-duplication count too. Then the engine alone,
// timed: every question, and every keystroke of it from the third letter on (what the search while typing asks).
//
//   deno run -A scripts/geocoder_bench.mjs --engine own=http://127.0.0.1:8797 --engine photon=http://127.0.0.1:2399
//     [--passes 3] [--keys] [--komoot 10] [--show] [--json out.json]
//
//   --komoot N  also N questions to komoot's public Photon (photon.komoot.io), two seconds apart: a handful, never a
//               load test. Only judged, not timed against the others (its time includes the internet).
//   --show      every question with each engine's first three answers
//   --set <file>     another set of questions (scripts/geocoder_holdout.json: written after the engine was tuned)
//   --worker <file>  another worker.js to rank with (the one a server runs, to judge what is live there)
const args = Deno.args;
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const { default: worker } = await import(opt("--worker") ? new URL(opt("--worker"), `file://${Deno.cwd()}/`).href : "../worker.js");
const engines = [];
for (let i = 0; i < args.length; i++) if (args[i] === "--engine") { const [n, u] = args[i + 1].split("="); engines.push({ name: n, base: u.replace(/\/+$/, "") }); }
const komoot = Number(opt("--komoot", 0));
if (komoot) engines.push({ name: "komoot", base: "https://photon.komoot.io", public: true });
const passes = Number(opt("--passes", 3));
const set = JSON.parse(await Deno.readTextFile(opt("--set") || new URL("./geocoder_queries.json", import.meta.url)));

const fold = (t) => String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
  .replace(/\bstr\.?(?=\s|$|\d)/g, "strasse").replace(/[^a-z0-9]+/g, " ").replace(/strasse\b/g, "strasse").trim();
const hit = (q, r) => {
  const text = fold(`${r.name} ${r.sub}`);
  return q.want ? q.want.every((w) => text.includes(fold(w))) : q.any.some((w) => text.includes(fold(w)));
};

// worker.js in this process: its fetch for Photon goes to the engine being judged, nothing is cached between questions
let target = null;
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input, init) => {
  const u = new URL(input instanceof Request ? input.url : String(input));
  if (u.hostname === "photon.komoot.io" && target) return realFetch(target + u.pathname.replace(/^\/api\/?$/, "/api") + u.search, init);
  if (u.hostname === "nominatim.openstreetmap.org") return Promise.resolve(new Response("[]", { status: 503 }));
  return realFetch(input, init);
};
Object.defineProperty(globalThis, "caches", { value: { default: { match: async () => undefined, put: async () => {}, delete: async () => true } }, configurable: true });
let ipN = 0;
async function judged(engine, q) {
  target = engine.base;
  const vb = set.views[q.view];
  const req = new Request(`https://maps.localhost/api/geocode?q=${encodeURIComponent(q.q)}&vb=${vb}&lang=de&ac=1`, { headers: { "CF-Connecting-IP": `10.0.${(ipN >> 8) & 255}.${ipN++ & 255}` } });
  const res = await worker.fetch(req, { API_GATE: "relay", ASSETS: { fetch: () => new Response("", { status: 404 }) } }, { waitUntil() {}, passThroughOnException() {} });
  return res.ok ? await res.json() : [];
}
// the engine's own request, as worker.js photon() makes it
function photonUrl(base, q, text = q.q) {
  const [w, s, e, n] = set.views[q.view].split(",").map(Number);
  const p = new URLSearchParams({ q: text, limit: "10", lang: "de", lat: ((s + n) / 2).toFixed(3), lon: ((w + e) / 2).toFixed(3), bbox: "9.5,46.3,17.2,49.1" });
  return `${base}/api?${p}`;
}
async function timed(url) {
  const t = performance.now();
  const r = await realFetch(url);
  await r.arrayBuffer();
  return performance.now() - t;
}
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : NaN; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const report = {};
for (const engine of engines) {
  const qs = engine.public ? set.queries.filter((_, i) => i % Math.ceil(set.queries.length / komoot) === 0).slice(0, komoot) : set.queries;
  const groups = {}, misses = [];
  for (const q of qs) {
    const list = await judged(engine, q);
    const at = list.findIndex((r) => hit(q, r));
    const g = groups[q.g] || (groups[q.g] = { n: 0, at1: 0, at3: 0, at5: 0 });
    g.n++; if (at === 0) g.at1++; if (at >= 0 && at < 3) g.at3++; if (at >= 0 && at < 5) g.at5++;
    if (at !== 0) misses.push(`${q.g}: "${q.q}" -> ${at < 0 ? "none" : "#" + (at + 1)} (${list.slice(0, 2).map((r) => r.name + (r.sub ? " / " + r.sub : "")).join(" | ") || "nothing"})`);
    if (args.includes("--show")) console.log(engine.name, JSON.stringify(q.q), "->", list.slice(0, 3).map((r) => `${r.name} / ${r.sub}`).join(" | "));
    if (engine.public) await sleep(2000);
  }
  const all = Object.values(groups).reduce((a, g) => ({ n: a.n + g.n, at1: a.at1 + g.at1, at3: a.at3 + g.at3, at5: a.at5 + g.at5 }), { n: 0, at1: 0, at3: 0, at5: 0 });
  const out = { quality: { all, groups }, misses };
  if (!engine.public) {
    // the whole question: the first pass is the cold one
    const cold = [], warm = [];
    for (let p = 0; p < passes; p++) for (const q of qs) (p === 0 ? cold : warm).push(await timed(photonUrl(engine.base, q)));
    out.latency = { cold: { p50: pct(cold, 50), p95: pct(cold, 95), max: Math.max(...cold) }, warm: { p50: pct(warm, 50), p95: pct(warm, 95), max: Math.max(...warm) } };
    if (args.includes("--keys")) {
      const keys = [];
      for (const q of qs) for (let k = 3; k <= q.q.length; k++) keys.push(await timed(photonUrl(engine.base, q, q.q.slice(0, k))));
      out.latency.keystrokes = { n: keys.length, p50: pct(keys, 50), p95: pct(keys, 95), p99: pct(keys, 99), max: Math.max(...keys) };
    }
  }
  report[engine.name] = out;
  const f = (x) => (Number.isFinite(x) ? x.toFixed(1) : "-");
  console.log(`\n== ${engine.name}: top 1 ${all.at1}/${all.n}, top 3 ${all.at3}/${all.n}, top 5 ${all.at5}/${all.n}`);
  for (const [k, g] of Object.entries(groups)) console.log(`   ${k.padEnd(9)} top 1 ${g.at1}/${g.n}  top 3 ${g.at3}/${g.n}  top 5 ${g.at5}/${g.n}`);
  if (out.latency) {
    const l = out.latency;
    console.log(`   ms: cold p50 ${f(l.cold.p50)} p95 ${f(l.cold.p95)} max ${f(l.cold.max)}; warm p50 ${f(l.warm.p50)} p95 ${f(l.warm.p95)} max ${f(l.warm.max)}`
      + (l.keystrokes ? `; per keystroke (${l.keystrokes.n}) p50 ${f(l.keystrokes.p50)} p95 ${f(l.keystrokes.p95)} p99 ${f(l.keystrokes.p99)} max ${f(l.keystrokes.max)}` : ""));
  }
  for (const m of misses) console.log("   miss " + m);
}
if (opt("--json")) await Deno.writeTextFile(opt("--json"), JSON.stringify(report, null, 1));
