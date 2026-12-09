// The routes learnt from adsb.lol's history: once a day, the day before's archive of every aircraft's trace
// (github.com/adsblol/globe_history_2026, ODbL 1.0, about 3 GB in two parts) is read as a stream, never stored: each
// trace's flights by the relay's own legsOf, and for every airline callsign (ABC1...) the airports it flew between.
// Written to the relay's state directory:
//   learnt/YYYY-MM-DD.json  that day's flights: legs [[hex, callsign, from, to, off, on]] and those still in the air at
//                           midnight (UTC) [[hex, callsign, from, off]], which the next day's file finishes
//   learnt-routes.json      the table the relay reads: per callsign [[from, to, times seen, last take-off (s), weekdays
//                           (bit 0 Sunday, UTC)]] over the last 21 days
//   learnt-status.json      the last run: { ok, at, day, legs, callsigns, error }
// A run that fails (no archive yet, a broken download) writes only the status: the table from before stays.
// Measured on nine days (2026-11-22 to 12-06): a callsign's route from earlier days, where it fits the aircraft's
// position, was right in 95 to 98 % of the flights standing data had wrong or missing (docs/aircraft.md).
//   deno run --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
//     --allow-read=/opt/air,/var/lib/air --allow-write=/var/lib/air relay/air-learn.mjs --dir /var/lib/air [--back 2] [--day 2026-12-06]
import { gunzipSync } from "node:zlib";
import { legsOf, WORLD, dist } from "./air.mjs";

export const KEEP_DAYS = 21;
const AIRLINE = /^[A-Z]{3}\d[A-Z0-9]*$/;
const REPO = "https://github.com/adsblol/globe_history_2026/releases/download";
const PLACE = new Map(WORLD.map((x) => [x.icao, x]));
// (a plausible time for the way between, as the relay's own flights seen whole: not faster than 350 m/s, not slower
// than 100 m/s and an hour; on 2026-12-06 1.6 % of the flights failed it, a gap in the trace taken for one flight)
export function plausible(from, to, off, on) {
  const A = PLACE.get(from), B = PLACE.get(to);
  if (!A || !B || !(on > off)) return false;
  const D = dist(A.lat, A.lon, B.lat, B.lon);
  return on - off >= D / 350 && on - off <= D / 100 + 3600;
}

