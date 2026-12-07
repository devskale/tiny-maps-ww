// The charging relay: one small server that reads the live status of Austria's public charge points from E-Control's
// Ladestellenverzeichnis (https://api.e-control.at/charge/1.0) for everyone together, keeps the last reading in memory,
// and hands each map only the charge points of an open card, a list or the view (docs/charging.md). The API key stays
// on this server: no visitor ever asks E-Control directly, and nothing here passes the data on as a file or as a
// service for others (E-Control's terms, section 7): the answers are small, for our two map pages only (CORS and the
// Origin header), and limited per address.
//
// What it reads: E-Control's search around a point (the nearest stations with their points) over a grid on Austria,
// one cell at a time and never more than CHARGE_PER_HOUR requests an hour (their limit is 2,500 an hour). The cells a
// map looks at are read again every minute, the rest of Austria once every CHARGE_SWEEP_MIN minutes, cells without a
// station every six hours. A cell whose answer was cut off (as many stations as the search ever gives, all closer than
// the cell's corners) is split in four. With CHARGE_BULK (a call for all of Austria's status, if their documentation
// has one) one request a minute replaces the grid.
//
//   deno run --allow-net=api.e-control.at,127.0.0.1:8791 --allow-env --allow-read=/opt/charge,/var/lib/charge,/run/credentials --allow-write=/var/lib/charge relay/charge.mjs
//   CHARGE_PORT=8791                      port (127.0.0.1 unless CHARGE_HOST says otherwise)
//   CHARGE_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at   the pages allowed to read it (CORS and Origin)
//   CHARGE_TRUST_PROXY=1                  behind a Cloudflare Tunnel: the visitor's address from CF-Connecting-IP
//   CHARGE_KEY_FILE=...                   the API key's file (default: econtrol.key in systemd's $CREDENTIALS_DIRECTORY,
//                                         from LoadCredential=); never printed, never in a URL
//   CHARGE_REFERER=https://maps.nenaj.at/ sent as Referer: E-Control checks the key against the registered domains
//   CHARGE_API=https://api.e-control.at/charge/1.0
//   CHARGE_SEARCH=/search?latitude={lat}&longitude={lon}   the search around a point
//   CHARGE_BULK=/path                     a call that answers all of Austria at once (none known yet): read once a minute
//   CHARGE_PER_HOUR=1500                  requests an hour at most (never more than 2,400)
//   CHARGE_AREA=9.53,46.37,17.17,49.02    the grid's box (west,south,east,north); CHARGE_CELL=0.1,0.15 a cell (lat,lon)
//   CHARGE_SWEEP_MIN=30                   how often a cell nobody looks at is read again
//   CHARGE_STATE_DIR=/var/lib/charge      a small state file for restarts (default: systemd's $STATE_DIRECTORY)
//
//   ... relay/charge.mjs --probe [path ...]   one request each (default the search at Vienna's Stephansplatz), and
//                                             only the answer's structure printed: keys, types, counts, two records
//
// The answer to GET /charge?bbox=w,s,e,n (at most 0.2 by 0.2 degrees) or /charge?evse=id,id (at most 30 ids, with
// at=lon,lat;lon,lat: where they are, so a station not read yet is read next): {"t": the oldest reading used (unix s)
// or null, "wait": 1 when a newer reading of a cell asked for is under way, "s": {"<EVSE id>": {"p": [["type2", 11,
// "AVAILABLE"]], "ct": 49, "cm": 5, "cs": 100, "cb": 10, "free": false}}}: per point its plug(s), power and status
// exactly as E-Control gave them, and its ad-hoc price in cent per kWh, per minute, start fee and blocking fee per
// minute, unchanged. GET /health: counts only, no data.

const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };
const UA = "tiny-maps-charge-relay/1 (+https://github.com/marselnenaj/tiny-maps)";
const MINUTE = 60e3, HOUR = 60 * MINUTE;
const HARD_PER_HOUR = 2400;    // E-Control: 2,500 an hour; this relay never asks more than this, whatever it is told

