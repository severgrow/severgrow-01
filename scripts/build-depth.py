"""Sculpt the 2.5D board's pieces out of the painted ones (owner, 2026-12-22: "some thickness to the
tiles ... the rock tiles done as well, and the home tiles should look more 3d (but static)").

Usage: python3 scripts/build-depth.py [--preview FILE]      (needs numpy, Pillow and scipy)

Sources: web/src/assets/forest-ash/sharp/*.webp (this repo's own cut of the painted sheets)
Outputs: web/src/assets/depth/wall-<set>.webp   the three faces of a tile that look at the player
         web/src/assets/depth/lip.webp          the edge every tile of every set wears
         web/src/assets/depth/rock-0N.webp      the rocks, each stone with its own bulk
         web/src/assets/depth/home-<set>.webp   the homes: what stands is cut free of its ground and
                                                stands on a tile of its own set; what sinks (the
                                                whirlpool, the black hole) sinks
         web/src/ui/depth/data.ts               where each picture lies, in board units

THE PAINT IS NOT REPAINTED. A height map is made for each picture and the picture is drawn again from
slightly above through it (a pixel h units tall moves h units up the screen and covers what is behind
it); the sides that open up take the paint of their own edge, darker toward the ground. One light, high
on the left, is laid over everything. Deterministic: same sources, same outputs.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "web/src/assets/forest-ash/sharp"
OUT = ROOT / "web/src/assets/depth"
DATA = ROOT / "web/src/ui/depth/data.ts"
S = 30.0          # the board's hex radius in board units (web/src/ui/geom.ts)
R = 144           # source pixels per hex radius (scripts/build-forest-ash.py SHARP_R)
U = R / S         # pixels per board unit
DEPTH = 5.5       # how far the ground lies under the tiles, in board units (web/src/ui/depth/geometry.ts)
SLAB = 9.0         # how thick the board itself is at its near edge
SQ3 = math.sqrt(3)
SETS = ["forest", "ash", "water", "toxic", "cap", "dune", "sakura", "void"]
HOME = dict(forest="tree", ash="volcano", water="whirlpool", toxic="reactor", cap="cap", dune="dune", sakura="sakura", void="void")


def geometry() -> dict[str, dict[str, float]]:
    """The placements of the painted sprites, read from the committed data file."""
    import re
    text = (ROOT / "web/src/ui/forestAshData.ts").read_text()
    out = {}
    for m in re.finditer(r"'([a-z]+-[a-z0-9]+)': \{ x: (-?[\d.]+), y: (-?[\d.]+), w: ([\d.]+), h: ([\d.]+)", text):
        out[m[1]] = dict(zip("xywh", map(float, m.groups()[1:])))
    return out


GEO = geometry()


def noise(shape, scale, seed, octaves=4):
    """Smooth value noise in 0..1, `scale` px per feature (a pair for stretched grain)."""
    rng = np.random.default_rng(seed)
    sy, sx = (scale if isinstance(scale, tuple) else (scale, scale))
    acc, amp, tot = np.zeros(shape), 1.0, 0.0
    for _ in range(octaves):
        gh, gw = max(2, int(shape[0] / sy) + 3), max(2, int(shape[1] / sx) + 3)
        g = rng.random((gh, gw))
        yy, xx = np.mgrid[0:shape[0], 0:shape[1]]
        acc += amp * nd.map_coordinates(g, [yy / sy, xx / sx], order=3, mode="reflect")
        tot += amp
        amp *= .5
        sy, sx = max(1.0, sy / 2), max(1.0, sx / 2)
    return np.clip(acc / tot, 0, 1)


class Canvas:
    """An RGBA float picture whose pixel (0, 0) lies at (x0, y0) board units from the hex centre."""

    def __init__(self, x0, y0, x1, y1):
        self.x0, self.y0 = x0, y0
        self.w, self.h = round((x1 - x0) * U), round((y1 - y0) * U)
        self.rgb = np.zeros((self.h, self.w, 3))
        self.a = np.zeros((self.h, self.w))

    def grid(self):
        yy, xx = np.mgrid[0:self.h, 0:self.w]
        return (xx + .5) / U + self.x0, (yy + .5) / U + self.y0

    def poly(self, pts, feather=0.0):
        big = Image.new("L", (self.w * 3, self.h * 3), 0)
        ImageDraw.Draw(big).polygon([((x - self.x0) * U * 3, (y - self.y0) * U * 3) for x, y in pts], fill=255)
        m = np.asarray(big.resize((self.w, self.h), Image.LANCZOS)).astype(float) / 255
        return nd.gaussian_filter(m, feather * U) if feather else m


def load(name, canvas):
    """One painted sprite, resampled onto a canvas (straight colour, alpha)."""
    g = GEO[name]
    im = Image.open(SRC / f"{name}.webp").convert("RGBA").resize((round(g["w"] * U), round(g["h"] * U)), Image.LANCZOS)
    a = np.asarray(im).astype(float) / 255
    rgb, al = np.zeros((canvas.h, canvas.w, 3)), np.zeros((canvas.h, canvas.w))
    x, y = round((g["x"] - canvas.x0) * U), round((g["y"] - canvas.y0) * U)
    ys, xs = slice(max(0, y), min(canvas.h, y + a.shape[0])), slice(max(0, x), min(canvas.w, x + a.shape[1]))
    part = a[ys.start - y:ys.stop - y, xs.start - x:xs.stop - x]
    rgb[ys, xs], al[ys, xs] = part[..., :3], part[..., 3]
    return rgb, al


HEX = [(-30, 0), (-15, -15 * SQ3), (15, -15 * SQ3), (30, 0), (15, 15 * SQ3), (-15, 15 * SQ3)]


def light(h, strength=.55):
    """One lamp, high on the left: the shade each pixel of a height map (board units) takes."""
    gy, gx = np.gradient(nd.gaussian_filter(h, 1.6), 1 / U)
    n = np.stack([-gx, -gy, np.full_like(h, 1.5)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    lamp = np.array([-.45, -.55, .70]); lamp /= np.linalg.norm(lamp)
    return 1 + strength * ((n @ lamp) - lamp[2] * 1.0)


def raise_up(rgb, a, h, side=.62, floor=0.0, z=3):
    """`_raise` at three times the size, brought down again: no combed lines on a slope."""
    H, W = a.shape
    up = lambda f, o: nd.zoom(f, z, order=o, mode="nearest", grid_mode=True)
    big = np.stack([up(rgb[..., i], 1) for i in range(3)], -1)
    o, oa = _raise(big, up(a, 1), up(h, 3), z, side, floor)
    down = lambda f: f.reshape(H, z, W, z, -1).mean((1, 3))
    a1 = down(oa[..., None])
    return np.clip(down(o * oa[..., None]) / np.maximum(a1, 1e-4), 0, 1), np.clip(a1[..., 0], 0, 1)


def _raise(rgb, a, h, z, side, floor):
    """Draw a picture again from slightly above through its height map (board units).

    Back to front, each source pixel lands h higher; the strip that opens between it and the ground
    in front is its own side, painted with its own colour and darker toward the bottom (`floor`)."""
    H, W = a.shape
    out, oa = np.zeros_like(rgb), np.zeros_like(a)
    hp = h * U * z
    for y in range(H):
        al = a[y]
        live = al > .02
        if not live.any():
            continue
        top = np.round(y - hp[y]).astype(int)
        # the side only shows where the next pixel toward the player stands lower
        nxt_h = hp[y + 1] if y + 1 < H else np.zeros(W)
        nxt_a = a[y + 1] if y + 1 < H else np.zeros(W)
        low = np.where(nxt_a > .5, np.round(y + 1 - nxt_h), np.round(y + 1 - floor * U * z)).astype(int)
        for k in range(0, int(max(1, (low - top)[live].max()))):
            yy = top + k
            on = live & (yy < np.maximum(low, top + 1)) & (yy >= 0) & (yy < H)
            if not on.any():
                continue
            xs = np.nonzero(on)[0]
            t = np.clip(k / np.maximum(1, hp[y][xs]), 0, 1)
            steep = np.clip((low - top)[xs] / z / 2.2 - 1, 0, 1)      # a slope is paint, only a drop is a side
            shade = 1.0 if k == 0 else (1 - steep * (1 - side * (1 - .62 * t)))[:, None]
            src = rgb[y, xs] * shade
            al1 = al[xs]
            o = oa[yy[xs], xs]
            out[yy[xs], xs] = out[yy[xs], xs] * (1 - al1[:, None]) + src * al1[:, None]
            oa[yy[xs], xs] = o + al1 * (1 - o)
    ok = oa > 1e-3
    out[ok] = out[ok] / oa[ok][:, None]
    return np.clip(out, 0, 1), np.clip(oa, 0, 1)


def over(base, base_a, top, top_a):
    a = top_a + base_a * (1 - top_a)
    c = top * top_a[..., None] + base * (base_a * (1 - top_a))[..., None]
    return np.where(a[..., None] > 1e-4, c / np.maximum(a, 1e-4)[..., None], 0), a


def shadow(shape_a, dx, dy, blur, strength):
    """A soft contact shadow of a cut-out, thrown down and to the right (the lamp is up on the left)."""
    s = nd.shift(shape_a, (dy * U, dx * U), order=1)
    return np.clip(nd.gaussian_filter(s, blur * U) * strength, 0, 1)


# ------------------------------------------------------------------ the walls

WALL = {
    # top colour, bottom colour, grain
    "forest": ("#7a5230", "#2b1a10"), "ash": ("#6d625f", "#211b1b"), "water": ("#2f86a8", "#07202f"), "toxic": ("#5a4a2c", "#17140c"),
    "cap": ("#2c5f58", "#0a1f1f"), "dune": ("#c98544", "#5a3214"), "sakura": ("#7d4356", "#2a1320"), "void": ("#4a2a8c", "#0a0418"),
    "board": ("#42413d", "#0c0c0d"),
}
rgb_of = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def wall(name, seed, DEPTH=DEPTH):
    c = Canvas(-34, -1.5, 40, 15 * SQ3 + DEPTH + 8)
    x, y = c.grid()
    # the lower edge of the hex at this x, and how far down its face a pixel lies (0 lip .. 1 foot)
    ax = np.abs(x)
    lip = np.where(ax <= 15, 15 * SQ3, np.maximum(0, (30 - ax) * SQ3))
    d = (y - lip) / DEPTH
    inside = (ax <= 30) & (d > -.18)
    foot = np.clip((1 - d) * DEPTH * U + .5, 0, 1)
    edge = np.clip((30 - ax) * U + .5, 0, 1)
    along = np.where(ax <= 15, x, np.sign(x) * (15 + (ax - 15) * 2)) + 200   # distance along the face
    # the texture lives on the unrolled face, so it bends round the corners with it
    tx, ty = along * U, np.clip(d, 0, 1) * DEPTH * U
    look = lambda f: nd.map_coordinates(f, [ty, tx % (f.shape[1] - 1)], order=1, mode="nearest")
    sh = (round(DEPTH * U) + 2, 420)
    hi, lo = rgb_of(WALL[name][0]), rgb_of(WALL[name][1])
    n1, n2 = look(noise(sh, (9, 26), seed)), look(noise(sh, 7, seed + 1))
    t = np.clip(d * .95 + (n1 - .5) * .55, 0, 1)[..., None]
    col = hi * (1 - t) + lo * t
    col = col * (1 + (n2 - .5) * .5)[..., None]
    spot = look(noise(sh, 11, seed + 2, 2))
    if name in ("forest", "sakura", "cap"):        # earth: small stones, a few roots
        stone = np.clip((spot - .66) * 14, 0, 1)
        col = col * (1 - stone[..., None] * .75) + rgb_of("#a08a74" if name == "forest" else "#8c6a78" if name == "sakura" else "#5f8f88") * (1.15 - .7 * d[..., None]) * stone[..., None] * .75
        root = np.exp(-((look(noise(sh, (30, 12), seed + 3, 2)) - .5) / .025) ** 2) * np.clip(1.1 - d, 0, 1)
        col = col + root[..., None] * (rgb_of("#5fe0c8") * .55 if name == "cap" else rgb_of("#b98a5c") * .20)
    if name == "board":                            # the ground the board is cut from: layered stone
        band = np.sin(d * 13 + (look(noise(sh, (40, 120), seed + 6, 2)) - .5) * 7)
        col = col * (1 + .13 * band[..., None])
    if name == "ash":                              # basalt: upright columns, a little heat in the joints
        joint = np.exp(-((look(noise(sh, (60, 13), seed + 4, 1)) - .5) / .035) ** 2)
        col = col * (1 - .55 * joint[..., None])
        ember = joint * np.clip((look(noise(sh, (20, 60), seed + 5, 2)) - .55) * 6, 0, 1) * np.clip(d * 1.6, 0, 1)
        col = col + ember[..., None] * rgb_of("#ff6a24") * .75
    if name == "dune":                             # sandstone: bands
        band = np.sin((d * 9 + (look(noise(sh, (40, 90), seed + 6, 2)) - .5) * 5))
        col = col * (1 + .16 * band[..., None])
    if name == "water":                            # a cut through the sea: light falls in from above
        ray = look(noise(sh, (70, 12), seed + 7, 2))
        col = col * (1 + (ray - .5) * .9 * np.clip(1.2 - d, 0, 1))[..., None]
        foam = np.clip((.22 + (spot - .5) * .35 - d) * 9, 0, 1)
        col = col * (1 - foam[..., None] * .7) + rgb_of("#d9f3fb") * foam[..., None] * .7
    if name == "toxic":                            # rusted plate with slime running over the lip
        # Real drops, round at the foot and drawn out of the lip by a soft neck. (They were a noise cut at a
        # level: green teeth with straight sides. 2026-12-22.)
        down, far = d * DEPTH, .34 + .22 * look(noise((sh[0], sh[1]), (400, 40), seed + 8, 1))
        for at, wide, long in ((-37.5, .62, 2.3), (-26.4, .85, 3.5), (-10.2, .78, 2.0), (-7.6, .55, 3.7), (5.8, .95, 2.9), (12.1, .5, 1.5), (24.6, .8, 3.3), (36.2, .6, 1.9)):
            u = (along - 200 - at) / wide
            far = np.maximum(far, np.where(np.abs(u) < 1, long - wide + wide * np.sqrt(np.clip(1 - u * u, 0, 1)), 0))
            far = far + .55 * np.exp(-np.abs(u) * 1.1) * (np.abs(u) >= 1)
        run = np.clip((far - down) * U * .8 + .5, 0, 1)
        body = np.clip((far - down) / .9, 0, 1)                     # its edge is thin and dark, its middle full
        slime = rgb_of("#5f8a12") * (1 - body[..., None]) + rgb_of("#a4d61c") * body[..., None]
        col = col * (1 - run[..., None]) + slime * (1 - .38 * np.clip(d, 0, 1))[..., None] * run[..., None]
    if name == "void":                             # nothing at all, with a few stars in it
        rng = np.random.default_rng(seed + 9)
        field = np.zeros(sh); field[rng.integers(3, sh[0] - 3, 60), rng.integers(0, sh[1], 60)] = rng.random(60)
        col = col + look(nd.gaussian_filter(field, .8) * 6)[..., None] * rgb_of("#cdb4ff")
        col = col + (np.exp(-np.clip(d, 0, 9) * 7) * .5)[..., None] * rgb_of("#a45cff")
    # one lamp, high on the left: the left face is lit, the front rests, the right falls away
    face = np.where(x < -15, 1.0, np.where(x <= 15, .80, .56))
    corner = 1 + .22 * np.exp(-((np.abs(x + 15)) / .8) ** 2) - .10 * np.exp(-((np.abs(x - 15)) / .8) ** 2)
    bright = face * corner * (1 - .42 * np.clip(d, 0, 1) ** 1.6)
    bright = bright * (1 - .45 * np.exp(-np.clip(d, 0, 9) / .10))        # the turf's own shadow under the lip
    col = np.clip(col * bright[..., None], 0, 1)
    # the lip catches the lamp: a hair of light where the top turns over
    glint = np.exp(-((d * DEPTH - .55) / .34) ** 2) * np.where(x <= 15, .30, .13) * (.6 + .8 * n1)
    col = np.clip(col + glint[..., None] * (hi * .55 + .45), 0, 1)
    a = inside * foot * edge
    if name == "board":
        return c, col, a
    # the tile's shadow on the ground below it: away from the lamp, never onto a neighbour's top
    body = c.poly([(-30, 0), (30, 0), (30, DEPTH), (15, 15 * SQ3 + DEPTH), (-15, 15 * SQ3 + DEPTH), (-30, DEPTH)])
    cast = np.maximum(shadow(body, 1.0, .6, .7, .50), shadow(body, 3.2, 1.8, 2.2, .42)) * (y > np.maximum(lip, 0) + .6)
    return (c, *over(np.zeros_like(col), cast, col, a))


# ------------------------------------------------------------------ the rocks

def rock(i):
    c = Canvas(-34, -40, 34, 40)
    rgb, a = load(f"rock-0{i}", c)
    solid = a > .5
    lum = rgb @ np.array([.3, .59, .11])
    # the painter left dark joints between the stones: they are what separates one stone from the next
    joint = lum < nd.gaussian_filter(np.where(solid, lum, .3), 16) * .66
    # (its own cracks are thin: they stay paint, never a dent)
    joint = nd.binary_opening(joint & solid, structure=np.ones((3, 3)), iterations=2)
    lab, n = nd.label(joint)
    big = nd.sum(joint, lab, np.arange(1, n + 1)) if n else np.array([])
    joint = np.isin(lab, 1 + np.nonzero(big > 260)[0]) | (joint & (nd.distance_transform_edt(solid) < 26))
    joint = nd.binary_dilation(joint, iterations=2) & solid
    body = nd.binary_opening(solid & ~joint, iterations=2)
    lab, n = nd.label(body)
    dist = nd.distance_transform_edt(body) / U
    size = nd.maximum(dist, lab, np.arange(1, n + 1)) if n else np.array([])
    peak = np.zeros_like(dist)
    for k, s in enumerate(size, 1):
        peak[lab == k] = s
    rim = nd.distance_transform_edt(solid) / U
    # a stone rises fast at its edge and flattens on top; big stones stand taller than the rubble.
    # The bulk is smooth: the painter's own facets carry the detail.
    fill = nd.distance_transform_edt(peak == 0, return_distances=False, return_indices=True)
    peak = peak[tuple(fill)]
    dome = np.sqrt(np.clip(1 - (1 - np.clip(dist / np.minimum(np.maximum(peak, .1), 4.5), 0, 1)) ** 2, 0, 1))
    h = 2.0 + dome * (1.0 + .40 * np.minimum(peak, 11))
    h = h * np.clip(rim / 2.2, .5, 1)
    h = nd.gaussian_filter(h, 3.2) * solid
    lit = rgb * (light(h, .5) * 1.16)[..., None]
    deep = np.clip(1 - .30 * np.exp(-dist / .7), 0, 1)[..., None]
    out, oa = raise_up(np.clip(lit * deep, 0, 1), a, h, side=.74)
    # the pile stands on the ground: darker toward its foot
    x, y = c.grid()
    out = out * (1 - .34 * np.clip((y - 8) / 22, 0, 1))[..., None]
    foot = shadow(np.where(a > .5, 1.0, 0), 1.6, 1.4, 1.5, .62)
    base, ba = over(np.zeros_like(out), foot, out, oa)
    return c, base, ba


# ------------------------------------------------------------------ the homes

def cut(c, pts, feather=.35):
    """A hand-drawn outline round what stands, in source pixels of the sharp picture."""
    return c.poly(pts, feather)


# What stands on each home's ground, traced on the sharp pictures (px from their own top-left corner).
STANDS = {
    "tree": [(0, -10), (330, -10), (330, 150), (312, 182), (290, 203), (262, 206), (236, 196), (214, 190), (190, 194), (176, 208), (172, 232), (184, 250), (204, 262),
             (172, 262), (150, 268), (118, 264), (84, 262), (104, 244), (120, 226), (130, 206), (122, 194), (100, 196), (70, 206), (36, 204), (10, 186), (0, 150)],
    "volcano": [(86, -10), (262, -10), (262, 60), (232, 84), (196, 98), (186, 118), (206, 146), (236, 172), (268, 192), (262, 214), (238, 232), (210, 244), (176, 240),
                (140, 246), (104, 242), (70, 236), (44, 222), (20, 206), (30, 192), (64, 172), (88, 146), (102, 120), (92, 92), (84, 60)],
    "sakura": [(-5, -10), (360, -10), (360, 170), (340, 196), (300, 206), (262, 200), (240, 206), (242, 236), (268, 254), (286, 268), (270, 284), (236, 282), (214, 300),
               (180, 326), (140, 322), (92, 306), (76, 290), (92, 268), (140, 258), (164, 236), (160, 206), (120, 190), (70, 196), (20, 200), (-5, 176)],
    "cap": [(-5, -10), (330, -10), (330, 140), (296, 152), (274, 168), (280, 210), (262, 232), (232, 238), (244, 262), (240, 290), (214, 306), (176, 306), (160, 292),
            (130, 290), (96, 282), (70, 270), (56, 250), (72, 236), (70, 222), (30, 220), (-5, 200), (-5, 130), (40, 110), (30, 90)],
    "dune": [(-5, -5), (338, -5), (338, 103), (286, 114), (243, 141), (207, 150), (198, 179), (184, 207), (170, 224), (169, 241), (188, 259), (193, 272), (172, 285), (138, 292), (103, 293), (78, 285), (71, 272), (83, 259), (81, 238), (79, 214), (85, 193), (86, 172), (78, 157), (45, 152), (7, 131)],
}
# No home reaches the number stone of the tile behind it (44 units up from its centre).
SCALE = dict(tree=1.04, volcano=1.10, sakura=.92, cap=.90, dune=.94)


SHADE = dict(dune=(.42, .13, .02), sakura=(.20, .03, .09), tree=(.03, .08, .0), cap=(.0, .07, .07))


def melt(inside, over_):
    """1 in the middle, thinning to nothing at the edge of `inside` over the last few board units."""
    t = np.clip(nd.distance_transform_edt(inside) / U / over_, 0, 1)
    return t * t * (3 - 2 * t)


def standing(name):
    """A home that stands: cut free of its painted ground, lit, and thrown a shadow of its own."""
    kind = HOME[name]
    c = Canvas(-46, -58, 46, 36)
    rgb, a = load(f"home-{kind}", c)
    g = GEO[f"home-{kind}"]
    pts = [(g["x"] + x * g["w"] / Image.open(SRC / f"home-{kind}.webp").size[0], g["y"] + y * g["h"] / Image.open(SRC / f"home-{kind}.webp").size[1]) for x, y in STANDS[kind]]
    m = np.clip(cut(c, pts, 1.1 if kind == "dune" else .55) * a, 0, 1)      # dust has no hard edge
    # bulk: the cut-out swells toward its middle, so the lamp rounds it
    solid = m > .5
    swell = np.sqrt(np.clip(nd.distance_transform_edt(solid) / U, 0, 14)) * 2.6
    shade = np.clip(light(nd.gaussian_filter(swell, 5), .25 if kind == "dune" else .62), .55, 1.08 if kind == "dune" else 1.35)
    x, y = c.grid()
    foot = np.clip((y - 8) / 16, 0, 1)
    lit = np.clip(rgb * shade[..., None] * (1 - .12 * foot)[..., None], 0, 1)
    if kind == "dune":   # the dust round its foot was painted with a green edge: sand has none
        lit[..., 1] = np.minimum(lit[..., 1], lit[..., 0] * (.80 - .10 * np.clip((y - 4) / 8, 0, 1)))
    k = SCALE[kind]
    if k != 1:   # grown about its own foot
        fy, fx = (18 - c.y0) * U, (0 - c.x0) * U
        z = lambda f, o=1: nd.affine_transform(f, [1 / k, 1 / k], offset=[fy - fy / k, fx - fx / k], order=o)
        lit, m = np.stack([z(lit[..., i], 3) for i in range(3)], -1), z(m)
    # the shadow lies on the tile: the outline pressed flat about the foot, away from the lamp
    fy = (17 - c.y0) * U
    flat = nd.affine_transform(m, [[1 / .26, 0], [.60 / .26, 1]], offset=[fy - fy / .26, -.60 * fy / .26], order=1)
    lie = np.clip(nd.gaussian_filter(flat, (1.9 if kind == "dune" else 1.1) * U) * (.44 if kind == "dune" else .58), 0, 1)
    pool = np.exp(-(((x - 1) / 17) ** 2 + ((y - 17) / 5.5) ** 2) * 1.6) * (.24 if kind == "dune" else .55)
    # it thins out before the tile ends (a shadow cut along a side draws the hexagon again), and it is the
    # ground's own colour in the dark: plain black over orange sand reads as green
    lie = np.clip(np.maximum(lie, pool), 0, .7) * melt(c.poly(HEX, 0) > .5, 6)
    dark = np.ones_like(lit) * np.array(SHADE.get(kind, (0, 0, 0)))
    rgb2, a2 = over(dark, lie, np.clip(lit, 0, 1), m)
    return c, rgb2, a2


def sinking(name):
    """A home that is a hole or a machine: its own hex, drawn through a height map."""
    kind = HOME[name]
    c = Canvas(-46, -58, 46, 40)
    rgb, a = load(f"home-{kind}", c)
    x, y = c.grid()
    lum = rgb @ np.array([.3, .59, .11])
    if kind == "whirlpool":
        r = np.hypot((x + .3) / 1.0, (y - 1.2) / .92)
        h = -9.5 * np.exp(-(r / 11.5) ** 2) - 2.2 * np.exp(-(r / 22) ** 2) + np.clip(nd.gaussian_filter(lum, 7) - .40, 0, 1) * 4.0
        h = h * np.clip((25 - np.hypot(x, y)) / 5, 0, 1)
        k = .75
    elif kind == "void":
        r = np.hypot((x - 4.2) * .92 + (y + 9) * .18, (y + 9) * 1.25)
        h = -8 * np.exp(-(r / 12.5) ** 4) + 3.2 * np.exp(-((r - 19) / 6) ** 2) + np.clip(nd.gaussian_filter(lum, 9) - .3, 0, 1) * 3
        h = h * np.clip((nd.distance_transform_edt(a > .5) / U) / 5, 0, 1)
        k = .55
    else:   # the reactor: a drum with a thick lid, and the pipe standing beside it
        r = np.hypot(x - .2, y + 7.8)
        lid = np.clip((21.4 - r) / .9, 0, 1)
        well = np.clip((15.6 - r) / 1.2, 0, 1)
        bolt = np.clip(nd.gaussian_filter(lum, 1.2) - .42, 0, 1) * 3 * lid
        pipe = c.poly([(4, -40), (28, -40), (28, -18), (20, -17), (16, -26), (6, -31)], .5)
        h = np.maximum(lid * 7.5 - well * 1.8 + bolt, pipe * 9)
        k = .5
    h = nd.gaussian_filter(h, 1.1 if kind == 'reactor' else 3.0)
    lit = np.clip(rgb * light(h, k)[..., None], 0, 1)
    if h.min() < -2:
        lit = lit * (1 + .055 * np.clip(h, -9, 0))[..., None]     # light does not reach the bottom
    out, oa = raise_up(lit, a, h, side=.72)
    # the Void's arm fades out before the number stone of the tile behind (7 units round its centre)
    oa = oa * np.clip((np.hypot(x, y + 3 ** .5 * 30) - 7.8) / 2, 0, 1)
    # its water, its clouds, its mud run on into the land around it: the picture lies on a tile of its own
    # land and melts into it. The machine itself stays hard.
    hard = 0
    if kind == "reactor":   # everything between its top, as raised, and its foot
        whole = np.maximum(lid, pipe)
        hard = np.max([nd.shift(whole, (d * U, 0), order=1) for d in range(-8, 9, 1)] , 0)
        hard = np.maximum(hard, np.max([nd.shift(lid, (d * U, 0), order=1) for d in range(9, 13)], 0))
    oa = oa * np.maximum(melt(oa > .5, dict(whirlpool=7, void=4.5, reactor=6)[kind]), hard)
    return c, out, oa


def lip():
    """ONE FOOT FOR EVERY TILE OF EVERY SET (owner, 2026-12-23: "the feeling of separate tiles without fake
    blur"). Each tile keeps its own painting, whole and untouched, and lies a hair over the one behind it:
    a short shade along the three sides that look at the player, where the next tile's edge rests, and a
    breath of light along the three that face the lamp. It knows nothing of the painting under it, so a new
    set needs nothing made for it."""
    c = Canvas(-S, -S, S, S)
    x, y = c.grid()
    n = [(math.cos(math.radians(d)), math.sin(math.radians(d))) for d in range(30, 390, 60)]
    d = [S * SQ3 / 2 - (x * a + y * b) for a, b in n]
    near, far = np.minimum.reduce(d[:3]), np.minimum.reduce(d[3:])
    shade = .40 * np.exp(-np.clip(near, 0, None) / .9) + .20 * np.exp(-np.clip(near, 0, None) / 3.2)
    shine = .15 * np.exp(-np.clip(far, 0, None) / .8)
    a = 1 - (1 - shade) * (1 - shine)
    rgb = np.array([1, .95, .84]) * (shine / np.maximum(a, 1e-6))[..., None]
    inside = c.poly([(S * math.cos(math.radians(k * 60)), S * math.sin(math.radians(k * 60))) for k in range(6)])
    a = np.where(a < .014, 0, a) * inside
    look = lambda deg, deep: a[round((S * SQ3 / 2 - deep) * math.sin(math.radians(deg)) * U + S * U), round((S * SQ3 / 2 - deep) * math.cos(math.radians(deg)) * U + S * U)]
    foot, foot_in, top, middle = look(90, .6), look(90, 5), look(270, .6), a[round(S * U), round(S * U)]
    # a soft shade, never a line; a breath of light; nothing near the number
    assert .25 < foot < .5 and foot_in < .1 and top < .18 and middle == 0, (foot, foot_in, top, middle)
    return c, rgb, a


# ------------------------------------------------------------------ writing

def save(name, c, rgb, a, quality=86):
    """Trim, write, and give back the placement in board units."""
    ys, xs = np.nonzero(a > .012)
    y0, y1, x0, x1 = max(0, ys.min() - 1), min(c.h, ys.max() + 2), max(0, xs.min() - 1), min(c.w, xs.max() + 2)
    arr = np.dstack([rgb, a])[y0:y1, x0:x1]
    im = Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    im.save(OUT / f"{name}.webp", "WEBP", quality=quality, method=6, alpha_quality=90)
    return dict(x=round(c.x0 + x0 / U, 3), y=round(c.y0 + y0 / U, 3), w=round((x1 - x0) / U, 3), h=round((y1 - y0) / U, 3)), im


def outline(name, g, im):
    """What of a home rises out of its own hex, as an SVG path about the hex centre: the highlights of
    the cells behind it are cut along it (ui/defaultArtBoard.ts, the spill mask)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("forest_ash", ROOT / "scripts/build-forest-ash.py")
    fa = importlib.util.module_from_spec(spec); sys.modules["forest_ash"] = fa; spec.loader.exec_module(fa)
    a = np.asarray(im)[..., 3]
    pad = 24
    a = np.pad(a, pad)
    cx, cy = pad - g["x"] * U, pad - g["y"] * U
    own = fa.hex_mask(a.shape, cx, cy, R)
    need = (a > 110) & ~own
    need[int(cy):] = False
    out = nd.binary_dilation(need, iterations=5) & ~own
    lab, n = nd.label(out)
    d = ""
    for loop in fa.trace(out):
        pts = fa.simplify(fa.smooth(loop, 5), 1.6)
        if fa.area(loop) > 500 and len(pts) >= 3:
            d += fa.spline_path(pts, cx, cy, 1 / U)
    return d


def main():
    place, pics = {}, {}
    for i, s in enumerate(SETS):
        place[f"wall-{s}"], pics[f"wall-{s}"] = save(f"wall-{s}", *wall(s, 100 + i * 20))
        place[f"home-{s}"], pics[f"home-{s}"] = save(f"home-{s}", *(standing if HOME[s] in STANDS else sinking)(s))
    place["block"], pics["block"] = save("block", *wall("board", 400, SLAB))
    place["lip"], pics["lip"] = save("lip", *lip())
    spills = {s: outline(f"home-{s}", place[f"home-{s}"], pics[f"home-{s}"]) for s in SETS if HOME[s] != "whirlpool"}
    for i in range(1, 6):
        place[f"rock-0{i}"], pics[f"rock-0{i}"] = save(f"rock-0{i}", *rock(i))
    DATA.parent.mkdir(parents=True, exist_ok=True)
    rows = "\n".join(f"  '{k}': {{ x: {v['x']}, y: {v['y']}, w: {v['w']}, h: {v['h']} }}," for k, v in place.items())
    spill_rows = "\n".join(f"  {s}: '{d}'," for s, d in spills.items())
    stands = ", ".join(f"'{s}'" for s in SETS if HOME[s] in STANDS)
    DATA.write_text(f"""// GENERATED by scripts/build-depth.py. Do not edit by hand.
// Where each sculpted picture of the 2.5D board lies, in board units from its hex's centre.

/** How far the ground lies under the tiles. */
export const DEPTH = {DEPTH:g};

export type DepthPlace = {{ x: number; y: number; w: number; h: number }};
export const DEPTH_PLACES = {{
{rows}
}} as const satisfies Record<string, DepthPlace>;
export type DepthName = keyof typeof DEPTH_PLACES;

/** How thick the board itself is at its near edge. */
export const SLAB = {SLAB:g};

/** What of each home rises out of its own hex, about the hex's centre. */
export const HOME_SPILLS: Readonly<Record<string, string>> = {{
{spill_rows}
}};

/** The homes that stand up from their tile; the others lie in it. */
export const STANDING_HOMES: readonly string[] = [{stands}];
""")
    print(sum(f.stat().st_size for f in OUT.glob("*.webp")) // 1024, "KB in", len(pics), "pictures")
    if "--preview" in sys.argv:
        preview(Path(sys.argv[sys.argv.index("--preview") + 1]), place, pics)


def preview(path, place, pics):
    """Every set as a small island: a tile, its wall, its home and a rock."""
    cw, ch = int(150 * U), int(118 * U)
    sheet = Image.new("RGB", (cw * 4, ch * 2), (22, 26, 29))
    for i, s in enumerate(SETS):
        ox, oy = i % 4 * cw + cw // 2, i // 4 * ch + int(62 * U)
        def put(name, dx, dy, art=None, k=1.0):
            g = place[name] if art is None else GEO[name]
            im = pics[name] if art is None else art
            im = im.resize((max(1, round(g["w"] * k * U)), max(1, round(g["h"] * k * U))), Image.LANCZOS)
            sheet.paste(im, (round(ox + (dx + g["x"] * k) * U), round(oy + (dy + g["y"] * k) * U)), im)
        def tile(n, dx, dy):
            put(f"wall-{s}", dx, dy)
            put(f"{s}-0{n}", dx, dy, Image.open(SRC / f"{s}-0{n}.webp").convert("RGBA"))
        tile(2, -45, -15 * SQ3); tile(3, 0, 0) if HOME[s] in STANDS else put(f"wall-{s}", 0, 0)
        put(f"home-{s}", 0, 0)
        tile(5, -45, 15 * SQ3); put(f"rock-0{i % 5 + 1}", 45, 15 * SQ3 + DEPTH, k=.9)
    sheet.save(path)


if __name__ == "__main__":
    main()
