// Real time for the cities outside Wien, fetched by the browser from the operators, or through the train relay where a
// city's source would be asked by every map on its own (Oslo, London: relay/rail.mjs reads it once for all; never the
// Worker, so no visitor costs anything against its daily limit). Three kinds:
// - "gtfsrt-tu": GTFS-Realtime TripUpdates (Oslo, Entur): how late each trip runs at each of its stops
// - "gtfsrt": the same with VehiclePositions in one reading (Zagreb, ZET): where each vehicle is, else how late it runs
// - "hfp": HSL's high-frequency positions over MQTT (Helsinki): every vehicle's GPS point about once a second
// - "tfl": TfL's arrival predictions per stop (London buses): each bus's expected time at the stops ahead
// - "transitous": Transitous's trips in the city's box (Krefeld): each stretch between two stops with its timetable and
//   expected times, matched to the timetable's trips by line, place and time (its ids are not the timetable's)
// Each adapter turns its readings into the one thing the map's vehicles know: how late a timetable trip runs at a
// stop (see vehicles.mjs, lateness), so gliding, never running backwards, the card and riding along work as in Wien.

/* ---------- a protobuf reader, enough for GTFS-Realtime ---------- */
// (varints and length-delimited fields only; a 64-bit varint beyond 2^53 is not needed here)
// A varint value is read as a signed 64-bit number, its low and high 32 bits apart: a negative int32/int64 (a train
// 30 s early) comes as 2^64 minus its size, which a plain sum in a double rounds away (2^64 - 30 is 2^64 there, so
// -30 read as 0, and -2000 as 0 or -4096). The unsigned fields of GTFS-Realtime (times) stay far below 2^63
function* fields(b, i = 0, end = b.length) {
  while (i < end) {
    let key = 0, s = 0, x, k = 0;
    do { if (i >= end || ++k > 10) return; x = b[i++]; key += (x & 0x7f) * 2 ** s; s += 7; } while (x >= 0x80);
    const f = Math.floor(key / 8), w = key & 7;
    if (w === 0) {
      let lo = 0, hi = 0; s = 0; k = 0;
      do {
        if (i >= end || ++k > 10) return;
        x = b[i++];
        if (s < 28) lo += (x & 0x7f) * 2 ** s;
        else if (s === 28) { lo += (x & 0x0f) * 2 ** 28; hi += (x & 0x7f) >> 4; }
        else if (s < 64) hi += (x & 0x7f) * 2 ** (s - 32);
        s += 7;
      } while (x >= 0x80);
      hi %= 2 ** 32;
      yield [f, w, (hi >= 2 ** 31 ? hi - 2 ** 32 : hi) * 2 ** 32 + lo];
    } else if (w === 2) {
      let n = 0; s = 0; k = 0;
      do { if (i >= end || ++k > 10) return; x = b[i++]; n += (x & 0x7f) * 2 ** s; s += 7; } while (x >= 0x80);
      if (n < 0 || i + n > end) return;
      yield [f, w, i, i + n]; i += n;
    // (fixed 64 and 32 bits, a double or a float: where they begin, read only where asked for, a position's latitude
    // and longitude)
    } else if (w === 1) { if (i + 8 > end) return; yield [f, w, i]; i += 8; } else if (w === 5) { if (i + 4 > end) return; yield [f, w, i]; i += 4; } else throw new Error("protobuf wire type " + w);
  }
}
const text = new TextDecoder();
const str = (b, a, e) => text.decode(b.subarray(a, e));
const f32 = (b, i) => new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true);
const f64 = (b, i) => new DataView(b.buffer, b.byteOffset + i, 8).getFloat64(0, true);

