// PACT on /test (docs/PACT.md, Phase 3): what the plates SAY and the finish card COUNTS. Pure: no
// DOM, no clock. House rules (the owner's brief): the LED says at most three words, a plate at most
// two, and nothing is a paragraph.
import type { GameResult, Player } from '../../../src/engine/index.js';
import { PACT_CONFIG, pactById } from '../../../src/pact/index.js';
import type { PactEnding, PactKind, PactState, PactStatus, PlateView, Progress } from '../../../src/pact/index.js';
import type { FinishResult } from '../logic/log.js';

/** A true minus sign, so "−6" never reads as a dash. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0');

/** What a pact can pay: done, and not done. Raised (gold) it pays double and costs V. */
export const stakes = (pact: string, gold: boolean): { win: number; lose: number } => {
  const v = pactById(pact).value;
  return { win: gold ? v * PACT_CONFIG.goldWin : v, lose: gold ? -v * PACT_CONFIG.goldLoss : 0 };
};

/**
 * The stake of naming `named`: right +V, wrong -V, the named pact's plain value (owner, 2026-12-19,
 * a call is never doubled, raised or not).
 */
export const callStake = (named: string): number => pactById(named).value;

export const KIND_WORD: Readonly<Record<PactKind, string>> = { goal: 'GOAL', end: 'AT THE END', vow: 'VOW' };

/** The plate as drawn. `name` only when its face is shown to this viewer. */
export type PlateLook = {
  face: 'sealed' | 'up';
  gold: boolean;
  status: PactStatus;
  name: string | null;
  pact: string | null;
};

export const plateLook = (view: PlateView | null): PlateLook | null => {
  if (!view) return null;
  if (view.face === 'down') return { face: 'sealed', gold: view.gold, status: 'sealed', name: null, pact: null };
  const def = pactById(view.pact);
  return { face: 'up', gold: view.gold, status: view.status, name: def.name, pact: def.id };
};

/** The plate's state in two words or fewer, for its spoken name and the expanded view. */
export const STATUS_WORD: Readonly<Record<PactStatus, string>> = {
  sealed: 'SEALED', punched: 'PUNCHED', broken: 'BROKEN', burned: 'BURNED', kept: 'KEPT', failed: 'FAILED',
};

/** A plate's spoken name: whose it is, then what can be seen of it. */
export const plateLabel = (look: PlateLook, mine: boolean): string => {
  const who = mine ? 'Your pact' : 'Their pact';
  const gold = look.gold ? ', raised' : '';
  if (look.face === 'sealed') return `${who}${gold}, sealed.`;
  const goal = look.pact ? pactById(look.pact).goal.toLowerCase() : '';
  return `${who}${gold}: ${look.name?.toLowerCase()}, ${goal}. ${STATUS_WORD[look.status].toLowerCase()}.`;
};

/**
 * THE PACT KEY'S LIGHT (owner, 2026-12-19: "a dark glass window that opens at the bulb icon while
 * being lit different colors for different statuses"). In a PACT match the cockpit's bulb key is the
 * PACT key, and its one lamp shows your own pact: out until you have picked, ivory while it is live,
 * gold once you have raised it, green once kept or punched, red once broken, failed or burned.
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
    ? `PACT. Your pact: ${mine.name.toLowerCase()}${mine.gold ? ', raised' : ''}, ${STATUS_WORD[mine.status].toLowerCase()}. Shows the three pacts.`
    : 'PACT. Shows the three pacts.';

/** A signed number for the LED: its dot font has a plain hyphen, no minus sign and no ±. */
export const ledSigned = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `-${-n}` : '0');

