// Trams, buses and the U-Bahn moving over the map, where the timetable says they are right now. Each trip runs from
// stop to stop along its line's real course (data/<city>/transit2.json, cut from the operator's GTFS by
// scripts/transit.py); between two stops it moves at an even pace. Drawn straight onto the map's own WebGL canvas, so
// they glide at the screen's pace without the map placing its symbols again:
// - at every distance: the line's badge riding along (71, D, U3), thinned out far away
// - close up also: a model of the vehicle at its real size, every part following the track, so a tram bends in a curve

const KIND = { 0: "tram", 1: "metro", 2: "rail", 3: "bus" };
const R = Math.PI / 180;
const MODELS_FROM = 16.6, DETAIL_FROM = 17.4;   // (the models from here, their bogies, wheels and roof gear from there)
// Austria's trains (site/trains.mjs: their models and which type runs where), with this deploy's version
const TRAINS = await import(new URL("./trains.mjs" + new URL(import.meta.url).search, import.meta.url).href);

// (Wien asks its readings with liveFor, rows of departures at stops; a city whose real time the browser fetches from
// the operator itself (site/rt.mjs) gives feed instead: it answers for the trips in view with how late each runs or
// where it is. lat: the latitude its metres are measured at; anyLine: its line numbers are not Wien's, so no line
// gets a Wien vehicle type; city: whose fleet it runs (see LIVERY: its own colours and models; none, Wien's);
// paceEvery/paceFresh/paceMin: how often it asks, in ms)
export function startVehicles(map, maplibregl, T, { colour, now, onTap, beforeId, paused, liveFor, feed = null, byTimetable = () => false, fps = "30", lifted = () => true,
  lat = 48.2, anyLine = false, city = null, paceEvery: pace0 = 120000, paceFresh: fresh0 = 25000, paceMin = 30000,
  layer = "vehicles", keyBase = 0, minZoom = 13, farZoom = minZoom, trains = false, keep: drawnAt = null, nowMs = Date.now,
  dayBit = (d) => 1 << d }) {
  // (dayBit: the bit a trip's mask must have on the day d, today's or yesterday's weekday; the page gives Sunday's on a
  // public holiday, see svcBit in app.js. The day itself stays the weekday in the trips' keys)
  // (layer: the names of its map layers, layer, layer-top and layer-badges, so a second set can run beside the first:
  // the trains (site/rail.mjs) beside a city's Öffis; keyBase: added to the pattern's number in its trips' keys, so the
  // keys of the two never meet; minZoom: from which zoom it draws, the trains from further out; farZoom: from which
  // zoom the patterns marked far (the long-distance trains, p.far) are drawn already, as small badges only)
  const lowest = Math.min(minZoom, farZoom);
  let fpsMode = fps;   // "30": about 30 frames a second, "60": every frame the screen shows, "eco": fewer far out
  const ky = 110540, kx = 111320 * Math.cos(lat * R);
  // (metres per degree of longitude where a vehicle is: the trains run from Sicily to the North Cape, so theirs is
  // their own latitude's (in Hamburg 13 % less than at lat 47.6, their set's); a city's set keeps its one latitude.
  // kx alone where a longitude itself is multiplied (a grid's cells): there one value for all)
  const kxAt = trains ? (y) => 111320 * Math.cos(y * R) : () => kx;
  // per pattern: distance along its shape at every shape point and at every stop, and its bounding box
  const prep = (p) => {
    const cum = [0];
    for (let i = 1; i < p.g.length; i++) cum.push(cum[i - 1] + Math.hypot((p.g[i][0] - p.g[i - 1][0]) * kxAt((p.g[i][1] + p.g[i - 1][1]) / 2), (p.g[i][1] - p.g[i - 1][1]) * ky));
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of p.g) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const route = p.route || T.routes[p.r], line = route[0], kind = KIND[route[1]] || "bus";
    const c = hexRgb(colour(line, route[2], kind));
    // (a train's own stops (sr: [name, lon, lat] per stop) and where it goes (dest: its headsign, as a train leaving
    // Austria is cut one stop past the border), see site/rail.mjs)
    return { ...p, dest: p.dest || stopOf(p, p.s.length - 1)[0], cum, at: p.gi.map((i) => cum[i]), box: [w, s, e, n], kind, line, hex: colour(line, route[2], kind, p), c,
             starts: p.t.map((t) => t[0]), span: p.o[p.o.length - 1], anyLine, fleet: LIVERY[city]?.[kind] || null,
             // (a train moved to another platform at some stops, see scripts/rail.py platforms: [metres along, metres
             // to the left of its course])
             lat: p.lo?.length ? p.lo.map(([k, o]) => [cum[p.gi[k]], o]) : null, rev: trains ? turnsOf(p.g, cum, p.gi.map((i) => cum[i])) : null };
  };
  // (a train's course turning back on itself at a stop (within 30 m), where it reverses at a terminus in its track (scripts/rail_osm.py
  // Throats): the metres along it of each such point, see trackAt)
  function turnsOf(g, cum, stops) {
    const out = [];
    for (let i = 1; i < g.length - 1; i++) {
      const k = kxAt(g[i][1]), ax = (g[i][0] - g[i - 1][0]) * k, ay = (g[i][1] - g[i - 1][1]) * ky, bx = (g[i + 1][0] - g[i][0]) * k, by = (g[i + 1][1] - g[i][1]) * ky;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la > 1e-6 && lb > 1e-6 && (ax * bx + ay * by) / (la * lb) < -0.8 && stops.some((s) => Math.abs(s - cum[i]) < 30)) out.push(cum[i]);
    }
    return out.length ? out : null;
  }
  // a stop of a pattern: [name, lon, lat]
  const stopOf = (p, i) => (p.sr ? p.sr[i] : T.stops[p.s[i]]);
  // (P: by the pattern's number; the trains' patterns come in later, region by region, at their own numbers from the
  // build, so a trip's key stays the same whatever was loaded first: P may have holes)
  const P = T.patterns.map(prep);
  // which shape points lie in a tunnel: within 15 m of a tunnel way from OpenStreetMap (a grid over their segments)
  const cell = 0.002, grids = {};
  // a vehicle only counts tunnels of its own kind (a tram above a U-Bahn tunnel stays on the street)
  const TUNNEL_KIND = { metro: "subway", tram: "tram", rail: "rail" };
  for (const [kind, ways] of Object.entries(Array.isArray(T.tunnels) ? { subway: T.tunnels } : T.tunnels || {})) {
  const grid = grids[kind] = new Map();
  for (const w of ways) for (let i = 1; i < w.length; i++) {
    const [a, b] = [w[i - 1], w[i]];
    for (let gx = Math.floor(Math.min(a[0], b[0]) / cell); gx <= Math.floor(Math.max(a[0], b[0]) / cell); gx++)
      for (let gy = Math.floor(Math.min(a[1], b[1]) / cell); gy <= Math.floor(Math.max(a[1], b[1]) / cell); gy++) {
        const k = gx + ":" + gy; (grid.get(k) || grid.set(k, []).get(k)).push(a, b);
      }
  }
  }
  const inTunnel = ([x, y], kind) => {
    const segs = grids[TUNNEL_KIND[kind]]?.get(Math.floor(x / cell) + ":" + Math.floor(y / cell));
    if (!segs) return false;
    const kx = kxAt(y);
    for (let i = 0; i < segs.length; i += 2) {
      const ax = (segs[i][0] - x) * kx, ay = (segs[i][1] - y) * ky, bx = (segs[i + 1][0] - x) * kx, by = (segs[i + 1][1] - y) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      if (Math.hypot(ax + dx * t, ay + dy * t) < 30) return true;
    }
    return false;
  };
  // per pattern: the stretches underground as [from, to] in metres along it. The timetable's course does not lie
  // exactly on the tunnels from OpenStreetMap, so gaps under 150 m are closed and stretches under 80 m dropped: a
  // train is either underground or not, and does not flicker between the two
  const underOf = (p) => {
    // a train: its tunnels in metres along it, from the build (site/rail.mjs)
    if (p.um) { p.under = p.um; return; }
    // on OpenStreetMap's own line: its tunnels as its own ways are tagged (not another line's crossing beneath it)
    if (p.m) { p.under = (p.u || []).map(([a, b]) => [p.cum[a] - 5, p.cum[b] + 5]); return; }
    if (!TUNNEL_KIND[p.kind]) return;
    const runs = [];
    p.g.forEach((pt, i) => {
      if (!inTunnel(pt, p.kind)) return;
      const last = runs[runs.length - 1], d = p.cum[i];
      if (last && d - last[1] < 150) last[1] = d; else runs.push([d, d]);
    });
    p.under = runs.filter(([a, b]) => b - a >= 80).map(([a, b]) => [a - 20, b + 20]);
  };
  for (const p of P) underOf(p);
  // (p.open: where a course mapped as in a tunnel runs up on a deck under a roof, see vroof below: not underground)
  const underAt = (p, d) => !!p.under?.some(([a, b]) => d >= a && d <= b) && !p.open?.some(([a, b]) => d >= a && d <= b);
  // up on a viaduct (scripts/viaducts.py): per U-Bahn pattern its height every 10 m along it, near a viaduct's middle
  // the height of that middle there. The middles come with their ramps (a height per point, down to the ground or
  // to a tunnel's portal), so the trains climb exactly on the ramps that are drawn
  const vcell = 0.0004, vgrid = new Map();
  for (const [hs, f, roofed] of T.viaducts?.rail || []) {
    let x = 0, y = 0, px = null, py = null, ph = 0;
    for (let i = 0; i < f.length; i += 2) {
      x = i ? x + f[i] : f[i]; y = i ? y + f[i + 1] : f[i + 1];
      const ax = x / 1e6, ay = y / 1e6, h = typeof hs === "number" ? hs : hs[i / 2];
      if (px != null) for (let gx = Math.floor(Math.min(px, ax) / vcell) - 1; gx <= Math.floor(Math.max(px, ax) / vcell) + 1; gx++)
        for (let gy = Math.floor(Math.min(py, ay) / vcell) - 1; gy <= Math.floor(Math.max(py, ay) / vcell) + 1; gy++) {
          const k = gx + ":" + gy; (vgrid.get(k) || vgrid.set(k, []).get(k)).push([px, py, ax, ay, ph, h, !!roofed?.some(([a, b]) => i / 2 > a && i / 2 <= b)]);
        }
      px = ax; py = ay; ph = h;
    }
  }
  // (vroof: the deck there lies under a roof, as the U1 in the Reichsbrücke: a stretch of it is mapped as a tunnel, and
  // the train is up on the deck all the same)
  let vroof = false;
  // (dx, dy: the train's direction there; a viaduct across it, as the U6's embankment over the U4 at Längenfeldgasse,
  // is not its own)
  const viaductAt = (x, y, ux = 0, uy = 0) => {
    let best = 0, bd = 7;
    vroof = false;
    for (const [ax, ay, bx, by, h0, h1, roof] of vgrid.get(Math.floor(x / vcell) + ":" + Math.floor(y / vcell)) || []) {
      const dx = (bx - ax) * kx, dy = (by - ay) * ky, l2 = dx * dx + dy * dy;
      if ((ux || uy) && l2 > 0.01 && Math.abs(dx * ux + dy * uy) / Math.sqrt(l2) < 0.75) continue;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * kx * dx + (y - ay) * ky * dy) / l2)) : 0;
      const d = Math.hypot((ax - x) * kx + dx * t, (ay - y) * ky + dy * t);
      if (d < bd) { bd = d; best = h0 + (h1 - h0) * t; vroof = roof; }
    }
    return best;
  };
  if (vgrid.size) for (const p of P) {
    if (p.kind !== "metro") continue;
    const total = p.cum[p.cum.length - 1], n = Math.ceil(total / 10) + 1, lift = new Float32Array(n);
    let any = false;
    // (on its track bed, 0.3 m above the deck; thinner where a ramp meets the ground)
    for (let i = 0; i < n; i++) { const [x, y, ddx, ddy] = shapeAt(p, i * 10), dl = Math.hypot(ddx * kx, ddy * ky) || 1, h = viaductAt(x, y, (ddx * kx) / dl, (ddy * ky) / dl); if (vroof && h > 0.05) (p.open ||= []).push([i * 10 - 10, i * 10 + 10]); if (!underAt(p, i * 10)) lift[i] = h > 0.05 ? h + 0.32 * Math.min(1, h) : 0; any ||= lift[i] > 0; }
    if (!any) continue;
    for (let i = 1; i < n; i++) lift[i] = Math.max(lift[i], lift[i - 1] - 0.5);
    for (let i = n - 2; i >= 0; i--) lift[i] = Math.max(lift[i], lift[i + 1] - 0.5);
    p.lift = lift;
  }
  // a terminus where a line turns: the patterns of the same line that leave from where this one ends (within 30 m);
  // a vehicle that arrives there waits and leaves again as the next of their trips (see vehicles())
  // (the starts looked up by line and a grid of a thousandth of a degree, 30 m and more everywhere up to 72 degrees
  // north: with Europe's trains thousands of patterns share a line's name (every S1, every RE 1), and each one compared
  // with every other of its line took a second and more on a phone for each region the trains loaded; the same next
  // ones, in the same order)
  const relink = () => {
    const C = 0.001, starts = new Map();
    P.forEach((p, i) => { const k = p.line + "|" + Math.floor(p.g[0][0] / C) + ":" + Math.floor(p.g[0][1] / C); (starts.get(k) || starts.set(k, []).get(k)).push(i); });
    P.forEach((p) => {
      const [ex, ey] = p.g[p.g.length - 1], kx = kxAt(ey);
      // (a train that goes on abroad does not end at its last stop here: it turns into nothing)
      if (p.beyond) { p.next = []; return; }
      const gx = Math.floor(ex / C), gy = Math.floor(ey / C), out = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        for (const i of starts.get(p.line + "|" + (gx + a) + ":" + (gy + b)) || []) if (Math.hypot((P[i].g[0][0] - ex) * kx, (P[i].g[0][1] - ey) * ky) < 30) out.push(i);
      }
      p.next = out.length > 1 ? out.sort((x, y) => x - y) : out;
    });
  };
  relink();
  // the next trip leaving from a pattern's last stop after a vehicle arrived there (seconds of the day), at most a
  // quarter of an hour later and at least 20 s (to turn round)
  // Each departure is taken by one arriving vehicle only, the one that arrived first: two that come in before the
  // same departure do not both wait for it (they would queue at the terminus); the later one takes the next free one.
  // (turnOf: arriving trip -> the departure it becomes; takenBy: departure -> the trip that becomes it)
  const turnOf = new Map(), takenBy = new Map();
  const successor = (p, arrive, bit, d, arrKey) => {
    const mine = turnOf.get(arrKey);
    if (mine && takenBy.get(mine.key)?.arr === arrKey) return mine;
    const cands = [];
    for (const qi of p.next) {
      const q = P[qi];
      let lo = 0, hi = q.starts.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (q.starts[mid] < arrive + 20) lo = mid + 1; else hi = mid; }
      for (let j = lo; j < q.starts.length && q.starts[j] <= arrive + 900; j++) if (q.t[j][1] & bit) cands.push({ qi, j, start: q.starts[j], key: tripKey(qi, j, d) });
    }
    cands.sort((a, b) => a.start - b.start);
    for (const c of cands) {
      const o = takenBy.get(c.key);
      if (o && o.arr !== arrKey && o.arrive <= arrive) continue;
      takenBy.set(c.key, { arr: arrKey, arrive });
      turnOf.set(arrKey, c);
      if (turnOf.size > 3000) { turnOf.clear(); takenBy.clear(); }
      return c;
    }
    turnOf.delete(arrKey);
    return null;
  };
  const rawLift = (p, d) => {
    if (!p.lift) return 0;
    const f = Math.max(0, Math.min(p.lift.length - 1, d / 10)), i = Math.floor(f), j = Math.min(i + 1, p.lift.length - 1);
    return p.lift[i] + (p.lift[j] - p.lift[i]) * (f - i);
  };
  const liftAt = (p, d) => {
    if (!p.lift || !lifted()) return 0;   // (up on the viaducts only in the detailed view, see the settings)
    const f = Math.max(0, Math.min(p.lift.length - 1, d / 10)), i = Math.floor(f), j = Math.min(i + 1, p.lift.length - 1);
    return p.lift[i] + (p.lift[j] - p.lift[i]) * (f - i);
  };
  // a point on a pattern's shape at a distance along it, with the direction of travel there
  function shapeAt(p, d) {
    d = Math.max(0, Math.min(p.cum[p.cum.length - 1], d));
    let lo = 1, hi = p.cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (p.cum[mid] < d) lo = mid + 1; else hi = mid; }
    const a = p.g[lo - 1], b = p.g[lo], u = (d - p.cum[lo - 1]) / Math.max(1e-6, p.cum[lo] - p.cum[lo - 1]), kx = kxAt(a[1]);
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l = Math.hypot(dx, dy) || 1;
    if (p.lat) {
      // on another platform's track there: moved across in full within 170 m of the stop (a whole train stands on
      // it), easing back to its own course over the 250 m beyond
      let sum = 0, wsum = 0;
      for (const [at, off] of p.lat) {
        const e = Math.abs(d - at), w = e <= 170 ? 1 : e >= 420 ? 0 : (1 - (e - 170) / 250) ** 2 * (3 - 2 * (1 - (e - 170) / 250));
        sum += w * off; wsum += w;
      }
      const o = wsum > 1 ? sum / wsum : sum;
      if (o) return [a[0] + (b[0] - a[0]) * u - (dy / l) * o / kx, a[1] + (b[1] - a[1]) * u + (dx / l) * o / ky, dx / l, dy / l];
    }
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dx / l, dy / l];
  }
  // the same for the axles of a model, which may lie past the line's ends: a vehicle's place is its middle, and every
  // line begins and ends at its first and last stop. There the line runs straight on, so a train stands whole at
  // a terminus (clamped to the end, half of its cars lay on that one point with no length)
  // A train turning back at a terminus (p.rev; mid: where its middle is): its course comes into the track and goes back
  // out the same way, so the half beyond the turning point would lie folded back over the other. That half runs
  // straight on past it instead, towards the buffers: the train stands whole in its track, and as its middle passes
  // the point it leaves the other way from the same place
  function trackAt(p, d, mid) {
    if (mid != null && p.rev) for (const r of p.rev) {
      if (Math.abs(mid - r) > 400 || (mid <= r ? d <= r : d >= r)) continue;
      const at = shapeAt(p, mid <= r ? r - 0.01 : r + 0.01);
      at[0] += at[2] * (d - r) / kxAt(at[1]); at[1] += at[3] * (d - r) / ky;
      return at;
    }
    const total = p.cum[p.cum.length - 1], over = d < 0 ? d : d > total ? d - total : 0, at = shapeAt(p, d);
    if (over) { at[0] += at[2] * over / kxAt(at[1]); at[1] += at[3] * over / ky; }
    return at;
  }

  // the clock: the city's time once a second, in between counted on, so the movement is smooth
  let base = null, baseAt = 0, checkedAt = 0;
  // (?test: the time the clock and the gliding go by, window.__vehFreezeAt when set: a browser test steps it by a
  // frame's length and sees every frame as one at that pace would have it)
  const testNow = () => (TEST && window.__vehFreezeAt ? window.__vehFreezeAt : performance.now());
  // (ahead: the time that many milliseconds from now, see glide)
  function clock(ahead = 0) {
    // (?test: window.__vehFreezeAt stops the clock there, so a browser test can look at a vehicle standing still, or
    // step it frame by frame: the city's clock is not asked again meanwhile, see testNow)
    const t = testNow();
    // (?test: window.__vehClock, { day, sec }: the timetable's moment itself, the same on every run)
    if (TEST && window.__vehClock) return { day: window.__vehClock.day, sec: window.__vehClock.sec + ahead / 1000 };
    // (set again only when the city's clock and the counted one differ by more than a second and a half: re-basing on
    // its whole seconds every second made every vehicle stand a quarter second and then lurch)
    // (checked once a second, counted from the last check: from the last re-basing, every call after the first
    // second asked the city's clock again)
    if (!base || (t - checkedAt > 1000 && !(TEST && window.__vehFreezeAt))) { checkedAt = t; const c = now(), est = base ? base.sec + (t - baseAt) / 1000 : 0; if (!base || c.day !== base.day || Math.abs(c.sec - est) > 1.5) { base = c; baseAt = t; } }
    return { day: base.day, sec: base.sec + (t + ahead - baseAt) / 1000 };
  }

  // every vehicle on its way inside the view: pattern, trip, the stop it left last and how far along its shape it is
  let live = [], pending = [];   // drawn vehicles; timetable trips in view still waiting for their real time
  const tripKey = (pi, j, d) => (pi + keyBase) * 1e6 + j * 8 + d;
  const piOf = (key) => Math.floor(key / 1e6) - keyBase;
  const TEST = new URLSearchParams(location.search).has("test");
  // (?test: the hooks on window for the city's set, on window.__trainHooks for the trains', so neither hides the other)
  const HOOK = layer === "vehicles" ? globalThis : (globalThis.__trainHooks = {});
  // how late timetable trips run, in seconds, as the Wiener Linien said for a tapped one (kept half an hour)
  const lateness = new Map();
  const tried = new Map();   // how often a trip not known yet was asked for (its next stop, then the one after)
  // where the timetable has a trip after some seconds on its way. The times are departures: a vehicle reaches each
  // stop a little before and stands there (a bus or tram 15 s, the U-Bahn 25, a train 40, at most a third of the
  // stretch before it), and drives the stretch in the time left; at the last stop it just arrives
  // (LAYOVER: how long before its departure a trip's real time is already asked for, so it is known when it leaves)
  const DWELL = { bus: 15, tram: 15, metro: 25, rail: 40 }, LAYOVER = 120;
  // how late a trip runs this many seconds after its planned start: as late as at the stop behind it until it left
  // that, as late as at the stop ahead once it leaves that one, and from the one to the other in between (the
  // timetable's times are whole minutes, so the lateness read at one stop and at the next differ by half a minute
  // as a rule: stepping from one to the other at a stop would move the vehicle by half a minute of travel)
  const lateAt = (p, L, run) => {
    if (L.k0 == null || L.ki == null) return L.sec || 0;
    const a = p.o[L.k0] + L.sec0, b = p.o[L.ki] + L.sec;
    return run >= b || b - a < 10 ? L.sec : run <= a ? L.sec0 : run - (p.o[L.k0] + (run - a) * (p.o[L.ki] - p.o[L.k0]) / (b - a));
  };
  // (how long it stands at stop k + 1 before it leaves: a train as long as its timetable says, see site/rail.mjs)
  const dwellAt = (p, k, T) => (p.w ? Math.min(p.w[k + 1] || 0, Math.max(0, T - 20)) : k + 1 < p.o.length - 1 ? Math.min(DWELL[p.kind] || 15, T / 3) : 0);
  const alongAt = (p, el) => {
    let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
    const T = p.o[k + 1] - p.o[k], D = dwellAt(p, k, T);
    const f = Math.max(0, Math.min(1, (el - p.o[k]) / Math.max(1, T - D)));
    // a train speeds up out of a station and brakes into the next (0.5 m/s² each way, the pace between as even as
    // that leaves it); the others at an even pace between stops
    if (p.w) return p.at[k] + rampAt(p.at[k + 1] - p.at[k], Math.max(1, T - D), f);
    return p.at[k] + (p.at[k + 1] - p.at[k]) * f;
  };
  // the distance covered after a fraction f of a run of L metres in T seconds, speeding up and braking at ACC (a
  // triangle where the run is too short for an even pace between)
  const ACC = 0.5;
  const rampAt = (L, T, f) => {
    if (L <= 0) return 0;
    const disc = T * T - (4 * L) / ACC, ta = disc > 0 ? (T - Math.sqrt(disc)) / 2 : T / 2, v = L / (T - ta), a = v / Math.max(1e-3, ta), t = f * T;
    if (t <= ta) return 0.5 * a * t * t;
    if (t >= T - ta) return L - 0.5 * a * (T - t) * (T - t);
    return 0.5 * a * ta * ta + v * (t - ta);
  };
  // (set by glide for each round: how far ahead of now the round looks, and how many seconds back from there a
  // vehicle new in view starts gliding; see glide)
  let roundAhead = 0, roundBack = 0.25, pendingAt = -1e9;
  // (fresh: gathered now whatever the time, for a round that starts because the view left the box: a jump, a search)
  function vehicles(view, fresh = false) {
    const { day, sec } = clock(roundAhead);
    const tnow = testNow(), out = [], heads = [];   // (heads: each one's direction of travel, for space())
    // (below minZoom only the far ones: the long-distance trains between the cities, see farZoom)
    const farOnly = map.getZoom() < minZoom;
    // the next trips that vehicles waiting at a terminus will become (not drawn twice; several waiting at one
    // terminus stand one behind the other, see space())
    const claimed = new Set();
    // the trips in view still waiting for their real time: what the next reading asks for. Gathered once a second
    // (each costs up to four looks along its course), kept in between; at once for a view somewhere else
    const gather = fresh || tnow - pendingAt >= 900;
    if (gather) { pending = []; pendingAt = tnow; }
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (!p || (farOnly && !p.far) || p.box[2] < view[0] || p.box[0] > view[2] || p.box[3] < view[1] || p.box[1] > view[3]) continue;
      const add = (q) => {
        const [x, y, hx, hy] = shapeAt(p, q.along);
        if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) return;
        // (keep: where it may be drawn at all, the trains on an island page only on the island, see app.js)
        if (drawnAt && !drawnAt(x, y)) return;
        // (q is made for this call: filled in, not copied)
        q.pi = pi; q.x = x; q.y = y; q.under = underAt(p, q.along);
        out.push(q);
        heads.push(hx, hy);
      };
      // trips of today, and of yesterday still running after midnight
      for (const [d, t] of [[day, sec], [(day + 6) % 7, sec + 86400]]) {
        const bit = dayBit(d);
        let lo = 0, hi = p.starts.length;
        // (a trip may run up to half an hour late, see lateness)
        while (lo < hi) { const mid = (lo + hi) >> 1; if (p.starts[mid] < t - p.span - 1800) lo = mid + 1; else hi = mid; }
        // (and the trips leaving in the next two minutes: a vehicle stands at its first stop before it leaves)
        for (let j = lo; j < p.starts.length && p.starts[j] <= t + LAYOVER; j++) {
          if (!(p.t[j][1] & bit)) continue;
          const key = tripKey(pi, j, d);
          // as late as the Wiener Linien say it runs, once that is known (a tapped vehicle): where it really is
          const known = lateness.get(key);
          if (!known && !byPlan()) {
            // no real time for it (yet): not drawn, but asked for at the next reading (if it is in view); one asked
            // for from a station's departures is drawn by the timetable meanwhile (its card says so)
            const el0 = t - p.starts[j];
            // (one about to leave, within two minutes: standing at its first stop, where it waits)
            if (wanted.has(key) && el0 >= -LAYOVER && el0 <= p.span) {
              const e = Math.max(0, el0);
              let kw = 0; while (kw < p.o.length - 2 && p.o[kw + 1] <= e) kw++;
              const [px, py] = shapeAt(p, alongAt(p, e));
              if (gather) pending.push({ key, pi, k: kw, x: px, y: py, t0: p.starts[j] - (t - sec), late: 0, live: false, j });
              add({ j, k: kw, along: alongAt(p, e), back: alongAt(p, Math.max(0, e - roundBack)), day: d, key, live: false, rt: false, t0: p.starts[j] - (t - sec), late: 0 });
              continue;
            }
            if (!gather || el0 < -LAYOVER || el0 > p.span) continue;
            let k0 = 0; while (k0 < p.o.length - 2 && p.o[k0 + 1] <= el0) k0++;
            // in view by the timetable now, or up to a quarter of an hour ago (a late vehicle is still back there)
            const seen = [0, 300, 600, 900].some((back) => {
              if (el0 - back < 0 && back) return false;
              const [px, py] = shapeAt(p, alongAt(p, Math.max(0, el0 - back)));
              return px >= view[0] && px <= view[2] && py >= view[1] && py <= view[3];
            });
            if (seen) { const [px, py] = shapeAt(p, alongAt(p, Math.max(0, el0))); pending.push({ key, pi, k: k0, x: px, y: py, t0: p.starts[j] - (t - sec), late: 0, live: false, j }); }
            continue;
          }
          // one model: a vehicle is a timetable trip and how late it runs. A reading only changes that number, so no
          // reading can take a vehicle away; it leaves the map at the end of its own (late) trip and nowhere else
          // how late it runs, as drawn: a new reading changes it gradually (later by at most 0.6 s each second, earlier
          // by at most 0.5), so a vehicle then runs at between 0.4 and 1.5 times its pace for a while; never
          // backwards, never racing (over five minutes off, a different reading altogether: taken at once)
          let late = 0;
          if (known) {
            const want = lateAt(p, known, t - p.starts[j]), dt = Math.max(0, (tnow - (known.t ?? tnow)) / 1000);
            if (known.eff == null || Math.abs(want - known.eff) > 300) known.eff = want;
            else known.eff += Math.max(-0.5 * dt, Math.min(0.6 * dt, want - known.eff));
            known.t = tnow;
            late = known.eff;
          }
          const run = t - p.starts[j];
          if (run - late > p.span) {
            // arrived at its last stop. Where its line turns (the next trip leaves from the same place) it waits and
            // becomes that trip when it leaves; elsewhere it stands a minute, then leaves the map
            const nx = p.next.length ? successor(p, p.starts[j] + p.span + late, bit, d, key) : null;
            if (nx) {
              // (it leaves when the next trip is drawn leaving: as late as that one is drawn, see eff)
              const nk = nx.key, Ln = lateness.get(nk), dep = nx.start + (Ln ? Ln.eff ?? Ln.sec ?? 0 : 0);
              // gone, as the next trip (for good: a later reading that makes the next trip later does not bring the
              // arrived one back to the terminus)
              if (nx.gone || t >= dep) {
                // a watched vehicle (its card open, or asked for from a station): the trip it becomes is drawn at
                // once, by the timetable until its real time is known, so the card, following and riding go on with it
                if (!nx.gone && (followed === key || wanted.has(key)) && !wanted.has(nk)) { wanted.add(nk); setTimeout(() => wanted.delete(nk), 600000); }
                // (how long it waited goes on with it; on its new course it comes in as one new in view, where there
                // is room, see space())
                const was = spaced.get(key);
                if (was && !spaced.has(nk)) spaced.set(nk, { turned: true, since: was.since });
                nx.gone = true; continue;
              }
              // (the next trip was asked for from a station and stands at its first stop already: that is this
              // vehicle, not a second one beside it)
              if (wanted.has(nk) && followed !== key && t >= dep - LAYOVER) continue;
              claimed.add(nk);
              add({ j, k: p.o.length - 2, along: p.cum[p.cum.length - 1], back: p.cum[p.cum.length - 1], day: d, key, live: false, rt: !!known && !known.plan, t0: p.starts[j] - (t - sec) + late, late, wl: known?.wl, tgt: known?.last });
              continue;
            }
            continue;
          }
          // not left yet: drawn only from its departure on (or as the vehicle that arrived and turns, see above).
          // One already on its way that a reading makes later than the time it has been on its way (it still waits at
          // its first stop: the first reading of a trip drawn by the timetable, of the trip a vehicle turned into at its
          // terminus, or one five minutes off) stays on the map, standing at its first stop until then: taken off,
          // a ride along on it ended 3 s later as its vehicle was gone (and the card with it)
          if (run - late < 0 && !(wanted.has(key) && run - late >= -LAYOVER) && !onItsWay(key)) continue;
          const el = Math.max(0, run - late);
          let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
          // a vehicle held (see the readings) stands at the stop it last reached, not in the street before the next
          // (one held at a stop, its lateness growing with the time, slows down as that comes in; it is not put
          // back to the stop it last reached, which would be a jump back)
          const along = alongAt(p, el);
          if (known) known.last = along;
          if (claimed.has(key)) continue;   // (a turning vehicle is drawn as the trip it arrived on until it leaves)
          // (the card shows its times as the reading has them, at once; only the drawn place moves over gradually)
          const said = known?.sec || 0;
          add({ j, k, along, back: alongAt(p, Math.max(0, el - roundBack)), day: d, key, live: false, rt: !!known && !known.plan, t0: p.starts[j] - (t - sec) + said, late: said, wl: known?.wl, tgt: known?.last });
        }
      }
    }
    if (trains) couple(out, heads, day, sec);
    return passing(space(out, heads, sec));
  }
  // Trains running coupled: two portions of one train (scripts/rail.py, coupled), each its own trip with its own
  // model. The one behind (cp: the trip in front, from which of its stops to which, and that one's stop where they
  // meet) runs end to end behind the one in front: from when it has come up behind it (joining) or from the start,
  // by the place of the one in front, until that one leaves where they part. There it stands where it was until its
  // own time to leave, then closes up to its own place over a minute. couples: the one behind's key -> the one in
  // front's, while they are near (space: no gap between them, the one in front stays in front)
  const couples = new Map(), COUPLER = 0.6, CLOSE_UP = 60;
  const runsOn = (c, bit) => { const F = P[c[0]]; return !!F && !!F.t[c[1]] && !!(F.t[c[1]][1] & bit); };
  // (the one in front of a trip on its day: of several, the one that is behind another itself, three portions in a row)
  const leadOf = (p, j, bit) => {
    const cs = p.cp?.[j];
    if (!cs) return null;
    let best = null;
    for (const c of cs) if (runsOn(c, bit) && (!best || P[c[0]].cp?.[c[1]]?.some((x) => runsOn(x, bit)))) best = c;
    return best;
  };
  function couple(list, heads, day, sec) {
    couples.clear();
    let at = null;
    for (let i = 0; i < list.length; i++) {
      const q = list[i], p = P[q.pi], bit = dayBit(q.day), c = leadOf(p, q.j, bit);
      if (!c) continue;
      const F = P[c[0]], fj = c[1], [, , r0, r1, f0] = c, f1 = f0 + (r1 - r0);
      // (seconds since each one's start, by the timetable: the trains have no real times)
      const rEl = sec - q.t0, fEl = sec - (F.starts[fj] - (q.day === day ? 0 : 86400));
      const rArr = r0 === 0 ? -LAYOVER : p.o[r0] - (p.w?.[r0] || 0);
      const fDep = f1 >= F.o.length - 1 ? Infinity : F.o[f1], rDep = r1 >= p.o.length - 1 ? Infinity : p.o[r1];
      if (rEl < rArr - 120 || rEl >= rDep + CLOSE_UP) continue;
      const fKey = tripKey(c[0], fj, q.day);
      couples.set(q.key, fKey);
      const off = (pickType(F, fKey).total + pickType(p, q.key).total) / 2 + COUPLER;
      let along = null;
      // (the one in front there already, and this one at the station where they part by its own time before it waits
      // there: else each by its own time)
      const fThere = fEl >= F.o[f0] - (F.w?.[f0] || 0) - 60, rAtEnd = rEl >= p.o[r1] - (p.w?.[r1] || 0) - 60;
      if (rEl >= rArr && fEl < fDep && fThere) {
        // coupled: by the place of the one in front, on this one's course. Where this one starts there and its course
        // has no room behind (both leave from their first stop), the one in front stands that much further on
        // (stop by stop: the two courses between the same stations differ by some metres, other tracks in a station)
        const fa = alongAt(F, Math.max(0, fEl));
        let k = 0; while (k < r1 - r0 - 1 && F.at[f0 + k + 1] <= fa) k++;
        const fl = F.at[f0 + k + 1] - F.at[f0 + k], rl = p.at[r0 + k + 1] - p.at[r0 + k];
        const mapped = p.at[r0 + k] + (fa - F.at[f0 + k]) * (fl > 0 ? rl / fl : 1);
        along = Math.max(0, mapped - off);
        if (mapped < off) {
          at ??= new Map(list.map((x, k) => [x.key, k]));
          const k = at.get(fKey);
          if (k != null) {
            const fq = list[k], want = fa + off - mapped;
            if (fq.along < want) { const h = shapeAt(F, want); fq.along = want; fq.back = Math.min(fq.back ?? want, want); fq.x = h[0]; fq.y = h[1]; heads[2 * k] = h[2]; heads[2 * k + 1] = h[3]; }
          }
        }
      } else if (fEl >= fDep && rEl < rDep && rAtEnd) along = Math.max(0, p.at[r1] - off);   // parted: waits where it stood
      else if (rEl >= rDep && fEl >= fDep) along = alongAt(p, rEl) - off * Math.max(0, 1 - (rEl - rDep) / CLOSE_UP);   // left: closes up
      if (along == null) continue;
      const h = shapeAt(p, along);
      q.along = along; q.back = Math.min(q.back ?? along, along); q.x = h[0]; q.y = h[1]; q.under = underAt(p, along);
      heads[2 * i] = h[2]; heads[2 * i + 1] = h[3];
    }
  }
  const gapOf = (a, b) => (couples.get(a.q.key) === b.q.key || couples.get(b.q.key) === a.q.key ? COUPLER : Math.max(a.gap, b.gap));
  // how often: every minute while you look at the map (between readings the vehicles run on by the timetable and
  // their lateness), every 30 s while a vehicle's card is open (you follow it); after five minutes untouched every
  // three, after a quarter of an hour no more. Each reading is one request against the day's limit, which every
  // visitor of the site shares: a tab left open must not use it up
  let soloKey = null, soloD = 0, soloSide = 1;   // (the side view: the vehicle watched from beside it, the camera's distance and side (1 its right, -1 its left), see buildModels)
  let hidden = null;   // (the vehicle the camera is inside, its cab or its passenger room: not drawn, see hide)
  let followed = null;   // a vehicle whose card is open: it is being watched, so every 30 s (for half an hour untouched)
  // (the pace comes from the Worker with every answer, see pace(): known trips every two minutes, new ones after 25 s;
  // planOnly: readings stopped for now, the timetable's vehicles shown, one check every ten minutes)
  let paceEvery = pace0, paceFresh = fresh0, planOnly = false;
  const liveEvery = () => {
    const idle = performance.now() - lastInput;
    if (planOnly) return 600000;
    if (followed && idle < 1800000) return Math.max(paceMin, paceFresh);
    return idle < 300000 ? paceEvery : idle < 900000 ? Math.max(180000, paceEvery) : Infinity;
  };
  let liveAt = -1e9, liveBusy = false, liveFailAt = 0, liveFails = 0;
  // vehicles are drawn from real times only; only when readings have been failing for three minutes (the service
  // down, no network) the timetable's vehicles stand in. Counted in failed readings (three running, the first of
  // them three minutes ago), not from the last good one: no readings are made while the page is hidden, the map is
  // far out or nobody has touched it for long, and coming back after that, every timetable trip showed for a moment
  // before the first reading took it away
  const failed = () => { liveFails++; liveFailAt ||= Date.now(); };
  // (byTimetable: the server's day limit is reached, see app.js: no readings until it is lifted, and the timetable's
  // vehicles stand in at once instead of after three minutes of failed readings)
  // (?test: window.__vehPlanOnly, the timetable's vehicles only and no readings at all, the same on every run)
  const byPlan = () => !(liveFor || feed) || planOnly || byTimetable() || (TEST && !!window.__vehPlanOnly) || (liveFails >= 3 && Date.now() - liveFailAt > 180000);
  const wanted = new Set();   // trips asked for from a station's departures (drawn even before their real time is known)
  // (a line under another name in the real-time data: the Badner Bahn is BB in the timetable, WLB there)
  const RT_NAME = { BB: "WLB" }, sameLine = (p, line) => p.line === line || RT_NAME[p.line] === line;
  const words = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(bahnhof|station|wien|platz|gasse|strasse)$/.test(w));
  async function refreshLive() {
    // trips that came into view and are not known yet are not drawn: they are asked for sooner, 25 s after the last
    // reading (paceFresh), but only while you move the map (half a minute after the last touch) and each of them once; a trip
    // asked for without an answer waits for the normal pace
    const fresh = !planOnly && performance.now() - lastInput < 30000 && pending.some((q) => !tried.has(q.key));
    const due = performance.now() - liveAt >= (fresh ? paceFresh : liveEvery());
    if (!(liveFor || feed) || byTimetable() || liveBusy || !due || document.hidden || map.getZoom() < 13 || (TEST && window.__vehPlanOnly)) return;
    liveBusy = true; liveAt = performance.now();
    // (a reading that never comes back, a request or a worker hanging, counts as failed after 30 s: liveBusy must
    // always clear, or the vehicles would never be read again until a reload)
    let stuck = 0;
    const late = new Promise((_, no) => { stuck = setTimeout(() => no(new Error("reading timeout")), 30000); });
    try {
      // the next two stops of every timetable trip in view: the first of them that still lists the trip says how late
      // it runs. The trips not known yet first (nearest first, one stop each, the one after it once that found
      // nothing), then the known ones by how long ago they were asked; one request of at most 50 stops
      const c = map.getCenter(), age = (q) => lateness.get(q.key)?.at || 0;
      const near = (a, b) => Math.hypot(a.x - c.lng, a.y - c.lat) - Math.hypot(b.x - c.lng, b.y - c.lat);
      const ask = [...pending.slice().sort(near), ...live.slice().sort((a, b) => age(a) - age(b) || near(a, b))];
      if (feed) { await Promise.race([fromFeed(ask), late]); return; }
      const stops = new Set(), asked = [];
      for (const q of ask) {
        const s = P[q.pi].s, tries = (tried.get(q.key) || 0);
        const next = (lateness.has(q.key) ? [q.k + 1, q.k + 2] : [q.k + 1 + Math.min(tries, 1)]).filter((i) => i < s.length).map((i) => s[i]);
        if (stops.size + next.filter((x) => !stops.has(x)).length > 50) continue;
        next.forEach((x) => stops.add(x)); asked.push(q);
        if (!lateness.has(q.key)) tried.set(q.key, tries + 1);
      }
      const list = [...stops];
      const rows = list.length ? await Promise.race([liveFor(list), late]) : [];
      if (!rows) { failed(); return; }           // no answer: everything runs on as late as it was
      liveFailAt = liveFails = 0;
      const midnight = nowMs() / 1000 - clock().sec;
      // a row is one vehicle at one stop: it tells one trip only. So first every pair of a trip and a row that may be
      // it (its line and direction, within four minutes of our timetable), then the nearest pairs first (the stop
      // after next counts a minute further: the timetable's times are whole minutes): a trip whose own row is gone (it is past that stop) cannot take the next
      // vehicle's row and be drawn a second time beside it
      const pairs = [];
      // (the rows by stop, and each row's destination in words, worked out once: looked up for every asked trip and
      // its next two stops, a pass over all rows each time took 10 to 20 ms on a phone, often in the middle of a pinch)
      const atStop = new Map(), rowWords = new Map();
      for (const r of rows) (atStop.get(r[0]) || atStop.set(r[0], []).get(r[0])).push(r);
      const wordsOf = (r) => { let w = rowWords.get(r); if (!w) rowWords.set(r, (w = words(r[5]))); return w; };
      for (const q of asked) {
        const p = P[q.pi], goal = words(stopOf(p, p.s.length - 1)[0]);
        // (the other way: the rows that name the stop this course starts from)
        const from = words(stopOf(p, 0)[0]).filter((w) => !goal.includes(w));
        for (const k1 of [q.k + 1, q.k + 2]) {
          if (k1 >= p.s.length) break;
          const planned = midnight + q.t0 - (q.late || 0) + p.o[k1];
          const here = (atStop.get(p.s[k1]) || []).filter((r) => r[1] === p.line || r[1] === RT_NAME[p.line]);
          const own = here.filter((r) => wordsOf(r).some((w) => goal.includes(w)));
          // (rows of another direction never at the last stop: a stop lists departures, there those back the other way)
          for (const r of own.length ? own : k1 === p.s.length - 1 ? [] : here.filter((r) => !wordsOf(r).some((w) => from.includes(w)))) {
            const d = Math.abs(r[2] - planned);
            if (d < 240) pairs.push({ q, r, k1, planned, d: d + (k1 - q.k - 1) * 60 });
          }
        }
      }
      pairs.sort((a, b) => a.d - b.d);
      const told = new Set(), taken = new Set();
      for (const { q, r: best, k1, planned } of pairs) {
        if (told.has(q.key) || taken.has(best)) continue;
        told.add(q.key); taken.add(best);
        const was = lateness.get(q.key);
        // a real time says how late, measured against this timetable (so it reaches the stop at the real time);
        // a time by the timetable alone keeps what was known
        // (wl: the lateness as the Wiener Linien count it, against their own timetable: what the card shows)
        // a lateness that grows about as fast as time goes (two readings running): the vehicle is not moving, it
        // waits somewhere (its first stop, held at a stop); the countdown only slides on
        const sec = best[3] - planned, since = was?.at ? (Date.now() - was.at) / 1000 : 0;
        // (held: only against a reading at the same stop; at the next stop the lateness differs by half a minute as
        // a rule, see lateAt, which is not a vehicle standing)
        const held = since > 20 && was?.sec != null && was.ki === k1 && sec - was.sec > since * 0.8 ? (was.held || 0) + 1 : 0;
        // the lateness belongs to the stop it was read at (ki). Read at the next stop for the first time, the one
        // before stays as the lateness at the stop behind (k0): between the two the vehicle runs from the one time to
        // the other (see lateAt), instead of stepping by their difference when the stop changes
        const behind = was?.ki == null || was.plan || k1 < was.ki ? {} : k1 > was.ki ? { k0: was.ki, sec0: was.sec } : { k0: was.k0, sec0: was.sec0 };
        if (best[6] !== 0) lateness.set(q.key, { ...was, sec, ki: k1, k0: behind.k0, sec0: behind.sec0, wl: best[3] - best[2], at: Date.now(), plan: false, held });
        else if (was) lateness.set(q.key, { ...was, sec: was?.sec || 0, at: Date.now(), plan: was ? was.plan : true });
      }
      const inView = new Set(ask.map((q) => q.key));   // never one that is on the map
      for (const [k, v] of lateness) if (v.at < Date.now() - 1800000 && !inView.has(k)) lateness.delete(k);
      if (tried.size > 2000) tried.clear();
    } catch (e) { failed(); if (TEST) console.warn("live reading failed", e); } finally { clearTimeout(stuck); liveBusy = false; map.triggerRepaint(); }
  }

  // a city's own real time (feed, see site/rt.mjs): every trip in view asked at once, the answer as how late it runs
  // at a stop (ki: the stop's number on its course, sec: seconds late against this timetable there), or as where it
  // is (at: [lon, lat], ts: when, in seconds since 1970), turned into how late it runs here
  async function fromFeed(ask) {
    const { day, sec } = clock(), midnight = nowMs() / 1000 - sec, b = map.getBounds();
    const asked = [], byKey = new Map();
    for (const q of ask) {
      if (byKey.has(q.key)) continue;
      const d = q.key % 8, p = P[q.pi];
      const a = { key: q.key, pi: q.pi, j: q.j, d, k: q.k, along: q.along ?? alongAt(p, Math.max(0, (d === day ? sec : sec + 86400) - p.starts[q.j])),
                  start: p.starts[q.j], dayStart: midnight - (d === day ? 0 : 86400), line: p.line, x: q.x, y: q.y };
      asked.push(a); byKey.set(q.key, a);
    }
    // (each trip not known yet counts as asked once: a new one in view asks sooner only until it was, see refreshLive)
    for (const q of asked) if (!lateness.has(q.key)) tried.set(q.key, (tried.get(q.key) || 0) + 1);
    const got = await feed(asked, { view: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], day, midnight });
    if (!got) { failed(); return; }
    liveFailAt = liveFails = 0;
    for (const g of got) {
      const a = byKey.get(g.key);
      if (!a) continue;
      // (a trip the source has no real time for, as many of Krefeld's: drawn by the timetable, not marked live; one with
      // a reading before keeps how late it ran then)
      if (g.plan) { const was = lateness.get(a.key); if (!was || was.plan) lateness.set(a.key, { ...was, sec: 0, at: Date.now(), plan: true }); continue; }
      // (a position off the trip's course, more than 60 m from it: its delay instead, where the reading has one too)
      const r = g.at ? fromPoint(a, g.at, g.ts) : null;
      if (r) setLate(a.key, r.sec, r.ki, true);
      else if (Number.isFinite(g.sec) && g.ki != null) setLate(a.key, g.sec, g.ki, false);
    }
    for (const [k, v] of lateness) if (v.at < Date.now() - 1800000 && !byKey.has(k)) lateness.delete(k);
    if (tried.size > 2000) tried.clear();
  }
  // how late a trip runs, read now: as a reading at a stop does it in refreshLive (the stop it was read at, the one
  // before; held when it grows with the time). A position is how late it runs where it is (no stop behind to run from)
  function setLate(key, sec, ki, here) {
    const was = lateness.get(key), since = was?.at ? (Date.now() - was.at) / 1000 : 0;
    const held = since > 20 && was?.sec != null && was.ki === ki && sec - was.sec > since * 0.8 ? (was.held || 0) + 1 : 0;
    const behind = here || was?.ki == null || was.plan || ki < was.ki ? {} : ki > was.ki ? { k0: was.ki, sec0: was.sec } : { k0: was.k0, sec0: was.sec0 };
    lateness.set(key, { ...was, sec, ki: here ? null : ki, kn: ki, k0: behind.k0, sec0: behind.sec0, wl: Math.round(sec), at: Date.now(), plan: false, held });
  }
  // a GPS point on the trip's course: the nearest pass within 60 m (of several, the one nearest to where it is drawn),
  // then the time by the timetable at that place; how late it runs is the time since its start minus that
  function fromPoint(a, [x, y], ts) {
    const p = P[a.pi], kx = kxAt(y);
    let best = null;
    for (let i = 1; i < p.g.length; i++) {
      const [ax, ay] = p.g[i - 1], [bx, by] = p.g[i];
      const dx = (bx - ax) * kx, dy = (by - ay) * ky, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * kx * dx + (y - ay) * ky * dy) / l2)) : 0;
      const d = Math.hypot((ax - x) * kx + dx * t, (ay - y) * ky + dy * t);
      if (d > 60) continue;
      const along = p.cum[i - 1] + (p.cum[i] - p.cum[i - 1]) * t, score = d + Math.abs(along - a.along) / 20;
      if (!best || score < best.score) best = { along, score };
    }
    if (!best) return null;
    const el = elAt(p, best.along), run = ts - a.dayStart - a.start;
    let ki = 0; while (ki < p.at.length - 1 && p.at[ki] <= best.along + 1) ki++;
    return { sec: run - el, ki };
  }
  // the timetable's seconds after the start at a distance along the course (alongAt the other way round; at a stop
  // the moment it leaves)
  function elAt(p, along) {
    let k = 0; while (k < p.at.length - 2 && p.at[k + 1] <= along) k++;
    const T = p.o[k + 1] - p.o[k], D = dwellAt(p, k, T), span = p.at[k + 1] - p.at[k];
    return p.o[k] + (span > 0 ? Math.max(0, Math.min(1, (along - p.at[k]) / span)) : 0) * Math.max(1, T - D);
  }

  // Two trains meeting going opposite ways are not moved aside any more: each stays on its course. They were moved to
  // their left by half a track's distance, 2.25 m, as they neared each other (for the courses that draw a double
  // track as one line between its tracks). Measured on 7 Dec (Wien, 12:00 to 12:20, every 15 s): most moves came
  // from trains on two tracks of their own (an R 81 and a Railjet east of Wien Hauptbahnhof, both put on the ballast
  // between), and of the rest, two trains on one course, nine in ten were on a real track before the move and 2 m
  // beside it after. A train on its course sits on a track (Wien: 82 % of the courses within 1.5 m of
  // OpenStreetMap's tracks)
  function passing(list) {
    if (!trains) return list;
    for (const q of list) q.side = 0;
    return list;
  }
  // vehicles on the same track or street in the same direction (two trams at one stop, a bus behind a tram, trains
  // waiting at a terminus): the timetable puts them on the same spot, the street has them one behind the other.
  // Worked out with every round (four times a second) for every vehicle in view, from the one in front backwards:
  // each keeps its own length and a gap (3 m, the U-Bahn 5) behind the one ahead of it as that is drawn, brakes for
  // it at 1 m/s², never runs backwards and catches up at most at one and a half times its line's pace and 2 m/s.
  // Only the drawing: the card's times stay as read, and a vehicle with the street ahead free is where its time
  // says. A train or tram never passes the one in front; a bus behind one that has stood 20 s (its own place long
  // past it) pulls out and passes. At a terminus the one leaving goes first and the one arriving stops short behind
  // it, whatever way the two point. Lines that cross are not spaced (one passes before or after the other)
  // (spaced, per vehicle: its drawn place along its course at the round's time sec, its place by the timetable then
  // (raw), since when it waits (since) and since when it stands (moved), the one in front (lead), how far it is
  // pulled out to pass (side) and whom it passes)
  const spaced = new Map(), GAP = { metro: 5 }, BRAKE = 1.0, HOLD_MAX = 180, LOOK = 20;
  // a point projected onto a course between two distances along it (straight on past its ends): the distance along
  // it there and how far to the side, in metres
  function projectOn(p, x, y, lo, hi) {
    const c = p.cum, n = c.length, kx = kxAt(y);
    let i = 1, j = n - 1;
    while (i < j) { const m = (i + j) >> 1; if (c[m] < lo) i = m + 1; else j = m; }
    let s = null, lat = Infinity;
    for (; i < n && c[i - 1] <= hi; i++) {
      const a = p.g[i - 1], b = p.g[i], dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l2 = dx * dx + dy * dy;
      const px = (x - a[0]) * kx, py = (y - a[1]) * ky;
      const t = Math.min(i === n - 1 ? Infinity : 1, Math.max(i === 1 ? -Infinity : 0, l2 ? (px * dx + py * dy) / l2 : 0));
      const d = Math.hypot(px - dx * t, py - dy * t);
      if (d < lat) { lat = d; s = c[i - 1] + Math.sqrt(l2) * t; }
    }
    return s == null ? null : { s, lat };
  }
  // a line's pace on the stretch at a distance along its course, in m/s (as alongAt drives it)
  const paceAt = (p, d) => {
    let lo = 0, hi = p.at.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (p.at[m] <= d) lo = m; else hi = m - 1; }
    const T = p.o[lo + 1] - p.o[lo], D = dwellAt(p, lo, T);
    return (p.at[lo + 1] - p.at[lo]) / Math.max(1, T - D);
  };
  const totalOf = (p) => p.cum[p.cum.length - 1];
  // (sec: the round's own moment, seconds of the day: the time between two rounds of the timetable, also for a long
  // round while the map moves)
  function space(list, heads, sec) {
    const n = list.length, info = new Array(n), cell = 100, grid = new Map();
    for (let i = 0; i < n; i++) {
      const q = list[i], p = P[q.pi], st = spaced.get(q.key), raw = q.along;
      let dt = st ? sec - st.sec : 0;
      if (dt < -43200) dt += 86400;   // (past midnight)
      const vfree = 1.5 * paceAt(p, raw) + 2;
      // new in view, back after a while, or set somewhere else by a reading (its place by the timetable jumped): to
      // its place at once, behind the one in front if that is taken
      const fresh = !st || st.turned || st.pi !== q.pi || dt < 0 || dt > 5 || Math.abs(raw - st.raw) > 60 + vfree * dt;
      const ref = fresh ? raw : st.sol, at = fresh ? null : shapeAt(p, ref), x = at ? at[0] : q.x, y = at ? at[1] : q.y;
      // (vfree: as fast as it may go, by its line's pace where it is drawn and as far ahead as it needs to slow down:
      // one far behind its own place catches up at the pace of the stretch it is on, not of the one its timetable has
      // it on, and is down to a slower stretch's pace as it gets there)
      const vnow = fresh ? 0 : st.v || 0, vhere = fresh ? vfree : 1.5 * Math.min(paceAt(p, ref), paceAt(p, ref + (vnow * vnow) / (2 * BRAKE) + 1)) + 2;
      const a = info[i] = { q, p, st: fresh ? null : st, raw, ref, x, y, dx: at ? at[2] : heads[2 * i], dy: at ? at[3] : heads[2 * i + 1], dt, vfree: vhere,
        L: pickType(p, q.key).total, W: pickType(p, q.key).w, gap: GAP[p.kind] ?? 3, look: Math.max(LOOK, ((st?.v || 0) ** 2) / (2 * BRAKE) + 10), lo: 0,
        xcap: Infinity, xk: null, span: null, under: fresh ? q.under : underAt(p, ref), lift: rawLift(p, ref), lead: null, ld: Infinity, term: -1, mark: 0, sol: raw, floor: -Infinity, stack: 0, since0: st?.turned ? st.since : null,
        gx: Math.floor((x * kx) / cell), gy: Math.floor((y * ky) / cell) };
      const k = a.gx * 1e6 + a.gy;
      (grid.get(k) || grid.set(k, []).get(k)).push(i);
    }
    // (lo: the point of the one in front, metres ahead of its middle, that lies on this one's course, see rel)
    const ahead = (a, b, d, term = -1, lo = 0) => { if (d < a.ld) { a.lead = b; a.ld = d; a.term = term; a.lo = lo; } };
    // at a terminus: a coming to the end of its course (or standing there), b leaving from there (its course starts
    // within 30 m)
    // Where b's course runs on along a's (a loop, the two sharing its last stretch), b's place on it counts; else how
    // far apart their middles are (term: kept as that). One new in view leaving where
    // another stands comes in ahead of that one, as the one that leaves first, and waits there until its time
    // catches up (floor)
    const terminus = (a, b) => {
      const ta = totalOf(a.p);
      if (a.ref < ta - 200 || b.ref > (a.L + b.L) / 2 + 40) return false;
      const e = a.p.g[a.p.g.length - 1], s0 = b.p.g[0], ends = Math.hypot((e[0] - s0[0]) * kxAt(e[1]), (e[1] - s0[1]) * ky);
      if (ends > 30) return false;
      const need = (a.L + b.L) / 2 + gapOf(a, b), pr = a.p === b.p ? null : projectOn(a.p, b.x, b.y, ta - 250, ta + 250);
      const on = pr && pr.lat <= 3.5, d = on ? pr.s - a.ref : Math.hypot((a.x - b.x) * kxAt(a.y), (a.y - b.y) * ky);
      if (on && d < -need) return false;   // (b leaves from behind a: it follows it, see below)
      ahead(a, b, d, on ? -1 : ends);
      // (several new ones there at once: one ahead of the other)
      if (!b.st && a.st && d < need) { b.floor = Math.max(b.floor, b.ref + need - d + a.stack); a.stack += b.L + b.gap; }
      return true;
    };
    // two coming to the ends of their courses at the same place (two lines ending in one loop, where the curve
    // turns them apart): one behind the other by how far each still has to go (term -2)
    const bothEnd = (a, b) => {
      // (trams and trains only: buses ending at one place stand at their own stops, and this held one in the street
      // behind another standing at its stop in Oslo)
      if (a.p.kind === "bus" || b.p.kind === "bus") return false;
      const ta = totalOf(a.p), tb = totalOf(b.p);
      if (a.p === b.p || a.ref < ta - 200 || b.ref < tb - 200) return false;
      const ea = a.p.g[a.p.g.length - 1], eb = b.p.g[b.p.g.length - 1];
      if (Math.hypot((ea[0] - eb[0]) * kxAt(ea[1]), (ea[1] - eb[1]) * ky) > 30) return false;
      const d = (ta - a.ref) - (tb - b.ref);
      let bAhead = d > 0;
      if (Math.abs(d) < 0.5) bAhead = a.st?.lead === b.q.key || (b.st?.lead !== a.q.key && a.q.key < b.q.key);
      if (bAhead) ahead(a, b, Math.abs(d), -2); else ahead(b, a, Math.abs(d), -2);
      return true;
    };
    // (the U-Bahn keeps to its own tracks: never in the way of a tram or bus, nor they in its, where a course of it
    // is not mapped as underground or up on a viaduct)
    const level = (a, b) => a.under === b.under && (a.under || Math.abs(a.lift - b.lift) <= 2) && (a.p.kind === "metro") === (b.p.kind === "metro");
    // Two of different courses where these run together: on one street, or where one comes onto the other's track
    // (a junction, one turning in) or leaves it. Looked at from points of each: its middle, its front, its back and
    // where its front will be shortly (as far ahead as it needs to stop, 20 m at least). Where such a point of one
    // lies on the other's course (within 3.5 m of it, going the same way there) the two courses are one track there,
    // and how far apart the two are along it says who is in front. So one turning in sees the one already on the track
    // before it gets there, and keeps behind its back; one behind another that turns off keeps behind its back until
    // that has left the track (its middle alone had left the track too early: the one behind ran into its back)
    const probe = (v, k) => (k === 0 ? 0 : k === 1 ? v.L / 2 : k === 2 ? -v.L / 2 : v.L / 2 + v.look);
    // where the point o metres ahead of v's middle lies on w's course (its distance along that), or null
    const onCourse = (v, o, w, side, turn) => {
      const d = v.ref + o;
      if (o > v.L / 2 && d > totalOf(v.p)) return null;   // (ahead past the end of its course: nothing there)
      const pt = trackAt(v.p, d), pr = projectOn(w.p, pt[0], pt[1], w.ref - 250, w.ref + 250);
      if (!pr || pr.lat > side) return null;
      const h = shapeAt(w.p, pr.s);
      return h[2] * pt[2] + h[3] * pt[3] > turn ? pr.s : null;
    };
    // b's middle as a place on a's course, less a's own (d), from the first point of b's on a's course (bo: that
    // point), else of a's on b's (ao); nk: how many of each one's points (the middle alone for two far apart)
    const rel = (a, b, side, turn, nk) => {
      for (let k = 0; k < nk; k++) { const o = probe(b, k), s = onCourse(b, o, a, side, turn); if (s != null) return { d: s - o - a.ref, bo: o, ao: null }; }
      for (let k = 0; k < nk; k++) { const o = probe(a, k), s = onCourse(a, o, b, side, turn); if (s != null) return { d: o + b.ref - s, bo: null, ao: o }; }
      return null;
    };
    // the first point of the one in front (f) on the course of the one behind (r): only while there is one does f
    // hold r back (one that has turned off has left r's track, though their courses still run together behind it)
    const onTrack = (r, f, side, turn, k0 = 0) => {
      for (let k = k0; k < 4; k++) { const o = probe(f, k), s = onCourse(f, o, r, side, turn); if (s != null) return { o, s }; }
      return null;
    };
    // Two whose ways cross (a tram going straight on over a junction where another turns across its track, a bus
    // across a tram's track): the one whose body stands on the crossing keeps it, the other stops short of it (by
    // half a metre and their half widths there) until its back is off it. Where neither is on it yet the one
    // nearer goes first, unless that one stands and the other moves. Trams and buses in the street only (the U-Bahn
    // and trains keep to their own tracks, which cross others on bridges and in tunnels).
    // A vehicle's way here: its course from its back to as far ahead as it looks, in metres east and north, with the
    // distance along its course at each point
    const spanOf = (v) => {
      if (v.span) return v.span;
      const p = v.p, c = p.cum, lo = v.ref - v.L / 2, hi = Math.min(totalOf(p), v.ref + v.L / 2 + v.look), out = [];
      const put = (d) => { const pt = trackAt(p, d); out.push(pt[0] * kx, pt[1] * ky, d); };
      put(lo);
      let i = 1, j = c.length - 1;
      while (i < j) { const m = (i + j) >> 1; if (c[m] <= lo) i = m + 1; else j = m; }
      for (; i < c.length - 1 && c[i] < hi; i++) put(c[i]);
      if (hi > lo) put(hi);
      return (v.span = out);
    };
    // where the ways of a and b cross (at an angle of more than about 37 degrees): the distance along each, and the
    // sine of the angle; the crossing nearest a's back
    const crossing = (a, b) => {
      const A = spanOf(a), B = spanOf(b);
      for (let i = 0; i + 5 < A.length; i += 3) {
        const ax = A[i], ay = A[i + 1], ux = A[i + 3] - ax, uy = A[i + 4] - ay;
        for (let j = 0; j + 5 < B.length; j += 3) {
          const bx = B[j], by = B[j + 1], vx = B[j + 3] - bx, vy = B[j + 4] - by, den = ux * vy - uy * vx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((bx - ax) * vy - (by - ay) * vx) / den, u = ((bx - ax) * uy - (by - ay) * ux) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const sin = Math.abs(den) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
          if (sin < 0.6) continue;
          return { sa: A[i + 2] + (A[i + 5] - A[i + 2]) * t, sb: B[j + 2] + (B[j + 5] - B[j + 2]) * u, sin };
        }
      }
      return null;
    };
    const street = (v) => !v.under && (v.p.kind === "tram" || v.p.kind === "bus");
    const crossed = (a, b) => {
      const X = crossing(a, b);
      if (!X) return;
      // (on it: its body over the crossing, by both one's half widths either side of it, along its way at that angle)
      const half = (v, w) => ((v.W + w.W) / 2) / X.sin + 0.5;
      const on = (v, s, w) => s >= v.ref - v.L / 2 - half(v, w) && s <= v.ref + v.L / 2 + half(v, w);
      const onA = on(a, X.sa, b), onB = on(b, X.sb, a);
      const moving = (v) => !v.st || (v.st.v || 0) > 0.3;
      let y;   // the one that waits
      if (onA !== onB) y = onA ? b : a;
      else if (a.st?.xk === b.q.key && (onA || moving(b))) y = a;
      else if (b.st?.xk === a.q.key && (onB || moving(a))) y = b;
      else if (onA) y = X.sa - (a.ref + a.L / 2) > X.sb - (b.ref + b.L / 2) ? a : b;   // (both on it: the one further through goes on)
      else {
        const da = X.sa - (a.ref + a.L / 2), db = X.sb - (b.ref + b.L / 2);
        y = moving(a) !== moving(b) ? (moving(a) ? b : a) : da > db ? a : b;
      }
      const o = y === a ? b : a, s = y === a ? X.sa : X.sb, cap = s - half(y, o) - 0.5 - y.L / 2;
      if (cap < y.xcap) { y.xcap = cap; y.xk = o.q.key; }
    };
    // the one in front last round stays in front while it is still ahead on this one's course (within 6 m of it):
    // where two courses only just meet the rules below, in a curve, held it one round and not the next, and the
    // one behind braked and sped up by turns
    const byKey = new Map();
    for (const a of info) byKey.set(a.q.key, a);
    for (const a of info) {
      const b = a.st?.lead != null && a.st.term === -1 ? byKey.get(a.st.lead) : null;
      if (!b || !level(a, b)) continue;
      let d = b.ref - a.ref, lo = 0;
      if (a.p !== b.p) { const t = onTrack(a, b, 6, 0.3); if (!t) continue; lo = t.o; d = t.s - t.o - a.ref; }
      if (d > 0 && d < (a.L + b.L) / 2 + gapOf(a, b) + 200) ahead(a, b, d, -1, lo);
    }
    // each one's nearest in front: the pairs within 200 m (cells of 100 m), at the same level (a tram under the
    // U6's viaduct is not in its way)
    for (let i = 0; i < n; i++) {
      const a = info[i];
      for (let ox = -2; ox <= 2; ox++) for (let oy = -2; oy <= 2; oy++) for (const j of grid.get((a.gx + ox) * 1e6 + a.gy + oy) || []) {
        if (j <= i) continue;
        const b = info[j];
        if (!level(a, b)) continue;
        if (terminus(a, b) | terminus(b, a) || bothEnd(a, b)) continue;
        // b's place on a's course: in front or behind, and how far to the side (over 3.5 m: another street, a
        // course that parts from this one), going the same way there (in a curve the two may point apart where
        // they are; on the same course that does not matter)
        let d, r = null, side = 3.5, turn = 0.7, nk = 1;
        const need = (a.L + b.L) / 2 + gapOf(a, b);
        // (two that followed one another last round keep doing so with some slack: at the edge of these limits, in
        // a curve, the one in front came and went from round to round, and the one behind braked and sped up)
        const was = a.st?.lead === b.q.key || b.st?.lead === a.q.key;
        if (a.p === b.p) d = b.ref - a.ref;
        else {
          if (was) { side = 5; turn = 0.3; }
          if (a.dx * b.dx + a.dy * b.dy < -0.2) { if (street(a) && street(b) && Math.abs(a.lift - b.lift) <= 2 && Math.hypot((a.x - b.x) * kxAt(a.y), (a.y - b.y) * ky) < (a.L + b.L) / 2 + a.look + b.look + 10) crossed(a, b); continue; }
          // (all four points of each only for two of a kind near enough to meet before either could stop; a bus and a
          // tram by their middles and fronts, as two in one street: a tram does not queue behind a bus turning in)
          nk = a.p.kind === b.p.kind && Math.hypot((a.x - b.x) * kxAt(a.y), (a.y - b.y) * ky) < (a.L + b.L) / 2 + a.look + b.look + 10 ? 4 : 2;
          if (!(r = rel(a, b, side, turn, nk))) { if (street(a) && street(b) && Math.abs(a.lift - b.lift) <= 2) crossed(a, b); continue; }
          d = r.d;
        }
        if (Math.abs(d) > need + 200) continue;
        // who is in front: as they are drawn, so the order stays; one new in view goes behind one that is drawn
        // unless it is clearly ahead of it; on the same spot the one that was in front stays in front (and of two
        // courses, while they are within each other's length: one turning in at a curve did not swap places with the
        // one it was behind as the points that said where it was changed)
        let bAhead = d > 0;
        if (!a.st !== !b.st) bAhead = !a.st ? d > -need : d >= need;
        else if (Math.abs(d) < 0.5 || (r && was && Math.abs(d) < need)) bAhead = a.st?.lead === b.q.key || (b.st?.lead !== a.q.key && a.q.key < b.q.key);
        // (two portions of one coupled train: the one in front stays in front, see couple)
        if (couples.get(a.q.key) === b.q.key) bAhead = true; else if (couples.get(b.q.key) === a.q.key) bAhead = false;
        // the one in front holds the other back only while a point of it is on that one's course
        let lo = 0;
        if (r) {
          lo = bAhead ? r.bo : r.ao;
          if (lo == null) {
            // (found from a point of the one behind; the one in front's own points: those not tried yet)
            const t = bAhead ? (nk === 4 ? null : onTrack(a, b, side, turn, nk)) : onTrack(b, a, side, turn);
            if (!t) continue;
            lo = t.o;
          }
        }
        if (bAhead) ahead(a, b, d, -1, lo); else ahead(b, a, -d, -1, lo);
      }
    }
    // from the front backwards (a ring of them round a loop: the one closing it has none in front)
    const solve = (a) => {
      if (a.mark === 2) return;
      a.mark = 1;
      let b = a.lead, cap = Infinity, need = 0, at = null;
      if (b && b.mark === 1) b = a.lead = null;
      if (b) {
        solve(b);
        need = (a.L + b.L) / 2 + gapOf(a, b);
        // where the one in front is drawn now, on this one's course
        if (a.term >= 0) { const [x, y] = shapeAt(b.p, b.sol); at = a.ref + Math.hypot((x - a.x) * kxAt(y), (y - a.y) * ky); }
        else if (a.term === -2) at = a.ref + a.ld + (b.sol - b.ref);
        else if (a.p === b.p) at = b.sol;
        else {
          // (by the point of it that is on this one's course, see rel)
          const [x, y] = trackAt(b.p, b.sol + a.lo), pr = projectOn(a.p, x, y, a.ref - 250, a.ref + 300);
          at = pr && pr.lat < 6 ? pr.s - a.lo : a.ref + a.ld + (b.sol - b.ref);
        }
        cap = at - need;
      }
      cap = Math.min(cap, a.xcap);
      const st = a.st, prev = st ? st.sol : Math.max(a.floor, Math.min(a.raw, cap)), dt = a.dt;
      // a bus passes one that stands: pulled out first (a second and a half), then on past it, then back in
      let pass = st?.pass ?? null, passAt = st?.passAt ?? 0, passNeed = st?.passNeed ?? 0, passT = st?.passT ?? 0, side = st?.side || 0;
      // (only with room past it: not into a queue, where it would wait pulled out beside the one it passes)
      if (b && a.p.kind === "bus" && a.term < 0 && (pass === b.q.key || (b.st && sec - b.st.moved > 20 && a.raw - at > 40 && !(b.lead && b.ld < 2 * need + 15)))) {
        if (pass !== b.q.key) { pass = b.q.key; passT = sec; }
        passAt = at; passNeed = need;
        if (Math.abs(side) >= 2.9) cap = a.xcap;
      }
      let sol;
      if (!st) sol = prev;
      // (coupled behind the one in front, see couple: one train, it runs as that one runs, no braking distance between)
      else if (b && couples.get(a.q.key) === b.q.key && Math.abs(a.raw - cap) < 5) sol = Math.max(prev, Math.min(a.raw, cap));
      else {
        // (the speed from which it stops within that gap braking BRAKE each round: v²/2A + v dt/2 = gap)
        const rawV = dt > 0 ? Math.max(0, (a.raw - st.raw) / dt) : 0;
        const stop = (g) => BRAKE * (Math.sqrt(dt * dt / 4 + (2 * Math.max(0, g)) / BRAKE) - dt / 2);
        // (a slower stretch ahead lowers the most it may go gradually, not at once)
        const vmax = Math.min(Math.max(a.vfree, (st.v || 0) - BRAKE * dt), rawV + stop(a.raw - prev), stop(cap - prev));
        sol = Math.max(prev, Math.min(a.raw, cap, prev + vmax * dt));
      }
      // held for over three minutes far behind its own place (the one in front stuck, a reading that puts it
      // somewhere else): it goes there (?test: said in the console)
      let since = sol < a.raw - 0.5 ? (st?.since ?? a.since0 ?? sec) : null;
      if (since != null && sec - since > HOLD_MAX && a.raw - sol > 150 && (at == null || a.raw > at + need)) {
        if (TEST) console.info("vehicle released after waiting", P[a.q.pi].line, a.q.key, Math.round(a.raw - sol), "m behind");
        sol = a.raw; since = null; stats.released++;
      }
      if (pass != null) {
        const want = sol < passAt + passNeed + 15 && sec - passT < 40 ? 3 : 0;
        const s = Math.abs(side);
        side = (LEFT ? -1 : 1) * (s + Math.max(-2 * dt, Math.min(2 * dt, want - s)));
        if (!want && !side) pass = null;
      } else side = 0;
      a.sol = sol; a.capped = sol < a.raw - 0.5 && cap < a.raw - 0.5;
      a.state = { pi: a.q.pi, sol, sec, raw: a.raw, since, v: st && dt > 0 ? (sol - prev) / dt : 0, moved: !st || sol - prev > 0.02 ? sec : st.moved, lead: a.lead?.q.key ?? null, term: a.term,
                  side, pass, passAt, passNeed, passT, xk: a.xcap < a.raw - 0.5 ? a.xk : null };
      a.mark = 2;
    };
    for (const a of info) solve(a);
    for (const a of info) {
      const q = a.q;
      spaced.set(q.key, a.state);
      q.raw = a.raw; q.side = a.state.side; q.capped = a.capped;
      // (new in view behind one that moves on in this round: from as far behind where that one is drawn now)
      if (!a.st && a.lead) q.back = Math.min(q.back, a.sol - Math.max(0, a.lead.sol - (a.lead.st ? a.lead.st.sol : a.lead.sol)));
      if (a.sol !== a.raw) {
        const at = shapeAt(a.p, a.sol);
        q.along = a.sol; q.x = at[0]; q.y = at[1]; q.under = underAt(a.p, a.sol);
        // (put ahead of its place at a terminus: it appears there, standing)
        q.back = a.sol > a.raw ? a.sol : Math.min(q.back, a.sol);
      }
    }
    if (spaced.size > 600) for (const [k, v] of spaced) { const d = Math.abs(sec - (v.sec ?? -1e9)); if (!(Math.min(d, 86400 - d) <= 120)) spaced.delete(k); }
    return list;
  }

  /* ---------- drawing: one WebGL layer for the dots and the models ---------- */
  let on = true, gl = null, progTag = null, progBox = null, buf = null, idx = null, nextFrame = 0, lastDrawAt = 0, framePer = 0, idleWait = false;   // (framePer: the screen's frame time, as last measured)
  // the vehicles on the street are drawn after the buildings, tested against their depth, so a house hides a tram
  // behind it; the outlines in tunnels come on top of the city, as if seen through it, and the badges on top of all
  // The timetable, the readings and the queues at the stops are worked through four times a second (vehicles(), the
  // costly part: every line in view and every trip on it). For the frames in between each vehicle moves evenly along
  // its line from where it is drawn to where the round has it, so it is drawn up to a quarter second behind the clock
  // (the real times are known to half a minute): never back, never past a stop. A view that leaves the box of the
  // last round (a jump, a fast swipe) gets its round at once
  // While the map moves (a pinch, a swipe) a round lasts a second instead: each round is one block of work in one
  // frame, on a phone 5 to 15 ms, and four of them a second made zooming stutter. Such a round looks as far ahead as
  // it is longer (three quarters of a second), so at its end each vehicle is where a short round would have it: the
  // same pace before, during and after, never ahead of the clock. Its box reaches a quarter of the view further out
  // on every side, so zooming out stays inside it
  const ROUND = 250, MOVING_ROUND = 1000, lastDrawn = new Map();   // (per vehicle where it was drawn last)
  // (a trip drawn in the last minute: on the map, out on its way or standing at its first stop, see vehicles())
  const onItsWay = (key) => { const w = lastDrawn.get(key); return !!w && testNow() - w.t < 60000; };
  let fromAt = 0, lastFrame = 0, fastest = 0;
  let round = [], roundAt = -1e9, roundLen = ROUND, targetAt = -1e9, roundBox = [0, 0, 0, 0];
  function glide(t) {
    const b = map.getBounds(), w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
    const left = w < roundBox[0] || s < roundBox[1] || e > roundBox[2] || n > roundBox[3];
    if (left || t - roundAt >= roundLen) {
      const was = new Map(round.map((q) => [q.key, q.along]));
      const moving = map.isMoving();
      // (the rounds keep an even beat, whenever the frame comes that works one through)
      const beat = left || t - roundAt >= 2 * roundLen ? t : roundAt + roundLen;
      let len = moving ? MOVING_ROUND : ROUND, ahead = len - ROUND;
      // (never a time before the last round's: a jump out of the box in the middle of a long round, the map not
      // moving, would have looked up to 0.75 s back; that round lasts as much longer instead)
      if (beat + ahead < targetAt) { ahead = targetAt - beat; len = ahead + ROUND; }
      // the round's goal is the clock at its own beat, not at the frame that works it through (up to a frame later):
      // every round then covers the same stretch of time in the same time, and a vehicle keeps an even pace. With
      // the frame's moment the goal moved on by up to a frame's worth while the end stayed on the beat, and the
      // speed stepped by a few percent four times a second (seen as a shiver in the driver's view)
      targetAt = beat + ahead;
      const px = moving ? Math.min(0.03, Math.max(0.004, (e - w) / 4)) : 0.004, py = moving ? Math.min(0.03, Math.max(0.004, (n - s) / 4)) : 0.004;
      roundBox = [w - px, s - py, e + px, n + py];
      roundAhead = targetAt - t; roundBack = len / 1000;
      const v0 = TEST ? performance.now() : 0;
      round = vehicles(roundBox, left);
      if (TEST) { const dv = performance.now() - v0; stats.vehMs += dv; stats.vehN++; stats.vehMax = Math.max(stats.vehMax, dv); }
      for (const q of round) {
        // (set to another place: there at once, as before; new in view: from where it was a round's length earlier,
        // so it glides on from the start instead of standing a round)
        const from = was.get(q.key);
        q.to = q.along;
        q.from = from != null ? (Math.abs(q.to - from) < 60 ? from : q.to) : q.back != null && q.back <= q.to && q.to - q.back < 60 ? q.back : q.to;
      }
      roundAt = beat;
      roundLen = len;
      fromAt = lastFrame;   // from where it was drawn at the last frame to its new place at the end of this round
    }
    const f = Math.min(1, Math.max(0, (t - fromAt) / Math.max(1, roundAt + roundLen - fromAt)));
    lastFrame = t;
    let far = 0;
    for (const q of round) {
      // (the fastest one in view, in metres a second, for the frames' pace: see the badges' render)
      if (q.to - q.from > far && (!q.under || q.key === xrayKey) && q.x > w - 0.001 && q.x < e + 0.001 && q.y > s - 0.0007 && q.y < n + 0.0007) far = q.to - q.from;
      if (q.from !== q.to) q.along = q.from + (q.to - q.from) * f;
      // never backwards: a vehicle is never drawn behind where it was drawn last on the same course (it stands a
      // moment instead); only a place more than 60 m back (another place altogether) is taken as it is
      const was = lastDrawn.get(q.key);
      if (was && was.pi === q.pi && q.along < was.along && was.along - q.along < 60) q.along = was.along;
      if (q.from !== q.to || q.along !== q.to) { const at = shapeAt(P[q.pi], q.along); q.x = at[0]; q.y = at[1]; }
      if (was) { was.pi = q.pi; was.along = q.along; was.t = t; } else lastDrawn.set(q.key, { pi: q.pi, along: q.along, t });
    }
    if (lastDrawn.size > 2000) for (const [k, v] of lastDrawn) if (t - v.t > 60000) lastDrawn.delete(k);
    fastest = Math.min(60, (far * 1000) / Math.max(1, roundAt + roundLen - fromAt));
    return round;
  }
  const solidLayer = {
    id: layer, type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost, see app.js: what was made in the old one is void, made anew)
    onAdd(_, g) {
      if (gl) dropGl(false);
      gl = g;
      progTag = program(gl, TAG_VS, TAG_FS);
      progBox = program(gl, BOX_VS, BOX_FS);
      buf = gl.createBuffer(); idx = gl.createBuffer();
    },
    onRemove() { dropGl(true); },
    render(g, o) {
      const z = map.getZoom();
      built = false;
      if (!on || z < lowest || paused?.()) { live = []; return; }
      live = glide(testNow());
      if (z >= MODELS_FROM) drawModels(matrixOf(o), "solid");
    },
  };
  const topLayer = {
    id: layer + "-top", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < lowest || paused?.()) return;
      if (z >= MODELS_FROM) drawModels(matrixOf(o), "ghost");
    },
  };
  // the badges above everything, the places' icons too: a U-Bahn sign or a café must not sit on a moving line's number
  const badgeLayer = {
    id: layer + "-badges", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < lowest || paused?.()) return;
      drawBadges(matrixOf(o), z);
      // (this frame's matrix, as drawn, for a tap: see pick)
      hitM = matrix64; hitO = origin.slice();
      refreshLive();
      // the next frame while vehicles are in view, at every zoom and also while nobody touches the map (they move the
      // same far out as close up): about 30 a second, or every frame the screen shows (60 fps, chosen in the
      // settings); to save power (chosen, or reduced motion asked for in the system) only as often as they move a
      // pixel. Nothing while none is in view. Each frame redraws the whole map, so this is the cost
      // (vehicles came into a view that had none: not up to five seconds later, when the wait for an empty view ends)
      // (a badge fading in or out wants frames as the vehicles do, at their pace: asked for at once, as it was, some
      // badge was always fading where many vehicles are in view and the map was drawn up to sixty times a second)
      const busy = live.length || pending.length || badgeFading;
      if (idleWait && busy) { clearTimeout(nextFrame); nextFrame = 0; idleWait = false; }
      // (the time of the screen frame this is drawn in, not of this line in it)
      const drawnBefore = lastDrawAt;
      lastDrawAt = document.timeline?.currentTime ?? performance.now();
      // (framePer, the screen's frame time as the ticks below last saw it, taken for a slow screen's after one late frame:
      // from then on every frame asked for the next at once, sixty a second for good instead of thirty. Two frames
      // drawn closer together than that say what the screen can really do)
      if (framePer && lastDrawAt - drawnBefore > 2 && lastDrawAt - drawnBefore < framePer - 4) framePer = lastDrawAt - drawnBefore;
      let target = fpsMode === "60" ? 1000 / 60 : 1000 / 30;
      // (and never more often than the fastest of them moves one pixel of the drawn picture, ten a second at least so
      // they still glide: over the whole inner city a tram takes a tenth of a second for a pixel, and thirty frames a
      // second drew the same picture two or three times. Close up, where they cross several pixels a frame, as before.
      // A tilted view shows what is near up to twice as large; a fading badge keeps the full pace)
      if (!badgeFading) {
        const dpx = (fastest / (40075016.7 * Math.cos(map.getCenter().lat * R) / (512 * 2 ** z))) * map.getPixelRatio() * (1 + map.getPitch() / 60);
        target = Math.max(target, Math.min(100, 1000 / Math.max(1, dpx)));
      }
      // (far out, below the city's Öffis, the trains move a pixel in a second or more: drawn only as often as that, as
      // in the power saving mode, so a view of all Austria does not redraw the map 30 times a second)
      const eco = (fpsMode === "eco" || calm.matches || z < 13) && !badgeFading;
      // (a repaint asked for now is drawn in the next screen frame: where that is late enough, asked for at once)
      if (busy && !nextFrame && !eco && framePer && framePer >= target - framePer / 2) map.triggerRepaint();
      else if (busy && !nextFrame && !eco) {
        // by the screen's frames, not by a timer. A repaint asked for in a frame is drawn in the one after it (the
        // map asks for its own frame), so it is asked for one frame ahead: in the frame from which the next is a 30th
        // (60th) of a second after the last drawing, with half a frame to spare
        nextFrame = 1;
        let prev = lastDrawAt;
        const tick = (ts) => {
          if (document.hidden) { nextFrame = 0; return; }
          // (one late frame is not a slow screen: its frame time grows by a quarter at most per frame seen)
          const per = Math.min(34, Math.max(4, ts - prev)); prev = ts; framePer = framePer ? Math.min(per, framePer * 1.25) : per;
          if (ts + per - lastDrawAt >= target - per / 2) { nextFrame = 0; map.triggerRepaint(); } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else if (busy && !nextFrame) {
        let every = 33;
        if (fpsMode === "eco" || (calm.matches && fpsMode !== "60") || z < 13) {
          const metresPerPx = 40075016.7 * Math.cos(map.getCenter().lat * R) / (512 * 2 ** z);
          // (a train as fast as 40 m/s, the others 10)
          // (only the long-distance trains far out, below minZoom: a pixel takes them seconds, so the map is redrawn
          // as seldom as that, up to every five seconds)
          every = Math.min(z < minZoom ? 5000 : 500, Math.max(33, 1000 / ((z < 13 ? 40 : 10) / metresPerPx)));
          if (performance.now() - lastInput > 30000) every = Math.max(every, 500);
          if (calm.matches) every = Math.max(every, 1000);
        }
        nextFrame = setTimeout(() => { nextFrame = 0; if (!document.hidden) map.triggerRepaint(); }, every);
      } else if (!nextFrame) { idleWait = true; nextFrame = setTimeout(() => { nextFrame = 0; idleWait = false; if (!document.hidden) map.triggerRepaint(); }, 5000); }
    },
  };
  // positions relative to the middle of the view: the GPU works in single precision, which over whole-world
  // coordinates rounds to a few metres and makes everything shiver while the map moves. The offset of the middle is
  // folded into the matrix here, in double precision, and the vertices stay small numbers
  let origin = [0, 0], matrix64 = null;
  const matrixOf = (o) => {
    const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0);
    origin = [c.x, c.y];
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c.x + M[4 + i] * c.y + M[12 + i];
    matrix64 = out;
    return new Float32Array(out);
  };
  map.addLayer(solidLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(topLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  // (the outlines in tunnels exist only close up: further out the map skips that layer, and the state it sets up
  // again after every custom layer)
  map.setLayerZoomRange(layer + "-top", MODELS_FROM, 24);
  map.addLayer(badgeLayer);

  // the models: every vehicle drawn from the shapes of its parts (see TYPES: the cars of a U-Bahn train, the modules
  // of a tram, a bus), each shape built once and drawn in one call for all the parts that use it (instanced). Per part
  // a frame only says where it stands, which way it points, how it tilts on a ramp and its colours (24 numbers); the
  // shapes themselves stay on the GPU. Built once a frame, by the pass that comes first (the street's), and kept for
  // the other (the tunnels'). In a tunnel a part is only its flat outline in its line's colour, made here every frame
  // (four corners a part, 16 numbers a corner)
  const mesh = () => ({ v: new Float32Array(16384), n: 0, ix: new Uint32Array(1536), m: 0 });
  const ghost = mesh();
  let built = false;   // for the vehicles of this frame (see solidLayer)
  // one face of an outline: its four corners with what the shader needs to paint it
  function face(M, pts, uvs, f, flags, len, wid, body, extra, shade) {
    if (M.n + 64 > M.v.length) { const v = new Float32Array(M.v.length * 2); v.set(M.v); M.v = v; }
    if (M.m + 6 > M.ix.length) { const ix = new Uint32Array(M.ix.length * 2); ix.set(M.ix); M.ix = ix; }
    const v = M.v, ix = M.ix, s0 = M.n / 16;
    let n = M.n;
    for (let i = 0; i < 4; i++) {
      const c = pts[i], uv = uvs[i];
      v[n] = c[0]; v[n + 1] = c[1]; v[n + 2] = c[2]; v[n + 3] = uv[0]; v[n + 4] = uv[1];
      v[n + 5] = f; v[n + 6] = flags; v[n + 7] = len; v[n + 8] = wid;
      v[n + 9] = body[0]; v[n + 10] = body[1]; v[n + 11] = body[2]; v[n + 12] = extra[0]; v[n + 13] = extra[1]; v[n + 14] = extra[2];
      v[n + 15] = shade;
      n += 16;
    }
    M.n = n;
    const m = M.m;
    ix[m] = s0; ix[m + 1] = s0 + 1; ix[m + 2] = s0 + 2; ix[m + 3] = s0; ix[m + 4] = s0 + 2; ix[m + 5] = s0 + 3;
    M.m = m + 6;
  }
  // which vehicle a trip runs with (see pickType)
  const typeOf = (pi, key) => pickType(P[pi], key);
  // tram ads are off: every tram runs in its plain fleet livery
  const adOf = () => -1;
  // the destination displays on the vehicles' cabs: the line and where it goes, amber on black as on the real ones.
  // One slot each in a texture of 2 x 32 slots of 256 x 32 px, written when a new one is needed (the one used least
  // recently gives way)
  const SIGN_W = 256, SIGN_H = 32, SIGN_COLS = 2, SIGN_ROWS = 32, signs = new Map();
  let signCanvas = null, signTex = null, signDirty = false, signFrame = 0;
  function signFor(p) {
    const key = p.line + "|" + p.dest;
    let s = signs.get(key);
    if (!s) {
      let slot = signs.size;
      if (slot >= SIGN_COLS * SIGN_ROWS) {
        let oldKey = null, old = Infinity;
        for (const [k, v] of signs) if (v.seen < old) { old = v.seen; oldKey = k; }
        slot = signs.get(oldKey).slot; signs.delete(oldKey);
      }
      s = { slot, seen: 0 }; signs.set(key, s);
      if (!signCanvas) { signCanvas = document.createElement("canvas"); signCanvas.width = SIGN_W * SIGN_COLS; signCanvas.height = SIGN_H * SIGN_ROWS; }
      const g = signCanvas.getContext("2d"), x = (slot % SIGN_COLS) * SIGN_W, y = Math.floor(slot / SIGN_COLS) * SIGN_H;
      const face = (w, px) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
      g.fillStyle = "#0B0A08"; g.fillRect(x, y, SIGN_W, SIGN_H);
      g.fillStyle = SIGN_INK[city] || "#FFB238"; g.textBaseline = "middle"; g.textAlign = "left";
      // (the line number large, the full height of the display, as on the real ones the first thing read from afar;
      // where it goes smaller beside it)
      g.font = face(700, 32);
      const lw = g.measureText(p.line).width;
      g.fillText(p.line, x + 7, y + SIGN_H / 2 + 2);
      const room = SIGN_W - lw - 30;
      let px = 21; g.font = face(600, px);
      while (g.measureText(p.dest).width > room && px > 13) g.font = face(600, --px);
      g.textAlign = "center"; g.fillText(p.dest, x + lw + 18 + room / 2, y + SIGN_H / 2 + 1, room);
      signDirty = true;
    }
    s.seen = signFrame;
    return s.slot;
  }
  // the ads' pictures (see ADS): each fetched when a tram that carries it is first drawn (nothing for a map without
  // one), then kept on the GPU in 16-bit colour (the ads are flat colours; half the memory of 32-bit) with its
  // mipmaps and, where the GPU has it, anisotropic filtering, so the words stay sharp seen at a slant: 3.9 MB each
  // (adWait: per campaign, until when no new fetch of it starts. One under way has 20 s: a fetch or a decode that
  // never settled, or one whose result came after the context it was for had gone, left every tram plain for the
  // rest of the session. One that failed is asked again after half a minute, the tram plain until then)
  const AD_V = new URL(import.meta.url).search, adBits = [], adWait = [];
  let adTex = [], adNone = null, aniso;
  function adWanted(c) {
    const now = performance.now();
    if (adTex[c] || adBits[c] || now < (adWait[c] || 0)) return;
    adWait[c] = now + 20000;
    fetch(new URL(`./ads/${ADS[c].file}.png${AD_V}`, import.meta.url))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }))
      // (a second one for the same campaign, the first already there: let go at once, not kept beside it)
      .then((bm) => { if (adTex[c] || adBits[c]) { bm.close(); return; } adBits[c] = bm; adWait[c] = 0; map.triggerRepaint(); })
      .catch((e) => { adWait[c] = performance.now() + 30000; if (TEST) console.warn("ad picture", ADS[c].file, String(e?.message || e)); });
  }
  // its texture, made from the fetched picture on first use (null: not fetched yet)
  function adTexture(c) {
    if (adTex[c]) return adTex[c];
    const bm = adBits[c];
    if (!bm) return null;
    gl.activeTexture(gl.TEXTURE2);
    const t = gl.createTexture();
    // (an upload that throws (a picture let go) or finds no memory: that texture deleted, not one more made and lost
    // in every frame after; the picture fetched again in half a minute)
    try {
      if (!bm.width) throw new Error("picture let go");
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(bm.width, bm.height))), gl.RGB565, bm.width, bm.height);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGB, gl.UNSIGNED_BYTE, bm);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (gl.getError() === gl.OUT_OF_MEMORY) throw new Error("out of memory");
    } catch (e) {
      gl.deleteTexture(t); gl.activeTexture(gl.TEXTURE0);
      bm.close(); adBits[c] = null; adWait[c] = performance.now() + 30000;
      if (TEST) console.warn("ad texture", ADS[c].file, String(e?.message || e));
      return null;
    }
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (aniso === undefined) aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.activeTexture(gl.TEXTURE0);
    bm.close(); adBits[c] = null;
    if (TEST) (window.__vehAdTex ||= []).push(ADS[c].file);
    return (adTex[c] = t);
  }
  // (on the ads' unit while the vehicles are drawn: a texture of their own, never one the map may be drawing into)
  function adBind(t) {
    gl.activeTexture(gl.TEXTURE2);
    if (!t && !adNone) {
      adNone = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, adNone);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    } else gl.bindTexture(gl.TEXTURE_2D, t || adNone);
    gl.activeTexture(gl.TEXTURE0);
  }
  // wholly out of the picture: its middle and both ends, on the ground and at roof height, all behind the camera
  // or all beyond the same edge of the screen by more than a third of it. Tilted, the view's box reaches far beyond
  // the screen, and most of the vehicles in it are never seen (37 in the box over the Ring at zoom 17, 3 to 5 on
  // screen): those get no model. (m: the frame's matrix, see matrixOf)
  const EDGES = [[0, 1], [0, -1], [1, 1], [1, -1]];
  const outOfSight = (q, m) => {
    const p = P[q.pi], V = typeOf(q.pi, q.key), half = V.total / 2 + 2, seen = [];
    for (const d of [0, half, -half]) {
      const at = d || p.kind === "bus" ? courseAt(p, q.along + d) : [q.x, q.y], c = maplibregl.MercatorCoordinate.fromLngLat([at[0], at[1]], 0);
      const x = c.x - origin[0], y = c.y - origin[1], top = (V.h + 3 + (q.under ? 0 : liftAt(p, q.along + d))) * c.meterInMercatorCoordinateUnits();
      for (const z of [0, top]) {
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w > 0) seen.push([(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]);
      }
    }
    if (!seen.length) return true;
    return seen.length === 6 && EDGES.some(([i, side]) => seen.every((n) => n[i] * side > 1.6));
  };
  // this frame's parts, per shape: IS numbers each (see CAR_VS for what they are)
  const IS = 24, inst = [], instN = [], instOff = [];
  let instAll = new Float32Array(IS * 256), geo = null, vao = null, instBuf = null, progCar = null, anyMetro = false;
  // (the followed vehicle, see xray(): its parts' places in this frame's runs, shape and number, while it is put)
  let xrayKey = null, xrayOn = false;
  const xrayAt = [];
  function put(mi, ox, oy, ux, uy, sx, sy, sz, lb, slope, flags, sign, V, p, bend = 0) {
    if (mi == null) return;
    let a = inst[mi];
    const n = instN[mi] || 0;
    if (xrayOn) xrayAt.push(mi, n);
    if (!a || (n + 1) * IS > a.length) { const b = new Float32Array(Math.max(IS * 16, (n + 1) * IS * 2)); if (a) b.set(a); a = inst[mi] = b; }
    const o = n * IS;
    a[o] = ox; a[o + 1] = oy; a[o + 2] = ux; a[o + 3] = uy;
    a[o + 4] = sx; a[o + 5] = sy; a[o + 6] = sz; a[o + 7] = lb;
    a[o + 8] = slope; a[o + 9] = flags; a[o + 10] = sign; a[o + 11] = bend;
    a[o + 12] = V.c1[0]; a[o + 13] = V.c1[1]; a[o + 14] = V.c1[2];
    a[o + 15] = V.c2[0]; a[o + 16] = V.c2[1]; a[o + 17] = V.c2[2];
    a[o + 18] = V.c3[0]; a[o + 19] = V.c3[1]; a[o + 20] = V.c3[2];
    a[o + 21] = p.c[0]; a[o + 22] = p.c[1]; a[o + 23] = p.c[2];
    instN[mi] = n + 1;
  }
  // where each part of a vehicle stands, its middle at a distance along its course: per part its back on the map (bx,
  // by), which way it points (ux, uy) and the distance along at its middle (for the heights on a ramp). Kept from call
  // to call, nothing made new in a frame
  const poses = [];
  // A bus's course is its street's axis from OpenStreetMap, a tram's its track: a corner there is a few points 2 to
  // 5 m apart, each a kink of 10 to 30 degrees, and on a straight stretch the points zigzag a little. Followed as it
  // is, a model turns in small jolts at every kink. A city's models follow the course smoothed instead (see
  // smoothCourse: a bus's over 6 m each way, a track's over 4 m, and eased where it turns tighter than the vehicle
  // can); each smoothed point belongs to the same distance along the course as before, so a vehicle still stands at
  // its stop. In metres from the course's first point, made when a model first needs it
  // Where a bus course has another one running the other way on the same street axis (within 2.6 m, a bus's width:
  // most courses are the street's middle line), both keep to their own lane: the smoothed course moved 1.6 m to the right of its
  // way (London: to the left), eased in and out over 15 m. A grid of every bus course's pieces in 20 m cells, made
  // once (per piece its pattern and point, every cell it comes within 2 m of): in slices of 8 ms while the browser
  // is idle after the start (all of it 100 ms and more on a phone), the rest at once when a bus model needs it first
  const LEFT = city === "london", LANE = 1.6, LANE_EASE = 15, BC = 20, busCells = new Map();
  let lanePi = 0;
  if (TEST) HOOK.__vehLaneMs = 0;
  const laneGrid = (until) => {
    const t0 = TEST ? performance.now() : 0;
    for (; lanePi < P.length && performance.now() < until; lanePi++) {
      const p = P[lanePi], pi = lanePi;
      if (!p || p.kind !== "bus") continue;
      for (let i = 1; i < p.g.length; i++) {
        const ax = p.g[i - 1][0] * kx, ay = p.g[i - 1][1] * ky, bx = p.g[i][0] * kx, by = p.g[i][1] * ky;
        for (let gx = Math.floor((Math.min(ax, bx) - 2) / BC); gx <= Math.floor((Math.max(ax, bx) + 2) / BC); gx++)
          for (let gy = Math.floor((Math.min(ay, by) - 2) / BC); gy <= Math.floor((Math.max(ay, by) + 2) / BC); gy++) {
            const k = gx * 1e6 + gy, c = busCells.get(k);
            if (c) c.push(pi * 1e5 + i); else busCells.set(k, [pi * 1e5 + i]);
          }
      }
    }
    if (TEST) HOOK.__vehLaneMs += performance.now() - t0;
  };
  const later = (f) => (globalThis.requestIdleCallback ? requestIdleCallback(f, { timeout: 1000 }) : setTimeout(f, 50));
  const laneIdle = () => { if (!on || lanePi >= P.length) return; laneGrid(performance.now() + 8); if (lanePi < P.length) later(laneIdle); };
  later(laneIdle);
  // (x, y in metres east and north, hx, hy the way it runs there)
  const opposed = (p, x, y, hx, hy) => {
    if (lanePi < P.length) laneGrid(Infinity);
    for (const v of busCells.get(Math.floor(x / BC) * 1e6 + Math.floor(y / BC)) || []) {
      const o = P[Math.floor(v / 1e5)];
      if (o === p) continue;
      const i = v % 1e5, ax = o.g[i - 1][0] * kx, ay = o.g[i - 1][1] * ky, dx = o.g[i][0] * kx - ax, dy = o.g[i][1] * ky - ay, l = Math.hypot(dx, dy);
      if (l < 1e-6 || (dx * hx + dy * hy) / l > -0.7) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l)));
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < 2.6) return true;
    }
    return false;
  };
  let smoothN = 0;
  function smoothOf(p) {
    if (p.sm) return p.sm;
    // (kept for at most 300 courses at a time, about 50 KB each)
    if (++smoothN > 300) { for (const q of P) q.sm = null; smoothN = 1; }
    const total = p.cum[p.cum.length - 1], n = Math.max(2, Math.floor(total) + 1), x0 = p.g[0][0], y0 = p.g[0][1];
    const rx = new Float32Array(n), ry = new Float32Array(n);
    for (let i = 0, seg = 1; i < n; i++) {
      const d = Math.min(i, total);
      while (seg < p.cum.length - 1 && p.cum[seg] < d) seg++;
      const a = p.g[seg - 1], b = p.g[seg], u = (d - p.cum[seg - 1]) / Math.max(1e-6, p.cum[seg] - p.cum[seg - 1]);
      rx[i] = (a[0] + (b[0] - a[0]) * u - x0) * kx; ry[i] = (a[1] + (b[1] - a[1]) * u - y0) * ky;
    }
    const { x, y } = smoothCourse(rx, ry, p.kind === "bus" ? "bus" : "rail");
    // its own lane where a course runs the other way on the same axis: looked at every 2 m, then how far each metre
    // is from such a stretch (both ways), eased over 15 m
    let ox = null, oy = null;
    if (p.kind === "bus") {
      const far = new Float32Array(n).fill(1e9), X0 = x0 * kx, Y0 = y0 * ky;
      let any = false;
      for (let i = 0; i < n; i += 2) {
        const j = Math.min(n - 1, i + 1), h = Math.max(0, i - 1), hx = rx[j] - rx[h], hy = ry[j] - ry[h], hl = Math.hypot(hx, hy);
        if (hl > 1e-6 && opposed(p, X0 + rx[i], Y0 + ry[i], hx / hl, hy / hl)) { far[i] = 0; if (i + 1 < n) far[i + 1] = 0; any = true; }
      }
      if (any) {
        for (let i = 1; i < n; i++) far[i] = Math.min(far[i], far[i - 1] + 1);
        for (let i = n - 2; i >= 0; i--) far[i] = Math.min(far[i], far[i + 1] + 1);
        ox = new Float32Array(n); oy = new Float32Array(n);
        const side = LEFT ? -1 : 1;
        for (let i = 0; i < n; i++) {
          const f = Math.max(0, 1 - far[i] / LANE_EASE);
          if (!f) continue;
          const j = Math.min(n - 1, i + 1), h = Math.max(0, i - 1), hx = x[j] - x[h], hy = y[j] - y[h], hl = Math.hypot(hx, hy) || 1;
          // (to the right of the way: (hy, -hx))
          const e = f * f * (3 - 2 * f) * LANE * side;
          ox[i] = (hy / hl) * e; oy[i] = (-hx / hl) * e;
        }
        for (let i = 0; i < n; i++) { x[i] += ox[i]; y[i] += oy[i]; }
      }
    }
    return (p.sm = { x, y, n, x0, y0, ox, oy });
  }
  // a point on a bus's smoothed course d metres along it, in metres (before its start and past its end straight on,
  // as trackAt), into out
  function smoothAt(S, d, out) {
    const i = Math.max(0, Math.min(S.n - 2, Math.floor(d))), u = d - i;
    out[0] = S.x[i] + (S.x[i + 1] - S.x[i]) * u; out[1] = S.y[i] + (S.y[i + 1] - S.y[i]) * u;
    return out;
  }
  const A_ = [0, 0], B_ = [0, 0];
  // a point on the course a vehicle is drawn on, d metres along it, with its way there: a bus's smoothed one in its
  // own lane (see smoothOf), else the track (straight on past the ends, as trackAt). For the driver's view, the taps
  // and what is out of sight, so they all go by the course the models stand on
  function courseAt(p, d, mid) {
    if (trains) return trackAt(p, d, mid);
    const S = smoothOf(p), total = p.cum[p.cum.length - 1], c = Math.max(0, Math.min(total, d));
    smoothAt(S, c, A_); smoothAt(S, Math.min(total, c + 1), B_);
    let hx = B_[0] - A_[0], hy = B_[1] - A_[1];
    if (c + 1 > total) { smoothAt(S, Math.max(0, c - 1), B_); hx = A_[0] - B_[0]; hy = A_[1] - B_[1]; }
    const l = Math.hypot(hx, hy) || 1, over = d - c;
    return [S.x0 + (A_[0] + (hx / l) * over) / kx, S.y0 + (A_[1] + (hy / l) * over) / ky, hx / l, hy / l];
  }
  // where a vehicle's parts stand (see articulate): on the smoothed course a city's models drive on (see smoothOf),
  // a train's on its track as it is (its curves are wide; trackAt turns it at a terminus and moves it to another
  // platform). Per part bx, by (its back on the map), ux, uy, mid, bend, flags
  // (side: metres to the left of its way, a bus pulled out to pass one that stands, a train passing another, see space())
  const TA = { p: null, along: 0, x0: 0, y0: 0, k: 0 };
  const trainAt = (d, out) => { const h = trackAt(TA.p, d, TA.along); out[0] = (h[0] - TA.x0) * TA.k; out[1] = (h[1] - TA.y0) * ky; return out; };
  let SA = null;
  const cityAt = (d, out) => smoothAt(SA, d, out);
  function placeParts(p, V, along, side = 0) {
    let x0, y0, k;
    if (trains) {
      const h = trackAt(p, along, along);
      TA.p = p; TA.along = along; TA.x0 = x0 = h[0]; TA.y0 = y0 = h[1]; TA.k = k = kxAt(h[1]);
      articulate(V, trainAt, along, poses);
    } else {
      SA = smoothOf(p); x0 = SA.x0; y0 = SA.y0; k = kx;
      articulate(V, cityAt, along, poses);
    }
    for (let i = 0; i < V.parts.length; i++) { const o = poses[i]; o.bx = x0 + (o.X - o.uy * side) / k; o.by = y0 + (o.Y + o.ux * side) / ky; }
    return poses;
  }
  // (?test: the parts of a trip's vehicle at a distance along its course, for the browser tests)
  if (TEST) {
    HOOK.__vehParts = (pi, key, along, side = 0) => { const V = typeOf(pi, key); return placeParts(P[pi], V, along, side).slice(0, V.parts.length).map((o, k) => ({ ...o, len: V.parts[k].len, gap: V.parts[k].gap, w: V.w, h: V.h })); };
    // a trip's lateness as a reading would set it (seconds, at where it is): two trips put on one spot
    HOOK.__vehLate = (key, sec) => { setLate(key, sec, null, true); map.triggerRepaint(); };
    // one step of the drawing's clock without a frame: the rounds and the gliding at time t (as testNow), for the
    // spacing test (scripts/test_spacing.mjs)
    HOOK.__vehStep = (t) => { window.__vehFreezeAt = t; live = glide(t); return live.length; };
    HOOK.__vehPattern = (pi) => { const p = P[pi]; return { line: p.line, kind: p.kind, at: p.at, o: p.o, total: p.cum[p.cum.length - 1], starts: p.starts, t: p.t, s: p.s, under: p.under }; };
    HOOK.__vehShape = (pi, d) => shapeAt(P[pi], d);
    // how far a point is from a course as drawn, in metres
    HOOK.__vehOff = (pi, x, y) => {
      let best = Infinity;
      const kx = kxAt(y);
      for (let i = 1; i < P[pi].g.length; i++) {
        const [ax, ay] = P[pi].g[i - 1], [bx, by] = P[pi].g[i], dx = (bx - ax) * kx, dy = (by - ay) * ky, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * kx * dx + (y - ay) * ky * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot((ax - x) * kx + dx * t, (ay - y) * ky + dy * t));
      }
      return best;
    };
    // the smoothed course of a bus against the drawn one: the largest distance between them, in metres
    // (without its own lane's offset, see smoothOf; __vehLane: the largest offset)
    HOOK.__vehSmoothDev = (pi) => { const S = smoothOf(P[pi]); let m = 0; for (let i = 0; i < S.n; i++) { const [x, y] = shapeAt(P[pi], i); m = Math.max(m, Math.hypot(S.x[i] - (S.ox ? S.ox[i] : 0) - (x - S.x0) * kx, S.y[i] - (S.oy ? S.oy[i] : 0) - (y - S.y0) * ky)); } return m; };
    HOOK.__vehLane = (pi) => { const S = smoothOf(P[pi]); let m = 0; if (S.ox) for (let i = 0; i < S.n; i++) m = Math.max(m, Math.hypot(S.ox[i], S.oy[i])); return m; };
    HOOK.__vehCourse = (pi, d) => courseAt(P[pi], d);
    HOOK.__vehSpaced = (key) => spaced.get(key);
  }
  // A body leans out of a bend on its springs, the more the faster it goes: its roll (radians, to the left of its way)
  // -ROLL times its speed squared times the course's curvature at its middle (metres, see smoothOf), at most ROLL_MAX:
  // a tram at 18 km/h in a curve of 20 m about 0.9 degrees, a bus at its fastest through a corner 1.7. Its speed:
  // how far it went since the last frame, eased over half a second (per trip, forgotten after 2,000)
  const ROLL = 0.012, ROLL_MAX = 0.03, speeds = new Map(), RL_A = [0, 0], RL_B = [0, 0], RL_C = [0, 0];
  function speedOf(q) {
    const t = performance.now(), o = speeds.get(q.key);
    if (!o) { if (speeds.size > 2000) speeds.clear(); speeds.set(q.key, { a: q.along, t, v: 0 }); return 0; }
    const dt = (t - o.t) / 1000, da = q.along - o.a;
    if (dt <= 0) return o.v;
    if (dt > 2 || Math.abs(da) > 60) o.v = 0;
    else o.v += (Math.abs(da) / dt - o.v) * Math.min(1, dt / 0.5);
    o.a = q.along; o.t = t;
    return o.v;
  }
  // (the course's curvature at mid: its turn from 3 m before to 3 m after, on the course placeParts just used)
  function rollOf(mid, v) {
    cityAt(mid - 3, RL_A); cityAt(mid, RL_B); cityAt(mid + 3, RL_C);
    const ax = RL_B[0] - RL_A[0], ay = RL_B[1] - RL_A[1], bx = RL_C[0] - RL_B[0], by = RL_C[1] - RL_B[1];
    const k = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / 3;
    return Math.max(-ROLL_MAX, Math.min(ROLL_MAX, -ROLL * v * v * k));
  }
  function buildModels(matrix) {
    ghost.n = ghost.m = 0;
    xrayAt.length = 0;
    instN.fill(0);
    anyMetro = false;
    signFrame++;
    if (!geo) geo = geometry(trains);
    const detail = map.getZoom() >= DETAIL_FROM;
    // (the side view, see side(): the vehicle watched from beside it. Another one passing between it and the camera
    // would fill the picture, so a vehicle whose middle is on the camera's side of it, closer than the camera and
    // alongside it, is left out for that time)
    const S = soloKey == null ? null : live.find((q) => q.key === soloKey), Sh = S && shapeAt(P[S.pi], S.along);
    for (const q of live) {
      if (q.key === hidden || outOfSight(q, matrix)) continue;
      if (S && q !== S) {
        const dx = (q.x - S.x) * kxAt(S.y), dy = (q.y - S.y) * ky, hx = Sh[2], hy = Sh[3], right = (dx * hy - dy * hx) * soloSide;
        if (right > 1 && right < soloD + 3 && Math.abs(dx * hx + dy * hy) < 40) continue;
      }
      if (TEST) stats.models++;
      const p = P[q.pi], V = typeOf(q.pi, q.key);
      // the whole vehicle is either underground or on the street (decided at its middle, see vehicles())
      const under = q.under, outline = [0, 0, 0], ad = under ? -1 : adOf(q.pi, q.key);
      if (ad >= 0) adWanted(ad);
      placeParts(p, V, q.along, q.side);
      const speed = trains || under ? 0 : speedOf(q);
      xrayOn = q.key === xrayKey && !under;
      for (let k = 0; k < V.parts.length; k++) {
        const part = V.parts[k], l = part.len, { bx, by, ux, uy, mid } = poses[k];
        // (its body leaning out of a bend: the roll in the length of its way, see CAR_VS; turned round, the other way)
        const roll = speed > 0.5 ? rollOf(mid, speed) : 0, rx = ux * (1 + roll), ry = uy * (1 + roll), qx = -ux * (1 - roll), qy = -uy * (1 - roll);
        // on a viaduct: up on its deck; on a ramp tilted along its length, from the height at its back to the height
        // at its front (level parts at their own heights would show steps)
        const liftB = under ? 0 : liftAt(p, mid - l / 2), liftF = under ? 0 : liftAt(p, mid + l / 2);
        // the part's back on the map once, its other points by the metre from there, east, north and up (over a
        // part's length the map is flat to well under a millimetre)
        const c0 = maplibregl.MercatorCoordinate.fromLngLat([bx, by], 0), ox = c0.x - origin[0], oy = c0.y - origin[1];
        const sx = 1 / (360 * kxAt(by)), sy = -1 / (360 * ky * Math.cos(by * R)), sz = c0.meterInMercatorCoordinateUnits();
        if (under) {
          // in a tunnel: the flat outline only
          const pt = (a, s) => [ox + (ux * a - uy * s) * sx, oy + (uy * a + ux * s) * sy, 0.05 * sz], hw = V.w / 2;
          outline[0] = l; outline[1] = V.w;
          face(ghost, [pt(0, hw), pt(l, hw), pt(l, -hw), pt(0, -hw)], [[0, 0], [l, 0], [l, V.w], [0, V.w]], 0, 0, l, V.w, p.c, outline, 1.08);
          continue;
        }
        if (V.kind === "metro" || V.train) anyMetro = true;
        const slope = (liftF - liftB) / l, sign = part.sign ? signFor(p) : -1;
        // (the joint to the part behind: in this part's own frame, behind its back)
        // (a bellows bent: its angle and the gap, as one number; a portal's flags: see CAR_VS)
        const bend = part.joint && poses[k].bend ? poses[k].bend + 8 * Math.round(part.gap * 100) : 0;
        if (part.jli != null && poses[k].pX != null && k < V.parts.length - 1) {
          // (the ULF's portal: from its own pose, its shape built about a point half the gap ahead of its middle, see
          // ULF_PORTAL: on a straight the module's back; leaning as the mean of the two modules it carries)
          const o = poses[k], h = part.gap / 2, dx = o.pX + o.pux * h - o.X, dy = o.pY + o.puy * h - o.Y;
          const pr = speed > 0.5 ? (roll + rollOf(poses[k + 1].mid, speed)) / 2 : 0;
          put(detail ? part.ji : part.jli, ox + dx * sx, oy + dy * sy, o.pux * (1 + pr), o.puy * (1 + pr), sx, sy, sz, liftB, slope, 0, -1, V, p);
        } else if (part.ji != null) put(part.ji, ox, oy, rx, ry, sx, sy, sz, liftB, slope, part.jflags, -1, V, p, bend);
        // a part turned round (the cab at a train's back): drawn from its front, pointing back. Its details (bogies,
        // wheels, the gear on the roof, a pantograph) only close up, where they are more than a pixel or two
        if (part.rev) {
          put(detail ? part.mi : part.li, ox + ux * l * sx, oy + uy * l * sy, qx, qy, sx, sy, sz, liftF, -slope, part.inner ? 3 : 1, sign, V, p);
          if (detail && part.di != null) put(part.di, ox + ux * l * sx, oy + uy * l * sy, qx, qy, sx, sy, sz, liftF, -slope, 1, -1, V, p);
        } else {
          put(detail ? part.mi : part.li, ox, oy, rx, ry, sx, sy, sz, liftB, slope, (part.inner ? 2 : 0) + (part.ji == null ? part.jflags : 0), sign, V, p, part.ji == null ? bend : 0);
          if (detail && part.di != null) put(part.di, ox, oy, rx, ry, sx, sy, sz, liftB, slope, 0, -1, V, p);
        }
        if (ad >= 0) {
          // its ads (see ADS): the band on a long middle module; the panel over the joint behind this part (the k-th
          // from the front) at the gap's middle, along the mean of this part's heading and the next one's
          if (part.mesh === FLX_2) put(geo.ad.band[ad], ox, oy, rx, ry, sx, sy, sz, liftB, slope, 0, -1, V, p);
          const nx = poses[k + 1];
          if (part.joint && nx && k + 1 < V.parts.length) {
            const h = part.gap / 2, mx = ux + nx.ux, my = uy + nx.uy, ml = Math.hypot(mx, my) || 1;
            // (in a curve the two parts bend against each other at the joint and their walls, half a metre along, came
            // through the panel: it stands out from the side as far as the bend needs, passed on in its flags as
            // 1000 + centimetres, see CAR_VS)
            const half = Math.sqrt(Math.max(0, (1 - (ux * nx.ux + uy * nx.uy)) / 2)), push = Math.min(0.4, 0.55 * half + 0.01);
            put(geo.ad.panel[ad], ox - ux * h * sx, oy - uy * h * sy, mx / ml, my / ml, sx, sy, sz, liftB - slope * h, slope, 1000 + Math.round(push * 100), k, V, p);
          }
        }
      }
    }
    xrayOn = false;
    // all parts in one buffer, the shapes' runs one after the other
    let total = 0;
    for (let mi = 0; mi < instN.length; mi++) total += instN[mi] || 0;
    if (instAll.length < total * IS) instAll = new Float32Array(Math.max(total * IS, instAll.length * 2));
    let at = 0;
    for (let mi = 0; mi < instN.length; mi++) {
      instOff[mi] = at;
      if (instN[mi]) { instAll.set(inst[mi].subarray(0, instN[mi] * IS), at * IS); at += instN[mi]; }
    }
    instAll.n = total;
  }
  // (?test: the time spent here, the corners and the draw calls, for the browser tests: window.__vehStats)
  // (vehMs, vehN, vehMax: the rounds' own time, vehicles() with its spacing)
  const stats = { frames: 0, ms: 0, verts: 0, calls: 0, max: 0, models: 0, vehMs: 0, vehN: 0, vehMax: 0, released: 0 };
  if (TEST) HOOK.__vehStats = stats;
  const SYNC = TEST && new URLSearchParams(location.search).has("vehsync"), px1 = new Uint8Array(4);
  // where the camera is, in the frame's own coordinates (for the light on the bodies): the point the matrix sends to
  // infinity, worked out from its inverse
  const eye = new Float32Array(3);
  function eyeOf(m) {
    const inv = invert4(m);
    if (!inv) return;
    const w = inv[11];
    if (Math.abs(w) < 1e-30) return;
    eye[0] = inv[8] / w; eye[1] = inv[9] / w; eye[2] = inv[10] / w;
  }
  const INST = [["i_o", 4, 0], ["i_s", 4, 4], ["i_t", 4, 8], ["i_c1", 3, 12], ["i_c2", 3, 15], ["i_c3", 3, 18], ["i_c4", 3, 21]];
  let carVb = null, carIb = null;
  // every GL object of the vehicles: deleted when the layer leaves the map, or only forgotten when the context they
  // were made in is lost (then made anew as they are needed: the programs in onAdd, the rest on first use)
  function dropGl(del) {
    if (del && gl) {
      for (const p of [progTag, progBox, progCar]) if (p) gl.deleteProgram(p.p);
      for (const b of [buf, idx, instBuf, carVb, carIb, bidx]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
      for (const t of [signTex, atlasTex, adNone, ...adTex]) if (t) gl.deleteTexture(t);
    }
    progTag = progBox = progCar = buf = idx = instBuf = carVb = carIb = vao = signTex = atlasTex = bidx = adNone = null;
    // (the ads' pictures fetched again when next needed; the extension object belongs to the context that went)
    adTex = []; adWait.length = 0; aniso = undefined;
    bidxCap = 0;
    signDirty = true;
  }
  function setupCars() {
    progCar ||= program(gl, CAR_VS, CAR_FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = (carVb = gl.createBuffer()), ib = (carIb = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    for (const [name, size, off] of [["a_p", 3, 0], ["a_n", 3, 3], ["a_m", 3, 6]]) {
      const loc = progCar.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VS * 4, off * 4); gl.vertexAttribDivisor(loc, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.ix, gl.STATIC_DRAW);
    instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name] of INST) {
      const loc = progCar.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
  }
  // (only: [shape, number in its run, ...]: those parts alone, the followed vehicle's)
  function carPass(matrix, xray, only = null) {
    gl.useProgram(progCar.p);
    gl.uniformMatrix4fv(progCar.u.u_matrix, false, matrix);
    gl.uniform3fv(progCar.u.u_eye, eye);
    gl.uniform1f(progCar.u.u_mode, xray ? (only ? 2 : 1) : 0);
    if (progCar.u.u_sign) gl.uniform1i(progCar.u.u_sign, 1);
    if (progCar.u.u_ad) { gl.uniform1i(progCar.u.u_ad, 2); adBind(null); }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    const runs = only ? only.length / 2 : geo.meshes.length;
    for (let r = 0; r < runs; r++) {
      const mi = only ? only[2 * r] : r, n = only ? 1 : instN[mi], g = geo.meshes[mi];
      // (the followed one: its bodies, without the details close up and the ads)
      if (!n || (xray && (only ? g.detail || g.ad != null : !g.metro || g.detail))) continue;
      // (an ad: its campaign's picture, or none until it has come)
      if (g.ad != null) { const t = adTexture(g.ad); if (!t) continue; adBind(t); }
      const base = (instOff[mi] + (only ? only[2 * r + 1] : 0)) * IS * 4;
      for (const [name, size, off] of INST) {
        const loc = progCar.a[name];
        if (loc != null && loc >= 0) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, IS * 4, base + off * 4);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.first * 4, n);
      if (TEST) { stats.verts += g.verts * n; stats.calls++; }
    }
    gl.bindVertexArray(null);
  }
  function drawModels(matrix, which) {
    if (SYNC) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);
    const t0 = TEST ? performance.now() : 0;
    if (!built) {
      buildModels(matrix); built = true; eyeOf(matrix);
      if (!vao) setupCars();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, instAll.subarray(0, instAll.n * IS), gl.DYNAMIC_DRAW);
      if (TEST) stats.frames++;
    }
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    if (signCanvas) {
      gl.activeTexture(gl.TEXTURE1);
      if (!signTex) {
        signTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, signTex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      } else gl.bindTexture(gl.TEXTURE_2D, signTex);
      if (signDirty) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signCanvas); signDirty = false; }
      gl.activeTexture(gl.TEXTURE0);
    }
    if (which === "ghost") {
      // in a tunnel: faint, through everything
      if (ghost.m) {
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(progBox.p);
        gl.uniformMatrix4fv(progBox.u.u_matrix, false, matrix);
        upload(ghost.v.subarray(0, ghost.n), ghost.ix.subarray(0, ghost.m));
        attrib(progBox, "a_pos", 3, 16, 0); attrib(progBox, "a_uv", 2, 16, 3); attrib(progBox, "a_face", 4, 16, 5); attrib(progBox, "a_body", 3, 16, 9); attrib(progBox, "a_stripe", 3, 16, 12); attrib(progBox, "a_shade", 1, 16, 15);
        gl.drawElements(gl.TRIANGLES, ghost.m, gl.UNSIGNED_INT, 0);
        if (TEST) { stats.verts += ghost.n / 16; stats.calls++; }
      }
    } else if (instAll.n) {
      // the followed vehicle hidden by a house (in a lane of the old town, most of the way at the 3D button's tilt): its
      // shape in its line's colour where the house stands in front of it, as the U-Bahn's below, and nowhere else
      if (xrayAt.length) {
        const tx = TEST ? performance.now() : 0;
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.GREATER); gl.depthMask(false);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        carPass(matrix, true, xrayAt);
        if (TEST) { stats.xray = (stats.xray || 0) + 1; stats.xrayMs = (stats.xrayMs || 0) + performance.now() - tx; }
      }
      // a U-Bahn hidden by a building (a station hall, a covered stretch): its outline where a building stands in
      // front of it, as in a tunnel. Drawn before the trains themselves, against the buildings' depth alone (after
      // them, a train's own far side would count as hidden behind its near side and veil it in its line's colour)
      if (anyMetro) {
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.GREATER); gl.depthMask(false);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        carPass(matrix, true);
      }
      // on the street: solid, tested against the depth the buildings left, so a house in front hides them (close up
      // blended, premultiplied: the bodies are opaque, their shadows on the ground are not)
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (map.getZoom() >= DETAIL_FROM) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);   // (the shadows close up only)
      carPass(matrix, false);
    }
    if (SYNC) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);
    if (TEST) { const dt = performance.now() - t0; stats.ms += dt; stats.max = Math.max(stats.max, dt); }
  }
  function upload(v, ix) {
    // the map may leave face culling and the stencil test on from its own layers: neither applies here
    gl.bindVertexArray?.(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.DYNAMIC_DRAW);
  }
  function attrib(pr, name, size, stride, off) {
    const loc = pr.a[name];
    if (loc == null || loc < 0) return;
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
  }

  /* ---------- the badges: every vehicle as its line's badge (71, D, U3, 13A), drawn on the GPU from one picture of all
     badges, so hundreds cost no more than a few. Far out, where they would pile up, a badge only takes a free spot,
     the U-Bahn first, then trams, then buses ---------- */
  const ATLAS_H = 40, atlas = new Map();
  let atlasTex = null, atlasW = 1, atlasH = 1;
  function buildAtlas() {
    atlas.clear();
    const lines = [...new Set(P.filter(Boolean).map((p) => p.line + "|" + p.hex))];
    const c = document.createElement("canvas"), g = c.getContext("2d");
    const font = '700 26px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    g.font = font;
    const W = 2048;
    let x = 0, y = 0;
    const place = lines.map((key) => {
      const [line] = key.split("|"), w = Math.max(ATLAS_H, Math.ceil(g.measureText(line).width) + 18);
      if (x + w > W) { x = 0; y += ATLAS_H + 2; }
      const at = { x, y, w }; x += w + 2; return [key, at];
    });
    c.width = W; c.height = y + ATLAS_H + 2;
    g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
    for (const [key, at] of place) {
      const [line, hex] = key.split("|");
      g.fillStyle = "#0A121E"; rr(g, at.x, at.y, at.w, ATLAS_H, 8); g.fill();
      g.fillStyle = hex; rr(g, at.x + 3, at.y + 3, at.w - 6, ATLAS_H - 6, 6); g.fill();
      g.fillStyle = "#FFFFFF"; g.fillText(line, at.x + at.w / 2, at.y + ATLAS_H / 2 + 1);
      atlas.set(key, at);
    }
    atlasW = c.width; atlasH = c.height;
    atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  let shown = [];
  // each badge fades in and out over a quarter second instead of popping: when a crowd hides it, when it comes free,
  // and at the end of its trip (it stays a moment where it stopped). A badge on screen keeps its place against a
  // newcomer, so two vehicles passing each other do not make badges flicker
  const fade = new Map();
  let fadeAt = performance.now(), badgeFading = false;
  // (kept from frame to frame, nothing made new in a frame: the corners in one array that grows when needed, the
  // corner order of the quads once per size in their own index buffer, the free spots worked out again at most every
  // 150 ms while the map moves, and on every frame when it stands)
  const byKey = new Map(), keep = new Set(), placed = new Map();
  let bv = new Float32Array(64 * 28), bidx = null, bidxCap = 0, keepAt = -1e9, keepZ = -1;
  const RANK = { metro: 0, rail: 1, tram: 2, bus: 3 };
  function declutter(z) {
    keep.clear();
    if (z >= 15.5) { for (const q of live) keep.add(q.key); return; }
    // far out: a new badge only where it does not cover another one (screen boxes, in a 40 px grid). One already
    // shown stays shown when another drives over it: otherwise, with everything moving, badges would come and go
    // all the time
    const vis = (q) => (fade.get(q.key)?.a || 0) > 0.5 ? 0 : 1;
    const list = live.slice().sort((a, b) => vis(a) - vis(b) || RANK[P[a.pi].kind] - RANK[P[b.pi].kind] || a.pi - b.pi || a.j - b.j);
    placed.clear();
    const W = 30, H = 17;
    for (const q of list) {
      const s = map.project([q.x, q.y]), gx = Math.floor(s.x / 40), gy = Math.floor(s.y / 40);
      let hit = false;
      if (vis(q)) for (let ox = -1; ox <= 1 && !hit; ox++) for (let oy = -1; oy <= 1 && !hit; oy++)
        for (const o of placed.get(gx + ox + ":" + (gy + oy)) || []) if (Math.abs(o[0] - s.x) < W && Math.abs(o[1] - s.y) < H) { hit = true; break; }
      if (hit) continue;
      const k = gx + ":" + gy; (placed.get(k) || placed.set(k, []).get(k)).push([s.x, s.y]);
      keep.add(q.key);
    }
  }
  function drawBadges(matrix, z) {
    if (!atlasTex) buildAtlas();
    const now = performance.now(), dt = Math.min(0.25, (now - fadeAt) / 1000); fadeAt = now;
    // (far: below minZoom, the long-distance trains only, smaller; placed on the screen by the map's own projection,
    // which is the globe's on the world page below zoom 12, so the badges sit on it as the map draws it)
    const far = z < minZoom, scale = far ? 0.34 : z < 14 ? 0.42 : z < 15.5 ? 0.48 : 0.52, lift = z >= MODELS_FROM ? 20 : 0;
    const cw = map.getCanvas().clientWidth || 1, ch = map.getCanvas().clientHeight || 1;
    if (!map.isMoving() || now - keepAt >= 150 || (z >= 15.5) !== (keepZ >= 15.5)) { declutter(z); keepAt = now; keepZ = z; }
    byKey.clear();
    for (const q of live) { byKey.set(q.key, q); if (!fade.has(q.key)) fade.set(q.key, { a: 0, q }); }
    shown.length = 0;
    let fading = false;
    for (const [key, f] of fade) {
      const q = byKey.get(key);
      if (q) f.q = q;
      const target = q && keep.has(key) && key !== hidden ? 1 : 0;
      f.a += Math.max(-dt * 4, Math.min(dt * 4, target - f.a));
      if (f.a <= 0.01 && !q) { fade.delete(key); continue; }
      if (f.a > 0.01) { shown.push(f); if (f.a < 0.99) fading = true; }
    }
    badgeFading = fading;
    const count = shown.length;
    if (bv.length < count * 28) bv = new Float32Array(Math.max(count * 28, bv.length * 2));
    const v = bv, ox = origin[0], oy = origin[1];
    for (let n = 0; n < count; n++) {
      const f = shown[n], q = f.q, p = P[q.pi], at = atlas.get(p.line + "|" + p.hex);
      // (the map's own Mercator x and y of the place, without making an object for it)
      let mx, my;
      if (far) { const s = map.project([q.x, q.y]); mx = (s.x / cw) * 2 - 1; my = 1 - (s.y / ch) * 2; }
      else { mx = (180 + q.x) / 360 - ox; my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (q.y * Math.PI) / 360))) / 360 - oy; }
      const hw = at.w * scale / 2, hh = ATLAS_H * scale / 2, alpha = (q.under ? 0.6 : 1) * f.a;
      const u0 = at.x / atlasW, u1 = (at.x + at.w) / atlasW, v0 = at.y / atlasH, v1 = (at.y + ATLAS_H) / atlasH;
      let i = n * 28;
      // four corners: top left, top right, bottom right, bottom left (x, y, offset x, offset y, u, v, alpha)
      v[i] = mx; v[i + 1] = my; v[i + 2] = -hw; v[i + 3] = -hh - lift; v[i + 4] = u0; v[i + 5] = v0; v[i + 6] = alpha; i += 7;
      v[i] = mx; v[i + 1] = my; v[i + 2] = hw; v[i + 3] = -hh - lift; v[i + 4] = u1; v[i + 5] = v0; v[i + 6] = alpha; i += 7;
      v[i] = mx; v[i + 1] = my; v[i + 2] = hw; v[i + 3] = hh - lift; v[i + 4] = u1; v[i + 5] = v1; v[i + 6] = alpha; i += 7;
      v[i] = mx; v[i + 1] = my; v[i + 2] = -hw; v[i + 3] = hh - lift; v[i + 4] = u0; v[i + 5] = v1; v[i + 6] = alpha;
    }
    gl.useProgram(progTag.p);
    // (far: the corners' places are on the screen already, in clip space)
    gl.uniformMatrix4fv(progTag.u.u_matrix, false, far ? IDENTITY : matrix);
    // (CSS pixels to clip space by the canvas's own size: the map draws at most two device pixels per CSS pixel, so on a
    // phone with three the device pixel ratio made every display half as big again as meant)
    gl.uniform2f(progTag.u.u_px, 2 / cw, 2 / ch);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.uniform1i(progTag.u.u_tex, 0);
    if (!count) return;
    gl.bindVertexArray?.(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, count * 28), gl.DYNAMIC_DRAW);
    // (the same six corners per quad for any set of badges: uploaded only when more badges than ever before show)
    if (!bidx) bidx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bidx);
    if (count > bidxCap) {
      bidxCap = Math.max(256, count * 2);
      const ix = new Uint32Array(bidxCap * 6);
      for (let n = 0; n < bidxCap; n++) { const a = n * 4, j = n * 6; ix[j] = a; ix[j + 1] = a + 1; ix[j + 2] = a + 2; ix[j + 3] = a; ix[j + 4] = a + 2; ix[j + 5] = a + 3; }
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    }
    attrib(progTag, "a_pos", 2, 7, 0); attrib(progTag, "a_off", 2, 7, 2); attrib(progTag, "a_uv", 2, 7, 4); attrib(progTag, "a_alpha", 1, 7, 6);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_INT, 0);
  }

  /* ---------- a tap: the trip's stops ahead with their times ---------- */
  // the next vehicle of a line towards a destination at a station (a row of its departures): where it is now, by its
  // real time when known, else by the timetable; null when none comes within the hour
  function nextAt(line, towards, pos) {
    const clk = clock(), goal = words(towards);
    let best = null;
    // (today's trips and yesterday's still running after midnight, as in vehicles())
    for (const [day, sec] of [[clk.day, clk.sec], [(clk.day + 6) % 7, clk.sec + 86400]]) {
    const bit = dayBit(day);
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (!p || !sameLine(p, line)) continue;
      const dest = words(p.dest);
      if (goal.length && !dest.some((w) => goal.includes(w))) continue;
      // its stop at this station: the nearest one on the course within 300 m
      let k = -1, kd = 300;
      p.s.forEach((st, i) => { const S = stopOf(p, i), d = Math.hypot((S[1] - pos[0]) * kxAt(pos[1]), (S[2] - pos[1]) * ky); if (d < kd) { kd = d; k = i; } });
      if (k < 0) continue;
      for (let j = 0; j < p.starts.length; j++) {
        if (!(p.t[j][1] & bit)) continue;
        const known = lateness.get(tripKey(pi, j, day)), late = known ? known.eff ?? known.sec ?? 0 : 0;
        const at = p.starts[j] + p.o[k] + late;   // when it is at the station
        if (at < sec - 20 || at > sec + 3600) continue;
        // (one already on its way comes first: one still to leave its first stop is not on the map yet)
        const run = sec - p.starts[j] - late, onWay = run >= 0;
        const until = at - sec;   // (in seconds from now: the two service days compare)
        if (!best || (onWay && !best.onWay) || (onWay === best.onWay && until < best.until)) {
          const along = run <= 0 ? 0 : alongAt(p, run), [x, y] = shapeAt(p, along);
          best = { until, x, y, key: tripKey(pi, j, day), pi, onWay, leaves: p.starts[j] + late - sec };
        }
      }
    }
    }
    // one still to leave its first stop: the vehicle waiting there to become it, if one has arrived
    if (best && !best.onWay) { const arr = takenBy.get(best.key)?.arr; if (arr != null) { best.key = arr; best.onWay = true; } }
    return best;
  }
  function tap(q) {
    const p = P[q.pi];
    // each stop where it sits on the line (the stop itself is on the pavement beside it), so its dot is on the line
    const stops = p.s.map((s, i) => { const S = stopOf(p, i); return { id: s, name: S[0], sec: q.t0 + p.o[i], past: i <= q.k, pos: p.g[p.gi[i]] || [S[1], S[2]] }; });
    // (ad: the campaign its tram carries, see ADS: { name, colour }, or null)
    const ad = adOf(q.pi, q.key);
    // (a train: its number (RJX 662), and that it runs by the timetable only, see site/rail.mjs)
    const j = Math.floor((q.key % 1e6) / 8), num = p.nums?.[j];
    onTap({ line: p.line, kind: p.kind, colour: p.hex, towards: p.sr ? p.dest : stops[stops.length - 1].name, stops, shape: p.g, pos: [q.x, q.y], live: q.live || q.rt, key: q.key, k: q.k, t0: q.t0,
      // (a train listed under two numbers: both, IR 872 / D 872; one running in portions: parts, see scripts/rail.py
      // coupled: [["s", its destination, the other's, where they part], ["j", its origin, the other's, where they join]])
      // (src: the timetables it comes from, by their place in site/rail.mjs's sources)
      train: p.cat ? { cat: p.cat, num: (num ? p.cat + " " + num : p.cat) + (p.al?.[j] ? " / " + p.al[j] : ""), type: pickType(p, q.key).short || "", parts: p.pt?.[j] || null, src: p.src || [0] } : null, planOnly: !!p.plan, beyond: !!p.beyond,
      ad: ad >= 0 ? { name: ADS[ad].name, colour: ADS[ad].colour } : null });
  }
  // the dots and models are drawn, not elements: a click finds the vehicle under it. Far out (no models yet): its
  // badge, or from zoom 15 the line from its front to its back along the track, within a finger's width
  function pickFlat(point, coarse) {
    const z = map.getZoom();
    const reach = coarse ? 26 : 16;
    let best = null, bd = reach;
    for (const q of z < 15.5 ? shown.filter((f) => f.a > 0.5 && live.includes(f.q)).map((f) => f.q) : live) {
      const p = P[q.pi], f = map.project([q.x, q.y]);
      // the badge
      let d = Math.hypot(f.x - point.x, f.y - point.y);
      // the body: the line from its front to its back along the track (its place is its middle)
      if (z >= 15) {
        const half = pickType(p, q.key).total / 2, [ax, ay] = trackAt(p, q.along + half), [bx, by] = trackAt(p, q.along - half);
        const a = map.project([ax, ay]), b = map.project([bx, by]);
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / l2)) : 0;
        d = Math.min(d, Math.hypot(a.x + dx * t - point.x, a.y + dy * t - point.y));
      }
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  // Close up a tap counts anywhere on a model as it is drawn: its badge first (lifted above it), then the ray through
  // the tapped pixel against every part of every vehicle, each as the box it is drawn in (its length, width and
  // height, turned and tilted with it, up on a viaduct, a bus in its lane and pulled out); the nearest box hit wins,
  // so a vehicle behind another is not taken through it. Missed by a hair: the same once more with every box a
  // little larger (4 px, a finger 12 px, and never under 44 px across), so a small or far one stays easy to tap.
  // By the matrix of the last frame drawn (its inverse turns the pixel into the ray), so it works the same tilted,
  // in the driver's view and on a phone's sharper canvas
  // (only: that vehicle's boxes alone, no badges; pickWhy: how the last one was found, its badge or its box and
  // how far along the ray, for the tests)
  let hitM = null, hitO = [0, 0], pickWhy = null;
  function pick(point, only = null) {
    pickWhy = null;
    const z = map.getZoom();
    if (!on || z < lowest || paused?.() || !live.length) return null;
    const coarse = matchMedia("(pointer: coarse)").matches;
    if (z < MODELS_FROM || !hitM) return pickFlat(point, coarse);
    const M = hitM, inv = invert4(M);
    if (!inv) return pickFlat(point, coarse);
    const cv = map.getCanvas(), W = cv.clientWidth || 1, H = cv.clientHeight || 1;
    // a point of the frame on screen, in CSS pixels (null: behind the camera)
    const toPx = (X, Y, Z) => {
      const w = M[3] * X + M[7] * Y + M[11] * Z + M[15];
      if (w <= 1e-9) return null;
      return [((M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w + 1) * W / 2, (1 - (M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w) * H / 2];
    };
    // the badges, as they are drawn on top of everything: a fixed size in pixels (see drawBadges), lifted 20 px above
    // the place; a finger 4 px around it
    let best = null, bd = Infinity;
    const scale = 0.52, grace = coarse ? 4 : 1;
    for (const f of only == null ? shown : []) {
      if (f.a < 0.5 || !live.includes(f.q)) continue;
      const q = f.q, at = atlas.get(P[q.pi].line + "|" + P[q.pi].hex);
      const mx = (180 + q.x) / 360 - hitO[0], my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (q.y * Math.PI) / 360))) / 360 - hitO[1];
      const s = toPx(mx, my, 0);
      if (!s || !at) continue;
      const dx = Math.abs(s[0] - point.x), dy = Math.abs(s[1] - 20 - point.y);
      if (dx <= (at.w * scale) / 2 + grace && dy <= (ATLAS_H * scale) / 2 + grace && dx + dy < bd) { bd = dx + dy; best = q; }
    }
    if (best) { pickWhy = { via: "badge" }; return best; }
    // the ray: from the near plane to the far one, in the frame's coordinates (t from 0 to 1)
    const nx = (2 * point.x) / W - 1, ny = 1 - (2 * point.y) / H;
    const un = (nz) => {
      const w = inv[3] * nx + inv[7] * ny + inv[11] * nz + inv[15];
      return [(inv[0] * nx + inv[4] * ny + inv[8] * nz + inv[12]) / w, (inv[1] * nx + inv[5] * ny + inv[9] * nz + inv[13]) / w, (inv[2] * nx + inv[6] * ny + inv[10] * nz + inv[14]) / w];
    };
    const r0 = un(-1), r1 = un(1), rd = [r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]], rl2 = rd[0] * rd[0] + rd[1] * rd[1] + rd[2] * rd[2];
    if (!(rl2 > 0)) return pickFlat(point, coarse);
    const slopPx = coarse ? 12 : 4;
    for (const grow of [false, true]) {
      let bt = Infinity;
      for (const q of live) {
        if (only != null && q.key !== only) continue;
        const p = P[q.pi], V = typeOf(q.pi, q.key);
        const c = maplibregl.MercatorCoordinate.fromLngLat([q.x, q.y], 0), u = c.meterInMercatorCoordinateUnits();
        const cx = c.x - hitO[0], cy = c.y - hitO[1], cz = ((q.under ? 0 : liftAt(p, q.along)) + V.h / 2) * u;
        // (its size on screen at its middle, in pixels a metre, for the larger boxes)
        let pad = 0;
        if (grow) {
          const s0 = toPx(cx, cy, cz), s1 = toPx(cx + u, cy, cz), s2 = toPx(cx, cy - u, cz);
          if (!s0 || !s1 || !s2) continue;
          const pxm = Math.max(Math.hypot(s1[0] - s0[0], s1[1] - s0[1]), Math.hypot(s2[0] - s0[0], s2[1] - s0[1]), 1e-6);
          pad = Math.max(slopPx, 22 - (V.w / 2) * pxm) / pxm;
        }
        // (far from the ray: not looked at more closely)
        const vx = cx - r0[0], vy = cy - r0[1], vz = cz - r0[2], t = (vx * rd[0] + vy * rd[1] + vz * rd[2]) / rl2;
        const ex = vx - rd[0] * t, ey = vy - rd[1] * t, ez = vz - rd[2] * t;
        if (Math.sqrt(ex * ex + ey * ey + ez * ez) / u > V.total / 2 + V.h + pad + 25) continue;
        placeParts(p, V, q.along, q.side);
        for (let k = 0; k < V.parts.length; k++) {
          const l = V.parts[k].len, { bx, by, ux, uy, mid } = poses[k];
          const liftB = q.under ? 0 : liftAt(p, mid - l / 2), liftF = q.under ? 0 : liftAt(p, mid + l / 2), slope = (liftF - liftB) / l;
          const c0 = maplibregl.MercatorCoordinate.fromLngLat([bx, by], 0), ox = c0.x - hitO[0], oy = c0.y - hitO[1];
          const sx = 1 / (360 * kxAt(by)), sy = -1 / (360 * ky * Math.cos(by * R)), sz = c0.meterInMercatorCoordinateUnits();
          // the ray in the part's own frame (as CAR_VS places it): a along it from its back, s to its left, z up
          // from its floor (a ramp's tilt taken out)
          const e0 = (r0[0] - ox) / sx, n0 = (r0[1] - oy) / sy, h0 = r0[2] / sz, de = rd[0] / sx, dn = rd[1] / sy, dh = rd[2] / sz;
          const a0 = e0 * ux + n0 * uy, s0 = -e0 * uy + n0 * ux, da = de * ux + dn * uy, ds = -de * uy + dn * ux;
          const z0 = h0 - liftB - slope * a0, dz = dh - slope * da, top = q.under ? 0.3 : V.h;
          let t0 = 0, t1 = 1;
          for (const [o, d, lo, hi] of [[a0, da, -pad, l + pad], [s0, ds, -V.w / 2 - pad, V.w / 2 + pad], [z0, dz, -pad, top + pad]]) {
            if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
            const ta = (lo - o) / d, tb = (hi - o) / d;
            t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
            if (t0 > t1) break;
          }
          if (t0 <= t1 && t0 < bt) { bt = t0; best = q; }
        }
      }
      if (best) { pickWhy = { via: grow ? "grown" : "box", t: bt }; return best; }
    }
    return null;
  }
  function hit(point) {
    const q = pick(point);
    if (q) tap(q);
    return !!q;
  }
  // (?test: the key of the vehicle a click there would open, or null)
  if (TEST) HOOK.__vehHitKey = (pt) => pick(pt)?.key ?? null;
  // (?test: where the camera is in the last frame, [lng, lat, metres up])
  if (TEST) HOOK.__vehCamera = () => {
    const inv = hitM && invert4(hitM);
    if (!inv || Math.abs(inv[11]) < 1e-30) return null;
    const c = new maplibregl.MercatorCoordinate(inv[8] / inv[11] + hitO[0], inv[9] / inv[11] + hitO[1], 0), ll = c.toLngLat();
    return [ll.lng, ll.lat, inv[10] / inv[11] / c.meterInMercatorCoordinateUnits()];
  };
  // (?test: why: what a click there finds and how, and how far along the ray that vehicle's own box is (own))
  if (TEST) HOOK.__vehHitWhy = (pt, key) => { const k = pick(pt)?.key ?? null, why = pickWhy; pick(pt, key); return { key: k, ...why, own: pickWhy?.t ?? null }; };
  // (?test: where a vehicle's parts are on screen in the last frame, CSS pixels: per part its middle at roof height
  // (c), near its back and front at half height (b, f), a metre to its left at roof height (n) and the eight corners
  // of the box a tap is tested against (box); null off screen)
  if (TEST) HOOK.__vehPartPx = (key) => {
    const q = live.find((x) => x.key === key);
    if (!q || !hitM) return null;
    const M = hitM, cv = map.getCanvas(), W = cv.clientWidth, H = cv.clientHeight;
    const toPx = (X, Y, Z) => {
      const w = M[3] * X + M[7] * Y + M[11] * Z + M[15];
      if (w <= 1e-9) return null;
      return [((M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w + 1) * W / 2, (1 - (M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w) * H / 2];
    };
    const p = P[q.pi], V = typeOf(q.pi, q.key);
    placeParts(p, V, q.along, q.side);
    return V.parts.map((part, k) => {
      const l = part.len, { bx, by, ux, uy, mid } = poses[k];
      const liftB = q.under ? 0 : liftAt(p, mid - l / 2), liftF = q.under ? 0 : liftAt(p, mid + l / 2), slope = (liftF - liftB) / l;
      const c0 = maplibregl.MercatorCoordinate.fromLngLat([bx, by], 0), ox = c0.x - hitO[0], oy = c0.y - hitO[1];
      const sx = 1 / (360 * kxAt(by)), sy = -1 / (360 * ky * Math.cos(by * R)), sz = c0.meterInMercatorCoordinateUnits();
      const at = (a, s, z) => toPx(ox + (ux * a - uy * s) * sx, oy + (uy * a + ux * s) * sy, (z + liftB + slope * a) * sz);
      const roof = q.under ? 0.2 : Math.min(V.h, 3), half = q.under ? 0.1 : 1.5;
      const top = q.under ? 0.3 : V.h, box = [];
      for (const a of [0, l]) for (const s of [-V.w / 2, V.w / 2]) for (const z of [0, top]) box.push(at(a, s, z));
      return { c: at(l / 2, 0, roof), b: at(0.4, 0, half), f: at(l - 0.4, 0, half), n: at(l / 2, 1, roof), ux, uy, len: l, box };
    });
  };

  let lastInput = performance.now();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const touched = () => { lastInput = performance.now(); map.triggerRepaint(); };
  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, touched);
  // (moved to another part of the map: its vehicles are new in view, asked for 20 s after the last reading, see
  // refreshLive; no reading of its own for every move, each is a request against the day's limit)
  // back in front: draw again (no frames are asked for while the page is hidden)
  const visible = () => { if (!document.hidden) map.triggerRepaint(); };
  document.addEventListener("visibilitychange", visible);
  // for the browser tests (?test): where the vehicles in view are
  if (new URLSearchParams(location.search).has("test")) HOOK.__vehicles = () => live.map((q) => ({ x: q.x, y: q.y, line: P[q.pi].line, under: q.under, lift: q.under ? 0 : liftAt(P[q.pi], q.along), live: q.live, key: q.key, last: q.k >= P[q.pi].s.length - 2, kind: P[q.pi].kind, along: q.along, tgt: q.tgt, pi: q.pi, k: q.k, t0: q.t0, late: q.late || 0, held: !!lateness.get(q.key)?.held, eff: lateness.get(q.key)?.eff, hd: shapeAt(P[q.pi], q.along).slice(2), to: P[q.pi].dest, len: P[q.pi].cum[P[q.pi].cum.length - 1], type: pickType(P[q.pi], q.key).name, total: pickType(P[q.pi], q.key).total, ad: adOf(q.pi, q.key), raw: q.raw, side: q.side || 0, glideTo: q.to, capped: !!q.capped, cpl: couples.get(q.key) ?? null }));
  // the shapes built and their program compiled now, not in the first frame that shows a model (?test: how long)
  {
    const t0 = performance.now();
    geo = geometry(trains);
    if (gl) progCar = program(gl, CAR_VS, CAR_FS);
    if (TEST) stats.setupMs = performance.now() - t0;
  }
  map.triggerRepaint();
  // a vehicle as it is drawn, or, when it is not drawn (out of view, or the map zoomed out below the vehicles),
  // worked out from the timetable and its known lateness: a ride and its announcements go on wherever the person looks
  function pose(key) {
    const q = live.find((x) => x.key === key);
    if (q) return q;
    const pi = piOf(key), j = Math.floor((key % 1e6) / 8), d = key % 8, p = P[pi];
    if (!p || j >= p.starts.length) return null;
    const { day, sec } = clock(), t = d === day ? sec : sec + 86400, L = lateness.get(key), late = L ? L.eff ?? L.sec ?? 0 : 0;
    // (later than the time it has been on its way, once on the map: standing at its first stop, as vehicles() draws it)
    let run = t - p.starts[j] - late;
    if (run > p.span || (run < 0 && !onItsWay(key))) return null;
    run = Math.max(0, run);
    const along = alongAt(p, run);
    let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= run) k++;
    return { pi, along, k, under: underAt(p, along), t0: p.starts[j] - (t - sec) + late, late, live: !!L && !L.plan, rt: !!L && !L.plan, wl: L?.wl };
  }
  return {
    hit,
    // the vehicle under a point on screen, without opening it (for the pointer over the map)
    pick,
    // a pattern's course cut where it goes into a tunnel and comes out: [[points, above ground], ...]
    // (a third value: up on a viaduct or a ramp, where the track is drawn up there, not on the ground)
    pieces(i) {
      const p = P[i], out = [];
      p.g.forEach((pt, k) => {
        const up = !underAt(p, p.cum[k]), high = up && rawLift(p, p.cum[k]) > 0.5, last = out[out.length - 1];
        if (last && last[1] === up && last[2] === high) last[0].push(pt);
        else { if (last) last[0].push(pt); out.push([last ? [last[0][last[0].length - 2], pt] : [pt], up, high]); }
      });
      return out.filter(([g]) => g.length > 1);
    },
    show(v) { on = v; map.triggerRepaint(); },
    // more patterns, at their own numbers (the trains of a region, see site/rail.mjs; one already there stays as it is)
    add(list) {
      let fresh = 0;
      for (const raw of list) {
        if (P[raw.id]) continue;
        const p = prep(raw);
        underOf(p);
        P[raw.id] = p;
        fresh++;
        if (atlasTex && !atlas.has(p.line + "|" + p.hex)) { gl?.deleteTexture(atlasTex); atlasTex = null; }
      }
      if (!fresh) return 0;
      relink();
      pendingAt = -1e9;
      map.triggerRepaint();
      return fresh;
    },
    // the same patterns on a finer course (the long-distance trains, drawn far out on the coarse tracks and given the
    // fine ones of the regions in view as they come: site/rail.mjs); their trips keep their places by their times
    swap(list) {
      let n = 0;
      for (const raw of list) {
        if (!P[raw.id]) continue;
        const p = prep(raw);
        underOf(p);
        P[raw.id] = p;
        n++;
      }
      if (n) { relink(); pendingAt = -1e9; map.triggerRepaint(); }
      return n;
    },
    nextAt,
    // how late a trip runs by its last real-time reading, in seconds; null where it has none (only its timetable)
    late(key) { const L = lateness.get(key); return L && !L.plan ? L.eff ?? L.sec ?? 0 : null; },
    hasLine: (line) => P.some((p) => sameLine(p, line)),
    // a trip's key from a shared link names this line towards this destination (after a new timetable the same
    // number can be another line's trip, or none)
    isTrip(key, line, towards) {
      if (!Number.isInteger(key) || key < 0) return false;
      const p = P[piOf(key)], j = Math.floor((key % 1e6) / 8), d = key % 8, { day } = clock();
      if (!p || j >= p.starts.length || !sameLine(p, line)) return false;
      // (today's trip, or yesterday's still out after midnight, and running on that day)
      if ((d !== day && d !== (day + 6) % 7) || !(p.t[j][1] & dayBit(d))) return false;
      const goal = words(towards);
      return !goal.length || words(p.dest).some((w) => goal.includes(w));
    },
    // the trip a vehicle went on as after turning at its terminus (its key), once it has left as that
    turnedInto(key) { const t = turnOf.get(key); return t?.gone ? t.key : null; },
    // where a vehicle is drawn now (its middle); not drawn (out of view, or its real time still asked for): where
    // the timetable has it, as late as it is known to run
    where(key) {
      const q = live.find((x) => x.key === key);
      // (a bus where it is drawn: in its lane on its smoothed course, 1.6 m beside its line (q.x, q.y), or pulled out
      // to pass one that stands; followed, its middle there stays in the middle of the screen as the map zooms)
      if (q && !trains) { const [x, y, hx, hy] = courseAt(P[q.pi], q.along), s = q.side || 0; return [x - (hy * s) / kxAt(y), y + (hx * s) / ky]; }
      if (q) return [q.x, q.y];
      const pi = piOf(key), j = Math.floor((key % 1e6) / 8), d = key % 8, p = P[pi];
      if (!p || j >= p.starts.length) return null;
      const { day, sec } = clock(), t = d === day ? sec : sec + 86400, L = lateness.get(key);
      const run = t - p.starts[j] - (L ? L.eff ?? L.sec ?? 0 : 0);
      if (run > p.span || (run < 0 && !onItsWay(key))) return null;
      const [x, y] = shapeAt(p, alongAt(p, Math.max(0, run)));
      return [x, y];
    },
    // a trip asked for from a station's departures: drawn even before its real time is known (for ten minutes)
    want(key) { wanted.add(key); setTimeout(() => wanted.delete(key), 600000); map.triggerRepaint(); },
    // the pace the Worker asks for, in seconds (every 0: no readings for now, see liveEvery)
    pace(every, fresh) {
      if (!Number.isFinite(every)) return;
      planOnly = every === 0;
      if (every >= 30 && every <= 3600) paceEvery = every * 1000;
      if (Number.isFinite(fresh) && fresh >= 10 && fresh <= 600) paceFresh = fresh * 1000;
    },
    // a vehicle's card opened as if it was tapped (when it is drawn)
    open(key) { const q = live.find((x) => x.key === key); if (q) tap(q); return !!q; },
    fps(mode) { fpsMode = mode; map.triggerRepaint(); },
    // where a tapped vehicle is now (while it is in view): the stop it passed last, its day's clock and whether it is live
    // the card of a vehicle is open (its key) or closed (null)
    follow(key) { followed = key; },
    // the vehicle followed ("Folgen" in app.js), or null: seen through the houses that hide it, see drawModels
    xray(key) { xrayKey = key ?? null; map.triggerRepaint(); },
    // the driver's view of a vehicle: just ahead of its front, at the height of a driver's eyes (on a viaduct up on
    // it), looking along the line 30 m ahead
    ride(key) {
      const q = pose(key);
      if (!q) return null;
      const p = P[q.pi], front = q.along + pickType(p, q.key).total / 2;
      // (on the course the model stands on: a bus in its own lane)
      const [x, y] = courseAt(p, front + 0.8, q.along), [ax, ay] = courseAt(p, front + 30, q.along);
      // (a train's driver sits higher: about 3.2 m over the rail in a Cityjet or a Taurus)
      return { lng: x, lat: y, alt: (q.under ? 0 : liftAt(p, front)) + (p.kind === "bus" ? 2.3 : p.cat ? 3.2 : 2.7),
               bearing: (Math.atan2((ax - x) * kxAt(y), (ay - y) * ky) * 180) / Math.PI, under: q.under };
    },
    // the side view of a vehicle (app.js): its middle on its course, the height of its track there (on a viaduct up
    // on it) and the way it points, from its back to its front (steady through a curve, as the whole length turns)
    // (left: the camera on its left)
    side(key, dist = 0, left = false) {
      soloKey = dist > 0 ? key : null; soloD = dist; soloSide = left ? -1 : 1;
      if (dist < 0) return null;
      const q = pose(key);
      if (!q) return null;
      const p = P[q.pi], half = pickType(p, q.key).total / 2;
      const [x, y] = courseAt(p, q.along, q.along), [bx, by] = courseAt(p, q.along - half, q.along), [fx, fy] = courseAt(p, q.along + half, q.along);
      return { lng: x, lat: y, alt: q.under ? 0 : liftAt(p, q.along), bearing: (Math.atan2((fx - bx) * kxAt(y), (fy - by) * ky) * 180) / Math.PI, under: q.under, len: half * 2 };
    },
    state(key) {
      const q = pose(key); return q && { k: q.k, t0: q.t0, live: q.live || q.rt, late: q.late || 0, wl: q.wl, under: !!q.under };
    },
    // the cab and the passenger room (site/cabs.mjs): an eye inside the vehicle (eye.part: which part from the front,
    // eye.back: metres behind that part's front or eye.fromBack: ahead of its back, eye.right: metres right of its middle, eye.h: over the track), as
    // ride() gives the driver's view; with the type, every part's way (bearing) and middle for the room's bends, and
    // how far the vehicle's middle is from the stop it stands at or nears (metres; it stands centred at its stop)
    cabAt(key, eye) {
      const q = pose(key);
      if (!q) return null;
      const p = P[q.pi], V = typeOf(q.pi, key), k = Math.min(eye.part || 0, V.parts.length - 1), ps = placeParts(p, V, q.along, q.side);
      const o = ps[k], part = V.parts[k], d = eye.fromBack ?? part.len - (eye.back || 0), r = eye.right || 0, kx = kxAt(o.by);
      const lng = o.bx + (o.ux * d + o.uy * r) / kx, lat = o.by + (o.uy * d - o.ux * r) / ky;
      // (each part's middle from the eye, metres east and north)
      const ex = o.ux * d + o.uy * r, ey = o.uy * d - o.ux * r;
      const parts = V.parts.map((pt, i) => ({ bearing: (Math.atan2(ps[i].ux, ps[i].uy) * 180) / Math.PI, len: pt.len, gap: pt.gap,
        x: (ps[i].bx - o.bx) * kx + (ps[i].ux * pt.len) / 2 - ex, y: (ps[i].by - o.by) * ky + (ps[i].uy * pt.len) / 2 - ey }));
      let stop = Infinity;
      for (const j of [q.k, q.k + 1]) if (p.at[j] != null) stop = Math.min(stop, Math.abs(p.at[j] - q.along));
      // (ahead: metres from the vehicle's middle on to the next stop's place, for a train's DMI)
      const ahead = p.at[q.k + 1] != null ? p.at[q.k + 1] - q.along : null;
      return { lng, lat, alt: (q.under ? 0 : liftAt(p, ps[k].mid)) + eye.h, bearing: (Math.atan2(o.ux, o.uy) * 180) / Math.PI, under: q.under, type: V.name, kind: p.kind, parts, stop, ahead,
        // (Wien's own vehicle: its line one of Wien's, no other city's fleet; a type given to any city's trams or buses
        // (the ULF B, the Citaro) has its cab only there)
        local: !p.anyLine && !p.fleet };
    },
    // the ridden vehicle left out while the camera is inside it (null: all drawn again)
    hide(key) { hidden = key ?? null; map.triggerRepaint(); },
    // gone from the map for good (the map moved on to another city with its own timetable)
    remove() {
      on = false;
      for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.off(ev, touched);
      document.removeEventListener("visibilitychange", visible);
      // (the city's own real time: its socket or its decoding worker ends with it, see site/rt.mjs)
      feed?.close?.();
      for (const id of [layer + "-badges", layer + "-top", layer]) if (map.getLayer(id)) map.removeLayer(id);
      clearTimeout(nextFrame);
    },
  };
}