// TripUpdates: [[trip id, start date, [[stop id, delay seconds], ...]], ...]; and where a feed has them in the same
// reading (ZET's), its VehiclePositions that name a trip: [[trip id, start date, lon, lat, seconds since 1970], ...]
export function tripUpdates(buf) {
  const b = new Uint8Array(buf), out = [], vehicles = [];
  let stamp = 0;
  for (const [f, w, a, e] of fields(b)) {
    if (f === 1 && w === 2) for (const [g, w2, v] of fields(b, a, e)) if (g === 3 && w2 === 0) stamp = v;
    if (f !== 2 || w !== 2) continue;
    for (const [g, w2, a2, e2] of fields(b, a, e)) {
      if (g === 4 && w2 === 2) {
        // a VehiclePosition: trip (1: its id 1, start date 3), position (2: latitude 1, longitude 2, floats), timestamp (5)
        let trip = "", date = "", lat = null, lon = null, ts = 0;
        for (const [h, w3, a3, e3] of fields(b, a2, e2)) {
          if (h === 1 && w3 === 2) for (const [k, w4, a4, e4] of fields(b, a3, e3)) { if (k === 1 && w4 === 2) trip = str(b, a4, e4); else if (k === 3 && w4 === 2) date = str(b, a4, e4); }
          else if (h === 2 && w3 === 2) for (const [k, w4, a4] of fields(b, a3, e3)) {
            if (k === 1) lat = w4 === 5 ? f32(b, a4) : w4 === 1 ? f64(b, a4) : lat;
            else if (k === 2) lon = w4 === 5 ? f32(b, a4) : w4 === 1 ? f64(b, a4) : lon;
          }
          else if (h === 5 && w3 === 0) ts = a3;
        }
        if (trip && Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) vehicles.push([trip, date, lon, lat, ts || stamp]);
        continue;
      }
      if (g !== 3 || w2 !== 2) continue;
      let trip = "", date = "";
      const stops = [];
      for (const [h, w3, a3, e3] of fields(b, a2, e2)) {
        if (h === 1 && w3 === 2) for (const [k, w4, a4, e4] of fields(b, a3, e3)) { if (k === 1 && w4 === 2) trip = str(b, a4, e4); else if (k === 3 && w4 === 2) date = str(b, a4, e4); }
        else if (h === 2 && w3 === 2) {
          let stop = "", delay = null;
          for (const [k, w4, a4, e4] of fields(b, a3, e3)) {
            if (k === 4 && w4 === 2) stop = str(b, a4, e4);
            // arrival (2) or departure (3): their delay (1)
            else if ((k === 2 || k === 3) && w4 === 2) for (const [m, w5, v] of fields(b, a4, e4)) if (m === 1 && w5 === 0 && (delay === null || k === 2)) delay = v;
          }
          if (stop && delay !== null) stops.push([stop, delay]);
        }
      }
      if (trip && stops.length) out.push([trip, date, stops]);
    }
  }
  return { stamp, trips: out, vehicles };
}

