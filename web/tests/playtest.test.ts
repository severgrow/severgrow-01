// A watched first session (docs/publish/WATCHING-NEWCOMERS.md): what is written down, and that nothing leaves the device.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlayNote } from '../src/playtest/note.js';
import { add, MAX_ENTRIES, parseLog, report } from '../src/playtest/record.js';
import type { Entry } from '../src/playtest/record.js';

const log = (...events: [number, PlayNote][]): readonly Entry[] => events.reduce<readonly Entry[]>((l, [s, n]) => add(l, n, s * 1000), []);
const open: PlayNote = { what: 'screen', name: 'game' };
const move = (kind: string, level = 1): PlayNote => ({ what: 'move', kind, level });

describe('the record of a first session', () => {
  it('says how each game went, where they waited and what they tapped wrongly', () => {
    expect(report(log([2, open], [6, move('draw')], [8, { what: 'wrong', phase: 'PLAY' }], [9, { what: 'wrong', phase: 'PLAY' }],
      [21, move('grow')], [24, { what: 'wrong', phase: 'DISCARD' }], [25, move('throw')], [70, { what: 'end', won: true }]))).toBe([
      'First session: 1 min 10 s, 1 game',
      'Level 1: won after 1 min 8 s, 3 moves',
      '  first move after 4 s; longest wait 15 s, before grow',
      '  wrong taps: 3 (PLAY 2, DISCARD 1)',
    ].join('\n'));
  });
  it('keeps games apart, and says when one was left', () => {
    const r = report(log([0, open], [1, move('draw')], [5, { what: 'end', won: false }], [9, open], [12, move('draw', 2)], [13, { what: 'screen', name: 'menu' }]));
    expect(r).toContain('Level 1: lost after 5 s, 1 move');
    expect(r).toContain('Level 2: left before the end after 3 s, 1 move');
  });
  it('a hidden page is not thinking time', () =>
    expect(report(log([0, open], [3, move('draw')], [4, { what: 'away' }], [90, { what: 'back' }], [92, move('grow')]))).toContain('longest wait 3 s, before draw'));
  it('says so when there is nothing, and survives a broken record', () => {
    for (const raw of [null, '', '{', '{"a":1}', '[1,null,{"what":"move"}]']) expect(report(parseLog(raw))).toContain('Nothing recorded yet');
  });
  it('stops growing', () => {
    let l: readonly Entry[] = [];
    for (let i = 0; i < MAX_ENTRIES + 5; i++) l = add(l, move('draw'), i);
    expect(l).toHaveLength(MAX_ENTRIES);
  });
});

describe('it stays on the device, and only on the test address', () => {
  const dir = join(import.meta.dirname, '../src/playtest');
  it('both ways of answering a wrong tap are written down (games 1-3 have their own)', () =>
    expect(readFileSync(join(dir, '../app/lessons.ts'), 'utf8').match(/playtestNote\(\{ what: 'wrong'/g)).toHaveLength(2));
  it('has no way to send anything', () => {
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|https?:/);
  });
  it('is loaded only at /test/, when the address asks', () =>
    expect(readFileSync(join(dir, '../main.ts'), 'utf8')).toMatch(/if \(onTestRoute\(\) && params\.has\('watch'\)\) void import\('\.\/playtest\/mount\.js'\)/));
});