/* ---------- shaders ---------- */
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const TAG_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; in vec2 a_pos; in vec2 a_off; in vec2 a_uv; in float a_alpha; out vec2 v_uv; out float v_alpha;
void main() {
  v_uv = a_uv; v_alpha = a_alpha;
  vec4 c = u_matrix * vec4(a_pos, 0.0, 1.0);
  c.xy += vec2(a_off.x, -a_off.y) * u_px * c.w;   // a fixed number of pixels around the point on screen
  gl_Position = c;
}`;
const TAG_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_uv; in float v_alpha; out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_alpha; }`;
// the vehicles' shapes: each corner from its part's frame (i_o: the part's back in the frame's coordinates and its
// direction east and north; i_s: metres to those coordinates, east, north and up, and its height at the back;
// i_t: its rise per metre, flags (1: turned round, the lamps red), its display's slot; i_c1-3: its colours, i_c4: its
// line's colour; i_t.w: a bellows behind the part bent, see below)
// A bent joint (every joint behind a part, see articulate): i_t.w is the bend in radians plus 8 times the gap in
// centimetres (0: not bent). Its corners behind the part's back turn about the joint's middle (the gap's middle), each
// by as much more of the bend as it lies further back, so a bellows fans from the front part's end to the next one's:
// stretched on the outside of the bend, its folds closed up on the inside. A rigid portal with a bellows each side in
// the gap (none drawn so now: the ULF's portal is an instance of its own, see placePortals): the flags carry 4 times
// its bellows' length in centimetres (i_t.y, under 1000); the bellows ahead of it fan from none to half the bend, the
// portal between turns by half, the bellows behind from half to all
const CAR_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec3 u_eye;
in vec3 a_p; in vec3 a_n; in vec3 a_m;
in vec4 i_o; in vec4 i_s; in vec4 i_t; in vec3 i_c1; in vec3 i_c2; in vec3 i_c3; in vec3 i_c4;
out vec3 v_p; out vec3 v_wn; out vec3 v_view; out vec2 v_uv;
flat out float v_m; flat out vec2 v_t; flat out vec3 v_c1; flat out vec3 v_c2; flat out vec3 v_c3; flat out vec3 v_c4;
void main() {
  float a = a_p.x, s = a_p.y;
  vec3 n = a_n;
  if (i_t.w != 0.0 && a < 0.0) {
    float cm = floor((i_t.w + 4.0) / 8.0), gap = cm / 100.0, e = i_t.y < 1000.0 ? floor(i_t.y / 4.0) / 100.0 : 0.0, t = -a;
    if (e <= 0.0) e = gap * 0.5;
    float f = (0.5 * clamp(t / e, 0.0, 1.0) + 0.5 * clamp((t - gap + e) / e, 0.0, 1.0)) * (i_t.w - 8.0 * cm);
    float c = cos(f), sn = sin(f), da = a + gap / 2.0;
    a = c * da - sn * s - gap / 2.0; s = sn * da + c * s;
    n = vec3(c * n.x - sn * n.y, sn * n.x + c * n.y, n.z);
  }
  // (an ad panel over a joint, in a curve: out from the side by the centimetres in its flags, see the panels' put)
  if (i_t.y >= 1000.0) s += sign(s) * (i_t.y - 1000.0) / 100.0;
  // (its way's length is 1 plus its roll: the body leaning out of a bend about a line half a metre up, its wheels
  // and bogies below that not, see rollOf)
  float ul = length(i_o.zw), roll = (ul - 1.0) * smoothstep(0.3, 0.8, a_p.z);
  vec2 u = i_o.zw / ul;
  float pz = a_p.z - s * roll;
  s += (a_p.z - 0.5) * roll;
  n = vec3(n.x, n.y + n.z * roll, n.z - n.y * roll);
  vec2 xy = i_o.xy + vec2((u.x * a - u.y * s) * i_s.x, (u.y * a + u.x * s) * i_s.y);
  float z = (pz + i_s.w + i_t.x * a) * i_s.z;
  gl_Position = u_matrix * vec4(xy, z, 1.0);
  v_p = a_p; v_uv = a_m.yz; v_m = a_m.x; v_t = i_t.yz;
  v_c1 = i_c1; v_c2 = i_c2; v_c3 = i_c3; v_c4 = i_c4;
  v_wn = vec3(u.x * n.x - u.y * n.y, u.x * n.y + u.y * n.x, n.z);
  vec3 d = u_eye - vec3(xy, z);
  v_view = vec3(d.x, -d.y, d.z);
}`;
// the painting (materials: see MT): the paint, glass that mirrors the sky, the windows between their pillars, the doors
// with their leaves and panes, the destination display, lamps that glow; light from the sun with a gloss on the paint
const CAR_FS = `#version 300 es
precision highp float; uniform sampler2D u_sign; uniform sampler2D u_ad; uniform float u_mode;
in vec3 v_p; in vec3 v_wn; in vec3 v_view; in vec2 v_uv;
flat in float v_m; flat in vec2 v_t; flat in vec3 v_c1; flat in vec3 v_c2; flat in vec3 v_c3; flat in vec3 v_c4;
out vec4 o;
float band(float x, float a, float b) { float w = fwidth(x) * 1.2 + 1e-4; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
void main() {
  vec3 N = normalize(v_wn), V = normalize(v_view);
  float mf = v_m + 0.0005;
  int m = int(floor(mf));
  if (m == 24) {
    // the shadow on the ground: dark in the middle, fading out at its edges (premultiplied, see drawModels)
    if (u_mode > 0.5) discard;
    vec2 q = abs(v_uv);
    float a = (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.4, 1.0, q.y));
    o = vec4(0.0, 0.0, 0.0, 0.42 * a);
    return;
  }
  if (u_mode > 0.5) {
    // the x-ray: where a building hides a U-Bahn, its shape in its line's colour, its edges brighter
    float rim = 1.0 - abs(dot(N, V));
    // (the followed vehicle, u_mode 2: stronger, about 60 % through the house, so it is plainly there)
    o = vec4(mix(v_c4, vec3(1.0), 0.25), 1.0) * (u_mode > 1.5 ? mix(0.55, 0.9, smoothstep(0.3, 0.95, rim)) : mix(0.16, 0.85, smoothstep(0.3, 0.95, rim)));
    return;
  }
  float extra = fract(mf) * 10.0;
  vec3 ink = vec3(0.035, 0.038, 0.045), gl0 = vec3(0.085, 0.105, 0.125);
  vec3 c = v_c1;
  float gloss = 0.5, glass = 0.0, emit = 0.0;
  if (m == 1) c = v_c2;
  else if (m == 2) c = v_c3;
  else if (m == 3 || m == 22) {
    // windows (u along the run between two doors, v a window's length in centimetres and in its fraction how far up
    // the band, the band's height in the material): one band of glass between thin black pillars, or (22) single
    // windows with rounded corners in black frames, the paint between them
    float w = max(0.3, floor(v_uv.y) / 100.0), h = max(0.2, extra), y = fract(v_uv.y) * h, x = mod(v_uv.x + 0.001, w);
    if (m == 3) {
      float pane = band(x, 0.05, w - 0.05) * band(y, 0.035, h - 0.035);
      c = mix(ink, gl0, pane); glass = pane;
    } else {
      vec2 q = vec2(x - w * 0.5, y - h * 0.5), hs = vec2(w * 0.5 - 0.15, h * 0.5 - 0.04);
      float d = length(max(abs(q) - hs + 0.13, 0.0)) - 0.13, fw = fwidth(d) + 1e-4;
      float fr = 1.0 - smoothstep(-fw, fw, d), pane = 1.0 - smoothstep(-0.05 - fw, -0.05 + fw, d);
      c = mix(v_c1, ink, fr); c = mix(c, gl0, pane); glass = pane;
    }
  } else if (m == 4 || m == 5) {
    // a door: two leaves in their frame colour, their panes (from 0.95 m on a high floor, nearly to the step on a
    // low one), the seam between them
    float u = v_uv.x, y = v_uv.y, h = extra, leaf = abs(u - 0.5);
    float gb = m == 4 ? 0.9 : 0.22;
    float pane = band(leaf, 0.04, 0.44) * band(y, gb, h - 0.13);
    c = mix(v_c3, gl0, pane); glass = pane;
    c = mix(c, ink, 1.0 - band(leaf, 0.008, 1.0));
    // (the rubber round it: black on a light door, light grey on a dark one, as the edges catch the light)
    c = mix(c, dot(v_c3, vec3(0.33)) < 0.3 ? vec3(0.42, 0.44, 0.47) : ink, 1.0 - band(u, 0.025, 0.975));
    gloss = 0.6;
  } else if (m == 6) { c = vec3(0.065, 0.068, 0.075); gloss = 0.1; }
  else if (m == 7) { c = vec3(0.6, 0.62, 0.64); gloss = 0.3; }
  else if (m == 8) {
    // a wheel: the tyre, its rim and hub (on the outer face, u and v from the middle)
    float r = length(v_uv);
    c = r > 1.5 ? vec3(0.05) : mix(vec3(0.55, 0.57, 0.6), vec3(0.06), smoothstep(0.62, 0.7, r));
    gloss = 0.15;
  } else if (m == 9) { c = mix(vec3(0.07), vec3(0.15), step(0.5, fract(v_p.x * 8.0))); gloss = 0.05; }
  else if (m == 25) { c = mix(vec3(0.30, 0.31, 0.33), vec3(0.40, 0.41, 0.43), step(0.5, fract(v_p.x * 8.0))); gloss = 0.1; }
  else if (m == 10) { c = gl0; glass = 1.0; }
  else if (m == 11) {
    // the destination display: the line and where it goes (amber dots where it shows none)
    vec2 st = clamp(v_uv, 0.0, 1.0);
    float sg = v_t.y;
    if (sg >= 0.0) {
      vec2 at = vec2((mod(sg, 2.0) + st.x) / 2.0, (floor(sg / 2.0) + st.y) / 32.0);
      float led = 0.8 + 0.2 * step(0.3, fract(st.x * 128.0)) * step(0.3, fract(st.y * 16.0));
      c = texture(u_sign, at).rgb * led;
    } else c = vec3(0.04, 0.035, 0.03);
    emit = 1.0;
  } else if (m == 12) {
    // a lamp: white ahead, red at the back, off where a cab is coupled to the next unit (flags 1: turned round, 2: coupled)
    c = mod(v_t.x, 2.0) > 0.5 ? vec3(0.95, 0.1, 0.08) : vec3(1.0, 0.97, 0.88); emit = 1.0;
    if (mod(floor(v_t.x / 2.0), 2.0) > 0.5) { c = vec3(0.2, 0.21, 0.22); emit = 0.0; gloss = 0.8; }
  }
  else if (m == 13) { c = vec3(0.78, 0.06, 0.05); emit = 0.7; }
  else if (m == 14) { c = vec3(0.022, 0.024, 0.028); gloss = 1.0; }
  else if (m == 15) { c = vec3(0.12, 0.125, 0.13); gloss = 0.2; }
  else if (m == 16) { if (length(v_uv) > 1.0) discard; c = vec3(0.025); gloss = 0.0; }
  else if (m == 17) { c = v_c4; emit = 0.5; }
  else if (m == 18) { c = vec3(0.98, 0.97, 0.92); emit = 1.0; }
  else if (m == 19) { c = v_c2 * mix(0.9, 0.97, step(0.06, fract(v_p.x / 1.6))); gloss = 0.2; }
  else if (m == 21) { c = vec3(0.85, 0.02, 0.09); gloss = 0.5; }
  else if (m == 23) { c = vec3(0.16, 0.165, 0.18); gloss = 0.4; }
  else if (m == 20) { c = mix(vec3(0.05), vec3(0.16), step(0.5, fract(v_p.z * 9.0))); gloss = 0.1; }
  else if (m == 26 || m == 27) {
    // an ad (see AD_PANEL, AD_BAND): a panel's picture in its slot of the campaign's (which of the four: the part's
    // display slot), the band's place written into its corners. Foil on the paint: a little gloss, and a little of its
    // own colour kept in the shade, so the words still read on the side away from the sun
    vec2 at = m == 27 ? v_uv : vec2((floor(v_t.y + 0.5) * 320.0 + 10.0 + clamp(v_uv.x, 0.0, 1.0) * 300.0) / 1280.0, (11.0 + clamp(v_uv.y, 0.0, 1.0) * 810.0) / 1152.0);
    c = texture(u_ad, at).rgb; gloss = 0.35; emit = 0.25;
  }
  // the light: the sun from the north-east and high, the sky all round, darker low down near the street; a gloss
  vec3 Ls = normalize(vec3(0.45, 0.62, 0.68));
  vec3 R = reflect(-V, N);
  float dif = max(dot(N, Ls), 0.0), amb = 0.5 + 0.2 * N.z;
  float ao = mix(0.7, 1.0, smoothstep(0.0, 1.0, v_p.z));
  vec3 sky = mix(vec3(0.38, 0.42, 0.47), vec3(0.80, 0.86, 0.93), smoothstep(-0.25, 0.7, R.z));
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  float spec = pow(max(dot(R, Ls), 0.0), mix(12.0, 90.0, max(gloss, glass)));
  vec3 col = c * (amb + 0.55 * dif) * ao;
  col = mix(col, sky * (0.4 + 0.3 * smoothstep(-0.2, 0.6, R.z)), glass * (0.26 + 0.6 * fres));
  col += sky * fres * 0.12 * gloss * (1.0 - glass) + vec3(1.0) * spec * (0.25 * gloss + 0.55 * glass);
  col = mix(col, c, emit);
  o = vec4(col, 1.0);
}`;
// in a tunnel: each part's outline in its line's colour over a faint fill, as if seen through the ground
const BOX_VS = `#version 300 es
uniform mat4 u_matrix; in vec3 a_pos; in vec2 a_uv; in vec3 a_body; in vec3 a_stripe;
out vec2 v_uv; out vec3 v_body; out vec3 v_stripe;
void main() { v_uv = a_uv; v_body = a_body; v_stripe = a_stripe; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
const BOX_FS = `#version 300 es
precision highp float;
in vec2 v_uv; in vec3 v_body; in vec3 v_stripe; out vec4 o;
void main() {
  float u = v_uv.x, h = v_uv.y, L = v_stripe.x, W = v_stripe.y;
  float d = min(min(u, L - u), min(h, W - h)), w = fwidth(d) + 0.04;
  float edge = 1.0 - smoothstep(0.32, 0.32 + w, d);
  o = vec4(mix(v_body, vec3(1.0), 0.25), 1.0) * mix(0.2, 0.95, edge);
}`;
function invert4(m) {
  const a = Array.from(m), inv = new Float64Array(16);
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
  inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
  inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
  if (!det) return null;
  for (let i = 0; i < 16; i++) inv[i] /= det;
  return inv;
}

/* ---------- the shapes of the vehicles: a few hundred faces per part, built once in metres (a along the part from its
   back, s to its left, z up from the rail or the road) and kept on the GPU ---------- */
// what the shader paints on a face (see CAR_FS)
const MT = { PAINT: 0, PAINT2: 1, PAINT3: 2, WIN: 3, DOOR: 4, DOORL: 5, DARK: 6, METAL: 7, WHEEL: 8, BELLOWS: 9, GLASS: 10,
  SIGN: 11, LAMP: 12, TAIL: 13, MASK: 14, PLASTIC: 15, ARCH: 16, LINE: 17, LED: 18, ROOF: 19, GRILLE: 20, REDL: 21, WINS: 22, GRAPH: 23, SHADOW: 24, BELLOWG: 25,
  AD: 26, ADBAND: 27 };
const VS = 9;   // numbers per corner: a, s, z, its normal (a, s, z), material, u, v
// (LOD: building the plainer shapes drawn further out, below DETAIL_FROM: noses of fewer sections, doors flush with the
// side, a wheel of fewer faces, no mirrors; a third of the corners)
let LOD = false;
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; };
function vtx(G, p, n, m, u = 0, w = 0) { G.v.push(p[0], p[1], p[2], n[0], n[1], n[2], m, u, w); return G.v.length / VS - 1; }
// a flat face of four corners (a triangle: two the same), its normal pointing away from `inside`
function quad(G, p, m, uv = null, inside = null, ns = null) {
  let n = vcross(vsub(p[1], p[0]), vsub(p[3], p[0]));
  if (Math.hypot(...n) < 1e-9) n = vcross(vsub(p[2], p[1]), vsub(p[0], p[1]));
  n = vnorm(n);
  if (inside) { const c = [0, 1, 2].map((i) => (p[0][i] + p[1][i] + p[2][i] + p[3][i]) / 4); if (vdot(n, vsub(c, inside)) < 0) n = [-n[0], -n[1], -n[2]]; }
  const i = p.map((c, k) => vtx(G, c, ns ? ns[k] : n, m, uv ? uv[k][0] : 0, uv ? uv[k][1] : 0));
  G.ix.push(i[0], i[1], i[2], i[0], i[2], i[3]);
}
// a destination display on both sides near the front door, a0 to a1 along the part, z0 to z1, on a side hw from the
// middle: the same picture as the front's (the line and where it goes), read from the front on either side; close up
// only (not in the plainer shapes further out)
function sideSign(G, a0, a1, z0, z1, hw) {
  if (LOD) return;
  for (const side of [1, -1]) {
    const s = side * (hw + 0.07), uv = side > 0 ? [[1, 1], [0, 1], [0, 0], [1, 0]] : [[0, 1], [1, 1], [1, 0], [0, 0]];
    quad(G, [[a0, s, z0], [a1, s, z0], [a1, s, z1], [a0, s, z1]], MT.SIGN, uv, [(a0 + a1) / 2, 0, (z0 + z1) / 2]);
  }
}
// a box from a0 to a1, s0 to s1, z0 to z1 (skip: faces left out, of "b" bottom, "t" top, "f" front, "r" rear)
function box(G, a0, a1, s0, s1, z0, z1, m, skip = "b") {
  const c = [(a0 + a1) / 2, (s0 + s1) / 2, (z0 + z1) / 2];
  if (!skip.includes("t")) quad(G, [[a0, s0, z1], [a1, s0, z1], [a1, s1, z1], [a0, s1, z1]], m, null, c);
  if (!skip.includes("b")) quad(G, [[a0, s0, z0], [a1, s0, z0], [a1, s1, z0], [a0, s1, z0]], m, null, c);
  if (!skip.includes("f")) quad(G, [[a1, s0, z0], [a1, s1, z0], [a1, s1, z1], [a1, s0, z1]], m, null, c);
  if (!skip.includes("r")) quad(G, [[a0, s0, z0], [a0, s1, z0], [a0, s1, z1], [a0, s0, z1]], m, null, c);
  if (!skip.includes("L")) quad(G, [[a0, s1, z0], [a1, s1, z0], [a1, s1, z1], [a0, s1, z1]], m, null, c);
  if (!skip.includes("R")) quad(G, [[a0, s0, z0], [a1, s0, z0], [a1, s0, z1], [a0, s0, z1]], m, null, c);
}
// a bar of square section t from p0 to p1 (the pantographs' arms)
function bar(G, p0, p1, t, m) {
  const d = vnorm(vsub(p1, p0));
  let x = vcross(d, [0, 0, 1]);
  if (Math.hypot(...x) < 1e-3) x = vcross(d, [0, 1, 0]);
  x = vnorm(x).map((v) => (v * t) / 2);
  const y = vnorm(vcross(x, d)).map((v) => (v * t) / 2);
  const P = (p, sx, sy) => [p[0] + x[0] * sx + y[0] * sy, p[1] + x[1] * sx + y[1] * sy, p[2] + x[2] * sx + y[2] * sy];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  for (const [a, b] of [[[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]], [[-1, 1], [1, 1]]])
    quad(G, [P(p0, ...a), P(p1, ...a), P(p1, ...b), P(p0, ...b)], m, null, c);
}
// a wheel: a disc across the vehicle at a, its axle at height z, from s0 (inner) to s1 (outer), radius r
function wheel(G, a, z, s0, s1, r, n = 10) {
  if (LOD) n = 6;
  const out = Math.sign(s1 - s0) || 1;
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * 2 * Math.PI, t1 = ((k + 1) / n) * 2 * Math.PI;
    const p = (t, s) => [a + r * Math.cos(t), s, z + r * Math.sin(t)], nr = (t) => [Math.cos(t), 0, Math.sin(t)];
    quad(G, [p(t0, s0), p(t1, s0), p(t1, s1), p(t0, s1)], MT.WHEEL, [[2, 0], [2, 0], [2, 0], [2, 0]], null, [nr(t0), nr(t1), nr(t1), nr(t0)]);
    // the outer face: uv from the middle (the hub and the tyre are painted)
    quad(G, [[a, s1, z], p(t0, s1), p(t1, s1), [a, s1, z]], MT.WHEEL, [[0, 0], [Math.cos(t0), Math.sin(t0)], [Math.cos(t1), Math.sin(t1)], [0, 0]], null, [[0, out, 0], [0, out, 0], [0, out, 0], [0, out, 0]]);
  }
}
// a rail bogie under a car at a: its frame and two axles of wheels each side (gauge 1435 mm)
function bogie(G, a, base, r, zTop, frameW = 2.2) {
  const hf = frameW / 2;
  for (const side of [1, -1]) {
    for (const d of [-base / 2, base / 2]) wheel(G, a + d, r, side * 0.66, side * 0.8, r, 10);
    box(G, a - base / 2 - 0.55, a + base / 2 + 0.55, side * (hf - 0.16), side * hf, r - 0.12, r + 0.3, MT.DARK, "b");
    // the axle boxes
    for (const d of [-base / 2, base / 2]) box(G, a + d - 0.2, a + d + 0.2, side * (hf - 0.14), side * (hf + 0.06), r - 0.18, r + 0.16, MT.DARK, "b");
  }
  box(G, a - 0.6, a + 0.6, -hf + 0.1, hf - 0.1, r + 0.1, zTop, MT.DARK, "b");
}

