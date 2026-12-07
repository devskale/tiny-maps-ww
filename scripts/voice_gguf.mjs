// The English voice's GGUF (site/tts/en/tiny-voca-english.gguf) made from a tiny-voca model's F32 weights: the
// layout the page's plain-JavaScript engine reads (site/tts/en/tiny-voca.js readGGUF). The template, the file the page
// used before, gives the metadata, the phonemizer tables (dizione, the same fingerprint as the model was trained with)
// and the phonemizer's g2p tensors; the model/* tensors come from the source and keep the template's types (Q8_0 for
// the large matrices, as ggml writes it, F32 for the rest). Made from tiny-voca's own F32 file with the old file as
// template, it gives that file again byte for byte (checked 2026-12-07).
//   node scripts/voice_gguf.mjs <template.gguf> <model.safetensors | F32 .gguf> <out.gguf> [name] [voices,comma] [step]
//   template: the file the page uses (site/tts/en/tiny-voca-english.gguf) or tiny-voca's gguf/tiny-voca-js.gguf.
//   e.g. tiny-voca-english (huggingface.co/oddadmix/tiny-voca-english, only model.safetensors, never the .pt pickle):
//   node scripts/voice_gguf.mjs tiny-voca-js.gguf model.safetensors site/tts/en/tiny-voca-english.gguf tiny-voca-english \
//     a000,am6,nf2,nm2,sf1,sm3,pf4,pm2 200000
import { readFileSync, writeFileSync } from 'node:fs';
import { readGGUF } from '../site/tts/en/tiny-voca.js';

const [templatePath, sourcePath, outPath, name, voiceList, step] = process.argv.slice(2);
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const tbytes = readFileSync(templatePath);
const T = readGGUF(ab(tbytes));
const tview = new DataView(ab(tbytes));
const version = tview.getUint32(4, true);

// ---- the template's tensor list in file order, with raw data
const enc = new TextEncoder(), dec = new TextDecoder();
function tensorInfos(buf) {
  const view = new DataView(buf), bytes = new Uint8Array(buf);
  let at = 8;
  const u32 = () => (at += 4, view.getUint32(at - 4, true));
  const u64 = () => (at += 8, Number(view.getBigUint64(at - 8, true)));
  const str = () => { const n = u64(); at += n; return dec.decode(bytes.subarray(at - n, at)); };
  const tc = u64(), kc = u64();
  const skip = (type) => {
    if (type === 8) { str(); return; }
    if (type === 9) { const inner = u32(), count = u64(); for (let i = 0; i < count; i++) skip(inner); return; }
    at += { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 }[type];
  };
  const kinds = {};
  for (let i = 0; i < kc; i++) {
    const key = str(), type = u32();
    let inner = null;
    if (type === 9) { inner = view.getUint32(at, true); }
    kinds[key] = { type, inner };
    skip(type);
  }
  const list = [];
  for (let i = 0; i < tc; i++) {
    const n = str(), dims = Array.from({ length: u32() }, u64), type = u32(), offset = u64();
    list.push({ name: n, dims, type, offset });
  }
  return { list, kinds };
}
const { list: tlist, kinds } = tensorInfos(ab(tbytes));
const align = T.meta['general.alignment'] || 32;
const keysEnd = (() => { // start of the data section in the template
  // recompute like readGGUF: after tensor infos, aligned
  let at = 24; for (const k of Object.values(T.keys)) at += k.length;
  for (const t of tlist) at += 8 + enc.encode(t.name).length + 4 + 8 * t.dims.length + 4 + 8;
  return Math.ceil(at / align) * align;
})();
const typeSize = (type, count) => type === 0 ? 4 * count : type === 1 ? 2 * count : type === 8 ? (count / 32) * 34 : type === 2 ? (count / 32) * 18 : NaN;

