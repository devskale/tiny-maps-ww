// Vocos post-filter for the German voice: the model's audio -> log-mel -> Vocos -> audio, with the AI-generated mark.
// A line-by-line port of tiny_voca/vocos.py (github.com/marselnenaj/tiny-voca-de, release v0.1.2, "big" network,
// 512 x 8, int8 matmuls except the output layer). The ONNX file holds the backbone and the output layer (log-mel in,
// complex spectrum out); the STFT, the mel filterbank, the mark and the inverse STFT run here.
// Vocos: Siuzdak 2023, https://github.com/gemelo-ai/vocos (MIT).

const N_FFT = 1024, HOP = 256, BINS = N_FFT / 2 + 1, N_MELS = 100, SMOOTH = 9;
const MARK_GAIN = 10 ** (-22 / 20);     // watermark.LEVEL_DB below the spectral envelope
const MARK_ROWS = 16;                   // watermark.BLOCK / hop

// periodic Hann window, as torch.hann_window(1024)
const WINDOW = Float32Array.from({ length: N_FFT }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));

// in-place radix-2 complex FFT of length N_FFT (inverse = conjugate trick)
const REV = new Uint16Array(N_FFT), COS = new Float64Array(N_FFT / 2), SIN = new Float64Array(N_FFT / 2);
for (let i = 0, bits = Math.log2(N_FFT); i < N_FFT; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); REV[i] = r; }
for (let i = 0; i < N_FFT / 2; i++) { COS[i] = Math.cos((2 * Math.PI * i) / N_FFT); SIN[i] = -Math.sin((2 * Math.PI * i) / N_FFT); }
function fft(re, im) {
  for (let i = 0; i < N_FFT; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N_FFT; size *= 2) {
    const half = size / 2, step = N_FFT / size;
    for (let s = 0; s < N_FFT; s += size) for (let k = 0; k < half; k++) {
      const c = COS[k * step], sn = SIN[k * step], a = s + k, b = a + half;
      const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}

export class Vocos {
  static async load(base, ort, query = "") {
    const [model, fb, mark] = await Promise.all(["vocos-de.onnx", "vocos-fb.f32", "vocos-mark.f32"].map((f) => fetch(base + f + query).then((r) => {
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return r.arrayBuffer();
    })));
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
    return new Vocos(session, new Float32Array(fb), new Float32Array(mark), ort);
  }
  constructor(session, fb, mark, ort) { Object.assign(this, { session, fb, mark, ort }); }   // fb [BINS, N_MELS], mark [16, BINS, 2]

  // [samples] at 24 kHz -> [samples], same length
  async process(audio) {
    const len = audio.length, frames = 1 + Math.floor(len / HOP), pad = N_FFT / 2;
    // log-mel: STFT (centre, reflect padding), magnitude, filterbank, log with a floor of 1e-7
    const at = (i) => { if (i < 0) i = -i; if (i >= len) i = 2 * (len - 1) - i; return audio[Math.min(Math.max(i, 0), len - 1)]; };
    const mel = new Float32Array(N_MELS * frames), re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), mag = new Float64Array(BINS);
    for (let t = 0; t < frames; t++) {
      const start = t * HOP - pad;
      for (let n = 0; n < N_FFT; n++) { re[n] = at(start + n) * WINDOW[n]; im[n] = 0; }
      fft(re, im);
      for (let f = 0; f < BINS; f++) mag[f] = Math.hypot(re[f], im[f]);
      for (let m = 0; m < N_MELS; m++) {
        let s = 0; for (let f = 0; f < BINS; f++) s += mag[f] * this.fb[f * N_MELS + m];
        mel[m * frames + t] = Math.log(Math.max(s, 1e-7));
      }
    }
    const out = await this.session.run({ mel: new this.ort.Tensor("float32", mel, [1, N_MELS, frames]) });
    const sr = out.real.data, si = out.imag.data;     // [1, BINS, frames]
    // the mark: pattern rows times the spectral envelope (power averaged over 9 bins, edges over the bins there are)
    const pw = new Float64Array(BINS), y = new Float64Array(len + 2 * pad + N_FFT), wsum = new Float64Array(y.length);
    for (let t = 0; t < frames; t++) {
      for (let f = 0; f < BINS; f++) { const a = sr[f * frames + t], b = si[f * frames + t]; pw[f] = a * a + b * b; }
      const row = (t % MARK_ROWS) * BINS * 2;
      for (let f = 0; f < BINS; f++) {
        let s = 0, c = 0;
        for (let k = f - (SMOOTH >> 1); k <= f + (SMOOTH >> 1); k++) if (k >= 0 && k < BINS) { s += pw[k]; c++; }
        const env = Math.sqrt(s / c) * MARK_GAIN;
        re[f] = sr[f * frames + t] + env * this.mark[row + f * 2];
        im[f] = si[f * frames + t] + env * this.mark[row + f * 2 + 1];
      }
      // inverse STFT of this frame: Hermitian spectrum, inverse FFT through the conjugate, window, overlap-add
      for (let f = 1; f < BINS - 1; f++) { re[N_FFT - f] = re[f]; im[N_FFT - f] = -im[f]; }
      im[0] = 0; im[BINS - 1] = 0;
      for (let n = 0; n < N_FFT; n++) im[n] = -im[n];
      fft(re, im);
      const o = t * HOP;
      for (let n = 0; n < N_FFT; n++) { y[o + n] += (re[n] / N_FFT) * WINDOW[n]; wsum[o + n] += WINDOW[n] * WINDOW[n]; }
    }
    // torch.istft(center=True): divide by the summed squared window, drop the padding, length hop * (frames - 1)
    const result = new Float32Array(len), n = Math.min(len, HOP * (frames - 1));
    for (let i = 0; i < n; i++) { const w = wsum[i + pad]; result[i] = w > 1e-11 ? y[i + pad] / w : 0; }
    return result;
  }
}
