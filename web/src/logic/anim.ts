// Turns the engine's events for one action into animation steps. The page shows the
// board through an AnimQueue: each step changes the shown board a little, and the
// final "sync" step always sets it to the engine's real board, so skipping, cutting
// short or turning off animations can never leave a wrong board on screen.
import { coordKey, eventsOf, hexDistance, homeCoord, parseKey, scores } from '../../../src/engine/index.js';
import type { Action, Card, Event, GameResult, Player, State, Tile } from '../../../src/engine/index.js';
import { cardName } from '../../../src/playtest/names.js';
import { aOrAn, FRUIT, HOME, OPP } from '../../../src/strings.js';
import type { Kind } from '../../../src/facedown/index.js';
import { growthOrder } from './growth-order.js';

export type Board = Record<string, Tile | null>;
/** `replacedStrength`: the enemy tile's strength when this one overgrew it (juice pass 2: a narrow win reads sharper). */
export type GrowTile = { key: string; strength: number; replaced: boolean; replacedStrength?: number; down?: Kind };

export type Step =
  | { k: 'draw'; player: Player; from: 'deck' | 'discard'; card?: Card }
  | { k: 'grow'; style: 'bloom' | 'sprout'; player: Player; tiles: GrowTile[] }
  | { k: 'sever'; player: Player; by: Player; keys: string[]; origin: string }
  | { k: 'remove'; reason: 'fruit' | 'rot'; keys: string[] }
  | { k: 'strengthen'; player: Player; key: string; from: number; to: number; down?: Kind }
  /** v0.6: a Fruit card removes one tile (`strength` before), then the cut follows as its own steps */
  | { k: 'fruit'; player: Player; card: Card; target: string; strength: number }
  | { k: 'megaBomb'; player: Player; target: string; destroyed: string[] }
  | { k: 'discard'; player: Player; card: Card }
  /** Face Down (web/src/face-down/): a card meets a tile lying face down. The tile turns up; a lost card goes to the Throw pile. */
  | { k: 'fight'; player: Player; key: string; card: Card; stood: number; won: boolean; /** my cards that never landed because this fight was lost */ kept?: readonly number[] }
  /** Face Down: the match is decided and every tile turns up. */
  | { k: 'faceup'; tiles: { key: string; strength: number }[] }
  | { k: 'strangle'; loser: Player }
  | { k: 'turn'; player: Player; final: boolean }
  | { k: 'end'; result: GameResult }
  | { k: 'sync'; board: Board; scores: [number, number] };

const copyBoard = (b: Board): Board => Object.fromEntries(Object.entries(b).map(([k, t]) => [k, t ? { ...t } : null]));

