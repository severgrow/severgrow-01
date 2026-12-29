// FACE DOWN in words and hints (docs/game/FACE-DOWN.md): nothing on the page may say a number the player cannot see, or
// promise what a fight has not decided. Played through whole matches, so every kind of move is met.
import { describe, expect, it } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { coordKey, legalActions } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { applyFace, fightsOf, kindUnder, openFaceDown, viewFace } from '../../src/facedown/index.js';
import { FACE_DOWN, describeFace, fightLine, spokenTile } from '../src/face-down/words.js';
import { rulesFor } from '../src/logic/match-rules.js';
import { publicIntelMoves } from '../src/logic/match-intel.js';
import { previewMove } from '../src/logic/preview.js';
import { GLYPH_CHARS } from '../src/player/led-cells.js';

type Moment = { s: State; a: Action; after: State };
const match = (seed: number): Moment[] => {
  const out: Moment[] = [];
  let s: State = openFaceDown(seed), n = 0;
  while (s.phase !== 'GAME_OVER' && n < 200) {
    const rules = rulesFor(s), a = chooseFace(viewFace(s as Parameters<typeof viewFace>[0], s.actor), seed * 31 + n++, { replies: 0 }), after = rules.apply(s, a);
    out.push({ s, a, after });
    s = after;
  }
  return out;
};
const moments = [1, 2, 3, 4].flatMap(match);
const face = (s: State) => s as Parameters<typeof applyFace>[0];

describe('the history sheet', () => {
  it('says what a fight was and never what lies face down', () => {
    const said = { fought: 0, hidden: 0, bombed: 0 };
    for (const { s, a, after } of moments) {
      if (s.actor !== 1 || s.phase !== 'ACT') continue;
      const rules = rulesFor(s), steps = rules.steps(s, a, after, 0), line = describeFace(s, a, steps, 0, 'PLAIN 7'), fights = fightsOf(face(s), a);
      if (fights.length) {
        said.fought++;
        for (const f of fights) { expect(line).toContain(String(f.rank)); expect(line).toContain(String(f.stood)); }
      } else if (a.t === 'Sprout' || a.t === 'Bloom') {
        said.hidden++;
        // the only number a hidden Bloom may give is how many tiles, and a cut's size
        expect(line).not.toContain('PLAIN');
        expect(line.replace(/\d+ tiles?/g, '')).not.toMatch(/\d/);
      } else if (a.t === 'PlayFruit' && kindUnder(s.board[coordKey(a.target)])) {
        said.bombed++;
        expect(line.replace(/\d+ tiles?/g, '')).not.toMatch(/\d/);
      }
    }
    expect(said.fought).toBeGreaterThan(5);
    expect(said.hidden).toBeGreaterThan(20);
  });
});

describe('hints before a move', () => {
  it('promise nothing past a fight, and speak as usual everywhere else', () => {
    let blind = 0, open = 0;
    for (const { s } of moments) {
      if (s.actor !== 0 || s.phase !== 'ACT') continue;
      const v = rulesFor(s).view(s, 0);
      for (const a of legalActions(v)) {
        if (a.t !== 'Sprout' && a.t !== 'Bloom') continue;
        const p = previewMove(v, a);
        if (!p) continue;
        if (fightsOf(face(s), a).some((f) => f.hidden)) {
          blind++;
          expect(p).toMatchObject({ cuts: 0, cutKeys: [], wins: false, points: 0, warning: null });
          expect(p.chip).toContain('the higher number wins');
          expect(rulesFor(s).reveals(s, a), 'never offered as a tip').toBe(true);
        } else { open++; expect(p.chip).not.toContain('higher number'); }
      }
    }
    expect(blind).toBeGreaterThan(20);
    expect(open).toBeGreaterThan(20);
  });

  it('the match record names no card of theirs that lies face down', () => {
    for (const { after: s } of moments) {
      if (s.phase === 'GAME_OVER') continue;
      const shown = rulesFor(s).shown(s, 0), moves = publicIntelMoves(rulesFor(s).view(s, 0), shown.history ?? []);
      for (const m of moves) if (m.who === 'opp' && (m.verb === 'GREW' || m.verb === 'UP')) expect(m.detail).toBeNull();
    }
  });
});

describe('the words themselves', () => {
  it('a fight fits the dot display and stands still on it', () => {
    const card = (rank: number) => ({ id: 1, suit: 0, rank }) as unknown as Parameters<typeof fightLine>[0]['card'];
    expect(fightLine({ card: card(7), stood: 4, won: true })).toBe('7>4');
    expect(fightLine({ card: card(7), stood: 9, won: false })).toBe('7<9');
    expect(fightLine({ card: card(5), stood: 5, won: false })).toBe('5=5');
    for (const c of '7>4<9=5') expect(GLYPH_CHARS.has(c), c).toBe(true);
  });
  it('a tile read aloud says how it lies, and theirs says no number', () => {
    expect(spokenTile(true, 6, true)).toBe('tile, strength 6, face down');
    expect(spokenTile(false, 0, true)).toBe('tile, face down');
    expect(spokenTile(false, 6, false)).toBe('tile, strength 6, face up');
  });
  it('the rules are four short lines', () => {
    expect(FACE_DOWN.rules).toHaveLength(4);
    for (const r of FACE_DOWN.rules) expect(r.line.length).toBeLessThanOrEqual(64);
  });
});
