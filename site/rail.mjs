// The trains on the map by timetable: the timetables of the feeds in scripts/rail_feeds.py (ÖBB, gtfs.de ...; each
// one's credit and licence in the index, the card names the ones a train comes from), cut down by scripts/rail.py and
// drawn by a second set of site/vehicles.mjs beside the city's Öffis, with the same models, card, ride along, driver's
// and side views. Only what is near the view is loaded: the regional trains per one-degree region in view
// (r/<x>_<y>.json), the long-distance trains per five-degree tile (l/<x>_<y>.json, from further out), and the tracks
// they run on per one-degree region (n/<x>_<y>.json, the ones the trains' files name). A train's trip key is made from
// its pattern's number in the build, so a shared link names the same trip whatever was loaded first; the keys lie
// above the city's (keyBase), which tells the two sets apart.

const KEY_BASE = 50000;
// the line's badge colour by train category: S-Bahn blue, the regional trains slate and wine, the long-distance
// trains in ÖBB's dark red (Railjet), night blue (Nightjet) and graphite (IC, EC, D); the City Airport Train its teal
const CAT_COLOUR = { S: "#1F6FBF", R: "#58646E", RB: "#58646E", SP: "#58646E", ER: "#58646E", OS: "#58646E", RR: "#58646E", REX: "#8E2236", CJX: "#B3263A",
  RJ: "#B0122C", RJX: "#B0122C", NJ: "#1E2D55", EN: "#1E2D55", IC: "#3F4A55", EC: "#3F4A55", D: "#3F4A55", IR: "#3F4A55", ICE: "#6B7680", ECB: "#3F4A55", CAT: "#00877F", ATB: "#58646E",
  // (France and Eurostar: the TGV in SNCF's plum, OUIGO its pink, the Intercités night trains night blue, Eurostar its navy)
  TGV: "#5B2A4E", OUIGO: "#D6247C", ICN: "#1E2D55", EST: "#1B2F5E",
  // (Finland: the Pendolino and the InterCity in VR's green, the night train night blue, HSL's commuter trains purple)
  PEN: "#2E7D3A", PYO: "#1E2D55", HL: "#8C4799",
  // (Norway: the long-distance trains (F) in Vy's dark green, the airport express in Flytoget's graphite)
  F: "#1F5E45", FLY: "#3B3F45",
  // (Spain: Renfe's AVE and Avant purple, Avlo its violet, Euromed its blue)
  AVE: "#6D2177", AVANT: "#6D2177", AVLO: "#7B3FA0", EUROMED: "#1F4E8C",
  // (Ireland: the DART its green, Irish Rail's commuter trains its dark green)
  DART: "#5DAA2E", Commuter: "#00754A" };
export const railColour = (cat) => CAT_COLOUR[cat] || "#58646E";
const LAT = 47.6, KY = 110540;
// (metres per degree of longitude at a latitude: as site/vehicles.mjs measures the trains' courses, segment by
// segment at its middle, so the tunnels' metres here meet its)
const kxAt = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);
// (the build's metres per degree of longitude: the same in a band of 4 degrees of latitude, scripts/rail.py kxb)
const kxb = (lat) => 111320 * Math.cos(((47.6 + 4 * Math.round((lat - 47.6) / 4)) * Math.PI) / 180);

