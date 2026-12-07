// Speech recognition in a thread of its own (site/voice-search.mjs asks, docs/voice-search.md): Moonshine Streaming
// tiny (MIT) for the page's language, five ONNX graphs under /asr/<lang>/ (scripts/asr_models.py), run by the same
// ONNX Runtime Web (wasm, one thread) as the voices in /tts/. The audio never leaves this worker: 16 kHz samples in,
// the n best readings out.
//   { type: "load", lang, dv, runtime } -> { type: "progress", loaded, total } ..., { type: "ready", ms }
//   { type: "run", id, audio, beams }    -> { type: "result", id, nbest, ms: { enc, dec } }
//   { type: "score", id, texts }          -> { type: "scores", id, scores }: how well each text fits the last utterance
//                                            (its log-probability under the model; -Infinity where it cannot be written)
const FILES = ["frontend", "encoder", "adapter", "cross_kv", "decoder"];
let model = null, loading = null, last = null;

async function load(lang, dv, runtime) {
  if (!/^[a-z]{2}$/.test(lang)) throw new Error("no model for " + lang);
  const q = "?v=" + encodeURIComponent(dv);
  const t0 = performance.now();
  const ort = await import("/tts/ort.wasm.min.mjs" + q);
  ort.env.wasm.wasmPaths = { mjs: "/tts/ort-wasm-simd-threaded.mjs" + q, wasm: "/tts/ort-wasm-simd-threaded.wasm" + q };
  ort.env.wasm.numThreads = 1;
  const man = await fetch("/asr/manifest.json" + q).then((r) => { if (!r.ok) throw new Error("manifest " + r.status); return r.json(); });
  const m = man.models[lang];
  if (!m) throw new Error("no model for " + lang);
  let total = m.bytes, loaded = 0;
  const get = async (name) => {
    const r = await fetch(`/asr/${lang}/${name}${q}`);
    if (!r.ok || !r.body) throw new Error(name + " " + r.status);
    const parts = [], reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); loaded += value.length;
      self.postMessage({ type: "progress", loaded, total });
    }
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  // ONNX Runtime's WebAssembly, when the voice has not brought it yet: fetched here first, so the progress counts it
  // (and kept by the service worker; ONNX Runtime then finds it there)
  if (runtime) {
    const r = await fetch("/tts/ort-wasm-simd-threaded.wasm" + q);
    if (r.ok && r.body) {
      total += Number(r.headers.get("content-length")) || 0;
      const reader = r.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; loaded += value.length; self.postMessage({ type: "progress", loaded, total }); }
    }
  }
  const cfg = JSON.parse(new TextDecoder().decode(await get("config.json")));
  const bytes = [];
  for (const f of FILES) bytes.push(await get(f + ".onnx"));
  const sessions = [];
  for (const b of bytes) sessions.push(await ort.InferenceSession.create(b, { executionProviders: ["wasm"], graphOptimizationLevel: "all" }));
  model = { ort, cfg, s: sessions, special: new Set(cfg.special), pieces: pieces(cfg) };
  return performance.now() - t0;
}

