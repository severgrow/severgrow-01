"""SOUND FOUNDRY: mixes a real bot game's sound timeline (match-timeline.ts) into one file the owner
can play on his phone. The same rules as the engine: one sound at a time (a new one fades the old in
8 ms), the opponent's sounds through one low-pass and 3 dB softer. Written OUTSIDE the repo."""
import json, os, subprocess
import numpy as np

def render_match(S, out_path, SR, timeline_path=None, max_seconds=90.0):
    from foundry import SLOT, shape, db, fade
    tl = json.load(open(timeline_path or os.environ['MATCH_TIMELINE']))
    slot = int(SLOT * SR)
    turns = {}
    def pick(base, n):
        """The engine's rotation: the next of a family each time (never the same twice running)."""
        i = turns.get(base, 0); turns[base] = i + 1
        return S[f"{base}-{'abcd'[i % n]}"][0]
    def sound(c):
        name = c['sound']; i = c.get('note', 0)
        if name in ('wood', 'bloom-tile'): x = pick('wood', 3)[i * slot:(i + 1) * slot]
        elif name == 'take': x = pick('take', 2)[i * slot:(i + 1) * slot]
        elif name == 'strengthen': x = S['glass'][0][i * slot:(i + 1) * slot]
        elif name == 'cut-tick': x = S['glass'][0][i * slot:(i + 1) * slot] * db(-2.5)
        elif name == 'deal-card': x = pick('deal', 4) * db(-2.0 + 2.0 * i / 6)
        elif name in ('draw', 'throw'): x = pick(name, 3)
        else: x = S[name][0]
        x = x.copy()
        if c.get('theirs'): x = shape(np.concatenate([x, np.zeros(256)]), None, 1800, hi_w=0.6)[:len(x)] * db(-3)
        return x
    cues = [c for c in tl['cues'] if c['at'] < max_seconds - 2]
    last = tl['cues'][-1]
    if cues[-1] is not last:  # a long game: fade to the result so the file still ends on the motif
        cues.append({**last, 'at': cues[-1]['at'] + 1.2})
    total = int((cues[-1]['at'] + 2.5) * SR); y = np.zeros(total)
    cut = int(0.008 * SR)
    for i, c in enumerate(cues):
        x = sound(c); a = int(c['at'] * SR)
        if i + 1 < len(cues):  # one sound at a time: the next one cuts this one
            room_left = int(cues[i + 1]['at'] * SR) - a
            if room_left < len(x):
                x = x[:room_left + cut]; x[-cut:] *= np.linspace(1, 0, cut)
        y[a:a + len(x)] += x[:max(0, total - a)]
    y = np.clip(y * db(-1), -1, 1)
    wav = out_path + '.wav'
    from foundry import write_wav
    write_wav(wav, y)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '128k', out_path], check=True)
    os.remove(wav)
    print(f"match file: {out_path}  {len(y) / SR:.0f} s, {len(cues)} sounds, seed {tl['seed']}, {tl['turns']} turns")
