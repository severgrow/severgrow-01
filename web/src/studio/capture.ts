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
import { rasterizeSvg } from './raster.js';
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
};

const image = (url: string): Promise<void> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = url;
  });

const settle = async (svg: SVGSVGElement): Promise<void> => {
  const urls = [...svg.querySelectorAll('image')].map((n) => n.getAttribute('href')).filter((u): u is string => !!u && !u.startsWith('data:'));
  await Promise.all([...new Set(urls)].map(image));
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
};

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

/** Photograph `states` (all from one game, so one board) at `pxWidth` pixels wide. */
export const captureBoard = async (states: readonly State[], pxWidth: number, theirs: TerritoryId = 'ash', mine: TerritoryId = 'forest'): Promise<BoardShots> => {
  const first = states[0];
  if (!first) throw new Error('nothing to capture');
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
    view.render(board, NO_OVERLAY);
    await settle(svg);
    return rasterizeSvg(svg, pxWidth);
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
      stage().className = name;
      await settle(svg);
      return rasterizeSvg(svg, pxWidth);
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
