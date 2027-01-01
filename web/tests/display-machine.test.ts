import { FIGHT_PRIORITY } from '../src/face-down/words.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISPLAY_MIN_DWELL_MS, LESSON_MIN_DWELL_MS, DisplayMachine, type DisplayFrame } from '../src/player/display-machine.js';
import { ledMessageWidth, ledStaticMessage } from '../src/player/led-cells.js';
import { FLAVOUR_POOLS, FlavourDeck, flavourGate } from '../src/player/led-flavour.js';
import { faceDuration } from '../src/player/led-face.js';

/** A key the reproducible gate lets through, so flavour tests are not flaky. */
const firingKey = (seed: string) => {
  for (let i = 0; i < 500; i++) { const key = `${seed}:${i}`; if (flavourGate(key)) return key; }
  throw new Error('no flavour-firing key found');
};

/** …and one that starts a game with a line, or with a face. */
const reactionKey = (want: 'line' | 'face') => {
  for (let i = 0; i < 500; i++) {
    const key = `${want}:${i}`, got = new FlavourDeck().draw('test', { lines: ['X'], tone: 'ivory', face: 'grin' }, key);
    if (got && ('face' in got) === (want === 'face')) return key;
  }
  throw new Error('none found');
};

const isStep = (text: string | undefined) =>
  text === 'THROW!' || text === 'THROW' || text === 'DRAW!' || text === 'DRAW' ||
  text === 'GROW!' || text === 'GROW';

