// PACT on /test (docs/PACT.md section 13): the page's pure match layer. A power is a change to the
// position the engine's log cannot hold, so the match's log starts again from it and the save keeps
// that position beside the table: what a reload brings back is exactly what was on screen.
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import type { BotLevel } from '../../src/bots/levels.js';
import { afterMove, newPact, usePower } from '../../src/pact/index.js';
import type { Offer, PactState, PowerId } from '../../src/pact/index.js';
import { cardOf, position, table } from '../../tests/pact/helpers.js';
import { applyStep } from '../src/logic/anim.js';
import type { Board } from '../src/logic/anim.js';
import { decodeSave, encodeSave } from '../src/logic/persist.js';
import { openingPublicDiscard } from '../src/logic/match-intel.js';
import { Session } from '../src/logic/session.js';
import { actionFor, botUse, botWord, isPactRun, newPactRun, pactBotFor, powerSteps } from '../src/pact-mode/run.js';

const OFFER: Offer = ['wall', 'steal', 'hold'];
/** Plays a power through the session the way mode.ts does. */
const playPower = (s: Session, ps: PactState, power: PowerId, key: string | null) => {
  const before = s.state;
  const x = usePower(ps, before, before.turnPlayer, key);
  const strength = power === 'bridge' ? 9 : key ? before.board[key]?.strength ?? 0 : 0;
  const steps = powerSteps(before, x.state, before.turnPlayer, power, key, strength);
  s.jump({ before, action: actionFor(key), after: x.state, steps });
  return { ...x, steps };
};
const opening = (turns: number): Session => {
  const s = new Session(newMatch(7));
  for (let i = 0; s.state.turnNumber <= turns || s.state.phase !== 'ACT' || s.state.turnPlayer !== 0; i++) {
    s.play(chooseLevelAction(viewFor(s.state, s.state.actor), 3 as BotLevel, botSeed(7, 3 as BotLevel, s.state.turnNumber, i)), s.state.actor);
  }
  return s;
};

describe('a run', () => {
  it('is plain JSON, and an older build\'s or a broken one is let go', () => {
    const run = newPactRun(12, pactBotFor(12));
    expect(isPactRun(JSON.parse(JSON.stringify(run)))).toBe(true);
    for (const bad of [null, {}, { ...run, v: 2 }, { ...run, ps: undefined }, { ...run, ps: { ...run.ps, offer: ['crown', 'wall', 'hold'] } }, { ...run, ps: { ...run.ps, seats: [run.ps.seats[0], { power: 'magic', status: 'held', guessed: null }] } }]) expect(isPactRun(bad)).toBe(false);
  });
  it('meets the top bots in turn', () => {
    expect(new Set(Array.from({ length: 12 }, (_, i) => pactBotFor(i))).size).toBe(4);
  });
});

describe('a power in the match\'s log', () => {
  it('the save after a power comes back to the very same position, and plays on', () => {
    const s = opening(4);
    const x = playPower(s, table(['fresh', 'wall', 'double'], 'fresh', 'wall'), 'fresh', null);
    s.play({ t: 'EndAct' });
    const back = decodeSave(encodeSave({ seed: s.state.seed, actions: s.log, coach: null, level: 9 as BotLevel, base: s.base }));
    expect(back?.state).toEqual(JSON.parse(JSON.stringify(s.state)));
    expect(x.state.hands[0]).not.toEqual(x.state.deck);
  });
  it('is final: nothing before it can be taken back; a move after it still can', () => {
    const s = opening(4);
    s.play({ t: 'EndAct' });
    expect(s.canUndo).toBe(true);
    playPower(s, table(['fresh', 'wall', 'double'], 'double', 'wall'), 'double', null);
    expect(s.canUndo).toBe(false);
    const at = s.state;
    s.play({ t: 'EndAct' });
    expect(s.undo()).toBe(true);
    expect(s.state).toBe(at);
  });
  it('the opponent\'s last turn can still be watched again, and the Throw pile is still read from its start', () => {
    const s = opening(4);
    const before = openingPublicDiscard(s.state, s.base);
    playPower(s, table(['fresh', 'wall', 'double'], 'fresh', 'wall'), 'fresh', null);
    expect(s.canReplayOpponent).toBe(true);
    expect(s.lastTurnOf(1).length).toBeGreaterThan(0);
    expect(openingPublicDiscard(s.state, s.base)).toEqual(before);
  });
  it('an ordinary match is untouched: no rule, no base, a log of every move', () => {
    const s = opening(4);
    expect([s.rule, s.base]).toEqual([null, null]);
    expect(s.log.reduce<State>((st, a) => apply(st, a), newMatch(7))).toEqual(s.state);
  });
});

