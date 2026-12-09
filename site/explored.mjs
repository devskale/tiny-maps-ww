/* ---------- Entdeckt: the places you have been, as fog of war (docs/explored.md, Bogen "tiny vienna", page "Entdeckt")
   Off until the person turns it on. While it is on and the page is in front, the device's position marks the cells of
   a grid of about 25 to 30 metres (Web Mercator tiles of zoom 20) it passes through; the path itself, the times and
   the positions are never kept. Kept on this device only (IndexedDB, else localStorage): the cells, the kilometres by
   way of moving (on foot, bike, car), the days with a way, the first and last day in each district, how many nights
   each coarse square (zoom 16) saw, and the milestones reached. Nothing is sent anywhere.
   The map view: the whole map under a veil in the panels' colour, a heatmap layer whose colour at density 0 is the
   fog and clear where cells are; drawn by the graphics chip at a quarter of the resolution, no work per frame here.
   Progress: the city's streets (roads.json) sampled every 20 m; a sample counts once a visited cell lies next to it. */

const Z = 20, N = 2 ** Z, R = 6378137;
const DB_NAME = "tiny-explored", DB_STORE = "kv", LS_KEY = "tv-explored-data";
const MAX_ACC = 30;          // metres: a fix less accurate than this is not used
const JUMP = 70;             // m/s: faster than this from the last fix is a jump (the next fix must confirm it)
const FAST = 45;             // m/s: faster than this (a train at speed, a plane) marks nothing
const FILL_S = 30, FILL_M = 400; // two fixes at most this far apart in time and space: the cells between are filled
const WALK = 2.8, BIKE = 8.5; // m/s: up to this on foot, up to this by bike, faster by car
const REVEAL_M = 45;         // metres around a cell that the fog clears
const STEPS = [10, 25, 50, 75, 90, 100];
const KM_STEPS = [10, 50, 100, 250, 500, 1000];
const FOG = "rgba(22,30,48,0.62)", LAMP = "#FFCF5A";
const HIDE = /^(pois|favs|places-q|blitzer|ampeln)/;

const lonX = (lon) => Math.floor(((lon + 180) / 360) * N);
const latY = (lat) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N); };
const cellOf = (lon, lat) => lonX(lon) * N + latY(lat);
const cellX = (id) => Math.floor(id / N), cellY = (id) => id % N;
function cellLonLat(id) {
  const x = cellX(id) + 0.5, y = cellY(id) + 0.5, n = Math.PI - (2 * Math.PI * y) / N;
  return [(x / N) * 360 - 180, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))];
}
const metres = (a, b) => {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540);
};
// the cell's side in metres at a latitude
const cellM = (lat) => (2 * Math.PI * R * Math.cos((lat * Math.PI) / 180)) / N;
// the day of a time on this device's clock, as days since 1970
const dayOf = (t) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 86400000);
const dayDate = (d) => new Date(d * 86400000 + 12 * 3600000);

