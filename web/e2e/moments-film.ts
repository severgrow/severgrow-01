// THE BIG MOMENTS, IN ALL EIGHT TILE SETS, SIDE BY SIDE. Contact sheets for a human eye: what a Bomb,
// a Blast, a Bloom, the winning finish and the opponent's Bomb on a tile of mine (`struck`) look like.
// Not a CI gate: it only refuses to film a row that does not wear the set it claims, or that played
// another move, and writes pictures.
//
// One sheet per moment in docs/screens/moments/ (ignored by git): bomb.png, blast.png, bloom.png,
// finish.png, struck.png. A row is a tile set (the set the PLAYER chose), a column is a time after the move was
// played. The frames a sheet is cut from stay in docs/screens/moments/frames/, with two sharp stills
// of each film (`-before@2x`, `-after@2x`).
//
// THE SAME POSITION AND THE SAME MOVE IN EVERY ROW. Each position is built with the engine, saved as
// a practice game and resumed the way the app does. Only the stored set choice changes between rows.
// (A practice opponent wears a set the game's seed picks, never the player's own: the row names it.)
// Bomb, Blast and the finish are played with real taps; the Bloom through the test hook (see `taps`);
// `struck` by the game's own opponent, whose choice of move the film supplies (see `scriptOpponent`).
//
// WHAT A LIVE PLAYER SEES: the futa05 build at "/" (so the /test-only Juice pass is off), a signed-in
// account that owns every set (a guest is always shown Garden), sound and music off, the coach off,
// Reduce motion off, a phone (390x844, device pixel ratio 2, touch).
//
// TIMING. A screenshot on software graphics takes a few hundred milliseconds, so sleeping and then
// shooting lands late. The page is recorded instead (CDP `Page.startScreencast`, about 60 frames a
// second here): every frame arrives with the time the browser showed it, and a column takes the last
// frame shown by its time. Each cell has its frame's own time in the corner. Three things to know:
//   - A frame's time is when the browser handed it over, about 50 ms after the page drew it
//     (`--calibrate` measures this: a clock drawn on the page is read back out of the frames).
//   - The recorder gives frames at the screen's size in page pixels (390x844) although the page runs
//     at pixel ratio 2. Recording at a real 2x drops to about 15 frames a second with times 150 ms and
//     more late on software graphics, so the film is 1x and the two stills are 2x.
//   - Chromium's recorder stops sending frames for a quarter of a second whenever a small animation
//     it had locked on to ends (the frames exist; it drops them). A veil over the whole screen (one
//     part in 255 of black, nudged half a pixel) keeps every frame the whole screen's, so none drop.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/path/to/chrome node --import tsx web/e2e/moments-film.ts [bomb] [blast] [bloom] [finish] [struck] [cut]
//
// No moment named: all six (about eight minutes on software graphics; one at a time is under two).
//   --sets=forest,void   only these rows            --sheet       rebuild the sheets from the stored frames
//   --test               film the /test/ address    --out=<dir>   write there instead of docs/screens/moments
//   --cell=<px>          this cell width, any weight --calibrate   measure the recording's timing (no sheet)
//   --dump=<dir>         keep every recorded frame    --times=0,100,250  these columns instead
//   --zoom               a close-up of the place the move lands, three times larger (see ZOOM)
// `--test` writes <moment>-test.png and frames/test/, so the sheets of the live game are not written over;
// `--zoom` writes <moment>-zoom.png (or <moment>-test-zoom.png) and its own frames folder.
// FUTA_DIST=<dir> films another build folder instead of web/dist.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import type { Browser, CDPSession, Page } from 'playwright-core';
import { apply, legalActions, newGame, parseKey, viewFor } from '../../src/engine/index.js';
import type { Action, Card, Player, State, Tile } from '../../src/engine/index.js';
import { cutPosition } from './cut-positions.js';
import { positionSave } from './position.js';
import { productFixture } from './helpers/product-fixture.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { EVERY_SET, answerOwnedSkins } from './helpers/owned-skins.js';
import { decodePng } from './helpers/png.js';
import type { Bitmap } from './helpers/png.js';

type Moment = 'bomb' | 'blast' | 'bloom' | 'finish' | 'struck' | 'cut';
type SetId = (typeof EVERY_SET)[number];
const MOMENTS: readonly Moment[] = ['bomb', 'blast', 'bloom', 'finish', 'struck', 'cut'];
/** What a player calls each set (ui/skin-ids.ts SKIN_NAMES; that file loads pictures, so Node cannot import it). */
const NAMES: Record<SetId, string> = { forest: 'Garden', ash: 'Volcano', water: 'Ocean', toxic: 'Toxic', cap: 'Cap', dune: 'Dune', sakura: 'Sakura', void: 'Void' };
/** Each set's home picture, by file name (`home-tree-<hash>.webp`). */
const HOME_OF: Record<SetId, string> = { forest: 'tree', ash: 'volcano', water: 'whirlpool', toxic: 'reactor', cap: 'cap', dune: 'dune', sakura: 'sakura', void: 'void' };

