// CONTENT STUDIO — the CLIP SCRIPTS: one timeline per format (pure; no DOM, no clocks, no I/O).
//
// A script is everything a clip does, at exact millisecond times: which real engine state is on
// the board, which tiles turn when, where the camera looks, which words are lit, which of the
// game's own sounds play. The page paints a script at any time `t`, the exporter steps the same
// script frame by frame, and the sound mixer reads the same cue list. One source, so a video
// cannot drift from its preview or its sound.
//
// THE ONE RULE: every board in a script is an engine state reached by legal moves from a moment
// that `verifyMoment` accepts. A script never invents a tile, a card or a score; hooks that claim
// a win are only offered when the engine says the move wins.
import type { ClipSet } from './sets.js';
import { apply, bloomChoices, coordKey, score, viewFor } from '../engine/index.js';
import type { Action, Card, State } from '../engine/index.js';
import { MISSING_CARD_ID, boardChange, moveCards, rebuildMoment, storyStates, storyTurns } from './moments.js';
import { voiceKindFor, voiceLine } from './voice.js';
import type { VoiceKind } from './voice.js';
import type { Moment, MomentDifficulty } from './moments.js';
import { isBlitzBoard } from './finder.js';

// ---- the frame ------------------------------------------------------------------------------

export const FRAME = Object.freeze({ w: 1080, h: 1920 });
/**
 * WHAT THE PLATFORMS DRAW OVER A CLIP (TikTok, Shorts and Reels agree closely enough to share one
 * map): a bar across the top ~12%; the username and caption across the bottom ~20%; and a rail of
 * buttons down the right ~15%, which only starts below the middle of the screen (`railTop`).
 */
export const SAFE = Object.freeze({ left: 54, right: 918, top: 232, bottom: 1536, railTop: 820, floor: 1800 });

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * THE COLUMN: the display, the board and the hand share these two edges, centred on the frame.
 *
 * Owner, 2026-12-02: "should the clips be using more vertical space, with cards a bit lower down
 * and bigger, wider too?" Yes. The platforms draw their buttons OVER the picture, so the picture
 * may run under them; only what must be READ has to stay clear. So:
 *   - words (the display, the score, the series number, the site's name) stay clear of all three
 *     zones: they sit above the caption line, and above where the rail begins;
 *   - the board runs a little under the rail (the outer tips of its side hexes) and stops above
 *     the caption line;
 *   - the hand starts above the caption line, so every card's number is in the clear, and the rest
 *     of the cards runs underneath it, the way the hand sits at the bottom of the game.
 */
export const COLUMN = Object.freeze({ left: 134, right: 946, centre: 540, width: 812 });

/** Words that sit beside the button rail (the end card's lines) keep to this narrower column. */
export const TEXT_COLUMN = Object.freeze({ left: 162, right: 918, width: 756 });

/** The board's own drawing is this many of its units wide and tall (the game's radius-3 board). */
export const BOARD_UNITS = Object.freeze({ w: 334, h: 367.7, pad: 1.985 });

/**
 * THE PAGE, top to bottom on one centre line (owner, 2026-12-03: "make the cards be below the board,
 * and FUTASAKU.COM a bit bigger than now be under the cards", "by default, make the board bigger
 * too - just with minimal margin on the sides. so we're using more of the screen", and "there's a
 * lot of space above the board. centered in that space vertically and horizontally place the kanji
 * logo. make sure spacing alignment vertical symmetry is there"):
 *
 *   - a band with the mark in its middle;
 *   - the display with the words;
 *   - the board, nearly as wide as the frame;
 *   - the hand, straight under the board;
 *   - a band of the same height as the first, with the site's name in its middle.
 *
 * The two bands are the same height and the three gaps between display, board and hand are the
 * same (NAME_GAP: owner, 2026-12-02, "equal spacing but a bit bigger"), so the page is symmetric
 * about its own middle: mark over address, with the game between them.
 *
 * KNOW THIS: the page now uses the whole screen, so it runs under what the platforms draw (SAFE
 * above): the mark sits where a top bar is, the board's side hexes sit under the button rail, and
 * the cards and the address sit where a caption is. The display's words stay clear of the caption
 * and the rail, and the end card repeats the address in the clear.
 */
export const NAME_GAP = 44;
/** The band above the display (the mark) and the band under the hand (the address): one height. */
export const BAND = 156;
/** The air left on each side of the board. */
export const BOARD_MARGIN = 36;

const HOOK = { y: BAND, h: 186 };
const BOARD_W = FRAME.w - 2 * BOARD_MARGIN;
const BOARD_SCALE = BOARD_W / BOARD_UNITS.w;
const BOARD_EDGE = (BOARD_UNITS.h / 2 - BOARD_UNITS.pad) * BOARD_SCALE;
const BOARD = { cx: 540, cy: Math.round(HOOK.y + HOOK.h + NAME_GAP + BOARD_EDGE), w: BOARD_W };
/** The highest and lowest pixel of the board's own edge (its drawing has a hair of empty margin). */
export const BOARD_HEAD = Math.round(BOARD.cy - BOARD_EDGE);
export const BOARD_FOOT = Math.round(BOARD.cy + BOARD_EDGE);
const HAND = { y: BOARD_FOOT + NAME_GAP, h: FRAME.h - BAND - (BOARD_FOOT + NAME_GAP) };
/** The capitals of the site's name ("a bit bigger than now": they were 30). */
const NAME = { h: 38 };
/** The mark's height in its band. */
const MARK = { h: 60 };

export const LAYOUT = Object.freeze({
  board: BOARD,
  /**
   * The board is only ever drawn inside this band. At rest it holds the board with a little air.
   * In a close-up the picture is bigger than the band, and melts away inside it: upward behind the
   * display, downward behind the cards (web/src/studio/render.ts), never with a hard edge.
   */
  boardBand: { top: HOOK.y + HOOK.h - 64, bottom: HAND.y + 96 },
  slots: {
    /** The mark, in the middle of the band above the display. */
    mark: { x: COLUMN.centre - 160, y: Math.round((BAND - MARK.h) / 2), w: 320, h: MARK.h },
    hook: { x: COLUMN.left, y: HOOK.y, w: COLUMN.width, h: HOOK.h },
    /** The thin timer of the three quick boards, in the air under the display. */
    bar: { x: COLUMN.left, y: HOOK.y + HOOK.h + 12, w: COLUMN.width, h: 4 },
    /** The top of this box is the top of the cards. */
    hand: { x: COLUMN.left, y: HAND.y, w: COLUMN.width, h: HAND.h },
    /** Exactly the capitals of the name, in the middle of the band under the hand: the letters fill this box top to bottom. */
    watermark: { x: 290, y: Math.round(FRAME.h - BAND / 2 - NAME.h / 2), w: 500, h: NAME.h },
  } as Record<'mark' | 'hook' | 'bar' | 'watermark' | 'hand', Rect>,
});
export type SlotName = keyof typeof LAYOUT.slots;

// ---- the script -----------------------------------------------------------------------------

export const FORMATS = ['spot', 'flip', 'comeback', 'emh', 'ab', 'blitz', 'howto', 'close', 'story', 'saga'] as const;
export type FormatId = (typeof FORMATS)[number];

export const FORMAT_INFO: Readonly<Record<FormatId, { name: string; code: string; needs: string }>> = Object.freeze({
  spot: { name: 'Spot the Move', code: 'p', needs: 'a position with one clear best move' },
  flip: { name: 'Satisfying Flip', code: 'f', needs: 'a big Blast, Bloom or flip' },
  comeback: { name: 'Comeback', code: 'c', needs: 'a comeback' },
  emh: { name: 'Easy / Medium / Hard', code: 'e', needs: 'one easy, one medium and one hard position' },
  ab: { name: 'Would You Play It?', code: 'w', needs: 'a clear best move and a second move' },
  blitz: { name: '30-Second Blitz', code: 'b', needs: 'a clear best move on a Blitz board' },
  howto: { name: 'How to Play in 15 Seconds', code: 'h', needs: 'a Bloom and a Blast in one turn' },
  close: { name: 'So Close', code: 's', needs: 'a near miss' },
  story: { name: 'Two Turns', code: 't', needs: 'two turns in a row worth telling' },
  saga: { name: 'Three Turns', code: 'r', needs: 'three turns in a row worth telling' },
});

/**
 * How long a clip of each format may be at the usual speed, in ms. The stories of two and three
 * turns are the long ones. (Owner, 2026-12-03: "it's okay if some clips are 30-40s too"; before
 * that the short formats stopped at 20 s and Two Turns at 32 s, which left no room for a won game's
 * ending on the planet after a long move.)
 */
export const lengthLimits = (format: FormatId): { min: number; max: number } =>
  format === 'saga' ? { min: 16_000, max: 42_000 } : format === 'story' ? { min: 12_000, max: 36_000 } : { min: 8_000, max: 24_000 };

export type Tone = 'ivory' | 'amber' | 'green' | 'red' | 'cyan' | 'pink';

export type TextCue = {
  from: number;
  to: number;
  lines: string[];
  /** The one display. */
  slot: 'hook';
  tone: Tone;
  /** A tone per line, where the lines differ ("YOU 9." green over "THEM 6." red). */
  tones?: Tone[];
  /** Arrives lit across the display from the left, the way a dot display writes (labels, results). */
  pop?: boolean;
  /** Already fully lit at `from` (the first frame is the thumbnail). */
  instant?: boolean;
  /** Still fully lit at `to` (a loop's last frame is its first frame). */
  stay?: boolean;
};

export type TileAnim = { key: string; at: number; ms: number; kind: 'land' | 'leave' | 'turn' };
export type BoardStep = { at: number; from: number; to: number; tiles: TileAnim[]; settle: number };
export type CamKey = { at: number; zoom: number; focus: string[]; cut?: boolean };
export type CardPlay = { card: number; at: number; ms: number; to: string };
/** A card the opponent plays: it comes down from above the board, face up (it is a real card of theirs). */
export type FoePlay = { card: Card; at: number; ms: number; to: string };
export type HandCue = {
  cards: Card[];
  plays: CardPlay[];
  /** The opponent's cards in flight (the two-turn story). */
  foe?: FoePlay[];
  /** Cards that have just been drawn: they slide into the fan from below at `at`. */
  fresh?: { cards: number[]; at: number };
  /** Cards thrown away at the end of a turn: they slide down out of the fan, which closes up. */
  drops?: { card: number; at: number }[];
  lit: { cards: number[]; from: number; to: number; tone: Tone }[];
  /** A card that is NOT in the hand, drawn as a dashed outline (the near miss). */
  ghost?: { suit: Card['suit']; rank: number; from: number; to: number };
  /** Every played card is back in the hand from this time (the loop's rewind). */
  resetAt?: number;
};
export type Shot = {
  from: number;
  to: number;
  scene: number;
  start: number;
  steps: BoardStep[];
  hand: HandCue;
  camera: CamKey[];
};
export type Scene = { momentId: string; level: number | null; states: State[] };

export type SoundCue = {
  at: number;
  /** A name from the game's own sound palette (web/src/ui/recorded.ts PALETTE). */
  name: string;
  step?: number;
  semis?: number;
  gain?: number;
  /** A second bus, so two big sounds can ring together (the game allows one per layer). */
  bus?: 'a' | 'b';
  /** The opponent's move: the game plays its sounds duller and softer, and so does a clip. */
  theirs?: boolean;
};

/**
 * THE COUNT: one number per side of a move, in the game's own form for the number it floats over a
 * cut (web/src/ui/cut-number.ts: the game's numerals, small, no box, no bounce, never a line under
 * them; a big one is one size larger). It counts the
 * points as the tiles change, straight from the scoring rule: a tile is 1, a gold tile 2.
 */
export type Count = {
  /** The hex it sits above (or below, when two counts share a hex). */
  key: string;
  below: boolean;
  /** Whose score it counts. */
  side: 0 | 1;
  /** `bad` is anything that costs the player: the game's muted warm red. */
  tone: 'good' | 'bad';
  /** A big count: one size larger. */
  major: boolean;
  /** The running total after each tile. */
  ticks: { at: number; n: number }[];
  /** When it starts to leave. */
  leave: number;
};
/** How long a count takes to leave (a hold, then up a little and out), as in the game. */
export const COUNT_LEAVE_MS = 900;

export type Strike = { at: number; ms: number; target: string; area: string[]; cards: 1 | 2 };
export type Outline = { from: number; to: number; keys: string[]; tone: Tone; dashed?: boolean };
export type Burst = { at: number; key: string; kind: 'gold' | 'ember' | 'dust'; count: number };

export type ClipScript = {
  id: string;
  format: FormatId;
  hookVariant: number;
  hookText: string;
  number: number;
  durationMs: number;
  loop: boolean;
  difficulty: MomentDifficulty | null;
  scenes: Scene[];
  shots: Shot[];
  texts: TextCue[];
  sounds: SoundCue[];
  strikes: Strike[];
  outlines: Outline[];
  bursts: Burst[];
  rings: { at: number; ms: number; key: string }[];
  shakes: { at: number; ms: number; amp: number }[];
  flashes: { at: number; ms: number; alpha: number }[];
  countdown: { at: number; ms: number; n: number }[];
  /** The LED score: the pair shown from `at`, rolling to it over `roll` ms; `slam` pops the plate. */
  score: { at: number; pair: [number, number]; roll: number; slam?: boolean }[];
  /** The Blitz clock: seconds shown between two times (it holds its last value afterwards). */
  clock: { from: number; to: number; secFrom: number; secTo: number } | null;
  /**
   * WHO IS WHO, without a word: in the first second a green ring pulses on the player's home while
   * the player's score lights green, and a red ring on the opponent's home with theirs.
   */
  intro: { from: number; to: number; mine: string; theirs: string } | null;
  /** The running count of a move's points, set above the tiles it counts (see `Count`). */
  counts: Count[];
  /** A ring on a home when the turn changes hands in a clip of several turns: green for the player's, red for theirs. */
  pulses: { from: number; to: number; key: string; side: 0 | 1 }[];
  /** THE ONE LINE of the display's own character in this clip (src/studio/voice.ts), or null. */
  voice: { kind: VoiceKind; text: string; at: number } | null;
  /** While a move plays, the rest of the board steps back and these hexes keep the light. */
  spots: { from: number; to: number; keys: string[] }[];
  /** A thin progress bar under the hook plate (the three quick puzzles). */
  bars: { from: number; to: number }[];
  /** `out`: how long the card takes to lift at its end (it lifts onto the clip's own first frame). */
  endCard: { from: number; to: number; mode: 'full' | 'lower'; out: number; win?: WinEnding };
  /** The earned set YOU wear in this clip (src/studio/sets.ts). Absent: Garden, as in the game. */
  set?: ClipSet;
  /** Set on the short follow-up that shows a puzzle's answer (for replying to comments). */
  answerClip?: boolean;
  /** What the clip really shows, for the post kit and the report. */
  facts: {
    answer: string;
    answerMove: Action['t'];
    swing: number;
    scoreBefore: [number, number];
    scoreAfter: [number, number];
    wins: boolean;
    /** The engine says the game the clip shows ends with the other side as its winner. */
    loses: boolean;
    board: string;
  };
};

// ---- small helpers --------------------------------------------------------------------------

const axial = (key: string): [number, number] => {
  const [q, r] = key.split(',').map(Number);
  return [q ?? 0, r ?? 0];
};
const hexDistance = (a: string, b: string): number => {
  const [aq, ar] = axial(a);
  const [bq, br] = axial(b);
  return (Math.abs(aq - bq) + Math.abs(ar - br) + Math.abs(aq + ar - bq - br)) / 2;
};

export const wordsIn = (lines: readonly string[]): number => lines.join(' ').split(/\s+/).filter((w) => /[A-Z0-9]/i.test(w)).length;

const targetOf = (a: Action): string | null =>
  a.t === 'Sprout' ? coordKey(a.coord) : a.t === 'PlayFruit' || a.t === 'MegaBomb' ? coordKey(a.target) : a.t === 'Bloom' ? coordKey(a.hexes[0]!) : null;

const destinations = (a: Action): { card: number; key: string }[] =>
  a.t === 'Bloom' ? a.cards.map((card, i) => ({ card, key: coordKey(a.hexes[i]!) })) : a.t === 'Sprout' ? [{ card: a.card, key: coordKey(a.coord) }] : [];

// The hand reads from the smallest number to the biggest (owner, 2026-12-03: "make the sorting of cards
// in clips always be in order from smallest numbers to biggest"); equal numbers keep their colours together.
const sortHand = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) => a.rank - b.rank || (a.suit ?? 9) - (b.suit ?? 9) || a.id - b.id);