describe('match display state', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('rests on the authoritative score and finishes a play event before the next step word', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 27, 12);
    expect(frames.at(-1)).toMatchObject({ text: '27:12', mode: 'score' });
    // Let the opening score complete its 1s dwell before the play flash.
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    sign.event({ message: '+3', mode: 'green', priority: 80, duration: 950 });
    sign.score(30, 12);
    sign.phase('THROW!');
    expect(frames.at(-1)).toMatchObject({ text: '+3', mode: 'green' });
    // Event duration floors to 1s; pending step waits for that dwell.
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 1);
    expect(frames.at(-1)).toMatchObject({ text: '+3', mode: 'green' });
    vi.advanceTimersByTime(1);
    // Score beat may land first, then the queued step word (personality may drop !).
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(isStep(frames.at(-1)?.text)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(frames.at(-1)).toMatchObject({ text: '30:12', mode: 'score' });
    vi.advanceTimersByTime(2200);
    expect(frames.at(-1)?.pulse || frames.at(-1)?.alarm).toBe(true);
    // Sticky: keeps the step word until the player starts the next move.
    vi.advanceTimersByTime(5000);
    expect(frames.at(-1)?.alarm).toBe(true);
    expect(isStep(frames.at(-1)?.text)).toBe(true);
  });

  it('announces DRAW on reset, then returns to score and idles with the step word', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 4, 3);
    expect(frames.at(-1)?.text === 'DRAW!' || frames.at(-1)?.text === 'DRAW').toBe(true);
    vi.advanceTimersByTime(2000);
    expect(frames.at(-1)).toMatchObject({ text: '4:3', mode: 'score' });
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    sign.event({ message: '+2', priority: 40, duration: 1000 });
    expect(frames.at(-1)?.text).toBe('+2');
    sign.event({ message: '-7', priority: 90, duration: 1300, mode: 'red' });
    // '-7' waits out +2's dwell.
    expect(frames.at(-1)?.text).toBe('+2');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)?.text).toBe('-7');
    sign.event({ message: 'COMBO READY', priority: 10, duration: 500 });
    expect(frames.at(-1)?.text).toBe('-7'); // lower priority ignored
    // A play fact holds for its own duration, floored by the display dwell (1 s in normal play;
    // a LESSON message gets the longer 2 s floor).
    vi.advanceTimersByTime(1300);
    expect(frames.at(-1)).toMatchObject({ text: '4:3', mode: 'score' });
    vi.advanceTimersByTime(2200);
    expect(frames.at(-1)?.pulse || frames.at(-1)?.alarm).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(frames.at(-1)?.alarm).toBe(true);
    expect(frames.at(-1)?.text === 'DRAW!' || frames.at(-1)?.text === 'DRAW').toBe(true);
  });

  it('clears an old result and its timers when a new match begins', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 20, 19);
    sign.event({ message: 'LOSS', priority: 100, duration: 1500 });
    sign.reset('DRAW!', 0, 0);
    vi.advanceTimersByTime(2500);
    expect(frames.at(-1)).toMatchObject({ text: '0:0', mode: 'score' });
  });

  it('keeps idle urgency through fidget taps; a drag hold clears it', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('THROW!', 5, 7);
    vi.advanceTimersByTime(2000); // finish step announcement
    vi.advanceTimersByTime(2200);
    expect(frames.at(-1)?.alarm).toBe(true);
    sign.interact(); // pointer fidget must not dismiss sticky urgency
    expect(frames.at(-1)?.alarm).toBe(true);
    sign.hold('THROW', 'red');
    // Real move start drops the alarm immediately; hold word respects 1s dwell.
    expect(frames.at(-1)?.alarm).toBeFalsy();
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ text: 'THROW', mode: 'red' });
  });

  it('paints an immediate hold on the same frame, without waiting out the dwell', () => {
    // The in-game replay's REPLAY sign (owner, 2026-10-25): the board starts moving on the click
    // frame, so the sign must be on the glass then — not 852 ms later behind a step cue's dwell.
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 27, 12);
    expect(frames.at(-1)).toMatchObject({ text: '27:12', mode: 'score' });
    // No time advanced: the score still owns ~1 s of dwell.
    sign.hold('REPLAY', 'amber', { immediate: true });
    expect(frames.at(-1)).toMatchObject({ text: 'REPLAY', mode: 'amber' });
    // A later frame for the same action still keeps its own dwell (the hold is not sticky).
    sign.release();
    expect(frames.at(-1)).toMatchObject({ text: 'REPLAY', mode: 'amber' });
  });

  it('keeps idle urgency sticky like tutorial — not cleared by blank beats or the dwell queue', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 2, 2);
    vi.advanceTimersByTime(2000);
    vi.advanceTimersByTime(2200);
    expect(frames.at(-1)?.alarm).toBe(true);
    const urgent = frames.at(-1)?.text;
    // Fidget + score chatter must not replace the blinking move cue.
    sign.interact();
    sign.score(3, 2);
    sign.interact();
    expect(frames.at(-1)?.alarm).toBe(true);
    expect(frames.at(-1)?.text).toBe(urgent);
    vi.advanceTimersByTime(5000);
    expect(frames.at(-1)?.alarm).toBe(true);
    expect(frames.at(-1)?.text).toBe(urgent);
  });

  it('holds every result at least 1s in normal play; the next message queues', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 0, 0);
    expect(frames.at(-1)?.text).toBe('0:0');
    sign.event({ message: 'A', priority: 50, duration: 1000 });
    // The score is what the glass reads when nothing is said: it holds nothing up (owner, 2027-01-01).
    expect(frames.at(-1)?.text).toBe('A');
    // Higher priority replace is requested immediately, but paint waits out the dwell.
    sign.event({ message: 'B', priority: 90, duration: 1000 });
    expect(frames.at(-1)?.text).toBe('A');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 1);
    expect(frames.at(-1)?.text).toBe('A');
    vi.advanceTimersByTime(1);
    expect(frames.at(-1)?.text).toBe('B');
  });

  it('lets the same message keep blinking without waiting on the dwell queue', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 1, 0);
    const shown = frames.at(-1)?.text;
    expect(shown === 'DRAW!' || shown === 'DRAW').toBe(true);
    vi.advanceTimersByTime(400);
    // End-of-hold pulse is a same-message presentation change — applies immediately.
    vi.advanceTimersByTime(1600);
    const pulsed = frames.find(f => f.text === shown && f.pulse);
    expect(pulsed).toBeTruthy();
  });

  it('lands the informative token first and lets flavour only follow it', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 9, 10);
    vi.advanceTimersByTime(2000);
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS); // score dwell before the cut flash
    sign.event({
      message: 'CUT+4', priority: 90, duration: 900, mode: 'green', key: reactionKey('line'),
      flavour: { kind: 'test', pool: { lines: ['NICE ONE. REALLY'], tone: 'ivory', face: 'grin' } }, accent: 'cut',
    });
    expect(frames.at(-1)).toMatchObject({ text: 'CUT+4', mode: 'green', flash: 'cut' });
    // Fact floors to 1s, then ONE reaction (owner, 2026-12-31: "ultra quick"): a face or a line, and a line comes in
    // beats, every one whole on the glass and there for its second.
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    for (const beat of ['NICE', 'ONE.', 'REALLY']) {
      expect(frames.at(-1)).toMatchObject({ text: beat, mode: 'ivory' });
      vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    }
    expect(frames.at(-1)).toMatchObject({ text: '9:10', mode: 'score' });
  });

  it('a face is the whole reaction: one second of eyes, then the score', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 9, 10);
    vi.advanceTimersByTime(3000);
    sign.event({ message: 'CUT 4', priority: 90, duration: 900, mode: 'green', key: reactionKey('face'), flavour: { kind: 'test', pool: { lines: ['NICE'], tone: 'ivory', face: 'grin' } } });
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ motif: 'grin', mode: 'ivory' });
    vi.advanceTimersByTime(faceDuration('grin'));
    expect(frames.at(-1)).toMatchObject({ text: '9:10', mode: 'score' });
    expect(frames.some((f) => f.text === 'NICE')).toBe(false);
  });

  it('looks up at the table now and then while the opponent thinks, and never holds a fact up', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 0, 0);
    vi.advanceTimersByTime(4000);
    const looksIn = (wait: number) => { const from = frames.length; sign.setAmbient('WAIT'); vi.advanceTimersByTime(wait); const got = frames.slice(from).some((f) => f.motif === 'look'); return got; };
    let looks = 0, first = true;
    for (let turn = 0; turn < 30; turn++) {
      const got = looksIn(6000);
      if (first) expect(got, 'never on the first wait').toBe(false);
      first = false;
      if (got) looks++;
      expect(frames.at(-1), 'then the steady WAIT').toMatchObject({ text: 'WAIT', ambient: true });
      sign.setAmbient(null);
      vi.advanceTimersByTime(1500);
    }
    expect(looks).toBe(3);
    // your own last fact is still on the glass when the wait begins: the look comes after it, not never
    sign.reset('DRAW!', 0, 0);
    vi.advanceTimersByTime(4000);
    for (let i = 0; i < 2; i++) { expect(looksIn(4000)).toBe(false); sign.setAmbient(null); vi.advanceTimersByTime(1500); }
    sign.event({ message: '+3', priority: 40, duration: 900, mode: 'green' });
    expect(looksIn(5000)).toBe(true);
    sign.setAmbient(null); vi.advanceTimersByTime(1500);
    // a fact lands on it at once
    sign.reset('DRAW!', 0, 0);
    vi.advanceTimersByTime(4000);
    for (let turn = 0; turn < 12; turn++) {
      sign.setAmbient('WAIT');
      for (let t = 0; t < 12 && frames.at(-1)?.motif !== 'look'; t++) vi.advanceTimersByTime(100);
      if (frames.at(-1)?.motif === 'look') break;
      vi.advanceTimersByTime(4000); sign.setAmbient(null); vi.advanceTimersByTime(1500);
    }
    expect(frames.at(-1)?.motif).toBe('look');
    sign.event({ message: 'CUT-5', priority: 90, duration: 1050, mode: 'red' });
    expect(frames.at(-1)?.text).toBe('CUT-5');
  });

  it('holds a steady dim WAIT while the opponent thinks, and a real message still wins', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('WAIT', 0, 0);
    sign.setAmbient('WAIT');
    // The score is already on the glass: the state word takes it at the dwell boundary (never in
    // front of a word still inside its 1 s floor).
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', ambient: true });
    // Steady: no blank beat, no idle alarm, no score after any timer.
    vi.advanceTimersByTime(30_000);
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', ambient: true });
    expect(frames.some((f) => f.alarm), 'a state word never blinks').toBe(false);
    // An action message paints over it and the steady word comes back when the message ends.
    sign.event({ message: 'CUT+3', priority: 90, duration: 900, mode: 'red' });
    expect(frames.at(-1)?.text).toBe('CUT+3');
    vi.advanceTimersByTime(2000);
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', ambient: true });
    // Leaving their turn clears it and the score returns.
    sign.setAmbient(null);
    expect(frames.at(-1)).toMatchObject({ text: '0:0', mode: 'score' });
  });

  it('passes a waiting pulse through to the frame', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 1, 2);
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    sign.event({ message: 'WAIT', priority: 20, duration: 1050, mode: 'red', pulse: true });
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', pulse: true });
  });

  it('shows a blank beat when there is no useful step word', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 0, 0);
    vi.advanceTimersByTime(2500);
    expect(frames.at(-1)).toMatchObject({ text: '', mode: 'score' });
    vi.advanceTimersByTime(2000);
    expect(frames.at(-1)).toMatchObject({ text: '0:0', mode: 'score' });
    sign.interact();
    expect(frames.at(-1)).toMatchObject({ text: '0:0', mode: 'score' });
  });

  it('blinks the step word in the last stretch of its hold', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 1, 1);
    const shown = frames.at(-1)?.text;
    expect(shown === 'GROW!' || shown === 'GROW').toBe(true);
    vi.advanceTimersByTime(1500);
    expect(frames.at(-1)?.pulse).toBe(true);
    vi.advanceTimersByTime(500);
    expect(frames.at(-1)).toMatchObject({ text: '1:1', mode: 'score' });
  });

  it('scales step holds with the Speed factor but never under the 1s dwell', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame), () => 0.5);
    sign.reset('DRAW!', 1, 0);
    // Fast scale would be ~800–1000ms; visual + logical floor keeps amber through 999ms.
    vi.advanceTimersByTime(999);
    expect(frames.at(-1)?.mode).toBe('amber');
    vi.advanceTimersByTime(1100);
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
  });

  it('an instruction goes the moment its step is done: SKIP gives way to THROW! at once (owner, 2027-01-01)', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 3, 1);
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    // Cockpit used to flash SKIP when the skip control appeared after a grow.
    sign.hint('SKIP');
    expect(frames.at(-1)?.text).toBe('SKIP');
    // EndAct → throw while SKIP is still holding.
    sign.phase('THROW!');
    expect(frames.at(-1)?.text === 'THROW!' || frames.at(-1)?.text === 'THROW').toBe(true);
    // Must not return to SKIP after THROW has landed.
    const afterThrow = frames.findIndex(f => f.text === 'THROW!' || f.text === 'THROW');
    expect(afterThrow).toBeGreaterThanOrEqual(0);
    vi.advanceTimersByTime(5000);
    expect(frames.slice(afterThrow).every(f => f.text !== 'SKIP' && f.text !== 'SKIP?')).toBe(true);
  });
});