/* ---------- a tar archive read as it streams (ustar, GNU long names, pax paths) ---------- */
// calls onFile(name, bytes) for every file whose name want(name) accepts; the others are skipped without being kept
export async function readTar(chunks, want, onFile) {
  const it = chunks[Symbol.asyncIterator]();
  let buf = new Uint8Array(0), off = 0;
  // (at least n bytes in buf from off)
  const fill = async (n) => {
    if (buf.length - off >= n) return true;
    const parts = [buf.subarray(off)];
    let have = parts[0].length;
    while (have < n) {
      const { value, done } = await it.next();
      if (done) break;
      parts.push(value); have += value.length;
    }
    const nb = new Uint8Array(have);
    let p = 0;
    for (const x of parts) { nb.set(x, p); p += x.length; }
    buf = nb; off = 0;
    return have >= n;
  };
  const read = async (n) => { if (!(await fill(n))) return null; const out = buf.subarray(off, off + n); off += n; return out; };
  const skip = async (n) => {
    while (n > 0) {
      const avail = buf.length - off;
      if (avail >= n) { off += n; return true; }
      n -= avail; buf = new Uint8Array(0); off = 0;
      const { value, done } = await it.next();
      if (done) return false;
      buf = value;
    }
    return true;
  };
  const dec = new TextDecoder();
  const str = (b, s, l) => { const x = b.subarray(s, s + l), z = x.indexOf(0); return dec.decode(z < 0 ? x : x.subarray(0, z)); };
  const size = (b) => {
    // (base-256 for sizes over 8 GB, else octal)
    if (b[124] & 0x80) { let v = 0; for (let i = 125; i < 136; i++) v = v * 256 + b[i]; return v; }
    return parseInt(str(b, 124, 12).trim() || "0", 8) || 0;
  };
  const MAX_META = 65536, MAX_ENTRY = 32 << 20;
  let longName = null, files = 0, ended = false;
  for (;;) {
    const h = await read(512);
    if (!h) break;
    if (h.every((x) => x === 0)) { ended = true; break; }
    const n = size(h), type = String.fromCharCode(h[156] || 48), pad = (512 - (n % 512)) % 512;
    if (!Number.isFinite(n) || n < 0) throw new Error("tar: invalid entry size");
    let name = longName || ((str(h, 257, 6) === "ustar" && str(h, 345, 155) ? str(h, 345, 155) + "/" : "") + str(h, 0, 100));
    longName = null;
    if (type === "L" || type === "x") {
      // (a GNU long name, or pax records ("len path=...\n"): the next entry's name)
      if (n > MAX_META) throw new Error("tar: header metadata too large");
      const body = await read(n);
      if (!body) throw new Error("tar: cut short");
      const text = dec.decode(body);
      if (type === "L") longName = text.replace(/\0+$/, "");
      else { const m = /\d+ path=([^\n]*)\n/.exec(text); if (m) longName = m[1]; }
      if (!(await skip(pad))) throw new Error("tar: cut short");
      continue;
    }
    if ((type === "0" || type === "\0") && want(name)) {
      if (n > MAX_ENTRY) { if (!(await skip(n + pad))) throw new Error("tar: cut short"); continue; }
      const body = await read(n);
      if (!body) throw new Error("tar: cut short");
      files++;
      await onFile(name, body.slice());
      if (!(await skip(pad))) throw new Error("tar: cut short");
    } else if (!(await skip(n + pad))) throw new Error("tar: cut short");
  }
  // (a stream that stops between two entries, a part not uploaded yet: the parts are whole blocks, so only the end
  // blocks tell a whole archive from a half one)
  if (!ended) throw new Error("tar: no end blocks, the archive is incomplete");
  return files;
}

/* ---------- one trace: its flights under an airline callsign ---------- */
// a readsb trace_full ({ icao, timestamp, trace }) to [[hex, callsign, from, to, off, on]] for every flight with both
// ends, plus the flight still in the air at the trace's end [hex, callsign, from, off] (or null), and the first flight
// when it was already in the air at the trace's start with no take-off: { to, on, cs } for stitching to the day before
export function flightsOf(tr) {
  const hex = String(tr?.icao || "").toLowerCase(), t0 = Number(tr?.timestamp) || 0, pts = Array.isArray(tr?.trace) ? tr.trace : [];
  // (the callsign at each time)
  const css = [];
  for (const q of pts) { const f = typeof q?.[8]?.flight === "string" ? q[8].flight.trim().toUpperCase() : ""; if (f && css.at(-1)?.[1] !== f) css.push([t0 + q[0], f]); }
  if (!css.some((x) => AIRLINE.test(x[1]))) return { legs: [], open: null, first: null };
  const csOf = (a, b) => {
    // (the callsign sent most during the flight (from half an hour before it), else the last before it)
    let before = "", best = "", bn = 0;
    const cnt = new Map();
    for (const [t, c] of css) { if (t <= a) before = c; if (t >= a - 1800 && t <= b) cnt.set(c, (cnt.get(c) || 0) + 1); }
    for (const [c, k] of cnt) if (k > bn) { bn = k; best = c; }
    return best || before;
  };
  const legs = [], all = legsOf(tr);
  let open = null, first = null;
  all.forEach((l, i) => {
    const a = l.pts[0].t, b = l.pts.at(-1).t, cs = csOf(a, b);
    if (!AIRLINE.test(cs)) return;
    if (l.now) { if (l.from) open = [hex, cs, l.from.icao, Math.round(l.off || a)]; return; }
    if (i === 0 && !l.from && l.to && a - t0 < 1200) first = { to: l.to.icao, on: Math.round(l.on || b), cs };
    if (!l.from || !l.to || l.from.icao === l.to.icao || !plausible(l.from.icao, l.to.icao, Math.round(l.off || a), Math.round(l.on || b))) return;
    legs.push([hex, cs, l.from.icao, l.to.icao, Math.round(l.off || a), Math.round(l.on || b)]);
  });
  return { legs, open, first };
}

