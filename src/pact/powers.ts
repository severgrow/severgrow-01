// PACT's powers (docs/PACT.md section 3): what each one does to a match. A power is a change to the
// position made between two ordinary moves; the engine is never touched and still decides every move,
// every cut, every score and every ending. Pure and deterministic.
import {
  allNeighbors, coordKey, emptyResolution, homeCoord, parseKey, sever, severAndStrangle, touchesNetwork,
} from '../engine/index.js';
import type { Coord, Player, State, Tile } from '../engine/index.js';

export const POWER_IDS = ['double', 'bridge', 'wall', 'steal', 'hold', 'fresh'] as const;
export type PowerId = (typeof POWER_IDS)[number];
export const isPowerId = (x: unknown): x is PowerId => (POWER_IDS as readonly unknown[]).includes(x);

/** The powers' numbers in one place. A change here is a rules change and bumps PACT_RULES_VERSION. */
export const POWER_NUMBERS = {
  /** BRIDGE: how strong the tile that grows on the rock is. */
  bridgeStrength: 9,
  /** STEAL: the strongest tile it can turn. */
  stealMax: 5,
};

/** How a power is spent: at once, on a tile you choose, or by itself when its moment comes. */
export type PowerUse = 'now' | 'tile' | 'self';
export const POWER_USE: Record<PowerId, PowerUse> = {
  double: 'now', bridge: 'tile', wall: 'tile', steal: 'tile', hold: 'self', fresh: 'now',
};

/** The part of a position the powers read: a State, or what one player can see of it. */
export type PowerCtx = Pick<State, 'board' | 'terrain' | 'config'>;

/** Every hex beside either home: a WALL never stands there, or it could surround a home by itself. */
const besideHome = (s: PowerCtx): Set<string> =>
  new Set(([0, 1] as const).flatMap((p) => allNeighbors(homeCoord(p, s.config)).map(coordKey)));

/** The tiles a power may be used on now, in board order (empty for the powers that need none). */
export const targetsOf = (s: PowerCtx, seat: Player, power: PowerId): string[] => {
  const keys = Object.keys(s.board);
  const beside = (k: string) => touchesNetwork(s.board, seat, parseKey(k));
  switch (power) {
    case 'bridge': return keys.filter((k) => s.terrain[k] === 'rock' && beside(k));
    // an empty hex or an enemy tile, whatever its strength
    case 'wall': {
      const ring = besideHome(s);
      return keys.filter((k) => s.terrain[k] !== 'rock' && !ring.has(k) && s.board[k]?.owner !== seat && !s.board[k]?.root);
    }
    case 'steal': return keys.filter((k) => {
      const t = s.board[k];
      return !!t && t.owner !== seat && !t.root && t.strength <= POWER_NUMBERS.stealMax && beside(k);
    });
    default: return [];
  }
};

/** The Grow and Throw steps of a turn: when a power may be used (after the draw, before the throw). */
const inTurn = (s: Pick<State, 'phase' | 'turnPlayer' | 'actor'>, seat: Player) =>
  (s.phase === 'ACT' || s.phase === 'DISCARD') && s.turnPlayer === seat && s.actor === seat;

/** Whether this power can be used in this position by this player (whatever they hold). */
export const usable = (s: State, seat: Player, power: PowerId): boolean => {
  if (!inTurn(s, seat)) return false;
  switch (POWER_USE[power]) {
    case 'self': return false;
    case 'tile': return targetsOf(s, seat, power).length > 0;
    case 'now': return power === 'fresh' ? s.hands[seat].length > 0 && s.deck.length > 0 : s.hands[seat].length > 0;
  }
};

const placeTile = (s: State, seat: Player, at: Coord, tile: Tile, took: boolean): State => {
  const key = coordKey(at);
  const terrain = s.terrain[key] === 'rock' ? { ...s.terrain, [key]: 'normal' as const } : s.terrain;
  const res = { ...emptyResolution(), placed: [at], overgrown: took ? [at] : [], sprout: at };
  return severAndStrangle({ ...s, terrain, board: { ...s.board, [key]: tile } }, seat, res);
};

/**
 * The position after `seat` uses `power` (on `key`, for the ones that ask for a tile). Throws when it
 * may not. It costs no card and never counts as the turn's Grow.
 */
export const applyPower = (s: State, seat: Player, power: PowerId, key: string | null = null): State => {
  if (!usable(s, seat, power)) throw new Error(`PACT: ${power} cannot be used now`);
  if (POWER_USE[power] === 'tile' && (key === null || !targetsOf(s, seat, power).includes(key))) throw new Error(`PACT: ${power} cannot be used on ${key}`);
  const at = key === null ? null : parseKey(key);
  switch (power) {
    case 'double':
      // one more Grow this turn; a player already at the throw goes back to the Grow step for it
      return { ...s, phase: 'ACT', sproutsThisTurn: s.sproutsThisTurn - 1 };
    case 'bridge':
      return placeTile(s, seat, at!, { owner: seat, strength: POWER_NUMBERS.bridgeStrength }, false);
    case 'steal':
      return placeTile(s, seat, at!, { owner: seat, strength: s.board[key!]!.strength }, true);
    case 'wall':
      return severAndStrangle({ ...s, terrain: { ...s.terrain, [key!]: 'rock' }, board: { ...s.board, [key!]: null } }, seat, emptyResolution());
    case 'fresh': {
      // the hand goes under the draw pile and as many new cards come off the top: the match gets no shorter
      const hand = s.hands[seat];
      const pile = [...s.deck, ...hand];
      const hands: State['hands'] = [...s.hands];
      hands[seat] = pile.slice(0, hand.length);
      const fruitKnown: State['fruitKnown'] = [...s.fruitKnown];
      fruitKnown[seat] = 0;
      return { ...s, phase: 'ACT', hands, deck: pile.slice(hand.length), fruitKnown, drawnFromDiscard: null };
    }
    case 'hold':
      throw new Error('PACT: hold works by itself');
  }
};

/**
 * HOLD, after an ordinary move or a power: the first time the other player cuts tiles of a player who
 * has it (`ready`) off from home, the cut fails. Everything of theirs that this step took or cut off
 * stands as it stood; what the attacker laid there is gone, with whatever hung on it. A step that ends
 * the match is left alone.
 */
export const applyHold = (before: State, after: State, ready: readonly [boolean, boolean]): { state: State; sprung: Player | null } => {
  const by = before.turnPlayer;
  const seat: Player = by === 0 ? 1 : 0;
  const res = after.lastResolution;
  if (!ready[seat] || !res || after.phase === 'GAME_OVER' || !res.severed.some((c) => c.player === seat)) return { state: after, sprung: null };
  const board = { ...after.board };
  const terrain = { ...after.terrain };
  for (const [k, t] of Object.entries(before.board)) {
    if (t?.owner !== seat || after.board[k]?.owner === seat) continue;
    board[k] = t;
    terrain[k] = before.terrain[k]!;
  }
  // the attacker's own tiles may have hung on the one that is gone
  const own = sever(board, after.config, by);
  const still = (c: Coord) => own.board[coordKey(c)]?.owner === by;
  return {
    state: {
      ...after, board: own.board, terrain,
      lastResolution: { ...res, placed: res.placed.filter(still), overgrown: res.overgrown.filter(still), severed: own.severed },
    },
    sprung: seat,
  };
};
