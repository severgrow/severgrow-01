// PACT bots (src/bots/pact/play.ts): a bot holding a pact plays from what its player may know - its
// own View, its own pick and the public pact facts - never from the other hand or the deck order.
import { describe, expect, it } from 'vitest';
import { apply, mulberry32, newMatch, shuffle, viewFor } from '../../src/engine/index.js';
import type { Action, Player, State } from '../../src/engine/index.js';
import { botSeed, decideLevelAction } from '../../src/bots/levels.js';
import type { BotLevel } from '../../src/bots/levels.js';
import { pactAction, stateFromView } from '../../src/bots/pact/play.js';
import type { PactSeen } from '../../src/bots/pact/play.js';
import { emptyLedger, ownTurnOf, pactById, stepLedger } from '../../src/pact/index.js';
import type { PactPick, PactStatus, SeatLedger } from '../../src/pact/index.js';

const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** The same game with the cards the actor cannot see dealt again: the other hand and the deck swap cards. */
const reshuffleHidden = (s: State, seat: Player, salt: number): State => {
  const opp = other(seat);
  const hidden = shuffle([...s.hands[opp], ...s.deck], mulberry32(salt));
  const hands: [State['hands'][0], State['hands'][1]] = [s.hands[0], s.hands[1]];
  hands[opp] = hidden.slice(0, s.hands[opp].length);
  return { ...s, hands, deck: hidden.slice(s.hands[opp].length) };
};

const seenFor = (s: State, pick: PactPick, status: PactStatus, ledgers: [SeatLedger, SeatLedger]): PactSeen => ({
  pick, status, ledgers, deckStart: 60, startingPlayer: s.startingPlayer ?? 0, deckFinal: s.deckFinal ?? null,
});

/** Plays a match: seat 0 holds `pick` with `level`, seat 1 is the plain bot. Calls `look` before each of seat 0's moves. */
const play = (seed: number, level: BotLevel, pick: PactPick, look?: (s: State, seen: PactSeen, i: number) => void): Action[] => {
  let s = newMatch(seed);
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  const moves: Action[] = [];
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 400; i++) {
    const bs = botSeed(s.seed, level, s.turnNumber, i);
    let a: Action;
    if (s.actor === 0) {
      const seen = seenFor(s, pick, 'sealed', L);
      look?.(s, seen, i);
      a = pactAction(viewFor(s, 0), level, bs, seen);
    } else a = decideLevelAction(viewFor(s, 1), level, bs).action;
    moves.push(a);
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    s = n;
  }
  return moves;
};

