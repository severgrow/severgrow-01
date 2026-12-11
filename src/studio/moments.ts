// CONTENT STUDIO — the MOMENT data model (marketing tool; never imported by the game).
//
// A moment is a real game position, rebuilt exactly from a seed plus the actions that reached it,
// and one key move that is legal there. Everything in this file is pure and deterministic: it
// reads the engine and the Clip Studio's scoring helpers and changes neither. No clocks, no
// randomness, no I/O.
//
// THE ONE RULE OF THE STUDIO lives here as data: a moment never stores a board, a hand or a
// score. Those are rebuilt by the engine every time, so a clip cannot show a position the rules
// would not produce.
import { apply, coordKey, legalActionsForState, score } from '../engine/index.js';
import type { Action, Card, State, Suit } from '../engine/index.js';
import { ANSWER_MARGIN_MIN, candidateAt, rankMoves, readablePosition, rebuildPuzzle } from '../clip/puzzle.js';
import type { ScoredMove } from '../clip/puzzle.js';

export const MOMENT_VERSION = 1 as const;

/** Why a position is worth filming. One position can carry several. */
export const MOMENT_KINDS = [
  'puzzle', // ONE-MOVE WIN: the best move beats the next different move by a clear margin
  'blast', // two Bombs with a big board swing
  'bloom', // a Bloom with a big board swing
  'bomb', // one Bomb with a big board swing (it cuts)
  'goldChain', // several gold tiles claimed in one move
  'comeback', // behind by a lot; this move wins the game
  'lastCard', // the game's final move, one card, decides it
  'nearMiss', // one card short of a huge move
  'fullFlip', // many tiles change in one move
  'howTo', // a Bloom and a Blast are both playable in one turn (the explainer)
  'story', // two turns in a row, exactly as they were played (see `Story`)
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

export type MomentDifficulty = 'easy' | 'medium' | 'hard';

/** The card a near miss was short of, and what it would have been worth. */
export type MissingCard = {
  suit: Suit | null;
  rank: number;
  /** The move that card would have allowed (its card id is `MISSING_CARD_ID`). */
  move: Action;
  /** How much the lead would have moved, in points. */
  swing: number;
  /** How many tiles that move would have changed. */
  changed: number;
};

export type MomentMetrics = {
  /** The key move's value, and the best value from a genuinely different move (`moveValue`). */
  best: number;
  second: number;
  margin: number;
  hand: number;
  tiles: number;
  /** Differently-shaped moves on offer. */
  choices: number;
  /** Wrong moves that look at least half as good as the answer. */
  plausible: number;
  /** How far the key move moves the lead (my points minus theirs), in points. */
  swing: number;
  /** Tiles that appear, vanish or change hands. */
  changed: number;
  placed: number;
  /** Opponent tiles that leave the board (taken, bombed or cut off). */
  removed: number;
  /** Gold hexes this move claims. */
  gold: number;
  scoreBefore: [number, number];
  scoreAfter: [number, number];
  /** The key move ends the game at once with a win (their home is surrounded). */
  wins: boolean;
  /** This is the game's last turn, and after it the player has won. */
  finalTurnWin: boolean;
  visual: string[];
};

/**
 * A STORY is two turns in a row, exactly as the two Hard bots played them (owner, 2026-12-02: "an
 * option for longer clips, with two moves in it"):
 *   strikeBack  the opponent's turn hurts, then the player's turn takes it all back and more;
 *   heartbreak  the player's turn grows, then the opponent's turn cuts it down and the game is lost.
 * The position (`actions`) is where the first of the two turns starts to act; `line` is every action
 * of both turns in order, so the clip replays the real game and never a move the bots did not make.
 */
export const STORY_KINDS = ['strikeBack', 'heartbreak', 'rally', 'lastWord'] as const;
export type StoryKind = (typeof STORY_KINDS)[number];
/**
 * THREE TURNS IN A ROW (owner, 2026-12-02: "make option for 3 moves clip"):
 *   rally     the player grows, the opponent hits, the player's next turn takes it back;
 *   lastWord  the opponent hits, the player answers, the opponent's next turn cuts it down and wins.
 */
export const storyTurns = (kind: StoryKind): 2 | 3 => (kind === 'rally' || kind === 'lastWord' ? 3 : 2);
export type Story = {
  kind: StoryKind;
  line: Action[];
  /** The score after the first turn. */
  scoreMid: [number, number];
  /** The score after the second turn (three-turn stories only). */
  scoreMid2?: [number, number];
};

/** One move a clip shows, as the engine measures it (src/studio/excitement.ts). */
export type Beat = {
  who: 0 | 1;
  /** How far it moves the lead (the player's points minus the opponent's): up is good for the player. */
  lead: number;
  /** Tiles that appear, vanish or change hands. */
  tiles: number;
  /** The game is over after it. */
  ends: boolean;
  /** The lead changes sides with it (or a tie is broken). */
  turnsOver: boolean;
};

export type Moment = {
  version: typeof MOMENT_VERSION;
  id: string;
  kinds: MomentKind[];
  /** The campaign level (11-70), or null for the Practice board. */
  level: number | null;
  seed: number;
  /** The exact action log from the opening to the position. */
  actions: Action[];
  /** The key move: legal in the position, and its best move. */
  key: Action;
  /** The explainer's second move (a Blast after the Bloom), legal after `key`. */
  then?: Action;
  /** The best genuinely different move, for "A or B?". */
  decoy?: Action;
  missing?: MissingCard;
  /** Set only on a `story` moment, whose position may be the opponent's to move. */
  story?: Story;
  difficulty: MomentDifficulty;
  /** 0-100: how good this looks on a phone (see `satisfactionOf`). */
  satisfaction: number;
  metrics: MomentMetrics;
  /**
   * The moves a clip of this moment shows, measured when the library was made (`measureBeats`), so
   * the page does not replay every saved game to choose among them. A test holds them to the engine.
   */
  beats?: Beat[];
};

/** The id a hypothetical card carries inside a near miss; no real deck reaches it. */
export const MISSING_CARD_ID = 9000;

export const rebuildMoment = (m: Pick<Moment, 'level' | 'seed' | 'actions'>): State => rebuildPuzzle(m);

const lead = (s: State): number => score(s, 0) - score(s, 1);

export type BoardChange = { added: string[]; removed: string[]; changed: string[] };

/** The board's own difference between two states, hex by hex. */
export const boardChange = (before: State, after: State): BoardChange => {
  const out: BoardChange = { added: [], removed: [], changed: [] };
  for (const key of Object.keys(before.board).sort()) {
    const b = before.board[key] ?? null;
    const a = after.board[key] ?? null;
    if (b && !a) out.removed.push(key);
    else if (!b && a) out.added.push(key);
    else if (b && a && (b.owner !== a.owner || b.strength !== a.strength)) out.changed.push(key);
  }
  return out;
};

/**
 * Play the rest of the turn without touching the board (end the Grow step, throw the lowest
 * card), to learn the real result when this is the game's last turn. Pure: the engine decides.
 */
export const finishTurn = (state: State): State => {
  let s = state;
  for (let i = 0; i < 6 && s.phase !== 'GAME_OVER' && s.actor === state.actor; i++) {
    const legal = legalActionsForState(s);
    const end = legal.find((a) => a.t === 'EndAct');
    const discards = legal.filter((a): a is Extract<Action, { t: 'Discard' }> => a.t === 'Discard');
    const next = end ?? discards[0];
    if (!next) break;
    s = apply(s, next);
  }
  return s;
};

/** True when the position is the last turn of the whole game and the player is the one moving. */
export const isGamesLastTurn = (s: State): boolean => s.phase === 'ACT' && s.actor === 0 && s.deckFinal?.remaining === 1;

const looks = (m: ScoredMove): number => m.value - (m.wins ? 50 : 0);

/** Wrong moves that look at least half as good as the answer does on the board. */
export const plausibleWrong = (ranked: readonly ScoredMove[]): number => {
  const best = ranked[0];
  if (!best) return 0;
  const bar = Math.max(1.2, looks(best) * 0.5);
  return ranked.slice(1).filter((m) => looks(m) >= bar).length;
};

/** Easy / medium / hard from how many plausible-looking wrong moves there are. */
export const difficultyFor = (plausible: number): MomentDifficulty => (plausible <= 1 ? 'easy' : plausible <= 4 ? 'medium' : 'hard');

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/**
 * THE SATISFACTION SCORE, 0-100. Six parts, each from the brief:
 *   30 the size of the swing            20 the number of tiles that change
 *   10 gold involved                    15 readability (small hand, uncluttered board)
 *   15 surprise (the next move is much worse)
 *   10 how short the run-up is (one move reads best; a two-move line a little less)
 */
export const satisfactionOf = (m: Pick<MomentMetrics, 'swing' | 'changed' | 'gold' | 'hand' | 'tiles' | 'margin' | 'wins'>, moves = 1): number => {
  const swing = clamp01((m.swing + (m.wins ? 6 : 0)) / 12) * 30;
  const flips = clamp01(m.changed / 9) * 20;
  const gold = clamp01(m.gold / 2) * 10;
  const hand = m.hand <= 5 ? 1 : m.hand === 6 ? 0.75 : m.hand === 7 ? 0.5 : 0.25;
  const board = clamp01(1 - Math.abs(m.tiles - 15) / 14);
  const readability = (hand * 0.5 + board * 0.5) * 15;
  const surprise = clamp01(Math.min(m.margin, 12) / 12) * 15;
  const runUp = (moves <= 1 ? 1 : 0.6) * 10;
  return Math.round((swing + flips + gold + readability + surprise + runUp) * 10) / 10;
};

/** FNV-1a, for a short stable id. */
const hashText = (text: string): string => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
};

