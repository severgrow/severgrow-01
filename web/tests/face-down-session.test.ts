// FACE DOWN on the page (docs/game/FACE-DOWN.md): the page never holds a number the player may not know, a fight cannot be
// taken back, a move's steps end on the board that is really there, and a saved match comes back as it was.
import { describe, expect, it } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { coordKey, legalActions } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { fightsOf, kindUnder, openFaceDown, viewFace } from '../../src/facedown/index.js';
import type { FaceState } from '../../src/facedown/index.js';
import { applyStep } from '../src/logic/anim.js';
import { decodeSave, encodeSave } from '../src/logic/persist.js';
import { Session } from '../src/logic/session.js';
import type { Played } from '../src/logic/session.js';
import { boardAtIndex } from '../src/replay/seek.js';
import { buildReplay } from '../src/replay/timeline.js';

const ME = 0, BOT = 1;
const act = (s: Session, who: 0 | 1, n: number): Action => {
  const v = viewFace(s.truth as FaceState, who);
  if (who === BOT) return chooseFace(v, n, { replies: 0 });
  // the player here attacks whenever it can, so matches are full of fights
  const legal = legalActions(v), hit = legal.find((a) => a.t === 'Sprout' && s.truth.board[coordKey(a.coord)]?.owner === BOT);
  return hit ?? chooseFace(v, n, { replies: 0 });
};
const match = (seed: number, each: (p: Played, s: Session, who: 0 | 1) => void = () => {}): Session => {
  const open = openFaceDown(seed), s = new Session(open, ME, [], open);
  for (let n = 0; n < 400 && s.truth.phase !== 'GAME_OVER'; n++) {
    const who = s.truth.actor as 0 | 1, p = s.play(act(s, who, seed * 1000 + n), who);
    expect(p).not.toBeNull();
    each(p!, s, who);
  }
  expect(s.truth.phase).toBe('GAME_OVER');
  return s;
};
const secrets = (st: State) => Object.values(st.board).filter((t) => t?.owner === BOT && kindUnder(t) && t.strength !== 0);

describe('a Face Down match on the page', () => {
  it('never holds a number the player may not know, in the position, the view or a move\'s steps', () => {
    let hidden = 0, fights = 0, ups = 0;
    for (const seed of [3, 4, 5]) match(seed, (p, s, who) => {
      if (p.after.phase !== 'GAME_OVER') {
        expect(secrets(s.state)).toEqual([]);
        expect(secrets({ ...s.state, board: s.view.board } as State)).toEqual([]);
      }
      expect(secrets(p.before)).toEqual([]);
      for (const st of p.steps) {
        if (st.k === 'fight') fights++;
        if (st.k === 'faceup') ups++;
        if (st.k === 'grow' && who === BOT) for (const t of st.tiles) if (t.down) { hidden++; expect(t.strength).toBe(0); }
        if (st.k === 'strengthen' && who === BOT) expect(st.to).toBe(0);
      }
    });
    expect(hidden).toBeGreaterThan(10);
    expect(fights).toBeGreaterThan(5);
    expect(ups, 'the end of a match turns the tiles up').toBeGreaterThan(0);
  }, 60_000);

  it('ends every move on the board the player may see', () => {
    match(11, (p) => {
      let board = Object.fromEntries(Object.entries(p.before.board).map(([k, t]) => [k, t ? { ...t } : null])) as Parameters<typeof applyStep>[0];
      const steps = p.steps.filter((s) => s.k !== 'sync');
      for (const st of steps) board = applyStep(board, st);
      for (const [k, t] of Object.entries(p.after.board)) {
        expect(!!board[k], k).toBe(!!t);
        if (t) expect([board[k]!.owner, board[k]!.strength], k).toEqual([t.owner, t.strength]);
      }
      const last = p.steps.at(-1);
      expect(last?.k).toBe('sync');
    });
  }, 60_000);

  it('keeps a fight: a move that turned a tile up cannot be taken back, a plain Grow can', () => {
    let grew = 0, fought = 0;
    for (const seed of [21, 22, 23]) match(seed, (p, s, who) => {
      if (who !== ME || p.action.t !== 'Sprout' || s.truth.phase === 'GAME_OVER') return;
      if (p.steps.some((st) => st.k === 'fight')) { fought++; expect(s.canUndo).toBe(false); } else { grew++; expect(s.canUndo).toBe(true); }
    });
    expect(grew).toBeGreaterThan(3);
    expect(fought).toBeGreaterThan(3);
  }, 60_000);

  it('comes back from a save exactly as it was, still face down', () => {
    const open = openFaceDown(31), s = new Session(open, ME, [], open);
    for (let n = 0; n < 60 && s.truth.phase !== 'GAME_OVER'; n++) s.play(act(s, s.truth.actor as 0 | 1, 31_000 + n), s.truth.actor as 0 | 1);
    const back = decodeSave(encodeSave({ seed: 31, actions: s.log, base: open, level: 9, coach: null } as never))!;
    expect(back.state).toEqual(s.truth);
    const again = new Session(back.state, ME, s.log, open);
    expect(secrets(again.state)).toEqual([]);
    expect(Object.values(again.truth.board).some((t) => t?.owner === BOT && kindUnder(t))).toBe(true);
  }, 60_000);

  it('replays with every number shown, every frame the real position', () => {
    const s = match(41), input = { seed: 41, base: s.base!, config: s.base!.config, actions: s.log, names: ['a', 'b'] as const };
    const model = buildReplay(input as never);
    expect(model.frames.length).toBeGreaterThan(20);
    for (const f of model.frames) {
      for (const t of Object.values(f.board)) if (t && !t.root) expect(t.strength).toBeGreaterThan(0);
      expect(f.weight).toBeGreaterThan(0);
    }
    const lost = s.log.length && model.frames.filter((f) => f.kind === 'fight');
    expect(lost).not.toBe(0);
    const plain = (b: Record<string, { owner: number; strength: number } | null>) => Object.entries(b).filter(([, t]) => t).map(([k, t]) => `${k}:${t!.owner}:${t!.strength}`).sort();
    for (const i of [0, 7, model.frames.length - 1]) expect(plain(boardAtIndex(input as never, model, i))).toEqual(plain(model.frames[i]!.board));
  }, 60_000);

  it('a plain match is untouched: one position, nothing hidden', async () => {
    const { newMatch } = await import('../../src/engine/index.js');
    const s = new Session(newMatch(1));
    expect(s.state).toBe(s.truth);
    void fightsOf;
  });
});