it('keeps compact readouts legible at full dot size', () => {
  for (const message of ['GROW OR SKIP', 'GROW!', 'THROW!', 'DRAW!', 'SKIP?', 'BLOOM READY', 'BLOOM +4', 'YOU 30 • 12 OPP', 'YOU 120 • 4 OPP', 'CUT -7', 'TURN +5', 'OPPONENT TURN', 'YOU WIN', 'OPP WINS']) {
    expect(ledMessageWidth(ledStaticMessage(message)), message).toBeLessThan(76);
  }
});

describe('cockpit flavour stays sparse and never repeats', () => {
  it('fires on roughly one eligible moment in three, reproducibly (owner, 2026-12-31: more character; it was one in seven)', () => {
    let fired = 0;
    for (let i = 0; i < 4000; i++) if (flavourGate(`seed:${i}`)) fired++;
    expect(fired / 4000).toBeGreaterThan(0.25);
    expect(fired / 4000).toBeLessThan(0.35);
    expect(flavourGate('same:key')).toBe(flavourGate('same:key'));
  });

  it('never speaks twice in a row for the same kind, but another kind may follow', () => {
    const deck = new FlavourDeck();
    const pool = FLAVOUR_POOLS['bloom'];
    const key = firingKey('repeat');
    expect(deck.draw('bloom', pool, key)).not.toBeNull();
    expect(deck.draw('bloom', pool, key)).toBeNull();
    expect(deck.draw('cut-theirs', pool, key)).not.toBeNull();
  });

  it('shows every line before any line returns, and dodges the last line on refill', () => {
    const deck = new FlavourDeck();
    const pool = FLAVOUR_POOLS['bloom'];
    const first = pool.lines.map(() => deck.pick('bloom', pool));
    expect(first.every(Boolean)).toBe(true);
    expect(new Set(first).size).toBe(pool.lines.length);
    expect(deck.pick('bloom', pool)).not.toBe(first.at(-1));
  });

  it('starts fresh on a new match', () => {
    const deck = new FlavourDeck();
    const pool = FLAVOUR_POOLS['bloom'];
    expect(deck.draw('bloom', pool, firingKey('a'))).not.toBeNull();
    deck.reset();
    expect(deck.draw('bloom', pool, firingKey('a'))).not.toBeNull();
  });
});

