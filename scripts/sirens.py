#!/usr/bin/env python3
"""Police sirens and a helicopter for the wanted level, rendered once into seamless loops (numpy + ffmpeg).

Each car is an electronic siren (a square-ish tone) through a horn speaker, driving around you: its distance,
direction and the Doppler shift change as it goes, and the street throws it back from the facades. Every file is
one loop of L seconds plus X seconds that repeat its start, so the page can lay copies end to end and cross over
inside identical sound (no click, whatever delay the MP3 decoder adds).

  site/sfx/siren-a.mp3   one car, close: wail and yelp in turns
  site/sfx/siren-b.mp3   two more cars further off
  site/sfx/heli.mp3      a helicopter circling overhead
"""
import os
import subprocess
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SR = 32000
L = 16.0          # loop length in seconds
X = 0.4           # repeated start, for the crossover
C = 343.0         # speed of sound
N = int(SR * L)
T = np.arange(3 * N + int(SR * X)) / SR  # three loops: we keep the middle one, so reverb and filters are settled
rng = np.random.default_rng(7)


def ease(x):
    return 0.5 - 0.5 * np.cos(np.pi * np.clip(x, 0, 1))


def pattern(t, lo, hi, offset):
    """US-style pattern over one loop: two slow wails (4 s each), then 8 s of fast yelps."""
    u = (t + offset) % L
    f = np.empty_like(u)
    w = u < 8
    p = u[w] % 4.0                                   # wail: up in 1.7 s, down in 2.3 s
    up = p < 1.7
    g = np.where(up, ease(p / 1.7) ** 0.8, 1 - ease((p - 1.7) / 2.3) ** 1.3)
    f[w] = lo + (hi - lo) * g
    q = (u[~w] - 8) % (8 / 25)                       # yelp: 25 sweeps in 8 s
    f[~w] = lo * 1.08 + (hi * 1.02 - lo * 1.08) * ease(np.minimum(q / 0.19, 1) - np.maximum((q - 0.19) / 0.13, 0))
    return f


def tone(freq):
    """Band-limited square-ish wave with a little even-harmonic grit, from an instantaneous frequency."""
    phase = 2 * np.pi * np.cumsum(freq) / SR
    out = np.zeros_like(freq)
    for k in range(1, 16):
        amp = (1 / k) if k % 2 else (0.12 / k)
        alias = np.clip((SR * 0.45 - k * freq) / 800, 0, 1)   # fade out harmonics nearing Nyquist
        out += amp * alias * np.sin(k * phase + 0.3 * k)
    return out


def fir(x, fn):
    """Filter by a frequency response fn(f) (whole-signal FFT; fine, we only keep the settled middle)."""
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(spec * fn(f), len(x))


def peak(f, f0, q, gain):
    return 1 + gain / (1 + (q * (f / f0 - f0 / np.maximum(f, 1))) ** 2)


def horn(f):
    hp = 1 / np.sqrt(1 + (480 / np.maximum(f, 1)) ** 4)
    lp = 1 / np.sqrt(1 + (f / 5200) ** 4)
    return hp * lp * peak(f, 1150, 1.4, 1.6) * peak(f, 2700, 2.0, 0.7)


def car(lo, hi, offset, r0, r1, turn, pan0):
    """One car driving a loop around you: r0 to r1 metres, `turn` laps per loop."""
    a = 2 * np.pi * turn * T / L + offset
    r = r0 + (r1 - r0) * (0.5 + 0.5 * np.cos(a))
    vr = np.gradient(r, 1 / SR)                      # metres per second towards (-) or away (+)
    f = pattern(T, lo, hi, offset) * C / (C + vr)
    cycles = np.sum(f[N:2 * N]) / SR                 # a whole number of cycles per loop keeps the loop seamless
    f *= round(cycles) / cycles
    s = fir(tone(f), horn)
    s = np.tanh(1.6 * s / np.max(np.abs(s))) / np.tanh(1.6)
    gain = 18 / r
    far = np.mean(r)
    s = fir(s, lambda fr: 1 / np.sqrt(1 + (fr / (9000 - 40 * far)) ** 2))   # air and walls take the highs
    pan = np.clip(pan0 + 0.8 * np.sin(a), -1, 1)
    return np.stack([s * gain * np.sqrt(0.5 * (1 - pan)), s * gain * np.sqrt(0.5 * (1 + pan))])


def street_ir(seconds=1.5):
    """A street between houses: a few strong early echoes from the facades, then a short, dark tail."""
    n = int(SR * seconds)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch in range(2):
        for d, g in ((0.019, 0.5), (0.033, 0.42), (0.051, 0.33), (0.074, 0.27), (0.108, 0.2), (0.149, 0.14)):
            i = int((d + rng.uniform(-0.004, 0.004)) * SR)
            ir[ch, i] += g * rng.choice([-1, 1])
        tail = rng.standard_normal(n) * np.exp(-t / 0.28) * 0.06
        ir[ch] += fir(tail, lambda f: 1 / np.sqrt(1 + (f / 3500) ** 2))
    ir[:, 0] = 1.0
    return ir


def reverb(x, ir, wet):
    out = np.empty_like(x)
    for ch in range(2):
        n = len(x[ch]) + len(ir[ch])
        y = np.fft.irfft(np.fft.rfft(x[ch], n) * np.fft.rfft(ir[ch], n), n)[: len(x[ch])]
        out[ch] = x[ch] + wet * (y - x[ch])
    return out


def heli():
    """Main rotor blade slap at 11.5 per second, a tail rotor buzz and the turbine, circling slowly."""
    out = np.zeros(len(T))
    rate = 11.5
    noise = np.resize(rng.standard_normal(N), len(T))  # the same noise every loop
    body = fir(noise, lambda f: peak(f, 160, 1.2, 4) / np.sqrt(1 + (f / 700) ** 4) / np.sqrt(1 + (60 / np.maximum(f, 1)) ** 4))
    ph = (T * rate) % 1
    env = np.exp(-ph / 0.09) * (0.75 + 0.25 * np.cos(2 * np.pi * T * rate / 2))
    out += body * env
    out += 0.35 * np.sin(2 * np.pi * 82 * T) * (0.5 + 0.5 * np.cos(2 * np.pi * T * 15))
    out += 0.05 * np.sin(2 * np.pi * 1650 * T) + 0.025 * np.sin(2 * np.pi * 3300 * T)
    a = 2 * np.pi * T / L
    dist = 1 - 0.45 * (0.5 + 0.5 * np.cos(a))
    out *= dist
    pan = 0.7 * np.sin(a)
    return np.stack([out * np.sqrt(0.5 * (1 - pan)), out * np.sqrt(0.5 * (1 + pan))])


def write(name, x, level_db):
    x = x[:, N:2 * N + int(SR * X)]                 # the settled middle loop plus the repeated start
    x = x / np.max(np.abs(x)) * 10 ** (level_db / 20)
    raw = (np.clip(x.T, -1, 1) * 32767).astype("<i2").tobytes()
    path = os.path.join(ROOT, "site", "sfx", name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "64k", path], input=raw, check=True)
    print(name, os.path.getsize(path) // 1024, "KB")


ir = street_ir()
a = car(680, 1480, 0.0, 22, 75, 1, -0.2)
write("siren-a.mp3", reverb(a, ir, 0.45), -1.5)
b = car(720, 1560, 4.7, 70, 160, 1, 0.5) + 0.8 * car(640, 1400, 9.9, 110, 220, 2, -0.6)
write("siren-b.mp3", reverb(b, ir, 0.7), -3)
write("heli.mp3", reverb(heli(), ir, 0.2), -2)
