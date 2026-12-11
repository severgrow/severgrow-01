// CONTENT STUDIO — the moment finder's contracts.
//
// Independent of how the library was made: every saved moment is rebuilt from its seed and action
// log with the real engine, twice, and re-checked with the same public functions; the finder is run
// again and must find the same things; and nothing in it may reach for a clock, randomness or I/O.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply, legalActionsForState, score } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { rankMoves, ANSWER_MARGIN_MIN } from '../../src/clip/puzzle.js';
import { MOMENT_BAR, MOMENT_KINDS, MOMENT_VERSION, boardChange, difficultyFor, explainerId, momentAt, momentId, momentsAt, rebuildMoment, satisfactionOf, storyAt, storyStates, storyTurns, verifyMoment } from '../../src/studio/moments.js';
import type { Moment } from '../../src/studio/moments.js';
import { STUDIO_LEVELS, chooseLibrary, countKinds, gamePlan, isBlitzBoard, scanGame } from '../../src/studio/finder.js';

const LIBRARY = fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url));
const SRC = fileURLToPath(new URL('../../src/studio/', import.meta.url));
const library = JSON.parse(readFileSync(LIBRARY, 'utf8')) as { version: number; games: number; moments: Moment[] };

const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) freeze(v);
  }
  return value;
};