describe('quiet sign (a lesson message is on screen)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps the score and real play facts, drops its own step words and hints, but still wakes on idle', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 1, 0);
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    sign.setQuiet(true);
    // The word already on the sign finishes its dwell, then the score takes over.
    vi.advanceTimersByTime(LESSON_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
    const before = frames.length;
    sign.phase('GROW!');
    sign.hint('CANCEL');
    sign.event({ message: 'WAIT', mode: 'red', priority: 20, duration: 1050 });
    // Quiet drops its own step words and hints...
    expect(frames.slice(before).every((f) => f.mode !== 'red' || f.text !== 'WAIT')).toBe(true);
    // ...but an idle player must bring the sign back to life (owner, 2026-10-21: a sign that stayed
    // dark for a whole level read as broken). It blinks the step word, in amber.
    vi.advanceTimersByTime(20000);
    const sleepy = frames.slice(before);
    expect(sleepy.some((f) => f.alarm === true), 'the idle alarm comes back in a lesson').toBe(true);
    // The word it blinks is the CURRENT phase (the test moved it to GROW before going idle).
    expect(sleepy.some((f) => f.text === 'GROW' || f.text === 'GROW!'), 'it blinks the step word').toBe(true);
    // A real result still shows (a play fact, a wrong-tap answer).
    sign.event({ message: '+3', mode: 'green', priority: 40, duration: 950 });
    expect(frames.at(-1)).toMatchObject({ text: '+3' });
    vi.advanceTimersByTime(3000);
    expect(frames.at(-1)).toMatchObject({ mode: 'score' });
    // Back to normal: the step word shows again.
    sign.setQuiet(false);
    sign.phase('THROW!');
    vi.advanceTimersByTime(3000);
    expect(frames.some((f, i) => i >= before && isStep(f.text))).toBe(true);
  });

  it('drops an idle step word the moment the step moves on, as normal play does', () => {
    // The 3 s reading floor makes the idle wake near-certain before a lesson player acts: DRAW!
    // starts blinking while they read, they draw, and the sign must not keep saying DRAW!.
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 1, 0);
    sign.setQuiet(true);
    vi.advanceTimersByTime(20000);
    expect(frames.at(-1)).toMatchObject({ alarm: true });
    expect(frames.at(-1)?.text.replace(/!$/, '')).toBe('DRAW');
    sign.phase('GROW!');
    expect(frames.at(-1)?.text.replace(/!$/, ''), 'the stale DRAW is gone at once').not.toBe('DRAW');
    expect(frames.at(-1)?.alarm, 'and it no longer blinks').toBeFalsy();
    // Idle again, and the sign wakes on the CURRENT step.
    vi.advanceTimersByTime(20000);
    const woke = frames.filter((f) => f.alarm).at(-1);
    expect(woke?.text.replace(/!$/, '')).toBe('GROW');
  });
});

