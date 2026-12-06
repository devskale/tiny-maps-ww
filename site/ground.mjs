// Aircraft on the ground at an airport, moved along its taxiway network (site/data/taxiways/<ICAO>.json, from
// OpenStreetMap, ODbL, built by scripts/fetch_taxiways.py) instead of in a straight line between readings.
// ADS-B ground positions are off by metres to tens of metres and come seldom, so a reading is a hint, not a place:
// - it is snapped to the network (within 60 m, edges along its track first); two readings in a row far off it
//   (a tow to a hangar, a taxiway OSM lacks) are believed instead, and the aircraft moves freely, blended in
// - between readings the aircraft follows the shortest way along the network from where it is drawn to where the
//   reading puts it, no U-turns, then on in the direction it moves; its speed eases towards the reading's, slower in
//   the curves (sideways at most 1.5 m/s2), never backwards; standing it stays put: a reading close by does not move it
// - a slow reading near a stand: it rolls onto the stand and turns to the stand's heading; pushed back it moves
//   tail first
// - lining up: on a runway it turns onto the centreline in the direction it will take off; the take-off roll itself
//   (and a landing's roll-out while fast) belongs to the runway logic in site/aircraft.mjs; slowed down after landing
//   the network takes over and it leaves the runway by the next exit ahead
// Hand-overs in both directions start from where the aircraft is drawn: no jump.
// Places here are metres east (x) and north (y) of the airport's reference point.

const R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

export function buildGraph(j) {
  const N = j.n.length / 2, x = new Float64Array(N), y = new Float64Array(N);
  for (let i = 0; i < N; i++) { x[i] = j.n[2 * i] / 10; y[i] = j.n[2 * i + 1] / 10; }
  const adj = Array.from({ length: N }, () => []), edges = [], names = j.r || [], wn = j.w || [];
  for (let i = 0, q = 0; i < j.e.length; i += 3, q++) {
    const a = j.e[i], b = j.e[i + 1], k = j.e[i + 2], len = Math.hypot(x[b] - x[a], y[b] - y[a]);
    if (len < 0.05) continue;
    const id = edges.length;
    edges.push({ a, b, k, len, ux: (x[b] - x[a]) / len, uy: (y[b] - y[a]) / len, ref: names[wn[q]] || "" });
    adj[a].push([b, id]); adj[b].push([a, id]);
  }
  // what each edge is, for the way an aircraft takes (cls): 0 a taxiway, 1 a taxilane on an apron, 2 a way off or
  // onto a runway (an exit, a rapid exit, an entry, a runway crossing's ends), 3 a runway, 4 a stand's lead-in line.
  // From the shape of the network, so that it holds for every airport's file: a run of taxiway between junctions
  // that ends on a runway, under 900 m, is a way off or onto it; where the file has the taxiways' names (OSM "ref",
  // only some files so far) one named "TL ..." is a taxilane. (Not by the name "Exit": at VIE OSM calls the bends
  // between the two parallel taxiways so too)
  const rwNode = new Uint8Array(N), cls = new Uint8Array(edges.length).fill(255);
  edges.forEach((e, id) => { if (e.k === 2) { rwNode[e.a] = rwNode[e.b] = 1; cls[id] = 3; } else if (e.k === 3) cls[id] = 4; });
  for (let id0 = 0; id0 < edges.length; id0++) {
    if (cls[id0] !== 255) continue;
    // (the run this edge is part of: on through nodes where only two taxiway edges meet)
    const run = [id0], ends = [];
    for (const start of [edges[id0].a, edges[id0].b]) {
      let n = start, came = id0;
      for (let g = 0; g < 5000; g++) {
        if (adj[n].length !== 2) break;
        const nx = adj[n][0][1] === came ? adj[n][1] : adj[n][0];
        if (edges[nx[1]].k > 1 || cls[nx[1]] !== 255 || run.includes(nx[1])) break;
        came = nx[1]; run.push(came); n = nx[0];
      }
      ends.push(n);
    }
    const len = run.reduce((t, id) => t + edges[id].len, 0), touches = rwNode[ends[0]] || rwNode[ends[1]];
    for (const id of run) {
      const e = edges[id];
      cls[id] = touches && len < 900 && e.k === 0 ? 2 : e.k === 1 || /^TL\b/i.test(e.ref) ? 1 : 0;
    }
  }
  // (the edges by squares of 50 m, for snapping)
  const grid = new Map(), C = 50, key = (i, k) => i + ":" + k;
  edges.forEach((e, id) => {
    const x0 = Math.min(x[e.a], x[e.b]), x1 = Math.max(x[e.a], x[e.b]), y0 = Math.min(y[e.a], y[e.b]), y1 = Math.max(y[e.a], y[e.b]);
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let k = Math.floor(y0 / C); k <= Math.floor(y1 / C); k++) {
      const q = key(i, k); (grid.get(q) || grid.set(q, []).get(q)).push(id);
    }
  });
  const stands = new Map();
  for (let i = 0; i < (j.s || []).length; i += 2) stands.set(j.s[i], j.s[i + 1]);
  // (a holding point within 150 m of a runway: where an aircraft taxiing out stops before it is cleared onto it)
  const holds = new Set(j.h || []), rwHolds = new Set();
  for (const n of holds) {
    let near = false;
    for (let i = Math.floor((x[n] - 150) / C); i <= Math.floor((x[n] + 150) / C) && !near; i++) for (let k = Math.floor((y[n] - 150) / C); k <= Math.floor((y[n] + 150) / C) && !near; k++) {
      near = (grid.get(key(i, k)) || []).some((id) => edges[id].k === 2 && distTo(edges[id], x, y, x[n], y[n]) < 150);
    }
    if (near) rwHolds.add(n);
  }
  return { icao: j.icao, lat: j.lat, lon: j.lon, kx: 111320 * Math.cos(j.lat * R), x, y, adj, edges, grid, C, stands, holds, rwHolds, rwNode, cls };
}
function distTo(e, X, Y, px, py) {
  const ax = X[e.a], ay = Y[e.a], t = clamp(((px - ax) * e.ux + (py - ay) * e.uy) / e.len, 0, 1);
  return Math.hypot(px - ax - e.ux * e.len * t, py - ay - e.uy * e.len * t);
}

