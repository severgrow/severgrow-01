// PACT on /test (docs/PACT.md section 13): what the table says. The words are short, a secret is never
// told, and the light never speaks alone.
import { describe, expect, it } from 'vitest';
import type { State } from '../../src/engine/index.js';
import { POWER_IDS, POWER_NUMBERS } from '../../src/pact/index.js';
import type { Offer, PactState, PowerId } from '../../src/pact/index.js';
import { position, table, theirTurn } from '../../tests/pact/helpers.js';
import { LED, POWER_WORDS, endLine, factsOf, guessWords, keyLabel, keyLight, stripView, theirUse, usedLine } from '../src/pact-mode/look.js';

const OFFER: Offer = ['wall', 'steal', 'hold'];
const s = position({ tiles: { '-1,1': [0, 4], '0,0': [1, 3], '1,-1': [1, 8] }, hand: [3, 4] });
const view = (ps: PactState, at: State = s, o: { picking?: boolean; chosen?: PowerId | null; armed?: boolean } = {}) =>
  stripView(factsOf(ps, at, 0, { picking: o.picking ?? false, chosen: o.chosen ?? null, armed: o.armed ?? false }));
const words = (v: ReturnType<typeof view>) => JSON.stringify(v);

describe('the words', () => {
  it('every power says what it does in a few words, and the numbers are the rules\' own', () => {
    for (const id of POWER_IDS) {
      expect(POWER_WORDS[id].does.split(' ').length, id).toBeLessThanOrEqual(7);
      expect(POWER_WORDS[id].does.length, id).toBeLessThanOrEqual(24);
    }
    expect(POWER_WORDS.steal.does).toContain(String(POWER_NUMBERS.stealMax));
  });
  it('the display says at most three words, and what it says while you choose a tile stands still', () => {
    for (const w of [...Object.values(LED).filter((x): x is Exclude<typeof x, (n: PowerId) => string> => typeof x === 'string'), ...POWER_IDS.map((id) => LED.guess(id))]) expect(w.split(' ').length, w).toBeLessThanOrEqual(3);
    for (const w of [LED.aim, LED.again]) expect(w.length).toBeLessThanOrEqual(6);
  });
});

describe('the pick', () => {
  const ps = table(OFFER, null, null);
  it('asks for one of three, cannot be closed, and TAKE waits for a choice', () => {
    const v = view(ps, s, { picking: true });
    expect(v.lead).toBe('PICK A POWER');
    expect(v.cards.map((c) => c.id)).toEqual(OFFER);
    expect(v.choosing).toBe(true);
    expect(v.closes).toBe(false);
    expect(v.keys.map((k) => [k.act, k.on])).toEqual([['help', true], ['take', false]]);
    expect(view(ps, s, { picking: true, chosen: 'steal' }).keys[1]).toMatchObject({ act: 'take', on: true, label: 'Take steal' });
  });
  it('before it, the strip only shows what is coming', () => {
    const v = view(ps);
    expect([v.choosing, v.closes, v.keys.length]).toEqual([false, true, 0]);
    expect(v.sub).toContain('TURN 3');
  });
});

describe('my power', () => {
  it('USE is lit only when it can be used, and it says why when it cannot', () => {
    const ps = table(OFFER, 'steal', 'wall');
    expect(view(ps).keys.find((k) => k.act === 'use')).toMatchObject({ on: true, word: 'USE' });
    expect(view(ps).light).toBe('ready');
    const waiting = view(ps, theirTurn(s));
    expect(waiting.keys.find((k) => k.act === 'use')?.on).toBe(false);
    expect(waiting.sub).toBe('AFTER YOU DRAW');
    expect(waiting.light).toBe('live');
    const none = { ...table(OFFER, 'steal', 'wall') };
    none.seats = [{ ...none.seats[0], guessed: { named: 'hold', right: false } }, none.seats[1]];
    expect(view(none, position({ tiles: { '-1,1': [0, 4] }, hand: [3] })).sub).toBe('NO TILE FOR IT NOW');
  });
  it('HOLD has no key: it works by itself', () => {
    const v = view(table(OFFER, 'hold', 'wall'), theirTurn(s));
    expect(v.keys.some((k) => k.act === 'use')).toBe(false);
    expect(v.sub).toBe('IT WORKS BY ITSELF');
  });
  it('once spent it says so, and nothing more is offered', () => {
    const ps = table(OFFER, 'steal', 'wall');
    ps.seats[0].status = 'used';
    const v = view(ps);
    expect([v.lead, v.light, v.keys.length]).toEqual(['STEAL USED', 'spent', 0]);
  });
});

