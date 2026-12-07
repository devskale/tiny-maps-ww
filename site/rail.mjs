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
  RJ: "#B0122C", RJX: "#B0122C", NJ: "#1E2D55", EN: "#1E2D55", IC: "#3F4A55", EC: "#3F4A55", D: "#3F4A55", IR: "#3F4A55", ICE: "#6B7680", ECB: "#3F4A55", CAT: "#00877F", ATB: "#58646E" };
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
  // a pattern of a file as vehicles.mjs takes it: its course put together from the stretches, each stop where one
  // ends, its tunnels in metres along it (far: the long-distance trains', drawn from farZoom)
  const decode = (file, far = false) => file.pats.map((q) => {
    // (a train from several feeds: shown while any of them runs)
    const src = q.src || [0];
    if (!src.some(running)) return null;
    const refs = [];
    for (let i = 0; i < q.ch.length; i += 2) { const r = q.ch[i], n = q.ch[i + 1], step = n > 0 ? 1 : -1; for (let k = 0; k < Math.abs(n); k++) refs.push(r + k * step); }
    const g = [], ends = [0], um = [];
    let run = 0;
    for (const r of refs) {
      const c = net.get(Math.abs(r));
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
      src, kr: !!q.kr };
  }).filter(Boolean);
  // a file of trains, its stretches first
  const loadFile = async (name, far) => {
    const f = await get(name);
    if (!f) return null;
    await Promise.all((f.nk || []).map(loadChunk));
    return decode(f, far);
  };

  const veh = mod.startVehicles(map, maplibregl, { stops: [], routes: [], patterns: [] }, {
    colour: (line, own) => own,
    now: opts.now, onTap: opts.onTap, beforeId: opts.beforeId, paused: opts.paused, fps: opts.fps,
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
    if (!on || z < Math.min(minZoom, farZoom)) return;
    if (!sources.some((_, i) => running(i))) { veh.show(false); onNone("out"); return; }
    // (below minZoom only the long-distance trains: no region's file)
    const want = [...inView(index.far, index.fars, "l"), ...(z < minZoom ? [] : inView(index.cell, index.cells, "r"))];
    const jobs = [];
    for (const k of want) if (!have.has(k) && !busy.has(k)) {
      busy.add(k);
      jobs.push(loadFile(k, k[0] === "l").then((list) => { busy.delete(k); if (list) { have.add(k); veh.add(list); } }));
    }
    await Promise.all(jobs);
  }
  let on = true;
  map.on("moveend", update);
  update();
  return {
    veh,
    // a trip key of this set
    owns: (key) => Number.isFinite(key) && key >= KEY_BASE * 1e6,
    show(v) { on = v; veh.show(v); if (v) update(); },
    remove() { on = false; map.off("moveend", update); veh.remove(); },
    // the feeds the trains come from: [{credit, licence, licence_url, source, from, to}], and a pattern's own
    sources, sourcesOf: (p) => (p?.src || [0]).map((i) => sources[i]).filter(Boolean), staleOf,
    from: index.from, to: index.to,
  };
}
