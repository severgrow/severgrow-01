"""Puts the film together, picture by picture.   comp.py <work> <tall|wide> <out.mp4 | out folder> [first,last,every | list of pictures]"""
import json, os, subprocess, sys
from functools import lru_cache
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ['STAGE'] = sys.argv[2]
from timeline import FRAMES, frames, ease
WORK, STAGE, OUT = sys.argv[1:4]
WIDE = STAGE == 'wide'; W, H, X, Y, HEX = (1920, 1080, 541, 540, 75) if WIDE else (1080, 1920, 540, 1004, 76)
CAP, STILL, OV = f'{WORK}/cap/{STAGE}-full', f'{WORK}/cap/{STAGE}-stills', f'{WORK}/ov/{STAGE}'
FILM, KEYS, INFO = frames(), json.load(open(f'{WORK}/states.json'))['keys'], json.load(open(f'{OV}/info.json'))
rng = np.random.default_rng(7); GRAIN = rng.uniform(-1.3, 1.3, (H, W, 1)).astype(np.float32)  # a breath of fixed grain: dark, smooth surfaces do not show rings
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

@lru_cache(maxsize=None)
def places(clip):
    p = json.load(open(f'{STILL}/{clip[6:]}.json' if clip.startswith('still:') else f'{CAP}/{clip}/place.json'))
    # Where the board rests, picture by picture. The game's own knock on a hit stays in; a page that moved its board to make room is undone.
    spots, rest, seg = p['places'], [], []
    if spots == [None]: k = p['k']; return k, [(X / k, Y / k) if WIDE else (215, (Y - 336) / k)], 1  # the page that lost its styling has no board
    def close():
        if seg:
            xs, ys = [round(q['x'], 1) for q in seg], [round(q['y'], 1) for q in seg]
            pair = max(set(zip(xs, ys)), key=list(zip(xs, ys)).count); rest.extend([pair] * len(seg)); seg.clear()
    for q in spots:
        if seg and abs(q['y'] - seg[-1]['y']) > 12: close()
        seg.append(q)
    close(); sizes = [round(q['hex'], 3) for q in spots if q]; size = max(set(sizes), key=sizes.count) * p['k'] / HEX if sizes else 1
    return p['k'], rest, (1 / size if .0015 < abs(size - 1) < .03 else 1)

