// PACT on /test (docs/PACT.md, Phase 3): what the plates say and what the finish card counts.
import { describe, expect, it } from 'vitest';
import type { GameResult } from '../../src/engine/index.js';
import { PACTS, newPact, pactById } from '../../src/pact/index.js';
import type { PactState } from '../../src/pact/index.js';
import { GLYPH_CHARS } from '../src/player/led-cells.js';
import { LED, callStake, calloutWords, finishFor, keyLabel, keyLight, mineWords, noteFor, plateLabel, plateLook, signed, stakes, stripView } from '../src/pact-mode/look.js';
import type { TableFacts } from '../src/pact-mode/look.js';

const words = (s: string) => s.trim().split(/\s+/).length;

describe('PACT look: words and stakes', () => {
  it('signs points with a true minus and a plus', () => {
    expect(signed(6)).toBe('+6');
    expect(signed(-12)).toBe('\u221212');
    expect(signed(0)).toBe('0');
  });

  it('pays V, raised it pays 2V and costs V; left alone it costs nothing', () => {
    const v = pactById('topple').value;
    expect(stakes('topple', false)).toEqual({ win: v, lose: 0 });
    expect(stakes('topple', true)).toEqual({ win: 2 * v, lose: -v });
  });

  // owner, 2026-12-19 (pact-0.9): a call stakes the named pact's plain value; it was doubled against
  // a gold plate before ("16 points can change the game too obviously")
  it('a call stakes the named value, never doubled', () => {
    expect(callStake('invader')).toBe(pactById('invader').value);
    for (const p of PACTS) expect(callStake(p.id)).toBe(p.value);
  });

  const LINES = [LED.pick, LED.seal, LED.sealed, LED.theyPick, LED.punch(14), LED.punch(-7), LED.broken, LED.call(16), LED.burned, LED.miss(-8), LED.missed, LED.raiseOpen, LED.youRaise, LED.theyRaise, LED.answer, LED.stands, LED.theyStand, LED.reveal, LED.theyCall, LED.youCall];
  it('keeps every LED line to three words', () => {
    for (const line of LINES) expect(words(line), line).toBeLessThanOrEqual(3);
  });

  it('writes LED lines only in characters the display can draw (it showed "CALL ?14" for ±, 2026-12-18)', () => {
    for (const line of LINES) for (const ch of line.toUpperCase()) expect(ch === ' ' || GLYPH_CHARS.has(ch), `${line}: "${ch}"`).toBe(true);
    expect(LED.miss(-8)).toBe('MISS -8');
    expect(LED.call(16)).toBe('CALL 16');
  });

  it('shows a sealed plate without its name, and an open one with it', () => {
    const sealed = plateLook({ face: 'down', gold: true });
    expect(sealed).toMatchObject({ face: 'sealed', gold: true, name: null, pact: null });
    // the plates left the board (owner, 2026-12-19): nothing says "tap their plate" any more
    expect(plateLabel(sealed!, false)).toBe('Their pact, raised, sealed.');
    expect(plateLabel(sealed!, true)).toBe('Your pact, raised, sealed.');
    const open = plateLook({ face: 'up', pact: 'pacifist', gold: false, status: 'broken' });
    expect(open).toMatchObject({ face: 'up', name: 'PACIFIST', status: 'broken' });
    expect(plateLabel(open!, true)).toBe('Your pact: pacifist, no bombs or blasts. broken.');
    expect(plateLook(null)).toBeNull();
  });
});

