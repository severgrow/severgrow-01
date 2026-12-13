// THE CLIP'S PAINTERS, SHARED WITH THE REPLAYS (owner, 2026-12-13: "start making replays look like
// current content clips").
//
// The dot display and its glass, the site's name in the menu's face, the kanji mark set by its ink,
// the night background with the glow behind the board, the light that flares around the board on an
// impact, and the hand's card faces: the Content Studio's own painters (`web/src/studio/render.ts`),
// here a second time because the game may never import the studio (web/tests/studio-route.test.ts).
// `tests/cliplook/layout.test.ts` holds every one of them equal to the studio's, letter for letter,
// until the studio reads them from here itself. Only `drawTopMark` and `drawCardFace` take their
// pictures directly instead of the studio's art bundle.
import { LED_INK, toneFor } from '../player/light.js';
import { ledLayout, ledMessageWidth } from '../player/led-cells.js';
import { BAND, FRAME, LAYOUT, boardDistance, easeInOut } from '../../../src/cliplook/layout.js';
import type { Rect, Tone } from '../../../src/cliplook/layout.js';
import type { Card } from '../../../src/engine/index.js';

/** The game menu's title face (fonts-futa04.css: Besley 800, upper case, tight). */
const NAME_FACE = "'Besley', Georgia, serif";
/** The game's own numerals, as the game sets the number over a cut (ui/cut-number.ts). */
const POINTS_FACE = "'Futasaku Numerals', 'Besley', Georgia, serif";
/**
 * That number's two inks (owner, 2026-12-03: "different color green for player's benefit points and
 * red for opponent"): green for what is good for the player (their gain, or the opponent's loss),
 * red for what is good for the opponent. Both are light enough to read on grass and on stone.
 */
export const COUNT_INK = Object.freeze({ good: '#a8ec84', bad: '#ff7d66' });

/** The site's name, as it is written under the board and on the end card. */
const END_LINES = Object.freeze({ site: 'FUTASAKU.COM' });


// ---- LED lettering (sprites are cached: a dot with a glow is expensive to paint 400 times) ----

const sprites = new Map<string, HTMLCanvasElement>();
const SPRITE_CAP = 160;

/**
 * THE NEUTRAL DOT IS WARM, NOT WHITE (owner, 2026-12-02: "the dots are a bit too bright, a bit
 * yellowish rather than so bright white"). The game's display is amber by default; drawn this large
 * its pale core read as white, so a clip's neutral words use a deeper amber, and every dot is drawn
 * a little smaller with a softer glow.
 */
const NEUTRAL_INK = { fill: '#f1cf85', glow: 'rgba(255,196,104,.55)' } as const;
const DOT = { radius: 1.18, glow: 2.8 } as const;

const ledSprite = (text: string, tone: Tone, scale: number): HTMLCanvasElement => {
  const key = `${text}|${tone}|${scale.toFixed(2)}`;
  const hit = sprites.get(key);
  if (hit) return hit;
  const layout = ledLayout(text, false, toneFor(tone) as Tone, scale);
  const pad = Math.ceil(6 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(layout.width + pad * 2);
  canvas.height = Math.ceil(layout.height + pad * 2);
  const g = canvas.getContext('2d')!;
  for (const dot of layout.dots) {
    const ink = tone === 'ivory' || tone === 'amber' ? NEUTRAL_INK : LED_INK[dot.tone];
    g.beginPath();
    g.arc(pad + dot.x, pad + dot.y, dot.r * DOT.radius, 0, Math.PI * 2);
    g.fillStyle = ink.fill;
    g.shadowColor = ink.glow;
    g.shadowBlur = DOT.glow * scale;
    g.fill();
  }
  if (sprites.size >= SPRITE_CAP) sprites.delete(sprites.keys().next().value as string);
  sprites.set(key, canvas);
  return canvas;
};

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
};

const plates = new Map<string, HTMLCanvasElement>();