def calm(a, r=150):
    """An edge without the cards and buttons that happen to touch it."""
    p = np.pad(a, ((r, r), (0, 0)), 'edge')[::3]; v = np.lib.stride_tricks.sliding_window_view(p, 2 * r // 3 + 1, 0); m = np.median(v, -1); return np.repeat(m, 3, 0)[:len(a)] if len(m) * 3 >= len(a) else np.pad(np.repeat(m, 3, 0), ((0, len(a) - 3 * len(m)), (0, 0)), 'edge')
def blur1(a, s=17):
    r = min(int(3 * s), len(a) - 1); k = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum(); a = np.pad(a, ((r, r), (0, 0)), 'edge')
    return np.stack([np.convolve(a[:, c], k, 'valid') for c in range(3)], 1)

CROP = {**({'17-online-a': (44, 0, 0, 0), '17-online-b': (44, 0, 0, 0)} if WIDE else {}),  # the strip with the two guests' made-up names: no names in the film
    '13-egg': (0, 16, 5, 16), '19-planet': (118, 50, 26, 50) if WIDE else (0, 22, 12, 22)}  # the panel frame round the planet: top, right, bottom, left, in page dots
@lru_cache(maxsize=6)
def picture(clip, pic):
    """The filmed page on the full screen, its board on the fixed spot, its own edge colours carried on past its edges."""
    path = f'{STILL}/{clip[6:]}.png' if clip.startswith('still:') else f'{CAP}/{clip}/{pic:04d}.png'
    im = Image.open(path).convert('RGB'); k, rest, fix = places(clip)
    if fix != 1: im = im.resize((round(im.width * fix), round(im.height * fix)), Image.LANCZOS); k *= fix
    im = np.asarray(im).astype(np.float32); x, y = rest[min(pic, len(rest) - 1)]; box = list(CROP.get(clip, (0, 0, 0, 0)))
    if WIDE and 10 < x - X / k < 34: box[3] = max(box[3], 36)  # half a menu button at the picture's edge looks like a mistake
    top, right, bottom, left = [round(v * k) for v in box]; im = im[top:im.shape[0] - bottom, left:im.shape[1] - right]; x, y = rest[min(pic, len(rest) - 1)]
    h, w = im.shape[:2]; ox, oy = round(X - x * k) + left, round(Y - y * k) + top; out = np.empty((H, W, 3), np.float32)
    plain = clip == '12-replay'
    if plain: # gold frames run off this page's edge: only its background goes on
        a, b = im[int(60 * k):int(60 * k) + 6, 8:16].mean((0, 1)), im[int(h * .6):int(h * .6) + 6, 8:16].mean((0, 1)); t = np.clip((yy[:, :1] - oy) / (h * .6), 0, 1)[..., None]; out[:] = a * (1 - t) + b * t
    else:
        # close to the page: its own edge, softened. Further out: the same colours, melted together.
        def carry(line, span, out_, n): line = calm(line); near, far = blur1(line, 15)[span], blur1(line, 150)[span]; t = np.clip(out_ / 90, 0, 1)[..., None]; return near[n] * (1 - t) + far[n] * t
        e, half = 4, int(np.clip(ox + w // 2, 0, W)); rows, cols = np.clip(np.arange(H) - oy, 0, h - 1), np.clip(np.arange(W) - ox, 0, w - 1); everyrow, everycol = (slice(None), None), (None, slice(None))
        out[:, :half] = carry(im[:, 1:1 + e].mean(1), rows, (ox - xx[:, :half]), everyrow); out[:, half:] = carry(im[:, -1 - e:-1].mean(1), rows, (xx[:, half:] - ox - w), everyrow)
        if oy > 0: n = oy + 22; out[:n] = carry(im[1:1 + e].mean(0), cols, (oy - yy[:n]), everycol)
        if oy + h < H: n = oy + h - 22; out[n:] = carry(im[-1 - e:-1].mean(0), cols, (yy[n:] - oy - h), everycol)
    egg = clip == '13-egg'
    if egg: out[:] = (9, 12, 12)  # the old planet page was one narrow panel: let it end in the dark
    sx0, sy0 = max(0, -ox), max(0, -oy); dx0, dy0 = max(0, ox), max(0, oy); cw, ch = min(w - sx0, W - dx0), min(h - sy0, H - dy0)
    part = im[sy0:sy0 + ch, sx0:sx0 + cw]; side = np.ones(cw, np.float32); f = int(cw * .05) if plain else 110 if egg else 22
    if dx0 > 0: side[:f] = np.linspace(0, 1, f)
    if dx0 + cw < W: side[-f:] = np.minimum(side[-f:], np.linspace(1, 0, f))
    down = np.ones(ch, np.float32)
    if dy0 > 0: down[:22] = np.linspace(0, 1, 22)
    if dy0 + ch < H: n = 170 if egg else 22; down[-n:] = np.linspace(1, 0, n)
    a = (side[None] * down[:, None])[..., None]; under = out[dy0:dy0 + ch, dx0:dx0 + cw]; out[dy0:dy0 + ch, dx0:dx0 + cw] = part * a + under * (1 - a)
    return out

def spun(img, deg):
    """Turn the whole picture about the board's centre."""
    pil = Image.fromarray(np.clip(img + .5, 0, 255).astype(np.uint8)); return np.asarray(pil.rotate(-deg, Image.BICUBIC, center=(X, Y))).astype(np.float32)
def outline(turn):
    """The board's own six-sided shape, so that nothing of the page around it turns along."""
    d = np.max([(xx - X) * np.cos(t) + (yy - Y) * np.sin(t) for t in np.radians(turn + 30 + 60 * np.arange(6))], 0); return np.clip((HEX * 5.67 - d) / (HEX * .13), 0, 1)[..., None]
GLASS = None
def glass():
    global GLASS
    if GLASS is None:
        r = np.hypot((xx - W / 2) / (W * .9), (yy - H * .45) / (H * .6)); t = np.clip(r, 0, 1)[..., None]; GLASS = np.array([21, 25, 25], np.float32) * (1 - t) + np.array([8, 9, 9], np.float32) * t
    return GLASS

@lru_cache(maxsize=24)
def overlay(key): return np.asarray(Image.open(f'{OV}/{key:04d}.png')).astype(np.float32)

def draw(f):
    o = FILM[f]
    if 'end' in o: return np.clip(overlay(KEYS[f])[..., :3] + GRAIN + .5, 0, 255).astype(np.uint8)
    img = glass() if not o['clip'] else picture(o['clip'], o['pic'])
    if o['shot'] == '9' and f - 1050 < 46:
        # the old build's board turns one sixth of a circle and becomes the next build, which is how the game really changed that day
        t = f - 1050; p = ease((t - 9) / 30); mix = ease((t - 17) / 14)
        if p < 1:
            before = picture('09-before', min(t, 45)); page = before * (1 - mix) + img * mix
            board = spun(before, 60 * p) * (1 - mix) + spun(img, 60 * p - 60) * mix; turn = json.load(open(f'{CAP}/09-before/place.json'))['places'][0]['turn']; still, m = outline(turn), outline(turn + 60 * p); r = np.hypot(xx - X, yy - Y) / HEX
            around = np.median(page[(still[..., 0] == 0) & (r < 6.5)], 0); page = page * (1 - still) + around * still; img = page * (1 - m) + board * m if t >= 9 else before
    if o['look'] == 'freeze':
        p = ease((o['t'] + 1) / 9); grey = (img @ np.array([.2126, .7152, .0722], np.float32))[..., None]; img = (grey + (img - grey) * (1 - .45 * p)) * (1 - .38 * p)
    out = np.clip(img + GRAIN, 0, 255)
    if KEYS[f] >= 0:
        u = overlay(KEYS[f]); y = INFO['y'] - round(o['slide'] * INFO['h']); x = INFO['x']; top = max(0, -y); u = u[top:]; h = min(u.shape[0], H)
        if h > 0: a = u[:h, :, 3:] / 255; y = max(0, y); s = out[y:y + h, x:x + u.shape[1]]; out[y:y + h, x:x + u.shape[1]] = u[:h, :s.shape[1], :3] * a[:, :s.shape[1]] + s * (1 - a[:, :s.shape[1]])
    return (out + .5).clip(0, 255).astype(np.uint8)

def job(f): return draw(f).tobytes()
if __name__ == '__main__':
    if not OUT.endswith('.mp4'):
        os.makedirs(OUT, exist_ok=True); a = sys.argv[4]
        if a.startswith('clean:'): clip, pic = a[6:].rsplit(':', 1); Image.fromarray(np.clip(picture(clip, int(pic)) + .5, 0, 255).astype(np.uint8)).save(f'{OUT}/clean.png'); sys.exit()
        which = [int(v) for v in a.split(',')]
        for f in which: Image.fromarray(draw(f)).save(f'{OUT}/{f:04d}.png')
        sys.exit()
    a, b = [int(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else (0, FRAMES)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '60', '-i', '-', '-an', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-x264-params', 'aq-mode=3:aq-strength=1.0:deblock=-1,-1', '-profile:v', 'high', '-g', '60', '-bf', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
    with Pool(int(os.environ.get('HANDS', 3))) as pool:
        for n, raw in enumerate(pool.imap(job, range(a, b), chunksize=6)):
            ff.stdin.write(raw)
            if n % 300 == 0: print(n, flush=True)
    ff.stdin.close(); sys.exit(ff.wait())
