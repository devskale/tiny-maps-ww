#!/usr/bin/env python3
"""The wake word's model (docs/wake-word.md): a tiny keyword spotter for "Hey Maps", trained here with numpy alone.

    python3 -I scripts/kws_train.py <work folder> [--speech <folder of 16 kHz wavs> ...] [--eval-only]

<work>/synth holds the clips of scripts/kws_synth.mjs (pos/, neg/). --speech folders are real or other speech that
must not wake the map (the speech bench's recordings); every third file of them is kept out of training and used to
count false accepts. Out: <work>/hey-maps.json (the weights, for site/kws/hey-maps.json) and <work>/report.json.

Features (the same in site/kws-worklet.js, checked by scripts/test_kws.mjs): 16 kHz, 25 ms Hann window, 20 ms hop,
512-point FFT, 32 mel bands from 80 to 7600 Hz, log; over a window of 64 frames (1.28 s) each band's mean is taken off.
Model: two 1-D convolutions over time (8 frames, then 5, stride 2, 32 channels), the maximum over four parts of the
window, two dense layers: 17,000 weights. A window is the wake word when it ends within its last 0.2 s.
"""
import base64, glob, json, os, sys, wave
from multiprocessing import get_context
import numpy as np

SR, WIN, HOP, NFFT, NMEL, T = 16000, 400, 320, 512, 32, 64
K1, K2, C = 8, 5, 32
rng = np.random.default_rng(7)


def read(path):
    with wave.open(path) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768
        if w.getnchannels() > 1:
            a = a.reshape(-1, w.getnchannels()).mean(1)
        r = w.getframerate()
    if r != SR:
        a = np.interp(np.arange(0, len(a), r / SR), np.arange(len(a)), a).astype(np.float32)
    return a