// ---------------------------------------------------------------- the model, the whole utterance at once
function decode(ids) {
  const bytes = [], te = new TextEncoder();
  for (const id of ids) {
    if (model.special.has(id)) continue;
    const p = model.cfg.vocab[id] ?? "", m = /^<0x([0-9A-F]{2})>$/.exec(p);
    if (m) bytes.push(parseInt(m[1], 16)); else bytes.push(...te.encode(p.replaceAll("▁", " ")));
  }
  return new TextDecoder().decode(new Uint8Array(bytes)).replace(/\s+/g, " ").trim();
}
// every token as the bytes it writes (a word's start "▁" as a space, a byte token as its byte), and the tokens by
// their first byte, for score()
function pieces(cfg) {
  const te = new TextEncoder(), special = new Set(cfg.special), bytes = [], first = Array.from({ length: 256 }, () => []);
  cfg.vocab.forEach((p, id) => {
    if (special.has(id) || !p) { bytes.push(null); return; }
    const m = /^<0x([0-9A-F]{2})>$/.exec(p), b = m ? Uint8Array.of(parseInt(m[1], 16)) : te.encode(p.replaceAll("▁", " "));
    bytes.push(b);
    if (b.length) first[b[0]].push(id);
  });
  return { bytes, first };
}
// a loop of the same few tokens (seq2seq models fall into them on short or noisy clips)
function looping(t) {
  for (let n = 1; n <= 4; n++) {
    if (t.length < n * 4) continue;
    let rep = 1;
    for (let i = t.length - 2 * n; i >= 0 && rep < 4; i -= n) { let same = true; for (let j = 0; j < n; j++) if (t[i + j] !== t[t.length - n + j]) { same = false; break; } if (same) rep++; else break; }
    if (rep >= 4) return true;
  }
  return false;
}
async function run(audio, beams) {
  const { ort: o, cfg: c, s: [frontend, encoder, adapter, cross, decoder] } = model;
  const t0 = performance.now();
  // (at most 20 s: the position table holds 30 s)
  audio = audio.subarray(0, Math.min(audio.length, 16000 * 20, c.positions * 320 - 1280));
  const n = Math.max(640, Math.ceil(audio.length / 640) * 640), a = new Float32Array(n); a.set(audio);
  const S = c.frontend_state_shapes, z = (shape) => new o.Tensor("float32", new Float32Array(shape.reduce((x, y) => x * y, 1)), shape);
  const zero = () => new o.Tensor("int64", BigInt64Array.from([0n]), [1]);
  const fe = await frontend.run({ audio_chunk: new o.Tensor("float32", a, [1, n]), sample_buffer: z(S.sample_buffer), sample_len: zero(), conv1_buffer: z(S.conv1_buffer), conv2_buffer: z(S.conv2_buffer), frame_count: zero() });
  const enc = await encoder.run({ features: fe.features });
  const mem = await adapter.run({ encoded: enc.encoded, pos_offset: zero() });
  const kv = await cross.run({ memory: mem.memory });
  // (kept for score(): names close to what was heard are weighed against this utterance)
  last = kv;
  const t1 = performance.now();
  const D = c.depth, H = c.nheads, hd = c.head_dim, V = c.vocab_size, B = Math.max(1, Math.min(6, beams | 0));
  const max = Math.ceil((audio.length / 16000) * 6.5) + 2;
  const empty = new o.Tensor("float32", new Float32Array(0), [D, 1, H, 0, hd]);
  let live = [{ toks: [], lp: 0, ks: empty, vs: empty, last: c.bos_id, done: false }];
  for (let step = 0; step < max && live.some((b) => !b.done); step++) {
    const cand = [];
    for (const b of live) {
      if (b.done) { cand.push(b); continue; }
      const r = await decoder.run({ token: new o.Tensor("int64", BigInt64Array.from([BigInt(b.last)]), [1, 1]), k_self: b.ks, v_self: b.vs, out_k_cross: kv.k_cross, out_v_cross: kv.v_cross });
      const lg = r.logits.data;
      let mx = -Infinity; for (let k = 0; k < V; k++) if (lg[k] > mx) mx = lg[k];
      let zs = 0; for (let k = 0; k < V; k++) zs += Math.exp(lg[k] - mx);
      const lz = mx + Math.log(zs), top = [];
      for (let k = 0; k < V; k++) { const v = lg[k]; if (top.length < B || v > top[top.length - 1][1]) { top.push([k, v]); top.sort((x, y) => y[1] - x[1]); if (top.length > B) top.pop(); } }
      for (const [k, v] of top) {
        if (k === c.eos_id) cand.push({ ...b, lp: b.lp + v - lz, done: true });
        else { const toks = [...b.toks, k]; cand.push({ toks, lp: b.lp + v - lz, ks: r.out_k_self, vs: r.out_v_self, last: k, done: looping(toks) }); }
      }
    }
    // (length-normalised: a longer reading is not punished for its length)
    cand.sort((x, y) => y.lp / Math.max(1, y.toks.length) ** 0.6 - x.lp / Math.max(1, x.toks.length) ** 0.6);
    const seen = new Set(); live = [];
    for (const b of cand) { const k = b.toks.join(","); if (seen.has(k)) continue; seen.add(k); live.push(b); if (live.length === B) break; }
  }
  // (conf: the mean log-probability per token of each reading; noise the model makes words of scores low)
  return { nbest: live.map((b) => decode(b.toks)), conf: live.map((b) => b.lp / Math.max(1, b.toks.length)), ms: { enc: t1 - t0, dec: performance.now() - t1 } };
}

