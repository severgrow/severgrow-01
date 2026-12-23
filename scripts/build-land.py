#!/usr/bin/env python3
"""ONE LAND PER SKIN (owner, 2026-12-22: "a smart way to make tiles from each skins connect to each
other better - more seamless on the board").

Each skin's nine painted tiles are laid out as a patch of 3 x 3 cells that repeats without an edge: its
right side meets its left, its foot meets its top. Inside that patch every border is healed ONCE:

  1. light and colour: a Poisson solve keeps every brush stroke but lets no step stand across a border;
  2. brushwork: whole pieces of the skin's own painting are laid over every corner and every side, and a
     graph cut finds the path between the strokes that shows least. Flowers, skulls and the middle of
     every tile are never touched.

Then the nine tiles are cut out again. The board gives each cell the tile of its place in the 3 x 3
patch (web/src/ui/depth/land.ts), so a tile always meets the neighbours it was healed with. The player
downloads the same number of pictures at the same size as before, and nothing runs in the game.

    python3 scripts/build-land.py [set ...] [--preview DIR]
"""
from __future__ import annotations
import math, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import scipy.ndimage as nd
from PIL import Image
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import breadth_first_order, maximum_flow

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / "web/src/assets/forest-ash/sharp", ROOT / "web/src/assets/land"
GEOMETRY, DATA = ROOT / "web/src/ui/forestAshData.ts", ROOT / "web/src/ui/depth/land-data.ts"
S, SQ3, R = 30.0, math.sqrt(3), 144
U = R / S
SETS = ["forest", "ash", "water", "toxic", "cap", "dune", "sakura", "void"]
W, H, SHIFT = round(4.5 * R), round(3 * SQ3 * R), round(1.5 * SQ3 * R)   # the patch, and how far its next copy to the right drops
BAND = {"forest": 2.8, "dune": 3.4, "sakura": 2.8, "ash": 2.6, "cap": 2.6}      # how deep into each tile the repainted band reaches, in board units (2 unless its painted rim is wider)
OVER = .75      # a tile is cut this much past its hex, so two of them never show a gap
# the tiles with nothing but ground on them: the only ones a piece may be taken from
PLAIN = {"forest": range(1, 10), "ash": [1, 4, 6, 7, 8, 9], "water": range(1, 10), "toxic": [1, 2, 3, 7], "cap": [1, 4, 6, 8, 9],
         "dune": [2, 5, 7, 8, 9], "sakura": [1, 4, 6, 8], "void": [1, 3, 5, 6, 7, 8]}
# WHERE THE THINGS LIE (board units from the hex's centre, and how far each reaches). Only these may keep their
# own paint at a border. A colour alone is not enough: bright sand or a tuft of grass at the rim was taken for a
# thing, kept, and left a crumb of the old border standing.
LIES = {
    "forest": {3: [(-13.5, -12, 10)], 4: [(-13.5, 12.5, 10)], 5: [(11, -11, 12)], 6: [(-11, 10, 11)], 7: [(-11, -12.5, 10)], 8: [(13, 12.5, 11)], 9: [(15.5, -3, 11)]},
    "ash": {1: [(-14, -18, 5)], 2: [(-3, -17, 20)], 3: [(10, -15, 13)], 4: [(8, 18, 11)], 5: [(10, -13, 9)], 6: [(-3, 18, 17)], 7: [(-10, -16, 12)], 9: [(14, 15, 9)]},
    "toxic": {4: [(11, -22, 19)], 5: [(12, 8, 11)], 6: [(-15, 15, 20)], 8: [(5, 8, 17)], 9: [(7, 3, 13)]},
    "cap": {2: [(-7, -27, 20), (-22, -12, 10)], 3: [(9, -12, 13), (18, -8, 9)], 5: [(15, -1, 17), (10, 18, 9)], 6: [(-10, 9, 17)], 7: [(-5, -18, 22), (-20, -6, 10)], 8: [(12, 9, 11), (-3, 16, 10)], 9: [(6, 10, 20), (21, 0, 8), (-10, 18, 9)]},
    "dune": {1: [(-9, -19, 15), (14, 19, 9)], 3: [(12, -15, 15)], 4: [(10, 18, 13)], 5: [(10, 14, 11)], 6: [(-12, 12, 20)], 7: [(8, 18, 13)], 9: [(9, 14, 17)]},
    "sakura": {2: [(-7, -21, 17), (-20, -8, 10)], 3: [(11, -13, 12)], 5: [(-7, -24, 14), (15, -1, 17), (12, 18, 12)], 6: [(-11, 10, 14)], 7: [(-9, -20, 17), (-20, -10, 9)], 8: [(12, 10, 13), (-2, 19, 9)], 9: [(0, 12, 17), (17, 0, 10)]},
}
# what stands on the ground is told by its colour: how far from the skin's own a thing must be
THING = {"forest": .30, "ash": .16, "water": 9, "toxic": .34, "cap": .26, "dune": .24, "sakura": .22, "void": 9}
# how far light may travel to agree with a neighbour (board units): short where the painting has strong lights of its own
REACH = {"forest": 9, "ash": 10, "water": 2.5, "toxic": 3, "cap": 9, "dune": 9, "sakura": 9, "void": 3}
FRINGE = {"forest": .10, "cap": .05, "sakura": .06}      # skins whose grass rises over the edge: how bright a blade must be against its ground

