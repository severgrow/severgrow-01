// CONTENT STUDIO — the frame painter: one script, one time, one 1080 x 1920 frame.
//
// `drawFrame` is a pure function of (script, art, t): it reads no clock and keeps no state between
// calls, so the preview, the exporter and the cover picture all paint the same frame for the same
// time. The board is the game's own BoardView, photographed by `capture.ts`; the cards are the
// game's card art; the lettering is the game's LED alphabet. The "ad layer" on top (camera, slow
// motion, flashes, particles, labels) exists only here and never touches the game.
import { LED_INK, toneFor } from '../player/light.js';
import { ledLayout, ledMessageWidth } from '../player/led-cells.js';
import { paintStrike } from '../replay/strike.js';
import { S } from '../ui/geom.js';
import { cardArtUrl } from '../ui/card-art.js';
import { CUT_NUMBER_CSS, CUT_NUMBER_PX } from '../ui/cut-number.js';
import type { CardFace } from '../ui/card-art.js';
import { WORDMARK_URL } from '../player/branding.js';
import { paintReplayFilm, warmReplayFilm } from '../replay/poster.js';
import { CELL_PITCH, UNLIT } from '../replay/led-plate.js';
import { captureBoard, clipOpponentSkin } from './capture.js';
import { cueFor, drawCue } from './cue.js';
import { cutNumberLook } from './cut-look.js';
import { paintCardLight } from './card-look.js';
import { MENU_ZOOM, PLANET_DISC, PLANET_LIGHT, loadEndPlanet } from './planet.js';
import type { EndPlanet } from './planet.js';
import type { BoardShots, HexBox } from './capture.js';
import { cellCut, cutPath } from './cell-cut.js';
import type { CellCut } from './cell-cut.js';
import {
  BOARD_FOOT, BOARD_HEAD, COLUMN, COUNT_LEAVE_MS, FRAME, LAYOUT, SAFE, TEXT_COLUMN, boardAtTime, cameraAt, clockAt, easeInOut, easeOut, shotAt, textAlpha, turnAt,
} from '../../../src/studio/script.js';
import { fanOf } from '../../../src/studio/fan.js';
import { setFoot } from '../../../src/studio/sets.js';
import { COVER, GRID_WINDOW, boardDistance, coverHook, coverMoment, coverSeries } from '../../../src/studio/cover.js';
import type { BoardStep, ClipScript, Rect, Shot, TextCue, TileAnim, Tone } from '../../../src/studio/script.js';
import type { Card } from '../../../src/engine/index.js';

export type StudioArt = {
  scenes: BoardShots[];
  cards: Partial<Record<CardFace, HTMLImageElement>>;
  wordmark: HTMLImageElement | null;
  /** The game's planet for the end card's background (null where WebGL is not available). */
  planet: EndPlanet | null;
};

export type DrawOptions = {
  safeZones?: boolean;
  /**
   * How strongly the game's film grain is painted: 1 is the game's own strength (the preview, the
   * cover). The exporter passes the gain the game's replay videos use for this encoder, measured so
   * the grain in the finished file looks the way it does in the game (replay/film-calibration.ts).
   */
  film?: number;
};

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
/** That number's tracking and its dark edges are the game's, read from the game's own rule (cut-look.ts). */
const CUT_NUMBER = cutNumberLook(CUT_NUMBER_CSS);
/** The board's ivory: the hairline rings of a tile that lands. */
const IVORY = '#f1eadc';

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;

const loadImageOnce = (url: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
/** A picture every clip needs: asked for a second time before it counts as missing. */
const loadImage = async (url: string): Promise<HTMLImageElement | null> => (await loadImageOnce(url)) ?? (await loadImageOnce(url));

let shared: Promise<Omit<StudioArt, 'scenes'>> | null = null;
const sharedArt = (): Promise<Omit<StudioArt, 'scenes'>> => {
  shared ??= (async () => {
    const faces: CardFace[] = ['s0', 's1', 's2', 's3', 'fruit', 'back'];
    const [word, ...sheets] = await Promise.all([loadImage(WORDMARK_URL), ...faces.map((f) => loadImage(cardArtUrl(f)))]);
    // A CLIP WITH NO CARDS OR NO MARK IS NOT A CLIP (owner, 2026-12-10: "see if there's any similar
    // issues"): a face that did not download used to be left out in silence, and the clip was shown,
    // and could be exported, with blank cards. It is now a failure the page can offer to try again.
    const lost = faces.filter((_, i) => !sheets[i]);
    if (lost.length > 0 || !word) throw new Error(`the clip's own pictures did not download (${[...lost, ...(word ? [] : ['mark'])].join(', ')})`);
    const cards: Partial<Record<CardFace, HTMLImageElement>> = {};
    faces.forEach((f, i) => {
      const img = sheets[i];
      if (img) cards[f] = img;
    });
    // the menu's own display face for the site's name, and the game's numerals for the points
    await Promise.all([document.fonts.load(`800 48px ${NAME_FACE}`), document.fonts.load(`700 40px ${POINTS_FACE}`)]).catch(() => undefined);
    await document.fonts.ready;
    // the game's own film grain, made ready once (replay/poster.ts: the tile the game itself uses)
    await warmReplayFilm();
    return { cards, wordmark: word ?? null, planet: await loadEndPlanet() };
  })();
  // (and a failure is not kept: the next clip asks again)
  const mine = shared;
  mine.catch(() => {
    if (shared === mine) shared = null;
  });
  return shared;
};

/** What every clip shares (the cards, the faces, the grain, the planet), made ready ahead of the first clip. */
export const warmSharedArt = (): Promise<void> => sharedArt().then(() => undefined, () => undefined);

/** Photograph every board a script needs. `boardPx` is the bitmap width (1800 for export). */
export const loadArt = async (script: ClipScript, boardPx: number, o: { urgent?: boolean } = {}): Promise<StudioArt> => {
  const base = await sharedArt();
  const scenes: BoardShots[] = [];
  // You wear Garden, or the earned set the script names; one opponent set for the whole clip, from
  // its first game's seed, and never the one you wear.
  const mine = script.set ?? 'forest';
  const theirs = clipOpponentSkin(script.scenes[0]?.states[0]?.seed ?? 0, mine);
  for (const scene of script.scenes) scenes.push(await captureBoard(scene.states, boardPx, theirs, mine, o));
  return { ...base, scenes };
};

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
  // the unlit cells, laid out from the centre so the grid is symmetric in the glass: the game's own
  // grid and its warm unlit dot (replay/led-plate.ts, which paints the game's display on a canvas)
  g.fillStyle = UNLIT;
  const px = CELL_PITCH.x * cell;
  const py = CELL_PITCH.y * cell;
  const cols = Math.floor((w - frame * 2) / px);
  const rows = Math.floor((h - frame * 2) / py);
  const x0 = w / 2 - ((cols - 1) * px) / 2;
  const y0 = h / 2 - ((rows - 1) * py) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.beginPath();
      g.arc(x0 + c * px, y0 + r * py, CELL_PITCH.r * cell, 0, Math.PI * 2);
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

/** One corner of a hexagon as the photographed board lays it (a flat side up), for the game's painters. */
const hexCorner = (x: number, y: number, r: number, i: number): { x: number; y: number } => ({ x: x + Math.cos((Math.PI / 3) * i) * r, y: y + Math.sin((Math.PI / 3) * i) * r });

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

/** How much of a scripted push-in the camera really makes (the board at rest is 1008 px wide, it was 812). */
const PUSH_IN = 0.7;
const viewAt = (script: ClipScript, shot: Shot, space: BoardSpace, t: number): View => {
  const cam = cameraAt(shot, t);
  const from = centroid(space, cam.from);
  const to = centroid(space, cam.focus);
  const px = lerp(from.x, to.x, cam.mix);
  const py = lerp(from.y, to.y, cam.mix);
  // (the board now fills the frame's width at rest, so a push-in goes less far than its script says:
  // the same close-up on screen as before, from a bigger board)
  const z = 1 + (cam.zoom - 1) * PUSH_IN;
  // zoom about the focus, and bring the focus most of the way to the middle of the board box
  const pull = clamp01((z - 1) * 2.4) * 0.72;
  let tx = space.x + px - px * z + (space.w / 2 - px) * pull;
  let ty = space.y + py - py * z + (space.h / 2 - py) * pull;
  // AN IMPACT IS A PRESS, NOT A SHAKE: the board dips a hair, like a key going down, and comes back
  // on one damped swing. No sideways jitter.
  let press = 0;
  for (const sh of script.shakes) {
    const dt = t - sh.at;
    if (dt < 0 || dt >= sh.ms) continue;
    press += (1 - dt / sh.ms) ** 2 * sh.amp * Math.cos(dt / 44);
  }
  if (press !== 0) {
    const pressed = z * (1 - 0.0007 * press);
    tx += (space.w / 2) * (z - pressed);
    ty += (space.h / 2) * (z - pressed) + 0.45 * press;
    return { z: pressed, tx, ty };
  }
  return { z, tx, ty };
};

const drawHexOf = (g: CanvasRenderingContext2D, bitmap: HTMLCanvasElement, space: BoardSpace, hex: CellCut, grow = 1.05): void => {
  const r = hex.r * grow;
  g.save();
  cutPath(g, hex, grow);
  const sx = Math.max(0, (hex.cx - r) / space.k);
  const sy = Math.max(0, (hex.cy - r) / space.k);
  const sw = Math.min(bitmap.width - sx, (r * 2) / space.k);
  const sh = Math.min(bitmap.height - sy, (r * 2 + hex.lip) / space.k);
  g.drawImage(bitmap, sx, sy, sw, sh, sx * space.k, sy * space.k, sw * space.k, sh * space.k);
  g.restore();
};
/** Every hex of these photographs in board space, and how far a tile's side hangs below it. */
const cutOf = (shots: BoardShots, space: BoardSpace, key: string, ...on: number[]): CellCut | null => {
  const cut = cellCut(key, shots.hexes, shots.lip, (k) => on.some((i) => shots.standing[i]?.has(k)));
  const to = (h: HexBox): HexBox => ({ cx: h.cx * space.k, cy: h.cy * space.k, r: h.r * space.k });
  return cut && { ...to(cut), lip: cut.lip * space.k, holes: cut.holes.map(to) };
};

const easeOutBack = (p: number): number => {
  const x = clamp01(p);
  const c = 1.9;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};

const drawTile = (g: CanvasRenderingContext2D, anim: TileAnim, t: number, shots: BoardShots, space: BoardSpace, step: BoardStep): void => {
  const from = shots.shots[step.from]!, to = shots.shots[step.to]!;
  const hex = cutOf(shots, space, anim.key, step.from, step.to);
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

/**
 * THE LIGHT ROUND A CARD THE CLIP POINTS AT is the display's own glow for that tone, at full
 * strength (player/light.ts `LED_INK`: the colour the game's dots throw). Read from the game, so a
 * tone the game retunes is retuned here. (Tiles are not outlined in it: they wear the game's tile
 * cue, cue.ts.)
 */
export const toneLight = (tone: Tone): string => LED_INK[tone].glow.replace(/^rgba\(([^)]+),[^,)]+\)$/, 'rgb($1)');

