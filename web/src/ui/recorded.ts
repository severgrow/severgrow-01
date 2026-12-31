// THE RECORDED SOUNDS (owner, 2026-11-05), NARROWED (owner, later the same day: "The sounds sound too
// real ... We need to narrow down all to nice click and taps ... It's okay if the sounds are a bit
// repetitive. There is too much going on now ... We're keeping only short pleasant taps and rings
// and drops, never play 2 at once, add some effect on turn glass to sound better"; "don't rotate -
// group - and certain type of buttons should always make a similar sound ... not variety").
//
// So the game plays a small FIXED PALETTE of the owner's own takes (art/sounds/sfx/):
//   * one take per group, always the same take, no pitch wobble (a Bloom's cards and the Seeds count
//     still step up in pitch: that is a count, not variety);
//   * short ones only: no velcro, no zip, no gritty, no long metal, no slides; the synth stabs are
//     out for now (their files are in git history);
//   * ONE SOUND PER LAYER: a new sound takes over from the one ringing on its own layer or a quieter
//     one, with a release; a big sound is never stopped by a small one (see `RELEASE`).
//     Two that land in the same instant (a Bloom card and its tile) keep the more important one;
//   * the turn ring is warm and soft: low-passed, a touch lower, a short room tail, only on YOUR turn.
// Only the palette's takes are fetched (about 25 small files); the key takes decode before the first
// tap (see `warm`), so even that tap is a recording. MP3's silent lead-in is skipped per take.

import { followSemis } from '../../../src/music/place.js';

/**
 * Where the takes are served, relative to the page (works at the root and at /test/).
 *
 * PHASE 3 (owner, 2026-12-01: "the growing still uses the awful velcro sound ... beautiful sounds
 * only"): the game no longer plays the raw recordings. Every file it plays is rendered by the sound
 * foundry (scripts/sound-foundry/foundry.py) into `audio/fx/`: generated wood, glass and metal tones
 * in key, plus the owner's own key, card and stone clicks cleaned up. The 174 raw takes are in
 * `art/sounds/sfx/` (owner: "for now leave in repo"); the game does not carry them.
 */
export const SFX_FOLDER = 'audio/fx/';
/** Below this the start of a take is the MP3's padding, not the sound. */
const ONSET = 0.004;
/** A short fade in and out on every voice, so a trimmed take never clicks. */
const FADE = 0.004;
/**
 * WHO GIVES WAY TO WHOM (owner, 2026-12-02: "a bit chaotic ... make sure big sounds have a nice
 * tail"). There are three layers, and each holds one sound at a time:
 *   - a new sound takes over from the one ringing ON ITS OWN LAYER, or on a quieter layer;
 *   - it never stops a sound on a louder layer: a key or a tile played under a win leaves the win
 *     ringing to its end;
 *   - taking over is a release, not a chop: `RELEASE` seconds (a hand damping a bar), longer when
 *     one Moment follows another.
 * Before this every new sound cut whatever was ringing in 8 ms, so a Bloom's ring was cut by the
 * next key and a cut's body by its own count.
 */
export const RELEASE = Object.freeze({ soft: 0.07, moment: 0.22 });
/** A voice that `yields` stays silent while a BIG Moment (a tail of `BIG_TAIL` or more: a Bloom's ring,
 *  a win, the Bomb; not the turn ring) started less than this long ago is still ringing. */
export const YIELD_FOR = 1.6;
export const BIG_TAIL = 0.3;
/** Two sounds this close together count as the same instant: the more important one keeps it. */
export const SAME_INSTANT = 0.03;

/**
 * Importance: 1 a key or a pick, 2 a move's own sound (draw, throw, a tile landing), 3 a moment
 * (Bloom, cut, Bomb, Blast, turn, win, loss). Only used to settle two sounds in the same instant.
 */
export type Priority = 1 | 2 | 3;
/**
 * THE SOUND REWORK, PHASE 2 (owner brief, 2026-12-01). The palette is the ONE data table: to change
 * a sound, edit its row here (file, layer, volume, pitch rule, priority, cooldown), not the engine.
 *
 *   layer     touch  (fingers: keys, picking a card or a hex)   quietest, always the same sound
 *             growth (the board: cards landing, tiles claimed)   middle, in key
 *             moment (Bloom, Bomb, Blast, cuts, turn, result)    loudest, rare
 *   pitch     'value'      a card value 1-9 is nine rising notes of the key
 *             'count'      a count steps UP the key (a Bloom's tiles, Seeds ticking)
 *             'countDown'  a count steps DOWN the key (their tiles falling in a cut)
 *             absent       always the same pitch
 *   cooldown  ms: the same sound again inside this window is skipped (it never machine-guns)
 */