const signed = (n: number): string => (n >= 0 ? `+${n}` : `-${Math.abs(n)}`);

const swingOf = (before: State, after: State): number => score(after, 0) - score(after, 1) - (score(before, 0) - score(before, 1));

/**
 * WHAT A MOVE DID, IN WORDS A STRANGER KNOWS. A viewer has never heard of a Bloom or a Blast, so
 * the display never names the move: it counts what they just watched happen. Every number is the
 * board's own difference between the two engine states.
 */
export const moveLabel = (_a: Action, before: State, after: State): string => {
  if (after.result?.winner === 0 && after.result.reason === 'strangle') return 'HOME SURROUNDED. YOU WIN.';
  const change = boardChange(before, after);
  if (before.actor === 1) {
    // the opponent's move, told from the player's side of the board
    if (after.result?.winner === 1 && after.result.reason === 'strangle') return 'YOUR HOME IS SURROUNDED.';
    const theirs = [...change.added, ...change.changed].filter((k) => after.board[k]?.owner === 1).length;
    const lost = [...change.removed, ...change.changed].filter((k) => before.board[k]?.owner === 0).length;
    // a tile of their own made stronger changes no score: say what it was
    if (lost === 0 && theirs >= 1 && score(after, 1) === score(before, 1)) return 'THEY GROW STRONGER.';
    if (theirs >= 1 && lost >= 1) return `THEY PLACE ${theirs}. YOU LOSE ${lost}.`;
    if (lost >= 1) return lost === 1 ? 'YOU LOSE 1 TILE.' : `YOU LOSE ${lost} TILES.`;
    return theirs === 1 ? 'THEY PLACE 1 TILE.' : `THEY PLACE ${theirs} TILES.`;
  }
  const placed = [...change.added, ...change.changed].filter((k) => after.board[k]?.owner === 0).length;
  const gone = [...change.removed, ...change.changed].filter((k) => before.board[k]?.owner === 1).length;
  const tiles = (n: number): string => (n === 1 ? '1 TILE' : `${n} TILES`);
  if (placed >= 1 && gone >= 2) return `${placed} PLACED. ${gone} WIPED OUT.`;
  if (gone >= 2) return `${tiles(gone)} WIPED OUT.`;
  if (placed >= 2) return `${tiles(placed)} AT ONCE.`;
  if (gone === 1) return placed ? '1 TILE TAKEN.' : '1 TILE WIPED OUT.';
  // a tile of the player's own made stronger changes no score: say what it was
  if (swingOf(before, after) === 0) return placed <= 1 ? '1 TILE STRONGER.' : `${placed} TILES STRONGER.`;
  const swing = swingOf(before, after);
  return `${tiles(Math.max(1, placed))}. ${signed(swing)} ${Math.abs(swing) === 1 ? 'POINT' : 'POINTS'}.`;
};

/**
 * A label as lines for the big display: one sentence a line; a long single sentence is broken at
 * the space nearest its middle, so the letters stay large.
 */
export const labelLines = (label: string): string[] => {
  const parts = label.split('. ').map((part, i, all) => (i < all.length - 1 ? `${part}.` : part));
  if (parts.length > 1 || label.length <= 13) return parts;
  const spaces = [...label].map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0);
  if (!spaces.length) return [label];
  const cut = spaces.reduce((best, i) => (Math.abs(i - label.length / 2) < Math.abs(best - label.length / 2) ? i : best), spaces[0]!);
  return [label.slice(0, cut), label.slice(cut + 1)];
};

/** The answer in words a stranger can follow: the cards by their colour and number. */
const describeAnswer = (a: Action, before: State): string => {
  const hand = before.hands[0];
  const COLOURS = ['green', 'purple', 'blue', 'red'];
  const card = (id: number): { colour: string; rank: number } | null => {
    const c = hand.find((h) => h.id === id);
    return c && c.suit !== null ? { colour: COLOURS[c.suit]!, rank: c.rank } : null;
  };
  const list = (words: string[]): string => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
  if (a.t === 'Bloom') {
    const cards = a.cards.map(card).filter((c): c is { colour: string; rank: number } => !!c);
    const oneColour = cards.every((c) => c.colour === cards[0]?.colour);
    const named = oneColour ? `the ${cards[0]?.colour} ${list(cards.map((c) => String(c.rank)))}` : `the ${list(cards.map((c) => `${c.colour} ${c.rank}`))}`;
    return `play ${named} together`;
  }
  if (a.t === 'MegaBomb') return 'play both Bombs together';
  if (a.t === 'PlayFruit') return 'play the Bomb';
  if (a.t === 'Sprout') {
    const c = card(a.card);
    const on = before.board[coordKey(a.coord)];
    return `${on && on.owner !== before.actor ? 'take their tile with' : 'play'} the ${c ? `${c.colour} ${c.rank}` : 'card'}`;
  }
  return 'end the turn';
};

// ---- the builder ----------------------------------------------------------------------------

/** How loud the look is, 1-10 (the game is a 3). It scales zoom, shake, flashes and particles. */
export type Look = { loudness: number };
export const DEFAULT_LOOK: Look = Object.freeze({ loudness: 7 });
const amount = (look: Look): number => Math.max(0.2, Math.min(1.5, look.loudness / 7));

/**
 * THE PACE of everything that moves. Owner, 2026-12-02: "make all the movement in clips a bit
 * slower, so it's easier to follow what's happening." Every move in every format is stretched by
 * this (0.8 = a quarter longer), on top of the format's own slow motion.
 */
export const PACE = 0.8;

