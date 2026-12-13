// The clip's cues, painted over a replay picture (the WHEN is `clip-motion.ts`; this is the HOW).
// Each look is the Content Studio's own (web/src/studio/render.ts: the spotlight, the red ring before
// a wipe, a landing tile's hairline ring, the card's flight with its two after-images, the count in
// the game's numerals), redrawn for the replay's still board: no camera, the board where the clip
// puts it. Nothing here runs unless a cue is on screen.
import type { Card } from '../../../src/engine/index.js';
import { BOARD_FOOT, BOARD_HEAD, COLUMN, FRAME, LAYOUT, easeInOut, easeOut, fanSeats } from '../../../src/cliplook/layout.js';
import { COUNT_INK, POINTS_FACE, drawCardFace, drawFlare, rng, roundRect } from '../cliplook/paint.js';
import { CUT_NUMBER_PX } from '../ui/cut-number.js';
import { hexCorner } from './board-canvas.js';
import type { BoardCell, BoardLayout } from './board-canvas.js';
import { BURST_MS, cameraAt, clipMotion, COUNT_ARRIVE_MS, COUNT_TICK_MS, flareAt, pressAt, SPOT_FALL_MS, SPOT_RISE_MS } from './clip-motion.js';
import type { BurstCue, CountCue } from './clip-motion.js';
import { handFaces } from './poster.js';
import type { ReplayModel } from './timeline.js';

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
const IVORY = '#f1eadc';
const WARN_RED = '#ea4430';
/** The clip's board hex radius: its line widths are kept in proportion on the replay's board. */
const CLIP_HEX = 60;

const hexPath = (g: CanvasRenderingContext2D, c: { x: number; y: number }, r: number): void => {
  for (let i = 0; i < 6; i++) {
    const p = hexCorner(c.x, c.y, r, i);
    if (i === 0) g.moveTo(p.x, p.y);
    else g.lineTo(p.x, p.y);
  }
  g.closePath();
};

const cellsOf = (L: BoardLayout): Map<string, BoardCell> => new Map(L.cells.map((c) => [c.key, c]));

/**
 * THE SPOTLIGHT: while a move plays, the rest of the board steps back a little and the hexes that
 * change keep the light, so the eye goes where the move is. Only the board's own cells are shaded.
 */
export const paintSpotlight = (g: CanvasRenderingContext2D, L: BoardLayout, model: ReplayModel, t: number): void => {
  const spot = clipMotion(model).spots.find((s) => t >= s.from && t < s.to);
  if (!spot) return;
  const a = Math.min(clamp01((t - spot.from) / SPOT_RISE_MS), clamp01((spot.to - t) / SPOT_FALL_MS)) * 0.36;
  if (a <= 0.004) return;
  const lit = new Set(spot.keys);
  g.save();
  g.beginPath();
  for (const c of L.cells) if (!lit.has(c.key)) hexPath(g, c, L.hex * 1.02);
  g.fillStyle = `rgba(4,5,6,${a})`;
  g.fill();
  g.restore();
};

/**
 * The camera as a plain map from the board's own picture to the frame: x' = z·x + tx, y' = z·y + ty
 * (the content engine's `View`, in frame pixels).
 */
export type CamView = { z: number; tx: number; ty: number };

/**
 * Where the camera is at `t`: the content engine's view (web/src/studio/render.ts `viewAt`), for the
 * replay's board. It zooms about its focus and brings the focus most of the way to the middle of the
 * board; an impact presses the board a hair, like a key going down.
 */
