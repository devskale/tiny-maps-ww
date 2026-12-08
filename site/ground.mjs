// Aircraft on the ground at an airport, moved along its taxiway network (site/data/taxiways/<ICAO>.json, from
// OpenStreetMap, ODbL, built by scripts/fetch_taxiways.py) instead of in a straight line between readings.
// ADS-B ground positions are off by metres to tens of metres and come every few seconds to every minute, so the
// aircraft is drawn a little behind real time (see createGround), along the way between two readings already known:
// - each reading is put on the network where the way to it from the last one costs least (see route: main taxiways
//   before exits, runways and stands' lead-ins, few turns, no U-turn), so a reading beside a junction is not put on
//   the exit next to it; between two readings the aircraft runs smoothly at their speeds, never back; without the
//   next one yet it brakes and holds at the last, as one holding short; standing it is wound forward unseen
// - a slow reading near a stand: it rolls onto the stand and turns to the stand's heading; pushed back (moving
//   slowly against the heading it reports) it moves tail first
// - lining up: standing on a runway it turns onto the centreline the way it faces, and the delay is worked off; the
//   take-off roll and the landing's roll-out belong to the runway logic in site/aircraft.mjs; after landing the
//   network takes over from where that drew it, forward only
// Hand-overs in both directions start from where the aircraft is drawn: no jump.
// Places here are metres east (x) and north (y) of the airport's reference point.

const R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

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
// exit and along the runway, or over a stand. No U-turn at a node (a turn of more than 135 degrees: a sharp turn onto a stand is one), and leaving the
// start in the direction `dir` when it is given (+1 towards the edge's b, -1 towards a). A* over (node, the node it
// came from), the straight line as its estimate (every cost is at least the metres). null when there is none
const WEIGHT = [1, 1.2, 1.7, 4, 4];
export function route(G, from, to, dir = 0, maxTurn = 135) {
  const cosMax = Math.cos(maxTurn * R);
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
      // (nor turning sharper than allowed onto it: two ways side by side between the same places are no U-turn)
      const gg = g + goal.get(n) * w(to.e), other = n === et.a ? et.b : et.a;
      const ix = p >= 0 ? X[n] - X[p] : p === -2 ? ef.ux : -ef.ux, iy = p >= 0 ? Y[n] - Y[p] : p === -2 ? ef.uy : -ef.uy, ox = to.x - X[n], oy = to.y - Y[n], ol = Math.hypot(ox, oy);
      const sharp = ol > 0.5 && (ix * ox + iy * oy) / ((Math.hypot(ix, iy) || 1) * ol) < cosMax;
      if (p !== other && !sharp && gg < foundG) { foundG = gg; found = [n, p]; }
    }
    const pdx = p >= 0 ? X[n] - X[p] : p === -2 ? ef.ux : -ef.ux, pdy = p >= 0 ? Y[n] - Y[p] : p === -2 ? ef.uy : -ef.uy, pl = Math.hypot(pdx, pdy) || 1;
    for (const [m, id] of G.adj[n]) {
      if (m === p) continue;
      const e = G.edges[id], dx = X[m] - X[n], dy = Y[m] - Y[n], l = Math.hypot(dx, dy) || 1, c = (pdx * dx + pdy * dy) / (pl * l);
      if (c < cosMax) continue;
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
  if (P.pts.length < 2) return P.pts[0];
  s = clamp(s, 0, P.len);
  // (the piece it lies on, by halving: a taxi's way has hundreds of places and this runs many times a frame)
  let lo = 1, hi = P.cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (P.cum[m] < s) lo = m + 1; else hi = m; }
  const i = lo;
  const a = P.pts[i - 1], b = P.pts[i], d = P.cum[i] - P.cum[i - 1] || 1, f = (s - P.cum[i - 1]) / d;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
