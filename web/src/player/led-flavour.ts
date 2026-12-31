// Cockpit-sign flavour: short asides that stay out of the way of the facts. Presentation
// only. The engine's RNG is never read and no game state or rule depends on any of this.
//
// Two rules keep it feeling like one instrument instead of a quote machine:
//   1. It is a treat: roughly FLAVOUR_RATE percent of eligible moments get a reaction, a face or a line, after the fact.
//   2. It never repeats: a line cannot come back until its whole pool has been seen, a kind
//      never speaks twice in a row, and a refilled pool keeps its last line out of the first slot.
import type { LedFace, LedTone } from './led-cells.js';

/** `face`: what the Dot's eyes do instead of a line, about every other time. */
export type FlavourPool = { lines: readonly string[]; face: LedFace; tone: LedTone; rival?: true };

/**
 * Share of eligible moments that earn a reaction after their fact (%). It was 14, about one a game: the owner asked for
 * "more character, more variety" (2026-12-31).
 */
export const FLAVOUR_RATE = 30;

/** The Dot speaks in ivory: green and red are the referee's numbers, amber is the step. */
const VOICE = 'ivory';

/** THE SPECTATOR: short words (1-6 characters) and faces, on the player's side. Online, and levels 1-9. */
export const FLAVOUR_POOLS = {
  'cut-theirs': { tone: VOICE, face: 'grin', lines: ['NICE', 'CLEAN', 'SNAP', 'CLIP', 'ZAP', 'NIP', 'SWISH', 'GOOD', 'YES', 'HA.'] },
  'cut-mine': { tone: VOICE, face: 'wince', lines: ['OUCH', 'RIP', 'RUDE.', 'OOF', 'YIKES', 'HURT', 'UGH', 'NOPE', 'CREAK', 'OW.'] },
  'loss': { tone: VOICE, face: 'wince', lines: ['OUCH', 'RIP', 'OOF', 'UGH', 'NOPE', 'YIKES', 'HURT', 'OW.'] },
  'mega': { tone: VOICE, face: 'wide', lines: ['BOOM', 'OH.', 'BOOM!', 'BIG', 'WOW', 'CRASH', 'HA.', 'YES', 'WHOOM', 'YEAH'] },
  'mega-hit': { tone: VOICE, face: 'wince', lines: ['RUDE.', 'OH.', 'YIKES', 'OOF', 'NO.', 'UGH', 'WHY.', 'OW.', 'HEY.', 'WOW'] },
  'bloom': { tone: VOICE, face: 'grin', lines: ['NICE', 'OOOH', 'CLEAN', 'LUSH', 'POP', 'SNAP', 'YES', 'OH.', 'GROW', 'WOW'] },
  'comeback': { tone: VOICE, face: 'wink', lines: ['BACK', 'HELLO', '♥', 'PHEW', 'YES', 'UP', 'CLIMB', 'HOLD', 'NICE', 'GOOD'] },
  'lead-you': { tone: VOICE, face: 'wink', lines: ['BOLD', 'AHEAD', 'UP', 'YES', 'NICE', 'OOOH', 'GOOD', 'PUSH'] },
  'lead-them': { tone: VOICE, face: 'tear', lines: ['UH OH', 'NO.', 'OOF', 'WATCH', 'HMM', 'HOLD'] },
} as const satisfies Record<string, FlavourPool>;

/**
 * THE OPPONENT'S VOICE (owner, 2026-11-11): in offline free play (practice, level 10+, Blitz) the sign
 * is the opponent, commentator and judge in one — dry, exact, with a punchline, never overused. Same
 * moments as the neutral sign (kind names read from the player's side: 'cut-theirs' = you cut the
 * opponent), plus the end of a game. Online games and levels 1-9 keep the neutral pools above.
 * The owner's own lines are kept exactly as given (the sign shows capitals).
 *
 * SAID IN BEATS (2026-12-31): a line is one to three words-at-a-time, a second each, whole on the glass (beatsOf). Long
 * lines used to scroll and were taken off after one second, so "NOTHING PERSONAL" was only ever "NOTHI".
 */
export const RIVAL_POOLS = {
  'cut-theirs': { tone: VOICE, face: 'wince', rival: true, lines: ['Auch!', 'damn!', 'RUDE.', 'NOTED.', 'I SAW THAT', 'OK. WAR.', 'WHY THO', 'FILED: RUDE', 'HEY! MINE!', 'BRUH.'] },
  'cut-mine': { tone: VOICE, face: 'smug', rival: true, lines: ['GOT U', 'hehehe', 'SNIP.', 'MINE NOW', 'CALLED IT', 'SO CLEAN', 'YOINK', 'TIMBER!', 'SNACK.'] },
  'loss': { tone: VOICE, face: 'smug', rival: true, lines: ['GOT U', 'hehehe', 'TIDY.', 'NOTHING PERSONAL', 'TOLD YOU', 'OOPS.'] },
  'mega': { tone: VOICE, face: 'wide', rival: true, lines: ['Heeey easy girl', 'Auch!', 'damn!', 'TOO MUCH', 'OK THAT HURT', 'MY EARS'] },
  'mega-hit': { tone: VOICE, face: 'grin', rival: true, lines: ['hehehe', 'GOT U', 'BOOM. SORRY.', 'NOT SORRY', 'PHYSICS.', 'TADA!'] },
  'bloom': { tone: VOICE, face: 'wide', rival: true, lines: ['SHOW-OFF', 'PRETTY. RUDE.', 'OK FLORIST', 'NOTED.', 'FANCY.', 'OH WOW.'] },
  'comeback': { tone: VOICE, face: 'wide', rival: true, lines: ['damn!', 'PLOT TWIST', 'WAIT WHAT', 'NEW PLAN', 'HOW?'] },
  'lead-you': { tone: VOICE, face: 'smug', rival: true, lines: ['FOR NOW.', 'ALLOWED.', 'STILL FINE', 'ENJOY IT. BRIEFLY.', 'HMM. OK.'] },
  'lead-them': { tone: VOICE, face: 'grin', rival: true, lines: ['hehehe', 'COMFY.', 'AS USUAL', 'LOOKING GOOD'] },
  'win': { tone: VOICE, face: 'tear', rival: true, lines: ['GG. RESPECT.', 'damn!', 'REMATCH. NOW.', 'I LET U. NO.', 'TEACH ME'] },
  'lose': { tone: VOICE, face: 'grin', rival: true, lines: ['GOT U', 'GG. NEXT.', 'hehehe', 'TOO EASY', 'AGAIN?'] },
} as const satisfies Record<string, FlavourPool>;