/* ---------- MQTT 3.1.1 over a WebSocket, subscribe only (HSL's positions) ---------- */
const enc = new TextEncoder();
const lenBytes = (n) => { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; out.push(d); } while (n); return out; };
const mstr = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const packet = (type, body) => new Uint8Array([type, ...lenBytes(body.length), ...body]);
export function mqtt(url, onMessage, { onState = () => {} } = {}) {
  let ws = null, buf = new Uint8Array(0), id = 1, ping = 0, want = new Set(), live = new Set(), closed = false, retry = 0, up = false;
  const send = (p) => { if (ws?.readyState === 1) ws.send(p); };
  const sync = () => {
    if (!up) return;
    const add = [...want].filter((t) => !live.has(t)), drop = [...live].filter((t) => !want.has(t));
    if (drop.length) { send(packet(0xa2, [(id >> 8) & 255, id & 255, ...drop.flatMap(mstr)])); id = (id % 65535) + 1; drop.forEach((t) => live.delete(t)); }
    // (in groups of 16: a broker may refuse one long list)
    for (let i = 0; i < add.length; i += 16) {
      const part = add.slice(i, i + 16);
      send(packet(0x82, [(id >> 8) & 255, id & 255, ...part.flatMap((t) => [...mstr(t), 0])])); id = (id % 65535) + 1;
      part.forEach((t) => live.add(t));
    }
  };
  const open = () => {
    if (closed) return;
    ws = new WebSocket(url, "mqtt");
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      const cid = "tm" + Math.random().toString(36).slice(2, 12);
      // clean session, keep-alive 60 s
      send(packet(0x10, [...mstr("MQTT"), 4, 2, 0, 60, ...mstr(cid)]));
    };
    ws.onmessage = (ev) => {
      const add = new Uint8Array(ev.data), all = new Uint8Array(buf.length + add.length);
      all.set(buf); all.set(add, buf.length);
      let i = 0;
      while (i + 2 <= all.length) {
        let n = 0, s = 0, j = i + 1, x;
        do { if (j >= all.length) { x = -1; break; } x = all[j++]; n += (x & 127) * 2 ** s; s += 7; } while (x >= 128);
        if (x < 0 || j + n > all.length) break;
        const type = all[i] >> 4;
        if (type === 2) { up = true; retry = 0; onState("up"); sync(); }
        else if (type === 3) {
          const tl = (all[j] << 8) | all[j + 1], qos = (all[i] >> 1) & 3;
          const topic = text.decode(all.subarray(j + 2, j + 2 + tl));
          onMessage(topic, all.subarray(j + 2 + tl + (qos ? 2 : 0), j + n));
        }
        i = j + n;
      }
      buf = all.slice(i);
    };
    ws.onclose = () => {
      up = false; live = new Set(); buf = new Uint8Array(0); onState("down");
      if (!closed) setTimeout(open, Math.min(60000, 2000 * 2 ** retry++));
    };
    ws.onerror = () => {};
  };
  ping = setInterval(() => send(new Uint8Array([0xc0, 0])), 45000);
  open();
  return {
    // the topics wanted now: subscribed to what is new, unsubscribed from what is no longer
    set(topics) { want = new Set(topics); sync(); },
    close() { closed = true; clearInterval(ping); try { send(new Uint8Array([0xe0, 0])); ws?.close(); } catch {} },
    get up() { return up; },
  };
}

/* ---------- the adapters: the trips in view in, how late each runs (or where it is) out ---------- */
// F: the city's row of site/data/feeds.json; T: its timetable (transit2.json, lines decoded); idx: its real-time index
// (rt-index.json, see scripts/transit.py): per pattern the operator's route and direction, its stops' ids and its
// trips' own ids and starts. The answer to asked trips ({key, pi, k, start, dayStart, line, along}) is a list of
// {key, ki, sec} (sec seconds late at stop ki) or {key, at: [lon, lat], ts}; null when the source cannot be reached,
// and also when it answers but names none of many trips in view: the index no longer fits the operator's timetable
// (built before its last change), and the map falls back to the timetable as when the source is down (vehicles.mjs)
// (a request's time limit; a browser without AbortSignal.timeout, Safari before 16, asks without one as before)
const timeout = (ms) => AbortSignal.timeout?.(ms);
const unmatched = (asked, out, data) => data && asked.length >= 8 && !out.length;
export function feedFor(F, T, idx, version = "") {
  const rt = F.rt, gids = idx.p.map((e) => e.s.map((i) => idx.sid[i]));
  // each pattern's trips by their start here: the trip's own start (seconds) and its ids
  const trips = idx.p.map((e) => {
    const m = new Map();
    let s = 0;
    (e.t || []).forEach((d, n) => { s = n ? s + d : d; const x = m.get(s) || m.set(s, { own: s + (e.o ? e.o[n] : 0), ids: [] }).get(s); if (e.i) x.ids.push(idx.pre + e.i[n]); });
    return m;
  });
  if (rt.kind === "gtfsrt-tu" || rt.kind === "gtfsrt") return tripUpdatesFeed(F, gids, trips, version);
  if (rt.kind === "hfp") return hfpFeed(F, idx, trips);
  if (rt.kind === "tfl") return tflFeed(F, T, gids);
  if (rt.kind === "transitous") return transitousFeed(F, T);
  return null;
}

