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
TAKES = os.path.join(ROOT, 'art/sounds/sfx')
OUT = os.path.join(ROOT, 'web/public/audio/fx')
MANIFEST = os.path.join(ROOT, 'web/src/ui/fx-manifest.json')

# ---- THE KEY, IN ONE PLACE --------------------------------------------------------------------
KEY = {'name': 'A minor pentatonic', 'root_hz': 220.0, 'steps': [0, 3, 5, 7, 10]}
def note(step, octave=0):
    """Scale step n above the root (A3 = 220 Hz), `octave` octaves up."""
    n = len(KEY['steps'])
    semis = 12 * (step // n) + KEY['steps'][step % n] + 12 * octave
    return KEY['root_hz'] * 2 ** (semis / 12)
def nearest_note(f):
    """The note of the key (in any octave) nearest to `f` Hz."""
    return min((note(i, o) for o in range(-4, 6) for i in range(len(KEY['steps']))), key=lambda n: abs(np.log2(n / f)))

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

def phone(x, corner=420.0):
    """A SMALL PHONE SPEAKER, roughly: nothing much below ~420 Hz comes out (4th-order roll-off).
    Phones first: every sound is measured through this, and `phone_loss_db` in the manifest says
    how much of its loudness is lost. A sound that loses most of itself here is a scratch on a phone."""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / np.sqrt(1 + (corner / np.maximum(f, 1.0)) ** 8), len(x))

def loudest(x):
    w = int(0.06 * SR); p = np.convolve(x ** 2, np.ones(w) / w, 'same'); return 10 * np.log10(p.max() + 1e-12)

def phone_loss(x): return round(float(loudest(x) - loudest(phone(x))), 1)

# THE GAME PLAYS EVERY SOUND THREE SEMITONES DOWN (web/src/ui/recorded.ts SOUND_TUNE; a test holds the
# two numbers together). A file is slowed to 0.841 of its speed, so what a phone speaker loses is
# what sits under 420 Hz AS PLAYED: under 499 Hz in the file. `phone_loss_played_db` in the manifest
# is that measure, and it is the one that says what a player with a phone hears (2026-12-12: the
# file-pitch measure passed Bomb, Blast and the cuts at 5 to 6 dB; as played they lost 6 to 8).
PLAYED_TUNE = -3
PLAYED = 2 ** (PLAYED_TUNE / 12)
def phone_loss_played(x): return round(float(loudest(x) - loudest(phone(x, 420.0 / PLAYED))), 1)

def tame_peaks(x, over_db=13.0, look_ms=1.0, release_ms=25.0):
    """A look-ahead limiter for a real recording with a spike on its front (the coins: one sample
    21 dB over the sound's own loudness). Nothing is left standing more than `over_db` above the
    loudest 60 ms; the gain comes down `look_ms` before the spike and lets go over `release_ms`, so
    the front is rounder, not clipped, and everything after it is untouched."""
    for _ in range(6):                                 # taming the spike lowers the loudness it is measured against: settle
        if 20 * np.log10(np.abs(x).max() + 1e-12) - loudest(x) <= over_db + 0.2: break
        x = _tame_once(x, over_db, look_ms, release_ms)
    return x

def _tame_once(x, over_db, look_ms, release_ms):
    ceiling = np.sqrt(10 ** (loudest(x) / 10)) * db(over_db)
    want = np.minimum(1.0, ceiling / np.maximum(np.abs(x), 1e-12))
    look = max(1, int(look_ms * SR / 1000))
    held = want.copy()
    for k in range(1, look + 1):                       # the lowest gain wanted in the next `look` samples
        held[:-k] = np.minimum(held[:-k], want[k:])
    k = 1 - np.exp(-1 / (release_ms * SR / 1000)); g = np.empty_like(held); cur = 1.0
    for i, h in enumerate(held):
        cur = h if h < cur else cur + (1.0 - cur) * k
        g[i] = cur
    g = np.minimum(g, np.convolve(g, np.ones(look) / look, 'same'))   # no step in the gain itself
    return x * g

# dB applied to every generated sound, and the files that are the owner's own recordings instead
SYNTH_TRIM = -5.0
REAL_TAKES = ('key', 'card', 'hex', 'toggle', 'close', 'done', 'draw', 'deal', 'throw', 'shuffle', 'coins', 'flip', 'deck')
def is_real(name):
    """One of the owner's own recordings (left at its level) or a generated sound (down SYNTH_TRIM).
    By the family, EXCEPT the draw's motif: `draw-game` is generated glass and wood, and for ten days
    its name alone ('draw', like the real card draws) kept it 5 dB above every other result."""
    return name != 'draw-game' and name.split('-')[0] in REAL_TAKES

# layer loudness (the loudest 60 ms): Touch sits about 12 dB under Moments, Growth between
TOUCH, GROWTH, MOMENT = -27.0, -21.0, -15.0

