"""Cut the Forest & Ash skin out of its original green-screen sheets.

Usage: python3 scripts/build-forest-ash.py [--preview DIR]
       python3 scripts/build-forest-ash.py --only dune  (one set's pictures, both sizes)
       python3 scripts/build-forest-ash.py --sharp      (only the sharp set, see SHARP_R)

Sources (kept, never edited): art/forest-ash/source/*.jpg
Outputs (committed, shipped):  web/src/assets/forest-ash/*.webp
                               web/src/ui/forestAshData.ts (placements + traced spill outlines)

What it does, per sheet:
  1. Keys out the bright green: a pixel's "greenness" (G - max(R, B)) against the measured screen
     colour gives its alpha; a thin band around the screen is unmixed (colour = (pixel - (1-a)*key)/a)
     so edges keep their own colour, then any remaining green spill is clamped. Grass keeps its
     yellow-green because only the band next to the screen is touched, and the clamp there allows
     the local foliage's own greenness.
  2. Splits the sheet into its sprites (empty rows/columns between them).
  3. Fits the sprite's hex: flat-top, sides = R. Regular tiles use their left/right points and flat
     bottom edge; the two homes use their bottom edge and the sheet's common R.
  4. Writes each sprite at one scale (OUT_R px per hex radius) with all its overhang kept: grass tips,
     the tree, the volcano's smoke.
  5. Traces the part of the sprite OUTSIDE its own hex (the spill) as polygons, in board units around
     the hex centre (the board's hex radius is S = 30). The board uses them to cut highlights around
     the art and to draw the traced rim. Computed here once, so nothing is traced at runtime.

Deterministic: same sources, same outputs.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "art" / "forest-ash" / "source"
OUT = ROOT / "web" / "src" / "assets" / "forest-ash"
DATA = ROOT / "web" / "src" / "ui" / "forestAshData.ts"

S = 30.0  # the board's hex radius in board units (web/src/ui/geom.ts)
GOLD_R = 300  # gold frames: a 600 px hex in their atlas
TRACE_ALPHA_DARK = 90  # the dark sets' soft glows count as spill only where they are this opaque
OUT_R = 96  # exported pixels per hex radius: a hex is 192 px wide (phones show ~50 CSS px x DPR 3)
# THE SHARP SET (desktop pass D5, 2026-12-16): Retina laptops and 4K monitors draw a hex at 215-300
# device px, past the 192 px of the shipped set. `--sharp` cuts every sprite again from its sheet at
# 1.5x (or at the sheet's own size where that is smaller: never upscaled by a program) into
# assets/forest-ash/sharp/. Each sharp picture covers EXACTLY the source box of its shipped twin, so
# the placements and traced spills in forestAshData.ts hold for both; only big, dense screens load it
# (ui/sharp-art.ts). The shipped set, the data file and the grounds are not touched by this mode.
SHARP_R = 144
SHARP_OUT = OUT / "sharp"
SHARP_GROUND_MAX = 1.5  # the sharp grounds: up to 1.5x BG_W, never past the painting's own pixels
SQ3 = math.sqrt(3)


# ---------------------------------------------------------------- keying

def dilate(mask: np.ndarray, n: int) -> np.ndarray:
    out = mask.copy()
    for _ in range(n):
        m = out.copy()
        m[1:, :] |= out[:-1, :]
        m[:-1, :] |= out[1:, :]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def spread(values: np.ndarray, known: np.ndarray, n: int) -> np.ndarray:
    """Fill unknown pixels with the mean of known neighbours, n rings outward."""
    v = np.where(known, values, 0.0)
    k = known.astype(np.float64)
    for _ in range(n):
        acc = np.zeros_like(v)
        cnt = np.zeros_like(k)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            acc += np.roll(np.roll(v * k, dy, 0), dx, 1)
            cnt += np.roll(np.roll(k, dy, 0), dx, 1)
        fill = (k == 0) & (cnt > 0)
        v = np.where(fill, acc / np.maximum(cnt, 1), v)
        k = np.where(fill, 1.0, k)
    return v


# ---------------------------------------------------------------- splitting

def runs(on: np.ndarray, min_len: int = 8) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    start = None
    for i, v in enumerate(list(on) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def split(alpha: np.ndarray, rows: int, cols: int) -> list[tuple[int, int, int, int]]:
    """Sprite boxes (x0, y0, x1, y1), row-major."""
    row_on = (alpha > 0.1).sum(axis=1) > 2
    bands = runs(row_on, 30)
    assert len(bands) == rows, f"expected {rows} rows, found {bands}"
    boxes = []
    for y0, y1 in bands:
        prof = (alpha[y0:y1] > 0.5).sum(axis=0)
        segs = runs(prof > 0, 30)
        while len(segs) < cols:
            # Touching neighbours: cut the widest run at its thinnest column.
            i = max(range(len(segs)), key=lambda j: segs[j][1] - segs[j][0])
            a, b = segs[i]
            w = b - a
            lo, hi = a + w // 4, b - w // 4
            cut = lo + int(np.argmin(prof[lo:hi]))
            segs[i:i + 1] = [(a, cut), (cut, b)]
        assert len(segs) == cols, f"expected {cols} columns, found {segs}"
        for x0, x1 in segs:
            boxes.append((x0, y0, x1, y1))
    return boxes


# ---------------------------------------------------------------- hex fit

def solid(alpha: np.ndarray) -> np.ndarray:
    return alpha > 0.5


def fit_regular(alpha: np.ndarray) -> tuple[float, float, float]:
    """(cx, cy, R) of a flat-top hex sprite whose left/right points and bottom edge are clean."""
    m = solid(alpha)
    ys = np.where(m.any(axis=1))[0]
    widths = m.sum(axis=1)
    # The bottom edge: the lowest row that is still a broad run (rounded corners taper it).
    full = np.where(widths > 0.3 * widths.max())[0]
    bottom = float(full.max()) + 1.0
    # The left/right points: the widest rows of the lower half (grass tips only rise above the top).
    lower = ys[ys > (ys.min() + ys.max()) / 2]
    left = min(int(np.where(m[y])[0].min()) for y in lower)
    right = max(int(np.where(m[y])[0].max()) for y in lower) + 1
    R = (right - left) / 2.0
    cx = (left + right) / 2.0
    cy = bottom - SQ3 / 2.0 * R
    return cx, cy, R


def fit_iou(alpha: np.ndarray, R: float | None = None, lower: bool = False) -> tuple[float, float, float]:
    """(cx, cy, R) of the flat-top hex that best overlaps the painted area (intersection over
    union), searched coarse to fine. Sprays, drips and leaves are small next to a whole hex, so
    they barely move it, unlike edge-based fits. `R` fixed: only the centre is searched. `lower`:
    only the lower part counts (homes, whose top is a tree, a plume or a reactor)."""
    m = alpha > 0.5
    ys, xs = np.nonzero(m)
    gx, gy = (xs.min() + xs.max()) / 2.0, (ys.min() + ys.max()) / 2.0
    r0 = R if R else (xs.max() - xs.min()) / 2.0
    if R:
        gy = ys.max() - SQ3 / 2 * R
    region = np.ones_like(m)
    if lower:
        region[: int(ys.max() - 0.75 * SQ3 * r0)] = False

    def score(cx, cy, r):
        h = hex_mask(m.shape, cx, cy, r) & region
        mm = m & region
        return (h & mm).sum() / max(1, (h | mm).sum())

    best = (score(gx, gy, r0), gx, gy, r0)
    for step in (8.0, 4.0, 2.0, 1.0, 0.5):
        improved = True
        while improved:
            improved = False
            _, cx, cy, r = best
            for dx, dy, dr in ((step, 0, 0), (-step, 0, 0), (0, step, 0), (0, -step, 0), (0, 0, step), (0, 0, -step)):
                if R and dr:
                    continue
                cand = (score(cx + dx, cy + dy, r + dr), cx + dx, cy + dy, r + dr)
                if cand[0] > best[0] + 1e-6:
                    best, improved = cand, True
    return best[1], best[2], best[3]


def fit_by_bottom(alpha: np.ndarray, R: float) -> tuple[float, float, float]:
    """(cx, cy, R) from the bottom edge only (the homes: tree and smoke hide the sides)."""
    m = solid(alpha)
    widths = m.sum(axis=1)
    rows = np.where(widths > 0.25 * R)[0]
    bottom = float(rows.max()) + 1.0
    # Average the bottom edge's centre over a few rows just above it (antialiasing, rounding).
    centres = []
    for y in range(int(bottom) - 12, int(bottom) - 2):
        xs = np.where(m[y])[0]
        if len(xs):
            centres.append((xs.min() + xs.max() + 1) / 2.0)
    cx = float(np.median(centres))
    return cx, bottom - SQ3 / 2.0 * R, R


def hex_mask(shape: tuple[int, int], cx: float, cy: float, R: float, scale: float = 1.0) -> np.ndarray:
    """Flat-top hex (points left/right) at (cx, cy), circumradius R*scale."""
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w]
    x = np.abs(xx + 0.5 - cx)
    y = np.abs(yy + 0.5 - cy)
    r = R * scale
    return (y <= SQ3 / 2 * r) & (SQ3 * x + y <= SQ3 * r)


# ---------------------------------------------------------------- tiles cut to their hex, a tidy rise

# Ground tiles cut to their own hex, no spill (owner, 2026-12-04). Void's cloud burst: "just crop it to
# hex identical to other tiles with no spill. It just looks too much". Dune's dust puff and two wind
# streaks: "the sand storm spill ... looks messy and unprofessional". Like Garden, Volcano, Ocean and
# Toxic, these sets' ground now stays in its hex; only the home picture rises.
CROP_TO_HEX = {"void-02", "dune-01", "dune-02", "dune-08"}
# (The storm's own rise is mended in scripts/storm_crown.py.)


def hex_depth(shape: tuple[int, int], cx: float, cy: float, R: float) -> np.ndarray:
    """Distance in px inside a flat-top hex's edge (negative outside)."""
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w]
    x = np.abs(xx + 0.5 - cx)
    y = np.abs(yy + 0.5 - cy)
    return np.minimum(SQ3 / 2 * R - y, (SQ3 * R - SQ3 * x - y) / 2.0)