/** Milliseconds after the move was played. Chosen by looking at one whole film of each moment. */
const TIMES: Record<Moment, readonly number[]> = {
  // armed; the card in the air; on the tile; its glow as it fades; the tile holds; it goes; the hole; the tint; rest
  bomb: [0, 100, 250, 390, 600, 830, 900, 990, 1150, 1700],
  // armed; the light on the screen's edge; the dip; the middle tile goes; the ring goes; dust; empty; the tint; rest
  blast: [0, 150, 200, 265, 300, 350, 420, 550, 900, 1500],
  // before; the first tile's ring; landed (and the tint); tiles two to six; the closing flash; rest
  bloom: [0, 260, 340, 620, 930, 1240, 1540, 1830, 2100, 2700],
  // armed; the last tile lands; its particles; the ring closes; the long hold; WIN and the tint; sparks; the card arrives; counts; rest
  finish: [0, 250, 450, 950, 2000, 3180, 3350, 3600, 4000, 4250, 5300],
  // the opponent's Bomb on a tile of mine (it starts 170 ms later than my own): before; its card on the tile;
  // the tile holds, outlined; its flash; the last frame whole; it breaks (five columns); the hole; rest
  struck: [0, 200, 500, 720, 960, 1010, 1060, 1110, 1210, 1310, 1450, 1900],
  // a cut of seven of the opponent's tiles: armed; my tile lands; the snap; the tiles fall one by one; the payoff; rest
  cut: [0, 350, 600, 800, 950, 1100, 1250, 1400, 1600, 1900, 2600],
};
const VIEW = { width: 390, height: 844 };
/** `--times=0,100,250`: these columns instead (for a build whose moment runs to another clock). */
const columns = (moment: Moment): readonly number[] => TIMES_FLAG ?? TIMES[moment];
type Clip = { x: number; y: number; width: number; height: number };
/**
 * What a cell shows, in page pixels. Bomb, Blast and Bloom: the board's hexes (measured on the page;
 * `#board-wrap` itself is nearly the whole screen) with a margin, across the whole width of the
 * screen, because the light a Blast throws on the screen's edge and the tint after a big move leave
 * the board. The finish: the whole page.
 */
const clipFor = (moment: Moment, board: { y: number; height: number }): Clip =>
  moment === 'finish' ? { x: 0, y: 0, ...VIEW } : { x: 0, y: Math.max(0, Math.floor(board.y) - 24), width: VIEW.width, height: Math.ceil(board.height) + 48 };
/** A sheet is kept under this many bytes: its cells shrink until it fits. */
const SHEET_MAX_BYTES = 6_000_000;

const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return hit === undefined ? null : hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
};
const wanted = args.filter((a): a is Moment => (MOMENTS as readonly string[]).includes(a));
const moments = wanted.length ? wanted : MOMENTS;
const sets = (flag('sets')?.split(',').filter((s): s is SetId => (EVERY_SET as readonly string[]).includes(s)) ?? [...EVERY_SET]);
const SHEET_ONLY = flag('sheet') !== null;
const TIMES_FLAG = flag('times')?.split(',').map(Number).filter((t) => Number.isFinite(t)).sort((a, b) => a - b) ?? null;
/**
 * `--test`: the same build at its /test/ address, where the work kept off live is on (the Juice pass,
 * the rebuilt moments). The address is all that differs: the game keeps /test/ in its own storage
 * (`futa05-test:`, web/src/channel.ts), so the save, the set and the settings are seeded there, and
 * the sheets and frames get their own names so a "today" sheet is never written over.
 */
const TEST = flag('test') !== null;
const ROUTE = TEST ? '/test/' : '/';
const PREFIX = TEST ? 'futa05-test:' : 'futa05:';
const OUT = resolve(flag('out') || 'docs/screens/moments');
/**
 * `--zoom`: a second film of the same move, close up. The browser is told to show only the place the
 * move lands, three times larger (the page is not told: nothing in it moves or resizes), so a frame
 * holds three real pixels for each page pixel there and the small pieces can be seen. A zoomed sheet
 * and its frames have their own names too.
 */
const ZOOM = flag('zoom') !== null;
const ZOOM_MAX = 3;
const FRAMES = resolve(OUT, 'frames', ...(TEST || ZOOM ? [[TEST ? 'test' : '', ZOOM ? 'zoom' : ''].filter(Boolean).join('-')] : []));
const sheetName = (moment: Moment) => `${moment}${TEST ? '-test' : ''}${ZOOM ? '-zoom' : ''}.png`;
/** `--cell=<px>`: this cell width exactly, whatever the sheet then weighs. */
const CELL = Number(flag('cell')) || 0;
const CALIBRATE = flag('calibrate') !== null;
const DUMP = flag('dump');

// ---------- the four positions (one seed, so the board and its rocks are the same everywhere) ----------
const SEED = 3107;
const position = (mine: Record<string, number>, theirs: Record<string, number>, hand: Card[], opponentToMove: Card[] | null = null): State => {
  const base = newGame(SEED);
  const board: Record<string, Tile | null> = { ...base.board };
  const put = (owner: Player, tiles: Record<string, number>) => {
    for (const [key, strength] of Object.entries(tiles)) {
      if (!(key in board) || board[key] || base.terrain[key] === 'rock') throw new Error(`moments-film: ${key} cannot hold a tile`);
      board[key] = { owner, strength };
    }
  };
  put(0, mine);
  put(1, theirs);
  // `opponentToMove`: it is the opponent's turn, and this is its whole hand.
  const who: Player = opponentToMove ? 1 : 0;
  return { ...base, board, phase: 'ACT', actor: who, turnPlayer: who, hands: [hand, opponentToMove ?? base.hands[1]], history: [] };
};
const card = (id: number, suit: Card['suit'], rank: number): Card => ({ id, suit, rank });
const same = (a: Action, b: Action): boolean => JSON.stringify(a) === JSON.stringify(b);
const legal = (state: State, action: Action, who: Player = 0): Action => {
  const found = legalActions(viewFor(state, who)).find((a) => same(a, action));
  if (!found) throw new Error(`moments-film: the fixture's ${action.t} is not a legal move`);
  return found;
};

/**
 * Bomb and Blast share one position: the opponent has grown up against my home, and my nine tiles
 * (strengths 1 to 9, so the whole set is on show) stand around the place that is hit. Neither move
 * cuts anything off, so the film is the Bomb or the Blast alone.
 */