export const cameraView = (L: BoardLayout, model: ReplayModel, t: number): CamView => {
  const m = clipMotion(model);
  const cam = cameraAt(m, t);
  const cells = cellsOf(L);
  const C = { x: LAYOUT.board.cx, y: LAYOUT.board.cy };
  const centre = (keys: readonly string[]) => {
    const pts = keys.map((k) => cells.get(k)).filter((c): c is BoardCell => !!c);
    return pts.length ? { x: pts.reduce((n, p) => n + p.x, 0) / pts.length, y: pts.reduce((n, p) => n + p.y, 0) / pts.length } : C;
  };
  const a = centre(cam.from);
  const b = centre(cam.focus);
  const F = { x: lerp(a.x, b.x, cam.mix), y: lerp(a.y, b.y, cam.mix) };
  const z = cam.zoom;
  const pull = clamp01((z - 1) * 2.4) * 0.72;
  const view = { z, tx: F.x * (1 - z) + (C.x - F.x) * pull, ty: F.y * (1 - z) + (C.y - F.y) * pull };
  const press = pressAt(m, t);
  if (press === 0) return view;
  const s = 1 - 0.0007 * press;
  return { z: view.z * s, tx: C.x * (1 - s) + view.tx * s, ty: C.y * (1 - s) + view.ty * s + 0.45 * press };
};

/** The light behind the board at `t` (drawn before the board, so it rims it). */
export const paintFlare = (g: CanvasRenderingContext2D, model: ReplayModel, t: number): void => drawFlare(g, flareAt(clipMotion(model), t));

/**
 * In a close-up the board is bigger than its band, and it MELTS away inside it (true transparency,
 * never a hard edge): upward behind the display, downward behind the cards. `g` is the board's own
 * layer, with the band's top at its y = 0.
 */
export const meltEdges = (g: CanvasRenderingContext2D, z: number): void => {
  const close = clamp01((z - 1) * 4);
  if (close <= 0) return;
  const band = LAYOUT.boardBand;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, -band.top);
  g.globalCompositeOperation = 'destination-out';
  for (const [gone, whole] of [[band.top, BOARD_HEAD + 6], [band.bottom, BOARD_FOOT + 6]] as const) {
    const fade = g.createLinearGradient(0, gone, 0, whole);
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      fade.addColorStop(u, `rgba(0,0,0,${close * (1 - u * u * (3 - 2 * u))})`);
    }
    g.fillStyle = fade;
    g.fillRect(0, Math.min(gone, whole), FRAME.w, Math.abs(whole - gone));
  }
  g.restore();
};

/**
 * The cues that sit ON the board (drawn through the camera): the red ring before a wipe, a landing
 * tile's ring, gold glints and embers, and the counts (kept inside the band, as the clip keeps them).
 */
export const paintBoardCues = (g: CanvasRenderingContext2D, L: BoardLayout, model: ReplayModel, t: number, view: CamView = { z: 1, tx: 0, ty: 0 }): void => {
  const m = clipMotion(model);
  const cells = cellsOf(L);
  const k = L.hex / CLIP_HEX;
  for (const ring of m.rings) {
    const p = (t - ring.at) / ring.ms;
    const cell = cells.get(ring.key);
    if (p < 0 || p >= 1 || !cell) continue;
    g.save();
    g.beginPath();
    g.lineJoin = 'round';
    if (ring.kind === 'warn') {
      // A WARNING ON WHAT IS ABOUT TO GO: ringed in red just before it leaves
      g.globalAlpha *= Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95;
      g.strokeStyle = WARN_RED;
      g.shadowColor = WARN_RED;
      g.shadowBlur = 18 * k;
      g.lineWidth = Math.max(3, 5 * k);
      hexPath(g, cell, L.hex * 0.9);
    } else {
      // a tile that lands sends one hairline ring out from its own edge, and that is all
      g.globalAlpha *= (1 - p) ** 2 * 0.55;
      g.strokeStyle = IVORY;
      g.lineWidth = (0.8 + 1.6 * (1 - p)) * Math.max(1, k);
      hexPath(g, cell, L.hex * (1 + 0.3 * easeOut(p)));
    }
    g.stroke();
    g.restore();
  }
  paintBursts(g, cells, L.hex, m.bursts, t);
  for (const c of m.counts) paintCount(g, cells, L.hex, c, m.counts, t, view);
};

