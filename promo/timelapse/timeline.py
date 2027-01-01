"""The film's clock: 96 BPM, 60 pictures a second. Says what is on screen in every single picture.

The story only ever moves forward: today's game, one rewind to day 1, then the days climb back up to today.
Every version melts into the next one; the middle of each melt falls on a beat."""
import json, math, os
HERE = os.path.dirname(os.path.abspath(__file__))
def beat(n): return int(37.5 * n + .5)
BEATS = 104; FPS, FRAMES = 60, beat(BEATS)
COUNTS = json.load(open(f'{HERE}/shots.json'))['stackCounts']; TODAY = (92, 2717)
MELT = 44  # pictures one shot takes to become the next

# name, first beat, filmed clip, filmed picture shown on that beat (below 0 = the first picture waits), last filmed picture to use, (day, commit), caption
WIDE = os.environ.get('STAGE', 'tall') == 'wide'
ONLINE = ('17-online-a', 30) if WIDE else ('17-online-b', 60)  # each is its own real match, so each has its own best moment
PLAN = [
    ('hook', 0, '01-hook', 0, None, TODAY, ''),
    ('first', 12, '04-first', -50, None, (1, 12), 'First board.'),
    ('fire', 20, '06-fire', 0, 222, (2, 82), ''),
    ('turn', 26, '09-turn', 0, 300, (4, 207), ''),
    ('bare', 34, 'still:x-naked', 0, None, (5, 249), 'Oops.'),
    ('name', 38, '14-name', 0, 222, (6, 292), 'It becomes\nFUTASAKU.'),
    ('led', 44, '16-led', 0, None, (8, 333), ''),
    ('paint', 50, '11-painted', 0, None, (11, 380), ''),
    ('online', 56, *ONLINE, None, (14, 519), 'Online.'),
    ('planet', 62, '19-planet', 22, None, (35, 1365), ''),
    ('egg', 68, '13-egg', 22, None, (35, 1381), 'Oops again.'),
    ('forest', 72, '20-forest', 0, None, (45, 1701), ''),
    ('later', 78, 'still:d55-kingdom', 0, None, COUNTS['d55-kingdom'], ''), ('later2', 79.5, 'still:d83-depth', 0, None, COUNTS['d83-depth'], ''),
    ('now', 81, '22-now', -112, 458, TODAY, ''),
    ('end', 96, 'end', 0, None, TODAY, ''),
]
# the one rewind: the clearly different looks, newest first, slow at both ends and quicker in the middle
BACK = ['d45-forest', 'd38-desk', 'x-daily', 'd08-art', 'd08-led', 'd05-v3', 'd04-turn', 'd02-draw', 'd02-fire', 'd01-themes']
BACK_FROM, BACK_TO, BACK_MELT = 5, 12, 20
def rewind():
    """(picture, version) for each step back; the last step is the first board itself."""
    n = len(BACK); at = lambda i: BACK_FROM + (BACK_TO - BACK_FROM) * (i / n + .2 * math.sin(2 * math.pi * i / n) / (2 * math.pi)); return [(beat(at(i)), v) for i, v in enumerate(BACK)]
PANEL_IN, PANEL_OUT = beat(4), beat(84)
TURN = (78, 150)  # in shot 'turn': when the old board starts and stops turning

def ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def soft(t): t = min(1, max(0, t)); return t * t * t * (t * (6 * t - 15) + 10)  # starts and stops even more gently
def along(points, f):
    """A value that runs through (picture, value) points."""
    if f <= points[0][0]: return points[0][1]
    for (a, x), (b, y) in zip(points, points[1:]):
        if f < b: return x + (y - x) * (f - a) / (b - a)
    return points[-1][1]

def frames():
    """One dict per picture: layers = [(clip, filmed picture, how much of it, kind of melt)], unit = what the counters show, slide (0 = in place)."""
    steps = [{'name': n, 'at': beat(b), 'clip': c, 'pic': p, 'last': last, 'melt': MELT, 'how': 'grow'} for n, b, c, p, last, _, _ in PLAN]
    back = [{'name': 'back', 'at': at, 'clip': 'still:' + v, 'pic': 0, 'last': None, 'melt': BACK_MELT, 'how': 'fade'} for at, v in rewind()]
    steps = sorted(steps + back, key=lambda s: s['at'])
    for s in steps:
        if s['name'] in ('egg', 'end', 'later', 'later2', 'now'): s['how'] = 'fade'
        if s['name'] == 'first': s['how'], s['melt'] = 'fade', 34
    def layer(s, f): p = max(0, s['pic'] + f - s['at']); return s['clip'], p if s['last'] is None else min(p, s['last']), f - s['at']
    # the counters: one unbroken run back, then only ever forward
    days = [[], []]
    for k in (0, 1):
        pts = [(beat(4.6), TODAY[k])] + [(at, COUNTS[v][k]) for at, v in rewind()][0:] + [(beat(12) - 6, 1 if k == 0 else 12)]
        for (n, b, *_, c, _), (_, b0, *_, c0, _) in zip(PLAN[2:], PLAN[1:]):
            if n in ('later', 'later2', 'now'): continue
            a = beat(b); pts += [(a - 20, c0[k]), (a + 24, c[k])] if n != 'end' else []
        pts += [(beat(78) - 20, 45 if k == 0 else 1701), (beat(82), TODAY[k])]
        days[k] = sorted(pts)
    out = []
    for f in range(FRAMES):
        i = max(j for j, s in enumerate(steps) if s['at'] - s['melt'] // 2 <= f or j == 0); s = steps[i]; o = {'layers': [(*layer(s, f), 1, '')], 'unit': None, 'slide': 0}
        t = (f - (s['at'] - s['melt'] // 2) + 1) / (s['melt'] + 1)
        if i and t < 1: o['layers'] = [(*layer(steps[i - 1], f), 1, ''), (*layer(s, f), round(t, 5), s['how'])]
        if PANEL_IN <= f < PANEL_OUT + 40:
            o['slide'] = round(1 - soft((f - PANEL_IN + 1) / 34) if f < PANEL_OUT else soft((f - PANEL_OUT + 1) / 40), 4)
            v, w = [along(days[k], f) for k in (0, 1)], [along(days[k], f - 1) for k in (0, 1)]; cap, a = '', 0
            for (n, b, *_, c), nxt in zip(PLAN, PLAN[1:]):
                if c and beat(b) - 8 <= f < beat(nxt[1]) - 4: cap, a = c, min(soft((f - beat(b) + 8) / 26), soft((beat(nxt[1]) - 4 - f) / 22))
            o['unit'] = {'day': round(v[0]), 'commit': round(v[1]), 'roll': abs(v[1] - w[1]) > 1.5, 'cap': cap if a > 0 else '', 'capA': round(a, 3) if a > 0 else 0}
        out.append(o)
    return out

if __name__ == '__main__':
    import sys
    seen, keys = {}, []
    for f, o in enumerate(frames()):
        end = f - beat(96) + MELT // 2; k = json.dumps({'end': min(end, 142)} if end >= 0 and 'end' in [l[0] for l in o['layers']] else o['unit'], sort_keys=True) if (o['unit'] or end >= 0) else ''
        if k and k not in seen: seen[k] = len(seen)
        keys.append(seen[k] if k else -1)
    json.dump({'states': [json.loads(k) for k in seen], 'keys': keys}, open(sys.argv[1], 'w')); print(FRAMES, 'pictures,', FRAMES / FPS, 's,', len(seen), 'different counter pictures')
