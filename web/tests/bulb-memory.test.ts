// WHAT THE BULB REMEMBERS (docs/game/BULB.md): an idea used alone four times stops lighting it; one left lying lights it again.
import { describe, expect, it } from 'vitest';
import type { Event } from '../../src/engine/index.js';
import type { Idea } from '../src/logic/bulb.js';
import type { BulbMemory } from '../src/logic/bulb-memory.js';
import { emptyMemory, KNOWN_AFTER, known, learn, readMemory, saidNow, usedKinds } from '../src/logic/bulb-memory.js';

const good = (kind: Idea['kind']): Idea => ({ kind, tone: 'good', lit: { t: 'none' }, to: [], falls: [], move: { t: 'EndGrow' }, line: '' }) as unknown as Idea;
const none = new Set<Idea['kind']>();

describe('reading it back', () => {
  it('nothing, rubbish and another version all start fresh', () => {
    for (const raw of [null, '', 'x', 'null', '[]', '{"v":2,"did":{"bloom":9}}']) expect(readMemory(raw)).toEqual(emptyMemory());
  });
  it('keeps what is whole and drops the rest', () => {
    expect(readMemory('{"v":1,"did":{"bloom":2.9,"cut":-1,"pile":"x"},"left":["cut",3],"said":"no"}')).toEqual({ v: 1, did: { bloom: 2 }, left: ['cut'], said: [] });
  });
});

describe('learning', () => {
  it('four uses alone, and it is known', () => {
    let m = emptyMemory();
    for (let i = 1; i <= KNOWN_AFTER; i++) { expect(known(m).has('bloom')).toBe(false); m = learn(m, [good('bloom')], ['bloom'], none); }
    expect(known(m).has('bloom')).toBe(true);
  });
  it('help is not learning: a turn that asked for it does not count', () => {
    let m = emptyMemory();
    for (let i = 0; i < 9; i++) m = learn(m, [good('bloom')], ['bloom'], new Set(['bloom'] as const));
    expect(known(m).has('bloom')).toBe(false);
  });
  it('one left lying lights the bulb again, until it is used', () => {
    let m: BulbMemory = { ...emptyMemory(), did: { bloom: 9 } };
    m = learn(m, [good('bloom')], [], none);
    expect(known(m).has('bloom')).toBe(false);
    m = learn(m, [], ['bloom'], none);
    expect(known(m).has('bloom')).toBe(true);
  });
  it('a warning is not something to be used, so it is never "left"', () => {
    expect(learn(emptyMemory(), [{ ...good('home'), tone: 'danger' }], [], none).left).toEqual([]);
  });
  it('an idea is put into words once', () => {
    const m = saidNow(emptyMemory(), 'cut');
    expect(m.said).toEqual(['cut']);
    expect(saidNow(m, 'cut')).toBe(m);
  });
});

it('reads the turn from the match record: mine only, each idea once', () => {
  const events = [
    { t: 'Draw', player: 0, from: 'discard' }, { t: 'Bloom', player: 0 }, { t: 'Bloom', player: 0 }, { t: 'MegaBomb', player: 1 },
    { t: 'Sever', player: 1 }, { t: 'Sever', player: 0 },
  ] as unknown as Event[];
  expect(usedKinds(events, 0).sort()).toEqual(['bloom', 'cut', 'pile']);
  expect(usedKinds([{ t: 'Draw', player: 0, from: 'deck' }] as unknown as Event[], 0)).toEqual([]);
});