const SIEGE_MINE = { '-3,2': 3, '-3,3': 5, '-2,3': 7, '-1,3': 4, '0,2': 9, '0,3': 2, '1,2': 6, '-3,1': 8, '-2,0': 1 };
const SIEGE_THEIRS = { '-1,1': 9, '0,0': 6, '-1,0': 4, '0,1': 8, '-1,2': 3, '-2,1': 5, '1,-1': 7, '1,0': 2, '0,-1': 1, '2,-1': 5, '1,-2': 3 };
const SIEGE_CARDS = [card(11, 0, 6), card(55, 3, 1), card(61, 3, 4), card(23, 1, 3)];
const siege = (): State => position(SIEGE_MINE, SIEGE_THEIRS, [card(1000, null, 0), card(1001, null, 0), ...SIEGE_CARDS]);
const CARD = (id: number) => `#hand [data-card="${id}"]`;
const HEX = (key: string) => `#board .hex-cell[data-key="${key}"]`;
/**
 * `taps`: the move is played with a finger, as a player plays it (the cards, then the hex; the film's
 * clock starts when the last tap lifts). The test hook `playFor` skips what the game does on a real
 * press (it never notes where the hand's cards are, so a Bomb played through it has no card landing
 * on the tile: half of the moment). Only the Bloom uses the hook: painting six hexes by dragging is
 * long, and nothing of a Bloom's reveal depends on the press.
 */
type Fixture = {
  state: State; action: Action; taps: string[] | null;
  /** The opponent plays it (see `struck`). */
  byOpponent?: true;
  /** `--zoom`: the hex the close-up is centred on, and how many hex widths it shows. */
  focus: string; span: number;
};
const FIXTURES: Record<Moment, () => Fixture> = {
  // One Bomb on their 8 beside my 9.
  bomb: () => {
    const state = siege();
    return { state, action: legal(state, { t: 'PlayFruit', card: 1000, target: parseKey('0,1') }), taps: [CARD(1000), HEX('0,1')], focus: '0,1', span: 2.2 };
  },
  // Two Bombs on the 9 that touches my home: it and the five tiles around it go (the most a Blast can clear).
  blast: () => {
    const state = siege();
    const action = legal(state, { t: 'MegaBomb', cards: [1000, 1001], target: parseKey('-1,1') });
    return { state, action, taps: [CARD(1000), CARD(1001), HEX('-1,1')], focus: '-1,1', span: 3.6 };
  },
  // The biggest Bloom: a six-card run (4 to 9) grown into the open middle, two of its hexes gold.
  bloom: () => {
    const state = position(
      { '-2,1': 5, '-1,2': 7, '-3,2': 3, '-2,3': 4, '-3,1': 2, '-1,3': 1 },
      { '2,-1': 7, '1,-2': 4, '3,-2': 6, '2,-3': 3, '1,-1': 5, '3,-3': 2 },
      [card(900, 0, 4), card(901, 0, 5), card(902, 0, 6), card(903, 0, 7), card(904, 0, 8), card(905, 0, 9), card(950, 2, 2)],
    );
    const hexes = ['-1,0', '-1,1', '0,0', '0,1', '1,0', '0,2'].map(parseKey);
    return { state, action: legal(state, { t: 'Bloom', cards: [900, 901, 902, 903, 904, 905], hexes }), taps: null, focus: '0,1', span: 4.4 };
  },
  // The winning finish: my last card closes the ring around their home (the staging of finish-altview.ts).
  finish: () => {
    const ring = ['-1,1', '0,0', '1,0', '2,0', '2,-1', '3,-2', '3,-3', '2,-3', '1,-2', '0,1', '0,2', '-1,2', '-2,1', '-2,0'];
    const state = position(Object.fromEntries(ring.map((key, i) => [key, 2 + (i % 7)])), {}, [card(1200, 1, 9)]);
    const action = legal(state, { t: 'Sprout', card: 1200, coord: parseKey('1,-1') });
    if (apply(state, action).result?.winner !== 0) throw new Error('moments-film: the finish fixture must be a win');
    return { state, action, taps: [CARD(1200), HEX('1,-1')], focus: '1,-1', span: 2.2 };
  },
  /**
   * The Bomb from the other side: the siege again, but it is the opponent's turn and it throws its one
   * card, a Bomb, on my 9. So the tile that breaks wears the ROW's set, where `bomb` always breaks a
   * tile of the opponent's set. The game's own opponent plays it, down its usual path (it thinks, then
   * plays); only its choice is the film's: the page asks its bot for a move, and the film answers that
   * question itself (see `scriptOpponent`), so every row gets this Bomb on this tile.
   */
  struck: () => {
    const state = position(SIEGE_MINE, SIEGE_THEIRS, SIEGE_CARDS, [card(1100, null, 0)]);
    const action = legal(state, { t: 'PlayFruit', card: 1100, target: parseKey('0,2') }, 1);
    const after = apply(state, action).board;
    const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(state.board[key]));
    if (changed.join() !== '0,2') throw new Error(`moments-film: the struck fixture must remove one tile, not ${changed.join(' ')}`);
    return { state, action, taps: null, byOpponent: true, focus: '0,2', span: 2.2 };
  },
  // The Cut: one tile of mine severs a chain of seven of theirs (the staging of motion-cost.ts and
  // cut-positions.ts), so seven tiles of the OPPONENT's set fall, nearest the cut first.
  cut: () => {
    const { state, action } = cutPosition(7, false);
    if (action.t !== 'Sprout') throw new Error('moments-film: the cut fixture must be one placed tile');
    const key = `${action.coord.q},${action.coord.r}`;
    return { state, action: legal(state, action), taps: [CARD(action.card), HEX(key)], focus: key, span: 4.4 };
  },
};