export const momentId = (level: number | null, seed: number, actions: readonly Action[], key: Action): string =>
  `m${hashText(`${level ?? 'c'}|${seed}|${actions.length}|${JSON.stringify(key)}`)}`;

/**
 * The id of an explainer found BESIDE another moment of the same position (see `momentsAt`). Its
 * own letter and its own hash: the two may open with the very same Bloom.
 */
export const explainerId = (level: number | null, seed: number, actions: readonly Action[], key: Action): string =>
  `h${hashText(`howTo|${level ?? 'c'}|${seed}|${actions.length}|${JSON.stringify(key)}`)}`;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const cardsOf = (a: Action): number[] =>
  a.t === 'Bloom' || a.t === 'MegaBomb' ? [...a.cards] : a.t === 'Sprout' || a.t === 'PlayFruit' ? [a.card] : [];

/**
 * NEAR MISS: is there one card that would have turned this turn into a huge move? Only cards that
 * complete something already in the hand are tried (the second Bomb of a Blast, the third card of
 * a set or a run), so the check stays cheap and the story stays honest: "one card away".
 */
export const nearMissAt = (state: State, bestValue: number): MissingCard | null => {
  const hand = state.hands[0];
  const tries: { suit: Suit | null; rank: number }[] = [];
  const bombs = hand.filter((c) => c.suit === null);
  if (bombs.length === 1) tries.push({ suit: null, rank: bombs[0]!.rank });
  const numbered = hand.filter((c): c is Card & { suit: Suit } => c.suit !== null);
  const seen = new Set<string>();
  const add = (suit: Suit, rank: number): void => {
    if (rank < 1 || rank > state.config.maxRank) return;
    const id = `${suit}:${rank}`;
    if (seen.has(id)) return;
    if (numbered.filter((c) => c.suit === suit && c.rank === rank).length >= state.config.copiesPerCard) return;
    seen.add(id);
    tries.push({ suit, rank });
  };
  for (const c of numbered) {
    // a third card of a set: two of this rank are already held
    if (numbered.filter((o) => o.rank === c.rank).length === 2) for (const suit of [0, 1, 2, 3] as Suit[]) add(suit, c.rank);
    // a third card of a run: a neighbour (or a gap of one) in the same suit is already held
    for (const o of numbered) {
      if (o.suit !== c.suit || o.id === c.id) continue;
      const gap = o.rank - c.rank;
      if (gap === 1) {
        add(c.suit, c.rank - 1);
        add(c.suit, o.rank + 1);
      } else if (gap === 2) add(c.suit, c.rank + 1);
    }
  }
  let found: MissingCard | null = null;
  let foundGain = 0;
  for (const t of tries) {
    const what: State = { ...state, hands: [[...hand, { id: MISSING_CARD_ID, suit: t.suit, rank: t.rank }], state.hands[1]] };
    const top = rankMoves(what).find((m) => cardsOf(m.action).includes(MISSING_CARD_ID));
    if (!top) continue;
    const gain = top.value - (top.wins ? 50 : 0) - bestValue;
    if (gain <= foundGain) continue;
    const after = apply(what, top.action);
    const change = boardChange(what, after);
    foundGain = gain;
    found = {
      suit: t.suit,
      rank: t.rank,
      move: top.action,
      swing: lead(after) - lead(what),
      changed: change.added.length + change.removed.length + change.changed.length,
    };
  }
  return found;
};

