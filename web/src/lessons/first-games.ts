// THE FIRST THREE GAMES, WITHOUT WORDS (owner, 2026-12-31: "Simulate and plan 1 - 3 to be staged ... 10 year old
// kid from any country should understand first 3 levels with no text"). docs/game/FIRST-GAMES.md.
//
// Every game starts from scratch, two homes on an empty board, and is quick (owner, the same evening: "should play off
// from start rather than jumping in into an existing board ... finishing kinda quick, esp lvl1 and 2").
//
//   Game 1  GROW   three turns: two calm ones, then the third 7 arrives and three tiles close round their home.
//   Game 2  CUT    four turns: gold in the middle; an 8 takes the one tile all of theirs hang on; a 9 no card beats, so a
//                  Bomb; a Bloom in the same turn. The pile runs out: a win on points.
//   Game 3  PLAN   five turns: a wall of rock with one golden gate; a 9 on top holds it; their thrown card makes a row;
//                  behind on land until a Blast and a Bloom in one turn close their home.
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

const VERSION = 203;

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
    },
  },
  {
    position: {
      seed: 98002, radius: 3, gold: ['0,0'], rules: { handSize: 5 },
      hand: [[2, 5], [3, 8], [0, 3], [1, 3], [2, 1]],
      opponent: [[2, 4], [2, 2], [3, 2], [1, 2], [0, 1]],
      deck: [[1, 4], [0, 7], [3, 1], [1, 6], [3, 4], [2, 6], [1, 5], [1, 9], [0, 5], [3, 5], [1, 1], [null, 0], [0, 4], [2, 7], [3, 3]],
      discard: [[2, 3]],
    },
    script: {
      freeThrow: true,
      you: [
        { acts: [{ t: 'grow', card: [2, 5], at: '-1,1' }], toss: [2, 1] },
        { acts: [{ t: 'grow', card: [0, 7], at: '0,0' }], toss: [1, 4] },
        { acts: [{ t: 'grow', card: [3, 8], at: '1,-1' }], toss: [1, 1] },
        { acts: [{ t: 'bomb', at: '1,-1' }, { t: 'bloom', cards: [[0, 3], [1, 3], [3, 3]], at: ['1,-1', '0,-1', '1,0'] }], toss: [3, 4] },
      ],
      them: [
        { acts: [{ t: 'grow', card: [2, 4], at: '1,-1' }], toss: [0, 1] },
        { acts: [{ t: 'bloom', cards: [[2, 2], [3, 2], [1, 2]], at: ['0,-1', '-1,0', '-1,-1'] }], toss: [3, 1] },
        { acts: [{ t: 'grow', card: [1, 9], at: '1,-1' }], toss: [0, 4] },
        { acts: [{ t: 'grow', card: [3, 5], at: '1,-2' }], toss: [0, 5] },
      ],
    },
  },
  {
    position: {
      seed: 98003, radius: 3, gold: ['0,0'],
      rock: ['-3,0', '-2,0', '-1,0', '1,0', '2,0', '3,0', '3,-3', '2,-3', '3,-2', '-3,3', '-2,3', '-3,2'],
      hand: [[2, 5], [1, 4], [0, 6], [2, 1], [1, 8], [3, 1], [0, 7]],
      opponent: [[3, 7], [2, 6], [2, 2], [3, 2], [1, 2], [0, 5], [0, 1]],
      deck: [[0, 2], [0, 9], [1, 1], [1, 6], [2, 8], [null, 0], [3, 9], [2, 4], [1, 3], [2, 3],
        [0, 4], [3, 6], [1, 7], [2, 7], [1, 9], [3, 8], [0, 3], [3, 4], [3, 5], [2, 9], [null, 0], [3, 3], [0, 8]],
      discard: [[1, 5]],
    },
    script: {
      freeThrow: true,
      you: [
        { acts: [{ t: 'grow', card: [2, 5], at: '-1,1' }], toss: [2, 1] },
        { acts: [{ t: 'grow', card: [1, 4], at: '0,0' }], toss: [3, 1] },
        { acts: [{ t: 'grow', card: [0, 9], at: '0,0' }], toss: [0, 2] },
        { from: 'discard', acts: [{ t: 'bloom', cards: [[0, 5], [0, 6], [0, 7]], at: ['0,1', '1,1', '-1,2'] }], toss: [1, 3] },
        { acts: [{ t: 'blast', at: '1,-1' }, { t: 'bloom', cards: [[1, 8], [2, 8], [3, 8]], at: ['1,-1', '1,-2', '2,-1'] }] },
      ],
      them: [
        { acts: [{ t: 'grow', card: [3, 7], at: '1,-1' }], toss: [0, 1] },
        { acts: [{ t: 'grow', card: [2, 6], at: '0,-1' }], toss: [1, 1] },
        { acts: [{ t: 'grow', card: [2, 4], at: '1,-2' }, { t: 'bloom', cards: [[2, 2], [3, 2], [1, 2]], at: ['0,-2', '-1,-1', '-2,-1'] }], toss: [0, 5] },
        { acts: [{ t: 'grow', card: [3, 5], at: '2,-1' }], toss: [0, 4] },
      ],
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
