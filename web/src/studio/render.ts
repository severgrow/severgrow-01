// CONTENT STUDIO — the frame painter: one script, one time, one 1080 x 1920 frame.
//
// `drawFrame` is a pure function of (script, art, t): it reads no clock and keeps no state between
// calls, so the preview, the exporter and the cover picture all paint the same frame for the same
// time. The board is the game's own BoardView, photographed by `capture.ts`; the cards are the
// game's card art; the lettering is the game's LED alphabet. The "ad layer" on top (camera, slow
// motion, flashes, particles, labels) exists only here and never touches the game.
import { LED_INK, toneFor } from '../player/light.js';
import { ledLayout, ledMessageWidth } from '../player/led-cells.js';
import { STRIKE_ART_ASPECT, strikeLook } from '../logic/strike.js';
import { cardArtUrl } from '../ui/card-art.js';
import type { CardFace } from '../ui/card-art.js';
import { WORDMARK_URL } from '../player/branding.js';
import { captureBoard } from './capture.js';
import type { BoardShots, HexBox } from './capture.js';
import {
  COLUMN, FRAME, LAYOUT, SAFE, TEXT_COLUMN, boardAtTime, cameraAt, clockAt, easeInOut, easeOut, shotAt, textAlpha,
} from '../../../src/studio/script.js';
import type { ClipScript, Rect, Shot, TextCue, TileAnim, Tone } from '../../../src/studio/script.js';
import type { Card } from '../../../src/engine/index.js';

export type StudioArt = {
  scenes: BoardShots[];
  cards: Partial<Record<CardFace, HTMLImageElement>>;
  wordmark: HTMLImageElement | null;
};

export type DrawOptions = { safeZones?: boolean };

/** The game menu's title face (fonts-futa04.css: Besley 800, upper case, tight). */
const NAME_FACE = "'Besley', Georgia, serif";
/** The game's own numerals (the dock counters). */
const POINTS_FACE = "'Futasaku Numerals', 'Fragment Mono', ui-monospace, monospace";

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;