/** The thresholds that make a move worth filming. Scores in this game are small: 12 is a big win. */
export const MOMENT_BAR = Object.freeze({
  blastRemoved: 3,
  bombSwing: 3,
  bloomPlaced: 4,
  bloomSwing: 5,
  goldChain: 2,
  fullFlip: 6,
  comebackDeficit: 3,
  nearMissSwing: 6,
  nearMissGain: 5,
  /** A near miss is only a story when the real turn was small. */
  nearMissRealMax: 4.5,
  /** Strike back: the opponent's turn costs this much of the lead, and the reply wins back at least this. */
  storyHurt: 3,
  storyBack: 4,
  /** Heartbreak: the player places this many, then loses this many, and the game. */
  storyGrow: 3,
  storyCut: 2,
  /** Board-changing moves in one turn of a story (more is too much to follow). */
  storyMovesMax: 2,
  /** Three turns: the player's opening turn places at least this many. */
  rallyOpen: 2,
});

export type MomentDraft = Omit<Moment, 'id' | 'level' | 'seed' | 'actions'>;

/**
 * Everything worth filming in one position (the player's Grow step), or null. `firstOfTurn` limits
 * the expensive near-miss check to the first look of a turn. Where the position holds nothing but
 * the explainer (a Bloom and a Blast in one turn), that is what comes back.
 */