GEO = {m[1]: tuple(map(float, m.groups()[1:])) for m in re.finditer(
    r"'([a-z]+-0\d)': \{ x: (-?[\d.]+), y: (-?[\d.]+), w: ([\d.]+), h: ([\d.]+)", GEOMETRY.read_text())}


def wrap(y, x):
    """Any pixel of the endless land -> its pixel in the patch."""
    k = np.floor_divide(x, W)
    return (y - k * SHIFT) % H, x - k * W


def centre(i):
    """The middle of place i (column i % 3, row i // 3), in patch pixels."""
    c, r = i % 3, i // 3
    return (1.5 * R * c, SQ3 * R * (r + c / 2))


def hex_depth(x, y):
    """How far inside a flat-top hex a point lies, in board units (negative outside)."""
    ax, ay = np.abs(x), np.abs(y)
    return np.minimum(S * SQ3 / 2 - ay, (S - ax) * SQ3 / 2 - ay / 2)


M = round(38 * U)                                   # half the window a tile is handled in
GY, GX = np.mgrid[-M:M, -M:M]
DEPTH_IN = hex_depth((GX + .5) / U, (GY + .5) / U)
CORNER = (DEPTH_IN < 0) & (np.abs(GX) > (S - 3) * U) & (np.abs(GY) < 6 * U)      # past a side corner: nobody's


