// Trams, buses and the U-Bahn moving over the map, where the timetable says they are right now. Each trip runs from
// stop to stop along its line's real course (data/<city>/transit.json, cut from the operator's GTFS by
// scripts/transit.py); between two stops it moves at an even pace. Drawn straight onto the map's own WebGL canvas, so
// they glide at the screen's pace without the map placing its symbols again:
// - at every distance: the line's badge riding along (71, D, U3), thinned out far away
// - close up also: a model of the vehicle at its real size, every part following the track, so a tram bends in a curve

const KIND = { 0: "tram", 1: "metro", 2: "rail", 3: "bus" };
// parts and their length in metres, width and height: a U-Bahn train of six cars, a five-part low-floor tram,
// a 12-metre city bus
const BODY = { metro: { parts: 6, len: 18.4, w: 2.8, h: 3.5 }, tram: { parts: 5, len: 6.8, w: 2.4, h: 3.4 },
  rail: { parts: 3, len: 25, w: 2.9, h: 3.9 }, bus: { parts: 1, len: 12, w: 2.55, h: 3.1 } };
// the liveries, body and second colour: Wiener Linien trams (ULF, Flexity) red with a grey-black window band and a
// white roof, buses (Citaro) red with a light grey roof, the U-Bahn bare aluminium with black ends and a red line,
// the Badner Bahn blue and white, trains white with red
const LIVERY = { red: [0.78, 0.07, 0.11], silver: [0.78, 0.80, 0.83], blue: [0.08, 0.22, 0.50], white: [0.92, 0.92, 0.93] };
const SECOND = { tram: [0.93, 0.93, 0.91], bus: [0.84, 0.85, 0.86], metro: [0.78, 0.07, 0.11], rail: [0.78, 0.07, 0.11] };
const KIND_I = { tram: 0, metro: 1, rail: 2, bus: 3 };
const R = Math.PI / 180;
const MODELS_FROM = 16.6;