export const momentAt = (state: State, firstOfTurn = true): MomentDraft | null => momentsAt(state, firstOfTurn)[0] ?? null;

/**
 * EVERY MOMENT OF ONE POSITION: what `momentAt` gives, and after it THE EXPLAINER whenever a Bloom
 * and a Blast are both playable in this one turn and the position is also worth filming for
 * something else (owner, 2026-12-11: "there need to be more of them"; the explainer used to be kept
 * only where nothing else qualified, 18 times in 1,500 games). The second moment takes its id from
 * `explainerId`.
 */
export const momentsAt = (state: State, firstOfTurn = true): MomentDraft[] => {
  if (state.phase !== 'ACT' || state.actor !== 0) return [];
  if (!readablePosition(state)) return [];
  const ranked = rankMoves(state);
  const best = ranked[0];
  if (!best || best.value <= 0) return [];
  const second = ranked[1] ?? null;
  const after = apply(state, best.action);
  const change = boardChange(state, after);
  const changed = change.added.length + change.removed.length + change.changed.length;
  const removed = [...change.removed, ...change.changed].filter((k) => state.board[k]?.owner === 1).length;
  const gold = [...change.added, ...change.changed].filter((k) => state.terrain[k] === 'rich' && after.board[k]?.owner === 0 && state.board[k]?.owner !== 0).length;
  const scoreBefore: [number, number] = [score(state, 0), score(state, 1)];
  const scoreAfter: [number, number] = [score(after, 0), score(after, 1)];
  const swing = scoreAfter[0] - scoreAfter[1] - (scoreBefore[0] - scoreBefore[1]);
  const wins = after.result?.winner === 0;
  const lastTurn = isGamesLastTurn(state);
  const finalTurnWin = !wins && lastTurn && finishTurn(after).result?.winner === 0;
  const margin = best.value - (second?.value ?? 0);
  const plausible = plausibleWrong(ranked);
  const hand = state.hands[0].length;
  const tiles = Object.values(state.board).filter(Boolean).length;

  const kinds: MomentKind[] = [];
  if (candidateAt(state, ANSWER_MARGIN_MIN)) kinds.push('puzzle');
  const t = best.action.t;
  if (t === 'MegaBomb' && removed >= MOMENT_BAR.blastRemoved) kinds.push('blast');
  if (t === 'PlayFruit' && swing >= MOMENT_BAR.bombSwing) kinds.push('bomb');
  if (t === 'Bloom' && (best.placed >= MOMENT_BAR.bloomPlaced || swing >= MOMENT_BAR.bloomSwing)) kinds.push('bloom');
  if (gold >= MOMENT_BAR.goldChain) kinds.push('goldChain');
  if (changed >= MOMENT_BAR.fullFlip) kinds.push('fullFlip');
  const deficit = scoreBefore[1] - scoreBefore[0];
  if (deficit >= MOMENT_BAR.comebackDeficit && (wins || finalTurnWin)) kinds.push('comeback');
  if (finalTurnWin && deficit >= 0 && (t === 'Sprout' || t === 'PlayFruit')) kinds.push('lastCard');

  // The explainer: a Bloom now, and a Blast straight after it, both legal in this one turn.
  let then: Action | undefined;
  let howToKey: Action | undefined;
  if (state.hands[0].filter((c) => c.suit === null).length >= 2) {
    const bloom = ranked.find((m) => m.action.t === 'Bloom' && m.placed >= 3);
    if (bloom) {
      const mid = apply(state, bloom.action);
      const blast = mid.phase === 'ACT' ? rankMoves(mid).find((m) => m.action.t === 'MegaBomb' && m.taken >= 2) : undefined;
      if (blast) {
        howToKey = bloom.action;
        then = blast.action;
      }
    }
  }

  let missing: MissingCard | undefined;
  if (firstOfTurn && !wins && looks(best) <= MOMENT_BAR.nearMissRealMax) {
    const miss = nearMissAt(state, looks(best));
    if (miss && miss.swing >= MOMENT_BAR.nearMissSwing && miss.swing - swing >= MOMENT_BAR.nearMissGain) {
      missing = miss;
      kinds.push('nearMiss');
    }
  }

  // The explainer is a draft of its own, because its key move is the Bloom, not necessarily the
  // position's best move.
  let explainer: MomentDraft | null = null;
  if (howToKey && then) {
    const mid = apply(state, howToKey);
    const end = apply(mid, then);
    const total = boardChange(state, end);
    const metrics: MomentMetrics = {
      best: best.value, second: second?.value ?? 0, margin, hand, tiles, choices: ranked.length, plausible,
      swing: lead(end) - lead(state),
      changed: total.added.length + total.removed.length + total.changed.length,
      placed: total.added.length,
      removed: [...total.removed, ...total.changed].filter((k) => state.board[k]?.owner === 1).length,
      gold: 0,
      scoreBefore, scoreAfter: [score(end, 0), score(end, 1)],
      wins: end.result?.winner === 0, finalTurnWin: false, visual: ['bloom', 'blast'],
    };
    explainer = { version: MOMENT_VERSION, kinds: ['howTo'], key: howToKey, then, difficulty: 'easy', satisfaction: satisfactionOf(metrics, 2), metrics };
  }
  if (kinds.length === 0) return explainer ? [explainer] : [];

  const metrics: MomentMetrics = {
    best: best.value, second: second?.value ?? 0, margin, hand, tiles, choices: ranked.length, plausible,
    swing, changed, placed: best.placed, removed, gold, scoreBefore, scoreAfter, wins, finalTurnWin, visual: best.visual,
  };
  const draft: MomentDraft = {
    version: MOMENT_VERSION,
    kinds,
    key: best.action,
    difficulty: difficultyFor(plausible),
    satisfaction: satisfactionOf(metrics),
    metrics,
  };
  if (second) draft.decoy = second.action;
  if (missing) draft.missing = missing;
  return explainer ? [draft, explainer] : [draft];
};