/** `events`: what the action did, when the rules of the match say it (Face Down); else the engine's own words. */
export const buildSteps = (before: State, action: Action, after: State, viewer: Player, events: readonly Event[] = eventsOf(before, action, after)): Step[] => {
  const steps: Step[] = [];
  const mover = before.turnPlayer;
  const opp = (p: Player): Player => (p === 0 ? 1 : 0);
  const hits: string[] = []; // where this action struck: origins for cut ripples
  const cardIn = (cards: readonly Card[], id: number) => cards.find((c) => c.id === id);

  for (const e of events) {
    switch (e.t) {
      case 'Draw': {
        let card: Card | undefined;
        if (e.from === 'discard') card = before.discard.at(-1);
        else if (e.player === viewer && e.card !== undefined) card = cardIn(after.hands[viewer], e.card) ?? cardIn(before.deck, e.card);
        steps.push(card ? { k: 'draw', player: e.player, from: e.from, card: { ...card } } : { k: 'draw', player: e.player, from: e.from });
        break;
      }
      case 'Bloom':
      case 'Sprout': {
        const ids = e.t === 'Sprout' ? [e.card] : e.cards;
        const coords = e.t === 'Sprout' ? [e.coord] : e.hexes;
        const ranks = ids.map((id) => cardIn(before.hands[e.player], id)?.rank ?? 1);
        const tiles = coords.map((c, i) => {
          const key = coordKey(c);
          const now = after.board[key];
          const strength = now && now.owner === e.player ? now.strength : ranks[i]!;
          const old = before.board[key];
          const replaced = old?.owner === opp(e.player);
          return replaced ? { key, strength, replaced, replacedStrength: old!.strength } : { key, strength, replaced };
        });
        // A Bloom is revealed as one wave outward from the hex it grows from (growth-order.ts),
        // never in card order. Every reader of this step — the board, the replay — follows it.
        const network = new Set(Object.entries(before.board).filter(([, t]) => t?.owner === e.player).map(([k]) => k));
        const shown = e.t === 'Bloom' ? growthOrder(tiles, network, coordKey(homeCoord(e.player, before.config))) : tiles;
        hits.push(...shown.filter((t) => t.replaced).map((t) => t.key), ...shown.map((t) => t.key));
        steps.push({ k: 'grow', style: e.t === 'Bloom' ? 'bloom' : 'sprout', player: e.player, tiles: shown });
        break;
      }
      case 'Strengthen':
        steps.push({ k: 'strengthen', player: e.player, key: coordKey(e.coord), from: e.oldStrength, to: e.newStrength });
        break;
      case 'FruitCard': {
        hits.push(coordKey(e.target));
        steps.push({ k: 'fruit', player: e.player, card: { id: e.card, suit: null, rank: 0 }, target: coordKey(e.target), strength: e.strength });
        break;
      }
      case 'MegaBomb': {
        const target = coordKey(e.target);
        const destroyed = e.destroyed.map(coordKey);
        hits.push(target,...destroyed);
        steps.push({k:'megaBomb',player:e.player,target,destroyed});
        break;
      }
      case 'Rot':
        hits.push(...e.coords.map(coordKey));
        steps.push({ k: 'remove', reason: 'rot', keys: e.coords.map(coordKey) });
        break;
      case 'Sever': {
        const keys = e.coords.map(coordKey);
        const dist = (from: string) => Math.min(...keys.map((k) => hexDistance(parseKey(k), parseKey(from))));
        const origin = hits.length ? hits.reduce((best, h) => (dist(h) < dist(best) ? h : best)) : keys[0]!;
        const d = (k: string) => hexDistance(parseKey(k), parseKey(origin));
        keys.sort((a, b) => d(a) - d(b) || a.localeCompare(b));
        steps.push({ k: 'sever', player: e.player, by: mover, keys, origin });
        break;
      }
      case 'Discard': {
        const card = cardIn(before.hands[e.player], e.card);
        if (card) steps.push({ k: 'discard', player: e.player, card: { ...card } });
        break;
      }
      case 'Strangle':
        steps.push({ k: 'strangle', loser: e.player });
        break;
      case 'GameEnd':
        steps.push({ k: 'end', result: e.result });
        break;
      default:
        break; // Overgrow is shown inside its grow step; parked-rule bookkeeping has no picture
    }
  }
  if (after.phase !== 'GAME_OVER' && after.turnPlayer !== before.turnPlayer) {
    steps.push({ k: 'turn', player: after.turnPlayer, final: !!after.finalTurn });
  }
  steps.push({ k: 'sync', board: copyBoard(after.board), scores: scores(after) });
  return steps;
};

const landed = (owner: Player, t: GrowTile): Tile => ({ owner, strength: t.strength, ...(t.down ? { down: t.down } : {}) }) as Tile;

/** The shown board after one step (never changes the board passed in). */
export const applyStep = (board: Board, s: Step): Board => {
  switch (s.k) {
    case 'grow': {
      const next = { ...board };
      for (const t of s.tiles) next[t.key] = landed(s.player, t);
      return next;
    }
    case 'sever':
    case 'remove': {
      const next = { ...board };
      for (const k of s.keys) next[k] = null;
      return next;
    }
    case 'strengthen': {
      const t = board[s.key];
      return t ? { ...board, [s.key]: { owner: t.owner, strength: s.to, ...(t.root ? { root: true } : {}), ...(s.down ? { down: s.down } : {}) } } : board;
    }
    case 'fruit': {
      const next = { ...board };
      next[s.target] = null;
      return next;
    }
    case 'megaBomb': {
      const next = {...board};
      for (const key of s.destroyed) next[key] = null;
      return next;
    }
    case 'fight': {
      const t = board[s.key];
      return t ? { ...board, [s.key]: { owner: t.owner, strength: s.stood } } : board;
    }
    case 'faceup': {
      const next = Object.fromEntries(Object.entries(board).map(([k, t]) => [k, t ? { owner: t.owner, strength: t.strength, ...(t.root ? { root: true } : {}) } : null])) as Board;
      for (const { key, strength } of s.tiles) if (next[key]) next[key] = { ...next[key]!, strength };
      return next;
    }
    case 'sync':
      return copyBoard(s.board);
    default:
      return board;
  }
};