// the body of one part: its cross-section (straight sides in bands of paint, glass and black, a rounded shoulder, a
// roof with a camber) swept along its length, its doors cut into the sides and set back, and at each end either a
// flat end (to the joint) or a nose: the section narrowing (the corners rounded in plan), its top dropping and
// leaning back (the windscreen), closed by the front face with its lights and the destination display
//   o.strips: [[top of the band, material], ...] from the bottom zb up to the shoulder (H - r)
//   o.doors: [{ a: middle, w: width, z0, z1, side: 1 left / -1 right / 0 both, m }]
//   o.front / o.back: null or { len, plan, drop, rake, zw, mats: { material: material on the nose }, items: [...] }
function body(G, o) {
  const hw = o.w / 2, H = o.H, r = o.r, zs = H - r;
  const L = [[hw, o.zb]], LM = [];
  for (const [z, m] of o.strips) { L.push([hw, z]); LM.push(m); }
  const arc = LOD ? 1 : o.arc ?? 3;
  for (let i = 1; i <= arc; i++) { const t = (i / arc) * Math.PI / 2; L.push([hw - r + r * Math.cos(t), zs + r * Math.sin(t)]); LM.push(o.shoulder ?? o.roof); }
  if (o.roofEdge) { L.push([hw - r - o.roofEdge, H + (o.camber || 0) * 0.6]); LM.push(o.roof); }
  L.push([0, H + (o.camber || 0)]); LM.push(o.roof);
  const mid = L.length - 1, NP = 2 * mid + 1;
  const prof = [...L, ...L.slice(0, -1).reverse().map(([s, z]) => [-s, z])];
  const PM = [...LM, ...LM.slice().reverse()];
  // (an end rounded at a joint (a nose with its own face, see jointEnd): further out square, the joint covers it)
  const fN = LOD && o.front?.face != null ? null : o.front, bN = LOD && o.back?.face != null ? null : o.back;
  // its shadow on the ground (or the deck): a soft dark patch a little larger than the part (close up only)
  if (o.shadow !== false && !LOD) {
    const sw = hw + 0.3, n = [0, 0, 1];
    quad(G, [[-0.3, sw, 0.03], [o.len + 0.3, sw, 0.03], [o.len + 0.3, -sw, 0.03], [-0.3, -sw, 0.03]], MT.SHADOW, [[-1, 1], [1, 1], [1, -1], [-1, -1]], null, [n, n, n, n]);
  }
  const aB = bN ? bN.len : 0, aF = o.len - (fN ? fN.len : 0);
  const K = LOD ? 2 : 5, zc = (o.zb + H) / 2;
  // the stations along the part, each the section moved and shaped: [a, nose, t, end]
  const st = [];
  if (bN) for (let k = K; k >= 1; k--) st.push([bN, k / K, -1]);
  st.push([null, 0, -1], [null, 0, 1]);
  if (fN) for (let k = 1; k <= K; k++) st.push([fN, k / K, 1]);
  const placed = (nose, t, end, s, z) => {
    const a0 = end > 0 ? aF : aB;
    if (!nose) return [a0, s, z];
    const u = z > nose.zw ? Math.min(1, (z - nose.zw) / (H - nose.zw)) : 0;
    // (below the waist the front may lean forward a little, the chin: nose.chin metres at the bottom)
    const low = z < nose.zw ? (nose.zw - z) / (nose.zw - o.zb) : 0;
    const zz = z > nose.zw ? nose.zw + (z - nose.zw) * (1 - nose.drop * t * t) : z + (nose.lift || 0) * low * t * t;
    const ss = s * (1 - nose.plan * Math.pow(t, nose.pow || 2));
    const back = nose.rake * Math.pow(u, nose.curve || 1) * t + (nose.chin || 0) * low * low * t;
    return [end > 0 ? a0 + nose.len * t - back : a0 - nose.len * t + back, ss, zz];
  };
  const grid = st.map(([nose, t, end]) => prof.map(([s, z]) => placed(nose, t, end, s, z)));
  const S = grid.length;
  // smooth normals at the nodes, from their neighbours
  const nrm = grid.map((row, i) => row.map((p, j) => {
    const dI = vsub(grid[Math.min(S - 1, i + 1)][j], grid[Math.max(0, i - 1)][j]);
    const dJ = vsub(row[Math.min(NP - 1, j + 1)], row[Math.max(0, j - 1)]);
    let n = vnorm(vcross(dJ, dI));
    const c = [Math.max(aB + 0.5, Math.min(aF - 0.5, p[0])), 0, zc];
    if (vdot(n, vsub(p, c)) < 0) n = [-n[0], -n[1], -n[2]];
    return n;
  }));
  const mid0 = bN ? K : 0;   // the station where the straight part begins
  for (let i = 0; i < S - 1; i++) {
    const nose = i < mid0 ? bN : i > mid0 ? fN : null;
    for (let j = 0; j < NP - 1; j++) {
      const p = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], n = [nrm[i][j], nrm[i + 1][j], nrm[i + 1][j + 1], nrm[i][j + 1]];
      if (nose) { const mm = nose.mats?.[PM[j]] ?? PM[j]; quad(G, p, mm === MT.WIN || mm === MT.WINS ? MT.GLASS : mm, null, null, n); continue; }
      const side = Math.abs(prof[j][0]) > hw - 1e-6 && Math.abs(prof[j + 1][0]) > hw - 1e-6 ? Math.sign(prof[j][0]) : 0;
      if (!side) { quad(G, p, PM[j] === MT.WIN || PM[j] === MT.WINS ? MT.GLASS : PM[j], null, null, n); continue; }
      sideStrip(G, o, side, prof[j][1], prof[j + 1][1], PM[j], aB, aF, [0, side, 0]);
    }
  }
  // the doors themselves, set back into the side
  for (const d of o.doors || []) for (const side of d.side ? [d.side] : [1, -1]) {
    const a0 = d.a - d.w / 2, a1 = d.a + d.w / 2, so = side * hw, si = side * (LOD ? hw + 0.04 : hw - (d.depth ?? 0.05));
    // (the material carries the door's height in its tenths: the shader places the glass from it; u across 0 to 1)
    const m = (d.m ?? MT.DOOR) + Math.min(0.999, (d.z1 - d.z0) / 10), u = [[0, 0], [1, 0], [1, d.z1 - d.z0], [0, d.z1 - d.z0]];
    quad(G, [[a0, si, d.z0], [a1, si, d.z0], [a1, si, d.z1], [a0, si, d.z1]], m, u, null, [[0, side, 0], [0, side, 0], [0, side, 0], [0, side, 0]]);
    if (LOD) continue;
    for (const a of [a0, a1]) quad(G, [[a, so, d.z0], [a, si, d.z0], [a, si, d.z1], [a, so, d.z1]], MT.DARK, null, [d.a, 0, d.z0 + 0.5]);
    quad(G, [[a0, so, d.z1], [a1, so, d.z1], [a1, si, d.z1], [a0, si, d.z1]], MT.DARK, null, [d.a, side * hw * 2, d.z1 + 0.5]);
    quad(G, [[a0, so, d.z0], [a1, so, d.z0], [a1, si, d.z0], [a0, si, d.z0]], MT.DARK, null, [d.a, 0, d.z0 - 0.5]);
  }
  // the ends: a nose's front face, or a flat end
  for (const [i, nose, end] of [[0, bN, -1], [S - 1, fN, 1]]) {
    const R = grid[i], inside = [end > 0 ? R[mid][0] - 1 : R[mid][0] + 1, 0, zc];
    if (!nose && LOD) continue;   // (a flat end, between two parts: further out not drawn, the joint covers it)
    for (let j = 0; j < mid; j++) {
      let m = nose ? (nose.face ?? nose.cap?.[PM[j]] ?? nose.mats?.[PM[j]] ?? PM[j]) : (o.endMat ?? MT.DARK);
      if (m === MT.WIN || m === MT.WINS) m = MT.GLASS;
      quad(G, [R[j], R[j + 1], R[NP - 2 - j], R[NP - 1 - j]], m, null, inside);
    }
    if (!nose) continue;
    // on the face: lamps, the display, a bumper ([s0, s1, z0, z1, material, out], mirrored when s0 > 0)
    const faceAt = (s, z) => {
      // the face's a and half width at height z, from its outline
      let k = 0; while (k < mid - 1 && R[k + 1][2] < z) k++;
      const p0 = R[k], p1 = R[k + 1], f = p1[2] === p0[2] ? 0 : Math.max(0, Math.min(1, (z - p0[2]) / (p1[2] - p0[2])));
      return [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
    };
    for (const it of nose.items || []) {
      const [s0, s1, z0, z1, m, o0 = 0.015, both = true] = it;
      // (at least 4 cm proud of the face, the display 7 cm, on the glass: less, and from zoom 16.6 the depth buffer
      // would let the face shimmer through)
      const out = m === MT.SIGN ? Math.max(o0, 0.07) : Math.max(o0, 0.04);
      for (const mir of both && s0 > 0 ? [1, -1] : [1]) {
        const c = (s, z) => { const [a] = faceAt(s, z); return [a + end * out, s * mir, z]; };
        // (the display's picture: u across as you look at it, from its left)
        const u0 = end > 0 ? 0 : 1, u1 = 1 - u0;
        quad(G, [c(s1, z0), c(s0, z0), c(s0, z1), c(s1, z1)], m, [[u1, 1], [u0, 1], [u0, 0], [u1, 0]], inside);
        if (o0 > 0.05 && !LOD) {
          // a raised part (a bumper): its top and sides
          const b = (s, z) => { const [a] = faceAt(s, z); return [a, s * mir, z]; };
          quad(G, [b(s0, z1), b(s1, z1), c(s1, z1), c(s0, z1)], m, null, [b(0, z0)[0] - end, 0, z0]);
          for (const s of [s0, s1]) quad(G, [b(s, z0), c(s, z0), c(s, z1), b(s, z1)], m, null, [b(0, z0)[0] - end, 0, (z0 + z1) / 2]);
        }
      }
    }
  }
  return { aB, aF };
}
// one band of a side between the noses, from z0 to z1, with the doors cut out of it; a band of glass gets its windows'
// places (u along the run between two doors, v the window's length: the shader draws the pillars)
function sideStrip(G, o, side, z0, z1, m, aB, aF, n) {
  const hw = o.w / 2, s = side * hw, lo = Math.min(z0, z1), hi = Math.max(z0, z1);
  // (further out the doors are not cut out: drawn over the side instead, see body)
  // (only the doors reaching into this band: a double-decker's upper windows run on over its doors)
  const ds = (LOD ? [] : o.doors || []).filter((d) => (!d.side || d.side === side) && d.z0 < hi - 1e-4 && d.z1 > lo + 1e-4).map((d) => [d.a - d.w / 2, d.a + d.w / 2, d.z0, d.z1]).sort((x, y) => x[0] - y[0]);
  // the runs between the doors (and the breaks set apart: a bus's front window)
  const cuts = [aB, ...ds.flatMap((d) => [d[0], d[1]]), aF].concat(o.breaks?.(side) || []).sort((x, y) => x - y);
  const q = (a0, a1, za, zb, mm, uv) => quad(G, [[a0, s, za], [a1, s, za], [a1, s, zb], [a0, s, zb]], mm, uv, null, [n, n, n, n]);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a0 = cuts[i], a1 = cuts[i + 1];
    if (a1 - a0 < 1e-4) continue;
    const door = ds.find((d) => d[0] < a0 + 1e-4 && d[1] > a1 - 1e-4);
    if (door) {
      // above and below a door
      if (hi > door[3] + 1e-4) q(a0, a1, Math.max(lo, door[3]), hi, m === MT.WIN || m === MT.WINS ? o.overDoor ?? MT.DARK : m);
      if (lo < door[2] - 1e-4) q(a0, a1, lo, Math.min(hi, door[2]), m === MT.WIN || m === MT.WINS ? o.overDoor ?? MT.DARK : m);
            continue;
    }
    if (m === MT.WIN || m === MT.WINS) {
      // (v: the window's length in centimetres, and in its fraction how high up the band; the band's height in the
      // material's tenths)
      const len = a1 - a0, pitch = o.pitch || 1.5, nwin = Math.max(1, Math.round(len / pitch)), w = Math.round((len / nwin) * 100);
      q(a0, a1, lo, hi, m + Math.min(0.999, (hi - lo) / 10), [[0, w], [len, w], [len, w + 0.999], [0, w + 0.999]]);
    } else q(a0, a1, lo, hi, m);
  }
}
// a pantograph on the roof at a (height of the roof H): the frame, the lower and the upper arm and the bow at the wire
function pantograph(G, a, H, up = 1.5) {
  box(G, a - 0.7, a + 0.7, -0.65, 0.65, H, H + 0.14, MT.DARK, "b");
  for (const s of [0.45, -0.45]) for (const da of [-0.55, 0.55]) box(G, a + da - 0.07, a + da + 0.07, s - 0.07, s + 0.07, H + 0.14, H + 0.28, MT.METAL, "b");
  const knee = [a + 0.95, 0, H + 0.3 + up * 0.5], top = [a - 0.05, 0, H + 0.3 + up];
  for (const s of [0.32, -0.32]) bar(G, [a - 0.5, s, H + 0.3], [knee[0], s * 0.3, knee[2]], 0.07, MT.DARK);
  bar(G, knee, top, 0.06, MT.DARK);
  bar(G, [top[0], 0.85, top[2]], [top[0], -0.85, top[2]], 0.07, MT.DARK);
  bar(G, [top[0] + 0.16, 0.7, top[2] - 0.02], [top[0] + 0.16, -0.7, top[2] - 0.02], 0.05, MT.DARK);
}
// a cylinder lying along the part (a tank on a bus's roof): from a0 to a1, its axis at s, z, radius r
function tank(G, a0, a1, s, z, r, m = MT.METAL, n = 10) {
  if (LOD) n = 5;
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * 2 * Math.PI, t1 = ((k + 1) / n) * 2 * Math.PI, P = (a, t) => [a, s + r * Math.cos(t), z + r * Math.sin(t)], N = (t) => [0, Math.cos(t), Math.sin(t)];
    quad(G, [P(a0, t0), P(a1, t0), P(a1, t1), P(a0, t1)], m, null, null, [N(t0), N(t0), N(t1), N(t1)]);
    for (const a of [a0, a1]) quad(G, [[a, s, z], P(a, t0), P(a, t1), [a, s, z]], m, null, null, [[a === a0 ? -1 : 1, 0, 0], [a === a0 ? -1 : 1, 0, 0], [a === a0 ? -1 : 1, 0, 0], [a === a0 ? -1 : 1, 0, 0]]);
  }
}
// a joint between two parts: a bellows of the section's shape a little smaller, from `gap` behind the part's back to
// it (or a portal, full size, as the ULF's)
// (cover: the plate over it at roof height, bridging the two roofs, as on Wien's trams: its top, its width)
function joint(G, gap, w, z0, z1, m = MT.BELLOWS, cover = null) {
  const a0 = -gap - 0.06, a1 = 0.06;
  // (the cover on the roof: a plate over the gap, as the Flexity's)
  if (cover) box(G, a0 - 0.12, a1 + 0.12, -cover[1] / 2, cover[1] / 2, z1 - 0.04, cover[0], m);
  bellows(G, a0, a1, w / 2, z0, z1, m);
}
// a bellows from a0 to a1 (6 cm into the bodies at each end), hw from the middle, its top corners rounded; drawn
// bent with the part behind (see CAR_VS): on the outside of a bend it stretches, on the inside its folds close up.
// Its floor: a dark plate at z0 (close up only)
function bellows(G, a0, a1, hw, z0, z1, m = MT.BELLOWS) {
  const r = 0.25, c = [(a0 + a1) / 2, 0, (z0 + z1) / 2];
  for (const side of [1, -1]) quad(G, [[a0, side * hw, z0], [a1, side * hw, z0], [a1, side * hw, z1 - r], [a0, side * hw, z1 - r]], m, null, c);
  for (const side of [1, -1]) quad(G, [[a0, side * hw, z1 - r], [a1, side * hw, z1 - r], [a1, side * (hw - r), z1], [a0, side * (hw - r), z1]], m, null, c);
  quad(G, [[a0, hw - r, z1], [a1, hw - r, z1], [a1, -(hw - r), z1], [a0, -(hw - r), z1]], m, null, c);
  if (!LOD) quad(G, [[a0, hw, z0], [a1, hw, z0], [a1, -hw, z0], [a0, -hw, z0]], MT.DARK, null, [c[0], 0, z0 + 1]);
}
// A part's end at a joint, rounded in plan (body()'s nose with only its plan): two parts meeting at a joint turn
// about its middle, and their inner corners must not meet. A body hw from its middle, its end g / 2 from the joint's
// middle, clears its neighbour's in a bend of up to deg degrees when the end is at most (g / 2) / tan(deg / 2) wide
// each side there: rounded to that (and 3 % less) over len metres; the bellows fits inside
const jointEnd = (hw, g, deg, len = 0.3) => {
  const we = Math.min(hw, (0.97 * g) / 2 / Math.tan((deg * R) / 2));
  return { len, plan: 1 - we / hw, drop: 0, rake: 0, zw: 0, pow: 2, face: MT.DARK, mats: {}, we };
};
// what build() adds, moved by da along the part (a joint built from its own back, set into the gap behind a part)
function shifted(G, da, build) {
  const v0 = G.v.length;
  build();
  for (let i = v0; i < G.v.length; i += VS) G.v[i] += da;
}

