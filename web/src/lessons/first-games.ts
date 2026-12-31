// THE FIRST THREE GAMES, WITHOUT WORDS (owner, 2026-12-31: "Simulate and plan 1 - 3 to be staged ... 10 year old
// kid from any country should understand first 3 levels with no text"). docs/game/FIRST-GAMES.md.
//
//   Game 1  GROW   two calm turns, then the third 7 arrives and three tiles close round their home.
//   Game 2  CUT    gold; they cut it off (the first loss); you cut them back; a Bomb; a Bloom and a Grow in one turn.
//                  A win on points.
//   Game 3  PLAN   a wall of rock with one golden gate, held by a weak tile: a 9 on top holds it. Their thrown card
//                  makes a row. Behind on land until a Blast and a Bloom in one turn.
// Between them they show every rule a player meets (tests/first-games.test.ts, "every rule").
//
// Data only: an authored opening and every move of both sides (lessons/staged.ts plays them, and refuses a move
// the engine would). The cards are ordered for the hand each game deals: 4, then 5, then the real 7. Bump
// VERSION with any change here, so a half-played game never resumes into a different one.
import { COURSE as C, LESSON as W } from '../../../src/strings.js';
import type { PositionSpec } from './authored.js';
import { COURSE } from './course.js';
import type { Lesson } from './lessons.js';
import type { StagedScript } from './staged.js';

const VERSION = 202;

type FirstGame = { position: PositionSpec; script: StagedScript };

export const FIRST_GAMES: readonly FirstGame[] = Object.freeze([
  {
    position: {
      seed: 98001, rules: { handSize: 4 },
      hand: [[0, 7], [1, 4], [2, 2], [1, 7]],
      opponent: [[1, 3], [3, 2], [0, 1], [1, 1]],
      deck: [[3, 5], [2, 6], [2, 4], [0, 4], [0, 3], [2, 1], [3, 1], [0, 2], [3, 7], [1, 2], [2, 3], [1, 5]],
      discard: [[3, 4]],
    },
    script: {
      you: [
        { acts: [{ t: 'grow', card: [3, 5], at: '-1,1' }], toss: [2, 2] },
        { acts: [{ t: 'grow', card: [1, 4], at: '0,0' }], toss: [0, 3] },
        { acts: [{ t: 'bloom', cards: [[0, 7], [1, 7], [3, 7]], at: ['1,-1', '1,-2', '2,-1'] }] },
      ],
      them: [
        { acts: [{ t: 'grow', card: [1, 3], at: '2,-1' }], toss: [0, 1] },
        { acts: [{ t: 'grow', card: [3, 2], at: '1,-2' }], toss: [1, 1] },
      ],
      road: ['-2,2', '-1,1', '0,0', '1,-1', '2,-2'],
    },
  },
  {
    position: {
      seed: 98002, radius: 3, gold: ['-2,0', '1,2'], rules: { handSize: 5 },
      tiles: [['-1,1', 0, 6], ['0,0', 0, 6], ['1,0', 0, 6], ['-2,1', 0, 2],
        ['1,-2', 1, 4], ['0,-1', 1, 3], ['-1,0', 1, 5], ['2,-1', 1, 9], ['2,0', 1, 4], ['1,1', 1, 3], ['0,2', 1, 2]],
      hand: [[2, 5], [3, 8], [0, 3], [1, 3], [2, 1]],
      opponent: [[1, 6], [2, 4], [0, 1], [3, 1], [1, 2]],
      deck: [[3, 4], [1, 7], [2, 2], [0, 2], [2, 6], [3, 2], [1, 1], [0, 5], [null, 0], [0, 1], [1, 5], [2, 7], [3, 3]],
      discard: [[0, 4]],
    },
    script: {
      you: [
        { acts: [{ t: 'grow', card: [2, 5], at: '-2,0' }], toss: [2, 1] },
        { acts: [{ t: 'grow', card: [3, 8], at: '0,-1' }], toss: [3, 4] },
        { acts: [{ t: 'bomb', at: '2,-1' }], toss: [3, 2] },
        { acts: [{ t: 'bloom', cards: [[0, 3], [1, 3], [3, 3]], at: ['-1,0', '-2,1', '-2,0'] }, { t: 'grow', card: [1, 7], at: '0,-2' }], toss: [0, 1] },
      ],
      them: [
        { acts: [{ t: 'grow', card: [1, 6], at: '-2,1' }], toss: [0, 1] },
        { acts: [{ t: 'grow', card: [2, 4], at: '1,2' }], toss: [3, 1] },
        { acts: [{ t: 'grow', card: [0, 5], at: '0,-2' }], toss: [1, 2] },
        { acts: [{ t: 'grow', card: [1, 5], at: '1,-1' }], toss: [1, 1] },
      ],
    },
  },
  {
    position: {
      seed: 98003, radius: 3, gold: ['0,0'],
      rock: ['-3,0', '-2,0', '-1,0', '1,0', '2,0', '3,0', '3,-3', '2,-3', '3,-2', '-3,3', '-2,3', '-3,2'],
      tiles: [['-1,1', 0, 6], ['0,0', 0, 4], ['1,-2', 1, 6], ['1,-1', 1, 7], ['2,-1', 1, 5], ['0,-1', 1, 4], ['0,-2', 1, 3], ['-1,-1', 1, 2]],
      hand: [[0, 9], [null, 0], [1, 8], [2, 8], [0, 6], [0, 7], [2, 1]],
      opponent: [[1, 6], [2, 4], [0, 1], [3, 1], [1, 2], [2, 3], [0, 5]],
      deck: [[1, 3], [3, 2], [1, 4], [2, 2], [null, 0], [1, 1], [0, 2], [0, 3], [3, 5], [3, 8], [1, 5], [2, 5]],
      discard: [[3, 4]],
    },
    script: {
      you: [
        { acts: [{ t: 'grow', card: [0, 9], at: '0,0' }], toss: [2, 1] },
        { from: 'discard', acts: [{ t: 'bloom', cards: [[0, 5], [0, 6], [0, 7]], at: ['0,1', '1,1', '-1,2'] }], toss: [3, 2] },
        { acts: [{ t: 'blast', at: '1,-1' }, { t: 'bloom', cards: [[1, 8], [2, 8], [3, 8]], at: ['1,-1', '1,-2', '2,-1'] }] },
      ],
      them: [
        { acts: [{ t: 'grow', card: [2, 4], at: '-2,-1' }], toss: [0, 5] },
        { acts: [{ t: 'grow', card: [1, 6], at: '3,-1' }], toss: [0, 1] },
      ],
      road: ['-1,1', '0,0', '1,-1', '2,-2'],
    },
  },
]);