/** What one turn of a story did to the board, for the mover (`who`). */
type TurnTally = { moves: number; placed: number; taken: number; lead: number };

const tally = (before: State, after: State, who: 0 | 1, moves: number): TurnTally => {
  const change = boardChange(before, after);
  const other = who === 0 ? 1 : 0;
  return {
    moves,
    placed: [...change.added, ...change.changed].filter((k) => after.board[k]?.owner === who && before.board[k]?.owner !== who).length,
    taken: [...change.removed, ...change.changed].filter((k) => before.board[k]?.owner === other && after.board[k]?.owner !== other).length,
    lead: lead(after) - lead(before),
  };
};

export const storyId = (kind: StoryKind, level: number | null, seed: number, actions: readonly Action[]): string =>
  `s${hashText(`${kind}|${level ?? 'c'}|${seed}|${actions.length}`)}`;

type StoryRead = { kind: StoryKind; start: State; mid: State; mid2?: State; end: State; first: TurnTally; second: TurnTally; third?: TurnTally; key: Action };

/** Replay a line of two or three turns and measure it. Throws when an action is not legal (the engine decides). */
const readStory = (start: State, line: readonly Action[], turns: 2 | 3 = 2): StoryRead | null => {
  if (start.phase !== 'ACT') return null;
  const opener = start.actor;
  const other = opener === 0 ? 1 : 0;
  let s = start;
  let who = start.actor;
  let key: Action | null = null;
  const marks: State[] = [start];
  const moves = [0, 0, 0];
  for (const a of line) {
    if (s.phase === 'GAME_OVER') return null;
    if (!legalActionsForState(s).some((l) => same(l, a))) throw new Error('a move in the line is not legal');
    if (s.actor !== who) {
      who = s.actor;
      marks.push(s);
      if (marks.length > turns) return null; // one turn too many
    }
    const next = apply(s, a);
    const change = boardChange(s, next);
    if (change.added.length + change.removed.length + change.changed.length > 0) {
      moves[marks.length - 1]!++;
      if (s.actor === 0 && !key) key = a;
    }
    s = next;
  }
  if (marks.length !== turns || !key) return null;
  const first = tally(start, marks[1]!, opener, moves[0]!);
  if (turns === 2) return { kind: opener === 1 ? 'strikeBack' : 'heartbreak', start, mid: marks[1]!, end: s, key, first, second: tally(marks[1]!, s, other, moves[1]!) };
  return {
    kind: opener === 0 ? 'rally' : 'lastWord',
    start, mid: marks[1]!, mid2: marks[2]!, end: s, key, first,
    second: tally(marks[1]!, marks[2]!, other, moves[1]!),
    third: tally(marks[2]!, s, opener, moves[2]!),
  };
};