export type Layer = 'touch' | 'growth' | 'moment';
export type PitchRule = 'value' | 'count' | 'countDown';
export type Voice = {
  file: string; volume: number; priority: Priority; layer: Layer; semis?: number; warm?: boolean; pitch?: PitchRule; cooldown?: number;
  /**
   * A NOTE SET: the file holds `notes` notes of the key, one every `NOTE_SLOT` seconds, each rendered
   * at its own pitch (nothing is sped up to reach a note). A pitch rule then picks the note; `at` is
   * the note a voice without a rule always plays, and where a 'countDown' starts.
   */
  notes?: number; at?: number;
  /**
   * THE ROOM (owner, 2026-12-02: "the note sounds on growing and blooming - a short reverb so they
   * sound more natural"). How much of this voice is also sent to the one small room every piece on
   * the table shares (`ROOM`): 0 or absent is dry. Keys and picks stay dry: they are the device,
   * not the table.
   */
  room?: number;
  /**
   * THE TAIL (owner, 2026-12-02: "make sure big sounds have a nice tail"). How much of this voice is
   * sent to the long dark tail (`HALL`): the rare, big sounds bloom into it and are left to ring.
   */
  tail?: number;
  /** Rides on top: it takes over from nothing and nothing takes over from it (a gold hex's sparkle over its tile's note). */
  over?: boolean;
  /** A small extra that never talks over a big sound: skipped while a Moment is still fresh (`YIELD_FOR`). */
  yields?: boolean;
  /**
   * NEAR-TWINS (owner, 2026-12-01: "rotation of similar sounds for actions that are used often").
   * More recordings of the SAME sound, played in turn after `file`, so the ear never hears the
   * identical sample twice running. Same pitch, same loudness, same character: a rotation, never a
   * random pick, and never a different sound.
   */
  also?: readonly string[];
  /** Its notes move with the key the music is in (src/music/place.ts followSemis), so a tap is a note of the chord ringing. Not a run that resolves into a ring of its own (a Bloom's tiles). */
  follow?: true;
  /** Played by a hand (see `VARY`): each play a little under this level and a touch brighter or softer. */
  vary?: true;
};
/**
 * THE WHOLE GAME'S TUNING (owner, 2026-12-01, after hearing the set: "Can you pitch every sound
 * -1"; and 2026-12-03: "take every sound in game, in replays, in studio, and pitch everything down
 * by -2 semitones", so two more: three below the foundry's pitch). Semitones applied to EVERY sound
 * the engine plays, keys and hits included, so the set moves together and stays in tune with
 * itself. The replay clips and the Content Studio read this same number. 0 is the foundry's own pitch.
 */
export const SOUND_TUNE = -3;
/** Seconds per note in a note-set file (the foundry's SLOT; pinned against its manifest by a test). */
export const NOTE_SLOT = 0.4;

/**
 * THE KEY, IN ONE PLACE (owner, 2026-12-01: A minor pentatonic). Every pitched sound steps along
 * these semitones and nowhere else, so any two sounds that fall close together belong together.
 * Change `steps` (or the takes' own tuning in the foundry) to change the key of the whole game.
 */
export const SOUND_KEY = Object.freeze({ name: 'A minor pentatonic', steps: Object.freeze([0, 3, 5, 7, 10]) as readonly number[] });
/** Scale step `n` (0 = the take's own pitch) as semitones; steps past the fifth climb the next octave. */
export const scaleSemis = (n: number): number => {
  const len = SOUND_KEY.steps.length;
  const i = Math.round(n);
  return 12 * Math.floor(i / len) + SOUND_KEY.steps[((i % len) + len) % len]!;
};
/**
 * THE OPPONENT'S MOVES (owner, 2026-12-01): the SAME sound, duller and 3 dB softer; never another
 * pitch. One low-pass and one gain, shared by every sound played as theirs.
 */
export const THEIRS = Object.freeze({ gain: 10 ** (-3 / 20), lowpass: 1800 });

/**
 * A HAND, NOT A MACHINE (owner, 2026-12-12: "Fix all 10"; the audit's ninth finding: the takes meant
 * to vary were 96 to 99% the same, and "your turn" was one take played up to fifty times a match).
 * The sounds heard all match long (`vary` in the palette) are played the way a hand plays them: each
 * play sits a little UNDER the sound's own level and is a touch brighter or softer. Both come from
 * the voice's own play count, so it is a pattern, never a dice roll: a replay sounds exactly like
 * the first play (`reset`). The pitch never moves, and a rare, designed sound (a win, the Bomb) is
 * never touched. The two pattern lengths share no factor with each other or with a family of two,
 * three or four takes: with three takes the whole pattern is 105 plays long, and the same take at
 * the same level and brightness never comes back within forty plays.
 * No filter per sound: brighter and softer are two shared shelves, built once on first use.
 */
export const VARY = Object.freeze({
  /** dB under the voice's own level, by play count. The first play is the sound exactly as made. */
  level: Object.freeze([0, -0.6, -0.2, -1.0, -0.4, -0.8, -0.1]) as readonly number[],
  /** Brightness by play count: 0 as made, 1 a touch brighter, -1 a touch softer. */
  tone: Object.freeze([0, 1, -1, 1, -1]) as readonly number[],
  /** The touch: a high shelf above `hz`, `db` up or down. */
  shelf: Object.freeze({ hz: 2600, db: 1.5 }),
});
/** The hand's level (a gain) and brightness (-1, 0, 1) for a voice's `turn`-th play (0 the first). */
export const varyOf = (turn: number): { gain: number; tone: number } => ({
  gain: 10 ** (VARY.level[turn % VARY.level.length]! / 20),
  tone: VARY.tone[turn % VARY.tone.length]!,
});

/**
 * THE ROOM: one short, dark room for everything that happens on the table (tiles, cards, the
 * ceremony). A send, not a replacement: the dry sound is untouched and the tail rings on under the
 * next sound, the way a real note does, so a run of tiles overlaps like a played instrument instead
 * of each note being cut dead. Built once on first use, deterministic, nothing while nothing plays.
 */
export const ROOM = Object.freeze({ seconds: 0.42, predelay: 0.009, lowpass: 3600, level: 0.8 });

/**
 * THE TAIL: a longer, darker space that only the big sounds reach (a Bloom's ring, a win, the Bomb,
 * the lock). No early reflections and a slow start, so it is heard as the sound carrying on, not as
 * an echo. Stereo, deterministic, built on first use.
 */
export const HALL = Object.freeze({ seconds: 1.5, predelay: 0.022, lowpass: 2600, level: 0.55 });

