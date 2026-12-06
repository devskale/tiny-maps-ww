// The aircraft relay: one small server that asks an open ADS-B service for the aircraft around a few fixed regions,
// at most once a second for everyone, and hands the map's visitors what lies in their view, plus a board of the
// arrivals and departures it saw at an airport. No visitor ever asks the ADS-B service directly (docs/aircraft.md).
//
//   deno run --allow-net --allow-env --allow-read relay/air.mjs
//   AIR_PORT=8790                         port (127.0.0.1 unless AIR_HOST says otherwise)
//   AIR_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at   the pages allowed to read it (CORS)
//   AIR_ALWAYS=wien                       regions read even when nobody looks (their boards keep their history)
//   AIR_GAP_MS=1100                       the least time between two requests to the primary source
//   AIR_FALLBACK_PER_DAY=400              how many requests a day the fallback may take (adsb.lol: 500 a day per address)
//   ADSBLOL_KEY=...                       a key for adsb.lol, if one was given (more requests a day, see its terms)
//   AIR_REPLAY=reading.json               no network: a recorded reading (adsb.fi's format), moved on along each track
//   AIR_NO_ROUTES=1                       no route lookups (standing-data files from GitHub)
// local/serve.mjs runs the same code inside the portable app, under /air on its own address.

import AIRPORTS from "./airports.json" with { type: "json" };

