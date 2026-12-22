"""The printed ink of each card face, as a mask: what the foil light may touch (web/src/card-objects/).

Usage: python3 scripts/build-card-foil.py      (needs numpy and Pillow)

Inputs:  web/src/assets/cards/{moss,ash,dew,ember,bomb}.webp   the faces the game already shows
Outputs: web/src/assets/card-foil/<name>.webp                  alpha only, half the faces' size
"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / "web/src/assets/cards", ROOT / "web/src/assets/card-foil"
OUT.mkdir(parents=True, exist_ok=True)
for name in ("moss", "ash", "dew", "ember", "bomb"):
    im = Image.open(SRC / f"{name}.webp").convert("RGBA")
    im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    ink = np.clip((a[..., :3].max(-1) - .34) / .34, 0, 1)          # the black paper stays paper
    ink = ink * ink * (3 - 2 * ink) * np.clip(a[..., 3] * 1.2 - .2, 0, 1)
    out = np.zeros((*ink.shape, 4), np.uint8)
    out[..., 3] = (np.round(ink * 15) * 17).astype(np.uint8)       # 16 steps: the file stays small
    Image.fromarray(out, "RGBA").save(OUT / f"{name}.webp", quality=1, alpha_quality=60, method=6)
    print(name, im.size, (OUT / f"{name}.webp").stat().st_size)