// start: the trains on this map. opts: what vehicles.mjs takes (now, onTap, beforeId, paused, fps), plus
//   base: where the data lies ("/data/rail"), v: the data's version for the addresses, vehicles: the vehicles module,
//   today: () => the day in Austria as YYYYMMDD (a feed's trains are only shown between its first and last day),
//   onNone: (reason) => a quiet note when there is no timetable for today, keep: (lon, lat) => whether a train there
//   is drawn at all (an island page: only on the island)
export async function startRail(map, maplibregl, opts) {
  // (minZoom: from which zoom they are drawn; on the world page's globe, flat only from 12; farZoom: from which the
  // long-distance trains are drawn already, as small badges between the cities, see vehicles.mjs)
  const { base = "/data/rail", v = "", vehicles: mod, today, onNone = () => {}, minZoom = 10, farZoom = minZoom } = opts;
  const get = (name) => fetch(`${base}/${name}?v=${v}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const index = await get("index.json");
  if (!index || index.v !== 2) return null;
  const sources = index.sources;
  // (a feed's trains from its first day on. After its last day, until the build has the next one (ÖBB publishes the
  // next year's around the change in mid-December, the build takes it twice a week), its reference week runs on, day
  // by day of the week, and the card says from when the timetable is: see staleOf)
  const running = (i) => { const s = sources[i], d = today(); return !!s && d >= s.from; };
  // the reference week's Monday (YYYYMMDD) of a train whose timetables have all ended, else null
  const staleOf = (src) => {
    const d = today(), list = (src || [0]).map((i) => sources[i]).filter(Boolean);
    return !list.length || list.some((s) => d <= s.to) ? null : list.map((s) => s.week).sort().pop();
  };
  if (!sources.some((_, i) => running(i))) { onNone("out"); return null; }
  // the tracks, by the stretches' numbers: points as [lon, lat], each one's length and its tunnels (metres from its
  // start as the build measures them, put into the metres the vehicles count in)
  const net = new Map(), chunkP = new Map();
  const loadChunk = (key) => {
    if (!chunkP.has(key)) chunkP.set(key, get(`n/${key}.json`).then((raw) => {
      if (!raw) return false;
      raw.c.forEach((f, i) => {
        const g = [];
        let x = 0, y = 0, len = 0, lenB = 0;
        for (let k = 0; k < f.length; k += 2) {
          x = k ? x + f[k] : f[k]; y = k ? y + f[k + 1] : f[k + 1];
          const pt = [x / 1e5, y / 1e5];
          if (g.length) {
            const q = g[g.length - 1];
            len += Math.hypot((pt[0] - q[0]) * kxAt((pt[1] + q[1]) / 2), (pt[1] - q[1]) * KY);
            lenB += Math.hypot((pt[0] - q[0]) * kxb(g[0][1]), (pt[1] - q[1]) * KY);
          }
          g.push(pt);
        }
        const u = raw.u?.[i], s = lenB > 0 ? len / lenB : 1;
        net.set(raw.a + i, { g, len, u: u ? u.map(([a, b]) => [a * s, b * s]) : null });
      });
      return true;
    }));
    return chunkP.get(key);
  };
  // the long-distance trains' stretches coarse (f/<x>_<y>.json, a five-degree tile's, simplified to about 80 m), for
  // the view from far out: their courses only need the fine ones (n/) where one looks closer, from FINE_Z on
  const coarse = new Map(), coarseP = new Map(), FINE_Z = 9;
  const loadCoarse = (key) => {
    if (!coarseP.has(key)) coarseP.set(key, get(`f/${key}.json`).then((raw) => {
      if (!raw) return false;
      const ids = [];
      for (let i = 0; i < raw.i.length; i += 2) for (let k = 0; k < raw.i[i + 1]; k++) ids.push(raw.i[i] + k);
      const sc = (raw.q || 1) / 1e5;
      raw.c.forEach((f, i) => {
        if (typeof f === "number") return;
        const g = [];
        let x = 0, y = 0, len = 0, lenB = 0;
        for (let k = 0; k < f.length; k += 2) {
          x = k ? x + f[k] : f[k]; y = k ? y + f[k + 1] : f[k + 1];
          const pt = [x * sc, y * sc];
          if (g.length) {
            const q = g[g.length - 1];
            len += Math.hypot((pt[0] - q[0]) * kxAt((pt[1] + q[1]) / 2), (pt[1] - q[1]) * KY);
            lenB += Math.hypot((pt[0] - q[0]) * kxb(g[0][1]), (pt[1] - q[1]) * KY);
          }
          g.push(pt);
        }
        const u = raw.u?.[i], s = lenB > 0 ? len / lenB : 1;
        coarse.set(ids[i], { g, len, u: u ? u.map(([a, b]) => [a * s, b * s]) : null });
      });
      // (a stretch drawn as another of the tile, running within 120 m of it all along; negative: turned round. Its
      // own tunnels as the build measured them: the two lengths differ by 2 % at most)
      raw.c.forEach((f, i) => {
        if (typeof f !== "number") return;
        const o = coarse.get(Math.abs(f));
        if (!o) return;
        const u = raw.u?.[i];
        coarse.set(ids[i], { g: f > 0 ? o.g : o.g.slice().reverse(), len: o.len, u: u ? u.map(([a, b]) => [Math.min(a, o.len), Math.min(b, o.len)]) : null });
      });
      return true;
    }));
    return coarseP.get(key);
  };
  // a pattern of a file as vehicles.mjs takes it: its course put together from the stretches, each stop where one
  // ends, its tunnels in metres along it (far: the long-distance trains', drawn from farZoom; their stretches the fine
  // ones where loaded, else the coarse: rough marks such a pattern, to be decoded again as fine ones come, see fine)
  const decode = (file, far = false) => file.pats.map((q) => {
    // (a train from several feeds: shown while any of them runs)
    const src = q.src || [0];
    if (!src.some(running)) return null;
    const refs = [];
    for (let i = 0; i < q.ch.length; i += 2) { const r = q.ch[i], n = q.ch[i + 1], step = n > 0 ? 1 : -1; for (let k = 0; k < Math.abs(n); k++) refs.push(r + k * step); }
    const g = [], ends = [0], um = [];
    let run = 0, rough = false;
    for (const r of refs) {
      let c = net.get(Math.abs(r));
      if (!c && far) { c = coarse.get(Math.abs(r)); rough ||= !!c; }
      if (!c) continue;
      const pts = r > 0 ? c.g : c.g.slice().reverse();
      if (!g.length) g.push(pts[0]);
      for (let i = 1; i < pts.length; i++) g.push(pts[i]);
      if (c.u) for (const [a, b] of c.u) um.push(r > 0 ? [run + a, run + b] : [run + c.len - b, run + c.len - a]);
      run += c.len;
      ends.push(g.length - 1);
    }
    if (g.length < 2) return null;
    // (tunnels that touch, from two stretches, as one)
    um.sort((a, b) => a[0] - b[0]);
    const under = [];
    for (const r of um) { const last = under[under.length - 1]; if (last && r[0] - last[1] < 60) last[1] = Math.max(last[1], r[1]); else under.push([r[0], r[1]]); }
    const sr = q.s.map((i) => file.stops[i]);
    return { id: q.id, route: [q.l, 2, railColour(q.c)], cat: q.c, dest: q.d, plan: true, diesel: !!q.x, beyond: !!q.e, lo: q.lo || null, s: sr.map((_, i) => i), sr, o: q.o, w: q.w,
      t: q.t, nums: q.n, far, al: q.al || null, cp: q.cp || null, pt: q.pt || null, g, gi: q.sc.map((k) => ends[Math.min(k, ends.length - 1)]), um: under.length ? under : null,
      // (its feeds, by their place in sources; kr: trains keep right where it runs, see vehicles.mjs passing)
      src, kr: !!q.kr, rough, rs: q.rs || null, fid: src.map((i) => sources[i]?.id) };
  }).filter(Boolean);
  // a file of trains, its stretches first (a long-distance file with coarse stretches: those, and the fine ones of the
  // regions in view, see fine)
  const farFiles = [];
  const loadFile = async (name, far) => {
    const f = await get(name);
    if (!f) return null;
    if (far && f.fk) {
      await Promise.all(f.fk.map(loadCoarse));
      farFiles.push(f);
    } else await Promise.all((f.nk || []).map(loadChunk));
    return decode(f, far);
  };
  // closer in (FINE_Z): the fine stretches of the one-degree regions in view, and the long-distance trains drawn on
  // the coarse ones there decoded again on them
  // (rough: the patterns drawn on coarse stretches somewhere; applied: the regions whose fine stretches they were
  // decoded again with, loaded for them or for a region's trains)
  const rough = new Set(), applied = new Set();
  const fine = async () => {
    const keys = inView(index.cell, Object.keys(index.chunks || {}).map((k) => k.split("_").map(Number)), "").map((k) => k.slice(1, -5));
    const fresh = keys.filter((k) => !applied.has(k));
    if (!fresh.length) return;
    for (const k of fresh) applied.add(k);
    await Promise.all(fresh.map(loadChunk));
    const ranges = fresh.map((k) => index.chunks[k]);
    // (a run of stretches [first, how many] of a pattern's course: the numbers from |first| on, going down where negative)
    const touches = (q) => {
      for (let i = 0; i < q.ch.length; i += 2) {
        const r = q.ch[i], n = q.ch[i + 1], a = Math.abs(r), b = Math.abs(r + (Math.abs(n) - 1) * Math.sign(n)), lo = Math.min(a, b), hi = Math.max(a, b);
        if (ranges.some(([f, c]) => lo < f + c && hi >= f)) return true;
      }
      return false;
    };
    const again = [], done = new Set();
    for (const f of farFiles) {
      const pats = f.pats.filter((q) => rough.has(q.id) && !done.has(q.id) && touches(q));
      for (const q of pats) done.add(q.id);
      if (pats.length) again.push(...decode({ ...f, pats }, true));
    }
    for (const p of again) if (!p.rough) rough.delete(p.id);
    for (const p of again) byId.set(p.id, p);
    if (again.length) veh.swap(again);
  };

  // Real time from the train relay (relay/rail.mjs, opts.rt its address): for the trains of a feed it covers, by their
  // numbers, how late each runs or where it is; the relay's feeds have the ids of the timetables' feeds (fi, no, es,
  // fr, eu). rtOf(key): the credit of a trip's reading and whether it is a position, for the card
  const byId = new Map(), rtSeen = new Map();
  const RT_FEEDS = new Set(["fi", "no", "es", "fr", "eu"]);
  // (only with a timetable in the build that the relay covers: else the trains stay by timetable, asking nobody)
  const rtFeed = opts.rt && sources.some((s) => RT_FEEDS.has(s.id)) ? async (asked, { view }) => {
    const want = {}, of = [];
    for (const a of asked) {
      const p = byId.get(a.pi), raw = p?.nums?.[a.j], num = raw && /^\d+$/.test(String(raw)) ? String(Number(raw)) : raw, f = p?.fid?.find((x) => RT_FEEDS.has(x));
      if (!f || !num) continue;
      (want[f] ||= new Set()).add(String(num));
      of.push([a, f, String(num)]);
    }
    const n = Object.entries(want).map(([f, s]) => f + ":" + [...s].slice(0, 300).join(".")).join(",");
    const r = await fetch(`${opts.rt}/?b=${view.map((x) => x.toFixed(3)).join(",")}${n ? "&n=" + n : ""}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!r) return null;
    const got = new Map(r.t.map(([f, num, d, x, y, ts]) => [f + ":" + num, { d, x, y, ts }])), out = [];
    for (const [a, f, num] of of) {
      const g = got.get(f + ":" + num);
      if (!g) continue;
      const credit = r.src[f]?.credit || f;
      if (g.x != null && g.ts) { out.push({ key: a.key, at: [g.x, g.y], ts: g.ts }); rtSeen.set(a.key, { credit, live: true }); }
      else if (g.d != null) { out.push({ key: a.key, sec: g.d, ki: Math.min(a.k + 1, (byId.get(a.pi)?.s.length || 2) - 1) }); rtSeen.set(a.key, { credit, live: false }); }
    }
    if (rtSeen.size > 3000) rtSeen.clear();
    return out;
  } : null;
  const veh = mod.startVehicles(map, maplibregl, { stops: [], routes: [], patterns: [] }, {
    feed: rtFeed,
    colour: (line, own) => own,
    now: opts.now, nowMs: opts.nowMs, onTap: opts.onTap, beforeId: opts.beforeId, paused: opts.paused, fps: opts.fps,
    lat: LAT, anyLine: true, layer: "trains", keyBase: KEY_BASE, minZoom, farZoom, lifted: () => false, trains: true, keep: opts.keep || null,
  });
  const have = new Set(), busy = new Set();
  const listed = (list, x, y) => list.some(([a, b]) => a === x && b === y);
  // the files for the view: those the index lists of the cells of this size it covers
  const inView = (size, list, dir) => {
    const b = map.getBounds(), out = [];
    for (let x = Math.floor(b.getWest() / size); x <= Math.floor(b.getEast() / size); x++)
      for (let y = Math.floor(b.getSouth() / size); y <= Math.floor(b.getNorth() / size); y++)
        if (listed(list, x, y)) out.push(`${dir}/${x}_${y}.json`);
    return out;
  };
  async function update() {
    const z = map.getZoom();
    // (opts.hold: no files loaded or decoded again for now (flying along: the tilted, wide view reaches some cells to
    // the horizon, and a look round loaded and decoded a dozen files at once, most of a second on a phone); the trains
    // already there run on, the next move after the hold loads what is missing)
    if (!on || z < Math.min(minZoom, farZoom) || opts.hold?.()) return;
    if (!sources.some((_, i) => running(i))) { veh.show(false); onNone("out"); return; }
    // (below minZoom only the long-distance trains: no region's file)
    // (the long-distance trains: each in its home tile's file only, the index naming per tile the files of the trains
    // that reach into it; a build from before lists each in every tile it reaches)
    const farFilesIn = () => {
      if (!index.via) return inView(index.far, index.fars, "l");
      const b = map.getBounds(), out = new Set();
      for (let x = Math.floor(b.getWest() / index.far); x <= Math.floor(b.getEast() / index.far); x++)
        for (let y = Math.floor(b.getSouth() / index.far); y <= Math.floor(b.getNorth() / index.far); y++)
          for (const [hx, hy] of index.via[`${x}_${y}`] || []) out.add(`l/${hx}_${hy}.json`);
      return [...out];
    };
    const want = [...farFilesIn(), ...(z < minZoom ? [] : inView(index.cell, index.cells, "r"))];
    const jobs = [];
    for (const k of want) if (!have.has(k) && !busy.has(k)) {
      busy.add(k);
      jobs.push(loadFile(k, k[0] === "l").then((list) => {
        busy.delete(k);
        if (list) { have.add(k); for (const p of list) { if (p.rough) rough.add(p.id); if (!byId.has(p.id)) byId.set(p.id, p); } veh.add(list); }
      }));
    }
    await Promise.all(jobs);
    if (z >= FINE_Z && index.coarse) await fine();
  }
  let on = true;
  // (at most every 400 ms, the last view always: flying or riding along the map ends a move with every frame)
  let upAt = 0, upT = 0;
  const soon = () => {
    clearTimeout(upT);
    const t = performance.now();
    if (t - upAt >= 400) { upAt = t; update(); } else upT = setTimeout(() => { upAt = performance.now(); update(); }, 400 - (t - upAt));
  };
  map.on("moveend", soon);
  update();
  return {
    veh,
    // a trip key of this set
    owns: (key) => Number.isFinite(key) && key >= KEY_BASE * 1e6,
    show(v) { on = v; veh.show(v); if (v) update(); },
    remove() { on = false; clearTimeout(upT); map.off("moveend", soon); veh.remove(); },
    // the feeds the trains come from: [{credit, licence, licence_url, source, from, to}], and a pattern's own
    sources, sourcesOf: (p) => (p?.src || [0]).map((i) => sources[i]).filter(Boolean), staleOf,
    // (a trip's real time: {credit, live} once the relay has had it, else null)
    rtOf: (key) => rtSeen.get(key) || null,
    from: index.from, to: index.to,
  };
}
