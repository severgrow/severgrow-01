// FACE DOWN in words (docs/game/FACE-DOWN.md): the key, the short rules, the display's lines and the history sheet's.
// Nothing here ever says a number the player may not know. Pure.
import { coordKey } from '../../../src/engine/index.js';
import type { Action, Player, State } from '../../../src/engine/index.js';
import { applyFace, fightsOf, kindUnder } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { OPP } from '../../../src/strings.js';
import type { Step } from '../logic/anim.js';

export type RulePicture = 'hidden' | 'fight' | 'lost' | 'again';
export const FACE_DOWN = Object.freeze({
  key: 'Face Down',
  title: 'Face Down',
  /** One line for each thing that is different from the plain game. */
  rules: [
    { picture: 'hidden', line: 'Tiles lie face down. You only see your own numbers.' },
    { picture: 'fight', line: 'Land on their tile and it turns up. The higher number wins.' },
    { picture: 'lost', line: 'Not higher? You lose that card, and a Bloom stops there.' },
    { picture: 'again', line: 'Strengthen your tile to turn it face down again.' },
  ] as readonly { picture: RulePicture; line: string }[],
  play: 'Play',
  gotIt: 'Got it',
  allRules: 'All the rules',
  close: 'Close',
  label: 'Face Down match',
  started: (theyStart: boolean): string => `New Face Down match. ${theyStart ? `${OPP.label} goes first.` : 'You go first.'}`,
});

/** A tile's spoken description, in place of "tile, strength N". */
export const spokenTile = (mine: boolean, strength: number, down: boolean): string =>
  !down ? `tile, strength ${strength}, face up` : mine ? `tile, strength ${strength}, face down` : 'tile, face down';

/** How the fights of a match went for `me`, attacking or attacked, from its opening position and its moves. */
export const fightTally = (start: State, log: readonly Action[], me: Player): { won: number; all: number } => {
  let s = start as FaceState, won = 0, all = 0;
  for (const a of log) {
    if (s.phase === 'ACT') for (const f of fightsOf(s, a)) { all++; if (f.won === (s.turnPlayer === me)) won++; }
    s = applyFace(s, a);
  }
  return { won, all };
};
/** The result card's second line. */
export const resultLine = ({ won, all }: { won: number; all: number }): string =>
  all ? `${FACE_DOWN.label} · ${won} of ${all} fight${all === 1 ? '' : 's'} won` : FACE_DOWN.label;

type Fight = Pick<Extract<Step, { k: 'fight' }>, 'card' | 'stood' | 'won'>;
/** As high as a growth's own sum (+2): lower, and the display threw away a fight that came while the sum was on it. */
export const FIGHT_PRIORITY = 80;
/** The dot display's line for a fight, short enough to stand still: the attacking number first. */
export const fightLine = ({ card: { rank }, stood }: Fight): string => `${rank}${rank > stood ? '>' : rank < stood ? '<' : '='}${stood}`;
/** The whole message for the display. Asked for by the fight's stage, and without it (no connection), so an outcome is never left unexplained. */
export const fightMessage = (step: Extract<Step, { k: 'fight' }>, me: Player) =>
  ({ message: fightLine(step), priority: FIGHT_PRIORITY, duration: 1100, mode: (step.player === me) === step.won ? 'green' : 'red', keep: true }) as const;

/** The history sheet's line; `plain` is the plain game's own, which would name a card of theirs that lies face down. */
export const describeFace = (before: State, a: Action, steps: readonly Step[], me: Player, plain: string): string => {
  const mine = before.actor === me, who = mine ? 'You' : OPP.The,
    // against a number already up nobody turns anything over: the plain overgrow plays, and the numbers are the board's
    fights = [
      ...steps.filter((s) => s.k === 'fight').map((s) => ({ rank: s.card.rank as number, stood: s.stood, won: s.won })),
      ...fightsOf(before as FaceState, a).filter((f) => !f.hidden),
    ];
  const cut = steps.reduce((n, s) => n + (s.k === 'sever' ? s.keys.length : 0), 0), tail = cut ? ` ${cut} tile${cut === 1 ? '' : 's'} cut off.` : '';
  if (fights.length) {
    // cards behind a lost fight never landed: they are still in the hand
    const landed = steps.reduce((k, s) => k + (s.k === 'grow' ? s.tiles.length : 0), 0), back = a.t === 'Bloom' ? a.cards.length - landed - fights.filter((s) => !s.won).length : 0;
    return `${who} attacked: ${fights.map((s) => (s.won ? `${s.rank} beat ${s.stood}` : `${s.stood} held against ${s.rank}`)).join(', ')}.${back > 0 ? ` ${back} card${back === 1 ? '' : 's'} stayed in ${mine ? 'your' : 'their'} hand.` : ''}${tail}`;
  }
  if (a.t === 'PlayFruit' && kindUnder(before.board[coordKey(a.target)])) return `${who} used a Bomb on a tile lying face down.${tail}`;
  if (mine) return plain;
  const n = steps.reduce((k, s) => k + (s.k === 'grow' ? s.tiles.length : 0), 0);
  if (a.t === 'Bloom') return `${who} Bloomed ${n} tile${n === 1 ? '' : 's'}, face down.${tail}`;
  if (a.t === 'Sprout') return steps.some((s) => s.k === 'strengthen') ? `${who} strengthened a tile and turned it face down.` : `${who} grew a tile, face down.${tail}`;
  return plain;
};
