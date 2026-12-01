#!/usr/bin/env python3
"""FUTASAKU SOUND FOUNDRY (sound rework, Phase 3; owner brief 2026-12-01).

Renders every game sound from code and writes the game files. Deterministic: the same script gives
the same files, bit for bit (seeded noise only). A DEV TOOL: nothing here ships in the game bundle.

    python3 scripts/sound-foundry/foundry.py --masters /path/outside/the/repo [--match-file out.mp3]

  * WAV masters (48 kHz, 24-bit) go to --masters, which must be OUTSIDE the repo (never committed).
  * Game files (mono MP3) go to web/public/audio/fx/.
  * web/src/ui/fx-manifest.json records what was rendered (length, loudness, notes), for the tests.

THE INSTRUMENT. One small, precise object of dense wood, glass and machined metal, dry and close:
  wood bar   a soft mallet on a short hardwood bar: tiles, Bloom runs, the closing ring
  glass      a small glass bar tapped with a fingernail: counts, rings, the motif
  hits       wood snaps and dense low thumps with a short metal-plate ring: cuts, Bomb, Blast
  touch      the owner's own key, card and stone clicks, trimmed and level-matched
Everything pitched is in A minor pentatonic (A C D E G), set in KEY below and nowhere else.
"""
import argparse, json, os, struct, subprocess, sys
import numpy as np

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TAKES = os.path.join(ROOT, 'web/public/audio/sfx')
OUT = os.path.join(ROOT, 'web/public/audio/fx')
MANIFEST = os.path.join(ROOT, 'web/src/ui/fx-manifest.json')

# ---- THE KEY, IN ONE PLACE --------------------------------------------------------------------
KEY = {'name': 'A minor pentatonic', 'root_hz': 220.0, 'steps': [0, 3, 5, 7, 10]}
def note(step, octave=0):
    """Scale step n above the root (A3 = 220 Hz), `octave` octaves up."""
    n = len(KEY['steps'])
    semis = 12 * (step // n) + KEY['steps'][step % n] + 12 * octave
    return KEY['root_hz'] * 2 ** (semis / 12)

# ---- small DSP kit (numpy only) ---------------------------------------------------------------
def t_axis(dur): return np.arange(int(round(dur * SR))) / SR
def rng(seed): return np.random.default_rng(seed)
def db(x): return 10 ** (x / 20)

def shape(x, lo=None, hi=None, lo_w=0.5, hi_w=0.35):
    """Zero-phase band shaping in the frequency domain: smooth (raised-cosine) high-pass at `lo`
    and low-pass at `hi`. Widths are fractions of the corner (in octaves-ish), so nothing rings."""
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if lo:
        a, b = lo * (1 - lo_w), lo * (1 + lo_w)
        g *= np.clip((f - a) / max(b - a, 1e-9), 0, 1) ** 2 * (3 - 2 * np.clip((f - a) / max(b - a, 1e-9), 0, 1))
    if hi:
        a, b = hi * (1 - hi_w), hi * (1 + hi_w)
        k = np.clip((b - f) / max(b - a, 1e-9), 0, 1)
        g *= k ** 2 * (3 - 2 * k)
    return np.fft.irfft(X * g, n)

def tilt(x, pivot=1500.0, db_per_oct=-2.0):
    """A gentle spectral tilt above `pivot` (negative = darker): takes the edge off without a filter sound."""
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR)
    g = np.where(f > pivot, db(db_per_oct * np.log2(np.maximum(f, 1) / pivot)), 1.0)
    return np.fft.irfft(X * g, n)

