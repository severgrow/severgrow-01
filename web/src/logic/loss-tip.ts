// ONE COACHING TIP AFTER A LOSS (final-20 pass, item 11, owner 2026-12-16).
//
// The finish card already says WHY the match ended (`resultReason`). This adds the one thing to do
// differently next time, read from what actually happened in this match: never a random hint, never
// a list. The first rule that fits wins, most decisive first, so the tip names the moment that cost
// the match (a surrounded home, a Bomb handed over, a big cut, gold), and every loss on points still
// gets one honest line. Every sentence is true under docs/SPEC.md:
//   - a home is surrounded only when every open side is an enemy tile (src/engine/strangle.ts), so
//     one side of your own keeps it safe;
//   - tiles cut off from the home wither, so a second path keeps a branch alive;
//   - a gold (rich) tile scores two; a Bloom is 3-6 cards of one number or a run in one suit and does
//     not use the turn's Grow; a thrown card can be taken from the Throw pile.
// Pure: no DOM, no storage, no clock. The finish card (app/finish.ts) and the online FinishInfo
// (online/duel-session.ts) both call it, so offline and online can never say different things.
import type { Event, Player, Terrain, Tile } from '../../../src/engine/index.js';
import { OPP } from '../../../src/strings.js';
import type { FinishResult } from './log.js';

export type LossTipKind = 'home' | 'clock' | 'bomb-gift' | 'cut' | 'gold' | 'never-bloomed' | 'big-bloom' | 'grow';
export type LossTip = { kind: LossTipKind; text: string };

/** One line on a 320px phone card: the test holds every sentence to this. */
export const TIP_MAX_CHARS = 112;
/** A cut smaller than this is ordinary play, not the story of the match. */
const BIG_CUT = 4;
/** A rival Bloom this big is worth naming. */
const BIG_BLOOM = 4;

export const TIP = Object.freeze({
  kicker: 'Next time',
  home: 'Keep a strong tile of your own beside your home. While one side is yours, it can’t be surrounded.',
  clock: `Plan your move during ${OPP.theirs} turn, so yours goes fast when the clock starts.`,
  bombGift: `${OPP.The} used a Bomb you threw. Keep Bombs out of the Throw pile.`,
  cut: (n: number) => `You lost ${n} tiles to one cut. Grow a second path home, so one tile can’t cut off a branch.`,
  gold: (theirs: number, mine: number) => `Gold decided it, ${theirs} to ${mine}. A gold tile scores two, so grow onto gold early.`,
  neverBloomed: 'You never Bloomed. 3 to 6 cards of one number, or a run in one suit, grow that many tiles.',
  bigBloom: (n: number) => `${OPP.The} Bloomed ${n} tiles at once. Save sets and runs: a Bloom comes on top of your Grow.`,
  grow: 'Tiles on the board are the score. Grow every turn, and look for a Bloom before you throw.',
});

type Input = {
  result: FinishResult;
  viewer: Player;
  history: readonly Event[];
  /** The final board and terrain (engine keys). Without them the gold rule is skipped. */
  board?: Readonly<Record<string, Tile | null>>;
  terrain?: Readonly<Record<string, Terrain>>;
};

const goldHeld = (board: Input['board'], terrain: Input['terrain'], p: Player): number => {
  let n = 0;
  for (const [key, t] of Object.entries(board ?? {})) if (t && t.owner === p && !t.root && terrain?.[key] === 'rich') n++;
  return n;
};

export const lossTip = ({ result, viewer, history, board, terrain }: Input): LossTip | null => {
  const rival: Player = viewer === 0 ? 1 : 0;
  // Only a real loss: a win, a draw or a resignation needs no coaching.
  if (result.winner !== rival || result.reason === 'resigned') return null;
  if (result.reason === 'strangle') return { kind: 'home', text: TIP.home };
  if (result.reason === 'timeout') return { kind: 'clock', text: TIP.clock };

  // A Bomb the viewer threw, taken by the rival from the Throw pile, then played against them.
  const thrown = new Set<number>();
  const handed = new Set<number>();
  let gift = false;
  let cut = 0;
  let mineBloomed = false;
  let theirBloom = 0;
  for (const e of history) {
    if (e.t === 'Discard' && e.player === viewer) thrown.add(e.card);
    else if (e.t === 'Draw' && e.player === rival && e.from === 'discard' && e.card !== undefined && thrown.has(e.card)) handed.add(e.card);
    else if (e.t === 'FruitCard' && e.player === rival && handed.has(e.card)) gift = true;
    else if (e.t === 'MegaBomb' && e.player === rival && e.cards.some((id) => handed.has(id))) gift = true;
    else if (e.t === 'Sever' && e.player === viewer) cut = Math.max(cut, e.coords.length);
    else if (e.t === 'Bloom') {
      if (e.player === viewer) mineBloomed = true;
      else theirBloom = Math.max(theirBloom, e.hexes.length);
    }
  }
  if (gift) return { kind: 'bomb-gift', text: TIP.bombGift };
  if (cut >= BIG_CUT) return { kind: 'cut', text: TIP.cut(cut) };

  const theirGold = goldHeld(board, terrain, rival);
  const myGold = goldHeld(board, terrain, viewer);
  // Each gold tile adds one point over a plain tile, so gold decided it when the gap is no bigger
  // than the gold difference.
  const gap = result.scores[rival] - result.scores[viewer];
  if (theirGold > myGold && gap > 0 && gap <= theirGold - myGold) return { kind: 'gold', text: TIP.gold(theirGold, myGold) };

  if (!mineBloomed && theirBloom > 0) return { kind: 'never-bloomed', text: TIP.neverBloomed };
  if (theirBloom >= BIG_BLOOM) return { kind: 'big-bloom', text: TIP.bigBloom(theirBloom) };
  return { kind: 'grow', text: TIP.grow };
};