def cut_to_hex(rgba: np.ndarray, cx: float, cy: float, R: float) -> np.ndarray:
    """Everything outside the hex is cleared, antialiased over the last pixel."""
    out = rgba.copy()
    out[..., 3] = out[..., 3] * np.clip(hex_depth(rgba.shape[:2], cx, cy, R) + 0.5, 0.0, 1.0)
    return out


# ---------------------------------------------------------------- the dark sheets' cut edges

def blur(x: np.ndarray, sigma: float) -> np.ndarray:
    """A separable Gaussian blur (edge-padded), so no extra dependency is needed."""
    r = max(1, int(math.ceil(3 * sigma)))
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sigma * sigma))
    k /= k.sum()
    p = np.pad(x, r, mode="edge")
    p = sum(k[i] * p[i:i + x.shape[0], :] for i in range(2 * r + 1))
    return sum(k[i] * p[:, i:i + x.shape[1]] for i in range(2 * r + 1))


def spread_rgb(rgb: np.ndarray, known: np.ndarray, n: int) -> np.ndarray:
    """spread() for colour: unknown pixels take the mean colour of known neighbours, n rings out."""
    return np.dstack([spread(rgb[..., i], known, n) for i in range(3)])


def clean_edge(out: np.ndarray, ocx: float, ocy: float, soft: bool, f: float = 1.0) -> np.ndarray:
    """The dark sheets' cut-outs, cleaned where their art leaves the hex (owner, 2026-12-03: "the
    sandstorm cutout looks messy - blur it or something, find the best way. the pink tree also seem
    to have a very tiny black outline").

    The black ground the art was painted on survives the key in two ways:
      * a 1-2 px dark rim along the art's outline (the pink tree's canopy): every edge pixel darker
        than the art just inside it takes that art's colour, keeping its own alpha;
      * with `soft` (Dune: sand and dust), shadowed dust that reads as black smudges and ragged holes
        on a light tile: dust darker than the bright dust around it takes that dust's colour and turns
        as clear as it was dark (near-black paint too, whatever its alpha); solid shading of the
        art's own (the funnel's folds) is kept. Then the dust's edge is softened, colour and alpha,
        everywhere clear of the hex, whose sides stay crisp.
    Only pixels outside the tile's own hexagon change. `f` is the picture's scale against the shipped
    set (1.5 for the sharp set): the hex and every pixel distance grow with it, so both sets get the
    same cleaning.
    """
    px = lambda n: max(1, round(n * f))  # noqa: E731 - a pixel distance at this scale
    rgb = out[..., :3].astype(np.float64)
    a = out[..., 3].astype(np.float64) / 255.0
    lum = rgb @ [0.3, 0.59, 0.11]
    body = hex_mask(a.shape, ocx, ocy, OUT_R * f, 0.985)
    free = ~body
    clear = a < 0.5
    deep = (a > 0.94) & ~dilate(clear, px(3))
    if soft:
        firm = deep & free if (deep & free).any() else deep
        trusted = deep & (lum > 0.6 * np.median(lum[firm]))
        ref = spread_rgb(rgb, trusted, 60)
        d = np.clip(lum / np.maximum(ref @ [0.3, 0.59, 0.11], 1.0), 0.0, 1.0)
        region = free & (a > 0)
        t = np.clip((0.92 - d) / 0.5, 0.0, 1.0) * ((a < 0.95) | dilate(clear, px(3)) | (d < 0.7))
        rgb = np.where(region[..., None], rgb * (1 - t[..., None]) + ref * t[..., None], rgb)
        a = np.where(region, a * (1 - 0.9 * t), a)
        crisp = hex_mask(a.shape, ocx, ocy, OUT_R * f, 1.03)
        w = blur((~dilate(crisp, px(2))).astype(np.float64), 1.0 * f) * (~crisp)
        pm = rgb * a[..., None]
        smooth_rgb = np.dstack([blur(pm[..., i], 0.9 * f) for i in range(3)]) / np.maximum(blur(a, 0.9 * f), 1e-3)[..., None]
        a = a * (1 - w) + blur(a, 1.4 * f) * w
        rgb = rgb * (1 - w[..., None]) + np.clip(smooth_rgb, 0, 255) * w[..., None]
        known = out[..., 3] > 8
        rgb = np.where(known[..., None], rgb, spread_rgb(rgb, known, px(4)))
    else:
        band = (a > 0) & dilate(clear, px(2)) & free
        ref = spread_rgb(rgb, deep, px(6))
        rl = ref @ [0.3, 0.59, 0.11]
        t = np.clip((0.9 * rl - lum) / np.maximum(0.45 * rl, 1.0), 0.0, 1.0) * band
        rgb = rgb * (1 - t[..., None]) + ref * t[..., None]
    return np.dstack([np.clip(rgb, 0, 255), np.clip(a * 255, 0, 255)]).round().astype(np.uint8)


# ---------------------------------------------------------------- contour tracing

def trace(mask: np.ndarray) -> list[list[tuple[float, float]]]:
    """Outer boundaries of the mask's components as closed pixel-corner polygons (marching edges)."""
    h, w = mask.shape
    m = np.zeros((h + 2, w + 2), bool)
    m[1:-1, 1:-1] = mask
    # Directed boundary edges with the filled side on the left (clockwise in image coordinates).
    edges: dict[tuple[int, int], list[tuple[int, int]]] = {}

    def add(a, b):
        edges.setdefault(a, []).append(b)

    ys, xs = np.nonzero(m)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if not m[y - 1, x]:
            add((x, y), (x + 1, y))
        if not m[y, x + 1]:
            add((x + 1, y), (x + 1, y + 1))
        if not m[y + 1, x]:
            add((x + 1, y + 1), (x, y + 1))
        if not m[y, x - 1]:
            add((x, y + 1), (x, y))
    loops = []
    while edges:
        start = next(iter(edges))
        loop = [start]
        cur = start
        while True:
            nxt_list = edges[cur]
            nxt = nxt_list.pop()
            if not nxt_list:
                del edges[cur]
            if nxt == start:
                break
            loop.append(nxt)
            cur = nxt
            if cur not in edges:
                break
        if len(loop) >= 4:
            loops.append([(x - 1.0, y - 1.0) for x, y in loop])
    return loops


def area(poly) -> float:
    s = 0.0
    for i in range(len(poly)):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % len(poly)]
        s += x0 * y1 - x1 * y0
    return s / 2.0


def simplify(pts, eps):
    """Douglas-Peucker on a closed ring."""
    if len(pts) < 4:
        return pts

    def dp(seq):
        if len(seq) < 3:
            return seq
        (x0, y0), (x1, y1) = seq[0], seq[-1]
        dx, dy = x1 - x0, y1 - y0
        n = math.hypot(dx, dy) or 1e-9
        best, idx = -1.0, 0
        for i in range(1, len(seq) - 1):
            px, py = seq[i]
            d = abs(dy * px - dx * py + x1 * y0 - y1 * x0) / n
            if d > best:
                best, idx = d, i
        if best <= eps:
            return [seq[0], seq[-1]]
        return dp(seq[: idx + 1])[:-1] + dp(seq[idx:])

    # Split the ring at its two farthest-apart points so both halves are open chains.
    far = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
    a = dp(pts[: far + 1])
    b = dp(pts[far:] + [pts[0]])
    return a[:-1] + b[:-1]


