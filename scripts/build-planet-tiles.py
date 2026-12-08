"""The planet's tile atlases: each territory set's nine plain tiles, cut to their hex, 3 x 3.

Usage: python3 scripts/build-planet-tiles.py [--live]   (after scripts/build-forest-ash.py; --live also
rewrites the live site's frozen planet-all.webp)

Reads the exported sprites (web/src/assets/forest-ash/<set>-0N.webp) and their placements
(web/src/ui/forestAshData.ts) and writes web/src/assets/forest-ash/planet-<set>.webp: a 3 x 3 atlas of
CELL px tiles in the top-left of a SIZE x SIZE picture, each tile's flat-top hex centred in its cell with its circumradius = CELL / 2
(points touching the cell's left and right sides). Outside the hex is transparent: the ground pass
draws each tile only inside its own cell.

THE OVERHANG (owner, 2026-12-03: "try to respect the tiles spills even on the planet"). A ground tile
whose art rises over its hex (a traced `spill` in forestAshData.ts) also gets a slot in
planet-spill-8.webp: the part of its picture OUTSIDE the hex, in a box of board units SPILL_BOX
around the hex centre. sphere/renderer.ts lays it over the tiles above, after the ground, southern
tiles over northern ones (the board's "lower rows over upper rows"). The slots and the box are
written to web/src/ui/planetSpillData.ts. Wherever skins are on (live since 0.9): a planet without skins has no overhang atlas.
"""

from __future__ import annotations

import math
from typing import Callable
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "web" / "src" / "assets" / "forest-ash"
DATA = ROOT / "web" / "src" / "ui" / "forestAshData.ts"
S = 30.0
CELL = 160
SIZE = 512  # power of two: WebGL 1 mipmaps it, so a zoomed-out planet never shimmers
SETS = ("forest", "ash", "water", "toxic", "cap", "dune", "sakura", "void")
# The live site's atlas keeps the first four sets in a 2 x 2 grid (1024 px), unchanged. The /test atlas
# (owner, 2026-12-03: Cap, Dune, Sakura and Void replace Kingdom and Dungeon) holds all eight in a
# 4 x 2 grid (2048 x 1024, power of two); sphere/renderer.ts reads the grid from the texture's size.
# The ground atlas is cut at the hex; the overhang has its own atlas. HOMES (owner, 2026-12-03: "13 okay
# let's do it", reversing "no home on the planet"): each player's main tile wears its set's home
# picture, from a third atlas of its own (home_atlas below).
LIVE_SETS = 4
# The overhang slot: board units x -48..48, y -48..0 (hex centre at 0, y down), at the ground atlas's
# scale (80 px per 30 units), so 256 x 128 px; 4 x 4 slots in a 1024 x 512 picture (power of two).
SPILL_BOX = (-48.0, 48.0, -48.0, 0.0)
SPILL_CELL = (256, 128)
SPILL_GRID = (4, 4)
EDGE = 1.3  # board units of soft sprite rim dropped past the hex line (~3.5 px)
BRIDGE = 4.0  # how near real overhang the hex's own edge art is kept, board units
BRIDGE_IN = 2.5  # how far inside the side that bridge reaches, board units
MIN_RISE = 3.0  # art must reach this far past its hex side to be an overhang (hairlines reach <= 2.9), board units
MIN_PIXELS = 50  # ...and be at least this many atlas pixels
SPILL_DATA = ROOT / "web" / "src" / "ui" / "planetSpillData.ts"
HOME_DATA = ROOT / "web" / "src" / "ui" / "planetHomeData.ts"
# THE ART'S OWN EDGE SHADING IS LIFTED ON THE PLANET (owner, 2026-12-03: "connected tiles connect"). The
# sheets darken each picture toward its sides (Garden, Volcano, Ocean 10-15%, Toxic nearly 40%): on the
# board that frames a tile, on the planet it read as a faint seam inside one territory. Per set, the
# mean brightness at each depth from the side is measured over its nine pictures and the last
# EDGE_LIFT board units are brought up to the brightness just inside them (never darkened, at most
# LIFT_MAX). The board's own pictures are untouched.
EDGE_LIFT = 5.6  # board units (~15 atlas px)
LIFT_REF = (5.6, 8.3)  # the band whose brightness the edge is lifted to, board units deep
LIFT_MAX = 1.35