// THE STRIP (owner, 2026-12-23: "you pick your pact after a turn or two, not before the first card";
// "late in the game you can double your own pact. The other player sees it and calls it or lets it
// stand"). One strip says it all: what is asked, the three pacts, and only the keys that answer it.
describe('PACT look: the strip', () => {
  const OFFER = ['topple', 'doorstep', 'modest'] as const;
  const table = (over: Partial<TableFacts> = {}): TableFacts => ({
    mode: 'look', offer: OFFER, mine: { id: 'modest', light: 'live', status: 'sealed', gold: false, progress: null, points: null },
    calledWrong: [], call: '', raise: false, theyRaised: false, note: '', chosen: null, armed: false, ...over,
  });
  const keys = (t: TableFacts) => stripView(t).keys.map((k) => `${k.word}${k.on ? '' : ' (off)'}`);

  it('shows the three pacts in plain words: name, what it asks, what it pays', () => {
    expect(stripView(table({ mode: 'pick', mine: null })).cards.map((c) => [c.name, c.goal, c.pays]))
      .toEqual(OFFER.map((id) => [pactById(id).name, pactById(id).goal, signed(pactById(id).value)]));
  });

  it('the pick: choose, then SEAL; it cannot be closed, because the match waits for it', () => {
    const v = stripView(table({ mode: 'pick', mine: null }));
    expect([v.lead, v.choosing, v.closes]).toEqual(['PICK A PACT', true, false]);
    expect(keys(table({ mode: 'pick', mine: null }))).toEqual(['?', 'SEAL (off)']);
    expect(keys(table({ mode: 'pick', mine: null, chosen: 'topple' }))).toEqual(['?', 'SEAL']);
  });

  it('before the pick it only shows what is coming', () => {
    const v = stripView(table({ mode: 'soon', mine: null, call: 'early' }));
    expect([v.sub, v.choosing, v.closes, v.keys.length]).toEqual(['YOU PICK ON YOUR TURN 3', false, true, 0]);
  });

  it('a call names one of the three; the key says the stake once one is chosen', () => {
    expect(keys(table())).toEqual(['CALL (off)']);
    expect(keys(table({ chosen: 'topple' }))).toEqual([`CALL \u00b1${pactById('topple').value}`]);
    // one I already named wrong is off the table for me
    const v = stripView(table({ calledWrong: ['topple'], chosen: 'topple' }));
    expect(v.cards.map((c) => c.pays)).toEqual(['NO', signed(pactById('doorstep').value), signed(pactById('modest').value)]);
    expect(keys(table({ calledWrong: ['topple'], chosen: 'topple' }))).toEqual(['CALL (off)']);
  });

  it('when I may not call it says why, and shows no key', () => {
    for (const [why, words_] of [['turn', 'CALL ON YOUR TURN'], ['used', 'YOUR CALL IS USED'], ['closed', 'THEIR RAISE STANDS'], ['early', 'THEY HAVE NOT PICKED YET']] as const) {
      const v = stripView(table({ call: why }));
      expect([v.sub, v.keys.length, v.choosing]).toEqual([words_, 0, false]);
    }
  });

  it('RAISE takes two presses, and the second one says what it wins and what it costs', () => {
    const v = pactById('modest').value;
    expect(keys(table({ raise: true, call: 'turn' }))).toEqual(['RAISE']);
    expect(keys(table({ raise: true, call: 'turn', armed: true }))).toEqual([`${signed(2 * v)} / ${signed(-v)}`]);
    expect(stripView(table({ raise: true, call: 'turn', armed: true })).sub).toBe('PRESS AGAIN TO RAISE');
    const raised = stripView(table({ mine: { ...table().mine!, light: 'gold', gold: true } }));
    expect(raised.cards[2]!.pays).toBe(`${signed(2 * v)} / ${signed(-v)}`);
  });

  it('a broken pact can only be raised as a bluff, and the key never promises a win', () => {
    const v = pactById('modest').value;
    const broken = { ...table().mine!, light: 'lost' as const, status: 'broken' as const };
    expect(keys(table({ raise: true, call: 'turn', mine: broken }))).toEqual(['BLUFF']);
    expect(keys(table({ raise: true, call: 'turn', mine: broken, armed: true }))).toEqual([`BLUFF ${signed(-v)}`]);
    expect(stripView(table({ mine: { ...broken, gold: true } })).cards[2]!.pays).toBe(signed(-v));
  });

  it('their raise asks for one answer: PASS, or name it and CALL; it cannot be closed', () => {
    const t = table({ mode: 'answer', theyRaised: true });
    const v = stripView(t);
    expect([v.lead, v.sub, v.light, v.closes, v.choosing]).toEqual(['THEY RAISED', 'IT PAYS THEM DOUBLE', 'gold', false, true]);
    expect(keys(t)).toEqual(['PASS', 'CALL (off)']);
    expect(keys({ ...t, chosen: 'doorstep' })).toEqual(['PASS', `CALL \u00b1${pactById('doorstep').value}`]);
  });

  it('my own pact in two or three words: how far along, or what became of it', () => {
    const m = table().mine!;
    expect(mineWords(m)).toBe('YOURS HOLDS');
    expect(mineWords({ ...m, progress: { have: 3, need: 5 } })).toBe('YOURS 3/5');
    expect(mineWords({ ...m, progress: { have: 7, need: 5 } })).toBe('YOURS 5/5');
    expect(mineWords({ ...m, status: 'punched', points: 5 })).toBe('YOURS DONE +5');
    expect(mineWords({ ...m, status: 'broken', points: 0 })).toBe('YOURS BROKEN');
    expect(mineWords({ ...m, status: 'broken', points: -3 })).toBe('YOURS BROKEN \u22123');
  });

  it('keeps the last word said at the table, from my side of it', () => {
    const ps: PactState = { ...newPact('2026-W51', 1), offer: [...OFFER] };
    const raised = (seat: 0 | 1, answer: null | 'stand') => ({ ...ps, raises: [{ seat, turn: 9, answer }] }) as unknown as PactState;
    expect(noteFor(ps, 0)).toBe('');
    expect(noteFor(raised(0, null), 0)).toBe('THEY ANSWER NEXT');
    expect(noteFor(raised(0, 'stand'), 0)).toBe('THEY PASSED');
    expect(noteFor(raised(1, 'stand'), 0)).toBe('YOU PASSED');
    const called = { ...ps, calls: [{ caller: 1, named: 'topple', right: false, points: -5, turn: 7 }] } as unknown as PactState;
    expect(noteFor(called, 0)).toBe('THEY CALLED TOPPLE \u22125');
    expect(noteFor(called, 1)).toBe('YOU CALLED TOPPLE \u22125');
  });

  it('stages a call in two short lines: who calls, then the verdict and what it paid', () => {
    expect(calloutWords(true, true, 7)).toEqual({ who: 'YOU CALL', verdict: 'RIGHT +7', good: true });
    expect(calloutWords(true, false, -7)).toEqual({ who: 'YOU CALL', verdict: 'WRONG \u22127', good: false });
    // their call, read from my side: their right call is bad news for me
    expect(calloutWords(false, true, 14)).toEqual({ who: 'THEY CALL', verdict: 'RIGHT · THEM +14', good: false });
    expect(calloutWords(false, false, -7)).toEqual({ who: 'THEY CALL', verdict: 'WRONG · THEM \u22127', good: true });
  });
});