/* ---------- reading E-Control's answer (defensively: the full schema is only documented behind the registration) ---------- */
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : null);
// a position in the forms an API may use: {latitude, longitude}, {lat, lon|lng}, GeoJSON, [lon, lat]
function posOf(o) {
  if (!o || typeof o !== "object") return null;
  if (Array.isArray(o.coordinates) && o.coordinates.length >= 2) return posOf(o.coordinates);
  if (Array.isArray(o)) {
    const x = num(o[0]), y = num(o[1]);
    return x != null && y != null && Math.abs(x) <= 180 && Math.abs(y) <= 90 ? [x, y] : null;
  }
  const y = num(o.latitude ?? o.lat), x = num(o.longitude ?? o.lon ?? o.lng);
  return x != null && y != null && Math.abs(x) <= 180 && Math.abs(y) <= 90 && (x || y) ? [x, y] : null;
}
const where = (o) => posOf(o) || posOf(o?.location) || posOf(o?.geoLocation) || posOf(o?.coordinates) || posOf(o?.position) || posOf(o?.address) || posOf(o?.address?.location);
// the plug's name for the map: E-Control's "consumerName" (TYPE_2_AC, COMBO2_CCS_DC, CHADEMO_DC,
// MEGAWATT_CHARGING_SYSTEM_MCS, OTHER) or its connector key (IEC_62196_T2 ...)
export function plugOf(c) {
  const v = String(typeof c === "string" ? c : c?.consumerName ?? c?.key ?? c?.type ?? c?.standard ?? "").toUpperCase();
  if (!v) return "";
  if (/COMBO|CCS/.test(v)) return "ccs";
  if (/CHADEMO/.test(v)) return "chademo";
  if (/MEGAWATT|MCS/.test(v)) return "mcs";
  if (/TYPE_?2|T2/.test(v)) return "type2";
  if (/TYPE_?1|T1/.test(v)) return "type1";
  if (/DOMESTIC|SCHUKO/.test(v)) return "schuko";
  if (/TESLA/.test(v)) return "tesla";
  if (/60309|CEE/.test(v)) return "cee";
  return v.toLowerCase();
}
const evseOf = (p) => {
  const v = p.evseId ?? p.evseID ?? p.evse_id ?? p.evse ?? (typeof p.id === "string" && p.id.includes("*") ? p.id : null);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const statusOf = (p) => {
  const v = p.status ?? p.dynamicStatus ?? p.state ?? p.availability;
  const s = typeof v === "string" ? v : v && typeof v === "object" ? v.value ?? v.status ?? null : null;
  return typeof s === "string" ? s : null;
};
// one charge point: its id, where it is, and what the map shows, as E-Control gave it
export function pointOf(p, stationPos) {
  if (!p || typeof p !== "object") return null;
  const evse = evseOf(p);
  if (!evse) return null;
  const list = p.connectorType ?? p.connectorTypes ?? p.connectors ?? p.plugs ?? p.connector ?? [];
  const plugs = [...new Set((Array.isArray(list) ? list : [list]).map(plugOf).filter(Boolean))];
  const rec = { p: [[plugs.join("+"), num(p.capacityKw ?? p.powerKw ?? p.maxPowerKw ?? p.capacity), statusOf(p)]] };
  for (const [k, f] of [["ct", "priceCentKwh"], ["cm", "priceCentMin"], ["cs", "startFeeCent"], ["cb", "blockingFeeCentMin"]]) {
    const v = num(p[f]);
    if (v != null) rec[k] = v;
  }
  if (typeof p.freeOfCharge === "boolean") rec.free = p.freeOfCharge;
  return { evse, pos: where(p) || stationPos || null, rec };
}
// the stations of an answer: an array of them, or an object holding one; a flat list of points works too
export function stationsOf(j) {
  let list = Array.isArray(j) ? j : null;
  if (!list && j && typeof j === "object") {
    for (const k of ["stations", "content", "items", "results", "data", "sites", "locations", "chargingStations", "points"]) if (Array.isArray(j[k])) { list = j[k]; break; }
  }
  const out = [];
  for (const st of list || []) {
    if (!st || typeof st !== "object") continue;
    const pts = st.points ?? st.chargePoints ?? st.chargingPoints ?? st.evses ?? st.refills;
    const pos = where(st);
    if (Array.isArray(pts)) out.push({ pos, points: pts.map((p) => pointOf(p, pos)).filter(Boolean) });
    else if (evseOf(st)) { const p = pointOf(st, null); if (p) out.push({ pos: p.pos, points: [p] }); }
  }
  return out;
}

/* ---------- the key: from the systemd credential, never printed ---------- */
export async function readKey(file) {
  const path = file || (env("CREDENTIALS_DIRECTORY") ? `${env("CREDENTIALS_DIRECTORY")}/econtrol.key` : "");
  if (!path) return "";
  try { return (await Deno.readTextFile(path)).trim(); } catch { return ""; }
}

/* ---------- the grid ---------- */
const KX = (lat) => 111320 * Math.cos(lat * Math.PI / 180), KY = 110540;
const dist = (a, b) => Math.hypot((a[0] - b[0]) * KX((a[1] + b[1]) / 2), (a[1] - b[1]) * KY);
const inBox = (p, b) => p && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
const meets = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const MAX_DEPTH = 3;

export function createChargeRelay(opts = {}) {
  const list = (s) => String(s).split(",").map((x) => x.trim()).filter(Boolean);
  const O = {
    origins: list(opts.origins ?? env("CHARGE_ORIGINS", "https://maps.nenaj.at,https://world.nenaj.at")),
    api: (opts.api ?? env("CHARGE_API", "https://api.e-control.at/charge/1.0")).replace(/\/$/, ""),
    search: opts.search ?? env("CHARGE_SEARCH", "/search?latitude={lat}&longitude={lon}"),
    bulk: opts.bulk ?? env("CHARGE_BULK", ""),
    referer: opts.referer ?? env("CHARGE_REFERER", "https://maps.nenaj.at/"),
    perHour: Math.max(1, Math.min(HARD_PER_HOUR, Number(opts.perHour ?? env("CHARGE_PER_HOUR", "1500")) || 1500)),
    area: (opts.area ?? env("CHARGE_AREA", "9.53,46.37,17.17,49.02")).split(",").map(Number),
    cell: (opts.cell ?? env("CHARGE_CELL", "0.1,0.15")).split(",").map(Number),
    sweep: (Number(opts.sweepMin ?? env("CHARGE_SWEEP_MIN", "30")) || 30) * MINUTE,
    stateDir: opts.stateDir ?? env("CHARGE_STATE_DIR", env("STATE_DIRECTORY", "")).split(":")[0],
    fetch: opts.fetch || fetch,
    quiet: !!opts.quiet,
    trustProxy: opts.trustProxy ?? env("CHARGE_TRUST_PROXY") === "1",
  };
  const clock = opts.clock || (() => Date.now());
  let key = opts.key ?? "", keyRead = opts.key != null;
  const keyReady = keyRead ? Promise.resolve() : readKey(opts.keyFile ?? env("CHARGE_KEY_FILE", "")).then((k) => { key = k; keyRead = true; if (!k) log("no key: nothing is read"); });
  // (the key, should an answer or an error ever carry it back, is cut out of everything printed)
  const scrub = (s) => (key ? String(s).split(key).join("<key>") : String(s));
  const log = (...a) => { if (!O.quiet) console.error("charge relay:", ...a.map(scrub)); };

  // the cells, by id ("row.col", and "/0".."/3" for each split): { box, depth, at, empty, fails, retry, wanted, kids }
  const [W, S, E, N] = O.area, [DLAT, DLON] = O.cell;
  const rows = Math.ceil((N - S) / DLAT), cols = Math.ceil((E - W) / DLON);
  const cells = new Map(), leaves = new Map();
  const newCell = (id, box, depth) => ({ id, box, depth, at: 0, empty: false, fails: 0, retry: 0, wanted: -1e15, kids: null });
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const id = r + "." + c, cell = newCell(id, [W + c * DLON, S + r * DLAT, Math.min(E, W + (c + 1) * DLON), Math.min(N, S + (r + 1) * DLAT)], 0);
    cells.set(id, cell); leaves.set(id, cell);
  }
  function split(cell) {
    const [w, s, e, n] = cell.box, mx = (w + e) / 2, my = (s + n) / 2;
    cell.kids = [[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]].map((b, i) => {
      const k = newCell(cell.id + "/" + i, b, cell.depth + 1);
      k.wanted = cell.wanted;
      cells.set(k.id, k); leaves.set(k.id, k);
      return k;
    });
    leaves.delete(cell.id);
  }
  function leafAt(p) {
    const r = Math.floor((p[1] - S) / DLAT), c = Math.floor((p[0] - W) / DLON);
    let cell = cells.get(r + "." + c);
    while (cell?.kids) cell = cell.kids.find((k) => inBox(p, k.box)) || cell.kids[0];
    return cell || null;
  }
  const leavesIn = (b) => [...leaves.values()].filter((c) => meets(c.box, b));

  // the points: EVSE id -> { pos, rec, at }
  const points = new Map();
  const stats = { reads: 0, fails: 0, refused: 0, lastStatus: 0, capSeen: 0, bulkAt: 0 };
  const sent = [];             // when each request to E-Control went out, the last hour
  let busy = 0, pausedUntil = 0, lastStart = -1e15;

  async function ask(path) {
    await keyReady;
    if (!key) throw Object.assign(new Error("no key"), { status: 0 });
    sent.push(clock()); lastStart = clock();
    const r = await O.fetch(O.api + path, { headers: { apikey: key, Referer: O.referer, Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
    stats.lastStatus = r.status;
    if (!r.ok) { try { await r.body?.cancel(); } catch {} throw Object.assign(new Error("E-Control answered " + r.status), { status: r.status }); }
    return r.json();
  }
  function refused(e) {
    // (the key refused: stop for a quarter of an hour; too many requests or E-Control busy: five minutes)
    if (e.status === 401 || e.status === 403) { pausedUntil = clock() + 15 * MINUTE; stats.refused++; log("key refused (" + e.status + "), pausing 15 min"); return true; }
    if (e.status === 429 || e.status === 503) { pausedUntil = clock() + 5 * MINUTE; log("asked to slow down (" + e.status + "), pausing 5 min"); return true; }
    return false;
  }
  function take(stations, now) {
    let n = 0;
    for (const st of stations) for (const p of st.points) { points.set(p.evse, { pos: p.pos, rec: p.rec, at: now }); n++; }
    return n;
  }
  async function readCell(cell) {
    busy++; cell.retry = 0;
    const [w, s, e, n] = cell.box, mid = [(w + e) / 2, (s + n) / 2];
    try {
      const j = await ask(O.search.replace("{lat}", mid[1].toFixed(5)).replace("{lon}", mid[0].toFixed(5)));
      const now = clock(), got = stationsOf(j);
      take(got, now);
      stats.reads++; cell.fails = 0; cell.at = now;
      const inside = got.filter((st) => inBox(st.pos, cell.box));
      cell.empty = !inside.length;
      // (cut off: as many stations as the search ever gives, and all of them closer than the cell's corners)
      stats.capSeen = Math.max(stats.capSeen, got.length);
      const far = Math.max(0, ...got.filter((st) => st.pos).map((st) => dist(st.pos, mid)));
      const half = dist([w, s], mid);
      if (got.length >= stats.capSeen && stats.capSeen >= 10 && far < half && cell.depth < MAX_DEPTH) { split(cell); return; }
      // (points in this cell that the search no longer names are gone)
      if (got.length < stats.capSeen || far >= half) {
        const seen = new Set(got.flatMap((st) => st.points.map((p) => p.evse)));
        for (const [id, q] of points) if (!seen.has(id) && inBox(q.pos, cell.box) && q.at < now) points.delete(id);
      }
    } catch (e) {
      stats.fails++;
      if (!refused(e)) { cell.fails++; cell.retry = clock() + Math.min(30 * MINUTE, MINUTE * 2 ** Math.min(cell.fails, 5)); log(cell.id, String(e?.message || e)); }
    } finally { busy--; }
  }
  async function readBulk() {
    busy++;
    try {
      const j = await ask(O.bulk), now = clock();
      if (take(stationsOf(j), now)) { stats.reads++; stats.bulkAt = now; }
    } catch (e) { stats.fails++; if (!refused(e)) log("bulk", String(e?.message || e)); stats.bulkAt = clock(); }
    finally { busy--; }
  }
  // the next cell: one a map looks at (asked for in the last three minutes) and older than a minute, the oldest first;
  // else the oldest of the rest that is due
  function next(now) {
    let best = null, bestScore = Infinity;
    for (const c of leaves.values()) {
      if (c.retry > now) continue;
      const wanted = now - c.wanted < 3 * MINUTE, age = now - c.at;
      const due = wanted ? MINUTE : c.empty ? 6 * HOUR : O.sweep;
      if (age < due) continue;
      const score = (wanted ? 0 : 1e15) + c.at;
      if (score < bestScore) { best = c; bestScore = score; }
    }
    return best;
  }
  function tick() {
    const now = clock();
    while (sent.length && now - sent[0] > HOUR) sent.shift();
    if (!key || busy || now < pausedUntil || sent.length >= O.perHour || now - lastStart < HOUR / O.perHour) return;
    if (O.bulk) { if (now - stats.bulkAt >= MINUTE) readBulk(); return; }
    const c = next(now);
    if (c) readCell(c);
  }
  const loop = opts.tick === 0 ? 0 : setInterval(tick, opts.tick ?? 1000);

  /* ---------- the state file: the points and cells, so a restart is not an hour of sweeping ---------- */
  const stateFile = O.stateDir ? `${O.stateDir}/state.json` : "";
  async function save() {
    if (!stateFile) return;
    const now = clock();
    const data = { v: 1, at: now, capSeen: stats.capSeen,
      cells: [...leaves.values()].map((c) => [c.id, c.at, c.empty ? 1 : 0]),
      points: [...points].filter(([, q]) => now - q.at < HOUR).map(([id, q]) => [id, q.pos, q.at, q.rec]) };
    try {
      await Deno.writeTextFile(stateFile + ".new", JSON.stringify(data));
      await Deno.rename(stateFile + ".new", stateFile);
    } catch (e) { log("state:", e.message); }
  }
  async function load() {
    if (!stateFile) return;
    try {
      const d = JSON.parse(await Deno.readTextFile(stateFile)), now = clock();
      if (d.v !== 1) return;
      stats.capSeen = d.capSeen || 0;
      for (const [id, at, empty] of d.cells || []) {
        // (a split cell comes back as its parts: split its parents again first)
        const parts = id.split("/");
        let cell = cells.get(parts[0]);
        for (const q of parts.slice(1)) { if (!cell) break; if (!cell.kids) split(cell); cell = cell.kids[+q]; }
        if (cell && !cell.kids) { cell.at = Math.min(at, now); cell.empty = !!empty; }
      }
      for (const [id, pos, at, rec] of d.points || []) if (now - at < HOUR && rec?.p) points.set(id, { pos, rec, at });
    } catch (e) { if (e?.name !== "NotFound") log("state not read:", e.message); }
  }
  const loaded = load();
  const saver = stateFile && opts.tick !== 0 ? setInterval(save, 5 * MINUTE) : 0;

  /* ---------- the answers ---------- */
  const allowed = (req) => { const o = req.headers.get("Origin"); return !!o && O.origins.includes(o) ? o : ""; };
  const cors = (req) => { const o = allowed(req); return o ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : { Vary: "Origin" }; };
  async function reply(req, body, maxAge, status = 200) {
    const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
    const headers = { "Content-Type": "application/json", "Cache-Control": maxAge ? `public, max-age=${maxAge}` : "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-site", ...cors(req) };
    let data = new TextEncoder().encode(JSON.stringify(body));
    if (gz && data.length > 512) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
      headers["Content-Encoding"] = "gzip";
    }
    return new Response(req.method === "HEAD" ? null : data, { status, headers });
  }
  // (per address: at most 6 questions a second and 40 a minute; a card, a list and the view together need far fewer)
  const perIp = new Map();
  function limited(ip, now) {
    let c = perIp.get(ip);
    if (!c || now - c.min >= MINUTE) { c = { min: now, n: 0, sec: 0, ns: 0 }; perIp.set(ip, c); }
    const sec = Math.floor(now / 1000);
    if (c.sec !== sec) { c.sec = sec; c.ns = 0; }
    if (perIp.size > 20000) perIp.clear();
    return ++c.n > 40 || ++c.ns > 6;
  }
  function answer(found, used, now) {
    const s = {};
    let t = Infinity;
    for (const [id, q] of found) { s[id] = q.rec; t = Math.min(t, q.at); }
    for (const c of used) if (c.at) t = Math.min(t, c.at);
    const wait = used.some((c) => now - c.at > 90e3 && c.retry <= now) && !O.bulk && now >= pausedUntil;
    return { t: Number.isFinite(t) ? Math.round(t / 1000) : null, ...(wait && key ? { wait: 1 } : {}), s };
  }
  async function handle(req, info) {
    const url = new URL(req.url), base = opts.base || "";
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("GET only", { status: 405 });
    const now = clock();
    const proxied = O.trustProxy && (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0])?.trim();
    // (one IPv6 subscriber holds a whole /64: counted as one, as the Worker does)
    let ip = proxied || info?.remoteAddr?.hostname || "?";
    if (ip.includes(":")) ip = ip.split(":").slice(0, 4).join(":");
    if (limited(ip, now)) return reply(req, { error: "busy" }, 0, 429);
    if (path === "/health") {
      await keyReady;
      const ages = [...leaves.values()].filter((c) => c.at && !c.empty).map((c) => now - c.at);
      return reply(req, { ok: true, key: !!key, mode: O.bulk ? "bulk" : "grid", reads: stats.reads, fails: stats.fails, refused: stats.refused, lastStatus: stats.lastStatus,
        hour: sent.length, perHour: O.perHour, paused: now < pausedUntil ? Math.round((pausedUntil - now) / 1000) : 0, points: points.size,
        cells: leaves.size, read: ages.length, oldest: ages.length ? Math.round(Math.max(...ages) / 1000) : null, newest: ages.length ? Math.round(Math.min(...ages) / 1000) : null,
        wanted: [...leaves.values()].filter((c) => now - c.wanted < 3 * MINUTE).length }, 0);
    }
    if (path !== "/charge") return reply(req, { error: "not here" }, 60, 404);
    // (only our own map pages: a request without their Origin is not answered; local/serve.mjs, same-origin, sets none)
    if (O.origins.length && !allowed(req)) return reply(req, { error: "only for maps.nenaj.at" }, 0, 403);
    await loaded;
    const q = url.searchParams;
    if (q.has("bbox")) {
      const b = q.get("bbox").split(",").map(Number);
      if (b.length !== 4 || !b.every(Number.isFinite) || b[2] <= b[0] || b[3] <= b[1]) return reply(req, { error: "bbox=west,south,east,north" }, 60, 400);
      if (b[2] - b[0] > 0.2001 || b[3] - b[1] > 0.2001) return reply(req, { error: "bbox at most 0.2 by 0.2 degrees" }, 60, 400);
      const used = leavesIn(b);
      for (const c of used) c.wanted = now;
      const found = [...points].filter(([, p]) => inBox(p.pos, b));
      { const a = answer(found, used, now); return reply(req, a, a.wait ? 5 : 30); }
    }
    if (q.has("evse")) {
      const ids = q.get("evse").split(",").map((s) => s.trim()).filter(Boolean);
      // (an id as a station has it: country, operator and the station's own part, "AT*VNA*E1120570008", as the page
      // sends them (site/charging.mjs). A shorter one, "AT" or "AT*VNA", would be the beginning of a whole operator's
      // or the whole country's points, far more than the view a map may ask for)
      const whole = (s) => { const parts = s.split("*"); return parts.length >= 3 && parts.every(Boolean); };
      if (!ids.length || ids.length > 30 || ids.some((s) => s.length > 64 || !whole(s))) return reply(req, { error: "evse=id,id (at most 30)" }, 60, 400);
      // (an id is its own point and every point whose id starts with it and "*": "AT*VNA*E1120570008" and "...0008*1";
      // at most 60 of those per id, a station's points and no more)
      const found = [];
      for (const id of ids) {
        const own = points.get(id);
        if (own) found.push([id, own]);
        const pre = id + "*";
        let n = 0;
        for (const [k, p] of points) if (k.startsWith(pre)) { found.push([k, p]); if (++n >= 60) break; }
      }
      const used = new Set();
      for (const [, p] of found) { const c = p.pos && leafAt(p.pos); if (c) used.add(c); }
      for (const pair of (q.get("at") || "").split(";").slice(0, 30)) {
        const p = pair.split(",").map(Number);
        if (p.length === 2 && p.every(Number.isFinite)) { const c = leafAt(p); if (c) used.add(c); }
      }
      for (const c of used) c.wanted = now;
      { const a = answer(found, [...used], now); return reply(req, a, a.wait ? 5 : 30); }
    }
    return reply(req, { error: "bbox= or evse=" }, 60, 400);
  }
  return { handle, tick, save, loaded, _busy: () => busy, close() { clearInterval(loop); clearInterval(saver); }, _points: points, _leaves: leaves, _stats: stats, _sent: sent };
}

/* ---------- --probe: the answer's structure, for adjusting the parser on the server (no key, no data beyond two records) ---------- */
function shape(v, depth = 0) {
  if (v === null) return "null";
  if (Array.isArray(v)) {
    if (!v.length) return "[] (empty)";
    if (depth > 6) return `array(${v.length})`;
    // (the keys of up to 200 items together, so optional fields show)
    const objs = v.slice(0, 200).filter((x) => x && typeof x === "object" && !Array.isArray(x));
    if (objs.length) {
      const merged = {};
      for (const o of objs) for (const [k, x] of Object.entries(o)) if (!(k in merged) || merged[k] === null) merged[k] = x;
      return { [`array(${v.length}) of`]: shape(merged, depth + 1) };
    }
    return `array(${v.length}) of ${[...new Set(v.slice(0, 200).map((x) => (Array.isArray(x) ? "array" : typeof x)))].join("|")}`;
  }
  if (typeof v === "object") {
    if (depth > 6) return "object";
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1)]));
  }
  return typeof v;
}
function cut(v, depth = 0) {
  if (Array.isArray(v)) return [...v.slice(0, 3).map((x) => cut(x, depth + 1)), ...(v.length > 3 ? [`... ${v.length - 3} more`] : [])];
  if (v && typeof v === "object") return depth > 6 ? "{...}" : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cut(x, depth + 1)]));
  return typeof v === "string" && v.length > 160 ? v.slice(0, 160) + "..." : v;
}
export async function probe(paths, o = {}) {
  const key = o.key ?? await readKey(o.keyFile ?? env("CHARGE_KEY_FILE", ""));
  const scrub = (s) => (key ? String(s).split(key).join("<key>") : String(s));
  const out = (s) => console.log(scrub(s));
  if (!key) { out("no key: run under the unit's LoadCredential (CREDENTIALS_DIRECTORY) or set CHARGE_KEY_FILE"); return 1; }
  // (about the key only its length and form, never the key; the form is a hint only: E-Control's own apps use keys in
  // the form of a UUID, 36 characters, a user key may differ. The verdict is E-Control's answer below)
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
  console.log(`key: ${key.length} characters${uuid ? ", in the form of a UUID" : ", not in the form of a UUID (a hint only: E-Control's own apps use 8-4-4-4-12 hex digits; the answer below decides)"}`);
  const api = (o.api ?? env("CHARGE_API", "https://api.e-control.at/charge/1.0")).replace(/\/$/, "");
  const referer = o.referer ?? env("CHARGE_REFERER", "https://maps.nenaj.at/");
  out(`Referer sent: ${referer}`);
  let accepted = null;
  for (const path of (paths.length ? paths : ["/search?latitude=48.20849&longitude=16.37208"]).slice(0, 5)) {
    out(`\n== GET ${path}`);
    let r;
    try { r = await (o.fetch || fetch)(api + path, { headers: { apikey: key, Referer: referer, Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(30000) }); }
    catch (e) { out("failed: " + (e?.message || e)); continue; }
    out(`status ${r.status}, ${r.headers.get("content-type") || "no content-type"}`);
    for (const [k, v] of r.headers) if (/rate|limit|retry|remaining/i.test(k)) out(`header ${k}: ${v}`);
    const text = await r.text();
    // the verdict on the key first: accepted, or refused with E-Control's own error text (the key cut out of it)
    if (r.status === 401 || r.status === 403) {
      accepted = false;
      out(`KEY REFUSED: E-Control answered ${r.status}. Its text: ${text.replace(/\s+/g, " ").trim().slice(0, 400) || "(none)"}`);
      out("(check: the key file holds the key exactly; the Referer's domain is registered for this key in admin.ladestellen.at, Mein Account)");
      continue;
    }
    if (r.ok) { accepted = true; out("KEY ACCEPTED"); }
    else out(`no verdict on the key: E-Control answered ${r.status}. Its text: ${text.replace(/\s+/g, " ").trim().slice(0, 300)}`);
    out(`${text.length} bytes`);
    let j;
    try { j = JSON.parse(text); } catch { out("not JSON; the first 300 characters:\n" + text.slice(0, 300)); continue; }
    out("structure:\n" + JSON.stringify(shape(j), null, 1));
    const st = stationsOf(j), pts = st.flatMap((s) => s.points);
    const count = (f) => { const m = {}; for (const p of pts) { const k = String(f(p)); m[k] = (m[k] || 0) + 1; } return m; };
    out(`parsed: ${st.length} stations (${st.filter((s) => s.pos).length} with a position), ${pts.length} points with an EVSE id (${pts.filter((p) => p.pos).length} with a position)`);
    // (how far the search reaches: the nearest N whatever the distance, or all within a radius; the grid's cells and
    // their split assume the first. Try a dense and a sparse place: the same count at different distances is a cap)
    const q = new URL("http://x" + path).searchParams, at = [Number(q.get("longitude")), Number(q.get("latitude"))];
    if (at.every(Number.isFinite) && st.some((s) => s.pos)) {
      const ds = st.filter((s) => s.pos).map((s) => dist(s.pos, at)).sort((a, b) => a - b);
      out(`distance from the point asked: nearest ${Math.round(ds[0])} m, median ${Math.round(ds[ds.length >> 1])} m, farthest ${Math.round(ds[ds.length - 1])} m`);
    }
    out("status: " + JSON.stringify(count((p) => p.rec.p[0][2])));
    out("plugs: " + JSON.stringify(count((p) => p.rec.p[0][0])));
    out("with a price per kWh: " + pts.filter((p) => p.rec.ct != null).length + ", per minute: " + pts.filter((p) => p.rec.cm != null).length + ", free of charge true/false: " + pts.filter((p) => p.rec.free === true).length + "/" + pts.filter((p) => p.rec.free === false).length);
    const raw = Array.isArray(j) ? j : Object.values(j || {}).find(Array.isArray) || [];
    out("two records as given:\n" + JSON.stringify(cut(raw.slice(0, 2)), null, 1));
  }
  console.log(`\nkey: ${accepted === true ? "ACCEPTED by E-Control" : accepted === false ? "REFUSED by E-Control (see above)" : "no verdict (no answer with 2xx, 401 or 403)"}`);
  return accepted === true ? 0 : accepted === false ? 3 : 2;
}

if (import.meta.main) {
  const i = Deno.args.indexOf("--probe");
  if (i >= 0) Deno.exit(await probe(Deno.args.slice(i + 1)));
  const relay = createChargeRelay();
  const port = Number(env("CHARGE_PORT", "8791")), hostname = env("CHARGE_HOST", "127.0.0.1");
  Deno.serve({ port, hostname, onListen: () => console.error(`charge relay on http://${hostname}:${port}`) }, (req, info) => relay.handle(req, info));
  // (the state written once more when systemd stops it)
  try { Deno.addSignalListener("SIGTERM", async () => { await relay.save(); Deno.exit(0); }); } catch {}
}
