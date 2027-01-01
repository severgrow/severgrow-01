"""Checks a finished video against the plan.   check.py <video.mp4> <w> <h>"""
import json, subprocess, sys
import numpy as np
from timeline import PLAN, beat, stack
V, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', V], capture_output=True, text=True, check=True).stdout)
s = p['streams'][0]; ok = lambda name, good, got: print(('ok   ' if good else 'FAIL ') + name, got)
ok('only one track, video', len(p['streams']) == 1 and s['codec_type'] == 'video', [x['codec_type'] for x in p['streams']])
ok('size', (s['width'], s['height']) == (W, H), (s['width'], s['height'])); ok('60 fps', s['r_frame_rate'] == s['avg_frame_rate'] == '60/1', s['avg_frame_rate'])
ok('3000 pictures', s['nb_read_packets'] == '3000', s['nb_read_packets']); ok('exactly 50.0 s', float(p['format']['duration']) == float(s['duration']) == 50.0, (p['format']['duration'], s['duration'])); ok('plays everywhere', (s['codec_name'], s['pix_fmt']) == ('h264', 'yuv420p'), (s['codec_name'], s['pix_fmt'], s['profile'], s['level']))
w, h = W // 8, H // 8; raw = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', V, '-vf', f'scale={w}:{h}:flags=area,format=gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE); last, d, lum = None, [], []
while len(b := raw.stdout.read(w * h)) == w * h:
    a = np.frombuffer(b, np.uint8).astype(np.int16).reshape(h, w); d.append(0 if last is None else float(np.abs(a - last).mean())); lum.append(float(a.mean())); last = a
d = np.array(d); ok('every picture decodes', len(d) == 3000, len(d))
cuts = [beat(b) for _, b, _ in PLAN if b] + [beat(52), beat(54), beat(55)] + [f for f, _ in stack()][1:]
weak = [(f, round(d[f], 1)) for f in sorted(set(cuts)) if d[f] < 3 * np.median(d[max(0, f - 6):f].tolist() + d[f + 1:f + 5].tolist()) or d[f] < .4]
calm = {beat(2)} | {f for f, _ in stack()[1:]}  # the freeze is a stop, not a cut, and some neighbours in the rapid stack really do look almost alike
ok('a picture change on every cut between shots', not [x for x in weak if x[0] not in calm], f'{len(set(cuts) - calm)} cuts'); print('     quiet steps inside the rapid stack:', [x for x in weak if x[0] in calm and x[0] != beat(2)])
print('black or blank pictures:', [i for i, v in enumerate(lum) if v < 3][:20]); print('longest stretch with no change at all:', max((len(r) for r in ''.join('0' if x < .0005 else '1' for x in d).split('1')), default=0), 'pictures')