// THE PACT KEY (owner, 2026-12-19: "Make the pacts menu be a dark glass window that opens at the bulb
// icon while being lit different colors for different statuses. Exchange bulb with pact logo"). In a
// PACT match the cockpit's bulb key is the PACT key: the word and one small lamp, lit by your pact.
describe('PACT look: the key and its light (owner, 2026-12-19)', () => {
  const mine = (pact: string, gold: boolean, status: 'sealed' | 'punched' | 'broken' | 'burned' | 'kept' | 'failed') =>
    plateLook({ face: 'up', pact, gold, status })!;

  it('is out until you have picked', () => {
    expect(keyLight(null)).toBe('off');
  });

  it('lights ivory while your pact is live, gold once you raised it', () => {
    expect(keyLight(mine('hearth', false, 'sealed'))).toBe('live');
    expect(keyLight(mine('hearth', true, 'sealed'))).toBe('gold');
  });

  it('turns green once kept or punched, red once broken, failed or burned (gold or not)', () => {
    for (const gold of [false, true]) {
      expect(keyLight(mine('hearth', gold, 'punched'))).toBe('kept');
      expect(keyLight(mine('crown', gold, 'kept'))).toBe('kept');
      expect(keyLight(mine('hearth', gold, 'broken'))).toBe('lost');
      expect(keyLight(mine('crown', gold, 'failed'))).toBe('lost');
      expect(keyLight(mine('hearth', gold, 'burned'))).toBe('lost');
    }
  });

  it('has exactly five lights, one per kind of news', () => {
    const all = new Set([null, ...(['sealed', 'punched', 'broken', 'burned', 'kept', 'failed'] as const).flatMap((st) => [mine('hearth', false, st), mine('hearth', true, st)])].map(keyLight));
    expect([...all].sort()).toEqual(['gold', 'kept', 'live', 'lost', 'off']);
  });

  it('says in words what the light shows: the colour never speaks alone', () => {
    expect(keyLabel(null)).toBe('PACT. Shows the three pacts.');
    expect(keyLabel(mine('hearth', true, 'sealed'))).toBe('PACT. Your pact: hearth, raised, sealed. Shows the three pacts.');
    expect(keyLabel(mine('pacifist', false, 'broken'))).toBe('PACT. Your pact: pacifist, broken. Shows the three pacts.');
  });
});

describe('PACT look: the finish card', () => {
  const engine: GameResult = { winner: 0, reason: 'knock', scores: [30, 28] } as GameResult;

  it('counts the totals and names the pact winner at a score ending', () => {
    const out = finishFor(engine, { kind: 'score', base: [30, 28], pact: [0, 7], totals: [30, 35], winner: 1 });
    expect(out?.result.winner).toBe(1);
    expect(out?.result.scores).toEqual([30, 35]);
    expect(out?.reason).toBe('The pacts decided it.');
  });

  it('says nothing extra when the pacts did not change the winner', () => {
    const out = finishFor(engine, { kind: 'score', base: [30, 28], pact: [6, 0], totals: [36, 28], winner: 0 });
    expect(out?.result.scores).toEqual([36, 28]);
    expect(out?.reason).toBeNull();
  });

  it('leaves a Strangle ending and a match without pacts to the engine', () => {
    expect(finishFor({ ...engine, reason: 'strangle' } as GameResult, { kind: 'strangle', winner: 0, pact: [6, 0] })).toBeNull();
    expect(finishFor(engine, null)).toBeNull();
  });
});
