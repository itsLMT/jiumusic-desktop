# -*- coding: utf-8 -*-
"""声澜内置原创曲库合成器：纯 NumPy 合成 + FFmpeg 24bit/96kHz FLAC 母带写出。"""
import os, sys, time, json, subprocess, math
import numpy as np

SR = 96000
TAU = 2.0 * np.pi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'audio')
os.makedirs(OUT_DIR, exist_ok=True)

# ---------- 基础工具 ----------
def mtof(m):
    return 440.0 * (2.0 ** ((float(m) - 69.0) / 12.0))

def sec(n):
    return np.arange(int(n), dtype=np.float64) / SR

def fade_edges(x, fi=0.01, fo=0.03):
    n = len(x)
    a = min(int(fi * SR), n // 2)
    b = min(int(fo * SR), n // 2)
    if a > 0:
        w = np.linspace(0.0, 1.0, a, dtype=np.float32)
        x[:a] *= 0.5 - 0.5 * np.cos(np.pi * w)
    if b > 0:
        w = np.linspace(0.0, 1.0, b, dtype=np.float32)
        x[-b:] *= 0.5 + 0.5 * np.cos(np.pi * w)
    return x

def smooth_env(n, attack, release):
    e = np.ones(n, dtype=np.float32)
    a = min(int(attack * SR), n)
    r = min(int(release * SR), n)
    if a > 0:
        e[:a] *= (0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, a, dtype=np.float32)))
    if r > 0:
        e[-r:] *= (0.5 + 0.5 * np.cos(np.linspace(0.0, np.pi, r, dtype=np.float32)))
    return e

def band_noise(n, lo, hi, seed):
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(n).astype(np.float64)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    H = np.ones_like(f)
    if lo:
        H *= 1.0 / np.sqrt(1.0 + (lo / np.maximum(f, 1e-6)) ** 4)
    if hi:
        H *= 1.0 / np.sqrt(1.0 + (f / hi) ** 4)
    y = np.fft.irfft(X * H, n)
    y = y / (np.max(np.abs(y)) + 1e-9)
    return y.astype(np.float32)

def pan_lr(pan):
    p = (max(-1.0, min(1.0, pan)) + 1.0) * 0.25 * np.pi
    return float(np.cos(p)), float(np.sin(p))

class Stereo:
    def __init__(self, n):
        self.L = np.zeros(n, dtype=np.float32)
        self.R = np.zeros(n, dtype=np.float32)
        self.n = n
    def add(self, sig, at, gain=1.0, pan=0.0):
        i = int(round(at * SR))
        if i < 0:
            sig = sig[-i:]
            i = 0
        if i >= self.n or len(sig) == 0:
            return
        m = min(len(sig), self.n - i)
        gl, gr = pan_lr(pan)
        self.L[i:i + m] += sig[:m] * (gain * gl)
        self.R[i:i + m] += sig[:m] * (gain * gr)
    def add_stereo(self, L2, R2, at, gain=1.0):
        i = int(round(at * SR))
        if i < 0:
            L2 = L2[-i:]; R2 = R2[-i:]; i = 0
        if i >= self.n:
            return
        m = min(len(L2), self.n - i)
        self.L[i:i + m] += L2[:m] * gain
        self.R[i:i + m] += R2[:m] * gain

# ---------- 音色 ----------
class Bank:
    def __init__(self, seed=1):
        self.seed = seed
        self.cache = {}
    def _key(self, *args):
        return tuple(round(a, 4) if isinstance(a, float) else a for a in args)
    def pluck(self, midi, tone='saw', dur=0.55, decay=12.0, harmonics=8):
        key = self._key('pk', midi, tone, dur, decay, harmonics)
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi)
        n = int(dur * SR)
        t = sec(n)
        y = np.zeros(n, dtype=np.float64)
        if tone == 'tri':
            seq = range(1, harmonics * 2, 2)
            for i, k in enumerate(seq):
                if f * k > SR * 0.43:
                    break
                y += (1.0 / (k ** 1.55)) * ((-1.0) ** i) * np.sin(TAU * f * k * t + 0.4 * k)
            y *= 1.25
        elif tone == 'sine':
            y = np.sin(TAU * f * t) + 0.25 * np.sin(TAU * 2 * f * t) * np.exp(-t * decay * 1.5)
        elif tone == 'glass':
            for k, a, dm in [(1, 1.0, 1.0), (2.76, 0.38, 1.8), (5.40, 0.2, 3.0), (8.93, 0.08, 4.5)]:
                if f * k > SR * 0.44:
                    break
                y += a * np.sin(TAU * f * k * t + 0.3 * k) * np.exp(-t * decay * dm)
        else:
            for k in range(1, harmonics + 1):
                if f * k > SR * 0.43:
                    break
                y += (1.0 / (k ** 1.15)) * np.sin(TAU * f * k * t + 0.25 * k)
        env = (1.0 - np.exp(-t * 900.0)) * np.exp(-t * decay)
        y = (y * env).astype(np.float32)
        y = fade_edges(y, 0.002, 0.04)
        y *= 0.32 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y
    def bell(self, midi, dur=3.2, decay=1.0):
        key = self._key('bl', midi, dur, decay)
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi); n = int(dur * SR); t = sec(n)
        y = np.zeros(n, dtype=np.float64)
        partials = [(1.0, 1.0, 1.0, 0.0), (2.005, 0.42, 1.55, 0.2), (2.76, 0.26, 2.1, 0.5), (4.07, 0.14, 2.9, 0.4), (5.40, 0.1, 3.8, 0.1), (8.93, 0.05, 5.6, 0.6)]
        for ratio, amp, dm, ph in partials:
            if f * ratio > SR * 0.43:
                break
            y += amp * np.sin(TAU * f * ratio * t + ph) * np.exp(-t * decay * dm * (0.75 + f / 1800.0))
        y *= (1.0 - np.exp(-t * 500.0))
        y = fade_edges(y.astype(np.float32), 0.002, 0.12)
        y *= 0.3 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y
    def piano(self, midi, dur=4.2, vel=0.75, bright=0.45):
        key = self._key('pn', midi, dur, round(vel, 1), bright)
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi); n = int(dur * SR); t = sec(n)
        rng = np.random.default_rng(self.seed + int(midi * 7) + 3)
        y = np.zeros(n, dtype=np.float64)
        partials = [(1.0, 1.0, 1.0), (2.002, 0.46, 1.7), (2.996, 0.24, 2.5), (4.008, 0.13, 3.2), (5.01, 0.075, 4.2), (6.02, 0.045, 5.3), (7.03, 0.028, 6.6), (8.04, 0.017, 8.0), (10.05, 0.01, 10.0)]
        decay_scale = 0.8 + (f / 1500.0) * 1.7
        for ratio, amp, decay in partials:
            if f * ratio > SR * 0.42:
                break
            a = amp * ((0.55 + bright) if ratio > 1 else 1.0)
            # 双弦微失谐
            y += a * 0.62 * np.sin(TAU * f * ratio * t + rng.uniform(0, TAU)) * np.exp(-t * decay * decay_scale / 2.6)
            y += a * 0.38 * np.sin(TAU * f * ratio * 1.0018 * t + rng.uniform(0, TAU)) * np.exp(-t * decay * decay_scale / 2.25)
        hammer = band_noise(int(0.025 * SR), 300, 2600, self.seed + midi)
        y[:len(hammer)] += hammer * 0.055
        env = (1.0 - np.exp(-t * 420.0))
        y *= env * (0.55 + 0.45 * vel)
        # 尾部包络渐弱
        tail = int(0.9 * SR)
        if n > tail:
            y[-tail:] *= np.linspace(1.0, 0.0, tail) ** 1.4
        y = y.astype(np.float32)
        y *= 0.36 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y
    def epiano(self, midi, dur=2.6, vel=0.7):
        key = self._key('ep', midi, dur, round(vel, 1))
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi); n = int(dur * SR); t = sec(n)
        idx = (1.45 + 0.8 * vel) * np.exp(-t * 4.2) + 0.18
        body = np.sin(TAU * f * t + idx * np.sin(TAU * f * 1.0 * t + 0.2))
        body *= np.exp(-t * (1.0 + 0.25 * f / 500.0))
        tine = 0.22 * np.sin(TAU * 4.0 * f * t + 0.6 * np.sin(TAU * 14.0 * f * t)) * np.exp(-t * 7.2)
        y = (body + tine) * (1.0 - np.exp(-t * 550.0)) * (0.6 + 0.4 * vel)
        tail = int(min(0.5 * SR, n * 0.4))
        y[-tail:] *= np.linspace(1.0, 0.0, tail) ** 1.3
        y = fade_edges(y.astype(np.float32), 0.002, 0.05)
        y *= 0.32 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y
    def lead(self, midi, dur=1.8, vib=5.2, depth=0.0045, harmonics=8, attack=0.045, release=0.32, tone='saw'):
        key = self._key('ld', midi, dur, vib, depth, harmonics, attack, release, tone)
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi); n = int((dur + release) * SR); t = sec(n)
        if tone == 'sine':
            y = np.sin(TAU * f * t) + 0.3 * np.sin(TAU * 2 * f * t) + 0.12 * np.sin(TAU * 3 * f * t)
        else:
            # 相位积分实现颤音
            vib_env = np.clip(t / 0.55, 0, 1)
            phase_shift = depth * np.sin(TAU * vib * t) * vib_env / vib
            base_phase = TAU * f * (t + phase_shift)
            y = np.zeros(n, dtype=np.float64)
            for k in range(1, harmonics + 1):
                if f * k > SR * 0.43:
                    break
                pk = 0.9 if tone == 'soft' else 0.35
                y += (1.0 / (k ** (1.25 if tone == 'saw' else 1.75))) * np.sin(k * base_phase + pk * k)
        env = smooth_env(n, attack, release) * (0.86 + 0.14 * np.exp(-t * 1.5))
        y = (y * env).astype(np.float32)
        y *= 0.27 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y
    def bass(self, midi, dur=1.0, tone='sub', sustain=0.65):
        key = self._key('bs', midi, dur, tone, sustain)
        if key in self.cache:
            return self.cache[key]
        f = mtof(midi); n = int((dur + 0.16) * SR); t = sec(n)
        if tone == 'sub':
            y = np.sin(TAU * f * t) + 0.14 * np.sin(TAU * 2 * f * t + 0.3) + 0.05 * np.sin(TAU * 3 * f * t)
        else:
            y = np.sin(TAU * f * t) + 0.34 * np.sin(TAU * 2 * f * t) * np.exp(-t * 3.0) + 0.18 * np.sin(TAU * 3 * f * t) * np.exp(-t * 6.0)
            y = np.tanh(y * 1.4) / 1.1
        env = (1.0 - np.exp(-t * 180.0)) * np.exp(-t * sustain) * smooth_env(n, 0.01, 0.16)
        y = (y * env).astype(np.float32)
        y *= 0.46 / (np.max(np.abs(y)) + 1e-9)
        self.cache[key] = y
        return y

