// THE SHORT COURSE — three games instead of ten lessons (owner, 2026-12-27: "see if lessons from 1-10
// levels could be contained in 3 games instead ... I had feedback that the tutorial feels long. Game
// should look very simple to start with, easy to learn and depth should be added as people go").
//
//   Game 1  the small map, about five turns: Draw, Grow, Throw, then take a tile, watch the land behind
//           it wither, and surround their home. It ends in a knock-out, the best moment the game has.
//   Game 2  the full board, about five turns: gold, the first Bloom, the first Bomb, a win on points.
//   Game 3  a real match from scratch on the full board against the gentlest bot.
//
// They are campaign levels 1, 2 and 3. Levels 4-10 stop being lessons and become the easy real games
// their boards were made for, so no number, save, account record or Seeds rule moves: level 10 is still
// the one the server pays 100 Seeds for (lessons/final.ts). What the three games leave out (Blast, the
// gold Throw pile, making your own tile stronger, Undo) is said in ONE sentence, once ever, the first
// time it can be used (`firstsBeat` in lessons.ts). The ten lessons stay in Settings → Tutorial.
//
// The data only; every rule of how a lesson speaks and points is in lessons.ts. docs/game/SHORT-COURSE.md.
import { newMatch } from '../../../src/engine/index.js';
import type { State } from '../../../src/engine/index.js';
import { campaignLevelByNumber } from '../../../src/campaign/levels.js';
import { campaignOpening } from '../../../src/campaign/play.js';
import { COURSE as C, LESSON as W } from '../../../src/strings.js';
import { shortCourseOnRoute } from '../test-route.js';
import { FINAL_LESSON, finalLessonOpening } from './final.js';
import type { Lesson } from './lessons.js';

const YOU = 0 as const;
const THEM = 1 as const;

/** How many guided games there are, and so the last level that teaches. */
export const COURSE_GAMES = 3;
/** The course's own lesson versions: a half-played old lesson never resumes into a course game. */
const VERSION = 101;

/**
 * GAME 3'S DEAL. A normal shuffle on the open board (campaign level 4's), pinned so the first real match
 * is a good one for everybody: you start, and a Bloom comes early (tests/course.test.ts holds it to that).
 */
export const FIRST_MATCH_SEED = 97003;
const firstMatch = (): State => {
  const open = campaignLevelByNumber(4);
  if (!open) throw new Error('the open board is missing');
  return newMatch(FIRST_MATCH_SEED, open.config);
};

const levelMatch = (number: number) => (): State => {
  const level = campaignLevelByNumber(number);
  if (!level) throw new Error(`campaign level ${number} is missing`);
  return campaignOpening(level);
};

/** Levels 4-10: a normal game. Nothing is lit until you wait, and it never asks you to end a turn. */
const game = (number: number): Lesson => ({
  level: number, version: VERSION, course: true, real: true, locked: false, guide: 'idle',
  intro: [], goals: [], newActions: [],
  deal: number === FINAL_LESSON.level ? finalLessonOpening : levelMatch(number),
  opponent: { bot: number === FINAL_LESSON.level ? FINAL_LESSON.botLevel : campaignLevelByNumber(number)!.botLevel as 1 },
  finish: { title: C.complete(number), line: W.wonOnPoints, learned: '', icon: '' },
});

export const COURSE: readonly Lesson[] = Object.freeze([
  {
    level: 1, version: VERSION, course: true, locked: true, guide: 'always',
    intro: ['tree', 'aim', 'first-draw', 'surround'],
    goals: [{ t: 'grow' }, { t: 'takeAny' }, { t: 'strangle' }],
    newActions: ['draw', 'grow', 'throw', 'take', 'cut', 'surround'],
    tells: ['first-grow', 'first-throw', 'take', 'withered'],
    offers: [], takes: true, ko: true,
    position: {
      seed: 97001,
      hand: [[0, 4], [1, 6], [2, 8], [3, 5], [1, 2], [0, 7], [2, 1]],
      opponent: [[0, 2], [1, 3], [3, 2], [2, 2], [3, 3], [1, 1], [0, 1]],
      // Two cards a draw: yours are pairs 1, 3, 5, 7, 9 and 11.
      deck: [[3, 7], [2, 3], [1, 1], [0, 3], [2, 6], [1, 4], [2, 2], [3, 1], [2, 5], [0, 5], [0, 1], [1, 2],
        [3, 6], [1, 7], [3, 3], [2, 1], [1, 8], [2, 7], [0, 2], [3, 2], [0, 6], [3, 8], [1, 3], [2, 3]],
      discard: [[3, 4]],
    },
    // It comes to meet you along the middle, so its second tile hangs on its first: take the first and
    // the second withers. It never takes your tiles.
    opponent: { script: { prefer: ['1,-1', '1,0', '2,-1', '1,-2'] } },
    finish: { title: W.learnedTitle(1), line: W.wonByKo, learned: C.learnedOne, icon: '✦' },
  },
  {
    level: 2, version: VERSION, course: true, locked: false, guide: 'always',
    intro: ['points', 'gold', 'bloom-cards', 'bomb'],
    goals: [{ t: 'gold', key: '0,0' }, { t: 'bloom' }, { t: 'bomb', key: '1,-1' }],
    newActions: ['bloom', 'bomb'],
    tells: ['bloomed'],
    offers: ['bloom', 'bomb'], takes: true, ko: true,
    // The cards arrive one idea a turn: gold is there on the first, the third 3 comes with your second
    // draw and the Bomb with your third (two cards a draw, theirs in between).
    position: {
      seed: 97002, radius: 3,
      rock: ['-1,-1', '1,1'],
      gold: ['0,0', '-2,0', '2,0'],
      tiles: [['-1,1', YOU, 5], ['-1,2', YOU, 4], ['1,-1', THEM, 9], ['0,-1', THEM, 4], ['2,-1', THEM, 3]],
      hand: [[0, 3], [1, 3], [0, 6], [1, 8], [2, 5], [3, 7], [2, 1]],
      opponent: [[1, 1], [2, 2], [3, 1], [0, 2], [3, 4], [2, 4], [1, 5]],
      deck: [[3, 6], [1, 2], [2, 2], [0, 5], [2, 3], [1, 7], [3, 2], [0, 2], [null, 0], [0, 4],
        [1, 1], [2, 4], [0, 9], [2, 6], [3, 3], [1, 4], [3, 8], [2, 7], [0, 1], [3, 1]],
      discard: [[0, 1]],
    },
    keepRank: 3,
    opponent: { script: { contests: true, blooms: true } },
    finish: { title: W.learnedTitle(2), line: W.wonOnPoints, learned: C.learnedTwo, icon: '✿' },
  },
  {
    level: COURSE_GAMES, version: VERSION, course: true, real: true, locked: false, guide: 'idle',
    intro: ['first-game'], goals: [], newActions: [],
    deal: firstMatch,
    opponent: { bot: 1 },
    finish: { title: W.canPlay, line: W.wonOnPoints, learned: C.learnedThree, icon: '★' },
  },
  ...[4, 5, 6, 7, 8, 9, 10].map(game),
] satisfies Lesson[]);

/** Do levels 1-10 teach in three games here? (web/src/test-route.ts holds the switch.) */
export const courseOn = (): boolean => shortCourseOnRoute();
