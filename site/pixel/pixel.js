// A small deep-zoom viewer: tiles at four sizes, the right size for the zoom, drawn with hard pixels.
const meta = await fetch("meta.json").then((r) => r.json());
const view = document.getElementById("view"), world = document.getElementById("world");
const full = meta.levels[0];
let scale = Math.max(innerWidth / full.w, innerHeight / full.h) * 1.6, x = 0, y = 0;
const clampScale = (s) => Math.min(6, Math.max(Math.min(innerWidth / full.w, innerHeight / full.h), s));
scale = clampScale(scale);
x = (innerWidth - full.w * scale) / 2; y = (innerHeight - full.h * scale) / 2;
const loaded = new Map();
function level() { let lv = 0; while (lv < meta.levels.length - 1 && scale * 2 ** (lv + 1) <= 1.0001) lv++; return lv; }
let shown = -1;
function render() {
  world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  const lv = level(), f = 2 ** lv, T = meta.tile, L = meta.levels[lv];
  const x0 = Math.max(0, Math.floor(-x / scale / f / T)), y0 = Math.max(0, Math.floor(-y / scale / f / T));
  const x1 = Math.min(Math.ceil(L.w / T) - 1, Math.floor((innerWidth - x) / scale / f / T));
  const y1 = Math.min(Math.ceil(L.h / T) - 1, Math.floor((innerHeight - y) / scale / f / T));
  if (lv !== shown) { for (const [k, el] of loaded) if (!k.startsWith(lv + "/")) el.style.display = "none"; shown = lv; }
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const k = `${lv}/${tx}_${ty}`;
    let el = loaded.get(k);
    if (!el) {
      el = new Image(); el.alt = ""; el.decoding = "async"; el.src = `tiles/${k}.png`;
      el.style.left = tx * T * f + "px"; el.style.top = ty * T * f + "px";
      el.style.width = Math.min(T, L.w - tx * T) * f + "px"; el.style.height = Math.min(T, L.h - ty * T) * f + "px";
      world.append(el); loaded.set(k, el);
    }
    el.style.display = "";
  }
  // keep finer tiles on top so a zoom-in sharpens instead of flickering
  for (const [k, el] of loaded) el.style.zIndex = String(10 - +k.split("/")[0]);
}
function zoomAt(f, cx, cy) {
  const s = clampScale(scale * f); f = s / scale;
  x = cx - (cx - x) * f; y = cy - (cy - y) * f; scale = s; render();
}
view.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
const pts = new Map();
let last = null;
view.addEventListener("pointerdown", (e) => { view.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
view.addEventListener("pointermove", (e) => {
  if (!pts.has(e.pointerId)) return;
  const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) { x += e.clientX - prev[0]; y += e.clientY - prev[1]; render(); }
  else if (pts.size === 2) {
    const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (last) zoomAt(d / last, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    last = d;
  }
});
const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) last = null; };
view.addEventListener("pointerup", up); view.addEventListener("pointercancel", up);
document.getElementById("zin").onclick = () => zoomAt(1.6, innerWidth / 2, innerHeight / 2);
document.getElementById("zout").onclick = () => zoomAt(1 / 1.6, innerWidth / 2, innerHeight / 2);
addEventListener("resize", render);
render();