describe('PACT bots never peek', () => {
  it('the same move whatever the hidden cards are (other hand and deck dealt again)', () => {
    let checked = 0;
    for (const [level, pick] of [[9, { pact: 'topple', gold: true }], [11, { pact: 'invader', gold: false }]] as const) {
      play(31, level, pick, (s, seen, i) => {
        if (i % 3 !== 0) return;
        const a = pactAction(viewFor(s, 0), level, botSeed(s.seed, level, s.turnNumber, i), seen);
        for (const salt of [1, 2]) {
          const t = reshuffleHidden(s, 0, salt + i);
          expect(viewFor(t, 0)).toEqual(viewFor(s, 0));
          expect(pactAction(viewFor(t, 0), level, botSeed(s.seed, level, s.turnNumber, i), seen)).toEqual(a);
        }
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('the game it tries moves on holds no real hidden card', () => {
    const s = newMatch(8);
    const t = stateFromView(viewFor(s, 0), { startingPlayer: s.startingPlayer ?? 0, deckFinal: null });
    expect(t.hands[0]).toEqual(s.hands[0]);
    expect(t.hands[1].length).toBe(s.hands[1].length);
    expect(t.deck.length).toBe(s.deck.length);
    for (const c of [...t.hands[1], ...t.deck]) expect(c).toEqual({ id: c.id, suit: null, rank: 0 });
    expect(new Set([...t.hands[0], ...t.hands[1], ...t.deck].map((c) => c.id)).size).toBe(s.hands[0].length + s.hands[1].length + s.deck.length);
  });
});

describe('PACT bots play their own bot', () => {
  it('with the plate no longer sealed, each top bot plays exactly as without a pact', () => {
    for (const level of [9, 10, 11, 12] as const) {
      let s = newMatch(40 + level);
      let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
      for (let i = 0; i < 24 && s.phase !== 'GAME_OVER'; i++) {
        const bs = botSeed(s.seed, level, s.turnNumber, i);
        const plain = decideLevelAction(viewFor(s, s.actor), level, bs).action;
        for (const status of ['punched', 'kept', 'broken', 'burned'] as const) {
          expect(pactAction(viewFor(s, s.actor), level, bs, seenFor(s, { pact: 'hearth', gold: false }, status, L))).toEqual(plain);
        }
        const n = apply(s, plain);
        L = stepLedger(L, s, plain, n);
        s = n;
      }
    }
  });

  it('chasing changes its play, and the same pick plays the same game', () => {
    const a = play(12, 10, { pact: 'hearth', gold: true });
    const b = play(12, 10, { pact: 'hearth', gold: true });
    expect(a).toEqual(b);
    let s = newMatch(12);
    const free: Action[] = [];
    for (let i = 0; s.phase !== 'GAME_OVER' && i < 400; i++) {
      const a2 = decideLevelAction(viewFor(s, s.actor), 10, botSeed(s.seed, 10, s.turnNumber, i)).action;
      free.push(a2);
      s = apply(s, a2);
    }
    expect(a).not.toEqual(free);
  });
});

// owner, 2026-12-18: "an occasional bluff". A bluffing bot also plays toward a decoy (another pact on
// the table) up to its own turn `until`, so its early play reads like the wrong plate.
describe('PACT bots bluff', () => {
  const look = (seed: number, level: BotLevel, pick: PactPick, f: (s: State, seen: PactSeen, bs: number) => void) =>
    play(seed, level, pick, (s, seen, i) => f(s, seen, botSeed(s.seed, level, s.turnNumber, i)));

  it('plays toward the decoy until its own turn `until`, then exactly as without the bluff', () => {
    for (const [level, pick, decoy] of [[11, { pact: 'invader', gold: false }, 'hearth'], [12, { pact: 'hardwood', gold: true }, 'crown']] as const) {
      let differs = 0;
      let later = 0;
      look(21 + level, level, pick, (s, seen, bs) => {
        const plain = pactAction(viewFor(s, 0), level, bs, seen);
        const b = pactAction(viewFor(s, 0), level, bs, { ...seen, bluff: { decoy, until: 3 } });
        if (ownTurnOf(s, 0) <= 3) differs += JSON.stringify(b) === JSON.stringify(plain) ? 0 : 1;
        else {
          expect(b).toEqual(plain);
          later++;
        }
      });
      expect(differs, `${level} ${pick.pact}`).toBeGreaterThan(0);
      expect(later).toBeGreaterThan(10);
    }
  }, 120_000);

  it('a decoy already met in plain sight, or its own pact as the decoy, is no bluff at all', () => {
    look(33, 9, { pact: 'invader', gold: false }, (s, seen, bs) => {
      if (ownTurnOf(s, 0) > 3) return;
      const L = seen.ledgers;
      const met: PactSeen = { ...seen, ledgers: [{ ...L[0], ringClosed: true, ringClosedTurn: 1 }, L[1]] };
      expect(pactAction(viewFor(s, 0), 9, bs, { ...met, bluff: { decoy: 'hearth', until: 4 } })).toEqual(pactAction(viewFor(s, 0), 9, bs, met));
      expect(pactAction(viewFor(s, 0), 9, bs, { ...seen, bluff: { decoy: 'invader', until: 4 } })).toEqual(pactAction(viewFor(s, 0), 9, bs, seen));
    });
  });

  it('its own vow keeps its full weight: a bluff toward taking never breaks PACIFIST where plain play keeps it', () => {
    const vow = pactById('pacifist');
    if (vow.kind !== 'vow') throw new Error('pacifist');
    let kept = 0;
    for (const level of [9, 10, 11, 12] as const)
      for (const seed of [3, 4, 5]) {
        const broken = (bluff: { decoy: string; until: number } | null): boolean => {
          let s = newMatch(seed);
          let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
          for (let i = 0; s.phase !== 'GAME_OVER' && i < 400 && ownTurnOf(s, 0) <= 4; i++) {
            const bs = botSeed(s.seed, level, s.turnNumber, i);
            const a = s.actor === 0 ? pactAction(viewFor(s, 0), level, bs, { ...seenFor(s, { pact: 'pacifist', gold: false }, 'sealed', L), bluff }) : decideLevelAction(viewFor(s, 1), level, bs).action;
            const n = apply(s, a);
            L = stepLedger(L, s, a, n);
            s = n;
          }
          return vow.broken(L[0], s, 0);
        };
        if (broken(null)) continue;
        kept++;
        expect(broken({ decoy: 'topple', until: 4 }), `${level} seed ${seed}`).toBe(false);
      }
    expect(kept).toBeGreaterThanOrEqual(5);
    // 24 short games by the strongest bots: 57 s on a quick CI runner, 81 s on a slow one (2026-12-19).
  }, 180_000);
});

