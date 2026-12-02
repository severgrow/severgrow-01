// CONTENT STUDIO — the clip scripts' contracts: every format, every hook, on real moments.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply } from '../../src/engine/index.js';
import type { Moment } from '../../src/studio/moments.js';
import { rebuildMoment } from '../../src/studio/moments.js';
import {
  COLUMN, FORMATS, FORMAT_INFO, FRAME, LAYOUT, SAFE, buildScript, clipId, fits, hooksFor, labelLines, moveLabel, poseAt, seriesTag, textAlpha, wordsIn, wordsOnScreen,
} from '../../src/studio/script.js';
import type { ClipScript, FormatId } from '../../src/studio/script.js';
import { momentsFor } from '../../src/studio/planner.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };

/** Three different sets of moments per format, straight from the library. */
const samples = (format: FormatId): Moment[][] => [0, 1, 2].map((skip) => momentsFor(format, library.moments, new Set(), skip)).filter((x): x is Moment[] => !!x);

const everyScript = (): ClipScript[] =>
  FORMATS.flatMap((format) => samples(format).flatMap((moments, i) => hooksFor(format, moments).map((_, v) => buildScript(format, moments, { number: i + 1, hookVariant: v }))));

describe('the frame', () => {
  it('keeps every slot clear of the platform buttons and captions', () => {
    expect(SAFE.top).toBeGreaterThanOrEqual(FRAME.h * 0.12);
    expect(SAFE.bottom).toBeLessThanOrEqual(FRAME.h * 0.8);
    expect(SAFE.right).toBeLessThanOrEqual(FRAME.w * 0.85);
    for (const [name, r] of Object.entries(LAYOUT.slots)) {
      expect(r.x, name).toBeGreaterThanOrEqual(COLUMN.left);
      expect(r.x + r.w, name).toBeLessThanOrEqual(COLUMN.right);
      expect(r.y, name).toBeGreaterThanOrEqual(SAFE.top);
      expect(r.y + r.h, name).toBeLessThanOrEqual(SAFE.bottom);
    }
  });

  it('is built on one centre line: every slot is centred on it, or one of a mirrored pair', () => {
    expect(COLUMN.centre).toBe(FRAME.w / 2);
    expect(COLUMN.centre - COLUMN.left).toBe(COLUMN.right - COLUMN.centre);
    expect(COLUMN.right).toBe(SAFE.right);
    const { score, tag, ...centred } = LAYOUT.slots;
    for (const [name, r] of Object.entries(centred)) expect(r.x + r.w / 2, name).toBe(COLUMN.centre);
    // the score and the series number are twins, mirrored about the centre line
    expect([score.w, score.h, score.y]).toEqual([tag.w, tag.h, tag.y]);
    expect(COLUMN.centre - (score.x + score.w / 2)).toBe(tag.x + tag.w / 2 - COLUMN.centre);
    expect(score.x).toBe(COLUMN.left);
    expect(tag.x + tag.w).toBe(COLUMN.right);
    // the display, the board and the hand share the column's two edges
    expect([LAYOUT.slots.hook.x, LAYOUT.slots.hook.w]).toEqual([COLUMN.left, COLUMN.width]);
    expect([LAYOUT.slots.hand.x, LAYOUT.slots.hand.w]).toEqual([COLUMN.left, COLUMN.width]);
    expect([LAYOUT.board.cx, LAYOUT.board.w]).toEqual([COLUMN.centre, COLUMN.width]);
  });

  it('gives the site name a row of its own: nothing is ever above, under or across it', () => {
    const name = LAYOUT.slots.watermark;
    const rows = Object.entries(LAYOUT.slots).filter(([key]) => key !== 'watermark').map(([, r]) => r);
    for (const r of rows) expect(r.y + r.h <= name.y || r.y >= name.y + name.h).toBe(true);
    // the board, even at full zoom, is drawn only inside its band, and the band ends above the name
    expect(LAYOUT.boardBand.bottom).toBeLessThanOrEqual(name.y);
    expect(LAYOUT.boardBand.top).toBeGreaterThanOrEqual(LAYOUT.slots.hook.y + LAYOUT.slots.hook.h);
    expect(LAYOUT.slots.hand.y).toBeGreaterThanOrEqual(name.y + name.h);
    // the stacked rows do not overlap each other either
    const stack = [LAYOUT.slots.hook, LAYOUT.slots.bar, { y: LAYOUT.boardBand.top, h: LAYOUT.boardBand.bottom - LAYOUT.boardBand.top }, name, LAYOUT.slots.hand];
    for (let i = 1; i < stack.length; i++) expect(stack[i]!.y).toBeGreaterThanOrEqual(stack[i - 1]!.y + stack[i - 1]!.h);
  });
});

