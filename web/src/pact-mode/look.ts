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

/** The stake of naming `named` when their plate is (or is not) gold: right +S, wrong -S. */
export const callStake = (named: string, theirGold: boolean): number => pactById(named).value * (theirGold ? PACT_CONFIG.goldWin : 1);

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
  if (look.face === 'sealed') return `${who}${gold}, sealed. ${mine ? '' : 'Press and hold to call it.'}`.trim();
  const goal = look.pact ? pactById(look.pact).goal.toLowerCase() : '';
  return `${who}${gold}: ${look.name?.toLowerCase()}, ${goal}. ${STATUS_WORD[look.status].toLowerCase()}.`;
};

/** LED lines (at most three words each). */
export const LED = {
  pick: 'PICK A PACT',
  gold: 'GOLD?',
  sealed: 'SEALED',
  punch: (points: number) => `PACT ${signed(points)}`,
  broken: 'BROKEN',
  call: (stake: number) => `CALL \u00b1${stake}`,
  burned: 'BURNED',
  miss: (points: number) => `MISS ${signed(points)}`,
  called: 'CALLED',
  missed: 'THEY MISSED',
  reveal: 'REVEAL',
  hold: 'HOLD TO CALL',
} as const;

/** The finish card's result for a PACT match: totals and the pact winner at a score ending. */
export const finishFor = (r: GameResult, ending: PactEnding | null): { result: FinishResult; reason: string | null } | null => {
  if (!ending || ending.kind !== 'score') return null;
  const flipped = ending.winner !== r.winner;
  const result: FinishResult = { ...r, winner: ending.winner, scores: [...ending.totals] as [number, number] };
  return { result, reason: flipped ? 'The pacts decided it.' : null };
};