const drawBoard = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, shot: Shot, t: number, whole = false): { space: BoardSpace; view: View } => {
  const shots = art.scenes[shot.scene]!;
  const space = boardSpace(shots);
  // (`whole`: the cover shows the whole board at rest, whatever the clip's camera is doing then)
  const view = whole ? { z: 1, tx: space.x, ty: space.y } : viewAt(script, shot, space, t);
  const { base, step } = boardAtTime(shot, t);
  g.save();
  g.translate(view.tx, view.ty);
  g.scale(view.z, view.z);
  if (!step) g.drawImage(shots.shots[base]!, 0, 0, space.w, space.h);
  else {
    const from = shots.shots[step.from]!;
    const to = shots.shots[step.to]!;
    g.drawImage(from, 0, 0, space.w, space.h);
    for (const anim of step.tiles) drawTile(g, anim, t, shots, space, step);
    const last = step.tiles.reduce((n, a) => Math.max(n, a.at + a.ms), step.at);
    const fade = clamp01((t - last) / Math.max(1, step.settle - last));
    if (fade > 0) {
      g.save();
      g.globalAlpha *= easeInOut(fade);
      g.drawImage(to, 0, 0, space.w, space.h);
      g.restore();
    }
  }
  // THE TURN RIM (owner, 2026-12-03: "follow behavior from game - so the rim is highlighted only
  // during player's turn"): the game's own lit outline, photographed apart from the board, at the
  // game's own two strengths: the lamp while the player can move, the quiet trace otherwise.
  if (shots.rim) {
    const { light, swell } = turnAt(script, shot, t);
    const alpha = g.globalAlpha;
    // (the quiet trace's share of the lamp is the game's own, read off its styles: capture.ts `RimRest`)
    g.globalAlpha = alpha * lerp(shots.rim.rest.glow, 1, light);
    g.drawImage(shots.rim.glow, 0, 0, space.w, space.h);
    g.globalAlpha = alpha * lerp(shots.rim.rest.line, 1, light);
    g.drawImage(shots.rim.line, 0, 0, space.w, space.h);
    if (swell > 0) {
      // the lamp coming on: the same two pictures once more, for one breath
      g.globalAlpha = alpha * swell;
      g.drawImage(shots.rim.glow, 0, 0, space.w, space.h);
      g.drawImage(shots.rim.glow, 0, 0, space.w, space.h);
      g.globalAlpha = alpha * swell * 0.6;
      g.drawImage(shots.rim.line, 0, 0, space.w, space.h);
    }
    g.globalAlpha = alpha;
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
  // A WARNING ON WHAT IS ABOUT TO GO: a tile that will be wiped out wears the game's own light for
  // a tile a move destroys just before it leaves, so the viewer sees cause and effect.
  if (step) {
    for (const anim of step.tiles) {
      if (anim.kind !== 'leave') continue;
      const lead = Math.min(320, anim.at - step.at + 200);
      const p = (t - (anim.at - lead)) / lead;
      const hex = space.hex(anim.key);
      if (p < 0 || p >= 1 || !hex) continue;
      g.save();
      g.globalAlpha *= Math.sin(Math.PI * Math.min(1, p * 1.15));
      drawCue(g, shots.cues, 'doomed', hex);
      g.restore();
    }
  }

  // THE TILES A CLIP POINTS AT (a candidate move, or what a missing card would have changed) wear
  // the game's own tile cue (cue.ts): the mark of a chosen tile, or the game's preview of a move
  // where the script asks for a dashed outline ("what could have been") or marks several tiles. The
  // game's cue is light, never a flat or a dashed line, so a clip's is not either. Only when it
  // shows, and its slow breath, are the clip's.
  for (const o of script.outlines) {
    if (t < o.from || t >= o.to) continue;
    const a = Math.min(clamp01((t - o.from) / 180), clamp01((o.to - t) / 180));
    const breath = 0.9 + 0.1 * Math.sin((t - o.from) / 150);
    const cue = cueFor(o.tone, o.keys.length, !!o.dashed);
    g.save();
    g.globalAlpha *= a * breath;
    for (const key of o.keys) {
      const hex = space.hex(key);
      if (hex) drawCue(g, shots.cues, cue, hex);
    }
    g.restore();
  }

  // THE BOMB / BLAST is painted by the game's own strike painter, the one the game's replay videos
  // use (replay/strike.ts `paintStrike`: the burst over the struck cells, then the Bomb card or cards
  // on the target, on the game's one timing curve). It is given this board's cells and the size of
  // the game's hex, and draws the rest itself.
  for (const s of script.strikes) {
    if (t < s.at || t > s.at + s.ms) continue;
    const cells = s.area.flatMap((key) => {
      const hex = space.hex(key);
      // (the painter reads where a cell is; what stands on it is already in the photograph)
      return hex ? [{ key, x: hex.cx, y: hex.cy, owner: null, strength: 0, root: false, terrain: 'normal' as const }] : [];
    });
    const alpha = g.globalAlpha;
    paintStrike(g, { hex: S * shots.unit * space.k, cells }, { target: s.target, area: s.area, cards: s.cards }, (t - s.at) / s.ms, art.cards.fruit ?? null, hexCorner);
    g.globalAlpha = alpha;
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
    if (b.kind === 'dust') {
      // a tile that lands sends one hairline ring out from its own edge, and that is all
      const p = dt / 520;
      if (p >= 1) continue;
      g.save();
      g.globalAlpha *= (1 - p) ** 2 * 0.55;
      g.strokeStyle = IVORY;
      g.lineWidth = 0.8 + 1.6 * (1 - p);
      hexPath(g, hex.cx, hex.cy, hex.r * (1 + 0.3 * easeOut(p)));
      g.stroke();
      g.restore();
      continue;
    }
    const next = rng(hashKey(`${b.key}|${b.at}|${b.kind}`));
    const ember = b.kind === 'ember';
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < b.count; i++) {
      const angle = next() * Math.PI * 2;
      const speed = (ember ? 2.6 : 1.5) * hex.r * (0.35 + next());
      const life = 620 + next() * 620;
      const size = hex.r * (0.05 + next() * 0.07);
      const spin = next() * Math.PI;
      const p = dt / life;
      if (p >= 1) continue;
      const travel = easeOut(p);
      const x = hex.cx + Math.cos(angle) * speed * travel;
      const y = hex.cy + Math.sin(angle) * speed * travel + (ember ? hex.r * 0.5 * p * p : -hex.r * 0.9 * p);
      g.globalAlpha = (1 - p) ** 0.7 * 0.95;
      if (!ember) {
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
        g.fillStyle = i % 2 ? '#ff7a3c' : '#ffd08a';
        g.beginPath();
        g.arc(x, y, size * (1 - p * 0.5), 0, Math.PI * 2);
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
  // THE TURN CHANGES HANDS (clips of several turns): a ring on the home of the side about to move
  for (const pulse of script.pulses) {
    if (t < pulse.from || t >= pulse.to) continue;
    const hex = space.hex(pulse.key);
    if (!hex) continue;
    const span = (pulse.to - pulse.from) / 2;
    const p = ((t - pulse.from) % span) / span;
    const colour = pulse.side === 0 ? '#c4f59c' : '#ff5a44';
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
  // THE COUNT, in the game's own form for the number over a cut: its numerals with a soft dark
  // edge, no box, no bounce, no line under them. Green when it is good for the player, red when it
  // is good for the opponent. It comes up a few pixels, steps once per tile, holds, and leaves upward.
  const drawn = g.getTransform();
  const device = Math.hypot(drawn.a, drawn.b) || 1;
  for (const c of script.counts) {
    const first = c.ticks[0]!.at;
    const hex = space.hex(c.key);
    if (t < first || t >= c.leave + COUNT_LEAVE_MS || !hex) continue;
    let n = c.ticks[0]!.n;
    let tickAt = first;
    for (const tick of c.ticks) {
      if (tick.at > t) break;
      n = tick.n;
      tickAt = tick.at;
    }
    // the game's own sizes (ui/cut-number.ts) at this board's scale
    const px = hex.r / 33;
    const size = (c.major ? CUT_NUMBER_PX.major : CUT_NUMBER_PX.minor) * px;
    const arrive = easeOut((t - first) / 160);
    let dy = 4 * px * (1 - arrive);
    let alpha = arrive;
    if (tickAt > first) {
      const step = easeOut((t - tickAt) / 130);
      dy += 3 * px * (1 - step);
      alpha *= 0.55 + 0.45 * step;
    }
    const going = (t - c.leave) / COUNT_LEAVE_MS;
    if (going > 0.5) {
      const out = easeOut((going - 0.5) * 2);
      dy -= 8 * px * out;
      alpha *= 1 - out;
    }
    const text = `${n > 0 ? '+' : '\u2212'}${Math.abs(n)}`;
    const x = hex.cx;
    // the foot of the figures: just above the hex (or just below it, when two counts share one)
    let y = c.below ? hex.cy + hex.r * 0.66 + size * 0.74 : hex.cy - hex.r * 0.66;
    // never where a close-up melts away (under the display, behind the cards)
    y = Math.max((BOARD_HEAD - 4 - view.ty) / view.z + size * 0.8, Math.min((BOARD_FOOT - 2 - view.ty) / view.z, y));
    g.save();
    g.globalAlpha *= alpha;
    g.font = `700 ${size.toFixed(2)}px ${POINTS_FACE}`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${CUT_NUMBER.tracking}em`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = COUNT_INK[c.tone];
    // a crisp dark edge first: the clip's own, for its own two inks (green figures on green grass
    // need it; the game's number is ivory)
    g.strokeStyle = 'rgba(10,12,11,.62)';
    g.lineWidth = Math.max(2, size * 0.085);
    g.lineJoin = 'round';
    g.strokeText(text, x, y + dy);
    // then the game's own dark edges, the ones that let its number read on grass and on stone alike
    for (const edge of CUT_NUMBER.edges) {
      g.shadowColor = edge.ink;
      g.shadowBlur = edge.blur * px * device;
      g.shadowOffsetX = edge.dx * px * device;
      g.shadowOffsetY = edge.dy * px * device;
      g.fillText(text, x, y + dy);
    }
    // (nothing under the figures: owner, 2026-12-03, "no underscore under the -2 or -10 points")
    g.restore();
  }
  g.restore();
  return { space, view };
};

// ---- the hand -----------------------------------------------------------------------------------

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

/** The Bloom's own aqua (the game's light on a card picked toward a Bloom, and on the board). */
const BLOOM_LIGHT = 'rgb(143,211,201)';
/** How far a card that can Bloom stands above its neighbours in the fan, in frame pixels. */
const BLOOM_LIFT = 14;
const drawHand = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, shot: Shot, t: number, space: BoardSpace, view: View): void => {
  const hand = shot.hand;
  const ghostOn = !!hand.ghost && t >= hand.ghost.from && t < hand.ghost.to + 400;
  // THE FAN (src/studio/fan.ts): symmetric about the centre line, wholly inside its slot, and it
  // closes up about the centre line when a card leaves it.
  const LIT = 1.05;
  const fan = fanOf(hand);
  const { w, h } = fan;
  const reset = hand.resetAt !== undefined && t >= hand.resetAt;
  const litNow = hand.lit.filter((l) => t >= l.from && t < l.to);
  const anyLit = litNow.length > 0;
  // CARDS THAT CAN BLOOM NOW wear the Bloom's own light, as in the game (owner, 2026-12-03: "make
  // available blooms on hand be visible as bloom before they're being placed"): only while the
  // player can move, and only the cards the engine says could Bloom right then.
  const move = turnAt(script, shot, t);
  hand.cards.forEach((card, i) => {
    const play = reset ? undefined : hand.plays.find((p) => p.card === card.id);
    // A PLAYED CARD FLIES FROM WHERE IT SITS (owner, 2026-12-03: "natural flight from the hand onto
    // the board"): from its seat at the moment it is played, not from an older place in the fan
    const flying = !!play && t >= play.at;
    const at = flying ? fan.flightFrom(i)! : fan.seat(i, t);
    const lit = litNow.find((l) => l.cards.includes(card.id));
    let x = at.x;
    let y = at.y;
    let rot = at.rot;
    let scale = 1;
    let alpha = anyLit && !lit ? 0.42 : 1;
    if (reset) alpha *= clamp01((t - hand.resetAt!) / 220);
    // a drawn card comes up into the fan; a thrown one sinks out of it
    const slide = Math.max(fan.coming(card.id, t), fan.going(card.id, t));
    if (slide > 0 && !flying) {
      if (slide >= 1) return;
      y += slide * h * 0.7;
      alpha *= 1 - slide;
    }
    if (play && t >= play.at) {
      const p = clamp01((t - play.at) / play.ms);
      const hex = space.hex(play.to);
      if (p >= 1 || !hex) return;
      const tx = view.tx + hex.cx * view.z;
      const ty = view.ty + hex.cy * view.z;
      // exactly as it stood a moment before: a Bloom card still lifted, a lit card still a hair bigger
      const then = turnAt(script, shot, play.at);
      const lifted = then.blooms.includes(card.id) ? BLOOM_LIFT * then.light : 0;
      const grown = hand.lit.some((l) => l.cards.includes(card.id) && play.at > l.from && play.at <= l.to) ? LIT : 1;
      const pose = (q: number): { x: number; y: number; rot: number; scale: number } => {
        const e = easeInOut(q);
        return { x: lerp(at.x, tx, e), y: lerp(at.y - lifted, ty, e) - 90 * Math.sin(Math.PI * q), rot: at.rot * (1 - e), scale: lerp(grown, (hex.r * view.z * 1.5) / h, e) };
      };
      alpha = p > 0.82 ? 1 - (p - 0.82) / 0.18 : 1;
      // the card in the air leaves two faint after-images behind it: speed you can see
      for (const [lag, share] of [[0.07, 0.12], [0.035, 0.24]] as const) {
        if (p - lag <= 0) continue;
        const was = pose(p - lag);
        g.save();
        g.globalAlpha *= alpha * share;
        g.translate(was.x, was.y);
        g.rotate(was.rot);
        g.scale(was.scale, was.scale);
        drawCardFace(g, art, card, w, h);
        g.restore();
      }
      ({ x, y, rot, scale } = pose(p));
    } else if (!lit && move.light > 0 && move.blooms.includes(card.id) && slide <= 0) {
      // the game's light for a Bloom card (player/information.ts: a tight glow and a wide one, in
      // the Bloom's aqua, and never a contour line), at this card's size
      // and they stand a little proud of the fan, so it is plain WHICH cards make the Bloom
      y -= BLOOM_LIFT * move.light;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.fillStyle = BLOOM_LIGHT;
      for (const [blur, strength] of [[9, 0.85], [26, 0.8], [46, 0.6]] as const) {
        g.globalAlpha = alpha * move.light * strength;
        g.shadowColor = BLOOM_LIGHT;
        g.shadowBlur = blur;
        roundRect(g, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, w * 0.06);
        g.fill();
      }
      g.restore();
    } else if (lit) {
      const pulse = 0.5 + 0.5 * Math.sin((t - lit.from) / 170);
      scale = LIT;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.shadowColor = toneLight(lit.tone);
      g.shadowBlur = 14 + 10 * pulse;
      g.strokeStyle = toneLight(lit.tone);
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
    // a card in the air is further from the table: its shadow falls lower and softer at the top of its arc
    const air = play && t >= play.at ? Math.sin(Math.PI * clamp01((t - play.at) / play.ms)) : 0;
    g.shadowColor = `rgba(0,0,0,${0.55 - 0.13 * air})`;
    g.shadowBlur = 14 + 30 * air;
    g.shadowOffsetY = 6 + 34 * air;
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
    g.fillStyle = '#101211';
    g.fill();
    g.shadowColor = 'transparent';
    drawCardFace(g, art, card, w, h);
    // under the game's one lamp: light on the top edge, shade on the bottom edge (card-look.ts)
    paintCardLight(g, w, h, w * 0.06);
    g.restore();
  });
  // THE OPPONENT'S CARD comes down from above the board onto its hex, face up: a real card of theirs
  for (const f of hand.foe ?? []) {
    const p = (t - f.at) / f.ms;
    const hex = space.hex(f.to);
    if (p < 0 || p >= 1 || !hex) continue;
    const e = easeInOut(p);
    const tx = view.tx + hex.cx * view.z;
    const ty = view.ty + hex.cy * view.z;
    const small = (hex.r * view.z * 1.5) / h;
    const pose = (q: number): { x: number; y: number; rot: number; scale: number } => {
      const k = easeInOut(q);
      return { x: lerp(COLUMN.centre + (tx - COLUMN.centre) * 0.4, tx, k), y: lerp(BOARD_HEAD - 12 + h * 0.3, ty, k), rot: -0.16 * (1 - k), scale: lerp(0.62, small, k) };
    };
    const alpha = Math.min(clamp01(p / 0.16), p > 0.82 ? 1 - (p - 0.82) / 0.18 : 1);
    for (const [lag, share] of [[0.07, 0.12], [0.035, 0.24], [0, 1]] as const) {
      if (p - lag < 0) continue;
      const at = pose(p - lag);
      g.save();
      g.globalAlpha *= alpha * share;
      g.translate(at.x, at.y);
      g.rotate(at.rot);
      g.scale(at.scale, at.scale);
      if (lag === 0) {
        g.shadowColor = 'rgba(0,0,0,.55)';
        g.shadowBlur = 14;
        g.shadowOffsetY = 6;
        roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
        g.fillStyle = '#101211';
        g.fill();
        g.shadowColor = 'transparent';
      }
      drawCardFace(g, art, f.card, w, h);
      if (lag === 0) paintCardLight(g, w, h, w * 0.06);
      g.restore();
    }
    void e;
  }
  // the card that is not there: a dashed outline with its face barely lit
  if (hand.ghost && ghostOn) {
    const gh = hand.ghost;
    const at = fan.seatAfter(t);
    const a = Math.min(clamp01((t - gh.from) / 260), clamp01((gh.to + 400 - t) / 400));
    const pulse = 0.6 + 0.4 * Math.sin((t - gh.from) / 190);
    g.save();
    g.translate(at.x, at.y);
    g.rotate(at.rot);
    g.globalAlpha *= a * 0.34;
    drawCardFace(g, art, gh, w, h);
    g.globalAlpha = a * pulse;
    g.strokeStyle = toneLight('cyan');
    g.shadowColor = toneLight('cyan');
    g.shadowBlur = 18;
    g.lineWidth = 5;
    g.setLineDash([12, 9]);
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.07);
    g.stroke();
    g.restore();
  }
};

// ---- the instrument layer: words, score, clock, countdown, brand ---------------------------------

/** How long a line takes to be written across the display. */
const WRITE_MS = 280;
const written = (cue: TextCue, t: number): number => (cue.pop && !cue.instant ? Math.max(0.02, easeOut((t - cue.from) / WRITE_MS)) : 1);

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

const drawTexts = (g: CanvasRenderingContext2D, script: ClipScript, t: number, endLower: number): void => {
  // the display: always there, like the cockpit's; the words on it change
  const hook = LAYOUT.slots.hook;
  drawPlate(g, hook, 3.2, 1);
  let lit = endLower;
  for (const cue of script.texts) {
    const a = textAlpha(cue, t) * (1 - endLower);
    lit = Math.max(lit, textAlpha(cue, t));
    if (a > 0) drawLedLines(g, cue.lines, cue.tone, hook, 4.4, a, written(cue, t), 17, cue.tones);
  }
  // the Blitz clock takes the display whenever no words are on it
  const sec = clockAt(script, t);
  if (sec !== null && script.clock && t >= script.clock.from && lit < 1 && !script.countdown.some((c) => t >= c.at && t < c.at + c.ms)) {
    const tone: Tone = sec <= 3 ? 'red' : sec <= 5 ? 'amber' : 'ivory';
    drawLedLines(g, [`0:${String(sec).padStart(2, '0')}`], tone, hook, 5.6, 1 - lit, 1, 17);
  }
  drawSheen(g, hook, (t - SHEEN.from) / SHEEN.ms, 0.1);
};

/** 3 · 2 · 1 on the big display: one large digit, dead centre, written in an instant. */
const drawCountdown = (g: CanvasRenderingContext2D, script: ClipScript, t: number): void => {
  const c = script.countdown.find((x) => t >= x.at && t < x.at + x.ms);
  if (!c) return;
  const p = (t - c.at) / c.ms;
  drawLedLines(g, [String(c.n)], 'amber', LAYOUT.slots.hook, 6, Math.min(clamp01(p / 0.08), 1 - clamp01((p - 0.82) / 0.18)), Math.max(0.02, easeOut(p * 6)), 17);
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

/**
 * THE MARK, in the middle of the band above the display (owner, 2026-12-03: "centered in that space
 * vertically and horizontally place the kanji logo. make sure spacing alignment vertical symmetry is
 * there"). It is centred by its INK, not by its picture's box, so the air above it, under it and on
 * both sides is truly equal.
 */
const drawTopMark = (g: CanvasRenderingContext2D, art: StudioArt, alpha: number): void => {
  const img = art.wordmark;
  if (!img || alpha <= 0.01) return;
  const ink = markInk(img);
  const box = LAYOUT.slots.mark;
  const k = Math.min(box.h / ink.h, box.w / ink.w);
  g.save();
  g.globalAlpha *= alpha * 0.92;
  g.drawImage(img, box.x + box.w / 2 - (ink.x + ink.w / 2) * k, box.y + box.h / 2 - (ink.y + ink.h / 2) * k, img.naturalWidth * k, img.naturalHeight * k);
  g.restore();
};

export const END_LINES = Object.freeze({
  tagline: ['SMALL BOARD.', 'BIG DECISIONS.'], site: 'FUTASAKU.COM',
  /** The foot of the end card, in the menu's face (the separator is the menu's own middle dot).
   *  Launch 1.0 (owner, 2026-12-15): the old foot is retired; the game is out. */
  foot: 'OUT NOW · PLAY TODAY',
  /** The same words for the loop's compact card, in the display's alphabet. */
  footLed: 'OUT NOW • PLAY TODAY',
});

/**
 * THE END CARD'S WORDS, ONE COLUMN (owner, 2026-12-03: "make sure the end screen is always nicely
 * spaced out and aligned and look very designed"). From the top: the kanji mark, FUTASAKU.COM
 * straight under it in the menu's own face, the line in the display's dots, and at the foot
 * "OUT NOW · PLAY TODAY" (launch 1.0, owner 2026-12-15; it was "OPEN BETA · SIGN UP NOW", owner
 * 2026-12-02; no "free, no download", no dash, no hairline).
 *
 * It is set like a title block, by three rules that hold on every clip:
 *   - ONE WIDTH. The ink of the mark, of the address, of the line's longer row and of the foot is
 *     exactly `width` wide, so the block has two straight edges, the same each side of the centre line.
 *   - ONE GAP. The same air (`gap`) stands between the mark, the address, and each row of the line.
 *   - ONE MIDDLE (owner, 2026-12-03: "group kanji logo, futasaku.com and small board big decisions,
 *     have it centered in the planet, and then make the planet be in the centre of the screen
 *     vertically too, and then open beta sign up now is centered vertically too in the space
 *     that's left under the planet"). The block's middle is the middle of the planet's disc, the
 *     disc's middle is the middle of the frame, and the foot's capitals stand in the middle of
 *     the space between the disc and the bottom of the frame.
 * Everything is measured from the ink (the mark's picture has a margin, letters have side bearings),
 * never from a box around it.
 */
export const END_BLOCK = Object.freeze({ width: TEXT_COLUMN.width, gap: 48, centre: PLANET_DISC.cy });
/** The foot's capitals are centred in the space left under the planet (owner, 2026-12-03). */
export const END_FOOT = Object.freeze({ middle: (PLANET_DISC.cy + PLANET_DISC.radius + FRAME.h) / 2 });

type LedInk = { left: number; top: number; w: number; h: number };
const ledInks = new Map<string, LedInk>();
/** Where the lit dots of a row of the display's lettering are, at scale 1 (their own edges, not the cell's). */
const ledInk = (text: string): LedInk => {
  let box = ledInks.get(text);
  if (!box) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const dot of ledLayout(text, false, toneFor('ivory') as Tone, 1).dots) {
      const r = dot.r * DOT.radius;
      x0 = Math.min(x0, dot.x - r);
      x1 = Math.max(x1, dot.x + r);
      y0 = Math.min(y0, dot.y - r);
      y1 = Math.max(y1, dot.y + r);
    }
    box = x1 > x0 ? { left: x0, top: y0, w: x1 - x0, h: y1 - y0 } : { left: 0, top: 0, w: 1, h: 1 };
    ledInks.set(text, box);
  }
  return box;
};

type NameInk = { left: number; ink: number };
const nameInks = new Map<string, NameInk>();
/**
 * A line in the menu's face (Besley 800) set so that its INK is exactly `width` wide. Returns the
 * type size, how far the ink starts left of where the line is written, and the height of its capitals.
 */
const nameSize = (g: CanvasRenderingContext2D, text: string, tracking: number, width: number): { size: number; left: number; cap: number } => {
  const key = `${text}|${tracking}`;
  let m = nameInks.get(key);
  if (!m || !nameCap) {
    g.save();
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${tracking}em`;
    g.font = `800 100px ${NAME_FACE}`;
    g.textAlign = 'left';
    const box = g.measureText(text);
    m = { left: box.actualBoundingBoxLeft, ink: box.actualBoundingBoxLeft + box.actualBoundingBoxRight || 1 };
    nameCap ||= g.measureText('F').actualBoundingBoxAscent / 100 || 0.7;
    g.restore();
    nameInks.set(key, m);
  }
  const size = (100 * width) / m.ink;
  return { size, left: (m.left * size) / 100, cap: nameCap * size };
};
/** Writes that line: its ink from `cx - width / 2` to `cx + width / 2`, its capitals standing on `foot`. */
const drawNameLine = (g: CanvasRenderingContext2D, text: string, tracking: number, cx: number, foot: number, width: number): void => {
  const at = nameSize(g, text, tracking, width);
  g.save();
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${tracking}em`;
  g.font = `800 ${at.size.toFixed(2)}px ${NAME_FACE}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#f2ede4';
  g.fillText(text, cx - width / 2 + at.left, foot);
  g.restore();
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
 * THE FOOT'S WORDS: "OUT NOW · PLAY TODAY", or, in a clip that shows off an earned set, how that
 * set is yours (owner, 2026-12-06, clip idea 4: src/studio/sets.ts). One line either way, in the
 * same face at the same width.
 */
const footOf = (script: ClipScript): string => (script.set ? setFoot(script.set).name : END_LINES.foot);

const drawEndFoot = (g: CanvasRenderingContext2D, since: number, alpha: number, text: string): void => {
  // it arrives a beat after the block, rising a little into place
  const arrive = easeOut((since - 420) / 460);
  const a = alpha * arrive;
  if (a <= 0.01) return;
  const cap = nameSize(g, text, 0.035, END_BLOCK.width).cap;
  g.save();
  g.globalAlpha *= a;
  drawNameLine(g, text, 0.035, COLUMN.centre, END_FOOT.middle + cap / 2 + 14 * (1 - arrive), END_BLOCK.width);
  g.restore();
};

/** How much of the frame the end card covers (0-1), and how lit the loop's compact card is. */
const endCardAt = (script: ClipScript, t: number): { full: number; lower: number } => {
  const e = script.endCard;
  // (a won game's ending is its own choreography: see drawWinEnding)
  if (e.win || t < e.from || t >= e.to) return { full: 0, lower: 0 };
  const up = easeOut((t - e.from) / 280);
  // it lifts at its end, and is gone one frame before the clip is: the last frame is the first frame
  const down = e.out > 0 ? clamp01((e.to - 40 - t) / e.out) : 1;
  const a = Math.min(up, down);
  return e.mode === 'lower' ? { full: 0, lower: a } : { full: a, lower: 0 };
};

/** The soft shade where the card's words stand, so they read on a busy planet as they do on the menu's. */
const drawPlanetShade = (g: CanvasRenderingContext2D, alpha: number): void => {
  if (alpha <= 0.004) return;
  const shade = g.createRadialGradient(PLANET_DISC.cx, PLANET_DISC.cy, 60, PLANET_DISC.cx, PLANET_DISC.cy, PLANET_DISC.radius * 1.04);
  shade.addColorStop(0, `rgba(6,7,8,${0.6 * alpha})`);
  shade.addColorStop(0.6, `rgba(6,7,8,${0.46 * alpha})`);
  shade.addColorStop(1, 'rgba(6,7,8,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, FRAME.w, FRAME.h);
};

/** The card's words: the mark, the address under it, the line, the foot. `since` is ms since they began to arrive. */
const drawEndWords = (g: CanvasRenderingContext2D, art: StudioArt, since: number, alpha: number, foot: string): void => {
  if (alpha <= 0.004) return;
  const cx = COLUMN.centre;
  const W = END_BLOCK.width;
  const gap = END_BLOCK.gap;
  // THE MEASURE OF EVERY ROW, before any is drawn: the block is then set around its own middle
  const ink = art.wordmark ? markInk(art.wordmark) : null;
  const markH = ink ? (W * ink.h) / ink.w : 0;
  const site = nameSize(g, END_LINES.site, -0.03, W);
  const led = Math.round((W / Math.max(...END_LINES.tagline.map((line) => ledInk(line).w))) * 100) / 100;
  const row = Math.max(...END_LINES.tagline.map((line) => ledInk(line).h)) * led;
  const rows = END_LINES.tagline.length;
  const total = (ink ? markH + gap : 0) + site.cap + rows * (gap + row);
  let y = END_BLOCK.centre - total / 2;
  // each row arrives a breath after the one above it, rising a little into place
  let n = 0;
  const arrive = (): { a: number; rise: number } => {
    const p = easeOut((since - 90 * n++) / 420);
    return { a: alpha * p, rise: 18 * (1 - p) };
  };

  if (art.wordmark && ink) {
    const at = arrive();
    const k = W / ink.w;
    g.save();
    g.globalAlpha *= at.a;
    g.drawImage(art.wordmark, cx - W / 2 - ink.x * k, y + at.rise - ink.y * k, art.wordmark.naturalWidth * k, art.wordmark.naturalHeight * k);
    g.restore();
    y += markH + gap;
  }

  // the address, straight under the mark: the menu's face, exactly as wide as the block; once it has
  // arrived, one slow light crosses the letters (and only the letters), like a foil stamp
  {
    const at = arrive();
    const m = g.getTransform();
    const k = Math.hypot(m.a, m.b) || 1;
    const box = { w: W + 40, h: Math.ceil(site.cap) + 60 };
    const lit = boardLayer(Math.round(box.w * k), Math.round(box.h * k));
    const lg = lit.getContext('2d')!;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    lg.globalAlpha = 1;
    lg.clearRect(0, 0, lit.width, lit.height);
    lg.setTransform(k, 0, 0, k, 0, 0);
    drawNameLine(lg, END_LINES.site, -0.03, box.w / 2, 30 + site.cap, W);
    const pass = (since - 520) / 900;
    if (pass > 0 && pass < 1) {
      const x = -160 + (box.w + 320) * easeInOut(pass);
      const light = lg.createLinearGradient(x - 110, 0, x + 110, 60);
      light.addColorStop(0, 'rgba(255,214,150,0)');
      light.addColorStop(0.5, 'rgba(255,214,150,.85)');
      light.addColorStop(1, 'rgba(255,214,150,0)');
      lg.globalCompositeOperation = 'source-atop';
      lg.fillStyle = light;
      lg.fillRect(0, 0, box.w, box.h);
    }
    g.save();
    g.globalAlpha *= at.a;
    g.drawImage(lit, cx - box.w / 2, y + at.rise - 30, box.w, box.h);
    g.restore();
    y += site.cap + gap;
  }

  // the line, in the display's dots: its longer row is exactly as wide as the block
  for (const line of END_LINES.tagline) {
    const at = arrive();
    if (at.a > 0.003) {
      const sprite = ledSprite(line, 'ivory', led);
      const pad = Math.ceil(6 * led);
      g.save();
      g.globalAlpha *= at.a;
      const dots = ledInk(line);
      g.drawImage(sprite, cx - (dots.w * led) / 2 - dots.left * led - pad, y + at.rise - dots.top * led - pad);
      g.restore();
    }
    y += row + gap;
  }
  drawEndFoot(g, since, alpha, foot);
};

const drawEndCard = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, t: number, a: { full: number; lower: number }): void => {
  if (a.lower > 0) {
    // the loop's end card is written on the big display itself, so it covers nothing; the address
    // is the name under the board, which lifts while the card is up (see drawWatermark)
    const hook = LAYOUT.slots.hook;
    const half = (hook.h - 40) / 2;
    drawLedLines(g, ['SMALL BOARD. BIG DECISIONS.'], 'ivory', { x: hook.x, y: hook.y + 20, w: hook.w, h: half }, 1.95, a.lower, 1, 8);
    drawLedLines(g, [script.set ? setFoot(script.set).led : END_LINES.footLed], 'green', { x: hook.x, y: hook.y + 20 + half, w: hook.w, h: half }, 1.95, a.lower, 1, 8);
    return;
  }
  if (a.full <= 0) return;
  const e = script.endCard;
  g.save();
  g.globalAlpha = a.full;
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, FRAME.w, FRAME.h);
  g.restore();
  // THE PLANET BEHIND THE CARD, the way it stands behind the game's menu (the game's own renderer,
  // its own sky, turning slowly), only quieter, so the words lead.
  if (art.planet) {
    art.planet.paint(g, { q: art.planet.menuQ(t - e.from), zoom: MENU_ZOOM, alpha: a.full * PLANET_LIGHT, mine: false, drift: t - e.from });
    drawPlanetShade(g, a.full);
  }
  drawEndWords(g, art, t - e.from, a.full, footOf(script));
};

// ---- a won game's ending: the board becomes a tile, and the tile goes to the planet ---------------

/** A hexagon standing on a point (the board's own outline, and a planet tile seen north up). */
const pointyHex = (g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void => {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
};

/** The tile's width when it lands, in frame pixels: the planet is seen this close at that moment. */
export const LANDING_TILE_PX = 168;
/** The tile the board gathers into, before it flies: its circumradius and where it floats. */
const GATHERED = Object.freeze({ r: 150, cx: 540, cy: 900 });
/** The player's colour on the planet, lit: the light that keeps their tile in sight once the view has pulled back. */
const BEACON = '198,244,170';
/** The other side's red (the board's own red for the opponent), for the ring when a tile is taken. */
const TAKEN_RED = '#ea4430';

/**
 * THE BOARD'S OWN OUTLINE, the jagged one its hexes make, as points around the board's middle (in
 * the board picture's pixels): `a` is each point's direction and `r` how far out it is. `reach` is
 * the farthest of them: the circumradius of the straight-edged hexagon the board fits in.
 */
type Outline = { cx: number; cy: number; reach: number; pts: { a: number; r: number }[] };
const outlines = new WeakMap<BoardShots, Outline | null>();
const boardOutline = (shots: BoardShots): Outline | null => {
  if (outlines.has(shots)) return outlines.get(shots)!;
  let made: Outline | null = null;
  const cells = Object.values(shots.hexes);
  if (cells.length >= 7) {
    // the hexes tile the board (drawn a little uneven, as the game draws it): the nearest two
    // centres tell which way the tiling lies
    let near = Infinity;
    let lie = 0;
    for (const p of cells) {
      for (const q of cells) {
        const d = Math.hypot(q.cx - p.cx, q.cy - p.cy);
        if (d > 0.5 && d < near - 0.01) {
          near = d;
          lie = Math.atan2(q.cy - p.cy, q.cx - p.cx);
        }
      }
    }
    const first = Math.round((lie + Math.PI / 6) / (Math.PI / 6)) * (Math.PI / 6);
    // every corner of every hex; corners of neighbouring hexes that fall together are one corner
    const corners: { x: number; y: number; n: number }[] = [];
    const cornerAt = (x: number, y: number, reach: number): number => {
      for (let i = 0; i < corners.length; i++) {
        const c = corners[i]!;
        if (Math.hypot(c.x / c.n - x, c.y / c.n - y) < reach) {
          c.x += x;
          c.y += y;
          c.n++;
          return i;
        }
      }
      corners.push({ x, y, n: 1 });
      return corners.length - 1;
    };
    // every edge of every hex; an edge only one hex has is the board's outline
    const edges = new Map<string, [string, string] | null>();
    for (const c of cells) {
      const rt = c.r * 1.035;
      const keys: string[] = [];
      for (let i = 0; i < 6; i++) keys.push(String(cornerAt(c.cx + Math.cos(first + (Math.PI / 3) * i) * rt, c.cy + Math.sin(first + (Math.PI / 3) * i) * rt, rt * 0.3)));
      for (let i = 0; i < 6; i++) {
        const u = keys[i]!;
        const v = keys[(i + 1) % 6]!;
        const id = Number(u) < Number(v) ? `${u}|${v}` : `${v}|${u}`;
        edges.set(id, edges.has(id) ? null : [u, v]);
      }
    }
    const at = new Map<string, { x: number; y: number }>();
    corners.forEach((c, i) => at.set(String(i), { x: c.x / c.n, y: c.y / c.n }));
    const next = new Map<string, string[]>();
    for (const e of edges.values()) {
      if (!e) continue;
      next.set(e[0], [...(next.get(e[0]) ?? []), e[1]]);
      next.set(e[1], [...(next.get(e[1]) ?? []), e[0]]);
    }
    const start = [...next.keys()][0];
    const loop: string[] = [];
    let prev = '';
    let here = start;
    while (here !== undefined && loop.length <= next.size) {
      loop.push(here);
      const on: string | undefined = (next.get(here) ?? []).find((k) => k !== prev);
      prev = here;
      here = on;
      if (here === start) break;
    }
    if (here === start && loop.length === next.size && loop.length >= 12) {
      const cx = cells.reduce((n, c) => n + c.cx, 0) / cells.length;
      const cy = cells.reduce((n, c) => n + c.cy, 0) / cells.length;
      const pts: { a: number; r: number }[] = [];
      // (each edge in five, so a straight side of the tile is met closely by the points between corners)
      const STEPS = 5;
      loop.forEach((key, i) => {
        const p = at.get(key)!;
        const q = at.get(loop[(i + 1) % loop.length]!)!;
        for (let k = 0; k < STEPS; k++) {
          const x = lerp(p.x, q.x, k / STEPS) - cx;
          const y = lerp(p.y, q.y, k / STEPS) - cy;
          pts.push({ a: Math.atan2(y, x), r: Math.hypot(x, y) });
        }
      });
      // and a point exactly where each corner of the tile will be, so its six corners come out sharp
      for (let c = 0; c < 6; c++) {
        const corner = Math.atan2(Math.sin(Math.PI / 6 + (Math.PI / 3) * c), Math.cos(Math.PI / 6 + (Math.PI / 3) * c));
        const turn = (x: number): number => Math.atan2(Math.sin(x - corner), Math.cos(x - corner));
        for (let i = 0; i < pts.length; i++) {
          const p0 = pts[i]!;
          const p1 = pts[(i + 1) % pts.length]!;
          const d0 = turn(p0.a);
          const d1 = turn(p1.a);
          if (Math.abs(d0) > 0.2 || Math.abs(d1) > 0.2 || d0 === 0 || d1 === 0 || d0 > 0 === d1 > 0) continue;
          pts.splice(i + 1, 0, { a: corner, r: lerp(p0.r, p1.r, Math.abs(d0) / (Math.abs(d0) + Math.abs(d1))) });
          break;
        }
      }
      made = { cx, cy, reach: Math.max(...pts.map((pt) => pt.r)), pts };
    }
  }
  outlines.set(shots, made);
  return made;
};

/** How far out the edge of a hexagon standing on a point is, in direction `a`, for a circumradius of 1. */
const hexEdge = (a: number): number => {
  const sixth = Math.PI / 3;
  const off = ((((a - Math.PI / 6) % sixth) + sixth) % sixth) - sixth / 2;
  return Math.cos(sixth / 2) / Math.cos(off);
};

/**
 * THE WON GAME'S ENDING (see WIN_ENDING in src/studio/script.ts). No word explains it; the picture
 * does. The board, the whole game just played, lifts off the page and draws itself together, and
 * as it does its jagged edge melts into the six straight edges of one tile (the picture itself is
 * drawn in with the edge, not cut by it); a light crosses it and what it leaves behind is the tile.
 * Under it the planet comes up out of the dark and the view goes down to a free place among other
 * players' land. The tile flies there on a shallow arc, its shadow closing in under it, and seats
 * itself: a blink of light, two rings, the game's own ring for a chosen tile. Then the view pulls
 * back until the whole planet is there, quieter, the player's tile still lit on it, and the card's
 * words arrive over it.
 */
const drawWinEnding = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, t: number, layer: HTMLCanvasElement, space: BoardSpace, view: View): void => {
  const e = script.endCard;
  const w = e.win!;
  const u = t - e.from;
  const planet = art.planet;
  // everything of the ending lifts at its end, onto the clip's own first frame
  const down = e.out > 0 ? clamp01((e.to - 40 - t) / e.out) : 1;
  const cover = Math.min(easeInOut(u / (w.gather * 0.8)), down);
  g.save();
  g.globalAlpha = cover;
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, FRAME.w, FRAME.h);
  g.restore();

  const landed = u >= w.land;
  // A LOST GAME (owner, 2026-12-03: "make it loose a tile rather than grow ... reusing what we have,
  // but make it loosing the tile on the planet"): the same telling, turned over. The player's tile is
  // already on the planet, ringed and lit; what the board gathers into is the tile of the land beside
  // it; that tile lands ON the player's, whose light goes out; the view pulls back over a planet
  // with nothing of the player's lit on it.
  const lost = !!w.lost;
  const pull = easeInOut((u - w.pullFrom) / (w.pullTo - w.pullFrom));
  const tileR = LANDING_TILE_PX / Math.sqrt(3);
  // where the landing place is on screen, and how wide a tile of the planet is there, right now
  let place: { x: number; y: number } = { x: PLANET_DISC.cx, y: PLANET_DISC.cy };
  let groundR = tileR;
  let rest: { x: number; y: number; facing: number } | null = null;
  let seen: { x: number; y: number; facing: number } | null = null;
  if (planet) {
    // THE CAMERA: the planet is seen whole while the board gathers, then the view goes down on the
    // landing place with the tile, holds a beat (pressed a hair by the landing), and pulls back.
    const near = planet.zoomFor(LANDING_TILE_PX);
    const far = MENU_ZOOM * 0.6;
    const dive = easeInOut(u / w.land) ** 2.2;
    const sinceLanding = u - w.land;
    const press = landed ? 1 + 0.018 * Math.sin(Math.PI * clamp01(sinceLanding / 260)) * (1 - clamp01(sinceLanding / 260)) : 1;
    const zoom = (u < w.pullFrom ? far * (near / far) ** dive : near * (MENU_ZOOM / near) ** pull) * press;
    const q = u < w.pullFrom ? planet.mix(planet.menuQ(0), planet.landQ, easeInOut(u / (w.land * 0.86))) : planet.mix(planet.landQ, planet.restQ(u - w.pullFrom), pull);
    const light = u < w.pullFrom ? 1 : lerp(1, PLANET_LIGHT, pull);
    if (lost) planet.paint(g, { q, zoom, alpha: cover * light, mine: !landed, taken: landed, pulse: landed ? 0 : 0.5 - 0.5 * Math.cos((u / 900) * Math.PI * 2), drift: u });
    else planet.paint(g, { q, zoom, alpha: cover * light, mine: landed, pulse: landed ? Math.sin(Math.PI * clamp01(sinceLanding / 560)) : 0, drift: u });
    const spot = planet.spot(q, zoom);
    if (spot) place = spot;
    seen = spot;
    groundR = planet.tilePx(zoom) / Math.sqrt(3);
    if (u >= w.pullFrom) rest = spot;
  }

  /** The tile's six straight edges. */
  const tilePath = (cx: number, cy: number, r: number): void => pointyHex(g, cx, cy, r);
  const face = (cx: number, cy: number, r: number, alpha: number): void => {
    if (!planet || alpha <= 0.004) return;
    // the planet's own picture of the tile, set so its width is the hexagon's
    const side = Math.sqrt(3) * r * planet.tileScale;
    g.save();
    g.globalAlpha *= alpha;
    if (lost) g.drawImage(planet.takenTile, cx - side / 2, cy - side / 2, side, side);
    else g.drawImage(planet.tile, cx - side / 2, cy - side / 2, side, side);
    g.restore();
  };
  /** The small light that says "this tile is the player's", with a ring that goes out from it. */
  const beacon = (at: { x: number; y: number; facing: number }, a: number, beat: number): void => {
    if (a <= 0.004) return;
    const size = Math.max(11, groundR * 0.95);
    const squash = 0.55 + 0.45 * at.facing;
    g.save();
    g.translate(at.x, at.y);
    g.scale(1, squash);
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, size * 3.2);
    halo.addColorStop(0, `rgba(${BEACON},${0.85 * a})`);
    halo.addColorStop(0.22, `rgba(${BEACON},${0.5 * a})`);
    halo.addColorStop(1, `rgba(${BEACON},0)`);
    g.fillStyle = halo;
    g.fillRect(-size * 3.2, -size * 3.2, size * 6.4, size * 6.4);
    if (beat > 0 && beat < 1) {
      g.globalAlpha = (1 - beat) ** 2 * 0.8 * a;
      g.strokeStyle = `rgb(${BEACON})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, size * (1 + 4.2 * easeOut(beat)), 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  };
  const rim = (alpha: number, width = 2.4): void => {
    if (alpha <= 0.004) return;
    g.save();
    g.globalAlpha *= alpha;
    g.strokeStyle = IVORY;
    g.shadowColor = 'rgba(255,233,182,.6)';
    g.shadowBlur = 16;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();
  };

  if (u < w.gather) {
    // THE BOARD GATHERS INTO ONE TILE.
    const p = easeInOut(u / w.gather);
    const shots = art.scenes[shotAt(script, t).scene];
    const outline = shots ? boardOutline(shots) : null;
    // the board's middle and reach on the page, as it is drawn there now
    const k = space.k * view.z;
    const from = outline ? { x: view.tx + outline.cx * k, y: view.ty + outline.cy * k, r: outline.reach * k * 1.03 } : { x: LAYOUT.board.cx, y: LAYOUT.board.cy, r: ((BOARD_FOOT - BOARD_HEAD) / 2) * 1.06 };
    const r = lerp(from.r, GATHERED.r, p);
    const cx = lerp(from.x, GATHERED.cx, p);
    const cy = lerp(from.y, GATHERED.cy, p);
    // how far the jagged edge has melted into the straight one
    const melt = easeInOut((u / w.gather - 0.08) / 0.56);
    const band = LAYOUT.boardBand;
    const edge = (): void => {
      if (!outline) return tilePath(cx, cy, r);
      g.beginPath();
      outline.pts.forEach((pt, i) => {
        const out = lerp((pt.r / outline.reach) * r, hexEdge(pt.a) * r, melt);
        const x = cx + Math.cos(pt.a) * out;
        const y = cy + Math.sin(pt.a) * out;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    };
    // a shadow under it as it lifts off the page
    g.save();
    g.shadowColor = `rgba(0,0,0,${0.6 * p})`;
    g.shadowBlur = 54 * p;
    g.shadowOffsetY = 28 * p;
    edge();
    g.fillStyle = BACKGROUND;
    g.globalAlpha = Math.min(1, p * 3);
    g.fill();
    g.restore();
    // THE PICTURE IS DRAWN IN WITH THE EDGE: a fan of thin slices from the board's middle, each
    // carried from where it is on the board to where the melting edge now puts it, so the rows of
    // hexes at the rim are pulled straight with it (no part of the board is cut off or left behind)
    if (outline) {
      const n = outline.pts.length;
      const sx = from.x;
      const sy = from.y;
      for (let i = 0; i < n; i++) {
        const a = outline.pts[i]!;
        const b = outline.pts[(i + 1) % n]!;
        // (a hair wider than its share, so no seam shows between two slices)
        const widen = 0.012;
        const a0 = a.a - widen;
        let a1 = b.a + widen;
        if (a1 < a0) a1 += Math.PI * 2;
        const ra = (a.r / outline.reach) * from.r;
        const rb = (b.r / outline.reach) * from.r;
        const x1 = sx + Math.cos(a.a) * ra;
        const y1 = sy + Math.sin(a.a) * ra;
        const x2 = sx + Math.cos(b.a) * rb;
        const y2 = sy + Math.sin(b.a) * rb;
        const oa = lerp((a.r / outline.reach) * r, hexEdge(a.a) * r, melt);
        const ob = lerp((b.r / outline.reach) * r, hexEdge(b.a) * r, melt);
        const u1 = cx + Math.cos(a.a) * oa;
        const v1 = cy + Math.sin(a.a) * oa;
        const u2 = cx + Math.cos(b.a) * ob;
        const v2 = cy + Math.sin(b.a) * ob;
        const den = sx * (y1 - y2) + x1 * (y2 - sy) + x2 * (sy - y1);
        if (Math.abs(den) < 1e-6) continue;
        const ma = (cx * (y1 - y2) + u1 * (y2 - sy) + u2 * (sy - y1)) / den;
        const mc = (cx * (x2 - x1) + u1 * (sx - x2) + u2 * (x1 - sx)) / den;
        const me = (cx * (x1 * y2 - x2 * y1) + u1 * (x2 * sy - sx * y2) + u2 * (sx * y1 - x1 * sy)) / den;
        const mb = (cy * (y1 - y2) + v1 * (y2 - sy) + v2 * (sy - y1)) / den;
        const md = (cy * (x2 - x1) + v1 * (sx - x2) + v2 * (x1 - sx)) / den;
        const mf = (cy * (x1 * y2 - x2 * y1) + v1 * (x2 * sy - sx * y2) + v2 * (sx * y1 - x1 * sy)) / den;
        g.save();
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a0) * oa * 1.004, cy + Math.sin(a0) * oa * 1.004);
        g.lineTo(cx + Math.cos(a1) * ob * 1.004, cy + Math.sin(a1) * ob * 1.004);
        g.closePath();
        g.clip();
        g.transform(ma, mb, mc, md, me, mf);
        g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);
        g.restore();
      }
    } else {
      g.save();
      edge();
      g.clip();
      g.translate(cx, cy);
      g.scale(r / from.r, r / from.r);
      g.translate(-from.x, -from.y);
      g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);
      g.restore();
    }
    // A LIGHT CROSSES IT, and what it leaves behind is the tile: the picture of the game gives way
    // to the tile's own face along the light's edge (the small board stays readable until it comes)
    const pass = easeInOut((u / w.gather - 0.5) / 0.44);
    if (pass > 0) {
      const lean = -Math.PI / 5;
      const nx = Math.cos(lean);
      const ny = Math.sin(lean);
      const at = lerp(-1.25, 1.25, pass) * r;
      g.save();
      edge();
      g.clip();
      // behind the light: everything on the side it has crossed
      g.save();
      g.translate(cx + nx * at, cy + ny * at);
      g.rotate(lean);
      g.beginPath();
      g.rect(-3 * r, -3 * r, 3 * r, 6 * r);
      g.clip();
      g.rotate(-lean);
      g.translate(-(cx + nx * at), -(cy + ny * at));
      if (planet) {
        g.fillStyle = BACKGROUND;
        g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      }
      face(cx, cy, r, 1);
      g.restore();
      // the light itself
      const glow = g.createLinearGradient(cx + nx * (at - r * 0.5), cy + ny * (at - r * 0.5), cx + nx * (at + r * 0.16), cy + ny * (at + r * 0.16));
      const lit = Math.sin(Math.PI * clamp01(pass));
      glow.addColorStop(0, 'rgba(255,240,205,0)');
      glow.addColorStop(0.72, `rgba(255,240,205,${0.34 * lit})`);
      glow.addColorStop(0.9, `rgba(255,248,226,${0.95 * lit})`);
      glow.addColorStop(1, 'rgba(255,240,205,0)');
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = glow;
      g.fillRect(cx - r * 1.2, cy - r * 1.2, r * 2.4, r * 2.4);
      g.restore();
    }
    // the edge is found by a hairline of light as it straightens
    edge();
    rim(clamp01((p - 0.1) / 0.45) * (0.75 + 0.25 * Math.sin(Math.PI * clamp01((p - 0.7) / 0.3))), 2.4 + 1.2 * Math.sin(Math.PI * clamp01((p - 0.7) / 0.3)));
  } else if (u < w.land + 220) {
    // THE FLIGHT: up off its place and down to the planet on a shallow arc, growing smaller as the
    // ground comes up, its shadow on the ground closing in under it
    const v = clamp01((u - w.gather) / (w.land - w.gather));
    const go = easeInOut(v);
    const high = 1 - go;
    const at = {
      cx: lerp(GATHERED.cx, place.x, go) - 34 * Math.sin(Math.PI * v),
      cy: lerp(GATHERED.cy, place.y, go) - 150 * Math.sin(Math.PI * v) ** 1.25,
      r: lerp(GATHERED.r, tileR, go) * (1 + 0.05 * Math.sin(Math.PI * v)),
    };
    // once it is down, the flown picture gives way to the planet's own tile under it
    const there = landed ? 1 - clamp01((u - w.land) / 220) : 1;
    if (!landed && planet) {
      // the shadow lies on the ground at the landing place, thrown aside by the height
      g.save();
      g.globalAlpha = 0.5 * (0.35 + 0.65 * go) * cover;
      g.fillStyle = '#000';
      g.filter = `blur(${(3 + 26 * high).toFixed(1)}px)`;
      tilePath(place.x + 70 * high, place.y + 110 * high, groundR * (1 + 0.5 * high));
      g.fill();
      g.restore();
    }
    g.save();
    g.globalAlpha *= there;
    g.save();
    tilePath(at.cx, at.cy, at.r);
    g.clip();
    if (planet) {
      g.fillStyle = BACKGROUND;
      g.fillRect(at.cx - at.r, at.cy - at.r, at.r * 2, at.r * 2);
    }
    face(at.cx, at.cy, at.r, 1);
    // a soft light on its upper edge while it is in the air
    const sheen = g.createLinearGradient(at.cx - at.r, at.cy - at.r, at.cx + at.r * 0.4, at.cy + at.r * 0.6);
    sheen.addColorStop(0, `rgba(255,246,222,${0.3 * high})`);
    sheen.addColorStop(0.6, 'rgba(255,246,222,0)');
    g.fillStyle = sheen;
    g.fillRect(at.cx - at.r, at.cy - at.r, at.r * 2, at.r * 2);
    g.restore();
    tilePath(at.cx, at.cy, at.r);
    rim(0.45 + 0.55 * high);
    g.restore();
  }
  // IT LANDS: a blink of light on the tile, and two hairline rings go out from its own edge, as
  // from any tile that lands
  if (landed && lost) {
    // IT IS TAKEN: no light this time. The place goes dark for a moment under the weight of it, and
    // one ring goes out from it in the other side's red.
    const since = u - w.land;
    const press = 1 - clamp01(since / 420);
    if (press > 0) {
      g.save();
      g.globalAlpha = 0.5 * press ** 2 * down;
      g.fillStyle = '#000';
      tilePath(place.x, place.y, groundR);
      g.fill();
      g.restore();
    }
    const x = since / 900;
    if (x > 0 && x < 1) {
      g.save();
      g.globalAlpha = (1 - x) ** 2 * 0.8 * down;
      g.strokeStyle = TAKEN_RED;
      g.shadowColor = TAKEN_RED;
      g.shadowBlur = 14;
      g.lineWidth = 1.5 + 4 * (1 - x);
      tilePath(place.x, place.y, groundR * (1 + 1.5 * easeOut(x)));
      g.stroke();
      g.restore();
    }
  } else if (landed) {
    const since = u - w.land;
    const blink = 1 - clamp01(since / 300);
    if (blink > 0) {
      g.save();
      g.globalAlpha = 0.26 * blink ** 2 * down;
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgb(255,244,214)';
      g.shadowColor = 'rgba(255,233,182,.9)';
      g.shadowBlur = 36;
      tilePath(place.x, place.y, groundR);
      g.fill();
      g.restore();
    }
    for (const delay of [0, 150]) {
      const x = (since - delay) / 700;
      if (x <= 0 || x >= 1) continue;
      g.save();
      g.globalAlpha = (1 - x) ** 2 * 0.75 * down;
      g.strokeStyle = IVORY;
      g.lineWidth = 1 + 2.4 * (1 - x);
      tilePath(place.x, place.y, groundR * (1 + 1.7 * easeOut(x)));
      g.stroke();
      g.restore();
    }
  }
  // THE PLAYER'S TILE STAYS IN SIGHT as the view pulls back and the planet goes quiet: a small
  // light on it, and a ring that goes out from it now and then
  if (!lost && rest && pull > 0) beacon(rest, pull * down * clamp01((rest.facing - 0.05) / 0.25), u > w.pullTo - 300 ? ((u - w.pullTo + 300) % 1500) / 1500 : 0);
  // A LOST GAME: that light is on the player's tile from the start, as the view comes down to it,
  // and it is gone the moment the other tile lands there
  if (lost && seen && !landed) beacon(seen, cover * clamp01((seen.facing - 0.05) / 0.25) * (1 - 0.55 * easeInOut(u / w.land)), (u % 1100) / 1100);
  // THE CARD'S WORDS, over the whole planet once the view has pulled back
  const words = Math.min(clamp01((u - w.words) / 420), down);
  drawPlanetShade(g, words);
  drawEndWords(g, art, u - w.words, words, footOf(script));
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

const layers = new Map<string, HTMLCanvasElement>();
/** A clear canvas the size of the board's band at the target's own resolution (reused per size). */
const boardLayer = (w: number, h: number): HTMLCanvasElement => {
  const key = `${w}x${h}`;
  let layer = layers.get(key);
  if (!layer) {
    if (layers.size >= 8) layers.delete(layers.keys().next().value as string);
    layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    layers.set(key, layer);
  }
  return layer;
};

// ---- the cover ------------------------------------------------------------------------------------

/** How tall the game's figures stand, as a share of their size (measured once). */
let figureCap = 0;

/** "No." over the clip's three figures, against the left and the foot of their corner. */
const drawCoverSeries = (g: CanvasRenderingContext2D, script: ClipScript): void => {
  const { label, digits } = coverSeries(script);
  const box = COVER.series;
  const spaced = g as CanvasRenderingContext2D & { letterSpacing?: string };
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (!figureCap) {
    g.font = `700 100px ${POINTS_FACE}`;
    figureCap = g.measureText('0').actualBoundingBoxAscent / 100 || 0.7;
  }
  // the figures: their ink from the box's left edge, standing on its foot
  spaced.letterSpacing = '0.03em';
  g.font = `700 ${(COVER.figures / figureCap).toFixed(2)}px ${POINTS_FACE}`;
  g.fillStyle = IVORY;
  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = 10;
  g.fillText(digits, box.x + g.measureText(digits).actualBoundingBoxLeft, box.y + box.h);
  // the label: the site name's own face, its capitals against the top of the box
  g.shadowBlur = 0;
  const at = nameSize(g, 'F', 0, 1);
  const size = (COVER.label / at.cap) * at.size;
  spaced.letterSpacing = '0.16em';
  g.font = `800 ${size.toFixed(2)}px ${NAME_FACE}`;
  g.globalAlpha *= 0.78;
  g.fillStyle = '#f2ede4';
  g.fillText(label, box.x + g.measureText(label).actualBoundingBoxLeft, box.y + COVER.label);
  g.restore();
};

/** The mark, by its ink, against the right and the foot of its corner. */
const drawCoverMark = (g: CanvasRenderingContext2D, art: StudioArt): void => {
  const img = art.wordmark;
  if (!img) return;
  const ink = markInk(img);
  const box = COVER.mark;
  const k = Math.min(box.h / ink.h, box.w / ink.w);
  g.save();
  g.globalAlpha *= 0.92;
  g.drawImage(img, box.x + box.w - (ink.x + ink.w) * k, box.y + box.h - (ink.y + ink.h) * k, img.naturalWidth * k, img.naturalHeight * k);
  g.restore();
};

/**
 * THE COVER: the picture a clip wears on a profile grid (src/studio/cover.ts has the layout and the
 * reasons). It is painted from the clip's own parts, by the same hands as a frame: the background
 * and its glow, the game's board at the clip's biggest moment, the display with the hook, and the
 * game's film grain last. `safeZones` draws what a grid keeps (3:4, and the 4:5 of a feed preview).
 * The context must already map 1080 x 1920 onto its canvas.
 */
export const drawCover = (g: CanvasRenderingContext2D, script: ClipScript, art: StudioArt, o: DrawOptions = {}): void => {
  const t = coverMoment(script);
  const shot = shotAt(script, t);
  g.save();
  g.beginPath();
  g.rect(0, 0, FRAME.w, FRAME.h);
  g.clip();
  drawBackdrop(g, COVER.shift);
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
  drawBoard(lg, script, art, shot, t, true);
  g.drawImage(layer, 0, band.top + COVER.shift, FRAME.w, band.bottom - band.top);
  const hook = coverHook(script);
  drawPlate(g, COVER.hook, 3.2, 1);
  drawLedLines(g, hook.lines, hook.tone, COVER.hook, COVER.ledMax, 1, 1, 17, hook.tones);
  drawCoverSeries(g, script);
  drawCoverMark(g, art);
  paintReplayFilm(g, FRAME.w, FRAME.h, o.film ?? 1);
  if (o.safeZones) {
    g.setLineDash([16, 10]);
    g.lineWidth = 3;
    for (const [win, ink] of [[GRID_WINDOW.threeFour, 'rgba(132,209,206,.9)'], [GRID_WINDOW.fourFive, 'rgba(234,68,48,.7)']] as const) {
      g.strokeStyle = ink;
      g.strokeRect(1.5, win.top, FRAME.w - 3, win.bottom - win.top);
    }
  }
  g.restore();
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
  // impacts: the light behind the board flares for a beat (drawn before the board, so it rims it)
  let flare = 0;
  for (const f of script.flashes) {
    const dt = t - f.at;
    if (dt >= 0 && dt < f.ms * 2.4) flare += f.alpha * 1.1 * (1 - dt / (f.ms * 2.4)) ** 2;
  }
  drawFlare(g, flare * (1 - end.full));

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
  // IN A CLOSE-UP the picture is bigger than its band, and it MELTS away inside it (true transparency,
  // not a strip of colour and never a hard edge): upward behind the display, downward behind the
  // cards. Owner, 2026-12-03: "not just a rectangle block with blur on edges".
  const close = clamp01((view.z - 1) * 4);
  if (close > 0) {
    lg.globalCompositeOperation = 'destination-out';
    for (const [gone, whole] of [[band.top, BOARD_HEAD + 6], [band.bottom, BOARD_FOOT + 6]] as const) {
      const fade = lg.createLinearGradient(0, gone, 0, whole);
      // a smooth shoulder at both ends, so no line can be seen where the melt begins or ends
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        fade.addColorStop(u, `rgba(0,0,0,${close * (1 - u * u * (3 - 2 * u))})`);
      }
      lg.fillStyle = fade;
      lg.fillRect(0, Math.min(gone, whole), FRAME.w, Math.abs(whole - gone));
    }
    lg.globalCompositeOperation = 'source-over';
  }
  // A WON GAME'S ENDING takes the board itself (it gathers into a tile), and everything else on the
  // page steps back for it; once the planet covers the frame the page is whole again beneath it.
  const ending = script.endCard.win && t >= script.endCard.from && t < script.endCard.to ? t - script.endCard.from : -1;
  const gathering = ending >= 0 && ending < script.endCard.win!.gather;
  if (!gathering) g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);

  g.save();
  if (gathering) g.globalAlpha = 1 - clamp01(ending / 300);
  drawTexts(g, script, t, end.lower);
  drawBars(g, script, t);
  drawWatermark(g, 1 - end.full, end.lower);
  drawTopMark(g, art, 1 - end.full);
  drawHand(g, script, art, shot, t, space, view);
  drawCountdown(g, script, t);
  g.restore();
  if (ending >= 0) drawWinEnding(g, script, art, t, layer, space, view);
  else drawEndCard(g, script, art, t, end);
  // THE GAME'S FILM GRAIN, ON TOP OF EVERYTHING (owner, 2026-12-02: "on top of everything we put the
  // same grain we put everywhere in game"). It is the game's one grain, the very tile and strength of
  // #futa04-film-grain, painted by the same function the game's replay videos use, as the last thing
  // in the frame: over the board, the cards, the display, the site name and the end card alike.
  paintReplayFilm(g, FRAME.w, FRAME.h, o.film ?? 1);
  if (o.safeZones) drawSafeZones(g);
  g.restore();
};