def fade(x, in_ms=1.0, out_ms=12.0):
    y = x.copy(); a = max(1, int(in_ms * SR / 1000)); b = max(1, int(out_ms * SR / 1000))
    a = min(a, len(y)); b = min(b, len(y))
    y[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    y[-b:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(b) / b)
    return y

def pad(x, n):
    return np.concatenate([x, np.zeros(max(0, n - len(x)))])[:max(n, len(x))]

def mix(*parts):
    """parts: (signal, start_seconds, gain). Returns their sum."""
    n = max(int(round(s * SR)) + len(x) for x, s, _ in parts)
    y = np.zeros(n)
    for x, s, g in parts:
        i = int(round(s * SR)); y[i:i + len(x)] += x * g
    return y

def modal(f0, partials, dur, bend=0.0, seed=1):
    """A struck object: decaying sine partials. partials = (ratio, amp, decay_seconds).
    `bend`: the pitch starts this fraction sharp and settles in ~25 ms (a struck bar does this)."""
    t = t_axis(dur); y = np.zeros_like(t); r = rng(seed)
    glide = 1 + bend * np.exp(-t / 0.025)
    phase_base = 2 * np.pi * np.cumsum(glide) / SR
    for ratio, amp, tau in partials:
        if f0 * ratio > SR * 0.42: continue
        y += amp * np.sin(phase_base * f0 * ratio + r.uniform(0, 0.4)) * np.exp(-t / tau)
    return y

def burst(dur_ms, lo, hi, tau_ms, seed):
    """A contact noise: band-limited noise with a fast exponential decay (the mallet, the fingernail)."""
    n = int(max(dur_ms, tau_ms * 6) * SR / 1000); x = rng(seed).standard_normal(n)
    x = shape(pad(x, n + 512), lo, hi)[:n]
    return x * np.exp(-np.arange(n) / (tau_ms * SR / 1000))

def room(x, amount=0.10):
    """A very small, dark space: four early reflections, nothing longer than 31 ms. Dry stays dry."""
    y = pad(x, len(x) + int(0.04 * SR)).copy(); wet = np.zeros_like(y)
    for ms, g in ((7.3, 1.0), (12.1, 0.7), (19.7, 0.5), (30.9, 0.32)):
        d = int(ms * SR / 1000); wet[d:] += y[:-d] * g
    return y + shape(wet, None, 3200) * amount

def soft(x, drive=1.0): return np.tanh(x * drive) / np.tanh(drive)

def loud(x, target_db):
    """Level by ear-ish loudness, not by peak: the RMS of the loudest 60 ms is set to `target_db`,
    then the peak is held under -1.5 dBFS."""
    w = int(0.06 * SR); p = np.convolve(x ** 2, np.ones(w) / w, 'same')
    r = np.sqrt(p.max() + 1e-12); y = x * db(target_db) / r
    pk = np.abs(y).max()
    if pk > db(-1.5): y *= db(-1.5) / pk
    return y

# layer loudness (the loudest 60 ms): Touch sits about 12 dB under Moments, Growth between
TOUCH, GROWTH, MOMENT = -27.0, -21.0, -15.0

# ---- the instrument ---------------------------------------------------------------------------
def wood(f0, dur=0.38, seed=11, hard=1.0):
    """A soft mallet on a short hardwood bar. Marimba-like tuning (the 2nd partial two octaves up),
    short and round: dense wood does not ring."""
    tau = 0.085 + 0.06 * (220.0 / f0) ** 0.6
    body = modal(f0, [(1, 1.0, tau), (2.0, 0.10, tau * 0.6), (3.98, 0.42, tau * 0.33), (9.3, 0.10 * hard, tau * 0.12)], dur, bend=0.006, seed=seed)
    tok = burst(5, 500, 3600, 2.2, seed + 1) * 0.5 * hard
    y = mix((body, 0, 1.0), (tok, 0, 0.6))
    return fade(shape(y, 90, 6500), 1.2, 30)

def knock(seed=21):
    """A dry low wood-block knock (the capture): no pitch of its own, 70 ms."""
    y = mix((modal(196, [(1, 1.0, 0.030), (2.4, 0.5, 0.018), (4.1, 0.2, 0.010)], 0.12, bend=0.02, seed=seed), 0, 1.0),
            (burst(6, 350, 2400, 3.0, seed + 1), 0, 0.7))
    return fade(shape(y, 110, 4500), 0.8, 20)

def glass(f0, dur=0.50, seed=31, ring=1.0):
    """A small glass bar tapped with a fingernail: free-bar partials, clear, never piercing."""
    tau = (0.16 + 0.10 * (440.0 / f0) ** 0.5) * ring
    body = modal(f0, [(1, 1.0, tau), (2.76, 0.30, tau * 0.42), (5.40, 0.10, tau * 0.20), (8.93, 0.03, tau * 0.10)], dur, bend=0.0015, seed=seed)
    tick = burst(2, 2500, 9000, 0.7, seed + 1) * 0.10
    y = mix((body, 0, 1.0), (tick, 0, 1.0))
    return fade(tilt(shape(y, 150, 9500), 2500, -1.5), 0.8, 40)

def plate(f0, dur, tau, seed=41):
    """A small machined metal plate ringing quietly under a hit (inharmonic, soft)."""
    ratios = [(1, 1.0), (1.59, 0.7), (2.14, 0.55), (2.65, 0.4), (3.16, 0.3), (3.5, 0.22), (4.06, 0.15)]
    y = modal(f0, [(r, a, tau * (1.0 - 0.09 * i)) for i, (r, a) in enumerate(ratios)], dur, seed=seed)
    return fade(tilt(shape(y, 180, 7000), 1800, -2.5), 4, 80)

def thump(f_hi, f_lo, tau, dur, seed=51):
    """A dense low hit: a tone that drops from f_hi to f_lo in ~50 ms, with its octave so a phone speaker carries it."""
    t = t_axis(dur); f = f_lo + (f_hi - f_lo) * np.exp(-t / 0.045)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) * np.exp(-t / tau) + 0.45 * np.sin(2 * ph + 0.3) * np.exp(-t / (tau * 0.7)) + 0.18 * np.sin(3 * ph) * np.exp(-t / (tau * 0.45))
    return fade(y, 1.0, 40)