def make_pad(freqs, dur, attack=1.6, release=2.4, harmonics=5, rolloff=1.9, detune=0.0032, seed=1, pan_span=0.55, lfo_rate=0.17, formant=None):
    n = int((dur + release) * SR)
    t = sec(n)
    rng = np.random.default_rng(seed)
    outL = np.zeros(n, dtype=np.float64); outR = np.zeros(n, dtype=np.float64)
    for f in freqs:
        for layer in (0, 1):
            d = (-detune if layer == 0 else detune * 0.92)
            ff = f * (1.0 + d)
            ph = rng.uniform(0, TAU)
            s = np.zeros(n, dtype=np.float64)
            for k in range(1, harmonics + 1):
                fk = ff * k
                if fk > SR * 0.43:
                    break
                if formant:
                    amp = 0.0
                    for (cf, bw, wgt) in formant:
                        amp += wgt * math.exp(-0.5 * ((fk - cf) / bw) ** 2)
                    amp += 0.08 / (k ** 1.6)
                else:
                    amp = 1.0 / (k ** rolloff)
                s += amp * np.sin(TAU * fk * t + ph * k + 0.17 * k)
            pan = (-pan_span if layer == 0 else pan_span) * rng.uniform(0.8, 1.0)
            gl, gr = pan_lr(pan)
            outL += s * gl; outR += s * gr
    env = smooth_env(n, attack, release)
    lfoL = 0.9 + 0.1 * np.sin(TAU * lfo_rate * t + rng.uniform(0, TAU))
    lfoR = 0.9 + 0.1 * np.sin(TAU * lfo_rate * 0.93 * t + rng.uniform(0, TAU))
    scale = 0.13 / math.sqrt(max(1, len(freqs)))
    L = (outL * env * lfoL).astype(np.float32) * scale
    R = (outR * env * lfoR).astype(np.float32) * scale
    # soft ceiling
    pk = max(np.max(np.abs(L)), np.max(np.abs(R)), 1e-9)
    if pk > 0.75:
        L *= 0.75 / pk; R *= 0.75 / pk
    return L, R

def make_choir(freqs, dur, attack=1.2, release=2.2, seed=3):
    return make_pad(freqs, dur, attack=attack, release=release, harmonics=14, rolloff=1.6, detune=0.004, seed=seed,
                    pan_span=0.7, lfo_rate=0.22, formant=[(720.0, 130.0, 1.0), (1180.0, 160.0, 0.6), (2650.0, 280.0, 0.22)])

# ---------- 鼓组 ----------
def make_kick(seed=1, soft=False):
    n = int(0.62 * SR); t = sec(n)
    f = (44.0 if not soft else 48.0) + (100.0 if not soft else 62.0) * np.exp(-t * (34.0 if not soft else 26.0))
    phase = TAU * np.cumsum(f) / SR
    body = np.sin(phase) * np.exp(-t * (8.2 if not soft else 7.0))
    click = (0.20 if not soft else 0.06) * np.sin(TAU * 1650 * t) * np.exp(-t * 150)
    y = np.tanh((body + click) * 1.15)
    y *= (1.0 - np.exp(-t * 2500.0))
    y = fade_edges(y.astype(np.float32), 0.002, 0.04)
    return y * (0.88 if not soft else 0.75)

def make_snare(seed=2, soft=False):
    n = int(0.34 * SR); t = sec(n)
    noise = band_noise(n, 950 if not soft else 700, 6800 if not soft else 3600, seed)
    env = (1.0 - np.exp(-t * 1400.0)) * np.exp(-t * (19.0 if not soft else 15.0))
    tone = np.sin(TAU * (188.0 - 22.0 * t) * t) * np.exp(-t * 28.0)
    y = (0.72 * noise * env + 0.42 * tone)
    y = fade_edges(np.tanh(y * 1.25).astype(np.float32), 0.001, 0.04)
    return y * (0.58 if not soft else 0.4)

def make_hat(open_=False, seed=3):
    dur = 0.32 if open_ else 0.085
    n = int(dur * SR); t = sec(n)
    noise = band_noise(n, 6500, 14500, seed)
    env = (1.0 - np.exp(-t * 3000.0)) * np.exp(-t * (15.0 if open_ else 78.0))
    y = fade_edges((noise * env).astype(np.float32), 0.001, 0.02)
    return y * (0.33 if open_ else 0.27)

def make_shaker(seed=4, gain=1.0):
    n = int(0.13 * SR); t = sec(n)
    noise = band_noise(n, 4200, 12000, seed)
    env = (1.0 - np.exp(-t * 240.0)) * np.exp(-t * 36.0)
    y = fade_edges((noise * env).astype(np.float32), 0.002, 0.02)
    return y * 0.26 * gain

def make_clap(seed=5):
    n = int(0.32 * SR); t = sec(n)
    noise = band_noise(n, 800, 4300, seed)
    env = np.zeros(n, dtype=np.float64)
    for i, (off, amp) in enumerate([(0.0, 0.65), (0.011, 0.85), (0.023, 0.75), (0.035, 1.0)]):
        d = t - off
        env += amp * (d >= 0) * (1.0 - np.exp(-np.maximum(d, 0) * 1200.0)) * np.exp(-np.maximum(d, 0) * (75.0 if i < 3 else 19.0))
    y = fade_edges((noise * env).astype(np.float32), 0.001, 0.04)
    return y * 0.42

def make_rim(seed=6):
    n = int(0.14 * SR); t = sec(n)
    tone = np.sin(TAU * 1420.0 * t) + 0.6 * np.sin(TAU * 2380.0 * t + 0.4)
    click = band_noise(n, 2500, 7000, seed) * 0.4
    y = (tone * 0.55 + click) * np.exp(-t * 72.0) * (1.0 - np.exp(-t * 3500.0))
    y = fade_edges(y.astype(np.float32), 0.001, 0.02)
    return y * 0.3

def make_tamb(seed=7):
    n = int(0.22 * SR); t = sec(n)
    noise = band_noise(n, 5200, 12000, seed)
    env = np.exp(-t * 32.0) * (0.7 + 0.3 * np.abs(np.sin(TAU * 82.0 * t)))
    y = fade_edges((noise * env).astype(np.float32), 0.003, 0.04)
    return y * 0.22

# 缓存鼓组
KICK = make_kick(1); KICK_SOFT = make_kick(2, True)
SNARE_A = make_snare(11); SNARE_B = make_snare(12); SNARE_SOFT = make_snare(13, True)
HAT_A = make_hat(False, 21); HAT_B = make_hat(False, 22); HAT_C = make_hat(False, 23)
OHAT = make_hat(True, 24)
SHAK_A = make_shaker(31); SHAK_B = make_shaker(32)
CLAP = make_clap(41); RIM = make_rim(51); TAMB = make_tamb(61)

# ---------- 噪声织体 ----------
def loop_noise(n, lo, hi, seed, loop_sec=8.0):
    L = int(loop_sec * SR)
    base = band_noise(L, lo, hi, seed)
    fade = int(0.02 * SR)
    w = np.linspace(0.0, 1.0, fade, dtype=np.float32)
    base[:fade] *= w; base[-fade:] *= 1.0 - w
    reps = int(math.ceil(n / L))
    return np.tile(base, reps)[:n].astype(np.float32)

def add_texture(out, lo, hi, seed, gain, period=14.0, phase=0.0, edges=True):
    n = out.n
    x = loop_noise(n, lo, hi, seed)
    t = np.arange(n, dtype=np.float64) / SR
    lfo = 0.55 + 0.45 * np.sin(TAU * t / period + phase)
    if edges:
        lfo *= smooth_env(n, 3.0, 4.0)
    x = x * lfo.astype(np.float32) * gain
    out.L += x
    out.R += np.roll(x, 71)