const R = Math.PI / 180, NM = 1852, FT = 0.3048, KT = NM / 3600;
const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };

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
for (const g of REGIONS) {
  const dLat = (g.nm * NM) / 111320, dLon = dLat / Math.cos(g.lat * R);
  g.box = [g.lon - dLon, g.lat - dLat, g.lon + dLon, g.lat + dLat];
}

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
  };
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
    fallbackPerDay: Math.max(0, Math.min(7000, Number(opts.fallbackPerDay ?? env("AIR_FALLBACK_PER_DAY", "400")) || 0)),
    lolKey: opts.lolKey ?? env("ADSBLOL_KEY", ""),
    replay: opts.replay ?? env("AIR_REPLAY", ""),
    routes: !(opts.noRoutes ?? env("AIR_NO_ROUTES", "") === "1"),
    ua: "tiny-maps-air-relay/1 (+https://github.com/marselnenaj/tiny-maps)",
    log: opts.log ?? ((...a) => console.error(new Date().toISOString(), ...a)),
  };
  const store = new Map();                 // hex -> the aircraft's latest reading
  const farShown = new Map();   // zoom -> hex -> when it was last handed out far out (see the cells below)
  const wantedAt = new Map();              // region -> when someone last looked at it
  const readAt = new Map();                // region -> when it was last read
  const stats = { primary: 0, fallback: 0, fails: 0, replay: 0, lastError: "", lolRemaining: null };
  let primaryDownUntil = 0, primaryFails = 0, lastPrimary = 0, lastFallback = 0, lolResetAt = 0, busy = false, stopped = false;

  /* ---------- the sources ---------- */
  const SOURCES = {
    // adsb.fi open data: 1 request a second, personal and non-commercial use, cite adsb.fi with a link
    adsbfi: { name: "adsb.fi", url: (g) => `https://opendata.adsb.fi/api/v3/lat/${g.lat}/lon/${g.lon}/dist/${Math.min(250, g.nm)}` },
    // adsb.lol: ODbL 1.0, 500 requests a day per address without a key
    adsblol: { name: "adsb.lol", url: (g) => `https://api.adsb.lol/v2/point/${g.lat}/${g.lon}/${Math.min(250, g.nm)}` },
  };
  async function fetchRegion(g, which) {
    const s = SOURCES[which];
    const headers = { "User-Agent": O.ua, "Accept-Encoding": "gzip" };
    if (which === "adsblol" && O.lolKey) headers["api-auth"] = O.lolKey;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(s.url(g), { headers, signal: ctl.signal });
      if (which === "adsblol") {
        const rem = Number(r.headers.get("x-ratelimit-remaining")), reset = Number(r.headers.get("x-ratelimit-reset"));
        if (Number.isFinite(rem)) stats.lolRemaining = rem;
        if (Number.isFinite(rem) && rem < 20 && Number.isFinite(reset)) lolResetAt = Date.now() + reset * 1000;
      }
      if (r.status === 429) { const ra = Number(r.headers.get("Retry-After")) || 60; if (which === "adsblol") lolResetAt = Date.now() + ra * 1000; throw new Error("429"); }
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      let now = Number(j.now) || Date.now() / 1000;
      if (now > 1e12) now /= 1000;
      const list = j.ac || j.aircraft || [];
      merge(list, now, s.name);
      readAt.set(g.id, Date.now());
      return true;
    } finally { clearTimeout(timer); }
  }
  function merge(list, now, src) {
    for (const raw of list) {
      const a = normalise(raw, now, src);
      if (!a) continue;
      const was = store.get(a.hex);
      if (was && was.pt > a.pt) continue;
      if (was && !a.cs) a.cs = was.cs;
      a.seenAt = Date.now();
      // its height and speed over the last half hour, a reading every 30 s at most (60 at most, for the card's
      // profiles), and since when it is in the readings; gone with it from the store
      a.first = was?.first ?? a.pt;
      a.hist = was?.hist || [];
      const last = a.hist[a.hist.length - 1];
      if (!last || a.pt - last[0] >= 30) {
        a.hist.push([Math.round(a.pt), a.ground ? 0 : a.alt ?? null, a.gs == null ? null : Math.round(a.gs)]);
        if (a.hist.length > 60) a.hist.shift();
      }
      store.set(a.hex, a);
    }
  }

  // a recorded reading played back: every aircraft moves on along its track at its speed (and climbs or sinks at
  // its rate), a little jitter on every position, and now and then a reading a few seconds old, so that a client's
  // smoothing is tested against what the real sources do
  let replayBase = null, replayStart = 0, replayN = 0, replayFrames = null;
  async function replayRegion(g) {
    if (!replayBase) {
      const text = await Deno.readTextFile(O.replay);
      replayStart = Date.now() - (Number(opts.replayAt ?? env("AIR_REPLAY_AT", "0")) || 0) * 1000;   // (AIR_REPLAY_AT: start that many seconds in)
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
    const dt = ((Date.now() - replayStart) / 1000) % 900, now = Date.now() / 1000;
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
    merge(out, now, "replay");
    readAt.set(g.id, Date.now());
    stats.replay++;
  }
  // a recording of many readings: the one it had at this moment (from its start, round and round), each aircraft as
  // old as it was then. Its clock is moved to now: a lap later every time is a lap's length on, so nothing goes back
  function replayRecording(g) {
    const F = replayFrames, first = F[0].t, span = F.at(-1).t - first + 2;
    const run = (Date.now() - replayStart) / 1000, lap = Math.floor(run / span), into = run - lap * span;
    let i = 0;
    while (i + 1 < F.length && F[i + 1].t - first <= into) i++;
    const f = F[i], now = replayStart / 1000 + lap * span + (f.t - first);
    const out = f.ac.filter((a) => Number.isFinite(a.lat) && dist(g.lat, g.lon, a.lat, a.lon) <= g.nm * NM);
    merge(out, now, "replay");
    readAt.set(g.id, Date.now());
    stats.replay++;
  }

  // which region next: the one wanted (looked at in the last minute, or always read) that is most overdue
  function pick() {
    const now = Date.now();
    let best = null, bs = 1;
    for (const g of REGIONS) {
      const wanted = O.always.has(g.id) || now - (wantedAt.get(g.id) || 0) < 60000;
      if (!wanted) continue;
      const due = (now - (readAt.get(g.id) || 0)) / g.every;
      if (due >= bs) { bs = due; best = g; }
    }
    return best;
  }
  async function tick() {
    if (stopped || busy) return;
    const now = Date.now();
    const usePrimary = now >= primaryDownUntil;
    const fallbackGap = O.fallbackPerDay ? 86400000 / O.fallbackPerDay : Infinity;
    if (O.replay) { if (now - lastPrimary < O.gap) return; }
    else if (usePrimary ? now - lastPrimary < O.gap : now - lastFallback < fallbackGap || now < lolResetAt) return;
    const g = pick();
    if (!g) return;
    busy = true;
    try {
      if (O.replay) { lastPrimary = now; await replayRegion(g); }
      else if (usePrimary) {
        lastPrimary = now;
        try { await fetchRegion(g, "adsbfi"); stats.primary++; primaryFails = 0; }
        catch (e) {
          stats.fails++; stats.lastError = "adsb.fi: " + e.message; primaryFails++;
          // three failures running (or a refusal): the fallback for five minutes
          if (primaryFails >= 3 || e.message === "429") { primaryDownUntil = Date.now() + 300000; primaryFails = 0; O.log("adsb.fi failing, fallback for 5 min:", e.message); }
        }
      } else {
        lastFallback = now;
        try { await fetchRegion(g, "adsblol"); stats.fallback++; } catch (e) { stats.fails++; stats.lastError = "adsb.lol: " + e.message; }
      }
    } finally { busy = false; }
    expire();
    track();
  }
  function expire() {
    const now = Date.now() / 1000;
    for (const [hex, a] of store) if (now - a.pt > 60) { gone(a); store.delete(hex); }
  }
  const loop = setInterval(() => tick().catch((e) => O.log("tick", e)), 200);

  /* ---------- the boards: what landed and took off at each airport, as the relay saw it ---------- */
  // per airport: per aircraft its state as last seen and what happened (landed, took off), kept for an hour
  const boards = new Map(AIRPORTS.map((ap) => [ap.icao, new Map()]));
  const apByIcao = new Map(AIRPORTS.map((ap) => [ap.icao, ap]));
  const near = (a, km) => AIRPORTS.filter((ap) => Math.abs(ap.lat - a.lat) < km / 111 && Math.abs(ap.lon - a.lon) < km / 60);
  function track() {
    const now = Date.now() / 1000;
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
        if (s === "L" || s === "D") a.st = s + ":" + ap.icao;
        const onGround = s === "T" || s === "G" || s === "R";
        if (onGround && x.last && (x.last === "L" || x.lastAir) && !x.landed && d < 6000) x.landed = now;
        // (first seen rolling fast on the runway, nothing known before: landing or taking off, not told apart yet)
        if (s === "R" && !x.last && (a.vr ?? 0) <= 0) x.firstS = "R";
        if (!s && x.last === "L" && a.alt != null && (a.alt - ap.ft) * FT < 150 && d < 5000) x.landed = now;
        if (s === "D" && !x.departed) {
          // seen on the ground here before: it took off now; else when it would have, from how far it has come
          if (x.last === "T" || x.last === "G" || x.last === "R") x.departed = now;
          else { x.departed = now - d / Math.max(60, (a.gs ?? 150) * KT); x.est = true; }
        }
        if (s === "L") x.eta = now + d / Math.max(50, (a.gs ?? 140) * KT * 0.85);
        x.lastAir = !a.ground && d < 8000 && !onGround;
        if (s) x.last = s;
        x.gs = a.gs;
        B.set(a.hex, x);
      }
    }
    for (const B of boards.values()) for (const [k, x] of B) if (now - x.at > 3600) B.delete(k);
  }
  // an aircraft that left the readings: one that was coming down onto the runway, low and close, has landed
  function gone(a) {
    const now = Date.now() / 1000;
    for (const ap of near(a, 10)) {
      const x = boards.get(ap.icao).get(a.hex);
      if (x && x.last === "L" && !x.landed && a.alt != null && (a.alt - ap.ft) * FT < 300 && dist(a.lat, a.lon, ap.lat, ap.lon) < 8000) { x.landed = now; x.est = true; }
    }
  }
  async function board(ap) {
    const now = Date.now() / 1000, B = boards.get(ap.icao), arr = [], dep = [];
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
      const a = store.get(x.hex);
      // (what is known now: a board never waits for route files; those are fetched in the background, see track())
      const rt = x.cs ? routeCache.get(x.cs)?.route : null;
      // (once known, kept: a reading where the route does not fit for a moment does not take it off the board)
      const other = (side === "arr" ? (rt?.to?.icao === ap.icao ? rt.from : null) : (rt?.from?.icao === ap.icao ? rt.to : null)) || x[side];
      x[side] = other;
      return { hex: x.hex, cs: x.cs || "", t: x.t || "", st, time: Math.round(time), est: !!x.est || st === "approach", place: other ? { icao: other.icao, iata: other.iata, city: other.city } : null };
    }));
    return { apt: { icao: ap.icao, iata: ap.iata, name: ap.name, city: ap.city, tz: ap.tz }, tracked: REGIONS.some((g) => Date.now() - (readAt.get(g.id) || 0) < 120000 && dist(g.lat, g.lon, ap.lat, ap.lon) < g.nm * NM),
      now: Math.round(now), arr: await rows(arr, "arr"), dep: await rows(dep, "dep") };
  }
  const regionOf = (ap) => REGIONS.find((g) => dist(g.lat, g.lon, ap.lat, ap.lon) < g.nm * NM * 0.8);

  /* ---------- routes and names: vradarserver's standing data (CC0), one file per airline, fetched when needed ---------- */
  const SD = "https://raw.githubusercontent.com/vradarserver/standing-data/main";
  const files = new Map();         // path -> { at, rows: Map | null } (null: not there)
  const routeCache = new Map();    // callsign -> { at, route }
  let sdChain = Promise.resolve(), airlines = null, airlinesAt = 0;
  // one file at a time, a second apart at least; kept a day (a missing one six hours)
  function sdFile(path, parse) {
    const f = files.get(path);
    if (f && Date.now() - f.at < (f.rows ? 86400000 : 21600000)) return f.rows;
    if (!O.routes) return null;
    const job = sdChain.then(async () => {
      const again = files.get(path);
      if (again && Date.now() - again.at < 60000) return again.rows;
      await new Promise((r) => setTimeout(r, 1000));
      let rows = null;
      try {
        const r = await fetch(`${SD}/${path}`, { headers: { "User-Agent": O.ua } });
        if (r.ok) rows = parse(await r.text());
      } catch (e) { stats.lastError = "standing-data: " + e.message; }
      files.set(path, { at: Date.now(), rows });
      if (files.size > 400) files.delete(files.keys().next().value);
      return rows;
    });
    sdChain = job.catch(() => null);
    return job;
  }
  const csvRows = (text) => text.replace(/^﻿/, "").split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(","));
  async function airport(icao) {
    if (apByIcao.has(icao)) return apByIcao.get(icao);
    if (!/^[A-Z0-9]{4}$/.test(icao)) return null;
    const rows = await sdFile(`airports/schema-01/${icao[0]}/${icao.slice(0, 2)}.csv`, (t) => new Map(csvRows(t).map((c) => [c[2] || c[0], c])));
    const c = rows?.get(icao);
    return c ? { icao, iata: c[3], name: c[1], city: c[4], lat: Number(c[6]), lon: Number(c[7]) } : null;
  }
  async function airline(code) {
    if (!airlines || Date.now() - airlinesAt > 86400000) {
      const rows = await sdFile("airlines/schema-01/airlines.csv", (t) => new Map(csvRows(t).filter((c) => c[2]).map((c) => [c[2], { name: c[1], iata: c[3] }])));
      if (rows) { airlines = rows; airlinesAt = Date.now(); }
    }
    return airlines?.get(code) || null;
  }
  // a callsign's route, checked against where the aircraft is: within 50 nautical miles (or a fifth of the leg) of
  // the great circle of one of its legs, flying that leg's way. A route that does not fit is no route
  async function route(a) {
    const cs = a.cs, hit = routeCache.get(cs);
    if (hit && Date.now() - hit.at < 600000 && hit.pt === a.pt) return hit.route;
    const m = /^([A-Z]{3})(\d)[A-Z0-9]*$/.exec(cs);
    let out = null;
    if (m) {
      const parse = (t) => new Map(csvRows(t).map((c) => [c[0], c[4]]));
      let rows = await sdFile(`routes/schema-01/${m[1][0]}/${m[1]}-all.csv`, parse);
      if (!rows) rows = await sdFile(`routes/schema-01/${m[1][0]}/${m[1]}-${m[2]}.csv`, parse);
      const codes = rows?.get(cs)?.split("-") || [];
      for (let i = 0; i + 1 < codes.length && !out; i++) {
        const [p, q] = await Promise.all([airport(codes[i]), airport(codes[i + 1])]);
        if (!p || !q) continue;
        const { xt, along, len } = crossTrack(a.lat, a.lon, p, q);
        if (xt > Math.max(50 * NM, 0.2 * len) || along > len + 50 * NM) continue;
        const dq = dist(a.lat, a.lon, q.lat, q.lon);
        if (a.trk != null && dq > 30000 && angle(a.trk, bearing(a.lat, a.lon, q.lat, q.lon)) > 90 && !a.ground) continue;
        // (near the leg's end and climbing, or near its start and coming down: the other way round, not this leg)
        // (a steady climb of over 1,000 ft a minute: a few hundred up or down is level flight's noise, or an
        // arrival levelling off for the runway's line)
        if (!a.ground && dq < 60000 && (a.vr ?? 0) > 1000) continue;
        if (!a.ground && dist(a.lat, a.lon, p.lat, p.lon) < 60000 && (a.vr ?? 0) < -1000 && dq > 60000) continue;
        out = { from: p, to: q };
      }
      // (taken off here but the route ends here, or landing here and it starts here: the wrong way round)
      const st = a.st || "";
      if (out && st.startsWith("D:") && out.from.icao !== st.slice(2)) out = null;
      if (out && st.startsWith("L:") && out.to.icao !== st.slice(2)) out = null;
    }
    routeCache.set(cs, { at: Date.now(), pt: a.pt, route: out });
    if (routeCache.size > 5000) routeCache.delete(routeCache.keys().next().value);
    return out;
  }

  /* ---------- the answers ---------- */
  const answers = new Map();   // the same question within a second: the same answer, zipped once
  const perIp = new Map();
  function cors(req) {
    const o = req.headers.get("Origin");
    return o && O.origins.includes(o) ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : { Vary: "Origin" };
  }
  async function reply(req, body, maxAge, status = 200) {
    const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
    const headers = { "Content-Type": "application/json", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin", ...cors(req) };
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
    let best = null, bd = 40000;
    for (const ap of near(a, 40)) { const d = dist(a.lat, a.lon, ap.lat, ap.lon); if (d < bd) { bd = d; best = ap; } }
    a.geo = { lat: a.lat, lon: a.lon, m: best ? Math.round(best.ft * FT) : 0 };
    return a.geo.m;
  }
  function regionsFor(w, s, e, n) {
    return REGIONS.filter((g) => !(g.box[2] < w || g.box[0] > e || g.box[3] < s || g.box[1] > n));
  }
  function inView(q) {
    const b = (q.get("b") || "").split(",").map(Number);
    if (b.length !== 4 || !b.every(Number.isFinite)) return null;
    let [w, s, e, n] = b;
    w = Math.max(-180, w); e = Math.min(180, e); s = Math.max(-85, s); n = Math.min(85, n);
    if (e <= w || n <= s) return null;
    const z = Math.max(0, Math.min(22, Number(q.get("z")) || 10));
    for (const g of regionsFor(w, s, e, n)) wantedAt.set(g.id, Date.now());
    // far out: one aircraft per cell of the view, those in the air and the larger first. One already shown at this
    // zoom in the last two minutes keeps its place before any other: as aircraft cross the cells' edges the choice
    // would otherwise jump from one to the next, and on the map they vanished and came back
    const cell = z < 8 ? 0.125 * 2 ** (8 - z) : 0, taken = new Set(), rank = { W: 0, N: 1, R: 2, S: 3, H: 4 };
    let list = [...store.values()].filter((a) => a.lon >= w && a.lon <= e && a.lat >= s && a.lat <= n);
    if (cell) {
      const nowMs = Date.now(), shown = farShown.get(z) || farShown.set(z, new Map()).get(z);
      const kept = (a) => (nowMs - (shown.get(a.hex) || 0) < 120000 ? 0 : 1);
      list.sort((p, q2) => (p.ground - q2.ground) || kept(p) - kept(q2) || rank[p.cls] - rank[q2.cls] || (p.hex < q2.hex ? -1 : 1));
      list = list.filter((a) => { const k = Math.floor(a.lon / cell) + ":" + Math.floor(a.lat / cell); if (taken.has(k)) return false; taken.add(k); return true; });
      for (const a of list) shown.set(a.hex, nowMs);
      if (shown.size > 20000) for (const [hex, t] of shown) if (nowMs - t > 120000) shown.delete(hex);
    }
    const now = Date.now() / 1000;
    const src = [...new Set(list.map((a) => a.src))];
    return { now: Math.round(now * 1000) / 1000, src, ac: list.slice(0, 800).map((a) => [a.hex, a.cs, a.t, a.r,
      Math.round(a.lat * 1e5) / 1e5, Math.round(a.lon * 1e5) / 1e5, a.ground ? null : a.alt, a.gs == null ? null : Math.round(a.gs),
      a.trk == null ? null : Math.round(a.trk * 10) / 10, a.vr == null ? null : Math.round(a.vr), Math.round((now - a.pt) * 100) / 100, a.cls, a.st || "", groundOf(a)]) };
  }
  async function handle(req, info) {
    const url = new URL(req.url), base = opts.base || "";
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("GET only", { status: 405 });
    // a guard against a script asking in a loop: at most 10 questions a second from one address
    // (behind a Cloudflare Tunnel every request comes from 127.0.0.1: AIR_TRUST_PROXY=1 takes the visitor's address
    // from Cloudflare's CF-Connecting-IP, else from X-Forwarded-For; only set it where a proxy in front sets these)
    const proxied = env("AIR_TRUST_PROXY") === "1" && (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0])?.trim();
    const ip = proxied || info?.remoteAddr?.hostname || "?";
    const sec = Math.floor(Date.now() / 1000), c = perIp.get(ip);
    if (c && c.sec === sec) { if (++c.n > 10) return reply(req, { error: "busy" }, 1, 429); } else perIp.set(ip, { sec, n: 1 });
    if (perIp.size > 10000) perIp.clear();
    const key = path + url.search, kept = answers.get(key);
    if (kept && Date.now() - kept.at < 1000 && path === "/") return reply(req, kept.body, 1);
    if (path === "/" || path === "") {
      const body = inView(url.searchParams);
      if (!body) return reply(req, { error: "b=west,south,east,north" }, 60, 400);
      const text = JSON.stringify(body);
      answers.set(key, { at: Date.now(), body: text });
      if (answers.size > 500) answers.delete(answers.keys().next().value);
      return reply(req, text, 1);
    }
    if (path === "/board") {
      let ap = apByIcao.get((url.searchParams.get("apt") || "").toUpperCase());
      const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
      if (!ap && Number.isFinite(lat) && Number.isFinite(lon)) ap = AIRPORTS.find((x) => dist(lat, lon, x.lat, x.lon) < 8000);
      if (!ap) return reply(req, { apt: null }, 300);
      // looking at a board keeps its region read
      const g = regionOf(ap); if (g) wantedAt.set(g.id, Date.now());
      return reply(req, await board(ap), 5);
    }
    if (path === "/flight") {
      const a = store.get((url.searchParams.get("hex") || "").toLowerCase());
      if (!a) return reply(req, { hex: null }, 5);
      // (a lookup that has to fetch its files first answers without them after 2.5 s; it goes on, and the card asks again)
      const both = Promise.all([a.cs ? route(a) : null, /^[A-Z]{3}\d/.test(a.cs) ? airline(a.cs.slice(0, 3)) : null]);
      const [rt, al, pending] = await Promise.race([both, new Promise((r) => setTimeout(() => r([null, null, true]), 2500))]);
      const pl = (p) => p && { icao: p.icao, iata: p.iata, name: p.name, city: p.city, lat: p.lat, lon: p.lon };
      // (its take-off, when the relay saw it at the airport it came from: then, or estimated from how far it had come
      // when first seen climbing out; and the landing it expects when it is coming down at the one it goes to)
      const off = rt && boards.get(rt.from.icao)?.get(a.hex), on = rt && boards.get(rt.to.icao)?.get(a.hex);
      return reply(req, { hex: a.hex, cs: a.cs, t: a.t, desc: a.desc, r: a.r, airline: al, route: rt && { from: pl(rt.from), to: pl(rt.to) }, st: a.st || "",
        at: a.st ? { [a.st.slice(2)]: apByIcao.get(a.st.slice(2))?.city } : {}, src: a.src, now: Math.round(Date.now() / 1000),
        first: Math.round(a.first ?? a.pt), dep: off?.departed ? { t: Math.round(off.departed), est: !!off.est } : null,
        eta: on?.eta && !on.landed ? Math.round(on.eta) : null, hist: a.hist || [], pending: !!pending }, pending ? 1 : 10);
    }
    if (path === "/health") {
      const wanted = [...wantedAt].filter(([, t]) => Date.now() - t < 60000).map(([id]) => id);
      return reply(req, { ok: true, aircraft: store.size, wanted, always: [...O.always], primaryDown: Date.now() < primaryDownUntil, ...stats }, 1);
    }
    return reply(req, { error: "not here" }, 60, 404);
  }
  return { handle, close() { stopped = true; clearInterval(loop); }, _store: store, _boards: boards, _tick: tick, _track: track };
}

if (import.meta.main) {
  const relay = createRelay();
  const port = Number(env("AIR_PORT", "8790")), hostname = env("AIR_HOST", "127.0.0.1");
  Deno.serve({ port, hostname, onListen: () => console.error(`air relay on http://${hostname}:${port}`) }, (req, info) => relay.handle(req, info));
}
