// CONTENT STUDIO — clips show off the sets a player earns (owner, 2026-12-06: "do all 1-4", idea 4).
//
// Until now YOU were always Garden in a clip and only the opponent's set changed. With "New sets"
// on, every third clip of a series has you wear a set that is earned in the campaign (Dune, Ocean,
// Void, in turn), and the end card's foot says at which level it is yours. The switch is OFF until
// the sets are live in the game: a clip must not promise what a new player cannot get yet.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { buildScript } from '../../src/studio/script.js';
import { acceptPlan, emptyState, parseState, planWeek } from '../../src/studio/planner.js';
import { EARNED_SETS, SETS_LIVE, SET_EVERY, clipSet, isClipSet, setFoot } from '../../src/studio/sets.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };

describe('which set you wear in a clip', () => {
  it('is Garden in two clips of every three, and an earned set in the third, in turn', () => {
    expect(SET_EVERY).toBe(3);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(clipSet)).toEqual([null, null, 'dune', null, null, 'water', null, null, 'void', null, null, 'dune']);
  });

  it('only ever shows a set that is earned by playing, never one that is sold', () => {
    expect(EARNED_SETS.map((s) => s.id)).toEqual(['dune', 'water', 'void']);
    for (const id of ['sakura', 'toxic', 'cap', 'forest', 'ash', 'colour', '', null, 3]) expect(isClipSet(id)).toBe(false);
    for (const s of EARNED_SETS) expect(isClipSet(s.id)).toBe(true);
  });

  it('is switched on, now that the sets are live in the game', () => {
    // FLIPPED AT THE 0.9 RELEASE (owner, 2026-12-08: skins go live). It was false, and pinned so,
    // while the skins were on /test only. The page's box starts from it.
    expect(SETS_LIVE).toBe(true);
  });
});

describe('the end card of a clip that shows a set', () => {
  it('says, in the foot, which set it is and the level that gives it', () => {
    expect(setFoot('dune')).toEqual({ name: 'UNLOCK DUNE · LEVEL 30', led: 'UNLOCK DUNE • LEVEL 30' });
    expect(setFoot('water')).toEqual({ name: 'UNLOCK OCEAN · LEVEL 60', led: 'UNLOCK OCEAN • LEVEL 60' });
    expect(setFoot('void')).toEqual({ name: 'UNLOCK VOID · LEVEL 100', led: 'UNLOCK VOID • LEVEL 100' });
  });

  it('is as long as the foot it replaces, so the card keeps its one width at the same size', () => {
    // "OPEN BETA · SIGN UP NOW" is 23 characters; the foot is set to the block's width, so a line
    // of about the same length stands at about the same height
    for (const s of EARNED_SETS) expect(Math.abs(setFoot(s.id).name.length - 'OPEN BETA · SIGN UP NOW'.length)).toBeLessThanOrEqual(1);
  });
});

describe('a script carries the set', () => {
  const moment = library.moments.find((m) => {
    try {
      buildScript('flip', [m]);
      return true;
    } catch {
      return false;
    }
  })!;

  it('only when asked, and it changes nothing else about the clip', () => {
    const plain = buildScript('flip', [moment], { number: 3 });
    const dressed = buildScript('flip', [moment], { number: 3, set: 'dune' });
    expect(plain.set).toBeUndefined();
    expect(dressed.set).toBe('dune');
    const { set: _set, ...rest } = dressed;
    expect(rest).toEqual(plain);
  });

  it('does not dress a clip by its number alone: the plan decides', () => {
    expect(buildScript('flip', [moment], { number: 3 }).set).toBeUndefined();
    expect(buildScript('flip', [moment], { number: 3, set: null }).set).toBeUndefined();
  });
});

describe('the plan', () => {
  it('leaves every clip in Garden while the switch is off', () => {
    const plan = planWeek(library.moments, emptyState(), 14, '2026-12-06');
    expect(plan.clips.length).toBeGreaterThanOrEqual(7);
    expect(plan.clips.every((c) => c.set === undefined)).toBe(true);
  });

  it('with the switch on, dresses each series\' third, sixth, ninth clip', () => {
    // three weeks in a row, so every series gets past its third clip
    let state = emptyState();
    const all = [];
    for (let week = 0; week < 3; week++) {
      const plan = planWeek(library.moments, state, 14, '2026-12-06', { sets: true });
      all.push(...plan.clips);
      state = acceptPlan(state, plan.clips);
    }
    const dressed = all.filter((c) => c.set);
    expect(dressed.length).toBeGreaterThanOrEqual(3);
    for (const c of all) expect(c.set ?? null).toBe(clipSet(c.number));
    // and the choice is kept with the clip, so it looks the same after the page is opened again
    const back = parseState(JSON.parse(JSON.stringify(state)));
    expect(back.clips.map((c) => c.set ?? null)).toEqual(state.clips.map((c) => c.set ?? null));
  });

  it('drops a set it does not know from a saved plan', () => {
    const state = acceptPlan(emptyState(), planWeek(library.moments, emptyState(), 7, '2026-12-06').clips);
    const raw = JSON.parse(JSON.stringify(state)) as { clips: { set?: string }[] };
    raw.clips[0]!.set = 'sakura';
    raw.clips[1]!.set = 'void';
    const back = parseState(raw);
    expect(back.clips[0]!.set).toBeUndefined();
    expect(back.clips[1]!.set).toBe('void');
  });
});
