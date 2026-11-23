// EXPERIMENTAL MODES (test route only): the board both modes draw on. It is the match's own board —
// `DefaultArtBoardView` (the default skin: Forest & Ash tiles, number stones, ground, gold frames) on
// the product channels, the plain `BoardView` elsewhere — set up with the normal 37-hex config, so a
// mode looks like Futasaku and never like a second renderer. On top of it sits ONE thin layer of
// marks the match never needs: the number printed on an empty hex (poker), terrain marks the game
// has no art for (Spores' damp and rot), and the rings of picked or staked tiles.
import { newGame } from '../../../src/engine/index.js';
import type { Player, Terrain, Tile } from '../../../src/engine/index.js';
import { IS_FUTA04 } from '../channel.js';
import { BoardView, NO_OVERLAY } from '../ui/board.js';
import type { Overlay } from '../ui/board.js';
import { S, centerOf, el, hexPath } from '../ui/geom.js';
import { drawSeedStone } from '../ui/seedstone.js';
import type { MaterialLook } from '../logic/materials.js';
import type { ThemeId, ThemeStyle } from '../logic/themes.js';

export type HostDeps = {
  theme: () => { style: ThemeStyle; id: ThemeId };
  look: () => MaterialLook;
};

/** What a mode paints on one frame. */
export type HostFrame = {
  /** owned tiles by hex: owner and the number its stone shows (1-9) */
  tiles: Record<string, { owner: Player; n: number }>;
  /** hexes whose number is printed on the empty ground */
  emptyNumbers?: Record<string, number>;
  /** hexes the player can tap now: the match's own legal-hex wells and invite glow */
  targets?: readonly string[];
  /** a target's kind (the match's inks): 'grow' cream on empty ground, 'strengthen' green on my tile */
  targetKinds?: Record<string, 'grow' | 'strengthen'>;
  /** tiles that just withered or were destroyed: the match's own cut-off scar */
  scars?: readonly string[];
  /** numbers about to be placed (the game's own ghost tiles) */
  ghosts?: readonly { key: string; n: number }[];
  /** rings: picked by me, or staked and at risk */
  picked?: readonly string[];
  atRisk?: readonly string[];
  /** small marks for terrain the board has no art for */
  marks?: Record<string, 'damp' | 'rot'>;
  /** hexes no longer in play (Spores' shrinking board): covered with the page's ground */
  voids?: readonly string[];
};

const HEXES = Object.keys(newGame(1).board);

export type BoardHost = {
  readonly svg: SVGSVGElement;
  /** Paints the board's ground for a new layout (gold on `rich` hexes, the rest plain). `home`
   *  shows my home (the match's tree) on its hex; the opponent's home is never shown. */
  setup: (gold: readonly string[], home?: boolean) => void;
  paint: (f: HostFrame) => void;
};

export const createBoardHost = async (deps: HostDeps, onTap: (key: string) => void): Promise<BoardHost> => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('board', 'xp-board');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Board');
  const handlers = { tap: (k: string) => onTap(k), inspect: () => undefined };
  // The same module the match already loaded (a cache hit), with the plain board as the fallback.
  const art = IS_FUTA04 ? await import('../ui/defaultArtBoard.js').catch(() => null) : null;
  const view: BoardView = art ? new art.DefaultArtBoardView(svg, handlers) : new BoardView(svg, handlers);
  const config = newGame(1).config;
  let marks: SVGGElement | null = null;

  const setup = (gold: readonly string[], home = false) => {
    svg.classList.toggle('xp-with-home', home);
    const terrain: Record<string, Terrain> = Object.fromEntries(HEXES.map((k) => [k, (gold.includes(k) ? 'rich' : 'normal') as Terrain]));
    const { style, id } = deps.theme();
    view.setup(config, terrain, style, deps.look(), id);
    marks = el('g', { class: 'xp-marks', 'aria-hidden': 'true' }) as SVGGElement;
    svg.append(marks);
  };

  const paint = (f: HostFrame) => {
    const board: Record<string, Tile | null> = Object.fromEntries(HEXES.map((k) => [k, null]));
    for (const [k, t] of Object.entries(f.tiles)) board[k] = { owner: t.owner, strength: Math.max(1, Math.min(9, t.n)) };
    const targets = f.targets ?? [];
    const overlay: Overlay = {
      ...NO_OVERLAY,
      targets: targets.length ? new Set(targets) : null,
      targetKinds: Object.fromEntries(targets.map((k) => [k, f.targetKinds?.[k] ?? (f.tiles[k] ? 'strengthen' : 'grow')])),
      usable: targets.length > 0,
      scars: (f.scars ?? []).map((key) => ({ key, owner: 0 as Player, age: 0 })),
      ghosts: (f.ghosts ?? []).map((g) => ({ key: g.key, strength: Math.max(1, Math.min(9, g.n)), replaces: false })),
    };
    view.render(board, overlay);
    if (!marks) return;
    // the marks stay the board's top layer
    svg.append(marks);
    marks.replaceChildren();
    for (const k of f.voids ?? []) el('path', { d: hexPath(k, S + 1, 'flat'), class: 'xp-void' }, marks);
    // an empty hex's number is the game's own number stone (the charcoal set), set quietly into
    // the ground; the plain board has no stones, so it prints the number instead
    for (const [k, n] of Object.entries(f.emptyNumbers ?? {})) {
      const { x, y } = centerOf(k);
      if (IS_FUTA04) drawSeedStone(marks, k, x, y, n, 1).classList.add('xp-empty-stone');
      else el('text', { x: x.toFixed(1), y: (y + 1).toFixed(1), class: 'xp-num' }, marks).textContent = String(n);
    }
    for (const [k, m] of Object.entries(f.marks ?? {})) {
      if (f.tiles[k]) continue;
      const { x, y } = centerOf(k);
      el('text', { x: x.toFixed(1), y: (y + S * 0.42).toFixed(1), class: `xp-mark xp-${m}` }, marks).textContent = m === 'damp' ? '≈' : '✕';
    }
    for (const k of f.atRisk ?? []) {
      const { x, y } = centerOf(k);
      el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: (S * 0.8).toFixed(1), class: 'xp-ring xp-risk' }, marks);
    }
    for (const k of f.picked ?? []) {
      const { x, y } = centerOf(k);
      el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: (S * 0.8).toFixed(1), class: 'xp-ring xp-picked' }, marks);
    }
  };

  return { svg, setup, paint };
};