const storyFits = (r: StoryRead): boolean => {
  const bar = MOMENT_BAR;
  for (const turn of [r.first, r.second, ...(r.third ? [r.third] : [])]) if (turn.moves < 1 || turn.moves > bar.storyMovesMax) return false;
  if (r.mid.phase === 'GAME_OVER' || r.mid2?.phase === 'GAME_OVER') return false;
  const tiles = Object.values(r.start.board).filter(Boolean).length;
  // a hand that can be read at a glance (a rally opens on the player's own full hand, one card more)
  if (r.start.hands[0].length > (r.kind === 'rally' ? 8 : 7) || tiles < 8 || tiles > 30) return false;
  if (r.kind === 'strikeBack') {
    // the opponent's turn costs the lead; the reply wins back at least as much and leaves the player ahead
    const hurt = -r.first.lead;
    // ... and it is a comeback: between the two turns the opponent is ahead, after them the player is
    return hurt >= bar.storyHurt && r.first.taken >= 1 && r.second.lead >= bar.storyBack && lead(r.mid) < 0 && lead(r.end) > 0 && r.end.result?.winner !== 1;
  }
  if (r.kind === 'heartbreak') {
    // the player grows and is not behind for it; the opponent's turn cuts it down and ends the game
    return r.first.placed >= bar.storyGrow && r.first.lead >= 2 && r.second.taken >= bar.storyCut && r.end.phase === 'GAME_OVER' && r.end.result?.winner === 1;
  }
  const third = r.third!;
  if (r.kind === 'rally') {
    // the player grows; the opponent's turn costs the lead; the player's next turn wins it back and ends ahead
    // ... and the lead really changes hands each time: ahead, then behind, then ahead
    return r.first.placed >= bar.rallyOpen && r.first.lead >= 2 && -r.second.lead >= bar.storyHurt && r.second.taken >= 1
      && third.lead >= bar.storyBack && lead(r.mid) > 0 && lead(r.mid2!) < 0 && lead(r.end) > 0 && r.end.result?.winner !== 1;
  }
  // lastWord: they hit, the player answers and is ahead, and their next turn cuts it down and ends the game
  return -r.first.lead >= bar.storyHurt && r.first.taken >= 1 && r.second.lead >= bar.storyBack && lead(r.mid2!) > 0
    && third.taken >= bar.storyCut && r.end.phase === 'GAME_OVER' && r.end.result?.winner === 1;
};

