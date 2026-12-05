// The favourites, packed small for a QR code or a link, and the file to keep them in. No service is asked: the list
// goes into the part of a link after # (a browser never sends it) or into a file the person saves.
//
// Packed (version 1): one byte, the version (low four bits) and whether the rest is deflated (bit 4); then, deflated
// when that is smaller and the browser can: the count, every place's position as the step from the one before in
// 1/100,000 of a degree (about a metre; signed, as LEB128 varints), the kinds (0 home, 1 work, 2 favourite) with a bit
// for a category, the names and the categories (UTF-8, each after its length). The places go in order of longitude,
// so the steps stay small. Read back, every value is checked as a link from anyone must be.
//
// For a QR code the bytes are written as digits (seven bytes as 17 digits): a QR code holds digits in 3.3 bits each,
// letters in 8, so the same list fits in a code about a quarter smaller than in base64.

const KINDS = ["home", "work", "star"];
const MAX = 200, MAX_BYTES = 64 * 1024;

function varint(out, n) { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); }
const zig = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const unzig = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
// (inflating stops at 64 KB: a crafted link cannot make the page unpack without end)
async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { reader.cancel().catch(() => {}); throw new Error("too big"); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// places: [{ kind, name, pos: [lon, lat], k? }]
export async function packBytes(places) {
  const enc = new TextEncoder(), body = [];
  const l = places.slice(0, MAX).map((x) => ({ ...x, q: [Math.round(x.pos[0] * 1e5), Math.round(x.pos[1] * 1e5)] })).sort((a, b) => a.q[0] - b.q[0] || a.q[1] - b.q[1]);
  varint(body, l.length);
  let px = 0, py = 0;
  for (const x of l) { varint(body, zig(x.q[0] - px)); varint(body, zig(x.q[1] - py)); px = x.q[0]; py = x.q[1]; }
  for (const x of l) body.push(KINDS.indexOf(x.kind) | (x.k ? 4 : 0));
  for (const x of l) { const b = enc.encode((x.name || "").slice(0, 120)); varint(body, b.length); body.push(...b); }
  for (const x of l) if (x.k) { const b = enc.encode(x.k); varint(body, b.length); body.push(...b); }
  const raw = Uint8Array.from(body);
  let packed = null;
  if (typeof CompressionStream === "function") try { packed = await pipe(raw, new CompressionStream("deflate-raw")); } catch {}
  const zipped = packed && packed.length < raw.length, rest = zipped ? packed : raw, out = new Uint8Array(rest.length + 1);
  out[0] = 1 | (zipped ? 16 : 0); out.set(rest, 1);
  return out;
}

export async function unpackBytes(bytes) {
  if (!bytes?.length || (bytes[0] & 15) !== 1) return null;
  let b = bytes.subarray(1);
  if (bytes[0] & 16) {
    if (typeof DecompressionStream !== "function") return null;
    b = await inflate(b);
  }
  let at = 0;
  const read = () => { let n = 0, m = 1; for (;;) { if (at >= b.length) throw new Error("short"); const c = b[at++]; n += (c & 127) * m; if (c < 128) return n; m *= 128; if (m > 2 ** 35) throw new Error("long"); } };
  const dec = new TextDecoder("utf-8", { fatal: true }), str = () => { const n = read(); if (at + n > b.length) throw new Error("short"); const s = dec.decode(b.subarray(at, at + n)); at += n; return s; };
  const n = read();
  if (n > MAX) throw new Error("too many");
  const l = [];
  let px = 0, py = 0;
  for (let i = 0; i < n; i++) { px += unzig(read()); py += unzig(read()); l.push({ pos: [px / 1e5, py / 1e5] }); }
  for (const x of l) { if (at >= b.length) throw new Error("short"); const c = b[at++]; x.kind = KINDS[c & 3]; x.hasK = !!(c & 4); }
  for (const x of l) x.name = str();
  for (const x of l) if (x.hasK) x.k = str();
  return clean(l);
}

// every place as a link or a file from anyone must be: a known kind, a position on the earth, a short name, a category
// of plain small letters
export function clean(l) {
  if (!Array.isArray(l)) return [];
  return l.slice(0, MAX).filter((x) => x && KINDS.includes(x.kind) && Array.isArray(x.pos) && x.pos.length === 2 && x.pos.every(Number.isFinite)
      && Math.abs(x.pos[0]) <= 180 && Math.abs(x.pos[1]) <= 90)
    .map((x) => ({ kind: x.kind, name: typeof x.name === "string" ? x.name.slice(0, 120) : "", pos: [+(+x.pos[0]).toFixed(6), +(+x.pos[1]).toFixed(6)],
      ...(typeof x.k === "string" && /^[a-z]{1,20}$/.test(x.k) ? { k: x.k } : {}) }));
}

export function toBase64url(bytes) {
  let bin = ""; for (const c of bytes) bin += String.fromCharCode(c);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromBase64url(t) {
  try { return Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)); } catch { return null; }
}
// seven bytes as 17 digits; a last shorter group in as few digits as its bytes need (1:3, 2:5, 3:8, 4:10, 5:13, 6:15)
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17];
export function toDigits(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 7) {
    const g = bytes.subarray(i, i + 7);
    let n = 0n; for (const c of g) n = (n << 8n) | BigInt(c);
    s += n.toString().padStart(DIGITS[g.length], "0");
  }
  return s;
}
export function fromDigits(s) {
  if (!/^\d*$/.test(s)) return null;
  const full = Math.floor(s.length / 17), tail = s.length - full * 17, last = DIGITS.indexOf(tail);
  if (last < 0) return null;
  const out = new Uint8Array(full * 7 + last);
  for (let i = 0, at = 0; i < s.length; ) {
    const len = i + 17 <= s.length ? 17 : tail, nb = DIGITS.indexOf(len);
    let n = BigInt(s.slice(i, i + len)); i += len;
    if (n >= 1n << BigInt(nb * 8)) return null;
    for (let j = nb - 1; j >= 0; j--) { out[at + j] = Number(n & 255n); n >>= 8n; }
    at += nb;
  }
  return out;
}

// The file: JSON a person can read, made to be read back by this map (and by anyone, it is plain):
// { "format": "tiny-maps-favoriten", "version": 1, "saved": "2026-12-05T14:03:00Z", "from": "https://maps.nenaj.at",
//   "places": [{ "kind": "star", "name": "Café Central", "lon": 16.36541, "lat": 48.21033, "category": "kaffeehaus" }] }
// kind is "home", "work" or "star" (a favourite); category is optional. Unknown fields are ignored, so a later
// version may add some; a file with a higher version is still read for what it has.
export const FILE_FORMAT = "tiny-maps-favoriten";
export function toFile(places, from) {
  return JSON.stringify({ format: FILE_FORMAT, version: 1, saved: new Date().toISOString().replace(/\.\d+Z$/, "Z"), from,
    places: places.map((x) => ({ kind: x.kind, name: x.name || "", lon: x.pos[0], lat: x.pos[1], ...(x.k ? { category: x.k } : {}) })) }, null, 1) + "\n";
}
// (a list of places, or null when the text is no favourites file at all)
export function fromFile(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || o.format !== FILE_FORMAT || !Array.isArray(o.places)) return null;
  return clean(o.places.map((x) => x && ({ kind: x.kind, name: x.name, pos: [x.lon, x.lat], k: x.category })));
}