// the nearest point on the network to (px, py) within tol metres; an edge along trk (degrees, when moving) is
// preferred: a reading on a parallel taxiway's side is not put onto the crossing one
export function snap(G, px, py, tol = 60, trk = null) {
  const C = G.C, seen = new Set();
  let best = null, bs = Infinity;
  for (let i = Math.floor((px - tol) / C); i <= Math.floor((px + tol) / C); i++) for (let k = Math.floor((py - tol) / C); k <= Math.floor((py + tol) / C); k++) {
    for (const id of G.grid.get(i + ":" + k) || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const e = G.edges[id], ax = G.x[e.a], ay = G.y[e.a];
      const t = clamp(((px - ax) * e.ux + (py - ay) * e.uy) / e.len, 0, 1), qx = ax + e.ux * e.len * t, qy = ay + e.uy * e.len * t, d = Math.hypot(px - qx, py - qy);
      if (d > tol) continue;
      const along = trk == null ? 0 : 1 - Math.abs(Math.sin(R * (trk - Math.atan2(e.ux, e.uy) / R)));
      const score = d + (trk == null ? 0 : 25 * (1 - along));
      if (score < bs) { bs = score; best = { e: id, t, x: qx, y: qy, d }; }
    }
  }
  return best;
}

// the way an aircraft takes along the network from a point on one edge to a point on another, as a list of places
// (with .len, its metres): the cheapest, not simply the shortest. A metre on a taxiway costs 1, on an apron's
// taxilane 1.2, on a way off or onto a runway 1.7, on a stand's lead-in 4, on a runway 4 (1 when the way starts or
// ends on that runway: rolling out, lining up, backtracking), and every turn of over 35 degrees at a node 0.25 m a
// degree more: aircraft keep to the main taxiways and their parallels and turn seldom; they do not cut through an
// exit and along the runway, or over a stand. No U-turn at a node (a turn of more than 110 degrees), and leaving the
// start in the direction `dir` when it is given (+1 towards the edge's b, -1 towards a). A* over (node, the node it
// came from), the straight line as its estimate (every cost is at least the metres). null when there is none
const WEIGHT = [1, 1.2, 1.7, 4, 4];
export function route(G, from, to, dir = 0) {
  const ef = G.edges[from.e], et = G.edges[to.e], X = G.x, Y = G.y;
  if (from.e === to.e && (dir === 0 || Math.sign(to.t - from.t) === dir || to.t === from.t)) { const r = [[from.x, from.y], [to.x, to.y]]; r.len = r.cost = Math.hypot(to.x - from.x, to.y - from.y); return r; }
  const goal = new Map([[et.a, et.len * to.t], [et.b, et.len * (1 - to.t)]]);
  const h = (n) => Math.hypot(X[n] - to.x, Y[n] - to.y);
  // (a runway at its ordinary price where the way starts or ends on it)
  const rwOk = ef.k === 2 || et.k === 2, w = (id) => (G.cls && !(rwOk && G.cls[id] === 3) ? WEIGHT[G.cls[id]] ?? 1 : 1);
  // (a state is a node and the node it was reached from; `back` its predecessor's own predecessor, for the way back)
  const dist = new Map(), back = new Map(), heap = [];
  const up = (i) => { while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const down = (i) => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } };
  const push = (n, p, pp, g) => {
    const k = n + "," + p;
    if (dist.has(k) && dist.get(k) <= g) return;
    dist.set(k, g); back.set(k, pp);
    heap.push([g + h(n), g, n, p]); up(heap.length - 1);
  };
  if (dir >= 0) push(ef.b, -2, null, ef.len * (1 - from.t) * w(from.e));
  if (dir <= 0) push(ef.a, -3, null, ef.len * from.t * w(from.e));
  let found = null, foundG = Infinity, n0 = 0;
  while (heap.length && n0++ < 200000) {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; down(0); }
    const [f, g, n, p] = top;
    if (g > dist.get(n + "," + p)) continue;
    if (f > foundG) break;
    if (goal.has(n)) {
      // (reaching the goal edge from this end, without turning back on the edge it came in on)
      const gg = g + goal.get(n) * w(to.e), other = n === et.a ? et.b : et.a;
      if (p !== other && gg < foundG) { foundG = gg; found = [n, p]; }
    }
    const pdx = p >= 0 ? X[n] - X[p] : p === -2 ? ef.ux : -ef.ux, pdy = p >= 0 ? Y[n] - Y[p] : p === -2 ? ef.uy : -ef.uy, pl = Math.hypot(pdx, pdy) || 1;
    for (const [m, id] of G.adj[n]) {
      if (m === p) continue;
      const e = G.edges[id], dx = X[m] - X[n], dy = Y[m] - Y[n], l = Math.hypot(dx, dy) || 1, c = (pdx * dx + pdy * dy) / (pl * l);
      if (c < Math.cos(110 * R)) continue;
      const turn = Math.acos(clamp(c, -1, 1)) / R;
      push(m, n, p, g + e.len * w(id) + (turn > 35 ? 0.25 * turn : 0));
    }
  }
  if (!found) return null;
  const nodes = [];
  let [n, p] = found;
  for (;;) {
    nodes.push(n);
    if (p < 0) break;
    const pp = back.get(n + "," + p);
    n = p; p = pp;
    if (nodes.length > 20000) return null;
  }
  nodes.reverse();
  const r = [[from.x, from.y], ...nodes.map((m) => [X[m], Y[m]]), [to.x, to.y]];
  r.len = 0;
  for (let i = 1; i < r.length; i++) r.len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
  r.cost = foundG; r.nodes = nodes;
  return r;
}