/* ---------- the vehicle types, after the real ones (docs/vehicles.md: their sizes, doors, fronts, liveries and lines,
   with the sources) ---------- */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const COL = { red: rgb("#C8102E"), white: rgb("#ECEDEA"), roof: rgb("#C4C7CA"), graphite: rgb("#2B2D30"), silver: rgb("#B8BBBE"),
  t1grey: rgb("#C9CBCC"), ulfGrey: rgb("#B9BDC0"), wlbBlue: rgb("#1C4F9C"), wlbDark: rgb("#163A70"), cream: rgb("#E9E4D4"), busRoof: rgb("#D3D5D7") };
// the shapes, by name: built once into one buffer (see geometry). A part has a body (its shell: drawn from zoom 16.6, and
// the x-ray's shape) and its details (bogies, wheels, pantograph: from DETAIL_FROM)
const SHAPES = new Map();
const shape = (name, build, opt = {}) => { SHAPES.set(name, { build, ...opt }); return name; };
const both = (name, shell, detail, opt = {}) => { shape(name, shell, opt); if (detail) shape(name + ".d", detail, { ...opt, detail: true }); return name; };

/* the U-Bahn (U1-U4): six cars, walk-through, 2.85 m wide, the floor 1 m above the rail; three double doors a side in
   every car, 3.4 m in from its ends and in its middle; silver aluminium with one thin red line under the windows,
   single windows in black frames, a light grey roof with an air unit at each end of each car */