/** The cards in the air (over everything: they leave the hand and land on the board as it is filmed). */
export const paintFlightCues = (g: CanvasRenderingContext2D, L: BoardLayout, model: ReplayModel, t: number, handSize: number, view: CamView = { z: 1, tx: 0, ty: 0 }): void => {
  const flights = clipMotion(model).flights.filter((f) => t >= f.at && t < f.at + f.ms);
  if (!flights.length) return;
  // the hexes where the camera shows them now
  const seen = new Map([...cellsOf(L)].map(([key, c]) => [key, { ...c, x: c.x * view.z + view.tx, y: c.y * view.z + view.ty }]));
  paintFlights(g, seen, flights, t, L.hex * view.z, handSize);
};

/** A deterministic seed from a cue's own text (the content engine's `hashKey`). */
const hashKey = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Gold catching the light (a tile landing on gold) and embers from a Bomb or a Blast. */
const paintBursts = (g: CanvasRenderingContext2D, cells: Map<string, BoardCell>, r: number, bursts: readonly BurstCue[], t: number): void => {
  for (const b of bursts) {
    const dt = t - b.at;
    if (dt < 0 || dt > BURST_MS) continue;
    const cell = cells.get(b.key);
    if (!cell) continue;
    const next = rng(hashKey(`${b.key}|${b.at}|${b.kind}`));
    const ember = b.kind === 'ember';
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < b.count; i++) {
      const angle = next() * Math.PI * 2;
      const speed = (ember ? 2.6 : 1.5) * r * (0.35 + next());
      const life = 620 + next() * 620;
      const size = r * (0.05 + next() * 0.07);
      const spin = next() * Math.PI;
      const p = dt / life;
      if (p >= 1) continue;
      const travel = easeOut(p);
      const x = cell.x + Math.cos(angle) * speed * travel;
      const y = cell.y + Math.sin(angle) * speed * travel + (ember ? r * 0.5 * p * p : -r * 0.9 * p);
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
};

/** One card face on its dark card, centred at the origin. */
const card = (g: CanvasRenderingContext2D, c: Card, w: number, h: number, shadow: number): void => {
  if (shadow > 0) {
    g.shadowColor = `rgba(0,0,0,${0.55 - 0.13 * shadow})`;
    g.shadowBlur = 14 + 30 * shadow;
    g.shadowOffsetY = 6 + 34 * shadow;
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
    g.fillStyle = '#101211';
    g.fill();
    g.shadowColor = 'transparent';
  }
  drawCardFace(g, handFaces(), c, w, h);
};

type Pose = { x: number; y: number; rot: number; scale: number };

/**
 * A PLAYED CARD FLIES FROM WHERE IT SAT in the fan onto its hex, in an arc, leaving two faint
 * after-images (the clip's flight); the opponent's comes down from above the board, face up.
 */
const paintFlights = (
  g: CanvasRenderingContext2D,
  cells: Map<string, BoardCell>,
  flights: ReturnType<typeof clipMotion>['flights'],
  t: number,
  hex: number,
  handSize: number,
): void => {
  if (!flights.length) return;
  const { w, h } = fanSeats(Math.max(1, handSize));
  for (const f of flights) {
    const cell = cells.get(f.to);
    if (!cell) continue;
    const p = clamp01((t - f.at) / f.ms);
    const small = (hex * 1.5) / h;
    const from = f.from;
    const pose = (q: number): Pose => {
      const e = easeInOut(q);
      return from
        ? { x: lerp(from.x, cell.x, e), y: lerp(from.y, cell.y, e) - 90 * Math.sin(Math.PI * q), rot: from.rot * (1 - e), scale: lerp(1, small, e) }
        : { x: lerp(COLUMN.centre + (cell.x - COLUMN.centre) * 0.4, cell.x, e), y: lerp(BOARD_HEAD - 12 + h * 0.3, cell.y, e), rot: -0.16 * (1 - e), scale: lerp(0.62, small, e) };
    };
    const alpha = Math.min(from ? 1 : clamp01(p / 0.16), p > 0.82 ? 1 - (p - 0.82) / 0.18 : 1);
    for (const [lag, share] of [[0.07, 0.12], [0.035, 0.24], [0, 1]] as const) {
      if (p - lag < 0) continue;
      const at = pose(p - lag);
      g.save();
      g.globalAlpha *= alpha * share;
      g.translate(at.x, at.y);
      g.rotate(at.rot);
      g.scale(at.scale, at.scale);
      card(g, f.card, w, h, lag === 0 ? (from ? Math.sin(Math.PI * p) : 0.001) : 0);
      g.restore();
    }
  }
};

/**
 * THE COUNT, in the game's own form for the number over a cut: its numerals with a soft dark edge,
 * no box, no bounce, no line under them. It comes up a few pixels, steps once per tile, holds, and
 * leaves upward. Green when it is good for the viewer, the game's warm red when it is not.
 */
const paintCount = (g: CanvasRenderingContext2D, cells: Map<string, BoardCell>, hex: number, c: CountCue, all: readonly CountCue[], t: number, view: CamView): void => {
  const first = c.ticks[0]!.at;
  if (t < first || t >= c.gone) return;
  const placed = countCell(cells, c, all);
  if (!placed) return;
  let n = c.ticks[0]!.n;
  let tickAt = first;
  for (const tick of c.ticks) {
    if (tick.at > t) break;
    n = tick.n;
    tickAt = tick.at;
  }
  const px = hex / 33;
  const size = (c.major ? CUT_NUMBER_PX.major : CUT_NUMBER_PX.minor) * px;
  const arrive = easeOut((t - first) / COUNT_ARRIVE_MS);
  let dy = 4 * px * (1 - arrive);
  let alpha = arrive;
  if (tickAt > first) {
    const step = easeOut((t - tickAt) / COUNT_TICK_MS);
    dy += 3 * px * (1 - step);
    alpha *= 0.55 + 0.45 * step;
  }
  if (t >= c.out) {
    const out = easeOut((t - c.out) / Math.max(1, c.gone - c.out));
    dy -= 8 * px * out;
    alpha *= 1 - out;
  }
  const text = `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
  let y = placed.below ? placed.cell.y + hex * 0.66 + size * 0.74 : placed.cell.y - hex * 0.66;
  // never where a close-up melts away (under the display, behind the cards)
  y = Math.max((BOARD_HEAD - 4 - view.ty) / view.z + size * 0.8, Math.min((BOARD_FOOT - 2 - view.ty) / view.z, y));
  const x = placed.cell.x;
  g.save();
  g.globalAlpha *= alpha;
  g.font = `700 ${size.toFixed(2)}px ${POINTS_FACE}`;
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0.03em';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = COUNT_INK[c.tone];
  g.strokeStyle = 'rgba(10,12,11,.62)';
  g.lineWidth = Math.max(2, size * 0.085);
  g.lineJoin = 'round';
  g.strokeText(text, x, y + dy);
  g.shadowColor = 'rgba(12,13,14,.8)';
  g.shadowBlur = 8 * px;
  g.fillText(text, x, y + dy);
  g.fillText(text, x, y + dy);
  g.shadowColor = 'rgba(12,13,14,.7)';
  g.shadowBlur = 0;
  g.shadowOffsetY = 1.2 * px;
  g.fillText(text, x, y + dy);
  g.restore();
};

/** Above the highest tile it counts; the beat's second count goes below its lowest when they meet. */
const countCell = (cells: Map<string, BoardCell>, c: CountCue, all: readonly CountCue[]): { cell: BoardCell; below: boolean } | null => {
  const of = (keys: readonly string[]) => keys.map((k) => cells.get(k)).filter((x): x is BoardCell => !!x);
  const mine = of(c.keys);
  if (!mine.length) return null;
  const top = mine.reduce((a, b) => (b.y < a.y ? b : a));
  if (!c.second) return { cell: top, below: false };
  const twin = all.find((d) => d.beat === c.beat && !d.second);
  const twinTop = twin ? of(twin.keys).reduce<BoardCell | null>((a, b) => (!a || b.y < a.y ? b : a), null) : null;
  if (twinTop?.key !== top.key) return { cell: top, below: false };
  return { cell: mine.reduce((a, b) => (b.y > a.y ? b : a)), below: true };
};