# ---- the instrument ---------------------------------------------------------------------------
def wood(f0, dur=0.38, seed=11, hard=1.0, spot=0.0):
    """A soft mallet on a short hardwood bar. Marimba-like tuning (the 2nd partial two octaves up),
    short and round: dense wood does not ring.
    PHONES FIRST (2026-12-02): a low bar's fundamental does not come out of a phone, so the lower the
    note, the more of its octave and twelfth it carries (a real rosewood bar over a resonator has
    them too). The ear still hears the low note; the phone has something to play. The mallet's
    contact is softer on low notes, so what a phone plays is the note, never a scratch.
    `spot`: WHERE THE MALLET LANDS (0 the usual place; +1 nearer the middle of the bar: rounder, a
    little longer; -1 nearer its end: more of the high mode, a little shorter). The note, its octave
    (what a phone plays of a low bar) and its loudness do not change; it is the same bar, struck by
    a hand and not by a machine. Before this the "three mallets" differed only in their click."""
    tau = (0.085 + 0.06 * (220.0 / f0) ** 0.6) * (1.0 + 0.08 * spot)
    low = float(np.clip(np.log2(560.0 / f0), 0.0, 1.35))
    body = modal(f0, [(1, 1.0, tau), (2.0, 0.10 + 0.62 * low, tau * 0.8), (3.0, 0.30 * low * (1.0 + 0.45 * spot), tau * 0.62), (3.98, (0.42 + 0.10 * low) * (1.0 - 0.45 * spot), tau * 0.40), (9.3, 0.10 * hard * (1.0 - 0.5 * spot), tau * 0.12)], dur, bend=0.006, seed=seed)
    tok = burst(5, 500, 3600 - 700 * min(low, 1.0), 2.2, seed + 1) * 0.5 * hard * (1.0 - 0.3 * min(low, 1.0))
    y = mix((body, 0, 1.0), (tok, 0, 0.6))
    return fade(shape(y, 90, 6500), 1.2, 30)

def knock(seed=21, f0=196.0, mid=1.0, tuned=False, top=None):
    """A dry low wood-block knock (the capture): no pitch of its own, 70 ms. `mid` lifts and lengthens
    its two upper modes (what a phone plays of it); 1.0 is the knock every other sound uses.
    `tuned`: once those modes are lifted they are heard as notes, so each moves to the nearest note
    of the key (a wood block's 2.4 and 4.1 land between notes) and the knock starts 0.8% sharp, not 2%.
    `top` lifts the highest mode on its own (default: as `mid`): the part a phone is sure to play."""
    top = mid if top is None else top
    m2, m3 = (nearest_note(f0 * 2.4) / f0, nearest_note(f0 * 4.1) / f0) if tuned else (2.4, 4.1)
    y = mix((modal(f0, [(1, 1.0, 0.030), (m2, 0.95 * mid, 0.022 * (0.5 + 0.5 * mid)), (m3, 0.5 * top, 0.013 * (0.5 + 0.5 * top))], 0.12, bend=0.008 if tuned else 0.02, seed=seed), 0, 1.0),
            (burst(6, 350, 2400, 3.0, seed + 1), 0, 0.7))
    return fade(shape(y, 110, 4500), 0.8, 20)

def glass(f0, dur=0.50, seed=31, ring=1.0):
    """A small glass bar tapped with a fingernail: free-bar partials, clear, never piercing."""
    tau = (0.16 + 0.10 * (440.0 / f0) ** 0.5) * ring
    body = modal(f0, [(1, 1.0, tau), (2.76, 0.30, tau * 0.42), (5.40, 0.10, tau * 0.20), (8.93, 0.03, tau * 0.10)], dur, bend=0.0015, seed=seed)
    tick = burst(2, 2500, 9000, 0.7, seed + 1) * 0.10
    y = mix((body, 0, 1.0), (tick, 0, 1.0))
    return fade(tilt(shape(y, 150, 9500), 2500, -1.5), 0.8, 40)

# The plate's seven modes, as semitones over its root: A E C D E G A. They used to be a free plate's
# ratios (1.59, 2.14, 2.65, 3.16, 3.5, 4.06), which put its two strongest overtones a semitone
# outside the key: the Bomb, the Blast and the Huge cut rang against the game's own notes (and
# against its music). Each mode moved to the nearest note of the key. `f0` must be the root (A).
PLATE_SEMIS = (0, 7, 15, 17, 19, 22, 24)
PLATE_AMPS = (1.0, 0.7, 0.55, 0.4, 0.3, 0.22, 0.15)
PLATE_BEAT_CENTS = 5.0
def plate(f0, dur, tau, seed=41):
    """A small machined metal plate ringing quietly under a hit, TUNED: every mode is a note of the
    key. Each mode is a close pair, 5 cents apart (a real plate's modes come in pairs), so it still
    shimmers like metal instead of holding still like an organ."""
    half = 2 ** (PLATE_BEAT_CENTS / 2400)
    parts = []
    for i, (semis, a) in enumerate(zip(PLATE_SEMIS, PLATE_AMPS)):
        r = 2 ** (semis / 12); t = tau * (1.0 - 0.09 * i)
        parts += [(r / half, a * 0.62, t), (r * half, a * 0.62, t * 0.92)]
    y = modal(f0, parts, dur, seed=seed)
    return fade(tilt(shape(y, 180, 7000), 1800, -2.5), 4, 80)

