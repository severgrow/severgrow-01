// CONTENT STUDIO — the real board, drawn by the game's own BoardView, captured as bitmaps.
//
// One hidden `<svg>` is driven by the same `DefaultArtBoardView` the game uses. For each engine
// state a clip needs, the view renders that state and `raster.ts` photographs it. The clip then
// animates between those photographs; it never draws a tile itself.
import '../polish-075.css';
import { THEMES, cssVars } from '../logic/themes.js';
import { LIGHT_TONES } from '../player/light.js';
import { FULL_LOOK } from '../ui/geom.js';
import { NO_OVERLAY } from '../ui/board.js';
import { DefaultArtBoardView } from '../ui/defaultArtBoard.js';
import { homeRotation, setOrient, setRotation } from '../logic/orient.js';
import { setFaSides } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { practiceOpponentSkin } from '../ui/practice-skin.js';
import { paintCheck, rasterizeSvg, repaintCount } from './raster.js';
import { makeLane } from './lane.js';
import type { Turn } from './lane.js';
import { shotsVerdict, tileShows } from '../../../src/studio/shots.js';
import type { ShotCount } from '../../../src/studio/shots.js';
import type { State, Tile } from '../../../src/engine/index.js';

export type HexBox = { cx: number; cy: number; r: number };

export type BoardShots = {
  /** One bitmap per requested state, in the same order. */
  shots: HTMLCanvasElement[];
  /** The board with no tiles except the two homes: what is under a tile while it turns. */
  empty: HTMLCanvasElement;
  /** Pixel width and height of every bitmap. */
  width: number;
  height: number;
  /** Every hex's centre and radius, in bitmap pixels. */
  hexes: Record<string, HexBox>;
  /**
   * THE TURN RIM, on its own: the board's lit outline exactly as the game paints it on the player's
   * turn (the soft glow under the tiles, and the hairline over them), each on a clear picture the
   * size of a shot. The shots themselves carry no rim, so a clip can light it only while the player
   * can move, as the game does. Null where the board has none.
   */
  rim: { glow: HTMLCanvasElement; line: HTMLCanvasElement } | null;
  /** What the self-check looked at before letting a clip use these pictures (src/studio/shots.ts). */
  checked: { tiles: number; shots: number };
};

const image = (url: string): Promise<void> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = url;
  });

/**
 * The next frame of the page. A HIDDEN TAB HAS NO FRAMES (the browser stops them), and a photograph
 * that waited for one stood still until the tab was looked at again: an export left running in the
 * background never finished. So a hidden page is not waited for, and a visible one is waited for no
 * longer than `FRAME_WAIT_MS` (it may be hidden while we wait).
 */
const FRAME_WAIT_MS = 400;
const frame = (): Promise<void> =>
  new Promise<void>((resolve) => {
    if (document.hidden) {
      setTimeout(resolve, 0);
      return;
    }
    const late = setTimeout(resolve, FRAME_WAIT_MS);
    requestAnimationFrame(() => {
      clearTimeout(late);
      resolve();
    });
  });

const settle = async (svg: SVGSVGElement): Promise<void> => {
  const urls = [...svg.querySelectorAll('image')].map((n) => n.getAttribute('href')).filter((u): u is string => !!u && !u.startsWith('data:'));
  await Promise.all([...new Set(urls)].map(image));
  await frame();
  await frame();
};