// ---------- recording ----------
type Shot = { at: number; data: string };
type Kept = { at: number; real: number; file: string };
type Film = { set: SetId; opponent: string; board: { y: number; height: number }; zoom: Clip | null; frames: Kept[] };
type Meta = { moment: Moment; times: number[]; clip: Clip; scale: number; films: Film[] };

/** Every frame the page shows, with the wall-clock time (ms) the browser showed it. */
const record = async (cdp: CDPSession) => {
  const shots: Shot[] = [];
  const onFrame = (e: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
    shots.push({ at: (e.metadata.timestamp ?? Date.now() / 1000) * 1000, data: e.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => undefined);
  };
  cdp.on('Page.screencastFrame', onFrame);
  // Frames no larger than the screen in page pixels: larger ones (the close-up's would be) come four
  // times less often and late, on software graphics.
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: VIEW.width, maxHeight: VIEW.height });
  return {
    shots,
    stop: async () => {
      await cdp.send('Page.stopScreencast').catch(() => undefined);
      cdp.off('Page.screencastFrame', onFrame);
    },
  };
};

/**
 * `--calibrate`: a 16-bit clock drawn in the page's top left corner on every frame (the low bits of
 * `Date.now()`, one white or black square each). Reading it back out of a recorded frame tells when
 * the page drew that frame, to compare with the time the recording gave it.
 */
const CLOCK_BITS = 16, CLOCK_CELL = 6;
const drawClock = (page: Page, left = 0, top = 0) => page.evaluate(({ bits, cell, left, top }) => {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:${left}px;top:${top}px;z-index:2147483647;display:flex;pointer-events:none;background:#000`;
  const cells = Array.from({ length: bits }, () => {
    const c = document.createElement('i');
    c.style.cssText = `width:${cell}px;height:${cell}px;background:#000`;
    host.append(c);
    return c;
  });
  document.body.append(host);
  const ticks: number[] = ((window as unknown as { __filmTicks: number[] }).__filmTicks = []);
  const tick = () => {
    ticks.push(Date.now());
    const now = Date.now() % (1 << bits);
    for (let i = 0; i < bits; i++) cells[i]!.style.background = (now >> i) & 1 ? '#fff' : '#000';
    requestAnimationFrame(tick);
  };
  tick();
}, { bits: CLOCK_BITS, cell: CLOCK_CELL, left, top });
/** Where the clock is in a frame (frame pixels: its corner, the side of one square). */
type ClockAt = { x: number; y: number; cell: number };
const readClock = (png: Buffer, at: ClockAt): number => {
  const picture = decodePng(png);
  let value = 0;
  for (let i = 0; i < CLOCK_BITS; i++) {
    const [r] = picture.rgba(Math.round(at.x + (i + 0.5) * at.cell), Math.round(at.y + at.cell / 2));
    if (r > 127) value |= 1 << i;
  }
  return value;
};
/** How long after the page drew a frame the recording stamped it (ms), read off the frame's clock. */
const lateBy = (shot: Shot, at: ClockAt): number =>
  ((Math.round(shot.at) % (1 << CLOCK_BITS)) - readClock(Buffer.from(shot.data, 'base64'), at) + (1 << CLOCK_BITS)) % (1 << CLOCK_BITS);

/** A point of this card or hex that a finger really reaches (cards overlap in the fan; tile pictures spill over their hex). */
const touchPoint = (page: Page, selector: string) => page.evaluate((sel) => {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) return null;
  const core = el.matches('.hex-cell') ? el.querySelector(':scope > path.hex') ?? el : el;
  const r = core.getBoundingClientRect();
  for (const fy of [0.5, 0.3, 0.15, 0.7, 0.9]) for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    if (document.elementFromPoint(x, y)?.closest(sel) === el) return { x, y };
  }
  return null;
}, selector);

/**
 * THE OPPONENT'S MOVE IS THE FILM'S. The page asks its bot for a move by posting the position to a
 * worker (ui/botClient.ts). Installed before the page's own code, this keeps the first such question
 * back; `answerOpponent` then answers it with the fixture's move, exactly as the worker would have.
 * The game notices nothing: it was "thinking", and now it plays. Every later question goes to the
 * real bot. Returns the time the answer was given: the game plays the move in the same task.
 */
const scriptOpponent = () => {
  const film: { held: { worker: Worker; id: number } | null } = { held: null };
  (window as unknown as { __filmBot: typeof film }).__filmBot = film;
  const Real = window.Worker;
  let waiting = true;
  window.Worker = class extends Real {
    override postMessage(...sent: unknown[]): void {
      const data = sent[0] as { id?: number; view?: unknown; level?: unknown } | null;
      if (waiting && data && typeof data.id === 'number' && 'view' in data && 'level' in data) {
        waiting = false;
        film.held = { worker: this, id: data.id };
        return;
      }
      (super.postMessage as (...a: unknown[]) => void)(...sent);
    }
  };
};
const answerOpponent = (page: Page, action: Action) => page.evaluate((move) => {
  const held = (window as unknown as { __filmBot: { held: { worker: Worker; id: number } | null } }).__filmBot.held;
  if (!held) return -1;
  const at = Date.now();
  held.worker.dispatchEvent(new MessageEvent('message', { data: { id: held.id, action: move } }));
  return at;
}, action);

const QUIET = { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: false };