/** LED lines (at most three words each, in characters the display draws). */
export const LED = {
  pick: 'PICK A PACT',
  seal: 'SEAL IT?',
  sealed: 'SEALED',
  theyPick: 'THEY PICKED',
  punch: (points: number) => `PACT ${ledSigned(points)}`,
  broken: 'BROKEN',
  call: (stake: number) => `CALL ${stake}`,
  burned: 'BURNED',
  miss: (points: number) => `MISS ${ledSigned(points)}`,
  missed: 'THEY MISSED',
  raiseOpen: 'RAISE?',
  youRaise: 'YOU RAISE',
  theyRaise: 'THEY RAISE',
  answer: 'CALL IT?',
  stands: 'YOU PASS',
  theyStand: 'THEY PASS',
  reveal: 'REVEAL',
  theyCall: 'THEY CALL',
  youCall: 'YOU CALL',
} as const;

/** What the strip knows (mode.ts reads it from the match): pure facts, no DOM. */
export type TableFacts = {
  /** `soon`: before my pick; `pick`: I pick now; `look`: the table; `answer`: they raised, I answer. */
  mode: 'soon' | 'pick' | 'look' | 'answer';
  offer: readonly string[];
  /** My own pact, once picked: its light and how far along it is. */
  mine: { id: string; light: KeyLight; status: PactStatus; gold: boolean; progress: Progress | null; points: number | null } | null;
  /** The pacts I have named wrong: they are off the table for me. */
  calledWrong: readonly string[];
  /** Whether I may call and raise now ('' yes), or why not. */
  call: '' | 'turn' | 'used' | 'closed' | 'early' | 'over';
  raise: boolean;
  theyRaised: boolean;
  /** The last thing said at the table, in a few words ('' nothing yet). */
  note: string;
  /** The card I have chosen, and whether RAISE is waiting for its second press. */
  chosen: string | null;
  armed: boolean;
};

export type StripCard = { id: string; name: string; goal: string; pays: string; mine: KeyLight | null; out: boolean; chosen: boolean; label: string };
export type StripKey = { act: 'help' | 'seal' | 'raise' | 'call' | 'stand'; word: string; on: boolean; tone: 'main' | 'quiet' | 'gold'; label: string };
export type StripView = { lead: string; sub: string; light: KeyLight; cards: StripCard[]; choosing: boolean; keys: StripKey[]; closes: boolean };

/** My own pact in two or three words: how far along, or what became of it. */
export const mineWords = (m: NonNullable<TableFacts['mine']>): string => {
  if (m.status !== 'sealed') return `YOURS ${m.status === 'punched' ? 'DONE' : STATUS_WORD[m.status]}${m.points ? ` ${signed(m.points)}` : ''}`;
  if (!m.progress || !m.progress.need) return 'YOURS HOLDS';
  return `YOURS ${Math.min(m.progress.have, m.progress.need)}/${m.progress.need}`;
};

/**
 * THE STRIP (owner, 2026-12-23: "you pick your pact after a turn or two"; "each with a picture and a few
 * words"). The three pacts on the table are three plates side by side over the cockpit, and everything
 * PACT asks is asked there: the pick, the call, the raise and its answer. The board and the hand stay
 * in view the whole time, because that is what you decide from. This is what it says.
 */