describe('the sign can hold the score (the lesson that teaches it)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('shows the score at once, over a word still playing, until released', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 1, 0);
    vi.advanceTimersByTime(3 * DISPLAY_MIN_DWELL_MS);
    sign.event({ message: 'LEAD', mode: 'green', priority: 75, duration: 1500 });
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ text: 'LEAD' });
    sign.holdScore();
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
    // A score update during the hold shows at once.
    sign.score(2, 0);
    expect(frames.at(-1)).toMatchObject({ text: '2:0', mode: 'score' });
    sign.score(1, 0);
    // A result arriving during the hold (it lands just after the move) does not replace it.
    sign.event({ message: 'LEAD', mode: 'green', priority: 75, duration: 1500 });
    vi.advanceTimersByTime(20000);
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
    sign.release();
    sign.phase('THROW!');
    vi.advanceTimersByTime(3000);
    expect(frames.some((f) => f.text?.startsWith('THROW'))).toBe(true);
  });
});

describe('the lesson action line owns the sign (levels 1-10)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  // Owner, 2026-10-20: "in lessons 1-10 the display must ALWAYS prioritise the ACTION". The score
  // is only what is left when there is nothing to do, so an action line never queues behind it.
  it('paints the action line at once, even when the score has just landed', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 2, 1);
    sign.setQuiet(true);
    vi.advanceTimersByTime(LESSON_MIN_DWELL_MS); // the step word ends and the score lands now
    expect(frames.at(-1)).toMatchObject({ mode: 'score' });
    sign.hold('TAP DRAW PILE');
    expect(frames.at(-1)).toMatchObject({ text: 'TAP DRAW PILE' });
  });

  it('a lesson message holds 2 s, while normal play keeps 1 s', () => {
    // Owner (2026-10-20): a teaching line must never change faster than 2 s. Normal play keeps the
    // 1 s floor, because there the sign is a live scoreboard and a longer floor feels sluggish.
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('DRAW!', 1, 0);
    sign.setQuiet(true);
    // 1 s in: the step word is still up, because a lesson waits 2 s.
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)?.text).toBe('DRAW!');
    // 2 s in: it has handed over to the score.
    vi.advanceTimersByTime(LESSON_MIN_DWELL_MS - DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ mode: 'score' });
  });

  it('outside a lesson a drag word lands at once over the score, and waits only for a result', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 2, 1);
    expect(frames.at(-1)?.text).toBe('2:1');
    sign.hold('DRAW');
    expect(frames.at(-1)?.text).toBe('DRAW');
    sign.release();
    sign.event({ message: '+4', priority: 70, duration: 900 });
    sign.hold('THROW');
    expect(frames.at(-1)?.text).toBe('+4');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)?.text).toBe('THROW');
  });
});