/* ---------- storage: one record, the cells packed per zoom-14 square (a 4-byte square, a 2-byte count, 2 bytes a cell) */
function pack(cells) {
  // (grouped per square first and sorted per square: a year of cells packs in a few milliseconds)
  const tiles = new Map();
  for (const id of cells) {
    const x = cellX(id), y = cellY(id), t = (x >> 6) * 16384 + (y >> 6);
    (tiles.get(t) || tiles.set(t, []).get(t)).push(((x & 63) << 6) | (y & 63));
  }
  let size = 0;
  for (const l of tiles.values()) size += 6 + 2 * l.length;
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  let o = 0;
  for (const t of Float64Array.from(tiles.keys()).sort()) {
    const l = Uint16Array.from(tiles.get(t)).sort();
    dv.setUint32(o, t); dv.setUint16(o + 4, l.length); o += 6;
    for (const c of l) { dv.setUint16(o, c); o += 2; }
  }
  return new Uint8Array(buf);
}
function unpack(bytes, into = new Set()) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let o = 0; o + 6 <= bytes.byteLength;) {
    const t = dv.getUint32(o), n = dv.getUint16(o + 4); o += 6;
    const tx = Math.floor(t / 16384), ty = t % 16384;
    for (let i = 0; i < n && o + 2 <= bytes.byteLength; i++, o += 2) {
      const c = dv.getUint16(o), x = tx * 64 + (c >> 6), y = ty * 64 + (c & 63);
      if (x < N && y < N) into.add(x * N + y);
    }
  }
  return into;
}
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const BAD_KEY = new Set(["__proto__", "constructor", "prototype"]);
const freshStats = () => ({ v: 1, since: null, last: null, days: [], m: [0, 0, 0], dist: {}, night: {}, ms: [], salt: [Math.random(), Math.random()] });
function cleanStats(s) {
  const o = freshStats();
  if (!s || typeof s !== "object") return o;
  const num = (v) => (Number.isFinite(v) ? v : null);
  o.since = num(s.since); o.last = num(s.last);
  if (Array.isArray(s.days)) o.days = [...new Set(s.days.filter(Number.isInteger))].sort((a, b) => a - b).slice(-4000);
  if (Array.isArray(s.m)) o.m = [0, 1, 2].map((i) => Math.max(0, num(s.m[i]) || 0));
  if (s.dist && typeof s.dist === "object") {
    let dn = 0;
    for (const [k, v] of Object.entries(s.dist)) {
      if (dn >= 2000) break;
      if (typeof k === "string" && k.length < 160 && !BAD_KEY.has(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isInteger)) { o.dist[k] = v; dn++; }
    }
  }
  if (s.night && typeof s.night === "object") {
    let nn = 0;
    for (const [k, v] of Object.entries(s.night)) {
      if (nn >= 200) break;
      if (/^\d+$/.test(k) && !BAD_KEY.has(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isInteger)) { o.night[k] = v; nn++; }
    }
  }
  if (Array.isArray(s.ms)) o.ms = s.ms.filter((x) => typeof x === "string" && x.length < 200).slice(0, 2000);
  if (Array.isArray(s.salt) && s.salt.length === 2 && s.salt.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) o.salt = s.salt;
  return o;
}
function idb() {
  return new Promise((ok, fail) => {
    if (!self.indexedDB) { fail(new Error("no indexedDB")); return; }
    const rq = indexedDB.open(DB_NAME, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(DB_STORE);
    rq.onsuccess = () => ok(rq.result);
    rq.onerror = () => fail(rq.error);
  });
}
function idbDo(db, mode, fn) {
  return new Promise((ok, fail) => {
    const tx = db.transaction(DB_STORE, mode), rq = fn(tx.objectStore(DB_STORE));
    tx.oncomplete = () => ok(rq?.result); tx.onerror = () => fail(tx.error); tx.onabort = () => fail(tx.error);
  });
}

/* ---------- the module: one per page ---------- */
export function setup(ctx) {
  const { map, tr, LOCALE } = ctx;
  if (ctx.css && !document.getElementById("exploredCss")) document.head.append(Object.assign(document.createElement("link"), { id: "exploredCss", rel: "stylesheet", href: ctx.css }));
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const on = () => localStorage.getItem("tv-explored") === "on";
  const nf1 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
  const km = (m) => (m < 10000 ? nf1 : nf0).format(m / 1000);
  const pct = (a, b) => (b > 0 ? Math.min(100, Math.floor((100 * a) / b)) : 0);
  // (as shown: under 1 % with its tenth, so the first walk in a big city does not read as nothing)
  const pctText = (a, b) => { const v = b > 0 ? (100 * a) / b : 0; return v > 0 && v < 1 ? nf1.format(Math.max(0.1, Math.floor(v * 10) / 10)) : String(Math.min(100, Math.floor(v))); };
  // a day: "heute", this year's without the year, earlier ones with it
  const areas = (c) => tr(c.areaWord === "Stadtteil" ? "Stadtteile" : "Bezirke");
  const fmtDay = (d) => {
    if (d == null) return "";
    if (d === dayOf(Date.now())) return tr("heute");
    const sameYear = dayDate(d).getFullYear() === new Date().getFullYear();
    return dayDate(d).toLocaleDateString(LOCALE, sameYear ? { day: "numeric", month: "numeric" } : { day: "numeric", month: "numeric", year: "numeric" });
  };

  const S = { cells: new Set(), stats: freshStats(), loaded: null, db: null, dirty: false, saveT: 0, size: 0,
    last: null, pending: null, fresh: 0, watch: 0, view: false, hidden: [], prog: new Map(), progT: 0, permission: "unknown" };

  // ---- loading and saving
  S.loaded = (async () => {
    try {
      S.db = await idb();
      const rec = await idbDo(S.db, "readonly", (s) => s.get("data"));
      if (rec) { S.stats = cleanStats(rec.stats); if (rec.cells) unpack(new Uint8Array(rec.cells), S.cells); S.size = rec.cells?.byteLength || 0; S.rev = rec.rev || 0; S.wiped = rec.wiped || 0; }
    } catch {
      S.db = null;
      try {
        const rec = JSON.parse(localStorage.getItem(LS_KEY) || "null");
        if (rec) { unpack(unb64(rec.cells || ""), S.cells); S.stats = cleanStats(rec.stats); S.size = (rec.cells || "").length; S.rev = rec.rev || 0; S.wiped = rec.wiped || 0; }
      } catch {}
    }
  })();
  // (two tabs of the map at once: each write first takes in what another tab wrote since, and "Alles löschen" in one
  // empties the others at their next write, so nothing comes back)
  const readRec = async () => {
    try { if (S.db) return await idbDo(S.db, "readonly", (s) => s.get("data")); } catch {}
    try { const r = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (r) r.cells = unb64(r.cells || "").buffer; return r; } catch { return null; }
  };
  const write = async (rec) => {
    try {
      if (!S.db) throw new Error("no db");
      await idbDo(S.db, "readwrite", (s) => s.put(rec, "data"));
    } catch {
      try { localStorage.setItem(LS_KEY, JSON.stringify({ ...rec, cells: b64(new Uint8Array(rec.cells)) })); } catch {}
    }
  };
  const save = async () => {
    clearTimeout(S.saveT); S.saveT = 0;
    if (!S.dirty) return;
    S.dirty = false;
    const rec = await readRec();
    if (rec && (rec.rev || 0) !== (S.rev || 0)) {
      if ((rec.wiped || 0) !== (S.wiped || 0)) { S.cells.clear(); S.stats = cleanStats(rec.stats); S.prog.clear(); S.wiped = rec.wiped; }
      else { if (rec.cells) unpack(new Uint8Array(rec.cells), S.cells); mergeStats(cleanStats(rec.stats)); }
    }
    const bytes = pack(S.cells);
    S.size = bytes.byteLength;
    S.rev = (rec?.rev || 0) + 1;
    await write({ v: 1, rev: S.rev, wiped: S.wiped || 0, cells: bytes.buffer, stats: S.stats });
  };
  const changed = () => { S.dirty = true; if (!S.saveT) S.saveT = setTimeout(() => { S.wake++; save(); }, 30000); };
  addEventListener("pagehide", () => { save(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });

  /* ---- the city and its districts at a point (the nine cities of Austria have districts and streets) */
  const cityList = Object.values(ctx.CITIES).filter((c) => !c.mode && c.bounds);
  const cityAt = (p) => cityList.find((c) => p[0] >= c.bounds[0][0] && p[0] <= c.bounds[1][0] && p[1] >= c.bounds[0][1] && p[1] <= c.bounds[1][1]) || null;
  const geo = new Map();   // slug -> promise of { names, polys: [[rings, bbox]], areaWord }
  function districts(c) {
    if (!geo.has(c.slug)) geo.set(c.slug, fetch(`/data/${c.slug}/districts.json?v=${ctx.DV}`).then((r) => r.json()).then((fc) => {
      const out = { names: [], nrs: [], polys: [] };
      for (const f of fc.features || []) {
        const g = f.geometry, polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
        let w = 180, s = 90, e = -180, n = -90;
        for (const p of polys) for (const [x, y] of p[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
        out.names.push(String(f.properties?.name || "")); out.nrs.push(f.properties?.nr ?? null); out.polys.push([polys, [w, s, e, n]]);
      }
      return out;
    }).catch(() => ({ names: [], nrs: [], polys: [] })));
    return geo.get(c.slug);
  }
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  function districtAt(d, x, y) {
    for (let i = 0; i < d.polys.length; i++) {
      const [polys, [w, s, e, n]] = d.polys[i];
      if (x < w || x > e || y < s || y > n) continue;
      for (const p of polys) if (inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h))) return i;
    }
    return -1;
  }

  /* ---- recording: one way in for the browser's watch, the app's positions and the test hook ---- */
  let lastDistrictKey = null;
  function mark(lon, lat) {
    const id = cellOf(lon, lat);
    if (S.cells.has(id)) return false;
    S.cells.add(id); S.fresh++;
    return true;
  }
  function note(fix) {
    const day = dayOf(fix.t), s = S.stats;
    if (s.since == null || day < s.since) s.since = day;
    if (s.last == null || day > s.last) s.last = day;
    if (s.days[s.days.length - 1] !== day && !s.days.includes(day)) { s.days.push(day); s.days.sort((a, b) => a - b); }
    // nights: the zoom-16 square where the person is between 22:00 and 05:00, counted once a night
    const h = new Date(fix.t).getHours();
    if (h >= 22 || h < 5) {
      const night = dayOf(fix.t - 12 * 3600000), sq = String(Math.floor(lonX(fix.lon) / 16) * 65536 + Math.floor(latY(fix.lat) / 16));
      const v = s.night[sq] || [0, -1];
      if (v[1] !== night) { s.night[sq] = [v[0] + 1, night]; trimNights(); }
    }
    // the district: its first and last day (looked up again once the position is in another zoom-16 square)
    const c = cityAt([fix.lon, fix.lat]);
    const sq16 = `${Math.floor(lonX(fix.lon) / 16)}:${Math.floor(latY(fix.lat) / 16)}:${day}`;
    if (c && sq16 !== lastDistrictKey) {
      lastDistrictKey = sq16;
      districts(c).then((d) => {
        const i = districtAt(d, fix.lon, fix.lat);
        if (i < 0) return;
        const k = `${c.slug}/${d.names[i]}`, v = s.dist[k];
        s.dist[k] = v ? [Math.min(v[0], day), Math.max(v[1], day)] : [day, day];
        changed();
      });
    }
  }
  // another's numbers taken in: the earliest first day, the latest last, the larger distance, every day and milestone
  function mergeStats(t) {
    const s = S.stats;
    s.since = [s.since, t.since].filter((x) => x != null).reduce((a, b) => Math.min(a, b), Infinity); if (!Number.isFinite(s.since)) s.since = null;
    s.last = [s.last, t.last].filter((x) => x != null).reduce((a, b) => Math.max(a, b), -Infinity); if (!Number.isFinite(s.last)) s.last = null;
    s.days = [...new Set([...s.days, ...t.days])].sort((a, b) => a - b);
    s.m = s.m.map((v, i) => Math.max(v, t.m[i]));
    for (const [k, v] of Object.entries(t.dist)) { if (BAD_KEY.has(k)) continue; const w = Object.hasOwn(s.dist, k) ? s.dist[k] : null; s.dist[k] = w ? [Math.min(w[0], v[0]), Math.max(w[1], v[1])] : v; }
    for (const [k, v] of Object.entries(t.night)) { if (BAD_KEY.has(k)) continue; const w = Object.hasOwn(s.night, k) ? s.night[k] : null; s.night[k] = w ? [Math.max(w[0], v[0]), Math.max(w[1], v[1])] : v; }
    trimNights();
    s.ms = [...new Set([...s.ms, ...t.ms])];
  }
  function trimNights() {
    const e = Object.entries(S.stats.night);
    if (e.length <= 40) return;
    e.sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]);
    S.stats.night = Object.fromEntries(e.slice(0, 30));
  }
  function feed(fixes) {
    if (!on()) return 0;
    let n = 0;
    for (const raw of fixes || []) {
      const fix = { lon: Number(raw.lon), lat: Number(raw.lat), acc: Number(raw.acc ?? raw.accuracy ?? 999), t: Number(raw.t ?? raw.time ?? Date.now()) };
      if (![fix.lon, fix.lat, fix.acc, fix.t].every(Number.isFinite) || Math.abs(fix.lat) > 85 || Math.abs(fix.lon) > 180) continue;
      if (fix.acc > MAX_ACC) continue;
      const last = S.last;
      if (last && fix.t <= last.t) continue;
      if (!last) { S.last = fix; mark(fix.lon, fix.lat); note(fix); n++; continue; }
      const dt = (fix.t - last.t) / 1000, d = metres([last.lon, last.lat], [fix.lon, fix.lat]), v = d / Math.max(dt, 0.5);
      if (v > JUMP && dt < 600) {
        // a jump: kept aside until the next fix agrees with it (one wild fix marks nothing)
        const p = S.pending;
        if (p && fix.t > p.t && metres([p.lon, p.lat], [fix.lon, fix.lat]) / Math.max((fix.t - p.t) / 1000, 0.5) <= JUMP) {
          S.pending = null; S.last = p; mark(p.lon, p.lat); note(p);
          const dt2 = (fix.t - p.t) / 1000, d2 = metres([p.lon, p.lat], [fix.lon, fix.lat]);
          step(p, fix, dt2, d2); n++;
        } else S.pending = fix;
        continue;
      }
      S.pending = null;
      step(last, fix, dt, d); n++;
    }
    if (n) { changed(); if (S.view) refreshSoon(); }
    return n;
  }
  function step(a, b, dt, d) {
    const v = d / Math.max(dt, 0.5);
    if (v > FAST) { S.last = b; return; }   // a train at speed, a plane: nothing marked, nothing counted
    // standing still: a fix within its own uncertainty of the last one adds no way
    if (d < Math.max(8, 0.6 * b.acc) && dt < FILL_S * 4) { mark(b.lon, b.lat); return; }
    if (dt <= FILL_S && d <= FILL_M) {
      const n = Math.ceil(d / 8);
      for (let i = 1; i <= n; i++) mark(a.lon + ((b.lon - a.lon) * i) / n, a.lat + ((b.lat - a.lat) * i) / n);
      S.stats.m[v <= WALK ? 0 : v <= BIKE ? 1 : 2] += d;
    } else mark(b.lon, b.lat);
    S.last = b;
    note(b);
  }

  /* where the positions come from, lightest first:
     - the positions the map already has (your location shown, a navigation, the GPS getting ready for one): fromMap,
       no GPS of its own;
     - only with "Unterwegs aufzeichnen" on: a watch of its own, without high accuracy (the phone's own mix of GPS,
       Wi-Fi and cells), positions up to 15 s old taken as they are; while the page is hidden it is off, and after two
       minutes without 15 m of movement it pauses, then asks the cheap way (no high accuracy, an answer up to a
       minute old) every three minutes whether you moved, and goes on when you did or when the map has a new position.
     Never a timer per frame; the data is written every 30 s at most, and when the page goes to the background */
  const geoOk = "geolocation" in navigator;
  const own = () => on() && localStorage.getItem("tv-explored-own") === "on";
  const T = { still: 120000, check: 180000, checkAge: 60000, ...(ctx.test && window.__exploredTiming) };
  S.wake = 0; S.paused = false; S.anchor = null; S.stillT = 0; S.checkT = 0;
  const fixOf = (p) => ({ lon: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy, t: p.timestamp || Date.now() });
  function moved(f) {
    if (!S.anchor || metres([S.anchor.lon, S.anchor.lat], [f.lon, f.lat]) > 15) {
      S.anchor = f;
      clearTimeout(S.stillT);
      if (S.watch) S.stillT = setTimeout(() => { S.wake++; pause(); }, T.still);
      return true;
    }
    return false;
  }
  function watchStart() {
    if (!geoOk || S.watch || !own() || document.hidden) return;
    clearTimeout(S.checkT); S.checkT = 0; S.paused = false;
    S.watch = navigator.geolocation.watchPosition((p) => {
      S.wake++;
      S.permission = "granted";
      const f = fixOf(p);
      moved(f);
      feed([f]);
    }, (err) => {
      if (err.code === 1) { S.permission = "denied"; watchStop(); if (S.panel) render(); }
    }, { enableHighAccuracy: false, maximumAge: 15000, timeout: 60000 });
    clearTimeout(S.stillT);
    S.stillT = setTimeout(() => { S.wake++; pause(); }, T.still);
  }
  function watchStop() { if (S.watch) navigator.geolocation.clearWatch(S.watch); S.watch = 0; clearTimeout(S.stillT); S.stillT = 0; }
  // standing still: the watch stops; a cheap look now and then whether you have moved on
  function pause() {
    if (!S.watch) return;
    watchStop(); S.paused = true;
    check();
  }
  function check() {
    clearTimeout(S.checkT);
    if (!own() || document.hidden) return;
    S.checkT = setTimeout(() => {
      S.wake++;
      navigator.geolocation.getCurrentPosition((p) => {
        const f = fixOf(p);
        if (S.anchor && metres([S.anchor.lon, S.anchor.lat], [f.lon, f.lat]) > Math.max(50, f.acc)) watchStart(); else check();
      }, () => check(), { enableHighAccuracy: false, maximumAge: T.checkAge, timeout: 20000 });
    }, T.check);
  }
  // a position the map has anyway (your location, a navigation): taken without a GPS of its own
  function fromMap(p) {
    if (!on() || !p?.coords) return;
    const f = fixOf(p);
    feed([f]);
    if (S.paused && moved(f)) watchStart();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { watchStop(); clearTimeout(S.checkT); S.checkT = 0; S.last = null; S.pending = null; }
    else maybeWatch();
  });
  // started again only when the location is already allowed (the question comes from a tap only)
  async function maybeWatch() {
    if (!on() || document.hidden) return;
    let state = "unknown";
    try { state = (await navigator.permissions?.query({ name: "geolocation" }))?.state || "unknown"; } catch {}
    S.permission = state;
    if (own() && (state === "granted" || (state === "unknown" && ctx.app))) watchStart();
    if (S.panel) render();
  }
  function setOwn(v) {
    localStorage.setItem("tv-explored-own", v ? "on" : "off");
    if (v) { if (S.permission === "granted") watchStart(); else askLocation(); }
    else { watchStop(); clearTimeout(S.checkT); S.checkT = 0; S.paused = false; }
    sync(); if (S.panel) render();
  }
  // the app (docs/apps.md): told whether to collect, so it may hand positions from the background later
  const tellApp = () => { try { ctx.app?.post({ op: "explored.state", on: on() }); } catch {} };

  /* ---- the map: the fog ---- */
  const radius = (z, lat) => REVEAL_M / ((78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** z);
  /* the source holds only what the view needs, so a year of squares (50,000) never goes to the map at once: close up
     (zoom 14 and nearer) the squares in and around the view; further out one point per zoom-18 square (about 100 m),
     drawn a little wider. Built again when the view leaves what was built, or crosses zoom 14, and when new squares
     came in while the view is open */
  const FAR = 14;
  let built = null;   // { far, box: [x0, y0, x1, y1] in zoom-20 cells }
  // (built in slices of at most 8 ms, then handed to the map once; a newer call wins over one still running)
  let fillGen = 0;
  async function refill() {
    const gen = ++fillGen;
    const fc = await features(() => gen !== fillGen);
    if (fc && gen === fillGen && S.view) map.getSource("explored")?.setData(fc);
  }
  async function features(stale = () => false) {
    const far = map.getZoom() < FAR, out = [], b = map.getBounds();
    let t0 = performance.now(), i = 0;
    const slice = async () => { if ((++i & 2047) === 0 && performance.now() - t0 > 8) { await yieldNow(); t0 = performance.now(); return stale(); } return false; };
    const pad = (v, k) => v + k;
    let x0 = lonX(b.getWest()), x1 = lonX(b.getEast()), y0 = latY(b.getNorth()), y1 = latY(b.getSouth());
    const w = x1 - x0, h = y1 - y0;
    // (half a view around it: a little panning needs nothing new)
    x0 = pad(x0, -w / 2); x1 = pad(x1, w / 2); y0 = pad(y0, -h / 2); y1 = pad(y1, h / 2);
    if (far) {
      const seen = new Set();
      for (const id of [...S.cells]) {
        if (await slice()) return null;
        const k = Math.floor(cellX(id) / 4) * 262144 + Math.floor(cellY(id) / 4);
        if (seen.has(k)) continue;
        seen.add(k);
        const n = Math.PI - (2 * Math.PI * ((k % 262144) * 4 + 2)) / N;
        out.push({ type: "Feature", geometry: { type: "Point", coordinates: [((Math.floor(k / 262144) * 4 + 2) / N) * 360 - 180, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))] }, properties: {} });
      }
    } else {
      for (const id of [...S.cells]) {
        if (await slice()) return null;
        const x = cellX(id), y = cellY(id);
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        out.push({ type: "Feature", geometry: { type: "Point", coordinates: cellLonLat(id) }, properties: {} });
      }
    }
    built = { far, box: [x0, y0, x1, y1] };
    S.fresh = 0;
    if (ctx.test) window.__exploredPoints = out.length;
    return { type: "FeatureCollection", features: out };
  }
  // the view still inside what was built (and on the same side of zoom 14)?
  function stillBuilt() {
    if (!built || built.far !== map.getZoom() < FAR) return false;
    if (built.far) return true;
    const b = map.getBounds(), [x0, y0, x1, y1] = built.box;
    return lonX(b.getWest()) >= x0 && lonX(b.getEast()) <= x1 && latY(b.getNorth()) >= y0 && latY(b.getSouth()) <= y1;
  }
  function fogOn() {
    if (map.getLayer("explored-fog")) return;
    const lat = map.getCenter().lat;
    if (!map.getSource("explored")) map.addSource("explored", { type: "geojson", data: { type: "FeatureCollection", features: [] }, buffer: 128, maxzoom: 16 });
    refill();
    // above the houses, their roofs, the churches and Miniatur's passes (all veiled too: the lens draws the picture
    // again, a veil under it would be lost), right over the route's casing and under the route, the names and the
    // blips. (Not between Miniatur's lens and the casing: Miniatur keeps its passes right under the casing and would
    // move them over the fog, and its roofs would take their colour from the fog)
    const order = map.getLayersOrder?.() || map.getStyle().layers.map((l) => l.id);
    const i = order.indexOf("haus-3d"), rc = order.indexOf("route-casing");
    const before = rc >= 0 && order[rc + 1] ? order[rc + 1] : i >= 0 ? order[i + 1] : map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addLayer({ id: "explored-fog", type: "heatmap", source: "explored", paint: {
      // (45 m at every zoom; further out than zoom 14 the points are 100 m apart and drawn half as wide again)
      "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 8, Math.max(1.5, 1.5 * radius(8, lat)), 13.99, 1.5 * radius(13.99, lat), 14, radius(14, lat), 22, radius(22, lat)],
      "heatmap-weight": 0.6,
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 8, 2.5, 13, 1.2, 16, 1],
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, FOG, 0.3, "rgba(22,30,48,0.34)", 0.6, "rgba(22,30,48,0)"],
      // (far out, over a whole country, the fog fades away)
      "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 9.5, 1],
    } }, before);
    // the blips step aside while the view is open (names, lines and vehicles stay)
    S.hidden = [];
    for (const id of order) if (HIDE.test(id) && (map.getLayoutProperty(id, "visibility") || "visible") === "visible") { map.setLayoutProperty(id, "visibility", "none"); S.hidden.push(id); }
  }
  function fogOff() {
    if (map.getLayer("explored-fog")) map.removeLayer("explored-fog");
    if (map.getSource("explored")) map.removeSource("explored");
    built = null;
    for (const id of S.hidden) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
    S.hidden = [];
  }
  let refreshT = 0;
  function refreshSoon() {
    if (refreshT) return;
    refreshT = setTimeout(() => {
      refreshT = 0;
      if (!S.view) return;
      if (S.fresh) refill();
      progress(true);
    }, 2000);
  }

  /* ---- progress: the streets of the city, sampled every 20 m, each with its district ---- */
  const streets = new Map();   // slug -> promise of { cell: Float64Array, w: Float32Array, d: Int16Array, names, nrs, total }
  function yieldNow() { return new Promise((r) => (window.scheduler?.yield ? scheduler.yield().then(r) : setTimeout(r, 0))); }
  function streetsOf(c) {
    if (!streets.has(c.slug)) streets.set(c.slug, (async () => {
      const [raw, d] = await Promise.all([fetch(`/data/${c.slug}/roads.json?v=${ctx.DV}`).then((r) => r.json()), districts(c)]);
      const n = raw.n.length / 2, lon = new Float64Array(n), lat = new Float64Array(n);
      for (let i = 0, x = 0, y = 0; i < n; i++) { x += raw.n[2 * i]; y += raw.n[2 * i + 1]; lon[i] = x / 1e5; lat[i] = y / 1e5; }
      const gp = raw.g.length / 2, glon = new Float64Array(gp), glat = new Float64Array(gp);
      for (let i = 0, x = 0, y = 0; i < gp; i++) { x += raw.g[2 * i]; y += raw.g[2 * i + 1]; glon[i] = x / 1e5; glat[i] = y / 1e5; }
      const m = raw.e.length / 5, cells = [], ws = [], ds = [];
      let t0 = performance.now();
      for (let e = 0; e < m; e++) {
        if (performance.now() - t0 > 8) { await yieldNow(); t0 = performance.now(); }
        const a = raw.e[5 * e], b = raw.e[5 * e + 1], cls = raw.e[5 * e + 3];
        if (cls <= 1) continue;   // (motorways and trunk roads: nobody walks them, they do not count)
        const pts = [[lon[a], lat[a]]];
        for (let q = raw.go[e]; q < raw.go[e + 1]; q++) pts.push([glon[q], glat[q]]);
        pts.push([lon[b], lat[b]]);
        const mid = pts[pts.length >> 1], di = districtAt(d, mid[0], mid[1]);
        // (the edge in pieces of about 20 m, a sample in the middle of each, weighing its true share of the length)
        const seg = [];
        let L = 0;
        for (let i = 1; i < pts.length; i++) { const len = metres(pts[i - 1], pts[i]); seg.push(len); L += len; }
        if (L <= 0) continue;
        const k = Math.max(1, Math.round(L / 20)), step = L / k;
        // (the samples within 15 m of a junction are left out, the others carry the whole length: a walk along one
        // street does not count the first metres of every street it crosses)
        const keep = [];
        for (let j = 0; j < k; j++) { const at = (j + 0.5) * step; if (at >= 15 && at <= L - 15) keep.push(at); }
        if (!keep.length) keep.push(L / 2);
        for (let j = 0, i = 0, done = 0; j < keep.length; j++) {
          const at = keep[j];
          while (i < seg.length - 1 && done + seg[i] < at) done += seg[i++];
          const p = pts[i], q = pts[i + 1], f = seg[i] > 0 ? (at - done) / seg[i] : 0;
          cells.push(cellOf(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)); ws.push(L / keep.length); ds.push(di);
        }
      }
      return { cell: Float64Array.from(cells), w: Float32Array.from(ws), d: Int16Array.from(ds), names: d.names, nrs: d.nrs, polys: d.polys };
    })().catch(() => null));
    return streets.get(c.slug);
  }
  // a sample counts once its own cell or one beside it (not across a corner) was visited: about 25 m to either side
  const near = (id) => {
    if (S.cells.has(id)) return true;
    const x = cellX(id), y = cellY(id);
    return S.cells.has((x - 1) * N + y) || S.cells.has((x + 1) * N + y) || S.cells.has(x * N + y - 1) || S.cells.has(x * N + y + 1);
  };
  async function progressOf(c) {
    const s = await streetsOf(c);
    if (!s) return null;
    const k = s.names.length, total = new Float64Array(k), done = new Float64Array(k);
    let all = 0, got = 0, t0 = performance.now();
    for (let i = 0; i < s.cell.length; i++) {
      if ((i & 1023) === 0 && performance.now() - t0 > 8) { await yieldNow(); t0 = performance.now(); }
      const w = s.w[i], di = s.d[i], hit = near(s.cell[i]);
      all += w; if (hit) got += w;
      if (di >= 0) { total[di] += w; if (hit) done[di] += w; }
    }
    return { c, s, total, done, all, got };
  }
  async function progress(force) {
    const c = cityAt(map.getCenter().toArray()) || cityAt(S.last ? [S.last.lon, S.last.lat] : [0, 0]);
    if (!c) { S.cur = null; render(); return; }
    if (!force && S.prog.has(c.slug)) { S.cur = S.prog.get(c.slug); render(); return; }
    const p = await progressOf(c);
    if (!p) return;
    S.prog.set(c.slug, p); S.cur = p;
    milestones(p);
    render();
  }
  // milestones: a district at 10, 25, 50 ... %, the ways on foot at 10, 50, 100 ... km; a new one is told once
  function milestones(p) {
    const got = new Set(S.stats.ms), fresh = [];
    for (let i = 0; i < p.total.length; i++) {
      const q = pct(p.done[i], p.total[i]);
      for (const st of STEPS) { const key = `${p.c.slug}/${p.s.names[i]}/${st}`; if (q >= st && !got.has(key)) { S.stats.ms.push(key); fresh.push(tr("{place}: {n} % entdeckt", { place: p.s.names[i], n: st })); } }
    }
    for (const st of KM_STEPS) { const key = `km/${st}`; if (S.stats.m[0] / 1000 >= st && !got.has(key)) { S.stats.ms.push(key); fresh.push(tr("{n} km zu Fuß entdeckt", { n: st })); } }
    if (fresh.length) { changed(); if (S.shownOnce) ctx.flash(fresh[fresh.length - 1]); }
    S.shownOnce = true;
  }

  /* ---- the panel: folded, the district in the middle of the map; unfolded, everything ---- */
  function build() {
    if (S.panel) return S.panel;
    const p = el("section", "explored");
    p.id = "explored"; p.hidden = true; p.dataset.size = "peek";
    p.setAttribute("aria-label", tr("Entdeckt"));
    p.innerHTML = `<button class="ex-grip" type="button"></button>
      <div class="ex-peek"><div class="ex-place"><span class="ex-kind"></span><h2 class="ex-name"></h2></div><div class="ex-big"><b></b><span>%</span></div></div>
      <div class="ex-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i><s></s></div>
      <p class="ex-line"><span class="ex-a"></span><span class="ex-b"></span></p>
      <div class="ex-full">
        <header class="ex-head"><h2></h2><button class="ex-share" type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 13V3M6 6.5 10 2.5l4 4M4 11v6h12v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button class="ex-close" type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg></button></header>
        <div class="ex-tiles"></div><p class="ex-modes"></p><label class="ex-own"><span class="ex-own-t"><b></b><small></small></span><input type="checkbox" class="switch"></label><p class="ex-ask" hidden></p>
        <h3 class="ex-h3 ex-h-d"></h3><ol class="ex-list"></ol><p class="ex-more"></p>
        <h3 class="ex-h3 ex-h-m"></h3><div class="ex-badges"></div>
      </div>`;
    const grip = p.querySelector(".ex-grip");
    grip.setAttribute("aria-label", tr("Mehr")); grip.setAttribute("aria-expanded", "false");
    p.querySelector(".ex-head h2").textContent = tr("Entdeckt");
    for (const [sel, label] of [[".ex-share", "Als Bild teilen"], [".ex-close", "Schließen"]]) { const b = p.querySelector(sel); b.setAttribute("aria-label", tr(label)); b.title = tr(label); }
    // (the header for the districts: "Bezirke", or "Stadtteile" in the cities that have those, set in render)
    p.querySelector(".ex-h-m").textContent = tr("Meilensteine");
    p.querySelector(".ex-own b").textContent = tr("Unterwegs aufzeichnen");
    p.querySelector(".ex-own small").textContent = tr("Ohne Navigation hält das den Standort an, solange die Karte offen ist. Das braucht etwas Akku; steht das Gerät still, pausiert es.");
    const fold = (full) => { p.dataset.size = full ? "full" : "peek"; grip.setAttribute("aria-expanded", String(full)); };
    grip.addEventListener("click", () => fold(p.dataset.size !== "full"));
    p.querySelector(".ex-peek").addEventListener("click", () => fold(true));
    p.querySelector(".ex-close").addEventListener("click", () => view(false));
    p.querySelector(".ex-share").addEventListener("click", () => shareImage());
    p.querySelector(".ex-own input").addEventListener("change", (e) => setOwn(e.target.checked));
    // (a swipe on the grip: up unfolds, down folds, down when folded closes)
    let y0 = null;
    grip.addEventListener("pointerdown", (e) => { y0 = e.clientY; });
    grip.addEventListener("pointerup", (e) => {
      if (y0 == null) return; const dy = e.clientY - y0; y0 = null;
      if (dy < -30) fold(true); else if (dy > 30) { if (p.dataset.size === "full") fold(false); else view(false); }
    });
    document.body.append(p);
    S.panel = p;
    return p;
  }
  function render() {
    const p = S.panel;
    if (!p || p.hidden) return;
    const cur = S.cur, s = S.stats, m = s.m[0] + s.m[1] + s.m[2];
    const q = (sel) => p.querySelector(sel);
    const center = map.getCenter().toArray();
    let name = "", kind = "", big = 0, bigText = "", line = ["", ""], tick = null;
    if (cur) {
      const di = districtAt({ polys: cur.s.polys }, center[0], center[1]);
      if (di >= 0) {
        const nr = cur.s.nrs[di];
        name = cur.s.names[di]; kind = nr != null ? tr("{n}. Bezirk", { n: nr }) : tr(cur.c.areaWord || "Bezirk");
        big = pct(cur.done[di], cur.total[di]); bigText = pctText(cur.done[di], cur.total[di]);
        const next = STEPS.find((x) => x > big);
        tick = next ?? null;
        line = [tr("{a} von {b} km Straße gegangen", { a: km(cur.done[di]), b: km(cur.total[di]) }),
          next ? tr("{n} % in {d} km", { n: next, d: km(Math.max(0, (next / 100) * cur.total[di] - cur.done[di])) }) : ""];
      } else {
        name = cur.c.name; kind = tr("Ganze Stadt");
        big = pct(cur.got, cur.all); bigText = pctText(cur.got, cur.all);
        const next = STEPS.find((x) => x > big);
        tick = next ?? null;
        line = [tr("{a} von {b} km Straße gegangen", { a: km(cur.got), b: km(cur.all) }), next ? tr("{n} % in {d} km", { n: next, d: km(Math.max(0, (next / 100) * cur.all - cur.got)) }) : ""];
      }
    } else {
      name = tr("Überall"); kind = tr("Entdeckt");
      big = null;
      const lat = center[1], area = S.cells.size * cellM(lat) ** 2 / 1e6;
      line = [tr("{n} km unterwegs", { n: km(m) }), tr("{a} km² entdeckt", { a: area < 10 ? nf1.format(area) : nf0.format(area) })];
    }
    q(".ex-kind").textContent = kind;
    // (the name in one piece: a hyphen does not break it; a long one gets smaller until it fits)
    const nm = q(".ex-name"); nm.textContent = name.replace(/(\p{L})-(?=\p{L})/gu, "$1\u2011"); nm.style.fontSize = "";
    for (let px = 40; nm.scrollWidth > nm.clientWidth + 1 && px > 22; px -= 2) nm.style.fontSize = `${px - 2}px`;
    q(".ex-big").hidden = big == null; q(".ex-big b").textContent = bigText;
    const bar = q(".ex-bar");
    bar.hidden = big == null;
    bar.setAttribute("aria-valuenow", String(big ?? 0)); bar.setAttribute("aria-label", name);
    q(".ex-bar i").style.width = `${big ?? 0}%`;
    q(".ex-bar s").hidden = tick == null; if (tick != null) q(".ex-bar s").style.insetInlineStart = `${tick}%`;
    q(".ex-a").textContent = line[0]; q(".ex-b").textContent = line[1];

    // unfolded: the numbers, the districts, the milestones
    const tiles = q(".ex-tiles"); tiles.replaceChildren();
    const tile = (v, l) => { const d = el("div", "ex-tile"); d.append(el("b", "", v), el("span", "", l)); tiles.append(d); };
    tile(`${km(m)} km`, tr("unterwegs"));
    if (cur) { tile(`${km(cur.got)} km`, tr("Straße entdeckt")); tile(`${pctText(cur.got, cur.all)} %`, tr("von {city}", { city: cur.c.name })); }
    else tile(`${nf0.format(S.cells.size)}`, tr("Felder"));
    const modes = [[0, "{n} km zu Fuß"], [1, "{n} km mit dem Rad"], [2, "{n} km im Auto"]].filter(([i]) => s.m[i] >= 50).map(([i, w]) => tr(w, { n: km(s.m[i]) }));
    if (s.since != null) modes.push(tr("seit {d}", { d: fmtDay(s.since) }));
    q(".ex-modes").textContent = modes.join("   ");
    q(".ex-modes").hidden = !modes.length;
    q(".ex-own input").checked = own();
    // (without it: a line on where the positions come from; the location refused: that instead)
    const ask = q(".ex-ask");
    ask.hidden = own() && S.permission !== "denied";
    ask.textContent = S.permission === "denied" ? tr("Standort nicht freigegeben") : tr("Aufgezeichnet wird, wenn die Karte deinen Standort zeigt oder du navigierst.");
    const list = q(".ex-list"); list.replaceChildren();
    q(".ex-h-d").hidden = list.hidden = q(".ex-more").hidden = !cur;
    if (cur) q(".ex-h-d").textContent = areas(cur.c);
    if (cur) {
      const rows = cur.s.names.map((nm, i) => ({ nm, i, p: pct(cur.done[i], cur.total[i]), nr: cur.s.nrs[i], when: s.dist[`${cur.c.slug}/${nm}`] })).filter((r) => cur.total[r.i] > 0);
      rows.sort((a, b) => b.p - a.p || (b.when ? 1 : 0) - (a.when ? 1 : 0) || a.nm.localeCompare(b.nm));
      const here = districtAt({ polys: cur.s.polys }, center[0], center[1]);
      const top = rows.filter((r, k) => k < 5 || r.i === here).slice(0, 6);
      for (const r of top) {
        const li = el("li", r.i === here ? "is-here" : "");
        const nr = el("span", "ex-nr", r.nr != null ? `${r.nr}.` : ""), nm = el("span", "ex-nm", r.nm), b = el("span", "ex-track"), v = el("b", "", `${pctText(cur.done[r.i], cur.total[r.i])} %`);
        const fill = el("i"); fill.style.width = `${r.p}%`; b.append(fill);
        li.append(nr, nm, b, v);
        if (r.when) li.append(el("span", "ex-when", (r.i === here ? tr("Du bist hier.") + " " : "") + (r.when[0] === r.when[1] ? tr("Zuerst {a}", { a: fmtDay(r.when[0]) }) : tr("Zuerst {a}, zuletzt {b}", { a: fmtDay(r.when[0]), b: fmtDay(r.when[1]) }))));
        list.append(li);
      }
      const rest = rows.length - top.length, been = rows.filter((r) => !top.includes(r) && (r.when || r.p > 0)).length;
      q(".ex-more").textContent = rest > 0 ? tr("und {n} weitere, {m} davon schon betreten", { n: rest, m: been }) : "";
    }
    // milestones: the ones reached (newest first, at most six) and the next one in the district on screen
    const badges = q(".ex-badges"); badges.replaceChildren();
    const reached = s.ms.slice(-6).reverse();
    const badge = (n, label, done) => { const d = el("span", done ? "ex-badge" : "ex-badge is-next"); d.append(el("b", "", String(n)), el("span", "", label)); badges.append(d); };
    for (const k of reached) {
      const parts = k.split("/");
      if (parts[0] === "km") badge(parts[1], tr("{n} km zu Fuß", { n: parts[1] }), true);
      else badge(parts[2], `${parts[1]} ${parts[2]} %`, true);
    }
    if (cur && name && tick != null) badge(tick, `${name} ${tick} %`, false);
    q(".ex-h-m").hidden = badges.hidden = !badges.children.length;
  }

  function view(show) {
    if (show === S.view) return;
    S.view = show;
    const btn = $("exploredBtn");
    btn?.setAttribute("aria-pressed", String(show));
    document.body.classList.toggle("explored-on", show);
    const p = build();
    if (show) {
      fogOn();
      p.hidden = false; p.dataset.size = "peek";
      render();
      progress(false);
      map.on("moveend", onMove);
      maybeWatch();
    } else {
      fogOff();
      p.hidden = true;
      map.off("moveend", onMove);
    }
  }
  function onMove() {
    if (!stillBuilt()) refill();
    const c = cityAt(map.getCenter().toArray());
    if (c && !S.prog.has(c.slug)) progress(false); else { S.cur = c ? S.prog.get(c.slug) : null; render(); }
  }

  /* ---- the first time: what it is, then the location question from the button only ---- */
  function sheet() {
    return new Promise((done) => {
      const box = el("section", "ex-sheet");
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      const shade = el("div", "ex-shade");
      const title = el("h2", "", tr("Entdecke deine Stadt Straße für Straße")); title.id = "exSheetTitle";
      box.setAttribute("aria-labelledby", title.id);
      const pic = el("div", "ex-pic"); pic.append(el("span", "", tr("Entdeckt")));
      const ul = el("ul", "ex-points");
      for (const t of ["Bleibt nur auf diesem Gerät. Kein Server, keine Statistik.", "Gespeichert werden Felder von etwa 30 Metern, nicht dein Weg.",
        "Nur solange die Karte offen ist. In den Einstellungen sicherst oder löschst du alles."]) ul.append(el("li", "", tr(t)));
      const yes = el("button", "ex-yes", tr("Einschalten")), no = el("button", "ex-no", tr("Nicht jetzt"));
      yes.type = no.type = "button";
      // (the own recording offered here already, off: without it a walk is recorded only while the map shows you)
      const ownRow = el("label", "ex-own"), ownT = el("span", "ex-own-t"), ownBox = el("input", "switch");
      ownBox.type = "checkbox";
      ownT.append(el("b", "", tr("Unterwegs aufzeichnen")), el("small", "", tr("Ohne Navigation hält das den Standort an, solange die Karte offen ist. Das braucht etwas Akku; steht das Gerät still, pausiert es.")));
      ownRow.append(ownT, ownBox);
      box.append(el("div", "ex-sgrip"), pic, title, el("p", "ex-lead", tr("Wo du zu Fuß, mit dem Rad oder im Auto warst, lichtet sich der Nebel. Für jeden Bezirk siehst du, wie viel du schon kennst.")), ul,
        el("p", "ex-small ex-src", tr("Aufgezeichnet wird, wenn die Karte deinen Standort zeigt oder du navigierst.")), ownRow, yes, no);
      const close = (v) => { box.remove(); shade.remove(); removeEventListener("keydown", key, true); done(v && { own: ownBox.checked }); };
      const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(false); } };
      yes.addEventListener("click", () => close(true));
      no.addEventListener("click", () => close(false));
      shade.addEventListener("click", () => close(false));
      // (a tap in the sheet is not a tap beside the settings: they stay open behind it)
      for (const x of [box, shade]) x.addEventListener("pointerdown", (e) => e.stopPropagation());
      addEventListener("keydown", key, true);
      document.body.append(shade, box);
      yes.focus({ preventScroll: true });
    });
  }
  function askLocation() {
    if (!geoOk) return;
    navigator.geolocation.getCurrentPosition((p) => {
      S.permission = "granted";
      feed([fixOf(p)]);
      watchStart(); render();
    }, (err) => {
      S.permission = err.code === 1 ? "denied" : S.permission;
      ctx.locationFailed?.(err);
      render();
    }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 15000 });
  }
  async function enable(fromSettings) {
    await S.loaded;
    if (on()) { sync(); return true; }
    const yes = await sheet();
    if (!yes) { sync(); return false; }
    localStorage.setItem("tv-explored", "on");
    navigator.storage?.persist?.().catch(() => {});
    sync(); tellApp();
    // (your position on the map, as the location button shows it: the first square, and the question if it is new)
    if (ctx.locate) ctx.locate(); else askLocation();
    if (yes.own) setOwn(true);
    // (on a phone the settings make way for the map)
    if (fromSettings && matchMedia("(max-width: 640px)").matches) ctx.closeSettings?.();
    view(true);
    return true;
  }
  async function disable() {
    localStorage.setItem("tv-explored", "off");
    watchStop(); clearTimeout(S.checkT); S.checkT = 0; view(false); await save(); sync(); tellApp();
  }
  // the settings rows follow the state
  function sync() {
    const enabled = on();
    if ($("setExplored")) $("setExplored").checked = enabled;
    if ($("exploredMore")) $("exploredMore").hidden = !enabled;
    if ($("exploredBtn")) $("exploredBtn").hidden = !enabled;
    if ($("setExHome")) $("setExHome").checked = localStorage.getItem("tv-explored-home") !== "off";
    if ($("setExOwn")) $("setExOwn").checked = own();
    const sz = $("exSize");
    if (sz) sz.textContent = tr("{n} Felder, {kb} KB auf diesem Gerät", { n: nf0.format(S.cells.size), kb: nf0.format(Math.max(S.cells.size ? 1 : 0, Math.ceil((S.size || pack(S.cells).byteLength) / 1024))) });
  }

  /* ---- the file: kept, brought back, merged ---- */
  function exportFile() {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const name = `tiny-maps-entdeckt-${day}.json`;
    const file = new File([JSON.stringify({ app: "tiny maps", kind: "explored", v: 1, cells: b64(pack(S.cells)), stats: S.stats })], name, { type: "application/json" });
    const done = () => ctx.flash(tr("Gesichert als {name}. Mit „Datei laden“ kommt alles zurück, auch auf einem anderen Gerät.", { name }));
    const download = () => {
      const a = el("a"); a.href = URL.createObjectURL(file); a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      done();
    };
    if (navigator.share && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: tr("Entdeckt") }).then(done, (e) => { if (e?.name !== "AbortError") download(); });
    } else download();
  }
  async function importFile(f) {
    await S.loaded;
    if (!f || f.size > 10 * 1024 * 1024) { ctx.flash(tr("Diese Datei ist keine Entdeckt-Datei von tiny maps.")); return; }
    let o = null;
    try { o = JSON.parse(await f.text()); } catch {}
    if (!o || o.kind !== "explored" || typeof o.cells !== "string" || o.cells.length > 7 * 1024 * 1024) { ctx.flash(tr("Diese Datei ist keine Entdeckt-Datei von tiny maps.")); return; }
    const before = S.cells.size;
    try {
      const raw = unb64(o.cells);
      if (raw.byteLength > 5 * 1024 * 1024) throw new Error("too large");
      unpack(raw, S.cells);
    } catch { ctx.flash(tr("Diese Datei ist keine Entdeckt-Datei von tiny maps.")); return; }
    mergeStats(cleanStats(o.stats));
    S.dirty = true; await save();
    S.prog.clear();
    if (S.view) { refill(); progress(true); }
    sync();
    ctx.flash(tr("{n} neue Felder geladen", { n: nf0.format(S.cells.size - before) }));
  }
  let wipeT = 0;
  async function wipe(btn) {
    if (!wipeT) {
      btn.textContent = tr("Wirklich alles löschen?");
      wipeT = setTimeout(() => { wipeT = 0; btn.textContent = tr("Alles löschen"); }, 5000);
      return;
    }
    clearTimeout(wipeT); wipeT = 0; btn.textContent = tr("Alles löschen");
    S.cells.clear(); S.stats = freshStats(); S.prog.clear(); S.last = null; S.pending = null;
    S.wiped = Date.now(); S.size = 0; S.dirty = false;
    try { if (S.db) await idbDo(S.db, "readwrite", (s) => s.delete("data")); } catch {}
    try { localStorage.removeItem(LS_KEY); } catch {}
    const rec = await readRec();
    S.rev = (rec?.rev || S.rev || 0) + 1;
    await write({ v: 1, rev: S.rev, wiped: S.wiped, cells: new ArrayBuffer(0), stats: S.stats });
    if (S.view) { refill(); progress(true); }
    sync();
    ctx.flash(tr("Alles gelöscht"));
  }

  /* ---- the picture to share: the city's districts by their share, the cells as points of light; around home (the
     saved place "Zuhause", else the square most nights were spent in) a block of zoom-16 squares stays dark, its
     edges on the squares' grid, so the picture never shows where in it home is ---- */
  function homeSquares() {
    if (localStorage.getItem("tv-explored-home") === "off") return null;
    let p = ctx.home?.();
    let sx, sy;
    if (p) { sx = Math.floor(lonX(p[0]) / 16); sy = Math.floor(latY(p[1]) / 16); }
    else {
      const best = Object.entries(S.stats.night).sort((a, b) => b[1][0] - a[1][0])[0];
      if (!best || best[1][0] < 3) return null;
      const k = Number(best[0]); sx = Math.floor(k / 65536); sy = k % 65536;
    }
    // (3 x 3 squares, shifted by the device's own random offset of one square in one of eight directions: home is
    // never the middle square, and where in the block it is stays the device's secret)
    const [ox, oy] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]][Math.min(7, Math.floor(S.stats.salt[0] * 8))];
    return { x0: sx - 1 + ox, x1: sx + 1 + ox, y0: sy - 1 + oy, y1: sy + 1 + oy };
  }
  async function shareImage() {
    const btn = S.panel?.querySelector(".ex-share");
    if (btn?.getAttribute("aria-busy") === "true") return;
    btn?.setAttribute("aria-busy", "true");
    try {
      const blob = await poster();
      const name = `tiny-maps-entdeckt-${new Date().toISOString().slice(0, 10)}.png`;
      const file = new File([blob], name, { type: "image/png" });
      const download = () => { const a = el("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); ctx.flash(tr("Bild gesichert")); };
      if (navigator.share && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: tr("Entdeckt") }).catch((e) => { if (e?.name !== "AbortError") download(); });
      } else download();
      if (ctx.test) window.__exploredPoster = blob;
    } finally { btn?.removeAttribute("aria-busy"); }
  }
  async function poster() {
    await document.fonts?.load?.('72px "Yellowtail"').catch(() => {});
    await document.fonts?.load?.('700 48px "Barlow Condensed"').catch(() => {});
    const W = 1080, H = 1350, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const bg = g.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H * 0.45, W * 0.9);
    bg.addColorStop(0, "#15213A"); bg.addColorStop(0.7, "#0A121E"); bg.addColorStop(1, "#0A121E");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const cur = S.cur, s = S.stats, mAll = s.m[0] + s.m[1] + s.m[2];
    const home = homeSquares();
    const hidden = (id) => { if (!home) return false; const x = Math.floor(cellX(id) / 16), y = Math.floor(cellY(id) / 16); return x >= home.x0 && x <= home.x1 && y >= home.y0 && y <= home.y1; };
    // the frame for the map: the city, else the cells themselves
    let box;
    if (cur) { const b = cur.c.bounds; box = [lonX(b[0][0]), latY(b[1][1]), lonX(b[1][0]), latY(b[0][1])]; }
    else {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of S.cells) { if (hidden(id)) continue; const x = cellX(id), y = cellY(id); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      box = Number.isFinite(x0) ? [x0 - 40, y0 - 40, x1 + 40, y1 + 40] : [0, 0, 1, 1];
    }
    const mx = 64, my = 280, mw = W - 2 * mx, mh = 820;
    const k = Math.min(mw / (box[2] - box[0]), mh / (box[3] - box[1]));
    const ox = mx + (mw - (box[2] - box[0]) * k) / 2, oy = my + (mh - (box[3] - box[1]) * k) / 2;
    const px = (lon, lat) => [ox + (((lon + 180) / 360) * N - box[0]) * k, oy + (latY(lat) - box[1]) * k];
    if (cur) {
      const fog = [0x26, 0x31, 0x48], lamp = [0xff, 0xcf, 0x5a];
      for (let i = 0; i < cur.s.polys.length; i++) {
        const q = pct(cur.done[i], cur.total[i]), t = q > 0 ? Math.min(1, q / 50) ** 0.8 : 0;
        g.fillStyle = `rgb(${fog.map((v, j) => Math.round(v + (lamp[j] - v) * t)).join(",")})`;
        g.strokeStyle = "#0A121E"; g.lineWidth = 2.5; g.lineJoin = "round";
        g.beginPath();
        for (const p of cur.s.polys[i][0]) for (const ring of p) ring.forEach(([lon, lat], j) => { const [x, y] = px(lon, lat); if (j) g.lineTo(x, y); else g.moveTo(x, y); });
        g.fill("evenodd"); g.stroke();
      }
    }
    g.fillStyle = "#FFF6D6";
    const dot = Math.max(1.6, Math.min(6, k * 1.2));
    for (const id of S.cells) {
      if (hidden(id)) continue;
      const x = ox + (cellX(id) - box[0]) * k, y = oy + (cellY(id) - box[1]) * k;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      g.fillRect(x, y, dot, dot);
    }
    // the words
    g.textBaseline = "alphabetic";
    g.fillStyle = "#AEBBCD"; g.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif';
    if (g.letterSpacing !== undefined) g.letterSpacing = "4px";
    g.fillText((s.since != null ? tr("Entdeckt seit {d}", { d: dayDate(s.since).toLocaleDateString(LOCALE) }) : tr("Entdeckt")).toLocaleUpperCase(LOCALE), 64, 100);
    if (g.letterSpacing !== undefined) g.letterSpacing = "0px";
    g.fillStyle = "#F5F8FC"; g.font = '144px "Yellowtail", "Brush Script MT", cursive';
    const title = cur ? cur.c.name : tr("Überall");
    g.fillText(fit(g, title, 640), 64, 232);
    if (cur) {
      const share = pctText(cur.got, cur.all);
      g.fillStyle = LAMP; g.textAlign = "right";
      g.font = '700 72px "Barlow Condensed", sans-serif'; g.fillText("%", W - 64, 232);
      const pw = g.measureText("%").width;
      g.font = '700 192px "Barlow Condensed", sans-serif'; g.fillText(share, W - 64 - pw - 6, 232);
      g.textAlign = "left";
    }
    g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(64, 1132, W - 128, 2);
    const cols = [];
    if (cur) {
      let bi = -1, bp = -1;
      for (let i = 0; i < cur.total.length; i++) { const q = pct(cur.done[i], cur.total[i]); if (q > bp) { bp = q; bi = i; } }
      if (bi >= 0 && bp > 0) cols.push([`${cur.s.names[bi]} ${bp} %`, tr("am meisten entdeckt")]);
      cols.push([`${km(cur.got)} km`, tr("Straße gegangen")]);
      const been = cur.s.names.filter((nm, i) => s.dist[`${cur.c.slug}/${nm}`] || cur.done[i] > 0).length;
      cols.push([tr("{a} von {b}", { a: been, b: cur.s.names.length }), tr("{word} betreten", { word: areas(cur.c) })]);
    } else {
      cols.push([`${km(mAll)} km`, tr("unterwegs")], [`${km(s.m[0])} km`, tr("zu Fuß gegangen")], [String(s.days.length), tr("Tage")]);
    }
    const cw = (W - 128) / cols.length;
    cols.forEach(([v, l], i) => {
      g.fillStyle = "#F5F8FC"; g.font = '700 48px "Barlow Condensed", sans-serif'; g.fillText(fit(g, v, cw - 16), 64 + i * cw, 1200);
      g.fillStyle = "#AEBBCD"; g.font = '500 30px "Barlow Condensed", sans-serif'; g.fillText(fit(g, l, cw - 16), 64 + i * cw, 1242);
    });
    g.fillStyle = "#AEBBCD"; g.font = '500 30px "Barlow Condensed", sans-serif';
    if (home) g.fillText(tr("Zuhause ausgeblendet"), 64, 1300);
    g.fillStyle = "#FFFFFF"; g.font = '700 36px "Barlow Condensed", sans-serif'; g.textAlign = "right";
    g.fillText("maps.nenaj.at", W - 64, 1300);
    return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("no picture"))), "image/png"));
  }
  function fit(g, text, w) {
    if (g.measureText(text).width <= w) return text;
    let t = text;
    while (t.length > 1 && g.measureText(t + "…").width > w) t = t.slice(0, -1);
    return t + "…";
  }

  /* ---- wiring: the button, the settings rows ---- */
  $("exploredBtn")?.addEventListener("click", () => { if (on()) view(!S.view); else enable(false); });
  $("setExHome")?.addEventListener("change", (e) => localStorage.setItem("tv-explored-home", e.target.checked ? "on" : "off"));
  $("setExOwn")?.addEventListener("change", (e) => setOwn(e.target.checked));
  $("exExport")?.addEventListener("click", async () => { await S.loaded; exportFile(); });
  $("exImport")?.addEventListener("click", () => $("exFile")?.click());
  $("exFile")?.addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); });
  $("exDelete")?.addEventListener("click", (e) => wipe(e.currentTarget));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && S.view && !document.querySelector(".ex-sheet")) view(false); });
  S.loaded.then(() => { sync(); if (on()) { maybeWatch(); tellApp(); } });

  const api = {
    enable, disable, view, feed, sync, fromMap,
    get on() { return on(); },
    // (the settings switch)
    setFromSettings: (v) => (v ? enable(true) : disable()),
  };
  if (ctx.test) window.__explored = { feed, save, poster, pack: () => pack(S.cells), get cells() { return S.cells.size; }, get stats() { return S.stats; }, get cur() { return S.cur && { slug: S.cur.c.slug, got: S.cur.got, all: S.cur.all }; },
    progress: () => progress(true), view, reset: () => { S.last = null; S.pending = null; }, loaded: S.loaded, has: (id) => S.cells.has(id),
    wipe: () => { S.cells.clear(); S.stats = freshStats(); S.prog.clear(); S.dirty = true; },
    get wake() { return S.wake; }, get watching() { return !!S.watch; }, get paused() { return S.paused; } };
  return api;
}