# ---------- 混响 ----------
def make_ir(rt60, seed, damp=5400.0, predelay=0.02):
    n = int(rt60 * 1.08 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    x = band_noise(n, 180.0, damp, seed)
    x *= 10.0 ** (-3.0 * t / rt60)
    x *= (1.0 - np.exp(-t * 180.0))
    # 增加早期反射
    for delay, amp in [(0.013, 0.5), (0.027, 0.38), (0.041, 0.26), (0.063, 0.2)]:
        idx = int(delay * SR)
        if idx < n:
            x[idx] += amp
    pre = int(predelay * SR)
    x = np.concatenate([np.zeros(pre, dtype=np.float32), x.astype(np.float32)])
    fade = int(0.15 * SR)
    x[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    x /= np.sqrt(np.sum(x.astype(np.float64) ** 2)) + 1e-9
    return x.astype(np.float32)

def apply_reverb(out, rt60, wet, seed, damp=5400.0, predelay=0.02):
    n = out.n
    send = ((out.L + out.R) * 0.5).astype(np.float32)
    irL = make_ir(rt60, seed, damp, predelay)
    irR = make_ir(rt60, seed + 1, damp, predelay + 0.004)
    N = 1 << (n + len(irL) - 1).bit_length()
    S = np.fft.rfft(send, N)
    yL = np.fft.irfft(S * np.fft.rfft(irL, N), N)[:n].astype(np.float32)
    yR = np.fft.irfft(S * np.fft.rfft(irR, N), N)[:n].astype(np.float32)
    del S
    out.L += yL * wet
    out.R += yR * wet
    return out

# ---------- 写出 ----------
def finalize(name, out, fade_in=0.5, fade_out=3.0, peak_target=0.92, report=None):
    L, R = out.L, out.R
    L -= np.mean(L, dtype=np.float64); R -= np.mean(R, dtype=np.float64)
    n = len(L)
    a = int(fade_in * SR); b = int(fade_out * SR)
    if a > 0:
        w = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, a, dtype=np.float32)))
        L[:a] *= w; R[:a] *= w
    if b > 0:
        w = (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, b, dtype=np.float32)))
        L[-b:] *= w; R[-b:] *= w
    pk = max(float(np.max(np.abs(L))), float(np.max(np.abs(R))), 1e-9)
    scale = peak_target / pk
    L *= scale; R *= scale
    rms = float(np.sqrt((np.mean(L.astype(np.float64) ** 2) + np.mean(R.astype(np.float64) ** 2)) * 0.5))
    out_path = os.path.join(OUT_DIR, name + '.flac')
    stereo = np.empty(n * 2, dtype='<f4')
    stereo[0::2] = L; stereo[1::2] = R
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', 'pipe:0',
           '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', '-compression_level', '8', out_path]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    p.communicate(stereo.tobytes())
    if p.returncode != 0:
        raise RuntimeError('ffmpeg failed for ' + name)
    info = {'file': name + '.flac', 'duration': round(n / SR, 3), 'peak': round(peak_target, 3), 'rms_dbfs': round(20 * math.log10(max(rms, 1e-9)), 2), 'peak_before_norm': round(pk, 3)}
    if report is not None:
        report.append(info)
    print('DONE', name, info, flush=True)

# ---------- 曲目结构辅助 ----------
def build_pad_cache(bank_seed, prog, chord_dur, attack, release, harmonics, rolloff, detune, pan_span=0.55, choir=False):
    cache = []
    for i, chord in enumerate(prog):
        freqs = [mtof(m) for m in chord]
        if choir:
            cache.append(make_choir(freqs, chord_dur, attack, release, seed=bank_seed + i * 17))
        else:
            cache.append(make_pad(freqs, chord_dur, attack, release, harmonics, rolloff, detune, seed=bank_seed + i * 17, pan_span=pan_span))
    return cache