/** A dark-glass display with a machined rim and the LED's unlit cells: the game's own instrument. */
const plateSprite = (w: number, h: number, cell: number): HTMLCanvasElement => {
  const key = `${Math.round(w)}x${Math.round(h)}@${cell.toFixed(2)}`;
  const hit = plates.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const g = canvas.getContext('2d')!;
  // the game's display hardware, drawn at this size: a matte dark frame with a soft bevel (light
  // from above), and the smoked glass set into it (the frame art itself is only 184 px wide)
  const frame = Math.max(10, Math.min(18, h * 0.075));
  const outer = Math.min(h * 0.2, 44);
  const metal = g.createLinearGradient(0, 0, 0, h);
  metal.addColorStop(0, '#3b3e3c');
  metal.addColorStop(0.08, '#262928');
  metal.addColorStop(0.9, '#1a1c1b');
  metal.addColorStop(1, '#2a2d2b');
  roundRect(g, 0, 0, w, h, outer);
  g.fillStyle = metal;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(240,236,224,.10)';
  roundRect(g, 1, 1, w - 2, h - 2, outer - 1);
  g.stroke();
  // the glass
  roundRect(g, frame, frame, w - frame * 2, h - frame * 2, Math.max(8, outer - frame));
  g.fillStyle = '#090c0b';
  g.fill();
  g.save();
  g.clip();
  // the unlit cells, laid out from the centre so the grid is symmetric in the glass
  g.fillStyle = 'rgba(166,128,78,.19)';
  const px = 2.3 * cell;
  const py = 3.1 * cell;
  const cols = Math.floor((w - frame * 2) / px);
  const rows = Math.floor((h - frame * 2) / py);
  const x0 = w / 2 - ((cols - 1) * px) / 2;
  const y0 = h / 2 - ((rows - 1) * py) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.beginPath();
      g.arc(x0 + c * px, y0 + r * py, 0.62 * cell, 0, Math.PI * 2);
      g.fill();
    }
  }
  // the glass is set in: a soft shadow under the frame's top lip
  const lip = g.createLinearGradient(0, frame, 0, frame + 16);
  lip.addColorStop(0, 'rgba(0,0,0,.5)');
  lip.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = lip;
  g.fillRect(frame, frame, w - frame * 2, 16);
  g.restore();
  plates.set(key, canvas);
  return canvas;
};

/** The LED scale at which `lines` fill a box. */
const fitScale = (lines: readonly string[], w: number, h: number, max: number): number => {
  const widest = Math.max(...lines.map(ledMessageWidth));
  const tall = lines.length * 26 + (lines.length - 1) * 5;
  return Math.max(0.6, Math.min(max, w / widest, h / tall));
};

/**
 * `wipe` (0-1) is how much of the line has been written: a dot display lights its columns from the
 * left, with the newest column a little brighter. 1 is fully lit. Nothing is ever scaled or bounced.
 */
const drawLedLines = (g: CanvasRenderingContext2D, lines: readonly string[], tone: Tone, box: Rect, max: number, alpha: number, wipe = 1, pad = -1, tones?: readonly Tone[]): void => {
  if (alpha <= 0.003 || wipe <= 0) return;
  const padX = pad >= 0 ? pad : box.h * 0.1 + 16;
  const padY = pad >= 0 ? pad : box.h * 0.07 + 6;
  const scale = Math.round(fitScale(lines, box.w - padX * 2, box.h - padY * 2, max) * 20) / 20;
  const lineH = 26 * scale;
  const gap = 5 * scale;
  // the lit rows of a line run 3.15 to 21.75 of its 26 units: centre the INK, not the cell
  const total = lines.length * lineH + (lines.length - 1) * gap;
  const inkShift = ((26 - (3.15 + 21.75)) / 2) * scale;
  g.save();
  g.globalAlpha *= alpha;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const widest = Math.max(...lines.map((line) => ledMessageWidth(line) * scale));
  const paint = (): void => {
    let y = cy - total / 2 + inkShift;
    for (const [n, line] of lines.entries()) {
      const sprite = ledSprite(line, tones?.[n] ?? tone, scale);
      const spritePad = Math.ceil(6 * scale);
      // a line's ink is its width less the last letter's trailing gap, so it sits dead centre
      const ink = ledMessageWidth(line) * scale;
      g.drawImage(sprite, Math.round(cx - ink / 2 - spritePad), Math.round(y - spritePad));
      y += lineH + gap;
    }
  };
  if (wipe >= 1) paint();
  else {
    // written from the left edge of the words to the right; the column being written burns brighter
    const left = cx - widest / 2 - 8 * scale;
    const edge = left + (widest + 16 * scale) * wipe;
    const lead = 9 * scale;
    g.save();
    g.beginPath();
    g.rect(left, box.y, edge - left, box.h);
    g.clip();
    paint();
    g.restore();
    g.save();
    g.beginPath();
    g.rect(edge - lead, box.y, lead, box.h);
    g.clip();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha *= 0.9 * (1 - wipe);
    paint();
    g.restore();
  }
  g.restore();
};