/** Steps waiting to be shown, and the board as currently shown. Has no clock: the page drives it. */
export class AnimQueue {
  private queue: Step[] = [];
  constructor(public board: Board) {}
  get pending(): number {
    return this.queue.length;
  }
  push(steps: readonly Step[]): void {
    this.queue.push(...steps);
  }
  /** Every step still waiting, in play order, without consuming any (read by logic/play-through.ts). */
  steps(): readonly Step[] {
    return this.queue;
  }
  /** The next step, without showing it yet. */
  peek(): Step | undefined {
    return this.queue[0];
  }
  /**
   * The kinds still waiting, in play order, without consuming any of them. Read by the finish
   * screen's gate (`logic/result-hold.ts`) to tell "only the outcome's own cue is left" from
   * "the deciding move has not landed yet".
   */
  kinds(): Step['k'][] {
    return this.queue.map((s) => s.k);
  }
  /** Shows the next step; returns it (undefined when nothing is waiting). */
  next(): Step | undefined {
    const s = this.queue.shift();
    if (s) this.board = applyStep(this.board, s);
    return s;
  }
  /**
   * Take the next step without applying it (caller reveals progressively, e.g. one
   * grow tile at a time). Returns undefined when the queue is empty.
   */
  take(): Step | undefined {
    return this.queue.shift();
  }
  /** Reveal one grow tile onto the shown board (for sequential bloom / multi-tile grow). */
  placeGrowTile(player: Player, tile: GrowTile): void {
    this.board = { ...this.board, [tile.key]: landed(player, tile) };
  }
  /** Shows everything at once (animations off or skipped). */
  skipAll(): Step[] {
    const rest = this.queue.splice(0);
    this.board = rest.reduce(applyStep, this.board);
    return rest;
  }
  reset(board: Board): void {
    this.queue = [];
    this.board = board;
  }
}

const tiles = (n: number) => `${n} tile${n === 1 ? '' : 's'}`;

/** A short caption shown near the action, or null. */
export const captionFor = (s: Step, viewer: Player): string | null => {
  switch (s.k) {
    case 'sever':
      return s.player !== viewer ? `You cut off ${s.keys.length} ${OPP.noun} tile${s.keys.length === 1 ? '' : 's'}!` : `${OPP.The} cut off ${s.keys.length} of your tiles`;
    case 'grow': {
      const taken = s.tiles.filter((t) => t.replaced).length;
      if (s.player === viewer) return taken > 0 ? `You overgrew ${taken} ${OPP.noun} spot${taken === 1 ? '' : 's'}` : null;
      return taken > 0 ? `${OPP.The} overgrew ${taken} of your spot${taken === 1 ? '' : 's'}` : `${OPP.The} grew ${tiles(s.tiles.length)}`;
    }
    case 'strangle':
      return s.loser === viewer ? HOME.mineSurrounded : HOME.theirsSurrounded;
    case 'fight':
      return s.won ? null : s.player === viewer ? `Their ${s.stood} held` : `Your ${s.stood} held`;
    case 'strengthen':
      if (!s.to) return `${OPP.The} strengthened a tile`;
      return s.player === viewer ? `Strengthened ${s.from} → ${s.to}` : `${OPP.The} strengthened ${aOrAn(s.from)} to ${aOrAn(s.to)}`;
    case 'fruit':
      if (!s.strength) return `${FRUIT.banner} Their tile is gone`;
      return s.player === viewer ? `${FRUIT.banner} Their ${s.strength} is gone` : FRUIT.oppDid(s.strength);
    case 'megaBomb':
      return `Blast cleared ${s.destroyed.length} tiles`;
    case 'discard':
      return s.player === viewer ? null : `${OPP.The} threw away ${cardName(s.card)}`;
    case 'draw':
      if (s.player === viewer || s.from === 'deck') return null;
      return s.card?.suit === null ? FRUIT.oppTook : `${OPP.The} took ${cardName(s.card!)}`;
    default:
      return null;
  }
};