/** A beat is a second long, so it stays bigger than the longest still word. */
const BEAT_LETTERS = 8;
/** A line as the glass says it: sentence by sentence, and as many words at a time as stand still on it. */
export const beatsOf = (line: string): string[] => line.replace(/([.:!]) /g, '$1\n').split('\n').flatMap((sentence) => sentence.split(' ').reduce<string[]>((beats, word) => {
  const last = beats.at(-1);
  if (last !== undefined && `${last} ${word}`.length <= BEAT_LETTERS) beats[beats.length - 1] = `${last} ${word}`;
  else beats.push(word);
  return beats;
}, []));

/** What a moment earned: the Dot's eyes, or a line in beats. */
export type Reaction = { face: LedFace } | { beats: readonly string[] };

/** The opponent reacts at most this many times in one game (on top of the gate). */
export const RIVAL_GAME_CAP = 4;
/**
 * The sign OPENS UP as the player plays (owner, 2026-11-11: "he'd get more personality as player plays
 * more games but capped - keep it"): the opponent's lines a game grow with finished games, to the cap.
 */
export const rivalCapFor = (gamesPlayed: number) =>
  gamesPlayed < 2 ? 2 : gamesPlayed < 6 ? 3 : RIVAL_GAME_CAP;

const fnv = (text: string) => {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
};

/** The reproducible probability gate: the same event key always makes the same call. */
export const flavourGate = (key: string) => fnv(key) % 100 < FLAVOUR_RATE;

/**
 * A shuffled bag per event kind. A line cannot repeat until every other line of its pool has
 * been seen, and the kind that just spoke is muted for the next moment of the same kind.
 */
export class FlavourDeck {
  private bags = new Map<string, { order: number[]; pos: number }>();
  private lastLine = '';
  private lastKind = '';
  private salt = 1;

  /** Opponent lines shown this game (capped by RIVAL_GAME_CAP). */
  private rivalShown = 0;
  private rivalCap = RIVAL_GAME_CAP;
  /** How many opponent lines this player has earned per game (rivalCapFor). */
  setRivalCap(cap: number) { this.rivalCap = Math.max(0, Math.min(RIVAL_GAME_CAP, Math.floor(cap))); }

  reset() { this.bags.clear(); this.lastLine = ''; this.lastKind = ''; this.salt = 1; this.rivalShown = 0; this.faceLast = false; }

  /** The last reaction was a face: the next one is a line, and so on. One of the two, never both: a reaction is quick. */
  private faceLast = false;

  /** A reaction for this eligible moment, or null to stay on the plain fact. */
  draw(kind: string, pool: FlavourPool, key: string): Reaction | null {
    const backToBack = kind === this.lastKind;
    this.lastKind = kind;
    if (backToBack || !flavourGate(key)) return null;
    if (pool.rival && this.rivalShown >= this.rivalCap) return null;
    if (pool.rival) this.rivalShown++;
    // (the first one of a game is either: by the moment's own key)
    this.faceLast = this.lastLine === '' && !this.faceLast ? fnv(`face:${key}`) % 2 === 0 : !this.faceLast;
    if (this.faceLast) return { face: pool.face };
    return { beats: beatsOf(this.next(kind, pool.lines) ?? '') };
  }

  /** Raw bag draw (no gate). Returns a line, refilling a fresh shuffled bag when spent. */
  pick(kind: string, pool: FlavourPool): string | null {
    return this.next(kind, pool.lines);
  }

  private next(kind: string, lines: readonly string[]): string | null {
    let bag = this.bags.get(kind);
    if (!bag || bag.pos >= bag.order.length) {
      const salt = this.salt++;
      const order = [...lines.keys()].sort(
        (a, b) => (fnv(`${kind}:${salt}:${a}`) - fnv(`${kind}:${salt}:${b}`)) || a - b);
      // Keep the line just shown out of the first slot after a refill.
      if (order.length > 1 && lines[order[0]!] === this.lastLine) order.push(order.shift()!);
      bag = { order, pos: 0 };
      this.bags.set(kind, bag);
    }
    const line = lines[bag.order[bag.pos++]!] ?? null;
    if (line) this.lastLine = line;
    return line;
  }
}
