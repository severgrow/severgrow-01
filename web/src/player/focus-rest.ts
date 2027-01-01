// WHEN THE LESSON'S HIGHLIGHT MAY REST (2026-12-14). The loop that keeps a lesson's glow and
// pointer on their target (player/glass-surface.ts) measured the page on every frame for as long as
// the lesson waited. A frame asked for on every frame makes the page restyle every animation on
// the screen, and the measuring forces it to: on the first lesson, with a 4x slower CPU, the page
// was busy 820–950 ms of every second while the player only read. The loop now stops once what it
// measures and what it has drawn have both held still for STILL_MS, and starts again on any
// change (a new step, a page change, a touch, a resize). Pure: web/tests/focus-rest.test.ts.
//
// TIME, NOT FRAMES (desktop pass D7, 2026-12-16). The rest used to wait 20 frames: a third of a
// second at 60 a second, a seventh on a 144 Hz monitor. The glide toward a new target likewise took
// a fixed share per frame, so it ran 2.4x faster there. Both now go by the clock (glideShare).

/** How long the same reading must hold before the loop rests: a third of a second, longer than
 *  the 280 ms the glow is held for a target that leaves the page between two steps. */
export const STILL_MS = 333;
/** ...and on at least this many frames, so one slow frame never counts as stillness. */
export const STILL_MIN_FRAMES = 3;

/** One 60 Hz frame's length, the rate the glide shares were tuned at. */
const FRAME_60 = 1000 / 60;

/**
 * The share of the way to cover in a frame `dt` ms long, for a glide tuned as `share60` per frame at
 * 60 a second: the same path in the same time at 60, 120, 144 or 240 Hz, and a stalled frame
 * catches up without overshooting.
 */
export const glideShare = (share60: number, dt: number): number =>
  dt <= 0 ? 0 : share60 >= 1 ? 1 : 1 - Math.pow(1 - share60, dt / FRAME_60);

type Box = { left: number; top: number; right: number; bottom: number; polys?: { x: number; y: number }[][] | undefined };

const r = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);
const boxKey = (b: Box): string => b.polys
  ? b.polys.map((poly) => poly.map((p) => `${r(p.x)},${r(p.y)}`).join(' ')).join('|')
  : `${r(b.left)},${r(b.top)},${r(b.right)},${r(b.bottom)}`;

/**
 * One frame's reading: where the target is and where the glow is drawn, to a tenth of a pixel.
 * `null` while a missing target is still being held (that frame is never still: the hold ends).
 */
export const focusSignature = (measured: Box | null, drawn: Box | null, holding: boolean): string | null => {
  if (holding) return null;
  return `${measured ? boxKey(measured) : '-'}>${drawn ? boxKey(drawn) : '-'}`;
};

const NUMBER = /-?\d+(?:\.\d+)?/g;
/**
 * The same place? Readings are written to a tenth of a pixel, and a thing that stands still while it breathes is measured a
 * hundredth off now and then: an edge at 658.65 is written 658.6 and 658.7 in turn, for ever. One step of the last figure is
 * the same place; anything further, or anything else about the reading, is not.
 */
export const sameReading = (a: string | null, b: string | null): boolean => {
  if (a === b) return true;
  if (a === null || b === null || a.replace(NUMBER, '#') !== b.replace(NUMBER, '#')) return false;
  const was = a.match(NUMBER) ?? [], is = b.match(NUMBER) ?? [];
  return was.every((v, i) => Math.abs(Number(v) - Number(is[i])) < 0.15);
};

/** Watches the readings. `seen` (with the frame's time) answers true when the loop may rest. */
export const createStillness = (ms = STILL_MS, minFrames = STILL_MIN_FRAMES) => {
  let last: string | null = null;
  let since = 0;
  let frames = 0;
  return {
    seen(signature: string | null, now: number): boolean {
      if (signature === null || !sameReading(signature, last)) { last = signature; since = now; frames = signature === null ? 0 : 1; return false; }
      frames += 1;
      return frames >= minFrames && now - since >= ms;
    },
    wake(): void { last = null; frames = 0; },
  };
};

/**
 * THE LOOKS A RESTING LOOP STILL TAKES. A change in the page, a touch or a motion starting wakes a
 * resting loop. Two things do not announce themselves: a flight run by the browser's own animation
 * engine, and a picture that arrives late and pushes its neighbours. So after coming to rest the
 * loop measures once more after each of these waits, and wakes if its target is no longer where
 * the glow is. After the last one it asks for nothing at all until something wakes it.
 */
export const GLANCES_MS: readonly number[] = [400, 800, 1600];

/** Hands out the waits one by one, then `null`. `reset` when the loop comes to rest again. */
export const createGlances = (waits: readonly number[] = GLANCES_MS) => {
  let at = 0;
  return {
    next(): number | null { return at < waits.length ? waits[at++]! : null; },
    reset(): void { at = 0; },
  };
};

/**
 * DOES THIS PAGE EVENT WAKE A RESTING HIGHLIGHT? Almost everything does. The one thing that does
 * not: an endless DECORATIVE loop finishing its beat. Such a loop only ever ends because the idle
 * sleep ended it (ui/idle-sleep.ts, twenty seconds after the last touch, one loop after the other
 * over about six seconds), and it had been running the whole time the highlight rested, so its end
 * says nothing about the target. Each of those ends used to wake the highlight for a third of a
 * second: about 150 frames, once, on a lesson nobody was touching (measured 2026-12-14).
 */
export const wakesFocus = (type: string, animationName: string | undefined, decorative: ReadonlySet<string>): boolean =>
  !(type === 'animationend' && !!animationName && decorative.has(animationName));