// ---- IS THE PHOTOGRAPH WHOLE? (src/studio/shots.ts) ------------------------------------------
// Each picture is looked at small (160 px wide, one read), and every tile the game placed must
// differ from the same spot on the bare board: in its middle, above it or below it. (Three looks,
// because the darkest sets are close to the bare cell in places; a picture whose sprites did not
// arrive is the bare board exactly, a difference of nothing, in all three.)
const LOOK_W = 160;
type Look = { data: Uint8ClampedArray; k: number; w: number; h: number };
const lookAt = (shot: HTMLCanvasElement): Look => {
  const c = document.createElement('canvas');
  c.width = LOOK_W;
  c.height = Math.max(1, Math.round((shot.height * LOOK_W) / Math.max(1, shot.width)));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(shot, 0, 0, c.width, c.height);
  return { data: g.getImageData(0, 0, c.width, c.height).data, k: LOOK_W / Math.max(1, shot.width), w: c.width, h: c.height };
};
const LOOK_AT = [-0.5, 0, 0.5] as const;
const patchOf = (look: Look, hex: HexBox, dy: number): number[] => {
  const half = Math.max(1, Math.round(hex.r * look.k * 0.2));
  const cx = Math.round(hex.cx * look.k);
  const cy = Math.round((hex.cy + dy * hex.r) * look.k);
  const out: number[] = [];
  for (let y = cy - half; y <= cy + half; y++) {
    for (let x = cx - half; x <= cx + half; x++) {
      if (x < 0 || y < 0 || x >= look.w || y >= look.h) continue;
      const at = (y * look.w + x) * 4;
      out.push(look.data[at]!, look.data[at + 1]!, look.data[at + 2]!, look.data[at + 3]!);
    }
  }
  return out;
};

/** For each board, how many placed tiles (the homes apart) it has and how many are not in its picture. */
export const checkShots = (got: Pick<BoardShots, 'shots' | 'empty' | 'hexes'>, boards: readonly Record<string, Tile | null>[]): ShotCount[] => {
  const bare = lookAt(got.empty);
  const looks = new Map<HTMLCanvasElement, Look>();
  return boards.map((board, i) => {
    const shot = got.shots[i];
    const placed = Object.entries(board).filter(([, t]) => t && !t.root).map(([key]) => key);
    if (!shot) return { tiles: placed.length, missing: placed.length };
    const look = looks.get(shot) ?? lookAt(shot);
    looks.set(shot, look);
    let missing = 0;
    for (const key of placed) {
      const hex = got.hexes[key];
      if (!hex || !LOOK_AT.some((dy) => tileShows(patchOf(look, hex, dy), patchOf(bare, hex, dy)))) missing++;
    }
    return { tiles: placed.length, missing };
  });
};

/** One photograph at a time (lane.ts); a photograph with no progress for this long is given up on. */
const STALL_MS = 20_000;
const lane = makeLane(STALL_MS);
/** How busy the lane is (the page's test door reads it). */
export const captureQueue = (): { waiting: number; busy: boolean; repainted: number; paintCheck: 'unknown' | 'on' | 'off' } => ({
  waiting: lane.waiting,
  busy: lane.busy,
  // (raster.ts: how often a photograph was painted again because a picture in it had not been
  // painted yet, and whether this browser can be checked for that at all)
  repainted: repaintCount(),
  paintCheck: paintCheck(),
});
const GIVEN_UP = 'this board picture was given up on';

let host: HTMLDivElement | null = null;
let themed = false;

/** The off-screen stage the board is drawn on. It is laid out (so styles compute) but never seen. */
const stage = (): HTMLDivElement => {
  if (host) return host;
  host = document.createElement('div');
  host.id = 'studio-capture';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-4000px;top:0;width:800px;height:900px;pointer-events:none;contain:strict;';
  document.body.append(host);
  return host;
};

