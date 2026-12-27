// A Face Down move as it is played on the board (web/src/face-down/steps.ts): it grows outward from home, a fight only
// ever starts from land that is already there, and nothing grows that will not stay (owner, 2026-12-27).
import { describe, expect, it } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { allNeighbors, coordKey, legalActions, mulberry32, parseKey } from '../../src/engine/index.js';
import type { Action } from '../../src/engine/index.js';
import { applyFace, fightsOf, openFaceDown, shownTo, viewFace } from '../../src/facedown/index.js';
import type { FaceState } from '../../src/facedown/index.js';
import { faceSteps } from '../src/face-down/steps.js';
import { describeFace, fightTally, resultLine } from '../src/face-down/words.js';
import { rulesFor } from '../src/logic/match-rules.js';
import { applyStep } from '../src/logic/anim.js';

type Moment = { s: FaceState; a: Action; after: FaceState };
const play = (seed: number, blooms: boolean): Moment[] => {
  const out: Moment[] = [], rng = mulberry32(seed);
  let s = openFaceDown(seed);
  for (let n = 0; s.phase !== 'GAME_OVER' && n < 200; n++) {
    const v = viewFace(s, s.actor), all = blooms ? legalActions(v).filter((x) => x.t === 'Bloom') : [], a = all.length ? all[Math.floor(rng() * all.length)]! : chooseFace(v, seed * 31 + n, { replies: 0 }), after = applyFace(s, a);
    out.push({ s, a, after });
    s = after;
  }
  return out;
};
const moments = [1, 2, 3, 4, 5].flatMap((seed) => [...play(seed, false), ...play(seed + 50, true)]);
const near = (k: string) => allNeighbors(parseKey(k)).map(coordKey);

describe('a move on the board', () => {
  it('every tile and every fight starts from land the mover already holds, and what grows stays', () => {
    let fought = 0, stopped = 0, split = 0;
    for (const { s, a, after } of moments) {
      if (s.phase !== 'ACT' || (a.t !== 'Bloom' && a.t !== 'Sprout')) continue;
      const p = s.turnPlayer;
      for (const viewer of [0, 1, null] as const) {
        const steps = faceSteps(s, a, after, viewer), laid: string[] = [];
        let board = viewer === null ? s.board : shownTo(s, viewer).board;
        for (const step of steps) {
          if (step.k === 'fight') {
            expect(near(step.key).some((k) => board[k]?.owner === p), `${step.key} is fought from land`).toBe(true);
            if (step.won) board = { ...board, [step.key]: { owner: p, strength: step.card.rank } }; // the stone that won stands on it
          }
          if (step.k === 'grow') for (const t of step.tiles) {
            expect(near(t.key).some((k) => board[k]?.owner === p), `${t.key} grows from land`).toBe(true);
            board = applyStep(board, { ...step, tiles: [t] });
            laid.push(t.key);
          }
        }
        if (after.phase !== 'GAME_OVER') for (const k of laid) expect(after.board[k]?.owner, `${k} stays`).toBe(p);
        expect(steps.filter((x) => x.k === 'grow' && x.style === 'bloom').length, 'a Bloom sounds once').toBeLessThanOrEqual(1);
        if (viewer !== 0) continue;
        const fights = fightsOf(s, a), lost = fights.filter((f) => !f.won).length;
        if (fights.length) fought++;
        if (steps.filter((x) => x.k === 'grow').length > 1) split++;
        if (a.t === 'Bloom' && laid.length + lost < a.cards.length) {
          stopped++;
          expect(describeFace(s, a, steps, 0, 'PLAIN')).toMatch(new RegExp(`${a.cards.length - laid.length - lost} cards? stayed in (your|their) hand`));
        } else if (fights.length) expect(describeFace(s, a, steps, 0, 'PLAIN')).not.toContain('stayed');
      }
    }
    expect(fought).toBeGreaterThan(10);
    expect(stopped, 'Blooms that stopped').toBeGreaterThan(2);
    expect(split, 'Blooms that grew before they fought').toBeGreaterThan(2);
  });
});

describe('a stopped Bloom', () => {
  it('names the cards it left in my hand, to me only', () => {
    let named = 0;
    for (const { s, a, after } of moments) {
      if (s.phase !== 'ACT' || a.t !== 'Bloom' || !fightsOf(s, a).some((f) => f.hidden && !f.won)) continue;
      const p = s.turnPlayer, kept = (viewer: 0 | 1) => faceSteps(s, a, after, viewer).flatMap((x) => (x.k === 'fight' ? [...(x.kept ?? [])] : []));
      const inHand = new Set(after.hands[p].map((c) => c.id)), stayed = a.cards.filter((id) => inHand.has(id));
      expect(kept(p).sort()).toEqual([...stayed].sort());
      expect(kept(p === 0 ? 1 : 0)).toEqual([]);
      named += stayed.length;
    }
    expect(named).toBeGreaterThan(5);
  });

  it('is foreseen: the tiles that may stay behind are the ones the plan marks, and a plain match marks none', () => {
    let marked = 0;
    for (const { s, a, after } of moments) {
      if (s.phase !== 'ACT' || a.t !== 'Bloom') continue;
      const p = s.turnPlayer, cells = a.hexes.map(coordKey), seen = shownTo(s, p), unsure = rulesFor(seen).unsure(seen, p, cells);
      const hand = new Set(after.hands[p].map((c) => c.id));
      a.cards.forEach((id, i) => { if (hand.has(id)) expect(unsure).toContain(cells[i]); });
      // never the first tile, and never the tile the fight is about when home reaches it
      expect(unsure.length).toBeLessThan(cells.length);
      marked += unsure.length;
      const { faceDown: _, ...plain } = seen;
      expect(rulesFor(plain as never).unsure(plain as never, p, cells)).toEqual([]);
    }
    expect(marked).toBeGreaterThan(5);
  });
});

describe('the result card', () => {
  it('counts every fight of the match once, for one side or the other', () => {
    for (const seed of [3, 4]) {
      const m = play(seed, false), log = m.map((x) => x.a), mine = fightTally(m[0]!.s, log, 0), theirs = fightTally(m[0]!.s, log, 1);
      expect(mine.all).toBe(m.reduce((n, x) => n + (x.s.phase === 'ACT' ? fightsOf(x.s, x.a).length : 0), 0));
      expect(mine.won + theirs.won).toBe(mine.all);
    }
    expect(resultLine({ won: 5, all: 8 })).toBe('Face Down match · 5 of 8 fights won');
    expect(resultLine({ won: 1, all: 1 })).toBe('Face Down match · 1 of 1 fight won');
    expect(resultLine({ won: 0, all: 0 })).toBe('Face Down match');
  });
});
