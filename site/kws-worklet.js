// The wake word "Hey Maps" (docs/wake-word.md): a tiny keyword spotter that runs on the audio thread and tells the
// page only when it heard the word; no sample leaves this file otherwise. The features and the model are the ones of
// scripts/kws_train.py (25 ms Hann window, 20 ms hop, 512-point FFT, 32 mel bands, log, each band's mean taken off
// over 1.28 s; two small convolutions over time, the maximum over four parts, two dense layers), checked against it
// by scripts/test_kws.mjs. One file for three places: the AudioWorklet (below), the page itself where an app hands
// it the samples (site/wake-word.mjs), and node for the tests.
const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };

export class Kws {
  // model: the JSON of site/kws/hey-maps.json; rate: the sample rate of what push() gets
  constructor(model, rate, threshold) {
    const m = this.m = model;
    // (the weights as numbers where the page decoded them already: a worklet has no atob)
    this.w = {}; for (const k in m.weights) this.w[k] = m.weights[k].data || b64(m.weights[k].b64);
    this.thr = threshold ?? m.threshold;
    this.ratio = rate / m.sr; this.pos = 0; this.carry = new Float32Array(0);
    this.buf = new Float32Array(m.win); this.have = 0; this.sinceHop = 0;
    this.keep = new Float32Array(Math.round(1.6 * m.sr)); this.kp = 0;      // the last 1.6 s, for the page when it wakes
    this.feat = new Float32Array(m.frames * m.nmel); this.fi = 0; this.nf = 0;
    this.x = new Float32Array(m.frames * m.nmel);
    this.n1 = ((m.frames - m.k1) >> 1) + 1; this.n2 = ((this.n1 - m.k2) >> 1) + 1;
    this.h1 = new Float32Array(this.n1 * m.c); this.h2 = new Float32Array(this.n2 * m.c);
    this.pool = new Float32Array(m.seg.length * m.c); this.h3 = new Float32Array(m.c);
    // the window, the FFT's tables and the mel filters (as in scripts/kws_train.py)
    this.hann = Float32Array.from({ length: m.win }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m.win));
    const N = m.nfft; this.re = new Float32Array(N); this.im = new Float32Array(N);
    this.cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
    this.sin = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
    this.rev = new Uint16Array(N); for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    const mel = (f) => 2595 * Math.log10(1 + f / 700), inv = (v) => 700 * (10 ** (v / 2595) - 1), lo = mel(m.fmin), hi = mel(m.fmax);
    const bins = Array.from({ length: m.nmel + 2 }, (_, i) => (inv(lo + ((hi - lo) * i) / (m.nmel + 1)) * N) / m.sr);
    this.fb = [];   // per band: first bin and its weights
    for (let j = 0; j < m.nmel; j++) {
      const a = bins[j], b = bins[j + 1], c = bins[j + 2], k0 = Math.max(0, Math.ceil(a)), k1 = Math.min(N / 2, Math.floor(c)), w = [];
      for (let k = k0; k <= k1; k++) w.push(Math.max(0, Math.min((k - a) / (b - a), (c - k) / (c - b))));
      this.fb.push([k0, Float32Array.from(w)]);
    }
    this.power = new Float32Array(N / 2 + 1);
    this.muted = false; this.deaf = 0; this.above = 0; this.score = 0; this.evals = 0;
  }
  // (while the map itself speaks, and a moment after: nothing is scored)
  mute(on) { if (this.muted && !on) this.deaf = Math.round(0.6 * this.m.sr / this.m.hop); this.muted = !!on; if (on) this.above = 0; }
  // samples at the device's rate; returns { score, audio } when the word was heard, else null
  push(block) {
    const m = this.m;
    let hit = null;
    const one = (s) => {
      this.keep[this.kp] = s; this.kp = (this.kp + 1) % this.keep.length;
      if (this.have < m.win) this.buf[this.have++] = s;
      else { this.buf.copyWithin(0, 1); this.buf[m.win - 1] = s; }
      if (this.have === m.win && ++this.sinceHop >= (this.nf ? m.hop : 1)) { this.sinceHop = 0; if (this.frame()) hit = this.heard(); }
    };
    if (this.ratio === 1) { for (let i = 0; i < block.length; i++) one(block[i]); return hit; }
    // 16 kHz from the device's rate: each output sample the mean of the input samples it covers
    const inp = new Float32Array(this.carry.length + block.length); inp.set(this.carry); inp.set(block, this.carry.length);
    while (this.pos + this.ratio <= inp.length) { let s = 0; const a = Math.floor(this.pos), z = Math.floor(this.pos + this.ratio); for (let i = a; i < z; i++) s += inp[i]; one(s / Math.max(1, z - a)); this.pos += this.ratio; }
    const used = Math.floor(this.pos); this.carry = inp.slice(used); this.pos -= used;
    return hit;
  }
  heard() {
    const n = this.keep.length, audio = new Float32Array(n);
    audio.set(this.keep.subarray(this.kp)); audio.set(this.keep.subarray(0, this.kp), n - this.kp);
    return { score: this.score, audio };
  }
  // one frame of features; true when this frame's score makes it a wake-up
  frame() {
    const m = this.m, N = m.nfft, re = this.re, im = this.im, rev = this.rev;
    re.fill(0); im.fill(0);
    for (let i = 0; i < m.win; i++) re[rev[i]] = this.buf[i] * this.hann[i];
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const c = this.cos[k], s = -this.sin[k], xr = re[i + j + half] * c - im[i + j + half] * s, xi = re[i + j + half] * s + im[i + j + half] * c;
        re[i + j + half] = re[i + j] - xr; im[i + j + half] = im[i + j] - xi; re[i + j] += xr; im[i + j] += xi;
      }
    }
    const p = this.power; for (let k = 0; k <= N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
    const row = this.fi * m.nmel;
    for (let j = 0; j < m.nmel; j++) { const [k0, w] = this.fb[j]; let s = 0; for (let k = 0; k < w.length; k++) s += p[k0 + k] * w[k]; this.feat[row + j] = Math.log(s + 1e-6); }
    this.fi = (this.fi + 1) % m.frames; this.nf++;
    if (this.deaf > 0) this.deaf--;
    if (this.nf < m.frames || (this.nf - m.frames) % m.step) return false;
    if (this.muted || this.deaf > 0) { this.above = 0; return false; }
    this.score = this.forward(); this.evals++;
    if (this.score >= this.thr) { if (++this.above >= 2) { this.above = 0; this.deaf = Math.round(2 * m.sr / m.hop); return true; } } else this.above = 0;
    return false;
  }
  forward() {
    const m = this.m, T = m.frames, M = m.nmel, C = m.c, x = this.x, w = this.w;
    // the window in order, each band's mean taken off
    for (let t = 0; t < T; t++) { const src = ((this.fi + t) % T) * M; for (let j = 0; j < M; j++) x[t * M + j] = this.feat[src + j]; }
    for (let j = 0; j < M; j++) { let s = 0; for (let t = 0; t < T; t++) s += x[t * M + j]; s /= T; for (let t = 0; t < T; t++) x[t * M + j] -= s; }
    const conv = (inp, width, k, n, wt, bias, out) => {
      const len = k * width;
      for (let s = 0; s < n; s++) {
        const o = s * C, base = 2 * s * width;
        for (let c = 0; c < C; c++) out[o + c] = bias[c];
        for (let i = 0; i < len; i++) { const v = inp[base + i]; if (v === 0) continue; const r = i * C; for (let c = 0; c < C; c++) out[o + c] += v * wt[r + c]; }
        for (let c = 0; c < C; c++) if (out[o + c] < 0) out[o + c] = 0;
      }
    };
    conv(x, M, m.k1, this.n1, w.w1, w.b1, this.h1);
    conv(this.h1, C, m.k2, this.n2, w.w2, w.b2, this.h2);
    m.seg.forEach(([a, b], g) => { for (let c = 0; c < C; c++) { let v = -Infinity; for (let s = a; s < b; s++) v = Math.max(v, this.h2[s * C + c]); this.pool[g * C + c] = v; } });
    const h3 = this.h3; h3.set(w.b3);
    for (let i = 0; i < this.pool.length; i++) { const v = this.pool[i]; if (v === 0) continue; const r = i * C; for (let c = 0; c < C; c++) h3[c] += v * w.w3[r + c]; }
    let z = w.b4[0]; for (let c = 0; c < C; c++) if (h3[c] > 0) z += h3[c] * w.w4[c];
    return 1 / (1 + Math.exp(-z));
  }
}

if (typeof registerProcessor === "function") {
  registerProcessor("kws", class extends AudioWorkletProcessor {
    constructor(o) {
      super();
      this.k = new Kws(o.processorOptions.model, sampleRate, o.processorOptions.threshold);
      this.port.onmessage = ({ data }) => { if ("mute" in data) this.k.mute(data.mute); if (data.threshold) this.k.thr = data.threshold; if (data.stats) this.port.postMessage({ stats: { evals: this.k.evals, score: this.k.score } }); };
    }
    process(inputs) {
      const ch = inputs[0]?.[0];
      if (ch) { const hit = this.k.push(ch); if (hit) this.port.postMessage({ hit: true, score: hit.score, audio: hit.audio }, [hit.audio.buffer]); }
      return true;
    }
  });
}