/** THE PALETTE: every sound the game makes, one fixed take each. */
export const PALETTE = Object.freeze({
  // ---- TOUCH: the owner's own clicks, cleaned; one sound per kind of control -----------------------
  /** Every key: menu, submenus, sheets, the planet's buttons, PLAY, Back. */
  key: { file: 'key-a.mp3', also: ['key-b.mp3', 'key-c.mp3'], volume: 0.9, priority: 1, layer: 'touch', vary: true },
  /** A card in your hand picked. */
  card: { file: 'card-a.mp3', also: ['card-b.mp3'], volume: 0.8, priority: 1, layer: 'touch', vary: true },
  /** A hex picked. */
  hex: { file: 'hex-a.mp3', also: ['hex-b.mp3', 'hex-c.mp3'], volume: 0.8, priority: 1, layer: 'touch', vary: true },
  toggleOn: { file: 'toggle-on.mp3', volume: 0.9, priority: 1, layer: 'touch' },
  toggleOff: { file: 'toggle-off.mp3', volume: 0.9, priority: 1, layer: 'touch' },
  /** A sheet or panel closes (the owner's favourite tape take, trimmed): a Close key, the backdrop, Escape, the phone's Back. */
  close: { file: 'close.mp3', volume: 0.8, priority: 1, layer: 'touch', cooldown: 250 },
  undo: { file: 'toggle-off.mp3', volume: 0.7, priority: 1, layer: 'touch' },
  /** The one "no" sound: a dull, soft double knock, the second a third lower. Never a buzzer. As loud as a key (2026-12-12: it was the quietest touch sound, and a refused move could pass unheard). */
  illegal: { file: 'no.mp3', volume: 0.9, priority: 1, layer: 'touch', cooldown: 250 },
  /** Saved, copied, signed in. */
  done: { file: 'done.mp3', volume: 0.8, priority: 1, layer: 'touch' },
  // ---- GROWTH: cards and the board, in key ---------------------------------------------------------
  draw: { file: 'draw-a.mp3', also: ['draw-b.mp3', 'draw-c.mp3'], volume: 0.9, priority: 2, layer: 'growth', room: 0.12, vary: true },
  /** From the Throw pile: the draw's own sound, a third lower (one family, not a second sound). */
  drawPile: { file: 'draw-a.mp3', also: ['draw-b.mp3', 'draw-c.mp3'], volume: 0.9, priority: 2, layer: 'growth', semis: -4, room: 0.12, vary: true },
  /** One card of the opening deal landing in the hand: as many as the hand holds, four near-twins in turn. */
  dealCard: { file: 'deal-a.mp3', also: ['deal-b.mp3', 'deal-c.mp3', 'deal-d.mp3'], volume: 0.9, priority: 2, layer: 'growth', room: 0.12 },
  /** The hand arriving at once (no deal animation: Reduce motion or Speed off): three cards, one cue. */
  deal: { file: 'deal.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.12 },
  /** A card lands on the pile. */
  throw: { file: 'throw-a.mp3', also: ['throw-b.mp3', 'throw-c.mp3'], volume: 0.9, priority: 2, layer: 'growth', room: 0.15, vary: true },
  /** A tile lands: a soft mallet on a wood bar, nine notes for card values 1-9. Theirs: the same, duller. */
  land: { file: 'wood-a.mp3', also: ['wood-b.mp3', 'wood-c.mp3'], volume: 0.9, priority: 2, layer: 'growth', pitch: 'value', notes: 9, room: 0.45, vary: true, follow: true },
  /** SPECIAL: a top-rank tile lands: the highest note with a glass sparkle above it. */
  landTop: { file: 'land-top.mp3', volume: 0.95, priority: 2, layer: 'growth', room: 0.48, tail: 0.26 },
  /** A tile lands ON an enemy tile: the same note with a dry knock under it. */
  landTake: { file: 'take-a.mp3', also: ['take-b.mp3'], volume: 0.9, priority: 2, layer: 'growth', pitch: 'value', notes: 9, room: 0.45, vary: true, follow: true },
  /** A gold hex taken: one high glass tap after the tile's note. */
  gold: { file: 'glass.mp3', volume: 0.55, priority: 2, layer: 'growth', pitch: 'countDown', notes: 9, at: 8, room: 0.3, over: true, follow: true },
  /** Strengthen: the new value on glass (the tile was wood; the upgrade is brighter). */
  strengthen: { file: 'glass.mp3', volume: 0.9, priority: 2, layer: 'growth', pitch: 'value', notes: 9, room: 0.42, follow: true },
  /** The Blitz clock's last five seconds: one glass tap a second. (2026-12-12: 0.6 to 0.8; it was the quietest sound that carries news.) */
  timer: { file: 'glass.mp3', volume: 0.8, priority: 2, layer: 'growth', notes: 9, at: 5, follow: true },
  finalTurns: { file: 'final-turns.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.3, tail: 0.24 },
  notify: { file: 'notify.mp3', volume: 0.9, priority: 2, layer: 'growth', cooldown: 1000 },
  /** A chat message arrives: one very soft tap, at most one every three seconds. */
  chatIn: { file: 'glass.mp3', volume: 0.45, priority: 2, layer: 'growth', notes: 9, at: 3, cooldown: 3000, follow: true },
  /** Seeds counting: glass, one step of the key up per tick. */
  seedTick: { file: 'glass.mp3', volume: 0.8, priority: 2, layer: 'growth', pitch: 'count', notes: 9, room: 0.2, follow: true },
  /** Their tiles falling in a cut I made: glass, one step DOWN per ring, from high. */
  cutTick: { file: 'glass.mp3', volume: 0.75, priority: 2, layer: 'growth', pitch: 'countDown', notes: 9, at: 7, room: 0.28, follow: true },
  /** The tiles closing around a strangled home: rising wood taps. */
  closing: { file: 'wood-a.mp3', also: ['wood-b.mp3', 'wood-c.mp3'], volume: 0.9, priority: 2, layer: 'growth', pitch: 'count', notes: 9, at: 2, room: 0.4 },
  /** The owner: "maybe use coins" (2026-12-01): his take, shortened, its front rounded (it held the hottest peak in the game). The first beat of a Seeds payout. */
  coins: { file: 'coins.mp3', volume: 0.8, priority: 2, layer: 'growth', room: 0.12 },
  /** Painting a Bloom: each hex chosen is a light glass tap, one step of the key up per hex (a sketch; the wood is the landing). */
  paint: { file: 'glass.mp3', volume: 0.5, priority: 2, layer: 'growth', pitch: 'count', notes: 9, room: 0.3, follow: true },
  // ---- THE CEREMONY before a match: one sound for each thing the deck visibly does ------------------
  /** The deck is set down (and, at the end, lands on the draw pile). */
  deckDown: { file: 'deck-down.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.22 },
  /** THE SHUFFLE: the owner's own riffle shuffle (cut, riffle and square-up are this one sound). */
  shuffle: { file: 'shuffle.mp3', volume: 0.95, priority: 2, layer: 'growth', room: 0.2 },
  /** The two cards turned face up. */
  flip: { file: 'flip.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.2 },
  /** The mark rises out of the deck: a soft swell. */
  rise: { file: 'rise.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.4 },
  /** The hex seats on its tile: a small wood click with one glass note. */
  lock: { file: 'lock.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.28, tail: 0.34 },
  // ---- MOMENTS: rare, loudest ------------------------------------------------------------------------
  /** One tile of a Bloom: the wood bar, one step of the key up per tile. */
  bloomCard: { file: 'wood-a.mp3', also: ['wood-b.mp3', 'wood-c.mp3'], volume: 1, priority: 3, layer: 'moment', pitch: 'count', notes: 9, room: 0.5 },
  /** A Bloom completes: the run resolves on a two-note glass ring. */
  bloom: { file: 'bloom.mp3', volume: 0.95, priority: 3, layer: 'moment', room: 0.3, tail: 0.34 },
  /** SPECIAL: a Bloom of five or six: the ring opens into three notes with a shimmer. */
  bloomGrand: { file: 'bloom-grand.mp3', volume: 1, priority: 3, layer: 'moment', room: 0.3, tail: 0.42 },
  /** SPECIAL: I take the lead: two light rising notes. At most one every eight seconds. */
  lead: { file: 'lead.mp3', volume: 0.9, priority: 3, layer: 'moment', cooldown: 8000, room: 0.3, tail: 0.22, yields: true },
  /** A cut: a dry wood snap (the falling glass steps of `cutTick` carry the rest). */
  cut: { file: 'cut.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.2 },
  /** A Big or Huge cut: the snap on a low wooden body. */
  cutBig: { file: 'cut-big.mp3', volume: 0.95, priority: 3, layer: 'moment', room: 0.25, tail: 0.26 },
  /** SPECIAL: a Huge cut: the big cut with a dark plate ringing under it. */
  cutHuge: { file: 'cut-huge.mp3', volume: 1, priority: 3, layer: 'moment', room: 0.3, tail: 0.36 },
  cutMe: { file: 'cut-me.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.25, tail: 0.2 },
  bomb: { file: 'bomb.mp3', volume: 0.95, priority: 3, layer: 'moment', room: 0.3, tail: 0.34 },
  /** The breath before a Blast: a low swell that stops as the Bombs start to fall (they fall in silence). */
  brew: { file: 'brew.mp3', volume: 0.9, priority: 2, layer: 'growth', room: 0.12 },
  blast: { file: 'blast.mp3', volume: 1, priority: 3, layer: 'moment', room: 0.34, tail: 0.42 },
  /** A turn starts: a soft glass bowl. Theirs is this same sound, duller. Three strikes of the same bowl, in turn (it is heard up to fifty times a match). */
  turn: { file: 'turn.mp3', also: ['turn-b.mp3', 'turn-c.mp3'], volume: 0.9, priority: 3, layer: 'moment', room: 0.35, tail: 0.26, vary: true },
  /** Who starts: the motif's first two notes, asked as a question (the win answers it). Theirs: duller. */
  start: { file: 'start.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.28, tail: 0.38 },
  matchFound: { file: 'match-found.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.3, tail: 0.3 },
  /** The motif "fu-ta-sa-ku": bright on a win, hanging on a draw, falling on a loss. */
  win: { file: 'win.mp3', volume: 1, priority: 3, layer: 'moment', room: 0.25, tail: 0.36 },
  /** SPECIAL: the rare wins (a home surrounded, a chapter finished): the motif in octaves with a fifth note. */
  winGrand: { file: 'win-grand.mp3', volume: 1, priority: 3, layer: 'moment', room: 0.25, tail: 0.44 },
  drawGame: { file: 'draw-game.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.35, tail: 0.36 },
  lose: { file: 'lose.mp3', volume: 0.9, priority: 3, layer: 'moment', room: 0.35, tail: 0.36 },
} satisfies Record<string, Voice>);
export type PaletteName = keyof typeof PALETTE;

/** Decoded before the first tap (see `warm`): what a first tap can play. */
const WARM: readonly PaletteName[] = ['key', 'card', 'hex', 'toggleOn', 'toggleOff'];

/** A semitone step as a playback rate (`rate = 2^(n/12)`). */
export const semitones = (n: number): number => 2 ** (n / 12);

export type PlayOpts = {
  /** Seconds from now. */
  delay?: number;
  /** Pitch shift in semitones, on top of the voice's own. */
  semis?: number;
  /** Volume multiplier on the voice's own volume. */
  gain?: number;
  /** A card value (1 = step 0) or a count, for a voice with a `pitch` rule: steps of the key. */
  step?: number;
  /** The opponent's version of this sound: duller and 3 dB softer (`THEIRS`). */
  theirs?: boolean;
  /** The key area of the music right now, in fifths from home (`follow`). */
  area?: number;
  /** Where the sound sits, left (-1) to right (1); ui/stereo.ts keeps it subtle. Centre when left out. */
  pan?: number;
};

type Loaded = { buffer: AudioBuffer; offset: number };
/**
 * ONE DOWNLOAD FOR THE WHOLE PAGE: the game and the live-duel screen each own an engine (and an
 * AudioContext), but a decoded take is shared, so every file is fetched and decoded once.
 */
const shared = new Map<string, Promise<Loaded | null>>();
/** The shared takes already decoded, readable at once (the first tap cannot wait for a promise). */
const done = new Map<string, Loaded>();
const remember = (key: string, job: Promise<Loaded | null>): Promise<Loaded | null> => {
  const kept = job.then((l) => { if (l) done.set(key, l); return l; });
  shared.set(key, kept);
  return kept;
};

/**
 * THE ROOMS' ECHOES, worked out in slices (performance pass, 2026-12-05). Each is a fixed-seed impulse
 * response filled sample by sample; the tail's is 1.5 s of stereo, 70 ms of work at 4x CPU. Each
 * builder fills the buffer it is given and pauses (yields) every `IMPULSE_SLICE` samples, so idle time
 * can carry it (`RecordedFx.prepareRooms`); a sound that needs a room before it is ready runs the
 * rest at once. The samples are exactly the ones worked out in one go (web/tests/sound-rooms.test.ts).
 */
const IMPULSE_SLICE = 4096;
type Impulse = Generator<void, void, void>;

/** The warm room's echo (mono, 0.7 s): a decaying noise. */
function* warmImpulse(ir: AudioBuffer): Impulse {
  const sr = ir.sampleRate;
  const len = ir.length;
  const data = ir.getChannelData(0);
  let seed = 0x2f6b1d;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    data[i] = ((seed / 0xffffffff) * 2 - 1) * Math.exp(-i / (sr * 0.16));
    if (i % IMPULSE_SLICE === IMPULSE_SLICE - 1) yield;
  }
}

/** Each channel scaled to unit energy. */
function* normalise(data: Float32Array): Impulse {
  let energy = 0;
  for (let i = 0; i < data.length; i++) {
    energy += data[i]! * data[i]!;
    if (i % IMPULSE_SLICE === IMPULSE_SLICE - 1) yield;
  }
  const norm = 1 / Math.sqrt(energy || 1);
  for (let i = 0; i < data.length; i++) {
    data[i] = data[i]! * norm;
    if (i % IMPULSE_SLICE === IMPULSE_SLICE - 1) yield;
  }
}

/** The table's room (see `ROOM`): early reflections, then a short tail fading in over 12 ms. */
function* roomImpulse(ir: AudioBuffer): Impulse {
  const sr = ir.sampleRate;
  const len = ir.length;
  const pre = Math.floor(sr * ROOM.predelay);
  const tau = (sr * ROOM.seconds) / 6.9; // -60 dB at `seconds`
  // early reflections (ms after the pre-delay, level): the table top, the near wall, the far one
  const early: readonly (readonly [number, number])[] = [[0, 0.9], [4.3, 0.55], [9.1, 0.42], [14.7, 0.34], [22.3, 0.26]];
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let seed = ch === 0 ? 0x51a7e3 : 0x2c9b1f;
    for (let i = pre; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const k = i - pre;
      // the tail fades in over its first 12 ms, so the reflections read before the wash
      data[i] = ((seed / 0xffffffff) * 2 - 1) * Math.exp(-k / tau) * Math.min(1, k / (sr * 0.012)) * 0.5;
      if (k % IMPULSE_SLICE === IMPULSE_SLICE - 1) yield;
    }
    for (const [ms, level] of early) {
      const at = pre + Math.floor((sr * (ms + ch * 1.7)) / 1000);
      if (at < len) data[at] = (data[at] ?? 0) + level * (ch === 0 || ms === 0 ? 1 : -1);
    }
    yield* normalise(data);
  }
}

/** The tail (see `HALL`): a slow-starting dark wash, darker as it fades. */
function* hallImpulse(ir: AudioBuffer): Impulse {
  const sr = ir.sampleRate;
  const len = ir.length;
  const pre = Math.floor(sr * HALL.predelay);
  const tau = (sr * HALL.seconds) / 6.9; // -60 dB at `seconds`
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let seed = ch === 0 ? 0x7d31c5 : 0x1e94ab;
    let dark = 0;
    for (let i = pre; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const k = i - pre;
      const white = (seed / 0xffffffff) * 2 - 1;
      // a one-pole low-pass that closes as the tail fades: the end of the tail is its darkest part
      const open = 0.5 * Math.exp(-k / (tau * 1.4)) + 0.06;
      dark += open * (white - dark);
      data[i] = dark * Math.exp(-k / tau) * Math.min(1, k / (sr * 0.03));
      if (k % IMPULSE_SLICE === IMPULSE_SLICE - 1) yield;
    }
    yield* normalise(data);
  }
}

type RoomName = 'warm' | 'room' | 'hall';
const ROOM_SHAPE: Record<RoomName, (sr: number) => { channels: number; length: number; fill: (ir: AudioBuffer) => Impulse }> = {
  warm: (sr) => ({ channels: 1, length: Math.floor(sr * 0.7), fill: warmImpulse }),
  room: (sr) => ({ channels: 2, length: Math.floor(sr * ROOM.predelay) + Math.floor(sr * ROOM.seconds), fill: roomImpulse }),
  hall: (sr) => ({ channels: 2, length: Math.floor(sr * HALL.predelay) + Math.floor(sr * HALL.seconds), fill: hallImpulse }),
};
/** The order idle time builds them in: the table's room plays from the deal, the tail from a Bloom. */
const ROOM_ORDER: readonly RoomName[] = ['room', 'hall', 'warm'];

/** Idle time: requestIdleCallback where there is one (not Safari), else a short timeout with a 4 ms budget. */
const whenIdle = (work: (timeLeft: () => number) => void): void => {
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number });
  if (w?.requestIdleCallback) {
    w.requestIdleCallback((d) => work(() => d.timeRemaining()), { timeout: 1000 });
    return;
  }
  setTimeout(() => {
    const until = performance.now() + 4;
    work(() => until - performance.now());
  }, 16);
};

type Ringing = { gain: GainNode; source: AudioBufferSourceNode; start: number; end: number; priority: Priority; big: boolean };

export class RecordedFx {
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private warmIn: AudioNode | null = null;
  private readonly buffers = new Map<string, Loaded>();
  private loading = false;
  /** What is ringing on each layer (1 Touch, 2 Growth, 3 Moment). */
  private readonly ringing = new Map<Priority, Ringing>();
  /** The tail's input (see `HALL`); `false` once a browser has refused to build it. */
  private hallIn: AudioNode | null | false = null;
  private dullIn: AudioNode | null = null;
  /** The two shared shelves of `VARY`: a touch brighter, a touch softer. Built on first use. */
  private brightIn: AudioNode | null = null;
  private softIn: AudioNode | null = null;
  /** The room's input (see `ROOM`); `false` once a browser has refused to build it. */
  private roomIn: AudioNode | null | false = null;
  /** Each room's echo, worked out (or being worked out) for the current context. */
  private readonly impulses = new Map<RoomName, { ir: AudioBuffer; rest: Impulse; done: boolean }>();
  /** When each voice last started (context time), for `cooldown`. */
  private readonly lastAt = new Map<string, number>();
  /** How many times each voice has played: its place in the rotation of its near-twins. */
  private readonly turns = new Map<string, number>();
  /** Every file the palette plays, in load order (the first-tap takes first). */
  readonly files: readonly string[];

  constructor(
    private readonly fetchBytes: (url: string) => Promise<ArrayBuffer> = (url) => fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.arrayBuffer();
    }),
    private readonly base: () => string = () => (typeof document === 'undefined' ? '' : new URL(SFX_FOLDER, document.baseURI).href),
  ) {
    const names = [...WARM, ...(Object.keys(PALETTE) as PaletteName[]).filter((n) => !WARM.includes(n))];
    // every voice's first recording first (the first-tap takes lead), then the near-twins
    const voices: readonly Voice[] = names.map((n) => PALETTE[n]);
    this.files = [...new Set([...voices.map((v) => v.file), ...voices.flatMap((v) => v.also ?? [])])];
  }

  /** Called by the engine once its context exists (after the first tap). Starts loading. */
  attach(ctx: AudioContext, out: AudioNode): void {
    this.ctx = ctx;
    this.out = out;
    this.warmIn = null;
    this.dullIn = null;
    this.brightIn = null;
    this.softIn = null;
    this.roomIn = null;
    this.hallIn = null;
    this.impulses.clear();
    this.prepareRooms(ctx);
    this.ringing.clear();
    this.lastAt.clear();
    // Whatever is decoded already (the warmed key takes) is playable on this very tap.
    for (const file of this.files) {
      const ready = done.get(this.base() + file);
      if (ready) this.buffers.set(file, ready);
    }
    if (this.loading) return;
    this.loading = true;
    void this.loadAll();
  }

  /**
   * THE FIRST TAP IS A RECORDING TOO. Before any gesture there is no AudioContext, but an offline
   * context may decode: while the menu is idle the key takes are fetched and decoded into the shared
   * cache, so the very first press plays the owner's take. Nothing sounds, nothing else loads.
   */
  warm(): void {
    if (typeof OfflineAudioContext === 'undefined') return;
    let offline: OfflineAudioContext;
    try { offline = new OfflineAudioContext(1, 1, 44100); } catch { return; }
    for (const name of WARM) {
      const key = this.base() + PALETTE[name].file;
      if (shared.has(key)) continue;
      remember(key, this.fetchBytes(key)
        .then((bytes) => offline.decodeAudioData(bytes))
        .then((buffer) => ({ buffer, offset: onsetOf(buffer) }))
        .catch(() => null));
    }
  }

  /** How many takes are decoded (diagnostics and tests). */
  get ready(): number {
    return this.buffers.size;
  }

  private async loadAll(): Promise<void> {
    const queue = [...this.files];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const ctx = this.ctx;
        if (!ctx) return;
        const key = this.base() + file;
        const job = shared.get(key) ?? remember(key, this.fetchBytes(key)
          .then((bytes) => ctx.decodeAudioData(bytes))
          .then((buffer) => ({ buffer, offset: onsetOf(buffer) }))
          // a missing take is a quiet moment, never an error
          .catch(() => null));
        const loaded = await job;
        if (loaded) this.buffers.set(file, loaded);
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  /** A room's echo for `ctx`, started (its buffer made, nothing worked out yet) on first ask. */
  private impulseJob(ctx: AudioContext, name: RoomName): { ir: AudioBuffer; rest: Impulse; done: boolean } {
    let job = this.impulses.get(name);
    if (!job) {
      const shape = ROOM_SHAPE[name](ctx.sampleRate);
      const ir = ctx.createBuffer(shape.channels, shape.length, ctx.sampleRate);
      job = { ir, rest: shape.fill(ir), done: false };
      this.impulses.set(name, job);
    }
    return job;
  }

  /** A room's echo for `ctx`: what idle time has not worked out yet is worked out now. */
  private impulse(ctx: AudioContext, name: RoomName): AudioBuffer {
    const job = this.impulseJob(ctx, name);
    while (!job.done) job.done = !!job.rest.next().done;
    return job.ir;
  }

  /**
   * Works the rooms' echoes out while the page is idle, a slice at a time, from the moment the
   * sound starts (attach): their three buffers are made in the first idle moment, so nothing is
   * allocated once play begins. Stops if the context changes; a browser that cannot make a buffer
   * is left to the buses' own fallback (they play dry).
   */
  private prepareRooms(ctx: AudioContext): void {
    let made = false;
    const step = (timeLeft: () => number) => {
      if (this.ctx !== ctx) return;
      try {
        // All three buffers at once, in the first slice (a fixed count, web/e2e/sound-bank.ts); only
        // the filling-in is spread out.
        if (!made) { for (const name of ROOM_ORDER) this.impulseJob(ctx, name); made = true; }
        for (const name of ROOM_ORDER) {
          const job = this.impulseJob(ctx, name);
          while (!job.done) {
            if (timeLeft() <= 1) return whenIdle(step);
            job.done = !!job.rest.next().done;
          }
        }
      } catch { /* no buffers here: the buses play dry, as before */ }
    };
    whenIdle(step);
  }

  /**
   * THE WARM ROOM for the turn ring: a low-pass that takes the glassy edge off, then the dry signal
   * plus a short, soft room tail (a decaying noise impulse, built once, deterministic). Built on the
   * first warm voice; a browser without these nodes plays the ring dry.
   */
  private warmBus(): AudioNode | null {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out) return null;
    if (this.warmIn) return this.warmIn;
    try {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      lp.Q.value = 0.5;
      const dry = ctx.createGain();
      dry.gain.value = 0.8;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      const room = ctx.createConvolver();
      const ir = this.impulse(ctx, 'warm');
      room.buffer = ir;
      lp.connect(dry).connect(out);
      lp.connect(room).connect(wet).connect(out);
      this.warmIn = lp;
    } catch {
      this.warmIn = out;
    }
    return this.warmIn;
  }

  /** THE DULL BUS for the opponent's sounds: one low-pass into the output, built on first use. */
  private dullBus(): AudioNode | null {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out) return null;
    if (this.dullIn) return this.dullIn;
    try {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = THEIRS.lowpass;
      lp.Q.value = 0.4;
      lp.connect(out);
      this.dullIn = lp;
    } catch {
      this.dullIn = out;
    }
    return this.dullIn;
  }

  /**
   * THE HAND's two shelves (see `VARY`): one a touch brighter, one a touch softer, each a single
   * filter into the output that every varied voice shares. A browser that cannot build one plays
   * the voice as made.
   */
  private toneBus(tone: number): AudioNode | null {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out || tone === 0) return null;
    const made = tone > 0 ? this.brightIn : this.softIn;
    if (made) return made;
    let node: AudioNode = out;
    try {
      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = VARY.shelf.hz;
      shelf.gain.value = (tone > 0 ? 1 : -1) * VARY.shelf.db;
      shelf.connect(out);
      node = shelf;
    } catch { /* no shelf here: as made */ }
    if (tone > 0) this.brightIn = node; else this.softIn = node;
    return node;
  }

  /**
   * THE ROOM's bus: a few early reflections off the table and a short dark tail, in stereo (the two
   * sides are different, so on headphones the table has width), high-passed so it never muddies and
   * low-passed so it never hisses. One impulse response, built once from a fixed seed. A browser
   * without a convolver simply plays everything dry.
   */
  private roomBus(): AudioNode | null {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out || this.roomIn === false) return null;
    if (this.roomIn) return this.roomIn;
    try {
      const ir = this.impulse(ctx, 'room');
      const input = ctx.createGain();
      input.gain.value = 1;
      const room = ctx.createConvolver();
      room.normalize = false;
      room.buffer = ir;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = ROOM.lowpass;
      lp.Q.value = 0.5;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 260;
      hp.Q.value = 0.5;
      const wet = ctx.createGain();
      wet.gain.value = ROOM.level;
      input.connect(room).connect(lp).connect(hp).connect(wet).connect(out);
      this.roomIn = input;
    } catch {
      this.roomIn = false;
      return null;
    }
    return this.roomIn;
  }

  /** THE TAIL's bus (see `HALL`): a slow-starting dark wash, darker as it fades, in stereo. */
  private hallBus(): AudioNode | null {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out || this.hallIn === false) return null;
    if (this.hallIn) return this.hallIn;
    try {
      const ir = this.impulse(ctx, 'hall');
      const input = ctx.createGain();
      input.gain.value = 1;
      const hall = ctx.createConvolver();
      hall.normalize = false;
      hall.buffer = ir;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = HALL.lowpass;
      lp.Q.value = 0.5;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 300;
      hp.Q.value = 0.5;
      const wet = ctx.createGain();
      wet.gain.value = HALL.level;
      input.connect(hall).connect(lp).connect(hp).connect(wet).connect(out);
      this.hallIn = input;
    } catch {
      this.hallIn = false;
      return null;
    }
    return this.hallIn;
  }

  /** Play one voice of the palette. True when the moment is handled (played, or kept by a more important one). */
  play(name: PaletteName, opts: PlayOpts = {}): boolean {
    const ctx = this.ctx, out = this.out;
    const voice: Voice = PALETTE[name];
    if (!ctx || !out) return false;
    // The next near-twin in turn; one that has not arrived yet gives its place to one that has.
    const family = voice.also ? [voice.file, ...voice.also] : [voice.file];
    const turn = this.turns.get(name) ?? 0;
    let loaded: Loaded | undefined;
    for (let k = 0; k < family.length && !loaded; k++) loaded = this.buffers.get(family[(turn + k) % family.length]!);
    if (!loaded) return false;
    const now = ctx.currentTime;
    const t0 = now + Math.max(0, opts.delay ?? 0);
    // The same sound again inside its cooldown is skipped (handled: nothing else should stand in).
    if (voice.cooldown) {
      const prev = this.lastAt.get(name);
      if (prev !== undefined && t0 - prev < voice.cooldown / 1000 && t0 >= prev) return true;
    }
    // The same instant: the more important sound keeps it.
    for (const r of voice.over ? [] : this.ringing.values()) {
      if (r.end > t0 && Math.abs(t0 - r.start) < SAME_INSTANT && voice.priority <= r.priority) return true;
    }
    // A small extra never talks over a big sound that has only just begun.
    if (voice.yields) {
      const big = this.ringing.get(3);
      if (big && big.big && big.end > t0 && t0 >= big.start && t0 - big.start < YIELD_FOR) return true;
    }
    // Take over from whatever rings on this layer or a quieter one: a release, never a chop. A
    // louder layer is left alone, so a big sound keeps its tail.
    for (const [layer, r] of voice.over ? [] : this.ringing) {
      if (layer > voice.priority || r.end <= t0) continue;
      const release = layer === 3 ? RELEASE.moment : RELEASE.soft;
      r.gain.gain.cancelScheduledValues(t0);
      r.gain.gain.setValueAtTime(r.gain.gain.value || 0.0001, t0);
      r.gain.gain.linearRampToValueAtTime(0.0001, t0 + release);
      try { r.source.stop(t0 + release + 0.002); } catch { /* already stopped */ }
      this.ringing.delete(layer);
    }
    // A pitch rule turns a card value or a count into a note of the key; nothing else moves a pitch.
    // A NOTE SET holds each note at its own pitch, so the rule picks a note and the speed never changes.
    const set = voice.notes !== undefined;
    const stepOf = voice.pitch && opts.step !== undefined ? Math.round(opts.step) : null;
    const index = set ? noteIndex(voice, stepOf) : 0;
    const shift = !set && stepOf !== null ? scaleSemis(stepOf) * (voice.pitch === 'countDown' ? -1 : 1) : 0;
    const moved = set && voice.follow && opts.area ? followSemis(index, opts.area) : 0;
    const rate = Math.max(0.25, Math.min(4, semitones(SOUND_TUNE + moved + (voice.semis ?? 0) + (opts.semis ?? 0) + shift)));
    const begin = loaded.offset + (set ? index * NOTE_SLOT : 0);
    const dur = (set ? Math.min(NOTE_SLOT - 0.012, loaded.buffer.duration - begin) : loaded.buffer.duration - loaded.offset) / rate;
    if (dur <= 0) return false;
    // The hand (see `VARY`): this play's level and brightness, by the voice's own play count.
    const hand = voice.vary ? varyOf(turn) : null;
    const peak = Math.max(0, Math.min(1, voice.volume * (opts.gain ?? 1) * (opts.theirs ? THEIRS.gain : 1) * (hand?.gain ?? 1)));
    const src = ctx.createBufferSource();
    src.buffer = loaded.buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + FADE);
    g.gain.setValueAtTime(peak, t0 + Math.max(FADE + 0.001, dur - FADE));
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    // Theirs goes through the dull bus (and not the warm room: one filter, never two).
    src.connect(g);
    // The room first (a send beside the dry path), so the dry path is the voice's own last connection.
    const roomIn = voice.room ? this.roomBus() : null;
    if (roomIn) {
      const send = ctx.createGain();
      send.gain.value = voice.room! * (opts.theirs ? 0.8 : 1);
      g.connect(send).connect(roomIn);
    }
    const hallIn = voice.tail ? this.hallBus() : null;
    if (hallIn) {
      const send = ctx.createGain();
      send.gain.value = voice.tail! * (opts.theirs ? 0.7 : 1);
      g.connect(send).connect(hallIn);
    }
    // Theirs keeps its one filter (dull); a varied voice of mine goes through the hand's shelf, if any.
    const dry = (opts.theirs ? this.dullBus() : voice.warm ? this.warmBus() : hand ? this.toneBus(hand.tone) : null) ?? out;
    // STEREO (AAA item 1): a sound from a place on the board goes through its own panner on the dry
    // path (the rooms stay in the middle, as a real room would). The centre builds nothing.
    const pan = opts.pan ? Math.max(-1, Math.min(1, opts.pan)) : 0;
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(dry);
    } else g.connect(dry);
    src.start(t0, begin);
    src.stop(t0 + dur + 0.01);
    if (!voice.over) this.ringing.set(voice.priority, { gain: g, source: src, start: t0, end: t0 + dur, priority: voice.priority, big: (voice.tail ?? 0) >= BIG_TAIL });
    this.lastEnd = Math.max(this.lastEnd, t0 + dur);
    this.lastAt.set(name, t0);
    this.turns.set(name, turn + 1);
    return true;
  }

  /** When the last voice played so far ends, on the audio clock (its echo rings a little longer). */
  until(): number {
    return this.lastEnd;
  }
  private lastEnd = 0;

  /** Restart the rotations and the hand (`VARY`), so a replay sounds exactly like the first play. */
  reset(): void {
    this.turns.clear();
  }
}

/** Which note of a note set a voice plays for `step` (null: no step given): clamped to the set. */
export const noteIndex = (voice: Voice, step: number | null): number => {
  const last = Math.max(0, (voice.notes ?? 1) - 1);
  const base = voice.at ?? 0;
  const i = step === null || !voice.pitch ? base : voice.pitch === 'countDown' ? base - step : base + step;
  return Math.max(0, Math.min(last, i));
};

/** Tests only: forget the shared decoded takes. */
export const clearSharedTakes = (): void => { shared.clear(); done.clear(); };

/** Where a decoded take's sound really starts (skips the MP3 encoder's silent lead-in). */
export const onsetOf = (buffer: AudioBuffer): number => {
  const data = buffer.getChannelData(0);
  const limit = Math.min(data.length, Math.floor(buffer.sampleRate * 0.08));
  for (let i = 0; i < limit; i++) if (Math.abs(data[i]!) > ONSET) return Math.max(0, i - 8) / buffer.sampleRate;
  return 0;
};