/* ---------- a day ---------- */
const dayOf = (d) => d.toISOString().slice(0, 10);
// the archive's parts, one after the other, as one stream of bytes: prod, else staging (adsb.lol's README: "Prod is
// used, unless it is down then staging is used"). fetchPart(url) answers a Response (tests: their own)
async function* archive(day, fetchPart, ua) {
  const tag = day.replaceAll("-", ".");
  for (const kind of ["prod", "staging"]) {
    const base = `${REPO}/v${tag}-planes-readsb-${kind}-0/v${tag}-planes-readsb-${kind}-0.tar`;
    const r = await fetchPart(base + ".aa", ua);
    if (r.status === 404) { await r.body?.cancel(); continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Error(`archive ${kind}: HTTP ${r.status}`); }
    yield* r.body;
    for (const suf of ["ab", "ac", "ad", "ae"]) {
      const q = await fetchPart(`${base}.${suf}`, ua);
      if (q.status === 404) { await q.body?.cancel(); return; }
      if (!q.ok) { await q.body?.cancel(); throw new Error(`archive ${kind} .${suf}: HTTP ${q.status}`); }
      yield* q.body;
    }
    return;
  }
  throw new Error(`no archive for ${day} yet`);
}
// reads one day's archive and writes learnt/<day>.json (atomically); the day before's file, when there, finishes the
// flights that were in the air at midnight
export async function buildDay(dir, day, { fetchPart = defaultFetch, ua = "tiny-maps-air-learn/1 (+https://github.com/marselnenaj/tiny-maps)", log = () => {} } = {}) {
  await Deno.mkdir(`${dir}/learnt`, { recursive: true });
  const prev = await readJson(`${dir}/learnt/${dayOf(new Date(Date.parse(day + "T00:00:00Z") - 86400000))}.json`);
  const before = new Map((prev?.open || []).map((o) => [o[0], o]));
  const legs = [], open = [];
  let traces = 0, stitched = 0;
  const dec = new TextDecoder();
  await readTar(archive(day, fetchPart, ua), (name) => /trace_full_[0-9a-f]{6}\.json$/.test(name), (name, bytes) => {
    traces++;
    let text;
    try { text = dec.decode(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 64 << 20 }) : bytes); } catch { return; }
    // (no airline callsign anywhere: not parsed at all)
    if (!/"flight":"[A-Z]{3}\d/.test(text)) return;
    let tr;
    try { tr = JSON.parse(text); } catch { return; }
    const f = flightsOf(tr);
    legs.push(...f.legs);
    if (f.open) open.push(f.open);
    // (in the air at midnight: its take-off from the day before)
    const o = f.first && before.get(String(tr.icao).toLowerCase());
    if (o && o[2] !== f.first.to && (o[1] === f.first.cs || !f.first.cs) && plausible(o[2], f.first.to, o[3], f.first.on)) { legs.push([o[0], o[1], o[2], f.first.to, o[3], f.first.on]); stitched++; }
    if (traces % 20000 === 0) log(`${day}: ${traces} traces, ${legs.length} flights, ${Math.round(Deno.memoryUsage().rss / 1e6)} MB`);
  });
  if (traces < 1000) throw new Error(`${day}: only ${traces} traces in the archive`);
  const out = { v: 1, day, built: Math.round(Date.now() / 1000), src: "adsb.lol globe_history_2026 (ODbL 1.0)", traces, stitched, legs, open };
  await writeAtomic(`${dir}/learnt/${day}.json`, JSON.stringify(out));
  return out;
}