def placements() -> dict[str, tuple[float, float, float, float]]:
    out = {}
    for m in re.finditer(r"'([a-z]+-\d\d)': \{ x: (-?[\d.]+), y: (-?[\d.]+), w: ([\d.]+), h: ([\d.]+)", DATA.read_text()):
        out[m.group(1)] = tuple(float(v) for v in m.groups()[1:])
    return out


def spilling() -> list[str]:
    """Ground tiles with a traced overhang, in set order then picture order."""
    text = DATA.read_text()
    out = []
    for name in SETS:
        for i in range(9):
            key = f"{name}-0{i + 1}"
            m = re.search(r"'%s': \{[^}]*reach: \[([^\]]*)\]" % key, text)
            if m and m.group(1).strip():
                out.append(key)
    return out


def hex_sdf(bx: np.ndarray, by: np.ndarray, radius: float = S) -> np.ndarray:
    """Board units outside a flat-top hex of this circumradius (negative inside), by its apothems."""
    apothem = math.sqrt(3) / 2 * radius
    return np.maximum(np.abs(by) - apothem, (math.sqrt(3) * np.abs(bx) + np.abs(by)) / 2 - apothem)


def components(mask: np.ndarray) -> list[np.ndarray]:
    """The 8-connected pieces of a small boolean mask, each as its own mask."""
    seen = np.zeros(mask.shape, bool)
    h, w = mask.shape
    out = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        piece = np.zeros(mask.shape, bool)
        stack = [(y0, x0)]
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            piece[y, x] = True
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        out.append(piece)
    return out


def fill_from_solid(rgba: np.ndarray, solid: np.ndarray) -> np.ndarray:
    """Every pixel's colour from the nearest SOLID art, grown outward ring by ring (opaque RGB).

    A planet tile is drawn by sampling its picture, and a picture's transparent surround (or a soft
    rim) holds no colour worth sampling: zoomed out, mipmaps would blend it in as a dark contour, and
    any sample past the art reads as blocks. Filled, every texel is the art's own colour.
    """
    rgb = rgba[..., :3].astype(np.float64)
    known = solid.copy()
    acc = rgb * known[..., None]
    weight = known.astype(np.float64)
    for _ in range(max(rgb.shape[:2])):
        if known.all():
            break
        pad_a = np.pad(acc, ((1, 1), (1, 1), (0, 0)), mode="edge")
        pad_w = np.pad(weight, 1, mode="edge")
        h, w = known.shape
        sum_a = sum(pad_a[dy:dy + h, dx:dx + w] for dy in range(3) for dx in range(3))
        sum_w = sum(pad_w[dy:dy + h, dx:dx + w] for dy in range(3) for dx in range(3))
        grow = ~known & (sum_w > 0)
        rgb[grow] = sum_a[grow] / sum_w[grow][:, None]
        known = known | grow
        acc = rgb * known[..., None]
        weight = known.astype(np.float64)
    return rgb.round().clip(0, 255).astype(np.uint8)