// Krefeld ("transitous"): Transitous's map/trips for the city's box (MOTIS 2), read only through the train relay
// (relay/rail.mjs RAW "de-krefeld": for every map together, within a budget of 700 readings a UTC day, about one a
// minute or two while someone looks). A reading lists every stretch a trip runs between two stops from a minute ago to
// four minutes ahead: its line, the two stops' places, their timetable and their expected times, and whether those are
// real time. Transitous's trips are DELFI's, the map's timetable is gtfs.de's (from DELFI's too, but under other ids):
// a trip in view is the one of its line (spaces and leading zeros left out: "041" is "41", "NE 2" "NE2") whose stretch
// leaves one of its stops (within 200 m) at its time there (within 90 s) and reaches the next one of its stops
// likewise, so a trip the other way at the same stop is never taken for it. Anywhere on its course: a trip far behind
// its timetable is found where it really runs. Its delay is the expected arrival minus Transitous's timetable at the
// next stop of the stretch it runs on now (else of the last one it ran). A trip without real time in the reading
// (Transitous's own timetable only, or none) is answered as by the timetable ({plan: true}: drawn by it, not marked
// live). No relay, one without Krefeld (404) or a budget spent for the day: no reading, the timetable's vehicles at
// once (feed.none), asked again after ten minutes
function transitousFeed(F, T) {
  const rt = F.rt, norm = (s) => String(s ?? "").replace(/\s+/g, "").toUpperCase().replace(/^0+(?=[0-9A-Z])/, "");
  let byLine = new Map(), at = 0, pending = null, closed = false;
  const read = async () => {
    const r = rt.relayUrl ? await fetch(rt.relayUrl, { signal: timeout(15000) }).catch(() => null) : null;
    if (!rt.relayUrl || (r && r.status === 404)) { feed.none = Date.now(); throw new Error("no relay"); }
    if (!r) throw new Error("relay out of reach");
    if (!r.ok) {
      if (r.status === 503 && (await r.json().catch(() => null))?.error === "budget") feed.none = Date.now();
      throw new Error("upstream " + r.status);
    }
    const list = await r.json();
    const m = new Map();
    // (per line its stretches with real time: [from lon, lat, timetable, expected; to lon, lat, timetable, expected],
    // times in seconds since 1970)
    for (const s of Array.isArray(list) ? list : []) {
      if (!s?.realTime || !s.from || !s.to) continue;
      const line = norm(s.trips?.[0]?.displayName ?? s.routeShortName), sec = (x) => Date.parse(x) / 1000;
      const row = [s.from.lon, s.from.lat, sec(s.scheduledDeparture), sec(s.departure), s.to.lon, s.to.lat, sec(s.scheduledArrival), sec(s.arrival)];
      if (!line || !row.every(Number.isFinite)) continue;
      (m.get(line) || m.set(line, []).get(line)).push(row);
    }
    byLine = m; at = Date.now();
  };
  const feed = async (asked) => {
    if (closed) return null;
    if (Date.now() - at > (rt.every - 5) * 1000) {
      pending ||= read().finally(() => { pending = null; });
      try { await pending; } catch { if (Date.now() - at > 300000) return null; }
    }
    const out = [], now = Date.now() / 1000;
    let matched = 0;
    for (const a of asked) {
      const q = T.patterns[a.pi], rows = byLine.get(norm(a.line));
      let late = null;
      if (rows && q) {
        const kx = 111320 * Math.cos(((T.stops[q.s[0]]?.[2] || 51) * Math.PI) / 180);
        const near = (st, x, y) => Math.hypot((st[1] - x) * kx, (st[2] - y) * 110540) <= 200;
        // (the whole course, not only around where the timetable has it: a trip ten minutes late is stops behind.
        // The stretch it runs on now (expected to arrive after now), else the last one it ran; its delay at the stop it
        // reaches next, as Transitous gives it: expected minus its own timetable there)
        for (let ki = 0; ki < q.s.length - 1; ki++) {
          const s0 = T.stops[q.s[ki]], s1 = T.stops[q.s[ki + 1]], t0 = a.dayStart + a.start + q.o[ki], t1 = a.dayStart + a.start + q.o[ki + 1];
          const r = rows.find((r) => Math.abs(r[2] - t0) <= 90 && Math.abs(r[6] - t1) <= 90 && near(s0, r[0], r[1]) && near(s1, r[4], r[5]));
          if (!r) continue;
          late = { ki: ki + 1, sec: r[7] - r[6] };
          if (r[7] >= now) break;
        }
      }
      if (late) { matched++; out.push({ key: a.key, ...late }); } else out.push({ key: a.key, plan: true });
    }
    // (many stretches with real time of the lines in view, and not one of them a trip in view: the timetable no longer
    // fits Transitous's (built before its last change); no reading, as when the source is down)
    const lines = new Set(asked.map((a) => norm(a.line)));
    let ofLines = 0;
    for (const l of lines) ofLines += byLine.get(l)?.length || 0;
    return asked.length >= 8 && !matched && ofLines > 50 ? null : out;
  };
  feed.close = () => { closed = true; byLine = new Map(); };
  return feed;
}