def tile(name):
    """A painted tile about its hex's middle: straight colour and alpha."""
    x, y, w, h = GEO[name]
    im = Image.open(SRC / f"{name}.webp").convert("RGBA").resize((round(w * U), round(h * U)), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    out = np.zeros((2 * M, 2 * M, 4), np.float32)
    oy, ox = round(y * U) + M, round(x * U) + M
    out[oy:oy + a.shape[0], ox:ox + a.shape[1]] = a
    # colour under the soft edge: the nearest solid paint
    solid = (out[..., 3] > .97) & ~((np.abs(DEPTH_IN) < .9) & name.startswith("toxic"))      # (its painted rim is a dark line)
    idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    out[..., :3] = np.where(solid[..., None], out[..., :3], out[..., :3][tuple(idx)])
    return out


def window(i):
    cx, cy = centre(i)
    return wrap(GY + round(cy), GX + round(cx))


def order(tiles):
    """The arrangement whose borders already agree best (the tiles' own rims, blurred)."""
    side = {}
    for t, art in enumerate(tiles):
        soft = np.stack([nd.gaussian_filter(art[..., c], 2.2 * U) for c in range(3)], -1)
        for d in range(6):
            a = math.radians(30 + 60 * d)
            n = np.array([math.cos(a), math.sin(a)]); along = np.array([-n[1], n[0]])
            p = [n * (S * SQ3 / 2 - 3.5) + along * s for s in np.linspace(-11, 11, 9)]
            side[t, d] = np.array([soft[round(q[1] * U) + M, round(q[0] * U) + M] for q in p])
    opposite = lambda d: (d + 3) % 6
    cost = np.zeros((9, 9, 3))
    for d in range(3):
        for a in range(9):
            for b in range(9):
                cost[a, b, d] = np.abs(side[a, d] - side[b, opposite(d)][::-1]).mean()
    near = []
    for i in range(9):
        cx, cy = centre(i)
        for d in range(3):
            ang = math.radians(30 + 60 * d)
            y, x = wrap(round(cy + math.sin(ang) * SQ3 * R), round(cx + math.cos(ang) * SQ3 * R))
            j = min(range(9), key=lambda k: min(math.hypot(((x - centre(k)[0] + W / 2) % W) - W / 2, ((y - centre(k)[1] + H / 2) % H) - H / 2), 9e9))
            near.append((i, j, d))
    rng, best = np.random.default_rng(5), None
    for _ in range(40):
        p = list(rng.permutation(9)); score = sum(cost[p[i], p[j], d] for i, j, d in near); moved = True
        while moved:
            moved = False
            for a in range(9):
                for b in range(a + 1, 9):
                    q = p[:]; q[a], q[b] = q[b], q[a]
                    s = sum(cost[q[i], q[j], d] for i, j, d in near)
                    if s < score - 1e-9: p, score, moved = q, s, True
        if best is None or score < best[0]: best = (score, p)
    return best[1]


def things_on(art, name, of):
    """The flower, the skull, the rock: whatever is not the colour of its ground."""
    if THING[name] > 1: return np.zeros(art.shape[:2], bool)
    low = np.stack([nd.gaussian_filter(art[..., c], 2.0) for c in range(3)], -1)
    ground = np.median(low[DEPTH_IN > 4], 0)
    # along the line from dark to light the ground itself varies; off that line it does not
    line = ground / (np.linalg.norm(ground) + 1e-9)
    d = low - ground; along = d @ line
    off = np.linalg.norm(d - along[..., None] * line, axis=-1) * 1.6 + np.maximum(along, 0) * .35
    # (a thin bright line along the rim is grass, not a thing)
    m = nd.binary_opening(off > THING[name] * .55, iterations=9 if name == "forest" else 2) & (DEPTH_IN > -9)
    if name == "forest": m = nd.binary_dilation(m, iterations=8) & (off > THING[name] * .3)
    if name == "dune":                                  # a rock is a greyer brown than the sand, never a brighter one
        top = low.max(-1); m |= nd.binary_opening((top - low.min(-1)) / (top + 1e-3) < .66, iterations=2) & (DEPTH_IN > 0)
    here = np.zeros(m.shape, bool)
    for x, y, reach in LIES.get(name, {}).get(of, ()): here |= np.hypot(GX / U - x, GY / U - y) < reach
    return nd.binary_dilation(m, iterations=5) & (here | (DEPTH_IN > 6))


def poisson(img, known, hold=0.0, piece=None):
    """The picture whose strokes are `img`'s inside `known`, with nothing changing anywhere else.
    `hold` keeps every place near its own colour, so a bright cloud cannot darken its whole tile."""
    two = lambda a: np.concatenate([a, np.roll(a, SHIFT, 0)], 1)     # two copies make a plain rectangle that repeats
    im, k = two(img), two(known)
    fy, fx = np.meshgrid(np.fft.fftfreq(im.shape[0]), np.fft.fftfreq(im.shape[1]), indexing="ij")
    lap = 2 * np.cos(2 * np.pi * fy) + 2 * np.cos(2 * np.pi * fx) - 4
    lap = lap - hold
    if not hold: lap[0, 0] = 1
    kx, ky = k & np.roll(k, -1, 1), k & np.roll(k, -1, 0)
    if piece is not None:                              # no step may stand where one piece meets the next
        l = two(piece)
        kx, ky = kx & (l == np.roll(l, -1, 1)), ky & (l == np.roll(l, -1, 0))
    out = np.empty_like(im)
    for c in range(3):
        gx, gy = (np.roll(im[..., c], -1, 1) - im[..., c]) * kx, (np.roll(im[..., c], -1, 0) - im[..., c]) * ky
        div = gx - np.roll(gx, 1, 1) + gy - np.roll(gy, 1, 0)
        f = np.fft.fft2(div - hold * im[..., c]) / lap
        if not hold: f[0, 0] = 0
        u = np.real(np.fft.ifft2(f))
        out[..., c] = u if hold else u + (im[..., c][k].mean() - u[k].mean())
    return out[:, :W]


def cut(old, new, keep_old, keep_new):
    """Where the new piece takes over from the old painting: the path across them that shows least."""
    h, w = keep_old.shape
    diff = np.abs(old - new).sum(-1)
    edge = lambda a, ax: np.abs(np.diff(a, axis=ax)).sum(-1)
    idx = np.arange(h * w).reshape(h, w)
    I, J, C = [], [], []
    for ax in (0, 1):
        lo, hi = (slice(None, -1), slice(None)) if ax == 0 else (slice(None), slice(None, -1)), (slice(1, None), slice(None)) if ax == 0 else (slice(None), slice(1, None))
        c = (diff[lo] + diff[hi]) / (edge(old, ax) + edge(new, ax) + .05)
        c = np.round(np.clip(c, 0, 60) * 400 + 1).astype(np.int32).ravel()
        I += [idx[lo].ravel(), idx[hi].ravel()]; J += [idx[hi].ravel(), idx[lo].ravel()]; C += [c, c]
    src, snk, big = h * w, h * w + 1, 2 ** 28
    o, n = idx[keep_old], idx[keep_new & ~keep_old]
    I += [np.full(len(o), src), n]; J += [o, np.full(len(n), snk)]; C += [np.full(len(o), big), np.full(len(n), big)]
    g = csr_matrix((np.concatenate(C).astype(np.int32), (np.concatenate(I), np.concatenate(J))), shape=(h * w + 2,) * 2)
    rest = (g - maximum_flow(g, src, snk).flow).tocsr()
    rest.data[rest.data < 0] = 0; rest.eliminate_zeros()
    side = np.zeros(h * w + 2, bool); side[breadth_first_order(rest, src, return_predecessors=False)] = True
    return ~side[:h * w].reshape(h, w)


def heal(img, known, thing, tiles, plain, seed, name, everywhere=False):
    """Lay whole pieces of the skin's own painting over every corner and every side."""
    rng = np.random.default_rng(seed)
    P = round(8.6 * U)
    gy, gx = np.mgrid[-P:P, -P:P]
    round_ = np.hypot(gx, gy) < P - 1.5
    # every place a whole piece can be taken from
    source = []
    for t in plain:
        good = (DEPTH_IN > max(1.7, BAND.get(name, 0) - .3)) & (tiles[t][..., 3] > .97) & ~things_on(tiles[t], name, t + 1)
        for lx, ly, reach in LIES.get(name, {}).get(t + 1, ()): good &= np.hypot(GX / U - lx, GY / U - ly) > reach - 1
        fits = nd.distance_transform_edt(good) >= P - 1
        ys, xs = np.nonzero(fits)
        step = (ys % 2 == 0) & (xs % 2 == 0)
        source += [(t, y, x) for y, x in zip(ys[step], xs[step])]
    source = [source[i] for i in rng.permutation(len(source))[:9000]]
    q = 4                                              # compare at every fourth pixel of a softened picture
    soft = {t: np.stack([nd.gaussian_filter(tiles[t][..., c], 1.6) for c in range(3)], -1) for t in plain}
    offs = gy[::q, ::q].ravel(), gx[::q, ::q].ravel()
    bank = np.stack([soft[t][y + offs[0], x + offs[1]] for t, y, x in source]).astype(np.float32)   # n, k, 3
    out, filled, things = img.copy(), known.copy(), thing
    piece = np.zeros(known.shape, int); count = 0
    piece[~known] = -1
    spots = []
    for i in range(9):
        cx, cy = centre(i)
        spots += [(0, cx + math.cos(a) * R, cy + math.sin(a) * R) for a in (0, math.pi / 3)]              # corners
    for i in range(9):
        cx, cy = centre(i)
        spots += [(1, cx + math.cos(a) * R * SQ3 / 2, cy + math.sin(a) * R * SQ3 / 2) for a in map(math.radians, (30, 90, 150))]   # sides
    used = np.zeros(len(source))
    if everywhere:                                     # wherever something is missing, not only along the borders
        spots, left = [], ~known
        while left.any() and len(spots) < 400:
            ys, xs = np.nonzero(left); deep = nd.distance_transform_edt(np.pad(left, 32, mode="wrap"))[32:-32, 32:-32][ys, xs].argmax()
            spots.append((2, xs[deep], ys[deep]))
            left[wrap(gy + ys[deep], gx + xs[deep])] &= ~(np.hypot(gx, gy) < P - 6)
    for kind, x, y in spots:
        x, y = x + rng.uniform(-3, 3), y + rng.uniform(-3, 3)
        at = wrap(gy + round(y), gx + round(x))
        cur, ok, th = out[at], filled[at], things[at]
        lowcur = np.stack([nd.gaussian_filter(cur[..., c], 1.6) for c in range(3)], -1)[::q, ::q].reshape(-1, 3)
        r = np.hypot(gx, gy)[::q, ::q].ravel()
        w = (ok & round_ & ~th)[::q, ::q].ravel() * 1.0 + .06 * (~ok & round_)[::q, ::q].ravel()
        w /= w.sum()
        lift = np.einsum("k,nkc->nc", w, lowcur[None] - bank)
        lift = np.clip(lift, -.05, .05)
        err = np.einsum("k,nkc->n", w, (bank + lift[:, None] - lowcur[None]) ** 2) * (1 + .35 * used)
        n = int(err.argmin()); used[n] += 1
        t, sy, sx = source[n]
        used += np.array([1.0 if (s[0] == t and math.hypot(s[1] - sy, s[2] - sx) < 40) else 0 for s in source])
        new = np.clip(tiles[t][..., :3][sy + gy, sx + gx] + lift[n], 0, 1)
        must_old = ~round_ | (nd.distance_transform_edt(~th) < 2 if th.any() else th)
        must_new = ~ok & round_
        if not must_new.any(): continue
        take = cut(cur, new, must_old & ~must_new, must_new)
        soft_take = nd.gaussian_filter(take.astype(float), 1.1)
        soft_take = np.where(must_new, np.maximum(soft_take, take), soft_take)[..., None]
        res = cur * (1 - soft_take) + new * soft_take
        out[at] = np.where(round_[..., None], res, cur)
        filled[at] = ok | (round_ & take)
        count += 1
        piece[at] = np.where(round_ & take, count, piece[at])
    return out, filled, piece


def build(name, preview=None):
    raw = [tile(f"{name}-0{i}") for i in range(1, 10)]
    place = order(raw)                                # place -> tile
    tiles = [raw[t] for t in place]
    land, seen, known = np.zeros((H, W, 3)), np.zeros((H, W)), np.zeros((H, W), bool)
    depth = np.full((H, W), -9.0)
    spills = []
    for i, art in enumerate(tiles):                   # the ground of every tile
        at = window(i); m = DEPTH_IN > -.6
        ys, xs = at[0][m], at[1][m]
        take = DEPTH_IN[m] > depth[ys, xs]
        land[ys[take], xs[take]] = art[..., :3][m][take]; depth[ys[take], xs[take]] = DEPTH_IN[m][take]
    known = depth > BAND.get(name, 2.0)
    for i, art in enumerate(tiles):                   # what rises over its edge: blades, foam, petals, with their roots
        at = window(i)
        spill = (DEPTH_IN < 0) & (art[..., 3] > .5) & ~CORNER
        if name in FRINGE: spill &= nd.binary_dilation(things_on(art, name, place[i] + 1), iterations=6)
        lab, n = nd.label(spill)
        big = np.isin(lab, 1 + np.nonzero(nd.sum(spill, lab, np.arange(1, n + 1)) > 60)[0]) if n else spill
        # only what truly rises: a corner of the painted rim or a crumb of moss is not a thing
        for k in range(1, n + 1):
            it = lab == k
            if big[it].any() and (GY[it].min() > -8 * U or DEPTH_IN[it].min() > -1.6): big &= ~it
        spills.append(big)
        root = nd.distance_transform_edt(~big) < 4.2 * U if big.any() else big
        keep = big | (root & (DEPTH_IN > .9) & (art[..., 3] > .9) & (art[..., :3].sum(-1) > (1.5 if name == 'water' else 0)))
        ys, xs = at[0][big], at[1][big]
        a = art[..., 3][big][:, None]
        land[ys, xs] = land[ys, xs] * (1 - a) + art[..., :3][big] * a
        known[at[0][keep], at[1][keep]] = True
        # a thing that crosses the border is one thing: its own paint, right through
        whole = things_on(art, name, place[i] + 1) & (art[..., 3] > .9) & ((DEPTH_IN > 0) | big)
        land[at[0][whole], at[1][whole]] = art[..., :3][whole]; known[at[0][whole], at[1][whole]] = True
    before = land.copy()
    # where two tiles meet nothing is known yet: give it the colour next to it first
    idx = nd.distance_transform_edt(~np.pad(known, 64, mode="wrap"), return_distances=False, return_indices=True)[:, 64:-64, 64:-64] - 64
    near = land[idx[0] % H, idx[1] % W]
    even = poisson(np.where(known[..., None], land, near), known, hold=1 / (REACH[name] * U) ** 2)
    thing = np.zeros((H, W), bool)
    for i, art in enumerate(tiles):
        m = things_on(art, name, place[i] + 1) & ((DEPTH_IN > 0) | spills[i]); at = window(i)
        thing[at[0][m], at[1][m]] = True
    known |= thing
    healed, filled, piece = heal(even, known, thing, raw, [t - 1 for t in PLAIN[name]], 7, name)
    healed = np.clip(poisson(healed, filled, 1 / (min(REACH[name], 6) * U) ** 2, piece), 0, 1)
    if not filled.all(): print(name, "left", (~filled).mean())
    shift = nd.gaussian_filter(np.where(known[..., None], even - before, 0), (6, 6, 0), mode="wrap") / np.maximum(nd.gaussian_filter(known.astype(float), 6, mode="wrap"), .05)[..., None]
    # WHAT RISES FROM THE TILE BELOW IS THAT TILE'S: it draws it itself, over this one. Under it this tile keeps
    # plain ground, so a mushroom never leaves a slice of its cap behind on land that stands alone.
    guests = np.zeros((H, W), bool)
    for i in range(9):
        at = window(i); m = nd.binary_dilation(spills[i], iterations=4) & (DEPTH_IN < 1)
        guests[at[0][m], at[1][m]] = True
    whole = healed.copy(); bare = healed
    if guests.any():
        bare, full, piece = heal(healed, ~guests, np.zeros_like(guests), raw, [t - 1 for t in PLAIN[name]], 11, name, everywhere=True)
        bare = np.clip(poisson(bare, full, 1 / (3 * U) ** 2, piece), 0, 1)
    def own(i):
        """The land under place i: plain ground where a NEIGHBOUR's thing rises over it, its own things whole.
        (The ground was once laid under every overhang at once, and its soft rim ran on into the thing's own
        tile: each mushroom, blossom and splash was sliced along the hex's top edge. Owner, 2026-12-22.)"""
        there = np.zeros((H, W), bool)
        for j in range(9):
            if j == i: continue
            at = window(j); m = nd.binary_dilation(spills[j], iterations=9) & (DEPTH_IN < 1)
            there[at[0][m], at[1][m]] = True
        at = window(i)
        near = np.clip(nd.gaussian_filter(there[at].astype(float), 3), 0, 1)[..., None]
        return whole[at] * (1 - near) + bare[at] * near
    # NO LINE BETWEEN TILES (owner, 2026-12-22: "connected with no visible line between"). A soft fold used
    # to be painted along every border here; the numbers count the tiles, the land is one ground.
    OUT.mkdir(parents=True, exist_ok=True); (OUT / "sharp").mkdir(exist_ok=True)
    boxes = {}
    for i, art in enumerate(tiles):
        at = window(i)
        rgb = own(i)
        ground = np.clip((DEPTH_IN + OVER) * U + .5, 0, 1)
        over = np.where(spills[i] | (nd.maximum_filter(spills[i], 3) & (DEPTH_IN < -.6)) & ~CORNER, art[..., 3], 0)
        a = np.maximum(ground, over)
        if name in FRINGE:
            # the blades of the healed land that start inside this tile and reach past its upper sides
            lum = rgb @ np.array([.35, .6, .05])
            tall = np.clip((lum - nd.gaussian_filter(lum, 2.4 * U) - FRINGE[name] * .35) / (FRINGE[name] * .5), 0, 1)
            reach = np.clip(1 - (-DEPTH_IN - 3.2) / 2.2, 0, 1)
            blade = tall * reach * (GY < -6 * U)
            # only what truly grows out of this tile: a blade hanging on by a hair would float beside it
            lab, n = nd.label(nd.binary_opening((blade > .4) | (DEPTH_IN > 0), structure=np.ones((6, 6))))
            blade = np.where(nd.binary_dilation(lab == lab[M, M], iterations=2), blade, 0) * (DEPTH_IN < 0) * (np.abs(GX) < 14.5 * U)
            a = np.maximum(a, blade)
        risen = np.clip(art[..., :3] + shift[at], 0, 1)
        rgb = np.where(((ground < .5) & (over > .02))[..., None], risen, rgb)
        # A thing that rises over the edge is one thing: just inside the hex it must still be the healed land's own paint.
        rim = things_on(art, name, place[i] + 1) & (DEPTH_IN > .3) & (DEPTH_IN < 2.5) & (nd.distance_transform_edt(~spills[i]) < 3 * U if spills[i].any() else False)
        if rim.sum() > 200:
            off = np.abs(rgb - whole[at])[rim].mean()
            assert off < .02, f"{name}-0{place[i] + 1}: sliced along its top edge ({off:.3f})"
        assert (a[CORNER & (DEPTH_IN < -1)] < .3).all(), f"{name}-0{place[i] + 1}: something stands past its side corner"
        ys, xs = np.nonzero(a > .02)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        im = Image.fromarray((np.dstack([rgb, a])[y0:y1, x0:x1] * 255 + .5).astype(np.uint8), "RGBA")
        im.save(OUT / "sharp" / f"{name}-{i}.webp", quality=84, method=6, alpha_quality=88)
        im.resize((max(1, round(im.width * 2 / 3)), max(1, round(im.height * 2 / 3))), Image.LANCZOS).save(OUT / f"{name}-{i}.webp", quality=84, method=6, alpha_quality=88)
        boxes[i] = [round((x0 - M) / U, 3), round((y0 - M) / U, 3), round((x1 - x0) / U, 3), round((y1 - y0) / U, 3)]
    if preview:
        big = lambda a: Image.fromarray((np.clip(np.concatenate([a, np.roll(a, SHIFT, 0)], 1), 0, 1) * 255).astype(np.uint8))
        for tag, a in (("before", before), ("after", healed)): big(a).save(preview / f"land-{name}-{tag}.png")
        big(bare).save(preview / f"land-{name}-bare.png")
    return name, boxes, [int(t) for t in place]


if __name__ == "__main__":
    args = sys.argv[1:]
    preview = Path(args[args.index("--preview") + 1]) if "--preview" in args else None
    names = [a for a in args if a in SETS] or SETS
    with ProcessPoolExecutor(4) as pool:
        done = list(pool.map(build, names, [preview] * len(names)))
    if names == SETS:
        rows = "\n".join(f"  {n}: [{', '.join('[' + ', '.join(f'{v:g}' for v in [p[i] + 1, *b[i]]) + ']' for i in range(9))}]," for n, b, p in done)
        DATA.write_text(f"""// GENERATED by scripts/build-land.py. Do not edit by hand.
// Each skin's nine tiles by their place in the repeating 3 x 3 patch: where the picture lies about its
// hex's centre, as [which painted tile it is (1-9), x, y, width, height] in board units.
export const LAND_TILES = {{
{rows}
}} as const;
""")
    for n, _, p in done: print(n, "places", p)
