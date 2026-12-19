// PACT on /test (docs/PACT.md, Phase 3): what the plates SAY and the finish card COUNTS. Pure: no
// DOM, no clock. House rules (the owner's brief): the LED says at most three words, a plate at most
// two, and nothing is a paragraph.
import type { GameResult } from '../../../src/engine/index.js';
import { PACT_CONFIG, pactById } from '../../../src/pact/index.js';
import type { PactEnding, PactKind, PactStatus, PlateView } from '../../../src/pact/index.js';
import type { FinishResult } from '../logic/log.js';

/** A true minus sign, so "−6" never reads as a dash. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0');

/** What a pick can pay: completed, and lost (failed or broken). Gold pays double and costs V. */
export const stakes = (pact: string, gold: boolean): { win: number; lose: number } => {
  const v = pactById(pact).value;
  return { win: gold ? v * PACT_CONFIG.goldWin : v, lose: gold ? -v * PACT_CONFIG.goldLoss : 0 };
};

/**
 * The stake of naming `named`: right +V, wrong -V, the named pact's plain value (owner, 2026-12-19,
 * pact-0.9: a call is never doubled, gold or not).
 */
export const callStake = (named: string): number => pactById(named).value;

/** Gold is for goals and end pacts only (owner, 2026-12-17: no gold on vows). */
export const goldAllowed = (kind: PactKind): boolean => kind !== 'vow';

export const KIND_WORD: Readonly<Record<PactKind, string>> = { goal: 'GOAL', end: 'AT THE END', vow: 'VOW' };

/** The plate as drawn. `tree`/`name` only when its face is shown to this viewer. */
export type PlateLook = {
  face: 'sealed' | 'up';
  gold: boolean;
  status: PactStatus;
  tree: string | null;
  name: string | null;
  pact: string | null;
};

export const plateLook = (view: PlateView | null): PlateLook | null => {
  if (!view) return null;
  if (view.face === 'down') return { face: 'sealed', gold: view.gold, status: 'sealed', tree: null, name: null, pact: null };
  const def = pactById(view.pact);
  return { face: 'up', gold: view.gold, status: view.status, tree: def.tree, name: def.name, pact: def.id };
};

/** The plate's state in two words or fewer, for its spoken name and the expanded view. */
export const STATUS_WORD: Readonly<Record<PactStatus, string>> = {
  sealed: 'SEALED', punched: 'PUNCHED', broken: 'BROKEN', burned: 'BURNED', kept: 'KEPT', failed: 'FAILED',
};

/** A plate's spoken name: whose it is, then what can be seen of it. */
export const plateLabel = (look: PlateLook, mine: boolean): string => {
  const who = mine ? 'Your pact' : 'Their pact';
  const gold = look.gold ? ', gold' : '';
  if (look.face === 'sealed') return `${who}${gold}, sealed.`;
  const goal = look.pact ? pactById(look.pact).goal.toLowerCase() : '';
  return `${who}${gold}: ${look.name?.toLowerCase()}, ${goal}. ${STATUS_WORD[look.status].toLowerCase()}.`;
};

/**
 * THE PACT KEY'S LIGHT (owner, 2026-12-19: "a dark glass window that opens at the bulb icon while
 * being lit different colors for different statuses"). In a PACT match the cockpit's bulb key is the
 * PACT key, and its one lamp shows your own pact: out until both are sealed, ivory while it is live,
 * gold while a gold one is, green once kept or punched, red once broken, failed or burned.
 */
export type KeyLight = 'off' | 'live' | 'gold' | 'kept' | 'lost';
export const keyLight = (look: PlateLook | null): KeyLight => {
  if (!look) return 'off';
  if (look.status === 'sealed') return look.gold ? 'gold' : 'live';
  return look.status === 'punched' || look.status === 'kept' ? 'kept' : 'lost';
};

/** The key's spoken name: the light never speaks alone. */
export const keyLabel = (mine: PlateLook | null): string =>
  mine?.name
    ? `PACT. Your pact: ${mine.name.toLowerCase()}${mine.gold ? ', gold' : ''}, ${STATUS_WORD[mine.status].toLowerCase()}. Shows both pacts.`
    : 'PACT. Shows both pacts.';

/** A pact's state at the head of its column in the window: the word, and what it paid once it turned. */
export const stateWords = (look: PlateLook, points: number | null): string =>
  look.status !== 'sealed' && points ? `${STATUS_WORD[look.status]} ${signed(points)}` : STATUS_WORD[look.status];

/** A signed number for the LED: its dot font has a plain hyphen, no minus sign and no ±. */
export const ledSigned = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `-${-n}` : '0');

/** LED lines (at most three words each, in characters the display draws). */
export const LED = {
  pick: 'PICK A PACT',
  gold: 'GOLD?',
  sealed: 'SEALED',
  punch: (points: number) => `PACT ${ledSigned(points)}`,
  broken: 'BROKEN',
  call: (stake: number) => `CALL ${stake}`,
  burned: 'BURNED',
  miss: (points: number) => `MISS ${ledSigned(points)}`,
  called: 'CALLED',
  missed: 'THEY MISSED',
  reveal: 'REVEAL',
  theyCall: 'THEY CALL',
  youCall: 'YOU CALL',
} as const;

/** One pact on the table as the panel lists it (their plate is one of these three). */
export type TableRow = { id: string; name: string; goal: string; note: string; out: boolean };

/**
 * The three pacts on the table, in plain words (2026-12-18 player pass: "during the game there is no
 * way to look up what the pact options are"). `out`: pacts their plate cannot be. Their plate stays
 * face down until the end (owner, 2026-12-19: "sometimes 2 of 3 pacts are ruled out so it's obvious
 * which one to pick"), so nothing they do in plain sight rules a pact out; only two things can: a
 * gold plate is never a vow, and the one I already called wrong.
 */
export const tableRows = (offer: readonly string[], theirGold: boolean, calledWrong: string | null): TableRow[] =>
  offer.map((id) => {
    const def = pactById(id);
    const called = id === calledWrong;
    const out = called || (theirGold && !goldAllowed(def.kind));
    return { id, name: def.name, goal: def.goal, out, note: called ? 'YOU CALLED' : out ? 'RULED OUT' : `${KIND_WORD[def.kind]} ${signed(def.value)}` };
  });

/** Why a call cannot be made now (the panel's last line). */
export const callNote = (why: string): string =>
  why === 'YOUR TURN ONLY' ? 'CALL ON YOUR TURN' : why === 'CALLED ALREADY' ? 'YOUR CALL IS USED' : why;

/** Under the caller's plate once its one call is used: what the call paid. */
export const callMark = (points: number): string => `CALL ${signed(points)}`;

/** A call, staged in two lines: who calls, then the verdict; `good` is from my side of the table. */
export const calloutWords = (mine: boolean, right: boolean, points: number): { who: string; verdict: string; good: boolean } =>
  mine
    ? { who: LED.youCall, verdict: `${right ? 'RIGHT' : 'WRONG'} ${signed(points)}`, good: right }
    : { who: LED.theyCall, verdict: `${right ? 'RIGHT' : 'WRONG'} · THEM ${signed(points)}`, good: !right };

/** The finish card's result for a PACT match: totals and the pact winner at a score ending. */
export const finishFor = (r: GameResult, ending: PactEnding | null): { result: FinishResult; reason: string | null } | null => {
  if (!ending || ending.kind !== 'score') return null;
  const flipped = ending.winner !== r.winner;
  const result: FinishResult = { ...r, winner: ending.winner, scores: [...ending.totals] as [number, number] };
  return { result, reason: flipped ? 'The pacts decided it.' : null };
};