describe('every format', () => {
  it('can be built from the library, three times over', () => {
    for (const format of FORMATS) expect(samples(format).length, FORMAT_INFO[format].name).toBe(3);
  });

  it('offers two or three hook lines, each six words or fewer', () => {
    for (const format of FORMATS) {
      for (const moments of samples(format)) {
        const hooks = hooksFor(format, moments);
        expect(hooks.length, format).toBeGreaterThanOrEqual(2);
        expect(hooks.length, format).toBeLessThanOrEqual(3);
        for (const lines of hooks) expect(wordsIn(lines), lines.join(' ')).toBeLessThanOrEqual(6);
      }
    }
  });

  const scripts = everyScript();

  it('runs 8 to 20 seconds and ends on the 1.5 second end card', () => {
    for (const s of scripts) {
      expect(s.durationMs, s.id).toBeGreaterThanOrEqual(8_000);
      expect(s.durationMs, s.id).toBeLessThanOrEqual(20_000);
      expect(s.endCard.to - s.endCard.from, s.id).toBe(1_500);
      if (!s.loop) expect(s.endCard.to, s.id).toBe(s.durationMs);
    }
  });

  it('has its hook fully lit on the very first frame', () => {
    for (const s of scripts) {
      const first = s.texts.filter((c) => c.slot === 'hook' && textAlpha(c, 0) === 1);
      expect(first.length, s.id).toBe(1);
      expect(first[0]!.lines.join(' '), s.id).toBe(s.hookText);
      expect(s.sounds[0]!.at, s.id).toBeLessThan(200);
    }
  });

  it('never has more than six words lit at once', () => {
    for (const s of scripts) for (let t = 0; t <= s.durationMs; t += 50) expect(wordsOnScreen(s, t), `${s.id} @${t}`).toBeLessThanOrEqual(6);
  });

  it('shows only boards the engine produces from legal moves', () => {
    for (const s of scripts) {
      for (const scene of s.scenes) {
        const m = library.moments.find((x) => x.id === scene.momentId)!;
        expect(JSON.stringify(scene.states[0]!.board), s.id).toBe(JSON.stringify(rebuildMoment(m).board));
      }
      for (const shot of s.shots) {
        const states = s.scenes[shot.scene]!.states;
        for (const step of shot.steps) {
          expect(states[step.from], s.id).toBeTruthy();
          expect(states[step.to], s.id).toBeTruthy();
          for (const tile of step.tiles) expect(tile.key in states[0]!.board, `${s.id} ${tile.key}`).toBe(true);
        }
      }
      if (s.format !== 'ab' && s.format !== 'howto') {
        const m = library.moments.find((x) => x.id === s.scenes.at(-1)!.momentId)!;
        const states = s.scenes.at(-1)!.states;
        expect(JSON.stringify(states[1]!.board), s.id).toBe(JSON.stringify(apply(rebuildMoment(m), m.key).board));
      }
    }
  });

  it('only claims a win when the engine says the move wins', () => {
    for (const s of scripts) {
      const claims = s.texts.filter((c) => /\bWINS?\b|\bWON\b|SURROUNDED/.test(c.lines.join(' ')));
      if (claims.length) expect(s.facts.wins, `${s.id}: ${claims.map((c) => c.lines.join(' ')).join(' / ')}`).toBe(true);
    }
  });

  it('keeps every cue inside the clip and in order', () => {
    for (const s of scripts) {
      for (const cue of s.sounds) {
        expect(cue.at, s.id).toBeGreaterThanOrEqual(0);
        expect(cue.at, s.id).toBeLessThan(s.durationMs);
      }
      expect([...s.sounds].sort((a, b) => a.at - b.at).map((c) => c.at), s.id).toEqual(s.sounds.map((c) => c.at));
      for (const cue of s.texts) expect(cue.to, s.id).toBeGreaterThan(cue.from);
      expect(s.shots[0]!.from, s.id).toBe(0);
      for (let i = 1; i < s.shots.length; i++) expect(s.shots[i]!.from, s.id).toBe(s.shots[i - 1]!.to);
    }
  });

  it('never says "puzzle": the game has no such mode, so no clip may promise one', () => {
    for (const s of scripts) for (const cue of s.texts) expect(cue.lines.join(' '), s.id).not.toMatch(/PUZZLE/i);
  });

  it('speaks to a stranger: no word of the game’s own that a viewer has never heard', () => {
    // owner, 2026-12-02: "assume viewers don't really know what BLAST or BLOOM means"
    const jargon = /\b(BLOOM|BLAST|SPROUT|STRANGLE|SEVER|OVERGROW|MELD|SWING)\b/i;
    for (const s of scripts) for (const cue of s.texts) expect(cue.lines.join(' '), s.id).not.toMatch(jargon);
  });

  it('labels a move by what the viewer just watched: tiles placed and tiles wiped out, counted from the board', () => {
    for (const s of scripts.filter((x) => x.format === 'spot' || x.format === 'flip' || x.format === 'comeback')) {
      const m = library.moments.find((x) => x.id === s.scenes[0]!.momentId)!;
      const before = rebuildMoment(m);
      const after = apply(before, m.key);
      const label = moveLabel(m.key, before, after);
      expect(s.texts.some((c) => c.lines.join(' ') === label), `${s.id}: ${label}`).toBe(true);
      expect(labelLines(label).join(' ')).toBe(label);
      const placed = Object.keys(after.board).filter((k) => after.board[k]?.owner === 0 && (before.board[k]?.owner !== 0 || before.board[k]?.strength !== after.board[k]?.strength)).length;
      const gone = Object.keys(before.board).filter((k) => before.board[k]?.owner === 1 && after.board[k]?.owner !== 1).length;
      const said = label.match(/\d+/g)?.map(Number) ?? [];
      if (/PLACED/.test(label)) expect(said[0], label).toBe(placed);
      if (/WIPED OUT/.test(label)) expect(said.at(-1), label).toBe(gone);
      if (/AT ONCE/.test(label)) expect(said[0], label).toBe(placed);
    }
  });

  it('breaks a long label into two balanced lines so the letters stay large', () => {
    expect(labelLines('12 TILES WIPED OUT.')).toEqual(['12 TILES', 'WIPED OUT.']);
    expect(labelLines('3 PLACED. 9 WIPED OUT.')).toEqual(['3 PLACED.', '9 WIPED OUT.']);
    expect(labelLines('1 TILE TAKEN.')).toEqual(['1 TILE TAKEN.']);
    expect(labelLines('HOME SURROUNDED. YOU WIN.')).toEqual(['HOME SURROUNDED.', 'YOU WIN.']);
  });

  it('always has something on the small display, six characters at most (the size of the score)', () => {
    for (const s of scripts) {
      const tags = s.texts.filter((c) => c.slot === 'tag');
      for (const cue of tags) {
        expect(cue.lines.length, s.id).toBe(1);
        expect(cue.lines[0]!.length, `${s.id}: ${cue.lines[0]}`).toBeLessThanOrEqual(6);
      }
      if (s.clock) continue;
      for (let t = 0; t < s.durationMs; t += 100) expect(tags.some((c) => t >= c.from && t <= c.to), `${s.id} @${t}`).toBe(true);
    }
  });

  it('counts down on the big display, never over the board, and never while words are on it', () => {
    for (const s of scripts) {
      for (const c of s.countdown) {
        const mid = c.at + c.ms / 2;
        expect(s.texts.filter((cue) => cue.slot === 'hook' && textAlpha(cue, mid) > 0).length, `${s.id} @${mid}`).toBe(0);
      }
    }
  });

  it('uses a clip id that is safe in a link', () => {
    expect(clipId('spot', 14)).toBe('p014');
    for (const s of scripts) expect(s.id).toMatch(/^[a-z][0-9]{3}$/);
    expect(new Set(FORMATS.map((f) => FORMAT_INFO[f].code)).size).toBe(FORMATS.length);
  });
});