export function startVehicles(map, maplibregl, T, { colour, now, onTap, beforeId, paused, liveFor, byTimetable = () => false, fps = "30", lifted = () => true }) {
  let fpsMode = fps;   // "30": about 30 frames a second, "60": every frame the screen shows, "eco": fewer far out
  const ky = 110540, kx = 111320 * Math.cos(48.2 * R);
  // per pattern: distance along its shape at every shape point and at every stop, and its bounding box
  const P = T.patterns.map((p) => {
    const cum = [0];
    for (let i = 1; i < p.g.length; i++) cum.push(cum[i - 1] + Math.hypot((p.g[i][0] - p.g[i - 1][0]) * kx, (p.g[i][1] - p.g[i - 1][1]) * ky));
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of p.g) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const route = T.routes[p.r], line = route[0], kind = KIND[route[1]] || "bus";
    const c = hexRgb(colour(line, route[2]));
    // the Wiener Linien colours: trams and buses red, the U-Bahn silver with a band in its line's colour, the Badner Bahn blue
    const blue = /^(WLB|BB)$/.test(line);
    const body = blue ? LIVERY.blue : kind === "metro" ? LIVERY.silver : kind === "rail" ? LIVERY.white : LIVERY.red;
    return { ...p, dest: T.stops[p.s[p.s.length - 1]][0], cum, at: p.gi.map((i) => cum[i]), box: [w, s, e, n], kind, line, hex: colour(line, route[2]), c, body,
             stripe: blue ? LIVERY.white : SECOND[kind] || SECOND.tram, starts: p.t.map((t) => t[0]), span: p.o[p.o.length - 1] };
  });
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
  for (const p of P) {
    // on OpenStreetMap's own line: its tunnels as its own ways are tagged (not another line's crossing beneath it)
    if (p.m) { p.under = (p.u || []).map(([a, b]) => [p.cum[a] - 5, p.cum[b] + 5]); continue; }
    if (!TUNNEL_KIND[p.kind]) continue;
    const runs = [];
    p.g.forEach((pt, i) => {
      if (!inTunnel(pt, p.kind)) return;
      const last = runs[runs.length - 1], d = p.cum[i];
      if (last && d - last[1] < 150) last[1] = d; else runs.push([d, d]);
    });
    p.under = runs.filter(([a, b]) => b - a >= 80).map(([a, b]) => [a - 20, b + 20]);
  }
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
  {
    const byLine = new Map();
    P.forEach((p, i) => (byLine.get(p.line) || byLine.set(p.line, []).get(p.line)).push(i));
    for (const p of P) {
      const [ex, ey] = p.g[p.g.length - 1];
      p.next = byLine.get(p.line).filter((i) => Math.hypot((P[i].g[0][0] - ex) * kx, (P[i].g[0][1] - ey) * ky) < 30);
    }
  }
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
    const a = p.g[lo - 1], b = p.g[lo], u = (d - p.cum[lo - 1]) / Math.max(1e-6, p.cum[lo] - p.cum[lo - 1]);
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l = Math.hypot(dx, dy) || 1;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dx / l, dy / l];
  }
  // the same for the axles of a model, which may lie past the line's ends: a vehicle's place is its middle, and every
  // line begins and ends at its first and last stop. There the line runs straight on, so a train stands whole at
  // a terminus (clamped to the end, half of its cars lay on that one point with no length)
  function trackAt(p, d) {
    const total = p.cum[p.cum.length - 1], over = d < 0 ? d : d > total ? d - total : 0, at = shapeAt(p, d);
    if (over) { at[0] += at[2] * over / kx; at[1] += at[3] * over / ky; }
    return at;
  }

  // the clock: the city's time once a second, in between counted on, so the movement is smooth
  let base = null, baseAt = 0, checkedAt = 0;
  // (ahead: the time that many milliseconds from now, see glide)
  function clock(ahead = 0) {
    const t = performance.now();
    // (set again only when the city's clock and the counted one differ by more than a second and a half: re-basing on
    // its whole seconds every second made every vehicle stand a quarter second and then lurch)
    // (checked once a second, counted from the last check: from the last re-basing, every call after the first
    // second asked the city's clock again)
    if (!base || t - checkedAt > 1000) { checkedAt = t; const c = now(), est = base ? base.sec + (t - baseAt) / 1000 : 0; if (!base || c.day !== base.day || Math.abs(c.sec - est) > 1.5) { base = c; baseAt = t; } }
    return { day: base.day, sec: base.sec + (t + ahead - baseAt) / 1000 };
  }

  // every vehicle on its way inside the view: pattern, trip, the stop it left last and how far along its shape it is
  let live = [], pending = [];   // drawn vehicles; timetable trips in view still waiting for their real time
  const tripKey = (pi, j, d) => pi * 1e6 + j * 8 + d;
  const TEST = new URLSearchParams(location.search).has("test");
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
  const alongAt = (p, el) => {
    let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
    const T = p.o[k + 1] - p.o[k], D = k + 1 < p.o.length - 1 ? Math.min(DWELL[p.kind] || 15, T / 3) : 0;
    const f = Math.max(0, Math.min(1, (el - p.o[k]) / Math.max(1, T - D)));
    return p.at[k] + (p.at[k + 1] - p.at[k]) * f;
  };
  // (set by glide for each round: how far ahead of now the round looks, and how many seconds back from there a
  // vehicle new in view starts gliding; see glide)
  let roundAhead = 0, roundBack = 0.25, pendingAt = -1e9;
  // (fresh: gathered now whatever the time, for a round that starts because the view left the box: a jump, a search)
  function vehicles(view, fresh = false) {
    const { day, sec } = clock(roundAhead);
    const tnow = performance.now(), out = [], heads = [];   // (heads: each one's direction of travel, for queue())
    // the next trips that vehicles waiting at a terminus will become (not drawn twice; several waiting at one
    // terminus stand one behind the other, see queue())
    const claimed = new Set();
    // the trips in view still waiting for their real time: what the next reading asks for. Gathered once a second
    // (each costs up to four looks along its course), kept in between; at once for a view somewhere else
    const gather = fresh || tnow - pendingAt >= 900;
    if (gather) { pending = []; pendingAt = tnow; }
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (p.box[2] < view[0] || p.box[0] > view[2] || p.box[3] < view[1] || p.box[1] > view[3]) continue;
      const add = (q) => {
        const [x, y, hx, hy] = shapeAt(p, q.along);
        if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) return;
        // (q is made for this call: filled in, not copied)
        q.pi = pi; q.x = x; q.y = y; q.under = underAt(p, q.along);
        out.push(q);
        heads.push(hx, hy);
      };
      // trips of today, and of yesterday still running after midnight
      for (const [d, t] of [[day, sec], [(day + 6) % 7, sec + 86400]]) {
        const bit = 1 << d;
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
          // not left yet: drawn only from its departure on (or as the vehicle that arrived and turns, see above)
          if (run - late < 0 && !(wanted.has(key) && run - late >= -LAYOVER)) continue;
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
    return queue(out, heads);
  }
  // how often: every minute while you look at the map (between readings the vehicles run on by the timetable and
  // their lateness), every 30 s while a vehicle's card is open (you follow it); after five minutes untouched every
  // three, after a quarter of an hour no more. Each reading is one request against the day's limit, which every
  // visitor of the site shares: a tab left open must not use it up
  let followed = null;   // a vehicle whose card is open: it is being watched, so every 30 s (for half an hour untouched)
  // (the pace comes from the Worker with every answer, see pace(): known trips every two minutes, new ones after 25 s;
  // planOnly: readings stopped for now, the timetable's vehicles shown, one check every ten minutes)
  let paceEvery = 120000, paceFresh = 25000, planOnly = false;
  const liveEvery = () => {
    const idle = performance.now() - lastInput;
    if (planOnly) return 600000;
    if (followed && idle < 1800000) return Math.max(30000, paceFresh);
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
  const byPlan = () => !liveFor || planOnly || byTimetable() || (liveFails >= 3 && Date.now() - liveFailAt > 180000);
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
    if (!liveFor || byTimetable() || liveBusy || !due || document.hidden || map.getZoom() < 13) return;
    liveBusy = true; liveAt = performance.now();
    try {
      // the next two stops of every timetable trip in view: the first of them that still lists the trip says how late
      // it runs. The trips not known yet first (nearest first, one stop each, the one after it once that found
      // nothing), then the known ones by how long ago they were asked; one request of at most 50 stops
      const c = map.getCenter(), age = (q) => lateness.get(q.key)?.at || 0;
      const near = (a, b) => Math.hypot(a.x - c.lng, a.y - c.lat) - Math.hypot(b.x - c.lng, b.y - c.lat);
      const ask = [...pending.slice().sort(near), ...live.slice().sort((a, b) => age(a) - age(b) || near(a, b))];
      const stops = new Set(), asked = [];
      for (const q of ask) {
        const s = P[q.pi].s, tries = (tried.get(q.key) || 0);
        const next = (lateness.has(q.key) ? [q.k + 1, q.k + 2] : [q.k + 1 + Math.min(tries, 1)]).filter((i) => i < s.length).map((i) => s[i]);
        if (stops.size + next.filter((x) => !stops.has(x)).length > 50) continue;
        next.forEach((x) => stops.add(x)); asked.push(q);
        if (!lateness.has(q.key)) tried.set(q.key, tries + 1);
      }
      const list = [...stops];
      const rows = list.length ? await liveFor(list) : [];
      if (!rows) { failed(); return; }           // no answer: everything runs on as late as it was
      liveFailAt = liveFails = 0;
      const midnight = Date.now() / 1000 - clock().sec;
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
        const p = P[q.pi], goal = words(T.stops[p.s[p.s.length - 1]][0]);
        // (the other way: the rows that name the stop this course starts from)
        const from = words(T.stops[p.s[0]][0]).filter((w) => !goal.includes(w));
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
    } catch (e) { failed(); if (TEST) console.warn("live reading failed", e); } finally { liveBusy = false; map.triggerRepaint(); }
  }

  // vehicles of different lines on the same street, in the same direction (two trams at one stop): the timetable
  // puts them on the same spot, the street has them one behind the other. The one further back waits behind the
  // one in front, moved back along its own course
  const queued = new Map();   // per vehicle: how far it stands back behind the one in front, and since when
  function queue(list, heads) {
    // (where each one is and where it heads is known from vehicles(): not looked up on its course again)
    const info = list.map((q, i) => {
      const B = BODY[P[q.pi].kind] || BODY.bus;
      return { q, L: B.parts * B.len, x: q.x * kx, y: q.y * ky, dx: heads[2 * i], dy: heads[2 * i + 1] };
    });
    const cell = 60, grid = new Map(), want = new Map();
    info.forEach((a, i) => { const k = Math.floor(a.x / cell) + ":" + Math.floor(a.y / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    for (const [key, idx] of grid) {
      const [gx, gy] = key.split(":").map(Number);
      const near = [];
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) near.push(...(grid.get(gx + ox + ":" + (gy + oy)) || []));
      for (const i of idx) for (const j of near) {
        if (j <= i) continue;
        const a = info[i], b = info[j];
        if (a.q.under !== b.q.under || a.dx * b.dx + a.dy * b.dy < 0.7) continue;   // only the same direction meets
        const rx = b.x - a.x, ry = b.y - a.y, along = rx * a.dx + ry * a.dy, side = Math.abs(rx * a.dy - ry * a.dx);
        const need = (a.L + b.L) / 2 + 3;
        if (side > 3.5 || Math.abs(along) >= need) continue;
        // (who stands behind: the one already standing back stays it, also once the two places by the timetable meet
        // or cross at the stop)
        const offA = queued.get(a.q.key)?.off || 0, offB = queued.get(b.q.key)?.off || 0;
        const back = offA > 0.05 && offA >= offB ? a : offB > 0.05 ? b : along >= 0 ? a : b;
        const by = back === (along >= 0 ? a : b) ? need - Math.abs(along) : need + Math.abs(along);
        want.set(back.q.key, Math.max(want.get(back.q.key) || 0, by));
      }
    }
    // the one behind moves back and up again gradually (at most 5 m a second), not with a jump of a car's length
    // when the one in front leaves
    const now = performance.now();
    for (const a of info) {
      const k = a.q.key, goal = want.get(k) || 0, was = queued.get(k);
      if (!was && !goal) continue;
      // (it falls back only by holding still: the gap grows at most by how far its own place moved on, so it never
      // runs backwards; it closes up at most 5 m a second)
      const dt = was ? Math.min(1, (now - was.t) / 1000) : 1, from = was ? was.off : 0;
      const room = was ? Math.max(0, a.q.along - was.raw) : goal;   // (not drawn before: straight to its place behind)
      const off = from + Math.max(-5 * dt, Math.min(room, goal - from));
      if (off < 0.05 && !goal) { queued.delete(k); continue; }
      queued.set(k, { off, t: now, raw: a.q.along });
      a.q.along -= off;
      const [nx, ny] = shapeAt(P[a.q.pi], a.q.along);
      a.q.x = nx; a.q.y = ny;
    }
    if (queued.size > 500) for (const [k, v] of queued) if (now - v.t > 60000) queued.delete(k);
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
  let fromAt = 0, lastFrame = 0;
  let round = [], roundAt = -1e9, roundLen = ROUND, targetAt = -1e9, roundBox = [0, 0, 0, 0];
  function glide(t) {
    const b = map.getBounds(), w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
    const left = w < roundBox[0] || s < roundBox[1] || e > roundBox[2] || n > roundBox[3];
    if (left || t - roundAt >= roundLen) {
      const was = new Map(round.map((q) => [q.key, q.along]));
      const moving = map.isMoving();
      let len = moving ? MOVING_ROUND : ROUND, ahead = len - ROUND;
      // (never a time before the last round's: a jump out of the box in the middle of a long round, the map not
      // moving, would have looked up to 0.75 s back; that round lasts as much longer instead)
      if (t + ahead < targetAt) { ahead = targetAt - t; len = ahead + ROUND; }
      targetAt = t + ahead;
      const px = moving ? Math.min(0.03, Math.max(0.004, (e - w) / 4)) : 0.004, py = moving ? Math.min(0.03, Math.max(0.004, (n - s) / 4)) : 0.004;
      roundBox = [w - px, s - py, e + px, n + py];
      roundAhead = ahead; roundBack = len / 1000;
      round = vehicles(roundBox, left);
      for (const q of round) {
        // (set to another place: there at once, as before; new in view: from where it was a round's length earlier,
        // so it glides on from the start instead of standing a round)
        const from = was.get(q.key);
        q.to = q.along;
        q.from = from != null ? (Math.abs(q.to - from) < 60 ? from : q.to) : q.back != null && q.back <= q.to && q.to - q.back < 60 ? q.back : q.to;
      }
      // (the rounds keep an even beat, whenever the frame comes that works one through)
      roundAt = left || t - roundAt >= 2 * roundLen ? t : roundAt + roundLen;
      roundLen = len;
      fromAt = lastFrame;   // from where it was drawn at the last frame to its new place at the end of this round
    }
    const f = Math.min(1, Math.max(0, (t - fromAt) / Math.max(1, roundAt + roundLen - fromAt)));
    lastFrame = t;
    for (const q of round) {
      if (q.from !== q.to) q.along = q.from + (q.to - q.from) * f;
      // never backwards: a vehicle is never drawn behind where it was drawn last on the same course (it stands a
      // moment instead); only a place more than 60 m back (another place altogether) is taken as it is
      const was = lastDrawn.get(q.key);
      if (was && was.pi === q.pi && q.along < was.along && was.along - q.along < 60) q.along = was.along;
      if (q.from !== q.to || q.along !== q.to) { const at = shapeAt(P[q.pi], q.along); q.x = at[0]; q.y = at[1]; }
      if (was) { was.pi = q.pi; was.along = q.along; was.t = t; } else lastDrawn.set(q.key, { pi: q.pi, along: q.along, t });
    }
    if (lastDrawn.size > 2000) for (const [k, v] of lastDrawn) if (t - v.t > 60000) lastDrawn.delete(k);
    return round;
  }
  const solidLayer = {
    id: "vehicles", type: "custom", renderingMode: "3d",
    onAdd(_, g) {
      gl = g;
      progTag = program(gl, TAG_VS, TAG_FS);
      progBox = program(gl, BOX_VS, BOX_FS);
      buf = gl.createBuffer(); idx = gl.createBuffer();
    },
    render(g, o) {
      const z = map.getZoom();
      built = false;
      if (!on || z < 13 || paused?.()) { live = []; return; }
      live = glide(performance.now());
      if (z >= MODELS_FROM) drawModels(matrixOf(o), "solid");
    },
  };
  const topLayer = {
    id: "vehicles-top", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 13 || paused?.()) return;
      if (z >= MODELS_FROM) drawModels(matrixOf(o), "ghost");
    },
  };
  // the badges above everything, the places' icons too: a U-Bahn sign or a café must not sit on a moving line's number
  const badgeLayer = {
    id: "vehicles-badges", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 13 || paused?.()) return;
      drawBadges(matrixOf(o), z);
      refreshLive();
      // the next frame while vehicles are in view, at every zoom and also while nobody touches the map (they move the
      // same far out as close up): about 30 a second, or every frame the screen shows (60 fps, chosen in the
      // settings); to save power (chosen, or reduced motion asked for in the system) only as often as they move a
      // pixel. Nothing while none is in view. Each frame redraws the whole map, so this is the cost
      // (vehicles came into a view that had none: not up to five seconds later, when the wait for an empty view ends)
      if (idleWait && (live.length || pending.length)) { clearTimeout(nextFrame); nextFrame = 0; idleWait = false; }
      // (the time of the screen frame this is drawn in, not of this line in it)
      lastDrawAt = document.timeline?.currentTime ?? performance.now();
      const target = fpsMode === "60" ? 1000 / 60 : 1000 / 30;
      // (a repaint asked for now is drawn in the next screen frame: where that is late enough, asked for at once)
      if ((live.length || pending.length) && !nextFrame && !(fpsMode === "eco" || calm.matches) && framePer && framePer >= target - framePer / 2) map.triggerRepaint();
      else if ((live.length || pending.length) && !nextFrame && !(fpsMode === "eco" || calm.matches)) {
        // by the screen's frames, not by a timer. A repaint asked for in a frame is drawn in the one after it (the
        // map asks for its own frame), so it is asked for one frame ahead: in the frame from which the next is a 30th
        // (60th) of a second after the last drawing, with half a frame to spare
        nextFrame = 1;
        let prev = lastDrawAt;
        const tick = (ts) => {
          if (document.hidden) { nextFrame = 0; return; }
          const per = Math.min(34, Math.max(4, ts - prev)); prev = ts; framePer = per;
          if (ts + per - lastDrawAt >= target - per / 2) { nextFrame = 0; map.triggerRepaint(); } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else if ((live.length || pending.length) && !nextFrame) {
        let every = 33;
        if (fpsMode === "eco" || (calm.matches && fpsMode !== "60")) {
          const metresPerPx = 40075016.7 * Math.cos(map.getCenter().lat * R) / (512 * 2 ** z);
          every = Math.min(500, Math.max(33, 1000 / (10 / metresPerPx)));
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
  let origin = [0, 0];
  const matrixOf = (o) => {
    const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0);
    origin = [c.x, c.y];
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c.x + M[4 + i] * c.y + M[12 + i];
    return new Float32Array(out);
  };
  map.addLayer(solidLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(topLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  // (the outlines in tunnels exist only close up: further out the map skips that layer, and the state it sets up
  // again after every custom layer)
  map.setLayerZoomRange("vehicles-top", MODELS_FROM, 24);
  map.addLayer(badgeLayer);

  // the models: every part of a vehicle a box on its own piece of track (a gap between, the joints), with its faces
  // told apart so the shader can paint windows, doors, the windscreen and the roof. Built once a frame, by the pass
  // that comes first (the street's), and kept for the other (the tunnels'): the vehicles on the street, those in a
  // tunnel and the U-Bahn's x-ray, each in buffers that are kept and filled again (16 numbers a corner)
  const mesh = () => ({ v: new Float32Array(65536), n: 0, ix: new Uint32Array(6144), m: 0 });
  const solid = mesh(), ghost = mesh(), xray = mesh();
  let built = false;   // for the vehicles of this frame (see solidLayer)
  // one face: its four corners with what the shader needs to paint it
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
  const RAKE = { metro: 0.45, rail: 0.55, tram: 0.35, bus: 0.12 };
  const sun = (nx, ny, up = 0) => Math.min(1.12, 0.7 + 0.28 * Math.max(0, nx * 0.55 + ny * 0.83) + up * 0.3);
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
      g.fillStyle = "#FFB238"; g.textBaseline = "middle"; g.textAlign = "left";
      g.font = face(700, 25);
      const lw = g.measureText(p.line).width;
      g.fillText(p.line, x + 8, y + SIGN_H / 2 + 1);
      const room = SIGN_W - lw - 28;
      let px = 22; g.font = face(600, px);
      while (g.measureText(p.dest).width > room && px > 13) g.font = face(600, --px);
      g.textAlign = "center"; g.fillText(p.dest, x + lw + 18 + room / 2, y + SIGN_H / 2 + 1, room);
      signDirty = true;
    }
    s.seen = signFrame;
    return s.slot;
  }
  // wholly out of the picture: its middle and both ends, on the ground and at roof height, all behind the camera
  // or all beyond the same edge of the screen by more than a third of it. Tilted, the view's box reaches far beyond
  // the screen, and most of the vehicles in it are never seen (37 in the box over the Ring at zoom 17, 3 to 5 on
  // screen): those get no model. (m: the frame's matrix, see matrixOf)
  const EDGES = [[0, 1], [0, -1], [1, 1], [1, -1]];
  const outOfSight = (q, m) => {
    const p = P[q.pi], B = BODY[p.kind] || BODY.bus, half = B.parts * B.len / 2 + 2, seen = [];
    for (const d of [0, half, -half]) {
      const at = d ? shapeAt(p, q.along + d) : [q.x, q.y], c = maplibregl.MercatorCoordinate.fromLngLat([at[0], at[1]], 0);
      const x = c.x - origin[0], y = c.y - origin[1], top = (B.h + 1 + (q.under ? 0 : liftAt(p, q.along + d))) * c.meterInMercatorCoordinateUnits();
      for (const z of [0, top]) {
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w > 0) seen.push([(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]);
      }
    }
    if (!seen.length) return true;
    return seen.length === 6 && EDGES.some(([i, side]) => seen.every((n) => n[i] * side > 1.6));
  };
  function buildModels(matrix) {
    solid.n = solid.m = ghost.n = ghost.m = xray.n = xray.m = 0;
    signFrame++;
    for (const q of live) {
      if (outOfSight(q, matrix)) continue;
      const p = P[q.pi], B = BODY[p.kind] || BODY.bus, gap = p.kind === "metro" ? 0.9 : 0.35;
      // a vehicle's place is its middle (it stands centred at its stop): its parts reach half its length ahead
      const half = (B.parts * B.len + (B.parts - 1) * gap) / 2;
      // the whole vehicle is either underground or on the street (decided at its middle, see vehicles())
      const under = q.under, M = under ? ghost : solid;
      const body = under ? p.c : p.body, outline = [B.len, B.w, 0], extra = under ? outline : p.stripe;
      // a U-Bahn on the street also goes into the x-ray (drawn where a building hides it, see below)
      const seeThrough = !under && p.kind === "metro";
      for (let k = 0; k < B.parts; k++) {
        const front = q.along + half - k * (B.len + gap), mid = front - B.len / 2;
        // each part runs on two axles (bogies) on the track, 15 % of its length in from its ends; its body hangs
        // between them, so in a bend it stays on the line and swings out ahead and behind alike, as a real one does
        const axle = B.len * 0.35;
        const [fx, fy] = trackAt(p, mid + axle), [ax, ay] = trackAt(p, mid - axle);
        const dx = (fx - ax) * kx, dy = (fy - ay) * ky, chord = Math.hypot(dx, dy) || 1;
        const ux = dx / chord, uy = dy / chord;
        // the body its full length, centred between the axles and turned with them
        const l = B.len, bx = (fx + ax) / 2 - (ux * l / 2) / kx, by = (fy + ay) / 2 - (uy * l / 2) / ky;
        // on a viaduct: up on its deck; on a ramp tilted along its length, from the height at its back to the height
        // at its front (level parts at their own heights would show steps)
        const liftB = under ? 0 : liftAt(p, mid - B.len / 2), liftF = under ? 0 : liftAt(p, mid + B.len / 2), lift = (liftB + liftF) / 2;
        // the part's back on the map once, its other points by the metre from there, east, north and up (over a
        // part's length the map is flat to well under a millimetre; every corner on its own was some 350 a train)
        const c0 = maplibregl.MercatorCoordinate.fromLngLat([bx, by], 0), ox = c0.x - origin[0], oy = c0.y - origin[1];
        const sx = 1 / (360 * kx), sy = -1 / (360 * ky * Math.cos(by * R)), sz = c0.meterInMercatorCoordinateUnits();
        // a point of this part: a metres from its back along it, s metres to its left, z up
        const pt = (a, s, z) => [ox + (ux * a - uy * s) * sx, oy + (uy * a + ux * s) * sy, (z + liftB + (liftF - liftB) * (a / l)) * sz];
        // (and on a cab, which slot of the destination displays it shows: 512 x (slot + 1))
        const cabPart = !under && (k === 0 || (k === B.parts - 1 && (p.kind === "metro" || p.kind === "rail")));
        const flags = (k === 0 ? 2 : 0) + (k === B.parts - 1 ? 4 : 0) + ((p.kind === "tram" || p.kind === "rail") && k % 2 === 1 ? 8 : 0) + 16 * KIND_I[p.kind] + 64 * k
          + (cabPart ? 512 * (signFor(p) + 1) : 0);
        const quad = (pts, uvs, f, shade, len = l, wid = B.w) => {
          face(M, pts, uvs, f, flags, len, wid, body, extra, shade);
          if (seeThrough) face(xray, pts, uvs, f, flags, len, wid, p.c, outline, shade);
        };
        const hw = B.w / 2;
        if (under) {
          // in a tunnel: the flat outline only
          quad([pt(0, hw, 0.05), pt(l, hw, 0.05), pt(l, -hw, 0.05), pt(0, -hw, 0.05)], [[0, 0], [B.len, 0], [B.len, B.w], [0, B.w]], 0, 1.08, B.len, B.w);
          continue;
        }
        // the body: straight sides up to the shoulder, a rounded shoulder (one sloped strip) to a narrower roof, the
        // cab ends raked back (the windscreen leans), a dark bellows to the next part
        const H = B.h, r = 0.32, ins = 0.26, top = H - r;
        const cabF = k === 0, cabB = k === B.parts - 1 && (p.kind === "metro" || p.kind === "rail");
        const rake = RAKE[p.kind] || 0.2;
        const fF = cabF ? rake : 0, fB = cabB ? rake : 0;             // set back at the top, front and back
        const sF = fF * top / H, sB = fB * top / H;                     // at the shoulder
        const nL = [-uy, ux];                                             // the left side's direction, east and north
        // sides (u from the back along, v up)
        for (const side of [1, -1]) {
          const S = side * hw, n = [nL[0] * side, nL[1] * side];
          quad([pt(0, S, 0), pt(l, S, 0), pt(l - sF, S, top), pt(sB, S, top)], [[0, 0], [l, 0], [l - sF, top], [sB, top]], side > 0 ? 1 : 7, sun(n[0], n[1]));
          // the shoulder
          quad([pt(sB, S, top), pt(l - sF, S, top), pt(l - fF, side * (hw - ins), H), pt(fB, side * (hw - ins), H)], [[sB, 0], [l - sF, 0], [l - fF, 1], [fB, 1]], 4, sun(n[0] * 0.6, n[1] * 0.6, 0.7));
        }
        // the roof
        quad([pt(fB, hw - ins, H), pt(l - fF, hw - ins, H), pt(l - fF, -(hw - ins), H), pt(fB, -(hw - ins), H)], [[fB, 0], [l - fF, 0], [l - fF, B.w - 2 * ins], [fB, B.w - 2 * ins]], 0, 1.06);
        // the two ends (u across from the left, v up) with their shoulders
        const endFace = (front) => {
          const a0 = front ? l : 0, sa = front ? l - sF : sB, ta = front ? l - fF : fB, dir = front ? 1 : -1;
          const cab = front ? cabF : cabB, f = cab ? 2 : (front || k < B.parts - 1) ? 3 : 8;
          const L = front ? hw : -hw;
          quad([pt(a0, L, 0), pt(a0, -L, 0), pt(sa, -L, top), pt(sa, L, top)], [[0, 0], [B.w, 0], [B.w, top], [0, top]], f, sun(ux * dir, uy * dir), l, B.w);
          quad([pt(sa, L, top), pt(sa, -L, top), pt(ta, -(front ? hw - ins : -(hw - ins)), H), pt(ta, front ? hw - ins : -(hw - ins), H)], [[0, 0], [B.w, 0], [B.w, 1], [0, 1]], 4, sun(ux * dir * 0.6, uy * dir * 0.6, 0.7));
        };
        endFace(true); endFace(false);
        // the bellows to the next part, in the gap behind this one
        if (k < B.parts - 1) {
          const g = gap + 0.1, bw = hw - 0.18, bz = H - 0.45;
          for (const side of [1, -1]) quad([pt(-g, side * bw, 0.25), pt(0.05, side * bw, 0.25), pt(0.05, side * bw, bz), pt(-g, side * bw, bz)], [[0, 0], [g, 0], [g, bz], [0, bz]], 5, sun(nL[0] * side, nL[1] * side) * 0.9);
          quad([pt(-g, bw, bz), pt(0.05, bw, bz), pt(0.05, -bw, bz), pt(-g, -bw, bz)], [[0, 0], [g, 0], [g, 1], [0, 1]], 5, 1);
        }
      }
    }
  }
  function drawModels(matrix, which) {
    if (!built) { buildModels(matrix); built = true; }
    gl.useProgram(progBox.p);
    gl.uniformMatrix4fv(progBox.u.u_matrix, false, matrix);
    if (signCanvas) {
      gl.activeTexture(gl.TEXTURE1);
      if (!signTex) {
        signTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, signTex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      } else gl.bindTexture(gl.TEXTURE_2D, signTex);
      if (signDirty) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signCanvas); signDirty = false; }
      gl.uniform1i(progBox.u.u_sign, 1);
      gl.activeTexture(gl.TEXTURE0);
    }
    const pass = (M, ghostly) => {
      if (!M.m) return;
      upload(M.v.subarray(0, M.n), M.ix.subarray(0, M.m));
      attrib(progBox, "a_pos", 3, 16, 0); attrib(progBox, "a_uv", 2, 16, 3); attrib(progBox, "a_face", 4, 16, 5);
      attrib(progBox, "a_body", 3, 16, 9); attrib(progBox, "a_stripe", 3, 16, 12); attrib(progBox, "a_shade", 1, 16, 15);
      gl.uniform1f(progBox.u.u_ghost, ghostly ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, M.m, gl.UNSIGNED_INT, 0);
    };
    if (which === "ghost") {
      // in a tunnel: faint, through everything
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pass(ghost, true);
    } else {
      // a U-Bahn hidden by a building (a station hall, a covered stretch): its outline where a building stands in
      // front of it, as in a tunnel. Drawn before the trains themselves, against the buildings' depth alone (after
      // them, a train's own far side would count as hidden behind its near side and veil it in its line's colour)
      if (xray.m) {
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.GREATER); gl.depthMask(false);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        pass(xray, true);
      }
      // on the street: solid, tested against the depth the buildings left, so a house in front hides them
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      pass(solid, false);
    }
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
    if (loc < 0) return;
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
  }

  /* ---------- the badges: every vehicle as its line's badge (71, D, U3, 13A), drawn on the GPU from one picture of all
     badges, so hundreds cost no more than a few. Far out, where they would pile up, a badge only takes a free spot,
     the U-Bahn first, then trams, then buses ---------- */
  const ATLAS_H = 40, atlas = new Map();
  let atlasTex = null, atlasW = 1, atlasH = 1;
  function buildAtlas() {
    const lines = [...new Set(P.map((p) => p.line + "|" + p.hex))];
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
  let fadeAt = performance.now();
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
    const scale = z < 14 ? 0.42 : z < 15.5 ? 0.48 : 0.52, lift = z >= MODELS_FROM ? 20 : 0;
    if (!map.isMoving() || now - keepAt >= 150 || (z >= 15.5) !== (keepZ >= 15.5)) { declutter(z); keepAt = now; keepZ = z; }
    byKey.clear();
    for (const q of live) { byKey.set(q.key, q); if (!fade.has(q.key)) fade.set(q.key, { a: 0, q }); }
    shown.length = 0;
    let fading = false;
    for (const [key, f] of fade) {
      const q = byKey.get(key);
      if (q) f.q = q;
      const target = q && keep.has(key) ? 1 : 0;
      f.a += Math.max(-dt * 4, Math.min(dt * 4, target - f.a));
      if (f.a <= 0.01 && !q) { fade.delete(key); continue; }
      if (f.a > 0.01) { shown.push(f); if (f.a < 0.99) fading = true; }
    }
    if (fading) map.triggerRepaint();
    const count = shown.length;
    if (bv.length < count * 28) bv = new Float32Array(Math.max(count * 28, bv.length * 2));
    const v = bv, ox = origin[0], oy = origin[1];
    for (let n = 0; n < count; n++) {
      const f = shown[n], q = f.q, p = P[q.pi], at = atlas.get(p.line + "|" + p.hex);
      // (the map's own Mercator x and y of the place, without making an object for it)
      const mx = (180 + q.x) / 360 - ox, my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (q.y * Math.PI) / 360))) / 360 - oy;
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
    gl.uniformMatrix4fv(progTag.u.u_matrix, false, matrix);
    gl.uniform2f(progTag.u.u_px, 2 * devicePixelRatio / gl.drawingBufferWidth, 2 * devicePixelRatio / gl.drawingBufferHeight);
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
    const bit = 1 << day;
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (!sameLine(p, line)) continue;
      const dest = words(p.dest);
      if (goal.length && !dest.some((w) => goal.includes(w))) continue;
      // its stop at this station: the nearest one on the course within 300 m
      let k = -1, kd = 300;
      p.s.forEach((st, i) => { const d = Math.hypot((T.stops[st][1] - pos[0]) * kx, (T.stops[st][2] - pos[1]) * ky); if (d < kd) { kd = d; k = i; } });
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
    const stops = p.s.map((s, i) => ({ id: s, name: T.stops[s][0], sec: q.t0 + p.o[i], past: i <= q.k, pos: p.g[p.gi[i]] || [T.stops[s][1], T.stops[s][2]] }));
    onTap({ line: p.line, kind: p.kind, colour: p.hex, towards: stops[stops.length - 1].name, stops, shape: p.g, pos: [q.x, q.y], live: q.live || q.rt, key: q.key, k: q.k, t0: q.t0 });
  }
  // the dots and models are drawn, not elements: a click finds the nearest one within a finger's width
  // a tap counts anywhere on a vehicle: on its badge (where it is drawn, lifted above a model close up) or anywhere along
  // its body from front to back, with a finger's width around it
  function hit(point) {
    const z = map.getZoom();
    if (!on || z < 13) return false;
    const reach = matchMedia("(pointer: coarse)").matches ? 26 : 16, lift = z >= MODELS_FROM ? 20 : 0;
    let best = null, bd = reach;
    for (const q of z < 15.5 ? shown.filter((f) => f.a > 0.5 && live.includes(f.q)).map((f) => f.q) : live) {
      const p = P[q.pi], B = BODY[p.kind] || BODY.bus, f = map.project([q.x, q.y]);
      // the badge
      let d = Math.hypot(f.x - point.x, f.y - lift - point.y);
      // the body: the line from its front to its back along the track (its place is its middle)
      if (z >= 15) {
        const half = B.parts * B.len / 2, [ax, ay] = trackAt(p, q.along + half), [bx, by] = trackAt(p, q.along - half);
        const a = map.project([ax, ay]), b = map.project([bx, by]);
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / l2)) : 0;
        d = Math.min(d, Math.hypot(a.x + dx * t - point.x, a.y + dy * t - point.y));
      }
      if (d < bd) { bd = d; best = q; }
    }
    if (best) tap(best);
    return !!best;
  }

  let lastInput = performance.now();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, () => { lastInput = performance.now(); map.triggerRepaint(); });
  // (moved to another part of the map: its vehicles are new in view, asked for 20 s after the last reading, see
  // refreshLive; no reading of its own for every move, each is a request against the day's limit)
  // back in front: draw again (no frames are asked for while the page is hidden)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) map.triggerRepaint(); });
  // for the browser tests (?test): where the vehicles in view are
  if (new URLSearchParams(location.search).has("test")) window.__vehicles = () => live.map((q) => ({ x: q.x, y: q.y, line: P[q.pi].line, under: q.under, lift: q.under ? 0 : liftAt(P[q.pi], q.along), live: q.live, key: q.key, last: q.k >= P[q.pi].s.length - 2, kind: P[q.pi].kind, along: q.along, tgt: q.tgt, pi: q.pi, k: q.k, t0: q.t0, late: q.late || 0, held: !!lateness.get(q.key)?.held, eff: lateness.get(q.key)?.eff, hd: shapeAt(P[q.pi], q.along).slice(2), to: T.stops[P[q.pi].s[P[q.pi].s.length - 1]][0], len: P[q.pi].cum[P[q.pi].cum.length - 1] }));
  map.triggerRepaint();
  // a vehicle as it is drawn, or, when it is not drawn (out of view, or the map zoomed out below the vehicles),
  // worked out from the timetable and its known lateness: a ride and its announcements go on wherever the person looks
  function pose(key) {
    const q = live.find((x) => x.key === key);
    if (q) return q;
    const pi = Math.floor(key / 1e6), j = Math.floor((key % 1e6) / 8), d = key % 8, p = P[pi];
    if (!p || j >= p.starts.length) return null;
    const { day, sec } = clock(), t = d === day ? sec : sec + 86400, L = lateness.get(key), late = L ? L.eff ?? L.sec ?? 0 : 0;
    const run = t - p.starts[j] - late;
    if (run < 0 || run > p.span) return null;
    const along = alongAt(p, run);
    let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= run) k++;
    return { pi, along, k, under: underAt(p, along), t0: p.starts[j] - (t - sec) + late, late, live: !!L && !L.plan, rt: !!L && !L.plan, wl: L?.wl };
  }
  return {
    hit,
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
    nextAt,
    hasLine: (line) => P.some((p) => sameLine(p, line)),
    // a trip's key from a shared link names this line towards this destination (after a new timetable the same
    // number can be another line's trip, or none)
    isTrip(key, line, towards) {
      if (!Number.isInteger(key) || key < 0) return false;
      const p = P[Math.floor(key / 1e6)], j = Math.floor((key % 1e6) / 8), d = key % 8, { day } = clock();
      if (!p || j >= p.starts.length || !sameLine(p, line)) return false;
      // (today's trip, or yesterday's still out after midnight, and running on that day)
      if ((d !== day && d !== (day + 6) % 7) || !(p.t[j][1] & (1 << d))) return false;
      const goal = words(towards);
      return !goal.length || words(p.dest).some((w) => goal.includes(w));
    },
    // the trip a vehicle went on as after turning at its terminus (its key), once it has left as that
    turnedInto(key) { const t = turnOf.get(key); return t?.gone ? t.key : null; },
    // where a vehicle is drawn now (its middle); not drawn (out of view, or its real time still asked for): where
    // the timetable has it, as late as it is known to run
    where(key) {
      const q = live.find((x) => x.key === key);
      if (q) return [q.x, q.y];
      const pi = Math.floor(key / 1e6), j = Math.floor((key % 1e6) / 8), d = key % 8, p = P[pi];
      if (!p || j >= p.starts.length) return null;
      const { day, sec } = clock(), t = d === day ? sec : sec + 86400, L = lateness.get(key);
      const run = t - p.starts[j] - (L ? L.eff ?? L.sec ?? 0 : 0);
      if (run < 0 || run > p.span) return null;
      const [x, y] = shapeAt(p, alongAt(p, run));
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
    // the driver's view of a vehicle: just ahead of its front, at the height of a driver's eyes (on a viaduct up on
    // it), looking along the line 30 m ahead
    ride(key) {
      const q = pose(key);
      if (!q) return null;
      const p = P[q.pi], B = BODY[p.kind] || BODY.bus, gap = p.kind === "metro" ? 0.9 : 0.35;
      const front = q.along + (B.parts * B.len + (B.parts - 1) * gap) / 2;
      const [x, y] = trackAt(p, front + 0.8), [ax, ay] = trackAt(p, front + 30);
      return { lng: x, lat: y, alt: (q.under ? 0 : liftAt(p, front)) + (p.kind === "bus" ? 2.3 : 2.7),
               bearing: (Math.atan2((ax - x) * kx, (ay - y) * ky) * 180) / Math.PI, under: q.under };
    },
    state(key) {
      const q = pose(key); return q && { k: q.k, t0: q.t0, live: q.live || q.rt, late: q.late || 0, wl: q.wl };
    },
  };
}