/* ---------- the table ---------- */
// every day file of the last KEEP_DAYS days (counted back from the newest) into one table per callsign; older day
// files deleted
export async function aggregate(dir) {
  const names = [];
  try { for await (const f of Deno.readDir(`${dir}/learnt`)) if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f.name)) names.push(f.name); } catch { /* none */ }
  names.sort();
  if (!names.length) return null;
  const newest = Date.parse(names.at(-1).slice(0, 10) + "T00:00:00Z"), days = [], table = new Map();
  for (const name of names) {
    const t = Date.parse(name.slice(0, 10) + "T00:00:00Z");
    if (newest - t >= KEEP_DAYS * 86400000) { await Deno.remove(`${dir}/learnt/${name}`).catch(() => {}); continue; }
    const j = await readJson(`${dir}/learnt/${name}`);
    if (!Array.isArray(j?.legs)) continue;
    days.push(name.slice(0, 10));
    for (const [, cs, from, to, off] of j.legs) {
      const L = table.get(cs) || table.set(cs, []).get(cs);
      let e = L.find((x) => x[0] === from && x[1] === to);
      if (!e) { e = [from, to, 0, 0, 0]; L.push(e); }
      e[2]++; e[3] = Math.max(e[3], off); e[4] |= 1 << new Date(off * 1000).getUTCDay();
    }
  }
  const out = { v: 1, built: Math.round(Date.now() / 1000), days, src: "adsb.lol globe_history_2026 (ODbL 1.0)", cs: Object.fromEntries(table) };
  await writeAtomic(`${dir}/learnt-routes.json`, JSON.stringify(out));
  return { days, callsigns: table.size };
}

/* ---------- a run: the missing days of the last `back`, oldest first, then the table ---------- */
export async function run(dir, { back = 2, day = null, now = Date.now(), ...o } = {}) {
  const log = o.log || ((...a) => console.error(new Date().toISOString(), ...a));
  const want = [];
  if (day) want.push(day);
  else for (let i = back; i >= 1; i--) {
    const d = dayOf(new Date(now - i * 86400000));
    try { await Deno.stat(`${dir}/learnt/${d}.json`); } catch { want.push(d); }
  }
  const status = { ok: true, at: Math.round(now / 1000), days: [], legs: 0, error: null };
  for (const d of want) {
    try {
      const r = await buildDay(dir, d, { ...o, log });
      status.days.push(d); status.legs += r.legs.length;
      log(`learnt ${d}: ${r.traces} traces, ${r.legs.length} flights (${r.stitched} over midnight), ${r.open.length} in the air at midnight, ${Math.round(Deno.memoryUsage().rss / 1e6)} MB`);
    } catch (err) {
      // (a missing day stays missing: the next run tries again; the table keeps the days it has)
      status.ok = false; status.error = `${d}: ${err.message}`;
      log(`learnt ${d} failed: ${err.message}`);
    }
  }
  try {
    const a = await aggregate(dir);
    if (a) { status.day = a.days.at(-1) || null; status.callsigns = a.callsigns; status.table = a.days.length; }
  } catch (err) { status.ok = false; status.error = (status.error ? status.error + "; " : "") + "table: " + err.message; }
  await writeAtomic(`${dir}/learnt-status.json`, JSON.stringify(status));
  log(`learnt-routes: ${status.ok ? "ok" : "FAILED"} table ${status.table ?? 0} days to ${status.day ?? "-"}, ${status.callsigns ?? 0} callsigns${status.error ? ", " + status.error : ""}`);
  return status;
}

const defaultFetch = (url, ua) => fetch(url, { headers: { "User-Agent": ua }, redirect: "follow", signal: AbortSignal.timeout(600000) });
async function readJson(p) { try { return JSON.parse(await Deno.readTextFile(p)); } catch { return null; } }
async function writeAtomic(p, text) { await Deno.writeTextFile(p + ".tmp", text); await Deno.rename(p + ".tmp", p); }

if (import.meta.main) {
  const args = Deno.args, arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const dir = arg("--dir", "") || (() => { try { return Deno.env.get("AIR_STATE_DIR") || ""; } catch { return ""; } })();
  if (!dir) { console.error("usage: air-learn.mjs --dir <state dir> [--back 2] [--day YYYY-MM-DD]"); Deno.exit(2); }
  const s = await run(dir, { back: Math.max(1, Math.min(KEEP_DAYS, Number(arg("--back", "2")) || 2)), day: arg("--day", null) });
  Deno.exit(s.ok ? 0 : 1);
}