/** A three-turn story's facts. The two-turn drafts below are left exactly as they were. */
const longDraft = (r: StoryRead, line: readonly Action[]): MomentDraft => {
  const third = r.third!;
  const mid2 = r.mid2!;
  const total = boardChange(r.start, r.end);
  const hand = r.start.hands[0].length;
  const tiles = Object.values(r.start.board).filter(Boolean).length;
  const swings = Math.abs(r.first.lead) + Math.abs(r.second.lead) + Math.abs(third.lead);
  const drama = clamp01(swings / 22) * 45;
  const flips = clamp01([r.first, r.second, third].reduce((n, t) => n + t.placed + t.taken, 0) / 16) * 20;
  const reads = ((hand <= 5 ? 1 : hand === 6 ? 0.75 : 0.5) * 0.5 + clamp01(1 - Math.abs(tiles - 15) / 14) * 0.5) * 20;
  // one more turn of the tide: a rally that began from behind, a last word that came after being behind
  const twist = (r.kind === 'rally' ? lead(r.start) <= 0 : lead(r.mid) < 0) ? 15 : 0;
  const metrics: MomentMetrics = {
    best: 0, second: 0, margin: 0, hand, tiles, choices: 0, plausible: 0,
    swing: lead(r.end) - lead(r.start),
    changed: total.added.length + total.removed.length + total.changed.length,
    placed: r.kind === 'rally' ? third.placed : r.second.placed,
    removed: r.kind === 'rally' ? third.taken : 0,
    gold: 0,
    scoreBefore: [score(r.start, 0), score(r.start, 1)],
    scoreAfter: [score(r.end, 0), score(r.end, 1)],
    wins: r.end.result?.winner === 0, finalTurnWin: false, visual: [r.kind],
  };
  return {
    version: MOMENT_VERSION, kinds: ['story'], key: r.key, difficulty: 'easy',
    satisfaction: Math.round((drama + flips + reads + twist) * 10) / 10, metrics,
    story: {
      kind: r.kind, line: line.map((a) => JSON.parse(JSON.stringify(a)) as Action),
      scoreMid: [score(r.mid, 0), score(r.mid, 1)], scoreMid2: [score(mid2, 0), score(mid2, 1)],
    },
  };
};

const storyDraft = (r: StoryRead, line: readonly Action[]): MomentDraft => {
  if (r.third) return longDraft(r, line);
  const total = boardChange(r.start, r.end);
  const hand = r.start.hands[0].length;
  const tiles = Object.values(r.start.board).filter(Boolean).length;
  const turn = -Math.min(r.first.lead, r.second.lead);
  const rise = Math.max(r.first.lead, r.second.lead);
  // how it looks: the size of the two swings, how much of the board moves, a hand and a board that read
  const drama = clamp01((turn + rise) / 16) * 45;
  const flips = clamp01((r.first.placed + r.first.taken + r.second.placed + r.second.taken) / 12) * 20;
  const reads = ((hand <= 5 ? 1 : hand === 6 ? 0.75 : 0.5) * 0.5 + clamp01(1 - Math.abs(tiles - 15) / 14) * 0.5) * 20;
  // the lead changes hands twice: ahead, then behind, then ahead (or, for a heartbreak, ahead before the fall)
  const twist = (r.kind === 'strikeBack' ? lead(r.start) > 0 : lead(r.mid) > 0) ? 15 : 0;
  const metrics: MomentMetrics = {
    best: 0, second: 0, margin: 0, hand, tiles, choices: 0, plausible: 0,
    swing: lead(r.end) - lead(r.start),
    changed: total.added.length + total.removed.length + total.changed.length,
    placed: r.kind === 'strikeBack' ? r.second.placed : r.first.placed,
    removed: r.kind === 'strikeBack' ? r.second.taken : 0,
    gold: 0,
    scoreBefore: [score(r.start, 0), score(r.start, 1)],
    scoreAfter: [score(r.end, 0), score(r.end, 1)],
    wins: r.end.result?.winner === 0, finalTurnWin: false, visual: [r.kind],
  };
  return {
    version: MOMENT_VERSION, kinds: ['story'], key: r.key, difficulty: 'easy',
    satisfaction: Math.round((drama + flips + reads + twist) * 10) / 10, metrics,
    story: { kind: r.kind, line: line.map((a) => JSON.parse(JSON.stringify(a)) as Action), scoreMid: [score(r.mid, 0), score(r.mid, 1)] },
  };
};

/**
 * Two (or three) turns in a row, from where the first starts to act: a story worth filming, or null.
 * `line` is every action of those turns, exactly as played.
 */
export const storyAt = (start: State, line: readonly Action[], turns: 2 | 3 = 2): MomentDraft | null => {
  let read: StoryRead | null;
  try {
    read = readStory(start, line, turns);
  } catch {
    return null;
  }
  return read && storyFits(read) ? storyDraft(read, line) : null;
};

/** The states a story passes through, one per action of its line (the first is the position). */
export const storyStates = (m: Pick<Moment, 'level' | 'seed' | 'actions' | 'story'>): State[] => {
  const states = [rebuildMoment(m)];
  for (const a of m.story?.line ?? []) states.push(apply(states.at(-1)!, a));
  return states;
};

export type MomentCheck = { ok: boolean; reason: string };

/**
 * The tests' own re-check, and the page's before it films anything: rebuild the position, look at
 * it again with the same public functions, and confirm every stored fact. A moment that fails is
 * never shown.
 */