describe('the saved moment library', () => {
  it('is a real library: well over a thousand moments, every kind present, unique ids', () => {
    expect(library.version).toBe(MOMENT_VERSION);
    expect(library.games).toBeGreaterThanOrEqual(1000);
    expect(library.moments.length).toBeGreaterThanOrEqual(1400);
    expect(new Set(library.moments.map((m) => m.id)).size).toBe(library.moments.length);
    const counts = countKinds(library.moments);
    for (const kind of MOMENT_KINDS) expect(counts[kind], kind).toBeGreaterThan(0);
    const puzzles = library.moments.filter((m) => m.kinds.includes('puzzle'));
    for (const d of ['easy', 'medium', 'hard']) expect(puzzles.filter((m) => m.difficulty === d).length, d).toBeGreaterThanOrEqual(20);
  });

  it('rebuilds every moment to the same position, twice', () => {
    for (const m of library.moments) {
      const a = rebuildMoment(m);
      const b = rebuildMoment(m);
      expect(JSON.stringify(a), m.id).toBe(JSON.stringify(b));
      expect(a.phase, m.id).toBe('ACT');
      // every position is the player's to move, except a story that opens on the opponent's turn
      expect(a.actor, m.id).toBe(m.story?.kind === 'strikeBack' || m.story?.kind === 'lastWord' ? 1 : 0);
    }
  }, 120_000);

  it('holds only moments that pass the full re-check', () => {
    for (const m of library.moments) expect(verifyMoment(m), m.id).toEqual({ ok: true, reason: 'ok' });
  }, 240_000);

  it('gives every puzzle an answer that really is the best move, by a clear margin', () => {
    for (const m of library.moments.filter((x) => x.kinds.includes('puzzle'))) {
      const state = rebuildMoment(m);
      const ranked = rankMoves(state);
      expect(JSON.stringify(ranked[0]!.action), m.id).toBe(JSON.stringify(m.key));
      expect(ranked[0]!.value - (ranked[1]?.value ?? 0), m.id).toBeGreaterThanOrEqual(ANSWER_MARGIN_MIN - 1e-9);
      expect(legalActionsForState(state).some((a) => JSON.stringify(a) === JSON.stringify(m.key)), m.id).toBe(true);
    }
  }, 120_000);

  it('keeps two-turn stories exactly as the game was played, and honest about how they end', () => {
    const stories = library.moments.filter((m) => m.kinds.includes('story'));
    expect(stories.length).toBeGreaterThanOrEqual(12);
    const lead = (pair: readonly [number, number]): number => pair[0] - pair[1];
    for (const m of stories) {
      const tale = m.story!;
      expect(m.kinds, m.id).toEqual(['story']);
      const states = storyStates(m);
      // every action of the line is legal where it is played (the engine is asked each time)
      tale.line.forEach((a, i) => expect(legalActionsForState(states[i]!).some((l) => JSON.stringify(l) === JSON.stringify(a)), `${m.id} action ${i}`).toBe(true));
      // exactly two turns (or three): the mover changes once (or twice), and no more
      const movers = tale.line.map((_, i) => states[i]!.actor);
      const changes = movers.filter((who, i) => i > 0 && who !== movers[i - 1]).length;
      expect(changes, m.id).toBe(storyTurns(tale.kind) - 1);
      const first = states[0]!;
      const last = states.at(-1)!;
      const mid = states[movers.findIndex((who) => who !== first.actor)]!;
      expect(m.metrics.scoreBefore).toEqual([score(first, 0), score(first, 1)]);
      expect(tale.scoreMid).toEqual([score(mid, 0), score(mid, 1)]);
      expect(m.metrics.scoreAfter).toEqual([score(last, 0), score(last, 1)]);
      if (tale.kind === 'strikeBack') {
        // they hit first (it costs the player the lead), then the player's own turn wins it back
        expect(first.actor, m.id).toBe(1);
        expect(lead(m.metrics.scoreBefore) - lead(tale.scoreMid), m.id).toBeGreaterThanOrEqual(MOMENT_BAR.storyHurt);
        expect(lead(tale.scoreMid), m.id).toBeLessThan(0);
        expect(lead(m.metrics.scoreAfter), m.id).toBeGreaterThan(0);
        expect(last.result?.winner === 1, m.id).toBe(false);
      } else if (tale.kind === 'rally' || tale.kind === 'lastWord') {
        // three turns: the score after the second turn is recorded too, and the lead really moves
        const turnAt = movers.map((who, i) => (i > 0 && who !== movers[i - 1] ? i : -1)).filter((i) => i > 0);
        const mid2 = states[turnAt[1]!]!;
        expect(tale.scoreMid2, m.id).toEqual([score(mid2, 0), score(mid2, 1)]);
        if (tale.kind === 'rally') {
          // ahead after the player's first turn, behind after theirs, ahead again at the end
          expect(first.actor, m.id).toBe(0);
          expect(lead(tale.scoreMid), m.id).toBeGreaterThan(0);
          expect(lead(tale.scoreMid2!), m.id).toBeLessThan(0);
          expect(lead(m.metrics.scoreAfter), m.id).toBeGreaterThan(0);
          expect(last.result?.winner === 1, m.id).toBe(false);
        } else {
          // they hit, the player answers and is ahead, and their next turn ends the game: lost
          expect(first.actor, m.id).toBe(1);
          expect(lead(tale.scoreMid2!), m.id).toBeGreaterThan(0);
          expect(last.phase, m.id).toBe('GAME_OVER');
          expect(last.result?.winner, m.id).toBe(1);
        }
      } else {
        // the player grows, the opponent cuts, and the game is over and lost: the engine says so
        expect(first.actor, m.id).toBe(0);
        const grown = boardChange(first, mid);
        expect(grown.added.length + grown.changed.length, m.id).toBeGreaterThanOrEqual(MOMENT_BAR.storyGrow);
        const fall = boardChange(mid, last);
        expect([...fall.removed, ...fall.changed].filter((k) => mid.board[k]?.owner === 0 && last.board[k]?.owner !== 0).length, m.id).toBeGreaterThanOrEqual(MOMENT_BAR.storyCut);
        expect(last.phase, m.id).toBe('GAME_OVER');
        expect(last.result?.winner, m.id).toBe(1);
      }
      // each turn is short enough to follow
      const starts = [0, ...movers.map((who, i) => (i > 0 && who !== movers[i - 1] ? i : -1)).filter((i) => i > 0), tale.line.length];
      for (let turn = 0; turn + 1 < starts.length; turn++) {
        let moves = 0;
        for (let i = starts[turn]!; i < starts[turn + 1]!; i++) if (JSON.stringify(states[i]!.board) !== JSON.stringify(states[i + 1]!.board)) moves++;
        expect(moves, `${m.id} turn ${turn}`).toBeGreaterThanOrEqual(1);
        expect(moves, `${m.id} turn ${turn}`).toBeLessThanOrEqual(MOMENT_BAR.storyMovesMax);
      }
    }
  }, 120_000);

  it('refuses a story that has been tampered with', () => {
    const m = library.moments.find((x) => x.story?.kind === 'strikeBack')!;
    expect(verifyMoment(m).ok).toBe(true);
    const tale = m.story!;
    // a move taken out of the line, the two turns swapped for one, a rosier score, another kind
    expect(verifyMoment({ ...m, story: { ...tale, line: tale.line.slice(1) } }).ok).toBe(false);
    expect(verifyMoment({ ...m, story: { ...tale, line: tale.line.slice(0, 2) } }).ok).toBe(false);
    expect(verifyMoment({ ...m, story: { ...tale, scoreMid: [tale.scoreMid[0] + 1, tale.scoreMid[1]] } }).ok).toBe(false);
    expect(verifyMoment({ ...m, story: { ...tale, kind: 'heartbreak' } }).ok).toBe(false);
    expect(verifyMoment({ ...m, metrics: { ...m.metrics, scoreAfter: [99, 0] } }).ok).toBe(false);
    const { story: _gone, ...bare } = m;
    void _gone;
    expect(verifyMoment(bare as Moment).ok).toBe(false);
    // and the finder itself would not have kept a line that is not a story
    expect(storyAt(rebuildMoment(m), tale.line.slice(0, 1))).toBeNull();
  });

  it('only shows boards any player meets: the Practice board and campaign boards 11-70', () => {
    for (const m of library.moments) expect(m.level === null || STUDIO_LEVELS.includes(m.level), m.id).toBe(true);
    expect(library.moments.some((m) => m.level === null)).toBe(true);
    expect(library.moments.some((m) => isBlitzBoard(m.level))).toBe(true);
  });

  it('keeps honest facts: a comeback was behind and wins; a near miss cannot be played', () => {
    // (a two-turn story has its own test above: its position may be the opponent's to move)
    for (const m of library.moments.filter((x) => !x.story)) {
      const before = rebuildMoment(m);
      const after = apply(before, m.key);
      if (m.kinds.includes('comeback')) {
        expect(m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0], m.id).toBeGreaterThanOrEqual(3);
        expect(m.metrics.wins || m.metrics.finalTurnWin, m.id).toBe(true);
        if (m.metrics.wins) expect(after.result?.winner, m.id).toBe(0);
      }
      if (m.kinds.includes('nearMiss')) {
        expect(m.missing, m.id).toBeTruthy();
        expect(m.missing!.swing - m.metrics.swing, m.id).toBeGreaterThanOrEqual(5);
      }
      if (m.kinds.includes('howTo')) {
        expect(m.key.t, m.id).toBe('Bloom');
        expect(m.then?.t, m.id).toBe('MegaBomb');
      }
    }
  }, 120_000);
});

