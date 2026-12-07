// The train relay: one small server that asks the open real-time train feeds of Europe for their trains, each at most
// once per its own interval for everyone, and hands the map's visitors how late the trains in their view run, or where
// they are. No visitor asks a feed directly (docs/trains-europe.md, "Real time"). A feed is only read while someone
// looked at its trains in the last minute and a half: nobody looking, no request at all.
//
//   deno run --allow-net=<the feeds' hosts>,127.0.0.1:8792 --allow-env relay/rail.mjs
//   RAIL_PORT=8792                     port (127.0.0.1 unless RAIL_HOST says otherwise)
//   RAIL_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at   the pages allowed to read it (CORS)
//   RAIL_SOURCES=fi,no,es,fr,eu        which feeds (all by default)
//   RAIL_TRUST_PROXY=1                 behind a Cloudflare Tunnel: the visitor's address from CF-Connecting-IP
//   RAIL_CLIENT=tiny-maps-relay        the name the feeds that ask for one are told (Digitraffic-User, ET-Client-Name)
// local/serve.mjs runs the same code inside the portable app, under /rail on its own address.
//
// GET /raw/<feed> (RAW below): a city's whole real-time feed as the operator gives it, for the maps that decode it
// themselves (Oslo: site/rt.mjs), read once per its interval for everyone while someone asks.
//
// The answer to GET /?b=west,south,east,north&n=fi:12.45,no:601 (the trains' numbers in view per feed, the map asks
// for them): { now, src: {id: {credit, licence, url, at}}, t: [[feed, number, seconds late or null, lon or null, lat or
// null, seconds since 1970 of the reading]] }: the trains asked for by number (a feed is only
// read while the map asks for its trains).

const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };

/* ---------- GTFS-Realtime, enough of it: TripUpdates and VehiclePositions ---------- */
function* fields(b, i = 0, end = b.length) {
  while (i < end) {
    let key = 0, s = 0, x;
    do { x = b[i++]; key += (x & 0x7f) * 2 ** s; s += 7; } while (x >= 0x80);
    const f = Math.floor(key / 8), w = key & 7;
    if (w === 0) {
      // (a negative int32, a train early, comes as a ten-byte varint: read its low 32 bits as signed)
      let lo = 0; s = 0;
      do { x = b[i++]; if (s < 32) lo += (x & 0x7f) * 2 ** s; s += 7; } while (x >= 0x80);
      lo %= 2 ** 32;
      yield [f, w, lo >= 2 ** 31 && s > 35 ? lo - 2 ** 32 : lo];
    } else if (w === 2) {
      let n = 0; s = 0;
      do { x = b[i++]; n += (x & 0x7f) * 2 ** s; s += 7; } while (x >= 0x80);
      yield [f, w, i, i + n]; i += n;
    } else if (w === 1) { yield [f, w, i]; i += 8; } else if (w === 5) { yield [f, w, i]; i += 4; } else throw new Error("protobuf wire type " + w);
  }
}
const dec = new TextDecoder();
const str = (b, a, e) => dec.decode(b.subarray(a, e));
const f32 = (b, i) => new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true);
// the entities of a FeedMessage: { trip: {id, route, start, date}, label, delay, x, y, ts, stops: [[stop, delay]] }
export function gtfsRt(b) {
  const out = [];
  for (const [f, w, a, e] of fields(b)) {
    if (f !== 2 || w !== 2) continue;
    const ent = { trip: {}, stops: [] };
    for (const [g, gw, ga, ge] of fields(b, a, e)) {
      if (gw !== 2 || (g !== 3 && g !== 4)) continue;
      // TripUpdate (3) or VehiclePosition (4)
      for (const [h, hw, ha, he] of fields(b, ga, ge)) {
        if (h === 1 && hw === 2) for (const [k, kw, ka, ke] of fields(b, ha, he)) {
          if (kw !== 2) continue;
          if (k === 1) ent.trip.id = str(b, ka, ke); else if (k === 5) ent.trip.route = str(b, ka, ke); else if (k === 2) ent.trip.start = str(b, ka, ke); else if (k === 3) ent.trip.date = str(b, ka, ke);
        }
        else if (g === 3 && h === 2 && hw === 2) {
          // StopTimeUpdate: stop id (4), arrival (2) / departure (3) StopTimeEvent with delay (1)
          // (and the event's time, 2: which stop is still ahead; the departure's where both are given)
          let stop = "", delay = null, time = null;
          for (const [k, kw, ka, ke] of fields(b, ha, he)) {
            if (k === 4 && kw === 2) stop = str(b, ka, ke);
            else if ((k === 2 || k === 3) && kw === 2) for (const [m, mw, mv] of fields(b, ka, ke)) { if (m === 1 && mw === 0) delay = mv; else if (m === 2 && mw === 0) time = mv; }
          }
          if (delay != null) ent.stops.push(time != null ? [stop, delay, time] : [stop, delay]);
        }
        else if (g === 3 && h === 5 && hw === 0) ent.delay = ha;
        else if ((h === 3 && g === 3 || h === 8 && g === 4) && hw === 2) for (const [k, kw, ka, ke] of fields(b, ha, he)) { if (k === 2 && kw === 2) ent.label = str(b, ka, ke); else if (k === 1 && kw === 2) ent.vid = str(b, ka, ke); }
        else if (g === 4 && h === 2 && hw === 2) for (const [k, kw, ka] of fields(b, ha, he)) { if (k === 1 && kw === 5) ent.y = f32(b, ka); else if (k === 2 && kw === 5) ent.x = f32(b, ka); }
        else if (h === 4 && hw === 0 && g === 3) ent.ts = ha;
        else if (h === 5 && hw === 0 && g === 4) ent.ts = ha;
      }
      // (TripUpdate's own delay field is 5, its timestamp 4; VehiclePosition's timestamp 5)
    }
    out.push(ent);
  }
  return out;
}

