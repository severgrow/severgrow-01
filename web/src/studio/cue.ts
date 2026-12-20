// CONTENT STUDIO — the light on a tile the clip points at is the GAME'S OWN tile cue, photographed.
//
// The game marks a tile with light, not ink (ui/tile-cue.ts; owner, 2026-12-13: a flat one-colour
// outline "looks too cheap"): a glow pooled at the tile's edge, a rim lit from above, a soft halo
// behind the one chosen tile and corner brackets on a tile a move destroys. A clip used to draw its
// own flat strokes instead (a hand-made copy that stayed behind when the game changed).
//
// Nothing of the cue is drawn here. The game's own board view is asked to mark one empty tile, with
// the game's own overlay (`Overlay`, ui/board.ts), under the game's own styles (the cockpit's sheet,
// which `capture.ts` loads), and that one tile is photographed. The clip stamps the photograph on
// each tile it points at. So a cue in a clip is whatever the game draws today: new colours, new
// stops, a new halo or a new mark all arrive without a change here.
import { NO_OVERLAY } from '../ui/board.js';
import type { Overlay } from '../ui/board.js';
import { S } from '../ui/geom.js';
import { CUE_HALO } from '../ui/tile-cue.js';
import type { Tone } from '../../../src/studio/script.js';

/**
 * How the game can mark a tile:
 *  - `chosen`: the one tile a move is played on (a halo behind it, and corner brackets when the move
 *    destroys what is there);
 *  - `shown`: one of several tiles a move would change, the game's preview of a move (the same well
 *    and rim, no halo: the halo is for ONE tile).
 * Beside those two, one photograph more (`doomed`): the game's light on a tile that is about to be cut.
 */
export type CueLook = 'chosen' | 'shown';
/**
 * Which of the game's lights a marked tile wears:
 *  - `point`: cream, the game's clearest neutral mark (the lit rim of the tile the keys are on);
 *  - `yours`: green, your own tile made stronger;
 *  - `bloom`: aqua, a Bloom;
 *  - `take`: ember, a tile taken, cut or bombed.
 */
export type CueMark = 'point' | 'yours' | 'bloom' | 'take';
export type CueName = `${CueLook}-${CueMark}` | 'doomed';

export const CUE_MARKS: readonly CueMark[] = ['point', 'yours', 'bloom', 'take'];
/** Every photograph taken: one per look and mark, and the one light of a tile about to go. */
export const CUE_NAMES: readonly CueName[] = [...(['chosen', 'shown'] as const).flatMap((look) => CUE_MARKS.map((mark): CueName => `${look}-${mark}`)), 'doomed'];

/**
 * A clip's colour names (the display's tones) as the game's lights on a tile: green your own, aqua a
 * Bloom, ember a take (player/smart-cockpit-2.css, "TILE CUES"). Amber and ivory are the display's
 * neutral light; on the board the neutral mark is the cream one.
 */
export const CUE_OF_TONE: Readonly<Record<Tone, CueMark>> = Object.freeze({ ivory: 'point', amber: 'point', green: 'yours', cyan: 'bloom', red: 'take', pink: 'point' });

/**
 * The game's mark for an outline of a clip. One tile that IS the move is `chosen`. Several tiles, or
 * a move that was not played (the script's "dashed": what a missing card would have changed), are
 * the game's preview of a move, `shown`.
 */
export const cueFor = (tone: Tone, tiles: number, preview = false): CueName => `${tiles === 1 && !preview ? 'chosen' : 'shown'}-${CUE_OF_TONE[tone]}`;

/** The stage's class for a cue's photograph (`shown` is `chosen` with the halo left out; capture.ts). */
export const cueStage = (name: CueName): string => (name.startsWith('shown-') ? 'shoot-cue shoot-cue-plain' : 'shoot-cue');

/** What the game's board calls each mark's move (ui/board.ts `Overlay.selectedKind`). */
const MOVE_OF_MARK = { yours: 'strengthen', bloom: 'bloom', take: 'replace' } as const;

/**
 * What the game's board is asked to draw for one cue on the empty tile `key`: only fields of the
 * game's own overlay, so every path, class and size is the board's (ui/board.ts).
 */
export const cueOverlay = (name: CueName, key: string): Overlay => {
  if (name === 'doomed') return { ...NO_OVERLAY, cutKeys: [key] };
  const mark = name.slice(name.indexOf('-') + 1) as CueMark;
  if (mark === 'point') return { ...NO_OVERLAY, focusKey: key };
  return { ...NO_OVERLAY, selectedHex: key, selectedKind: MOVE_OF_MARK[mark] };
};

/**
 * How far from a tile's centre a cue's light can reach, in board units: the photograph is cut this
 * wide each way. The game's widest mark is the outer halo, a stroke `CUE_HALO[0].width` wide on a
 * hexagon of `S - 3` (ui/board.ts); an eighth more is air.
 */
export const CUE_REACH = (S - 3 + Math.max(...CUE_HALO.map((step) => step.width)) / 2) * 1.125;
/** A cue is photographed this many pixels to the board unit: about twice what a frame shows it at. */
export const CUE_PX_PER_UNIT = 6;

export type CueSprites = {
  /** The photographed tile's radius, in a photograph's pixels. */
  r: number;
  /** One square photograph per cue, the tile in its middle. */
  of: Partial<Record<CueName, HTMLCanvasElement>>;
};

/** Stamp the game's cue `name` on the tile `hex` (centre and radius in the canvas's own units). */
export const drawCue = (g: CanvasRenderingContext2D, cues: CueSprites | null, name: CueName, hex: { cx: number; cy: number; r: number }): void => {
  const sprite = cues?.of[name];
  if (!cues || !sprite) return;
  const side = (sprite.width * hex.r) / cues.r;
  g.drawImage(sprite, hex.cx - side / 2, hex.cy - side / 2, side, side);
};
