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
  const adj = Array.from({ length: N }, () => []), edges = [];
  for (let i = 0; i < j.e.length; i += 3) {
    const a = j.e[i], b = j.e[i + 1], k = j.e[i + 2], len = Math.hypot(x[b] - x[a], y[b] - y[a]);
    if (len < 0.05) continue;
    const id = edges.length;
    edges.push({ a, b, k, len, ux: (x[b] - x[a]) / len, uy: (y[b] - y[a]) / len });
    adj[a].push([b, id]); adj[b].push([a, id]);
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
  return { icao: j.icao, lat: j.lat, lon: j.lon, kx: 111320 * Math.cos(j.lat * R), x, y, adj, edges, grid, C, stands, holds: new Set(j.h || []) };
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

// the shortest way along the network from a point on one edge to a point on another, as a list of places; no
// U-turn at a node (a turn of more than 110 degrees), and leaving the start in the direction `dir` when it is given
// (+1 towards the edge's b, -1 towards a). A* over (node, the node it came from). null when there is none
export function route(G, from, to, dir = 0) {
  const ef = G.edges[from.e], et = G.edges[to.e], X = G.x, Y = G.y;
  if (from.e === to.e && (dir === 0 || Math.sign(to.t - from.t) === dir || to.t === from.t)) return [[from.x, from.y], [to.x, to.y]];
  const goal = new Map([[et.a, et.len * to.t], [et.b, et.len * (1 - to.t)]]);
  const h = (n) => Math.hypot(X[n] - to.x, Y[n] - to.y);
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
  if (dir >= 0) push(ef.b, -2, null, ef.len * (1 - from.t));
  if (dir <= 0) push(ef.a, -3, null, ef.len * from.t);
  let found = null, foundG = Infinity, n0 = 0;
  while (heap.length && n0++ < 200000) {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; down(0); }
    const [f, g, n, p] = top;
    if (g > dist.get(n + "," + p)) continue;
    if (f > foundG) break;
    if (goal.has(n)) {
      // (reaching the goal edge from this end, without turning back on the edge it came in on)
      const gg = g + goal.get(n), other = n === et.a ? et.b : et.a;
      if (p !== other && gg < foundG) { foundG = gg; found = [n, p]; }
    }
    const pdx = p >= 0 ? X[n] - X[p] : p === -2 ? ef.ux : -ef.ux, pdy = p >= 0 ? Y[n] - Y[p] : p === -2 ? ef.uy : -ef.uy, pl = Math.hypot(pdx, pdy) || 1;
    for (const [m, id] of G.adj[n]) {
      if (m === p) continue;
      const e = G.edges[id], dx = X[m] - X[n], dy = Y[m] - Y[n], l = Math.hypot(dx, dy) || 1;
      if ((pdx * dx + pdy * dy) / (pl * l) < Math.cos(110 * R)) continue;
      push(m, n, p, g + e.len);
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
  return [[from.x, from.y], ...nodes.map((m) => [X[m], Y[m]]), [to.x, to.y]];
}

// on from a point along the network in direction (ux, uy) for len metres, at every node the way that turns least
// (leave: after landing, off the runway at the first way that leaves it within 45 degrees of ahead (a rapid exit, the
// one taken at roll-out speed), not on along the runway)
function onward(G, at, ux, uy, len, leave = false) {
  const e = G.edges[at.e], fwd = e.ux * ux + e.uy * uy >= 0, pts = [];
  let onRunway = e.k === 2;
  // (pts.forks: how far on each fork lies, where the way guessed here may not be the one it takes)
  const forks = (pts.forks = []);
  let n = fwd ? e.b : e.a, p = fwd ? e.a : e.b, left = len - Math.hypot(G.x[n] - at.x, G.y[n] - at.y);
  pts.push([G.x[n], G.y[n]]);
  while (left > 0 && pts.length < 200) {
    const dx = G.x[n] - G.x[p], dy = G.y[n] - G.y[p], l = Math.hypot(dx, dy) || 1;
    let best = null, bc = Math.cos(70 * R), bestK = -1, off = null, oc = Math.cos(45 * R), ways = 0;
    for (const [m, id] of G.adj[n]) {
      if (m === p) continue;
      const mx = G.x[m] - G.x[n], my = G.y[m] - G.y[n], ml = Math.hypot(mx, my) || 1, c = (dx * mx + dy * my) / (l * ml);
      if (c > Math.cos(70 * R) && G.edges[id].k !== 3) ways++;
      if (c > bc) { bc = c; best = m; bestK = G.edges[id].k; }
      if (leave && onRunway && G.edges[id].k !== 2 && c > oc) { oc = c; off = m; }
    }
    if (off != null) { best = off; bestK = 0; }
    if (ways >= 2) forks.push(len - left);
    if (best == null) break;
    onRunway = bestK === 2;
    left -= Math.hypot(G.x[best] - G.x[n], G.y[best] - G.y[n]);
    p = n; n = best;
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
  function reading(p, b, nowMs) {
    const g = p.gr;
    if (b.air) { if (g) { g.active = false; g.landed = false; } return; }
    const G = graphOf(p.near?.icao);
    if (!G) return;
    if (g?.landed && b.gs < 15) g.landed = false;
    if (runwayHas(p, b)) { if (g?.active) handOff(p, nowMs, "runway"); return; }
    const [rx, ry] = xy(G, b.lat, b.lon), moving = b.gs > 2;
    const hit = snap(G, rx, ry, 60, moving ? b.trk : null);
    const st = p.gr || (p.gr = { active: false, off: 0, lost: 0 });
    if (!hit) {
      // (far off the network: once may be the scatter, twice running is believed (a tow to a hangar, a taxiway OSM
      // lacks): the aircraft is then moved freely, blended from where it is drawn)
      if (++st.off >= 2 && st.active) handOff(p, nowMs, "off");
      return;
    }
    st.off = 0;
    // (standing, and the reading close by: it stays where it is, no shuffling about)
    if (st.active && st.v < 0.3 && b.gs < 1.5 && Math.hypot(rx - st.x, ry - st.y) < 30) { st.t0 = b.t0; st.gs = 0; return; }
    // a stand next to a slow reading
    let stand = null;
    if (b.gs < 1.5) {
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
    if (st.active && st.G === G && st.path && !(stand && st.stand?.n !== stand.n)) {
      const q = project(st.path, hit.x, hit.y, Math.max(0, st.s - (b.gs < 1.5 ? 150 : 40)), st.path.len);
      const fork = (st.forks || []).find((f) => f > st.sTo + 1) ?? Infinity;
      if (q.d < 25 && (q.s <= fork + 5 || q.d <= hit.d + 10)) {
        // (standing (under 1 kt), not at a stand nor on a runway: it brakes to a stop where it is, within a few
        // seconds, instead of rolling on to where the reading lies; it catches up once the readings move again)
        const halt = b.gs < 0.5 && !stand && G.edges[hit.e].k !== 2;
        Object.assign(st, { sTo: halt ? st.s + (st.v * st.v) / 4 : Math.max(st.s, q.s), t0: b.t0, gs: b.gs, stop: b.gs < 1.5, exit: false });
        lineUp(st, G, hit.e, b);
        return;
      }
    }
    // (a stop read close by but off the way planned, or behind it: it stops where it is, it does not turn round)
    if (st.active && st.G === G && b.gs < 1.5 && !stand && Math.hypot(hit.x - st.x, hit.y - st.y) < 80) {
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
      }
    }
    // (taken over: it starts where the reading is (or at its stand), moved there from where it is drawn over three
    // seconds; no way to find between two places that may both be off)
    if (!from) from = stand ? snap(G, G.x[stand.n], G.y[stand.n], 2) || hit : hit;
    // where it goes: the reading's place, or that stand
    const to = stand ? snap(G, G.x[stand.n], G.y[stand.n], 2) || hit : hit;
    let pts = route(G, from, to, dir);
    // (a way much longer than the straight line is no way it took: close by and slow, the reading is scatter and is
    // left out; else the network cannot explain it, and the reading is followed freely)
    const straight = Math.hypot(to.x - from.x, to.y - from.y), tooLong = (q) => !q || makePath(q).len > 2.5 * straight + 100;
    // (it went on past a junction the other way than the reading shows: the way from that junction instead, and it
    // moves across onto it over three seconds, keeping the distance it has come; no turning round)
    let skip = 0;
    if (tooLong(pts) && dir !== 0) {
      const back = route(G, from, to, -dir);
      const j = back && back.length > 2 ? Math.hypot(back[1][0] - from.x, back[1][1] - from.y) : Infinity;
      if (!tooLong(back) && j <= 40 && from.e !== to.e) { pts = back.slice(1); skip = j; }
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
    if (!pts) return;
    st.lost = 0;
    // (and on beyond it the way it moves, for where it looks and where it rolls before the next reading)
    const ux = Math.sin(b.trk * R), uy = Math.cos(b.trk * R), sTo = makePath(pts).len;
    let forks = [];
    if (!stand) { const on = onward(G, to, ux, uy, moving ? 300 : 60); forks = on.forks.map((f) => sTo + f); pts = pts.concat(on); }
    const path = makePath(pts);
    // (standing on a runway: lined up, facing along it the way the reading faces)
    if (!stand) lineUp(st, G, to.e, b); else st.lineHd = null;
    const wasActive = st.active;
    // (standing mid-taxi: brakes to a stop where it is, as above; at a stand or on a runway it rolls there)
    const halt = wasActive && b.gs < 0.5 && !stand && G.edges[to.e].k !== 2 && skip === 0 && !anchor;
    const drawnAt = st.active ? [st.x + (st.oAt != null ? st.ox : 0), st.y + (st.oAt != null ? st.oy : 0)] : null;
    Object.assign(st, { active: true, G, path, s: 0, sTo: halt ? Math.min(sTo, (st.v * st.v) / 4) : sTo, forks, t0: b.t0, gs: b.gs, stop: b.gs < 1.5, stand, standHd: stand && stand.hd >= 0 ? stand.hd : null, exit: false,
      reverse: false });
    if (skip > 0 && drawnAt) {
      st.s = Math.min(path.len, skip); st.sTo = Math.max(st.sTo, st.s);
      const q = at(path, st.s); st.ox = drawnAt[0] - q[0]; st.oy = drawnAt[1] - q[1]; st.oAt = nowMs; st.oDur = 3000; st.x = q[0]; st.y = q[1];
    }
    if (anchor && drawnAt) {
      const q = at(path, 0); st.ox = drawnAt[0] - q[0]; st.oy = drawnAt[1] - q[1]; st.oAt = nowMs; st.oDur = 5000; st.x = q[0]; st.y = q[1];
    }
    if (!wasActive) {
      st.v = p.free?.v ?? 0; st.hdg = p.hdg; const q = at(path, 0); st.x = q[0]; st.y = q[1];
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
      // (rolled out after landing, slow now: the network takes over from where the runway logic left it, on to the
      // next exit ahead)
      if (!b.air && p.rw?.mode === "out" && p.pose && (p.fol?.v ?? 99) < 12) {
        const G = graphOf(p.near?.icao);
        if (G) {
          const [px, py] = xy(G, p.pose.lat, p.pose.lon), from = snap(G, px, py, 30, p.hdg);
          if (from) {
            const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R), on = onward(G, from, ux, uy, 900, true), pts = [[from.x, from.y], ...on];
            const v = p.fol?.v ?? 10, path = makePath(pts);
            p.gr = { active: true, G, path, s: 0, sTo: 0, forks: on.forks, t0: T, gs: Math.min(v, 8), stop: false, stand: null, standHd: null, reverse: false, v, hdg: p.hdg, x: from.x, y: from.y, off: 0, lost: 0, exit: true, landed: true };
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
    // readings are seldom, and on the network it cannot wander off; a stop is held where it was read)
    const age = Math.max(0, T - st.t0), ahead = st.stop ? 0 : st.gs * 30 * (1 - Math.exp(-age / 30));
    // (not past the next fork beyond the last reading before a reading shows which way: run past it, the other way
    // would mean going back across)
    const fork = (st.forks || []).find((f) => f > st.sTo + 1) ?? Infinity;
    const sT = Math.min(clamp(st.sTo + ahead, 0, path.len), Math.max(st.sTo, fork));
    // (after landing, slowing to taxiing speed and turning off at the next exit)
    const err = sT - st.s;
    let vDes = st.stop ? Math.min(12, Math.sqrt(2 * 2 * Math.max(0, err))) : clamp(st.gs + 0.08 * err, 0, Math.min(15, st.gs + 6));
    if (st.exit) vDes = Math.min(vDes, 10);
    if (fork < Infinity && !st.stop) vDes = Math.min(vDes, Math.sqrt(2 * 1.2 * Math.max(0, Math.max(st.sTo, fork) - st.s)));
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
      hd += wrap(want - hd) * Math.min(1, dt * 3);
    } else if (st.standHd != null && st.s > path.len - 15) hd += clamp(wrap(st.standHd - hd), -10 * dt, 10 * dt);
    else if (st.lineHd != null) hd += clamp(wrap(st.lineHd - hd), -10 * dt, 10 * dt);
    st.hdg = (hd + 360) % 360;
    const pos = ll(G, [qx, qy]);
    p.free = { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v, T, ve: st.v * Math.sin(st.hdg * R), vn: st.v * Math.cos(st.hdg * R), vz: 0, om: 0 };
    p.old = null;
    return { lat: pos.lat, lon: pos.lon, h: 0, hdg: st.hdg, v: st.v };
  }
  return { reading, step, graphOf, _graphs: graphs };
}
