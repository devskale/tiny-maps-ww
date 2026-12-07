// German names said by the German voice inside another voice's sentence ("Next stop: Stephansplatz.",
// "Następny przystanek: Stephansplatz."). Shared by en.mjs and vits.mjs, so every language does it the same way: the
// German voice (tiny-voca-de, voca.mjs load()) is loaded alongside, each piece is made once and kept (the last 60),
// cut to 30 ms of silence at both ends, the German pieces brought to the loudness of the other voice's pieces, a
// quarter of a second before a German name and 0.14 s after it. Each language finds its own German names and gives
// the sentence here in pieces: [{ text, de }].
const TTS = new URL('./', import.meta.url).href;
// a little slower than the voice's own pace: announcements are heard while driving or riding, often with noise around
export const GERMAN_SPEED = 0.88;

// the German voice, loading at once; { de } once it is there (null if it failed: the names keep the other voice's
// sounds), { loading } to wait for it
export function germanVoice(Q) {
  const g = { de: null };
  g.loading = import(TTS + 'voca.mjs' + Q).then((m) => m.load()).then((v) => { g.de = v; }).catch((err) => console.warn('german voice', err));
  return g;
}
export const waitFor = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))]);

// the last 60 pieces made, newest last
const memory = new Map();
export function remembered(key) { const a = memory.get(key); if (a) { memory.delete(key); memory.set(key, a); } return a; }
export function remember(key, a) { memory.set(key, a); if (memory.size > 60) memory.delete(memory.keys().next().value); }

// silence at both ends cut to 30 ms, so the pieces of one sentence follow each other closely. "Silence" is below
// 0.012, or below 2 % of the piece's peak for a quiet voice (the Croatian one peaks near 0.3): a soft first "s" stays
export function trim(a, rate = 24000, floor = 0.012) {
  let peak = 0; for (const x of a) peak = Math.max(peak, Math.abs(x));
  floor = Math.min(floor, peak * 0.02);
  let i = 0, j = a.length - 1;
  while (i < j && Math.abs(a[i]) < floor) i++;
  while (j > i && Math.abs(a[j]) < floor) j--;
  const pad = Math.round(rate * 0.03);
  return a.subarray(Math.max(0, i - pad), Math.min(a.length, j + pad));
}
// the German voice speaks at 24 kHz; another rate (the Piper voices: 22.05 kHz) gets its samples by linear interpolation
function resample(a, from, to) {
  if (from === to) return a;
  const n = Math.round(a.length * to / from), out = new Float32Array(n), step = from / to;
  for (let i = 0; i < n; i++) { const x = i * step, k = Math.floor(x), f = x - k; out[i] = (a[k] ?? 0) * (1 - f) + (a[k + 1] ?? a[k] ?? 0) * f; }
  return out;
}
const rms = (a) => { let t = 0; for (const x of a) t += x * x; return Math.sqrt(t / Math.max(1, a.length)); };

// the sentence in its pieces, as one run of samples at `rate`: `local(text)` makes the other voice's pieces (samples at
// `rate`), `de` is the German voice; `tag` keeps the memory of two voices apart
// (`deSpeaker`: the German voice's male voice for a male voice's sentence; `deRate`: the pace picked in the settings)
export async function mixed(parts, { rate, local, de, tag, deSpeaker = 0, deRate = 1 }) {
  const pieces = [];
  for (const part of parts) {
    if (!/[\p{L}\p{N}]/u.test(part.text)) continue;
    // the same piece again ("Next stop:", a stop's name) comes from memory: only what is new is made
    const key = (part.de ? (deSpeaker || deRate !== 1 ? `de/${deSpeaker}/${deRate}:` : 'de:') : tag + ':') + part.text.trim();
    let a = remembered(key);
    if (!a) {
      a = part.de ? resample((await de.synthesize(part.text, deSpeaker, { speed: GERMAN_SPEED * deRate })).audio, de.rate || 24000, rate) : await local(part.text);
      a = trim(a, rate); remember(key, a);
    }
    pieces.push({ a, de: part.de });
  }
  // the German voice is a little louder: both at the loudness of the other voice's parts
  const own = pieces.filter((x) => !x.de), target = own.length ? own.reduce((t, x) => t + rms(x.a), 0) / own.length : 0;
  const before = new Float32Array(Math.round(rate * 0.25)), after = new Float32Array(Math.round(rate * 0.14)), out = [];
  pieces.forEach((x, k) => {
    const g = target && x.de ? target / (rms(x.a) || 1) : 1;
    if (k) out.push(x.de ? before : after);
    out.push(g === 1 ? x.a : Float32Array.from(x.a, (v) => v * g));
  });
  const audio = new Float32Array(out.reduce((t, a) => t + a.length, 0));
  let at = 0; for (const a of out) { audio.set(a, at); at += a.length; }
  return audio;
}
// nothing above 0.99
export function limit(audio) {
  let peak = 0; for (const s of audio) peak = Math.max(peak, Math.abs(s));
  if (peak > 0.99) for (let i = 0; i < audio.length; i++) audio[i] *= 0.99 / peak;
  return audio;
}