// How well a text fits the last utterance: the model made to write exactly this text, token by token (at each step
// the token the model likes best of those that continue the text), the log-probabilities of its tokens and of the end
// summed. Two names a vowel apart are weighed by the sound itself here, not only by which word the model knows
// better; each text costs one decoder step per token.
async function score(texts) {
  if (!last) throw new Error("nothing heard");
  const { ort: o, cfg: c, s: [, , , , decoder], pieces: P } = model, te = new TextEncoder(), V = c.vocab_size;
  const empty = new o.Tensor("float32", new Float32Array(0), [c.depth, 1, c.nheads, 0, c.head_dim]);
  const out = [];
  for (const text of texts.slice(0, 8)) {
    const want = te.encode(" " + String(text).trim());
    let pos = 0, lp = 0, tok = c.bos_id, ks = empty, vs = empty, steps = 0;
    for (;;) {
      const r = await decoder.run({ token: new o.Tensor("int64", BigInt64Array.from([BigInt(tok)]), [1, 1]), k_self: ks, v_self: vs, out_k_cross: last.k_cross, out_v_cross: last.v_cross });
      const lg = r.logits.data;
      let mx = -Infinity; for (let k = 0; k < V; k++) if (lg[k] > mx) mx = lg[k];
      let zs = 0; for (let k = 0; k < V; k++) zs += Math.exp(lg[k] - mx);
      const lz = mx + Math.log(zs);
      if (pos >= want.length) { lp += lg[c.eos_id] - lz; break; }
      // (the first token may leave out the word's space)
      let best = -1, bv = -Infinity, adv = 0;
      for (const from of pos === 0 ? [0, 1] : [pos]) {
        for (const id of P.first[want[from]] || []) {
          const b = P.bytes[id];
          if (b.length > want.length - from || lg[id] <= bv) continue;
          let ok = true; for (let i = 1; i < b.length; i++) if (b[i] !== want[from + i]) { ok = false; break; }
          if (ok) { best = id; bv = lg[id]; adv = from + b.length; }
        }
      }
      if (best < 0 || ++steps > 64) { lp = -Infinity; break; }
      lp += bv - lz; pos = adv; tok = best; ks = r.out_k_self; vs = r.out_v_self;
    }
    out.push(lp);
  }
  return out;
}

let chain = Promise.resolve();
self.onmessage = ({ data }) => {
  if (data?.type === "load") {
    loading ??= load(String(data.lang), String(data.dv || ""), !!data.runtime);
    loading.then((ms) => self.postMessage({ type: "ready", ms }), (err) => { loading = null; self.postMessage({ type: "error", message: String(err?.message || err) }); });
    return;
  }
  if (data?.type === "score") {
    chain = chain.then(async () => {
      try { if (!model) throw new Error("not loaded"); self.postMessage({ type: "scores", id: data.id, scores: await score(Array.isArray(data.texts) ? data.texts : []) }); }
      catch (err) { self.postMessage({ type: "scores", id: data.id, error: String(err?.message || err) }); }
    });
    return;
  }
  if (data?.type !== "run") return;
  chain = chain.then(async () => {
    try {
      if (!model) throw new Error("not loaded");
      const r = await run(data.audio instanceof Float32Array ? data.audio : new Float32Array(0), data.beams || 4);
      self.postMessage({ type: "result", id: data.id, ...r });
    } catch (err) { self.postMessage({ type: "result", id: data.id, error: String(err?.message || err) }); }
  });
};
// (the same code without a worker, for measurements in Node)
export { load, run, score };