const UB = { w: 2.85, H: 3.55, zb: 0.88, r: 0.34 };
const ubStrips = [[1.52, MT.PAINT], [1.58, MT.REDL], [1.8, MT.PAINT], [2.86, MT.WINS], [UB.H - UB.r, MT.PAINT]];
// the fronts: the X's black mask round the whole cab end with the light bar under its windscreen; the V's silver front
// with a black windscreen and two lamps low at the corners; the Silberpfeil's flat front with its windows
const UB_NOSE = {
  X: { len: 1.35, plan: 0.11, drop: 0.16, rake: 0.42, zw: 1.75, pow: 2, curve: 1.4, lift: 0.06,
    mats: { [MT.PAINT]: MT.MASK, [MT.REDL]: MT.MASK, [MT.WINS]: MT.GLASS }, cap: { [MT.PAINT]: MT.MASK, [MT.REDL]: MT.MASK },
    items: [[-0.95, 0.95, 2.58, 2.78, MT.SIGN, 0.03], [-1.18, 1.18, 1.56, 1.64, MT.LAMP, 0.025], [-0.14, 0.14, 1.02, 1.1, MT.LED, 0.02]] },
  V: { len: 1.2, plan: 0.13, drop: 0.12, rake: 0.55, zw: 1.62, pow: 2, curve: 1.2, chin: 0.08,
    mats: { [MT.WINS]: MT.GLASS }, cap: { [MT.WINS]: MT.GLASS, [MT.PAINT]: MT.PAINT },
    items: [[-1.0, 1.0, 1.78, 3.1, MT.GLASS, 0.012], [-0.9, 0.9, 2.78, 2.98, MT.SIGN, 0.03], [0.86, 1.2, 1.18, 1.36, MT.LAMP, 0.02]] },
  U: { len: 0.35, plan: 0.06, drop: 0.04, rake: 0.12, zw: 1.75,
    mats: { [MT.WINS]: MT.GLASS }, cap: { [MT.WINS]: MT.PAINT },
    items: [[-1.25, -0.1, 1.85, 2.85, MT.GLASS, 0.012], [0.1, 1.25, 1.85, 2.85, MT.GLASS, 0.012], [-0.85, 0.85, 2.92, 3.12, MT.SIGN, 0.02], [0.85, 1.15, 1.2, 1.42, MT.LAMP, 0.02]] },
};
function ubCar(name, len, nose, o = {}) {
  const nl = nose ? UB_NOSE[nose].len : 0, ends = o.ends ?? 3.4;
  const doors = [ends + (nose ? 0.3 : 0), len / 2, len - ends - (nose ? nl * 0.4 : 0)].map((a) => ({ a, w: 1.4, z0: 1.0, z1: 2.95, m: MT.DOOR }));
  if (nose === "X") doors.push({ a: len - nl - 0.45, w: 0.6, z0: 1.0, z1: 2.9, m: MT.DOOR });
  const bog = [3.125, len - 3.125];
  return both(name, (G) => {
    body(G, { len, ...UB, camber: 0.05, roof: MT.ROOF, shoulder: MT.PAINT, strips: ubStrips, doors, pitch: 2.05, overDoor: MT.PAINT,
      front: nose ? UB_NOSE[nose] : null, endMat: MT.DARK });
    // the air units on the roof, one at each end
    for (const a of [1.7, len - 1.7 - (nose ? nl + 0.6 : 0)]) box(G, a - 1.05, a + 1.05, -0.9, 0.9, UB.H + 0.02, UB.H + 0.24, MT.METAL);
    // the skirt between the bogies, the equipment boxes under the floor
    if (!LOD) box(G, bog[0] + 1.6, bog[1] - 1.6, -1.25, 1.25, 0.42, UB.zb + 0.01, MT.DARK, "b");
  }, (G) => {
    for (const a of bog) bogie(G, a, 2.0, 0.41, UB.zb, 2.3);
  }, { metro: true });
}
const X_END = ubCar("xEnd", 18.7, "X"), X_MID = ubCar("xMid", 17.85, null), V_END = ubCar("vEnd", 18.7, "V"), V_MID = ubCar("vMid", 17.85, null);
const U_END = ubCar("uEnd", 18.15, "U"), U_MID = ubCar("uMid", 18.15, null, {});
const UB_JOINT = shape("ubJoint", (G) => joint(G, 0.5, 2.5, 1.05, 3.3), { metro: true });

