// THE DOT'S FACE (owner, 2026-12-31: "display should feel like opponent, referee and a fun spectator at once, ultra
// quick, helpful, fun and have personality of the dot we created"). Two eyes on the glass's own dot grid (7 rows, 27
// columns), ivory, because ivory is the Dot itself: green and red are the referee's numbers, amber is the step.
//
// Every face is a handful of finished pictures built once at import, played once at the motif rate (88 ms a frame),
// about a second long. Nothing random, nothing timed; led-flavour.ts and display-machine.ts decide when.
import { ART_MARK, registerArtMotif } from './led-cells.js';
import type { LedFace } from './led-cells.js';

const COLS = 27, ROWS = 7;
/** The left eye's first column; the right eye mirrors it about the middle of the glass. */
const LEFT = 6, RIGHT = COLS - LEFT - 5;

/** One eye: seven rows of five. The right eye is the same drawing in a mirror. */
type Eye = readonly string[];
const E = '.....';
const OPEN: Eye = [E, '.###.', '#####', '#####', '#####', '.###.', E];
const WIDE: Eye = ['.###.', '#####', '#####', '#####', '#####', '#####', '.###.'];
const SHUT: Eye = [E, E, E, '#####', E, E, E];
const NARROW: Eye = [E, E, '#####', '#####', '.###.', E, E];
const HAPPY: Eye = [E, '..#..', '.###.', '##.##', '#...#', E, E];
const WINCE: Eye = [E, '##...', '.###.', '...##', '.###.', '##...', E];
const SAD: Eye = [E, '....#', '..###', '#####', '#####', '.###.', E];

type Extra = readonly (readonly [x: number, y: number, tone: string])[];
const face = (left: Eye, right: Eye = left, dx = 0, dy = 0, extra: Extra = []): string => {
  const g = Array.from({ length: ROWS }, () => Array<string>(COLS).fill('.'));
  const put = (x: number, y: number, tone: string) => { if (y >= 0 && y < ROWS && x >= 0 && x < COLS) g[y]![x] = tone; };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < 5; x++) {
    if (left[y]![x] === '#') put(LEFT + x + dx, y + dy, 'i');
    if (right[y]![4 - x] === '#') put(RIGHT + x + dx, y + dy, 'i');
  }
  for (const [x, y, tone] of extra) put(x, y, tone);
  return ART_MARK + g.map((row) => row.join('')).join('/');
};
const held = (picture: string, frames: number): string[] => Array<string>(frames).fill(picture);
const blink = [face(NARROW), face(SHUT)];
const BLUSH: Extra = [[3, 5, 'p'], [4, 5, 'p'], [22, 5, 'p'], [23, 5, 'p']];
const drop = (y: number): Extra => [[LEFT + 1, y, 'c']];

export const FACE_FRAMES: Record<LedFace, readonly string[]> = {
  /** Its eyes follow the table while the opponent thinks: a look at the board, a blink, back. */
  look: [...blink, ...held(face(OPEN), 2), ...held(face(OPEN, OPEN, -3, -1), 4), ...held(face(OPEN, OPEN, 3, -1), 4), face(OPEN), ...blink],
  grin: [face(OPEN), face(SHUT), ...held(face(HAPPY, HAPPY, 0, 1, BLUSH), 2), ...held(face(HAPPY, HAPPY, 0, 0, BLUSH), 2), ...held(face(HAPPY, HAPPY, 0, 1, BLUSH), 2), ...held(face(HAPPY, HAPPY, 0, 0, BLUSH), 4)],
  wide: [face(OPEN), face(SHUT), ...held(face(WIDE), 5), face(SHUT), ...held(face(WIDE), 4)],
  wince: [face(OPEN), ...held(face(WINCE), 2), face(WINCE, WINCE, -1), face(WINCE, WINCE, 1), face(WINCE, WINCE, -1), ...held(face(WINCE), 5), face(NARROW)],
  smug: [face(OPEN), ...held(face(NARROW), 2), ...held(face(NARROW, NARROW, 3), 6), face(SHUT, NARROW, 3), ...held(face(NARROW, NARROW, 3), 2)],
  wink: [...held(face(OPEN), 3), ...held(face(OPEN, SHUT), 4), ...held(face(OPEN), 3), face(HAPPY), face(HAPPY)],
  tear: [face(OPEN), face(SHUT), ...held(face(SAD), 3), face(SAD, SAD, 0, 0, drop(5)), ...held(face(SAD, SAD, 0, 0, drop(6)), 2), ...held(face(SAD), 4)],
};
for (const [name, frames] of Object.entries(FACE_FRAMES)) registerArtMotif(name as LedFace, frames);
/** How long a face is on the glass, in ms: its pictures and one short hold of the last. */
export const faceDuration = (name: LedFace) => FACE_FRAMES[name].length * 88 + 120;
