"""Checks a finished video against the plan.   STAGE=tall check.py <video.mp4> <w> <h>"""
import json, subprocess, sys
import numpy as np
from timeline import FRAMES, PLAN, beat, frames
V, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', V], capture_output=True, text=True, check=True).stdout)
s = p['streams'][0]; ok = lambda name, good, got: print(('ok   ' if good else 'FAIL ') + name, got)
ok('only one track, video', len(p['streams']) == 1 and s['codec_type'] == 'video', [x['codec_type'] for x in p['streams']])
ok('size', (s['width'], s['height']) == (W, H), (s['width'], s['height'])); ok('60 fps', s['r_frame_rate'] == s['avg_frame_rate'] == '60/1', s['avg_frame_rate'])
ok(f'{FRAMES} pictures', s['nb_read_packets'] == str(FRAMES), s['nb_read_packets']); ok(f'exactly {FRAMES / 60} s', float(p['format']['duration']) == float(s['duration']) == FRAMES / 60, (p['format']['duration'], s['duration'])); ok('plays everywhere', (s['codec_name'], s['pix_fmt']) == ('h264', 'yuv420p'), (s['codec_name'], s['pix_fmt'], s['profile'], s['level']))
w, h = W // 8, H // 8; raw = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', V, '-vf', f'scale={w}:{h}:flags=area,format=gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE); last, d, lum = None, [], []
while len(b := raw.stdout.read(w * h)) == w * h:
    a = np.frombuffer(b, np.uint8).astype(np.int16).reshape(h, w); d.append(0 if last is None else float(np.abs(a - last).mean())); lum.append(float(a.mean())); last = a
d = np.array(d); ok('every picture decodes', len(d) == FRAMES, len(d))
# smooth: no picture may jump away from its neighbours (a hard cut) anywhere in the film
jump = np.array([d[i] - max(np.median(d[max(0, i - 5):i]), np.median(d[i + 1:i + 6])) if 5 < i < len(d) - 6 else 0 for i in range(len(d))]); F = frames()
ok('no hard cut anywhere', jump.max() < 6, 'biggest jumps: ' + ', '.join(f'{i / 60:.2f}s {jump[i]:.1f} ({F[i]["layers"][-1][0]})' for i in np.argsort(-jump)[:6]))
quiet = [(n, beat(b)) for n, b, *_ in PLAN[1:] if d[beat(b) - 20:beat(b) + 20].sum() < 3]; ok('every version really changes the picture', not quiet, quiet)
print('fastest melt moment:', round(float(d.max()), 1), 'levels per picture at', round(int(d.argmax()) / 60, 2), 's;  black pictures:', [i for i, v in enumerate(lum) if v < 3][:5])