export const stripView = (t: TableFacts): StripView => {
  const picking = t.mode === 'pick';
  const calling = t.mode === 'answer' || (t.mode === 'look' && t.call === '');
  const choosing = picking || calling;
  const cards = t.offer.map((id): StripCard => {
    const def = pactById(id);
    const out = !picking && t.calledWrong.includes(id);
    const mine = t.mine?.id === id ? t.mine.light : null;
    // raised: what it wins or costs, until it is settled one way
    const up = signed(def.value * PACT_CONFIG.goldWin);
    const down = signed(-def.value * PACT_CONFIG.goldLoss);
    const value = mine && t.mine!.gold ? (mine === 'gold' ? `${up} / ${down}` : mine === 'kept' ? up : down) : signed(def.value);
    const pays = out ? 'NO' : value;
    return {
      id, name: def.name, goal: def.goal, pays, mine, out, chosen: t.chosen === id,
      label: `${def.name.toLowerCase()}: ${def.goal.toLowerCase()}, ${KIND_WORD[def.kind].toLowerCase()} ${signed(def.value)}${mine ? ', yours' : ''}${out ? ', not theirs' : ''}`,
    };
  });
  const keys: StripKey[] = [];
  if (picking) {
    keys.push({ act: 'help', word: '?', on: true, tone: 'quiet', label: 'What is PACT?' });
    keys.push({ act: 'seal', word: 'SEAL', on: !!t.chosen, tone: 'main', label: 'Seal this pact' });
  }
  if (t.mode === 'look' && t.raise && t.mine) {
    const { win, lose } = stakes(t.mine.id, true);
    // a broken pact can still be raised, and it can only cost: the key says BLUFF, never a win
    keys.push(t.mine.light === 'lost'
      ? { act: 'raise', word: t.armed ? `BLUFF ${signed(lose)}` : 'BLUFF', on: true, tone: 'gold', label: `Raise your broken pact as a bluff: it costs you ${-lose}` }
      : { act: 'raise', word: t.armed ? `${signed(win)} / ${signed(lose)}` : 'RAISE', on: true, tone: 'gold', label: `Raise your pact: ${win} if it is done, ${-lose} lost if it is not` });
  }
  if (t.mode === 'answer') keys.push({ act: 'stand', word: 'PASS', on: true, tone: 'quiet', label: 'Let their raise stand' });
  if (calling) {
    const named = t.chosen && !t.calledWrong.includes(t.chosen) ? t.chosen : null;
    keys.push({ act: 'call', word: named ? `CALL \u00b1${callStake(named)}` : 'CALL', on: !!named, tone: 'main', label: named ? `Call ${pactById(named).name.toLowerCase()}` : 'Choose the pact they hold, then call it' });
  }
  const light = t.mode === 'answer' ? 'gold' : t.mine?.light ?? 'off';
  const lead = picking ? LED.pick : t.mode === 'answer' ? 'THEY RAISED' : t.mode === 'soon' || !t.mine ? 'ONE IS YOURS SOON' : mineWords(t.mine);
  const why = t.call === 'turn' ? 'CALL ON YOUR TURN' : t.call === 'used' ? 'YOUR CALL IS USED' : t.call === 'closed' ? 'THEIR RAISE STANDS' : t.call === 'early' ? 'THEY HAVE NOT PICKED YET' : '';
  const sub = picking ? 'IN SECRET, FROM NOW ON'
    : t.mode === 'answer' ? 'IT PAYS THEM DOUBLE'
      : t.mode === 'soon' ? 'YOU PICK ON YOUR TURN 3'
        : t.armed ? 'PRESS AGAIN TO RAISE' : t.note || why || 'WHICH IS THEIRS?';
  return { lead, sub, light, cards, choosing, keys, closes: t.mode === 'look' || t.mode === 'soon' };
};

/** The last thing said at the table that both saw: a call, a raise, an answer; at the end, what theirs was. */
export const noteFor = (ps: PactState, me: Player): string => {
  const them: Player = me === 0 ? 1 : 0;
  if (ps.ended && ps.seats[them].pick) return `THEIRS WAS ${pactById(ps.seats[them].pick!.pact).name}`;
  const call = ps.calls[ps.calls.length - 1];
  const raise = ps.raises[ps.raises.length - 1];
  if (raise && raise.answer !== 'call' && (!call || raise.turn >= call.turn)) {
    if (raise.seat === me) return raise.answer === 'stand' ? 'THEY PASSED' : 'THEY ANSWER NEXT';
    return raise.answer === 'stand' ? 'YOU PASSED' : '';
  }
  return call ? `${call.caller === me ? 'YOU' : 'THEY'} CALLED ${pactById(call.named).name} ${signed(call.points)}` : '';
};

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