/** One row of one sheet: this set, this moment, from a fresh page. */
const film = async (browser: Browser, origin: string, moment: Moment, set: SetId): Promise<Film> => {
  const { state, action, taps, byOpponent, focus, span } = FIXTURES[moment]();
  const mover: Player = byOpponent ? 1 : 0;
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, hasTouch: true, isMobile: true, reducedMotion: 'no-preference' });
  await context.addInitScript(({ entries }) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, { entries: {
    [`${PREFIX}severgrow.settings.v1`]: JSON.stringify(QUIET),
    [`${PREFIX}severgrow.save.v7`]: positionSave({ state, coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true } }),
    // The stored choice, in the shape ui/skinChoice.ts writes: a real set is the planet's and the match's at once.
    [`${PREFIX}severgrow.board-skin.v1`]: JSON.stringify({ mine: set, mineGame: set, theirs: set === 'ash' ? 'forest' : 'ash', theirsGame: set === 'ash' ? 'forest' : 'ash', background: 'slate' }),
    // Only a signed-in account is shown a chosen set (skinPickerVisible); a guest is pinned to Garden.
    [`${PREFIX}severgrow.duel.identity.v1`]: JSON.stringify({ token: 'moments-film', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account' }),
    [`${PREFIX}severgrow.install-prompt.v1`]: JSON.stringify({ games: 0, shown: true, never: true }),
    [`${PREFIX}music.on`]: '0',
  } });
  if (byOpponent) await context.addInitScript(scriptOpponent);
  // WHICH INKS WERE DRAWN: a flash or a glow lives for a few frames at low strength, too faint to
  // judge its colour on a sheet. Each one is noted as it joins the board, and printed with the row.
  await context.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __momentInks: string[] }).__momentInks = seen;
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        if (n.matches('.fx-flash')) seen.push(`flash ${(n as SVGElement).style.fill || 'house'}`);
        else if (n.matches('.moment-glow')) seen.push(`glow ${n.getAttribute('fill')}`);
        else if (n.matches('.moment-veil')) seen.push(`veil over ${(n.getAttribute('d') ?? '').split('M').length - 1} cells`);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The account owns every set (the server's answer, given in the page); without it a sold or an
  // earned set paints Garden.
  let owned = 0;
  page.on('requestfinished', (r) => { if (/\/v1\/world\/skins\/owned/.test(r.url()) && r.method() === 'GET') owned++; });
  await answerOwnedSkins(page);
  try {
    await page.goto(`${origin}${ROUTE}`);
    await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 60_000 });
    for (const until = Date.now() + 30_000; !owned && Date.now() < until;) await page.waitForTimeout(100);
    if (!owned) throw new Error('the menu never read which sets the account owns');
    await resumeSavedGame(page);
    await page.waitForFunction((who) => {
      const h = (window as any).__severgrow;
      const ritual = document.getElementById('starter-lottery');
      // the opponent to move: it has asked its bot, and the film holds the question
      if (who === 1 && !(window as any).__filmBot?.held) return false;
      return !!h?.state() && !h.busy() && h.state().actor === who && document.querySelectorAll('#board .fa-home-art image').length === 2
        && (!ritual || ritual.hidden || !ritual.getClientRects().length) && document.fonts.status === 'loaded';
    }, mover, { timeout: 60_000 });
    // Every picture on the board is decoded before the film starts, and the board has come to rest.
    await page.evaluate(() => Promise.all([...document.querySelectorAll('#board image')].map((i) => (i as unknown as HTMLImageElement).decode().catch(() => undefined))));
    await page.waitForTimeout(2000);

    // THE ROW IS THE SET IT CLAIMS, read off the board itself: my home and every tile of mine.
    const seen = await page.evaluate(() => {
      const setOf = (href: string | null) => /^(?:home-|wall-)?([a-z]+)/.exec((href ?? '').replace(/.*\//, ''))?.[1] ?? '';
      const all = (selector: string) => [...new Set([...document.querySelectorAll(selector)].map((i) => setOf(i.getAttribute('href'))))];
      const h = (window as any).__severgrow;
      return {
        homes: [...document.querySelectorAll('#board .fa-home-art image')].map((i) => setOf(i.getAttribute('href'))),
        mine: all('#board .tile.you:not(.root) image.fa-art'), theirs: all('#board .tile.bot:not(.root) image.fa-art'),
        settings: h.settings(), skinsOn: document.documentElement.classList.contains('skins-on'), path: location.pathname,
      };
    });
    // (The board with depth names a home by its set, the flat one by what stands on it.)
    const wears = (home: string | undefined, id: SetId) => home === HOME_OF[id] || home === id;
    const opponent = (Object.keys(HOME_OF) as SetId[]).find((id) => wears(seen.homes[1], id)) ?? '?';
    if (!wears(seen.homes[0], set) || seen.mine.length !== 1 || seen.mine[0] !== set) throw new Error(`the board wears ${seen.homes[0]} / ${seen.mine.join(',')}, not ${set}`);
    if (seen.theirs.some((s) => s !== opponent)) throw new Error(`the opponent's tiles (${seen.theirs.join(',')}) do not match its home (${opponent})`);
    if (!seen.skinsOn || seen.settings.sound || seen.settings.reduceMotion || seen.settings.music || /^\/test(\/|$)/.test(seen.path) !== TEST) throw new Error(`the page is not the quiet game at ${ROUTE}: ${JSON.stringify(seen)}`);

    // Where the board's hexes really are (the board's own element is nearly the whole screen).
    const board = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('#board .hex-cell > path.hex')].map((hex) => hex.getBoundingClientRect());
      const top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom));
      return { y: top, height: bottom - top };
    });
    // Two sharp stills (2x) beside the film, whose own frames are 1x: the position before, the screen after.
    if (!CALIBRATE) await page.screenshot({ path: resolve(FRAMES, `${moment}-${set}-before@2x.png`) });
    if (CALIBRATE && !ZOOM) await drawClock(page);
    await page.evaluate(() => {
      const w = window as unknown as { __filmTaps: number[] };
      w.__filmTaps = [];
      document.addEventListener('pointerup', () => w.__filmTaps.push(Date.now()), true);
    });
    await page.evaluate(() => {
      const veil = document.createElement('div');
      veil.style.cssText = 'position:fixed;inset:-2px;z-index:2147483646;pointer-events:none;background:rgba(0,0,0,.004);will-change:transform';
      document.body.append(veil);
      veil.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(.5px)' }], { duration: 100, iterations: Infinity, direction: 'alternate' });
    });
    const handNow = () => page.evaluate(() => JSON.stringify((window as any).__severgrow.state().hands[0]));
    const cdp = await context.newCDPSession(page);
    // The close-up: the browser shows the place the move lands, larger. The page's own sizes stay as they are.
    const DEVICE = { width: VIEW.width, height: VIEW.height, screenWidth: VIEW.width, screenHeight: VIEW.height, deviceScaleFactor: 2, mobile: true };
    let zoom: Clip | null = null;
    let zoomBy = 1;
    let clock: ClockAt = { x: 0, y: 0, cell: CLOCK_CELL };
    const closeUp = async () => {
      if (!ZOOM) return;
      const hex = await page.evaluate((key) => {
        const r = document.querySelector(`#board .hex-cell[data-key="${key}"] > path.hex`)!.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width };
      }, focus);
      const side = hex.width * span;
      zoomBy = Math.min(ZOOM_MAX, VIEW.width / side);
      const corner = { x: hex.x - VIEW.width / 2 / zoomBy, y: hex.y - VIEW.height / 2 / zoomBy };
      await cdp.send('Emulation.setDeviceMetricsOverride', { ...DEVICE, viewport: { ...corner, width: VIEW.width / zoomBy, height: VIEW.height / zoomBy, scale: zoomBy } });
      const shown = Math.round(side * zoomBy);
      zoom = { x: Math.round((VIEW.width - shown) / 2), y: Math.round((VIEW.height - shown) / 2), width: shown, height: shown };
      // Shown larger, the browser gives about 15 frames a second and stamps them 150 ms and more late.
      // So a close-up carries the clock (at the top of what the browser shows, outside what a cell
      // shows), and each of its frames is given the time the page drew it, read off the frame itself.
      const left = Math.max(0, Math.ceil(corner.x)), top = Math.max(0, Math.ceil(corner.y));
      await drawClock(page, left, top);
      clock = { x: (left - corner.x) * zoomBy, y: (top - corner.y) * zoomBy, cell: CLOCK_CELL * zoomBy };
      await page.waitForTimeout(600);
    };
    if (!taps) await closeUp();
    const recording = await record(cdp);
    await page.waitForTimeout(400);
    let t0 = -1;
    if (taps) {
      const tap = async (selector: string) => {
        const at = await touchPoint(page, selector);
        if (!at) throw new Error(`nothing to touch at ${selector}`);
        await page.touchscreen.tap(at.x, at.y);
      };
      // The cards are picked first and come to rest (lifted, their targets lit); the last tap plays.
      for (const selector of taps.slice(0, -1)) {
        await tap(selector);
        await page.waitForTimeout(700);
      }
      await closeUp();
      const before = await handNow();
      // A move the game asks to confirm takes a second tap on the same hex: the clock starts at the tap that plays.
      for (let tries = 0; tries < 3 && t0 < 0; tries++) {
        await tap(taps.at(-1)!);
        const played = await page.waitForFunction((was) => JSON.stringify((window as any).__severgrow.state().hands[0]) !== was, before, { timeout: 700, polling: 20 }).then(() => true, () => false);
        if (played) t0 = await page.evaluate(() => (window as unknown as { __filmTaps: number[] }).__filmTaps.at(-1) ?? -1);
      }
    } else if (byOpponent) {
      t0 = await answerOpponent(page, action);
    } else {
      t0 = await page.evaluate((a) => {
        const at = Date.now();
        return (window as any).__severgrow.playFor(a, 0) ? at : -1;
      }, action);
    }
    if (t0 < 0) throw new Error('the move was not accepted');
    const times = columns(moment);
    if (moment === 'finish') {
      // The result card is up, has chosen its window (the planet or the final board) and has stopped moving.
      await page.waitForFunction(() => {
        const shown = (el: HTMLElement | null) => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        return shown(document.getElementById('gameover')) && (shown(document.getElementById('go-boardview')) || shown(document.getElementById('go-world'))) && !(window as any).__severgrow.busy();
      }, undefined, { timeout: 60_000 });
    }
    await page.waitForTimeout(Math.max(0, times.at(-1)! + 700 - (Date.now() - t0)));
    await recording.stop();
    const end = await page.evaluate(() => ({ busy: (window as any).__severgrow.busy() as boolean, board: JSON.stringify((window as any).__severgrow.state().board) }));
    // THE SAME MOVE IN EVERY ROW: the board the game ended on is the engine's own answer to the fixture's move.
    if (end.board !== JSON.stringify(apply(state, action).board)) throw new Error('the move that was played is not the fixture\'s move');
    if (ZOOM) await cdp.send('Emulation.setDeviceMetricsOverride', DEVICE);
    if (!CALIBRATE) await page.screenshot({ path: resolve(FRAMES, `${moment}-${set}-after@2x.png`) });
    const shots = recording.shots;
    if (shots.length < 2) throw new Error('the recording has no frames');

    const picture = decodePng(Buffer.from(shots[0]!.data, 'base64'));
    const scale = picture.width / VIEW.width;
    if (DUMP) {
      mkdirSync(resolve(DUMP), { recursive: true });
      for (const s of shots) writeFileSync(resolve(DUMP, `${moment}-${set}-${String(Math.round(s.at - t0) + 100000).slice(1)}.png`), Buffer.from(s.data, 'base64'));
    }
    const inFrame: ClockAt = { x: clock.x * scale, y: clock.y * scale, cell: clock.cell * scale };
    if (CALIBRATE) {
      // The clock in each frame against the time the recording gave it (both are the same wall clock).
      const late = shots.filter((s) => s.at >= t0).map((s) => lateBy(s, inFrame)).sort((a, b) => a - b);
      const gaps = shots.slice(1).map((s, i) => s.at - shots[i]!.at).filter((g) => g < 500).sort((a, b) => a - b);
      // Did the page itself stop drawing, or did the recording miss frames? The page's own frame times answer.
      const ticks = (await page.evaluate(() => (window as unknown as { __filmTicks: number[] }).__filmTicks)).filter((t) => t >= t0 && t - t0 <= times.at(-2)!);
      const pageStall = ticks.slice(1).reduce((worst, t, i) => (t - ticks[i]! > worst.ms ? { ms: t - ticks[i]!, at: ticks[i]! - t0 } : worst), { ms: 0, at: 0 });
      console.log(`  calibrate ${moment}/${set}: the page's own longest wait between two frames ${pageStall.ms} ms (after ${pageStall.at} ms), ${ticks.length} frames drawn`);
      console.log(`  calibrate ${moment}/${set}: ${late.length} frames; the recording's time is later than the page's own draw by `
        + `median ${late[late.length >> 1]} ms, 90% under ${late[Math.floor(late.length * 0.9)]} ms, worst ${late.at(-1)} ms; `
        + `frame gap median ${Math.round(gaps[gaps.length >> 1] ?? 0)} ms, 90% under ${Math.round(gaps[Math.floor(gaps.length * 0.9)] ?? 0)} ms`);
    }
    let lag = -1;
    if (ZOOM) {
      // The close-up's frames get the page's own time (see `closeUp`). A frame from before the clock was
      // drawn reads as nonsense and keeps the recording's time: it is older than the move anyway.
      const lags: number[] = [];
      for (const s of shots) {
        const late = lateBy(s, inFrame);
        if (late > 3000) continue;
        lags.push(late);
        s.at = Math.round(s.at) - late;
      }
      lag = lags.sort((a, b) => a - b)[lags.length >> 1] ?? -1;
    }
    // A column shows what was on the screen at its time: the last frame shown by then (half a frame of
    // grace). A screen that is not changing sends no frames, so an older frame is still the right one.
    const frames: Kept[] = times.map((at) => {
      const shot = shots.filter((s) => s.at - t0 <= at + 8).at(-1) ?? shots[0]!;
      const file = `${moment}-${set}-${String(at).padStart(4, '0')}.png`;
      if (!CALIBRATE) writeFileSync(resolve(FRAMES, file), Buffer.from(shot.data, 'base64'));
      return { at, real: Math.round(shot.at - t0), file };
    });
    // The longest wait between two frames while the moment played: a stall of the page (or of this machine).
    const during = shots.filter((s) => s.at >= t0 && s.at - t0 <= times.at(-2)!);
    const stall = during.slice(1).reduce((worst, s, i) => (s.at - during[i]!.at > worst.ms ? { ms: Math.round(s.at - during[i]!.at), at: Math.round(during[i]!.at - t0) } : worst), { ms: 0, at: 0 });
    const real = errors.filter((e) => !/Failed to fetch|NetworkError|Load failed|503|WebSocket/i.test(e));
    console.log(`  ${moment} / ${set} (${NAMES[set]}) against ${opponent}: ${shots.length} frames at ${scale}x, ${taps ? 'played by taps' : byOpponent ? 'played by the opponent' : 'played through the test hook'}${ZOOM ? `, close up ${zoomBy.toFixed(2)}x (frames timed by the page's own clock; the recording stamped them ${lag} ms late, typically)` : ''}, `
      + `longest gap between frames ${stall.ms} ms (after ${stall.at} ms)${end.busy ? ', STILL BUSY at the last frame' : ''}${real.length ? `, page errors: ${real.join(' | ')}` : ''}`);
    console.log(`    wanted ${frames.map((f) => String(f.at).padStart(6)).join('')}\n    real   ${frames.map((f) => String(f.real).padStart(6)).join('')}`);
    const inks = await page.evaluate(() => (window as unknown as { __momentInks?: string[] }).__momentInks ?? []).catch(() => [] as string[]);
    if (inks.length) console.log(`    drawn  ${[...new Set(inks)].join(', ')}`);
    return { set, opponent, board, zoom, frames };
  } finally {
    await context.close();
  }
};