// the ways on from node n, come from node p: [the node, the edge, the turn in degrees], without turning back
function waysOn(G, n, p) {
  const dx = G.x[n] - G.x[p], dy = G.y[n] - G.y[p], l = Math.hypot(dx, dy) || 1, out = [];
  for (const [m, id] of G.adj[n]) {
    if (m === p) continue;
    const mx = G.x[m] - G.x[n], my = G.y[m] - G.y[n], ml = Math.hypot(mx, my) || 1;
    out.push([m, id, Math.acos(clamp((dx * mx + dy * my) / (l * ml), -1, 1)) / R]);
  }
  return out;
}
// a way the aircraft may take at a node, for the guess beyond the last reading: on within 70 degrees, never onto a
// stand's lead-in; from a taxiway not onto a way to a runway nor onto a runway (an aircraft taxiing along a parallel
// taxiway passes its exits; one turning off shows it in the next reading); on a runway only on along it (after
// landing it leaves by the exit a reading shows, not by a guess)
const mayTake = (G, id, turn, fromCls) => turn < 70 && G.cls[id] !== 4 && (fromCls === 3 ? G.cls[id] === 3 : fromCls === 2 || G.cls[id] < 2);
// (how far a place is from the nearest runway, up to 300 m)
function rwDist(G, px, py) {
  let bd = 300;
  for (let i = Math.floor((px - 300) / G.C); i <= Math.floor((px + 300) / G.C); i++) for (let k = Math.floor((py - 300) / G.C); k <= Math.floor((py + 300) / G.C); k++)
    for (const id of G.grid.get(i + ":" + k) || []) if (G.edges[id].k === 2) bd = Math.min(bd, distTo(G.edges[id], G.x, G.y, px, py));
  return bd;
}

// how much a way from node n through node m turns over its first 40 m (going on the least turning way), against the
// direction (dx, dy) it comes in, in degrees
function bend(G, n, m, dx, dy) {
  let p = n, c = m, d = Math.hypot(G.x[m] - G.x[n], G.y[m] - G.y[n]);
  for (let g = 0; d < 40 && g < 30; g++) {
    let nx = null;
    for (const w of waysOn(G, c, p)) if (w[2] < 70 && G.cls[w[1]] !== 4 && (!nx || w[2] < nx[2])) nx = w;
    if (!nx) break;
    d += Math.hypot(G.x[nx[0]] - G.x[c], G.y[nx[0]] - G.y[c]); p = c; c = nx[0];
  }
  const cx = G.x[c] - G.x[n], cy = G.y[c] - G.y[n];
  return Math.acos(clamp((dx * cx + dy * cy) / ((Math.hypot(dx, dy) || 1) * (Math.hypot(cx, cy) || 1)), -1, 1)) / R;
}
// on from a point along the network in direction (ux, uy) for len metres: at every node on the same taxiway (its
// name, where the file has names) if it goes on within 40 degrees, else the way that turns least over its first 40 m
// among those it may take (see mayTake). On a runway on along it (after landing it leaves by the exit the readings show). pts.forks:
// how far on each node where more than one way may be taken lies; pts.stops: where it would stop unless a reading
// says otherwise (a holding point before a runway, the runway itself when it comes from a taxiway, a dead end)
function onward(G, at, ux, uy, len, v = 0, acc = 0, leave = false) {
  // (a fork is a way it may take there that turns, over its first 40 m, no more than it can at its speed: fast and
  // not slowing down it keeps to its taxiway; the bends at a junction start almost straight on, so not the first
  // metres count)
  const lim = v < 6 || acc < -0.2 ? 100 : v < 9 ? 50 : 30;
  const e = G.edges[at.e], fwd = e.ux * ux + e.uy * uy >= 0, pts = [];
  const forks = (pts.forks = []), stops = (pts.stops = []);
  pts.forkWays = [];
  let n = fwd ? e.b : e.a, p = fwd ? e.a : e.b, left = len - Math.hypot(G.x[n] - at.x, G.y[n] - at.y), cur = at.e;
  pts.push([G.x[n], G.y[n]]);
  const onTaxi = G.cls[at.e] !== 3;
  while (left > 0 && pts.length < 200) {
    const here = len - left;
    // (a holding point on the way towards a runway, not one passed leaving it)
    if (onTaxi && ((G.rwHolds.has(n) && rwDist(G, G.x[n], G.y[n]) < rwDist(G, G.x[p], G.y[p])) || (G.rwNode[n] && G.cls[cur] !== 3))) { stops.push(here); break; }
    const ways = waysOn(G, n, p), cc = G.cls[cur], ref = G.edges[cur].ref;
    const ok = ways.filter(([, id, t]) => mayTake(G, id, t, cc)), dx = G.x[n] - G.x[p], dy = G.y[n] - G.y[p];
    for (const w of ok) w[3] = bend(G, n, w[0], dx, dy);
    let best = ok.find(([, id, t]) => ref && G.edges[id].ref === ref && t < 40);
    if (!best) for (const w of ok) if (!best || w[3] < best[3]) best = w;
    // (pts.forkWays: at each fork the other ways it may take, for a reading just past it)
    const alt = ok.filter((w) => w !== best && w[3] <= lim);
    // (rolling along a runway: an exit it can still take at its speed is a fork too; it slows for it until a reading
    // shows it went on or turned off there)
    if (cc === 3) for (const w of ways) if (G.cls[w[1]] === 2 && w[2] < 70 && (w[3] = bend(G, n, w[0], dx, dy)) <= Math.max(lim, 50)) alt.push(w);
    // (leave: after landing with readings far apart, off at the first exit within 45 degrees of ahead, the one
    // usually taken at roll-out speed, as a guess; the readings correct it)
    if (leave && cc === 3) { const off = alt.find((w) => G.cls[w[1]] === 2 && w[3] <= 45); if (off) { best = off; alt.length = 0; } }
    if (alt.length) { forks.push(here); pts.forkWays.push({ s: here, ids: alt.map((w) => w[1]) }); }
    if (!best) { stops.push(here); break; }
    left -= Math.hypot(G.x[best[0]] - G.x[n], G.y[best[0]] - G.y[n]);
    p = n; n = best[0]; cur = best[1];
    pts.push([G.x[n], G.y[n]]);
  }
  return pts;
}