/** How long the end card takes to lift back onto the first frame. */
export const LOOP_LIFT = 420;

/**
 * THE WON GAME'S ENDING (owner, 2026-12-02: "when it's 'you won' the board slowly transforms into a
 * tile and flies to the planet being placed there. And then the planet becomes the background ...
 * showing the depth of the game in 15 or 20 seconds: that winning game gives you a tile on the
 * planet. No extra words, explaining everything in this animation.").
 *
 * Times in ms from the start of the ending: the board gathers itself into one tile; the tile flies
 * down to the planet and lands on a free tile among other players' land; it sits there for a beat
 * under the game's own ring; the view pulls back to the whole planet; the card's words arrive over
 * it; the card holds, then lifts onto the clip's first frame like every other.
 *
 * A LOST GAME ENDS THERE TOO (owner, 2026-12-03: "when clip is lost, still make the transition into
 * the planet background in end screen smooth - and make it loose a tile rather than grow ... reusing
 * what we have, but make it loosing the tile on the planet"). The same telling with `lost` set: the
 * player's tile is already on the planet, lit; the board gathers into the tile of the land beside
 * it, flies down and lands ON the player's tile, which is theirs no longer; its light goes out and
 * the view pulls back over a planet with no tile of the player's on it.
 */
export type WinEnding = { gather: number; land: number; pullFrom: number; pullTo: number; words: number; lost?: boolean };
export const WIN_ENDING = Object.freeze({
  /** "Slowly": the board takes a good second to become a tile, its jagged edge melting into the tile's straight one. */
  gather: 1300, fly: 950, seat: 300, pull: 1300, words: 3250, card: 5600,
  /** The ending may start this much sooner (out of the still hold on the result) to keep a clip in its length. */
  spare: 900,
});
/** The formats that end on the game's result, so a won one may end on the planet. */
export const WIN_ENDING_FORMATS: readonly FormatId[] = Object.freeze(['spot', 'comeback', 'blitz', 'close', 'story', 'saga'] as FormatId[]);

/** How long the display's one line of character stays lit, and the beat of "…" before it speaks. */
export const VOICE_MS = 1250;
export const VOICE_LEAD = 460;

class Builder {
  /** The label the last move earned, so a format can end it when the next line begins. */
  label: TextCue | null = null;
  /** What the last move was, for the display's one line of character. */
  last = { mine: true, blast: false, bloom: false, tilesGone: 0, wins: false, loses: false };

  /**
   * THE DISPLAY'S ONE LINE of its own character, in the game's words (src/studio/voice.ts): it reacts
   * to the last move the way the game's display does. Once per clip; a second call is ignored.
   * Returns when the line has left.
   */
  voice(from: number, o: { comeback?: boolean; wins?: boolean; kind?: VoiceKind } = {}): number {
    const s = this.script;
    if (s.voice) return from;
    const kind = o.kind ?? voiceKindFor({ ...this.last, wins: o.wins ?? this.last.wins, comeback: !!o.comeback });
    const line = voiceLine(kind, `${s.id}|${s.scenes[0]?.momentId ?? ''}`);
    // it thinks for a beat ("…"), then speaks, with the soft tick the game's keys make
    const at = from + VOICE_LEAD;
    s.voice = { kind, text: line.text, at };
    this.text(from, at - 20, ['…'], 'hook', 'amber');
    this.sound(at, 'key', { gain: 0.8 });
    this.text(at, at + VOICE_MS, labelLines(line.text), 'hook', line.tone, { pop: true });
    return at + VOICE_MS + 100;
  }

  /** A ring on one side's home, when the turn changes hands. */
  pulse(at: number, state: State, side: 0 | 1): void {
    const key = Object.keys(state.board).find((k) => state.board[k]?.root && state.board[k]?.owner === side);
    if (key) this.script.pulses.push({ from: at, to: at + 1300, key, side });
  }

  readonly script: ClipScript;
  constructor(id: string, format: FormatId, number: number, hookVariant: number, readonly look: Look, readonly planetEnding = true) {
    this.script = {
      id, format, hookVariant, hookText: '', number, durationMs: 0, loop: false, difficulty: null,
      scenes: [], shots: [], texts: [], sounds: [], strikes: [], outlines: [], bursts: [], rings: [], shakes: [], flashes: [],
      countdown: [], score: [], clock: null, bars: [], intro: null, counts: [], pulses: [], voice: null, spots: [], endCard: { from: 0, to: 0, mode: 'full', out: 0 },
      facts: { answer: '', answerMove: 'EndAct', swing: 0, scoreBefore: [0, 0], scoreAfter: [0, 0], wins: false, loses: false, board: '' },
    };
  }

  scene(m: Moment, states: State[]): number {
    this.script.scenes.push({ momentId: m.id, level: m.level, states });
    return this.script.scenes.length - 1;
  }

  shot(scene: number, from: number, to: number, start = 0): Shot {
    const state = this.script.scenes[scene]!.states[start]!;
    const shot: Shot = { from, to, scene, start, steps: [], hand: { cards: sortHand(state.hands[0]), plays: [], lit: [] }, camera: [{ at: from, zoom: 1, focus: [] }] };
    this.script.shots.push(shot);
    return shot;
  }

  text(from: number, to: number, lines: string[], slot: TextCue['slot'] = 'hook', tone: Tone = 'ivory', extra: Partial<TextCue> = {}): void {
    this.script.texts.push({ from, to, lines, slot, tone, ...extra });
  }

  sound(at: number, name: string, extra: Partial<SoundCue> = {}): void {
    this.script.sounds.push({ at: Math.max(0, Math.round(at)), name, ...extra });
  }

  /** A hard cut between two shots: one bright frame and the card-flip take. */
  cut(at: number): void {
    this.script.flashes.push({ at, ms: 130, alpha: 0.22 * amount(this.look) });
    this.sound(at, 'flip', { gain: 0.7 });
  }

  /**
   * 3 · 2 · 1 with a soft tick each, `each` ms apart. The digits are shown on the big display
   * (nothing is ever laid over the board); `digits: false` keeps only the ticks.
   */
  count(at: number, each: number, digits = true): number {
    [3, 2, 1].forEach((n, i) => {
      if (digits) this.script.countdown.push({ at: at + i * each, ms: each, n });
      this.sound(at + i * each, 'timer', { gain: 0.75 + i * 0.12 });
    });
    return at + 3 * each;
  }

  /** The riser into a reveal: the game's soft swell, ending as the move begins. */
  riser(endsAt: number): void {
    this.sound(endsAt - 1250, 'rise', { gain: 1, bus: 'b' });
  }