def chaikin(pts, passes=3):
    """Corner cutting on a closed ring: a polyline becomes a smooth curve (owner, 2026-11-14:
    "the trace line of the tree or the spill should be smoother by quite a bit")."""
    for _ in range(passes):
        n = len(pts)
        out = []
        for i in range(n):
            (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
            out.append((0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1))
            out.append((0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1))
        pts = out
    return pts


def spline_points(pts, steps=6):
    """Sample the closed quadratic B-spline whose control points are `pts` (curve through the
    midpoints of the control polygon's sides)."""
    n = len(pts)
    out = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        a = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
        c = ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2)
        for k in range(steps):
            t = k / steps
            out.append(((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * p1[0] + t * t * c[0],
                        (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * p1[1] + t * t * c[1]))
    return out


def spline_path(pts, ocx, ocy, u):
    """The same curve as an SVG path: M at the first midpoint, then one Q per control point."""
    def P(x, y):
        return f"{(x - ocx) * u:.1f},{(y - ocy) * u:.1f}"
    n = len(pts)
    mid = lambda i: ((pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2)
    d = "M" + P(*mid(n - 1))
    for i in range(n):
        d += "Q" + P(*pts[i]) + " " + P(*mid(i))
    return d + "Z"


COVER_DEBUG: list[int] = []


def covers(rings, need, own):
    """True when the curves (plus the sprite's own hex) contain every pixel in `need`."""
    from PIL import ImageDraw
    h, w = need.shape
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)
    for pts in rings:
        d.polygon(spline_points(pts), fill=255)
    inside = np.asarray(img) > 0
    # Containment with the margin: the art grown by 3 px must still be inside the curve.
    # (where the curve meets the hex edge it may round in: the home hex itself is no neighbour)
    miss = dilate(need, 3) & ~inside & ~dilate(own, 4)
    COVER_DEBUG.append(int(miss.sum()))
    return int(miss.sum()) <= 2


def smooth(pts, passes=2):
    """Chaikin-free light smoothing: average each vertex with its neighbours (staircase -> curve)."""
    for _ in range(passes):
        n = len(pts)
        pts = [((pts[i - 1][0] + 2 * pts[i][0] + pts[(i + 1) % n][0]) / 4.0,
                (pts[i - 1][1] + 2 * pts[i][1] + pts[(i + 1) % n][1]) / 4.0) for i in range(n)]
    return pts


# ---------------------------------------------------------------- sprites

SHEETS = {
    # name: (file, rows, cols, keying band px, has green art of its own)
    "forest": ("forest.jpg", 2, 5, 3, True),
    "ash": ("ash.jpg", 2, 5, 5, False),
    "rocks": ("rocks.jpg", 1, 5, 4, False),
    "gold-a": ("gold-frame-a.jpg", 1, 1, 26, False),
    "gold-b": ("gold-frame-b.jpg", 1, 1, 26, False),
    # Water and Toxic (owner, 2026-11-14): same rules. Teal water and yellow-green slime are the
    # art's own colours, so the lenient (foliage) key keeps them.
    "water": ("water.webp", 2, 5, 4, True),
    "toxic": ("toxic.webp", 2, 5, 3, True),
    # Cap, Dune, Sakura and Void (owner, 2026-12-03): same 2 x 5 layout and rules, the home last.
    # These sheets are painted on a near-black ground, not a green screen: see key_dark().
    "cap": ("cap.webp", 2, 5, 0, True),
    "dune": ("dune.webp", 2, 5, 0, True),
    "sakura": ("sakura.webp", 2, 5, 0, True),
    "void": ("void.webp", 2, 5, 0, True),
}

# The sheets on a dark ground (keyed by key_dark, not key_sheet).
DARK_SHEETS = ("cap", "dune", "sakura", "void")
# How each dark sheet's cut edge is cleaned (clean_edge): Dune is sand and dust, softened; the others
# keep their outline and only lose the black rim along it.
DARK_EDGE = {"cap": "rim", "dune": "soft", "sakura": "rim", "void": "rim"}


CROWN: dict[str, np.ndarray] = {}  # a home's crown alone, on its own empty sheet


def load(name):
    file, rows, cols, band, foliage = SHEETS[name]
    rgb = np.asarray(Image.open(SRC / file).convert("RGB"))
    rgba = key_dark(rgb) if name in DARK_SHEETS else key_sheet(rgb, band, foliage=foliage)
    boxes = split(rgba[..., 3] / 255.0, rows, cols)
    if name == "dune":  # the storm's crown, made whole (owner, 2026-12-22; needs scipy)
        from storm_crown import mend
        rgba, CROWN[name] = mend(rgb, rgba)
    return rgba, boxes


def components(mask: np.ndarray) -> list[np.ndarray]:
    """Connected components (8-neighbour) as boolean masks, largest first."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    flat = mask.ravel()
    out = []
    for start in np.flatnonzero(flat):
        if seen.flat[start]:
            continue
        stack = [int(start)]
        seen.flat[start] = True
        pix = []
        while stack:
            i = stack.pop()
            pix.append(i)
            y, x = divmod(i, w)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w:
                        j = yy * w + xx
                        if flat[j] and not seen.flat[j]:
                            seen.flat[j] = True
                            stack.append(j)
        m = np.zeros(h * w, bool)
        m[pix] = True
        out.append(m.reshape(h, w))
    out.sort(key=lambda m: -int(m.sum()))
    return out


def key_sheet(rgb: np.ndarray, band: int, core: float = 150.0, foliage: bool = True) -> np.ndarray:
    """RGBA float (0..255) with the green screen removed."""
    px = rgb.astype(np.float64)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    gp = g - np.maximum(r, b)
    bg = (gp > core) & (g > 170)
    # The screen colour, measured (JPEG shifts it a little per sheet).
    K = px[bg].mean(axis=0)
    gK = float(K[1] - max(K[0], K[2]))
    edge = dilate(bg, band) & ~bg
    inner = ~bg & ~edge
    gF = spread(gp, inner, band + 3)
    gF = np.minimum(gF, gK - 40)  # a foreground is never as green as the screen
    alpha = np.ones(gp.shape)
    alpha[bg] = 0.0
    a = np.clip((gK - gp) / np.maximum(gK - gF, 1.0), 0.0, 1.0)
    alpha = np.where(edge, a, alpha)
    # Edge colour: a semi-transparent edge pixel takes the colour of the solid art right next to it
    # (spread outward from the interior), never a value "unmixed" from the green. Unmixing turns
    # soft edges muddy (dark-red rims on the gold, yellow-green halos); colour extension cannot
    # leave any green or dark fringe, and the alpha alone carries the antialiasing.
    out = px.copy()
    solid_px = inner | (edge & (alpha > 0.92))
    ext = np.dstack([spread(px[..., c], solid_px, band + 4) for c in range(3)])
    out = np.where((edge & ~solid_px)[..., None], ext, out)
    if not foliage:
        # Nothing on this sheet is green (ash, smoke, rock, gold): green left anywhere is the screen
        # caught in a pocket (the smoke's curl) or blended into an edge. It turns transparent in
        # proportion to how green it is, and what remains loses its green cast.
        g2 = out[..., 1] - np.maximum(out[..., 0], out[..., 2])
        alpha = np.minimum(alpha, np.clip(1.0 - (gp - 14.0) / 90.0, 0.0, 1.0))
        out[..., 1] = np.where(g2 > 6, np.maximum(out[..., 0], out[..., 2]) + 6, out[..., 1])
    alpha = np.where(alpha < 0.08, 0.0, alpha)
    # Grains: isolated specks the key left behind (JPEG noise on the screen) are cleared.
    for m in components(alpha > 0)[1:]:
        if m.sum() < 40:
            alpha[m] = 0.0
    rgba = np.dstack([out, alpha * 255.0])
    return rgba


def key_dark(rgb: np.ndarray) -> np.ndarray:
    """RGBA float (0..255) with a dark painted ground removed (owner, 2026-12-03 sheets).

    The new sheets sit on a flat near-black (each its own: warm grey, cool grey, blue-black). Unlike
    a green screen, the art's own soft parts FADE into it (the nebula, the sand plume, the mushroom
    glow), so the key is an unmix, not a cut:
      1. The ground colour K is measured from the sheet's border.
      2. A pixel's distance from K (its brightest channel's difference) gives its alpha, ramped
         between a noise floor and a level where the paint is clearly solid.
      3. The colour is unmixed: (pixel - (1 - a) K) / a, so a glow keeps its own hue and brightness
         over any board instead of carrying a grey veil.
      4. Holes the art closes on all sides are solid (the black hole's centre is as dark as the
         ground, but it is a painted thing, not the ground).
    The hex bodies themselves are made solid later, once their hex is fitted (solid_body)."""
    px = rgb.astype(np.float64)
    h, w = px.shape[:2]
    border = np.concatenate([px[:12].reshape(-1, 3), px[-12:].reshape(-1, 3), px[:, :12].reshape(-1, 3), px[:, -12:].reshape(-1, 3)])
    K = np.median(border, axis=0)
    d = np.abs(px - K).max(axis=2)
    lo, hi = 7.0, 52.0
    alpha = np.clip((d - lo) / (hi - lo), 0.0, 1.0)
    # Fill enclosed holes: low-alpha regions that never reach the sheet's edge.
    low = alpha < 0.5
    for m in components(low):
        ys, xs = np.nonzero(m)
        if ys.min() > 0 and xs.min() > 0 and ys.max() < h - 1 and xs.max() < w - 1 and m.sum() < 0.02 * h * w:
            alpha[m] = 1.0
    a = np.maximum(alpha, 1e-3)[..., None]
    out = np.where(alpha[..., None] > 0.999, px, (px - (1.0 - a) * K) / a)
    out = np.clip(out, 0, 255)
    alpha = np.where(alpha < 0.04, 0.0, alpha)
    for m in components(alpha > 0)[1:]:
        if m.sum() < 40:
            alpha[m] = 0.0
    # The raw sheet rides along as channels 4-6, so solid_body can restore a pixel's own colour.
    return np.dstack([out, alpha * 255.0, px])


def body_squash(c: np.ndarray) -> tuple[float, float]:
    """How much a dark sheet's painted hex is squashed: (exact hex height / painted height, how
    trustworthy the top edge was). The painted hexes are a few percent short of a regular hex (owner,
    2026-12-03: "you can still see a little bit of the black background on top"), so the top edge of
    a regular fit lands on the black ground. Measured from the key boosted (dark paint is solid):
    left/right points and the bottom edge as fit_regular, the top edge as the 75th percentile of the
    first painted row over the middle of the top side (an overhang lifts some columns, never lowers
    them). `trust` is the share of those columns that agree with it."""
    m = np.clip(c[..., 3] / 255.0 * 2.5, 0, 1) > 0.5
    ys = np.where(m.any(axis=1))[0]
    widths = m.sum(axis=1)
    bottom = np.where(widths > 0.3 * widths.max())[0].max() + 1
    lower = ys[ys > (ys.min() + ys.max()) / 2]
    left = min(int(np.where(m[y])[0].min()) for y in lower)
    right = max(int(np.where(m[y])[0].max()) for y in lower) + 1
    R, cx = (right - left) / 2.0, (left + right) / 2.0
    first = np.array([int(np.argmax(m[:, x])) for x in range(int(cx - 0.4 * R), int(cx + 0.4 * R))])
    top = float(np.percentile(first, 75))
    trust = float(np.mean(np.abs(first - top) <= 3))
    return SQ3 * R / (bottom - top), trust


def stretch_v(c: np.ndarray, sy: float) -> np.ndarray:
    """The crop stretched vertically by sy (premultiplied for the keyed colour, plain for the raw
    sheet channels), so a squashed painted hex becomes a regular one ("stretch it if needed")."""
    if abs(sy - 1.0) < 0.003:
        return c
    H, W = c.shape[:2]
    h2 = round(H * sy)
    pm = c.astype(np.float64).copy()
    pm[..., :3] *= pm[..., 3:4] / 255.0
    chans = [np.asarray(Image.fromarray(pm[..., i].astype(np.float32), mode="F").resize((W, h2), Image.LANCZOS)) for i in range(c.shape[2])]
    res = np.dstack(chans)
    al = np.clip(res[..., 3], 0, 255)
    res[..., :3] = np.where(al[..., None] > 0.5, res[..., :3] * 255.0 / np.maximum(al[..., None], 1e-3), 0)
    res[..., 3] = al
    return np.clip(res, 0, 255)


def solid_body(rgba: np.ndarray, cx: float, cy: float, R: float) -> np.ndarray:
    """The painted hex itself is opaque: its darkest shading (a vignette near the edge, a shadowed
    rock) is close to the dark ground and would otherwise key to see-through. Inside the fitted hex
    alpha is 1, antialiased over its last pixel; outside it the key's own alpha stands (the spill)."""
    h, w = rgba.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    x = np.abs(xx + 0.5 - cx)
    y = np.abs(yy + 0.5 - cy)
    d = np.minimum(SQ3 / 2 * R - y, (SQ3 * R - SQ3 * x - y) / 2.0)
    # Only the hex's interior is forced solid. The last few pixels take the key's own alpha, boosted
    # so the darkest PAINT is opaque while the black GROUND stays clear: a sliver of ground left
    # inside the fitted edge (tilt, rounding) becomes see-through, never a black line.
    core = np.clip(d - 2.5, 0.0, 1.0)
    edge = np.clip(d + 0.5, 0.0, 1.0)
    keyed = np.clip(rgba[..., 3] / 255.0 * 2.5, 0.0, 1.0)
    inside = np.maximum(core, edge * keyed)
    a0 = rgba[..., 3] / 255.0
    # Fitting slack: a sliver of the painted hex just past the fitted edge (the sheet's hexes are a
    # hair larger or tilted) is not overhang. A piece outside the hex that never gets more than 8% of
    # R past it is cut away, so the tile is a clean hex and no sliver is traced as a spill.
    out_px = (a0 > 0.03) & (d < 0)
    for m in components(out_px):
        if d[m].min() > -0.08 * R:
            a0 = np.where(m, 0.0, a0)
    a1 = np.maximum(a0, inside)
    # Where the body made a soft pixel solid, take the ORIGINAL sheet colour (not the unmix, which
    # brightens dark paint toward a glow), blended by how much the body added.
    t = ((a1 - a0) / np.maximum(a1, 1e-3))[..., None]
    rgb = rgba[..., :3] * (1 - t) + rgba[..., 4:7] * t
    return np.dstack([rgb, a1 * 255.0])