describe('HOLD, inside the move it stops', () => {
  const at = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8], '0,0': [1, 2], '0,1': [1, 3] }, hand: [5, 6] });
  it('the session keeps the position HOLD leaves, once, and starts its log there', () => {
    let ps = table(['steal', 'hold', 'fresh'], 'steal', 'hold');
    const s = new Session(at, 0, [], at);
    s.rule = (before, action, after) => { const x = afterMove(ps, before, action, after); ps = x.ps; return x.sprung === null ? null : x.state; };
    const p = s.play({ t: 'Sprout', card: cardOf(at, 0, 5), coord: { q: 0, r: 0 } })!;
    expect(s.state.board).toEqual(at.board);
    expect(p.after).toBe(s.state);
    expect(p.steps.at(-1)).toMatchObject({ k: 'sync', board: at.board });
    expect(p.steps.some((x) => x.k === 'sever')).toBe(false);
    expect([s.base, s.log.length, s.canUndo]).toEqual([s.state, 0, false]);
    expect(ps.seats[1].status).toBe('used');
  });
});

describe('a power on the board', () => {
  const at = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8], '0,0': [1, 2], '0,1': [1, 3] }, rock: ['-2,1'], hand: [5] });
  const shown = (power: PowerId, key: string) => {
    const x = usePower(table(['wall', 'steal', 'bridge'], power, 'wall'), at, 0, key);
    const steps = powerSteps(at, x.state, 0, power, key, power === 'bridge' ? 9 : at.board[key]?.strength ?? 0);
    return { x, steps, end: steps.reduce<Board>((b, st) => applyStep(b, st), at.board) };
  };
  it.each([['steal', '0,0', ['grow', 'sever', 'sync']], ['wall', '0,0', ['remove', 'sever', 'sync']], ['wall', '1,0', ['sync']], ['bridge', '-2,1', ['grow', 'sync']]] as const)('%s on %s plays as %j and lands on the real board', (power, key, kinds) => {
    if (power === 'bridge' && at.terrain[key] !== 'rock') return;
    const { x, steps, end } = shown(power, key);
    expect(steps.map((st) => st.k)).toEqual(kinds);
    expect(end).toEqual(x.state.board);
  });
});

describe('the bot at the table', () => {
  it('picks at its own turn 3, one of the three, the same after a reload', () => {
    const s = newMatch(9);
    const ps = newPact(9);
    const at = (turnNumber: number): State => ({ ...s, startingPlayer: 0, turnNumber, turnPlayer: 1, actor: 1, phase: 'DRAW' });
    expect(botWord(ps, at(4), 1, 9)).toBeNull();
    const w = botWord(ps, at(6), 1, 9);
    expect(w?.k).toBe('pick');
    expect(ps.offer).toContain(w!.power);
    expect(botWord(ps, at(6), 1, 9)).toEqual(w);
  });
  it('uses its power only when the rules let it', () => {
    const s = position({ tiles: { '-1,1': [0, 4] }, hand: [5] });
    expect(botUse(table(OFFER, 'wall', 'steal'), s, 1)).toBeNull();
    expect(botUse(table(OFFER, 'wall', 'hold'), { ...s, turnPlayer: 1, actor: 1 }, 1)).toBeNull();
  });
});