  /**
   * Play one real move on a shot: cards leave the hand, tiles turn one after another, the camera
   * punches in, the score rolls. `slow` stretches time (0.45 = slow motion). Returns when the
   * board has settled.
   */
  play(shot: Shot, from: number, to: number, action: Action, at: number, slow = 1, opts: { label?: boolean; prefix?: string; quiet?: boolean; labelUntil?: number; window?: number } = {}): number {
    const s = this.script;
    const scene = s.scenes[shot.scene]!;
    const before = scene.states[from]!;
    const after = scene.states[to]!;
    const k = amount(this.look);
    const cuesBefore = s.sounds.length;
    const stretch = 1 / (slow * PACE);
    const change = boardChange(before, after);
    const target = targetOf(action) ?? change.added[0] ?? change.removed[0] ?? '0,0';
    const isStrike = action.t === 'MegaBomb' || action.t === 'PlayFruit';
    /** The opponent is the one moving (the two-turn story). */
    const foe = before.actor === 1;
    // a card's flight is never so slow that it hangs in the air; the tiles take the slow motion
    const flightMs = Math.min(1100, Math.round(420 * stretch));
    const count = change.added.length + change.changed.length + change.removed.length;
    // tiles turn one after another; a long run is fitted into its window so no clip drags
    const stagger = Math.max(60, Math.min(Math.round(95 * stretch), Math.round((opts.window ?? 3600) / Math.max(1, count))));
    const landMs = Math.min(Math.round(250 * stretch), Math.max(260, stagger * 3));
    let boardAt: number;

    if (isStrike) {
      const strikeMs = Math.round(760 * Math.min(stretch, 1.6));
      const area = action.t === 'MegaBomb' ? [...new Set([target, ...(after.lastResolution?.megaBomb?.destroyed?.map(coordKey) ?? [])])] : [target];
      s.strikes.push({ at, ms: strikeMs, target, area, cards: action.t === 'MegaBomb' ? 2 : 1 });
      if (!foe) for (const card of moveCards(action)) shot.hand.plays.push({ card, at, ms: Math.round(strikeMs * 0.3), to: target });
      boardAt = Math.round(at + strikeMs * 0.36);
      if (!opts.quiet) {
        this.sound(at, 'card', { gain: 0.8 });
        if (action.t === 'MegaBomb') {
          // the heavier hit: the Blast, with the Bomb's own take under it a fourth lower
          this.sound(boardAt - 40, 'blast', { gain: 1 });
          this.sound(boardAt - 40, 'bomb', { gain: 0.7, semis: -5, bus: 'b' });
        } else this.sound(boardAt - 40, 'bomb', { gain: 1 });
      }
      s.shakes.push({ at: boardAt, ms: action.t === 'MegaBomb' ? 520 : 340, amp: (action.t === 'MegaBomb' ? 16 : 9) * k });
      s.flashes.push({ at: boardAt, ms: 150, alpha: (action.t === 'MegaBomb' ? 0.5 : 0.3) * k });
      s.rings.push({ at: boardAt, ms: 620, key: target });
      s.bursts.push({ at: boardAt, key: target, kind: 'ember', count: Math.round((action.t === 'MegaBomb' ? 46 : 22) * k) });
    } else {
      const dest = destinations(action);
      dest.forEach((d, i) => {
        const theirs = foe ? before.hands[1].find((c) => c.id === d.card) : undefined;
        if (theirs) (shot.hand.foe ??= []).push({ card: theirs, at: at + i * Math.round(70 * stretch), ms: flightMs, to: d.key });
        else shot.hand.plays.push({ card: d.card, at: at + i * Math.round(70 * stretch), ms: flightMs, to: d.key });
        if (!opts.quiet) this.sound(at + i * Math.round(70 * stretch), 'card', { gain: 0.7 });
      });
      boardAt = at + flightMs;
      if (action.t === 'Bloom' && !opts.quiet) this.sound(boardAt - 80, dest.length >= 5 ? 'bloomGrand' : 'bloom', { gain: 0.9, bus: 'b' });
    }

    // The tiles, in the order the eye follows: the move's own hexes first, then outward.
    const named = action.t === 'Bloom' ? action.hexes.map(coordKey) : [target];
    const order = (keys: string[]): string[] => [...keys].sort((a, b) => {
      const ia = named.indexOf(a);
      const ib = named.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return hexDistance(a, target) - hexDistance(b, target) || a.localeCompare(b);
    });
    const placed = order([...change.added, ...change.changed]);
    const gone = order(change.removed);
    const tiles: TileAnim[] = [];
    let t = boardAt;
    placed.forEach((key, i) => {
      tiles.push({ key, at: t, ms: landMs, kind: before.board[key] ? 'turn' : 'land' });
      if (!opts.quiet) {
        const strength = after.board[key]?.strength ?? 1;
        // rising pitch, one note per tile: a Bloom climbs, a single tile sounds its own value
        if (action.t === 'Bloom') this.sound(t, 'bloomCard', { step: Math.min(8, i), gain: 0.95 });
        else this.sound(t, before.board[key] ? 'landTake' : 'land', { step: Math.max(0, Math.min(8, strength - 1)), gain: 1 });
      }
      if (after.terrain[key] === 'rich') {
        s.bursts.push({ at: t + landMs * 0.6, key, kind: 'gold', count: Math.round(26 * k) });
        if (!opts.quiet) this.sound(t + landMs * 0.6, 'gold', { step: 0, gain: 1 });
      } else if (!isStrike) s.bursts.push({ at: t + landMs * 0.6, key, kind: 'dust', count: Math.round(8 * k) });
      t += stagger;
    });
    if (!isStrike && placed.length) {
      s.shakes.push({ at: boardAt + landMs * 0.6, ms: 220, amp: 4 * k });
      s.flashes.push({ at: boardAt + landMs * 0.6, ms: 110, alpha: 0.14 * k });
    }
    const goneStagger = isStrike ? Math.min(stagger, Math.round(60 * stretch)) : stagger;
    if (!isStrike && gone.length) t += Math.round(120 * stretch);
    const cutFrom = t;
    gone.forEach((key, i) => {
      tiles.push({ key, at: t, ms: landMs, kind: 'leave' });
      // rising pitch as the tiles go, one glass note each
      if (!opts.quiet) this.sound(t, 'paint', { step: Math.min(8, i), gain: 0.9, bus: 'b' });
      t += goneStagger;
    });
    if (gone.length && !isStrike && !opts.quiet) {
      // the game's own sound for a cut, and its other one when the cut is the player's loss
      this.sound(cutFrom, foe ? 'cutMe' : gone.length >= 5 ? 'cutHuge' : gone.length >= 3 ? 'cutBig' : 'cut', { gain: 1 });
      s.shakes.push({ at: cutFrom, ms: 300, amp: 7 * k });
    }
    const lastTile = tiles.reduce((n, a) => Math.max(n, a.at + a.ms), boardAt);
    // THE COUNT: what the move is worth to each side, counted tile by tile from the scoring rule (a
    // tile is 1, a gold tile 2, a home 0). One number a side, in the game's own form for a cut.
    const worth = (state: State, key: string, who: 0 | 1): number => {
      const tile = state.board[key];
      return !tile || tile.owner !== who || tile.root ? 0 : state.terrain[key] === 'rich' ? 2 : 1;
    };
    const row = (key: string): number => axial(key)[1] + axial(key)[0] / 2;
    let taken: string | null = null;
    for (const side of [before.actor, before.actor === 0 ? 1 : 0] as (0 | 1)[]) {
      let n = 0;
      const ticks: { at: number; n: number; key: string }[] = [];
      for (const anim of tiles) {
        const d = worth(after, anim.key, side) - worth(before, anim.key, side);
        if (d === 0) continue;
        n += d;
        ticks.push({ at: anim.at + Math.round(anim.ms * 0.55), n, key: anim.key });
      }
      if (!ticks.length || n === 0) continue;
      // it sits above the highest tile it counts; when the other count is already there, below the lowest
      const high = ticks.reduce((best, x) => (row(x.key) < row(best.key) ? x : best), ticks[0]!);
      const low = ticks.reduce((best, x) => (row(x.key) > row(best.key) ? x : best), ticks[0]!);
      const below = high.key === taken;
      taken ??= high.key;
      const last = ticks.at(-1)!.at;
      s.counts.push({
        key: below ? low.key : high.key, below, side,
        tone: (side === 0) === n > 0 ? 'good' : 'bad',
        major: Math.abs(n) >= 3,
        ticks: ticks.map((x) => ({ at: x.at, n: x.n })),
        leave: last + 620,
      });
    }
    s.spots.push({ from: boardAt - 160, to: lastTile + 200, keys: [...new Set(tiles.map((a) => a.key))] });
    const settle = lastTile + 260;
    shot.steps.push({ at: boardAt, from, to, tiles, settle });

    // The camera: punch in on the move, drift across the change, pull back once it has settled.
    const focus = [...new Set([...named, ...placed, ...gone])].slice(0, 12);
    const zoom = 1 + (isStrike ? 0.5 : 0.42) * Math.min(1.2, k);
    shot.camera.push({ at: Math.max(shot.from, at - 60), zoom: shot.camera.at(-1)?.zoom ?? 1, focus: shot.camera.at(-1)?.focus ?? [] });
    shot.camera.push({ at: boardAt, zoom, focus: focus.slice(0, 3) });
    shot.camera.push({ at: lastTile, zoom: zoom * 0.96, focus });
    shot.camera.push({ at: settle + 500, zoom: 1, focus: [] });

    // The score rolls as the tiles change and slams when the last one lands.
    const pair: [number, number] = [score(after, 0), score(after, 1)];
    s.score.push({ at: boardAt, pair, roll: Math.max(300, lastTile - boardAt), slam: true });
    if (!opts.quiet) this.sound(lastTile, 'lock', { gain: 0.8, bus: 'b' });
    if (after.result?.winner === 0 && !opts.quiet) this.sound(lastTile + 180, 'win', { gain: 1 });
    if (after.result?.winner === 1 && !opts.quiet) this.sound(lastTile + 180, 'lose', { gain: 1 });

    // The opponent's move sounds the way the game plays it: duller and a little softer. The sounds
    // that are already the player's own (their loss, the result) are left as they are.
    if (foe) for (const cue of s.sounds.slice(cuesBefore)) if (!['cutMe', 'lose', 'win'].includes(cue.name)) cue.theirs = true;
    const other = foe ? 0 : 1;
    this.last = {
      mine: !foe,
      blast: action.t === 'MegaBomb',
      bloom: action.t === 'Bloom',
      tilesGone: [...change.removed, ...change.changed].filter((key) => before.board[key]?.owner === other && after.board[key]?.owner !== other).length,
      wins: after.result?.winner === 0,
      loses: after.result?.winner === 1,
    };
    if (opts.label !== false) {
      const words = labelLines(moveLabel(action, before, after));
      if (opts.prefix) words[0] = `${opts.prefix} ${words[0]}`;
      const tone: Tone = after.result?.winner === 0 ? 'green' : isStrike || foe ? 'red' : 'amber';
      this.text(boardAt + 120, opts.labelUntil ?? settle + 1400, words, 'hook', tone, { pop: true });
      this.label = s.texts.at(-1) ?? null;
    }
    return settle;
  }

  /** The end card, and the clip's length. */
  finish(endFrom: number, mode: 'full' | 'lower' = 'full'): ClipScript {
    const s = this.script;
    // the loop's end card is written on the big display: whatever was on it has left by then
    if (mode === 'lower') {
      s.endCard = { from: endFrom, to: endFrom + 1500, mode, out: 220 };
      s.durationMs = endFrom + 1500;
      for (const cue of s.texts) if (cue.from < endFrom && cue.to > endFrom - 120) cue.to = endFrom - 120;
    } else {
      // EVERY CLIP LOOPS (owner, 2026-12-02: "I like how most of them loop, embrace that"). The end
      // card covers the frame; behind it the first position is put back exactly as the clip began;
      // then the card lifts, and the last frame is the first frame.
      const hold = 1500;
      const lift = LOOP_LIFT;
      // A WON GAME ENDS ON THE PLANET: only where the engine says the game is won, and only in the
      // formats that end on the result. A LOST ONE ENDS THERE TOO, and there the tile is taken
      // (`won` below reads "ends on the planet"; `lost` says which of the two it is).
      const lost = s.facts.loses && !s.facts.wins;
      let won = this.planetEnding && (s.facts.wins || lost) && WIN_ENDING_FORMATS.includes(s.format);
      const w = WIN_ENDING;
      if (won) {
        // it never makes a clip too long: it starts a little sooner (the board is still there to be
        // read while it gathers), and where that is not enough the clip keeps the plain card
        const over = endFrom + w.card + lift - lengthLimits(s.format).max;
        if (over > w.spare) won = false;
        else if (over > 0) endFrom -= over;
      }
      // the first position goes back while the frame is covered: under the card, or under the planet
      const backAt = won ? endFrom + w.gather + w.fly : endFrom + 420;
      const end = endFrom + (won ? w.card : hold) + lift;
      s.endCard = { from: endFrom, to: end, mode, out: lift };
      if (won) {
        const land = w.gather + w.fly;
        s.endCard.win = { gather: w.gather, land, pullFrom: land + w.seat, pullTo: land + w.seat + w.pull, words: w.words };
        if (lost) {
          s.endCard.win.lost = true;
          // the same swell, low and quiet; the tile landing; the game's own cut on the player's tile
          this.sound(endFrom, 'rise', { gain: 0.45, semis: -7, bus: 'b' });
          this.sound(endFrom + land, 'landTop', { gain: 0.9 });
          this.sound(endFrom + land + 90, 'cutMe', { gain: 0.7 });
        } else {
          // the game's own sounds for it: the swell as the board gathers, the tile landing, the lock
          this.sound(endFrom, 'rise', { gain: 0.7, bus: 'b' });
          this.sound(endFrom + land, 'landTop', { gain: 1 });
          this.sound(endFrom + land + 70, 'lock', { gain: 0.6, bus: 'b' });
        }
      }
      s.durationMs = end;
      s.loop = true;
      const last = s.shots.at(-1)!;
      const first = s.shots[0]!;
      const wordsOff = won ? endFrom + 260 : backAt;
      for (const cue of s.texts) if (cue.to > wordsOff) cue.to = Math.max(cue.from + 1, wordsOff);
      last.to = backAt;
      const back = this.shot(first.scene, backAt, end, first.start);
      back.camera = [{ at: backAt, zoom: 1, focus: [] }];
      // the same fan as the opening, to the pixel (a near miss keeps a place for its missing card)
      if (first.hand.ghost) back.hand.ghost = first.hand.ghost;
      const opening = s.texts.filter((c) => c.from === 0 && c.instant);
      for (const cue of opening) s.texts.push({ ...cue, from: end - lift, to: end, instant: false, stay: true, pop: false });
      const openingScore = s.score[0];
      if (openingScore) s.score.push({ at: backAt, pair: openingScore.pair, roll: 0 });
    }
    const opens = s.scenes[s.shots[0]?.scene ?? 0]?.states[s.shots[0]?.start ?? 0];
    if (opens) {
      const home = (who: 0 | 1): string | undefined => Object.keys(opens.board).find((k) => opens.board[k]?.root && opens.board[k]?.owner === who);
      const mine = home(0);
      const theirs = home(1);
      if (mine && theirs) s.intro = { from: 250, to: 1650, mine, theirs };
    }
    if (!s.endCard.win) this.sound(endFrom + 60, 'finalTurns', { gain: 0.6 });
    for (const shot of s.shots) shot.camera.sort((a, b) => a.at - b.at);
    s.texts.sort((a, b) => a.from - b.from);
    s.sounds.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
    s.score.sort((a, b) => a.at - b.at);
    return s;
  }
}

