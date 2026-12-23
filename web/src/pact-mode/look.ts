// PACT on /test (docs/PACT.md section 13): what the table SAYS. Pure: no DOM, no clock. House rules (the
// owner's brief): the LED says at most three words, a card a few, and nothing is a paragraph.
import type { Player } from '../../../src/engine/index.js';
import { PACT_CONFIG, POWER_NUMBERS, POWER_USE, canGuess, canUse, couldHold, seenPact } from '../../../src/pact/index.js';
import type { PactState, PowerId, SeenPact } from '../../../src/pact/index.js';
import type { State } from '../../../src/engine/index.js';

export const POWER_WORDS: Readonly<Record<PowerId, { name: string; does: string; staged: string }>> = {
  double: { name: 'DOUBLE', does: 'Grow twice this turn', staged: 'ONE MORE GROW' },
  bridge: { name: 'BRIDGE', does: 'Grow on a rock', staged: 'GROWS ON A ROCK' },
  wall: { name: 'WALL', does: 'Turn a tile into rock', staged: 'A TILE TURNS TO ROCK' },
  steal: { name: 'STEAL', does: `Take a tile of ${POWER_NUMBERS.stealMax} or less`, staged: 'TAKES YOUR TILE' },
  hold: { name: 'HOLD', does: 'Stops the first cut', staged: 'THE CUT FAILED' },
  fresh: { name: 'FRESH HAND', does: 'Swap your whole hand', staged: 'A WHOLE NEW HAND' },
};

/**
 * THE PACT KEY'S LIGHT (owner, 2026-12-19: "a dark glass window that opens at the bulb icon while being
 * lit different colors for different statuses"). One lamp for your own power: out until you have
 * picked, ivory while you hold it, green when you can use it now, dim once used, red once lost.
 */
export type KeyLight = 'off' | 'live' | 'ready' | 'spent' | 'lost';
export const keyLight = (mine: SeenPact | null, ready: boolean): KeyLight => {
  if (!mine?.picked) return 'off';
  if (mine.status === 'held') return ready ? 'ready' : 'live';
  return mine.status === 'used' ? 'spent' : 'lost';
};
const LIGHT_WORD: Readonly<Record<KeyLight, string>> = { off: '', live: 'yours', ready: 'ready to use', spent: 'used', lost: 'gone' };

/** The key's spoken name: the light never speaks alone. */
export const keyLabel = (mine: SeenPact | null, light: KeyLight): string =>
  mine?.power ? `PACT. Your power: ${POWER_WORDS[mine.power].name.toLowerCase()}, ${LIGHT_WORD[light]}.` : 'PACT. Shows the three powers.';

/** LED lines (at most three words each, in characters the display draws). */
export const LED = {
  pick: 'PICK A POWER',
  take: 'TAKE IT?',
  yours: 'YOURS',
  theyPick: 'THEY PICKED',
  // short enough to stand still on the glass while you choose
  aim: 'TILE?',
  again: 'AGAIN?',
  theyUse: 'THEY USE',
  guess: (named: PowerId) => `${POWER_WORDS[named].name}?`,
  right: 'RIGHT',
  wrong: 'WRONG',
  hold: 'HOLD',
  notNow: 'NOT NOW',
} as const;

/** What the strip knows, read from the match by `factsOf`: public facts and my own secret, never theirs. */
export type TableFacts = {
  /** `soon`: before my pick; `pick`: I pick now; `look`: the table. */
  mode: 'soon' | 'pick' | 'look';
  offer: readonly PowerId[];
  mine: SeenPact;
  theirs: SeenPact;
  /** The powers they may still hold, as far as I can tell. */
  could: readonly PowerId[];
  /** Whether I may use mine and guess theirs now ('' yes), or why not. */
  use: '' | 'turn' | 'tile' | 'self' | 'spent';
  guess: '' | 'turn' | 'early' | 'mine' | 'theirs' | 'used' | 'over';
  /** The card I have chosen, and whether GUESS is waiting for its second press. */
  chosen: PowerId | null;
  armed: boolean;
};

export const factsOf = (ps: PactState, s: State, me: Player, o: { picking: boolean; chosen: PowerId | null; armed: boolean }): TableFacts => {
  const them: Player = me === 0 ? 1 : 0;
  const over = s.phase === 'GAME_OVER';
  const mine = seenPact(ps, me, me, over);
  const theirs = seenPact(ps, them, me, over);
  const yourTurn = s.turnPlayer === me && s.actor === me;
  return {
    mode: o.picking ? 'pick' : mine.picked ? 'look' : 'soon',
    offer: ps.offer, mine, theirs, could: couldHold(ps, me),
    use: !mine.power || mine.status !== 'held' || over ? 'spent' : POWER_USE[mine.power] === 'self' ? 'self' : canUse(ps, s, me) ? '' : yourTurn && s.phase !== 'DRAW' ? 'tile' : 'turn',
    guess: over ? 'over' : ps.seats[me].guessed ? 'used' : !theirs.picked ? 'early' : theirs.status !== 'held' ? 'theirs' : mine.status !== 'held' ? 'mine' : canGuess(ps, s, me) ? '' : 'turn',
    chosen: o.chosen, armed: o.armed,
  };
};

/** `worn`: a power that was used; its print is rubbed off. */
export type StripCard = { id: PowerId; name: string; does: string; tag: string; mine: KeyLight | null; out: boolean; worn: boolean; chosen: boolean; label: string };
export type StripKey = { act: 'help' | 'take' | 'use' | 'guess'; word: string; on: boolean; tone: 'main' | 'quiet'; label: string };
export type StripView = { lead: string; sub: string; light: KeyLight; cards: StripCard[]; choosing: boolean; keys: StripKey[]; closes: boolean };