def crop(rgba, box, pad=6):
    """The sprite's box, without slivers of its neighbours: pieces touching the crop's sides that
    are not the sprite itself are cleared (soft wisps inside the box stay)."""
    x0, y0, x1, y1 = box
    h, w = rgba.shape[:2]
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(w, x1 + pad), min(h, y1 + pad)
    c = rgba[y0:y1, x0:x1].copy()
    comps = components(c[..., 3] > 2)
    for m in comps[1:]:
        ys, xs = np.nonzero(m)
        if xs.min() <= pad or xs.max() >= m.shape[1] - 1 - pad:
            c[m] = 0
    return c


def export(name: str, rgba: np.ndarray, cx: float, cy: float, R: float, quality: int = 86,
           spill: bool = True, min_spill_area_px: float = 6.0, out_r: int = OUT_R, write: bool = True,
           trace_alpha: int = 12, edge: str | None = None, sharp: float | None = None):
    """Scale so R -> out_r, write webp, return placement + spill outline in board units.

    With `sharp` (a factor > 1): write only the sharp twin, into SHARP_OUT. It is the SAME source box
    as the shipped picture, resized to the shipped size times the factor, so it lands exactly on the
    shipped picture's placement; nothing else is returned."""
    k = out_r / R
    a = rgba[..., 3]
    ys, xs = np.nonzero(a > 3)
    # Bounds: the art's own extent and the full hex, so the hex is always inside the picture.
    x0 = min(xs.min(), math.floor(cx - R)) - 2
    x1 = max(xs.max() + 1, math.ceil(cx + R)) + 2
    y0 = min(ys.min(), math.floor(cy - SQ3 / 2 * R)) - 2
    y1 = max(ys.max() + 1, math.ceil(cy + SQ3 / 2 * R)) + 2
    hh, ww = rgba.shape[:2]
    canvas = np.zeros((y1 - y0, x1 - x0, 4))
    sx0, sy0 = max(0, x0), max(0, y0)
    sx1, sy1 = min(ww, x1), min(hh, y1)
    canvas[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    # Premultiply for resampling, then un-premultiply (no dark/green fringes from transparent pixels).
    pm = canvas.copy()
    pm[..., :3] *= pm[..., 3:4] / 255.0
    W = max(1, round((x1 - x0) * k))
    H = max(1, round((y1 - y0) * k))
    if sharp:
        W1, H1 = W, H
        W = round(W1 * sharp)
        H = round(H1 * W / W1)  # the width's own factor, so rounding never stretches the picture
    chans = [Image.fromarray(pm[..., i].astype(np.float32), mode="F").resize((W, H), Image.LANCZOS) for i in range(4)]
    res = np.dstack([np.asarray(c) for c in chans])
    al = np.clip(res[..., 3], 0, 255)
    rgb = np.where(al[..., None] > 0.5, res[..., :3] * 255.0 / np.maximum(al[..., None], 1e-3), 0)
    out = np.dstack([np.clip(rgb, 0, 255), al]).round().astype(np.uint8)
    if sharp:
        if edge:
            out = clean_edge(out, (cx - x0) * k * W / W1, (cy - y0) * k * H / H1, soft=edge == "soft", f=sharp)
        SHARP_OUT.mkdir(parents=True, exist_ok=True)
        Image.fromarray(out, "RGBA").save(SHARP_OUT / f"{name}.webp", "WEBP", quality=quality, method=6, exact=False)
        return None, out
    if edge:
        out = clean_edge(out, (cx - x0) * k, (cy - y0) * k, soft=edge == "soft")
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.webp"
    if write:
        Image.fromarray(out, "RGBA").save(path, "WEBP", quality=quality, method=6, exact=False)
    # Where the hex centre sits in the exported picture, in exported pixels.
    ocx = (cx - x0) * k
    ocy = (cy - y0) * k
    u = S / out_r  # board units per exported pixel
    place = {
        "x": round(-ocx * u, 3), "y": round(-ocy * u, 3),
        "w": round(W * u, 3), "h": round(H * u, 3),
    }
    spill_paths: list[str] = []
    reach: list[str] = []
    if spill:
        # The outline sits just OUTSIDE the art, soft edge included: every painted pixel of the
        # canopy or smoke is inside the cut, so no green is ever under a highlight (owner,
        # 2026-11-14). It is drawn as one continuous curve through a few control points (a
        # quadratic B-spline: "even smoother"), and checked: the curve is rasterised back and must
        # contain the art; if it does not, the outline grows a pixel and is traced again.
        def leaves(loop):  # a piece that really leaves the hex (not fitting slack along an edge)
            return any(not hex_mask((1, 1), pcx - px + 0.5, pcy - py + 0.5, OUT_R, 1.035)[0, 0] for px, py in loop)
        P = 24  # trace on a padded canvas: an outline may reach past the picture's own edge
        pcx, pcy = ocx + P, ocy + P
        # A faint glow (the nebula's haze, the sand's dust) is not art a highlight must go around:
        # the dark sets trace from a firmer alpha (TRACE_ALPHA_DARK).
        art = np.pad(out[..., 3] > trace_alpha, P)
        own = hex_mask(art.shape, pcx, pcy, OUT_R, 1.0)
        need = art & ~own
        # Only the pieces that really leave the hex (the canopy, the smoke), never the 1-2 px of
        # soft edge or fitting slack that runs along every side.
        far = ~hex_mask(art.shape, pcx, pcy, OUT_R, 1.04)
        keep = np.zeros_like(need)
        for comp in components(need):
            if (comp & far).any():
                keep |= comp
        need = keep
        # Only the three cells ABOVE a home are ever cut (owner, 2026-11-14: "ONLY on 3 tiles on
        # top around it, bottom 3 stay untouched"): the trace keeps what lies above the hex's
        # centre line.
        above = np.zeros_like(need)
        above[: max(0, int(pcy)), :] = True
        need &= above
        # Grown 5 px (~1.6 board units): wider than half the thickest highlight line (2.4 units), so
        # the rim drawn on this outline lies wholly outside the tree or smoke, soft edge and all.
        grow = 5
        while True:
            # Grow only what really leaves the hex: the in-hex art never pushes into a neighbour.
            outside = dilate(need, grow) & ~own
            loops = [l for l in trace(outside) if area(l) > min_spill_area_px and leaves(l)]
            rings = []
            for loop in loops:
                # Light smoothing: the curve follows the canopy's own bumps, minus the pixel steps.
                pts = simplify(smooth(loop, 5), 1.3)
                if len(pts) >= 3:
                    rings.append(pts)
            if not need.any() or covers(rings, need, own) or grow >= 14:
                break
            grow += 1
        print(f"  {name}: outline grown {grow}px, {len(rings)} piece(s), misses {COVER_DEBUG[-12:]}")
        COVER_DEBUG.clear()
        for pts in rings:
            spill_paths.append(spline_path(pts, pcx, pcy, u))
        # Which neighbour cells the spill reaches (flat-top screen directions).
        dirs = {
            "n": (0.0, -SQ3), "s": (0.0, SQ3),
            "ne": (1.5, -SQ3 / 2), "nw": (-1.5, -SQ3 / 2),
            "se": (1.5, SQ3 / 2), "sw": (-1.5, SQ3 / 2),
        }
        for d, (dx, dy) in dirs.items():
            cell = hex_mask(outside.shape, pcx + dx * OUT_R, pcy + dy * OUT_R, OUT_R, 0.97)
            if d in ("n", "ne", "nw") and (outside & cell).sum() > min_spill_area_px:
                reach.append(d)
    return {"file": path.name, **place, "spill": "".join(spill_paths), "reach": reach}, out


def sharp_factor(R: float) -> float:
    """The sharp set's scale for a sprite whose sheet draws its hex at radius R: 1.5x, or the sheet's
    own size where that is smaller (Water's sheet holds 1.44x)."""
    return min(SHARP_R, math.floor(R)) / OUT_R


def main(preview: Path | None, sharp: bool = False, only: str | None = None):
    """The whole skin; with `sharp`, only the sharp twins of the tiles, homes and rocks; with `only`,
    one set's ten pictures (and their lines in the data file), nothing else rewritten."""
    entries: dict[str, dict] = {}
    previews: list[tuple[str, np.ndarray]] = []
    made: list[tuple[str, float]] = []

    # Forest + Ash: 9 ground variations and the home (last in the second row) each.
    for sheet, home in (("forest", "tree"), ("ash", "volcano"), ("water", "whirlpool"), ("toxic", "reactor"),
                        ("cap", "cap"), ("dune", "dune"), ("sakura", "sakura"), ("void", "void")):
        if only and sheet != only:
            continue
        rgba, boxes = load(sheet)
        if sheet == "forest":
            rgba = calm(rgba, sat=0.78, light=0.94)
        crops = [crop(rgba, b) for b in boxes]
        dark = sheet in DARK_SHEETS
        if dark:
            squash = [body_squash(c) for c in crops[:9]]
            trusted = [sq for sq, trust in squash if trust > 0.85]
            sheet_sy = float(np.median(trusted)) if trusted else 1.0
            sys_ = [sq if trust > 0.85 else sheet_sy for sq, trust in squash] + [sheet_sy]
            print(f"  {sheet}: stretched x{sheet_sy:.3f} (per tile {', '.join(f'{v:.3f}' for v in sys_[:9])})")
            crops = [stretch_v(c, v) for c, v in zip(crops, sys_)]
            # The dark sheets' art rises well above many ordinary tiles (mushrooms, a sand plume, a
            # nebula), so every hex is fitted on its lower part only (as the homes always were). Each
            # tile keeps its own painted size (Void's galaxy is drawn ~5% larger than its siblings,
            # and a sheet-wide size left its paint standing proud of the hex); a fit more than 6%
            # off the sheet's median is an overhang fooling it, and takes the median size instead.
            free = [fit_iou(c[..., 3] / 255.0, lower=True) for c in crops[:9]]
            R = float(np.median([f[2] for f in free]))
            fits = [f if abs(f[2] / R - 1) <= 0.06 else fit_iou(c[..., 3] / 255.0, R, lower=True)
                    for c, f in zip(crops[:9], free)]
            print(f"  {sheet}: R {R:.1f}, per tile {', '.join(f'{f[2]:.1f}' for f in fits)}")
        else:
            fits = [fit_iou(c[..., 3] / 255.0) for c in crops[:9]]
            R = float(np.median([f[2] for f in fits]))
        for i, (c, f) in enumerate(zip(crops[:9], fits)):
            # Each tile is fitted to its own painted size (one is drawn ~2% larger than its siblings);
            # the sheet's median R is only for the homes, whose sides are hidden.
            cx, cy, own_R = f
            if dark:
                c = solid_body(c, cx, cy, own_R)
            cut = f"{sheet}-{i + 1:02d}" in CROP_TO_HEX
            if cut:
                c = cut_to_hex(c, cx, cy, own_R)
            # Forest/Ash/Water/Toxic ground: their grass tips simply lie over the cell above; only the
            # homes are traced (owner, 2026-11-14: "they don't have to be included in the selection
            # trace - just home tiles"). The dark sets' ground art spills for real (owner, 2026-12-03:
            # "some of it spills out on top - we need to trace it, so legal tiles around"), so theirs is.
            if sharp:
                export(f"{sheet}-{i + 1:02d}", c, cx, cy, own_R, spill=False, edge=DARK_EDGE.get(sheet), sharp=sharp_factor(own_R))
                made.append((f"{sheet}-{i + 1:02d}", sharp_factor(own_R)))
                continue
            e, img = export(f"{sheet}-{i + 1:02d}", c, cx, cy, own_R, spill=dark and not cut, trace_alpha=TRACE_ALPHA_DARK if dark else 12,
                            edge=DARK_EDGE.get(sheet))
            entries[f"{sheet}-{i + 1:02d}"] = e
            previews.append((f"{sheet}-{i + 1:02d}", img))
        cx, cy, _ = fit_iou(crops[9][..., 3] / 255.0, R, lower=True)
        hc = solid_body(crops[9], cx, cy, R) if dark else crops[9]
        if sheet in CROWN:  # exactly the hex, and the crown over it
            top = stretch_v(crop(CROWN[sheet], boxes[9]), sys_[9])
            inside = np.clip(hex_depth(hc.shape[:2], cx, cy, R) + 0.5, 0.0, 1.0)
            hc = hc.copy()
            hc[..., :3] = np.where((inside > 0)[..., None], hc[..., :3], top[..., :3])
            hc[..., 3] = np.maximum(inside * 255, top[..., 3])
        home_edge = None if sheet in CROWN else DARK_EDGE.get(sheet)  # the mended crown has its own soft edge
        if sharp:
            export(f"home-{home}", hc, cx, cy, R, quality=88, spill=False, edge=home_edge, sharp=sharp_factor(R))
            made.append((f"home-{home}", sharp_factor(R)))
            continue
        e, img = export(f"home-{home}", hc, cx, cy, R, quality=88, trace_alpha=TRACE_ALPHA_DARK if dark else 12,
                        edge=home_edge)
        entries[f"home-{home}"] = e
        previews.append((f"home-{home}", img))

    if only:
        for name, f in made:
            print(f"  sharp/{name}: x{f:.2f}")
        if entries:
            patch_data(entries)
        return

    # Rocks: clusters, not hexes. Each is fitted so its width spans the full hex width, centred on
    # its own visual mass. Bumps may stick out past the hex (owner, 2026-11-13: "if the stones are
    # sticking out outside of the hex shape - let them"); like the grass, they are not traced.
    rgba, boxes = load("rocks")
    for i, b in enumerate(boxes):
        c = crop(rgba, b)
        m = solid(c[..., 3] / 255.0)
        ys, xs = np.nonzero(m)
        w = xs.max() - xs.min() + 1
        R = w / (2 * 1.02)
        cx = (xs.min() + xs.max() + 1) / 2.0
        cy = (ys.min() + ys.max() + 1) / 2.0 + 0.04 * R  # a touch low: the clusters read as sitting
        if sharp:
            export(f"rock-{i + 1:02d}", c, cx, cy, R, spill=False, sharp=sharp_factor(R))
            made.append((f"rock-{i + 1:02d}", sharp_factor(R)))
            continue
        e, img = export(f"rock-{i + 1:02d}", c, cx, cy, R, spill=False)
        entries[f"rock-{i + 1:02d}"] = e
        previews.append((f"rock-{i + 1:02d}", img))

    if sharp:
        # The gold frames already ship a 600 px hex (GOLD_R), past what any screen draws: no twin.
        for name, f in made:
            print(f"  sharp/{name}: x{f:.2f}")
        build_sharp_grounds()
        return
    # Gold frames: the outer edge of the solid frame (not its glow) is fitted to the hex. Exported
    # larger (a 600 px hex) into one atlas: the board stretches its crop by ~2% (a 6 px pad), as before.
    golds = []
    for name in ("gold-a", "gold-b"):
        rgba, boxes = load(name)
        c = crop(rgba, boxes[0], pad=40)
        c = calm(clean_gold(c), sat=0.72, light=0.92)
        m = c[..., 3] > 0.92 * 255
        ys, xs = np.nonzero(m)
        cx = (xs.min() + xs.max() + 1) / 2.0
        cy = (ys.min() + ys.max() + 1) / 2.0
        Rx = (xs.max() - xs.min() + 1) / 2.0
        Ry = (ys.max() - ys.min() + 1) / SQ3
        # The two references are drawn a little squat; stretch them onto the exact hex.
        sy = Rx / Ry
        if abs(sy - 1) > 1e-3:
            H, W = c.shape[:2]
            pm = c.copy()
            pm[..., :3] *= pm[..., 3:4] / 255.0
            chans = [Image.fromarray(pm[..., i].astype(np.float32), mode="F").resize((W, round(H * sy)), Image.LANCZOS) for i in range(4)]
            res = np.dstack([np.asarray(ch) for ch in chans])
            al = np.clip(res[..., 3], 0, 255)
            rgb = np.where(al[..., None] > 0.5, res[..., :3] * 255.0 / np.maximum(al[..., None], 1e-3), 0)
            c = np.dstack([np.clip(rgb, 0, 255), al])
            cy *= sy
        e, img = export(name, c, cx, cy, Rx, spill=False, out_r=GOLD_R, write=False)
        golds.append((e, img))

    # One atlas for both frames (the board crops it with a nested <svg> viewBox, as before). Each
    # crop is the hex's exact bounding box in atlas pixels; the frame art sits inside it.
    pad = 8
    cells = []
    x = 0
    H = max(img.shape[0] for _, img in golds) + 2 * pad
    atlas = np.zeros((H, sum(img.shape[1] + 2 * pad for _, img in golds), 4), np.uint8)
    for e, img in golds:
        atlas[pad:pad + img.shape[0], x + pad:x + pad + img.shape[1]] = img
        k = GOLD_R / S
        ocx, ocy = x + pad - e["x"] * k, pad - e["y"] * k
        cells.append((round(ocx - GOLD_R, 2), round(ocy - SQ3 / 2 * GOLD_R, 2), 2 * GOLD_R, round(SQ3 * GOLD_R, 2)))
        x += img.shape[1] + 2 * pad
    Image.fromarray(atlas, "RGBA").save(OUT / "gold-frames.webp", "WEBP", quality=88, method=6)
    gold = {"w": atlas.shape[1], "h": atlas.shape[0], "crops": cells}
    for name, img_e in zip(("gold-a", "gold-b"), golds):
        e, img = img_e
        # the contact sheet shows them at the tiles' scale
        small = np.asarray(Image.fromarray(img, "RGBA").resize((round(img.shape[1] * OUT_R / GOLD_R), round(img.shape[0] * OUT_R / GOLD_R)), Image.LANCZOS))
        entries[name] = e
        previews.append((name, small))

    write_data(entries, gold, build_backgrounds())
    # The board's ground copies are baked from the files just written (never from the sheet: they
    # must be the same pixels the board would otherwise filter at runtime).
    build_grounds()
    if preview:
        write_preview(preview, previews, entries)


def calm(rgba: np.ndarray, sat: float, light: float) -> np.ndarray:
    """A more natural, less flashy tone (owner, 2026-11-14: "a bit too intense - make it look a
    bit more natural"): saturation scaled about each pixel's own luminance, and the brightest
    values eased down a little (shadows untouched). Hue and painted detail stay as drawn."""
    out = rgba.copy()
    rgb = out[..., :3]
    lum = (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2])[..., None]
    rgb = lum + (rgb - lum) * sat
    rgb = 255.0 * (np.clip(rgb, 0, 255) / 255.0) ** (1.0 / light)
    out[..., :3] = np.clip(rgb, 0, 255)
    return out