describe('no word outlives its step (the 2026-11-20 "GROW 1" throw bug)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps a STEP word that was queued when an event lands — the throw cue is not swallowed', () => {
    // The owner saw GROW 1 during a throw. Two things had to be true: the cockpit named the held
    // move in the Throw step (fixed in smart-cockpit.ts), and the THROW! cue — already queued behind
    // the Grow word's 1 s floor — was dropped by the hint's clearDwellQueue, so the step never said
    // what it was. A queued step word must survive any event.
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 3, 1);
    sign.phase('THROW!');          // queued: the Grow word is still inside its dwell
    sign.hint('CLEAR');           // a hint lands while THROW! waits
    vi.advanceTimersByTime(5000);
    expect(frames.some((f) => f.text === 'THROW!' || f.text === 'THROW'), 'THROW! still lands').toBe(true);
    // …and it lands AFTER the Grow word, never before it (the 1s floor still holds).
    const throwAt = frames.findIndex((f) => f.text === 'THROW!' || f.text === 'THROW');
    const growAt = frames.findIndex((f) => f.text === 'GROW!' || f.text === 'GROW');
    expect(throwAt).toBeGreaterThan(growAt);
  });

  it('says the new step word when a drag hold ends after the step moved on', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW!', 2, 2);
    vi.advanceTimersByTime(2500);           // the grow cue finishes, the score rests
    sign.hold('PLACE');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
    expect(frames.at(-1)).toMatchObject({ text: 'PLACE' });
    sign.phase('THROW!');                   // the move committed while the word was held
    sign.release();
    vi.advanceTimersByTime(3000);
    expect(frames.some((f) => f.text === 'THROW!' || f.text === 'THROW')).toBe(true);
  });

  it('the steady state word lands on the resting face at once but never cuts a result short', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('GROW OR SKIP', 1, 0);
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
    sign.setAmbient('WAIT');
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', ambient: true });
    sign.setAmbient(null);
    expect(frames.at(-1)).toMatchObject({ text: '1:0', mode: 'score' });
    sign.event({ message: 'CUT 4', priority: 88, duration: 1050 });
    vi.advanceTimersByTime(200);
    sign.setAmbient('WAIT');                // their turn begins, mid-message
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 201);
    expect(frames.at(-1), 'the result keeps its floor').toMatchObject({ text: 'CUT 4' });
    vi.advanceTimersByTime(200);
    expect(frames.at(-1)).toMatchObject({ text: 'WAIT', ambient: true });
  });

  it('PASS is a step cue: announced for an empty Grow step and held for the full floor', () => {
    const frames: DisplayFrame[] = [];
    const sign = new DisplayMachine(frame => frames.push(frame));
    sign.reset('PASS', 4, 6);
    expect(frames.at(-1)?.text).toBe('PASS');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 1);
    expect(frames.at(-1)?.text).toBe('PASS');
    vi.advanceTimersByTime(2500);
    expect(frames.at(-1)).toMatchObject({ text: '4:6', mode: 'score' });
    // A step that moves on retires it at the dwell boundary, like every other cue.
    sign.phase('PASS');
    vi.advanceTimersByTime(2500);
    sign.phase('THROW!');
    vi.advanceTimersByTime(3000);
    expect(frames.some((f) => f.text === 'THROW!' || f.text === 'THROW')).toBe(true);
    expect(frames.at(-1)?.text).not.toBe('PASS');
  });

  it('a why-answer (ROCK/LINK/PICK/NO/DRAW) holds the full floor', () => {
    for (const answer of ['ROCK', 'LINK', 'PICK', 'NO', 'DRAW']) {
      const frames: DisplayFrame[] = [];
      const sign = new DisplayMachine(frame => frames.push(frame));
      sign.reset('GROW OR SKIP', 0, 0);
      vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS);
      sign.event({ message: answer, priority: 40, duration: 1700 });
      expect(frames.at(-1)?.text, answer).toBe(answer);
      vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 1);
      expect(frames.at(-1)?.text, answer).toBe(answer);
    }
  });
});