const staged = (n: number, finish: Lesson['finish']): Lesson => ({
  level: n, version: VERSION, course: true, locked: true, guide: 'always', intro: [], goals: [], newActions: [],
  ...FIRST_GAMES[n - 1]!, opponent: { script: {} }, offers: ['bloom', 'bomb', 'blast'], takes: true, ko: true, finish,
});

/** Who waits in levels 4-10. Gentler than the boards' own bots, and one step at a time (measured, FIRST-GAMES.md). */
const BOTS: Readonly<Record<number, 1 | 2>> = Object.freeze({ 4: 1, 5: 1, 6: 1, 7: 1, 8: 2, 9: 2 });

/** Levels 1-10 of the new start: three staged games, then the easy real ones. */
export const FIRST_COURSE: readonly Lesson[] = Object.freeze([
  staged(1, { title: W.learnedTitle(1), line: W.wonByKo, learned: C.learnedOne, icon: '✦' }),
  staged(2, { title: W.learnedTitle(2), line: W.wonOnPoints, learned: C.learnedTwo, icon: '✿' }),
  staged(3, { title: W.canPlay, line: W.wonByKo, learned: C.learnedThree, icon: '★' }),
  // (level 10 keeps its bot and its exact opening: it is the match the server checks for the 100 Seeds)
  ...COURSE.filter((l) => l.level > 3).map((l): Lesson => ({ ...l, quick: true, opponent: BOTS[l.level] ? { bot: BOTS[l.level]! } : l.opponent })),
]);
