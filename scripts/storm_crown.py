"""The sandstorm's crown (Dune's home), made whole (owner, 2026-12-22: "the top of the storm looks
fractured and not really smooth").

The sheet paints loose rings of dust round the crown on a near-black ground. Cut free of that ground
they were scraps with holes between them. Here the painter's crown is kept, the black gaps inside it are
filled with its own sand dragged along the spin, the loose rings go, and soft tapering wisps leave
the rim the way the storm turns. Deterministic: same sheet, same crown.
"""

from __future__ import annotations

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

# The storm on the dune sheet: its box (x0, y0, x1, y1), and the crown's outline inside it.
BOX = (1480, 340, 1863, 760)
OUTLINE = [(57, 172), (59, 155), (70, 137), (90, 120), (118, 102), (149, 85), (182, 72), (215, 63), (246, 59), (274, 64), (298, 78),
           (316, 98), (327, 121), (329, 146), (322, 166), (308, 181), (288, 193), (268, 200), (252, 203), (240, 170), (130, 170), (122, 213), (104, 210), (82, 199), (66, 188)]
CENTRE, RX, RY, TILT = (192, 137), 137.0, 72.0, -.10
SPIN_T, SPIN_R = 2400, 480        # the unrolled crown: angle x radius


def _smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _ring_noise(rng, turns, bands, shape):
    """Noise that closes on itself round the crown."""
    g = rng.random((bands + 3, turns))
    g = np.concatenate([g, g[:, :3]], 1)
    yy = np.linspace(0, bands, shape[0])[:, None] * np.ones((1, shape[1]))
    xx = np.linspace(0, turns, shape[1], endpoint=False)[None] * np.ones((shape[0], 1))
    return nd.map_coordinates(g, [yy, xx], order=3, mode="nearest")


def crown(rgb: np.ndarray, scale: int = 3) -> tuple[np.ndarray, np.ndarray]:
    """The storm's box of the sheet (0..1 rgb) -> (its picture with the crown whole, how much of the
    crown lies on each pixel). Both at the sheet's own size."""
    H, W = rgb.shape[:2]
    h, w = H * scale, W * scale
    big = np.asarray(Image.fromarray((rgb * 255 + .5).astype(np.uint8)).resize((w, h), Image.LANCZOS)).astype(float) / 255
    im = Image.new("L", (w, h), 0)
    ImageDraw.Draw(im).polygon([(x * scale, y * scale) for x, y in OUTLINE], fill=255)
    shape = nd.gaussian_filter(np.asarray(im).astype(float) / 255, 5 * scale) > .5     # the outline, rounded

    # unroll round the crown's centre: rows are the radius, columns the angle
    ang = np.linspace(-np.pi, np.pi, SPIN_T, endpoint=False)
    rad = np.linspace(0, 1.6, SPIN_R)
    rr, aa = np.meshgrid(rad, ang, indexing="ij")
    c, s = np.cos(TILT), np.sin(TILT)
    ex, ey = rr * np.cos(aa) * RX, rr * np.sin(aa) * RY
    px, py = (CENTRE[0] + ex * c - ey * s) * scale, (CENTRE[1] + ex * s + ey * c) * scale
    at = lambda f, o=1: nd.map_coordinates(f, [py, px], order=o, mode="nearest")
    paint = np.stack([at(big[..., i]) for i in range(3)], -1)
    body = at(shape.astype(float)) > .5

    # sand, against the sheet's near-black: anything too dark or too grey to be sand is a gap
    # (near the rim only: deeper in, the shade under the crown is dark on purpose)
    near = _smooth(rr, .70, .82) * (1 - _smooth(np.sin(aa), .50, .72))
    sand = 1 - near * (1 - _smooth(paint[..., 0] - paint[..., 2] * .55, .44, .60))
    rim = np.where(body.any(0), SPIN_R - 1 - np.argmax(body[::-1], 0), 0)
    rim = nd.gaussian_filter1d(rim.astype(float), 14, mode="wrap")
    row = np.arange(SPIN_R)[:, None]
    inside = row < rim[None] - 5
    ok = nd.minimum_filter(sand, (9, 21), mode=("nearest", "wrap")) ** 4 * inside
    acc, wgt = np.zeros_like(paint), np.full(paint.shape[:2], 1e-14)
    for st, sr, k in ((14, 1.5, 1.0), (60, 3, .05), (170, 7, .002), (420, 24, .00005)):
        blur = lambda f: nd.gaussian_filter(f, (sr, st), mode=("nearest", "wrap"))
        g = blur(ok)
        acc += k * np.stack([blur(paint[..., i] * ok) for i in range(3)], -1)
        wgt += k * g
    drag = acc / wgt[..., None]

    rng = np.random.default_rng(7)
    out = np.clip((row - rim[None]) / SPIN_R * 1.6, 0, None)          # how far past the rim, in radii
    lean = np.round(out * 900).astype(int)                            # wisps trail behind the turn
    trail = lambda f: np.take_along_axis(f, (np.arange(SPIN_T)[None] - lean) % SPIN_T, 1)
    grain = trail(_ring_noise(rng, 34, 90, rr.shape) * .6 + _ring_noise(rng, 90, 170, rr.shape) * .4)
    reach = trail(_ring_noise(rng, 23, 4, rr.shape) * .72 + _ring_noise(rng, 61, 8, rr.shape) * .38)
    # the far side and the left throw the longest wisps; the near side, under the crown, almost none
    # The unrolled angle of screen-up is -90 degrees.
    long = .045 + .24 * _smooth(-np.sin(aa), -.35, .55) * (.70 + .30 * np.cos(aa + 2.6))
    wisp = _smooth(reach - .17 - out / long * .55, 0, .36)
    a = np.where(row < rim[None], 1.0, wisp)
    soft = nd.gaussian_filter(a, (1.6, 5), mode=("nearest", "wrap"))
    fill = 1 - nd.gaussian_filter(ok, (1.5, 4), mode=("nearest", "wrap"))
    col = paint * (1 - fill[..., None]) + drag * (1 + (grain - .5) * .46)[..., None] * fill[..., None]
    thin = np.clip(out / .22, 0, 1)
    col = col * (1 + .10 * thin * np.clip(-np.cos(aa), -1, 1))[..., None]

    # roll it back
    yy, xx = np.mgrid[0:h, 0:w]
    dx, dy = (xx + .5) / scale - CENTRE[0], (yy + .5) / scale - CENTRE[1]
    ux, uy = (dx * c + dy * s) / RX, (-dx * s + dy * c) / RY
    r = np.hypot(ux, uy) / 1.6 * (SPIN_R - 1)
    t = ((np.arctan2(uy, ux) + np.pi) / (2 * np.pi) * SPIN_T) % SPIN_T
    back = lambda f, o: nd.map_coordinates(np.concatenate([f, f[:, :2]], 1), [r, t], order=o, mode="nearest", prefilter=o > 1)
    al = np.clip(back(soft, 1), 0, 1) * (r < SPIN_R - 2)
    new = np.stack([back(col[..., i], 1) for i in range(3)], -1)
    # the painter's own pixels stay exactly as they are wherever the crown was whole
    keep = np.clip(back(1 - fill, 1), 0, 1)
    keep = np.where(shape, keep, 0)
    new = new * (1 - keep[..., None]) + big * keep[..., None]
    small = lambda f: f.reshape(H, scale, W, scale, -1).mean((1, 3))
    al1 = small(al[..., None])
    return np.clip(small(new * al[..., None]) / np.maximum(al1, 1e-4), 0, 1), al1[..., 0]