/**
 * A PNG as small as zlib makes it: no transparency, each row stored the way that leaves it smallest,
 * the strongest compression. The browser's own encoder is quick, not small (its sheet is 1.7 times
 * this size), and a sheet has to stay light enough to send.
 */
const packPng = (picture: Bitmap): Buffer => {
  const { width, height } = picture;
  const stride = width * 3;
  const rows = Buffer.alloc(height * (stride + 1));
  let prev = new Uint8Array(stride), line = new Uint8Array(stride);
  const tries = [0, 1, 2, 3, 4].map(() => new Uint8Array(stride));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = picture.rgba(x, y);
      line[x * 3] = r; line[x * 3 + 1] = g; line[x * 3 + 2] = b;
    }
    let best = 0, least = Infinity;
    for (let filter = 0; filter < 5; filter++) {
      const out = tries[filter]!;
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 3 ? line[i - 3]! : 0, b = prev[i]!, c = i >= 3 ? prev[i - 3]! : 0;
        let guess = 0;
        if (filter === 1) guess = a;
        else if (filter === 2) guess = b;
        else if (filter === 3) guess = (a + b) >> 1;
        else if (filter === 4) {
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        const v = (line[i]! - guess) & 255;
        out[i] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < least) { least = sum; best = filter; }
    }
    rows[y * (stride + 1)] = best;
    rows.set(tries[best]!, y * (stride + 1) + 1);
    [prev, line] = [line, prev];
  }
  const chunk = (type: string, body: Buffer): Buffer => {
    const named = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const out = Buffer.alloc(named.length + 8);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), named.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // bits a channel
  head[9] = 2; // red, green, blue
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