// Oslo: the whole TripUpdates reading of the operator (one request, about 200 KB), decoded in a worker so a phone's
// map does not stutter; read again only every rt.every seconds, whatever asks in between gets the last reading.
// Read from the train relay where the page has one (rt.relayUrl: relay/rail.mjs RAW, one request to Entur every 30 s
// for every map together); straight from the operator (rt.url, with its headers) only when the relay cannot be reached
// or does not know the feed (404). Any other answer of the relay stands (no reading now: the last one is kept): every
// map asking Entur itself while Entur refuses the relay is what the relay is there to prevent.
// Zagreb ("gtfsrt", ZET): one reading with both, TripUpdates and VehiclePositions (about 80 KB). A trip whose vehicle
// has a position in it (under two minutes old) is drawn where it is, any other by how late it runs. Only through the
// relay (no rt.url: ZET's server allows no other page to read it, and every map asking it is what the relay is there
// to prevent): without the relay, no reading, the timetable's vehicles
function tripUpdatesFeed(F, gids, trips, version) {
  const rt = F.rt;
  let byId = new Map(), posById = new Map(), at = 0, pending = null, worker = null;
  let closed = false;
  // (a request that never answers is given up after 10 s, with its body; a worker that never answers after 20 s. The
  // vehicles must never wait on a reading for good, see vehicles.mjs)
  const decode = (buf) => new Promise((res, rej) => {
    // (the city left while the reading came: no worker started for nobody)
    if (closed) { rej(new Error("closed")); return; }
    try { worker ||= new Worker(new URL("./rt-worker.mjs" + version, import.meta.url), { type: "module" }); } catch { worker = null; }
    if (!worker) { try { res(tripUpdates(buf)); } catch (e) { rej(e); } return; }
    const w = worker, t = setTimeout(() => { if (worker === w) { w.terminate(); worker = null; } rej(new Error("worker timeout")); }, 20000);
    w.onmessage = (e) => { clearTimeout(t); e.data?.error ? rej(new Error(e.data.error)) : res(e.data); };
    w.onerror = () => { clearTimeout(t); if (worker === w) worker = null; rej(new Error("worker")); };
    w.postMessage(buf, [buf]);
  });
  const read = async () => {
    let r = rt.relayUrl ? await fetch(rt.relayUrl, { signal: timeout(15000) }).catch(() => null) : null;
    if (!rt.relayUrl || !r || r.status === 404) {
      // (no other source: no relay at all, or one that does not know the city (404, as before its update), is none for
      // a while (feed.none: the map draws the timetable's vehicles at once, see app.js); one out of reach may be back
      // soon and fails as any reading)
      if (!rt.url) { if (!rt.relayUrl || r) feed.none = Date.now(); throw new Error("no relay"); }
      r = await fetch(rt.url, { headers: rt.headers || {}, signal: timeout(10000) });
    }
    if (!r.ok) throw new Error("upstream " + r.status);
    const { stamp, trips: list, vehicles = [] } = await decode(await r.arrayBuffer());
    byId = new Map(list.map(([id, , stops]) => [id, stops]));
    // (a position more than two minutes older than the reading: the vehicle stood still or lost its signal, its
    // trip runs by how late it was said to run instead)
    posById = new Map(vehicles.filter((v) => !stamp || stamp - v[4] < 120).map(([id, , lon, lat, ts]) => [id, [lon, lat, ts]]));
    at = Date.now();
  };
  const feed = async (asked) => {
    if (closed) return null;
    if (Date.now() - at > (rt.every - 5) * 1000) {
      pending ||= read().finally(() => { pending = null; });
      try { await pending; } catch { if (Date.now() - at > 300000) return null; }
    }
    const out = [];
    for (const a of asked) {
      const x = trips[a.pi]?.get(a.start);
      const pos = x && posById.size ? x.ids.map((id) => posById.get(id)).find(Boolean) : null;
      const stops = x && x.ids.map((id) => byId.get(id)).find(Boolean);
      // how late at the next stop it reaches (the reading lists every stop of the trip, also those behind it)
      let late = null;
      if (stops) {
        const delay = new Map(stops), gs = gids[a.pi];
        for (let ki = Math.min(a.k + 1, gs.length - 1); ki < gs.length; ki++) if (delay.has(gs[ki])) { late = { ki, sec: delay.get(gs[ki]) }; break; }
      }
      // (a position comes with the delay where there is one: a point the map cannot place on the trip's course, some
      // one in ten of ZET's are over 60 m off it, falls back to the delay, see vehicles.mjs fromFeed)
      if (pos) out.push({ key: a.key, at: [pos[0], pos[1]], ts: pos[2], ...(late || {}) });
      else if (late) out.push({ key: a.key, ...late });
    }
    return unmatched(asked, out, byId.size + posById.size > 50) ? null : out;
  };
  // (the map moved on to another city: the decoding worker ends with it)
  feed.close = () => { closed = true; worker?.terminate(); worker = null; byId = new Map(); posById = new Map(); };
  return feed;
}