# The painted hex under the storm, corner by corner inside BOX (drawn a little squat, a little askew).
HEX = [(20, 272), (96, 404.5), (264.5, 405.5), (343, 278), (264, 143), (98, 143)]


def mend(sheet: np.ndarray, rgba: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The keyed dune sheet (0..255 rgba) with its storm made whole, and the crown alone on an empty
    sheet of the same size. `sheet` is the painting itself."""
    x0, y0, x1, y1 = BOX
    rgb = sheet[y0:y1, x0:x1].astype(float) / 255
    top, a = crown(rgb)
    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    # the sky inside the hex, without the ends of the loose rings: the clear sky below them, mirrored up
    turn = 236.0
    up = np.clip(turn - yy, 0, None)
    sky = np.stack([nd.map_coordinates(rgb[..., i], [np.where(yy < turn, turn + up * .35, yy), xx], order=1, mode="nearest") for i in range(3)], -1)
    sky = sky * (1 - .16 * np.clip(up / 90, 0, 1))[..., None]
    away = _smooth(np.abs(xx - 183.0), 58, 74) * (1 - _smooth(yy, 222, 236))        # clear of the funnel
    clean = rgb * (1 - away[..., None]) + sky * away[..., None]
    # the hex, and four pixels of its own sand past every edge (the caller cuts it to the exact hex)
    im = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(im).polygon([(x * 4, y * 4) for x, y in HEX], fill=255)
    core = nd.binary_erosion(np.asarray(im.resize((w, h), Image.BOX)) > 250, iterations=3)
    past, near = nd.distance_transform_edt(~core, return_indices=True)
    clean = np.where(core[..., None], clean, clean[tuple(near)])
    under = np.clip(7.5 - past, 0, 1)
    out = rgba.copy()
    al = a + under * (1 - a)
    col = (top * a[..., None] + clean * (under * (1 - a))[..., None]) / np.maximum(al, 1e-4)[..., None]
    mine = yy >= 14                                   # the box's first rows still hold the tile above
    out[y0:y1, x0:x1, :3][mine] = np.clip(col * 255, 0, 255)[mine]
    out[y0:y1, x0:x1, 3][mine] = np.clip(al * 255, 0, 255)[mine]
    alone = np.zeros_like(out)
    alone[y0:y1, x0:x1, :4] = np.dstack([top * 255, a * 255])
    return out, alone


if __name__ == "__main__":
    import sys
    from pathlib import Path
    src = Path(__file__).resolve().parents[1] / "art/forest-ash/source/dune.webp"
    a = np.asarray(Image.open(src).convert("RGB")).astype(float)[BOX[1]:BOX[3], BOX[0]:BOX[2]] / 255
    rgb, al = crown(a)
    tiles = [np.clip(rgb * al[..., None] + np.array(bg) * (1 - al[..., None]), 0, 1) for bg in ((.09, .10, .11), (.45, .30, .16))]
    im = Image.fromarray((np.concatenate(tiles, 1) * 255).astype(np.uint8))
    im.resize((im.width * 5 // 2, im.height * 5 // 2), Image.LANCZOS).save(sys.argv[1])