def schedule_pads(out, cache, prog_len, bars, bars_per_chord, chord_dur, gain_at):
    for bar in range(0, bars, bars_per_chord):
        idx = (bar // bars_per_chord) % len(cache)
        g = gain_at(bar)
        if g > 0:
            L2, R2 = cache[idx]
            out.add_stereo(L2, R2, bar * 4 * (60.0 / BPM), g)

# 全局 BPM 在每首曲目里设置（便于 schedule_pads 访问）
BPM = 92.0

# =====================================================================
# 01 霓虹雨季 — 岚屿 Lanyu — F# minor — 92 BPM — 60 bars
# =====================================================================
def track_neon(report):
    global BPM
    BPM = 92.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 60
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(101)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [
        ([54, 61, 64, 68, 69], 42), ([50, 57, 61, 64, 66], 38), ([57, 64, 71, 73, 76], 45), ([52, 59, 64, 66, 68], 44),
        ([47, 54, 57, 61, 62], 35), ([50, 57, 61, 64, 66], 38), ([49, 56, 59, 63, 64], 37), ([52, 59, 62, 66, 68], 40),
    ]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(110, chords, bar * 2, 1.7, 2.6, 6, 1.7, 0.0034, 0.6)
    # 弦乐层（副歌更亮）
    str_cache = build_pad_cache(310, [[m + 12 for m in c[:4]] for c in chords], bar * 2, 1.3, 2.2, 8, 1.4, 0.003, 0.5)
    def pad_gain(b):
        if b < 8: return 0.85
        if b < 24: return 1.0
        if b < 40: return 1.06
        if b < 48: return 0.86
        if b < 56: return 1.08
        return 0.8 - (b - 56) * 0.11
    def str_gain(b):
        if 24 <= b < 40: return 0.36
        if 48 <= b < 56: return 0.44
        if 40 <= b < 48: return 0.22
        return 0.0
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        g = str_gain(b)
        if g > 0:
            out.add_stereo(*str_cache[idx], at(b), g)
    # 环境雨声织体
    add_texture(out, 450, 4600, 901, 0.026, period=17.0, phase=0.6)
    add_texture(out, 2000, 8000, 902, 0.010, period=9.0, phase=2.1)
    # 16 分音符琶音
    arp_pat = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2]
    def arp_gain(b):
        if 8 <= b < 24: return 0.38
        if 24 <= b < 40: return 0.44
        if 40 <= b < 48: return 0.28
        if 48 <= b < 56: return 0.48
        if 56 <= b < 60: return 0.34
        return 0.18
    for b in range(0, bars):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for s in range(16):
            if b < 4 and s % 2 == 1:
                continue
            idx = arp_pat[s]
            midi = tones[idx % len(tones)] + 12 + (12 if s in (3, 7, 11, 15) else 0)
            g = arp_gain(b)
            if g <= 0: continue
            vel = 0.72 + 0.28 * ((s * 5 + b * 3) % 7) / 6.0
            sig = bank.pluck(midi, 'saw', 0.55, 11.5, 8)
            out.add(sig, at(b, s * 0.25), g * vel, pan=0.38 * math.sin(s * 1.7 + b * 0.3))
    # 延迟回声
    def echo(sig_maker_gain=0.20):
        pass
    # 主贝斯
    def bass_gain(b):
        if 8 <= b < 24: return 0.62
        if 24 <= b < 40: return 0.7
        if 48 <= b < 56: return 0.74
        return 0.0
    for b in range(8, 56):
        if 40 <= b < 48: continue
        g = bass_gain(b); root = roots[(b // 2) % len(chords)]
        if g <= 0: continue
        pat = [(0.0, 1.25, 0), (1.5, 0.38, 12), (2.0, 1.15, 0), (3.25, 0.55, 7)]
        for bt, dur_beats, off in pat:
            out.add(bank.bass(root + off, dur_beats * beat, 'sub', 0.55), at(b, bt), g, pan=0.0)
    # 鼓组
    for b in range(bars):
        if b < 8 and b not in (6, 7): continue
        if 40 <= b < 48 or b >= 57: continue
        full = 24 <= b < 40 or 48 <= b < 56
        if b < 8:  # 进入前的铺垫
            out.add(HAT_B, at(b, 0), 0.16, -0.25); out.add(HAT_B, at(b, 2), 0.13, 0.25)
            continue
        out.add(KICK, at(b, 0), 0.58, 0.0)
        if full:
            out.add(KICK, at(b, 1), 0.32, 0.0); out.add(KICK, at(b, 2), 0.56, 0.0); out.add(KICK, at(b, 3), 0.32, 0.0)
            out.add(SNARE_SOFT, at(b, 1), 0.5, 0.08); out.add(SNARE_SOFT, at(b, 3), 0.54, 0.08)
            out.add(CLAP, at(b, 3), 0.18, -0.1)
            for k in range(8):
                out.add([HAT_A, HAT_B, HAT_C][(b + k) % 3], at(b, k * 0.5), 0.5 if k % 2 else 0.36, 0.3 if k % 2 else -0.25)
                if k % 2 == 1: out.add(SHAK_A if (b + k) % 2 else SHAK_B, at(b, k * 0.5 + 0.25), 0.34, 0.45)
        else:
            out.add(KICK, at(b, 2), 0.50, 0.0)
            out.add(RIM, at(b, 1), 0.5, 0.2); out.add(RIM, at(b, 3), 0.46, -0.2)
            out.add(HAT_A, at(b, 0.5), 0.28, 0.25); out.add(HAT_B, at(b, 1.5), 0.28, -0.25); out.add(HAT_C, at(b, 2.5), 0.28, 0.25); out.add(HAT_A, at(b, 3.5), 0.3, -0.25)
            out.add(SHAK_A, at(b, 3.75), 0.26, 0.4)
            if b in (22, 23, 38, 39, 54, 55):
                for s in range(4):
                    out.add(SNARE_SOFT, at(b, 3 + s * 0.25), 0.22 + 0.08 * s, 0.1)
    # 钟琴/前奏旋律
    def bell_seq(b_start, b_end, gain, octave=24, density=1.5, pan=0.35):
        pattern = [0, 2, 1, 3, 2, 1, 3, 2]
        step = 0
        b = b_start
        while b < b_end:
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            for bt in (0.0, 1.5, 3.0):
                if step % 2 == 0 and density < 2:
                    step += 1; continue
                midi = tones[pattern[step % len(pattern)] % len(tones)] + octave
                sig = bank.bell(midi, 3.2, 1.15) if (step % 2 == 0) else bank.pluck(midi, 'glass', 1.1, 5.5, 8)
                out.add(sig, at(b, bt), gain * (0.8 + 0.2 * ((step * 3) % 5) / 4.0), pan=pan * (1 if step % 2 else -1))
                step += 1
            b += 1
    bell_seq(0, 8, 0.55, 24, 2.0)
    bell_seq(8, 24, 0.27, 24, 1.6)
    bell_seq(40, 48, 0.56, 24, 1.2)
    bell_seq(56, 60, 0.5, 24, 2.0)
    # 副歌主旋律（和弦音即兴）
    def lead_melody(b_start, b_end, gain, octave=12, div=1.0):
        for b in range(b_start, b_end, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.0, 1.8, 2), (2.0, 1.0, 3), (3.5, 1.6, 1), (5.5, 0.9, 3), (6.5, 1.4, 2)]
            for bt, dur, ti in events:
                midi = tones[ti] + octave
                sig = bank.lead(midi, dur * beat * div, vib=5.0, depth=0.004, harmonics=6, attack=0.07, release=0.35, tone='soft')
                out.add(sig, at(b, bt), gain, pan=0.12 * math.sin(b * 0.7 + bt))
                out.add(bank.bell(midi + 12, 2.4, 1.3), at(b, bt), gain * 0.18, pan=-0.25)
    lead_melody(24, 40, 0.34)
    lead_melody(48, 56, 0.44)
    # 钢琴：桥段与尾声
    def piano_arp(b_start, b_end, gain, octave=12):
        pat = [0, 2, 1, 3, 2, 4, 1, 2, 0, 3, 2, 4, 1, 2, 3, 2]
        for b in range(b_start, b_end):
            ci = (b // 2) % len(chords); tones = sorted(chords[ci]) + [chords[ci][1] + 12]
            for s in range(16):
                if (s in (1, 4, 8, 9, 13)) and b < 44: continue
                midi = tones[pat[s] % len(tones)] + octave
                vel = 0.62 + 0.3 * ((s * 7 + b) % 5) / 4.0
                sig = bank.piano(midi, 4.0, vel, 0.5)
                out.add(sig, at(b, s * 0.25), gain * (0.85 if s % 4 else 1.0), pan=0.22 * math.sin(s * 0.8))
    piano_arp(40, 48, 0.62, 12)
    piano_arp(56, 60, 0.6, 12)
    # 反向噪声上扬
    for b in (22, 38, 46, 54):
        ln = int(bar * 1.2 * SR)
        noise = band_noise(ln, 800, 5200, 700 + b)
        env = np.linspace(0, 1, ln, dtype=np.float32) ** 2.4
        out.add(noise * env, at(b + 0.8) if b != 46 else at(46, 2.6), 0.12, 0.0)
    apply_reverb(out, 2.8, 0.28, 210, 5200, 0.022)
    finalize('neon-rain', out, 0.6, 3.4, 0.92, report)

# =====================================================================
# 02 午夜漫游 — 北纬三十° — A minor — 108 BPM — 64 bars
# =====================================================================
def track_midnight(report):
    global BPM
    BPM = 108.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 64
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(202)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [([57, 60, 64, 67, 71], 45), ([53, 57, 60, 64, 67], 41), ([55, 60, 64, 67, 74], 36), ([55, 59, 62, 67, 71], 43)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(220, chords, bar * 2, 0.85, 1.5, 8, 1.45, 0.004, 0.62)
    str_cache = build_pad_cache(420, [[m + 12 for m in c[:3]] for c in chords], bar * 2, 0.9, 1.8, 8, 1.35, 0.0035, 0.45)
    def pad_gain(b):
        if b < 4: return 0.75
        if b < 8: return 0.95
        if b < 24: return 1.0
        if b < 40: return 1.1
        if b < 48: return 0.78
        if b < 60: return 1.1
        return 0.85 - (b - 60) * 0.15
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        if 24 <= b < 40 or 48 <= b < 60:
            out.add_stereo(*str_cache[idx], at(b), 0.42)
        elif 40 <= b < 48:
            out.add_stereo(*str_cache[idx], at(b), 0.24)
    add_texture(out, 300, 5200, 921, 0.014, period=13.0, phase=0.3)
    # 复古 16 分音琶音
    pat = [0, 1, 2, 3, 2, 1, 0, 2, 1, 3, 2, 0, 1, 2, 3, 2]
    for b in range(bars):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci]) + [chords[ci][1] + 12]
        if b < 4: g = 0.46
        elif b < 8: g = 0.56
        elif b < 24: g = 0.56
        elif b < 40: g = 0.62
        elif b < 48: g = 0.44
        elif b < 60: g = 0.64
        else: g = 0.55 - (b - 60) * 0.11
        for s in range(16):
            if 40 <= b < 44 and s % 2 == 1: continue
            midi = tones[pat[s] % len(tones)] + 12 + (12 if s in (3, 11) else 0)
            vel = 0.7 + 0.3 * ((s * 3 + b * 5) % 7) / 6.0
            out.add(bank.pluck(midi, 'saw', 0.42, 15.0, 9), at(b, s * 0.25), g * vel, pan=0.48 * math.sin(s * 1.9 + b * 0.2))
    # 鼓
    for b in range(bars):
        if b < 4 or 40 <= b < 44 or b >= 63: continue
        full = (24 <= b < 40) or (48 <= b < 60)
        if b < 8:
            out.add(KICK_SOFT, at(b, 0), 0.42, 0); out.add(HAT_B, at(b, 1), 0.2, 0.25); out.add(HAT_B, at(b, 3), 0.2, -0.25)
            continue
        # 四踩
        for k in range(4):
            out.add(KICK, at(b, k), 0.58 if k in (0, 2) else 0.46, 0.0)
        out.add(SNARE_A if b % 2 == 0 else SNARE_B, at(b, 1), 0.62, 0.06)
        out.add(SNARE_B if b % 2 == 0 else SNARE_A, at(b, 3), 0.66, 0.06)
        if full:
            out.add(CLAP, at(b, 3), 0.28, -0.08)
        for k in range(8):
            out.add(HAT_A if (b + k) % 2 else HAT_C, at(b, k * 0.5), 0.46 if k % 2 else 0.34, 0.32 if k % 2 else -0.28)
            if k % 2 == 1 and (full or b >= 8):
                out.add(OHAT, at(b, k * 0.5 + 0.25), 0.34, 0.2) if k in (1, 5) else None
        if b in (23, 39, 47, 59):
            for s in range(8):
                out.add(SNARE_SOFT, at(b, 2 + s * 0.25), 0.2 + 0.045 * s, 0.12 * math.sin(s))
    # 贝斯（八分音符推进）
    for b in range(8, 62):
        if 40 <= b < 44: continue
        root = roots[(b // 2) % len(chords)]
        g = 0.7 if (24 <= b < 40 or 48 <= b < 60) else 0.6
        for k in range(8):
            off = 12 if k in (3, 7) else 0
            dur = 0.42 * beat if k not in (0, 4) else 0.38 * beat
            out.add(bank.bass(root + off, dur, 'sub', 0.45 if k not in (0, 4) else 0.25), at(b, k * 0.5), g * (0.9 if k % 2 else 1.0), 0.0)
        if b < 24 or (40 <= b < 44):
            for k in range(8):
                if k % 2 == 0:
                    out.add(bank.bass(root + 12, 0.4 * beat, 'saw', 1.2), at(b, k * 0.5), 0.18, 0.0)
    # 主旋律：副歌
    def lead_chorus(b0, b1, gain):
        for b in range(b0, b1, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.0, 1.6, tones[2] + 12), (1.75, 0.9, tones[3] + 12), (2.75, 0.9, tones[4] + 12 if len(tones) > 4 else tones[1] + 24),
                      (4.0, 1.4, tones[2] + 12), (5.5, 0.85, tones[1] + 24), (6.5, 1.25, tones[3] + 12)]
            for bt, durb, midi in events:
                if midi > 93: midi -= 12
                out.add(bank.lead(midi, durb * beat, 5.4, 0.0065, 8, 0.035, 0.32, 'saw'), at(b, bt), gain, pan=0.1 * math.sin(bt * 2.3))
                out.add(bank.bell(midi + 12, 2.4, 1.2), at(b, bt), gain * 0.18, pan=-0.25)
    lead_chorus(24, 40, 0.37)
    lead_chorus(48, 60, 0.43)
    # 主歌的简洁铃音
    for b in range(8, 24, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti in [(0.0, 2), (2.5, 3), (5.0, 1)]:
            out.add(bank.bell(tones[ti] + 24 if tones[ti] + 24 <= 91 else tones[ti] + 12, 2.8, 1.1), at(b, bt), 0.3, pan=0.3 * (1 if ti % 2 else -1))
    # 桥段钢琴与上升噪声
    for b in range(44, 48):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci]) + [chords[ci][1] + 12]
        for s, ti in [(0, 0), (2, 2), (4, 1), (6, 3), (8, 2), (10, 4), (12, 1), (14, 2)]:
            out.add(bank.piano(tones[ti % len(tones)] + 12, 3.8, 0.72, 0.5), at(b, s * 0.5), 0.55, pan=0.2 * math.sin(s))
    for b in (22, 38, 46):
        ln = int(bar * 1.0 * SR)
        noise = band_noise(ln, 600, 6200, 800 + b); env = np.linspace(0, 1, ln, dtype=np.float32) ** 2.2
        out.add(noise * env, at(b + 0.85), 0.12, 0.0)
    apply_reverb(out, 2.3, 0.24, 320, 5800, 0.018)
    finalize('midnight-drive', out, 0.5, 3.2, 0.92, report)

# =====================================================================
# 03 潮汐来信 — 林深 — D major — 76 BPM — 44 bars
# =====================================================================
def track_tidal(report):
    global BPM
    BPM = 76.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 44
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(303)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [([57, 62, 64, 66, 69], 38), ([47, 54, 57, 62, 66], 35), ([55, 59, 62, 66, 69], 43), ([52, 57, 62, 64, 67], 45)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(330, chords, bar * 2, 2.0, 2.8, 6, 1.8, 0.0032, 0.55)
    str_cache = build_pad_cache(530, [[m + 12 for m in c[1:4]] for c in chords], bar * 2, 1.8, 2.8, 7, 1.55, 0.003, 0.5)
    def pad_gain(b):
        if b < 4: return 0.45
        if b < 16: return 0.9
        if b < 28: return 1.04
        if b < 36: return 0.8
        if b < 42: return 1.02
        return 0.75
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        if 16 <= b < 28 or 36 <= b < 42:
            out.add_stereo(*str_cache[idx], at(b), 0.42 if b < 28 else 0.3)
    # 海浪与细碎高频
    add_texture(out, 180, 2400, 931, 0.045, period=16.0, phase=0.4)
    add_texture(out, 1800, 6500, 932, 0.013, period=8.5, phase=1.8)
    # 钢琴动机
    pat_a = [(0.0, 0), (0.5, 1), (1.0, 2), (2.0, 3), (2.5, 2), (3.5, 1), (4.0, 2), (5.0, 3), (6.0, 4), (7.0, 2)]
    pat_b = [(0.0, 0), (0.5, 2), (1.0, 1), (1.5, 3), (2.5, 2), (3.5, 4), (4.0, 3), (5.0, 1), (6.0, 2), (7.0, 0)]
    def piano_section(b0, b1, gain, pat, octave=12, sparse=False, left_hand=False):
        for b in range(b0, b1):
            if b >= bars: break
            ci = (b // 2) % len(chords); base = sorted(chords[ci]); tones = base + [base[1] + 12, base[2] + 12]
            for bt, ti in pat:
                if sparse and bt not in (0.0, 2.0, 4.0, 6.0): continue
                if b < b0 + 1 and bt > 0: continue
                midi = tones[ti % len(tones)] + octave
                vel = 0.66 + 0.28 * ((int(bt * 2) + b) % 4) / 3.0
                sig = bank.piano(midi, 4.6, vel, 0.42)
                out.add(sig, at(b, bt), gain * (1.0 if bt % 1.0 == 0 else 0.82), pan=0.26 * math.sin(bt * 1.3 + b * 0.15))
            if left_hand and b % 2 == 0:
                out.add(bank.piano(roots[ci], 5.2, 0.55, 0.25), at(b, 0.0), gain * 0.55, pan=-0.12)
    piano_section(0, 4, 0.62, pat_a, 12, True, True)
    piano_section(4, 16, 0.66, pat_a, 12, False, True)
    piano_section(16, 28, 0.58, pat_b, 12, False, True)
    piano_section(28, 36, 0.72, pat_a, 12, False, True)
    piano_section(36, 42, 0.64, pat_b, 24, False, True)
    piano_section(42, 44, 0.55, pat_a, 12, True, True)
    # 低音（长音）
    for b in range(4, 42):
        if 28 <= b < 36: continue
        ci = (b // 2) % len(chords); root = roots[ci]
        out.add(bank.bass(root, 3.2 * beat, 'sub', 0.23), at(b, 0.0), 0.48 if b < 28 else 0.42, 0.0)
        if b % 2 == 1:
            out.add(bank.bass(root + 7, 1.0 * beat, 'sub', 0.6), at(b, 2.5), 0.22, 0.0)
    # 轻柔心跳鼓与沙锤
    for b in range(4, 42):
        if 28 <= b < 36 or b >= 43: continue
        if b >= 16:
            out.add(KICK_SOFT, at(b, 0.0), 0.3, 0.0)
            out.add(KICK_SOFT, at(b, 2.75), 0.2, 0.0)
            if 16 <= b < 28 or b >= 36:
                out.add(RIM, at(b, 2.0), 0.34, 0.2)
                for k in range(8):
                    out.add(SHAK_A if k % 2 else SHAK_B, at(b, k * 0.5 + (0.04 if k % 2 else 0)), 0.3 + 0.06 * (k % 3),
                            0.35 * math.sin(k * 1.4 + b * 0.2))
        else:
            out.add(RIM, at(b, 2.0), 0.28, 0.2)
            out.add(SHAK_A, at(b, 3.5), 0.2, 0.3)
    # 副歌弦乐旋律（bell + lead）
    for b in range(16, 28, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        events = [(0.0, 2.2, tones[2] + 12), (2.5, 1.2, tones[3] + 12), (4.0, 2.0, tones[4] + 12 if len(tones) > 4 else tones[2] + 12), (6.5, 1.2, tones[2] + 12)]
        for bt, durb, midi in events:
            out.add(bank.lead(midi, durb * beat, vib=5.0, depth=0.005, harmonics=7, attack=0.16, release=0.5, tone='soft'), at(b, bt), 0.34, pan=0.06)
            out.add(bank.bell(midi + 12, 3.0, 1.0), at(b, bt), 0.24, pan=-0.28)
    for b in range(36, 42, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti in [(0.0, 2), (2.0, 3), (4.0, 2), (6.0, 1)]:
            out.add(bank.bell(tones[ti] + 24, 3.0, 1.0), at(b, bt), 0.28, pan=0.25 * math.sin(bt))
    # 远处海鸥感的滑音（很轻）
    for bt0, f0, f1 in [(at(10, 2.0), 1450, 1950), (at(22, 1.2), 1700, 1300), (at(39, 3.0), 1550, 2050)]:
        dur = 0.55; ln = int(dur * SR); tt = np.linspace(0, 1, ln)
        ff = f0 + (f1 - f0) * np.sin(np.pi * tt) ** 1.2
        ph = TAU * np.cumsum(ff) / SR
        y = np.sin(ph) * np.sin(np.pi * tt) ** 2
        out.add(fade_edges(y.astype(np.float32), 0.05, 0.08), bt0, 0.035, -0.35)
    apply_reverb(out, 3.0, 0.34, 430, 5000, 0.028)
    finalize('tidal-letters', out, 0.8, 3.8, 0.9, report)

# =====================================================================
# 04 云上电台 — 小满电台 — F major — 84 BPM — 44 bars
# =====================================================================
def track_cloud(report):
    global BPM
    BPM = 84.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 44
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(404)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    sw = lambda bt: (math.floor(bt) + (0.58 if 0.44 <= (bt - math.floor(bt)) <= 0.56 else (bt - math.floor(bt)))) * beat
    prog = [([53, 57, 60, 64, 67], 41), ([52, 55, 59, 62, 67], 40), ([50, 53, 57, 60, 64], 38), ([48, 52, 55, 59, 62], 36)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(440, chords, bar * 2, 1.5, 2.2, 5, 1.95, 0.003, 0.5)
    def pad_gain(b):
        if b < 4: return 0.42
        if b < 16: return 0.65
        if b < 28: return 0.72
        if b < 34: return 0.8
        if b < 42: return 0.72
        return 0.6
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
    # 黑胶底噪与暖噪
    add_texture(out, 250, 3800, 941, 0.02, period=10.0, phase=0.1)
    # 黑胶爆豆
    rng = np.random.default_rng(441)
    for ch, shift in ((0, 0), (1, 3)):
        pop_n = int(bars * bar * 4.5)
        times = rng.uniform(0.1, bars * bar - 0.2, pop_n)
        for tt in times:
            ln = rng.integers(24, 90)
            pop = (rng.standard_normal(ln) * np.hanning(ln) * rng.uniform(0.008, 0.032)).astype(np.float32)
            out.add(pop, tt, 1.0, pan=-0.45 if ch == 0 else 0.45)
    # 电钢琴 comping
    stab = [(0.0, 1.6, 1.0), (2.0, 1.2, 0.82), (3.5, 1.0, 0.72), (5.5, 1.2, 0.85), (6.75, 0.8, 0.65)]
    def ep_section(b0, b1, gain, octave=0, density=1.0, extra_stab=False):
        for b in range(b0, b1):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            for bt, durb, vel in stab:
                if density < 1 and bt in (3.5, 6.75): continue
                if b % 2 == 1 and bt in (2.0, 5.5) and not extra_stab: continue
                for i, m in enumerate(tones[1:5]):
                    sig = bank.epiano(m + octave, durb * beat * 1.25, vel)
                    out.add(sig, at(b, sw(bt)), gain * (0.92 + 0.08 * math.sin(i * 1.7 + bt)), pan=-0.38 + i * 0.25)
            if b % 2 == 0:
                out.add(bank.epiano(tones[-1] + 12 + octave, 1.8 * beat, 0.55), at(b, sw(0.5)), gain * 0.5, pan=0.3)
    ep_section(0, 4, 0.72, 0, 0.8, False)
    ep_section(4, 16, 0.62, 0, 1.0, False)
    ep_section(16, 28, 0.60, 0, 1.0, True)
    ep_section(28, 34, 0.7, 0, 0.8, False)
    ep_section(34, 44, 0.63, 0, 1.0, True)
    # 贝斯（慵懒切分）
    for b in range(4, 43):
        if 28 <= b < 32 or b >= 42: continue
        ci = (b // 2) % len(chords); root = roots[ci]
        pat = [(0.0, 1.4, 0), (1.75, 0.55, 0), (2.5, 1.1, 7), (4.0, 1.3, 0), (5.75, 0.55, 0), (6.5, 1.0, 12)]
        for bt, durb, off in pat:
            if bt in (2.5, 5.75) and b % 2 == 1 and b < 16: continue
            out.add(bank.bass(root + off, durb * beat, 'sub', 0.24 if durb > 1 else 0.5), at(b, sw(bt)), 0.62, 0.0)
    # 鼓：laid-back boom-bap / lo-fi
    for b in range(4, 43):
        if 28 <= b < 32 or b >= 42: continue
        soft = b < 8 or 28 <= b < 34
        out.add(KICK_SOFT if soft else KICK, at(b, 0.0), 0.5 if soft else 0.6, 0.0)
        out.add(KICK_SOFT if soft else KICK, at(b, sw(2.5)), 0.42 if soft else 0.52, 0.0)
        if b % 2 == 1:
            out.add(KICK_SOFT, at(b, sw(3.75)), 0.24, 0.0)
        out.add(SNARE_SOFT if soft else (SNARE_SOFT if b % 2 else SNARE_A), at(b, 1.0), 0.56 if not soft else 0.46, 0.06)
        out.add(SNARE_SOFT if soft else (SNARE_B if b % 2 else SNARE_SOFT), at(b, 3.0), 0.6 if not soft else 0.48, 0.06)
        for k in range(8):
            sway = 0.58 if k % 2 else 0.0
            out.add(HAT_B if (b + k) % 2 else HAT_A, at(b, k * 0.5 + sway), 0.34 if k % 2 else 0.26, 0.25 if k % 2 else -0.24)
            if k % 2 == 1 and not soft:
                out.add(SHAK_A, at(b, k * 0.5 + 0.32), 0.22, 0.42)
        if b % 4 == 3:
            out.add(SNARE_SOFT, at(b, sw(3.5)), 0.24, 0.18)
    # 旋律：柔和铃音/电钢主音
    def melody(b0, b1, gain, octave=12, sparse=False):
        for b in range(b0, b1, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.5, 1.2, 3), (2.5, 0.8, 2), (3.6, 1.4, 4), (5.4, 0.9, 3), (6.6, 1.1, 1)]
            if sparse: events = events[::2]
            for bt, durb, ti in events:
                midi = tones[ti % 5] + octave
                sig = bank.lead(midi, durb * beat, 4.8, 0.004, 5, 0.05, 0.3, 'sine')
                out.add(sig, at(b, sw(bt)), gain, pan=0.15 * math.sin(bt * 1.7))
                out.add(bank.bell(midi + 12, 2.6, 1.2), at(b, sw(bt)), gain * 0.35, pan=-0.25)
    melody(16, 28, 0.34, 12)
    melody(34, 42, 0.38, 12)
    # 转场唱片刮擦
    for b in (15, 27, 33, 42):
        ln = int(0.35 * SR); t = sec(ln)
        nz = band_noise(ln, 500, 3500, 600 + b)
        env = np.exp(-t * 15) * (1 - np.exp(-t * 1000))
        sweep = np.sin(TAU * (500 + 2600 * (1 - np.exp(-t * 12))) * t) * 0.4
        out.add(((nz * 0.6 + sweep) * env).astype(np.float32), at(b, 3.35), 0.13, -0.15)
    apply_reverb(out, 1.8, 0.2, 520, 4600, 0.016)
    finalize('cloud-radio', out, 0.5, 2.8, 0.9, report)

# =====================================================================
# 05 琥珀时间 — 岚屿 Lanyu — C major — 68 BPM — 42 bars
# =====================================================================
def track_amber(report):
    global BPM
    BPM = 68.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 42
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(505)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [([48, 55, 59, 62, 64, 67], 36), ([45, 52, 55, 59, 60, 64], 33), ([41, 48, 52, 55, 57, 60], 29), ([43, 50, 55, 57, 60, 62], 31)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(550, chords, bar * 2, 2.2, 3.0, 6, 1.85, 0.0030, 0.58)
    str_cache = build_pad_cache(750, [[m + 12 for m in sorted(c)[1:5]] for c in chords], bar * 2, 2.0, 3.0, 8, 1.5, 0.003, 0.5)
    def pad_gain(b):
        if b < 4: return 0.72
        if b < 16: return 0.92
        if b < 28: return 1.02
        if b < 36: return 0.88
        if b < 40: return 1.05
        return 0.82
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        if 16 <= b < 28 or 36 <= b < 40:
            out.add_stereo(*str_cache[idx], at(b), 0.44 if b < 28 else 0.34)
        elif 4 <= b < 16:
            out.add_stereo(*str_cache[idx], at(b), 0.22)
    add_texture(out, 120, 3200, 951, 0.017, period=15.0, phase=1.2)
    # 毛毡钢琴分解和弦
    pat = [0, 2, 1, 3, 2, 4, 1, 2, 0, 3, 2, 4, 1, 2, 3, 2]
    def piano_section(b0, b1, gain, sparse=False, octave=0):
        for b in range(b0, b1):
            if b >= bars: break
            ci = (b // 2) % len(chords); base = sorted(chords[ci])
            tones = base + [base[2] + 12, base[3] + 12, base[1] + 12]
            for s in range(16):
                if sparse and s not in (0, 3, 6, 8, 11, 14): continue
                if (s in (1, 5, 9, 13)) and not sparse: continue
                midi = tones[pat[s] % len(tones)] + 12 + octave
                vel = 0.56 + 0.28 * ((s * 5 + b * 3) % 5) / 4.0
                sig = bank.piano(midi, 4.8, vel, 0.38)
                out.add(sig, at(b, s * 0.25), gain * (0.95 if s % 4 == 0 else 0.8), pan=0.25 * math.sin(s * 0.9 + b * 0.1))
            if b % 2 == 0:
                out.add(bank.piano(roots[ci], 6.0, 0.52, 0.2), at(b, 0.0), gain * 0.52, pan=-0.15)
    piano_section(0, 4, 0.68, True)
    piano_section(4, 16, 0.68, False)
    piano_section(16, 28, 0.62, False)
    piano_section(28, 36, 0.76, False)
    piano_section(36, 42, 0.67, False)
    # 低音与深心跳
    for b in range(4, 41):
        if 28 <= b < 36: continue
        ci = (b // 2) % len(chords)
        out.add(bank.bass(roots[ci], 3.4 * beat, 'sub', 0.2), at(b, 0.0), 0.52 if b < 28 else 0.46, 0.0)
        if b >= 16:
            out.add(KICK_SOFT, at(b, 0.0), 0.28, 0.0)
            if b % 2 == 1: out.add(KICK_SOFT, at(b, 2.5), 0.16, 0.0)
    # 高音弦乐旋律
    for b in range(16, 28, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        events = [(0.0, 2.8, tones[-2] + 12), (3.0, 1.6, tones[-1] + 12), (4.75, 2.2, tones[-3] + 12), (7.0, 0.9, tones[-2] + 12)]
        for bt, durb, midi in events:
            out.add(bank.lead(midi, durb * beat, 5.0, 0.0045, 7, 0.22, 0.65, 'soft'), at(b, bt), 0.34, pan=0.12)
            out.add(bank.bell(midi + 12, 3.0, 1.1), at(b, bt), 0.17, pan=-0.28)
    for b in range(36, 40, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti in [(0.0, 2), (2.0, 3), (4.5, 4), (6.5, 3)]:
            out.add(bank.bell(tones[ti] + 24 if tones[ti] + 24 < 93 else tones[ti] + 12, 3.2, 1.0), at(b, bt), 0.24, pan=0.25 * math.sin(bt * 1.2))
    # 温暖模拟噪声
    for b in (15, 27, 35):
        ln = int(bar * 0.9 * SR)
        noise = band_noise(ln, 350, 3800, 650 + b); env = np.linspace(0, 1, ln, dtype=np.float32) ** 2.3
        out.add(noise * env, at(b + 0.9), 0.06, 0.0)
    apply_reverb(out, 3.2, 0.32, 630, 4700, 0.03)
    finalize('amber-hours', out, 0.8, 4.0, 0.9, report)

# =====================================================================
# 06 玻璃花园 — 北纬三十° — E minor — 118 BPM — 64 bars
# =====================================================================
def track_glass(report):
    global BPM
    BPM = 118.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 64
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(606)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    sw = lambda bt: (math.floor(bt) + (0.56 if 0.44 <= (bt - math.floor(bt)) <= 0.56 else (bt - math.floor(bt)))) * beat
    prog = [([52, 55, 59, 62, 66], 40), ([48, 55, 62, 64, 71], 36), ([45, 52, 55, 59, 64], 45), ([47, 54, 57, 62, 64], 47)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(660, chords, bar * 2, 1.3, 2.0, 5, 2.0, 0.0038, 0.65)
    choir_cache = build_pad_cache(860, [[m + 12 for m in c[1:4]] for c in chords], bar * 2, 1.5, 2.2, 12, 1.6, 0.004, 0.65, choir=True)
    def pad_gain(b):
        if b < 8: return 0.72 + b * 0.02
        if b < 24: return 0.96
        if b < 40: return 1.03
        if b < 48: return 0.88
        if b < 56: return 1.02
        if b < 62: return 0.86 - (b - 56) * 0.035
        return 0.6
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        if 8 <= b < 64:
            out.add_stereo(*choir_cache[idx], at(b), 0.36 if (24 <= b < 40 or 48 <= b < 56) else 0.26)
    add_texture(out, 500, 6500, 961, 0.022, period=11.0, phase=0.8)
    # 玻璃质感琶音/钟琴
    pat = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 4, 3, 1, 2, 3, 2]
    for b in range(bars):
        ci = (b // 2) % len(chords); base = sorted(chords[ci]); tones = base + [base[1] + 12, base[2] + 12]
        if b < 8: g = 0.38 if b % 2 == 0 else 0.0
        elif b < 24: g = 0.44
        elif b < 40: g = 0.52
        elif b < 48: g = 0.5
        elif b < 56: g = 0.55
        else: g = 0.42 - (b - 56) * 0.04
        if g <= 0: continue
        for s in range(16):
            if b < 8 and s % 2 == 1: continue
            if 40 <= b < 48 and s % 4 in (1, 2): continue
            if b >= 56 and s % 2 == 1: continue
            ti = pat[(s + b) % len(pat)]
            midi = tones[ti % len(tones)] + 24
            if midi > 96: midi -= 12
            sig = bank.pluck(midi, 'glass' if s % 4 == 0 else 'tri', 0.75, 8.5, 7) if s % 2 == 0 else bank.pluck(midi, 'tri', 0.42, 16.0, 6)
            vel = 0.68 + 0.32 * ((s * 3 + b * 2) % 5) / 4.0
            out.add(sig, at(b, sw(s * 0.25)), g * vel, pan=0.55 * math.sin(s * 1.9 + b * 0.4))
    # 铃音旋律
    def bell_melody(b0, b1, gain, octave=12):
        for b in range(b0, b1, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.5, 1.5, 2), (2.0, 1.0, 3), (3.5, 1.5, 4), (5.5, 1.0, 2), (6.5, 1.2, 1)]
            for bt, durb, ti in events:
                midi = tones[ti % len(tones)] + 24 + (12 if ti == 4 else 0)
                if midi > 96: midi -= 12
                out.add(bank.bell(midi, 3.0, 1.05), at(b, sw(bt)), gain * 0.72, pan=0.22 * math.sin(bt * 2.0))
                out.add(bank.lead(midi - 12, durb * beat, 5.6, 0.005, 6, 0.09, 0.45, 'soft'), at(b, sw(bt)), gain * 0.35, pan=-0.08)
    bell_melody(24, 40, 0.52)
    bell_melody(48, 56, 0.56)
    # 2-step 鼓组
    for b in range(bars):
        if b < 4 or b >= 63: continue
        if b < 8:
            out.add(HAT_B, at(b, sw(0.5)), 0.24, 0.25); out.add(RIM, at(b, sw(1.5)), 0.34, -0.2); out.add(HAT_A, at(b, sw(2.5)), 0.22, -0.25); out.add(HAT_C, at(b, 3.5), 0.2, 0.25)
            if b >= 6: out.add(KICK_SOFT, at(b, 0.0), 0.38, 0.0)
            continue
        soft = 40 <= b < 48
        out.add(KICK_SOFT if soft else KICK, at(b, 0.0), 0.5 if soft else 0.6, 0.0)
        out.add(KICK_SOFT if soft else KICK, at(b, sw(2.75)), 0.48, 0.0)
        if b % 2 == 1:
            out.add(KICK_SOFT, at(b, sw(1.75)), 0.26, 0.0)
        out.add(SNARE_SOFT if soft else (SNARE_SOFT if b % 2 else SNARE_A), at(b, 2.0), 0.52 if soft else 0.58, 0.05)
        if not soft and b % 4 == 3:
            out.add(SNARE_SOFT, at(b, sw(3.5)), 0.24, 0.15)
        out.add(RIM, at(b, sw(1.5)), 0.46, -0.22); out.add(RIM, at(b, sw(3.25)), 0.38, 0.22)
        # 摇摆踩镲
        hat_steps = [0.0, 0.5, 0.75, 1.0, 1.75, 2.5, 2.75, 3.0, 3.5, 3.75]
        for hi, bt in enumerate(hat_steps):
            sig = [HAT_A, HAT_B, HAT_C][(b + hi) % 3]
            out.add(sig, at(b, sw(bt)), (0.42 if bt in (0.5, 1.5, 2.5, 3.5) else 0.28) * (0.9 if soft else 1.0), 0.35 * math.sin(hi * 1.7))
        for bt in (0.25, 1.25, 2.25, 3.25):
            out.add(SHAK_A if (b + int(bt)) % 2 else SHAK_B, at(b, sw(bt)), 0.2, 0.45)
    # 低音
    for b in range(6, 63):
        if b >= 62: continue
        ci = (b // 2) % len(chords); root = roots[ci]
        soft = 40 <= b < 48
        out.add(bank.bass(root, 1.15 * beat, 'sub', 0.3), at(b, 0.0), 0.68, 0.0)
        out.add(bank.bass(root, 0.55 * beat, 'sub', 0.5), at(b, sw(2.75)), 0.58, 0.0)
        if b % 2 == 0:
            out.add(bank.bass(root + 12, 0.4 * beat, 'saw', 1.0), at(b, sw(1.75)), 0.22, 0.0)
            out.add(bank.bass(root + 7, 0.45 * beat, 'sub', 0.5), at(b, sw(3.5)), 0.3, 0.0)
    # 转场与上升
    for b in (22, 38, 46, 54, 62):
        ln = int(bar * 1.0 * SR)
        noise = band_noise(ln, 900, 7500, 700 + b); env = np.linspace(0, 1, ln, dtype=np.float32) ** 2.3
        out.add(noise * env, at(b + 0.7), 0.11, 0.0)
    apply_reverb(out, 2.4, 0.26, 730, 6000, 0.02)
    finalize('glass-garden', out, 0.5, 3.0, 0.91, report)

# =====================================================================
# 07 星河入梦 — 林深 — A major — 72 BPM — 44 bars
# =====================================================================
def track_stellar(report):
    global BPM
    BPM = 72.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 44
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(707)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [([57, 61, 64, 68, 71], 45), ([54, 57, 61, 64, 68], 42), ([50, 57, 61, 64, 66], 38), ([52, 56, 59, 61, 64], 40)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(770, chords, bar * 2, 2.2, 3.2, 7, 1.75, 0.0036, 0.68)
    choir_cache = build_pad_cache(970, [[m + 12 for m in c[1:4]] for c in chords], bar * 2, 2.0, 3.0, 12, 1.6, 0.004, 0.7, choir=True)
    def pad_gain(b):
        if b < 4: return 0.78
        if b < 16: return 1.0
        if b < 28: return 1.07
        if b < 36: return 0.92
        if b < 40: return 1.04
        return 0.85 - (b - 40) * 0.035
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
        if 8 <= b < 42:
            out.add_stereo(*choir_cache[idx], at(b), 0.36 if 16 <= b < 28 else 0.26)
    add_texture(out, 350, 5800, 971, 0.02, period=19.0, phase=0.3)
    add_texture(out, 3000, 9000, 972, 0.008, period=9.0, phase=1.1)
    # 闪烁的高音琶音
    pat = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 4, 3, 2, 1, 3, 2]
    for b in range(bars):
        ci = (b // 2) % len(chords); base = sorted(chords[ci]); tones = base + [base[1] + 12, base[2] + 12]
        if b < 4: g = 0.3 if b % 2 == 0 else 0.0
        elif b < 16: g = 0.38
        elif b < 28: g = 0.46
        elif b < 36: g = 0.42
        elif b < 40: g = 0.5
        else: g = 0.36 - (b - 40) * 0.03
        if g <= 0: continue
        for s in range(16):
            if b < 4 and s % 4 != 0: continue
            if 28 <= b < 36 and s % 2 == 1: continue
            midi = tones[pat[(s + b) % len(pat)] % len(tones)] + 24 + (12 if s in (3, 11) else 0)
            if midi > 98: midi -= 12
            sig = bank.pluck(midi, 'glass' if s % 4 == 0 else 'sine', 1.0, 8.0, 6) if s % 2 == 0 else bank.bell(midi, 2.6, 1.5)
            out.add(sig, at(b, s * 0.25), g * (0.75 if s % 2 else 1.0), pan=0.62 * math.sin(s * 1.6 + b * 0.33))
    # 心跳鼓与低音
    for b in range(4, 43):
        ci = (b // 2) % len(chords); root = roots[ci]
        if 28 <= b < 32: continue
        out.add(bank.bass(root, 3.7 * beat, 'sub', 0.17), at(b, 0.0), 0.54 if b < 28 else 0.48, 0.0)
        if b >= 16 and b < 40:
            out.add(KICK_SOFT, at(b, 0.0), 0.34, 0.0)
            out.add(KICK_SOFT, at(b, 2.5), 0.22, 0.0)
            out.add(RIM, at(b, 1.0), 0.24, 0.2); out.add(SHAK_A, at(b, 1.5), 0.2, -0.3); out.add(SHAK_B, at(b, 3.5), 0.2, 0.3)
        elif b >= 8:
            out.add(KICK_SOFT, at(b, 0.0), 0.25, 0.0)
    # 摇篮曲主旋律
    def melody(b0, b1, gain, octave=12):
        for b in range(b0, b1, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.0, 2.3, 2), (2.5, 1.3, 3), (4.0, 1.8, 4), (6.0, 1.0, 3), (7.0, 1.0, 2)]
            for bt, durb, ti in events:
                midi = tones[ti % len(tones)] + octave
                out.add(bank.lead(midi, durb * beat, 5.0, 0.0045, 6, 0.16, 0.55, 'soft'), at(b, bt), gain, pan=0.12 * math.sin(bt * 1.4))
                out.add(bank.bell(midi + 12, 3.2, 1.05) if midi + 12 < 98 else bank.bell(midi, 3.2, 1.05), at(b, bt), gain * 0.42, pan=-0.27)
    melody(16, 28, 0.36, 12)
    melody(36, 40, 0.4, 12)
    # 桥段的钢琴星点
    for b in range(28, 36):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti in [(0.0, 1), (1.5, 2), (3.0, 3), (5.0, 4), (6.5, 2)]:
            if b % 2 == 1 and bt in (1.5, 6.5): continue
            midi = tones[ti % len(tones)] + 24
            if midi > 96: midi -= 12
            out.add(bank.piano(midi, 4.8, 0.58, 0.42), at(b, bt), 0.42, pan=0.3 * math.sin(bt * 1.7 + b))
    apply_reverb(out, 3.6, 0.36, 820, 5000, 0.035)
    finalize('stellar-lullaby', out, 0.8, 4.2, 0.89, report)

# =====================================================================
# 08 橘色日落 — 小满电台 — G major — 100 BPM — 54 bars
# =====================================================================
def track_tangerine(report):
    global BPM
    BPM = 100.0; bpm = BPM; beat = 60.0 / bpm; bar = 4 * beat; bars = 54
    n = int(round(bars * bar * SR)); out = Stereo(n); bank = Bank(808)
    at = lambda b, bt=0.0: (b * 4 + bt) * beat
    prog = [([55, 59, 62, 67, 71], 43), ([54, 57, 62, 66, 69], 42), ([52, 55, 59, 62, 67], 40), ([48, 55, 62, 64, 67], 36)]
    chords = [p[0] for p in prog]; roots = [p[1] for p in prog]
    pad_cache = build_pad_cache(880, chords, bar * 2, 1.3, 2.0, 5, 1.85, 0.003, 0.58)
    def pad_gain(b):
        if b < 4: return 0.48
        if b < 20: return 0.62
        if b < 36: return 0.76
        if b < 44: return 0.84
        if b < 52: return 0.76
        return 0.6
    for b in range(0, bars, 2):
        idx = (b // 2) % len(chords)
        out.add_stereo(*pad_cache[idx], at(b), pad_gain(b))
    add_texture(out, 300, 5200, 981, 0.016, period=14.0, phase=0.5)
    # 清脆吉他感扫弦/分解
    pat = [0, 2, 1, 3, 2, 4, 1, 2, 0, 3, 2, 1, 4, 2, 3, 1]
    for b in range(bars):
        ci = (b // 2) % len(chords); base = sorted(chords[ci]); tones = base + [base[1] + 12, base[2] + 12]
        if b < 4: g = 0.46 if b % 2 == 0 else 0.2
        elif b < 20: g = 0.46
        elif b < 36: g = 0.55
        elif b < 44: g = 0.5
        elif b < 52: g = 0.56
        else: g = 0.44 - (b - 52) * 0.12
        if g <= 0: continue
        for s in range(8):
            if b < 4 and s % 2 == 1: continue
            if b < 20 and s in (3, 7): continue
            ti = pat[(s + b * 3) % len(pat)]
            midi = tones[ti % len(tones)] + 12
            # 每一次下上扫交替高八度
            if s % 2 == 1: midi += 0
            sig = bank.pluck(midi, 'tri', 0.75, 8.0, 8) if s % 2 == 0 else bank.pluck(midi + 12, 'glass', 0.5, 13.0, 6)
            vel = 0.75 + 0.25 * ((s * 3 + b) % 4) / 3.0
            out.add(sig, at(b, s * 0.5), g * vel, pan=0.42 * math.sin(s * 1.5 + b * 0.3))
            if s in (0, 4):
                out.add(bank.pluck(midi - 12, 'tri', 0.9, 6.5, 7), at(b, s * 0.5), g * 0.5, pan=-0.25)
    # 电钢琴铺底
    for b in range(4, 52, 2):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti, durb in [(0.0, 1, 1.6), (2.5, 2, 1.1), (4.0, 3, 1.5)]:
            if 36 <= b < 44 and bt == 2.5: continue
            out.add(bank.epiano(tones[ti % len(tones)] + 12, durb * beat * 1.3, 0.62), at(b, bt), 0.38, pan=0.2 * math.sin(bt))
    # 贝斯
    for b in range(4, 53):
        if b >= 52: continue
        ci = (b // 2) % len(chords); root = roots[ci]
        soft = b < 8 or 36 <= b < 44
        for k in range(8):
            if soft and k % 2 == 1: continue
            off = 12 if k == 7 else (7 if k == 3 and b % 2 == 1 else 0)
            out.add(bank.bass(root + off, 0.44 * beat, 'sub', 0.42), at(b, k * 0.5), 0.62 if not soft else 0.5, 0.0)
        if 36 <= b < 44:
            out.add(bank.bass(root, 1.6 * beat, 'sub', 0.22), at(b, 0.0), 0.5, 0.0)
    # 鼓
    for b in range(4, 53):
        if b >= 52: continue
        soft = b < 8 or 36 <= b < 44
        full = 20 <= b < 36 or 44 <= b < 52
        if b < 8:
            out.add(SHAK_A, at(b, 1.5), 0.22, 0.35); out.add(SHAK_B, at(b, 3.5), 0.22, -0.35)
            if b >= 6: out.add(KICK_SOFT, at(b, 0.0), 0.32, 0.0)
            continue
        out.add(KICK_SOFT if soft else KICK, at(b, 0.0), 0.46 if soft else 0.58, 0.0)
        out.add(KICK_SOFT if soft else KICK, at(b, 2.5), 0.36 if soft else 0.5, 0.0)
        if not soft:
            out.add(SNARE_A if b % 2 == 0 else SNARE_B, at(b, 1.0), 0.56, 0.06)
            out.add(SNARE_B if b % 2 == 0 else SNARE_A, at(b, 3.0), 0.6, 0.06)
        else:
            out.add(SNARE_SOFT, at(b, 1.0), 0.4, 0.06); out.add(SNARE_SOFT, at(b, 3.0), 0.42, 0.06)
        if full:
            out.add(CLAP, at(b, 1.0), 0.22, -0.08); out.add(CLAP, at(b, 3.0), 0.22, 0.08)
        for k in range(8):
            out.add(HAT_A if (b + k) % 2 else HAT_C, at(b, k * 0.5), 0.4 if k % 2 else 0.3, 0.28 if k % 2 else -0.26)
            if full and k % 2 == 1: out.add(TAMB, at(b, k * 0.5 + 0.25), 0.34, 0.32)
            if not soft and k % 2 == 1: out.add(SHAK_B, at(b, k * 0.5 + 0.25), 0.26, -0.35)
        if b in (19, 35, 43, 51, 52):
            for s in range(4):
                out.add(SNARE_SOFT, at(b, 3 + s * 0.25), 0.2 + 0.07 * s, 0.12 * math.sin(s * 2))
    # 副歌主旋律
    def lead_mel(b0, b1, gain):
        for b in range(b0, b1, 2):
            if b >= bars: break
            ci = (b // 2) % len(chords); tones = sorted(chords[ci])
            events = [(0.0, 1.2, 2), (1.5, 0.8, 3), (2.5, 1.3, 4), (4.25, 0.8, 3), (5.25, 1.0, 2), (6.5, 1.1, 1)]
            for bt, durb, ti in events:
                midi = tones[ti % len(tones)] + 12
                if midi < 66: midi += 12
                out.add(bank.lead(midi, durb * beat, 5.2, 0.004, 6, 0.05, 0.35, 'soft'), at(b, bt), gain, pan=0.1 * math.sin(bt * 1.3))
                out.add(bank.bell(midi + 12, 2.4, 1.3), at(b, bt), gain * 0.22, pan=-0.24)
    lead_mel(20, 36, 0.35)
    lead_mel(44, 52, 0.41)
    # 桥段钢琴
    for b in range(36, 44):
        ci = (b // 2) % len(chords); tones = sorted(chords[ci])
        for bt, ti in [(0.0, 0), (1.0, 2), (2.0, 1), (3.0, 3), (4.0, 2), (5.5, 4), (6.5, 2)]:
            midi = tones[ti % len(tones)] + 12
            out.add(bank.piano(midi, 4.0, 0.6, 0.45), at(b, bt), 0.46, pan=0.25 * math.sin(bt * 1.1))
    apply_reverb(out, 2.0, 0.22, 920, 5600, 0.018)
    finalize('tangerine-dusk', out, 0.5, 3.2, 0.91, report)

TRACKS = [
    ('neon-rain', track_neon), ('midnight-drive', track_midnight), ('tidal-letters', track_tidal), ('cloud-radio', track_cloud),
    ('amber-hours', track_amber), ('glass-garden', track_glass), ('stellar-lullaby', track_stellar), ('tangerine-dusk', track_tangerine),
]

if __name__ == '__main__':
    only = set(a for a in sys.argv[1:] if not a.startswith('--'))
    report = []
    t0 = time.time()
    for name, fn in TRACKS:
        if only and name not in only:
            continue
        t1 = time.time()
        print('=== START', name, flush=True)
        fn(report)
        print('=== END', name, 'in', round(time.time() - t1, 1), 's', flush=True)
    rep_path = os.path.join(ROOT, 'docs', 'audio_report.json')
    if not only or only == set(n for n, _ in TRACKS):
        with open(rep_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
    print('ALL DONE in', round(time.time() - t0, 1), 's', flush=True)
