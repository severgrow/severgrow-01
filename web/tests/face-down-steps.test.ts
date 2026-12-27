// A Face Down move as it is played on the board (web/src/face-down/steps.ts): it grows outward from home, a fight only
// ever starts from land that is already there, and nothing grows that will not stay (owner, 2026-12-27).
import { describe, expect, it } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { allNeighbors, coordKey, legalActions, mulberry32, parseKey } from '../../src/engine/index.js';
import type { Action } from '../../src/engine/index.js';
import { applyFace, fightsOf, openFaceDown, shownTo, viewFace } from '../../src/facedown/index.js';
import type { FaceState } from '../../src/facedown/index.js';
import { faceSteps } from '../src/face-down/steps.js';
import { describeFace } from '../src/face-down/words.js';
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
