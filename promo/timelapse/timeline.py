"""The film's clock: 96 BPM, 60 pictures a second, 3,000 pictures. Says what is on screen in every single one."""
import json, os, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
FPS, FRAMES = 60, 3000
def beat(n): return int(37.5 * n + .5)
BOOK = json.load(open(f'{HERE}/shots.json'))
SHOT = {s['n']: s for s in BOOK['shots']}
def subject(sha): return subprocess.run(['git', '-C', HERE, 'log', '-1', '--format=%s', sha], capture_output=True, text=True, check=True).stdout.strip()

# shot number, first beat, clips as (folder, first filmed picture to use, beat it starts on)
ONLINE = {'tall': (82, 28), 'wide': (34, 86)}[os.environ.get('STAGE', 'tall')]  # each recording is its own real match, so each starts at its own moment
PLAN = [
    ('1', 0, [('01-hook', 0, 0)]), ('2', 2, []), ('3', 4, []), ('4', 7, [('still:d01-mycelium', 0, 7)]),
    ('5', 12, [('05-severgrow', 0, 12)]), ('6', 16, [('06-fire', 0, 16)]), ('7', 20, [('07-lines', 0, 20)]), ('8', 24, [('08-homes', 0, 24)]),
    ('9', 28, [('09-turn', 0, 28)]), ('10', 32, [('still:x-naked', 0, 32)]), ('11', 34, [('11-painted', 0, 34)]), ('12', 36, [('12-replay', 0, 36)]), ('13', 38, [('13-egg', 0, 38)]),
    ('14', 40, [('14-name', 0, 40)]), ('15', 44, [('15-bomb', 0, 44)]), ('16', 47, [('16-led', 0, 47)]), ('17', 50, [('17-online-a', ONLINE[0], 50), ('17-online-b', ONLINE[1], 52)]),
    ('18', 53, [('18-level-50', 0, 53), ('18-level-60', 0, 54), ('18-level-70', 0, 55)]), ('19', 56, [('19-planet', 0, 56)]), ('20', 58, [('20-forest', 0, 58)]),
    ('21', 60, []), ('22', 68, [('22-now', -10, 68)]), ('25', 76, []),
]
# the rapid stack: how many versions at each speed (eighths, sixteenths, thirty-seconds), then today holds for one whole beat
STACK = BOOK['stack']; COUNTS = BOOK['stackCounts']; SPEEDS = [(2, 18.75), (14, 9.375), (20, 4.6875), (1, 37.5)]
def stack():
    at, out = beat(60), []
    i = 0
    for n, step in SPEEDS:
        for _ in range(n): out.append((int(at + .5), STACK[i])); at += step; i += 1
    assert i == len(STACK) and abs(at - beat(68)) < .01, (i, len(STACK), at)
    return out
def ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def out3(t): t = min(1, max(0, t)); return 1 - (1 - t) ** 3

def frames():
    """One dict per picture: clip, pic, look, unit (what the counters and words show), slide (0 = in place)."""
    all_, day, commit = [None] * FRAMES, 92, BOOK['total']
    starts = [(n, beat(b), clips) for n, b, clips in PLAN] + [('end', FRAMES, [])]
    pile = stack()
    for i, (n, a, clips) in enumerate(starts[:-1]):
        z, s = starts[i + 1][1], SHOT[n]
        text = subject(s['sha']) if s.get('sha') else ''
        short = z - a <= 80
        for f in range(a, z):
            t, o = f - a, {'shot': n, 'clip': None, 'pic': 0, 'look': '', 'unit': None, 'slide': 0}
            for folder, first, b in clips:
                if f >= beat(b): o['clip'], o['pic'] = folder, max(0, first + f - beat(b))  # a start before 0 holds the first picture, so the hit lands on the beat
            if n == '2':
                o.update(clip='01-hook', pic=74, look='freeze', t=t, slide=round(1 - out3((t - 1) / 12), 4))
                p = ease((t - 16) / 50); d, c = round(92 + (1 - 92) * p), round(BOOK['total'] + (1 - BOOK['total']) * p)
                o['unit'] = {'day': d, 'commit': c, 'roll': 0 < p < 1}
            elif n == '21':
                k = max(j for j, (at, _) in enumerate(pile) if at <= f); at, name = pile[k]; end = pile[k + 1][0] if k + 1 < len(pile) else at + 14
                d1, c1 = COUNTS[name]; d0, c0 = COUNTS[pile[k - 1][1]] if k else (45, 1701)
                p = out3((f - at + 1) / (12 if not k else min(12, end - at)))
                o.update(clip='still:' + name if name != 'now' else '22-now', pic=0, look='', ver=name); o['unit'] = {'day': round(d0 + (d1 - d0) * p), 'commit': round(c0 + (c1 - c0) * p), 'roll': p < 1}
            elif n == '25': o['end'] = t
            elif s.get('sha'):
                p = out3((t + 1) / 11); typed = n == '3'
                shown = min(1, max(0, (t - 6) / 74)) if typed else min(1, (t + 2) / 13)
                o['unit'] = {'day': round(day + (s['day'] - day) * p), 'commit': round(commit + (s['commit'] - commit) * p), 'roll': p < 1, 'msg': text, 'lines': 1 if short else 2, 'shown': round(shown, 4),
                             'cursor': (shown < 1 or (typed and (t // 19) % 2 == 0)), 'cap': s.get('caption', ''), 'capA': round(out3((t - 2) / 9), 3) if s.get('caption') else 0}
            all_[f] = o
        if s.get('sha'): day, commit = s['day'], s['commit']
        if n == '2': day, commit = 1, 1
    return all_

if __name__ == '__main__':
    import sys
    seen, keys = {}, []
    for f in frames():
        u = {'end': min(f['end'], 60)} if 'end' in f else f['unit']
        k = json.dumps(u, sort_keys=True) if u else ''
        if k and k not in seen: seen[k] = len(seen)
        keys.append(seen[k] if k else -1)
    json.dump({'states': [json.loads(k) for k in seen], 'keys': keys}, open(sys.argv[1], 'w')); print(len(seen), 'different counter pictures')