# Where a small speaker starts to play, in the file (the game slows every file to 0.841 of its speed).
SPEAK_BAND = (470.0, 760.0, 1250.0)
def thump(f_hi, f_lo, tau, dur, seed=51, drop=0.045, speak=0.0):
    """A dense low hit: a tone that drops from f_hi to f_lo, with its octave and twelfth.
    `drop` is how fast it falls (seconds to cover 63% of the way). At 0.045 most of the hit is heard
    30 to 40 cents above the note it lands on; the tuned hits use 0.016, so the note it lands on is
    the note that is heard (and the hit is tighter).
    `speak`: WHAT A SMALL SPEAKER CANNOT PLAY IS GIVEN OVERTONES IT CAN (the idea behind every "bass
    on a phone" processor, done here at the source). The hit's own higher overtones, the ones that
    fall between 470 and 1250 Hz, are added at `speak` times the low tone's strength. They follow
    the same fall in pitch and die a little sooner, so the ear hears them as the same hit: a phone
    plays its body, and on headphones the low end is exactly what it was."""
    t = t_axis(dur); f = f_lo + (f_hi - f_lo) * np.exp(-t / drop)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) * np.exp(-t / tau) + 0.45 * np.sin(2 * ph + 0.3) * np.exp(-t / (tau * 0.7)) + 0.18 * np.sin(3 * ph) * np.exp(-t / (tau * 0.45))
    if speak:
        lo, mid, hi = SPEAK_BAND; r = rng(seed + 7); width = np.log2(hi / lo) / 2
        ks = [k for k in range(4, 41) if lo < k * f_lo < hi]
        weight = lambda fk: np.cos(0.5 * np.pi * np.clip(np.log2(np.maximum(fk, 1.0) / mid) / width, -1, 1)) ** 2
        norm = np.sqrt(sum(float(weight(k * f_lo)) ** 2 for k in ks)) or 1.0
        body = np.zeros_like(t)
        for k in range(4, 41):
            w = weight(k * f)                         # by where the overtone IS at each instant, so nothing sweeps through the band loudly
            if not w.any(): continue
            body += w * np.sin(k * ph + r.uniform(0, 2 * np.pi))
        y = y + speak * body / norm * np.exp(-t / (tau * 0.6))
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

def raw_take(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(TAKES, name), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

def real_card(n, ms=130):
    """One of the owner's real card flicks, from the instant the card moves. The takes start at
    different places and some carry a far-off first touch, so: find the loudest moment of the card
    itself (rumble out), walk back to where that one movement begins, and start 2 ms before it."""
    x = shape(raw_take(f'card_flick_0{n}.mp3'), 300, None)
    w = int(0.003 * SR); env = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'same'))
    p = int(np.argmax(env)); floor = env[p] * 0.12; gap = int(0.012 * SR); i = p
    while i > 0:
        j = max(0, i - gap)
        back = np.where(env[j:i] > floor)[0]
        if len(back) == 0: break
        i = j + int(back[0])
        if i == j and j == 0: break
    i = max(0, i - int(0.002 * SR))
    return x[i:i + int(ms * SR / 1000)] / (np.abs(x[i:i + int(ms * SR / 1000)]).max() + 1e-12)

def real_shuffle(start=0.21, seconds=0.70):
    """The owner's riffle shuffle, cards only: rumble out, the riffle's swell and the first square-up taps."""
    x = shape(raw_take('card_shuffle_01.mp3'), 380, 8000)
    y = x[int(start * SR):int((start + seconds) * SR)]
    return fade(tilt(y, 2500, -1.5), 45, 70)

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

