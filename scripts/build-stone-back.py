"""The back of a number stone, for Face Down (web/src/ui/seedstone.ts): the opponent's 8 with its numeral smoothed away
and a small seed cut into the bare rock. Every face-down stone is this one picture, so its shape gives nothing away.
    python3 scripts/build-stone-back.py      writes web/src/assets/futasaku-stone-back.webp
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

atlas = Image.open('web/src/assets/futasaku-stone-atlas.webp').convert('RGBA')
K = 640 / 1024
x0, y0, x1, y1 = (v * K for v in (397, 1281, 642, 1515))
size = max(x1 - x0, y1 - y0) + 12 * K
left, top = (x0 + x1 - size) / 2, (y0 + y1 - size) / 2
stone = atlas.crop((round(left), round(top), round(left + size), round(top + size))).resize((160, 160), Image.LANCZOS)
px = np.asarray(stone).astype(float)
rgb, alpha = px[..., :3], px[..., 3]
lum = rgb.mean(-1)
yy, xx = np.mgrid[0:160, 0:160]
near = np.hypot(xx - 80, yy - 78) < 58
warm = (rgb[..., 0] - rgb[..., 2] > 6) & (lum > 70) & near
warm = nd.binary_opening(warm, iterations=1)
numeral = nd.binary_dilation(nd.binary_fill_holes(nd.binary_closing(warm, iterations=4)), iterations=13)
part, _ = nd.label(alpha > 40)
alpha = np.where(part == part[80, 80], alpha, 0)          # nothing of the stones above and below
ring = nd.binary_dilation(numeral, iterations=7) & ~numeral & (np.hypot(xx - 80, yy - 80) < 66)
# the face under the numeral: a smooth surface through the bare rock round it
fill = rgb.copy()
fill[numeral] = np.median(rgb[ring], axis=0)
soft_rgb = nd.gaussian_filter(rgb, sigma=(5, 5, 0))
fill[ring] = soft_rgb[ring]
for _ in range(4000):
    fill[numeral] = nd.uniform_filter(fill, size=(3, 3, 1))[numeral]
fill[ring] = rgb[ring]
# the rock's own unevenness: broad planes, then grain, then a few specks
rng = np.random.default_rng(8)
def waves(sigma):
    n = nd.gaussian_filter(rng.standard_normal((160, 160)), sigma)
    return n / n.std()
fill[numeral] += (waves(9) * 3.2 + waves(3) * 2.2 + waves(0.8) * 2.4)[..., None][numeral] * np.array([0.95, 1, 1.08])
soft = nd.gaussian_filter(numeral.astype(float), 2.2)[..., None]
out = rgb * (1 - soft) + fill * soft + 7 * soft
# a seed, cut into the rock: dark inside, lit along its lower edge
S = 8
mark = Image.new('L', (160 * S, 160 * S), 0)
d = ImageDraw.Draw(mark)
pts = []
for t in np.linspace(0, 1, 60):
    w = 15 * np.sin(np.pi * t) ** 0.85 * (1 - 0.18 * t)
    pts.append((80 + w, 57 + 46 * t))
pts += [(160 - x, y) for x, y in reversed(pts)]
d.polygon([(x * S, y * S) for x, y in pts], fill=255)
mark = mark.rotate(24, center=(80 * S, 80 * S), resample=Image.BICUBIC).resize((160, 160), Image.LANCZOS)
m = np.asarray(mark).astype(float) / 255
inner = nd.gaussian_filter(m, 1.0)
shade = np.clip(inner - np.roll(inner, (3, 2), (0, 1)), 0, 1)
light = np.clip(np.roll(inner, (2, 1), (0, 1)) - inner, 0, 1)
out = out * (1 - 0.5 * inner[..., None]) * (1 - 0.55 * shade[..., None])
out += light[..., None] * np.array([150, 146, 140]) * 1.15
res = np.dstack([np.clip(out, 0, 255), alpha]).astype('uint8')
Image.fromarray(res).save('web/src/assets/futasaku-stone-back.webp', quality=86, method=6)