const applyTheme = (): void => {
  if (themed) return;
  themed = true;
  const theme = THEMES.soil;
  for (const [k, v] of Object.entries(cssVars(theme))) if (k !== '--font') document.documentElement.style.setProperty(k, v);
  document.documentElement.dataset.theme = 'ink';
  // THE LIVE GAME'S FINISH (0.75): the build writes `v075` on the page and the board wears its planet
  // surface and the lit rim that says "your move" (web/src/player/turn-rim.ts). The rim is styled as
  // the game styles it on the player's turn, and photographed apart from the board (see `rim`), so
  // a clip lights it only while the player can move (owner, 2026-12-03: "follow behavior from game").
  document.documentElement.classList.add('v075', 'test-typography-v2');
  document.body.dataset.turn = 'you';
  document.body.style.setProperty('--turn-rim-ink', LIGHT_TONES.amber.core);
  const still = document.createElement('style');
  still.textContent = [
    '#studio-capture *, #studio-capture *::before, #studio-capture *::after { animation: none !important; transition: none !important; }',
    // a shot: everything but the rim
    '#studio-capture.shoot-board .planet-turn-rim, #studio-capture.shoot-board .planet-turn-glow { visibility: hidden !important; }',
    // the rim's two parts: nothing but the one being photographed
    '#studio-capture.shoot-glow svg *, #studio-capture.shoot-line svg *, #studio-capture.shoot-homes svg * { visibility: hidden !important; }',
    '#studio-capture.shoot-homes svg .l-homes, #studio-capture.shoot-homes svg .l-homes * { visibility: visible !important; }',
    '#studio-capture.shoot-glow svg .planet-turn-glow, #studio-capture.shoot-glow svg .planet-turn-glow * { visibility: visible !important; }',
    '#studio-capture.shoot-line svg .planet-turn-rim, #studio-capture.shoot-line svg .planet-turn-rim * { visibility: visible !important; }',
  ].join('\n');
  document.head.append(still);
};

/**
 * THE OPPONENT WEARS A RANDOM SET (owner, 2026-12-03: "make it have random skins for the opponent,
 * all clips -- player's always garden, opp always any random one"). One set per clip, picked by the
 * clip's game seed, so a re-render shows the same; never Garden (that is you) and never Void (the
 * special one, as in practice: ui/practice-skin.ts).
 *
 * YOU ARE GARDEN, EXCEPT IN A CLIP THAT SHOWS OFF AN EARNED SET (owner, 2026-12-06, clip idea 4:
 * src/studio/sets.ts). There `mine` is that set, and the opponent is still never the same one.
 */
export const clipOpponentSkin = (seed: number, mine: TerritoryId = 'forest'): TerritoryId => practiceOpponentSkin(mine, seed);

/**
 * Photograph `states` (all from one game, so one board) at `pxWidth` pixels wide.
 *
 * ONE AT A TIME, AND CHECKED (owner, 2026-12-10: "sometimes the board is empty and only the tiles
 * that grew show up"): the photographs share one stage, so they wait their turn in a lane; and the
 * pictures are looked at before they are handed over. A set that is not whole is taken once more;
 * if it still is not, the clip is refused with a reason instead of being shown with an empty board.
 * `urgent` (an opened clip) goes before the photographs that are waiting.
 */
export const captureBoard = (states: readonly State[], pxWidth: number, theirs: TerritoryId = 'ash', mine: TerritoryId = 'forest', o: { urgent?: boolean } = {}): Promise<BoardShots> =>
  lane.run(async (turn) => {
    let why: string | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const got = await photograph(states, pxWidth, theirs, mine, turn);
      const verdict = shotsVerdict({ cells: Object.keys(states[0]?.board ?? {}).length, hexes: Object.values(got.hexes), counts: checkShots(got, states.map((s) => s.board)) });
      if (verdict.ok) return { ...got, checked: { tiles: verdict.tiles, shots: verdict.shots } };
      why = verdict.why;
    }
    throw new Error(`the board's pictures did not come out whole (${why})`);
  }, o);