def build(BIG=1.0, HUGE=0.8, ME=1.8, BOMB=1.5, BLAST=0.6, NO_TOP=2.6, DECK_W=0.55, DECK_C=0.6):
    S = {}
    # ---- TOUCH: the owner's own clicks, cleaned -------------------------------------------------
    # ROTATION (owner, 2026-12-01: "rotation of similar sounds for actions that are used often"): the
    # things a player does all match long come as a small family of near-twins, played in turn, so
    # the ear never hears the identical sample twice running. Same loudness, same character.
    for tag, name in zip('abc', ('ui_press_04.mp3', 'ui_press_02.mp3', 'ui_press_03.mp3')):
        S['key-' + tag] = (loud(take(name, 70), TOUCH), 'touch')
    for tag, name in zip('ab', ('ui_key_01.mp3', 'ui_key_02.mp3')):
        S['card-' + tag] = (loud(take(name, 60), TOUCH), 'touch')
    for tag, name in zip('abc', ('rock_click_03.mp3', 'rock_click_05.mp3', 'rock_click_02.mp3')):
        S['hex-' + tag] = (loud(take(name, 60, lp=6000), TOUCH), 'touch')
    S['toggle-on'] = (loud(take('ui_flick_01.mp3', 60), TOUCH), 'touch')
    S['toggle-off'] = (loud(take('ui_flick_02.mp3', 60), TOUCH), 'touch')
    S['close'] = (loud(take('ui_tape_close_04.mp3', 140, lp=7000), TOUCH), 'touch')
    S['done'] = (loud(take('wood_click_01.mp3', 110), TOUCH + 1), 'touch')
    # the one "no": a dull, soft double knock (no buzzer, no alarm). It was the quietest touch sound in
    # the game (7 dB under a key to the ear, and most of it under what a phone plays), so a refused
    # move could pass unheard. Now: as loud as a key; its upper wood modes lifted, so a phone plays the
    # knock and not its scratch; and the second knock falls a third (G to E), the shape of "uh-uh".
    no = mix((knock(61, f0=note(4) / 2, mid=1.3, top=NO_TOP, tuned=True), 0, 1.0), (knock(62, f0=note(3) / 2, mid=1.3, top=NO_TOP, tuned=True), 0.072, 0.72))
    S['no'] = (loud(shape(no, 100, 3000), TOUCH + 5), 'touch')

    # ---- GROWTH: cards ----------------------------------------------------------------------------
    # CARDS SOUND LIKE CARDS (owner, 2026-12-02: "shuffling should sound more like shuffling, cards
    # more like cards"). Every card sound is one of the owner's own recordings of a real card, from
    # the instant the card really moves, at its natural length (a card takes 60-100 ms to speak; the
    # earlier set used 28 ms slices under generated noise, which is why it did not read as a card).
    # Four different real flicks make the near-twins, so a run of cards is four real cards in turn.
    REAL = {n: real_card(n) for n in (2, 3, 4, 5)}
    def card(n, ms, lp=7500.0, tame=-2.0, out=0.45):
        x = REAL[n][:int(ms * SR / 1000)]
        return fade(tilt(shape(pad(x, len(x) + 256), 320, lp)[:len(x)], 2200, tame), 0.4, ms * out)
    def table(seed, low=118.0, weight=1.0):
        """A soft felt table under a card or a deck: its weight, with enough above 400 Hz for a phone."""
        return fade(shape(mix((burst(34, 320, 2300, 10, seed), 0, 1.1),
                              (modal(low, [(1, 0.5 * weight, 0.040), (2.0, 0.5, 0.030), (3.1, 0.9, 0.024), (4.4, 0.6, 0.018), (6.2, 0.25, 0.012)], 0.14, bend=0.035, seed=seed + 1), 0.001, 1.0)), 80, 3600), 0.6, 40)
    # a card picked in the hand (Touch): the lightest touch of a real card
    for tag, n in zip('ab', (5, 3)):
        S['card-' + tag] = (loud(card(n, 42, lp=6500, out=0.6), TOUCH), 'touch')
    # a card drawn: one whole real flick
    for tag, n in zip('abc', (5, 3, 2)):
        S['draw-' + tag] = (loud(card(n, 95), GROWTH - 2), 'growth')
    # THE DEAL, CARD BY CARD: one light card for each card that lands in the hand (four real cards in
    # turn), so the run is exactly as long as the hand. Lighter and shorter than a draw.
    for tag, n in zip('abcd', (5, 4, 3, 2)):
        S['deal-' + tag] = (loud(card(n, 62, lp=6500, out=0.55), GROWTH - 4), 'growth')
    # the hand arriving at once (no deal animation: Reduce motion / Speed off): three cards, one cue
    S['deal'] = (loud(mix((card(5, 62, lp=6500, out=0.55), 0, 1.0), (card(3, 62, lp=6500, out=0.55), 0.075, 0.9), (card(2, 70, lp=6500, out=0.55), 0.15, 0.85)), GROWTH - 3), 'growth')
    # a card lands on the pile: the card's own slap, with the pile's soft weight under it
    for i, (tag, n) in enumerate(zip('abc', (4, 5, 3))):
        S['throw-' + tag] = (loud(mix((card(n, 75, lp=4800, tame=-3.0), 0, 0.8), (table(91 + 5 * i, low=150.0 - 6 * i, weight=0.8), 0.004, 0.75)), GROWTH - 1), 'growth')

    # ---- THE CEREMONY (owner, 2026-12-02: "on ritual there is a lot going on, simplify a bit").
    # Six sounds, each a real thing the deck does, started by the ceremony's own beat
    # (player/starter-ritual.ts `onBeat`): the deck set down; ONE shuffle; a card to each player;
    # the turn-over; who starts; the mark rising into its lock. The small in-between movements (the
    # gather, the stream to the pile) are left quiet so these can be heard.
    # the deck is set down (and, at the end, lands on the draw pile): the pack's weight and its card edge
    S['deck-down'] = (loud(room(mix((table(301, weight=DECK_W), 0, 1.0), (card(4, 70, lp=4200, tame=-3.0), 0.002, DECK_C)), 0.10), GROWTH - 1), 'growth')
    # THE SHUFFLE: the owner's own recording of a riffle shuffle. Its hand rumble (96% of the take's
    # energy sat under 300 Hz) is taken out, which leaves the cards: the riffle swelling as the two
    # packets weave, then the taps of the deck being squared. 0.70 s, the length of the cut, the
    # riffle and the square-up on screen, so ONE sound carries all three.
    S['shuffle'] = (loud(room(real_shuffle(), 0.08), GROWTH - 2), 'growth')
    # the two cards turned face up: an edge lifts, the card turns, its face pats the table
    S['flip'] = (loud(room(mix((card(3, 60, lp=6000, out=0.6), 0, 0.55), (card(4, 80, lp=5200, tame=-3.0), 0.085, 0.9), (table(363, low=170.0, weight=0.45), 0.089, 0.5)), 0.09), GROWTH - 2), 'growth')
    # "you start" / "they start": the first two notes of the motif fu-ta-sa-ku, asked as a question.
    # The win answers it with all four. Theirs is the same two notes, duller (the engine's THEIRS).
    E5s, G5s = note(8), note(9)
    start = seq([(E5s, 0.85), (G5s, 1.0)], 0.135, lambda f, i, last: mix((glass(f, dur=1.05 if last else 0.4, seed=371 + i, ring=2.0 if last else 0.8), 0, 1.0), (wood(f / 2, dur=0.4, seed=375 + i), 0, 0.4)))
    S['start'] = (loud(room(start, 0.12), MOMENT - 5), 'moment')
    # the mark rises out of the deck: a soft glass bowl swelling on the root and fifth (no attack at
    # all: it is light, not an object), so the lock that ends it is the first hard edge. (The swell now
    # begins where it is first heard: its first 45 ms were under hearing, so it trailed the mark.)
    t = t_axis(0.62)
    swell = (np.sin(2 * np.pi * note(5) * t) + 0.55 * np.sin(2 * np.pi * note(8) * 1.002 * t + 0.4) + 0.22 * np.sin(2 * np.pi * note(10) * t + 1.1) + 0.10 * np.sin(2 * np.pi * note(5) * 2 * t)) * np.minimum(1.0, ((t + 0.045) / 0.545) ** 1.6) * np.minimum(1.0, (0.62 - t) / 0.09)
    S['rise'] = (loud(room(fade(shape(swell, 250, 4200), 20, 60), 0.12), GROWTH - 5), 'growth')
    # the lock: the hex turns flat onto its tile and seats: a precise small wood click, and one glass
    # note that is left to ring
    lock = mix((knock(381), 0, 0.8), (wood(note(5), dur=0.22, seed=382, hard=1.2), 0.004, 0.9), (glass(note(10, 1), dur=0.70, seed=383, ring=1.5), 0.010, 0.55))
    S['lock'] = (loud(room(lock, 0.10), GROWTH + 1), 'growth')

    # ---- GROWTH: the board --------------------------------------------------------------------------
    # three mallets on the same bar: the same nine notes, a slightly softer or harder contact each
    # (2026-12-12: and a slightly different place on the bar, `spot`; the three were 98% the same sound)
    for v, (tag, hard, spot) in enumerate(zip('abc', (1.0, 0.82, 1.18), (0.0, 0.8, -0.8))):
        S['wood-' + tag] = (sprite([loud(room(wood(f, seed=101 + i + 40 * v, hard=hard, spot=spot), 0.06), GROWTH) for i, f in enumerate(WOOD_NOTES)]), 'growth')
    # taking an enemy tile: the same note with a dry knock under it (two near-twins)
    for v, tag in enumerate('ab'):
        S['take-' + tag] = (sprite([loud(room(mix((wood(f, seed=101 + i + 40 * v, hard=1.25 - 0.1 * v, spot=0.9 * v), 0.004, 1.0), (knock(121 + i + 30 * v), 0, 0.55)), 0.06), GROWTH + 1.5) for i, f in enumerate(WOOD_NOTES)]), 'growth')
    # SPECIAL: a top-rank tile lands. The highest wood note with a glass sparkle an octave above it.
    top = mix((wood(WOOD_NOTES[8], seed=109, hard=1.1), 0, 1.0), (glass(WOOD_NOTES[8] * 2, dur=0.68, seed=148, ring=1.5), 0.012, 0.42), (glass(WOOD_NOTES[8] * 3, dur=0.4, seed=149, ring=0.7), 0.07, 0.16))
    S['land-top'] = (loud(room(top, 0.08), GROWTH + 1), 'growth')
    S['glass'] = (sprite([loud(room(glass(f, dur=0.34, seed=131 + i, ring=0.55), 0.07), GROWTH - 2) for i, f in enumerate(GLASS_NOTES)]), 'growth')
    # final turns: two soft glass taps a fifth apart
    S['final-turns'] = (loud(room(mix((glass(note(5, 1), seed=141), 0, 1.0), (glass(note(8, 1), seed=142), 0.16, 0.85)), 0.08), GROWTH - 1), 'growth')
    # something arrived: two quick rising taps
    S['notify'] = (loud(room(mix((glass(note(3, 1), seed=151), 0, 0.9), (glass(note(5, 1), seed=152), 0.10, 1.0)), 0.08), GROWTH - 2), 'growth')
    # the owner: "maybe use coins": his take, shortened and with the hiss off
    # Its first sample stood 21 dB over the sound itself: the hottest peak in the game, on the first
    # beat of every payout. The front is rounded (`tame_peaks`), so it sits where the card draws sit.
    S['coins'] = (loud(tame_peaks(take('coins_04.mp3', 300, hp=400, lp=9000, tame=-3.0), over_db=11.0), GROWTH - 4), 'growth')

    # ---- MOMENTS ------------------------------------------------------------------------------------
    # a turn starts: a soft glass bowl, the root and its fifth, slow attack, very gentle
    # "Your turn" is the sound a player must not miss and it was one of the quietest (and the same
    # take up to fifty times a match). It is 2.5 dB louder, carries a little more of its octave (the
    # root is under what a phone plays), and is THREE STRIKES OF THE SAME BOWL, played in turn: the
    # same two notes at the same loudness, struck a little nearer the rim or the middle each time.
    def bowl(fifth, octave, attack, seed):
        b = mix((modal(note(5), [(1, 1.0, 0.24), (2.0, octave, 0.12)], 0.6, seed=seed), 0, 1.0),
                (modal(note(8) * 1.002, [(1, fifth, 0.20), (2.0, octave * 0.5, 0.10)], 0.6, seed=seed + 1), 0.012, 1.0))
        return loud(room(fade(shape(bloom_lp(b), 180, 5000), attack, 120), 0.10), MOMENT - 4.5)
    S['turn'] = (bowl(0.55, 0.20, 9, 161), 'moment')
    S['turn-b'] = (bowl(0.44, 0.28, 11, 163), 'moment')
    S['turn-c'] = (bowl(0.68, 0.14, 8, 165), 'moment')
    # a Bloom completes: the run resolves on a two-note glass ring over a soft wood root
    ring = mix((glass(note(8, 1), dur=0.95, seed=171, ring=1.5), 0, 0.8), (glass(note(10, 1), dur=1.25, seed=172, ring=2.0), 0.055, 1.0), (wood(note(5), dur=0.4, seed=173), 0.055, 0.5))
    S['bloom'] = (loud(room(ring, 0.10), MOMENT - 1), 'moment')
    # SPECIAL: a Bloom of five or six, the biggest play in the game: the ring opens into three notes
    # (the fifth, the octave, the bright third above it) with a soft shimmer falling back through them
    grand = mix((glass(note(8, 1), dur=0.6, seed=174, ring=1.0), 0, 0.75), (glass(note(10, 1), dur=1.2, seed=175, ring=2.0), 0.06, 0.95), (glass(note(11, 1), dur=1.32, seed=176, ring=2.5), 0.13, 1.0),
                (wood(note(5), dur=0.4, seed=177), 0.06, 0.5), (wood(note(6), dur=0.4, seed=178), 0.13, 0.35),
                (thump(150, note(1) / 4, 0.24, 0.8, seed=187, drop=0.016, speak=0.5), 0.13, 0.34),   # the floor under it (owner, 2026-12-31: "a bit bossy too in big moments")
                (glass(note(11, 2), dur=0.4, seed=179, ring=0.7), 0.30, 0.14), (glass(note(10, 2), dur=0.4, seed=180, ring=0.7), 0.38, 0.10))
    S['bloom-grand'] = (loud(room(grand, 0.12), MOMENT), 'moment')
    # SPECIAL: taking the lead: two quick glass notes rising a fourth, light as a nod
    lead = mix((glass(note(8, 1), dur=0.3, seed=187, ring=0.6), 0, 0.85), (glass(note(10, 1), dur=0.45, seed=188, ring=0.9), 0.085, 1.0))
    S['lead'] = (loud(room(lead, 0.08), MOMENT - 6), 'moment')
    # a cut: a dry wood snap. The falling glass steps (the glass sprite, stepping down) carry the rest.
    # (its body was 640 Hz, a number, not a note: half a semitone under E. It is E now, and it starts
    # 1% sharp, not 3%, so the note that is heard is the note.)
    snap = mix((burst(3, 1400, 7000, 1.1, 181), 0, 0.8), (modal(note(8), [(1, 1.0, 0.022), (2.1, 0.5, 0.012), (3.3, 0.25, 0.007)], 0.09, bend=0.01, seed=182), 0, 1.0))
    S['cut'] = (loud(room(fade(shape(snap, 200, 7500), 0.5, 18), 0.08), MOMENT - 3), 'moment')
    # a Big or Huge cut: the snap on a low wooden body tuned to the root
    # PHONES (2026-12-12): the big hits carried their weight at 40 to 95 Hz as played, where a phone
    # plays nothing: a Blast on a phone was no louder than a drawn card. Each keeps its low end and
    # gains a body a phone can play: the low part's own overtones (`speak`) and more of the wooden
    # body's upper modes. And each thump now lands ON its note (`drop`), not 30 to 40 cents above it.
    big = mix((snap, 0, 0.8), (thump(190, note(0) / 2, 0.11, 0.42, seed=183, drop=0.016, speak=BIG), 0.002, 1.0), (modal(note(0), [(1, 0.5, 0.10), (2.0, 0.6, 0.085), (3.0, 0.5, 0.07), (3.98, 0.5, 0.06)], 0.4, seed=184), 0.002, 1.0))
    S['cut-big'] = (loud(room(shape(big, 60, 7000), 0.09), MOMENT - 1), 'moment')
    # SPECIAL: a Huge cut (eight tiles or half their network): the big cut with a darker plate ringing under it
    huge = mix((big, 0, 1.0), (thump(150, note(3) / 4, 0.2, 0.7, seed=185, drop=0.016, speak=HUGE), 0.004, 0.62), (plate(note(0) * 2, 1.3, 0.42, seed=186), 0.01, 0.34))
    S['cut-huge'] = (loud(room(soft(shape(huge, 45, 7000), 1.4), 0.11), MOMENT + 1), 'moment')
    # they cut me: one low, dull knock; no drama
    cut_me = mix((thump(140, note(0) / 2, 0.07, 0.3, seed=191, drop=0.016, speak=ME), 0, 0.8), (knock(193, mid=1.4, tuned=True), 0.002, 1.0), (modal(note(0) * 2, [(1, 0.8, 0.055), (1.5, 0.6, 0.045), (2.0, 0.35, 0.035)], 0.3, bend=0.01, seed=194), 0.002, 0.7), (burst(8, 250, 1100, 5, 192), 0, 0.35))
    S['cut-me'] = (loud(room(shape(cut_me, 60, 2000), 0.06), MOMENT - 5), 'moment')
    # the Bomb: a dense low thump, a mid body a phone can play, a short metal ring
    # (its thump landed on 62 Hz, the Blast's on 46 and 92: numbers, not notes. Each is now the nearest
    # note of the key: C under the Bomb, G and its octave under the Blast.)
    bomb = mix((thump(210, note(1) / 4, 0.15, 0.6, seed=201, drop=0.016, speak=BOMB), 0, 0.8), (thump(230, note(1) / 4, 0.24, 0.9, seed=205, drop=0.016), 0, 0.4), (burst(40, 300, 3200, 16, 202), 0, 0.8),
               (modal(note(0), [(1, 0.6, 0.12), (1.5, 0.35, 0.10), (2.0, 0.6, 0.10), (3.0, 0.75, 0.09), (4.0, 0.5, 0.07)], 0.5, bend=0.02, seed=203), 0, 1.0), (plate(note(5), 1.1, 0.36, seed=204), 0.008, 0.30))
    S['bomb'] = (loud(room(soft(shape(bomb, 45, 6500), 1.4), 0.10), MOMENT + 1), 'moment')
    # HEAVIER (owner, 2026-12-31: "sound could be a bit bossy too in big moments"): the low parts are longer and louder in the
    # mix and the hit is pressed harder, so it is weight that is added, not sharpness; the ground settles after the Blast.
    # The breath before it: a low swell that stops dead when the Bombs start to fall, so the fall itself is silent.
    t = t_axis(0.42); up = (t / 0.42) ** 2.2
    # (a fifth in four octaves: the low ones are the weight, the upper ones are what a phone can play)
    brew = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in ((note(0) / 2, 0.5, 0), (note(3) / 2, 0.4, 0.6), (note(0), 0.55, 1.0), (note(3), 0.5, 0.2), (note(5), 0.6, 0.9), (note(8), 0.5, 0.3), (note(10), 0.28, 1.4))) * up
    air = shape(rng(218).standard_normal(len(t)), 260, 1500) * up * 0.5
    S['brew'] = (loud(fade(shape(brew + air, 90, 3000), 30, 26), GROWTH - 4), 'growth')
    # the Blast: two Bombs' worth. Lower, longer, a wider burst, a darker plate that rings a second.
    blast = mix((thump(170, note(4) / 8, 0.30, 1.1, seed=211, drop=0.016, speak=BLAST), 0, 0.8), (thump(150, note(4) / 8, 0.46, 1.4, seed=219, drop=0.010), 0, 0.3), (thump(260, note(4) / 4, 0.18, 0.8, seed=212, drop=0.016), 0.012, 0.66), (burst(300, 200, 800, 70, 217), 0.02, 0.3),
                (burst(120, 260, 2800, 45, 213), 0, 0.95), (burst(260, 1500, 6000, 110, 214), 0.02, 0.10),
                (modal(note(0), [(1, 0.5, 0.2), (1.5, 0.4, 0.16), (2.0, 0.65, 0.16), (3.0, 0.65, 0.13), (4.0, 0.45, 0.10)], 0.8, bend=0.03, seed=215), 0, 1.0), (plate(note(0) * 2, 1.42, 0.55, seed=216), 0.01, 0.34))
    S['blast'] = (loud(room(soft(shape(blast, 38, 6000), 1.8), 0.12), MOMENT + 2.5), 'moment')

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
    # SPECIAL: the rare wins (a home surrounded, a chapter finished): the motif in octaves with a fifth
    # note above it and a low wooden root under the landing
    grand_win = mix((seq([(E5, 0.75), (G5, 0.85), (A5, 0.92), (C6, 1.0)], 0.115, bar), 0, 1.0),
                    (seq([(E5 / 2, 0.5), (G5 / 2, 0.55), (A5 / 2, 0.6), (C6 / 2, 0.7)], 0.115, lambda f, i, last: wood(f, dur=0.4, seed=251 + i)), 0, 0.8),
                    (glass(note(13), dur=1.0, seed=243, ring=2.0), 0.46, 0.8), (glass(note(9, 0), dur=0.9, seed=244, ring=1.6), 0.345, 0.3),
                    (thump(120, note(6) / 4, 0.18, 0.6, seed=245), 0.345, 0.35))
    S['win-grand'] = (loud(room(grand_win, 0.13), MOMENT + 0.5), 'moment')
    draw = seq([(E5, 0.8), (G5, 0.9), (D5 * 2, 0.9)], 0.13, lambda f, i, last: bar(f, i, last, ring_last=1.5))
    S['draw-game'] = (loud(room(draw, 0.12), MOMENT - 3), 'moment')
    lose = seq([(A5, 0.9), (G5, 0.8), (E5, 0.75), (A4, 0.85)], 0.15, lambda f, i, last: bar(f, i, last, ring_last=1.6, soft_wood=0.5))
    S['lose'] = (loud(room(tilt(shape(lose, 120, 4200), 1500, -2.0), 0.12), MOMENT - 4), 'moment')
    # an opponent is found: the motif's first two notes, rising
    found = seq([(E5, 0.85), (G5, 1.0)], 0.12, lambda f, i, last: bar(f, i, last, ring_last=1.4))
    S['match-found'] = (loud(room(found, 0.10), MOMENT - 3), 'moment')
    # THE GENERATED SOUNDS SIT UNDER THE REAL ONES (owner, 2026-12-02: "all the synth sounds you
    # creating are good - but all of them have to be quieter"). Everything made in code (wood, glass,
    # metal, the hits, the motifs) comes down by SYNTH_TRIM; the owner's own recordings (keys, picks,
    # cards, the shuffle, the coins) stay where they were.
    for name in S:
        if not is_real(name):
            S[name] = (S[name][0] * db(SYNTH_TRIM), S[name][1])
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