describe('the finder', () => {
  it('is deterministic: the same game gives the same moments', () => {
    const plan = gamePlan(0x5ac0ffee, 4);
    const a = scanGame(plan);
    const b = scanGame(plan);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.positions).toBeGreaterThan(5);
    for (const m of a.moments) expect(verifyMoment(m), m.id).toEqual({ ok: true, reason: 'ok' });
    // the quick look for two-turn stories alone finds exactly the stories the full look finds
    expect(JSON.stringify(scanGame(plan, 'stories').moments)).toBe(JSON.stringify(a.moments.filter((m) => m.story)));
  }, 120_000);

  // OWNER, 2026-12-11: "it's still doing the same scenarios over and over again ... there need to be
  // more of them". The explainer (a Bloom and a Blast in one turn) was only kept where NOTHING else
  // was worth filming, which left 18 in 1,500 games. It is now found beside whatever else the
  // position holds, as a moment of its own.
  it('finds the explainer beside whatever else a position holds, as a moment of its own', () => {
    let both = 0;
    for (const m of library.moments.filter((x) => !x.story && !x.kinds.includes('howTo'))) {
      const state = rebuildMoment(m);
      if (state.hands[0].filter((c) => c.suit === null).length < 2) continue;
      const drafts = momentsAt(state, true);
      // the first is what `momentAt` has always returned for the position
      expect(JSON.stringify(drafts[0]), m.id).toBe(JSON.stringify(momentAt(state, true)));
      expect(drafts.length, m.id).toBeLessThanOrEqual(2);
      const extra = drafts[1];
      if (!extra) continue;
      both++;
      expect(extra.kinds, m.id).toEqual(['howTo']);
      expect(extra.key.t, m.id).toBe('Bloom');
      expect(extra.then?.t, m.id).toBe('MegaBomb');
      // its own id, never the id of the position's other moment (even when both open with the same Bloom)
      const id = explainerId(m.level, m.seed, m.actions, extra.key);
      expect(id).not.toBe(momentId(m.level, m.seed, m.actions, extra.key));
      expect(id).toMatch(/^h[0-9a-f]{8}$/);
      const whole: Moment = { ...extra, id, level: m.level, seed: m.seed, actions: m.actions };
      expect(verifyMoment(whole), m.id).toEqual({ ok: true, reason: 'ok' });
      // and an id that is neither of the two is still refused
      expect(verifyMoment({ ...whole, id: 'h00000000' }).ok, m.id).toBe(false);
    }
    expect(both).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it('gives a position with nothing but the explainer the same single moment as before', () => {
    for (const m of library.moments.filter((x) => x.kinds.includes('howTo') && x.id.startsWith('m'))) {
      const drafts = momentsAt(rebuildMoment(m), true);
      expect(drafts.length, m.id).toBe(1);
      expect(drafts[0]!.kinds, m.id).toEqual(['howTo']);
      expect(momentId(m.level, m.seed, m.actions, drafts[0]!.key), m.id).toBe(m.id);
    }
  }, 60_000);

  it('mixes the Practice board with campaign boards and swaps the two Hard bots', () => {
    const plans = Array.from({ length: 30 }, (_, i) => gamePlan(1, i));
    expect(plans.filter((p) => p.level === null).length).toBe(10);
    expect(new Set(plans.map((p) => p.level)).size).toBeGreaterThan(15);
    expect(new Set(plans.map((p) => p.seed)).size).toBe(30);
    expect(plans[0]!.bots).toEqual([9, 8]);
    expect(plans[1]!.bots).toEqual([8, 9]);
  });

  it('never changes the position it reads', () => {
    for (const m of library.moments.slice(0, 12)) {
      const state = freeze(rebuildMoment(m)) as State;
      expect(() => momentAt(state, true)).not.toThrow();
    }
  }, 60_000);

  it('touches no clock, no randomness and no I/O', () => {
    const files = readdirSync(SRC).filter((n) => n.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const name of files) {
      const source = readFileSync(SRC + name, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const banned of ['Math.random', 'Date.now', 'new Date', 'performance.', 'setTimeout', 'setInterval', 'fetch(', "from 'node:", 'localStorage', 'document.', 'window.']) {
        expect(source.includes(banned), `${name} uses ${banned}`).toBe(false);
      }
      expect(/from '\.\.\/\.\.\/web\//.test(source), `${name} imports the web app`).toBe(false);
    }
  });

  it('scores satisfaction by swing, tiles, gold, readability and surprise', () => {
    const base = { swing: 4, changed: 3, gold: 0, hand: 6, tiles: 15, margin: 3, wins: false };
    const s = satisfactionOf(base);
    expect(satisfactionOf({ ...base, swing: 9 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, changed: 8 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, gold: 2 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, hand: 4 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, margin: 9 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, wins: true })).toBeGreaterThan(s);
    expect(satisfactionOf(base, 2)).toBeLessThan(s);
    expect(satisfactionOf({ swing: 99, changed: 99, gold: 9, hand: 3, tiles: 15, margin: 99, wins: true })).toBeLessThanOrEqual(100);
  });

  it('labels difficulty by how many wrong moves look plausible', () => {
    expect([0, 1, 2, 4, 5, 40].map(difficultyFor)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard', 'hard']);
  });

  it('chooses a library without repeats and without one board taking over', () => {
    // OWNER CHANGED THE RULE (2026-12-11, "there need to be more of them"): the library is several
    // times larger, so one board may hold more of a kind than the four it was held to (a twelfth of
    // the kind's share; tests/studio/random.test.ts has the rule itself). No board holds more than
    // a tenth of the Blasts.
    const chosen = chooseLibrary(library.moments);
    expect(new Set(chosen.map((m) => m.id)).size).toBe(chosen.length);
    const blasts = chosen.filter((m) => m.kinds.includes('blast'));
    const perBoard = new Map<string, number>();
    for (const m of blasts) perBoard.set(String(m.level), (perBoard.get(String(m.level)) ?? 0) + 1);
    expect(Math.max(...perBoard.values())).toBeLessThanOrEqual(Math.max(12, Math.ceil(blasts.length / 10)));
  });
});