// ---- source F32 tensors
const sbytes = readFileSync(sourcePath);
const source = {};
if (sourcePath.endsWith('.safetensors')) {
  const n = Number(sbytes.readBigUInt64LE(0));
  const header = JSON.parse(sbytes.subarray(8, 8 + n).toString('utf8'));
  for (const [k, v] of Object.entries(header)) {
    if (k === '__metadata__') continue;
    if (v.dtype !== 'F32') throw new Error(k + ' is ' + v.dtype);
    const [a, b] = v.data_offsets, raw = sbytes.subarray(8 + n + a, 8 + n + b);
    source['model/' + k] = { shape: v.shape, data: new Float32Array(ab(Buffer.from(raw))) };
  }
} else {
  const S = readGGUF(ab(sbytes));
  for (const [k, v] of Object.entries(S.tensors)) if (k.startsWith('model/')) {
    if (v.type !== 0) throw new Error(k + ' not F32');
    source[k] = { shape: v.shape, data: Float32Array.from(v.data) };
  }
}
const want = tlist.filter((t) => t.name.startsWith('model/')).map((t) => t.name).sort();
const have = Object.keys(source).sort();
if (JSON.stringify(want) !== JSON.stringify(have)) {
  console.error('missing', want.filter((x) => !source[x]), 'extra', have.filter((x) => !want.includes(x)));
  throw new Error('tensor sets differ');
}

// ---- Q8_0 as ggml writes it
const f32 = Math.fround;
const f16bits = (() => {
  const fb = new Float32Array(1), ib = new Uint32Array(fb.buffer);
  return (val) => { // round to nearest even
    fb[0] = val; const x = ib[0];
    const sign = (x >>> 16) & 0x8000; let exp = (x >>> 23) & 0xff; let mant = x & 0x7fffff;
    if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
    let e = exp - 127 + 15;
    if (e >= 31) return sign | 0x7c00;
    if (e <= 0) {
      if (e < -10) return sign;
      mant |= 0x800000; const shift = 14 - e;
      let h = mant >>> shift; const rem = mant & ((1 << shift) - 1), half = 1 << (shift - 1);
      if (rem > half || (rem === half && (h & 1))) h++;
      return sign | h;
    }
    let h = (e << 10) | (mant >>> 13); const rem = mant & 0x1fff;
    if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
    return sign | h;
  };
})();
function q8(data) {
  const blocks = data.length / 32, out = Buffer.alloc(blocks * 34);
  for (let b = 0; b < blocks; b++) {
    let amax = 0;
    for (let j = 0; j < 32; j++) amax = Math.max(amax, Math.abs(data[b * 32 + j]));
    const d = f32(amax / 127), id = d ? f32(1 / d) : 0;
    out.writeUInt16LE(f16bits(d), b * 34);
    for (let j = 0; j < 32; j++) {
      const x = f32(data[b * 32 + j] * id);
      out.writeInt8(Math.sign(x) * Math.round(Math.abs(x)), b * 34 + 2 + j);
    }
  }
  return out;
}

// ---- metadata changes
const cfg = JSON.parse(dec.decode(T.files['config.json']));
if (voiceList) { const v = voiceList.split(','); cfg.model.speakers = v; cfg.voices = v; }
if (step) cfg.step = Number(step);
const ascii = (j) => j.replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const files = (voiceList || step) ? { ...T.files, 'config.json': enc.encode(ascii(JSON.stringify(cfg, null, 1))) } : T.files;
const changedConfig = voiceList || step;
const names = T.meta['audiocpp.embedded_files.names'];
const offsets = [0]; for (const n of names) offsets.push(offsets.at(-1) + files[n].length);
const blob = Buffer.concat(names.map((n) => Buffer.from(files[n])));
const spec = JSON.parse(T.meta['audiocpp.model_spec.json']);
if (name) {
  const v = cfg.voices;
  spec.ui.default_voice = v[0]; spec.ui.builtin_voices = v; spec.display_name = name;
  spec.description = 'tiny-voca-english by oddadmix: a 4.54M-parameter English text-to-speech model with eight voices, trained from scratch on the tiny-voca architecture, with its phonemizer (dizione).';
  const opt = spec.options.request.find((o) => o.name === 'voice_id');
  if (opt) { opt.default = v[0]; opt.values = v; opt.description = 'Built-in voice: ' + v.join(', ') + '.'; }
  spec.package_defaults.download.repo = 'oddadmix/tiny-voca-english';
}
const order = tlist.map((t) => t.name);
const shapeOf = (n) => (n.startsWith('model/') ? source[n].shape : T.tensors[n].shape);
const shapesFlat = order.flatMap(shapeOf);