/* the U6 (type T and T1, Bombardier): units of three sections, 26.8 m, 2.65 m wide, low floor; one double door per
   section and side (in the end sections nearer the joint), light grey with red doors, a red line under the graphite
   window band, the pantograph on the middle section; four units coupled, every unit with a cab at each end */
const T1 = { w: 2.65, H: 3.4, zb: 0.32, r: 0.3 };
const t1Strips = [[0.86, MT.PAINT], [0.95, MT.REDL], [1.04, MT.PAINT], [1.1, MT.GRAPH], [2.6, MT.WIN], [2.78, MT.GRAPH], [T1.H - T1.r, MT.PAINT]];
const T1_NOSE = { len: 1.0, plan: 0.13, drop: 0.12, rake: 0.5, zw: 1.1, pow: 2, curve: 1.3,
  mats: { [MT.GRAPH]: MT.MASK }, cap: { [MT.GRAPH]: MT.MASK },
  items: [[-1.0, 1.0, 1.15, 2.9, MT.GLASS, 0.012], [-0.85, 0.85, 2.62, 2.84, MT.SIGN, 0.03], [-1.25, 1.25, 0.34, 0.74, MT.MASK, 0.015], [-1.25, 1.25, 0.76, 0.96, MT.REDL, 0.015],
    [0.72, 1.08, 0.46, 0.62, MT.LAMP, 0.03]] };
const T1_END = both("t1End", (G) => {
  body(G, { len: 9.55, ...T1, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT, strips: t1Strips, pitch: 1.3, overDoor: MT.GRAPH,
    doors: [{ a: 3.4, w: 1.3, z0: 0.34, z1: 2.72, m: MT.DOORL }], front: T1_NOSE, endMat: MT.DARK });
  box(G, 1.2, 5.6, -0.9, 0.9, T1.H, T1.H + 0.32, MT.METAL);
}, (G) => bogie(G, 7.6, 1.8, 0.33, T1.zb, 2.1));
const T1_MID = both("t1Mid", (G) => {
  body(G, { len: 7.0, ...T1, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT, strips: t1Strips, pitch: 1.3, overDoor: MT.GRAPH,
    doors: [{ a: 3.5, w: 1.3, z0: 0.34, z1: 2.72, m: MT.DOORL }], endMat: MT.DARK });
  box(G, 0.6, 2.0, -0.7, 0.7, T1.H, T1.H + 0.25, MT.METAL);
}, (G) => { pantograph(G, 4.2, T1.H, 1.7); bogie(G, 1.2, 1.8, 0.33, T1.zb, 2.1); bogie(G, 5.8, 1.8, 0.33, T1.zb, 2.1); });
const T1_JOINT = shape("t1Joint", (G) => joint(G, 0.3, 2.35, 0.4, 3.15), { metro: true });

/* the trams (Wiener Linien red, a graphite window band, white above): the Flexity (type D, 34 m, five modules, six
   doors on the right, a flat nose with a large leaning windscreen, red below), the ULF (A 24 m, B 35 m: short modules
   between wide light grey portals that carry the wheels, a door in every module, a black rounded front) */
const TR = { w: 2.4, H: 3.35, zb: 0.2, r: 0.3 };
const flexStrips = [[0.9, MT.PAINT], [0.97, MT.PAINT2], [1.05, MT.PAINT3], [2.62, MT.WIN], [TR.H - TR.r, MT.PAINT3]];
const FLEX_NOSE = { len: 1.45, plan: 0.2, drop: 0.12, rake: 0.75, zw: 1.0, pow: 2, curve: 1.2,
  mats: { [MT.PAINT3]: MT.MASK }, cap: { [MT.PAINT3]: MT.MASK },
  items: [[-0.95, 0.95, 1.08, 2.95, MT.GLASS, 0.012], [-0.82, 0.82, 2.68, 2.9, MT.SIGN, 0.03], [0.6, 1.0, 0.74, 0.82, MT.LAMP, 0.02], [-1.0, 1.0, 0.22, 0.36, MT.MASK, 0.02]] };
const TAIL_NOSE = (H, zw = 1.0) => ({ len: 0.55, plan: 0.12, drop: 0.06, rake: 0.25, zw,
  mats: { [MT.PAINT3]: MT.PAINT3 }, cap: {}, items: [[0.82, 1.08, 0.75, 1.05, MT.TAIL, 0.02]] });
const trDoor = (a) => ({ a, w: 1.3, z0: 0.22, z1: 2.55, side: -1, m: MT.DOORL });
// the joints: 0.5 m between the modules (the bend's middle in the gap's), their ends rounded for 36 degrees (a
// Flexity's hung module on a course of 14 m), the bellows 1.48 m wide inside them (the gangway's 1.44 m opening)
const TR_GAP = 0.5, TR_END = jointEnd(TR.w / 2, TR_GAP, 36), TR_BELLOWS = Math.min(0.74, TR_END.we - 0.01);
// a bogie under a low-floor module: its wheels show below the skirt (close up only)
const trBogie = (G, a) => { if (!LOD) bogie(G, a, 1.8, 0.3, 0.45, 2.0); };
const flexBody = (len, o) => (G) => body(G, { len, ...TR, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT2, strips: flexStrips, pitch: 1.6, overDoor: MT.PAINT3, doors: o.doors.map(trDoor), front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK });
const FLX_1 = both("flex1", (G) => { flexBody(7.3, { doors: [5.0], front: FLEX_NOSE, back: TR_END })(G); trBogie(G, 3.2); sideSign(G, 2.4, 4.1, 2.67, 2.93, TR.w / 2); box(G, 1.4, 4.0, -0.8, 0.8, TR.H, TR.H + 0.3, MT.METAL); }, (G) => pantograph(G, 4.6, TR.H + 0.3, 1.9));
const FLX_2 = both("flex2", (G) => { flexBody(6.3, { doors: [1.4, 5.0], back: TR_END, front: TR_END })(G); tank(G, 2.3, 4.0, 0, TR.H + 0.05, 0.42, MT.METAL); });
const FLX_3 = both("flex3", (G) => { flexBody(4.7, { doors: [], back: TR_END, front: TR_END })(G); box(G, 0.8, 3.9, -0.85, 0.85, TR.H, TR.H + 0.34, MT.METAL); trBogie(G, 2.35); });
const FLX_5 = both("flex5", (G) => { flexBody(7.3, { doors: [1.5], back: TAIL_NOSE(TR.H), front: TR_END })(G); box(G, 2.6, 5.4, -0.8, 0.8, TR.H, TR.H + 0.3, MT.METAL); trBogie(G, 4.1); });
// (Wien's trams: the joints grey bellows, recessed, a grey plate over them bridging the roofs)
const TR_JOINT = shape("trJoint", (G) => joint(G, TR_GAP, 2 * TR_BELLOWS, 0.25, 3.1, MT.BELLOWG, [TR.H - 0.04, 1.2]));
/* the capitals' low-floor trams (LIVERY): a Flexity's shape painted in the body colour up to the windows (1.22 m) and
   in the third above them, as the Artic, the Variotram and the Urbos SL18 are, their joints dark bellows */
const capStrips = [[1.22, MT.PAINT], [2.62, MT.WIN], [TR.H - TR.r, MT.PAINT3]];
const flexPBody = (len, o) => (G) => body(G, { len, ...TR, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT2, strips: capStrips, pitch: 1.6, overDoor: MT.PAINT3, doors: o.doors.map(trDoor), front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK });
const FLXP_1 = both("flexP1", (G) => { flexPBody(7.3, { doors: [5.0], front: FLEX_NOSE, back: TR_END })(G); trBogie(G, 3.2); sideSign(G, 2.4, 4.1, 2.67, 2.93, TR.w / 2); box(G, 1.4, 4.0, -0.8, 0.8, TR.H, TR.H + 0.3, MT.METAL); }, (G) => pantograph(G, 4.6, TR.H + 0.3, 1.9));
const FLXP_2 = both("flexP2", (G) => { flexPBody(6.3, { doors: [1.4, 5.0], back: TR_END, front: TR_END })(G); tank(G, 2.3, 4.0, 0, TR.H + 0.05, 0.42, MT.METAL); });
const FLXP_3 = both("flexP3", (G) => { flexPBody(4.7, { doors: [], back: TR_END, front: TR_END })(G); box(G, 0.8, 3.9, -0.85, 0.85, TR.H, TR.H + 0.34, MT.METAL); trBogie(G, 2.35); });
const FLXP_5 = both("flexP5", (G) => { flexPBody(7.3, { doors: [1.5], back: TAIL_NOSE(TR.H), front: TR_END })(G); box(G, 2.6, 5.4, -0.8, 0.8, TR.H, TR.H + 0.3, MT.METAL); trBogie(G, 4.1); });
const TRP_JOINT = shape("trJointP", (G) => joint(G, TR_GAP, 2 * TR_BELLOWS, 0.25, 3.1));
/* the ads on some of Wien's Flexity trams (an easter egg: the maker's own free open-source projects, see ADS), as the
   real ones are wrapped: a panel over each joint and a band above the windows of the two long middle modules, on both
   sides. Their pictures: one per campaign, site/ads/<name>.png (scripts/ads_atlas.py), 1280 x 1152 px at 300 px a metre:
   the four panels side by side in slots of 320 x 832, under them the band's two halves in slots of 928 x 160, each
   piece in the middle of its slot. Drawn with the tram as two shapes of their own (only for a tram that carries one) */
