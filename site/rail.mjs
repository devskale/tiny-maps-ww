// Austria's trains on the map by timetable (no live positions yet): the ÖBB timetable (data.oebb.at, CC BY 4.0, cut
// down by scripts/rail.py) drawn by a second set of site/vehicles.mjs beside the city's Öffis, with the same models,
// card, ride along, driver's and side views. Only what is near the view is loaded: the network's tracks once
// (data/rail/net.json), the long-distance trains once (long.json), the regional trains per one-degree region in view
// (r/<x>_<y>.json). A train's trip key is made from its pattern's number in the build, so a shared link names the
// same trip whatever was loaded first; the keys lie above the city's (keyBase), which tells the two sets apart.

const KEY_BASE = 50000;
// the line's badge colour by train category: S-Bahn blue, the regional trains slate and wine, the long-distance
// trains in ÖBB's dark red (Railjet), night blue (Nightjet) and graphite (IC, EC, D); the City Airport Train its teal
const CAT_COLOUR = { S: "#1F6FBF", R: "#58646E", RB: "#58646E", SP: "#58646E", ER: "#58646E", OS: "#58646E", RR: "#58646E", REX: "#8E2236", CJX: "#B3263A",
  RJ: "#B0122C", RJX: "#B0122C", NJ: "#1E2D55", EN: "#1E2D55", IC: "#3F4A55", EC: "#3F4A55", D: "#3F4A55", IR: "#3F4A55", ICE: "#6B7680", ECB: "#3F4A55", CAT: "#00877F", ATB: "#58646E" };
export const railColour = (cat) => CAT_COLOUR[cat] || "#58646E";
const LAT = 47.6, KY = 110540, KX = 111320 * Math.cos((LAT * Math.PI) / 180);

// start: the trains on this map. opts: what vehicles.mjs takes (now, onTap, beforeId, paused, fps), plus
//   base: where the data lies ("/data/rail"), v: the data's version for the addresses, vehicles: the vehicles module,
//   today: () => the day in Austria as YYYYMMDD (the timetable is only shown between its first and last day),
//   onNone: (reason) => a quiet note when there is no timetable for today, keep: (lon, lat) => whether a train there
//   is drawn at all (an island page: only on the island)
export async function startRail(map, maplibregl, opts) {
  // (minZoom: from which zoom they are drawn; on the world page's globe, flat only from 12; farZoom: from which the
  // long-distance trains are drawn already, as small badges between the cities, see vehicles.mjs)
  const { base = "/data/rail", v = "", vehicles: mod, today, onNone = () => {}, minZoom = 10, farZoom = minZoom } = opts;
  const get = (name) => fetch(`${base}/${name}?v=${v}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const index = await get("index.json");
  if (!index) return null;
  const inRange = () => { const d = today(); return d >= index.from && d <= index.to; };
  if (!inRange()) { onNone("out"); return null; }
  let net = null, netP = null;
  // the network's stretches: points as [lon, lat], each one's length and its tunnels (metres from its start)
  const loadNet = () => netP ??= get("net.json").then((raw) => {
    if (!raw) return null;
    const chains = raw.c.map((f) => {
      const g = [];
      let x = 0, y = 0, len = 0;
      for (let i = 0; i < f.length; i += 2) {
        x = i ? x + f[i] : f[i]; y = i ? y + f[i + 1] : f[i + 1];
        const pt = [x / 1e5, y / 1e5];
        if (g.length) { const q = g[g.length - 1]; len += Math.hypot((pt[0] - q[0]) * KX, (pt[1] - q[1]) * KY); }
        g.push(pt);
      }
      return { g, len, u: null };
    });
    for (const [c, runs] of Object.entries(raw.u || {})) if (chains[c]) chains[c].u = runs;
    net = chains;
    return chains;
  });
  // a pattern of a region's file as vehicles.mjs takes it: its course put together from the stretches, each stop where
  // one ends, its tunnels in metres along it
  // (far: the long-distance trains', drawn from farZoom)
  const decode = (file, far = false) => file.pats.map((q) => {
    const refs = [];
    for (let i = 0; i < q.ch.length; i += 2) { const r = q.ch[i], n = q.ch[i + 1], step = n > 0 ? 1 : -1; for (let k = 0; k < Math.abs(n); k++) refs.push(r + k * step); }
    const g = [], ends = [0], um = [];
    let run = 0;
    for (const r of refs) {
      const c = net[Math.abs(r) - 1];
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
      t: q.t, nums: q.n, far, al: q.al || null, cp: q.cp || null, pt: q.pt || null, g, gi: q.sc.map((k) => ends[Math.min(k, ends.length - 1)]), um: under.length ? under : null };
  }).filter(Boolean);

  const veh = mod.startVehicles(map, maplibregl, { stops: [], routes: [], patterns: [] }, {
    colour: (line, own) => own,
    now: opts.now, onTap: opts.onTap, beforeId: opts.beforeId, paused: opts.paused, fps: opts.fps,
    lat: LAT, anyLine: true, layer: "trains", keyBase: KEY_BASE, minZoom, farZoom, lifted: () => false, trains: true, keep: opts.keep || null,
  });
  const have = new Set(), busy = new Set();
  let longDone = false;
  const cells = () => {
    const b = map.getBounds(), c = index.cell, out = [];
    for (let x = Math.floor(b.getWest() / c); x <= Math.floor(b.getEast() / c); x++)
      for (let y = Math.floor(b.getSouth() / c); y <= Math.floor(b.getNorth() / c); y++)
        if (index.cells.some(([a, b2]) => a === x && b2 === y)) out.push(`${x}_${y}`);
    return out;
  };
  async function update() {
    const z = map.getZoom();
    if (!on || z < Math.min(minZoom, farZoom)) return;
    if (!inRange()) { veh.show(false); onNone("out"); return; }
    // (below minZoom only the long-distance trains: no region's file)
    const want = z < minZoom ? [] : cells();
    if (!want.length && (longDone || z >= minZoom)) return;
    if (!(await loadNet())) return;
    const jobs = [];
    if (!longDone && !busy.has("long")) { busy.add("long"); jobs.push(get("long.json").then((f) => { busy.delete("long"); if (f) { longDone = true; veh.add(decode(f, true)); } })); }
    for (const k of want) if (!have.has(k) && !busy.has(k)) {
      busy.add(k);
      jobs.push(get(`r/${k}.json`).then((f) => { busy.delete(k); if (f) { have.add(k); veh.add(decode(f)); } }));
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
    credit: index.credit, licence: index.licence, source: index.source, from: index.from, to: index.to,
  };
}