const boardName = (m: Moment): string => (m.level === null ? 'the Practice board' : `campaign board ${m.level}`);

const setFacts = (b: Builder, m: Moment, before: State, after: State): void => {
  b.script.facts = {
    answer: describeAnswer(m.key, before),
    answerMove: m.key.t,
    swing: swingOf(before, after),
    scoreBefore: [score(before, 0), score(before, 1)],
    scoreAfter: [score(after, 0), score(after, 1)],
    wins: after.result?.winner === 0 || m.metrics.finalTurnWin,
    loses: false,
    board: boardName(m),
  };
};

/** The result, in two words a line: the player's score in green over the opponent's in red. */
const resultLines = (pair: readonly [number, number]): { lines: string[]; tones: Tone[] } => ({ lines: [`YOU ${pair[0]}.`, `THEM ${pair[1]}.`], tones: ['green', 'red'] });

const pad3 = (n: number): string => String(n).padStart(3, '0');
export const clipId = (format: FormatId, number: number): string => `${FORMAT_INFO[format].code}${pad3(number)}`;

// ---- hooks ----------------------------------------------------------------------------------

/**
 * EVERY SET OF HOOK LINES A FORMAT CAN OPEN WITH. A clip is offered exactly one set (which one is
 * the engine's answer: a line that claims a win is only in the set for a move that wins). `#` is
 * where the moment's own number goes. The Planner reads this table to compare the lines of one set
 * with each other (`chooseHook`, src/studio/planner.ts).
 */
export const HOOK_SETS: Readonly<Record<FormatId, Readonly<Record<string, readonly (readonly string[])[]>>>> = Object.freeze({
  spot: {
    win: [['ONE MOVE', 'WINS THIS.'], ['WIN IT IN', 'ONE MOVE.'], ['ONE MOVE', 'ENDS IT.']],
    best: [['ONE MOVE', 'IS BEST.'], ['FIND THE', 'BEST MOVE.'], ['CAN YOU', 'SEE IT?']],
  },
  flip: { all: [['WAIT FOR IT.'], ['ONE MOVE.', '# TILES.'], ['WATCH THE BOARD.']] },
  comeback: {
    lastTurn: [['DOWN #.', 'LAST TURN.'], ['# BEHIND.', 'ONE TURN LEFT.'], ['LAST TURN.', 'STILL LOSING.']],
    oneMove: [['DOWN #.', 'ONE MOVE.'], ['# BEHIND.', 'NOW WATCH.'], ['LOSING.', 'UNTIL THIS MOVE.']],
  },
  emh: { all: [['HOW FAR CAN', 'YOU GET?'], ['EASY. MEDIUM.', 'HARD.'], ['THREE BOARDS.', 'HOW MANY?']] },
  ab: { all: [['WOULD YOU', 'PLAY IT?'], ['A OR B?'], ['WHICH MOVE', 'IS BETTER?']] },
  blitz: { all: [['30 SECONDS.', 'ONE TURN.'], ['THE CLOCK', 'IS RUNNING.'], ['30 SECONDS', 'TO MOVE.']] },
  howto: { all: [['HOW TO PLAY.'], ['LEARN IT IN', '15 SECONDS.'], ['THREE IDEAS.', '15 SECONDS.']] },
  close: { all: [['ONE CARD SHORT.'], ['SO CLOSE.'], ['ONE CARD AWAY.']] },
  story: {
    heartbreak: [['THIS LOOKED', 'SO GOOD.'], ['WATCH IT', 'GO WRONG.'], ['ONE TURN', 'TOO SOON.']],
    strikeBack: [['THEY HIT', 'FIRST.'], ['WATCH THE', 'ANSWER.'], ['TWO TURNS.', 'ONE WINNER.']],
  },
  saga: {
    lastWord: [['THEY GET THE', 'LAST WORD.'], ['HIT. ANSWER.', 'HIT.'], ['THREE TURNS.', 'ONE ENDING.']],
    rally: [['AHEAD. BEHIND.', 'AHEAD.'], ['THREE TURNS.', 'WATCH THE LEAD.'], ['BACK AND', 'FORTH.']],
  },
});

/**
 * The hook lines on offer for a format and a moment. A line that claims a win is only offered when
 * the engine says the move wins; numbers come from the moment.
 */
export const hooksFor = (format: FormatId, moments: readonly Moment[]): string[][] => {
  const m = moments[0]!;
  const winning = m.metrics.wins || m.metrics.finalTurnWin;
  const deficit = m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0];
  const sets = HOOK_SETS[format];
  const use = (name: string, number?: number): string[][] => sets[name]!.map((line) => line.map((row) => (number === undefined ? row : row.replace('#', String(number)))));
  switch (format) {
    case 'spot':
      return use(winning ? 'win' : 'best');
    case 'flip':
      return use('all', m.metrics.changed);
    case 'comeback':
      return use(m.metrics.finalTurnWin ? 'lastTurn' : 'oneMove', deficit);
    case 'story':
      return use(m.story?.kind === 'heartbreak' ? 'heartbreak' : 'strikeBack');
    case 'saga':
      return use(m.story?.kind === 'lastWord' ? 'lastWord' : 'rally');
    default:
      return use('all');
  }
};

/** Can this format be made from these moments? The reason is shown to the owner when it cannot. */
export const fits = (format: FormatId, moments: readonly Moment[]): string | null => {
  const m = moments[0];
  if (!m) return 'no moment';
  const has = (k: Moment['kinds'][number]): boolean => m.kinds.includes(k);
  switch (format) {
    case 'spot':
      return has('puzzle') ? null : 'needs a position with one clear best move';
    case 'flip':
      return has('blast') || has('fullFlip') || has('bloom') || has('goldChain') ? null : 'needs a big Blast, Bloom or flip';
    case 'comeback':
      return has('comeback') ? null : 'needs a comeback';
    case 'emh': {
      const d = moments.map((x) => x.difficulty);
      return moments.length === 3 && moments.every((x) => x.kinds.includes('puzzle')) && d[0] === 'easy' && d[1] === 'medium' && d[2] === 'hard' ? null : 'needs an easy, a medium and a hard position, in that order';
    }
    case 'ab':
      return has('puzzle') && m.decoy ? null : 'needs a clear best move and a second move';
    case 'blitz':
      return has('puzzle') && isBlitzBoard(m.level) ? null : 'needs a clear best move on a Blitz board (campaign boards 30-70)';
    case 'howto':
      return has('howTo') && m.then ? null : 'needs a Bloom and a Blast in one turn';
    case 'close':
      return has('nearMiss') && m.missing ? null : 'needs a near miss';
    case 'story':
      return has('story') && m.story && storyTurns(m.story.kind) === 2 ? null : 'needs two turns in a row worth telling';
    case 'saga':
      return has('story') && m.story && storyTurns(m.story.kind) === 3 ? null : 'needs three turns in a row worth telling';
  }
};

export type BuildOptions = {
  number?: number; hookVariant?: number; look?: Look;
  /** `false`: a won clip ends on the plain card, not on the planet. */
  planetEnding?: boolean;
  /** The earned set you wear (the plan decides: src/studio/sets.ts). */
  set?: ClipSet | null;
};

// ---- the formats ----------------------------------------------------------------------------

const spot = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  b.script.difficulty = m.difficulty;
  const hintAt = 2600;
  const countAt = 5400;
  const shot = b.shot(scene, 0, 15000);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  // the question stays lit through the wordless hint, until the count takes the display
  b.text(0, countAt, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  // a slow push toward the board while the question hangs
  shot.camera.push({ at: hintAt, zoom: 1.06, focus: [] });
  // the wordless hint: the answer's cards light up, the rest step back
  shot.hand.lit.push({ cards: moveCards(m.key), from: hintAt, to: 7900, tone: 'amber' });
  b.sound(hintAt, 'rise', { gain: 0.55, semis: 5 });
  b.riser(7900);
  const revealAt = b.count(countAt, 800) + 100;
  shot.camera.push({ at: revealAt - 200, zoom: 1.1, focus: [] });
  const settled = b.play(shot, 0, 1, m.key, revealAt, 0.45, {});
  // what the move did, the display's own word on it, then where it leaves the game
  const result = resultLines(b.script.facts.scoreAfter);
  const saidAt = settled + 700;
  if (b.label) b.label.to = saidAt - 100;
  const resultAt = b.voice(saidAt, { wins: b.script.facts.wins });
  if (!b.script.facts.wins) b.text(resultAt, resultAt + 1800, result.lines, 'hook', 'ivory', { pop: true, tones: result.tones });
  else b.text(resultAt, resultAt + 1800, ['YOU WIN.'], 'hook', 'green', { pop: true });
  return b.finish(resultAt + 1900);
};

const flip = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  b.script.loop = true;
  const shot = b.shot(scene, 0, 0);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.sound(0, 'deckDown', { gain: 0.9 });
  shot.camera.push({ at: 900, zoom: 1.08, focus: [] });
  shot.hand.lit.push({ cards: moveCards(m.key), from: 350, to: 1000, tone: 'amber' });
  const settled = b.play(shot, 0, 1, m.key, 1000, 0.32, {});
  // the hook leaves as the first tile turns
  b.text(0, 1500, hook, 'hook', 'ivory', { instant: true });
  // the display's own word on it, once the last tile has turned
  if (b.label) b.label.to = settled + 400;
  const said = b.voice(settled + 500, { wins: b.script.facts.wins });
  // the compact end card rides the hold, so the loop's last frame can be the first frame again
  const endFrom = Math.max(said + 100, 5700);
  const rewindAt = endFrom + 1500 + 150;
  // the rewind: every tile goes back, fast, in reverse order
  const forward = shot.steps[0]!;
  const back = [...forward.tiles].reverse();
  const each = Math.min(90, Math.round(700 / Math.max(1, back.length)));
  const tiles: TileAnim[] = back.map((tile, i) => ({ key: tile.key, at: rewindAt + i * each, ms: 190, kind: tile.kind === 'land' ? 'leave' : tile.kind === 'leave' ? 'land' : 'turn' }));
  const rewound = rewindAt + back.length * each + 190;
  shot.steps.push({ at: rewindAt, from: 1, to: 0, tiles, settle: rewound + 120 });
  back.forEach((_, i) => b.sound(rewindAt + i * each, 'cutTick', { step: Math.min(8, i), gain: 0.6 }));
  b.sound(rewindAt - 40, 'shuffle', { gain: 0.7, semis: 4, bus: 'b' });
  shot.hand.resetAt = rewindAt + 120;
  b.script.score.push({ at: rewindAt, pair: b.script.facts.scoreBefore, roll: rewound - rewindAt });
  const end = rewound + 400;
  shot.camera.push({ at: rewindAt, zoom: 1, focus: [] });
  shot.camera.push({ at: end, zoom: 1, focus: [], cut: false });
  // the hook is back, fully lit, on the last frame: it is the first frame
  b.text(end - 300, end, hook, 'hook', 'ivory', { stay: true });
  shot.to = end;
  const s = b.finish(endFrom, 'lower');
  s.durationMs = end;
  return s;
};