export const verifyMoment = (m: Moment): MomentCheck => {
  const fail = (reason: string): MomentCheck => ({ ok: false, reason });
  if (m.version !== MOMENT_VERSION) return fail('unknown version');
  let state: State;
  try {
    state = rebuildMoment(m);
  } catch (e) {
    return fail(`does not rebuild: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (m.story) {
    // a story is re-read from its line: every action legal, both turns as recorded, the same verdict
    if (m.kinds.length !== 1 || m.kinds[0] !== 'story') return fail('a story is only a story');
    if (m.id !== storyId(m.story.kind, m.level, m.seed, m.actions)) return fail('id does not match its position');
    let read: StoryRead | null;
    try {
      read = readStory(state, m.story.line, storyTurns(m.story.kind));
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
    if (!read || read.kind !== m.story.kind) return fail('the line is not the turns of that kind');
    if (!storyFits(read)) return fail('the turns no longer make that story');
    const again = storyDraft(read, m.story.line);
    if (!same(again.metrics, m.metrics) || !same(again.story, m.story) || !same(again.key, m.key) || again.satisfaction !== m.satisfaction) return fail('the story\'s facts have changed');
    return { ok: true, reason: 'ok' };
  }
  if (m.kinds.includes('story')) return fail('a story without its line');
  if (state.phase !== 'ACT' || state.actor !== 0) return fail('not the player\'s Grow step');
  // (an explainer found beside another moment carries its own id)
  if (m.id !== momentId(m.level, m.seed, m.actions, m.key) && !(m.kinds.length === 1 && m.kinds[0] === 'howTo' && m.id === explainerId(m.level, m.seed, m.actions, m.key))) return fail('id does not match its position');
  const legal = legalActionsForState(state);
  if (!legal.some((a) => same(a, m.key))) return fail('the key move is not legal here');
  const mid = apply(state, m.key);
  if (m.then && !(mid.phase === 'ACT' && legalActionsForState(mid).some((a) => same(a, m.then)))) return fail('the second move is not legal after the first');
  if (m.decoy && !legal.some((a) => same(a, m.decoy))) return fail('the other move is not legal here');
  const ranked = rankMoves(state);
  const best = ranked[0];
  if (!best) return fail('no move to rank');
  const end = m.then ? apply(mid, m.then) : mid;
  if (!same([score(state, 0), score(state, 1)], m.metrics.scoreBefore)) return fail('the score before has changed');
  if (!same([score(end, 0), score(end, 1)], m.metrics.scoreAfter)) return fail('the score after has changed');
  if (!m.kinds.includes('howTo')) {
    const answer = ranked.find((r) => same(r.action, m.key)) ?? ranked.find((r) => r.value === best.value);
    if (!answer || Math.abs(answer.value - best.value) > 1e-9) return fail('the key move is not the best move');
    if (Math.abs(best.value - m.metrics.best) > 1e-9) return fail('the best value has changed');
    const margin = best.value - (ranked[1]?.value ?? 0);
    if (Math.abs(margin - m.metrics.margin) > 1e-9) return fail('the gap to the next move has changed');
    if (m.kinds.includes('puzzle') && margin < ANSWER_MARGIN_MIN - 1e-9) return fail('a puzzle without a clear answer');
    if (m.metrics.wins !== (mid.result?.winner === 0)) return fail('the win has changed');
    if (m.metrics.finalTurnWin !== (!m.metrics.wins && isGamesLastTurn(state) && finishTurn(mid).result?.winner === 0)) return fail('the final-turn result has changed');
    if (m.difficulty !== difficultyFor(plausibleWrong(ranked))) return fail('the difficulty has changed');
  }
  if (m.missing) {
    const hand = state.hands[0];
    const what: State = { ...state, hands: [[...hand, { id: MISSING_CARD_ID, suit: m.missing.suit, rank: m.missing.rank }], state.hands[1]] };
    if (!legalActionsForState(what).some((a) => same(a, m.missing!.move))) return fail('the missing card would not allow that move');
    if (legal.some((a) => same(a, m.missing!.move))) return fail('the near miss is playable without the card');
  }
  return { ok: true, reason: 'ok' };
};

/** The hexes a move names, for the camera and the labels. */
export const moveHexes = (a: Action): string[] =>
  a.t === 'Bloom' ? a.hexes.map(coordKey) : a.t === 'Sprout' ? [coordKey(a.coord)] : a.t === 'PlayFruit' || a.t === 'MegaBomb' ? [coordKey(a.target)] : [];

export const moveCards = cardsOf;
