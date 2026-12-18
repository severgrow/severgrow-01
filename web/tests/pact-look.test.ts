// PACT on /test (docs/PACT.md, Phase 3): what the plates say and what the finish card counts.
import { describe, expect, it } from 'vitest';
import type { GameResult } from '../../src/engine/index.js';
import { PACTS, pactById } from '../../src/pact/index.js';
import { GLYPH_CHARS } from '../src/player/led-cells.js';
import { LED, callMark, callNote, callStake, calloutWords, finishFor, goldAllowed, plateLabel, plateLook, signed, stakes, tableRows } from '../src/pact-mode/look.js';

const words = (s: string) => s.trim().split(/\s+/).length;

describe('PACT look: words and stakes', () => {
  it('signs points with a true minus and a plus', () => {
    expect(signed(6)).toBe('+6');
    expect(signed(-12)).toBe('\u221212');
    expect(signed(0)).toBe('0');
  });

  it('pays V, gold pays 2V and costs V; a plain pick costs nothing', () => {
    const v = pactById('harden').value;
    expect(stakes('harden', false)).toEqual({ win: v, lose: 0 });
    expect(stakes('harden', true)).toEqual({ win: 2 * v, lose: -v });
  });

  it('a call stakes the named value, doubled against a gold plate', () => {
    const v = pactById('invader').value;
    expect(callStake('invader', false)).toBe(v);
    expect(callStake('invader', true)).toBe(2 * v);
  });

  it('never offers gold on a vow (owner, 2026-12-17)', () => {
    expect(goldAllowed('vow')).toBe(false);
    expect(goldAllowed('goal')).toBe(true);
    expect(goldAllowed('end')).toBe(true);
  });

  it('keeps every LED line to three words and every plate name to two', () => {
    const lines = [LED.pick, LED.gold, LED.sealed, LED.punch(14), LED.broken, LED.call(16), LED.burned, LED.miss(-8), LED.called, LED.missed, LED.reveal, LED.theyCall, LED.youCall];
    for (const line of lines) expect(words(line), line).toBeLessThanOrEqual(3);
    for (const p of PACTS) expect(words(p.name), p.id).toBeLessThanOrEqual(2);
  });

  it('writes LED lines only in characters the display can draw (it showed "CALL ?14" for ±, 2026-12-18)', () => {
    const lines = [LED.pick, LED.gold, LED.sealed, LED.punch(14), LED.punch(-7), LED.broken, LED.call(16), LED.burned, LED.miss(-8), LED.called, LED.missed, LED.reveal, LED.theyCall, LED.youCall];
    for (const line of lines) for (const ch of line.toUpperCase()) expect(ch === ' ' || GLYPH_CHARS.has(ch), `${line}: "${ch}"`).toBe(true);
    expect(LED.miss(-8)).toBe('MISS -8');
    expect(LED.call(16)).toBe('CALL 16');
  });

  it('shows a sealed plate without its name, and an open one with it', () => {
    const sealed = plateLook({ face: 'down', gold: true });
    expect(sealed).toMatchObject({ face: 'sealed', gold: true, name: null, tree: null, pact: null });
    expect(plateLabel(sealed!, false)).toBe('Their pact, gold, sealed. Tap to see what it can be and to call it.');
    expect(plateLabel(sealed!, true)).toBe('Your pact, gold, sealed.');
    const open = plateLook({ face: 'up', pact: 'pacifist', gold: false, status: 'broken' });
    expect(open).toMatchObject({ face: 'up', name: 'PACIFIST', tree: 'Olive', status: 'broken' });
    expect(plateLabel(open!, true)).toBe('Your pact: pacifist, no bombs. broken.');
    expect(plateLook(null)).toBeNull();
  });
});

describe('PACT look: the table and the calls (2026-12-18 player pass)', () => {
  const OFFER = ['hearth', 'stronghold', 'high-hand'] as const;

  it('lists the three pacts on the table in plain words: name, goal, kind and what it pays', () => {
    const rows = tableRows(OFFER, new Set(), null);
    expect(rows.map((r) => r.id)).toEqual([...OFFER]);
    for (const r of rows) {
      const def = pactById(r.id);
      expect(r.name).toBe(def.name);
      expect(r.goal).toBe(def.goal);
      expect(r.out).toBe(false);
      expect(r.note).toBe(`${def.kind === 'goal' ? 'GOAL' : def.kind === 'end' ? 'AT THE END' : 'VOW'} ${signed(def.value)}`);
    }
  });

  it('marks a pact their sealed plate cannot be (done in plain sight, or my wrong call) as RULED OUT', () => {
    const rows = tableRows(OFFER, new Set(['hearth']), 'high-hand');
    expect(rows.map((r) => [r.id, r.out, r.note])).toEqual([
      ['hearth', true, 'RULED OUT'],
      ['stronghold', false, `AT THE END ${signed(pactById('stronghold').value)}`],
      ['high-hand', true, 'YOU CALLED'],
    ]);
  });

  it('says why a call cannot be made now, in four words or fewer', () => {
    expect(callNote('YOUR TURN ONLY')).toBe('CALL ON YOUR TURN');
    expect(callNote('CALLED ALREADY')).toBe('YOUR CALL IS USED');
    expect(callNote('NOT NOW')).toBe('NOT NOW');
    for (const w of ['YOUR TURN ONLY', 'CALLED ALREADY', 'NOT NOW']) expect(words(callNote(w))).toBeLessThanOrEqual(4);
  });

  it('marks a used call under its caller\'s plate with what it paid', () => {
    expect(callMark(7)).toBe('CALL +7');
    expect(callMark(-14)).toBe('CALL \u221214');
  });

  it('stages a call in two short lines: who calls, then the verdict and what it paid', () => {
    expect(calloutWords(true, true, 7)).toEqual({ who: 'YOU CALL', verdict: 'RIGHT +7', good: true });
    expect(calloutWords(true, false, -7)).toEqual({ who: 'YOU CALL', verdict: 'WRONG \u22127', good: false });
    // their call, read from my side: their right call is bad news for me
    expect(calloutWords(false, true, 14)).toEqual({ who: 'THEY CALL', verdict: 'RIGHT · THEM +14', good: false });
    expect(calloutWords(false, false, -7)).toEqual({ who: 'THEY CALL', verdict: 'WRONG · THEM \u22127', good: true });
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