// a place on a path with its corners rounded: the mean of nine places over w metres back and on, so a junction
// taken at an angle (and the network's small kinks) becomes an arc of a radius about w, as an aircraft's wheels turn
// through it; on a straight way the place itself
function smoothAt(P, s, w, ext = false) {
  let x = 0, y = 0;
  // (ext: before the way's start straight back along its first piece. A way begun where the aircraft is drawn rolling
  // (a hand-over from the runway logic) has nothing behind it, and the mean held to the start drew it up to a quarter
  // of the reach ahead of it: a jump forward at every hand-over. Not from standing: there the way's start is often
  // a short stub, and the place would lie behind it)
  const n = P.pts.length, a = P.pts[0], b0 = P.pts[1] || a, l = Math.hypot(b0[0] - a[0], b0[1] - a[1]);
  for (let k = -4; k <= 4; k++) {
    const u = s + (w * k) / 4;
    const q = ext && u < 0 && n > 1 && l > 0.5 ? [a[0] + ((b0[0] - a[0]) / l) * u, a[1] + ((b0[1] - a[1]) / l) * u] : at(P, u);
    x += q[0]; y += q[1];
  }
  return [x / 9, y / 9];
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
  // the runway logic has it: a take-off roll or a roll-out it follows, or simply faster than any aircraft taxis (over
  // 22 m/s, about 43 kt): a roll on a runway, never held to taxi speed. Once the network has an aircraft only a
  // take-off roll takes it back (see reading): a roll-out reading arriving late, or a fast turn-off onto a rapid
  // exit, never pulls it back onto the runway's line
  const runwayHas = (p, b) => b.gs > 22 || (p.rw?.target && p.rw.K > 0.3 && (p.rw.mode === "to" || p.rw.mode === "out" || p.rw.mode === "climb") && (b.gs > 13 || p.rw.mode === "climb"));

  // the places on the network a reading may stand for (within tol metres, the nearest point of each edge), best
  // first: by how far off it is, how far off its track the edge runs when it moves, and what the edge is (a stand's
  // lead-in or a runway only when the reading is clearly on it)
  function candidates(G, px, py, tol, trk, slow, onRw = false) {
    const C = G.C, seen = new Set(), out = [];
    for (let i = Math.floor((px - tol) / C); i <= Math.floor((px + tol) / C); i++) for (let k = Math.floor((py - tol) / C); k <= Math.floor((py + tol) / C); k++) {
      for (const id of G.grid.get(i + ":" + k) || []) {
        if (seen.has(id)) continue;
        seen.add(id);
        const e = G.edges[id], ax = G.x[e.a], ay = G.y[e.a];
        const t = clamp(((px - ax) * e.ux + (py - ay) * e.uy) / e.len, 0, 1), qx = ax + e.ux * e.len * t, qy = ay + e.uy * e.len * t, d = Math.hypot(px - qx, py - qy);
        if (d > tol) continue;
        const along = trk == null ? 1 : 1 - Math.abs(Math.sin(R * (trk - Math.atan2(e.ux, e.uy) / R)));
        const c = G.cls[id], score = d + 25 * (1 - along) + (c === 4 ? (slow ? 4 : 20) : c === 3 ? (onRw ? 0 : 8) : c === 2 ? (onRw ? 8 : 4) : c === 1 ? 2 : 0);
        out.push({ e: id, t, x: qx, y: qy, d, score });
      }
    }
    return out.sort((u, v) => u.score - v.score);
  }
  // (the way along an edge a path ends in: +1 towards its b, -1 towards a)
  const dirOn = (G, e, pts) => {
    const n = pts.length, a = pts[n - 2], z = pts[n - 1];
    if (!a) return 0;
    const dx = z[0] - a[0], dy = z[1] - a[1];
    return Math.hypot(dx, dy) < 0.05 ? 0 : dx * G.edges[e].ux + dy * G.edges[e].uy >= 0 ? 1 : -1;
  };
  // standing on a runway: lined up along it, facing the way the aircraft reports it faces (its heading as sent)
  const lineOf = (G, e, b) => {
    const E = G.edges[e];
    if (E.k !== 2 || b.gs >= 1.5) return null;
    const h = (Math.atan2(E.ux, E.uy) / R + 360) % 360, f = b.rtrk ?? b.trk;
    return Math.abs(wrap(f - h)) < 90 ? h : (h + 180) % 360;
  };

  // The aircraft on the ground is drawn a little behind real time, at the time `tau`, so that the next reading is
  // already known when it gets there: along the network from one reading to the next, never on a guess. Each reading
  // is a key { t (its time), s (how far along the way it lies), v (its speed), rev (pushed back), line, stand }; the
  // way is the cheapest route from the last key to the reading (see route). Between keys the distance runs smoothly
  // (cubic, its slopes the readings' speeds, never back). The delay is the time its readings come apart plus their
  // age and a margin (3 to 30 s); the drawn time runs a little faster or slower than real time to keep to it, much
  // faster where the readings show it standing (unseen), and stops at the last key: the aircraft brakes and holds
  // there, as one holding short, until the next reading shows the way on.
  function sAt(st, tau) {
    const K = st.keys;
    let i = Math.min(st.ki || 0, K.length - 1);
    while (i > 0 && K[i].t > tau) i--;
    while (i < K.length - 1 && K[i + 1].t <= tau) i++;
    st.ki = i;
    const a = K[i], z = K[i + 1];
    if (!z || tau <= a.t) return a.s;
    const h = z.t - a.t, u = clamp((tau - a.t) / h, 0, 1), D = z.s - a.s;
    if (D <= 0.01) return a.s;
    // (slopes the readings' speeds, limited to keep it monotone)
    const m0 = Math.min(a.v * h, 3 * D), m1 = Math.min(z.v * h, 3 * D), u2 = u * u, u3 = u2 * u;
    return a.s + D * (3 * u2 - 2 * u3) + m0 * (u3 - 2 * u2 + u) + m1 * (u3 - u2);
  }
  function keyAt(st, tau) { sAt(st, tau); return st.keys[st.ki]; }

  // a new aircraft on the network, or one taken over afresh: from this reading (blended from where it is drawn)
  function begin(p, st, G, b, to, nowT, nowMs, stand) {
    const t = Math.min(b.t0, nowT);
    Object.assign(st, { qr: null, qv: null, jx: 0, jy: 0, ext: false, airWait: null, bornAt: st.bornAt ?? nowMs, active: true, G, path: makePath([[to.x, to.y]]), keys: [{ t, s: 0, v: 0, line: lineOf(G, to.e, b), stand }], ki: 0, tau: t, r: 0.6, re: 0,
      end: { pt: to, dir: 0 }, s: 0, v: 0, x: to.x, y: to.y, catchUp: false, roll: false, lost: 0, off: 0, gap: st.gap ?? null, age: st.age ?? null });
    // (from the heading it is drawn with; first seen, from its stand's, the runway's line it stands on or the heading it
    // sends: a new aircraft's heading is 0 until it is drawn, and one first seen lined up turned from north onto it)
    st.hdg = p.pose ? p.hdg : stand?.hd >= 0 ? stand.hd : st.keys[0].line ?? b.rtrk ?? b.trk ?? p.hdg;
    if (p.pose) { const [px, py] = xy(G, p.pose.lat, p.pose.lon); st.ox = px - to.x; st.oy = py - to.y; st.oAt = nowMs; st.oDur = clamp(1000 * Math.hypot(st.ox, st.oy) / 15, 3000, 20000); }
    if (p.rw?.target) { p.rw.target = 0; p.rw.K = 0; p.rw = null; p.fol = null; }
    // (just landed, still rolling along the runway: drawn from where it is, on along the runway at its speed for a
    // few seconds, the delay building up while it slows down a little more than it does; the next reading shows the
    // exit it takes)
    if (G.cls[to.e] === 3 && b.gs > 2 && p.pose) {
      const [px, py] = xy(G, p.pose.lat, p.pose.lon), at0 = snap(G, px, py, 30, p.hdg);
      if (at0 && G.cls[at0.e] === 3) {
        // (its speed as drawn, braking at 1.5 m/s2 for the 4 s guessed along the runway; the drawn time at real time
        // first, slowing to build the delay up gently, see step)
        const v = Math.max(3, p.vh ?? p.free?.v ?? b.gs), v1 = Math.max(3, v - 6), L0 = ((v + v1) / 2) * 4;
        const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R), on = onward(G, at0, ux, uy, L0 + 20);
        const pts = [[at0.x, at0.y], ...on], P = makePath(pts), L = Math.min(P.len, L0);
        // (drawn ahead of the reading's place along the runway (the drawn touchdown 400 m past the threshold, often earlier
        // and faster than the real one): the drawn time starts where the readings have the aircraft at the drawn place,
        // up to 6 s on, unseen. From the reading's own time the next readings (taken in the same frame, all the delay's
        // worth) lay a few metres ahead of it each, and the roll-out braked from 90 to 20 knots and sped up again)
        const back0 = (at0.x - to.x) * ux + (at0.y - to.y) * uy, nowT0 = nowT;
        if (back0 > 5) nowT = Math.min(nowT0 + 6, Math.max(nowT0, b.t0 + back0 / Math.max(b.gs, 3)));
        Object.assign(st, { path: P, keys: [{ t: nowT, s: 0, v, soft: false }, { t: nowT + 4, s: L, v: v1, soft: true }], tau: nowT, r: 1, re: 1, x: at0.x, y: at0.y, v, ext: true,
          end: { pt: at0, dir: 0 }, landed: true });
        st.end = { pt: snap(G, at(P, L)[0], at(P, L)[1], 3) || at0, dir: dirOn(G, at0.e, pts.length > 1 ? pts : [[at0.x, at0.y]]) };
        st.oAt = null;
        if (pts.length > 1) st.end.dir = dirOn(G, st.end.pt.e, [at(P, Math.max(0, L - 2)), at(P, L)]);
        // (the reading already well ahead along the runway, the drawn roll-out slower than the real one: on to it along the
        // runway at once, a little faster, not slid across to it)
        const ahead0 = (to.x - at0.x) * ux + (to.y - at0.y) * uy, e0 = G.edges[at0.e], d0 = ux * e0.ux + uy * e0.uy >= 0 ? 1 : -1;
        const r0 = ahead0 > 30 ? route(G, at0, to, d0, 95) : null;
        if (r0 && r0.len < 1.3 * ahead0 + 60) {
          const P0 = makePath(r0);
          Object.assign(st, { path: P0, keys: [{ t: nowT, s: 0, v }, { t: nowT + P0.len / (1.3 * Math.max(v, b.gs, 3)), s: P0.len, v: b.gs }], end: { pt: to, dir: dirOn(G, to.e, r0) } });
        }
      }
    }
  }
  // the path cut back to s (dropping what lies beyond, and the keys there), its end the network's point there
  function cutTo(st, G, s) {
    const P = st.path;
    if (s >= P.len - 0.01) return;
    let i = 1;
    while (i < P.pts.length && P.cum[i] < s) i++;
    const q = at(P, s), pts = P.pts.slice(0, i).concat([q]);
    st.path = makePath(pts);
    st.keys = st.keys.filter((k) => k.s <= s + 0.01);
    if (!st.keys.length) st.keys = [{ t: st.tau, s, v: 0 }];
    const e = snap(G, q[0], q[1], 3);
    if (e) st.end = { pt: e, dir: dirOn(G, e.e, pts.length > 1 ? pts : [q, q]) };
  }

  // rolling out along a runway: 4 s more of it guessed (a soft key, given up for the next reading), braking from the
  // last key's speed to v1, the way on along the runway; false where the way does not go on along a runway
  function rollOn(st, G, v1) {
    const lk = st.keys.at(-1), add = ((lk.v + v1) / 2) * 4, P = st.path, n = P.pts.length;
    const a = P.pts[n - 2], z = P.pts[n - 1], end = a && snap(G, z[0], z[1], 3, bearingXY(a, z));
    if (!end || G.cls[end.e] !== 3) return false;
    const l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, on = lk.s + add + 20 > P.len ? onward(G, end, (z[0] - a[0]) / l, (z[1] - a[1]) / l, lk.s + add + 20 - P.len) : [];
    if (on.length && Math.hypot(on[0][0] - z[0], on[0][1] - z[1]) < 0.01) on.shift();
    if (on.length) st.path = makePath(P.pts.concat(on));
    const s1 = Math.min(st.path.len, lk.s + add);
    if (s1 <= lk.s + 0.5) return false;
    st.keys.push({ t: lk.t + 4, s: s1, v: v1, soft: true });
    lk.soft = false;
    const ez = at(st.path, s1), e2 = snap(G, ez[0], ez[1], 3);
    if (e2) st.end = { pt: e2, dir: dirOn(G, e2.e, [at(st.path, Math.max(0, s1 - 2)), ez]) };
    return true;
  }

  // The landing played on after the readings stopped (the aircraft flown along with only, see site/aircraft.mjs
  // rideCoast): its transponder went to standby on the runway, or it sank below the receivers. From where it is drawn
  // and at the speed it is drawn with, on along the runway's centreline braking as a crew does (1.5 m/s2 long bodies,
  // 1.8, 2.1 small aircraft) to taxi speed, off at the first exit it can still take at that braking (a rapid exit at 21
  // kt, any other at 12 kt), along it until it is clear of the runway (90 m from the centreline and half its length),
  // and to a stop there. Drawn by the network as any way with keys, at real time; a real reading again ends it from
  // where it is drawn (see reading). false where the airport has no network or the aircraft is not on a runway of it
  function coast(p, tau, nowMs) {
    const G = graphOf(p.near?.icao);
    if (!G || !p.pose) return false;
    let st = p.gr, from, v0, ux, uy, s0;
    if (st?.active && st.G === G) {
      if (st.coast) return true;
      // (from where the network draws it: the way beyond and the keys after the drawn time given up)
      const a = at(st.path, Math.max(0, st.s - 3)), z = at(st.path, st.s), l = Math.hypot(z[0] - a[0], z[1] - a[1]);
      ux = l > 0.5 ? (z[0] - a[0]) / l : Math.sin((st.hdg ?? p.hdg) * R); uy = l > 0.5 ? (z[1] - a[1]) / l : Math.cos((st.hdg ?? p.hdg) * R);
      from = snap(G, z[0], z[1], 8, Math.atan2(ux, uy) / R);
      if (!from || G.cls[from.e] !== 3) return false;
      st.keys = st.keys.filter((k) => k.t <= st.tau + 1e-3);
      if (!st.keys.length) st.keys = [{ t: st.tau, s: st.s, v: st.v }];
      cutTo(st, G, st.s);
      v0 = Math.max(0, st.v || 0); s0 = st.s;
      const lk = st.keys.at(-1);
      if (lk.t < st.tau - 1e-3 || lk.s < s0 - 0.01) st.keys.push({ t: st.tau, s: s0, v: v0 });
      else Object.assign(lk, { s: s0, v: v0, soft: false });
    } else {
      // (still with the runway logic, no ground reading came: taken over here, from where it is drawn on the runway)
      const [px, py] = xy(G, p.pose.lat, p.pose.lon);
      from = snap(G, px, py, 30, p.hdg);
      if (!from || G.cls[from.e] !== 3) return false;
      ux = Math.sin(p.hdg * R); uy = Math.cos(p.hdg * R);
      v0 = Math.max(0, p.fol?.v ?? p.vh ?? 0); s0 = 0;
      st = p.gr || (p.gr = { active: false, off: 0, lost: 0 });
      Object.assign(st, { qr: null, qv: null, jx: 0, jy: 0, ext: true, airWait: null, bornAt: nowMs, active: true, G, path: makePath([[from.x, from.y]]), keys: [{ t: tau, s: 0, v: v0 }],
        ki: 0, tau, r: 1, re: 1, end: { pt: from, dir: 0 }, s: 0, v: v0, x: from.x, y: from.y, hdg: p.hdg, catchUp: false, roll: false, lost: 0, off: 0, landed: true, rwS: 0,
        ox: px - from.x, oy: py - from.y, oAt: nowMs, oDur: 2500 });
      if (p.rw) { p.rw.target = 0; p.rw.K = 0; p.rw = null; }
      p.fol = null;
    }
    // along the runway the way it rolls, every way off it noted (not back onto a runway, not onto a stand's lead-in,
    // not turning back more than 100 degrees)
    const e0 = G.edges[from.e], fwd = e0.ux * ux + e0.uy * uy >= 0, pts = [[from.x, from.y]], exits = [];
    let n = fwd ? e0.b : e0.a, pn = fwd ? e0.a : e0.b, d = Math.hypot(G.x[n] - from.x, G.y[n] - from.y);
    pts.push([G.x[n], G.y[n]]);
    for (let g = 0; g < 400; g++) {
      const ways = waysOn(G, n, pn), dx = G.x[n] - G.x[pn], dy = G.y[n] - G.y[pn];
      let on = null;
      for (const w of ways) {
        if (G.cls[w[1]] === 3) { if (w[2] < 30 && (!on || w[2] < on[2])) on = w; }
        else if (G.cls[w[1]] !== 4 && w[2] < 100) { const bd = bend(G, n, w[0], dx, dy); if (bd <= 100) exits.push({ n, i: pts.length - 1, d, w, bend: bd }); }
      }
      if (!on) break;
      d += Math.hypot(G.x[on[0]] - G.x[n], G.y[on[0]] - G.y[n]); pn = n; n = on[0];
      pts.push([G.x[n], G.y[n]]);
    }
    const L = p.spec?.L || 38, aB = L > 50 ? 1.5 : L < 25 ? 2.1 : 1.8, clear = 90 + 0.5 * L;
    // the first exit it can still make, and the way along it until clear of the runway
    let pick = null;
    for (const x of exits) {
      const vx = x.bend <= 50 ? 11 : 6;
      if (x.d < 15 || (v0 * v0 - vx * vx) / (2 * Math.max(1, x.d - 15)) > aB + 0.4) continue;
      const way = exitWay(G, x.n, x.w, clear);
      if (way) { pick = { ...x, vx, way }; break; }
    }
    let way = pts, sx = d, total = d - 40, vx = 8;
    if (pick) {
      way = pts.slice(0, pick.i + 1).concat(pick.way.pts);
      sx = pick.d; total = pick.d + pick.way.len; vx = pick.vx;
    }
    // (no exit it can make: to a stop on the runway, short of its end)
    total = Math.max(5, total);
    // the speeds along that way: braking to taxi speed (or a rapid exit's speed), slowing for the exit before it,
    // through it at that speed, then to a stop; whichever is the least at each place
    // (the stop gently, at 0.6 m/s2, over its last metres only, from the most the other two allow there; on a way too
    // short for that, harder and over all of it)
    const vFloor = Math.min(v0, pick ? Math.max(vx, 8) : 8), aE = Math.max(1, (v0 * v0 - vx * vx) / (2 * Math.max(1, sx - 15))), vEnd = Math.max(vx, vFloor) + 0.5;
    let aS = 0.6, Ds = (vEnd * vEnd) / (2 * aS);
    if (Ds > total) { aS = Math.max(0.6, (v0 * v0) / (2 * total)); Ds = Infinity; }
    // (and every corner beyond the exit's start taken slowly: 11 kt where the way turns by over 60 degrees within 30 m,
    // 15 kt over 30, slowing at 1 m/s2 before it and picking up at 0.5 after it)
    const corners = [];
    if (pick) {
      const W = pick.way.pts, cum = [0];
      for (let i = 1; i < W.length; i++) cum.push(cum[i - 1] + Math.hypot(W[i][0] - W[i - 1][0], W[i][1] - W[i - 1][1]));
      const dirAt = (i, k) => { let j = i; while (j + k >= 0 && j + k < W.length && Math.abs(cum[j + k] - cum[i]) < 30) j += k; j = Math.max(0, Math.min(W.length - 1, j + k)); return k > 0 ? bearingXY(W[i], W[j]) : bearingXY(W[j], W[i]); };
      for (let i = 1; i < W.length - 1; i++) {
        const turn = Math.abs(wrap(dirAt(i, 1) - dirAt(i, -1)));
        const u = sx + Math.hypot(W[0][0] - G.x[pick.n], W[0][1] - G.y[pick.n]) + cum[i], v = turn > 60 ? 5.5 : 8;
        // (slowing harder where it must, so that the speed drawn now is the first)
        if (turn > 30) corners.push({ u, v, a: Math.max(1, (v0 * v0 - v * v) / (2 * Math.max(1, u - 15))) });
      }
    }
    const cornerV = (u) => { let v = Infinity; for (const c of corners) v = Math.min(v, u < c.u - 15 ? Math.sqrt(c.v * c.v + 2 * c.a * (c.u - 15 - u)) : u < c.u + 25 ? c.v : Math.sqrt(c.v * c.v + (u - c.u - 25))); return v; };
    const vAt = (u) => Math.min(Math.sqrt(Math.max(vFloor * vFloor, v0 * v0 - 2 * aB * u)), pick ? (u < sx ? Math.sqrt(vx * vx + 2 * aE * (sx - u)) : vx) : Infinity,
      u > total - Ds ? Math.sqrt(2 * aS * Math.max(0, total - u)) : Infinity, cornerV(u));
    const P0 = st.path, add = Math.hypot(way[0][0] - P0.pts.at(-1)[0], way[0][1] - P0.pts.at(-1)[1]) < 0.05 ? way.slice(1) : way;
    st.path = makePath(P0.pts.concat(add));
    const base = P0.len + (add === way ? Math.hypot(way[0][0] - P0.pts.at(-1)[0], way[0][1] - P0.pts.at(-1)[1]) : 0);
    // (the keys a second apart: the network's curve between two keys has their speeds as slopes, so this is the profile)
    let u = 0, t = 0, nextK = 1;
    const h = 0.02;
    for (let i = 0; i < 200000 && total - u > 0.02; i++) {
      const v1 = vAt(u), v2 = vAt(Math.min(total, u + v1 * h * 0.5));
      if (v2 < 0.02 && v1 < 0.02) break;
      u = Math.min(total, u + v2 * h); t += h;
      if (t >= nextK) { st.keys.push({ t: tau + t, s: base + u, v: vAt(u), coast: true }); nextK += 1; }
    }
    st.keys.push({ t: tau + t + 0.5, s: base + total, v: 0, coast: true });
    const ez = at(st.path, base + total), e2 = snap(G, ez[0], ez[1], 3);
    if (e2) st.end = { pt: e2, dir: dirOn(G, e2.e, [at(st.path, Math.max(0, base + total - 2)), ez]) };
    st.coast = { at: nowMs, done: false, exit: pick ? G.edges[pick.w[1]].ref || "exit" : "", v0 };
    void s0;
    return true;
  }
  // (where the stands are, on average: a way off the runway that meets a taxiway at a T turns towards them)
  function standsMid(G) {
    if (G.standsMid !== undefined) return G.standsMid;
    let x = 0, y = 0, k = 0;
    for (const [n] of G.stands) { x += G.x[n]; y += G.y[n]; k++; }
    return (G.standsMid = k ? [x / k, y / k] : null);
  }
  // from runway node n along way w ([node, edge, turn]) on the ways that turn least (never onto a runway or a stand's
  // lead-in; at a T towards the stands) until clear metres from every runway's centreline: { pts, len } up to the place
  // where it is clear, or null when it never is within 800 m
  function exitWay(G, n, w, clear) {
    const pts = [[G.x[w[0]], G.y[w[0]]]], mid = standsMid(G);
    let p = n, c = w[0], len = Math.hypot(G.x[c] - G.x[n], G.y[c] - G.y[n]), prev = [G.x[n], G.y[n]];
    for (let g = 0; g < 80 && len < 800; g++) {
      const r = rwDist(G, G.x[c], G.y[c]);
      if (r >= clear) {
        // (the place along the last piece where it becomes clear)
        let lo = 0, hi = 1;
        for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (rwDist(G, prev[0] + (G.x[c] - prev[0]) * m, prev[1] + (G.y[c] - prev[1]) * m) >= clear) hi = m; else lo = m; }
        const seg = Math.hypot(G.x[c] - prev[0], G.y[c] - prev[1]), q = [prev[0] + (G.x[c] - prev[0]) * hi, prev[1] + (G.y[c] - prev[1]) * hi];
        pts[pts.length - 1] = q;
        return { pts, len: len - seg * (1 - hi) };
      }
      const ways = waysOn(G, c, p).filter(([, id, t]) => t < 100 && G.cls[id] !== 3 && G.cls[id] !== 4);
      if (!ways.length) return null;
      let best = ways.find((x) => x[2] < 30);
      if (!best) {
        const far = (x) => (mid ? Math.hypot(G.x[x[0]] - mid[0], G.y[x[0]] - mid[1]) : x[2]);
        for (const x of ways) if (!best || far(x) < far(best)) best = x;
      }
      prev = [G.x[c], G.y[c]];
      len += Math.hypot(G.x[best[0]] - G.x[c], G.y[best[0]] - G.y[c]); p = c; c = best[0];
      pts.push([G.x[c], G.y[c]]);
    }
    return null;
  }
  // a real reading while the landing is played on: the guess gives way from where the aircraft is drawn, at its speed
  function endCoast(st, G) {
    st.keys = st.keys.filter((k) => k.t <= st.tau + 1e-3);
    if (!st.keys.length) st.keys = [{ t: st.tau, s: st.s, v: st.v }];
    cutTo(st, G, st.s);
    const lk = st.keys.at(-1);
    if (lk.t < st.tau - 1e-3) st.keys.push({ t: st.tau, s: st.s, v: Math.max(0, st.v || 0) });
    st.coast = null; st.r = 1; st.re = 1;
  }

  // Lining up: a way that comes onto a runway, or ends beside its line on its paving, and stops there (a reading
  // standing at the entry, or turning onto the runway) is drawn on along the runway's line to where the turn onto it is
  // over, the rounding's reach and 8 m along the line (merging onto the line first where the way ends beside it): there
  // the place is on the centreline and the nose along it. Ending where the reading was, the rounded way stopped short
  // of the line in the middle of the turn (AUA95E at VIE 29 stood 12.6 m off the centreline with its nose 49 degrees
  // off for 45 s, and the take-off roll then took it onto the line in one frame); at VIE 29 OSM's entry runs on beside
  // the line, 3 to 8 m off it, where aircraft line up at the runway's very end. Only for a reading facing along the
  // runway (within 45 degrees, by the heading it sends): not one holding short or crossing. rc: the reading put on
  // the runway's line (see reading), else the runway under the way's end. Returns the line's heading, or null
  function lineUp(st, G, b, L, rc = null) {
    const P = st.path, n = P.pts.length, z = P.pts[n - 1], w = clamp(0.6 * L, 12, 35);
    const e = rc || snap(G, z[0], z[1], 3, n > 1 ? bearingXY(P.pts[n - 2], z) : null);
    if (!e || G.cls[e.e] !== 3) return null;
    const E = G.edges[e.e], f = b.rtrk ?? b.trk, hA = (Math.atan2(E.ux, E.uy) / R + 360) % 360;
    // (which way along it: the one nearer the heading it sends; without one, the way's last piece)
    const back = f != null ? Math.abs(wrap(f - hA)) > 90 : n > 1 && (z[0] - P.pts[n - 2][0]) * E.ux + (z[1] - P.pts[n - 2][1]) * E.uy < 0;
    const hd = back ? (hA + 180) % 360 : hA, ux = Math.sin(hd * R), uy = Math.cos(hd * R);
    if (f != null && Math.abs(wrap(f - hd)) > 45) return null;
    // (a place against the line: across it, and its foot on it)
    const ax = G.x[E.a], ay = G.y[E.a], across = (q) => -(q[0] - ax) * E.uy + (q[1] - ay) * E.ux;
    const foot = (q) => { const c = across(q); return [q[0] + c * E.uy, q[1] - c * E.ux]; };
    const cz = across(z);
    if (Math.abs(cz) > 25) return null;
    // (already on the line, along it, for the rounding's reach and 8 m at its end: nothing to do)
    let ok = n > 1 && P.len >= w + 8;
    for (let u = 0; u <= w + 6 && ok; u += 4) {
      const q = at(P, P.len - u), q2 = at(P, Math.max(0, P.len - u - 2));
      ok = Math.abs(across(q)) < 1 && (q[0] - q2[0]) * ux + (q[1] - q2[1]) * uy > 0;
    }
    if (ok) return hd;
    // (onto the line over at least 6 m, one and a half times as far as it is off it, then along it)
    const fz = foot(z), m = Math.abs(cz) < 1 ? 0 : clamp(1.5 * Math.abs(cz), 6, 25);
    const M = [fz[0] + ux * m, fz[1] + uy * m], Z = [M[0] + ux * (w + 8), M[1] + uy * (w + 8)];
    const e2 = snap(G, Z[0], Z[1], 3, hd);
    if (!e2 || G.cls[e2.e] !== 3) return null;
    st.path = makePath(P.pts.concat(m > 0 ? [M, Z] : [Z]));
    st.end = { pt: e2, dir: dirOn(G, e2.e, [M, Z]) };
    return hd;
  }
  // (how far a heading is off an edge's line, either way along it, degrees; 90 without a heading)
  const alongEdge = (G, e, h) => { if (h == null) return 90; const d = Math.abs(wrap(h - Math.atan2(G.edges[e].ux, G.edges[e].uy) / R)); return Math.min(d, 180 - d); };
  // (drawn on a runway's centreline, the nose along it: lined up, ready to hand a take-off roll over)
  function lined(st) {
    if (!st.G) return false;
    const e = snap(st.G, st.x, st.y, 3);
    if (!e || st.G.cls[e.e] !== 3 || e.d > 1.5) return false;
    const E = st.G.edges[e.e], h = Math.atan2(E.ux, E.uy) / R, d = Math.abs(wrap((st.hdg ?? 0) - h));
    return Math.min(d, 180 - d) < 3;
  }

  // (where a way along a runway leaves it, within reach metres on from s: the last of its places on the runway before
  // one off it; null when it stays on it that far)
  function leaveAt(G, P, s, reach) {
    let i = 1;
    while (i < P.pts.length && P.cum[i] <= s) i++;
    for (; i < P.pts.length && P.cum[i - 1] < s + reach; i++) if (rwDist(G, P.pts[i][0], P.pts[i][1]) >= 3) return P.cum[i - 1];
    return null;
  }

  function reading(p, b, nowMs) {
    const g = p.gr, was = p.base;
    if (b.air) {
      if (!g?.active) return;
      // (in the air while drawn behind still short of the runway, the way it was shown taking ending on it (readings
      // missed while it lined up and rolled): the network plays on to there and hands the roll over then, see step;
      // handed over from the holding point the runway logic swerved it onto the runway)
      const e = at(g.path, g.path.len);
      if (g.G && !lined(g) && rwDist(g.G, e[0], e[1]) < 10 && g.tau < g.keys.at(-1).t - 0.5 && nowMs - (g.airWait ?? nowMs) < 60000) { g.airWait ??= nowMs; return; }
      handOff(p, nowMs, "air");
      return;
    }
    // (readings played again after a take-off was handed over with its delay: the runway logic's, see site/aircraft.mjs)
    if (g && !g.active && b.t0 < (g.noUntil ?? -1e9)) return;
    const G = graphOf(p.near?.icao);
    if (!G) return;
    // (the landing played on after the readings stopped (see coast): a row the relay carried on is none; a real reading
    // ends it from where the aircraft is drawn, and is taken as any other from there)
    if (g?.active && g.coast) {
      if ((p.real ?? 0) > 15 || g.G !== G) return;
      endCoast(g, G);
    }
    // (the runway logic has it while it rolls fast after landing or before take-off, unless the reading is off the
    // runway already (a rapid exit taken at speed); once the network has it, only a take-off roll (see step) goes back)
    const [rx, ry] = xy(G, b.lat, b.lon), moving = b.gs > 2, nowT = p.free?.T ?? b.t0;
    // (rolling out after touchdown, drawn on the ground: the network takes it now, at any speed, so the exit it takes is
    // known before it gets there: it is drawn behind, slowing down to the exit the readings show, never past it)
    // (touched down: the runway logic's roll-out, or simply the first ground readings after air ones, whatever mode
    // the runway logic made of it)
    if (was?.air && b.acc < 0.3) p.grTouch = b.t0;
    const touched = p.rw?.mode === "out" || (p.grTouch != null && b.t0 - p.grTouch < 120);
    const rollOut = touched && p.pose && p.pose.h < 1 && b.gs < 80;
    if (!g?.active && runwayHas(p, b) && !rollOut && !(b.gs <= 22 && rwDist(G, rx, ry) > 20)) return;
    const st = p.gr || (p.gr = { active: false, off: 0, lost: 0 });
    // (a row the relay carried on: its reading over 15 s old, sent again at the same place with the time of now; no
    // new reading, and taken as one it put a key at now and the next real one's whole way into a fraction of a
    // second: the aircraft held, then dashed)
    if (st.active && st.G === G && (p.real ?? 0) > 15) return;
    // (how far apart its real readings on the ground come, and how old they are when they come)
    if (st.active && st.lastT != null && b.t0 > st.lastT) st.gap = st.gap == null ? Math.min(60, b.t0 - st.lastT) : 0.7 * st.gap + 0.3 * Math.min(60, b.t0 - st.lastT);
    st.lastT = b.t0;
    st.age = st.age == null ? nowT - b.t0 : 0.7 * st.age + 0.3 * Math.max(0, nowT - b.t0);
    // pushed back: from standing, slowly and against the way the aircraft reports it faces (b.rtrk: on the ground
    // the relay sends the heading; a tug moves it tail first). Once pushed, until it stands (a push ends with a stop,
    // the tug let go) or moves at taxi speed: while the tug turns it, its nose swings round and the readings move
    // sideways to it
    const lastRev = !!st.keys?.at(-1)?.rev;
    let push = false;
    if (st.active && st.G === G && b.rtrk != null && was && !was.air && b.gs < 4) {
      const [px, py] = xy(G, was.rlat ?? was.lat, was.rlon ?? was.lon), m = Math.hypot(rx - px, ry - py), a = Math.abs(wrap(Math.atan2(rx - px, ry - py) / R - b.rtrk));
      if (b.gs > 0.3 && m > 3 && a > 120 && (lastRev || was.gs < 0.6)) push = true;
      else if (lastRev && b.gs > 0.3) push = true;
    }
    // (on a runway now, rolling along it: the runway is no worse a place for a reading than an exit beside it)
    const rolling = !!(st.active && st.G === G && G.cls[st.end?.pt?.e] === 3 && b.gs > 8) || (!st.active && rollOut);
    const cands = candidates(G, rx, ry, 60, moving && !push ? b.trk : null, b.gs < 1.5, rolling);
    // (lining up: a slow reading on a runway's paving, facing along it (within 30 degrees, by the heading it sends), is on
    // the runway's centreline, not on an entry or lead-in beside it: at VIE 29 OSM's entry runs 3 to 8 m beside the
    // line, and the aircraft stood on it, short of the line, see lineUp)
    // (not within three minutes of a landing: one turning off slowly is not lining up)
    const landedLately = nowMs - (p.landedAt ?? -1e9) < 180000 || (p.grTouch != null && b.t0 - p.grTouch < 180);
    const lineRw = !push && b.gs < 8 && !st.landed && !landedLately ? cands.find((c) => G.cls[c.e] === 3 && c.d < 20 && alongEdge(G, c.e, b.rtrk ?? b.trk) < 30) : null;
    const hit = lineRw || cands[0];
    if (!hit) {
      // (far off the network: once may be the scatter, twice running is believed (a tow to a hangar, a taxiway OSM
      // lacks): the aircraft is then moved freely, blended from where it is drawn)
      if (++st.off >= 2 && st.active) handOff(p, nowMs, "off");
      return;
    }
    st.off = 0;
    // a stand next to a slow reading (not while it is pushed back off it)
    let stand = null;
    if (b.gs < 1.5 && !push && !lastRev) {
      let bd = 45;
      for (const [n, hd] of G.stands) { const d = Math.hypot(G.x[n] - rx, G.y[n] - ry); if (d < bd) { bd = d; stand = { n, hd }; } }
      // (a stop on the taxiway, clearly nearer it than the stand: a hold, not parking)
      if (stand && hit.d + 10 < bd && G.cls[hit.e] !== 4) stand = null;
    }
    const standPt = stand ? snap(G, G.x[stand.n], G.y[stand.n], 2) : null;
    if (!st.active || st.G !== G) {
      // (drawn moving already, rolling out after landing or taxiing freely: on from where it is drawn, forward along
      // the network to this reading, never back to it; a reading behind where it is drawn waits for the next)
      const dv = p.vh ?? p.free?.v ?? 0;
      if (p.pose && dv > 3 && G.cls[hit.e] !== 3) {
        const [px, py] = xy(G, p.pose.lat, p.pose.lon), at0 = snap(G, px, py, 40);
        if (at0) {
          const e = G.edges[at0.e], dir0 = Math.sin(p.hdg * R) * e.ux + Math.cos(p.hdg * R) * e.uy >= 0 ? 1 : -1;
          let best = null;
          for (const c of cands.slice(0, 6)) {
            const r = route(G, at0, c, dir0, 95);
            // (and setting off the way the aircraft faces: its first 15 m within 60 degrees of its heading)
            const ahead = (q) => { const P0 = makePath(q); return P0.len < 2 || Math.abs(wrap(bearingXY(P0.pts[0], at(P0, Math.min(15, P0.len))) - p.hdg)) < 60; };
            if (r && ahead(r) && r.len < 1.6 * Math.hypot(c.x - at0.x, c.y - at0.y) + 60 && (!best || r.cost + c.score < best.k)) best = { r, c, k: r.cost + c.score };
          }
          // (none ahead: it turned off by a way behind where it is drawn, the runway logic having carried it on along
          // the line. From the junction behind it, up to 80 m back, on that way, placed as far along it as it has come
          // past the junction and moved across onto it: no turning round. A reading behind it on its own line is no
          // turn-off: the next one is waited for, twice at most)
          let skip = 0;
          if (!best) {
            let nb = dir0 > 0 ? e.a : e.b, ahead0 = dir0 > 0 ? e.b : e.a, dist = Math.hypot(G.x[nb] - at0.x, G.y[nb] - at0.y);
            for (let g2 = 0; g2 < 12 && dist <= 80 && !best; g2++) {
              // (the edge behind the junction, the straightest on back)
              const fx = G.x[ahead0] - G.x[nb], fy = G.y[ahead0] - G.y[nb], fl = Math.hypot(fx, fy) || 1;
              let eb = null, pb = null, bc = 0.5;
              for (const [m, id] of G.adj[nb]) {
                if (m === ahead0) continue;
                const mx = G.x[m] - G.x[nb], my = G.y[m] - G.y[nb], c0 = -(mx * fx + my * fy) / ((Math.hypot(mx, my) || 1) * fl);
                if (c0 > bc) { bc = c0; eb = id; pb = m; }
              }
              if (eb == null) break;
              const E = G.edges[eb], from = { e: eb, t: nb === E.b ? 1 : 0, x: G.x[nb], y: G.y[nb] }, dIn = nb === E.b ? 1 : -1;
              for (const c of cands.slice(0, 4)) {
                const r = route(G, from, c, dIn, 95);
                if (!r || r.length < 3) continue;
                const P0 = makePath(r), q = at(P0, Math.min(P0.len, 25));
                // (it parts from the line it is drawn on: 25 m on, over 8 m from it)
                const offLine = Math.abs((q[0] - G.x[nb]) * fy - (q[1] - G.y[nb]) * fx) / fl > 8;
                if (offLine && P0.len < 1.6 * Math.hypot(c.x - G.x[nb], c.y - G.y[nb]) + 60) { best = { r, c }; skip = dist; break; }
              }
              dist += Math.hypot(G.x[pb] - G.x[nb], G.y[pb] - G.y[nb]); ahead0 = nb; nb = pb;
            }
          }
          if (!best && (st.tries = (st.tries || 0) + 1) < 3) return;
          st.tries = 0;
          if (!best) { begin(p, st, G, b, standPt || hit, nowT, nowMs, stand); return; }
          const { r, c } = best, P = makePath(r), s0 = Math.min(skip, P.len * 0.8), v0 = Math.min(dv, b.gs + 6);
          const tk = nowT + clamp((2 * (P.len - s0)) / Math.max(1, v0 + b.gs), 1, 30), q0 = at(P, s0);
          Object.assign(st, { qr: null, qv: null, jx: 0, jy: 0, ext: v0 > 1, airWait: null, active: true, G, path: P, keys: [{ t: nowT, s: s0, v: v0 }, { t: tk, s: P.len, v: b.gs, line: lineOf(G, c.e, b) }], ki: 0, tau: nowT, r: 0.6, re: 1,
            end: { pt: c, dir: dirOn(G, c.e, r) }, s: s0, v: v0, x: q0[0], y: q0[1], hdg: p.hdg, catchUp: false, roll: false, lost: 0, off: 0, landed: !!p.rw, oAt: null });
          st.ox = px - q0[0]; st.oy = py - q0[1]; st.oAt = nowMs; st.oDur = skip ? 3000 : 2000;
          if (p.rw?.target) { p.rw.target = 0; p.rw.K = 0; p.rw = null; p.fol = null; }
          return;
        }
      }
      begin(p, st, G, b, standPt || hit, nowT, nowMs, stand);
      return;
    }
    // (a take-off roll ahead: the delay is worked off, see step; standing lined up on the runway, or rolling on it and
    // getting faster. Not within three minutes of a landing, nor while it has not left the runway it landed on: a
    // roll-out is no take-off, and is never handed back to the runway logic)
    const recent = nowMs - (p.landedAt ?? -1e9) < 180000 || (p.grTouch != null && b.t0 - p.grTouch < 180), onRw = G.cls[hit.e] === 3 && hit.d < 25 && !st.landed && !recent;
    // (the delay is kept through the take-off and worked off in the climb, see site/aircraft.mjs: no catching up here)
    if (b.gs > 22 && onRw && b.acc > 0.2) st.roll = true;
    if (G.cls[hit.e] !== 3 && b.gs > 2 && b.gs < 15) st.landed = false;
    if (G.cls[hit.e] !== 3 && b.gs > 2) { st.catchUp = false; st.roll = false; }
    // where the drawn aircraft can still change its way: soft keys (the guess along the runway after landing) give
    // way to this reading, and so does the way beyond where it is drawn
    const lk = st.keys.at(-1);
    if (lk.soft) {
      // (the readings still behind where it is drawn, on the runway: it brakes on along the runway as a roll-out does,
      // 4 s more, braking at 1.5 m/s2 or more, to a little under the reading's speed, so that it falls behind the real
      // one rather than rolling on past its exit, and without stopping until the readings catch up)
      const q = project(st.path, rx, ry, 0, st.path.len);
      if (G.cls[hit.e] === 3 && q.d < 25 && q.s <= st.s + 5 && lk.v > 13.5) {
        if (rollOn(st, G, Math.max(8, lk.v - 6))) return;
      }
      st.keys.pop(); cutTo(st, G, Math.max(st.s, st.keys.at(-1).s));
      // (the drawn place at the drawn time: a key a moment after it, as before, held the aircraft still for a few frames
      // at the hand-over after touchdown; one within 0.1 s of it is moved to it instead)
      if (st.s > st.keys.at(-1).s + 0.01) {
        const k0 = st.keys.at(-1), kd = { t: st.tau, s: st.s, v: st.v / Math.max(st.re || 1, 0.3) };
        if (st.tau < k0.t + 0.1) { if (k0.t <= st.tau + 1e-6 && (st.keys.length === 1 || st.keys.at(-2).t < st.tau - 0.01)) Object.assign(k0, kd); else st.keys.push({ ...kd, t: k0.t + 0.1 }); }
        else st.keys.push(kd);
      }
    }
    const t = Math.max(b.t0, st.keys.at(-1).t + 0.2), from = st.end.pt;
    let prev = st.keys.at(-1);
    // (from standing, or pushed back to rolling forward and the other way round: either way along the edge; else on
    // the way it moved: no U-turn)
    // (standing lined up on a runway (see lineUp): on along the line only; a reading scattered behind is no way back)
    const dir = prev.v < 0.5 || push !== !!prev.rev ? (prev.line != null && !push && !prev.rev ? st.end.dir : 0) : st.end.dir;
    const key = (s, v, line = null) => {
      // (drawn on past the last key standing: this one later than the drawn time, by the time the way takes)
      // (and never sooner than the way can be gone at 1.3 times the faster of the two speeds: a reading far ahead of
      // where the aircraft is drawn, the roll-out drawn slower than the real one, is no dash)
      let tk = Math.max(t, prev.t + (s - prev.s) / (1.3 * Math.max(prev.v, b.gs, 3)));
      if (st.tau > prev.t + 0.01) { st.keys.push({ t: st.tau, s: prev.s, v: 0, line: prev.line, stand: prev.stand }); tk = Math.max(tk, st.tau + clamp((s - prev.s) / Math.max(b.gs, 2), 1, 20)); }
      // (rolling out, drawn at that key: the reading reached later than braking evenly from the drawn speed to its
      // own would get there means the place drawn at touchdown was ahead of the readings' time line (the approach
      // drawn behind is blended, not replayed): the drawn time moves on by the difference, up to 6 s, rather than
      // the roll-out braking hard to keep to it)
      else if (st.landed && !push && prev.v > 8 && s > prev.s && st.tau >= prev.t - 0.05) {
        const tc = prev.t + (2 * (s - prev.s)) / (prev.v + Math.max(v, 0)), d = Math.min(tk - tc, 6, b.t0 - 1 - st.tau);
        if (d > 0.2) { prev.t += d; st.tau = Math.max(st.tau, prev.t); }
      }
      st.keys.push({ t: tk, s, v, rev: push, line: line ?? lineOf(G, to.e, b), stand, rt: b.t0 });
      st.lost = 0;
    };
    let to = standPt || hit;
    const straightTo = (q) => Math.hypot(q.x - from.x, q.y - from.y);
    // (standing about where it was: scatter, it stays; slow and a little behind: scatter along the way, it stays too)
    // (standing on a runway it came onto just before: on along it to where the turn onto it is over, see lineUp)
    // (but not a reading on a runway, facing along it, while the way ends short of it: it lined up, see lineUp)
    const ontoRw = !!lineRw && rwDist(G, from.x, from.y) > 3;
    if (!stand && !ontoRw && (straightTo(hit) < (b.gs < 1.5 ? 25 : 2) || (b.gs < 1.5 && project(st.path, rx, ry, Math.max(0, st.path.len - (prev.line != null ? 80 : 40)), st.path.len).d < 15))) { const ln = !push && !st.landed ? lineUp(st, G, b, p.spec?.L || 38, lineRw) : null; key(st.path.len, b.gs < 1.5 ? 0 : Math.min(b.gs, 2), ln); return; }
    // the way to it: each likely place for the reading (scored as in candidates) weighed with the way there from the
    // last reading, its cost (see route) beyond the straight line counting half
    // (at speed no turn sharper than 100 degrees at a junction; slowly up to 135, onto a stand)
    const turnMax = Math.max(b.gs, prev.v) > 5 ? 100 : 135;
    // (the longest way that may explain a reading: 1.6 times the straight line and 40 m; creeping or pushed back
    // (under 3 m/s) 1.25 times and 15 m: a pushback whose reading swung over to another lane went round a block of
    // stands, a circle on the ground)
    const slow = Math.max(b.gs, prev.v) < 3, longest = (d) => (slow ? 1.25 * d + 15 : 1.6 * d + 40);
    let pts = null;
    if (standPt) pts = route(G, from, standPt, dir, turnMax);
    // (lining up: onto the runway's line, see lineRw; where no way of the network leads there (a reading on the paving
    // beside where the way ends, at the runway's very end), onto the line from where the way ends, see lineUp)
    else if (ontoRw && (pts = route(G, from, lineRw, dir, turnMax)) && pts.len <= longest(straightTo(lineRw))) to = lineRw;
    else if (ontoRw && straightTo(lineRw) < 60 && lineUp(st, G, b, p.spec?.L || 38, lineRw) != null) {
      key(st.path.len, b.gs < 1.5 ? 0 : Math.min(b.gs, 3), lineUp(st, G, b, p.spec?.L || 38, lineRw));
      return;
    } else {
      pts = null;
      let best = Infinity;
      for (const c of cands.slice(0, 6)) {
        if (c.score > hit.score + 25) break;
        const r = route(G, from, c, dir, turnMax);
        if (!r || r.len > longest(straightTo(c))) continue;
        const total = c.score + 0.5 * Math.max(0, r.cost - straightTo(c));
        if (total < best) { best = total; to = c; pts = r; }
      }
    }
    const straight = straightTo(to), tooLong = (q) => !q || q.len > longest(straight);
    if (tooLong(pts)) pts = null;
    // (the last reading put it just past a junction, this one shows the other way there: from that junction, the
    // way beyond it taken back where it is not drawn yet)
    // (not lined up on a runway, see lineUp: a reading behind it on the line is scatter, left out below)
    if (!pts && dir !== 0 && prev.line == null) {
      const back = route(G, from, to, -dir, turnMax);
      const j = back && back.length > 2 ? Math.hypot(back[1][0] - from.x, back[1][1] - from.y) : Infinity;
      if (!tooLong(back) && j <= 40 && st.path.len - j >= st.s - 0.5) { cutTo(st, G, st.path.len - j); pts = back.slice(1); pts.len = back.len - j; }
    }
    // (rolling along a runway, the readings put on it (see candidates: rolling, the runway rather than an exit beside it)
    // while it already turned off onto a rapid exit, which leaves the runway at a shallow angle behind the way's end:
    // from a place of the way not drawn yet, back to where it is drawn and up to 250 m, cut there and on along the exit.
    // Before, no way explained such a reading, and the second started it afresh where it was read: slid across the grass
    // from where it was drawn, 141 m with its nose still along the runway (AUA33QJ at VIE 34))
    if (!pts && (st.landed || recent) && G.cls[from.e] === 3) {
      const P = st.path;
      for (let i = P.pts.length - 2; i >= 1 && !pts; i--) {
        if (P.cum[i] < st.s + 1 || P.len - P.cum[i] > 250) break;
        const a = P.pts[i - 1], z = P.pts[i], at0 = snap(G, z[0], z[1], 2, bearingXY(a, z));
        if (!at0 || G.cls[at0.e] !== 3) continue;
        for (const c of cands.slice(0, 4)) {
          if (G.cls[c.e] === 3) continue;
          const r = route(G, at0, c, dirOn(G, at0.e, [a, z]), turnMax);
          if (!r || r.len > longest(Math.hypot(c.x - z[0], c.y - z[1]))) continue;
          cutTo(st, G, P.cum[i]); prev = st.keys.at(-1); pts = r; to = c;
          (p.grWhy ??= {}).back = (p.grWhy.back || 0) + 1;
          break;
        }
      }
    }
    // (behind the end of its way, on it: a reading late or scattered back; left out, no reason to turn round)
    if (!pts && project(st.path, rx, ry, 0, st.path.len).d < 20) return;
    if (!pts) {
      // (no way along the network explains it: the second such reading in a row, over 30 m off, starts it afresh at
      // the reading's place, blended over five seconds; else it is left out)
      if (++st.lost >= 2 && straight > 30) { (p.grWhy ??= {}).anchor = (p.grWhy.anchor || 0) + 1; const tau = st.tau; begin(p, st, G, b, to, nowT, nowMs, stand); st.tau = Math.min(st.keys[0].t, tau); st.keys[0].t = st.tau; st.oDur = Math.max(5000, st.oDur); }
      return;
    }
    // (a reading after a long gap, far along the network (over 400 m, 40 s at its speed): started afresh there)
    if (pts.len > Math.max(400, 40 * b.gs) && t - prev.t > 20) { (p.grWhy ??= {}).gap = (p.grWhy.gap || 0) + 1; begin(p, st, G, b, to, nowT, nowMs, stand); st.oDur = Math.max(5000, st.oDur); return; }
    // (the readings far apart, over 20 s: it stood, or went slowly, and set off for this one only shortly before it; the
    // drawn time skips the wait, unseen, instead of spreading the way over the whole gap or dashing it)
    if (t - prev.t > 20) {
      const t1 = Math.max(prev.t, t - (1.3 * pts.len) / Math.max(2, b.gs / 2) - 2);
      if (t1 > prev.t + 0.5) { st.keys.push({ t: t1, s: prev.s, v: 0, line: prev.line, stand: prev.stand }); if (st.tau >= prev.t - 0.01) st.tau = Math.max(st.tau, t1); }
    }
    const L0 = st.path.len, add = pts.slice(1);
    st.path = makePath(st.path.pts.concat(add));
    st.end = { pt: to, dir: dirOn(G, to.e, [st.path.pts.at(-2) || [from.x, from.y], st.path.pts.at(-1)]) };
    key(st.path.len, b.gs, !push && !st.landed && b.gs < 8 ? lineUp(st, G, b, p.spec?.L || 38, lineRw) : null);
    void L0;
  }
  // the runway logic or a free reading takes over: from where it is drawn, blended (see site/aircraft.mjs)
  function handOff(p, nowMs, why = "") {
    (p.grWhy ??= {})[why] = (p.grWhy[why] || 0) + 1;
    const st = p.gr;
    if (!st?.active) return;
    st.active = false; p.fol = null; st.coast = null;
    // (drawn behind on the ground and going up or off the network now: that delay is kept, see site/aircraft.mjs)
    st.handTau = st.tau;
    // (played on to the runway after the readings had gone ahead (see step): the runway logic from the first reading
    // ahead of where it is drawn, not from the older ones still at the holding point)
    if (st.airWait != null) for (const k of st.keys) if (k.rt != null && k.s >= st.s - 1) { st.handTau = Math.max(st.tau, k.rt); break; }
    // (a take-off roll from a line-up the network drew on the centreline: the runway logic holds it there at once; not
    // lined up (played on for a minute and still not, or the line-up not on the network), it is blended onto the line)
    if (why === "runway" && st.G && rwDist(st.G, st.x, st.y) < 10) {
      st.handRoll = true;
      st.handLined = lined(st);
      if (p.rw?.target && (p.rw.mode === "to" || p.rw.mode === "climb")) {
        p.rw.fromGround = true;
        // (and the metre or two its line lies beside the runway logic's kept, let go along the roll, see onRunway)
        if (st.handLined) {
          p.rw.K = 1; p.rw.wl = 1;
          const r = p.rw.r, ap = r.ap, pos = ll(st.G, [st.x, st.y]), dx = (pos.lon - ap.lon) * ap.kx - r.ax, dy = (pos.lat - ap.lat) * ap.ky - r.ay, xo = dx * r.vx + dy * r.vy;
          if (Math.abs(xo) < 5) Object.assign(p.rw, { xo, so: dx * r.ux + dy * r.uy, ho: clamp(wrap((st.hdg ?? r.hd) - r.hd), -5, 5) });
        }
      }
    }
    if (p.pose) {
      // (from where the network drew it, and the free way's last place too: the frame it is handed over, the free
      // prediction has already moved that on to real time, and "never backwards" would pull it there at once)
      const v = st.v || 0, h = st.hdg ?? p.hdg, pos = st.G ? ll(st.G, [st.x, st.y]) : p.pose, T = p.free?.T ?? 0;
      const ve = v * Math.sin(h * R), vn = v * Math.cos(h * R);
      p.old = { lat: pos.lat, lon: pos.lon, h: 0, hdg: h, ve, vn, vz: 0, om: 0, T };
      p.free = { lat: pos.lat, lon: pos.lon, h: 0, hdg: h, v, T, ve, vn, vz: 0, om: 0 };
      // (the further behind it was drawn, the slower the blend into real time: about 15 m/s more than its speed)
      const gap = Math.hypot(...xy(st.G || { lat: 0, lon: 0, kx: 1 }, p.base?.lat ?? pos.lat, p.base?.lon ?? pos.lon).map((c, i) => c - [st.x, st.y][i]));
      p.err = { at: nowMs, hDur: 3, pDur: st.G ? clamp(gap / 15, 4, 12) : 4 };
    }
  }
  // every frame: the place at the drawn time along the way the readings showed
  function step(p, P, b, T, nowMs, dt) {
    const st = p.gr;
    if (!st?.active) return P;
    const K = st.keys, last = K[K.length - 1];
    // (in the air, or rolling for take-off: the runway logic, blended from where it is drawn into real time, a little
    // quicker a roll than the real one; the delay was mostly worked off lining up, see D below)
    // (rolling for take-off or in the air while drawn behind still short of the runway, the way shown ending on it:
    // played on onto the runway and 30 m along its centreline first, for up to a minute)
    // (not while the landing is played on: its last reading may still say "in the air", see coast)
    // (and until it is drawn lined up, on the centreline with its nose along it: handed over in the middle of its turn
    // onto the runway, the runway logic took it onto the line and turned its nose in one frame)
    let wait = false;
    if (!st.coast && (b.air || (st.roll && runwayHas(p, b)))) {
      const e = at(st.path, st.path.len);
      wait = !lined(st) && rwDist(st.G, e[0], e[1]) < 10 && st.tau < last.t - 0.05 && nowMs - (st.airWait ??= nowMs) < 60000;
    }
    if (!wait && !st.coast && (b.air || (st.roll && runwayHas(p, b)))) {
      handOff(p, nowMs, b.air && st.airWait == null ? "air" : "runway");
      const pos = ll(st.G, [st.x, st.y]);
      return { lat: pos.lat, lon: pos.lon, h: P.h, hdg: st.hdg ?? P.hdg, v: st.v };
    }
    const G = st.G, path = st.path, L = p.spec?.L || 38;
    // the drawn time: about the delay behind, faster where nothing moves, never past the last reading (braking
    // towards it: a hold until the next comes)
    // (rolling out fast on a runway after landing and the next reading not there yet: on along the runway, braking,
    // instead of holding on the runway)
    // (the landing played on after the readings stopped (see coast): its own way and speeds, at real time)
    if (st.coast) {
      st.tau = Math.min(last.t, st.tau + dt);
      if (st.tau >= last.t - 1e-6) st.coast.done = true;
    } else {
      if (st.landed && !last.soft && last.v > 13 && st.tau > last.t - 1.5 && G.cls[st.end.pt.e] === 3) rollOn(st, G, Math.max(13, last.v - 6));
      const D = st.catchUp ? 0 : clamp(1.6 * (st.gap ?? 4) + (st.age ?? 1) + 3, 5, 30), d = T - st.tau;
      const still = sAt(st, st.tau + 1.5) - sAt(st, st.tau) < 0.05;
      // (after landing gently: the drawn time at least 0.75 of real time and changing slowly, the roll-out a little
      // longer than the real one, no sudden braking)
      const want = clamp(1 + (d - D) / 6, st.catchUp ? 0.9 : st.landed ? 0.75 : 0.6, still ? 6 : st.catchUp ? 1.6 : st.landed ? 1.05 : 1.35), rr = st.landed ? 0.1 : 0.4;
      st.r = still ? want : st.r + clamp(want - st.r, -rr * dt, rr * dt);
      // (standing at the last reading: on in time at the same place, the delay worked off unseen; a reading moving on
      // from there gets its time after the drawn one, see reading)
      const standing = last.v < 0.5, cap = standing ? Infinity : Math.max(0, (last.t - st.tau) / 1.5), goal = Math.min(st.r, cap);
      st.re = goal < st.re ? goal : Math.min(goal, st.re + 0.6 * dt);
      if (still) st.re = goal;
      st.tau = Math.min(standing ? T : last.t, st.tau + st.re * dt);
    }
    const s = Math.max(st.s, sAt(st, st.tau)), k = keyAt(st, st.tau);
    st.v = dt > 0 ? (s - st.s) / dt : 0;
    st.s = s;
    // (the corners rounded by the aircraft's size: a turn's radius about 23 m for an A320, 35 m for a wide body)
    const w = clamp(0.6 * L, 12, 35);
    // (on a runway the centreline itself, the rounding let go over the first 50 m after it came onto the runway: lined
    // up and rolling, nose and wheels on the line, whatever the size of the aircraft)
    const raw = at(path, s), onRw = rwDist(G, raw[0], raw[1]) < 3;
    // (and turning off it the rounding back over the rounding's reach before the way leaves the runway, so the turn off
    // begins on the runway as the turn onto it ends there: an exit's corner rounded, the place the same either side of
    // where it leaves. Before, the rounding came back only after it had left, over 40 m: the corner itself was drawn
    // unrounded, a kink the nose turned through at its limit, 28 degrees off its way for a second at a rapid exit)
    if (onRw && st.rwS == null) st.rwS = s;
    else if (!onRw && st.rwS != null) st.rwS = null;
    const sOff = st.rwS != null ? leaveAt(G, path, s, w + 25) : null;
    const place = (u) => {
      const a = smoothAt(path, u, w, !!st.ext);
      if (st.rwS == null) return a;
      const b2 = at(path, u), f = smooth(0, 50, u - st.rwS) * (sOff != null ? smooth(0, w, sOff - u) : 1);
      return [a[0] + (b2[0] - a[0]) * f, a[1] + (b2[1] - a[1]) * f];
    };
    const q = place(s);
    // (a step much longer than its speed, the way ahead changed under it (a reading extended or cut it, within the
    // rounding's reach): only the step its speed makes, the rest taken in as an offset fading over a second)
    // (any step off the way it was going (beyond what a turn of 8 m radius makes): the rounded way moved under it as a
    // reading extended or cut the way within the rounding's reach; that part is taken in as an offset, so the drawn
    // way has no corner)
    const ds = Math.abs(st.v) * dt;
    if (st.qr && dt > 0) {
      const ex = st.qr[0] + (st.qv?.[0] || 0) * dt, ey = st.qr[1] + (st.qv?.[1] || 0) * dt, vv = Math.hypot(st.qv?.[0] || 0, st.qv?.[1] || 0);
      let jx = 0, jy = 0;
      if (ds < 0.005) {
        // (standing: it does not move at all, whatever the rounded way does)
        jx = q[0] - st.qr[0]; jy = q[1] - st.qr[1];
      } else if (st.qPath !== path) {
        // (the way changed under it this frame (a reading made it longer, or cut it): the rounded place moved with it,
        // along it too; all of that taken in, the aircraft goes on as it went)
        jx = q[0] - ex; jy = q[1] - ey;
      } else {
        // (moving: sideways only, along the way a change is a change of speed)
        const ux = vv > 0 ? st.qv[0] / vv : 0, uy = vv > 0 ? st.qv[1] / vv : 0, al = (q[0] - ex) * ux + (q[1] - ey) * uy;
        const dx = q[0] - ex - al * ux, dy = q[1] - ey - al * uy, lim = 0.05 + (vv * vv * dt * dt) / 16;
        if (Math.hypot(dx, dy) > lim && vv > 0.3) { jx = dx; jy = dy; }
      }
      if (jx || jy) { st.jx = (st.jx || 0) - jx; st.jy = (st.jy || 0) - jy; }
      st.qv = ds < 0.005 ? st.qv || [0, 0] : [(q[0] - jx - st.qr[0]) / dt, (q[1] - jy - st.qr[1]) / dt];
    } else st.qv = [0, 0];
    st.qr = q; st.qPath = path;
    // (the offset fades as it moves on, over about 10 m of its way: standing it stays where it is)
    if (st.jx || st.jy) { const k2 = st.rwS != null ? Math.exp(-ds / 3 - dt) : Math.exp(-ds / 10); st.jx *= k2; st.jy *= k2; if (Math.hypot(st.jx, st.jy) < 0.01) st.jx = st.jy = 0; }
    st.x = q[0] + (st.jx || 0); st.y = q[1] + (st.jy || 0);
    // (the offset from where it was drawn when the network took it, fading out)
    let qx = st.x, qy = st.y;
    if (st.oAt != null) {
      const f = clamp((nowMs - st.oAt) / (st.oDur || 3000), 0, 1), kk = 1 - f * f * (3 - 2 * f);
      qx += st.ox * kk; qy += st.oy * kk;
      if (f >= 1) st.oAt = null;
    }
    // its heading: along the rounded way (no corner, no lag behind the turn), at most 30 degrees a second; pushed back
    // the other way round; standing at a stand it turns to the stand's heading, lined up to the runway's. And the nose
    // wheel's angle for that turn: atan(wheelbase / radius), the wheelbase about 0.36 of the length (st.steer, degrees,
    // + to the right)
    // (pushed back, or creeping (under 1.5 m/s) with the way turning back on it (over 120 degrees off the nose), never
    // quicker than the way it moves allows: a turning radius of half its length (22 m for an A321, 25 at most), so a
    // pushback's way doubling back under it or scatter around a standing reading cannot spin it round; taxiing the
    // rounded way's own radius holds. Standing it turns only onto its stand, to set a small error right, or in its
    // first half minute)
    // (the way it moves as drawn: along the rounded way at its speed, and the offsets fading (from where it was drawn
    // when the network took it, a step of the rounded way) as they move it sideways: taken from the rounded way alone
    // the nose kept the way's heading while the aircraft slid across to it, up to 40 degrees off its motion for seconds)
    const nk = K[Math.min(K.length - 1, st.ki + 1)];
    let hd = st.hdg ?? P.hdg;
    const rMin = clamp(0.5 * L, 6, 25), byWay = (Math.abs(st.v) * dt) / rMin / R;
    const O = [qx - q[0], qy - q[1]], oV = st.oPrev && dt > 0 ? [(O[0] - st.oPrev[0]) / dt, (O[1] - st.oPrev[1]) / dt] : [0, 0];
    st.oPrev = O;
    st.steer = 0;
    // (not while the readings say it stands: a standing aircraft moved across to scattered readings is set right, not
    // driven, and turning its nose with that spun it round at a stand, IBE07LL at VIE)
    if (st.v > 0.3 || (Math.hypot(oV[0], oV[1]) > 0.5 && b.gs > 2)) {
      const a0 = place(s - 2), a1 = place(s + 2), al = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1, tv = path.len - s > 1 ? Math.max(0, st.v) / al : 0;
      const ok = b.gs > 2 || st.v > 2, mx = (a1[0] - a0[0]) * tv + (ok ? oV[0] : 0), my = (a1[1] - a0[1]) * tv + (ok ? oV[1] : 0);
      const t2 = Math.hypot(mx, my) > 0.3 ? bearingXY([0, 0], [mx, my]) : null;
      const want2 = t2 == null ? hd : nk?.rev ? t2 + 180 : t2, lim = nk?.rev || (st.v < 1.5 && Math.abs(wrap(want2 - hd)) > 120) ? Math.min(30 * dt, byWay) : 30 * dt;
      hd += clamp(wrap(want2 - hd), -lim, lim);
      const b0 = bearingXY(place(s - 4), a0), b1 = bearingXY(a1, place(s + 4)), k = (wrap(b1 - b0) * R) / 6;
      st.steer = clamp((Math.atan(0.36 * L * k) / R) * (nk?.rev ? -1 : 1), -70, 70);
    } else {
      const atEnd = path.len - s < 15, fresh = nowMs - (st.bornAt ?? -1e9) < 30000;
      const turnTo = (h2) => { const e = wrap(h2 - hd); if (fresh || Math.abs(e) < 20) hd += clamp(e, -10 * dt, 10 * dt); };
      if (k.stand?.hd >= 0 && atEnd) hd += clamp(wrap(k.stand.hd - hd), -10 * dt, 10 * dt);
      else if (k.line != null) turnTo(k.line);
    }
    st.hdg = (hd + 360) % 360;
    const pos = ll(G, [qx, qy]);
    p.free = { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v, T, ve: st.v * Math.sin(st.hdg * R), vn: st.v * Math.cos(st.hdg * R), vz: 0, om: 0 };
    p.old = null;
    // (the keys long passed are let go)
    if (st.ki > 40) { st.keys = K.slice(st.ki - 5); st.ki = 5; }
    return { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v };
  }
  // a place on the ground put onto the airport's network (within tol metres), for the route drawn on the map; null
  // without one
  // a place on the ground put onto a runway's centreline (within tol metres); null when no runway is that near
  function runwayLL(icao, lat, lon, tol = 40) {
    const G = graphOf(icao);
    if (!G) return null;
    const [x, y] = xy(G, lat, lon);
    let best = null, bd = tol;
    for (let i = Math.floor((x - tol) / G.C); i <= Math.floor((x + tol) / G.C); i++) for (let k = Math.floor((y - tol) / G.C); k <= Math.floor((y + tol) / G.C); k++)
      for (const id of G.grid.get(i + ":" + k) || []) {
        const e = G.edges[id];
        if (e.k !== 2) continue;
        const ax = G.x[e.a], ay = G.y[e.a], t = clamp(((x - ax) * e.ux + (y - ay) * e.uy) / e.len, 0, 1), qx = ax + e.ux * e.len * t, qy = ay + e.uy * e.len * t, d = Math.hypot(x - qx, y - qy);
        if (d < bd) { bd = d; best = [qx, qy]; }
      }
    return best ? ll(G, best) : null;
  }
  function snapLL(icao, lat, lon, tol = 40) {
    const G = graphOf(icao);
    if (!G) return null;
    const [x, y] = xy(G, lat, lon), q = snap(G, x, y, tol);
    return q ? ll(G, [q.x, q.y]) : null;
  }
  // (how far behind real time it is drawn, in seconds; 0 when the network does not have it)
  const delay = (p, T) => (p.gr?.active ? Math.max(0, T - p.gr.tau) : 0);
  // (read only, for the departure's sounds in flying along: the network's edge nearest a place, its kind and name)
  function edgeAt(icao, lat, lon, tol = 35) {
    const G = graphOf(icao);
    if (!G) return null;
    const [x, y] = xy(G, lat, lon), q = snap(G, x, y, tol);
    return q ? { cls: G.cls[q.e], ref: G.edges[q.e].ref, d: q.d } : null;
  }
  // (the landing played on, see coast: null when it is not, else { done (stopped at the end of it), exit (the way's
  // name, "exit" without one, "" on the runway) })
  const coastOf = (p) => (p.gr?.active && p.gr.coast ? p.gr.coast : null);
  return { reading, step, graphOf, snapLL, runwayLL, delay, edgeAt, coast, coastOf, _graphs: graphs };
}
