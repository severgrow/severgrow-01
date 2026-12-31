"""The cockpit's metal under the room's one lamp (web/src/logic/room.ts).

The supplied frames (art/hardware) are neutral grey and lit almost evenly. Each is warmed by the lamp's
colour and lit from its side, up on the left, exactly as the board's pieces are (scripts/build-depth.py):
the shape, the size and the alpha of every pixel stay as supplied. The page computes nothing.

    python3 scripts/build-room.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LAMP = np.array([250, 231, 200]) / 255
FROM = np.array([-.55, -.83])          # toward the lamp, on the table
GAIN, FALL, WARM = 1.12, .24, .9      # overall, side to side, how much of the lamp's colour the metal takes

for src in sorted((ROOT / "art/hardware").glob("*.webp")):
    a = np.asarray(Image.open(src).convert("RGBA")).astype(float)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    at = np.stack([(x + .5) / w * 2 - 1, (y + .5) / h * 2 - 1], -1)
    lit = GAIN + FALL * (at @ FROM)
    tint = 1 + (LAMP / LAMP.mean() - 1) * WARM
    a[..., :3] = np.clip(a[..., :3] * lit[..., None] * tint, 0, 255)
    out = ROOT / "web/public/hardware" / src.name
    Image.fromarray(a.round().astype("uint8"), "RGBA").save(out, "WEBP", lossless=True, method=6)
    print(src.name, out.stat().st_size)