def box_blur(a: np.ndarray, r: int, passes: int = 3) -> np.ndarray:
    for _ in range(passes):
        for axis in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(2)], mode="edge"), axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def clean_gold(c: np.ndarray) -> np.ndarray:
    """The frame's stones at a crisp edge, without the painted halo.

    The painted glow was a soft yellow over the green screen: any key leaves it muddy. The stones
    keep their painted pixels; the glow comes from the board's own gold-frame glow (style.css,
    `.gold-frame`), as for the frames before (owner, 2026-11-13)."""
    a = c[..., 3] / 255.0
    # A crisp but antialiased edge: the stones' solid core, feathered over ~1.5 px.
    hard = np.clip((a - 0.55) / 0.35, 0.0, 1.0)
    for m in components(hard > 0)[1:]:
        if m.sum() < 400:
            hard[m] = 0.0
    solid_px = hard > 0.99
    ext = np.dstack([spread(c[..., i], solid_px, 6) for i in range(3)])
    rgb = np.where((hard < 0.99)[..., None], ext, c[..., :3])
    # The hole inside the frame: everything not reachable from the picture's border.
    outside = ~(hard > 0)
    comps = components(outside)
    hole = np.zeros_like(outside)
    for m in comps:
        ys, xs = np.nonzero(m)
        if not (ys.min() == 0 or xs.min() == 0 or ys.max() == m.shape[0] - 1 or xs.max() == m.shape[1] - 1):
            hole |= m
    glow = np.zeros_like(hard)
    glow = np.where(hole, 0.0, glow)
    G = np.array([255.0, 198.0, 92.0])
    out_a = hard + glow * (1 - hard)
    out_rgb = (rgb * hard[..., None] + G * (glow * (1 - hard))[..., None]) / np.maximum(out_a, 1e-3)[..., None]
    return np.dstack([np.clip(out_rgb, 0, 255), out_a * 255.0])