def mel_bank():
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    inv = lambda m: 700 * (10 ** (m / 2595) - 1)
    pts = inv(np.linspace(mel(80), mel(7600), NMEL + 2))
    bins = pts * NFFT / SR
    fb = np.zeros((NMEL, NFFT // 2 + 1), np.float32)
    k = np.arange(NFFT // 2 + 1)
    for m in range(NMEL):
        a, b, c = bins[m], bins[m + 1], bins[m + 2]
        fb[m] = np.maximum(0, np.minimum((k - a) / (b - a), (c - k) / (c - b)))
    return fb


FB = mel_bank()
HANN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(WIN) / WIN)).astype(np.float32)


def logmel(x):
    """frames x NMEL for a signal (no normalisation)"""
    n = 1 + (len(x) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n)[:, None]
    spec = np.abs(np.fft.rfft(x[idx] * HANN, NFFT)) ** 2
    return np.log(spec @ FB.T + 1e-6).astype(np.float32)


def norm(f):
    """a window's features with each band's mean taken off (frames x NMEL, or batch x frames x NMEL)"""
    return f - f.mean(axis=-2, keepdims=True)


# ---------------------------------------------------------------- sound: what a car, a street and a phone add
def colored(n, kind):
    w = rng.standard_normal(n).astype(np.float32)
    if kind == "white":
        return w
    spec = np.fft.rfft(w)
    f = np.maximum(1, np.arange(len(spec)))
    spec = spec / (f ** (0.5 if kind == "pink" else 1.0))
    if kind == "engine":   # low rumble with a hum
        spec = spec / f ** 0.5
        o = np.fft.irfft(spec, n).astype(np.float32)
        t = np.arange(n) / SR
        f0 = rng.uniform(40, 120)
        o = o / (np.abs(o).max() + 1e-9) + 0.5 * np.sin(2 * np.pi * f0 * t) + 0.25 * np.sin(4 * np.pi * f0 * t)
        return o.astype(np.float32)
    return np.fft.irfft(spec, n).astype(np.float32)


def music(n):
    """something like music: chords of decaying harmonic notes on a beat (no recording of music is on this computer)"""
    t = np.arange(n) / SR
    o = np.zeros(n, np.float32)
    bpm = rng.uniform(70, 150)
    beat = 60 / bpm
    root = rng.uniform(110, 330)
    for k in range(int(n / SR / beat) + 1):
        for semi in rng.choice([0, 3, 4, 7, 10, 12, 15, 19], size=3, replace=False):
            f = root * 2 ** (semi / 12)
            s = int(k * beat * SR)
            if s >= n:
                continue
            tt = t[: n - s]
            note = sum(np.sin(2 * np.pi * f * h * tt) / h for h in (1, 2, 3, 4)) * np.exp(-tt / rng.uniform(0.2, 0.8))
            o[s:] += note.astype(np.float32)
        s = int(k * beat * SR)
        if s < n:   # a drum: a burst of noise
            d = min(n - s, int(0.08 * SR))
            o[s : s + d] += 2 * rng.standard_normal(d).astype(np.float32) * np.exp(-np.arange(d) / (0.02 * SR))
    return o


def rms(x):
    return float(np.sqrt(np.mean(x ** 2) + 1e-12))


def speed(x, f):
    return np.interp(np.arange(0, len(x), f), np.arange(len(x)), x).astype(np.float32)


def reverb(x):
    n = int(rng.uniform(0.05, 0.3) * SR)
    ir = rng.standard_normal(n).astype(np.float32) * np.exp(-np.arange(n) / (n / 4))
    ir[0] = 1 / rng.uniform(0.2, 0.6)
    return np.convolve(x, ir / np.abs(ir).sum())[: len(x)].astype(np.float32)


def trim(x):
    """the clip without the silence around it"""
    e = np.abs(x)
    thr = max(0.02, 0.08 * e.max())
    on = np.nonzero(e > thr)[0]
    return x[max(0, on[0] - 480) : on[-1] + 480] if len(on) else x


def channel(x):
    """a phone's microphone: a tilt, a gain, sometimes clipping"""
    if rng.random() < 0.5:
        a = rng.uniform(-0.6, 0.6)
        x = np.append(x[0], x[1:] - a * x[:-1]).astype(np.float32)
    x = x * (10 ** (rng.uniform(-26, -6) / 20) / (rms(x) + 1e-9))
    if rng.random() < 0.1:
        x = np.clip(x, -0.3, 0.3)
    return np.clip(x, -1, 1).astype(np.float32)


class Sounds:
    def __init__(self, speech):
        self.speech = speech   # clips of speech that is not the wake word

    def noise(self, n):
        kind = rng.choice(["white", "pink", "brown", "engine", "babble", "music", "talk"], p=[0.08, 0.17, 0.1, 0.25, 0.15, 0.1, 0.15])
        if kind in ("babble", "talk") and self.speech:
            o = np.zeros(n, np.float32)
            for _ in range(4 if kind == "babble" else 1):
                s = self.speech[rng.integers(len(self.speech))]
                s = np.tile(s, 1 + n // max(1, len(s)))
                a = rng.integers(0, len(s) - n + 1)
                o += s[a : a + n] / (rms(s) + 1e-9)
            return o
        if kind == "music":
            return music(n)
        return colored(n, kind if kind not in ("babble", "talk") else "pink")

    def window(self, clip, positive, snr=None):
        """1.28 s plus a little: the clip ending near the end (a wake word within its last 0.2 s), sound around it"""
        n = WIN + HOP * (T - 1)
        clip = trim(clip)
        # (faster and higher, slower and lower: as other mouths and other tempers say it)
        clip = speed(clip, rng.uniform(0.8, 1.25))
        if rng.random() < 0.3:
            clip = reverb(clip)
        clip = clip / (rms(clip) + 1e-9)
        out = np.zeros(n, np.float32)
        end = n - int(rng.uniform(0, 0.2) * SR) if positive else n - int(rng.uniform(0, 0.5) * SR)
        a = end - len(clip)
        if a < 0:
            clip, a = clip[-end:], 0
        out[a : a + len(clip)] = clip
        # (talk before the word, as in a car: someone speaks, then says it)
        if a > 4000 and rng.random() < 0.35 and self.speech:
            s = self.speech[rng.integers(len(self.speech))]
            m = min(len(s), a - int(rng.uniform(0.1, 0.3) * SR))
            if m > 1600:
                out[a - int(0.1 * SR) - m : a - int(0.1 * SR)] += rng.uniform(0.4, 1.0) * s[-m:] / (rms(s) + 1e-9)
        snr = rng.uniform(3, 30) if snr is None else snr
        if rng.random() < 0.92 or snr < 40:
            nz = self.noise(n)
            out = out + nz * (10 ** (-snr / 20) / (rms(nz) + 1e-9))
        return channel(out)

    def background(self, n=None):
        n = n or WIN + HOP * (T - 1)
        return channel(self.noise(n))


# ---------------------------------------------------------------- the model, forward and backward
def init():
    he = lambda i, o: (rng.standard_normal((i, o)) * np.sqrt(2 / i)).astype(np.float32)
    return {"w1": he(K1 * NMEL, C), "b1": np.zeros(C, np.float32), "w2": he(K2 * C, C), "b2": np.zeros(C, np.float32),
            "w3": he(4 * C, C), "b3": np.zeros(C, np.float32), "w4": he(C, 1), "b4": np.zeros(1, np.float32)}


N1 = (T - K1) // 2 + 1      # 29 steps
N2 = (N1 - K2) // 2 + 1     # 13 steps
I1 = (np.arange(K1)[None, :] + 2 * np.arange(N1)[:, None])
I2 = (np.arange(K2)[None, :] + 2 * np.arange(N2)[:, None])
SEG = [(0, 4), (3, 7), (6, 10), (9, 13)]


def forward(p, x, keep=False):
    B = x.shape[0]
    c1 = x[:, I1, :].reshape(B, N1, K1 * NMEL)
    h1 = np.maximum(0, c1 @ p["w1"] + p["b1"])
    c2 = h1[:, I2, :].reshape(B, N2, K2 * C)
    h2 = np.maximum(0, c2 @ p["w2"] + p["b2"])
    arg = [h2[:, a:b].argmax(1) + a for a, b in SEG]
    pool = np.concatenate([np.take_along_axis(h2, g[:, None, :], 1)[:, 0] for g in arg], 1)
    h3 = np.maximum(0, pool @ p["w3"] + p["b3"])
    z = (h3 @ p["w4"] + p["b4"])[:, 0]
    return (z, (c1, h1, c2, h2, arg, pool, h3)) if keep else z


def backward(p, x, y, wpos):
    z, (c1, h1, c2, h2, arg, pool, h3) = forward(p, x, True)
    B = len(y)
    s = 1 / (1 + np.exp(-z))
    w = np.where(y > 0, wpos, 1.0)
    loss = float(np.mean(w * (np.logaddexp(0, z) - y * z)))
    dz = (w * (s - y) / B).astype(np.float32)[:, None]
    g = {"w4": h3.T @ dz, "b4": dz.sum(0)}
    d3 = (dz @ p["w4"].T) * (h3 > 0)
    g["w3"], g["b3"] = pool.T @ d3, d3.sum(0)
    dpool = d3 @ p["w3"].T
    d2 = np.zeros_like(h2)
    for k, gi in enumerate(arg):
        np.add.at(d2, (np.arange(B)[:, None], gi, np.arange(C)[None, :]), dpool[:, k * C : (k + 1) * C])
    d2 *= h2 > 0
    g["w2"], g["b2"] = c2.reshape(-1, K2 * C).T @ d2.reshape(-1, C), d2.sum((0, 1))
    dc2 = (d2 @ p["w2"].T).reshape(B, N2, K2, C)
    d1 = np.zeros_like(h1)
    np.add.at(d1, (slice(None), I2), dc2)
    d1 *= h1 > 0
    g["w1"], g["b1"] = c1.reshape(-1, K1 * NMEL).T @ d1.reshape(-1, C), d1.sum((0, 1))
    return loss, g


def stream_scores(p, x, step=3):
    """the score at every third frame of a long signal, as the page computes it"""
    f = logmel(x)
    if len(f) < T:
        return np.zeros(0)
    idx = np.arange(T)[None, :] + step * np.arange((len(f) - T) // step + 1)[:, None]
    out = []
    for a in range(0, len(idx), 512):
        out.append(forward(p, norm(f[idx[a : a + 512]])))
    return 1 / (1 + np.exp(-np.concatenate(out)))


def hits(scores, thr, step=3):
    """wake-ups in a stream: two scores in a row over the threshold, then deaf for 2 s"""
    n, i, hop = 0, 1, step * HOP / SR
    while i < len(scores):
        if scores[i] >= thr and scores[i - 1] >= thr:
            n += 1
            i += int(2 / hop)
        i += 1
    return n


_BATCH = None


def _job(job):
    return _BATCH(job)


def main():
    args = sys.argv[1:]
    work = args[0]
    speech_dirs = [args[i + 1] for i, a in enumerate(args) if a == "--speech"]
    lst = json.load(open(f"{work}/synth/list.json"))
    # held out, never trained on: the Croatian voice and one variant of each German speaker
    held = lambda v: v == "hr" or v in ("de1-s1.12-p0", "de0-s0.9-p2")
    pos_tr = [read(f"{work}/synth/{e['file']}") for e in lst if e["kind"] == "pos" and not held(e["voice"])]
    pos_te = [read(f"{work}/synth/{e['file']}") for e in lst if e["kind"] == "pos" and held(e["voice"])]
    neg_tr = [read(f"{work}/synth/{e['file']}") for e in lst if e["kind"] == "neg" and not held(e["voice"])]
    neg_te = [read(f"{work}/synth/{e['file']}") for e in lst if e["kind"] == "neg" and held(e["voice"])]
    sp_tr, sp_te = [], []
    for d in speech_dirs:
        for i, f in enumerate(sorted(glob.glob(f"{d}/*.wav"))):
            a = read(f)
            if len(a) > SR // 2:
                (sp_te if i % 3 == 2 else sp_tr).append(a)
    print(f"wake word clips {len(pos_tr)} + {len(pos_te)} held out; near misses and sentences {len(neg_tr)} + {len(neg_te)}; other speech {len(sp_tr)} + {len(sp_te)}")
    S, Ste = Sounds(sp_tr + neg_tr), Sounds(sp_te + neg_te)
    n = WIN + HOP * (T - 1)

    global _BATCH

    def batch(src, pos, neg, sp, npos, nneg):
        xs, ys = [], []
        for _ in range(npos):
            xs.append(src.window(pos[rng.integers(len(pos))], True)); ys.append(1)
        for _ in range(nneg):
            r = rng.random()
            if r < 0.4:      # a near miss or a sentence, ending where a wake word would
                xs.append(src.window(neg[rng.integers(len(neg))], False))
            elif r < 0.8 and sp:    # any stretch of other speech
                s = sp[rng.integers(len(sp))]
                s = np.tile(s, 1 + n // len(s)); a = rng.integers(0, len(s) - n + 1)
                w = s[a : a + n] / (rms(s) + 1e-9)
                if rng.random() < 0.6:
                    nz = src.noise(n); w = w + nz * (10 ** (-rng.uniform(3, 30) / 20) / (rms(nz) + 1e-9))
                xs.append(channel(w))
            elif r < 0.9:    # half a wake word: its start alone, or its end alone
                c = trim(pos[rng.integers(len(pos))]); h = len(c) // 2
                xs.append(src.window(c[:h] if rng.random() < 0.5 else c[h:], False))
            else:
                xs.append(src.background())
            ys.append(0)
        f = norm(np.stack([logmel(x) for x in xs]))
        # (a few neighbouring bands blanked in a third of the windows: no single band may carry the word)
        for i in range(len(f)):
            if rng.random() < 0.33:
                a0 = rng.integers(0, NMEL - 5)
                f[i, :, a0 : a0 + rng.integers(2, 6)] = 0
        return f, np.array(ys, np.float32)

    def _batch(job):
        # (one share of the windows, in a process of its own with its own random numbers)
        global rng
        seed, test = job
        rng = np.random.default_rng(seed)
        return batch(Ste, pos_te, neg_te, sp_te, 60, 140) if test else batch(S, pos_tr, neg_tr, sp_tr, 60, 140)

    _BATCH = _batch

    out = f"{work}/hey-maps.json"
    if "--eval-only" in args:
        j = json.load(open(out))
        p = {k: np.frombuffer(base64.b64decode(v["b64"]), "<f4").reshape(v["shape"]) for k, v in j["weights"].items()}
    else:
        p = init()
        m = {k: np.zeros_like(v) for k, v in p.items()}
        v2 = {k: np.zeros_like(v) for k, v in p.items()}
        shares, rounds, B = int(os.environ.get("KWS_SHARES", "260")), int(os.environ.get("KWS_ROUNDS", "8")), 200
        with get_context("fork").Pool(min(28, os.cpu_count() or 4)) as pool:   # (fork: the workers see the sounds loaded above)
            made = pool.map(_job, [(1000 + i, False) for i in range(shares)], chunksize=1)
            test = pool.map(_job, [(9000 + i, True) for i in range(12)], chunksize=1)
        X, Y = np.concatenate([a for a, _ in made]), np.concatenate([b for _, b in made])
        xt, yt = np.concatenate([a for a, _ in test]), np.concatenate([b for _, b in test])
        print(f"{len(X)} windows to train on ({int(Y.sum())} with the wake word), {len(xt)} held out", flush=True)
        steps, step = rounds * (len(X) // B), 0
        for r in range(1, rounds + 1):
            order = rng.permutation(len(X))
            for a in range(0, len(X) - B + 1, B):
                step += 1
                i = order[a : a + B]
                loss, g = backward(p, X[i], Y[i], 1.0)
                lr = 2e-3 * min(1, step / 100) * (0.5 * (1 + np.cos(np.pi * step / steps)) * 0.95 + 0.05)
                for k in p:
                    gk = g[k] + 1e-4 * p[k] * (k[0] == "w")
                    m[k] = 0.9 * m[k] + 0.1 * gk
                    v2[k] = 0.999 * v2[k] + 0.001 * gk * gk
                    p[k] -= (lr * (m[k] / (1 - 0.9 ** step)) / (np.sqrt(v2[k] / (1 - 0.999 ** step)) + 1e-8)).astype(np.float32)
            if r % 2 == 0 or r == rounds:
                sc = 1 / (1 + np.exp(-forward(p, xt)))
                print(f"round {r} loss {loss:.4f}  held-out windows: hit {np.mean(sc[yt > 0] > 0.5):.3f} false {np.mean(sc[yt == 0] > 0.5):.4f}", flush=True)

    # ---------------- measured on what was held out
    # hit rate: each held-out wake word in a stream of 4 s (sound, then the word), at several noise levels
    report = {"heldout_voices": ["hr", "de1-s1.12-p0", "de0-s0.9-p2"], "hit": {}, "false_per_hour": {}}
    streams = {}
    for snr in (30, 15, 5):
        ss = []
        for c in pos_te:
            for _ in range(6):
                pre = Ste.background(int(2.6 * SR))
                w = Ste.window(c, True, snr)
                ss.append(stream_scores(p, np.concatenate([pre * (rms(w) / (rms(pre) + 1e-9)) * 10 ** (-snr / 20), w, np.zeros(int(0.3 * SR), np.float32)])))
        streams[snr] = ss
    # false accepts: held-out speech and sound, as streams
    neg_streams = {
        "real speech (bench recordings, held out)": [stream_scores(p, channel(s)) for s in sp_te],
        "near misses and sentences (held-out voices)": [stream_scores(p, channel(np.concatenate([trim(c), np.zeros(8000, np.float32)]))) for c in neg_te],
        "noise (engine, street-like, babble)": [stream_scores(p, Ste.background(30 * SR)) for _ in range(12)],
        "music-like sound (synthetic)": [stream_scores(p, channel(music(30 * SR))) for _ in range(8)],
    }
    secs = {k: sum(len(s) for s in v) * 3 * HOP / SR for k, v in neg_streams.items()}
    for extra in [a for i, a in enumerate(args) if i > 0 and args[i - 1] == "--stream"]:
        a = read(extra)
        neg_streams[os.path.basename(extra)] = [stream_scores(p, a)]
        secs[os.path.basename(extra)] = len(a) / SR
    print("\nthreshold  hit@30dB hit@15dB hit@5dB   false accepts per hour: " + " | ".join(f"{k} ({secs[k] / 60:.1f} min)" for k in neg_streams))
    best = None
    for thr in (0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98):
        hit = {snr: float(np.mean([hits(s, thr) > 0 for s in ss])) for snr, ss in streams.items()}
        fa = {k: sum(hits(s, thr) for s in v) / (secs[k] / 3600) for k, v in neg_streams.items()}
        fa_all = sum(sum(hits(s, thr) for s in v) for v in neg_streams.values()) / (sum(secs.values()) / 3600)
        report["hit"][str(thr)] = hit; report["false_per_hour"][str(thr)] = {**fa, "all": fa_all}
        print(f"{thr:<9}  {hit[30]:.3f}    {hit[15]:.3f}    {hit[5]:.3f}     " + " | ".join(f"{fa[k]:.1f}" for k in neg_streams) + f"   all {fa_all:.1f}")
    report["minutes"] = {k: v / 60 for k, v in secs.items()}
    # (for scripts/test_kws.mjs: one held-out clip's scores, which the page's code must reproduce)
    pe = [e for e in lst if e["kind"] == "pos" and held(e["voice"])][0]
    px = np.concatenate([np.zeros(SR, np.float32), read(f"{work}/synth/{pe['file']}"), np.zeros(SR // 2, np.float32)])
    report["parity"] = {"file": pe["file"], "lead": SR, "tail": SR // 2, "scores": [round(float(v), 5) for v in stream_scores(p, px)]}
    if "--eval-only" not in args:
        w = {k: {"shape": list(v.shape), "b64": base64.b64encode(v.astype("<f4").tobytes()).decode()} for k, v in p.items()}
        json.dump({"word": "Hey Maps", "sr": SR, "win": WIN, "hop": HOP, "nfft": NFFT, "nmel": NMEL, "fmin": 80, "fmax": 7600, "frames": T, "k1": K1, "k2": K2, "c": C,
                   "seg": SEG, "step": 3, "threshold": 0.9, "weights": w}, open(out, "w"))
        print("wrote", out, os.path.getsize(out), "bytes")
    json.dump(report, open(f"{work}/report.json", "w"), indent=1)


if __name__ == "__main__":
    main()