// a path as places with their running length
function makePath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1] };
}
function at(P, s) {
  s = clamp(s, 0, P.len);
  let i = 1;
  while (i < P.cum.length - 1 && P.cum[i] < s) i++;
  const a = P.pts[i - 1], b = P.pts[i], d = P.cum[i] - P.cum[i - 1] || 1, f = (s - P.cum[i - 1]) / d;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
// the nearest point of a path to (x, y) between running lengths s0 and s1
function project(P, x, y, s0, s1) {
  let best = { s: s0, d: Infinity };
  for (let i = 1; i < P.pts.length; i++) {
    if (P.cum[i] < s0 || P.cum[i - 1] > s1) continue;
    const a = P.pts[i - 1], b = P.pts[i], L = P.cum[i] - P.cum[i - 1] || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const t = clamp((x - a[0]) * ux + (y - a[1]) * uy, Math.max(0, s0 - P.cum[i - 1]), Math.min(L, s1 - P.cum[i - 1]));
    const d = Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t);
    if (d < best.d) best = { s: P.cum[i - 1] + t, d };
  }
  return best;
}
const bearingXY = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) / R + 360) % 360;

export function createGround(load) {
  const graphs = new Map();
  function graphOf(icao) {
    if (!icao) return null;
    const g = graphs.get(icao);
    if (g !== undefined) return g === "loading" ? null : g;
    graphs.set(icao, "loading");
    Promise.resolve(load(icao)).then((j) => graphs.set(icao, j?.n ? buildGraph(j) : null)).catch(() => graphs.set(icao, null));
    return null;
  }
  const xy = (G, lat, lon) => [(lon - G.lon) * G.kx, (lat - G.lat) * 111320];
  const ll = (G, q) => ({ lat: G.lat + q[1] / 111320, lon: G.lon + q[0] / G.kx });
  // the runway logic has it: the take-off roll, a landing still fast on the runway
  // (the runway logic has it: a take-off roll or a roll-out it follows, or simply faster than any aircraft taxis (over
  // 22 m/s, about 43 kt): a roll on a runway, whatever the runway logic made of it, never held to taxi speed)
  // (once the network took it off its landing roll, a late reading still from the roll-out does not hand it back:
  // `landed` until a reading at taxi speed)
  const runwayHas = (p, b) => (b.gs > 22 && !p.gr?.landed) || (p.rw?.target && p.rw.K > 0.3 && (p.rw.mode === "to" || p.rw.mode === "out" || p.rw.mode === "climb") && (b.gs > 13 || p.rw.mode === "climb"));

  // a ground reading: where it is heading for along the network
  // standing on a runway: lined up along it, the way the aircraft reports it faces (its own track as sent: the
  // course from where it went since the last reading may still be the taxiway it came along, turned round onto the
  // runway since), else the way it went
  const lineUp = (st, G, ei, b) => {
    const e = G.edges[ei];
    if (e.k !== 2 || b.gs >= 1.5) { st.lineHd = null; return; }
    const h = (Math.atan2(e.ux, e.uy) / R + 360) % 360, f = b.rtrk ?? b.trk;
    st.lineHd = Math.abs(wrap(f - h)) < 90 ? h : (h + 180) % 360;
  };
  // the places on the network a reading may stand for (within tol metres, the nearest point of each edge), best
  // first: by how far off it is, how far off its track the edge runs when it moves, and what the edge is (a stand's
  // lead-in or a runway only when the reading is clearly on it)
  function candidates(G, px, py, tol, trk, slow) {
    const C = G.C, seen = new Set(), out = [];
    for (let i = Math.floor((px - tol) / C); i <= Math.floor((px + tol) / C); i++) for (let k = Math.floor((py - tol) / C); k <= Math.floor((py + tol) / C); k++) {
      for (const id of G.grid.get(i + ":" + k) || []) {
        if (seen.has(id)) continue;
        seen.add(id);
        const e = G.edges[id], ax = G.x[e.a], ay = G.y[e.a];
        const t = clamp(((px - ax) * e.ux + (py - ay) * e.uy) / e.len, 0, 1), qx = ax + e.ux * e.len * t, qy = ay + e.uy * e.len * t, d = Math.hypot(px - qx, py - qy);
        if (d > tol) continue;
        const along = trk == null ? 1 : 1 - Math.abs(Math.sin(R * (trk - Math.atan2(e.ux, e.uy) / R)));
        const c = G.cls[id], score = d + 25 * (1 - along) + (c === 4 ? (slow ? 4 : 20) : c === 3 ? 8 : c === 2 ? 4 : c === 1 ? 2 : 0);
        out.push({ e: id, t, x: qx, y: qy, d, score });
      }
    }
    return out.sort((u, v) => u.score - v.score);
  }
  // (a reading just past a fork, about as near another way from that fork as the one taken: the fork itself is as far
  // as it says, the next reading tells which way. nodes: the way's nodes from the start; returns how far along the
  // way that fork lies, or null)
  function forkBefore(G, pts, nodes, rx, ry, d) {
    if (!nodes || nodes.length < 2) return null;
    const P = makePath(pts), end = pts[pts.length - 1];
    for (let i = nodes.length - 1; i >= 1; i--) {
      const n = nodes[i], pv = nodes[i - 1], nx = nodes[i + 1];
      if (Math.hypot(G.x[n] - end[0], G.y[n] - end[1]) > 30) break;
      const ways = waysOn(G, n, pv).filter(([, id, t]) => t < 70 && G.cls[id] !== 4 && G.cls[id] !== 3);
      if (ways.length < 2) continue;
      if (ways.some(([m, id]) => m !== nx && distTo(G.edges[id], G.x, G.y, rx, ry) < d + 12)) return project(P, G.x[n], G.y[n], 0, P.len).s;
    }
    return null;
  }
  // the way planned, on from its end for 300 m more (see onward)
  function extend(st, G) {
    const P = st.path, n = P.pts.length, a = P.pts[n - 2], z = P.pts[n - 1], dx = z[0] - a[0], dy = z[1] - a[1], l = Math.hypot(dx, dy);
    if (!(l > 0.1)) return;
    const end = snap(G, z[0], z[1], 3, (Math.atan2(dx, dy) / R + 360) % 360);
    if (!end) return;
    const on = onward(G, end, dx / l, dy / l, 300, st.gs, st.acc), L = P.len;
    if (on.length && Math.hypot(on[0][0] - z[0], on[0][1] - z[1]) < 0.01) on.shift();
    if (!on.length) { P.done = true; return; }
    const path = makePath(P.pts.concat(on));
    path.done = on.stops.length > 0;
    st.path = path;
    st.forks = (st.forks || []).concat(on.forks.map((f) => L + f));
    st.stops = (st.stops || []).concat(on.stops.map((f) => L + f));
    st.forkWays = (st.forkWays || []).concat(on.forkWays.map((f) => ({ s: L + f.s, ids: f.ids })));
  }
  function reading(p, b, nowMs) {
    const g = p.gr, was = p.base;
    // (how far apart its readings on the ground come: many receivers hear an aircraft in the air but not on the ground)
    p.grEvery = b.air || !was || was.air ? 99 : b.t0 - was.t0;
    if (b.air) { if (g) { g.active = false; g.landed = false; g.reverse = false; } return; }
    const G = graphOf(p.near?.icao);
    if (!G) return;
    if (g?.landed && b.gs < 15) g.landed = false;
    if (runwayHas(p, b)) { if (g?.active) handOff(p, nowMs, "runway"); return; }
    const [rx, ry] = xy(G, b.lat, b.lon), moving = b.gs > 2;
    const st = p.gr || (p.gr = { active: false, off: 0, lost: 0 });
    // pushed back: from standing, slowly and against the way the aircraft reports it faces (its heading as sent,
    // b.rtrk: on the ground the relay sends the heading; a tug moves it tail first). Once pushed, until it stands (a
    // push ends with a stop, the tug let go) or moves at taxi speed: while the tug turns it, its nose swings round and
    // the readings move sideways to it
    let push = false;
    if (st.active && st.G === G && b.rtrk != null && was && !was.air && b.gs < 4) {
      const [px, py] = xy(G, was.rlat ?? was.lat, was.rlon ?? was.lon), m = Math.hypot(rx - px, ry - py), a = Math.abs(wrap(Math.atan2(rx - px, ry - py) / R - b.rtrk));
      if (b.gs > 0.3 && m > 3 && a > 120 && (st.reverse || (was.gs < 0.6 && st.v < 0.6))) push = true;
      else if (st.reverse && b.gs > 0.3) push = true;
    }
    if (st.reverse && !push && b.gs > 0.3) st.reverse = false;
    const cands = candidates(G, rx, ry, 60, moving && !push ? b.trk : null, b.gs < 1.5);
    const hit = cands[0];
    if (!hit) {
      // (far off the network: once may be the scatter, twice running is believed (a tow to a hangar, a taxiway OSM
      // lacks): the aircraft is then moved freely, blended from where it is drawn)
      if (++st.off >= 2 && st.active) handOff(p, nowMs, "off");
      return;
    }
    st.off = 0;
    st.acc = b.acc || 0;
    // (standing, and the reading close by: it stays where it is, no shuffling about; a pushback starting excepted)
    if (!push && st.active && st.v < 0.3 && b.gs < 1.5 && Math.hypot(rx - st.x, ry - st.y) < 30) { st.t0 = b.t0; st.gs = 0; return; }
    // a stand next to a slow reading (not while it is pushed back off it)
    let stand = null;
    if (b.gs < 1.5 && !push && !st.reverse) {
      let bd = 45;
      for (const [n, hd] of G.stands) { const d = Math.hypot(G.x[n] - rx, G.y[n] - ry); if (d < bd) { bd = d; stand = { n, hd }; } }
      // (a stop on the way it is taking, clearly nearer that way than the stand: a hold on the taxiway, not parking)
      if (stand && st.active && st.G === G && st.path && st.stand?.n !== stand.n) {
        const q0 = project(st.path, rx, ry, Math.max(0, st.s - 150), st.path.len);
        if (q0.d < 20 && bd > q0.d + 10) stand = null;
      }
    }
    // on the way already planned (from 40 m back to its end): the reading only says how far along it is; behind
    // where it is drawn it waits for it (scatter along the way is no reason to turn round)
    if (st.active && st.G === G && st.path && !(stand && st.stand?.n !== stand.n) && push === !!st.reverse) {
      // (a reading some seconds old lies behind where the aircraft is drawn by as much: the window back reaches it)
      const late = Math.max(0, (p.free?.T ?? b.t0) - b.t0);
      const q = project(st.path, hit.x, hit.y, Math.max(0, st.s - (b.gs < 1.5 ? 150 : 40 + b.gs * Math.min(late, 10))), st.path.len);
      const fork = (st.forks || []).find((f) => f > st.sTo + 1) ?? Infinity;
      // (unless it lies nearer another way from a fork it passed lately: a rapid exit parts from the runway at a small
      // angle, its first readings are still close to the runway's line)
      const other = (st.forkWays || []).some((f) => f.s > st.s - 80 && f.s < q.s - 5 && f.ids.some((id) => distTo(G.edges[id], G.x, G.y, rx, ry) < q.d - 3));
      if (q.d < 25 && (q.s <= fork + 5 || q.d <= hit.d + 10) && !other) {
        // (standing (under 1 kt), not at a stand nor on a runway: it brakes to a stop where it is, within a few
        // seconds, instead of rolling on to where the reading lies; it catches up once the readings move again)
        const halt = b.gs < 0.5 && !stand && G.edges[hit.e].k !== 2;
        // (just past a fork and about as near the other way there: as far as that fork, the next reading tells)
        // (its place as read, even behind where it is drawn: the way on from there at its speed is where it heads, and
        // drawn ahead it only slows down a little; taken as where it is drawn, a late reading pushed it ever further ahead)
        let sTo = q.s;
        if (fork < Infinity && q.s > fork && q.s - fork < 30) {
          const alt = (st.forkWays || []).find((f) => Math.abs(f.s - fork) < 1);
          if (alt && alt.ids.some((id) => distTo(G.edges[id], G.x, G.y, rx, ry) < q.d + 12)) sTo = fork;
        }
        Object.assign(st, { sTo: halt ? st.s + (st.v * st.v) / 4 : sTo, t0: b.t0, gs: b.gs, stop: b.gs < (st.reverse ? 0.3 : 1.5), exit: false });
        // (and enough of it left beyond the reading for the time until the next: else on from its end)
        if (!st.path.done && b.gs > 1.5 && !st.reverse && st.path.len - sTo < Math.max(80, 20 * b.gs)) extend(st, G);
        lineUp(st, G, hit.e, b);
        return;
      }
    }
    // (a stop read close by but off the way planned, or behind it: it stops where it is, it does not turn round)
    if (st.active && st.G === G && b.gs < 1.5 && !push && !stand && Math.hypot(hit.x - st.x, hit.y - st.y) < 80) {
      Object.assign(st, { sTo: st.s, t0: b.t0, gs: 0, stop: true, exit: false });
      lineUp(st, G, hit.e, b);
      return;
    }
    // where it starts from: where it is drawn (on the network), else the reading itself (a new aircraft)
    let from = null, dir = 0;
    if (st.active && st.G === G && st.path) {
      const q = at(st.path, st.s);
      from = snap(G, q[0], q[1], 20) || null;
      if (from) {
        const e = G.edges[from.e], [ax, ay] = at(st.path, st.s + 2), [bx, by] = at(st.path, st.s - 2), mx = ax - bx, my = ay - by;
        if (st.v > 0.5 && Math.hypot(mx, my) > 0.1) dir = mx * e.ux + my * e.uy >= 0 ? 1 : -1;
        // (from pushed back to rolling forward, or the other way round: either way along the edge)
        if (push !== !!st.reverse) dir = 0;
      }
    }
    // (taken over: it starts where the reading is (or at its stand), moved there from where it is drawn over three
    // seconds; no way to find between two places that may both be off)
    if (!from) from = stand ? snap(G, G.x[stand.n], G.y[stand.n], 2) || hit : hit;
    // where it goes: that stand, or the place on the network the reading stands for. Each likely place (scored as in
    // candidates) is weighed with the way there from where it is drawn: that way's cost (see route) beyond the
    // straight line counts half. So a reading by a junction is put on the way the aircraft can come along, not on
    // the exit beside it
    const straightTo = (q) => Math.hypot(q.x - from.x, q.y - from.y);
    let to = stand ? snap(G, G.x[stand.n], G.y[stand.n], 2) || hit : hit, pts = null;
    if (!stand && st.active && st.G === G) {
      let best = Infinity;
      for (const c of cands.slice(0, 6)) {
        if (c.score > hit.score + 25) break;
        const r = route(G, from, c, dir);
        if (!r || r.len > 2.5 * straightTo(c) + 100) continue;
        const total = c.score + 0.5 * Math.max(0, r.cost - straightTo(c));
        if (total < best) { best = total; to = c; pts = r; }
      }
    }
    if (!pts) pts = route(G, from, to, dir);
    // (a way much longer than the straight line is no way it took: close by and slow, the reading is scatter and is
    // left out; else the network cannot explain it, and the reading is followed freely)
    const straight = straightTo(to), tooLong = (q) => !q || q.len > 2.5 * straight + 100;
    // (it went on past a junction the other way than the reading shows: the way from that junction instead, and it
    // moves across onto it over three seconds, keeping the distance it has come; no turning round)
    let skip = 0;
    if (tooLong(pts) && dir !== 0) {
      const back = route(G, from, to, -dir);
      const j = back && back.length > 2 ? Math.hypot(back[1][0] - from.x, back[1][1] - from.y) : Infinity;
      if (!tooLong(back) && j <= 40 && from.e !== to.e) { pts = back.slice(1); pts.len = back.len - j; pts.nodes = back.nodes; skip = j; }
    }
    if (tooLong(pts)) pts = route(G, from, to, 0);
    if (tooLong(pts)) pts = null;
    // (no way along the network explains it: the way it has is kept (a stop braked for where it is); the second such
    // reading in a row, over 30 m off, moves it onto the network at the reading's place, blended over five seconds; it
    // never leaves the network for this)
    let anchor = false;
    if (!pts && st.active) {
      if (++st.lost < 2 || straight <= 30) {
        if (b.gs < 1.5) Object.assign(st, { t0: b.t0, gs: 0, stop: true, sTo: Math.min(Math.max(st.sTo, st.s), st.s + (st.v * st.v) / 4) });
        return;
      }
      (p.grWhy ??= {}).anchor = (p.grWhy.anchor || 0) + 1;
      pts = [[to.x, to.y], [to.x, to.y]]; anchor = true;
    }
    // (a reading after a long gap, far along the network from where it is drawn (over 400 m, or 40 s at its speed):
    // no drive of a minute or more behind it to get there; it moves onto the network at the reading's place, blended
    // over five seconds)
    if (pts && st.active && !stand && pts.len > Math.max(400, 40 * b.gs)) {
      (p.grWhy ??= {}).gap = (p.grWhy.gap || 0) + 1;
      pts = [[to.x, to.y], [to.x, to.y]]; anchor = true;
    }
    if (!pts) return;
    st.lost = 0;
    // (just past a fork and about as near the other way there: the aircraft goes as far as the fork until the next
    // reading shows which way)
    const sFork = !stand && !anchor && skip === 0 ? forkBefore(G, pts, pts.nodes, rx, ry, to.d) : null;
    // (and on beyond it the way it moves, for where it looks and where it rolls before the next reading; pushed back
    // the way its tail points, a little)
    const mv = push ? b.rtrk + 180 : b.trk, ux = Math.sin(mv * R), uy = Math.cos(mv * R), sTo = makePath(pts).len;
    let forks = [], stops = [], forkWays = [];
    if (!stand) {
      const on = onward(G, to, ux, uy, push ? 25 : moving ? 300 : 60, b.gs, b.acc);
      forks = on.forks.map((f) => sTo + f); stops = on.stops.map((f) => sTo + f); forkWays = on.forkWays.map((f) => ({ s: sTo + f.s, ids: f.ids }));
      pts = pts.concat(on);
    }
    if (sFork != null) forks.unshift(sFork);
    const path = makePath(pts);
    // (a way that ends where it stops: at its stand, a holding point, a dead end; nothing to plan beyond it)
    path.done = !!stand || stops.length > 0;
    // (standing on a runway: lined up, facing along it the way the reading faces)
    if (!stand) lineUp(st, G, to.e, b); else st.lineHd = null;
    const wasActive = st.active;
    // (standing mid-taxi: brakes to a stop where it is, as above; at a stand or on a runway it rolls there)
    const halt = wasActive && b.gs < 0.5 && !stand && G.edges[to.e].k !== 2 && skip === 0 && !anchor;
    const drawnAt = st.active ? [st.x + (st.oAt != null ? st.ox : 0), st.y + (st.oAt != null ? st.oy : 0)] : null;
    Object.assign(st, { active: true, G, path, s: 0, sTo: halt ? Math.min(sTo, (st.v * st.v) / 4) : sFork != null ? Math.min(sTo, sFork) : sTo, forks, stops, forkWays,
      t0: b.t0, gs: b.gs, stop: b.gs < (push ? 0.3 : 1.5), stand, standHd: stand && stand.hd >= 0 ? stand.hd : null, exit: false, reverse: push });
    if (skip > 0 && drawnAt) {
      st.s = Math.min(path.len, skip); st.sTo = Math.max(st.sTo, st.s);
      const q = at(path, st.s); st.ox = drawnAt[0] - q[0]; st.oy = drawnAt[1] - q[1]; st.oAt = nowMs; st.oDur = 3000; st.x = q[0]; st.y = q[1];
    }
    if (anchor && drawnAt) {
      const q = at(path, 0); st.ox = drawnAt[0] - q[0]; st.oy = drawnAt[1] - q[1]; st.oAt = nowMs; st.oDur = 5000; st.x = q[0]; st.y = q[1];
    }
    if (!wasActive) {
      // (at about the reading's speed: taken over from a landing still drawn fast, not at that speed on the taxiway)
      st.v = Math.min(p.free?.v ?? 0, b.gs + 4); st.hdg = p.hdg; const q = at(path, 0); st.x = q[0]; st.y = q[1];
      // (from where it is drawn onto the network over three seconds, not at once)
      if (p.pose) { const [px, py] = xy(G, p.pose.lat, p.pose.lon); st.ox = px - q[0]; st.oy = py - q[1]; st.oAt = nowMs; st.oDur = 3000; }
      if (p.rw?.target) { p.rw.target = 0; p.rw.K = 0; p.rw = null; p.fol = null; }
    }
  }
  // the runway logic or a free reading takes over: from where it is drawn, blended (see site/aircraft.mjs)
  function handOff(p, nowMs, why = "") {
    (p.grWhy ??= {})[why] = (p.grWhy[why] || 0) + 1;
    const st = p.gr;
    if (!st?.active) return;
    st.active = false; p.fol = null;
    if (p.pose) {
      const v = st.v || 0, h = st.hdg ?? p.hdg;
      p.old = { lat: p.pose.lat, lon: p.pose.lon, h: 0, hdg: h, ve: v * Math.sin(h * R), vn: v * Math.cos(h * R), vz: 0, om: 0, T: p.free?.T ?? 0 };
      p.err = { at: nowMs, hDur: 3, pDur: 4 };
    }
  }
  // every frame: the place along the planned way
  function step(p, P, b, T, nowMs, dt) {
    let st = p.gr;
    if (!st?.active) {
      // (rolled out after landing, slow now: the network takes over from where the runway logic left it, on along the
      // runway until a reading shows it turning off; only with readings over 6 s apart off at the next exit ahead)
      if (!b.air && p.rw?.mode === "out" && p.pose && (p.fol?.v ?? 99) < 12) {
        const G = graphOf(p.near?.icao);
        if (G) {
          const [px, py] = xy(G, p.pose.lat, p.pose.lon), from = snap(G, px, py, 30, p.hdg);
          if (from) {
            const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R), on = onward(G, from, ux, uy, 900, 0, 0, (p.grEvery ?? 99) > 6), pts = [[from.x, from.y], ...on];
            const v = p.fol?.v ?? 10, path = makePath(pts);
            p.gr = { active: true, G, path, s: 0, sTo: 0, forks: on.forks, stops: on.stops, forkWays: on.forkWays, t0: T, gs: Math.min(v, 8), stop: false, stand: null, standHd: null, reverse: false, v, hdg: p.hdg, x: from.x, y: from.y, off: 0, lost: 0, exit: true, landed: true };
            p.rw = null; p.fol = null;
          }
        }
      }
      if (!p.gr?.active) return P;
      st = p.gr;
    }
    // (the runway logic takes it: this frame still where the network has it, the runway's follower starting from
    // the blend next frame)
    if (b.air || runwayHas(p, b)) {
      handOff(p, nowMs, "runway-step"); p.fol = null;
      const pos = ll(st.G, [st.x, st.y]);
      return { lat: pos.lat, lon: pos.lon, h: P.h, hdg: st.hdg ?? P.hdg, v: st.v };
    }
    const G = st.G, path = st.path, L = p.spec?.L || 38;
    // where the reading says it is now: its place on the way, and on at its speed (easing off over a minute: ground
    // readings are seldom, and on the network it cannot wander off; a stop is held where it was read). Slowing down
    // in the readings: no further than it takes to stop at that rate
    const age = Math.max(0, T - st.t0);
    let ahead = st.stop ? 0 : st.gs * 30 * (1 - Math.exp(-age / 30));
    if (st.acc < -0.15 && !st.stop) ahead = Math.min(ahead, (st.gs * st.gs) / (2 * -st.acc));
    // (not past the next fork beyond the last reading before a reading shows which way: run past it, the other way
    // would mean going back across; nor past a holding point before a runway, onto a runway from a taxiway or into a
    // dead end: it stops there unless a reading shows it going on)
    const fork = (st.forks || []).find((f) => f > st.sTo + 1) ?? Infinity, stopAt = (st.stops || []).find((f) => f > st.sTo + 1) ?? Infinity;
    const sT = Math.min(clamp(st.sTo + ahead, 0, path.len), Math.max(st.sTo, fork), Math.max(st.sTo, stopAt));
    const err = sT - st.s;
    if (globalThis.__grDebug) st.dbg = { sT, fork, stopAt };
    // (catching up with the reading at up to 6 m/s more than its speed, 15 m/s at most)
    let vDes = st.stop ? Math.min(12, Math.sqrt(2 * 2 * Math.max(0, err))) : clamp(st.gs + 0.2 * err, 0, Math.min(Math.max(15, 1.3 * st.gs), st.gs + 6));
    // (after landing, slowing to taxiing speed)
    if (st.exit) vDes = Math.min(vDes, 10);
    // (nor beyond the end of the way it has: braking for it, not stopping dead)
    if (!st.stop) for (const f of [fork, stopAt, path.len]) if (f < Infinity) vDes = Math.min(vDes, Math.sqrt(2 * 1.2 * Math.max(0, Math.max(st.sTo, f) - st.s)));
    if (err < 0.5 && st.stop) vDes = 0;
    // (slower in the turns ahead: at most 1.5 m/s2 sideways)
    const look = Math.max(20, st.v * 4), h0 = bearingXY(at(path, st.s), at(path, st.s + 8)), h1 = bearingXY(at(path, st.s + look), at(path, st.s + look + 8));
    const turn = Math.abs(wrap(h1 - h0)) * R;
    if (turn > 0.05) vDes = Math.min(vDes, Math.sqrt(1.5 * (look / turn)));
    const acc = clamp((vDes - st.v) / 0.8, st.stop ? -2.2 : -1.5, 1.0);
    st.v = Math.max(0, st.v + acc * dt);
    st.s = Math.min(path.len, st.s + st.v * dt);
    if (st.s >= path.len - 0.01) st.v = 0;
    const q = at(path, st.s);
    st.x = q[0]; st.y = q[1];
    // (the offset from where it was drawn when the network took it, fading out)
    let qx = q[0], qy = q[1];
    if (st.oAt != null) {
      const f = clamp((nowMs - st.oAt) / (st.oDur || 3000), 0, 1), k = 1 - f * f * (3 - 2 * f);
      qx += st.ox * k; qy += st.oy * k;
      if (f >= 1) st.oAt = null;
    }
    // its heading: towards the way a little ahead (the nose wheel on the line); standing it keeps it, on a stand it
    // turns to the stand's; pushed back the other way round
    let hd = st.hdg ?? P.hdg;
    if (st.v > 0.3) {
      const t = bearingXY(q, at(path, st.s + Math.max(4, 0.4 * L)));
      const want = st.reverse ? t + 180 : t;
      // (turning at most 25 degrees a second: a new way planned in another direction is no flick of the nose)
      hd += clamp(wrap(want - hd) * Math.min(1, dt * 3), -25 * dt, 25 * dt);
    } else if (st.standHd != null && st.s > path.len - 15) hd += clamp(wrap(st.standHd - hd), -10 * dt, 10 * dt);
    else if (st.lineHd != null) hd += clamp(wrap(st.lineHd - hd), -10 * dt, 10 * dt);
    st.hdg = (hd + 360) % 360;
    const pos = ll(G, [qx, qy]);
    p.free = { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v, T, ve: st.v * Math.sin(st.hdg * R), vn: st.v * Math.cos(st.hdg * R), vz: 0, om: 0 };
    p.old = null;
    return { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v };
  }
  // a place on the ground put onto the airport's network (within tol metres), for the route drawn on the map; null
  // without one
  function snapLL(icao, lat, lon, tol = 40) {
    const G = graphOf(icao);
    if (!G) return null;
    const [x, y] = xy(G, lat, lon), q = snap(G, x, y, tol);
    return q ? ll(G, [q.x, q.y]) : null;
  }
  return { reading, step, graphOf, snapLL, _graphs: graphs };
}