BG_W = 1100  # exported background width (a board hex radius is then ~100 px, like the tiles)
BACKGROUNDS = ("cocoa", "lichen", "cinder", "clay", "slate")
BOARDS_OUT = ROOT / "art" / "forest-ash" / "boards"  # the cut paintings; the page ships only the ground copies

# TEN BOARDS (owner, 2026-12-31: "tweak some of them to have 10 in total and assign them accordingly to
# each 10 levels in campaign"), in the campaign's order. Five are the paintings; five are a painting
# turned round (so no hex lies where it lay) and dyed: (name, painting, turn, dye or None).
BOARDS = (
    ("slate", "slate", None, None),
    ("cocoa", "cocoa", None, None),
    ("dusk", "cinder", "mirror", (150, 92, 190)),
    ("tide", "slate", "half", (40, 165, 160)),
    ("cinder", "cinder", None, None),
    ("clay", "clay", None, None),
    ("sand", "cocoa", "half", (214, 160, 62)),
    ("lichen", "lichen", None, None),
    ("wine", "clay", "mirror", (150, 62, 84)),
    ("night", "lichen", "mirror", (62, 84, 205)),
)
DYE = 0.85  # how much of the painting's own hue the dye replaces; its light and shade stay


def board_picture(rgb: np.ndarray, turn: str | None, dye: tuple[int, int, int] | None) -> np.ndarray:
    """A painting as one of the ten boards wears it. The board's outline is the same mirrored or turned by
    half, so every painted hex still lies on a cell."""
    px = rgb.astype(np.float64)
    if turn == "mirror":
        px = px[:, ::-1]
    elif turn == "half":
        px = px[::-1, ::-1]
    if dye is not None:
        w = np.array([0.2126, 0.7152, 0.0722])
        d = np.array(dye, dtype=np.float64)
        px = px * (1 - DYE) + (px @ w)[..., None] * (d / (d @ w)) * DYE
    return np.clip(px, 0, 255).round().astype(np.uint8)