const comeback = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  const shot = b.shot(scene, 0, 13000);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.text(0, 3300, hook, 'hook', 'red', { instant: true });
  b.sound(0, 'cutMe', { gain: 0.9 });
  shot.camera.push({ at: 2600, zoom: 1.07, focus: [] });
  shot.hand.lit.push({ cards: moveCards(m.key), from: 2300, to: 3500, tone: 'amber' });
  b.riser(3500);
  const settled = b.play(shot, 0, 1, m.key, 3500, 0.42, {});
  const [mine, theirs] = b.script.facts.scoreAfter;
  const verdict = after.result?.winner === 0 ? ['YOU WIN.'] : mine > theirs ? [`WON BY ${mine - theirs}.`] : ['WON ON STRENGTH.'];
  // a turn of the tide: the display says so in its own way
  const saidAt = settled + 700;
  if (b.label) b.label.to = saidAt - 100;
  const resultAt = b.voice(saidAt, { kind: 'comeback' });
  const result = resultLines(b.script.facts.scoreAfter);
  const verdictAt = after.result?.winner === 0 ? resultAt : resultAt + 1700;
  if (after.result?.winner !== 0) b.text(resultAt, verdictAt - 100, result.lines, 'hook', 'ivory', { pop: true, tones: result.tones });
  b.text(verdictAt, verdictAt + 2000, verdict, 'hook', 'green', { pop: true });
  if (after.result?.winner !== 0) b.sound(verdictAt, 'win', { gain: 1 });
  return b.finish(verdictAt + 2100);
};

const emh = (b: Builder, ms: readonly Moment[], hook: string[]): ClipScript => {
  const labels = ['EASY', 'MEDIUM', 'HARD'];
  const tones: Tone[] = ['green', 'amber', 'red'];
  const scenes = ms.map((m) => {
    const before = rebuildMoment(m);
    return { m, before, after: apply(before, m.key), index: b.scene(m, [before, apply(before, m.key)]) };
  });
  setFacts(b, scenes[2]!.m, scenes[2]!.before, scenes[2]!.after);
  b.script.facts.answer = scenes.map((s, i) => `${labels[i]}: ${describeAnswer(s.m.key, s.before)}`).join(' · ');
  const show = 2800;
  const intro = 1700;
  b.text(0, intro, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  scenes.forEach((s, i) => {
    const from = i * show;
    const shot = b.shot(s.index, from, from + show);
    shot.camera.push({ at: from + show, zoom: 1.08, focus: [] });
    b.script.score.push({ at: from, pair: [score(s.before, 0), score(s.before, 1)], roll: 0 });
    // the display names the level
    const named = i === 0 ? intro : from;
    b.text(named, from + show, [`${labels[i]}.`], 'hook', tones[i]!, { pop: true, stay: i < 2 });
    b.script.bars.push({ from: named + 200, to: from + show });
    if (i > 0) b.cut(from);
    for (let tick = 1; tick <= 3; tick++) b.sound(from + show - tick * 750, 'timer', { gain: 0.6 });
  });
  const answersAt = 3 * show;
  let t = answersAt;
  scenes.forEach((s, i) => {
    const each = 2600;
    const shot = b.shot(s.index, t, t + each);
    b.cut(t);
    b.script.score.push({ at: t, pair: [score(s.before, 0), score(s.before, 1)], roll: 0 });
    const moveAt = t + (i === 0 ? 650 : 200);
    if (i === 0) b.text(t, moveAt + 300, ['THE ANSWERS.'], 'hook', 'ivory', { pop: true });
    b.play(shot, 0, 1, s.m.key, moveAt, 0.85, { prefix: `${labels[i]}:`, labelUntil: t + each, window: 1000 });
    t += each;
  });
  // the display's own word on the hard one
  return b.finish(b.voice(t, { wins: false }));
};

const ab = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const afterKey = apply(before, m.key);
  const afterDecoy = apply(before, m.decoy!);
  // which letter is the better move is decided by the moment's id, so it is not always A
  const bestIsA = parseInt(m.id.slice(-2), 16) % 2 === 0;
  const moves = bestIsA ? [m.key, m.decoy!] : [m.decoy!, m.key];
  const afters = bestIsA ? [afterKey, afterDecoy] : [afterDecoy, afterKey];
  const scene = b.scene(m, [before, afters[0]!, afters[1]!]);
  setFacts(b, m, before, afterKey);
  b.script.facts.answer = `${bestIsA ? 'A' : 'B'}: ${describeAnswer(m.key, before)}`;
  const pair0: [number, number] = [score(before, 0), score(before, 1)];
  const tones: Tone[] = ['amber', 'cyan'];
  const hexesOf = (a: Action): string[] => (a.t === 'Bloom' ? a.hexes.map(coordKey) : [targetOf(a)!]);

  const ask = b.shot(scene, 0, 7600);
  b.script.score.push({ at: 0, pair: pair0, roll: 0 });
  b.text(0, 1500, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  [0, 1].forEach((i) => {
    const from = 1500 + i * 2100;
    const to = from + 2100;
    ask.hand.lit.push({ cards: moveCards(moves[i]!), from, to: to - 150, tone: tones[i]! });
    b.script.outlines.push({ from, to: to - 150, keys: hexesOf(moves[i]!), tone: tones[i]! });
    b.text(from, to - 150, [`MOVE ${i === 0 ? 'A' : 'B'}.`], 'hook', tones[i]!, { pop: true });
    ask.camera.push({ at: from + 500, zoom: 1.22, focus: hexesOf(moves[i]!) });
    b.sound(from, 'hex', { gain: 1 });
  });
  ask.camera.push({ at: 5700 + 400, zoom: 1, focus: [] });
  b.text(5700, 7600, ['A OR B?'], 'hook', 'ivory', { pop: true });
  b.script.outlines.push({ from: 5700, to: 7600, keys: hexesOf(moves[0]!), tone: tones[0]! }, { from: 5700, to: 7600, keys: hexesOf(moves[1]!), tone: tones[1]! });
  b.riser(7600);
  b.count(5800, 600, false);

  let t = 7600;
  [0, 1].forEach((i) => {
    const shot = b.shot(scene, t, t + 3300);
    b.cut(t);
    b.script.score.push({ at: t, pair: pair0, roll: 0 });
    b.play(shot, 0, i + 1, moves[i]!, t + 250, 0.6, { prefix: `${i === 0 ? 'A' : 'B'}:`, labelUntil: t + 3300, window: 1500 });
    t += 3300;
  });
  const verdict = b.shot(scene, t, t + 1700, bestIsA ? 1 : 2);
  b.cut(t);
  b.script.score.push({ at: t, pair: [score(afterKey, 0), score(afterKey, 1)], roll: 0 });
  b.text(t, t + 1700, [`${bestIsA ? 'A' : 'B'} WAS BETTER.`], 'hook', 'green', { pop: true });
  b.sound(t + 60, 'done', { gain: 1 });
  // the display's own word on the better move
  const best = boardChange(before, afterKey);
  b.last = {
    mine: true, blast: m.key.t === 'MegaBomb', bloom: m.key.t === 'Bloom',
    tilesGone: [...best.removed, ...best.changed].filter((k) => before.board[k]?.owner === 1 && afterKey.board[k]?.owner !== 1).length,
    wins: afterKey.result?.winner === 0, loses: false,
  };
  void verdict;
  return b.finish(b.voice(t + 1800));
};

const blitz = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  b.script.difficulty = m.difficulty;
  const shot = b.shot(scene, 0, 12500);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  // the words, then the clock itself takes the display until the move
  b.text(0, 2200, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'turn', { gain: 1 });
  // the real 30-second turn clock, run fast: 30 down to 4 in six seconds of video
  const moveAt = 6400;
  b.script.clock = { from: 300, to: moveAt, secFrom: 30, secTo: 4 };
  const perSecond = (moveAt - 300) / 26;
  for (let sec = 29; sec >= 4; sec--) {
    const at = 300 + (30 - sec) * perSecond;
    if (sec <= 9) b.sound(at, 'timer', { gain: 0.55 + (9 - sec) * 0.07 });
    else if (sec % 5 === 0) b.sound(at, 'key', { gain: 0.8 });
  }
  // the eye moves over the hand before it commits
  const cards = shot.hand.cards.map((c) => c.id);
  const used = moveCards(m.key);
  const others = cards.filter((id) => !used.includes(id));
  [others[0], others[others.length - 1], others[1]].filter((id): id is number => id !== undefined).forEach((id, i) => {
    shot.hand.lit.push({ cards: [id], from: 2000 + i * 950, to: 2000 + i * 950 + 800, tone: 'cyan' });
    b.sound(2000 + i * 950, 'card', { gain: 0.6 });
  });
  shot.hand.lit.push({ cards: used, from: 5000, to: moveAt, tone: 'amber' });
  shot.camera.push({ at: 5000, zoom: 1.08, focus: [] });
  b.riser(moveAt);
  const settled = b.play(shot, 0, 1, m.key, moveAt, 0.55, {});
  const saidAt = settled + 700;
  if (b.label) b.label.to = saidAt - 100;
  const leftAt = b.voice(saidAt, { wins: b.script.facts.wins });
  b.text(leftAt, leftAt + 1300, labelLines('4 SECONDS LEFT.'), 'hook', 'amber', { pop: true });
  return b.finish(leftAt + 1400);
};

const howto = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const mid = apply(before, m.key);
  const end = apply(mid, m.then!);
  const scene = b.scene(m, [before, mid, end]);
  setFacts(b, m, before, end);
  b.script.facts.answer = 'match cards, place them as tiles, bomb theirs';
  const shot = b.shot(scene, 0, 13080);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.text(0, 1300, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'start', { gain: 0.9 });
  // 1 — the meld
  b.text(1300, 4200, ['1. MATCH', 'THREE CARDS.'], 'hook', 'amber', { pop: true });
  shot.hand.lit.push({ cards: moveCards(m.key), from: 1300, to: 4400, tone: 'amber' });
  b.sound(1300, 'hex', { gain: 1 });
  // 2 — the tiles
  const bloomAt = 4500;
  const bloomed = b.play(shot, 0, 1, m.key, bloomAt, 0.5, { label: false, window: 1500 });
  // 3 — the Blast
  const blastAt = Math.min(10100, Math.max(9200, bloomed + 800));
  b.text(4400, blastAt - 900, ['2. PLACE', `${moveCards(m.key).length} TILES.`], 'hook', 'green', { pop: true });
  b.text(blastAt - 800, 13000 - VOICE_MS - VOICE_LEAD - 100, ['3. BOMB', 'THEIR TILES.'], 'hook', 'red', { pop: true });
  shot.hand.lit.push({ cards: moveCards(m.then!), from: blastAt - 800, to: blastAt, tone: 'red' });
  b.sound(blastAt - 800, 'hex', { gain: 1 });
  b.play(shot, 1, 2, m.then!, blastAt, 0.55, { label: false, window: 1300 });
  // the display's own word on the Blast, in the last second before the end card
  b.voice(13000 - VOICE_MS - VOICE_LEAD);
  return b.finish(15000 - 1500 - LOOP_LIFT);
};