TWIN_BANDS = (150, 300, 600, 1200, 2400, 4800, 9600)
def bands(x):
    """Energy in six octave bands (150 Hz to 9.6 kHz), in dB under the whole."""
    sp = np.abs(np.fft.rfft(x)) ** 2; fr = np.fft.rfftfreq(len(x), 1 / SR); total = sp.sum() + 1e-20
    return [10 * np.log10(sp[(fr >= a) & (fr < b)].sum() / total + 1e-12) for a, b in zip(TWIN_BANDS, TWIN_BANDS[1:])]
def twin_diff(a, b):
    """How different two takes of the same sound are: the largest difference in any octave band that
    carries part of the sound (within 25 dB of the whole). 0 is the same take twice."""
    A, B = bands(a), bands(b)
    return max([abs(p - q) for p, q in zip(A, B) if max(p, q) > -25.0] or [0.0])

def ring(x, start, lo, hi, within_db=16.0, most=6):
    """The notes a sound rings on: its strongest partials between `lo` and `hi` Hz from `start`
    seconds on (each within `within_db` of the strongest), lowest first."""
    y = x[int(start * SR):]; n = 1 << 18
    sp = np.abs(np.fft.rfft(y * np.hanning(len(y)), n)); fr = np.fft.rfftfreq(n, 1 / SR)
    m = (fr > lo) & (fr < hi); sp = sp[m].copy(); fr = fr[m]; top = sp.max(); out = []
    while len(out) < most:
        i = int(np.argmax(sp))
        if sp[i] < top * db(-within_db): break
        out.append(round(float(fr[i]), 1)); sp[(fr > fr[i] / 1.045) & (fr < fr[i] * 1.045)] = 0
    return sorted(out)