const drawPlate = (g: CanvasRenderingContext2D, box: Rect, cell: number, alpha: number): void => {
  if (alpha <= 0.003) return;
  g.save();
  g.globalAlpha *= alpha;
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 10;
  g.drawImage(plateSprite(box.w, box.h, cell), box.x, box.y);
  g.restore();
};

// ---- the board ----------------------------------------------------------------------------------

/** Deterministic noise for particles and shake: a seed in, the same numbers out, every time. */
const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * A SLOW LIGHT ACROSS THE GLASS: once, just after the clip opens, a soft band of light crosses the
 * display, the way a real pane catches a lamp when it moves. It is over before the first second and
 * a half are out, so the first frame and the last frame never hold it.
 */
const SHEEN = { from: 450, ms: 1150 };
const drawSheen = (g: CanvasRenderingContext2D, box: Rect, p: number, strength: number): void => {
  if (p <= 0 || p >= 1) return;
  const band = box.h * 0.9;
  const x = box.x - band + (box.w + band * 2) * easeInOut(p);
  g.save();
  roundRect(g, box.x + 12, box.y + 12, box.w - 24, box.h - 24, 24);
  g.clip();
  g.globalCompositeOperation = 'lighter';
  g.transform(1, 0, -0.42, 1, 0.42 * (box.y + box.h / 2), 0);
  const light = g.createLinearGradient(x - band / 2, 0, x + band / 2, 0);
  light.addColorStop(0, 'rgba(255,240,214,0)');
  light.addColorStop(0.5, `rgba(255,240,214,${strength * Math.sin(Math.PI * p)})`);
  light.addColorStop(1, 'rgba(255,240,214,0)');
  g.fillStyle = light;
  g.fillRect(x - band / 2, box.y - 20, band, box.h + 40);
  g.restore();
};

/**
 * The site's name, on its own row under the board: nothing is drawn beneath it, ever. It is set in
 * the game menu's own title face (Besley 800, upper case, tight), the way FUTASAKU is written there.
 */
let nameCap = 0;
/**
 * FUTASAKU.COM, wherever it is written: the game menu's own title face (Besley 800, upper case,
 * tight), never the display's dots. `cap` is the height of the capitals; the name is centred on `cx`
 * with the foot of its capitals on `foot`, and is made smaller only if it would pass `maxWidth`.
 */
const drawSiteName = (g: CanvasRenderingContext2D, cx: number, foot: number, cap: number, alpha: number, maxWidth = Infinity): void => {
  if (alpha <= 0.01) return;
  g.save();
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '-0.03em';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  if (!nameCap) {
    // how tall this face's capitals are, measured once
    g.font = `800 100px ${NAME_FACE}`;
    nameCap = g.measureText('F').actualBoundingBoxAscent / 100 || 0.7;
  }
  let size = cap / nameCap;
  g.font = `800 ${size.toFixed(2)}px ${NAME_FACE}`;
  const wide = g.measureText(END_LINES.site).width;
  if (wide > maxWidth) {
    size *= maxWidth / wide;
    g.font = `800 ${size.toFixed(2)}px ${NAME_FACE}`;
  }
  g.globalAlpha *= alpha;
  g.fillStyle = '#f2ede4';
  g.fillText(END_LINES.site, cx, foot);
  g.restore();
};

/**
 * The site's name, on its own row under the board: nothing is drawn beneath it, ever. Its capitals
 * fill the row exactly. While the loop's compact end card is up, the name lifts a little: it is the
 * address the card is pointing at.
 */