/* ---------- shaders ---------- */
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
const BOX_VS = `#version 300 es
uniform mat4 u_matrix; in vec3 a_pos; in vec2 a_uv; in vec4 a_face; in vec3 a_body; in vec3 a_stripe; in float a_shade;
out vec2 v_uv; flat out vec4 v_face; out vec3 v_body; out vec3 v_stripe; out float v_shade;
void main() { v_uv = a_uv; v_face = a_face; v_body = a_body; v_stripe = a_stripe; v_shade = a_shade; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
// the painting, in metres on each face, after the real vehicles: windows in a dark band with thin pillars, doors
// with their glass and a seam, a black skirt, on the bus its wheels; the cab with its leaning windscreen, the amber
// destination display, headlights, on the tail red lights; the roof in the second colour with its air unit (and on a
// tram the pantograph); all edges smoothed, so no zoom shows pixels
//   faces: 0 roof, 1 left side, 7 right side, 2 cab, 3 inner end, 8 tail, 4 shoulder, 5 bellows
//   flags: 2 first part, 4 last part, 8 pantograph, 16 x kind (0 tram, 1 U-Bahn, 2 train, 3 bus), 64 x part
const BOX_FS = `#version 300 es
precision highp float; uniform float u_ghost; uniform sampler2D u_sign;
in vec2 v_uv; flat in vec4 v_face; in vec3 v_body; in vec3 v_stripe; in float v_shade; out vec4 o;
float band(float x, float a, float b) { float w = fwidth(x) * 1.2 + 1e-4; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
float disc(vec2 p, float r) { float d = length(p), w = fwidth(d) + 1e-4; return 1.0 - smoothstep(r - w, r + w, d); }
vec3 glassAt(float h, float top) { return mix(vec3(0.06, 0.09, 0.13), vec3(0.30, 0.38, 0.48), smoothstep(top - 0.9, top, h) * 0.55); }
void main() {
  float f = v_face.x, u = v_uv.x, h = v_uv.y, flags = mod(v_face.y, 512.0), len = v_face.z, wid = v_face.w;
  float sgn = floor(v_face.y / 512.0) - 1.0;   // the destination display's slot (-1: none)
  vec3 body = v_body;
  if (f > 8.5 && f < 9.5 && u_ghost < 0.5) { o = vec4(v_body * v_shade, 1.0); return; }   // a plain face (the ramps)
  if (u_ghost > 0.5) {
    // in a tunnel: the part's outline in its line's colour over a faint fill, as if seen through the ground
    float L = v_stripe.x, W = v_stripe.y;
    float d = min(min(u, L - u), min(h, W - h)), w = fwidth(d) + 0.04;
    float edge = 1.0 - smoothstep(0.32, 0.32 + w, d);
    o = vec4(mix(body, vec3(1.0), 0.25), 1.0) * mix(0.2, 0.95, edge);
    return;
  }
  float kind = mod(floor(flags / 16.0), 4.0), part = floor(flags / 64.0);
  bool panto = mod(floor(flags / 8.0), 2.0) > 0.5;
  bool tram = kind < 0.5, metro = abs(kind - 1.0) < 0.5, rail = abs(kind - 2.0) < 0.5, bus = kind > 2.5;
  vec3 acc = v_stripe, ink = vec3(0.04, 0.045, 0.055), frame = vec3(0.10, 0.11, 0.12), amber = vec3(1.0, 0.62, 0.12);
  vec3 roofc = metro ? body * 0.94 : acc;
  // window band per vehicle (bottom, top) and the side's height
  vec2 wb = tram ? vec2(1.0, 2.55) : bus ? vec2(1.1, 2.45) : metro ? vec2(1.2, 2.45) : vec2(1.35, 2.7);
  vec3 c = body;
  if (f > 0.5 && f < 1.5 || f > 6.5) {
    bool right = f > 6.5;
    // a gentle light from above, darker towards the street
    c = body * mix(0.86, 1.04, smoothstep(0.0, 3.0, h));
    if (metro) c = mix(c, c * 1.08, band(fract(u * 0.7), 0.0, 0.5) * 0.25);           // the aluminium's ribs
    // the window band: grey-black on trams and buses, glass between thin pillars. On a tram (as on Vienna's
    // Flexity and ULF: red, grey-black and white) it runs as one anthracite band the whole length, from just
    // above the floor to under the roof, the doors in it
    vec3 anth = vec3(0.15, 0.155, 0.165);
    float bandOn = tram ? band(h, 0.9, 2.76) : band(h, wb.x - 0.08, wb.y + 0.08);
    c = mix(c, tram ? anth : frame, bandOn);
    float pill = tram ? 1.55 : bus ? 1.45 : metro ? 1.55 : 1.8;
    float win = band(h, wb.x, wb.y) * (1.0 - band(fract(u / pill), 0.0, tram ? 0.035 : 0.06));
    c = mix(c, glassAt(h, wb.y), win);
    if (metro || rail) c = mix(c, acc, band(h, wb.x - 0.42, wb.x - 0.26));              // the red line
    // doors: trams and buses on the right side only, the U-Bahn and trains on both
    float door = 0.0, dw = 1.3, dc = -10.0;
    if (tram && right && mod(part, 2.0) < 0.5) dc = len * 0.5;
    if (bus && right) { float a = abs(u - (len - 1.9)), b2 = abs(u - len * 0.47), c3 = abs(u - 2.5), m = min(a, min(b2, c3)); dc = a <= m ? len - 1.9 : b2 <= m ? len * 0.47 : 2.5; dw = 1.2; }
    if (metro) { float a = len * 0.2, b2 = len * 0.5, c3 = len * 0.8; dc = abs(u - a) < abs(u - b2) ? a : (abs(u - b2) < abs(u - c3) ? b2 : c3); }
    if (rail) dc = abs(u - len * 0.25) < abs(u - len * 0.75) ? len * 0.25 : len * 0.75;
    float dd = abs(u - dc), dtop = wb.y + 0.12;
    if (dd < dw * 0.5 + 0.06 && h < dtop + 0.02) {
      float outer = band(dd, -1.0, dw * 0.5) * band(h, 0.18, dtop);
      c = mix(c, metro ? body * 0.82 : tram ? anth : frame, outer);
      float pane = band(dd, 0.06, dw * 0.5 - 0.08) * band(h, metro ? wb.x : 0.55, dtop - 0.1);
      c = mix(c, glassAt(h, dtop), pane);
      c = mix(c, ink, band(dd, -1.0, 0.025) * band(h, 0.18, dtop));                   // the seam between the leaves
    }
    // the skirt, and on the bus its wheels in their arches
    c = mix(c, ink * 1.6, band(h, -1.0, tram ? 0.22 : bus ? 0.3 : 0.55));
    if (bus) {
      for (int i = 0; i < 2; i++) {
        vec2 w = vec2(u - (i == 0 ? len - 2.75 : 3.3), h - 0.5);
        c = mix(c, c * 0.35, disc(w, 0.66));
        c = mix(c, vec3(0.06), disc(w, 0.5));
        c = mix(c, vec3(0.55, 0.57, 0.6), disc(w, 0.24));
      }
    }
    if (metro || rail || tram) {
      // the bogies under the floor
      for (int i = 0; i < 2; i++) { float x = i == 0 ? len * 0.18 : len * 0.82; c = mix(c, vec3(0.08), band(u, x - 1.1, x + 1.1) * band(h, -1.0, tram ? 0.3 : 0.75)); }
    }
  } else if (f > 3.5 && f < 4.5) {   // the rounded shoulder
    c = (bus ? mix(body, roofc, smoothstep(0.3, 0.7, h)) : roofc) * mix(0.92, 1.02, h);
  } else if (f < 0.5) {              // the roof seen from above
    c = roofc * 0.96;
    float unit = band(u, len * 0.5 - (bus ? 2.2 : 1.1), len * 0.5 + (bus ? 2.2 : 1.1)) * band(h, wid * 0.12, wid * 0.62);
    c = mix(c, mix(roofc, vec3(0.62, 0.64, 0.67), 0.6), unit);
    c = mix(c, vec3(0.40, 0.42, 0.45), unit * band(fract(u * 2.5), 0.0, 0.12));
    if (bus) c = mix(c, vec3(0.25, 0.27, 0.30), band(u, 1.0, 1.8) * band(h, wid * 0.3, wid * 0.5));   // the hatch
    if (panto) {
      float x0 = len * 0.45;
      float arm = band(u, x0 - 0.05, x0 + 0.05) + band(u, x0 + 1.1, x0 + 1.2);
      float bar = band(h, wid * 0.12, wid * 0.62) * band(u, x0, x0 + 1.2);
      c = mix(c, vec3(0.14, 0.15, 0.17), clamp(arm * band(h, wid * 0.12, wid * 0.62) + bar * band(fract(h * 3.0), 0.0, 0.25), 0.0, 1.0));
    }
  } else if (f > 1.5 && f < 2.5) {   // the cab: windscreen, display, lights
    vec3 mask = metro || rail ? ink : body;
    c = mask * mix(0.85, 1.05, smoothstep(0.0, 2.5, h));
    if (tram) c = mix(c, frame, band(h, 0.95, 9.0) * band(u, 0.08, wid - 0.08));     // the black frame round the glass
    float ws0 = bus ? 0.95 : tram ? 1.05 : 1.15;
    float screen = band(h, ws0, 2.62 + (bus ? 0.0 : 0.25)) * band(u, 0.16, wid - 0.16);
    c = mix(c, glassAt(h, 2.9) + vec3(0.04), screen);
    // the destination display along the top of the glass: the line and where it goes (amber dots where none is set)
    float h0 = 2.33 + (bus ? 0.0 : 0.25), h1 = 2.6 + (bus ? 0.0 : 0.25), u0 = 0.35, u1 = wid - 0.35;
    float disp = band(h, h0, h1) * band(u, u0, u1);
    if (sgn >= 0.0) {
      // (u runs across the face from the vehicle's left, which is the right as you look at it: read the other way)
      vec2 st = vec2(1.0 - clamp((u - u0) / (u1 - u0), 0.0, 1.0), clamp((h1 - h) / (h1 - h0), 0.0, 1.0));
      vec2 at = vec2((mod(sgn, 2.0) + st.x) / 2.0, (floor(sgn / 2.0) + st.y) / 32.0);
      float led = 0.78 + 0.22 * step(0.3, fract(st.x * 256.0 / 2.0)) * step(0.3, fract(st.y * 32.0 / 2.0));
      c = mix(c, texture(u_sign, at).rgb * led, disp);
    } else {
      float dots = step(0.35, fract(u * 18.0)) * step(0.35, fract(h * 18.0));
      c = mix(c, mix(amber * 0.35, amber, dots), disp);
    }
    // headlights low at both corners, a bumper below
    float hl = band(h, bus ? 0.45 : 0.62, bus ? 0.68 : 0.86) * (band(u, 0.18, 0.62) + band(u, wid - 0.62, wid - 0.18));
    c = mix(c, vec3(1.0, 0.97, 0.88), hl);
    c = mix(c, ink * 1.5, band(h, -1.0, bus ? 0.3 : 0.22));
    if (metro || rail) c = mix(c, acc, band(h, 0.95, 1.05) * band(u, 0.1, wid - 0.1));
  } else if (f > 7.5) {              // the tail: a window, red lights, on the bus the engine grille
    c = body * mix(0.85, 1.02, smoothstep(0.0, 2.5, h));
    c = mix(c, glassAt(h, 2.6), band(h, bus ? 1.75 : 1.2, 2.55) * band(u, 0.3, wid - 0.3));
    float tl = band(h, 0.55, bus ? 1.35 : 0.95) * (band(u, 0.1, 0.32) + band(u, wid - 0.32, wid - 0.1));
    c = mix(c, vec3(0.85, 0.06, 0.06), tl);
    if (bus) c = mix(c, ink * 1.4, band(h, 0.35, 1.05) * band(u, 0.6, wid - 0.6) * (0.6 + 0.4 * step(0.5, fract(h * 9.0))));
    c = mix(c, ink * 1.5, band(h, -1.0, 0.3));
  } else if (f > 4.5 && f < 5.5) {   // the bellows: dark folds
    c = mix(ink * 1.4, ink * 2.6, step(0.5, fract(u * 14.0)));
  } else {                           // an inner end, mostly hidden by the bellows
    c = body * 0.55;
  }
  o = vec4(c * v_shade, 1.0);
}`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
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