const close = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  const miss = m.missing!;
  // what the missing card would have changed: asked of the engine, shown only as outlines
  const what: State = { ...before, hands: [[...before.hands[0], { id: MISSING_CARD_ID, suit: miss.suit, rank: miss.rank }], before.hands[1]] };
  const would = boardChange(what, apply(what, miss.move));
  const keys = [...new Set([...would.added, ...would.changed, ...would.removed])];
  const shot = b.shot(scene, 0, 12000);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.text(0, 2200, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  shot.hand.ghost = { suit: miss.suit, rank: miss.rank, from: 900, to: 6400 };
  const held = moveCards(miss.move).filter((id) => id !== MISSING_CARD_ID);
  shot.hand.lit.push({ cards: held, from: 900, to: 6400, tone: 'cyan' });
  b.sound(900, 'hex', { gain: 1 });
  b.text(2300, 6300, ['ONE CARD FROM', `${keys.length} TILES.`], 'hook', 'cyan', { pop: true });
  b.script.outlines.push({ from: 2300, to: 6400, keys, tone: 'cyan', dashed: true });
  shot.camera.push({ at: 2300, zoom: 1, focus: [] });
  shot.camera.push({ at: 3600, zoom: 1.28, focus: keys.slice(0, 8) });
  shot.camera.push({ at: 6000, zoom: 1.24, focus: keys.slice(0, 8) });
  shot.camera.push({ at: 6900, zoom: 1, focus: [] });
  b.sound(6400, 'illegal', { gain: 1 });
  b.text(6450, 7700, ['SO CLOSE.'], 'hook', 'red', { pop: true });
  const settled = b.play(shot, 0, 1, m.key, 7800, 0.55, {});
  // the display's own word on the move that was really played
  const saidAt = Math.max(10000, settled + 900);
  if (b.label) b.label.to = saidAt - 100;
  return b.finish(b.voice(saidAt, { wins: b.script.facts.wins }));
};

/**
 * TWO TURNS, AND THREE (owner, 2026-12-02: "an option for longer clips, with two moves in it. Enemy
 * and then player comeback. Or grow and then enemy cut and player lost screen", and later "make
 * option for 3 moves clip"). Every turn is replayed action by action from the real game: the
 * opponent's cards come down from above, the player's leave the hand, a drawn card slides into the
 * fan, a thrown one leaves it, and the display tells each turn in plain words. Between turns the
 * display gives the real score, then says whose turn it is while that side's home is ringed.
 */
const story = (b: Builder, m: Moment, hook: string[]): ClipScript => {
  const tale = m.story!;
  const line = tale.line;
  const states = storyStates(m);
  const first = states[0]!;
  const last = states.at(-1)!;
  const scene = b.scene(m, states);
  setFacts(b, m, first, last);
  // the turns: where each begins in the line, and where it starts to act (after its draw)
  const turns: { from: number; act: number; to: number; actor: 0 | 1 }[] = [];
  for (let i = 0; i < line.length; i++) {
    const actor = states[i]!.actor;
    if (!turns.length || turns.at(-1)!.actor !== actor) {
      let act = i;
      while (act < line.length && line[act]!.t === 'Draw' && states[act]!.actor === actor) act++;
      turns.push({ from: i, act, to: line.length, actor });
      if (turns.length > 1) turns.at(-2)!.to = i;
    }
  }
  const keyAt = line.findIndex((a) => JSON.stringify(a) === JSON.stringify(m.key));
  const lostTo = last.result?.winner === 1;
  b.script.facts.loses = lostTo;
  const said = describeAnswer(m.key, states[Math.max(0, keyAt)]!);
  b.script.facts.answer = tale.kind === 'strikeBack' ? `they hit first, then you ${said}`
    : tale.kind === 'heartbreak' ? `you ${said}, then they cut it down and win`
      : tale.kind === 'rally' ? `you ${said}, they hit back, and your next turn takes the lead again`
        : `they hit, you ${said}, and their next turn cuts it down and wins`;
  const moves = (from: number, to: number): number[] => {
    const out: number[] = [];
    for (let i = from; i < to; i++) {
      const c = boardChange(states[i]!, states[i + 1]!);
      if (c.added.length + c.removed.length + c.changed.length > 0) out.push(i);
    }
    return out;
  };
  const playAll = (shot: Shot, list: readonly number[], at: number, slow: number): number => {
    let settled = at;
    let from = at;
    for (const i of list) {
      if (b.label && from > at) b.label.to = from;
      settled = b.play(shot, i, i + 1, line[i]!, from, slow, { window: 1500 });
      from = settled + 600;
    }
    return settled;
  };
  const mids = [tale.scoreMid, ...(tale.scoreMid2 ? [tale.scoreMid2] : [])];
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.text(0, 1900, hook, 'hook', 'ivory', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  let at = 2000;
  let shot: Shot | null = null;
  let done = at;
  turns.forEach((turn, n) => {
    const mine = turn.actor === 0;
    const list = moves(turn.act, turn.to);
    const cards = list.flatMap((i) => moveCards(line[i]!));
    const lastTurn = n === turns.length - 1;
    if (n === 0) {
      shot = b.shot(scene, 0, 0, turn.act);
      shot.camera.push({ at: 1700, zoom: 1.05, focus: [] });
      if (mine) shot.hand.lit.push({ cards, from: 500, to: 2000, tone: 'amber' });
    } else {
      // the hand is the player's real hand at this point of the game: what was drawn slides in,
      // what was thrown away has left while the score was read
      const before: Shot = shot!;
      before.to = at;
      const next = b.shot(scene, at, at, turn.act);
      const held = new Set(before.hand.cards.map((c) => c.id));
      const kept = new Set(next.hand.cards.map((c) => c.id));
      const played = new Set(before.hand.plays.map((x) => x.card));
      const drawn = next.hand.cards.filter((c) => !held.has(c.id)).map((c) => c.id);
      const thrown = before.hand.cards.filter((c) => !kept.has(c.id) && !played.has(c.id)).map((c) => c.id);
      if (drawn.length) {
        next.hand.fresh = { cards: drawn, at: at + 80 };
        b.sound(at + 80, 'draw', { gain: 0.9 });
      }
      if (thrown.length) {
        before.hand.drops = thrown.map((card) => ({ card, at: at - 1400 }));
        b.sound(at - 1400, 'throw', { gain: 0.7 });
      }
      // whose turn it is: the words, and a ring on that side's home
      const moveAt = at + 1700;
      b.text(at, moveAt - 100, [mine ? 'YOUR TURN.' : 'THEIR TURN.'], 'hook', mine ? 'green' : 'red', { pop: true });
      b.pulse(at + 150, states[turn.act]!, turn.actor);
      if (mine) {
        next.hand.lit.push({ cards, from: at + 500, to: moveAt, tone: 'amber' });
        b.riser(moveAt);
      } else b.sound(at, 'turn', { gain: 0.9 });
      next.camera.push({ at: moveAt - 200, zoom: 1.06, focus: [] });
      shot = next;
      at = moveAt;
    }
    // the player's last turn is the one in slow motion
    done = playAll(shot!, list, at, mine ? (lastTurn ? 0.45 : 0.5) : 0.6);
    if (!lastTurn) {
      // where this turn leaves the score
      const mid = resultLines(mids[n]!);
      const midAt = done + 1000;
      if (b.label) b.label.to = midAt - 100;
      b.text(midAt, midAt + 1600, mid.lines, 'hook', 'ivory', { pop: true, tones: mid.tones });
      at = midAt + 1700;
    }
  });
  // the display's one line of character answers the last turn, then where it all ends
  const saidAt = done + 800;
  if (b.label) b.label.to = saidAt - 100;
  const mineLast = turns.at(-1)!.actor === 0;
  const resultAt = b.voice(saidAt, { comeback: mineLast, wins: last.result?.winner === 0 });
  const won = last.result?.winner === 0;
  if (won && last.result?.reason === 'strangle') {
    // the home is surrounded: there is no score to read, only the win
    b.text(resultAt, resultAt + 1800, ['YOU WIN.'], 'hook', 'green', { pop: true });
    return b.finish(resultAt + 1900);
  }
  const end = resultLines(b.script.facts.scoreAfter);
  b.text(resultAt, resultAt + 1700, end.lines, 'hook', 'ivory', { pop: true, tones: end.tones });
  if (!lostTo && !won) return b.finish(resultAt + 1800);
  // the game is over: the game's own word for how
  const overAt = resultAt + 1800;
  b.text(overAt, overAt + 1700, [won ? 'YOU WIN.' : 'YOU LOST.'], 'hook', won ? 'green' : 'red', { pop: true });
  if (lostTo && !b.script.sounds.some((c) => c.name === 'lose')) b.sound(overAt, 'lose', { gain: 1 });
  return b.finish(overAt + 1800);
};

/** Build the script for one clip. Throws when the moments do not fit the format. */
export const buildScript = (format: FormatId, moments: readonly Moment[], o: BuildOptions = {}): ClipScript => {
  const why = fits(format, moments);
  if (why) throw new Error(`${FORMAT_INFO[format].name}: ${why}`);
  const number = o.number ?? 1;
  const hooks = hooksFor(format, moments);
  const variant = ((o.hookVariant ?? 0) % hooks.length + hooks.length) % hooks.length;
  const hook = hooks[variant]!;
  const b = new Builder(clipId(format, number), format, number, variant, o.look ?? DEFAULT_LOOK, o.planetEnding !== false);
  b.script.hookText = hook.join(' ');
  if (o.set) b.script.set = o.set;
  const m = moments[0]!;
  switch (format) {
    case 'spot': return spot(b, m, hook);
    case 'flip': return flip(b, m, hook);
    case 'comeback': return comeback(b, m, hook);
    case 'emh': return emh(b, moments, hook);
    case 'ab': return ab(b, m, hook);
    case 'blitz': return blitz(b, m, hook);
    case 'howto': return howto(b, m, hook);
    case 'close': return close(b, m, hook);
    case 'story': return story(b, m, hook);
    case 'saga': return story(b, m, hook);
  }
};

/**
 * THE ANSWER CLIP: a short follow-up to a puzzle, made to post as a reply to the comments asking
 * for the answer. Same position, same move, same number; no question, straight to the reveal.
 */
export const buildAnswerScript = (m: Moment, number: number, look: Look = DEFAULT_LOOK): ClipScript => {
  if (!m.kinds.includes('puzzle')) throw new Error('The answer clip needs a position with one clear best move.');
  const b = new Builder(clipId('spot', number), 'spot', number, 0, look);
  const hook = ['THE ANSWER.'];
  b.script.hookText = hook.join(' ');
  b.script.answerClip = true;
  b.script.difficulty = m.difficulty;
  const before = rebuildMoment(m);
  const after = apply(before, m.key);
  const scene = b.scene(m, [before, after]);
  setFacts(b, m, before, after);
  const shot = b.shot(scene, 0, 8000);
  b.script.score.push({ at: 0, pair: b.script.facts.scoreBefore, roll: 0 });
  b.text(0, 1900, hook, 'hook', 'amber', { instant: true });
  b.sound(0, 'deckDown', { gain: 1 });
  shot.hand.lit.push({ cards: moveCards(m.key), from: 300, to: 2000, tone: 'amber' });
  shot.camera.push({ at: 1900, zoom: 1.08, focus: [] });
  b.riser(2000);
  const settled = b.play(shot, 0, 1, m.key, 2000, 0.45, {});
  const result = resultLines(b.script.facts.scoreAfter);
  const saidAt = settled + 700;
  if (b.label) b.label.to = saidAt - 100;
  const resultAt = b.voice(saidAt, { wins: b.script.facts.wins });
  if (!b.script.facts.wins) b.text(resultAt, resultAt + 1700, result.lines, 'hook', 'ivory', { pop: true, tones: result.tones });
  else b.text(resultAt, resultAt + 1700, ['YOU WIN.'], 'hook', 'green', { pop: true });
  return b.finish(resultAt + 1800);
};

// ---- sampling a script at a time (the painter and the tests share these) ---------------------

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
export const easeOut = (p: number): number => 1 - (1 - clamp01(p)) ** 3;
export const easeInOut = (p: number): number => {
  const x = clamp01(p);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

export const shotAt = (s: ClipScript, t: number): Shot => s.shots.find((shot) => t >= shot.from && t < shot.to) ?? s.shots.at(-1)!;

/** A text's light, 0-1: it comes up in 160 ms and goes in 200 ms. */
export const textAlpha = (cue: TextCue, t: number): number => {
  if (t < cue.from || t > cue.to) return 0;
  const up = cue.instant ? 1 : clamp01((t - cue.from) / 160);
  const down = cue.stay ? 1 : clamp01((cue.to - t) / 200);
  return Math.min(up, down);
};

/** Words lit at `t` (the end card and the watermark are the brand, not counted). */
export const wordsOnScreen = (s: ClipScript, t: number): number =>
  s.texts.filter((cue) => t >= cue.from && t < cue.to - 200).reduce((n, cue) => n + wordsIn(cue.lines), 0);

export type CamPose = { zoom: number; focus: string[]; mix: number; from: string[]; fromZoom: number };

/** The camera between two keys: where it was, where it is going, and how far along it is. */
export const cameraAt = (shot: Shot, t: number): CamPose => {
  const keys = shot.camera;
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1]!.at <= t) i++;
  const a = keys[i]!;
  const next = keys[i + 1];
  if (!next) return { zoom: a.zoom, focus: a.focus, mix: 1, from: a.focus, fromZoom: a.zoom };
  const p = next.cut ? 0 : easeInOut((t - a.at) / Math.max(1, next.at - a.at));
  return { zoom: a.zoom + (next.zoom - a.zoom) * p, focus: next.focus, mix: p, from: a.focus, fromZoom: a.zoom };
};

