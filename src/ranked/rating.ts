/**
 * RANKED — the rating rules (plan: docs/game/RANKED.md). Pure: the server will be the only one to run them on a
 * real result, and a page may use them to show what a rank means.
 *
 * NOT LIVE. Nothing on the site or the server imports this yet: ranked play needs new tables and new server
 * routes, and those wait for the owner's word.
 *
 * A player sees ONE number: their RANK, 1 to 9, the same numbers the cards and tiles carry. The rating
 * behind it (about 700 to 2,000) is never shown.
 */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Result = 'win' | 'loss' | 'draw';
export interface Rated {
  readonly rating: number;
  /** Rated matches finished. */
  readonly games: number;
  /** null until the first few matches are played. */
  readonly rank: Rank | null;
}

export const RANKED = {
  start: 1000,
  /** Matches before a rank shows. */
  placement: 5,
  /** How far one match can move a new player, one still settling, and everyone else. */
  steps: [{ until: 10, k: 64 }, { until: 30, k: 40 }, { until: Infinity, k: 24 }],
  /** The rating where each rank begins; rank 1 is everything under the first line. */
  lines: [850, 950, 1050, 1150, 1250, 1350, 1475, 1625],
  /** A rank is lost only this far under its line, so one bad match never takes back a new rank. */
  cushion: 40,
  floor: 600,
  /** Rated matches between the same two players in one day; more are played, not rated. */
  perPairADay: 2,
} as const;

/** Chance to win by rating lead (the usual 400-point curve), as a table so every machine agrees exactly. */
const CURVE: readonly (readonly [number, number])[] = [
  [0, 0.5], [50, 0.5715], [100, 0.6401], [150, 0.7034], [200, 0.7597], [250, 0.8083],
  [300, 0.849], [350, 0.8823], [400, 0.9091], [500, 0.9468], [600, 0.9693], [800, 0.9901],
];

export const chanceToWin = (mine: number, theirs: number): number => {
  const lead = Math.min(800, Math.abs(mine - theirs));
  const i = CURVE.findIndex(([at]) => at >= lead);
  const [hiAt, hi] = CURVE[i]!;
  const [loAt, lo] = CURVE[Math.max(0, i - 1)]!;
  const p = hiAt === loAt ? hi : lo + (hi - lo) * (lead - loAt) / (hiAt - loAt);
  return mine >= theirs ? p : 1 - p;
};

export const newcomer = (): Rated => ({ rating: RANKED.start, games: 0, rank: null });

const step = (games: number): number => RANKED.steps.find((s) => games < s.until)!.k;

/** The rank a rating stands for, with nothing held from before. */
export const rankAt = (rating: number): Rank => (1 + RANKED.lines.filter((l) => rating >= l).length) as Rank;

const rankAfter = (was: Rank | null, rating: number, games: number): Rank | null => {
  if (games < RANKED.placement) return null;
  const now = rankAt(rating);
  if (was === null || now >= was) return now;
  // Falling: the rank holds until the rating is a cushion under its line, and then drops to where it is.
  return rating >= RANKED.lines[was - 2]! - RANKED.cushion ? was : now;
};

/** One player's record after one rated match. */
export const afterMatch = (me: Rated, theirRating: number, result: Result): Rated => {
  const got = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  const rating = Math.max(RANKED.floor, Math.round(me.rating + step(me.games) * (got - chanceToWin(me.rating, theirRating))));
  const games = me.games + 1;
  return { rating, games, rank: rankAfter(me.rank, rating, games) };
};

/**
 * How far apart two searching players may be, by how long the longer one has waited. It opens quickly:
 * with few players about, a game soon beats a perfect game never.
 */
export const searchReach = (waitedMs: number): number =>
  waitedMs < 5_000 ? 100 : waitedMs < 12_000 ? 200 : waitedMs < 25_000 ? 400 : Infinity;

export interface Searcher { readonly id: string; readonly rating: number; readonly waitedMs: number }

/** The best opponent for `me` among the players searching now: the nearest rating, then the longest wait. */
export const pickOpponent = (me: Searcher, others: readonly Searcher[]): Searcher | null => {
  const fits = others.filter((o) => o.id !== me.id
    && Math.abs(o.rating - me.rating) <= searchReach(Math.max(me.waitedMs, o.waitedMs)));
  return [...fits].sort((a, b) => Math.abs(a.rating - me.rating) - Math.abs(b.rating - me.rating)
    || b.waitedMs - a.waitedMs || (a.id < b.id ? -1 : 1))[0] ?? null;
};