// ---- writer
const parts = [];
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
const gstr = (s) => { const b = Buffer.from(enc.encode(s)); return Buffer.concat([u64(b.length), b]); };
const scalar = (type, v) => {
  const b = Buffer.alloc({ 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 }[type]);
  ({ 0: () => b.writeUInt8(v), 1: () => b.writeInt8(v), 2: () => b.writeUInt16LE(v), 3: () => b.writeInt16LE(v), 4: () => b.writeUInt32LE(v),
     5: () => b.writeInt32LE(v), 6: () => b.writeFloatLE(v), 7: () => b.writeUInt8(v ? 1 : 0), 10: () => b.writeBigUInt64LE(BigInt(v)),
     11: () => b.writeBigInt64LE(BigInt(v)), 12: () => b.writeDoubleLE(v) })[type]();
  return b;
};
const kv = (key, value) => {
  const { type, inner } = kinds[key];
  if (type === 8) return Buffer.concat([gstr(key), u32(8), gstr(value)]);
  if (type === 9) {
    const items = inner === 8 ? value.map(gstr) : inner < 2 ? [Buffer.from(value)] : value.map((x) => scalar(inner, x));
    return Buffer.concat([gstr(key), u32(9), u32(inner), u64(value.length), ...items]);
  }
  return Buffer.concat([gstr(key), u32(type), scalar(type, value)]);
};
const changes = {
  'audiocpp.embedded_files.offsets': offsets,
  'audiocpp.embedded_files.data': blob,
  'audiocpp.tensor_shapes': shapesFlat,
  ...(name ? { 'general.name': name, 'audiocpp.model_spec.json': JSON.stringify(spec) } : {}),
};
parts.push(u32(0x46554747), u32(version), u64(tlist.length), u64(Object.keys(T.keys).length));
for (const [key, raw] of Object.entries(T.keys)) parts.push(key in changes ? kv(key, changes[key]) : Buffer.from(raw));
// tensor data first, to know offsets
const datas = [];
let off = 0;
const infos = [];
for (const t of tlist) {
  let data;
  if (t.name.startsWith('model/')) {
    const s = source[t.name];
    data = t.type === 8 ? q8(s.data) : t.type === 0 ? Buffer.from(s.data.buffer, s.data.byteOffset, s.data.byteLength) : null;
    if (!data) throw new Error('type ' + t.type);
  } else {
    const count = t.dims.reduce((a, b) => a * b, 1);
    data = Buffer.from(tbytes.subarray(keysEnd + t.offset, keysEnd + t.offset + typeSize(t.type, count)));
  }
  const dims = [...shapeOf(t.name)].reverse();
  infos.push(Buffer.concat([gstr(t.name), u32(dims.length), ...dims.map(u64), u32(t.type), u64(off)]));
  datas.push(data);
  const pad = (Math.ceil(data.length / align) * align) - data.length;
  if (pad) datas.push(Buffer.alloc(pad));
  off += data.length + pad;
}
parts.push(...infos);
let head = parts.reduce((a, b) => a + b.length, 0);
const hpad = Math.ceil(head / align) * align - head;
parts.push(Buffer.alloc(hpad), ...datas);
const out = Buffer.concat(parts);
writeFileSync(outPath, out);
console.log('wrote', outPath, out.length, 'bytes', changedConfig ? '(config changed)' : '');
