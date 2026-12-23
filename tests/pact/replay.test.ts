// PACT (docs/PACT.md): whole bot matches with picks, a raise and a call, logged and replayed. The replay
// gives the same plates and the same ending; the engine plays exactly as in a normal match; and
// every judged plate agrees with its rule on the final position.
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { PACT_RULES_VERSION, canCall, canRaise, mustPick, openPactMatch, owesAnswer, pactById, pactPoints, replayPactMatch, stepPactMatch } from '../../src/pact/index.js';
import type { PactLogEntry, PactMatchRecord } from '../../src/pact/index.js';

const WEEK = '2026-W51' as const;
const LEVELS = [3, 5] as const;

const playPact = (seed: number) => {
  let m = openPactMatch(seed, WEEK);
  const offer = m.pact.offer;
  const log: PactLogEntry[] = [];
  const say = (e: PactLogEntry) => {
    m = stepPactMatch(m, e);
    log.push(e);
  };
  const plain: State[] = [m.state];
  for (let i = 0; m.state.phase !== 'GAME_OVER'; i++) {
    const p = m.state.actor;
    if (mustPick(m.pact, m.state, p)) say({ t: 'pick', seat: p, pact: offer[(seed + p) % 3]! });
    if (owesAnswer(m.pact, m.state, p)) say(seed % 2 ? { t: 'stand', seat: p } : { t: 'call', caller: p, named: offer[seed % 3]! });
    // seat 1 calls once, on its 4th turn or later, naming the pact after its own; seat 0 raises when it can
    if (p === 1 && m.state.turnNumber >= 8 && canCall(m.pact, m.state, 1)) say({ t: 'call', caller: 1, named: offer[(seed + 2) % 3]! });
    if (p === 0 && canRaise(m.pact, m.state, 0)) say({ t: 'raise', seat: 0 });
    say({ t: 'move', action: chooseLevelAction(viewFor(m.state, p), LEVELS[p], botSeed(m.state.seed, LEVELS[p], m.state.turnNumber, i)) });
    plain.push(m.state);
  }
  const record: PactMatchRecord = { pactRules: PACT_RULES_VERSION, engineRules: 'futasaku0.4-strength-draw', seed, week: WEEK, log };
  return { m, record, plain };
};

describe('a PACT match replays exactly', () => {
  const games = [11, 12, 13, 14, 15, 16].map(playPact);

  it('the record replays to the same engine state and the same plates', () => {
    for (const g of games) {
      const r = replayPactMatch(JSON.parse(JSON.stringify(g.record)) as PactMatchRecord);
      expect(r.state).toEqual(g.m.state);
      expect(r.pact).toEqual(g.m.pact);
      expect(g.m.pact.ended).not.toBeNull();
    }
  });

  it('the engine plays exactly as a normal match with the same moves', () => {
    for (const g of games) {
      let s = newMatch(g.record.seed);
      for (const e of g.record.log) if (e.t === 'move') s = apply(s, e.action);
      expect(s).toEqual(g.m.state);
    }
  });

  it('every plate agrees with its rule on the final position', () => {
    for (const { m } of games) {
      const scoreEnding = m.state.result!.reason !== 'strangle' && m.state.result!.reason !== 'double_strangle';
      for (const seat of [0, 1] as const) {
        const { pick, status } = m.pact.seats[seat];
        if (!pick) continue; // a Strangle before the pick
        const def = pactById(pick.pact);
        const ledger = m.pact.ledger[seat];
        if (status === 'burned') continue;
        if (def.kind === 'goal') expect(status === 'punched', def.id).toBe(def.met(ledger, m.state, seat));
        if (def.kind === 'vow') expect(status === 'broken', def.id).toBe(def.broken(ledger, m.state, seat));
        if (def.kind === 'end' && scoreEnding) expect(status, def.id).toBe(def.held(ledger, m.state, seat) ? 'kept' : 'failed');
        if (!scoreEnding && def.kind !== 'goal' && status !== 'broken') expect(status).toBe('sealed');
      }
      const end = m.pact.ended!;
      if (end.kind === 'score') {
        expect(end.base).toEqual(m.state.result!.scores);
        expect(end.pact).toEqual(pactPoints(m.pact));
        expect(end.totals).toEqual([end.base[0] + end.pact[0], end.base[1] + end.pact[1]]);
      } else expect(end.winner).toBe(m.state.result!.winner);
    }
  });

  it('the games really hold picks, a raise and both answers', () => {
    const kinds = new Set(games.flatMap((g) => g.record.log.map((e) => e.t)));
    expect([...kinds].sort()).toEqual(['call', 'move', 'pick', 'raise', 'stand']);
  });

  it('refuses a record from pact rules this build does not know', () => {
    expect(() => replayPactMatch({ ...games[0]!.record, pactRules: 'pact-9.9' })).toThrow(/unknown pact rules/);
  });
});