/* ---------- the feeds ---------- */
// Per feed: the credit and licence the card names, how often it may be read (every, ms), what to fetch and how to turn
// it (and the time now, seconds since 1970) into trains: [{ n: the train number as the timetable has it, d: seconds late or null, x, y: its place or null,
// ts }]. The hosts are named in the deploy notes (docs/trains-europe.md) for --allow-net
const CLIENT = env("RAIL_CLIENT", "tiny-maps-relay");
// (Entur parses its header as company-application: an underscore inside the company)
const ENTUR_CLIENT = env("RAIL_ENTUR_CLIENT", "tiny_maps-relay");
// (how late it runs: at the first stop still ahead, by the update's own times, past the last stop its delay. SNCF's
// updates name every stop of the trip, those passed too, so the first one named is the start's (checked 7 Dec by day:
// SNCF's TGV 9242 0 s at its start, 600 s at the stop ahead; 151 of 1,405 trains late now against 79 by the first
// stop). Eurostar's give no times, only the start's and the end's delay by stop sequence ("9008": 0, then 600): the
// last one named, the delay it is expected to arrive with. Without stops the trip's own delay)
const lastDelay = (e, now) => {
  if (!e.stops.length) return e.delay ?? null;
  if (e.stops.every((s) => s[2] == null)) return e.stops[e.stops.length - 1][1];
  const ahead = e.stops.find((s) => s[2] != null && s[2] >= now);
  return (ahead || e.stops[e.stops.length - 1])[1];
};
// (Entur: the train number in the trip's id, as the timetable takes it (scripts/rail_feeds.py num_re): Vy's
// "VYG:ServiceJourney:2234_905608-R", Go-Ahead's "707-LOD_73724-R", Flytoget's "1-2614-3742-20261207" (3742); the
// vehicle id names Vy's train ("2234-2026-12-07") but Flytoget's and Go-Ahead's unit ("78-08", "73-02"))
const enturNum = (e) => {
  const m = String(e.trip.id || "").match(/ServiceJourney:(?:\d+-\d+-)?(\d+)[_-]/) || String(e.vid || "").match(/^(\d+)-\d{4}-\d\d-\d\d$/);
  return m ? String(Number(m[1])) : null;
};
// (the train number in an operator's trip id: SNCF's "OCESN6201F..." and the like, the first run of three to six digits)
const numIn = (s) => { const m = String(s || "").match(/(\d{3,6})/); return m ? String(Number(m[1])) : null; };
export const FEEDS = {
  // Finland: Fintraffic's Digitraffic, every train's GPS point (CC BY 4.0; 60 requests a minute per address without
  // the Digitraffic-User header, more with it; gzip is mandatory: Deno's fetch asks for it and unpacks it)
  fi: {
    credit: "Fintraffic / digitraffic.fi", licence: "CC BY 4.0", url: "https://www.digitraffic.fi/en/railway-traffic/",
    every: 15000, box: [19.0, 59.5, 31.6, 70.1],
    fetch: [{ url: "https://rata.digitraffic.fi/api/v1/train-locations/latest", headers: { "Digitraffic-User": CLIENT }, kind: "json" }],
    parse: ([locs]) => (locs || []).map((t) => ({ n: String(t.trainNumber), d: null, x: t.location?.coordinates?.[0] ?? null, y: t.location?.coordinates?.[1] ?? null, ts: Date.parse(t.timestamp) / 1000 })),
  },
  // Norway: Entur's GTFS-Realtime vehicle positions of the railway operators (Vy, Flytoget, Go-Ahead; NLOD 2.0),
  // filtered by data source (the national feed is 16 MB); the vehicle's id is its train number and the date
  // ("605-2026-12-06"). ET-Client-Name names the client, a stable company-application pair. SJ Nord has no positions
  no: {
    credit: "Entur", licence: "NLOD 2.0", url: "https://developer.entur.org/",
    every: 20000, box: [4.5, 57.9, 31.2, 71.2],
    fetch: ["VYG", "FLT", "GOA"].map((ds) => ({ url: `https://api.entur.io/realtime/v1/gtfs-rt/vehicle-positions?datasource=${ds}`, headers: { "ET-Client-Name": ENTUR_CLIENT }, kind: "pb" })),
    parse: (lists) => lists.flat().map((e) => ({ n: enturNum(e), d: null, x: e.x ?? null, y: e.y ?? null, ts: e.ts || null })).filter((t) => t.n && t.x != null),
  },
  // Spain: Renfe's GTFS-Realtime positions, Cercanías every 20 s and the long-distance trains (AVE, Alvia, Larga and
  // Media Distancia) every 15 s (CC BY 4.0, "Renfe Operadora"); the number from the vehicle's label or the trip
  es: {
    credit: "Renfe Operadora", licence: "CC BY 4.0", url: "https://data.renfe.com/",
    every: 30000, box: [-9.4, 35.9, 3.4, 43.9],
    fetch: ["vehicle_positions_LD.pb", "vehicle_positions.pb"].map((f) => ({ url: "https://gtfsrt.renfe.com/" + f, headers: {}, kind: "pb" })),
    // (its positions carry no time of their own (checked 7 Dec): the reading's, the map draws a position only with one)
    parse: (lists, now) => lists.flat().map((e) => ({ n: numIn(e.label) || numIn(e.trip.id), d: null, x: e.x ?? null, y: e.y ?? null, ts: e.ts || now })).filter((t) => t.n && t.x != null),
  },
  // France: SNCF Voyageurs' GTFS-Realtime trip updates through transport.data.gouv.fr's proxy (ODbL 1.0: shown on a
  // map, not passed on as a database); the train number in the trip id ("OCESN3970F..."); TGV and Intercités for sure,
  // TER not guaranteed; the next hour, every two minutes
  fr: {
    credit: "SNCF Voyageurs", licence: "ODbL 1.0", url: "https://transport.data.gouv.fr/datasets/horaires-sncf",
    every: 60000, box: [-5.2, 41.3, 9.6, 51.1],
    fetch: [{ url: "https://proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates", headers: {}, kind: "pb" }],
    parse: ([tu], now) => (tu || []).map((e) => ({ n: numIn(e.trip.id), d: lastDelay(e, now), x: null, y: null, ts: e.ts || null })).filter((t) => t.n && t.d != null),
  },
  // Eurostar: its GTFS-Realtime trip updates, every 30 s (Licence Ouverte 2.0); the number in the trip id ("9006-1207")
  eu: {
    credit: "Eurostar", licence: "Licence Ouverte 2.0", url: "https://transport.data.gouv.fr/datasets/eurostar-gtfs",
    every: 60000, box: [-0.5, 48.5, 7.5, 52.6],
    fetch: [{ url: "https://integration-storage.dm.eurostar.com/gtfs-prod/gtfs_rt_v2.bin", headers: {}, kind: "pb" }],
    parse: ([tu], now) => (tu || []).map((e) => ({ n: numIn(e.vid) || numIn(e.trip.id), d: lastDelay(e, now), x: null, y: null, ts: e.ts || null })).filter((t) => t.n && t.d != null),
  },
};
// Whole feeds handed on as they are, for the cities whose map decodes them itself (site/data/feeds.json "relay"): Oslo's
// buses, trams and T-bane (Entur's TripUpdates of Ruter, NLOD 2.0, about 200 KB, updated by Entur every 15 s). Each
// open map read it every minute straight from Entur, every one under the same ET-Client-Name; here it is read once
// every `every` ms for everyone, only while a map asked in the last minute and a half, and the maps read it here
export const RAW = {
  "no-rut": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=RUT", headers: { "ET-Client-Name": ENTUR_CLIENT } },
};
// the hosts the relay reads, for the unit's --allow-net
export const HOSTS = ["rata.digitraffic.fi", "api.entur.io", "gtfsrt.renfe.com", "proxy.transport.data.gouv.fr", "integration-storage.dm.eurostar.com"];