/** The score the LED shows at `t`: it rolls, one point at a time, toward the latest pair. */
export const scoreAt = (s: ClipScript, t: number): { pair: [number, number]; slam: number } => {
  let prev: [number, number] = s.score[0]?.pair ?? [0, 0];
  let out: [number, number] = prev;
  let slam = 0;
  for (const k of s.score) {
    if (k.at > t) break;
    const p = k.roll <= 0 ? 1 : clamp01((t - k.at) / k.roll);
    out = [Math.round(prev[0] + (k.pair[0] - prev[0]) * p), Math.round(prev[1] + (k.pair[1] - prev[1]) * p)];
    slam = k.slam && p >= 1 ? clamp01(1 - (t - k.at - k.roll) / 420) : 0;
    if (p >= 1) prev = k.pair;
  }
  return { pair: out, slam };
};

/** Which engine state the board has settled on at `t`, and the step in flight, if any. */
export const boardAtTime = (shot: Shot, t: number): { base: number; step: BoardStep | null } => {
  let base = shot.start;
  let step: BoardStep | null = null;
  for (const st of shot.steps) {
    if (t >= st.settle) base = st.to;
    else if (t >= st.at) {
      step = st;
      break;
    }
  }
  return { base, step };
};

/**
 * WHEN THE PLAYER CAN MOVE (owner, 2026-12-03: "the rim of the board during clips - follow behavior
 * from game - so the rim is highlighted only during player's turn", and "make available blooms on
 * hand be visible as bloom before they're being placed - by being highlighted like in the game").
 *
 * The game lights the board's rim only while a tap would be the player's own move
 * (web/src/player/turn-rim.ts): it is their turn, the game is not over, and nothing is moving on
 * the board. A shot's windows are exactly those stretches, read from the real states the shot
 * shows; each carries the cards the engine says could Bloom right then (the game's own bloom hint,
 * web/src/logic/tips.ts: "only groups the engine says can bloom right now").
 */
export type TurnWindow = {
  from: number;
  to: number;
  blooms: number[];
  /** The turn has just passed over from the opponent: the lamp comes on with one soft swell. */
  handed: boolean;
};
/** The rim comes up this fast once the board has settled, and goes down this fast when a move begins. */
export const TURN_LIGHT = Object.freeze({ in: 200, out: 180, swell: 620 });

const bloomsKnown = new WeakMap<State, number[]>();
const bloomCardsOf = (state: State): number[] => {
  let ids = bloomsKnown.get(state);
  if (!ids) {
    ids = [...new Set(bloomChoices(viewFor(state, 0)).flatMap((c) => c.cards.map((card) => card.id)))].sort((x, y) => x - y);
    bloomsKnown.set(state, ids);
  }
  return ids;
};

const windowsKnown = new WeakMap<Shot, TurnWindow[]>();
export const turnWindows = (s: ClipScript, shot: Shot): TurnWindow[] => {
  const known = windowsKnown.get(shot);
  if (known) return known;
  const states = s.scenes[shot.scene]?.states ?? [];
  const held = new Set(shot.hand.cards.map((c) => c.id));
  const out: TurnWindow[] = [];
  const canMove = (index: number): boolean => {
    const state = states[index];
    return !!state && state.phase !== 'GAME_OVER' && state.turnPlayer === 0 && state.actor === 0;
  };
  const open = (index: number, from: number, to: number, after: BoardStep | undefined): void => {
    const handed = !!after && after.to > after.from && states[after.from]?.actor === 1;
    if (to > from) out.push({ from, to, blooms: bloomCardsOf(states[index]!).filter((id) => held.has(id)), handed });
  };
  /** A step that is the player's own move (not the opponent's, and not the loop's rewind). */
  const mine = (step: BoardStep): boolean => step.to > step.from && canMove(step.from);
  const steps = [...shot.steps].sort((x, y) => x.at - y.at);
  let cursor = shot.from;
  let index = shot.start;
  let before: BoardStep | undefined;
  for (const step of steps) {
    // lit while the next thing to happen is the player's own move. It begins when its first card
    // leaves the hand, which is before its first tile turns.
    const starts = [...shot.hand.plays, ...s.strikes].map((x) => x.at).filter((at) => at >= cursor && at <= step.at);
    if (mine(step) && canMove(index)) open(index, cursor, Math.min(step.at, ...starts), before);
    cursor = step.settle;
    index = step.to;
    before = step;
  }
  // AFTER THE LAST MOVE the engine may still say "your turn" (a turn is only over once it is ended),
  // but in a clip the player's move IS the turn: once it has been played the lamp is down, and the
  // display tells the result. It stays lit only where the player has not moved yet: a shot that
  // just shows their position, the board after the opponent's move, or after the loop's rewind.
  const last = steps[steps.length - 1];
  const played = last ? mine(last) : index > 0 && canMove(index - 1) && states[index - 1]!.phase === 'ACT';
  if (!played && canMove(index)) open(index, cursor, shot.to, last);
  windowsKnown.set(shot, out);
  return out;
};

/** How brightly the rim is lit at `t` (0 the opponent's quiet trace, 1 the player's lamp), and the cards that could Bloom. */
export const turnAt = (s: ClipScript, shot: Shot, t: number): { light: number; swell: number; blooms: number[] } => {
  for (const w of turnWindows(s, shot)) {
    if (t < w.from || t >= w.to + TURN_LIGHT.out) continue;
    // a shot that opens on the player's turn opens lit: a clip's first frame is its last
    const opens = w.from <= shot.from;
    const up = opens ? 1 : Math.min(1, (t - w.from) / TURN_LIGHT.in);
    const down = t < w.to ? 1 : 1 - (t - w.to) / TURN_LIGHT.out;
    // THE LAMP COMES ON: when the turn passes over from the opponent, the rim swells once, softly,
    // and settles (one breath, never a loop; and never after the loop's rewind, whose last frame
    // must be the clip's first)
    const p = w.handed && !opens ? (t - w.from) / TURN_LIGHT.swell : 1;
    return { light: Math.max(0, Math.min(up, down)), swell: p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0, blooms: w.blooms };
  }
  return { light: 0, swell: 0, blooms: [] };
};

/** The Blitz clock's seconds at `t`, or null when the clip has no clock. */
export const clockAt = (s: ClipScript, t: number): number | null => {
  if (!s.clock) return null;
  const p = clamp01((t - s.clock.from) / (s.clock.to - s.clock.from));
  return Math.ceil(s.clock.secFrom + (s.clock.secTo - s.clock.secFrom) * p);
};

/**
 * Everything that decides what a frame looks like, as plain data. Two times with the same pose
 * paint the same frame, which is how the loop is proved to loop.
 */
export const poseAt = (s: ClipScript, t: number): unknown => {
  const shot = shotAt(s, t);
  const board = boardAtTime(shot, t);
  const cam = cameraAt(shot, t);
  const played = shot.hand.resetAt !== undefined && t >= shot.hand.resetAt ? [] : shot.hand.plays.filter((p) => t >= p.at).map((p) => p.card).sort();
  return {
    scene: shot.scene,
    board: board.step ? `${board.step.from}>${board.step.to}@${t - board.step.at}` : board.base,
    zoom: Math.round(cam.zoom * 1000) / 1000,
    focus: cam.zoom === 1 ? [] : cam.focus,
    // what is lit, not the order the cues were written in: two cues with the same words and light paint the same
    texts: s.texts.map((c) => `${c.slot}:${c.lines.join('|')}:${c.tone}:${Math.round(textAlpha(c, t) * 100)}`).filter((x) => !x.endsWith(':0')).sort(),
    intro: !!s.intro && t >= s.intro.from && t < s.intro.to,
    lights: s.spots.filter((x) => t >= x.from && t < x.to).length + s.counts.filter((x) => t >= x.ticks[0]!.at && t < x.leave + COUNT_LEAVE_MS).length + s.pulses.filter((x) => t >= x.from && t < x.to).length,
    lit: shot.hand.lit.filter((l) => t >= l.from && t < l.to).map((l) => l.cards),
    turn: Math.round(turnAt(s, shot, t).light * 100),
    played,
    score: scoreAt(s, t).pair,
    end: t >= s.endCard.from && t < s.endCard.to,
    count: s.countdown.filter((c) => t >= c.at && t < c.at + c.ms).map((c) => c.n),
    fx: [...s.strikes, ...s.shakes, ...s.flashes].filter((f) => t >= f.at && t < f.at + f.ms).length,
  };
};