describe('the guess', () => {
  const ps = table(OFFER, 'steal', 'wall');
  it('takes two presses, and the first says what a wrong one costs', () => {
    expect(view(ps).keys.find((k) => k.act === 'guess')?.on).toBe(false);
    const armed = view(ps, s, { chosen: 'wall', armed: true });
    expect(armed.keys.find((k) => k.act === 'guess')).toMatchObject({ on: true, word: 'SURE?' });
    expect(armed.sub).toBe('WRONG LOSES YOURS.');
  });
  it('is offered only while both powers are there to lose', () => {
    for (const change of [(x: PactState) => { x.seats[0].status = 'used'; }, (x: PactState) => { x.seats[1].status = 'used'; }, (x: PactState) => { x.seats[0].guessed = { named: 'hold', right: false }; }]) {
      const x = table(OFFER, 'steal', 'wall');
      change(x);
      expect(view(x).keys.some((k) => k.act === 'guess')).toBe(false);
      expect(view(x).choosing).toBe(false);
    }
  });
  it('their power is named by what it does to my tile', () => {
    expect([theirUse('steal', 4), theirUse('wall', 9), theirUse('wall', null), theirUse('fresh', null)]).toEqual(['TAKES YOUR 4', 'CRUSHES YOUR 9', 'A TILE TURNS TO ROCK', 'A WHOLE NEW HAND']);
  });
  it('says who loses what, from my side of the table', () => {
    expect(guessWords(true, true)).toMatchObject({ who: 'YOU GUESS', then: 'THEIRS IS GONE', good: true });
    expect(guessWords(true, false)).toMatchObject({ then: 'YOURS IS GONE', good: false });
    expect(guessWords(false, true)).toMatchObject({ who: 'THEY GUESS', then: 'YOURS IS GONE', good: false });
    expect(guessWords(false, false)).toMatchObject({ then: 'THEIRS IS GONE', good: true });
  });
});

describe('the secret', () => {
  it('the strip is the same whatever they hold', () => {
    const seen = (theirs: PowerId) => words(view(table(OFFER, 'steal', theirs)));
    expect(new Set(OFFER.map(seen)).size).toBe(1);
  });
  it('once used it is theirs in the open; lost, it stays unnamed until the match is over', () => {
    const ps = table(OFFER, 'steal', 'wall');
    ps.seats[1].status = 'used';
    expect(view(ps).cards.find((c) => c.tag === 'THEIRS')?.id).toBe('wall');
    expect(view(ps).sub).toBe('THEY USED WALL');
    expect(view(ps).cards.filter((c) => c.worn).map((c) => c.id)).toEqual(['wall']);
    ps.seats[1].status = 'lost';
    expect(view(ps).cards.some((c) => c.tag === 'THEIRS')).toBe(false);
    expect(view(ps).sub).toBe('THEY LOST THEIRS');
    expect(view(ps, { ...s, phase: 'GAME_OVER' }).cards.find((c) => c.tag === 'THEIRS')?.id).toBe('wall');
  });
  it('the result says what they held only when it was never shown', () => {
    const ps = table(OFFER, 'steal', 'wall');
    expect(endLine(ps, 0)).toBe('PACT · THEY HELD WALL');
    ps.seats[1].status = 'used';
    expect(endLine(ps, 0)).toBe('PACT');
    expect(endLine(table(OFFER, null, null), 0)).toBe('PACT');
  });
});

describe('the key\'s light', () => {
  const seat = (status: 'held' | 'used' | 'out' | 'lost') => ({ picked: true, status, power: 'steal' as const });
  it('out, ivory, ready, dim, lost', () => {
    expect(keyLight({ picked: false, status: 'held', power: null }, false)).toBe('off');
    expect(keyLight(seat('held'), false)).toBe('live');
    expect(keyLight(seat('held'), true)).toBe('ready');
    expect(keyLight(seat('used'), false)).toBe('spent');
    expect(keyLight(seat('out'), false)).toBe('lost');
    expect(keyLight(seat('lost'), false)).toBe('lost');
  });
  it('says in words what it shows', () => {
    expect(keyLabel(seat('held'), 'ready')).toBe('PACT. Your power: steal, ready to use.');
    expect(keyLabel(null, 'off')).toBe('PACT. Shows the three powers.');
    expect(usedLine(false, 'wall')).toBe('The opponent used WALL');
  });
});
