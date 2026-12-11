// CONTENT STUDIO — "exciting moves only": which moments are worth filming, by the engine's own numbers.
//
// Owner, 2026-12-03: "some of the clips are unflattering action wise, add a filter that will narrow
// clips down to most exciting ones, so there's no wack weak moves on it -- unless they're followed by
// a game changing move in either way".
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { score } from '../../src/engine/index.js';
import type { Moment } from '../../src/studio/moments.js';
import { storyStates } from '../../src/studio/moments.js';
import { EXCITING, beatsOf, exciting, gameChanging, weakMove } from '../../src/studio/excitement.js';
import type { Beat } from '../../src/studio/excitement.js';
import { FORMATS, fits } from '../../src/studio/script.js';
import type { FormatId } from '../../src/studio/script.js';
import { emptyState, lostStory, momentsFor, planWeek } from '../../src/studio/planner.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[]; retired?: Moment[] };
const poolOf = (format: FormatId): Moment[] => library.moments.filter((m) => (format === 'emh' ? m.kinds.includes('puzzle') : fits(format, [m]) === null));
const beat = (o: Partial<Beat>): Beat => ({ who: 0, lead: 0, tiles: 1, ends: false, turnsOver: false, ...o });

describe('the moves a clip shows, as the engine measures them', () => {
  it('one beat for each move that changes the board, with what it did to the lead and to the tiles', () => {
    for (const m of library.moments.filter((x) => !x.story && !x.then).slice(0, 60)) {
      const beats = beatsOf(m, 'spot');
      expect(beats.length, m.id).toBe(1);
      expect(beats[0]!.who).toBe(0);
      expect(beats[0]!.lead, m.id).toBe(m.metrics.swing);
      expect(beats[0]!.tiles, m.id).toBe(m.metrics.changed);
    }
  });

  it('a story is every move of every turn, both sides, and they add up to the story\'s own score', () => {
    for (const m of library.moments.filter((x) => x.story)) {
      const beats = beatsOf(m, 'story');
      const states = storyStates(m);
      const lead = (i: number): number => score(states.at(i)!, 0) - score(states.at(i)!, 1);
      expect(beats.reduce((n, b) => n + b.lead, 0), m.id).toBe(lead(-1) - lead(0));
      expect(new Set(beats.map((b) => b.who)).size, m.id).toBe(2);
      // (a move "ends the game" only when the game is over the moment it is played: a home surrounded;
      // a game that ends on the count after the last turn has no such move)
      if (beats.some((b) => b.ends)) expect(states.at(-1)!.phase, m.id).toBe('GAME_OVER');
      expect(beats.slice(0, -1).some((b) => b.ends), m.id).toBe(false);
    }
  });

  it('a near miss also counts the move the missing card would have made (it is what the clip is about)', () => {
    const m = library.moments.find((x) => x.missing && fits('close', [x]) === null)!;
    const beats = beatsOf(m, 'close');
    expect(beats.length).toBe(beatsOf(m, 'spot').length + 1);
    expect(beats.at(-1)).toEqual({ who: 0, lead: m.missing!.swing, tiles: m.missing!.changed, ends: false, turnsOver: false });
  });
});

describe('weak, and game-changing', () => {
  it('a weak move is a small one: under 4 points and under 3 tiles, and it does not end the game', () => {
    expect(EXCITING).toEqual({ weakLead: 4, weakTiles: 3, bigLead: 8, turnLead: 4 });
    expect(weakMove(beat({ lead: 2, tiles: 1 }))).toBe(true);
    expect(weakMove(beat({ lead: -3, tiles: 2 }))).toBe(true);
    expect(weakMove(beat({ lead: 4, tiles: 1 }))).toBe(false);
    expect(weakMove(beat({ lead: 1, tiles: 3 }))).toBe(false);
    expect(weakMove(beat({ lead: 1, tiles: 1, ends: true }))).toBe(false);
  });

  it('a game-changing move ends the game, moves the lead by 8 or more, or turns the lead over with 4 or more; for either side', () => {
    expect(gameChanging(beat({ lead: 8 }))).toBe(true);
    expect(gameChanging(beat({ lead: -8, who: 1 }))).toBe(true);
    expect(gameChanging(beat({ lead: 7 }))).toBe(false);
    expect(gameChanging(beat({ lead: -4, who: 1, turnsOver: true }))).toBe(true);
    expect(gameChanging(beat({ lead: 3, turnsOver: true }))).toBe(false);
    expect(gameChanging(beat({ lead: 1, ends: true }))).toBe(true);
  });

  it('an exciting moment has no weak move, unless the very next move is a game-changing one', () => {
    for (const format of FORMATS) {
      for (const m of poolOf(format)) {
        const beats = beatsOf(m, format);
        const fine = beats.length > 0 && beats.every((b, i) => !weakMove(b) || (i + 1 < beats.length && gameChanging(beats[i + 1]!)));
        expect(exciting(m, format), `${format} ${m.id}`).toBe(fine);
        // so the last move a clip shows is never a weak one
        if (exciting(m, format)) expect(weakMove(beats.at(-1)!), `${format} ${m.id}`).toBe(false);
      }
    }
  });
});