describe('a fight\'s result keeps its place (Face Down)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const rig = () => { const seen: string[] = []; return { seen, machine: new DisplayMachine((frame) => seen.push(frame.text)) }; };
  const fight = (message: string) => ({ message, priority: FIGHT_PRIORITY, duration: 1100, mode: 'green' as const, keep: true as const });
  it('two fights in one Bloom are both shown, a second each, before the Bloom\'s own sum', () => {
    const { machine, seen } = rig();
    machine.event(fight('6>4'));
    vi.advanceTimersByTime(700);
    machine.event(fight('6<8'));
    vi.advanceTimersByTime(100); // a slow phone: the first line has not had its second yet
    machine.event({ message: '+2', priority: 80, duration: 1000, mode: 'green' });
    vi.advanceTimersByTime(199);
    expect(seen.at(-1)).toBe('6>4');
    vi.advanceTimersByTime(1);
    expect(seen.at(-1)).toBe('6<8');
    vi.advanceTimersByTime(999);
    expect(seen.at(-1)).toBe('6<8');
    vi.advanceTimersByTime(1);
    expect(seen.at(-1)).toBe('+2');
  });
  it('a fight that comes while the Bloom\'s sum is on the sign is shown after it, never thrown away', () => {
    const { machine, seen } = rig();
    machine.event({ message: '+2', priority: 80, duration: 1000, mode: 'green' });
    vi.advanceTimersByTime(300);
    machine.event({ ...fight('7>1'), priority: FIGHT_PRIORITY });
    vi.advanceTimersByTime(400);
    machine.event({ ...fight('7<9'), priority: FIGHT_PRIORITY });
    vi.advanceTimersByTime(3000);
    expect(seen.filter((t) => /^(\+2|7)/.test(t))).toEqual(['+2', '7>1', '7<9']);
  });
  it('an ordinary message still gives way, and a word held by a drag comes before a waiting fight', () => {
    const { machine, seen } = rig();
    machine.event({ message: 'A', priority: 60, duration: 1000 });
    machine.event({ message: 'B', priority: 60, duration: 1000 });
    machine.event({ message: 'C', priority: 60, duration: 1000 });
    vi.advanceTimersByTime(1000);
    expect(seen).not.toContain('B');
    machine.event(fight('5=5'));
    machine.hold('GROW 3');
    vi.advanceTimersByTime(1000);
    expect(seen.at(-1)).toBe('GROW 3');
    expect(seen).not.toContain('5=5');
  });
});

