#!/usr/bin/env python3
"""App icons and launch screens for the iPhone and Android projects (docs/publish/APPS.md).

The same recipe as the website's icons (scripts/build-app-icons.mjs): the HEX emblem's shape, inked
in the menu's cream, centred on the soil backdrop. Run from the repository root after `npx cap add`:

    python3 apps/shell/scripts/native-art.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
SHELL = ROOT / 'apps' / 'shell'
EMBLEM = ROOT / 'web' / 'src' / 'assets' / 'futasaku-emblem.webp'
BACKGROUND = (0x18, 0x19, 0x1A)  # the icons' soil, as on the website's icons
GAME = (0x0E, 0x0F, 0x10)        # the game's own backdrop (manifest), so launch hands over seamlessly
INK = (0xEF, 0xE5, 0xCB)
ANY_CONTENT = 0.84        # a whole square icon (iPhone, Android legacy)
ADAPTIVE_CONTENT = 0.50   # Android adaptive foreground: inside the 66% safe zone of the 108dp canvas
SPLASH_CONTENT = 0.28     # launch screen: the mark at about a quarter of the short side

emblem = Image.open(EMBLEM).convert('RGBA')
alpha = emblem.getchannel('A').point(lambda a: 255 if a > 8 else 0)
emblem = emblem.crop(alpha.getbbox())


def mark(box: int) -> Image.Image:
    """The emblem scaled so its longer side is `box`, as a cream layer with the emblem's alpha."""
    w, h = emblem.size
    scale = box / max(w, h)
    size = (max(1, round(w * scale)), max(1, round(h * scale)))
    a = emblem.getchannel('A').resize(size, Image.LANCZOS)
    layer = Image.new('RGBA', size, INK + (255,))
    layer.putalpha(a)
    return layer


def tile(width: int, height: int, content: float, background=BACKGROUND, transparent=False) -> Image.Image:
    base = Image.new('RGBA', (width, height), (0, 0, 0, 0) if transparent else background + (255,))
    m = mark(round(min(width, height) * content))
    base.alpha_composite(m, ((width - m.width) // 2, (height - m.height) // 2))
    return base if transparent else base.convert('RGB')


def round_icon(size: int) -> Image.Image:
    icon = tile(size, size, ANY_CONTENT * 0.86).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(icon, (0, 0), mask)
    return out


# ---- Android -----------------------------------------------------------------------------------
res = SHELL / 'android' / 'app' / 'src' / 'main' / 'res'
for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    folder = res / f'mipmap-{density}'
    legacy = round(48 * scale)
    tile(legacy, legacy, ANY_CONTENT).save(folder / 'ic_launcher.png', optimize=True)
    round_icon(legacy).save(folder / 'ic_launcher_round.png', optimize=True)
    fg = round(108 * scale)
    tile(fg, fg, ADAPTIVE_CONTENT, transparent=True).save(folder / 'ic_launcher_foreground.png', optimize=True)
(res / 'values' / 'ic_launcher_background.xml').write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#18191A</color>\n</resources>\n')
for splash in res.glob('drawable*/splash.png'):
    w, h = Image.open(splash).size
    tile(w, h, SPLASH_CONTENT, background=GAME).save(splash, optimize=True)

# ---- iPhone ------------------------------------------------------------------------------------
assets = SHELL / 'ios' / 'App' / 'App' / 'Assets.xcassets'
tile(1024, 1024, ANY_CONTENT).save(assets / 'AppIcon.appiconset' / 'AppIcon-512@2x.png', optimize=True)  # opaque, as Apple requires
for splash in (assets / 'Splash.imageset').glob('*.png'):
    tile(2732, 2732, SPLASH_CONTENT * 0.6, background=GAME).save(splash, optimize=True)
print('app icons and launch screens written')