const drawWatermark = (g: CanvasRenderingContext2D, alpha: number, lift = 0): void => {
  const box = LAYOUT.slots.watermark;
  const cap = box.h * (1 + 0.12 * lift);
  drawSiteName(g, box.x + box.w / 2, box.y + box.h + (cap - box.h) / 2, cap, alpha * (0.94 + 0.06 * lift));
};

type InkBox = { x: number; y: number; w: number; h: number };
const markInks = new WeakMap<HTMLImageElement, InkBox>();
/** Where the mark's ink is inside its picture (the picture has an empty margin), in the picture's pixels. */
const markInk = (img: HTMLImageElement): InkBox => {
  const hit = markInks.get(img);
  if (hit) return hit;
  const k = Math.min(1, 800 / (img.naturalWidth || 800));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  let box: InkBox = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cg = c.getContext('2d', { willReadFrequently: true })!;
    cg.drawImage(img, 0, 0, w, h);
    const px = cg.getImageData(0, 0, w, h).data;
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3]! < 96) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 >= x0 && y1 >= y0) box = { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
  } catch {
    // (a picture that cannot be read is set by its whole box)
  }
  markInks.set(img, box);
  return box;
};

/**
 * THE FOOT'S WORDS: "OPEN BETA · SIGN UP NOW", or, in a clip that shows off an earned set, how that
 * set is yours (owner, 2026-12-06, clip idea 4: src/studio/sets.ts). One line either way, in the
 * same face at the same width.

/** The colour behind everything, far from the board. */
export const BACKGROUND = '#0a0a0b';
const BASE = [10, 10, 11] as const;

/**
 * THE GLOW BEHIND THE BOARD (owner, 2026-12-02: "I miss the glow behind the board. But it was cut
 * to square rather than smooth. Bring it back but blur it nicely into whatever's around"). It is
 * light coming from behind the board, so it follows the board's own six-sided outline, is brightest
 * at its edge and falls away on a bell curve into the dark: close and warm first, then a wide faint
 * haze that reaches the display and the cards. It is part of the one background picture, edge to
 * edge, so nothing can cut it; and it is worked out in fractions of a level and dithered, so a dark
 * gradient this slow never shows steps, even after a platform compresses it.
 */
const glowAt = (x: number, y: number, dy: number): number => {
  // (the distance to the board's big hexagon: src/studio/cover.ts, one rule for a clip and its cover)
  const d = boardDistance(x, y, dy);
  // under the board it fades back down, so the seams between tiles stay dark
  if (d <= 0) return 9 + 21 * Math.exp(-((d / 70) ** 2));
  return 22 * Math.exp(-((d / 135) ** 2)) + 8 * Math.exp(-((d / 400) ** 2));
};
/** The glow leans a touch warm, like the display's light. */
const GLOW_TINT = [1, 0.95, 0.86] as const;

/** The background picture, one per place the board stands: a clip's (0) and a cover's (COVER.shift). */
const backdrops = new Map<number, HTMLCanvasElement>();
let halo: HTMLCanvasElement | null = null;

const drawBackdrop = (g: CanvasRenderingContext2D, dy = 0): void => {
  let backdrop = backdrops.get(dy);
  if (!backdrop) {
    backdrop = document.createElement('canvas');
    backdrops.set(dy, backdrop);
    backdrop.width = FRAME.w;
    backdrop.height = FRAME.h;
    const b = backdrop.getContext('2d')!;
    const img = b.createImageData(FRAME.w, FRAME.h);
    const noise = rng(0x91f0a);
    for (let y = 0, i = 0; y < FRAME.h; y++) {
      for (let x = 0; x < FRAME.w; x++, i += 4) {
        const glow = glowAt(x + 0.5, y + 0.5, dy);
        // one dither value for the three channels: the grain is grey, never coloured
        const grain = noise() - noise();
        img.data[i] = Math.round(BASE[0] + glow * GLOW_TINT[0] + grain);
        img.data[i + 1] = Math.round(BASE[1] + glow * GLOW_TINT[1] + grain);
        img.data[i + 2] = Math.round(BASE[2] + glow * GLOW_TINT[2] + grain);
        img.data[i + 3] = 255;
      }
    }
    b.putImageData(img, 0, 0);
    const next = rng(0x57a12);
    for (let i = 0; i < 190; i++) {
      const x = next() * FRAME.w;
      const y = next() * FRAME.h;
      const r = 0.6 + next() * 1.3;
      b.globalAlpha = 0.1 + next() * 0.34;
      b.fillStyle = next() > 0.8 ? '#ffe9b6' : '#cfd3d0';
      b.beginPath();
      b.arc(x, y, r, 0, Math.PI * 2);
      b.fill();
    }
    b.globalAlpha = 1;
  }
  g.drawImage(backdrop, 0, 0, FRAME.w, FRAME.h);
};