// Helsinki: every vehicle's position about once a second (HSL's high-frequency positioning), subscribed only for the
// 0.01-degree squares the map shows (at most 36, the nearest to its middle) and only for rt.listen seconds of each
// reading (every rt.every seconds): in the busy centre the stream is some 35 KB a second, a phone gets a third of it.
// Between readings the vehicles run on by their lateness, as everywhere. Closed when nobody asks for two minutes
function hfpFeed(F, idx, trips) {
  const rt = F.rt, last = new Map();   // "route|dir|HH:MM|day" -> the latest reading of that trip's vehicle
  let client = null, lastMsg = 0, lastAsk = 0, idle = 0, off = 0;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: F.tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const hhmm = (s) => String(Math.floor(s / 3600) % 24).padStart(2, "0") + ":" + String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const onMessage = (topic, payload) => {
    let v;
    try { v = JSON.parse(text.decode(payload)).VP; } catch { return; }
    if (!v || v.lat == null || v.long == null || !v.route || !v.start || !v.oday) return;
    lastMsg = Date.now();
    last.set(`${v.route}|${v.dir}|${v.start}|${v.oday}`, { x: v.long, y: v.lat, ts: v.tsi || Date.now() / 1000, t: lastMsg });
  };
  const cells = ([w, s, e, n]) => {
    const out = [], cx = (w + e) / 2, cy = (s + n) / 2;
    for (let a = Math.floor(s * 100); a <= Math.floor(n * 100); a++) for (let b = Math.floor(w * 100); b <= Math.floor(e * 100); b++) {
      if (a < 0 || b < 0) continue;
      const la = String(a).padStart(3, "0"), lo = String(b).padStart(3, "0");
      out.push([Math.hypot(a / 100 + 0.005 - cy, (b / 100 + 0.005 - cx) * 0.5), `${la.slice(0, -2)};${lo.slice(0, -2)}/${la.at(-2)}${lo.at(-2)}/${la.at(-1)}${lo.at(-1)}`]);
    }
    return out.sort((p, q) => p[0] - q[0]).slice(0, 36).map(([, c]) => `/hfp/v2/journey/ongoing/vp/+/+/+/+/+/+/+/+/+/${c}/#`);
  };
  let closed = false;
  const sleep = () => {
    if (Date.now() - lastAsk > 120000) { client?.close(); client = null; clearInterval(idle); idle = 0; }
    else if (Date.now() - lastAsk > 15000) client?.set([]);
  };
  const feed = async (asked, { view }) => {
    if (closed) return null;
    lastAsk = Date.now();
    if (!client) { client = mqtt(rt.url, onMessage); lastMsg ||= Date.now(); }
    idle ||= setInterval(sleep, 5000);
    client.set(cells(view));
    clearTimeout(off);
    off = setTimeout(() => client?.set([]), (rt.listen || 3) * 1000);
    if (!client.up && Date.now() - lastMsg > 30000) return null;
    for (const [k, v] of last) if (Date.now() - v.t > 120000) last.delete(k);
    const out = [];
    for (const a of asked) {
      const x = trips[a.pi]?.get(a.start), e = idx.p[a.pi];
      if (!x) continue;
      const v = last.get(`${e.r}|${e.d + 1}|${hhmm(x.own)}|${day.format(new Date((a.dayStart + 43200) * 1000))}`);
      if (v && Date.now() - v.t < 60000) out.push({ key: a.key, at: [v.x, v.y], ts: v.ts });
    }
    return unmatched(asked, out, last.size > 50) ? null : out;
  };
  // (the page put away, into the browser's back/forward cache or for good: the socket closes, as an open one kept the
  // page out of that cache in older browsers and is dead after a while there anyway; the first reading after the page
  // is back opens it again)
  const away = () => { client?.close(); client = null; clearInterval(idle); idle = 0; clearTimeout(off); };
  addEventListener("pagehide", away);
  // (the map moved on to another city: the socket closes now, not two minutes later, and never opens again)
  feed.close = () => { closed = true; removeEventListener("pagehide", away); away(); last.clear(); };
  return feed;
}