const photograph = async (states: readonly State[], pxWidth: number, theirs: TerritoryId, mine: TerritoryId, turn: Turn): Promise<Omit<BoardShots, 'checked'>> => {
  const first = states[0];
  if (!first) throw new Error('nothing to capture');
  // (a photograph that was given up on must not touch the stage the next one now has)
  const mineStill = (): void => {
    if (!turn.alive()) throw new Error(GIVEN_UP);
    turn.beat();
  };
  applyTheme();
  // YOU ARE GARDEN (or the earned set this clip shows off: the script says which); the opponent wears
  // the clip's set (clipOpponentSkin). Never the viewer's own skin choice: a clip looks the same
  // wherever this page is opened from.
  setFaSides(mine, theirs);
  setOrient('flat');
  setRotation(homeRotation('flat', first.config, 0));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  // The game's own id: much of the board's look is written for `#board` (the strength stones'
  // position among it), and a clip must be styled by exactly the rules the game is.
  svg.id = 'board';
  svg.setAttribute('class', 'board');
  svg.style.cssText = 'width:100%;height:100%;display:block;';
  stage().replaceChildren(svg);
  stage().className = 'shoot-board';
  const theme = THEMES.soil;
  const view = new DefaultArtBoardView(svg, { tap: () => undefined, inspect: () => undefined });
  view.setup(first.config, first.terrain, theme.style, FULL_LOOK, theme.id);

  const shoot = async (board: Record<string, Tile | null>): Promise<HTMLCanvasElement> => {
    mineStill();
    view.render(board, NO_OVERLAY);
    await settle(svg);
    mineStill();
    const shot = await rasterizeSvg(svg, pxWidth);
    mineStill();
    return shot;
  };
  const homesOnly: Record<string, Tile | null> = Object.fromEntries(Object.entries(first.board).map(([k, t]) => [k, t?.root ? t : null]));
  const empty = await shoot(homesOnly);
  // one photograph per different board: a turn's draw, its end and its discard leave the board as it was
  const taken = new Map<string, HTMLCanvasElement>();
  const shots: HTMLCanvasElement[] = [];
  for (const s of states) {
    const key = JSON.stringify(s.board);
    const shot = taken.get(key) ?? (await shoot(s.board));
    taken.set(key, shot);
    shots.push(shot);
  }

  // THE RIM ALONE, over the last board rendered (its outline is the board's, whatever the tiles).
  // The game lays the glow under every cell, and the hairline over the tiles but under the two
  // homes ("the frame around board when it's my turn shouldn't cover the smoke / tree",
  // ui/defaultArtBoard.ts). So each part is cut by what the game draws over it: the glow by the
  // board's cells, the hairline by the homes.
  let rim: BoardShots['rim'] = null;
  const box = svg.viewBox.baseVal;
  const k = pxWidth / box.width;
  const hexes: Record<string, HexBox> = {};
  for (const cell of svg.querySelectorAll<SVGGraphicsElement>('.hex-cell[data-key]')) {
    const key = cell.dataset.key;
    if (!key) continue;
    const b = cell.getBBox();
    hexes[key] = { cx: (b.x + b.width / 2 - box.x) * k, cy: (b.y + b.height / 2 - box.y) * k, r: (b.width / 2) * k };
  }
  if (svg.querySelector('.planet-turn-rim') && svg.querySelector('.planet-turn-glow')) {
    const part = async (name: 'shoot-glow' | 'shoot-line' | 'shoot-homes'): Promise<HTMLCanvasElement> => {
      mineStill();
      stage().className = name;
      await settle(svg);
      mineStill();
      const shot = await rasterizeSvg(svg, pxWidth);
      mineStill();
      return shot;
    };
    const glow = await part('shoot-glow');
    const line = await part('shoot-line');
    const homes = await part('shoot-homes');
    stage().className = 'shoot-board';
    const cut = glow.getContext('2d');
    if (cut) {
      cut.globalCompositeOperation = 'destination-out';
      cut.beginPath();
      for (const hex of Object.values(hexes)) {
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          if (i === 0) cut.moveTo(hex.cx + Math.cos(a) * hex.r, hex.cy + Math.sin(a) * hex.r);
          else cut.lineTo(hex.cx + Math.cos(a) * hex.r, hex.cy + Math.sin(a) * hex.r);
        }
        cut.closePath();
      }
      cut.fill();
    }
    const under = line.getContext('2d');
    if (under) {
      under.globalCompositeOperation = 'destination-out';
      under.drawImage(homes, 0, 0);
    }
    rim = { glow, line };
  }

  return { shots, empty, width: pxWidth, height: empty.height, hexes, rim };
};