# THE BOARD'S GROUND IS THE PICTURE, NOT A FILTER (2026-11-15).
#
# The board draws each of its 37 cells from one painted board picture, and it used to quiet that
# picture with an SVG `feColorMatrix type="saturate"` on every cell's `<image>`. WebKit applies a
# filter BEFORE the clip, so each of the 37 cells built a filter surface the size of the whole
# picture (~444x490 CSS px, 7.8 MB at DPR 3): ~290 MB of surfaces and 37 saturate passes over ~72 M
# pixels on every board repaint. Sustained play on WebKit at iPhone pixel density fell to 3.6 fps
# (the same page ran at ~47 fps without the painted ground). Chromium hides it, which is why the
# earlier perf passes missed it.
#
# So the saturation is baked into a second copy of each background, `bg-<name>-ground.webp`, and the
# board draws that with no filter at all. The originals stay: the world colour chips and the skin
# chooser show the saturated painting.
GROUND_SATURATION = 0.4

# ONE DEPTH FOR EVERY GROUND (readability check, AAA item 11, 2026-12-17). Seen in black and white,
# an empty cell and an opponent's Volcano tile sat about 4 lightness steps apart (CIE L*), so only the
# number stone told them apart; on Clay the empty cells were lighter than Volcano. Every ground copy
# is now scaled (in sRGB, exactly what CSS `brightness()` does) until its painted pixels average this
# L*, so empty cells read as a recess below the darkest set on every board. The hue and the texture
# of each painting stay; the chooser still shows the paintings themselves. Guarded by
# web/e2e/board-readability.ts.
GROUND_TONE = 9.0
CLASSIC_SRC = ROOT / "art" / "board" / "source" / "empty_ground_01.webp"
CLASSIC_OUT = ROOT / "web" / "src" / "assets" / "board" / "empty_ground_01.webp"


def tone(rgb: np.ndarray) -> float:
    """Mean CIE L* of a picture's painted pixels (the black grout between hexes left out), the same
    reading as web/e2e/board-readability.ts."""
    c = rgb.astype(np.float64) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = lin @ np.array([0.2126, 0.7152, 0.0722])
    L = np.where(y > 0.008856, 116 * np.cbrt(y) - 16, 903.3 * y)
    return float(L[L > 2].mean())


def deepen(rgb: np.ndarray, target: float = GROUND_TONE) -> tuple[np.ndarray, float]:
    """The picture scaled until its tone is `target` (never brightened), and the factor used."""
    px = rgb.astype(np.float64)
    at = lambda k: np.clip(np.round(px * k), 0, 255).astype(np.uint8)
    if tone(rgb) <= target:
        return rgb.astype(np.uint8), 1.0
    lo, hi = 0.0, 1.0
    for _ in range(32):
        mid = (lo + hi) / 2
        if tone(at(mid)) > target:
            hi = mid
        else:
            lo = mid
    return at(lo), lo