# What each tuned hit is measured on: (where its ring is read from, the band) and where its low note is.
RINGS = {'bomb': (0.15, 180, 3000), 'blast': (0.15, 180, 3000), 'cut-huge': (0.15, 180, 3000), 'cut': (0.0, 300, 3000)}
LOWS = ('bomb', 'blast', 'cut-big', 'cut-huge', 'cut-me')

def pitch_of(x):
    n = 1 << 16; sp = np.abs(np.fft.rfft(pad(x[:int(0.25 * SR)] * np.hanning(min(len(x), int(0.25 * SR))), n)))
    fr = np.fft.rfftfreq(n, 1 / SR); m = (fr > 80) & (fr < 3000); return float(fr[m][np.argmax(sp[m])])

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--masters', required=True); ap.add_argument('--match-file')
    a = ap.parse_args()
    masters = os.path.abspath(a.masters)
    if masters.startswith(ROOT + os.sep): sys.exit('--masters must be outside the repo: WAV masters are never committed')
    os.makedirs(masters, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    S = build(); manifest = {'key': KEY['name'], 'root_hz': KEY['root_hz'], 'slot_seconds': SLOT, 'played_tune': PLAYED_TUNE, 'sounds': {}}
    for name, (x, layer) in sorted(S.items()):
        wav = os.path.join(masters, name + '.wav'); write_wav(wav, x)
        mp3 = os.path.join(OUT, name + '.mp3')
        rate = '64k' if name.split('-')[0] in ('wood', 'take', 'glass') else '80k'  # note sets are dark and long: 64k is clean and a fifth smaller
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-write_xing', '0', mp3], check=True)
        m = measure(x); m['layer'] = layer; m['kb'] = round(os.path.getsize(mp3) / 1024, 1); m['phone_loss_db'] = phone_loss(x); m['phone_loss_played_db'] = phone_loss_played(x)
        if name in RINGS: m['ring_hz'] = ring(x, *RINGS[name])
        if name in LOWS: m['low_hz'] = ring(x, 0.08, 35, 140, within_db=0.0, most=1)[0]
        first = S.get(name[:-1] + 'a', S.get(name[:-2]))     # the family's first take: `x-a`, or `x` for `x-b`
        if len(name) > 2 and name[-2] == '-' and name[-1] in 'bcd' and first is not None:
            slot_n = int(SLOT * SR); y = first[0]
            cuts = [(i * slot_n, (i + 1) * slot_n) for i in range(9)] if name.split('-')[0] in ('wood', 'take') else [(0, max(len(x), len(y)))]
            m['twin_diff_db'] = round(float(np.mean([twin_diff(x[a:b], y[a:b]) for a, b in cuts])), 1)
        if name.split('-')[0] in ('wood', 'take', 'glass') and name != 'take':
            slot = int(SLOT * SR); want = WOOD_NOTES if name != 'glass' else GLASS_NOTES
            m['notes_hz'] = [round(f, 2) for f in want]
            m['measured_hz'] = [round(pitch_of(x[i * slot:(i + 1) * slot]), 2) for i in range(9)]
            m['phone_loss_notes'] = [phone_loss(x[i * slot:(i + 1) * slot]) for i in range(9)]; m['phone_loss_db'] = max(m['phone_loss_notes'])
            m['phone_loss_played_notes'] = [phone_loss_played(x[i * slot:(i + 1) * slot]) for i in range(9)]; m['phone_loss_played_db'] = max(m['phone_loss_played_notes'])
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