describe('the formats, one by one', () => {
  const one = (format: FormatId, variant = 0): ClipScript => buildScript(format, samples(format)[0]!, { number: 7, hookVariant: variant });

  it('Spot the Move: question, wordless hint, 3-2-1, slow reveal, numbered', () => {
    const s = one('spot');
    expect(s.countdown.map((c) => c.n)).toEqual([3, 2, 1]);
    expect(s.texts.some((c) => c.slot === 'tag' && c.lines.join(' ') === 'NO.007')).toBe(true);
    expect(seriesTag(14)).toBe('NO.014');
    const hint = s.shots[0]!.hand.lit[0]!;
    expect(hint.to).toBeLessThanOrEqual(s.shots[0]!.steps[0]!.at);
    expect(s.shots[0]!.steps[0]!.at).toBeGreaterThan(s.countdown[2]!.at);
    expect(s.sounds.filter((c) => c.name === 'timer').length).toBe(3);
    expect(s.sounds.some((c) => c.name === 'rise')).toBe(true);
  });

  it('Satisfying Flip: no question, and the last frame is the first frame', () => {
    for (const variant of [0, 1, 2]) {
      const s = one('flip', variant);
      expect(s.loop).toBe(true);
      expect(s.countdown.length).toBe(0);
      expect(JSON.stringify(poseAt(s, s.durationMs))).toBe(JSON.stringify(poseAt(s, 0)));
      expect(s.endCard.mode).toBe('lower');
      expect(s.endCard.to).toBeLessThan(s.durationMs);
      // rising pitch as the tiles turn
      const notes = s.sounds.filter((c) => (c.name === 'bloomCard' || c.name === 'paint') && c.step !== undefined).map((c) => c.step!);
      if (notes.length > 1) expect(notes[1]).toBeGreaterThan(notes[0]!);
    }
  });

  it('Comeback: the hook states the real deficit', () => {
    const moments = samples('comeback')[0]!;
    const s = one('comeback');
    const deficit = moments[0]!.metrics.scoreBefore[1] - moments[0]!.metrics.scoreBefore[0];
    expect(s.hookText).toContain(String(deficit));
    expect(s.facts.wins).toBe(true);
  });

  it('Easy / Medium / Hard: three puzzles, then their three answers', () => {
    const s = one('emh');
    expect(s.scenes.length).toBe(3);
    expect(s.shots.length).toBe(6);
    expect(s.shots.slice(0, 3).every((shot) => shot.steps.length === 0)).toBe(true);
    expect(s.shots.slice(3).every((shot) => shot.steps.length === 1)).toBe(true);
    expect(s.texts.filter((c) => c.slot === 'hook' && /^(EASY|MEDIUM|HARD)\.$/.test(c.lines[0]!)).map((c) => c.lines[0])).toEqual(['EASY.', 'MEDIUM.', 'HARD.']);
    expect(s.texts.filter((c) => c.slot === 'tag' && / OF 3$/.test(c.lines[0]!)).map((c) => c.lines[0])).toEqual(['1 OF 3', '2 OF 3', '3 OF 3']);
    // in the answers, the small display names the level and the big one says what the move did
    expect(s.texts.filter((c) => c.slot === 'tag' && /^(EASY|MEDIUM|HARD)$/.test(c.lines[0]!)).map((c) => c.lines[0])).toEqual(['EASY', 'MEDIUM', 'HARD']);
  });

  it('Would You Play It?: two real moves, then the result of each', () => {
    const s = one('ab');
    expect(s.scenes[0]!.states.length).toBe(3);
    expect(s.shots.filter((shot) => shot.steps.length === 1).map((shot) => shot.steps[0]!.to)).toEqual([1, 2]);
    expect(s.outlines.length).toBeGreaterThanOrEqual(4);
    expect(s.texts.some((c) => /^(A|B) WAS BETTER\.$/.test(c.lines.join(' ')))).toBe(true);
  });

  it('30-Second Blitz: the real 30-second clock, on a Blitz board', () => {
    const s = one('blitz');
    expect(s.clock?.secFrom).toBe(30);
    expect(s.scenes[0]!.level).toBeGreaterThanOrEqual(30);
    expect(s.scenes[0]!.level).toBeLessThanOrEqual(70);
  });

  it('How to Play: exactly 15 seconds, three ideas, three or four words each', () => {
    const s = one('howto');
    expect(s.durationMs).toBe(15_000);
    const steps = s.texts.filter((c) => /^[123]\./.test(c.lines[0]!));
    expect(steps.length).toBe(3);
    for (const c of steps) {
      expect(wordsIn(c.lines)).toBeGreaterThanOrEqual(3);
      expect(wordsIn(c.lines)).toBeLessThanOrEqual(4);
    }
    expect(s.shots[0]!.steps.map((x) => [x.from, x.to])).toEqual([[0, 1], [1, 2]]);
  });

  it('So Close: the missing card is an outline, never a played card', () => {
    const s = one('close');
    expect(s.shots[0]!.hand.ghost).toBeTruthy();
    expect(s.shots[0]!.hand.cards.some((c) => c.id >= 9000)).toBe(false);
    expect(s.outlines.every((o) => o.dashed)).toBe(true);
    expect(s.shots[0]!.steps.length).toBe(1);
  });

  it('refuses a moment that does not fit, in plain words', () => {
    const puzzle = library.moments.find((m) => m.kinds.includes('puzzle') && !m.kinds.includes('comeback'))!;
    expect(fits('comeback', [puzzle])).toBe('needs a comeback');
    expect(fits('spot', [library.moments.find((m) => !m.kinds.includes('puzzle'))!])).toBe('needs a position with one clear best move');
    expect(() => buildScript('comeback', [puzzle])).toThrow(/Comeback: needs a comeback/);
  });
});