def saturate_srgb(rgb: np.ndarray, s: float) -> np.ndarray:
    """The exact `feColorMatrix type="saturate"` transform, in sRGB (gamma-encoded) space, which is
    what `color-interpolation-filters="sRGB"` gives the board. Written out per channel (the same
    numbers in the same order as the SVG spec) so it can be checked against the matrix by eye."""
    px = rgb.astype(np.float64)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    out = np.stack([
        (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b,
        (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b,
        (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b,
    ], axis=-1)
    return np.clip(out, 0.0, 255.0).round().astype(np.uint8)


def build_grounds() -> list[str]:
    """The ten boards' ground copies, from the cut paintings in art/forest-ash/boards. Saved at a high
    quality, not lossless (2026-12-31): a match may wear any of the ten, so each has to be a small
    download (about 40 KiB, it was 250 to 445); the mean difference is under half a step of 255."""
    names = []
    for name, painting, turn, dye in BOARDS:
        rgb = np.asarray(Image.open(BOARDS_OUT / f"{painting}.webp").convert("RGB"))
        out, k = deepen(saturate_srgb(board_picture(rgb, turn, dye), GROUND_SATURATION))
        path = OUT / f"bg-{name}-ground.webp"
        Image.fromarray(out).save(path, "WEBP", quality=94, method=6)
        back = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
        drift = float(np.abs(back - out.astype(np.int16)).mean())
        print(f"  bg-{name}-ground: {out.shape[1]}x{out.shape[0]} {path.stat().st_size // 1024} KiB, depth x{k:.3f} -> L* {tone(out):.1f}, mean difference {drift:.2f}/255")
        names.append(name)
    return names


def build_backgrounds() -> list[str]:
    """The paintings: each sheet is a painted radius-3 board (37 flat-top hexes, each with
    its own tone) on green. Cut to the board's exact outline box (11 radii wide, 7 sqrt(3) radii
    tall), the colour carried outward past the edge (so a bent rim never shows green or nothing),
    and saved opaque. The board lays it so every painted hex sits on its own cell."""
    for name in BACKGROUNDS:
        src = SRC / "backgrounds" / f"{name}.webp"
        if not src.exists():
            continue
        rgba = key_sheet(np.asarray(Image.open(src).convert("RGB")), 3, foliage=True)
        a = rgba[..., 3] > 128
        ys, xs = np.nonzero(a)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        c = rgba[y0:y1, x0:x1]
        H = round(BG_W * (y1 - y0) / (x1 - x0))
        small = np.dstack([np.asarray(Image.fromarray(c[..., i].astype(np.float32), mode="F").resize((BG_W, H), Image.LANCZOS)) for i in range(4)])
        known = small[..., 3] > 250
        rgb = np.dstack([spread(small[..., i], known, 60) for i in range(3)])
        Image.fromarray(np.clip(rgb, 0, 255).round().astype(np.uint8), "RGB").save(BOARDS_OUT / f"{name}.webp", "WEBP", quality=80, method=6)
        print(f"  {name}: {BG_W}x{H} from {x1 - x0}x{y1 - y0}")
    return [board[0] for board in BOARDS]


def build_sharp_grounds() -> None:
    """The sharp twins of the board's ground copies: the same cut as build_backgrounds (the same
    outline box, so the board lays them exactly where the shipped ground lies), resized to up to 1.5x
    BG_W but never past the painting's own width, then the board's colour strength baked in as in
    build_grounds. Lossy at a high quality: at this size a lossless ground would weigh over a MB."""
    for name, painting, turn, dye in BOARDS:
        src = SRC / "backgrounds" / f"{painting}.webp"
        if not src.exists():
            continue
        rgba = key_sheet(np.asarray(Image.open(src).convert("RGB")), 3, foliage=True)
        a = rgba[..., 3] > 128
        ys, xs = np.nonzero(a)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        c = rgba[y0:y1, x0:x1]
        shipped = Image.open(OUT / f"bg-{name}-ground.webp").size
        f = min(SHARP_GROUND_MAX, (x1 - x0) / BG_W)
        W, H = round(shipped[0] * f), round(shipped[1] * f)
        big = np.dstack([np.asarray(Image.fromarray(c[..., i].astype(np.float32), mode="F").resize((W, H), Image.LANCZOS)) for i in range(4)])
        known = big[..., 3] > 250
        rgb = np.dstack([spread(big[..., i], known, round(60 * f)) for i in range(3)])
        out, k = deepen(saturate_srgb(board_picture(np.clip(rgb, 0, 255), turn, dye), GROUND_SATURATION))
        SHARP_OUT.mkdir(parents=True, exist_ok=True)
        path = SHARP_OUT / f"bg-{name}-ground.webp"
        Image.fromarray(out).save(path, "WEBP", quality=90, method=6)
        print(f"  sharp/bg-{name}-ground: {W}x{H} (x{f:.2f}) {path.stat().st_size // 1024} KiB, depth x{k:.3f} -> L* {tone(out):.1f}")


def build_classic_ground() -> None:
    """The Classic board's tiled ground, from its kept original (art/board/source), at the same depth."""
    rgb = np.asarray(Image.open(CLASSIC_SRC).convert("RGB"))
    out, k = deepen(rgb)
    Image.fromarray(out).save(CLASSIC_OUT, "WEBP", quality=90, method=6)
    print(f"  board/empty_ground_01: {out.shape[1]}x{out.shape[0]} {CLASSIC_OUT.stat().st_size // 1024} KiB, depth x{k:.3f} -> L* {tone(out):.1f}")


def data_lines(name: str, e: dict) -> list[str]:
    reach = "[" + ", ".join(f"'{r}'" for r in e["reach"]) + "]"
    return [f"  '{name}': {{ x: {e['x']}, y: {e['y']}, w: {e['w']}, h: {e['h']}, reach: {reach},", f"    spill: '{e['spill']}' }},"]


def patch_data(entries: dict[str, dict]) -> None:
    """Only these sprites' two lines in the data file."""
    lines = DATA.read_text().split("\n")
    for name, e in entries.items():
        at = next(i for i, l in enumerate(lines) if l.startswith(f"  '{name}':"))
        lines[at:at + 2] = data_lines(name, e)
    DATA.write_text("\n".join(lines))


def write_data(entries: dict[str, dict], gold: dict, backgrounds: list[str]):
    lines = [
        "// GENERATED by scripts/build-forest-ash.py from art/forest-ash/source/*.jpg. Do not edit.",
        "//",
        "// The Forest & Ash skin's sprites: where each picture sits around its hex centre (board units,",
        "// hex radius S = 30, flat-top: points left and right), and the outline of the part that spills",
        "// OUT of its own hex (grass tips, the tree, the smoke), traced once at build time. `reach` lists",
        "// the neighbouring cells that spill lands on, as screen directions.",
        "",
        "export type SpillDir = 'n' | 's' | 'ne' | 'nw' | 'se' | 'sw';",
        "export type ForestAshSprite = {",
        "  /** Top-left of the picture relative to the hex centre, and its size (board units). */",
        "  x: number; y: number; w: number; h: number;",
        "  /** The spill outside the sprite's own hex, as an SVG path around the hex centre ('' = none). */",
        "  spill: string;",
        "  /** The neighbouring cells that spill reaches. */",
        "  reach: readonly SpillDir[];",
        "};",
        "",
        "export const FOREST_ASH_GEOMETRY = {",
    ]
    for name, e in entries.items():
        if name.startswith("gold-"):
            continue
        lines += data_lines(name, e)
    lines.append("} as const satisfies Record<string, ForestAshSprite>;")
    lines.append("")
    lines.append("export type ForestAshName = keyof typeof FOREST_ASH_GEOMETRY;")
    lines.append("")
    lines.append("/** gold-frames.webp: its size and, per frame, the hex's exact bounding box in atlas pixels. */")
    lines.append(f"export const GOLD_ATLAS_SIZE = {{ w: {gold['w']}, h: {gold['h']} }} as const;")
    crops = ", ".join(f"[{c[0]}, {c[1]}, {c[2]}, {c[3]}]" for c in gold["crops"])
    lines.append("/** The ten boards (bg-<name>-ground.webp), in the campaign's order: a painted radius-3 board, cut to its outline box. */")
    lines.append("export const BACKGROUND_NAMES = [" + ", ".join(f"'{n}'" for n in backgrounds) + "] as const;")
    lines.append(f"export const GOLD_FRAME_HEX_BOXES: readonly (readonly [number, number, number, number])[] = [{crops}];")
    lines.append("")
    lines.append("/**")
    lines.append(" * A gold frame's LOOK turns one of those boxes. A hexagon maps onto itself at every 60-degree turn")
    lines.append(" * and about its own axis, so each design wears 6 turns, plain or mirrored. Pure numbers, so the")
    lines.append(" * browser suites can check a frame's look without loading the art (ui/forestAsh.ts uses these).")
    lines.append(" */")
    lines.append("export const GOLD_LOOK_ROTATIONS = 6;")
    lines.append("export const GOLD_LOOKS_PER_DESIGN = GOLD_LOOK_ROTATIONS * 2;")
    lines.append("export const GOLD_LOOK_COUNT = GOLD_FRAME_HEX_BOXES.length * GOLD_LOOKS_PER_DESIGN;")
    lines.append("")
    DATA.write_text("\n".join(lines))


def write_preview(dir: Path, previews, entries):
    """Contact sheet: every sprite on a checkerboard with its fitted hex and traced spill."""
    from PIL import ImageDraw
    dir.mkdir(parents=True, exist_ok=True)
    cell = 300
    cols = 6
    rows = math.ceil(len(previews) / cols)
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (40, 40, 40, 255))
    d0 = ImageDraw.Draw(sheet)
    for i in range(0, cols * cell, 20):
        for j in range(0, rows * cell, 20):
            if (i // 20 + j // 20) % 2:
                d0.rectangle([i, j, i + 19, j + 19], fill=(70, 70, 70, 255))
    for n, (name, img) in enumerate(previews):
        e = entries[name]
        ox = (n % cols) * cell + cell // 2
        oy = (n // cols) * cell + cell // 2 + 20
        k = OUT_R / S
        im = Image.fromarray(img, "RGBA")
        sheet.alpha_composite(im, (round(ox + e["x"] * k), round(oy + e["y"] * k)))
        d = ImageDraw.Draw(sheet)
        pts = [(ox + OUT_R * math.cos(math.radians(60 * j)), oy + OUT_R * math.sin(math.radians(60 * j))) for j in range(6)]
        d.polygon(pts, outline=(0, 200, 255, 255))
        for part in e["spill"].split("Z"):
            if not part:
                continue
            import re as _re
            ps = [(float(a) * k, float(b) * k) for a, b in _re.findall(r"(-?[\d.]+),(-?[\d.]+)", part)]
            d.line([(ox + x, oy + y) for x, y in ps] + [(ox + ps[0][0], oy + ps[0][1])], fill=(255, 0, 200, 255), width=2)
        d.text((ox - cell // 2 + 6, oy - cell // 2 - 16), f"{name} {','.join(e['reach'])}", fill=(255, 255, 255, 255))
    sheet.save(dir / "forest-ash-contact.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--grounds" in args:
        # Only the board's ground copies, from the committed paintings in art/forest-ash/boards. The sprite pipeline
        # is untouched (running it would rewrite every other picture for no reason).
        print(f"baking the board's ground pictures at s = {GROUND_SATURATION}, tone L* {GROUND_TONE}")
        build_grounds()
        build_sharp_grounds()
        build_classic_ground()
        raise SystemExit(0)
    if "--only" in args:
        one = args[args.index("--only") + 1]
        main(None, only=one)
        main(None, sharp=True, only=one)
        raise SystemExit(0)
    if "--sharp" in args:
        print(f"cutting the sharp set into {SHARP_OUT.relative_to(ROOT)} (the shipped set is not touched)")
        main(None, sharp=True)
        raise SystemExit(0)
    prev = Path(args[args.index("--preview") + 1]) if "--preview" in args else None
    main(prev)
