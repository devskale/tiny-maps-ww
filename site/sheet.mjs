/* ---------- phone sheets: they glide like a phone's own sheets (Bogen "tiny vienna", page "Sheets motion") ----------
   The place, vehicle and aircraft card (peek, half, full), the route planner (half, full) and the settings (open) are
   sheets at the bottom of a phone. They only ever move with translate, on the graphics card: a change of state sets
   the taller of the two heights once, slides the sheet, and takes the final height in the frame it arrives (growing:
   at once, the sheet starting that much lower). The finger moves the sheet over all its states, with some resistance
   past the tallest; letting go glides on at the finger's speed to the nearest state, or after a flick to the next one
   in its direction. Content that arrives while it is open (a flight, departures, a route's legs) slides it up instead
   of making it jump. Opening slides it in from below, closing out (the display flip waits for that, app.css). The
   sticky buttons at a card's bottom edge stay on the screen's bottom edge between half and full. Reduced motion: every
   state at once, the finger still moves the sheet while it is down */
export const SHEET_EASE = "cubic-bezier(.32, .72, 0, 1)";
export const sheetPhone = matchMedia("(max-width: 640px)");
export const sheetStill = matchMedia("(prefers-reduced-motion: reduce)");
// by distance: 260 ms for a short way, 500 ms for most of the screen
export const sheetMs = (d) => Math.round(Math.min(500, Math.max(260, 240 + 0.45 * Math.abs(d))));
// after a flick: the curve starts at 2.25 times its mean speed, so this duration starts the glide at the finger's speed
export const flickMs = (d, v) => Math.round(Math.min(500, Math.max(180, (2.25 * Math.abs(d)) / Math.max(0.05, Math.abs(v)))));
const rubber = (x, h) => (1 - 1 / ((x * 0.55) / Math.max(1, h) + 1)) * h;
const sheetY = (el) => { const m = /\S+\s+(-?[\d.]+)px/.exec(getComputedStyle(el).translate || ""); return m ? +m[1] : 0; };
export function makeSheet(el, { states, close, get, set }) {
  const s = { el, states, close, get, set, anims: [], busy: false, lastH: 0, shown: !el.hidden, v: 0, visibleH: null };
  // the buttons stuck to a card's bottom edge (the route, the ride row), as they are drawn now
  s.docks = () => [...el.querySelectorAll(".card-ride-row, #cardRoute")].filter((d) => d.offsetParent && getComputedStyle(d).position === "sticky");
  s.k = () => el.getBoundingClientRect().height / (el.offsetHeight || 1) || 1;   // (the text size zooms the sheet)
  s.below = () => [...el.children].filter((x) => x.offsetParent && !x.matches(".card-head, .card-ride-row, #cardRoute"));
  s.scrolls = () => [el, ...el.querySelectorAll(".trip-legs")].some((x) => x.scrollHeight > x.clientHeight + 4);
  // about to close (before its content is cleared): the height it shows now is kept for the slide out
  s.leaving = () => { if (!el.hidden && s.visibleH == null && el.offsetHeight) s.visibleH = el.offsetHeight - (s.anims.length ? sheetY(el) : parseFloat(el.style.translate?.split(" ")[1]) || 0); };
  el._sheet = s;
  // where it is now, also half-way through a glide: the glide stops there, the sheet stays put
  s.grab = () => {
    let off = s.anims.length ? sheetY(el) : parseFloat(el.style.translate?.split(" ")[1]) || 0;
    const docks = s.docks().map((d) => [d, s.anims.length ? sheetY(d) : parseFloat(d.style.translate?.split(" ")[1]) || 0]);
    for (const a of s.anims) a.cancel();
    s.anims = []; el._sheetTop = null;
    // (caught in the glide of a shorter content: its own height again, as far down as it looked)
    if (s.frozen) { const seen = el.offsetHeight - off; el.style.height = el.style.maxHeight = ""; s.frozen = false; s.busy = false; off = Math.max(0, el.offsetHeight - seen); for (const d of docks) d[1] = 0; }
    el.style.translate = off ? `0 ${off}px` : "";
    for (const [d, c] of docks) d.style.translate = c ? `0 ${c}px` : "";
    return off;
  };
  // each state's height, and how far each bottom button sits above the sheet's bottom edge in it (layouts, once)
  s.measure = () => {
    const was = s.get(), out = {}, base = el.getBoundingClientRect(), k = s.k();
    const docks = s.docks(), dc = docks.map((d) => d.style.translate);
    for (const d of docks) d.style.translate = "";
    for (const st of s.states) {
      s.set(st);
      const r = el.getBoundingClientRect();
      out[st] = { h: el.offsetHeight, d: docks.map((d) => (r.bottom - d.getBoundingClientRect().bottom) / k) };
    }
    docks.forEach((d, i) => { d.style.translate = dc[i]; });
    s.set(was);
    return { H: out, docks, bottom: base.bottom, k };
  };
  // ready to move: the tallest state's height, the sheet as far down as it looks now. Offsets per state from there
  s.begin = () => {
    s.busy = true;
    const from = s.get(), off = s.grab();
    el._sheetTop = el.getBoundingClientRect().top;   // (the map below keeps its padding while the finger moves the sheet)
    const m = s.measure(), L = s.states[0], hL = m.H[L].h;
    const docksNow = m.docks.map((d) => parseFloat(d.style.translate?.split(" ")[1]) || 0);
    const visible = m.H[from].h - off;
    const snaps = {};
    for (const st of s.states) snaps[st] = hL - m.H[st].h;
    snaps.closed = hL + 16;
    s.set(L);
    const g = { m, L, hL, snaps, from, bottom: m.bottom - off * m.k, off: hL - visible };
    // the bottom buttons: on the screen's bottom edge between half and full (as they are in either), below half
    // they go down with the sheet. y: how far above the screen's bottom edge, c: their own shift for that
    const half = s.states.includes("half") ? "half" : null;
    g.dockC = (i, o) => {
      if (!half) return 0;
      const yF = m.H[L].d[i], yH = m.H[half].d[i], sh = snaps[half];
      const y = o <= sh ? yF + (yH - yF) * (sh > 0 ? Math.max(0, o) / sh : 1) : yH - (o - sh);
      return yF - o - y;
    };
    // (from peek the buttons were hidden: they come with the sheet. Otherwise from where they are on screen now)
    g.dock0 = m.docks.map((d, i) => (from === "peek" ? g.dockC(i, g.off) : m.H[L].d[i] - g.off - (m.H[from].d[i] - off - docksNow[i])));
    s.place(g, g.off, g.dock0);
    // (out of its title only: what was hidden under it fades in rather than appearing in one frame)
    if (from === "peek" && !sheetStill.matches && el.animate) for (const x of s.below()) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return g;
  };
  s.place = (g, o, dk) => {
    el.style.translate = `0 ${o}px`;
    g.m.docks.forEach((d, i) => { const c = dk ? dk[i] : g.dockC(i, o); d.style.translate = c ? `0 ${c}px` : ""; });
  };
  // glide from offset o (in the tallest state's height) to a state, at the finger's speed v (px/ms, + is down)
  s.settle = (g, o, target, v = 0) => {
    if (target === "closed") { s.v = v; s.busy = false; s.leaving(); s.close(); return; }
    const end = g.snaps[target], d = end - o;
    const done = () => {
      for (const a of s.anims) a.cancel();
      s.anims = [];
      s.set(target); el.style.translate = "";
      for (const dd of g.m.docks) dd.style.translate = "";
      s.busy = false; s.lastH = el.offsetHeight;
    };
    el._sheetTop = null;
    if (sheetStill.matches || !el.animate || Math.abs(d) < 0.5) { done(); return; }
    const ms = v && Math.sign(v) === Math.sign(d) && Math.abs(v) > 0.05 ? flickMs(d, v) : sheetMs(d);
    const opt = { duration: ms, easing: SHEET_EASE, fill: "forwards" };
    s.anims = [el.animate([{ translate: `0 ${o}px` }, { translate: `0 ${end}px` }], opt)];
    g.m.docks.forEach((dd, i) => {
      const c0 = parseFloat(dd.style.translate?.split(" ")[1]) || 0, c1 = g.dockC(i, end);
      if (Math.abs(c1 - c0) > 0.5) s.anims.push(dd.animate([{ translate: `0 ${c0}px` }, { translate: `0 ${c1}px` }], opt));
    });
    // (folding to its title: what goes under it fades out on the way, the last frame hides nothing that still shows)
    if (target === "peek") for (const x of s.below()) s.anims.push(x.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], opt));
    const a = s.anims[0];
    a.onfinish = () => { if (s.anims[0] === a) done(); };
  };
  // shorter content (departures that left, the line card's stops folded away while riding): the sheet keeps its
  // height h0 for a glide down by what went, the bottom buttons on the screen's bottom edge, and takes the new height
  // in the frame it arrives
  s.shrink = (off, h0, d) => {
    el.style.maxHeight = "none"; el.style.height = h0 + "px"; s.frozen = true; s.busy = true;
    const docks = s.get() === "peek" ? [] : s.docks(), opt = { duration: sheetMs(d), easing: SHEET_EASE, fill: "forwards" };
    s.anims = [el.animate([{ translate: `0 ${off}px` }, { translate: `0 ${off + d}px` }], opt), ...docks.map((x) => x.animate([{ translate: "0 0" }, { translate: `0 ${-d}px` }], opt))];
    const a = s.anims[0];
    a.onfinish = () => {
      if (s.anims[0] !== a) return;
      for (const x of s.anims) x.cancel();
      s.anims = []; el.style.height = el.style.maxHeight = ""; el.style.translate = off ? `0 ${off}px` : ""; s.frozen = false;
      s.busy = false; s.lastH = el.offsetHeight;
    };
  };
  // its content changed by code: taller, it slides up (the ResizeObserver below), shorter as above
  s.change = (fn) => {
    if (!sheetPhone.matches || sheetStill.matches || el.hidden || !el.animate) { fn(); return; }
    const off = s.grab(), h0 = el.offsetHeight;
    s.busy = true; fn();
    const d = h0 - el.offsetHeight;
    s.busy = false;
    if (d <= 2) { s.lastH = h0; return; }
    s.shrink(off, h0, d);
  };
  // a change of state from code or a tap
  s.go = (target) => {
    if (target === "closed") { s.leaving(); s.close(); return; }
    if (!sheetPhone.matches || el.hidden || sheetStill.matches) { s.grab(); s.set(target); return; }
    const g = s.begin();
    s.settle(g, g.off, target);
  };
  // opened and closed (the hidden attribute, set by whatever opens or closes it): slides in from below, out down
  new MutationObserver(() => {
    const shown = !el.hidden, keep = s.visibleH;
    s.visibleH = null;
    if (shown === s.shown) return;
    s.shown = shown;
    if (shown) {
      for (const a of s.anims) a.cancel();
      s.anims = []; s.busy = false; el.style.translate = el.style.height = el.style.maxHeight = ""; el._sheetTop = null; s.frozen = false;
      for (const d of s.docks()) d.style.translate = "";
      s.lastH = el.offsetHeight;
      if (!sheetPhone.matches || sheetStill.matches || !el.animate) return;
      const h = s.lastH + 16;
      const a = el.animate([{ translate: `0 ${h}px` }, { translate: "0 0" }], { duration: sheetMs(h), easing: SHEET_EASE });
      s.anims = [a];
      a.onfinish = () => { if (s.anims[0] === a) s.anims = []; };
      return;
    }
    // (still drawn for the glide out: app.css keeps it until the display flip half a second later)
    let off = s.grab();
    const v = s.v;
    s.v = 0; el._sheetTop = null; s.busy = false; s.dragging = false;
    for (const d of s.docks()) d.style.translate = "";
    if (!sheetPhone.matches || sheetStill.matches || !el.animate || getComputedStyle(el).display === "none") { el.style.translate = ""; return; }
    // (its content was cleared as it closed: it keeps the height it showed, and slides down from where it was)
    if (keep > 0) { el.style.maxHeight = "none"; el.style.height = keep + "px"; off = 0; el.style.translate = ""; }
    const end = el.offsetHeight + 16, d = end - off;
    if (d <= 0) return;
    const a = el.animate([{ translate: `0 ${off}px` }, { translate: `0 ${end}px` }], { duration: v > 0.05 ? flickMs(d, v) : sheetMs(d), easing: SHEET_EASE, fill: "forwards" });
    s.anims = [a];
    a.onfinish = () => { if (s.anims[0] === a) { el.style.translate = `0 ${end}px`; a.cancel(); s.anims = []; } };
  }).observe(el, { attributes: true, attributeFilter: ["hidden"] });
  // content that came in while open: the sheet slides up by what was added (and the buttons stay on the bottom edge);
  // content that went: it glides down by that (s.shrink)
  new ResizeObserver(() => {
    const h = el.offsetHeight, dh = h - s.lastH;
    if (s.fixed || el.hidden || !h || s.busy || s.dragging || !sheetPhone.matches || sheetStill.matches || !el.animate || Math.abs(dh) <= 2 || !s.lastH) { if (!s.busy && !s.dragging) s.lastH = h; return; }
    if (dh < 0) { const h0 = s.lastH, off = s.grab(); s.shrink(off, h0, -dh); return; }
    s.lastH = h;
    const off = s.grab() + dh, docks = s.get() === "peek" ? [] : s.docks();
    const opt = { duration: sheetMs(dh), easing: SHEET_EASE };
    s.anims = [el.animate([{ translate: `0 ${off}px` }, { translate: "0 0" }], opt), ...docks.map((d) => d.animate([{ translate: `0 ${-dh}px` }, { translate: "0 0" }], opt))];
    el.style.translate = "";
    for (const d of docks) d.style.translate = "";
    const a = s.anims[0];
    a.onfinish = () => { if (s.anims[0] === a) s.anims = []; };
  }).observe(el);
  // the finger: from anywhere but a text field, once the content is at its top
  let y0 = null, x0 = 0, g = null, samples = [], mine = false;
  el.addEventListener("touchstart", (e) => {
    const inner = e.target.closest?.(".trip-legs, .card-body");
    g = null;
    if (!sheetPhone.matches || e.touches.length > 1 || e.target.closest?.("input, textarea, select") || el.scrollTop > 0 || inner?.scrollTop > 0) { y0 = null; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; samples = []; mine = false;
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    const y = e.touches[0].clientY, d = y - y0;
    if (!g) {
      const dx = Math.abs(e.touches[0].clientX - x0);
      if (dx > Math.abs(d) && dx > 4) { y0 = null; return; }
      // decided on the first move up or down (Safari lets a page keep its content from scrolling only then): a finger
      // going up grows the sheet while it has a taller state (its content does not scroll away under the finger); at
      // its tallest the content scrolls as usual, or the sheet stretches a little. Down it is the sheet's anyway
      if (d < 0 && !mine) {
        const st = s.get(), scrolls = s.scrolls(), grows = st !== s.states[0] && (st === "peek" || scrolls);
        if (!grows && scrolls) { y0 = null; return; }
      }
      if (d) mine = true;
      e.preventDefault();
      if (Math.abs(d) < 8) return;
      s.dragging = true;
      g = s.begin(); g.y0 = y0; g.base = g.off;   // (from where the finger went down: the sheet stays under it)
    }
    e.preventDefault();
    // (pulled past its tallest state it gives a little, at most 28 px, as a phone's own sheets do: before it could follow
    // the finger by up to its own height and come loose from the bottom of the screen)
    const raw = g.base + (y - g.y0) / g.m.k, o = raw < 0 ? -rubber(-raw, Math.min(g.hL, 28)) : raw;
    g.o = o;
    s.place(g, o);
    const t = e.timeStamp || performance.now();   // (when the finger was there, not when the page got to it)
    samples.push([t, o]);
    while (samples.length > 2 && t - samples[0][0] > 100) samples.shift();
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    if (!g) return;
    const gg = g; g = null; s.dragging = false;
    const o = gg.o ?? gg.off, [ta, oa] = samples[0] || [0, o], [tb, ob] = samples.at(-1) || [0, o];
    const v = tb - ta > 8 ? (ob - oa) / (tb - ta) : 0;
    // a flick (faster than 0.45 px/ms on the screen): the next state in its direction; otherwise the nearest
    // (two states of the same height, a short card's half and full: the smaller one)
    const order = [...s.states, "closed"].filter((st, i, a) => !a.slice(i + 1).some((b) => Math.abs(gg.snaps[b] - gg.snaps[st]) < 1)).sort((a, b) => gg.snaps[a] - gg.snaps[b]);
    // (where it would come to rest on its own, 100 ms of the finger's speed further, as a phone's sheet projects it)
    const p = o + v * 100, near = (list) => list.reduce((a, b) => (Math.abs(gg.snaps[b] - p) < Math.abs(gg.snaps[a] - p) ? b : a));
    let target = near(order);
    if (Math.abs(v * gg.m.k) > 0.45) {
      // a flick: the next state from where the finger began; carried more than 24 px past that one already, the
      // nearest to its projection beyond it (never back against the flick)
      const at = gg.snaps[gg.from], ahead = order.filter((st) => (v > 0 ? gg.snaps[st] > at + 1 : gg.snaps[st] < at - 1));
      const next = v > 0 ? ahead[0] : ahead.at(-1);
      target = !next ? (v > 0 ? order.at(-1) : order[0]) : (v > 0 ? o - gg.snaps[next] > 24 : gg.snaps[next] - o > 24) ? near(ahead) : next;
    }
    if (window.__tv) window.__sheetLast = { v, k: gg.m.k, o, target, snaps: gg.snaps };   // (?test: what the last release did)
    s.settle(gg, o, target, v);
  };
  el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
  return s;
}