const loadImage = (url: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

let shared: Promise<Omit<StudioArt, 'scenes'>> | null = null;
const sharedArt = (): Promise<Omit<StudioArt, 'scenes'>> => {
  shared ??= (async () => {
    const faces: CardFace[] = ['s0', 's1', 's2', 's3', 'fruit', 'back'];
    const [word, ...sheets] = await Promise.all([loadImage(WORDMARK_URL), ...faces.map((f) => loadImage(cardArtUrl(f)))]);
    const cards: Partial<Record<CardFace, HTMLImageElement>> = {};
    faces.forEach((f, i) => {
      const img = sheets[i];
      if (img) cards[f] = img;
    });
    // the menu's own display face for the site's name, and the game's numerals for the points
    await Promise.all([document.fonts.load(`800 48px ${NAME_FACE}`), document.fonts.load(`700 40px ${POINTS_FACE}`)]).catch(() => undefined);
    await document.fonts.ready;
    return { cards, wordmark: word ?? null };
  })();
  return shared;
};

/** Photograph every board a script needs. `boardPx` is the bitmap width (1800 for export). */
export const loadArt = async (script: ClipScript, boardPx: number): Promise<StudioArt> => {
  const base = await sharedArt();
  const scenes: BoardShots[] = [];
  for (const scene of script.scenes) scenes.push(await captureBoard(scene.states, boardPx));
  return { ...base, scenes };
};

// ---- LED lettering (sprites are cached: a dot with a glow is expensive to paint 400 times) ----

const sprites = new Map<string, HTMLCanvasElement>();
const SPRITE_CAP = 160;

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
    const ink = LED_INK[dot.tone];
    g.beginPath();
    g.arc(pad + dot.x, pad + dot.y, dot.r * 1.3, 0, Math.PI * 2);
    g.fillStyle = ink.fill;
    g.shadowColor = ink.glow;
    g.shadowBlur = 3.6 * scale;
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

const drawLedLines = (g: CanvasRenderingContext2D, lines: readonly string[], tone: Tone, box: Rect, max: number, alpha: number, pop = 1, pad = -1, tones?: readonly Tone[]): void => {
  if (alpha <= 0.003) return;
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
  g.translate(cx, cy);
  g.scale(pop, pop);
  g.translate(-cx, -cy);
  let y = cy - total / 2 + inkShift;
  for (const [n, line] of lines.entries()) {
    const sprite = ledSprite(line, tones?.[n] ?? tone, scale);
    const spritePad = Math.ceil(6 * scale);
    // a line's ink is its width less the last letter's trailing gap, so it sits dead centre
    const ink = ledMessageWidth(line) * scale;
    g.drawImage(sprite, Math.round(cx - ink / 2 - spritePad), Math.round(y - spritePad));
    y += lineH + gap;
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

const hexPath = (g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void => {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
};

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
const hashKey = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

type BoardSpace = {
  /** The board's box at zoom 1, in frame pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Bitmap pixels to board-space pixels. */
  k: number;
  hex: (key: string) => HexBox | null;
};

const boardSpace = (shots: BoardShots): BoardSpace => {
  const w = LAYOUT.board.w;
  const h = (w * shots.height) / shots.width;
  const k = w / shots.width;
  return {
    x: LAYOUT.board.cx - w / 2,
    y: LAYOUT.board.cy - h / 2,
    w,
    h,
    k,
    hex: (key) => {
      const b = shots.hexes[key];
      return b ? { cx: b.cx * k, cy: b.cy * k, r: b.r * k } : null;
    },
  };
};

const centroid = (space: BoardSpace, keys: readonly string[]): { x: number; y: number } => {
  const pts = keys.map((k) => space.hex(k)).filter((p): p is HexBox => !!p);
  if (!pts.length) return { x: space.w / 2, y: space.h / 2 };
  return { x: pts.reduce((n, p) => n + p.cx, 0) / pts.length, y: pts.reduce((n, p) => n + p.cy, 0) / pts.length };
};

/** The camera as a uniform scale plus an offset, from board space to frame pixels. */
type View = { z: number; tx: number; ty: number };

const viewAt = (script: ClipScript, shot: Shot, space: BoardSpace, t: number): View => {
  const cam = cameraAt(shot, t);
  const from = centroid(space, cam.from);
  const to = centroid(space, cam.focus);
  const px = lerp(from.x, to.x, cam.mix);
  const py = lerp(from.y, to.y, cam.mix);
  const z = cam.zoom;
  // zoom about the focus, and bring the focus most of the way to the middle of the board box
  const pull = clamp01((z - 1) * 2.4) * 0.72;
  let tx = space.x + px - px * z + (space.w / 2 - px) * pull;
  let ty = space.y + py - py * z + (space.h / 2 - py) * pull;
  for (const sh of script.shakes) {
    const dt = t - sh.at;
    if (dt < 0 || dt >= sh.ms) continue;
    const fall = (1 - dt / sh.ms) ** 2 * sh.amp;
    tx += Math.sin(dt / 21 + sh.at) * fall;
    ty += Math.cos(dt / 26 + sh.at * 0.7) * fall * 0.6;
  }
  return { z, tx, ty };
};

const drawHexOf = (g: CanvasRenderingContext2D, bitmap: HTMLCanvasElement, space: BoardSpace, hex: HexBox, grow = 1.05): void => {
  const r = hex.r * grow;
  g.save();
  hexPath(g, hex.cx, hex.cy, r);
  g.clip();
  const sx = Math.max(0, (hex.cx - r) / space.k);
  const sy = Math.max(0, (hex.cy - r) / space.k);
  const sw = Math.min(bitmap.width - sx, (r * 2) / space.k);
  const sh = Math.min(bitmap.height - sy, (r * 2) / space.k);
  g.drawImage(bitmap, sx, sy, sw, sh, sx * space.k, sy * space.k, sw * space.k, sh * space.k);
  g.restore();
};

const easeOutBack = (p: number): number => {
  const x = clamp01(p);
  const c = 1.9;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};

const drawTile = (g: CanvasRenderingContext2D, anim: TileAnim, t: number, shots: BoardShots, space: BoardSpace, from: HTMLCanvasElement, to: HTMLCanvasElement): void => {
  const hex = space.hex(anim.key);
  if (!hex) return;
  const p = (t - anim.at) / anim.ms;
  if (p < 0) return;
  if (p >= 1) {
    drawHexOf(g, to, space, hex);
    return;
  }
  drawHexOf(g, shots.empty, space, hex);
  const about = (sx: number, sy: number, dy: number, rot: number, paint: () => void): void => {
    g.save();
    g.translate(hex.cx, hex.cy + dy);
    g.rotate(rot);
    g.scale(sx, sy);
    g.translate(-hex.cx, -hex.cy);
    paint();
    g.restore();
  };
  if (anim.kind === 'land') {
    const s = 0.5 + 0.5 * easeOutBack(p);
    g.save();
    g.globalAlpha *= clamp01(p * 2.6);
    about(s, s, -hex.r * 0.5 * (1 - easeOut(p)), 0, () => drawHexOf(g, to, space, hex));
    g.restore();
  } else if (anim.kind === 'leave') {
    const s = 1 - 0.45 * easeInOut(p);
    g.save();
    g.globalAlpha *= 1 - easeInOut(p);
    about(s, s, -hex.r * 0.25 * p, (hashKey(anim.key) % 2 ? 1 : -1) * 0.22 * p, () => drawHexOf(g, from, space, hex));
    g.restore();
  } else {
    // a coin turn: the old face closes, the new face opens
    const closing = p < 0.5;
    const sx = Math.max(0.02, closing ? 1 - easeInOut(p * 2) : easeOut((p - 0.5) * 2));
    about(sx, 1 + 0.06 * Math.sin(Math.PI * p), -hex.r * 0.16 * Math.sin(Math.PI * p), 0, () => drawHexOf(g, closing ? from : to, space, hex));
  }
  // the light of the landing: brightest as the new face shows
  const light = anim.kind === 'leave' ? Math.sin(Math.PI * p) * 0.35 : Math.sin(Math.PI * clamp01(p * 1.15)) * 0.42;
  if (light > 0.01) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha *= light;
    hexPath(g, hex.cx, hex.cy, hex.r * 1.02);
    g.fillStyle = anim.kind === 'leave' ? '#ff9a52' : '#ffe9b6';
    g.fill();
    g.restore();
  }
};

const TONE_STROKE: Record<Tone, string> = { ivory: '#ffe9b6', amber: '#ffc368', green: '#8fd26f', red: '#ea4430', cyan: '#84d1ce' };

const drawBoard = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, shot: Shot, t: number): { space: BoardSpace; view: View } => {
  const shots = art.scenes[shot.scene]!;
  const space = boardSpace(shots);
  const view = viewAt(script, shot, space, t);
  const { base, step } = boardAtTime(shot, t);
  g.save();
  g.translate(view.tx, view.ty);
  g.scale(view.z, view.z);
  if (!step) g.drawImage(shots.shots[base]!, 0, 0, space.w, space.h);
  else {
    const from = shots.shots[step.from]!;
    const to = shots.shots[step.to]!;
    g.drawImage(from, 0, 0, space.w, space.h);
    for (const anim of step.tiles) drawTile(g, anim, t, shots, space, from, to);
    const last = step.tiles.reduce((n, a) => Math.max(n, a.at + a.ms), step.at);
    const fade = clamp01((t - last) / Math.max(1, step.settle - last));
    if (fade > 0) {
      g.save();
      g.globalAlpha *= easeInOut(fade);
      g.drawImage(to, 0, 0, space.w, space.h);
      g.restore();
    }
  }

  // THE SPOTLIGHT: while a move plays, the rest of the board steps back a little and the hexes
  // that change keep the light, so a stranger's eye goes where the move is.
  for (const spot of script.spots) {
    if (t < spot.from || t >= spot.to) continue;
    const a = Math.min(clamp01((t - spot.from) / 220), clamp01((spot.to - t) / 320)) * 0.36;
    g.save();
    g.beginPath();
    g.rect(-space.w, -space.h, space.w * 3, space.h * 3);
    for (const key of spot.keys) {
      const hex = space.hex(key);
      if (!hex) continue;
      // each lit hex is cut out of the shade (drawn the other way round, so the fill leaves it open)
      for (let i = 6; i >= 0; i--) {
        const ang = (Math.PI / 3) * i;
        const x = hex.cx + Math.cos(ang) * hex.r * 1.04;
        const y = hex.cy + Math.sin(ang) * hex.r * 1.04;
        if (i === 6) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    }
    // only where the board is: the board is drawn on its own clear layer, so "atop" leaves the
    // background around it untouched
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(4,5,6,${a})`;
    g.fill();
    g.restore();
  }
  // A WARNING ON WHAT IS ABOUT TO GO: a tile that will be wiped out is ringed in red just before it
  // leaves, so the viewer sees cause and effect.
  if (step) {
    for (const anim of step.tiles) {
      if (anim.kind !== 'leave') continue;
      const lead = Math.min(320, anim.at - step.at + 200);
      const p = (t - (anim.at - lead)) / lead;
      const hex = space.hex(anim.key);
      if (p < 0 || p >= 1 || !hex) continue;
      g.save();
      g.globalAlpha *= Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95;
      g.strokeStyle = '#ea4430';
      g.shadowColor = '#ea4430';
      g.shadowBlur = 18;
      g.lineWidth = 5;
      g.lineJoin = 'round';
      hexPath(g, hex.cx, hex.cy, hex.r * 0.9);
      g.stroke();
      g.restore();
    }
  }

  // outlines: a candidate move, or what a missing card would have changed
  for (const o of script.outlines) {
    if (t < o.from || t >= o.to) continue;
    const a = Math.min(clamp01((t - o.from) / 180), clamp01((o.to - t) / 180));
    const pulse = 0.72 + 0.28 * Math.sin((t - o.from) / 150);
    g.save();
    g.globalAlpha *= a * pulse;
    g.strokeStyle = TONE_STROKE[o.tone];
    g.shadowColor = TONE_STROKE[o.tone];
    g.shadowBlur = 16;
    g.lineWidth = 6;
    g.lineJoin = 'round';
    if (o.dashed) {
      g.setLineDash([14, 10]);
      g.lineDashOffset = -(t - o.from) / 24;
    }
    for (const key of o.keys) {
      const hex = space.hex(key);
      if (!hex) continue;
      hexPath(g, hex.cx, hex.cy, hex.r * 0.9);
      g.stroke();
      if (o.dashed) {
        g.save();
        g.globalAlpha *= 0.16;
        g.fillStyle = TONE_STROKE[o.tone];
        g.fill();
        g.restore();
      }
    }
    g.restore();
  }

  // the Bomb / Blast: the game's own strike curve, the Bomb card on the target and the burst
  for (const s of script.strikes) {
    if (t < s.at || t > s.at + s.ms) continue;
    const look = strikeLook((t - s.at) / s.ms);
    if (look.burst > 0) {
      for (const key of s.area) {
        const hex = space.hex(key);
        if (!hex) continue;
        const centre = key === s.target;
        hexPath(g, hex.cx, hex.cy, hex.r * 0.97);
        const glow = g.createRadialGradient(hex.cx, hex.cy, 0, hex.cx, hex.cy, hex.r);
        glow.addColorStop(0, `rgba(255,236,196,${(centre ? 0.92 : 0.62) * look.burst})`);
        glow.addColorStop(0.55, `rgba(255,168,82,${(centre ? 0.66 : 0.42) * look.burst})`);
        glow.addColorStop(1, `rgba(222,58,40,${0.3 * look.burst})`);
        g.fillStyle = glow;
        g.fill();
        g.strokeStyle = `rgba(255,120,72,${0.85 * look.burst})`;
        g.lineWidth = Math.max(2, hex.r * 0.07);
        g.stroke();
      }
    }
    const bomb = art.cards.fruit;
    const target = space.hex(s.target);
    if (bomb && target && look.card.alpha > 0.01) {
      const hh = target.r * 2 * 1.2 * look.card.scale;
      const ww = hh * STRIKE_ART_ASPECT;
      const y = target.cy - look.card.lift * target.r;
      const one = (dx: number, rot: number): void => {
        g.save();
        g.globalAlpha *= look.card.alpha;
        g.translate(target.cx + dx, y);
        g.rotate(rot);
        g.shadowColor = 'rgba(0,0,0,.6)';
        g.shadowBlur = target.r * 0.4;
        g.shadowOffsetY = target.r * 0.14;
        roundRect(g, -ww / 2, -hh / 2, ww, hh, ww * 0.06);
        g.clip();
        g.drawImage(bomb, -ww / 2, -hh / 2, ww, hh);
        g.restore();
      };
      if (s.cards === 2) {
        one(-ww * 0.3, (-9 * Math.PI) / 180);
        one(ww * 0.3, (9 * Math.PI) / 180);
      } else one(0, (-4 * Math.PI) / 180);
    }
  }

  // shock rings
  for (const ring of script.rings) {
    const p = (t - ring.at) / ring.ms;
    const hex = space.hex(ring.key);
    if (p < 0 || p >= 1 || !hex) continue;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha *= (1 - p) ** 1.5 * 0.8;
    g.strokeStyle = '#ffd9a0';
    g.lineWidth = hex.r * 0.22 * (1 - p) + 2;
    g.beginPath();
    g.arc(hex.cx, hex.cy, hex.r * (0.6 + easeOut(p) * 3.4), 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  // particles: gold catching the light, embers from a Blast, dust under a landing tile
  for (const b of script.bursts) {
    const dt = t - b.at;
    if (dt < 0 || dt > 1300) continue;
    const hex = space.hex(b.key);
    if (!hex) continue;
    const next = rng(hashKey(`${b.key}|${b.at}|${b.kind}`));
    g.save();
    g.globalCompositeOperation = b.kind === 'dust' ? 'source-over' : 'lighter';
    for (let i = 0; i < b.count; i++) {
      const angle = next() * Math.PI * 2;
      const speed = (b.kind === 'ember' ? 2.6 : b.kind === 'gold' ? 1.5 : 0.9) * hex.r * (0.35 + next());
      const life = (b.kind === 'dust' ? 420 : 620) + next() * 620;
      const size = hex.r * (b.kind === 'dust' ? 0.07 : 0.05 + next() * 0.07);
      const spin = next() * Math.PI;
      const p = dt / life;
      if (p >= 1) continue;
      const travel = easeOut(p);
      const x = hex.cx + Math.cos(angle) * speed * travel;
      const lift = b.kind === 'gold' ? -hex.r * 0.9 * p : b.kind === 'ember' ? hex.r * 0.5 * p * p : 0;
      const y = hex.cy + Math.sin(angle) * speed * travel * (b.kind === 'dust' ? 0.5 : 1) + lift;
      g.globalAlpha = (1 - p) ** (b.kind === 'dust' ? 1 : 0.7) * (b.kind === 'dust' ? 0.35 : 0.95);
      if (b.kind === 'gold') {
        // a small glint: a diamond that turns
        g.fillStyle = i % 3 === 0 ? '#fff4c8' : '#f0b94a';
        g.save();
        g.translate(x, y);
        g.rotate(spin + p * 5);
        g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p * 9 + spin)));
        g.beginPath();
        g.moveTo(0, -size * 1.5);
        g.lineTo(size, 0);
        g.lineTo(0, size * 1.5);
        g.lineTo(-size, 0);
        g.closePath();
        g.fill();
        g.restore();
      } else {
        g.fillStyle = b.kind === 'ember' ? (i % 2 ? '#ff7a3c' : '#ffd08a') : '#b9b4a6';
        g.beginPath();
        g.arc(x, y, size * (b.kind === 'ember' ? 1 - p * 0.5 : 1 + p), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }
  // WHO IS WHO: a ring on each home in its side's colour, twice, in the first second
  if (script.intro && t >= script.intro.from && t < script.intro.to) {
    const span = (script.intro.to - script.intro.from) / 2;
    const p = ((t - script.intro.from) % span) / span;
    for (const [key, colour] of [[script.intro.mine, '#c4f59c'], [script.intro.theirs, '#ff5a44']] as const) {
      const hex = space.hex(key);
      if (!hex) continue;
      g.save();
      g.globalAlpha *= (1 - p) ** 1.1;
      g.strokeStyle = colour;
      g.shadowColor = colour;
      g.shadowBlur = 26;
      g.lineWidth = 10 * (1 - p) + 3;
      hexPath(g, hex.cx, hex.cy, hex.r * (0.92 + 0.5 * easeOut(p)));
      g.stroke();
      g.restore();
    }
  }
  // THE POINTS: each changed tile says what it is worth, in its side's colour, and the number rises
  for (const pt of script.points) {
    const dt = t - pt.at;
    const hex = space.hex(pt.key);
    if (dt < 0 || dt >= 1000 || !hex) continue;
    const p = dt / 1000;
    const size = hex.r * 0.78 * (1 + 0.35 * (1 - easeOut(p * 4)));
    g.save();
    g.globalAlpha *= p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    g.font = `700 ${size}px ${POINTS_FACE}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const x = hex.cx;
    const y = hex.cy - hex.r * (0.15 + 0.85 * easeOut(p));
    g.lineJoin = 'round';
    g.lineWidth = size * 0.2;
    g.strokeStyle = 'rgba(6,7,8,.92)';
    g.strokeText(pt.text.replace('-', '\u2212'), x, y);
    g.fillStyle = TONE_STROKE[pt.tone];
    g.shadowColor = TONE_STROKE[pt.tone];
    g.shadowBlur = size * 0.3;
    g.fillText(pt.text.replace('-', '\u2212'), x, y);
    g.restore();
  }
  g.restore();
  return { space, view };
};

// ---- the hand -----------------------------------------------------------------------------------

const CARD_ASPECT = 256 / 356;

const drawCardFace = (g: CanvasRenderingContext2D, art: StudioArt, card: Pick<Card, 'suit' | 'rank'>, w: number, h: number): void => {
  roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
  g.save();
  g.clip();
  if (card.suit === null) {
    const img = art.cards.fruit;
    if (img) g.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    const sheet = art.cards[`s${card.suit}` as CardFace];
    if (sheet) {
      const cw = sheet.naturalWidth / 3;
      const ch = sheet.naturalHeight / 3;
      g.drawImage(sheet, ((card.rank - 1) % 3) * cw, Math.floor((card.rank - 1) / 3) * ch, cw, ch, -w / 2, -h / 2, w, h);
    }
  }
  g.restore();
};

const drawHand = (g: CanvasRenderingContext2D, art: StudioArt, shot: Shot, t: number, space: BoardSpace, view: View): void => {
  const slot = LAYOUT.slots.hand;
  const hand = shot.hand;
  const ghostOn = !!hand.ghost && t >= hand.ghost.from && t < hand.ghost.to + 400;
  const n = hand.cards.length + (hand.ghost ? 1 : 0);
  // THE FAN: symmetric about the centre line, and wholly inside its slot. Each card's turned
  // corners are measured, so the fan's highest point is the slot's top and its lowest the slot's
  // bottom, whatever the number of cards.
  const LIT = 1.05;
  const turn = (off: number): number => (off * Math.min(3.2, 20 / Math.max(1, n)) * Math.PI) / 180;
  const half = (w: number, h: number, rot: number): number => (h / 2) * Math.cos(rot) + (w / 2) * Math.abs(Math.sin(rot));
  const edge = turn((n - 1) / 2);
  const dip = (off: number): number => off * off * 1.3;
  // the tallest a card can be: a lit centre card must still clear the top, an edge card the bottom
  const fit = (h: number): boolean => {
    const w = h * CARD_ASPECT;
    const top = slot.y + half(w, h, 0);
    return top + dip((n - 1) / 2) + half(w, h, edge) <= slot.y + slot.h;
  };
  let h = slot.h;
  while (h > 40 && !fit(h)) h -= 1;
  const w = h * CARD_ASPECT;
  // the top of the centre card is the top of the slot (a lit card grows a few pixels past it)
  const cy = slot.y + half(w, h, 0);
  const reset = hand.resetAt !== undefined && t >= hand.resetAt;
  const litNow = hand.lit.filter((l) => t >= l.from && t < l.to);
  const anyLit = litNow.length > 0;
  // THE FAN CLOSES UP: a played card leaves a gap, and the rest slide together about the centre
  // line, so the hand is symmetric before, during and after a move. `gone` is how far a card has
  // left the fan (0 in it, 1 out of it); the fan is laid out for the cards still in it.
  const back = hand.resetAt !== undefined ? easeInOut((t - hand.resetAt) / 320) : 0;
  const gone = hand.cards.map((card) => {
    const play = hand.plays.find((p) => p.card === card.id);
    return play ? easeInOut((t - play.at - play.ms * 0.35) / 420) * (1 - back) : 0;
  });
  const ghostIn = hand.ghost ? Math.min(easeInOut((t - hand.ghost.from) / 320), 1 - easeInOut((t - hand.ghost.to) / 320)) : 0;
  const present = gone.reduce((sum, w0) => sum + (1 - w0), 0) + ghostIn;
  const span = slot.w - w * Math.cos(edge) - h * Math.abs(Math.sin(edge));
  const layout = (i: number, weights: readonly number[], count: number): { x: number; y: number; rot: number } => {
    const gap = count > 1 ? Math.min(w * 0.94, span / (count - 1)) : 0;
    let before = 0;
    for (let k = 0; k < i && k < weights.length; k++) before += 1 - weights[k]!;
    const off = before - (count - 1) / 2;
    return { x: COLUMN.centre + off * gap, y: cy + dip(off), rot: (off * Math.min(3.2, 20 / Math.max(1, count)) * Math.PI) / 180 };
  };
  const place = (i: number): { x: number; y: number; rot: number } => layout(i, gone, present);
  /** Where a card sat before anything was played: a played card flies from here. */
  const home = (i: number): { x: number; y: number; rot: number } => layout(i, [], hand.cards.length + ghostIn);
  hand.cards.forEach((card, i) => {
    const play = reset ? undefined : hand.plays.find((p) => p.card === card.id);
    const at = play && t >= play.at ? home(i) : place(i);
    const lit = litNow.find((l) => l.cards.includes(card.id));
    let x = at.x;
    let y = at.y;
    let rot = at.rot;
    let scale = 1;
    let alpha = anyLit && !lit ? 0.42 : 1;
    if (reset) alpha *= clamp01((t - hand.resetAt!) / 220);
    if (play && t >= play.at) {
      const p = clamp01((t - play.at) / play.ms);
      const hex = space.hex(play.to);
      if (p >= 1 || !hex) return;
      const e = easeInOut(p);
      const tx = view.tx + hex.cx * view.z;
      const ty = view.ty + hex.cy * view.z;
      x = lerp(at.x, tx, e);
      y = lerp(at.y, ty, e) - 90 * Math.sin(Math.PI * p);
      rot = at.rot * (1 - e);
      scale = lerp(1, (hex.r * view.z * 1.5) / h, e);
      alpha = p > 0.82 ? 1 - (p - 0.82) / 0.18 : 1;
    } else if (lit) {
      const pulse = 0.5 + 0.5 * Math.sin((t - lit.from) / 170);
      scale = LIT;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.shadowColor = TONE_STROKE[lit.tone];
      g.shadowBlur = 14 + 10 * pulse;
      g.strokeStyle = TONE_STROKE[lit.tone];
      g.lineWidth = 4;
      roundRect(g, (-w * scale) / 2, (-h * scale) / 2, w * scale, h * scale, w * 0.07);
      g.stroke();
      g.restore();
    }
    g.save();
    g.globalAlpha *= alpha;
    g.translate(x, y);
    g.rotate(rot);
    g.scale(scale, scale);
    g.shadowColor = 'rgba(0,0,0,.55)';
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
    g.fillStyle = '#101211';
    g.fill();
    g.shadowColor = 'transparent';
    drawCardFace(g, art, card, w, h);
    g.restore();
  });
  // the card that is not there: a dashed outline with its face barely lit
  if (hand.ghost && ghostOn) {
    const gh = hand.ghost;
    const at = place(n - 1);
    const a = Math.min(clamp01((t - gh.from) / 260), clamp01((gh.to + 400 - t) / 400));
    const pulse = 0.6 + 0.4 * Math.sin((t - gh.from) / 190);
    g.save();
    g.translate(at.x, at.y);
    g.rotate(at.rot);
    g.globalAlpha *= a * 0.34;
    drawCardFace(g, art, gh, w, h);
    g.globalAlpha = a * pulse;
    g.strokeStyle = TONE_STROKE.cyan;
    g.shadowColor = TONE_STROKE.cyan;
    g.shadowBlur = 18;
    g.lineWidth = 5;
    g.setLineDash([12, 9]);
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.07);
    g.stroke();
    g.restore();
  }
};

// ---- the instrument layer: words, score, clock, countdown, brand ---------------------------------

const POP_MS = 240;
const popOf = (cue: TextCue, t: number): number => (cue.pop ? 1 + 0.34 * (1 - easeOut((t - cue.from) / POP_MS)) : 1);

const drawTexts = (g: CanvasRenderingContext2D, script: ClipScript, t: number, endLower: number): void => {
  // the display: always there, like the cockpit's; the words on it change
  const hook = LAYOUT.slots.hook;
  drawPlate(g, hook, 3.2, 1);
  let lit = endLower;
  for (const cue of script.texts) {
    const a = textAlpha(cue, t) * (1 - endLower);
    lit = Math.max(lit, textAlpha(cue, t));
    if (a > 0) drawLedLines(g, cue.lines, cue.tone, hook, 4.4, a, popOf(cue, t), 17, cue.tones);
  }
  // the Blitz clock takes the display whenever no words are on it
  const sec = clockAt(script, t);
  if (sec !== null && script.clock && t >= script.clock.from && lit < 1 && !script.countdown.some((c) => t >= c.at && t < c.at + c.ms)) {
    const tone: Tone = sec <= 3 ? 'red' : sec <= 5 ? 'amber' : 'ivory';
    drawLedLines(g, [`0:${String(sec).padStart(2, '0')}`], tone, hook, 5.6, 1 - lit, sec <= 5 ? 1 + 0.04 * Math.sin(t / 60) : 1, 17);
  }
};

/** 3 · 2 · 1 on the big display: one large digit, dead centre, that lands with a small pop. */
const drawCountdown = (g: CanvasRenderingContext2D, script: ClipScript, t: number): void => {
  const c = script.countdown.find((x) => t >= x.at && t < x.at + x.ms);
  if (!c) return;
  const p = (t - c.at) / c.ms;
  drawLedLines(g, [String(c.n)], 'amber', LAYOUT.slots.hook, 6, Math.min(clamp01(p / 0.08), 1 - clamp01((p - 0.82) / 0.18)), 1 + 0.3 * (1 - easeOut(p * 2.6)), 17);
};

const drawBars = (g: CanvasRenderingContext2D, script: ClipScript, t: number): void => {
  const bar = script.bars.find((b) => t >= b.from && t < b.to);
  if (!bar) return;
  const box = LAYOUT.slots.bar;
  const p = (t - bar.from) / (bar.to - bar.from);
  roundRect(g, box.x, box.y, box.w, box.h, box.h / 2);
  g.fillStyle = 'rgba(166,128,78,.22)';
  g.fill();
  // it empties toward the centre line from both ends, so it stays symmetric as it runs out
  const w = Math.max(box.h, box.w * (1 - p));
  roundRect(g, box.x + (box.w - w) / 2, box.y, w, box.h, box.h / 2);
  g.save();
  g.fillStyle = p > 0.75 ? '#ea4430' : '#ffc368';
  g.shadowColor = g.fillStyle;
  g.shadowBlur = 10;
  g.fill();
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

export const END_LINES = Object.freeze({ tagline: ['SMALL BOARD.', 'BIG DECISIONS.'], site: 'FUTASAKU.COM', free: 'FREE • NO DOWNLOAD' });

/** How much of the frame the end card covers (0-1), and how lit the loop's compact card is. */
const endCardAt = (script: ClipScript, t: number): { full: number; lower: number } => {
  const e = script.endCard;
  if (t < e.from || t >= e.to) return { full: 0, lower: 0 };
  const up = easeOut((t - e.from) / 280);
  // it lifts at its end, and is gone one frame before the clip is: the last frame is the first frame
  const down = e.out > 0 ? clamp01((e.to - 40 - t) / e.out) : 1;
  const a = Math.min(up, down);
  return e.mode === 'lower' ? { full: 0, lower: a } : { full: a, lower: 0 };
};

const drawEndCard = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, t: number, a: { full: number; lower: number }): void => {
  const cx = COLUMN.centre;
  if (a.lower > 0) {
    // the loop's end card is written on the big display itself, so it covers nothing; the address
    // is the name under the board, which lifts while the card is up (see drawWatermark)
    const hook = LAYOUT.slots.hook;
    const half = (hook.h - 40) / 2;
    drawLedLines(g, ['SMALL BOARD. BIG DECISIONS.'], 'ivory', { x: hook.x, y: hook.y + 20, w: hook.w, h: half }, 1.95, a.lower, 1, 8);
    drawLedLines(g, [END_LINES.free], 'green', { x: hook.x, y: hook.y + 20 + half, w: hook.w, h: half }, 1.95, a.lower, 1, 8);
    return;
  }
  if (a.full <= 0) return;
  const e = script.endCard;
  g.save();
  g.globalAlpha = a.full;
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, FRAME.w, FRAME.h);
  g.restore();
  // one column on the centre line: the mark, the line, the address, the promise
  if (art.wordmark) {
    const w = 520;
    const h = (w * art.wordmark.naturalHeight) / art.wordmark.naturalWidth;
    g.save();
    g.globalAlpha = a.full;
    g.drawImage(art.wordmark, cx - w / 2, 590 - h / 2 + 26 * (1 - easeOut((t - e.from) / 420)), w, h);
    g.restore();
  }
  drawLedLines(g, [...END_LINES.tagline], 'ivory', { x: TEXT_COLUMN.left, y: 740, w: TEXT_COLUMN.width, h: 250 }, 3.7, a.full, 1, 0);
  // the address: the menu's face, as wide as the words may safely be
  drawSiteName(g, cx, 1146, 84, a.full, TEXT_COLUMN.width);
  drawLedLines(g, [END_LINES.free], 'green', { x: TEXT_COLUMN.left, y: 1186, w: TEXT_COLUMN.width, h: 84 }, 2, a.full, 1, 0);
};

const drawSafeZones = (g: CanvasRenderingContext2D): void => {
  g.save();
  // what the platforms draw over the picture: the top bar, the caption, and the rail of buttons
  // (the rail only begins below the middle of the screen)
  g.fillStyle = 'rgba(234,68,48,.26)';
  g.fillRect(0, 0, FRAME.w, SAFE.top);
  g.fillRect(0, SAFE.bottom, FRAME.w, FRAME.h - SAFE.bottom);
  g.fillRect(SAFE.right, SAFE.railTop, FRAME.w - SAFE.right, SAFE.bottom - SAFE.railTop);
  // the column and its centre line
  g.strokeStyle = 'rgba(132,209,206,.9)';
  g.lineWidth = 3;
  g.setLineDash([16, 10]);
  g.strokeRect(COLUMN.left, SAFE.top, COLUMN.width, SAFE.floor - SAFE.top);
  g.beginPath();
  g.moveTo(COLUMN.centre, SAFE.top);
  g.lineTo(COLUMN.centre, SAFE.floor);
  g.stroke();
  g.restore();
};

/** The one colour behind everything. */
export const BACKGROUND = '#0a0a0b';

let backdrop: HTMLCanvasElement | null = null;
/**
 * THE BACKGROUND IS ONE EVEN FIELD, edge to edge: the game's near-black with a few faint stars, and
 * nothing else. No glow behind the board, no panel under it, no band across it (owner, 2026-12-02:
 * "the background creates a square under the board; I'd like the whole background to be the same").
 */
const drawBackdrop = (g: CanvasRenderingContext2D): void => {
  if (!backdrop) {
    backdrop = document.createElement('canvas');
    backdrop.width = FRAME.w;
    backdrop.height = FRAME.h;
    const b = backdrop.getContext('2d')!;
    b.fillStyle = BACKGROUND;
    b.fillRect(0, 0, FRAME.w, FRAME.h);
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

const layers = new Map<string, HTMLCanvasElement>();
/** A clear canvas the size of the board's band at the target's own resolution (reused per size). */
const boardLayer = (w: number, h: number): HTMLCanvasElement => {
  const key = `${w}x${h}`;
  let layer = layers.get(key);
  if (!layer) {
    if (layers.size >= 4) layers.delete(layers.keys().next().value as string);
    layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    layers.set(key, layer);
  }
  return layer;
};

/** Paint the frame at `t` ms. The context must already map 1080 x 1920 onto its canvas. */
export const drawFrame = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, tMs: number, o: DrawOptions = {}): void => {
  const t = Math.max(0, Math.min(script.durationMs, tMs));
  const shot = shotAt(script, t);
  const end = endCardAt(script, t);
  g.save();
  g.beginPath();
  g.rect(0, 0, FRAME.w, FRAME.h);
  g.clip();
  drawBackdrop(g);

  // THE BOARD'S LAYER: the board (and everything that moves with the camera) is drawn on a clear
  // layer of its own, the size of its band, and laid over the background. So a punch-in never slides
  // under the words above or the site's name below, and nothing done to the board (the spotlight,
  // the soft edges of a close-up) can tint the background around it.
  const band = LAYOUT.boardBand;
  const m = g.getTransform();
  const k = Math.hypot(m.a, m.b) || 1;
  const layer = boardLayer(Math.round(FRAME.w * k), Math.round((band.bottom - band.top) * k));
  const lg = layer.getContext('2d')!;
  lg.setTransform(1, 0, 0, 1, 0, 0);
  lg.globalCompositeOperation = 'source-over';
  lg.globalAlpha = 1;
  lg.clearRect(0, 0, layer.width, layer.height);
  lg.setTransform(k, 0, 0, k, 0, -band.top * k);
  const { space, view } = drawBoard(lg, script, art, shot, t);
  // in a close-up the layer's top and bottom edges fade to nothing (true transparency, not a strip
  // of colour), so the board melts into the same background that is everywhere else
  const close = clamp01((view.z - 1) * 4);
  if (close > 0) {
    lg.globalCompositeOperation = 'destination-out';
    for (const [from, to] of [[band.top, band.top + 34], [band.bottom, band.bottom - 34]] as const) {
      const fade = lg.createLinearGradient(0, from, 0, to);
      fade.addColorStop(0, `rgba(0,0,0,${close})`);
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = fade;
      lg.fillRect(0, Math.min(from, to), FRAME.w, 34);
    }
    lg.globalCompositeOperation = 'source-over';
  }
  g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);

  // impact frames: one bright beat when something big lands
  for (const f of script.flashes) {
    const dt = t - f.at;
    if (dt < 0 || dt >= f.ms) continue;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = f.alpha * (1 - dt / f.ms) ** 1.6;
    g.fillStyle = '#ffe9c4';
    g.fillRect(0, 0, FRAME.w, FRAME.h);
    g.restore();
  }

  drawTexts(g, script, t, end.lower);
  drawBars(g, script, t);
  drawWatermark(g, 1 - end.full, end.lower);
  drawHand(g, art, shot, t, space, view);
  drawCountdown(g, script, t);
  drawEndCard(g, script, art, t, end);
  if (o.safeZones) drawSafeZones(g);
  g.restore();
};