const AD_W = 1280, AD_H = 1152;
// a panel: 1.0 x 2.7 m, from 0.3 m above the rail, centred on the joint (a = 0 here: drawn at the gap's middle, along the
// mean of the two modules' headings, so it stays on both in a curve), 8 cm proud of the sides with a thin grey edge.
// u across as you look at it, from its left (as sideSign: the same picture from either side, never mirrored); which
// of the four it is comes with the part (its display slot, see CAR_FS)
const AD_PANEL = shape("adPanel", (G) => {
  const a0 = -0.5, a1 = 0.5, z0 = 0.3, z1 = 3.0, hw = TR.w / 2;
  for (const side of [1, -1]) {
    const s = side * (hw + 0.08), si = side * (hw + 0.01), c = [0, side * hw, (z0 + z1) / 2];
    const uv = side > 0 ? [[1, 1], [0, 1], [0, 0], [1, 0]] : [[0, 1], [1, 1], [1, 0], [0, 0]];
    quad(G, [[a0, s, z0], [a1, s, z0], [a1, s, z1], [a0, s, z1]], MT.AD, uv, c);
    for (const a of [a0, a1]) quad(G, [[a, si, z0], [a, s, z0], [a, s, z1], [a, si, z1]], MT.METAL, null, c);
    for (const z of [z0, z1]) quad(G, [[a0, si, z], [a1, si, z], [a1, s, z], [a0, s, z]], MT.METAL, null, c);
  }
});
// the band: 5.6 x 0.43 m over the white above the windows (2.62 to 3.05 m) of a 6.3 m module, between its rounded ends, 4 cm
// proud; drawn in its two halves, their places in the picture written into the corners (u, v there)
const AD_BAND = shape("adBand", (G) => {
  const a0 = 0.35, a1 = 5.95, am = (a0 + a1) / 2, z0 = 2.62, z1 = 3.05, hw = TR.w / 2;
  const U = (x) => (21 + x * 885) / AD_W, Vt = (h) => (832 + h * 160 + 15) / AD_H, Vb = (h) => (832 + h * 160 + 15 + 129) / AD_H;
  for (const side of [1, -1]) {
    const s = side * (hw + 0.04), si = side * (hw + 0.005), c = [am, side * hw, (z0 + z1) / 2];
    // (from the left as you look at it: from the front on the left side, from the back on the right)
    const halves = side > 0 ? [[a1, am], [am, a0]] : [[a0, am], [am, a1]];
    halves.forEach(([from, to], h) => {
      quad(G, [[from, s, z0], [to, s, z0], [to, s, z1], [from, s, z1]], MT.ADBAND, [[U(0), Vb(h)], [U(1), Vb(h)], [U(1), Vt(h)], [U(0), Vt(h)]], c);
    });
    for (const a of [a0, a1]) quad(G, [[a, si, z0], [a, s, z0], [a, s, z1], [a, si, z1]], MT.PAINT2, null, c);
    for (const z of [z0, z1]) quad(G, [[a0, si, z], [a1, si, z], [a1, s, z], [a0, s, z]], MT.PAINT2, null, c);
  }
});

const ulfStrips = [[0.95, MT.PAINT], [1.05, MT.PAINT3], [2.62, MT.WIN], [3.05, MT.PAINT3]];
const ULF = { w: 2.4, H: 3.3, zb: 0.12, r: 0.25 };
const ULF_NOSE = { len: 1.45, plan: 0.24, drop: 0.2, rake: 0.85, zw: 0.95, pow: 1.8, curve: 1.1,
  mats: { [MT.PAINT]: MT.MASK, [MT.PAINT3]: MT.MASK }, cap: { [MT.PAINT]: MT.MASK, [MT.PAINT3]: MT.MASK },
  items: [[-0.9, 0.9, 1.0, 2.75, MT.GLASS, 0.012], [-0.78, 0.78, 2.5, 2.72, MT.SIGN, 0.03], [0.55, 0.92, 0.62, 0.74, MT.LAMP, 0.02], [-0.95, 0.95, 0.16, 0.3, MT.REDL, 0.02]] };
const ulfBody = (len, o) => (G) => body(G, { len, ...ULF, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT2, strips: ulfStrips, pitch: 1.6, overDoor: MT.PAINT3, doors: o.doors.map((a) => ({ ...trDoor(a), z0: 0.14 })), front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK });
// (the modules' lengths after Siemens' drawing (docs/vehicles.md): a portal every 5.63 m, the noses 3.66 m ahead of
// the first portal's middle and behind the last one's; a module reaches ULF_IN from the portal's middle, under it)
const ULF_1 = both("ulf1", (G) => { ulfBody(ULF_LEN.end, { doors: [1.12], front: ULF_NOSE, back: ULF_END })(G); sideSign(G, 0.75, 1.75, 2.67, 2.93, ULF.w / 2); box(G, 0.8, 1.75, -0.8, 0.8, ULF.H, ULF.H + 0.32, MT.METAL); }, (G) => pantograph(G, 1.25, ULF.H + 0.32, 2.0));
const ULF_M = both("ulfM", (G) => { ulfBody(ULF_LEN.mid, { doors: [ULF_LEN.mid / 2], back: ULF_END, front: ULF_END })(G); box(G, 0.8, ULF_LEN.mid - 0.8, -0.85, 0.85, ULF.H, ULF.H + 0.3, MT.METAL); });
const ULF_E = both("ulfE", (G) => { ulfBody(ULF_LEN.end, { doors: [ULF_LEN.end - 1.12], back: TAIL_NOSE(ULF.H), front: ULF_END })(G); box(G, 0.6, ULF_LEN.end - 0.8, -0.8, 0.8, ULF.H, ULF.H + 0.28, MT.METAL); });
// The portal between two modules: a light grey shell the full height, 1.3 m long and a little larger than the
// modules (6 cm proud of their sides, its roof 10 cm over theirs), that reaches over their ends like a collar, the
// motor and gear on its roof, the dark of its wheels at its foot. Its wheels stand on the track and it is steered
// radially (along the course's way at its middle: half the bend on a steady curve). Each module hangs from it on a
// pivot at the shell's end (ULF_PIVOT from its middle, see placePortals), its end ULF_IN from the portal's middle,
// under the shell: in a bend a module turns about that pivot and its end swings round under the shell, so from
// outside the body line stays closed (the module's side passes under the shell's edge, 1.2 / cos of the turn from
// the middle: 1.245 m at 15.5 degrees, half the 29.4 of Wien's tightest curves plus a margin, within the shell's
// 1.26). The ends' corners rounded a little (hidden) so that two modules' ends pass each other inside it
const ULF_SHELL = { len: 1.3, w: 2.52, H: 3.4, r: 0.32 }, ULF_PIVOT = ULF_SHELL.len / 2, ULF_IN = 0.33, ULF_GAP = 2 * ULF_IN;
const ULF_LEN = { mid: 5.63 - ULF_GAP, end: 3.66 - ULF_IN };
const ULF_END = { len: 0.12, plan: 0.06, drop: 0, rake: 0, zw: 0, pow: 2, face: MT.DARK, mats: {} };
// (drawn as an instance of its own, from its pose in articulate (apart): built in the frame of the module ahead, its
// middle ULF_GAP / 2 behind that one's back)
const ULF_PORTAL = shape("ulfPortal", (G) => {
  const S = ULF_SHELL;
  shifted(G, -ULF_GAP / 2 - S.len / 2, () => {
    body(G, { len: S.len, w: S.w, H: S.H, zb: ULF.zb, r: S.r, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT2, strips: [[0.22, MT.DARK], [S.H - S.r, MT.PAINT2]], endMat: MT.PAINT2, shadow: false });
    box(G, 0.12, S.len - 0.12, -0.6, 0.6, S.H, S.H + 0.32, MT.METAL);
  });
}, { apart: true });

/* the high-floor E2 with its trailer c5 (red, a white band under the windows, grey roof; folding doors on the right) */
const E2 = { w: 2.2, H: 3.35, zb: 0.62, r: 0.28 };
const e2Strips = [[1.25, MT.PAINT], [1.38, MT.PAINT2], [2.55, MT.WIN], [E2.H - E2.r, MT.PAINT]];
const E2_NOSE = { len: 0.75, plan: 0.3, drop: 0.08, rake: 0.25, zw: 1.3,
  mats: {}, cap: { [MT.WIN]: MT.GLASS },
  items: [[-0.75, 0.75, 2.62, 2.84, MT.SIGN, 0.03], [0.55, 0.78, 0.95, 1.15, MT.LAMP, 0.02], [-0.9, 0.9, 0.62, 0.74, MT.DARK, 0.06]] };
const e2Door = (a) => ({ a, w: 1.25, z0: 0.35, z1: 2.6, side: -1, m: MT.DOOR });
const e2Body = (len, o) => (G) => body(G, { len, ...E2, camber: 0.05, roof: MT.METAL, shoulder: MT.PAINT, strips: e2Strips, pitch: 1.2, overDoor: MT.PAINT, doors: o.doors.map(e2Door), front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK });
// (between A and B a joint on a shared bogie: the ends rounded for 38 degrees on a course of 14 m)
const E2_GAP = 0.5, E2_END = jointEnd(E2.w / 2, E2_GAP, 38), E2_JOINT = shape("e2Joint", (G) => joint(G, E2_GAP, 2 * (E2_END.we - 0.02), 0.6, 3.05, MT.BELLOWS));
const E2_A = both("e2a", (G) => { e2Body(9.9, { doors: [1.4, 7.6], front: E2_NOSE, back: E2_END })(G); sideSign(G, 5.2, 6.8, 2.6, 2.86, E2.w / 2); }, (G) => { pantograph(G, 5.2, E2.H, 1.9); bogie(G, 7.6, 1.8, 0.34, E2.zb, 2.0); });
// (the coupled ends of the E2 and the c5 narrowed, as the "Wiener Heck")
const E2_COUPLED = { len: 0.45, plan: 0.14, drop: 0, rake: 0, zw: 0, pow: 2, face: MT.DARK, mats: {} };
// (the shared bogie under the joint: drawn with B, which turns against A by the whole bend, so only its wheels and a
// short frame, which stay under A's rounded end)
const E2_B = both("e2b", e2Body(9.4, { doors: [2.0, 8.2], front: E2_END, back: E2_COUPLED }), (G) => {
  bogie(G, 2.0, 1.8, 0.34, E2.zb, 2.0);
  const a = 9.4 + E2_GAP / 2;
  for (const side of [1, -1]) for (const d of [-0.9, 0.9]) wheel(G, a + d, 0.34, side * 0.6, side * 0.74, 0.34, 10);
  box(G, a - 0.5, a + 0.5, -0.7, 0.7, 0.3, E2.zb, MT.DARK, "b");
});
const C5 = both("c5", e2Body(14.6, { doors: [1.6, 7.3, 13.0], back: TAIL_NOSE(E2.H, 1.3), front: E2_COUPLED }), (G) => { bogie(G, 3.0, 1.8, 0.34, E2.zb, 2.0); bogie(G, 11.6, 1.8, 0.34, E2.zb, 2.0); });

/* the Badner Bahn: TW 500 (Flexity 2, 27.8 m, five sections, three bogies, cabs at both ends, run as two coupled) and
   TW 400 (26.9 m, three sections after the U6's type T, two doors a side); the blue of the Wiener Lokalbahnen */
const BB = { w: 2.5, H: 3.4, zb: 0.24, r: 0.3 };
const bbStrips = [[0.92, MT.PAINT], [1.0, MT.PAINT2], [1.06, MT.PAINT3], [2.62, MT.WIN], [3.1, MT.PAINT3]];
const BB_NOSE = { len: 1.3, plan: 0.16, drop: 0.12, rake: 0.7, zw: 1.0, pow: 2, curve: 1.2,
  mats: { [MT.PAINT3]: MT.MASK, [MT.PAINT2]: MT.PAINT }, cap: { [MT.PAINT3]: MT.MASK, [MT.PAINT2]: MT.PAINT },
  items: [[-1.0, 1.0, 1.08, 2.98, MT.GLASS, 0.012], [-0.85, 0.85, 2.7, 2.92, MT.SIGN, 0.03], [0.65, 1.05, 0.72, 0.84, MT.LAMP, 0.02], [-0.35, 0.35, 0.3, 0.62, MT.PAINT3, 0.12]] };
const bbDoor = (a) => ({ a, w: 1.3, z0: 0.26, z1: 2.55, m: MT.DOORL });
const bbBody = (len, o) => (G) => body(G, { len, ...BB, camber: 0.04, roof: MT.ROOF, shoulder: MT.PAINT2, strips: bbStrips, pitch: 1.55, overDoor: MT.PAINT3, doors: o.doors.map(bbDoor), front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK });
// (the joints as the Flexity's: 0.5 m, the ends rounded for 38 degrees, a TW 400's long sections on a course of 14 m)
const BB_GAP = 0.5, BB_END = jointEnd(BB.w / 2, BB_GAP, 38);
const BB5_1 = both("bb5a", (G) => { bbBody(5.8, { doors: [4.4], front: BB_NOSE, back: BB_END })(G); box(G, 0.6, 3.2, -0.85, 0.85, BB.H, BB.H + 0.3, MT.METAL); if (!LOD) bogie(G, 2.6, 1.8, 0.3, 0.5, 2.1); });
const BB5_2 = both("bb5b", (G) => { bbBody(4.85, { doors: [2.425], back: BB_END, front: BB_END })(G); tank(G, 1.45, 3.4, 0, BB.H + 0.05, 0.42, MT.METAL); });
const BB5_3 = both("bb5c", (G) => { bbBody(4.2, { doors: [], back: BB_END, front: BB_END })(G); box(G, 0.5, 3.7, -0.85, 0.85, BB.H, BB.H + 0.32, MT.METAL); if (!LOD) bogie(G, 2.1, 1.8, 0.3, 0.5, 2.1); }, (G) => pantograph(G, 1.9, BB.H + 0.32, 1.9));
const BB4_E = both("bb4a", (G) => { bbBody(9.6, { doors: [5.6], front: BB_NOSE, back: BB_END })(G); box(G, 1.2, 4.4, -0.85, 0.85, BB.H, BB.H + 0.3, MT.METAL); }, (G) => bogie(G, 7.7, 1.8, 0.33, BB.zb, 2.1));
const BB4_M = both("bb4b", (G) => { bbBody(6.7, { doors: [], back: BB_END, front: BB_END })(G); }, (G) => { pantograph(G, 3.4, BB.H, 1.9); });
const BB_JOINT = shape("bbJoint", (G) => joint(G, BB_GAP, 2 * (BB_END.we - 0.02), 0.3, 3.15));

/* the buses (Mercedes-Benz Citaro, Wiener Linien red with black glazing and a light grey roof): the 12 m bus with three
   doors, the 18 m articulated one with four, the eCitaro with its batteries on the roof, and the 8 m Rampini on the
   inner city's 2A and 3A with its hydrogen tanks */
const BUS = { w: 2.55, H: 3.05, zb: 0.3, r: 0.22 };
const busFront = (w = BUS.w) => ({ len: 0.45, plan: 0.12, drop: 0.08, rake: 0.2, zw: 1.0, pow: 2,
  mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.WIN]: MT.GLASS, [MT.MASK]: MT.GLASS, [MT.ROOF]: MT.PAINT },
  items: [[-w * 0.37, w * 0.37, 2.62, 2.86, MT.SIGN, 0.03], [w * 0.24, w * 0.44, 0.52, 0.68, MT.LAMP, 0.02], [-w * 0.48, w * 0.48, 0.28, 0.46, MT.PLASTIC, 0.06]] });
const busBack = (w = BUS.w) => ({ len: 0.3, plan: 0.08, drop: 0.04, rake: 0.05, zw: 1.0,
  mats: { [MT.WIN]: MT.MASK }, cap: { [MT.WIN]: MT.GLASS, [MT.MASK]: MT.MASK },
  items: [[w * 0.37, w * 0.46, 0.55, 1.55, MT.TAIL, 0.02], [-w * 0.33, w * 0.33, 0.55, 1.5, MT.GRILLE, 0.02], [-w * 0.48, w * 0.48, 0.28, 0.45, MT.PLASTIC, 0.05]] });
// (o.paint: painted in its first colour up to the windows and in its third above them, as most cities' buses are,
// instead of Wien's black glazing all round over a red skirt; o.strips, o.door (its top and side), o.nose and
// o.mirrorZ: a double-decker's own, see DD)
function busBody(G, len, o) {
  const w = o.w ?? BUS.w, H = o.H ?? BUS.H, hw = w / 2, door = o.door ?? { z1: 2.55, side: -1 };
  body(G, {
    len, w, H, zb: BUS.zb, r: o.r ?? BUS.r, camber: 0.04, arc: 3, pitch: 1.55, shoulder: MT.ROOF, roof: MT.ROOF,
    strips: o.strips ?? (o.paint ? [[1.05, MT.PAINT], [2.5, MT.WIN], [H - BUS.r, MT.PAINT3]] : [[0.95, MT.PAINT], [1.05, MT.MASK], [2.5, MT.WIN], [H - BUS.r, MT.MASK]]),
    overDoor: o.paint || o.strips ? MT.PAINT3 : MT.MASK,
    doors: o.doors.map((a) => ({ a, w: 1.25, z0: 0.32, z1: door.z1, side: door.side, m: MT.DOORL, depth: 0.06 })),
    front: o.front ? (o.nose ?? busFront)(w) : o.jfront ? BUSG_END : null, back: o.back ? busBack(w) : o.jback ? BUSG_END : null, endMat: MT.DARK,
  });
  // the display on the sides behind the front door (o.sign: from, to along the part, bottom and top)
  if (o.sign) sideSign(G, ...o.sign, hw);
  // the mirrors on their arms, reaching forward over the front corners (detail)
  const mz = o.mirrorZ ?? H;
  if (o.front && o.mirrors !== false && !LOD) for (const side of [1, -1]) {
    bar(G, [len - 0.3, side * (hw - 0.08), mz - 0.22], [len + 0.34, side * (hw + 0.04), mz - 0.5], 0.05, MT.DARK);
    box(G, len + 0.28, len + 0.38, side * (hw - 0.06), side * (hw + 0.14), mz - 0.95, mz - 0.5, MT.DARK, "");
  }
  // the wheels in their arches
  for (const a of LOD ? [] : o.wheels) for (const side of [1, -1]) {
    const s = side * (hw + 0.02), n = [0, side, 0];
    quad(G, [[a - 0.72, s, 0.3], [a + 0.72, s, 0.3], [a + 0.72, s, 1.04], [a - 0.72, s, 1.04]], MT.ARCH, [[-1, -0.55], [1, -0.55], [1, 1], [-1, 1]], null, [n, n, n, n]);
    wheel(G, a, 0.5, side * (hw - 0.3), side * (hw - 0.03), 0.5, 12);
  }
}
// (a bus is drawn from its back: a doors and wheels are given from the front and turned round here)
const fromFront = (len, xs) => xs.map((x) => len - x);
const BUS12 = shape("bus12", (G) => {
  busBody(G, 12.1, { front: true, back: true, sign: [8.5, 10.15, 2.55, 2.79], doors: fromFront(12.1, [1.15, 6.0, 10.85]), wheels: fromFront(12.1, [2.75, 8.65]) });
  box(G, 4.6, 7.9, -0.85, 0.85, BUS.H, BUS.H + 0.22, MT.METAL);
});
const EBUS = shape("ebus12", (G) => {
  busBody(G, 12.1, { front: true, back: true, H: 3.05, sign: [8.5, 10.15, 2.55, 2.79], doors: fromFront(12.1, [1.15, 6.0, 10.85]), wheels: fromFront(12.1, [2.75, 8.65]) });
  // the battery packs along the roof, the air unit, the rails for the charging pantograph at the front
  box(G, 1.0, 6.2, -1.0, 1.0, BUS.H, BUS.H + 0.3, MT.ROOF);
  box(G, 6.6, 8.6, -0.85, 0.85, BUS.H, BUS.H + 0.26, MT.METAL);
  for (const s of [0.45, -0.45]) box(G, 9.2, 11.0, s - 0.05, s + 0.05, BUS.H + 0.05, BUS.H + 0.2, MT.METAL);
});
// the articulated bus: 18 m, its sections joined by a turntable under a bellows 0.8 m long; their ends there rounded
// for the joint's 50 degrees (its stop, see articulate), the bellows inside them
const BUSG_GAP = 0.8, BUSG_L = [10.6, 6.72], BUSG_END = jointEnd(BUS.w / 2, BUSG_GAP, 50, 0.5);
const BUSG_F = shape("busG1", (G) => {
  busBody(G, BUSG_L[0], { front: true, back: false, jback: true, sign: [7.0, 8.65, 2.55, 2.79], doors: fromFront(BUSG_L[0], [1.15, 6.0]), wheels: fromFront(BUSG_L[0], [2.75, 8.7]) });
  box(G, 3.8, 7.0, -0.85, 0.85, BUS.H, BUS.H + 0.22, MT.METAL);
});
const BUSG_R = shape("busG2", (G) => {
  busBody(G, BUSG_L[1], { front: false, back: true, jfront: true, doors: fromFront(BUSG_L[1], [1.25, 5.8]), wheels: fromFront(BUSG_L[1], [3.55]) });
});
const BUS_JOINT = shape("busJoint", (G) => joint(G, BUSG_GAP, 2 * (BUSG_END.we - 0.02), 0.45, 2.9));
// the same two, painted (o.paint): the capitals' buses (see LIVERY)
const BUS12P = shape("bus12p", (G) => {
  busBody(G, 12.1, { paint: true, front: true, back: true, sign: [8.5, 10.15, 2.55, 2.79], doors: fromFront(12.1, [1.15, 6.0, 10.85]), wheels: fromFront(12.1, [2.75, 8.65]) });
  box(G, 4.6, 7.9, -0.85, 0.85, BUS.H, BUS.H + 0.22, MT.METAL);
});
const BUSGP_F = shape("busG1p", (G) => {
  busBody(G, BUSG_L[0], { paint: true, front: true, back: false, jback: true, sign: [7.0, 8.65, 2.55, 2.79], doors: fromFront(BUSG_L[0], [1.15, 6.0]), wheels: fromFront(BUSG_L[0], [2.75, 8.7]) });
  box(G, 3.8, 7.0, -0.85, 0.85, BUS.H, BUS.H + 0.22, MT.METAL);
});
const BUSGP_R = shape("busG2p", (G) => {
  busBody(G, BUSG_L[1], { paint: true, front: false, back: true, jfront: true, doors: fromFront(BUSG_L[1], [1.25, 5.8]), wheels: fromFront(BUSG_L[1], [3.55]) });
});
/* London's double-decker (after the Enviro400 and the New Routemaster: 10.6 m, 4.3 m high, painted all over, two
   bands of windows, the destination display between the decks above the tall windscreen; two doors on the left, the
   kerb's side in left-hand traffic). One box as tall with two window bands, as many faces as a single-decker */
const DDK = { H: 4.3, r: 0.3 };
const ddFront = (w) => ({ len: 0.45, plan: 0.1, drop: 0.03, rake: 0.16, zw: 1.0, pow: 2,
  mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.WIN]: MT.GLASS, [MT.ROOF]: MT.PAINT3 },
  items: [[-w * 0.4, w * 0.4, 2.2, 2.5, MT.SIGN, 0.03], [w * 0.24, w * 0.44, 0.52, 0.68, MT.LAMP, 0.02], [-w * 0.48, w * 0.48, 0.28, 0.46, MT.PLASTIC, 0.06]] });
const DD = shape("dd", (G) => {
  busBody(G, 10.6, { H: DDK.H, r: DDK.r, front: true, back: true, nose: ddFront, mirrorZ: 3.0, sign: [7.0, 8.65, 2.17, 2.53], door: { z1: 2.05, side: 1 },
    strips: [[1.0, MT.PAINT], [2.1, MT.WIN], [2.6, MT.PAINT], [3.75, MT.WIN], [DDK.H - DDK.r, MT.PAINT3]],
    doors: fromFront(10.6, [1.2, 5.6]), wheels: fromFront(10.6, [2.4, 8.2]) });
  box(G, 0.4, 2.2, -0.9, 0.9, DDK.H, DDK.H + 0.12, MT.METAL);
});
const MIDI = shape("midi8", (G) => {
  busBody(G, 7.95, { w: 2.2, H: 3.0, front: true, back: true, sign: [5.0, 6.35, 2.53, 2.75], doors: fromFront(7.95, [1.05, 4.3]), wheels: fromFront(7.95, [1.95, 6.0]) });
  // the three hydrogen tanks
  for (const s of [-0.62, 0, 0.62]) if (LOD) box(G, 2.6, 6.4, s - 0.22, s + 0.22, 3.0, 3.46, MT.METAL); else tank(G, 2.6, 6.4, s, 3.0 + 0.24, 0.24, MT.METAL);
  box(G, 2.4, 6.6, -0.95, 0.95, 3.0, 3.06, MT.ROOF);
});

// per type: its parts from the front ([shape, length, the gap behind it, where its axles are (a share of its length
// in from its ends), its axles' middle moved forward (shift), turned round (rev), showing the display (sign), a cab
// coupled to the next unit (inner: its lamps off), the joint in the gap behind it, a section pulled at that joint on
// one axle this far from its front (trail; its joint's stop in degrees), what carries it (run and sup, see articulate)]),
// width and height, its colours (c1 body, c2 second colour and roof, c3 third: doors, bands)
const part = (mesh, len, o = {}) => ({ mesh, len, gap: o.gap ?? 0, axle: o.axle ?? 0.17, shift: o.shift ?? 0, rev: !!o.rev, sign: !!o.sign && !o.inner, inner: !!o.inner,
  joint: o.joint ?? null, trail: o.trail ?? null, detail: SHAPES.has(mesh + ".d") ? mesh + ".d" : null,
  run: o.run ?? (o.trail != null ? "trail" : "two"), sup: o.sup ?? null, stop: o.stop ?? null });
const ubTrain = (end, mid, endLen, midLen) => [part(end, endLen, { sign: true, gap: 0.5 }), ...[0, 1, 2, 3].map(() => part(mid, midLen, { gap: 0.5, joint: UB_JOINT })), part(end, endLen, { rev: true, sign: true, joint: UB_JOINT })];
const t1Unit = (first, last) => [part(T1_END, 9.55, { sign: true, inner: !first, gap: 0.3, axle: 0.2, sup: [7.64, "J-"] }), part(T1_MID, 7.0, { gap: 0.3, joint: T1_JOINT, sup: ["J+", "J-"] }),
  part(T1_END, 9.55, { rev: true, sign: true, inner: !last, gap: last ? 0 : 0.95, joint: T1_JOINT, axle: 0.2, sup: ["J+", 1.91] })];
const ulf = (n) => [part(ULF_1, ULF_LEN.end, { sign: true, gap: ULF_GAP, run: "end", sup: ["J-"] }), ...Array.from({ length: n - 2 }, () => part(ULF_M, ULF_LEN.mid, { gap: ULF_GAP, joint: ULF_PORTAL, sup: ["J+", "J-"] })),
  part(ULF_E, ULF_LEN.end, { joint: ULF_PORTAL, run: "end", sup: ["J+"] })];
const bb5 = (last) => [part(BB5_1, 5.8, { sign: true, inner: last, gap: BB_GAP, run: "one", sup: [2.6] }), part(BB5_2, 4.85, { gap: BB_GAP, joint: BB_JOINT, run: "hung" }), part(BB5_3, 4.2, { gap: BB_GAP, joint: BB_JOINT, run: "one", sup: [2.1] }),
  part(BB5_2, 4.85, { gap: BB_GAP, joint: BB_JOINT, run: "hung" }), part(BB5_1, 5.8, { rev: true, sign: true, inner: !last, gap: last ? 0 : 0.9, joint: BB_JOINT, run: "one", sup: [3.2] })];
const bb4 = (last) => [part(BB4_E, 9.6, { sign: true, inner: last, gap: BB_GAP, axle: 0.2, sup: [7.7, "J-"] }), part(BB4_M, 6.7, { gap: BB_GAP, joint: BB_JOINT, sup: ["J+", "J-"] }),
  part(BB4_E, 9.6, { rev: true, sign: true, inner: !last, gap: last ? 0 : 1.0, joint: BB_JOINT, axle: 0.2, sup: ["J+", 1.9] })];
// (the Flexity: bogies under modules 1, 3 and 5, turning with them; 2 and 4 hung between them)
const flexParts = (m1, m2, m3, m5, J) => [part(m1, 7.3, { sign: true, gap: TR_GAP, run: "one", sup: [3.2] }), part(m2, 6.3, { gap: TR_GAP, joint: J, run: "hung" }),
  part(m3, 4.7, { gap: TR_GAP, joint: J, run: "one", sup: [2.35] }), part(m2, 6.3, { gap: TR_GAP, joint: J, run: "hung" }), part(m5, 7.3, { joint: J, run: "one", sup: [4.1] })];
const red = { c1: COL.red, c2: COL.white, c3: COL.graphite };
const TYPES = {
  X: { kind: "metro", label: "U-Bahn type X", w: UB.w, h: UB.H + 0.3, parts: ubTrain(X_END, X_MID, 18.7, 17.85), c1: COL.silver, c2: COL.roof, c3: COL.silver },
  V: { kind: "metro", label: "U-Bahn type V", w: UB.w, h: UB.H + 0.3, parts: ubTrain(V_END, V_MID, 18.7, 17.85), c1: COL.silver, c2: COL.roof, c3: COL.silver },
  U11: { kind: "metro", label: "U-Bahn type U11 (Silberpfeil)", w: 2.8, h: UB.H + 0.3,
    parts: [0, 1, 2].flatMap((i) => [part(U_END, 18.15, { sign: true, inner: i > 0, gap: 0.5 }), part(U_END, 18.15, { rev: true, sign: true, inner: i < 2, gap: 0.5, joint: UB_JOINT })]).map((p, i, a) => (i === a.length - 1 ? { ...p, gap: 0 } : p)),
    c1: COL.silver, c2: COL.roof, c3: COL.silver },
  T1: { kind: "metro", label: "U6 type T1", w: T1.w, h: T1.H + 2, parts: [0, 1, 2, 3].flatMap((i) => t1Unit(i === 0, i === 3)), c1: COL.t1grey, c2: COL.roof, c3: COL.red },
  FLEX: { kind: "tram", label: "Flexity (type D)", w: TR.w, h: TR.H + 2.3, ...red,
    parts: flexParts(FLX_1, FLX_2, FLX_3, FLX_5, TR_JOINT) },
  FLEXP: { kind: "tram", label: "Low-floor tram", w: TR.w, h: TR.H + 2.3, ...red,
    parts: flexParts(FLXP_1, FLXP_2, FLXP_3, FLXP_5, TRP_JOINT) },
  ULFA: { kind: "tram", label: "ULF A", w: ULF.w, h: ULF.H + 2.4, parts: ulf(5), pivot: ULF_PIVOT, c1: COL.red, c2: COL.ulfGrey, c3: COL.graphite },
  ULFB: { kind: "tram", label: "ULF B", w: ULF.w, h: ULF.H + 2.4, parts: ulf(7), pivot: ULF_PIVOT, c1: COL.red, c2: COL.ulfGrey, c3: COL.graphite },
  E2C5: { kind: "tram", label: "E2 with c5", w: E2.w, h: E2.H + 2.2, c1: COL.red, c2: COL.white, c3: COL.red,
    parts: [part(E2_A, 9.9, { sign: true, gap: E2_GAP, sup: [7.6, "J-"] }), part(E2_B, 9.4, { gap: 0.9, joint: E2_JOINT, sup: ["J+", 2.0] }), part(C5, 14.6, { axle: 0.2, sup: [11.6, 3.0] })] },
  TW500: { kind: "tram", label: "Badner Bahn TW 500", w: BB.w, h: BB.H + 2.3, parts: [...bb5(false), ...bb5(true)], c1: COL.wlbBlue, c2: COL.white, c3: COL.wlbDark },
  TW400: { kind: "tram", label: "Badner Bahn TW 400", w: BB.w, h: BB.H + 2.3, parts: [...bb4(false), ...bb4(true)], c1: COL.wlbBlue, c2: COL.cream, c3: COL.wlbDark },
  BUS12: { kind: "bus", label: "Citaro 12 m", w: BUS.w, h: BUS.H + 0.3, parts: [part(BUS12, 12.1, { sign: true, axle: 0.256, shift: 0.35 })], c1: COL.red, c2: COL.busRoof, c3: COL.graphite },
  EBUS: { kind: "bus", label: "eCitaro", w: BUS.w, h: BUS.H + 0.3, parts: [part(EBUS, 12.1, { sign: true, axle: 0.256, shift: 0.35 })], c1: COL.red, c2: COL.busRoof, c3: COL.graphite },
  BUSG: { kind: "bus", label: "Citaro G", w: BUS.w, h: BUS.H + 0.3, c1: COL.red, c2: COL.busRoof, c3: COL.graphite,
    parts: [part(BUSG_F, BUSG_L[0], { sign: true, gap: BUSG_GAP, axle: 0.22, shift: -0.38, sup: [BUSG_L[0] - 2.75, BUSG_L[0] - 8.7] }), part(BUSG_R, BUSG_L[1], { joint: BUS_JOINT, trail: 3.55, stop: 50 })] },
  BUS12P: { kind: "bus", label: "12 m bus", w: BUS.w, h: BUS.H + 0.3, parts: [part(BUS12P, 12.1, { sign: true, axle: 0.256, shift: 0.35 })], c1: COL.red, c2: COL.busRoof, c3: COL.red },
  BUSGP: { kind: "bus", label: "Articulated bus", w: BUS.w, h: BUS.H + 0.3, c1: COL.red, c2: COL.busRoof, c3: COL.red,
    parts: [part(BUSGP_F, BUSG_L[0], { sign: true, gap: BUSG_GAP, axle: 0.22, shift: -0.38, sup: [BUSG_L[0] - 2.75, BUSG_L[0] - 8.7] }), part(BUSGP_R, BUSG_L[1], { joint: BUS_JOINT, trail: 3.55, stop: 50 })] },
  DD: { kind: "bus", label: "Double-decker", w: BUS.w, h: DDK.H + 0.4, parts: [part(DD, 10.6, { sign: true, axle: 0.2264 })], c1: COL.red, c2: COL.red, c3: COL.red },
  MIDI: { kind: "bus", label: "Rampini Hydron", w: 2.2, h: 3.6, parts: [part(MIDI, 7.95, { sign: true, axle: 0.245, shift: 0.0 })], c1: COL.red, c2: COL.busRoof, c3: COL.graphite },
};
// the trains, built with the same tools (site/trains.mjs): their shapes and types marked, built only for the trains'
// own set (see geometry)
{
  const trainShape = (n, b, o = {}) => shape(n, b, { ...o, train: true }), trainBoth = (n, sh, d, o = {}) => both(n, sh, d, { ...o, train: true });
  const own = TRAINS.define({ MT, rgb, shape: trainShape, both: trainBoth, part, body, box, bar, wheel, bogie, sideSign, pantograph, tank, joint, shifted, quad, lod: () => LOD });
  for (const t of Object.values(own)) t.train = true;
  Object.assign(TYPES, own);
}
for (const [name, T] of Object.entries(TYPES)) {
  // (written above with the part behind each joint; drawn with the part in front of it, in the gap behind that one)
  const js = T.parts.map((p) => p.joint);
  T.parts = T.parts.map((p, k) => ({ ...p, joint: js[k + 1] ?? null }));
  T.name = name; T.trails = T.parts.some((p) => p.trail != null);
  T.total = T.parts.reduce((s, p, i) => s + p.len + (i < T.parts.length - 1 ? p.gap : 0), 0);
  // what carries each part (see articulate): its supports in metres from its back, the joint's middle ahead ("J+")
  // or behind it ("J-") as numbers; the joint behind it: a portal's bellows (flags for CAR_VS)
  T.parts.forEach((p, k) => {
    const gp = k ? T.parts[k - 1].gap : 0;
    p.gp = gp;
    p.sup = (p.sup ?? [p.len * (1 - p.axle) + p.shift, p.len * p.axle + p.shift]).map((a) => (a === "J+" ? p.len + gp / 2 : a === "J-" ? -p.gap / 2 : a));
    const J = p.joint && SHAPES.get(p.joint);
    p.jflags = J?.half ? 4 * Math.round(J.half * 100) : 0;
  });
}
/* ---------- how an articulated vehicle stands on its course (docs/vehicles.md, "Articulation") ----------
   Every part is a rigid body. Its place and way come from what carries it, as on the real vehicle:
   - "two": two supports of its own on the course (bogies, axles, or the shared bogie or portal under a joint, which
     then carries both parts on one point of the course): the part lies along the chord between them;
   - "one": one bogie, fixed to the body (the Flexity's modules 1, 3 and 5): the part along the course's way there;
   - "hung": no wheels (the Flexity's modules 2 and 4): hung between the joints of its neighbours;
   - "end": the ULF's end modules, carried only by the portal at their joint: the portal stands radial (its wheel
     pair steered along the course), the end module turned from it as far as its neighbour on the other side is (the
     ULF as a whole is placed by placePortals: its modules hung on pivots at the ends of its portals' shells);
   - "trail": the articulated bus's rear section, one axle pulled at the turntable (see below).
   Supports are found on the course by chord length (the straight distance between two points of a rigid body), from
   the front: the first part's front support at its place along the course, every part after it from the joint
   (or coupler) in front of it. So neighbours always meet in their joint's middle, in any bend, and nothing slides
   along the course as it would by distances along it. at(s, out): the course's point s metres along, in metres;
   out: per part X, Y (its back), ux, uy (its way), mid (metres along at its middle, as placed straight), bend (to the
   part behind it, radians, see CAR_VS), flags (a portal joint's, see CAR_VS). Nothing made new in a call */