// London: TfL's predictions at the stops ahead of the buses in view. TfL answers one stop a request (about 12 KB,
// every bus of every line on its way there in the next half hour); a line's own answer is all of London, some 200 KB
// of text per line. So: the stops that the most trips in view reach within their next three stops, at most rt.perCall
// stops a reading (8 every 45 s), the stops not asked for longest first. Asked of the train relay where the page has
// one (rt.relayUrl, relay/rail.mjs TFL: one request for all of them, each stop read from TfL at most every 30 s for
// every map together and all within TfL's limit a minute); straight from TfL (rt.url, one request a stop, about 11 a
// minute per map, without a key) only when the relay cannot be reached or does not know London (404). Any other answer
// of the relay stands (busy, no reading now: this reading fails and the buses run on as late as they were): every map
// asking TfL itself while TfL refuses the relay is what the relay is there to prevent.
// A prediction names the bus (vehicleId), not the timetable's trip: a bus is paired with the trip of its line whose
// time at that stop is nearest, and stays that trip
// (the predictions at these stops: [{ stop, line, veh, t (seconds since 1970) }], or null when there are none now)
async function tflRows(rt, ask) {
  if (rt.relayUrl) {
    const r = await fetch(rt.relayUrl + (rt.relayUrl.includes("?") ? "&" : "?") + "s=" + ask.map(encodeURIComponent).join(","), { signal: timeout(15000) }).catch(() => null);
    if (r && r.status !== 404) {
      if (!r.ok) return null;
      const got = await r.json().catch(() => null), out = [];
      for (const [stop, [, rows]] of Object.entries(got?.s || {})) for (const [line, veh, t] of rows || []) out.push({ stop, line, veh, t });
      return out;
    }
  }
  try {
    const lists = await Promise.all(ask.map((stop) => fetch(rt.url.replace("{ids}", encodeURIComponent(stop)), { signal: timeout(10000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("upstream " + r.status))))));
    return lists.flat().map((r) => ({ stop: r?.naptanId, line: r?.lineName, veh: r?.vehicleId, t: Date.parse(r?.expectedArrival) / 1000 }));
  } catch { return null; }
}
function tflFeed(F, T, gids) {
  const rt = F.rt, byVeh = new Map(), per = rt.perCall || 8, askedAt = new Map();
  return async (asked) => {
    const want = new Map();
    for (const a of asked) {
      const gs = gids[a.pi];
      for (let ki = a.k + 1; ki < gs.length && ki <= a.k + 3; ki++) (want.get(gs[ki]) || want.set(gs[ki], new Set()).get(gs[ki])).add(a.key);
    }
    // (greedy: each next stop the one that reaches most trips not reached yet; of equals, the one asked longest ago)
    const ask = [], covered = new Set();
    while (ask.length < per && want.size) {
      let best = null, bn = 0;
      for (const [stop, keys] of want) {
        let n = 0; for (const k of keys) if (!covered.has(k)) n++;
        if (n > bn || (n === bn && n && (askedAt.get(stop) || 0) < (askedAt.get(best) || 0))) { bn = n; best = stop; }
      }
      if (!best) break;
      for (const k of want.get(best)) covered.add(k);
      want.delete(best); ask.push(best);
    }
    if (!ask.length) return [];
    const rows = await tflRows(rt, ask);
    if (!rows) return null;
    const now = Date.now();
    for (const stop of ask) askedAt.set(stop, now);
    if (askedAt.size > 3000) askedAt.clear();
    const lines = new Set(asked.map((a) => a.line)), veh = new Map();
    for (const r of rows) {
      if (!r.veh || !lines.has(r.line) || !Number.isFinite(r.t)) continue;
      (veh.get(r.veh) || veh.set(r.veh, []).get(r.veh)).push({ stop: r.stop, t: r.t, line: r.line });
    }
    const byKey = new Map(asked.map((a) => [a.key, a]));
    // where on a trip's course a bus's predictions are: its first predicted stop near the trip's place
    const onTrip = (a, preds) => {
      const gs = gids[a.pi];
      for (const pr of preds) {
        if (pr.line !== a.line) continue;
        for (let ki = Math.max(0, a.k - 1); ki < gs.length && ki <= a.k + 5; ki++) if (gs[ki] === pr.stop) return { ki, sec: pr.t - (a.dayStart + a.start + T.patterns[a.pi].o[ki]) };
      }
      return null;
    };
    // a trip whose own bus was seen in the last ten minutes belongs to that bus. A reading without it (the stops asked
    // were others, or ones it has passed) left the trip free, and the next bus of its line, minutes behind, took it:
    // the trip was told it runs that much later, and its vehicle jumped hundreds of metres back or left the map (a
    // ride along on it with it). (Its own bus may still go on as another trip: after turning at its terminus it is
    // the line's next trip there, which must get its reading)
    const owned = new Set(), OWN = 600000;
    for (const x of byVeh.values()) if (now - x.at < OWN) owned.add(x.key);
    const out = [], taken = new Set(), done = new Set(), pairs = [];
    for (const [v, preds] of veh) {
      preds.sort((p, q) => p.t - q.t);
      const mine = byVeh.get(v), a = mine && byKey.get(mine.key);
      const m = a && !taken.has(a.key) && onTrip(a, preds);
      if (m) { taken.add(a.key); done.add(v); mine.at = Date.now(); out.push({ key: a.key, ...m }); continue; }
      for (const b of asked) { if (owned.has(b.key)) continue; const n = b.line === preds[0].line && onTrip(b, preds); if (n && Math.abs(n.sec) < 1200) pairs.push({ v, a: b, m: n, d: Math.abs(n.sec) }); }
    }
    pairs.sort((p, q) => p.d - q.d);
    for (const { v, a, m } of pairs) {
      if (taken.has(a.key) || done.has(v)) continue;
      taken.add(a.key); done.add(v);
      byVeh.set(v, { key: a.key, at: Date.now() });
      out.push({ key: a.key, ...m });
    }
    for (const [v, x] of byVeh) if (Date.now() - x.at > 1800000) byVeh.delete(v);
    return unmatched(asked, out, veh.size > 10) ? null : out;
  };
}