// ---------- the contact sheet: drawn on a canvas in a blank page, no picture library ----------
const sheet = async (browser: Browser, meta: Meta): Promise<void> => {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => { (window as unknown as Record<string, unknown>).__name = (f: unknown) => f; });
  const page = await context.newPage();
  // The frames are served to the page from the frames folder, so the canvas may read them back.
  await page.route('http://moments.film/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return name === '' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>moments</title>' })
      : route.fulfill({ contentType: 'image/png', body: readFileSync(resolve(FRAMES, name.replace(/[^a-z0-9.-]/g, ''))) });
  });
  await page.goto('http://moments.film/');
  const rows = meta.films.map((f) => ({ label: f.set, name: NAMES[f.set], versus: `vs ${f.opponent}`, frames: f.frames }));
  try {
    for (let cellWidth = CELL || (ZOOM ? meta.clip.width : 300); ;) {
      const url = await page.evaluate(async ({ rows, times, clip, scale, cellWidth, title }) => {
        const cellHeight = Math.round(cellWidth * clip.height / clip.width);
        const LEFT = 92, TOP = 54, GAP = 4;
        const canvas = document.createElement('canvas');
        canvas.width = LEFT + times.length * (cellWidth + GAP);
        canvas.height = TOP + rows.length * (cellHeight + GAP);
        const g = canvas.getContext('2d')!;
        g.fillStyle = '#101216';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.textBaseline = 'middle';
        g.fillStyle = '#e8e6df';
        g.font = '600 17px system-ui, sans-serif';
        g.fillText(title, 10, 16);
        g.textAlign = 'center';
        times.forEach((t, c) => g.fillText(`${t} ms`, LEFT + c * (cellWidth + GAP) + cellWidth / 2, 40));
        for (const [r, row] of rows.entries()) {
          const y = TOP + r * (cellHeight + GAP);
          g.textAlign = 'left';
          g.fillStyle = '#e8e6df';
          g.font = '600 17px system-ui, sans-serif';
          g.fillText(row.name, 8, y + cellHeight / 2 - 22);
          g.font = '13px system-ui, sans-serif';
          g.fillStyle = '#a9a69c';
          g.fillText(row.label, 8, y + cellHeight / 2);
          g.fillText(row.versus, 8, y + cellHeight / 2 + 20);
          for (const [c, frame] of row.frames.entries()) {
            const image = new Image();
            image.src = `/${frame.file}`;
            await image.decode();
            const x = LEFT + c * (cellWidth + GAP);
            g.imageSmoothingQuality = 'high';
            g.drawImage(image, clip.x * scale, clip.y * scale, clip.width * scale, clip.height * scale, x, y, cellWidth, cellHeight);
            // the frame's real time, in its corner
            const still = frame.at - frame.real > 60;
            const text = frame.real < 0 && frame.at === 0 ? 'before' : still ? `still since ${frame.real} ms` : `${frame.real} ms`;
            g.font = '11px system-ui, sans-serif';
            const w = g.measureText(text).width + 8;
            g.fillStyle = 'rgba(16,18,22,.78)';
            g.fillRect(x + cellWidth - w, y, w, 15);
            g.fillStyle = '#cfd3c8';
            g.textAlign = 'right';
            g.fillText(text, x + cellWidth - 4, y + 8);
          }
        }
        return canvas.toDataURL('image/png');
      }, { rows, times: meta.times, clip: meta.clip, scale: meta.scale, cellWidth,
        title: `FUTASAKU: ${meta.moment}${ZOOM ? ', close up' : ''}${TEST ? ' at /test/ (the test-only work is on)' : ''}. The same move in each tile set; columns are milliseconds after it was played (corner: the frame's own time).` });
      const png = packPng(decodePng(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')));
      if (png.length > SHEET_MAX_BYTES && cellWidth > 150 && !CELL) {
        // too heavy: the cells shrink by what the weight says they must (a picture's bytes follow its area)
        cellWidth = Math.max(150, Math.floor(cellWidth * Math.sqrt(SHEET_MAX_BYTES / png.length) * 0.98));
        continue;
      }
      const file = resolve(OUT, sheetName(meta.moment));
      writeFileSync(file, png);
      console.log(`${file}: ${(png.length / 1e6).toFixed(1)} MB, cells ${cellWidth} px wide`);
      break;
    }
  } finally {
    await context.close();
  }
};

mkdirSync(FRAMES, { recursive: true });
const fixture = SHEET_ONLY ? null : await productFixture({ offlineApiPort: 65530 });
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const moment of moments) {
    const metaFile = resolve(FRAMES, `${moment}.json`);
    if (!SHEET_ONLY) {
      console.log(`${moment}:`);
      const films: Film[] = [];
      for (const set of sets) films.push(await film(browser, fixture!.origin, moment, set));
      if (CALIBRATE) continue;
      const first = decodePng(readFileSync(resolve(FRAMES, films[0]!.frames[0]!.file)));
      const meta: Meta = { moment, times: [...columns(moment)], clip: films[0]!.zoom ?? clipFor(moment, films[0]!.board), scale: first.width / VIEW.width, films };
      writeFileSync(metaFile, JSON.stringify(meta, null, 1));
    }
    const meta = JSON.parse(readFileSync(metaFile, 'utf8')) as Meta;
    await sheet(browser, meta);
  }
} finally {
  await browser.close();
  await fixture?.close();
}