/**
 * AN IMPACT IS FELT IN THE LIGHT BEHIND THE BOARD, not flashed over the whole picture: the same
 * glow, alone on a clear layer, added for a beat when something lands. The board hides its middle,
 * so the light breaks out around the board's edge. (Quarter size: a flare needs no detail.)
 */
const drawFlare = (g: CanvasRenderingContext2D, amount: number): void => {
  if (amount <= 0.004) return;
  if (!halo) {
    const q = 4;
    halo = document.createElement('canvas');
    halo.width = FRAME.w / q;
    halo.height = FRAME.h / q;
    const b = halo.getContext('2d')!;
    const img = b.createImageData(halo.width, halo.height);
    for (let y = 0, i = 0; y < halo.height; y++) {
      for (let x = 0; x < halo.width; x++, i += 4) {
        const d = Math.max(0, boardDistance((x + 0.5) * q, (y + 0.5) * q));
        img.data[i] = 255;
        img.data[i + 1] = 226;
        img.data[i + 2] = 184;
        img.data[i + 3] = Math.round(255 * (0.75 * Math.exp(-((d / 120) ** 2)) + 0.25 * Math.exp(-((d / 340) ** 2))));
      }
    }
    b.putImageData(img, 0, 0);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(0.42, amount);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(halo, 0, 0, FRAME.w, FRAME.h);
  g.restore();
};

/**
 * THE MARK, in the middle of the band above the display, centred by its INK, not by its picture's
 * box, so the air above it, under it and on both sides is truly equal (the studio's `drawTopMark`,
 * with the picture handed over directly).
 */
export const drawTopMark = (g: CanvasRenderingContext2D, img: HTMLImageElement | null, alpha: number): void => {
  if (!img || alpha <= 0.01) return;
  const ink = markInk(img);
  const box = LAYOUT.slots.mark;
  const k = Math.min(box.h / ink.h, box.w / ink.w);
  g.save();
  g.globalAlpha *= alpha * 0.92;
  g.drawImage(img, box.x + box.w / 2 - (ink.x + ink.w / 2) * k, box.y + box.h / 2 - (ink.y + ink.h / 2) * k, img.naturalWidth * k, img.naturalHeight * k);
  g.restore();
};

/** The card art a hand needs: each suit's sheet of nine faces, and the Bomb card. */
export type CardFaces = { suits: readonly (HTMLImageElement | null)[]; bomb: HTMLImageElement | null };

/** One card's face, centred on the origin (the studio's `drawCardFace`, with the pictures handed over). */
export const drawCardFace = (g: CanvasRenderingContext2D, faces: CardFaces, card: Pick<Card, 'suit' | 'rank'>, w: number, h: number): void => {
  roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
  g.save();
  g.clip();
  if (card.suit === null) {
    const img = faces.bomb;
    if (img) g.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    const sheet = faces.suits[card.suit] ?? null;
    if (sheet) {
      const cw = sheet.naturalWidth / 3;
      const ch = sheet.naturalHeight / 3;
      g.drawImage(sheet, ((card.rank - 1) % 3) * cw, Math.floor((card.rank - 1) / 3) * ch, cw, ch, -w / 2, -h / 2, w, h);
    }
  }
  g.restore();
};

/** The mark band's middle (for a line set beside the mark). */
export const MARK_BAND_MIDDLE = BAND / 2;

export { NAME_FACE, POINTS_FACE, NEUTRAL_INK, SHEEN, rng, roundRect, drawLedLines, drawPlate, drawSheen, drawSiteName, drawWatermark, drawBackdrop, drawFlare, fitScale };
