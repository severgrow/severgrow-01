"""The planet's tile atlases: each territory set's nine plain tiles, cut to their hex, 3 x 3.

Usage: python3 scripts/build-planet-tiles.py   (after scripts/build-forest-ash.py)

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
written to web/src/ui/planetSpillData.ts. /test only: the live planet has no overhang atlas.
"""

from __future__ import annotations

import math
import re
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
# No home is ever on the planet. The ground atlas is cut at the hex; the overhang has its own atlas.
LIVE_SETS = 4
# The overhang slot: board units x -48..48, y -48..0 (hex centre at 0, y down), at the ground atlas's
# scale (80 px per 30 units), so 256 x 128 px; 4 x 4 slots in a 1024 x 512 picture (power of two).
SPILL_BOX = (-48.0, 48.0, -48.0, 0.0)
SPILL_CELL = (256, 128)
SPILL_GRID = (4, 4)
EDGE = 1.3  # board units of soft sprite rim dropped past the hex line (~3.5 px)
BRIDGE = 4.0  # how near real overhang the hex's own edge art is kept, board units
BRIDGE_IN = 2.5  # how far inside the side that bridge reaches, board units (past the planet's seam)
SPILL_DATA = ROOT / "web" / "src" / "ui" / "planetSpillData.ts"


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


def spill_atlas(place: dict[str, tuple[float, float, float, float]]) -> list[str]:
    """planet-spill-8.webp and planetSpillData.ts: each overhanging tile's art outside its hex."""
    keys = spilling()
    cw, ch = SPILL_CELL
    gx, gy = SPILL_GRID
    assert len(keys) <= gx * gy, f"{len(keys)} overhanging tiles, {gx * gy} slots"
    x0, x1, y0, y1 = SPILL_BOX
    k = cw / (x1 - x0)
    assert abs(k - ch / (y1 - y0)) < 1e-9 and abs(k - (CELL / 2) / S) < 1e-9
    # Board coordinates of every slot pixel's centre; keep only what lies outside the flat-top hex,
    # grown by EDGE board units: the sprite's own soft rim sits just past the hex line, and on the
    # planet it would read as a dark seam along every upper edge (the ground pass draws the hex).
    yy, xx = np.mgrid[0:ch, 0:cw]
    bx = (xx + 0.5) / k + x0
    by = (yy + 0.5) / k + y0
    def within(radius: float) -> np.ndarray:
        return (np.abs(by) <= math.sqrt(3) / 2 * radius) & (math.sqrt(3) * np.abs(bx) + np.abs(by) <= math.sqrt(3) * radius)
    outside = ~within(S + EDGE * 2 / math.sqrt(3))  # past the hex grown by EDGE (as an apothem)
    # WHERE ART REALLY RISES, IT BRIDGES ITS OWN EDGE: the planet draws a dark seam along every tile
    # side, and the art crossing it must hide it as on the board. So near real overhang (within
    # BRIDGE units of it) the slot keeps everything down to BRIDGE_IN units inside the side, the soft
    # rim included: the same art the ground pass shows there, at the same scale, so it joins seamlessly.
    atlas = Image.new("RGBA", (cw * gx, ch * gy))
    for slot, key in enumerate(keys):
        x, y, w, h = place[key]
        src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
        cell = Image.new("RGBA", (cw, ch))
        cell.alpha_composite(src, (round((x - x0) * k), round((y - y0) * k)))
        a = np.asarray(cell).astype(np.float32)
        rising = Image.fromarray(((a[..., 3] > 25) & outside).astype(np.uint8) * 255, "L")
        near = np.asarray(rising.filter(ImageFilter.MaxFilter(2 * round(BRIDGE * k) + 1))) > 0
        a[..., 3] *= outside | (~within(S - BRIDGE_IN * 2 / math.sqrt(3)) & near)
        atlas.alpha_composite(Image.fromarray(a.round().astype(np.uint8), "RGBA"), ((slot % gx) * cw, (slot // gx) * ch))
    atlas.save(ART / "planet-spill-8.webp", "WEBP", quality=88, method=6)
    slots = ", ".join(f"'{key}': {i}" for i, key in enumerate(keys))
    SPILL_DATA.write_text(f"""// GENERATED by scripts/build-planet-tiles.py — do not edit by hand.
// The planet's overhang atlas (planet-spill-8.webp, /test only): which ground tile wears which slot,
// and the box of board units (hex centre at 0, circumradius 30, y down) every slot covers.
export const PLANET_SPILL_BOX = {{ x0: {x0}, x1: {x1}, y0: {y0}, y1: {y1} }} as const;
export const PLANET_SPILL_GRID = [{gx}, {gy}] as const;
export const PLANET_SPILL_SLOTS: Readonly<Record<string, number>> = {{ {slots} }};
""")
    return keys


def hex_mask(size: int) -> np.ndarray:
    yy, xx = np.mgrid[0:size, 0:size]
    c = size / 2.0
    r = size / 2.0
    x = np.abs(xx + 0.5 - c)
    y = np.abs(yy + 0.5 - c)
    return ((y <= math.sqrt(3) / 2 * r) & (math.sqrt(3) * x + y <= math.sqrt(3) * r)).astype(np.float32)


def main() -> None:
    place = placements()
    k = (CELL / 2) / S  # px per board unit
    mask = hex_mask(CELL)
    combined = Image.new("RGBA", (SIZE * 2, SIZE * 2))
    wide = Image.new("RGBA", (SIZE * 4, SIZE * 2))
    for skin_index, name in enumerate(SETS):
        atlas = Image.new("RGBA", (SIZE, SIZE))
        for i in range(9):
            key = f"{name}-0{i + 1}"
            x, y, w, h = place[key]
            src = Image.open(ART / f"{key}.webp").convert("RGBA").resize((round(w * k), round(h * k)), Image.LANCZOS)
            cell = Image.new("RGBA", (CELL, CELL))
            cell.alpha_composite(src, (round(CELL / 2 + x * k), round(CELL / 2 + y * k)))
            a = np.asarray(cell).astype(np.float32)
            a[..., 3] *= mask
            atlas.alpha_composite(Image.fromarray(a.round().astype(np.uint8), "RGBA"), ((i % 3) * CELL, (i // 3) * CELL))
        atlas.save(ART / f"planet-{name}.webp", "WEBP", quality=84, method=6)
        if skin_index < LIVE_SETS:
            combined.alpha_composite(atlas, ((skin_index % 2) * SIZE, (skin_index // 2) * SIZE))
        wide.alpha_composite(atlas, ((skin_index % 4) * SIZE, (skin_index // 4) * SIZE))
        print(f"  planet-{name}.webp")
    combined.save(ART / "planet-all.webp", "WEBP", quality=84, method=6)
    print("  planet-all.webp")
    wide.save(ART / "planet-all-8.webp", "WEBP", quality=84, method=6)
    print("  planet-all-8.webp")
    keys = spill_atlas(place)
    print(f"  planet-spill-8.webp: {len(keys)} overhanging tiles ({', '.join(keys)})")


if __name__ == "__main__":
    main()