describe('the filter narrows the library to the exciting moments', () => {
  it('leaves enough of every format to fill weeks, and takes real ones out', () => {
    const left = Object.fromEntries(FORMATS.map((f) => [f, poolOf(f).filter((m) => exciting(m, f)).length]));
    for (const f of FORMATS) expect(left[f], f).toBeGreaterThanOrEqual(f === 'howto' ? 3 : 10);
    // The longer clips are where small moves creep in, and the filter takes those out.
    // OWNER CHANGED THE RULE (2026-12-11: "more exciting, more extreme"): the library now keeps the
    // exciting stories first, and there are enough of them that every story it holds passes. This
    // used to say "fewer than two in three stay". That the filter removes real stories is checked
    // on the stories of the library before (they are saved apart as `retired`).
    for (const f of ['story', 'saga'] as FormatId[]) {
      const old = (library.retired ?? []).filter((m) => fits(f, [m]) === null);
      expect(old.filter((m) => !exciting(m, f)).length, f).toBeGreaterThanOrEqual(10);
    }
    // and both endings are still there to take turns: lost stories and won ones
    for (const f of ['story', 'saga'] as FormatId[]) {
      const kept = poolOf(f).filter((m) => exciting(m, f));
      expect(kept.filter(lostStory).length, f).toBeGreaterThanOrEqual(4);
      expect(kept.filter((m) => !lostStory(m)).length, f).toBeGreaterThanOrEqual(4);
    }
  });

  it('is an option of the picker: with it on, no pick is anything else; left off, nothing changes', () => {
    for (const format of FORMATS) {
      for (let skip = 0; skip < 12; skip++) {
        const picks = momentsFor(format, library.moments, new Set(), skip, { exciting: true });
        expect(picks, `${format} ${skip}`).not.toBeNull();
        for (const m of picks!) expect(exciting(m, format), `${format} ${skip} ${m.id}`).toBe(true);
        expect(momentsFor(format, library.moments, new Set(), skip, { exciting: false })).toEqual(momentsFor(format, library.moments, new Set(), skip));
      }
    }
  });

  it('and of a whole week, with the other options', () => {
    for (const o of [{ exciting: true }, { exciting: true, won: true }, { exciting: true, moves: 2 as const }, { exciting: true, moves: 3 as const }]) {
      const plan = planWeek(library.moments, emptyState(), 14, '2026-12-03', o);
      // (a week of nothing but three-move clips asks for 14 of them; the library holds 11 exciting
      // ones today, and the plan says which it could not fill rather than fill it with weaker ones)
      expect(plan.clips.length, JSON.stringify(o)).toBeGreaterThanOrEqual(o.moves === 3 ? 10 : 12);
      expect(plan.clips.length + plan.skipped.length, JSON.stringify(o)).toBe(14);
      for (const line of plan.skipped) expect(line).toContain('Exciting moves only');
      for (const clip of plan.clips) for (const m of plan.moments.get(clip.id)!) expect(exciting(m, clip.format), `${clip.id} ${m.id}`).toBe(true);
    }
    expect(planWeek(library.moments, emptyState(), 14, '2026-12-03', {}).clips).toEqual(planWeek(library.moments, emptyState(), 14, '2026-12-03').clips);
  });

  it('runs out honestly: when no exciting moment is left for a format, it says so and picks nothing weaker', () => {
    // OWNER CHANGED THE RULE (2026-12-11: "more exciting, more extreme"): the library keeps the
    // exciting explainers first, so it holds no weak one to fall back on. This is checked on a
    // library that does hold weak moments (today's, with those retired from the library before),
    // for each of the longer formats that has one.
    const whole = [...library.moments, ...(library.retired ?? [])];
    const of = (f: FormatId): Moment[] => whole.filter((m) => fits(f, [m]) === null);
    const withWeak = (['howto', 'story', 'saga'] as FormatId[]).filter((f) => of(f).some((m) => !exciting(m, f)));
    expect(withWeak.length).toBeGreaterThan(0);
    for (const f of withWeak) {
      const used = new Set(of(f).filter((m) => exciting(m, f)).map((m) => m.id));
      expect(momentsFor(f, whole, used, 0, { exciting: true }), f).toBeNull();
      expect(momentsFor(f, whole, used, 0), f).not.toBeNull();
    }
  });
});