def spill_atlas(place: dict[str, tuple[float, float, float, float]], lifts: dict[str, Callable[[np.ndarray], np.ndarray]]) -> list[str]:
    """planet-spill-8.webp and planetSpillData.ts: each overhanging tile's art that RISES over its hex.

    Only real rising art counts (owner, 2026-12-03: "everything has to look beautiful"): a piece of
    art outside the hex is kept only when it reaches at least MIN_RISE board units past the side. A
    hairline the sheet's painting leaves along a slanted side is not an overhang; on the planet it
    read as a broken dark line between two tiles. A tile whose art only grazes its sides gets no slot.
    Near what is kept, the slot also keeps the tile's own art from BRIDGE_IN units inside the side, so
    the overhang grows out of its tile without a step, and its edges are feathered.
    """
    candidates = spilling()
    cw, ch = SPILL_CELL
    gx, gy = SPILL_GRID
    x0, x1, y0, y1 = SPILL_BOX
    k = cw / (x1 - x0)
    assert abs(k - ch / (y1 - y0)) < 1e-9 and abs(k - (CELL / 2) / S) < 1e-9
    yy, xx = np.mgrid[0:ch, 0:cw]
    sdf = hex_sdf((xx + 0.5) / k + x0, (yy + 0.5) / k + y0)
    cells: list[tuple[str, np.ndarray]] = []
    for key in candidates:
        x, y, w, h = place[key]
        src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
        cell = Image.new("RGBA", (cw, ch))
        cell.alpha_composite(src, (round((x - x0) * k), round((y - y0) * k)))
        a = np.asarray(cell).astype(np.float32)
        pieces = [piece for piece in components((a[..., 3] > 25) & (sdf > EDGE))
                  if sdf[piece].max() >= MIN_RISE and piece.sum() >= MIN_PIXELS]
        if not pieces:
            continue
        kept = Image.fromarray((np.logical_or.reduce(pieces)).astype(np.uint8) * 255, "L")
        near = kept.filter(ImageFilter.MaxFilter(2 * round(BRIDGE * k) + 1)).filter(ImageFilter.GaussianBlur(k * 0.6))
        feather = np.clip((sdf + BRIDGE_IN) / 1.0, 0.0, 1.0)  # one board unit of fade at the inner end
        a[..., 3] *= np.asarray(near).astype(np.float32) / 255.0 * feather
        # The bridge carries the ground's edge lift, eased out over a board unit past the side, so the
        # overhang meets its lifted tile without a step.
        lift = lifts[key.rsplit("-", 1)[0]](-sdf)
        lift = 1.0 + (lift - 1.0) * np.clip(1.0 - sdf, 0.0, 1.0)
        a[..., :3] = (a[..., :3] * lift[..., None]).clip(0, 255)
        cells.append((key, a))
    keys = [key for key, _ in cells]
    assert len(keys) <= gx * gy, f"{len(keys)} overhanging tiles, {gx * gy} slots"
    atlas = Image.new("RGBA", (cw * gx, ch * gy))
    for slot, (key, a) in enumerate(cells):
        atlas.alpha_composite(Image.fromarray(a.round().clip(0, 255).astype(np.uint8), "RGBA"), ((slot % gx) * cw, (slot // gx) * ch))
    atlas.save(ART / "planet-spill-8.webp", "WEBP", quality=88, method=6)
    slots = ", ".join(f"'{key}': {i}" for i, key in enumerate(keys))
    SPILL_DATA.write_text(f"""// GENERATED by scripts/build-planet-tiles.py — do not edit by hand.
// The planet's overhang atlas (planet-spill-8.webp, wherever skins are on): which ground tile wears which slot,
// and the box of board units (hex centre at 0, circumradius 30, y down) every slot covers. Only art
// that rises at least {MIN_RISE:g} board units past its hex is an overhang here.
export const PLANET_SPILL_BOX = {{ x0: {x0}, x1: {x1}, y0: {y0}, y1: {y1} }} as const;
export const PLANET_SPILL_GRID = [{gx}, {gy}] as const;
export const PLANET_SPILL_MIN_RISE = {MIN_RISE};
export const PLANET_SPILL_SLOTS: Readonly<Record<string, number>> = {{ {slots} }};
""")
    return keys


HOMES = {"forest": "home-tree", "ash": "home-volcano", "water": "home-whirlpool", "toxic": "home-reactor",
         "cap": "home-cap", "dune": "home-dune", "sakura": "home-sakura", "void": "home-void"}
# The home slot: board units x -48..48, y -60..36 (hex centre 0, y down), at the ground atlas's scale
# (80 px per 30 units): 256 x 256 px, 4 x 2 slots in a 1024 x 512 picture (power of two).
HOME_BOX = (-48.0, 48.0, -60.0, 36.0)
HOME_CELL = 256
HOME_GRID = (4, 2)
HOME_EDGE_FADE = 1.2  # board units: the home's own hex fades in from its sides, so the tile's outline shows


def home_atlas(lifts: dict[str, Callable[[np.ndarray], np.ndarray]]) -> None:
    """planet-homes-8.webp: each set's home picture, laid over its tile on the planet.

    Inside the hex the picture is solid (its soft rim filled from its own art, as the ground is),
    lifted at the sides like its set's ground, and eased in over HOME_EDGE_FADE from the sides so the
    tile's black outline and its neighbours meet it exactly as any other tile. Outside the hex only art
    that really rises is kept (the overhang's own rule, MIN_RISE), bridged into the tile and feathered.
    """
    x0, x1, y0, y1 = HOME_BOX
    k = HOME_CELL / (x1 - x0)
    assert abs(k - HOME_CELL / (y1 - y0)) < 1e-9 and abs(k - (CELL / 2) / S) < 1e-9
    yy, xx = np.mgrid[0:HOME_CELL, 0:HOME_CELL]
    sdf = hex_sdf((xx + 0.5) / k + x0, (yy + 0.5) / k + y0)
    inside = sdf <= 0
    gx, gy = HOME_GRID
    atlas = Image.new("RGBA", (HOME_CELL * gx, HOME_CELL * gy))
    text = DATA.read_text()
    for slot, name in enumerate(SETS):
        key = HOMES[name]
        m = re.search(r"'%s': \{ x: (-?[\d.]+), y: (-?[\d.]+), w: ([\d.]+), h: ([\d.]+)" % key, text)
        x, y, w, h = (float(v) for v in m.groups())
        src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
        cell = Image.new("RGBA", (HOME_CELL, HOME_CELL))
        cell.alpha_composite(src, (round((x - x0) * k), round((y - y0) * k)))
        a = np.asarray(cell).astype(np.float32)
        filled = fill_from_solid(a.astype(np.uint8), (a[..., 3] > 200) & inside).astype(np.float32)
        pieces = [piece for piece in components((a[..., 3] > 25) & (sdf > EDGE))
                  if sdf[piece].max() >= MIN_RISE and piece.sum() >= MIN_PIXELS]
        kept = np.logical_or.reduce(pieces) if pieces else np.zeros(sdf.shape, bool)
        near = np.asarray(Image.fromarray(kept.astype(np.uint8) * 255, "L")
                          .filter(ImageFilter.MaxFilter(2 * round(BRIDGE * k) + 1))
                          .filter(ImageFilter.GaussianBlur(k * 0.6))).astype(np.float32) / 255.0
        rising = a[..., 3] / 255.0 * near * np.clip((sdf + BRIDGE_IN) / 1.0, 0.0, 1.0)
        hexed = np.clip(-sdf / HOME_EDGE_FADE, 0.0, 1.0)
        alpha = np.maximum(hexed, rising)
        # Inside the hex the filled picture; where art rises over a side, the art's own colour.
        rgb = np.where((inside & ~(near > 0.5))[..., None], filled[..., :3], a[..., :3])
        lift = lifts[name](-sdf)
        lift = 1.0 + (lift - 1.0) * np.clip(1.0 - sdf, 0.0, 1.0)
        rgb = (rgb * lift[..., None]).clip(0, 255)
        out = np.dstack([rgb, alpha * 255.0]).round().clip(0, 255).astype(np.uint8)
        atlas.alpha_composite(Image.fromarray(out, "RGBA"), ((slot % gx) * HOME_CELL, (slot // gx) * HOME_CELL))
    atlas.save(ART / "planet-homes-8.webp", "WEBP", quality=88, method=6)
    HOME_DATA.write_text(f"""// GENERATED by scripts/build-planet-tiles.py — do not edit by hand.
// The planet's home atlas (planet-homes-8.webp, wherever skins are on): one slot per set, in PLANET_TILE_SETS
// order, each covering this box of board units (hex centre at 0, circumradius 30, y down).
export const PLANET_HOME_BOX = {{ x0: {x0}, x1: {x1}, y0: {y0}, y1: {y1} }} as const;
export const PLANET_HOME_GRID = [{gx}, {gy}] as const;
""")


def cell_depth() -> np.ndarray:
    """Each ground-cell pixel's depth inside its hexagon, in board units (negative outside)."""
    k = (CELL / 2) / S
    yy, xx = np.mgrid[0:CELL, 0:CELL]
    return -hex_sdf((xx + 0.5 - CELL / 2) / k, (yy + 0.5 - CELL / 2) / k)


def edge_lift(cells: list[np.ndarray]) -> Callable[[np.ndarray], np.ndarray]:
    """The gain, by depth in board units, that lifts a set's own edge shading (EDGE_LIFT)."""
    depth = cell_depth()
    lum = np.mean([c[..., :3].astype(np.float64) @ [0.3, 0.59, 0.11] for c in cells], axis=0)
    ref = lum[(depth >= LIFT_REF[0]) & (depth < LIFT_REF[1])].mean()
    steps = np.arange(0.0, EDGE_LIFT + 0.25, 0.25)
    gains = []
    for d in steps:
        band = (depth >= d - 0.4) & (depth < d + 0.4)
        gains.append(np.clip(ref / max(lum[band].mean(), 1.0), 1.0, LIFT_MAX))
    gains = np.asarray(gains)
    # Eased back to 1 at EDGE_LIFT, so the lift has no edge of its own.
    gains = 1.0 + (gains - 1.0) * (1.0 - np.clip(steps / EDGE_LIFT, 0.0, 1.0) ** 2)

    def gain(d: np.ndarray) -> np.ndarray:
        return np.interp(np.clip(d, 0.0, EDGE_LIFT), steps, gains)
    return gain


def lifted(rgb: np.ndarray, gain: np.ndarray) -> np.ndarray:
    return (rgb.astype(np.float64) * gain[..., None]).round().clip(0, 255).astype(np.uint8)


def hex_mask(size: int) -> np.ndarray:
    yy, xx = np.mgrid[0:size, 0:size]
    c = size / 2.0
    r = size / 2.0
    x = np.abs(xx + 0.5 - c)
    y = np.abs(yy + 0.5 - c)
    return ((y <= math.sqrt(3) / 2 * r) & (math.sqrt(3) * x + y <= math.sqrt(3) * r)).astype(np.float32)


def set_lifts() -> dict[str, Callable[[np.ndarray], np.ndarray]]:
    """Each set's edge lift, measured exactly as main() measures it (for --homes alone)."""
    place = placements()
    k = (CELL / 2) / S
    mask = hex_mask(CELL)
    out = {}
    for name in SETS:
        filled = []
        for i in range(9):
            key = f"{name}-0{i + 1}"
            x, y, w, h = place[key]
            src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
            cell = Image.new("RGBA", (CELL, CELL))
            cell.alpha_composite(src, (round(CELL / 2 + x * k), round(CELL / 2 + y * k)))
            a = np.asarray(cell)
            filled.append(fill_from_solid(a, (a[..., 3] > 200) & (mask > 0)))
        out[name] = edge_lift(filled)
    return out


def main() -> None:
    if "--homes" in sys.argv:
        home_atlas(set_lifts())
        print("  planet-homes-8.webp")
        return
    place = placements()
    k = (CELL / 2) / S  # px per board unit
    mask = hex_mask(CELL)
    combined = Image.new("RGBA", (SIZE * 2, SIZE * 2))
    wide = Image.new("RGBA", (SIZE * 4, SIZE * 2))
    lifts: dict[str, Callable[[np.ndarray], np.ndarray]] = {}
    depth = cell_depth()
    for skin_index, name in enumerate(SETS):
        atlas = Image.new("RGBA", (SIZE, SIZE))
        filled: list[np.ndarray] = []
        for i in range(9):
            key = f"{name}-0{i + 1}"
            x, y, w, h = place[key]
            src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
            cell = Image.new("RGBA", (CELL, CELL))
            cell.alpha_composite(src, (round(CELL / 2 + x * k), round(CELL / 2 + y * k)))
            a = np.asarray(cell)
            # Solid art inside the hex (its soft rim is not), then every texel filled from it: the
            # planet samples a full, opaque picture with no contour to blend in (fill_from_solid).
            filled.append(fill_from_solid(a, (a[..., 3] > 200) & (mask > 0)))
        lifts[name] = edge_lift(filled)
        for i, rgb in enumerate(filled):
            rgb = lifted(rgb, lifts[name](depth))
            atlas.paste(Image.fromarray(rgb, "RGB").convert("RGBA"), ((i % 3) * CELL, (i // 3) * CELL))
        # The slot's spare margin repeats its last row and column, so mipmaps never blend in black.
        used = np.asarray(atlas)[:3 * CELL, :3 * CELL]
        pad = SIZE - 3 * CELL
        atlas = Image.fromarray(np.pad(used, ((0, pad), (0, pad), (0, 0)), mode="edge"), "RGBA")
        atlas.convert("RGB").save(ART / f"planet-{name}.webp", "WEBP", quality=84, method=6)
        if skin_index < LIVE_SETS:
            combined.alpha_composite(atlas, ((skin_index % 2) * SIZE, (skin_index // 2) * SIZE))
        wide.alpha_composite(atlas, ((skin_index % 4) * SIZE, (skin_index // 4) * SIZE))
        print(f"  planet-{name}.webp")
    # THE LIVE ATLAS IS FROZEN: what futasaku.com shows changes only by a deliberate promote, so this
    # file is rewritten only when asked (--live).
    if "--live" in sys.argv:
        combined.convert("RGB").save(ART / "planet-all.webp", "WEBP", quality=84, method=6)
        print("  planet-all.webp")
    wide.convert("RGB").save(ART / "planet-all-8.webp", "WEBP", quality=84, method=6)
    print("  planet-all-8.webp")
    keys = spill_atlas(place, lifts)
    print(f"  planet-spill-8.webp: {len(keys)} overhanging tiles ({', '.join(keys)})")
    home_atlas(lifts)
    print("  planet-homes-8.webp")


if __name__ == "__main__":
    main()