const ART_A = [0, 0], ART_B = [0, 0], ART_T = [0, 0], ART_R = [], R_DEG = Math.PI / 180;
// the point of the course behind (qx, qy) at a straight distance D from it, starting from s: its metres along (into out)
function chordBack(at, s, qx, qy, D, out) {
  for (let i = 0; i < 6; i++) { at(s, out); s += Math.max(-3, Math.min(3, Math.hypot(out[0] - qx, out[1] - qy) - D)); }
  at(s, out);
  return s;
}
// the course's way at s (over a bogie's wheelbase), into out
function wayAt(at, s, out) {
  at(s + 0.9, ART_T); const x = ART_T[0], y = ART_T[1];
  at(s - 0.9, ART_T); const dx = x - ART_T[0], dy = y - ART_T[1], l = Math.hypot(dx, dy) || 1;
  out[0] = dx / l; out[1] = dy / l;
  return out;
}
// a part carried by its own supports, its first support s metres along; returns that support's s
function anchor(at, part, o, s) {
  if (part.run === "one") {
    const b = part.sup[0];
    at(s, ART_A); wayAt(at, s, ART_B);
    o.ux = ART_B[0]; o.uy = ART_B[1]; o.X = ART_A[0] - o.ux * b; o.Y = ART_A[1] - o.uy * b; o.s2 = s;
    return s;
  }
  const a1 = part.sup[0], a2 = part.sup[1];
  at(s, ART_A);
  const s2 = chordBack(at, s - (a1 - a2), ART_A[0], ART_A[1], a1 - a2, ART_B);
  const dx = ART_A[0] - ART_B[0], dy = ART_A[1] - ART_B[1], l = Math.hypot(dx, dy) || 1;
  o.ux = dx / l; o.uy = dy / l; o.X = ART_B[0] - o.ux * a2; o.Y = ART_B[1] - o.uy * a2; o.s2 = s2;
  return s;
}
// the first support's s of a part coupled at (jx, jy) in front of it (js: about where that is along). A support
// within a metre of the joint (a train's cars on shared bogies, drawn with their bogies at their ends): the joint may
// lie off the course by more than that (the car in front's end swung out in a bend), so from the course's point
// nearest the joint
function fromJoint(at, part, jx, jy, js) {
  const d = part.len + part.gp / 2 - part.sup[0];
  if (d < 1e-6) return js;
  if (d > 1) return chordBack(at, js - d, jx, jy, d, ART_A);
  let s = js;
  for (let i = 0; i < 4; i++) { at(s, ART_A); wayAt(at, s, ART_B); s += (jx - ART_A[0]) * ART_B[0] + (jy - ART_A[1]) * ART_B[1]; }
  at(s, ART_A);
  const off = Math.hypot(jx - ART_A[0], jy - ART_A[1]);
  return s - Math.sqrt(Math.max(0, d * d - off * off));
}
function placeAll(V, at, along, out, start) {
  if (V.pivot) return placePortals(V, at, along, out);
  const P = V.parts, n = P.length;
  let front = along + V.total / 2, jx = 0, jy = 0, js = 0, joined = false, deferred = -1;
  for (let k = 0; k < n; k++) {
    const part = P[k], l = part.len, o = out[k] ||= { X: 0, Y: 0, ux: 1, uy: 0, mid: 0, bend: 0, flags: 0, s2: 0 };
    o.mid = front - l / 2; o.bend = 0; o.flags = part.jflags;
    const run = part.run;
    if (o.done) o.done = false;
    else if (run === "trail" && k) {
      // the articulated bus's rear section: its axle rolls towards the turntable (in the bellows' middle, fixed to the
      // front section), as a trailer's does; where it is depends on the way it came (see articulate)
      const prev = out[k - 1], h = P[k - 1].gap / 2, reach = h + part.trail, R = ART_R[k] ||= [0, 0];
      if (start) { R[0] = jx - prev.ux * reach; R[1] = jy - prev.uy * reach; }
      const d = Math.hypot(jx - R[0], jy - R[1]) || 1;
      let ux = (jx - R[0]) / d, uy = (jy - R[1]) / d;
      // (no further than the joint's stop: where the course turns tighter than the bus can follow, its rear axle is
      // pushed sideways instead)
      const bend = Math.atan2(prev.ux * uy - prev.uy * ux, prev.ux * ux + prev.uy * uy), stop = (part.stop ?? 180) * R_DEG;
      if (Math.abs(bend) > stop) { const a = Math.sign(bend) * stop, c = Math.cos(a), sn = Math.sin(a); ux = prev.ux * c - prev.uy * sn; uy = prev.ux * sn + prev.uy * c; }
      R[0] = jx - ux * reach; R[1] = jy - uy * reach;
      o.ux = ux; o.uy = uy; o.X = jx - ux * (h + l); o.Y = jy - uy * (h + l); o.s2 = js - reach;
    } else if (run === "end") {
      if (part.sup[0] > l && joined) {
        // the rear end module: the portal ahead of it radial, so it turns from the portal as the module in front does
        wayAt(at, js, ART_B);
        const pv = out[k - 1], t = 2 * (ART_B[0] * pv.ux + ART_B[1] * pv.uy);
        o.ux = t * ART_B[0] - pv.ux; o.uy = t * ART_B[1] - pv.uy;
        o.X = jx - o.ux * (l + part.gp / 2); o.Y = jy - o.uy * (l + part.gp / 2); o.s2 = js;
      } else {
        // the front end module: its portal on the course, its way once the module behind is placed
        const sp = front - l - part.gap / 2;
        at(sp, ART_A);
        o.ux = 1; o.uy = 0; o.X = ART_A[0]; o.Y = ART_A[1]; o.s2 = sp;
        deferred = k;
      }
    } else if (run === "hung") {
      // hung between the joint in front and the next part's: that part placed first, its first support moved along
      // until its front joint is as far from this one's as the hung part holds them apart
      const nx = P[k + 1], no = out[k + 1] ||= { X: 0, Y: 0, ux: 1, uy: 0, mid: 0, bend: 0, flags: 0, s2: 0 };
      const D = part.gp / 2 + l + part.gap / 2, reach = nx.len + part.gap / 2;
      let s = js - D - (reach - nx.sup[0]);
      for (let i = 0; i < 6; i++) {
        anchor(at, nx, no, s);
        const fx = no.X + no.ux * reach, fy = no.Y + no.uy * reach;
        s += Math.max(-3, Math.min(3, Math.hypot(fx - jx, fy - jy) - D));
      }
      anchor(at, nx, no, s);
      no.done = true;
      const fx = no.X + no.ux * reach, fy = no.Y + no.uy * reach, dx = jx - fx, dy = jy - fy, dl = Math.hypot(dx, dy) || 1;
      o.ux = dx / dl; o.uy = dy / dl; o.X = fx + o.ux * part.gap / 2; o.Y = fy + o.uy * part.gap / 2; o.s2 = s + reach;
    } else {
      anchor(at, part, o, joined ? fromJoint(at, part, jx, jy, js) : front - l + part.sup[0]);
    }
    if (deferred >= 0 && k === deferred + 1) {
      // (the front end module, as the mirror of this one about its portal's way)
      const f = out[deferred], fl = P[deferred];
      wayAt(at, f.s2, ART_B);
      const t = 2 * (ART_B[0] * o.ux + ART_B[1] * o.uy), ux = t * ART_B[0] - o.ux, uy = t * ART_B[1] - o.uy;
      const px = f.X, py = f.Y;
      f.ux = ux; f.uy = uy; f.X = px + ux * fl.gap / 2; f.Y = py + uy * fl.gap / 2;
      deferred = -1;
    }
    if (deferred !== k) {
      // the joint (or coupler) behind it: its middle, and about where that is along the course
      jx = o.X - o.ux * part.gap / 2; jy = o.Y - o.uy * part.gap / 2;
      const last = run === "one" ? part.sup[0] : part.sup[part.sup.length - 1];
      js = o.s2 - (last + part.gap / 2);
      if (last + part.gap / 2 < 1e-6) js = o.s2;
    } else { jx = o.X; jy = o.Y; js = o.s2; }
    joined = true;
    front -= l + part.gap;
  }
  for (let k = 0; k < n - 1; k++) {
    const a = out[k], b = out[k + 1];
    a.bend = Math.atan2(a.ux * b.uy - a.uy * b.ux, a.ux * b.ux + a.uy * b.uy);
  }
  return out;
}
// The ULF: its portals on the track, each along the course's way at its middle (radial), every module hung on the
// pivots V.pivot from the middles of the portals at its ends; the first portal where the nose ahead puts it, each
// next one found on the course so that the module between reaches from the one pivot to the other (by chord length,
// as anchor); the end modules carried by their portal only, turned from it as far as their neighbour is. Per part as
// placeAll, and the portal behind it: pX, pY (its middle), pux, puy (its way)
const PP_A = [0, 0], PP_B = [0, 0];
function placePortals(V, at, along, out) {
  const P = V.parts, n = P.length, pv = V.pivot;
  let s = along + V.total / 2 - P[0].len - P[0].gap / 2, front = along + V.total / 2;
  at(s, PP_A); wayAt(at, s, PP_B);
  let cx = PP_A[0], cy = PP_A[1], wx = PP_B[0], wy = PP_B[1];
  for (let k = 0; k < n; k++) {
    const part = P[k], l = part.len, o = out[k] ||= { X: 0, Y: 0, ux: 1, uy: 0, mid: 0, bend: 0, flags: 0, s2: 0 };
    o.mid = front - l / 2; o.bend = 0; o.flags = 0;
    front -= l + part.gap;
    if (k === 0) { o.pX = cx; o.pY = cy; o.pux = wx; o.puy = wy; o.s2 = s; continue; }
    // its front pivot, on the portal ahead
    const fx = cx - pv * wx, fy = cy - pv * wy;
    if (k === n - 1) {
      // (the rear end module: as the mirror of the one ahead about its portal's way)
      const pr = out[k - 1], t = 2 * (wx * pr.ux + wy * pr.uy);
      o.ux = t * wx - pr.ux; o.uy = t * wy - pr.uy;
      const r = l + part.gp / 2 - pv;
      o.X = fx - o.ux * r; o.Y = fy - o.uy * r; o.s2 = s;
      continue;
    }
    const Lp = l + part.gp / 2 + part.gap / 2 - 2 * pv;
    let s2 = s - (l + part.gp / 2 + part.gap / 2);
    for (let i = 0; i < 8; i++) {
      at(s2, PP_A); wayAt(at, s2, PP_B);
      s2 += Math.max(-3, Math.min(3, Math.hypot(fx - PP_A[0] - pv * PP_B[0], fy - PP_A[1] - pv * PP_B[1]) - Lp));
    }
    at(s2, PP_A); wayAt(at, s2, PP_B);
    const bx = PP_A[0] + pv * PP_B[0], by = PP_A[1] + pv * PP_B[1], dl = Math.hypot(fx - bx, fy - by) || 1;
    o.ux = (fx - bx) / dl; o.uy = (fy - by) / dl;
    o.X = bx - o.ux * (pv - part.gap / 2); o.Y = by - o.uy * (pv - part.gap / 2); o.s2 = s2;
    cx = PP_A[0]; cy = PP_A[1]; wx = PP_B[0]; wy = PP_B[1]; s = s2;
    o.pX = cx; o.pY = cy; o.pux = wx; o.puy = wy;
  }
  // (the front end module: the mirror of the one behind about the first portal's way, hung on its pivot)
  const f = out[0], m1 = out[1], t = 2 * (f.pux * m1.ux + f.puy * m1.uy);
  f.ux = t * f.pux - m1.ux; f.uy = t * f.puy - m1.uy;
  f.X = f.pX + pv * f.pux - f.ux * (pv - P[0].gap / 2); f.Y = f.pY + pv * f.puy - f.uy * (pv - P[0].gap / 2);
  for (let k = 0; k < n - 1; k++) {
    const a = out[k], b = out[k + 1];
    a.bend = Math.atan2(a.ux * b.uy - a.uy * b.ux, a.ux * b.ux + a.uy * b.uy);
  }
  return out;
}
// The articulated bus's rear section depends on the way it came: worked out afresh on every call from 24 m back, in
// steps of half a metre, starting straight behind the front section (the start is forgotten after a few metres:
// nothing kept from frame to frame, a bus new in view or set to another place stands right at once)
const TRAIL_BACK = 24, TRAIL_STEP = 0.5;
// A train (site/trains.mjs): each car on two axles of its own, part.axle of its length in from its ends, placed by
// distance along its track as before December 2026: its curves are wide, and its cars on shared bogies are drawn with
// their bogies at their ends, where a chain from the joints would swing them out of line; its gangways bend as any
// joint (the bend between neighbours)
function placeTrain(V, at, along, out) {
  let front = along + V.total / 2;
  for (let k = 0; k < V.parts.length; k++) {
    const part = V.parts[k], l = part.len, mid = front - l / 2, axle = l * (0.5 - part.axle), o = out[k] ||= { X: 0, Y: 0, ux: 1, uy: 0, mid: 0, bend: 0, flags: 0, s2: 0 };
    at(mid + axle + part.shift, ART_A); at(mid - axle + part.shift, ART_B);
    const dx = ART_A[0] - ART_B[0], dy = ART_A[1] - ART_B[1], c = Math.hypot(dx, dy) || 1;
    o.ux = dx / c; o.uy = dy / c; o.mid = mid; o.flags = part.jflags; o.s2 = mid - axle + part.shift;
    o.X = (ART_A[0] + ART_B[0]) / 2 - o.ux * (part.shift + l / 2); o.Y = (ART_A[1] + ART_B[1]) / 2 - o.uy * (part.shift + l / 2);
    front -= l + part.gap;
  }
  for (let k = 0; k < V.parts.length - 1; k++) { const a = out[k], b = out[k + 1]; a.bend = Math.atan2(a.ux * b.uy - a.uy * b.ux, a.ux * b.ux + a.uy * b.uy); }
  return out;
}
function articulate(V, at, along, out = []) {
  if (V.train) return placeTrain(V, at, along, out);
  if (V.trails) {
    let s = Math.floor((along - TRAIL_BACK) / TRAIL_STEP) * TRAIL_STEP;
    placeAll(V, at, s, out, true);
    for (s += TRAIL_STEP; s < along; s += TRAIL_STEP) placeAll(V, at, s, out, false);
    return placeAll(V, at, along, out, false);
  }
  return placeAll(V, at, along, out, true);
}
/* A course for the models, every metre along the drawn one (rx, ry: metres; from OpenStreetMap or the timetable's
   shapes): a corner there is a few points 2 to 5 m apart, each a kink of 10 to 30 degrees, and on a straight stretch
   the points zigzag a little. Each metre averaged with its neighbours (a bell, a bus's 2.5 m wide over 6 m each way,
   a track's 1.5 m over 4 m: in a curve of 18 m 6 cm inside the drawn one), the ends kept. Then where it still turns
   tighter than a vehicle can (a bus's course 6 m, a track's 14 m, measured over 4 m: a corner cut short in the
   data), eased there round by round (each point averaged with its neighbours, within 30 m of such a place only), until
   it does not or for at most 400 rounds: a 90 degree corner cut to 7 m comes out about 14 m, 2 to 3 m inside the drawn
   one. Where the drawn course turns back on itself (more than 150 degrees over 4 m, or 115 over 12 m: a stub or a hairpin
   at a terminus) the stretch round it is left as it is. Each point keeps its metres along the drawn course, so a vehicle still stands at its stop */
const SMOOTH = { bus: { K: 6, s: 2.5, r: 6 }, rail: { K: 4, s: 1.5, r: 14 } };
function smoothCourse(rx, ry, kind = "rail") {
  const o = SMOOTH[kind] || SMOOTH.rail, n = rx.length, W = Array.from({ length: o.K + 1 }, (_, j) => Math.exp(-(j * j) / (2 * o.s * o.s)));
  const x = new Float32Array(n), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.min(o.K, i, n - 1 - i);
    let sx = rx[i] * W[0], sy = ry[i] * W[0], sw = W[0];
    for (let j = 1; j <= k; j++) { sx += (rx[i - j] + rx[i + j]) * W[j]; sy += (ry[i - j] + ry[i + j]) * W[j]; sw += 2 * W[j]; }
    x[i] = sx / sw; y[i] = sy / sw;
  }
  if (n < 9) return { x, y, n };
  // (the turn over 4 m: the way from 2 m before to here and from here to 2 m after; tighter than r where it is more
  // than 2 / r radians: the two ways are 2 m apart, at their middles)
  const lim = 2 / o.r, turn = (i) => {
    const ax = x[i] - x[i - 2], ay = y[i] - y[i - 2], bx = x[i + 2] - x[i], by = y[i + 2] - y[i];
    return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
  };
  // the stretches to ease: 30 m round each place too tight, merged
  const spans = [];
  for (let i = 2; i < n - 2; i++) {
    const t = turn(i);
    if (t <= lim || t > 2.6) continue;
    const a = Math.max(3, i - 30), b = Math.min(n - 4, i + 30), last = spans[spans.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else spans.push([a, b]);
  }
  // (a stretch with a turn back in it is left alone as a whole: eased, the points round a stub would be pulled
  // metres off the drawn course)
  for (let k = spans.length - 1; k >= 0; k--) {
    const [a, b] = spans[k];
    for (let i = Math.max(6, a - 4); i <= Math.min(n - 7, b + 4); i++) {
      const ax = x[i] - x[i - 6], ay = y[i] - y[i - 6], bx = x[i + 6] - x[i], by = y[i + 6] - y[i];
      if (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > 2.0) { spans.splice(k, 1); break; }
    }
  }
  if (!spans.length) return { x, y, n };
  const tx = new Float32Array(n), ty = new Float32Array(n), hot = new Uint8Array(n);
  for (const [a, b] of spans) for (let round = 0; round < 400; round++) {
    let any = false;
    for (let i = a; i <= b; i++) hot[i] = 0;
    for (let i = a; i <= b; i++) { const t = turn(i); if (t > lim && t <= 2.6) { for (let j = Math.max(a, i - 3); j <= Math.min(b, i + 3); j++) hot[j] = 1; any = true; } }
    if (!any) break;
    for (let i = a - 2; i <= b + 2; i++) { tx[i] = x[i]; ty[i] = y[i]; }
    for (let i = a; i <= b; i++) if (hot[i]) {
      x[i] = (tx[i - 2] + 4 * tx[i - 1] + 6 * tx[i] + 4 * tx[i + 1] + tx[i + 2]) / 16;
      y[i] = (ty[i - 2] + 4 * ty[i - 1] + 6 * ty[i] + 4 * ty[i + 1] + ty[i + 2]) / 16;
    }
  }
  return { x, y, n };
}
// which type each line runs, with a share each where it runs several (docs/vehicles.md, "Line assignment")
const LINE_TYPES = {
  U1: [["V", 0.8], ["U11", 0.2]], U4: [["V", 0.8], ["U11", 0.2]], U2: [["X", 0.6], ["V", 0.4]], U3: [["X", 0.65], ["V", 0.2], ["U11", 0.15]], U6: [["T1", 1]],
  BB: [["TW500", 0.75], ["TW400", 0.25]],
  2: [["ULFB", 0.75], ["FLEX", 0.25]], O: [["ULFB", 0.75], ["FLEX", 0.25]],
  6: [["FLEX", 0.8], ["E2C5", 0.2]], 11: [["FLEX", 0.8], ["E2C5", 0.2]], 71: [["FLEX", 0.8], ["E2C5", 0.2]],
  25: [["ULFB", 0.7], ["E2C5", 0.3]], 26: [["ULFB", 0.7], ["E2C5", 0.3]], 27: [["ULFB", 0.7], ["E2C5", 0.3]], 30: [["ULFB", 0.7], ["E2C5", 0.3]],
  "2A": [["MIDI", 1]], "3A": [["MIDI", 1]],
};
for (const l of ["1", "18", "43", "46", "49", "52", "60", "D"]) LINE_TYPES[l] = [["FLEX", 1]];
for (const l of ["12", "31"]) LINE_TYPES[l] = [["ULFB", 1]];
for (const l of ["5", "9", "10", "37", "38", "40", "41", "42", "44", "62"]) LINE_TYPES[l] = [["ULFA", 1]];
for (const l of ["7A", "10A", "11A", "13A", "14A", "15A", "24A", "26A", "29A", "29B", "31A", "32A", "34A", "35A", "40A", "48A", "62A", "63A", "66A", "68A", "68B", "69A", "73A", "74A", "92A", "92B"]) LINE_TYPES[l] = [["BUSG", 1]];
for (const l of ["9A", "17A", "57A", "61A", "61B", "64A", "64B", "70A", "71A", "71B", "73B"]) LINE_TYPES[l] = [["EBUS", 1]];
const KIND_TYPES = { bus: [["BUS12", 1]], tram: [["ULFB", 1]], metro: [["V", 1]], rail: [["TW500", 1]] };
/* the capitals' fleets (the world page, startVehicles' city): per kind the types it runs, with a share each, and their
   colours (c1 the body, c2 the second colour and the roof, c3 the third: the band above the windows, the doors); a kind
   or a city not named runs Wien's (KIND_TYPES, in Wien's colours). Each a type of the shapes above, so no vehicle
   costs more than in Wien
   - Helsinki (HSL): the trams green up to the windows, white above, as the Artic and the Variotram (FLEXP); the metro
     orange; the local trains white with purple; the buses HSL blue with a white roof
   - Oslo (Ruter): the trams blue with a blue-grey roof, as the CAF Urbos SL18; the buses Ruter red; the T-bane
     silver as Wien's (the MX3000 is too)
   - London (TfL): every bus a red double-decker (most of its routes are; the few single-deck ones too)
   - Zagreb (ZET): in ZET's blue (#1264AB, the blue of zet.hr's own pages; not measured on a vehicle), roofs light
     grey. Trams: of ZET's 259 tram cars 165 are low-floor (its page "Vozni park", 8 Dec 2026), so about two in three
     the low-floor FLEXP (standing in for ZET's low-floor trams, the TMK 2200 the most of them), the rest the
     high-floor E2 with its trailer (standing in for ZET's high-floor cars): no ZET type is modelled on its own. Buses: the 12 m and the
     articulated one, 60 to 40 (an estimate; ZET's page gives only the total, 482)
   - Krefeld (SWK): in SWK's red (#E2001A, the brand colour of swk.de's own stylesheet, its "swk" theme: 226 0 26; not
     measured on a vehicle), roofs light grey. Trams: the low-floor Flexity shape (FLEXP; SWK runs Bombardier Flexity
     Outlook cars, its few old high-floor M8 are not modelled). Buses: the 12 m and the articulated one, 70 to 30 (an
     estimate). The U70 and U76 are Rheinbahn's Stadtbahn from Düsseldorf: the high-floor E2 with its trailer standing
     in for its cars, in Rheinbahn's red (#E10025, the theme colour of rheinbahn.de) */
export const ADS = [];
const AD_SHARE = 0;
// (their destination displays' light: Wien's amber LEDs by default, London's white blinds)
const SIGN_INK = { london: "#F3F1E8", oslo: "#FFB238", helsinki: "#FFC94A" };
const LIVERY = {
  helsinki: {
    tram: { types: [["FLEXP", 1]], c1: "#00985F", c2: "#F0F1EE", c3: "#F0F1EE" },
    metro: { types: [["V", 1]], c1: "#FF6319", c2: "#C4C7CA", c3: "#FF6319" },
    rail: { types: [["TW500", 1]], c1: "#ECEDEA", c2: "#C4C7CA", c3: "#8C4799" },
    bus: { types: [["BUS12P", 0.8], ["BUSGP", 0.2]], c1: "#007AC9", c2: "#F0F1EE", c3: "#007AC9" },
  },
  oslo: {
    tram: { types: [["FLEXP", 1]], c1: "#2A6BC2", c2: "#B3C3D8", c3: "#2A6BC2" },
    bus: { types: [["BUS12P", 0.65], ["BUSGP", 0.35]], c1: "#E60000", c2: "#D3D5D7", c3: "#E60000" },
  },
  london: { bus: { types: [["DD", 1]], c1: "#E1251B", c2: "#C81E17", c3: "#E1251B" } },
  zagreb: {
    tram: { types: [["FLEXP", 0.64], ["E2C5", 0.36]], c1: "#1264AB", c2: "#E4E7EA", c3: "#1264AB" },
    bus: { types: [["BUS12P", 0.6], ["BUSGP", 0.4]], c1: "#1264AB", c2: "#E4E7EA", c3: "#1264AB" },
  },
  krefeld: {
    tram: { types: [["FLEXP", 1]], c1: "#E2001A", c2: "#E4E7EA", c3: "#E2001A" },
    bus: { types: [["BUS12P", 0.7], ["BUSGP", 0.3]], c1: "#E2001A", c2: "#E4E7EA", c3: "#E2001A" },
    metro: { types: [["E2C5", 1]], c1: "#E10025", c2: "#E4E7EA", c3: "#E10025" },
  },
  berlin: {
    metro: { types: [["V", 1]], c1: "#F0D722", c2: "#3E4146", c3: "#F0D722" },
    tram: { types: [["FLEXP", 1]], c1: "#F0D722", c2: "#E4E7EA", c3: "#F0D722" },
    bus: { types: [["BUS12P", 0.45], ["BUSGP", 0.35], ["DD", 0.2]], c1: "#F0D722", c2: "#E4E7EA", c3: "#F0D722" },
    rail: { types: [["TW500", 1]], c1: "#D69F2A", c2: "#4A4D52", c3: "#9B2326" },
  },
  amsterdam: {
    tram: { types: [["FLEXP", 1]], c1: "#F0F2F5", c2: "#0055A4", c3: "#0055A4" },
    metro: { types: [["V", 1]], c1: "#D8DCE0", c2: "#3A3E44", c3: "#E60000" },
    bus: { types: [["BUS12P", 0.6], ["BUSGP", 0.4]], c1: "#F0F2F5", c2: "#0055A4", c3: "#0055A4" },
    rail: { types: [["TW500", 1]], c1: "#FFC917", c2: "#003082", c3: "#003082" },
  },
  rom: {
    tram: { types: [["FLEXP", 1]], c1: "#2E7D32", c2: "#E4E7EA", c3: "#2E7D32" },
    metro: { types: [["V", 1]], c1: "#D5D9DE", c2: "#44484E", c3: "#D32F2F" },
    bus: { types: [["BUS12P", 0.65], ["BUSGP", 0.35]], c1: "#9B1C2E", c2: "#E4E7EA", c3: "#9B1C2E" },
    rail: { types: [["TW500", 1]], c1: "#E4E7EA", c2: "#44484E", c3: "#1565C0" },
  },
  boston: {
    tram: { types: [["FLEXP", 1]], c1: "#D8DCE0", c2: "#44484E", c3: "#00843D" },
    metro: { types: [["V", 1]], c1: "#D8DCE0", c2: "#3E4248", c3: "#DA291C" },
    bus: { types: [["BUS12P", 0.7], ["BUSGP", 0.3]], c1: "#E6E9ED", c2: "#3E4248", c3: "#FFC72C" },
    rail: { types: [["TW500", 1]], c1: "#D8DCE0", c2: "#3E4248", c3: "#80276C" },
  },
  philadelphia: {
    tram: { types: [["FLEXP", 1]], c1: "#E4E7EA", c2: "#3E4248", c3: "#00853F" },
    metro: { types: [["V", 1]], c1: "#D5D9DE", c2: "#3E4248", c3: "#004F9F" },
    bus: { types: [["BUS12P", 0.7], ["BUSGP", 0.3]], c1: "#E8EBEE", c2: "#004F9F", c3: "#D82020" },
  },
  denver: {
    tram: { types: [["FLEXP", 1]], c1: "#E4E7EA", c2: "#3E4248", c3: "#D82020" },
    rail: { types: [["TW500", 1]], c1: "#D8DCE0", c2: "#3E4248", c3: "#0072CE" },
    bus: { types: [["BUS12P", 0.7], ["BUSGP", 0.3]], c1: "#E8EBEE", c2: "#0072CE", c3: "#D82020" },
  },
  seattle: {
    tram: { types: [["FLEXP", 1]], c1: "#E4E7EA", c2: "#0078AE", c3: "#0078AE" },
    bus: { types: [["BUS12P", 0.55], ["BUSGP", 0.45]], c1: "#FDB71A", c2: "#0078AE", c3: "#0078AE" },
  },
  atlanta: {
    tram: { types: [["FLEXP", 1]], c1: "#E4E7EA", c2: "#0072CE", c3: "#FF671F" },
    metro: { types: [["V", 1]], c1: "#D8DCE0", c2: "#3E4248", c3: "#0072CE" },
    bus: { types: [["BUS12P", 0.75], ["BUSGP", 0.25]], c1: "#E8EBEE", c2: "#0072CE", c3: "#FDB913" },
  },
  "kuala-lumpur": {
    bus: { types: [["BUS12P", 0.8], ["DD", 0.2]], c1: "#F0F2F5", c2: "#D71920", c3: "#D71920" },
  },
};
// (each of a fleet's types dressed in its colours: the same parts, so the same shapes on the GPU)
for (const [city, kinds] of Object.entries(LIVERY)) for (const F of Object.values(kinds)) {
  F.dressed = {};
  for (const [name] of F.types) F.dressed[name] = { ...TYPES[name], c1: rgb(F.c1), c2: rgb(F.c2), c3: rgb(F.c3), name: name + "@" + city };
}
// the type of a trip: the share by its own number (so a shared link shows the same vehicle; a vehicle that turns at
// its terminus may come back as another type, being another trip)
const pickCache = new Map();
function pickType(p, key) {
  const force = globalThis.__forceType?.[p.line];
  if (force && TYPES[force]) return TYPES[force];
  // (?test: window.__noLivery shows a capital's vehicles in Wien's colours and models, as before LIVERY)
  const fleet = globalThis.__noLivery ? null : p.fleet;
  const c = pickCache.get(key);
  if (c && c.line === p.line && c.fleet === fleet) return c.T;
  // (a train's type by its category, line and route, its own number where the timetable gives one, and the trip itself:
  // a portion of a coupled train)
  const tj = Math.floor((key % 1e6) / 8);
  const list = (p.cat && TRAINS.railTypes(p, p.nums?.[tj], tj)) || (!p.anyLine && LINE_TYPES[p.line]) || fleet?.types || KIND_TYPES[p.kind] || KIND_TYPES.bus;
  let h = Math.imul(key | 0, 2654435761) >>> 0;
  h = (Math.imul(h ^ (h >>> 15), 2246822519) >>> 0) / 4294967296;
  let T = TYPES[list[list.length - 1][0]];
  for (const [name, share] of list) { if (h < share) { T = TYPES[name]; break; } h -= share; }
  if (fleet) T = fleet.dressed[T.name];
  if (pickCache.size > 4000) pickCache.clear();
  pickCache.set(key, { line: p.line, fleet, T });
  return T;
}
// every shape built, into one buffer of corners and one of indices: per shape where its indices begin and how many
// (trains: the trains' shapes alone, for their own set; else every other, for a city's. Each kind built once a page:
// the parts keep their shapes' places in the one built for them)
const GEOS = {};
function geometry(trains = false) {
  if (GEOS[trains]) return GEOS[trains];
  const G = { v: [], ix: [] }, meshes = [], index = new Map();
  // (the U-Bahn's shapes, which the x-ray draws: those of every metro type)
  // (and a train's: under a station's roof it shows as the U-Bahn does under a building)
  for (const T of Object.values(TYPES)) if (T.kind === "metro" || T.train) for (const p of T.parts) for (const n of [p.mesh, p.joint]) if (SHAPES.has(n)) SHAPES.get(n).metro = true;
  // (every body twice: as it is, and plainer for further out, see LOD)
  for (const [name, S] of SHAPES) for (const lod of S.detail ? [false] : [false, true]) {
    if (!!S.train !== trains) continue;
    const v0 = G.v.length / VS, i0 = G.ix.length;
    LOD = lod;
    S.build(G);
    LOD = false;
    index.set(lod ? name + ".l" : name, meshes.length);
    meshes.push({ name, first: i0, count: G.ix.length - i0, verts: G.v.length / VS - v0, metro: !!S.metro, detail: !!S.detail });
  }
  // a part with a joint behind it: its shape and the joint's as one (one call fewer per joint); a part turned round
  // keeps its joint apart (it would come out ahead of it)
  const withJoint = (name, joint, lod) => {
    const key = name + "+" + joint + (lod ? ".l" : "");
    if (!index.has(key)) {
      const v0 = G.v.length / VS, i0 = G.ix.length, S = SHAPES.get(name);
      LOD = lod;
      S.build(G); SHAPES.get(joint).build(G);
      LOD = false;
      index.set(key, meshes.length);
      meshes.push({ name: key, first: i0, count: G.ix.length - i0, verts: G.v.length / VS - v0, metro: !!S.metro, detail: false });
    }
    return index.get(key);
  };
  for (const T of Object.values(TYPES)) for (const p of !!T.train === trains ? T.parts : []) {
    p.di = p.detail ? index.get(p.detail) : null;
    // (a joint drawn apart, the ULF's portal: its own pose from articulate, its detailed shape and its plainer one)
    if (p.joint && SHAPES.get(p.joint).apart) { p.mi = index.get(p.mesh); p.li = index.get(p.mesh + ".l"); p.ji = index.get(p.joint); p.jli = index.get(p.joint + ".l"); }
    else if (p.joint && !p.rev) { p.mi = withJoint(p.mesh, p.joint, false); p.li = withJoint(p.mesh, p.joint, true); p.ji = null; }
    else { p.mi = index.get(p.mesh); p.li = index.get(p.mesh + ".l"); p.ji = p.joint ? index.get(p.joint + ".l") : null; }
  }
  // the ads' two shapes once more per campaign (the same corners: only the picture differs, bound per draw, see carPass)
  const ad = { panel: [], band: [] };
  for (let c = 0; c < (trains ? 0 : ADS.length); c++) for (const [name, list] of [[AD_PANEL, ad.panel], [AD_BAND, ad.band]]) {
    list.push(meshes.length);
    meshes.push({ ...meshes[index.get(name)], name: name + "#" + c, ad: c });
  }
  return (GEOS[trains] = { v: new Float32Array(G.v), ix: new Uint32Array(G.ix), meshes, ad });
}

// (for scripts/trains_depot.mjs: every type and its shapes without the map, to lay a model's side over its drawing)
export const DEPOT = { TYPES, geometry, MT, VS, SHAPES, articulate, smoothCourse };

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  // (the shaders go with the program: deleted with it, see dropGl)
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
function hexRgb(h) { return /^#[0-9a-f]{6}$/i.test(h || "") ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : [0.42, 0.48, 0.56]; }
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