def take(name, max_ms, hp=120, lp=None, tame=-2.5, start_pad_ms=2):
    """One of the owner's recordings, cleaned: from its real start, trimmed, rumble out, edge off."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(TAKES, name), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    on = np.argmax(np.abs(x) > 0.02 * np.abs(x).max()); on = max(0, on - int(start_pad_ms * SR / 1000))
    x = x[on:on + int(max_ms * SR / 1000)]
    x = shape(pad(x, len(x) + 256), hp, lp)[:len(x)]
    x = tilt(x, 2000, tame)
    return fade(x, 0.5, max(6.0, max_ms * 0.25))

def seq(notes, gap, maker, last_ring=1.0):
    parts = []
    for i, (f, g) in enumerate(notes):
        parts.append((maker(f, i, i == len(notes) - 1), i * gap, g))
    return mix(*parts)

# ---- every sound ------------------------------------------------------------------------------
SLOT = 0.40          # one note of a sprite lives in this many seconds
WOOD_NOTES = [note(i) for i in range(9)]            # A3 C4 D4 E4 G4 A4 C5 D5 E5: card values 1-9
GLASS_NOTES = [note(i, 1) for i in range(9)]        # an octave up: counts and ticks

def sprite(sounds):
    return np.concatenate([pad(s, int(SLOT * SR))[:int(SLOT * SR)] for s in sounds])

def build():
    S = {}
    # ---- TOUCH: the owner's own clicks, cleaned -------------------------------------------------
    S['key'] = (loud(take('ui_press_04.mp3', 70), TOUCH), 'touch')
    S['card'] = (loud(take('ui_key_01.mp3', 60), TOUCH), 'touch')
    S['hex'] = (loud(take('rock_click_03.mp3', 60, lp=6000), TOUCH), 'touch')
    S['toggle-on'] = (loud(take('ui_flick_01.mp3', 60), TOUCH), 'touch')
    S['toggle-off'] = (loud(take('ui_flick_02.mp3', 60), TOUCH), 'touch')
    S['close'] = (loud(take('ui_tape_close_04.mp3', 140, lp=7000), TOUCH), 'touch')
    S['done'] = (loud(take('wood_click_01.mp3', 110), TOUCH + 1), 'touch')
    # the one "no": a dull, soft double knock (no buzzer, no alarm)
    no = mix((knock(61), 0, 1.0), (knock(62), 0.072, 0.7))
    S['no'] = (loud(shape(no, 100, 1800), TOUCH + 1), 'touch')

    # ---- GROWTH: cards ----------------------------------------------------------------------------
    flick = take('card_flick_01.mp3', 28, hp=300, lp=7000, tame=-3.5)
    def card(seed, bright=1.0, weight=1.0):
        paper = burst(30, 700 , 3600 * bright, 11, seed) * 0.8
        thud = modal(210, [(1, 1.0, 0.016), (2.3, 0.4, 0.010)], 0.06, seed=seed + 1) * 0.35 * weight
        return fade(mix((flick, 0, 0.55), (paper, 0.002, 1.0), (thud, 0.004, 1.0)), 0.5, 18)
    S['draw'] = (loud(card(71), GROWTH - 2), 'growth')
    # the deal: seven cards laid down, a hair quicker and softer as they go (one designed cue)
    deal_parts, at = [], 0.0
    for i in range(7):
        deal_parts.append((card(80 + i * 3, bright=1.0 - 0.03 * (i % 3), weight=1.0 - 0.05 * i), at, 1.0 - 0.06 * i))
        at += 0.078 - 0.004 * i
    S['deal'] = (loud(mix(*deal_parts), GROWTH - 3), 'growth')
    # a card lands on the pile: a soft pat with the pile's weight under it
    pat = mix((burst(30, 250, 2200, 9, 91), 0, 1.0), (modal(150, [(1, 1.0, 0.030), (2.0, 0.35, 0.018)], 0.10, bend=0.03, seed=92), 0, 0.9), (flick, 0, 0.25))
    S['throw'] = (loud(fade(shape(pat, 90, 3800), 0.6, 25), GROWTH - 1), 'growth')

    # ---- GROWTH: the board --------------------------------------------------------------------------
    S['wood'] = (sprite([loud(room(wood(f, seed=101 + i), 0.06), GROWTH) for i, f in enumerate(WOOD_NOTES)]), 'growth')
    # taking an enemy tile: the same note with a dry knock under it
    S['take'] = (sprite([loud(room(mix((wood(f, seed=101 + i, hard=1.25), 0.004, 1.0), (knock(121 + i), 0, 0.55)), 0.06), GROWTH + 1.5) for i, f in enumerate(WOOD_NOTES)]), 'growth')
    S['glass'] = (sprite([loud(room(glass(f, dur=0.34, seed=131 + i, ring=0.55), 0.07), GROWTH - 2) for i, f in enumerate(GLASS_NOTES)]), 'growth')
    # final turns: two soft glass taps a fifth apart
    S['final-turns'] = (loud(room(mix((glass(note(5, 1), seed=141), 0, 1.0), (glass(note(8, 1), seed=142), 0.16, 0.85)), 0.08), GROWTH - 1), 'growth')
    # something arrived: two quick rising taps
    S['notify'] = (loud(room(mix((glass(note(3, 1), seed=151), 0, 0.9), (glass(note(5, 1), seed=152), 0.10, 1.0)), 0.08), GROWTH - 2), 'growth')
    # the owner: "maybe use coins": his take, shortened and with the hiss off
    S['coins'] = (loud(take('coins_04.mp3', 300, hp=400, lp=9000, tame=-3.0), GROWTH + 1), 'growth')

    # ---- MOMENTS ------------------------------------------------------------------------------------
    # a turn starts: a soft glass bowl, the root and its fifth, slow attack, very gentle
    bowl = mix((modal(note(5), [(1, 1.0, 0.24), (2.0, 0.12, 0.12)], 0.6, seed=161), 0, 1.0),
               (modal(note(8) * 1.002, [(1, 0.55, 0.20), (2.0, 0.06, 0.10)], 0.6, seed=162), 0.012, 1.0))
    S['turn'] = (loud(room(fade(shape(bloom_lp(bowl), 180, 5000), 9, 120), 0.10), MOMENT - 7), 'moment')
    # a Bloom completes: the run resolves on a two-note glass ring over a soft wood root
    ring = mix((glass(note(8, 1), dur=0.55, seed=171, ring=0.9), 0, 0.8), (glass(note(10, 1), dur=0.70, seed=172, ring=1.1), 0.055, 1.0), (wood(note(5), dur=0.4, seed=173), 0.055, 0.5))
    S['bloom'] = (loud(room(ring, 0.10), MOMENT - 1), 'moment')
    # a cut: a dry wood snap. The falling glass steps (the glass sprite, stepping down) carry the rest.
    snap = mix((burst(3, 1400, 7000, 1.1, 181), 0, 0.8), (modal(640, [(1, 1.0, 0.022), (2.1, 0.5, 0.012), (3.3, 0.25, 0.007)], 0.09, bend=0.03, seed=182), 0, 1.0))
    S['cut'] = (loud(room(fade(shape(snap, 200, 7500), 0.5, 18), 0.08), MOMENT - 3), 'moment')
    # a Big or Huge cut: the snap on a low wooden body tuned to the root
    big = mix((snap, 0, 0.8), (thump(190, note(0) / 2, 0.11, 0.42, seed=183), 0.002, 1.0), (modal(note(0), [(1, 0.5, 0.10), (3.98, 0.2, 0.04)], 0.4, seed=184), 0.002, 0.6))
    S['cut-big'] = (loud(room(shape(big, 60, 7000), 0.09), MOMENT - 1), 'moment')
    # they cut me: one low, dull knock; no drama
    S['cut-me'] = (loud(room(shape(mix((thump(140, note(0) / 2, 0.07, 0.3, seed=191), 0, 1.0), (burst(8, 200, 900, 5, 192), 0, 0.35)), 60, 1400), 0.06), MOMENT - 5), 'moment')
    # the Bomb: a dense low thump, a mid body a phone can play, a short metal ring
    bomb = mix((thump(210, 62, 0.15, 0.6, seed=201), 0, 1.0), (burst(40, 180, 3200, 16, 202), 0, 0.6),
               (modal(note(0), [(1, 0.6, 0.12), (1.5, 0.35, 0.10), (2.0, 0.3, 0.08)], 0.5, bend=0.02, seed=203), 0, 0.55), (plate(note(5), 0.6, 0.20, seed=204), 0.008, 0.16))
    S['bomb'] = (loud(room(soft(shape(bomb, 45, 6500), 1.2), 0.10), MOMENT), 'moment')
    # the Blast: two Bombs' worth. Lower, longer, a wider burst, a darker plate that rings a second.
    blast = mix((thump(170, 46, 0.30, 1.1, seed=211), 0, 1.0), (thump(260, 92, 0.16, 0.7, seed=212), 0.012, 0.6),
                (burst(120, 120, 2600, 45, 213), 0, 0.7), (burst(260, 1500, 6000, 110, 214), 0.02, 0.10),
                (modal(note(0) / 2 * 2, [(1, 0.5, 0.2), (1.5, 0.4, 0.16), (2.0, 0.35, 0.12)], 0.8, bend=0.03, seed=215), 0, 0.6), (plate(note(0), 1.2, 0.42, seed=216), 0.01, 0.20))
    S['blast'] = (loud(room(soft(shape(blast, 38, 6000), 1.5), 0.12), MOMENT + 1), 'moment')

    # THE MOTIF "fu-ta-sa-ku": four glass notes over wood. A minor pentatonic is also C major
    # pentatonic, so the same four notes can land bright (on C: a win), hang (stop early: a draw)
    # or fall to the low root (a loss).
    def bar(f, i, last, ring_last=2.2, soft_wood=0.35):
        g = glass(f, dur=(0.45 * ring_last) if last else 0.4, seed=221 + i, ring=ring_last if last else 0.8)
        w = wood(f / 2, dur=0.4, seed=231 + i)
        return mix((g, 0, 1.0), (w, 0, soft_wood))
    E5, G5, A5, C6, D5, A4, C5 = note(8), note(9), note(10), note(11), note(7), note(5), note(6)
    win = mix((seq([(E5, 0.75), (G5, 0.85), (A5, 0.92), (C6, 1.0)], 0.115, bar), 0, 1.0), (wood(note(6) / 2 * 1.0, dur=0.5, seed=241), 0.345, 0.5), (glass(note(9, 0) * 1.0, dur=0.9, seed=242, ring=1.6), 0.345, 0.28))
    S['win'] = (loud(room(win, 0.12), MOMENT), 'moment')
    draw = seq([(E5, 0.8), (G5, 0.9), (D5 * 2, 0.9)], 0.13, lambda f, i, last: bar(f, i, last, ring_last=1.5))
    S['draw-game'] = (loud(room(draw, 0.12), MOMENT - 3), 'moment')
    lose = seq([(A5, 0.9), (G5, 0.8), (E5, 0.75), (A4, 0.85)], 0.15, lambda f, i, last: bar(f, i, last, ring_last=1.6, soft_wood=0.5))
    S['lose'] = (loud(room(tilt(shape(lose, 120, 4200), 1500, -2.0), 0.12), MOMENT - 4), 'moment')
    # an opponent is found: the motif's first two notes, rising
    found = seq([(E5, 0.85), (G5, 1.0)], 0.12, lambda f, i, last: bar(f, i, last, ring_last=1.4))
    S['match-found'] = (loud(room(found, 0.10), MOMENT - 3), 'moment')
    return S

def bloom_lp(x): return tilt(x, 1200, -1.5)

# ---- output -----------------------------------------------------------------------------------
def write_wav(path, x):
    v = np.clip(x, -1, 1); i = (v * (2 ** 23 - 1)).astype('<i4')
    data = b''.join(struct.pack('<i', s)[:3] for s in i)
    with open(path, 'wb') as fh:
        fh.write(b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, SR, SR * 3, 3, 24) + b'data' + struct.pack('<I', len(data)) + data)

def measure(x):
    w = int(0.06 * SR); p = np.convolve(x ** 2, np.ones(w) / w, 'same')
    env = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, 'same')); above = np.where(env > env.max() * db(-40))[0]
    sp = np.abs(np.fft.rfft(x)); fr = np.fft.rfftfreq(len(x), 1 / SR)
    return {'seconds': round(len(x) / SR, 3), 'audible': round((above[-1] - above[0]) / SR, 3) if len(above) else 0,
            'loud_db': round(10 * np.log10(p.max() + 1e-12), 1), 'peak_db': round(20 * np.log10(np.abs(x).max() + 1e-12), 1),
            'centroid_hz': int((sp * fr).sum() / (sp.sum() + 1e-9))}

def pitch_of(x):
    n = 1 << 16; sp = np.abs(np.fft.rfft(pad(x[:int(0.25 * SR)] * np.hanning(min(len(x), int(0.25 * SR))), n)))
    fr = np.fft.rfftfreq(n, 1 / SR); m = (fr > 80) & (fr < 3000); return float(fr[m][np.argmax(sp[m])])

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--masters', required=True); ap.add_argument('--match-file')
    a = ap.parse_args()
    masters = os.path.abspath(a.masters)
    if masters.startswith(ROOT + os.sep): sys.exit('--masters must be outside the repo: WAV masters are never committed')
    os.makedirs(masters, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    S = build(); manifest = {'key': KEY['name'], 'root_hz': KEY['root_hz'], 'slot_seconds': SLOT, 'sounds': {}}
    for name, (x, layer) in sorted(S.items()):
        wav = os.path.join(masters, name + '.wav'); write_wav(wav, x)
        mp3 = os.path.join(OUT, name + '.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '80k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-write_xing', '0', mp3], check=True)
        m = measure(x); m['layer'] = layer; m['kb'] = round(os.path.getsize(mp3) / 1024, 1)
        if name in ('wood', 'take', 'glass'):
            slot = int(SLOT * SR); want = WOOD_NOTES if name != 'glass' else GLASS_NOTES
            m['notes_hz'] = [round(f, 2) for f in want]
            m['measured_hz'] = [round(pitch_of(x[i * slot:(i + 1) * slot]), 2) for i in range(9)]
        manifest['sounds'][name] = m
    with open(MANIFEST, 'w') as fh: json.dump(manifest, fh, indent=1, sort_keys=True); fh.write('\n')
    print(f"{'sound':13} layer   seconds audible  loud  peak  centroid  kB")
    for name, m in manifest['sounds'].items():
        print(f"{name:13} {m['layer']:7} {m['seconds']:6.2f} {m['audible']:7.2f} {m['loud_db']:6.1f} {m['peak_db']:5.1f} {m['centroid_hz']:8} {m['kb']:5.1f}")
    print('files', len(manifest['sounds']), 'total kB', round(sum(m['kb'] for m in manifest['sounds'].values()), 1))
    if a.match_file:
        from match_demo import render_match
        render_match(S, a.match_file, SR)

if __name__ == '__main__':
    main()