export function createRailRelay(opts = {}) {
  const O = {
    origins: (opts.origins ?? env("RAIL_ORIGINS", "https://maps.nenaj.at,https://world.nenaj.at")).split(",").map((s) => s.trim()).filter(Boolean),
    sources: (opts.sources ?? env("RAIL_SOURCES", Object.keys(FEEDS).join(","))).split(",").map((s) => s.trim()).filter((s) => FEEDS[s]),
    fetch: opts.fetch || fetch,
  };
  const clock = opts.clock || (() => Date.now());
  // per feed: its trains by number, when read, whether busy, when someone last wanted it
  const state = Object.fromEntries(O.sources.map((id) => [id, { trains: new Map(), at: 0, tried: 0, busy: false, wanted: -1e15, fails: 0 }]));
  const stats = { reads: 0, fails: 0, raw: 0 };
  // per whole feed: its last reading (as it came and gzipped), when, whether a read is under way, when last asked for
  const raws = Object.fromEntries(Object.keys(RAW).filter(() => (opts.raw ?? env("RAIL_RAW", "on")) !== "off").map((id) => [id, { bytes: null, gz: null, at: 0, tried: 0, pending: null, wanted: -1e15, fails: 0 }]));
  function readRaw(id) {
    const F = RAW[id], S = raws[id];
    if (S.pending) return S.pending;
    S.tried = clock();
    S.pending = (async () => {
      try {
        const r = await O.fetch(F.url, { headers: { "User-Agent": "tiny-maps-relay/1.0 (+https://github.com/marselnenaj/tiny-maps)", ...F.headers }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(id + " " + r.status);
        const bytes = new Uint8Array(await r.arrayBuffer());
        S.bytes = bytes; S.gz = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
        S.at = clock(); S.fails = 0; stats.raw++;
      } catch (e) {
        S.fails++; stats.fails++;
        if (!opts.quiet) console.error("rail relay:", id, String(e?.message || e));
      } finally { S.pending = null; }
    })();
    return S.pending;
  }
  async function read(id) {
    const F = FEEDS[id], S = state[id];
    S.busy = true; S.tried = clock();
    try {
      const got = await Promise.all(F.fetch.map(async (q) => {
        const r = await O.fetch(q.url, { headers: { "User-Agent": "tiny-maps-relay/1.0 (+https://github.com/marselnenaj/tiny-maps)", ...q.headers }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(id + " " + r.status + " " + q.url);
        return q.kind === "json" ? r.json() : gtfsRt(new Uint8Array(await r.arrayBuffer()));
      }));
      const list = F.parse(got, clock() / 1000), m = new Map();
      for (const t of list) if (t.n) m.set(t.n, t);
      S.trains = m; S.at = clock(); S.fails = 0; stats.reads++;
    } catch (e) {
      S.fails++; stats.fails++;
      if (!opts.quiet) console.error("rail relay:", id, String(e?.message || e));
    } finally { S.busy = false; }
  }
  // (each feed read at its own interval while wanted; after failures it waits longer, up to ten minutes)
  const loop = setInterval(() => {
    const now = clock();
    for (const id of O.sources) {
      const S = state[id], F = FEEDS[id];
      const wait = Math.min(600000, F.every * 2 ** Math.min(S.fails, 5));
      if (!S.busy && now - S.wanted < 90000 && now - S.tried >= wait) read(id);
    }
    for (const [id, S] of Object.entries(raws)) {
      const wait = Math.min(600000, RAW[id].every * 2 ** Math.min(S.fails, 5));
      if (!S.pending && now - S.wanted < 90000 && now - S.tried >= wait) readRaw(id);
    }
  }, opts.tick ?? 1000);
  const cors = (req) => { const o = req.headers.get("Origin"); return o && O.origins.includes(o) ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : { Vary: "Origin" }; };
  async function reply(req, body, maxAge, status = 200) {
    const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
    const headers = { "Content-Type": "application/json", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin", ...cors(req) };
    let data = new TextEncoder().encode(JSON.stringify(body));
    if (gz && data.length > 512) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
      headers["Content-Encoding"] = "gzip";
    }
    return new Response(data, { status, headers });
  }
  const perIp = new Map();
  async function handle(req, info) {
    const url = new URL(req.url), base = opts.base || "";
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("GET only", { status: 405 });
    // (at most 5 questions a second from one address)
    const proxied = env("RAIL_TRUST_PROXY") === "1" && (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0])?.trim();
    // (one IPv6 subscriber holds a whole /64: counted as one, as the Worker does)
    let ip = proxied || info?.remoteAddr?.hostname || "?";
    if (ip.includes(":")) ip = ip.split(":").slice(0, 4).join(":");
    const sec = Math.floor(clock() / 1000), c = perIp.get(ip);
    if (c && c.sec === sec) { if (++c.n > 5) return reply(req, { error: "busy" }, 1, 429); } else perIp.set(ip, { sec, n: 1 });
    if (perIp.size > 10000) perIp.clear();
    if (path === "/health") return reply(req, { ok: true, ...stats, raw: Object.fromEntries(Object.entries(raws).map(([id, S]) => [id, { age: S.at ? Math.round((clock() - S.at) / 1000) : null, wanted: clock() - S.wanted < 90000, fails: S.fails }])), feeds: Object.fromEntries(O.sources.map((id) => [id, { trains: state[id].trains.size, age: state[id].at ? Math.round((clock() - state[id].at) / 1000) : null, wanted: clock() - state[id].wanted < 90000, fails: state[id].fails }])) }, 1);
    if (path.startsWith("/raw/")) {
      const id = path.slice(5), S = raws[id];
      if (!S) return reply(req, { error: "not here" }, 60, 404);
      S.wanted = clock();
      // (the first map to ask, or after a pause: the reading is made now and waited for, 12 s at most; after failures
      // not before the loop's longer wait, so maps asking while Entur refuses do not ask it more often)
      if (!S.at && !S.pending && clock() - S.tried >= Math.min(600000, RAW[id].every * 2 ** Math.min(S.fails, 5))) readRaw(id);
      if (!S.at && S.pending) await Promise.race([S.pending, new Promise((r) => setTimeout(r, 12000))]);
      // (a reading over five minutes old is not handed out)
      if (!S.at || clock() - S.at > 300000) return reply(req, { error: "no reading" }, 5, 503);
      const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
      return new Response(req.method === "HEAD" ? null : gz ? S.gz : S.bytes, { headers: { "Content-Type": "application/x-protobuf", "Cache-Control": "public, max-age=10",
        "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin", "X-Reading-At": String(Math.round(S.at / 1000)),
        ...(gz ? { "Content-Encoding": "gzip" } : {}), ...cors(req), Vary: "Origin, Accept-Encoding" } });
    }
    if (path !== "/") return reply(req, { error: "not here" }, 60, 404);
    const b = (url.searchParams.get("b") || "").split(",").map(Number);
    if (b.length !== 4 || !b.every(Number.isFinite)) return reply(req, { error: "b=west,south,east,north" }, 60, 400);
    // (the numbers asked for, per feed: "fi:12.45,no:601")
    const asked = {};
    for (const part of (url.searchParams.get("n") || "").split(",")) {
      const [id, nums] = part.split(":");
      if (state[id] && nums) asked[id] = new Set(nums.split(".").filter(Boolean).slice(0, 400));
    }
    const now = clock(), t = [], src = {};
    for (const id of O.sources) {
      const F = FEEDS[id], S = state[id];
      // (only a feed whose trains the map asks for by number is read and answered: the map matches the trains of its
      // own timetable by their numbers, a view over a country alone would read its feed for nothing)
      if (!asked[id]) continue;
      S.wanted = now;
      // (a reading over five minutes old is not handed out)
      if (!S.at || now - S.at > 300000) continue;
      src[id] = { credit: F.credit, licence: F.licence, url: F.url, at: Math.round(S.at / 1000) };
      for (const [n, q] of S.trains) {
        if (asked[id].has(n)) t.push([id, n, q.d, q.x != null ? Math.round(q.x * 1e5) / 1e5 : null, q.y != null ? Math.round(q.y * 1e5) / 1e5 : null, q.ts ? Math.round(q.ts) : null]);
      }
    }
    return reply(req, { now: Math.round(now / 1000), src, t }, 5);
  }
  return { handle, close() { clearInterval(loop); }, _state: state, _read: read, _raws: raws };
}

if (import.meta.main) {
  const relay = createRailRelay();
  const port = Number(env("RAIL_PORT", "8792")), hostname = env("RAIL_HOST", "127.0.0.1");
  Deno.serve({ port, hostname, onListen: () => console.error(`rail relay on http://${hostname}:${port}`) }, (req, info) => relay.handle(req, info));
}