/** What became of theirs, in a few words ('' while it is still a secret). */
export const theirsWords = (t: TableFacts): string => {
  const name = t.theirs.power ? POWER_WORDS[t.theirs.power].name : '';
  if (t.theirs.status === 'used') return `THEY USED ${name}`;
  if (t.theirs.status === 'out') return `THEIR ${name} IS GONE`;
  if (t.theirs.status === 'lost') return 'THEY LOST THEIRS';
  return t.guess === 'over' && name ? `THEY HELD ${name}` : '';
};

/**
 * THE STRIP: the three powers on the table side by side over the cockpit, and everything PACT asks is
 * asked there: the pick, the use, the guess. The board and the hand stay in view the whole time,
 * because that is what you decide from. This is what it says.
 */
export const stripView = (t: TableFacts): StripView => {
  const picking = t.mode === 'pick';
  const guessing = t.mode === 'look' && t.guess === '';
  const light = keyLight(t.mine, t.use === '');
  const cards = t.offer.map((id): StripCard => {
    const w = POWER_WORDS[id];
    const theirs = !picking && t.theirs.power === id;
    const out = guessing && !t.could.includes(id);
    const mine = t.mine.power === id ? light : null;
    return {
      id, name: w.name, does: w.does, tag: theirs ? 'THEIRS' : out ? 'NOT THEIRS' : '', mine, out, chosen: t.chosen === id,
      worn: mine === 'spent' || (theirs && t.theirs.status === 'used'),
      label: `${w.name.toLowerCase()}: ${w.does.toLowerCase()}${mine ? `, yours${mine === 'live' ? '' : `, ${LIGHT_WORD[mine]}`}` : ''}${theirs ? ', theirs' : ''}${out ? ', not theirs' : ''}`,
    };
  });
  const keys: StripKey[] = [];
  if (picking) {
    keys.push({ act: 'help', word: '?', on: true, tone: 'quiet', label: 'What is PACT?' });
    keys.push({ act: 'take', word: 'TAKE', on: !!t.chosen, tone: 'main', label: t.chosen ? `Take ${POWER_WORDS[t.chosen].name.toLowerCase()}` : 'Choose a power, then take it' });
  }
  if (guessing) keys.push({ act: 'guess', word: t.armed ? 'SURE?' : 'GUESS', on: !!t.chosen, tone: 'quiet', label: t.chosen ? `Guess ${POWER_WORDS[t.chosen].name.toLowerCase()}: if you are wrong you lose yours` : 'Choose the power they hold, then guess it' });
  if (t.mode === 'look' && t.mine.status === 'held' && t.use !== 'self' && t.use !== 'spent') {
    keys.push({ act: 'use', word: 'USE', on: t.use === '', tone: 'main', label: `Use ${POWER_WORDS[t.mine.power!].name.toLowerCase()}` });
  }
  const name = t.mine.power ? POWER_WORDS[t.mine.power].name : '';
  const lead = picking ? LED.pick : t.mode === 'soon' ? 'ONE IS YOURS SOON' : t.mine.status === 'used' ? `${name} USED` : t.mine.status === 'held' ? `YOU HOLD ${name}` : `YOUR ${name} IS GONE`;
  const news = theirsWords(t);
  const why = t.use === 'tile' ? 'NO TILE FOR IT NOW' : t.use === 'turn' ? 'AFTER YOU DRAW' : t.use === 'self' ? 'IT WORKS BY ITSELF' : '';
  const sub = picking ? 'IN SECRET. ONE USE.'
    : t.mode === 'soon' ? `YOU PICK ON YOUR TURN ${PACT_CONFIG.pickTurn}`
      : t.armed ? 'WRONG LOSES YOURS.' : guessing ? 'WHICH ONE IS THEIRS?' : news || why;
  return { lead, sub, light, cards, choosing: picking || guessing, keys, closes: !picking };
};

/** A guess, staged: who, the verdict, and what it cost; `good` is from my side of the table. */
export const guessWords = (mine: boolean, right: boolean): { who: string; verdict: string; then: string; good: boolean } => ({
  who: mine ? 'YOU GUESS' : 'THEY GUESS',
  verdict: right ? LED.right : LED.wrong,
  then: mine === right ? 'THEIRS IS GONE' : 'YOURS IS GONE',
  good: mine === right,
});

/** Their power, staged: what it does, and to which of my tiles (`mine`, its strength). */
export const theirUse = (power: PowerId, mine: number | null): string =>
  mine !== null && power === 'steal' ? `TAKES YOUR ${mine}` : mine !== null && power === 'wall' ? `CRUSHES YOUR ${mine}` : POWER_WORDS[power].staged;

/** The log's line for a power (the rest of the log speaks the same way). */
export const usedLine = (mine: boolean, power: PowerId): string => `${mine ? 'You' : 'The opponent'} used ${POWER_WORDS[power].name}`;
/** The result card's line under the score, with what they held when it was never shown. */
export const endLine = (ps: PactState, me: Player): string => {
  const them = ps.seats[me === 0 ? 1 : 0];
  return them.power && (them.status === 'held' || them.status === 'lost') ? `PACT \u00b7 THEY HELD ${POWER_WORDS[them.power].name}` : 'PACT';
};