describe('what has been done is not asked for any more (owner, 2027-01-01)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const table = () => { const frames: DisplayFrame[] = [], sign = new DisplayMachine((f) => frames.push(f)); return { sign, now: () => frames.at(-1)!.text, since: (n = 0) => frames.slice(n).map((f) => f.text), count: () => frames.length }; };

  it('"if shows throw and player throws the display changes the same second": THROW! gives way in that very moment', () => {
    const { sign, now } = table();
    sign.reset('GROW!', 2, 1);
    sign.phase('THROW!');
    expect(now()).toMatch(/^THROW/);
    vi.advanceTimersByTime(120);            // thrown at once
    sign.setAmbient('WAIT'); sign.phase('WAIT');
    expect(now()).toBe('WAIT');
    vi.advanceTimersByTime(8000);
    expect(now()).toBe('WAIT');
  });
  it('a blinking reminder, a drag word and a hint go with their step too', () => {
    const { sign, now } = table();
    sign.reset('DRAW!');
    vi.advanceTimersByTime(7000);           // the long wait: it blinks
    sign.phase('GROW!');
    expect(now()).toMatch(/^GROW/);
    sign.hint('GROW 7');
    expect(now()).toBe('GROW 7');
    sign.phase('THROW!');
    expect(now()).toMatch(/^THROW/);
  });
  it('a result stays its second, and the step that came meanwhile follows it with nothing in between', () => {
    const { sign, now, since, count } = table();
    sign.reset('GROW!', 2, 1);
    sign.event({ message: '+4', priority: 70, duration: 900 });
    const from = count();
    sign.phase('THROW!');
    vi.advanceTimersByTime(DISPLAY_MIN_DWELL_MS - 1);
    expect(now()).toBe('+4');
    vi.advanceTimersByTime(60);
    expect(since(from).filter((t) => t !== '+4')[0]).toMatch(/^THROW/);
  });
  it('my turn begins as WAIT, YOUR TURN, DRAW!: no score in between, no blink; a quick hand gets GROW! at once', () => {
    const { sign, now, since, count } = table();
    sign.reset('THROW!', 2, 1);
    sign.setAmbient('WAIT'); sign.phase('WAIT');
    vi.advanceTimersByTime(3000);
    const from = count();
    sign.setAmbient(null); sign.phase('DRAW!'); sign.turn();   // one and the same redraw of the page
    expect(now()).toBe('YOUR TURN');
    vi.advanceTimersByTime(1400);
    expect(now()).toMatch(/^DRAW/);
    const said = since(from);
    expect(said.slice(said.indexOf('YOUR TURN')).filter((t) => /:/.test(t))).toEqual([]);

    sign.phase('GROW!'); sign.phase('THROW!'); sign.setAmbient('WAIT'); sign.phase('WAIT');
    vi.advanceTimersByTime(2000);
    sign.setAmbient(null); sign.phase('DRAW!'); sign.turn();
    vi.advanceTimersByTime(150);
    sign.phase('GROW!');
    expect(now()).toMatch(/^GROW/);
  });
});
