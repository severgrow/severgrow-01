// CONTENT STUDIO — the clip scripts' contracts: every format, every hook, on real moments.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply, bloomChoices, score, viewFor } from '../../src/engine/index.js';
import type { Moment } from '../../src/studio/moments.js';
import { boardChange, rebuildMoment, storyStates, storyTurns } from '../../src/studio/moments.js';
import { VOICE, voiceKindFor, voiceLine } from '../../src/studio/voice.js';
import {
  BAND, BOARD_FOOT, BOARD_HEAD, BOARD_MARGIN, BOARD_UNITS, COLUMN, COUNT_LEAVE_MS, VOICE_LEAD, VOICE_MS, WIN_ENDING, WIN_ENDING_FORMATS, FORMATS, FORMAT_INFO, FRAME, LAYOUT, LOOP_LIFT, NAME_GAP, PACE, SAFE, TEXT_COLUMN, buildScript, clipId, fits, hooksFor, labelLines, lengthLimits, moveLabel, poseAt, textAlpha, wordsIn, wordsOnScreen, TURN_LIGHT, boardAtTime, shotAt, turnAt, turnWindows,
} from '../../src/studio/script.js';
import type { ClipScript, FormatId } from '../../src/studio/script.js';
import { momentsFor } from '../../src/studio/planner.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };

/** Three different sets of moments per format, straight from the library. */
const samples = (format: FormatId): Moment[][] => [0, 1, 2].map((skip) => momentsFor(format, library.moments, new Set(), skip)).filter((x): x is Moment[] => !!x);

const everyScript = (): ClipScript[] =>
  FORMATS.flatMap((format) => samples(format).flatMap((moments, i) => hooksFor(format, moments).map((_, v) => buildScript(format, moments, { number: i + 1, hookVariant: v }))));

describe('the frame', () => {
  // OWNER CHANGED THE RULE (2026-12-03), and these tests were rewritten for it: "make the cards be
  // below the board, and FUTASAKU.COM a bit bigger than now be under the cards", "by default, make
  // the board bigger too - just with minimal margin on the sides. so we're using more of the screen",
  // and "there's a lot of space above the board. centered in that space vertically and horizontally
  // place the kanji logo. make sure spacing alignment vertical symmetry is there".
  // (Before: display, board, name, hand, all inside the platforms' clear zones, the board 812 wide.)
  const { mark, hook, bar, watermark, hand } = LAYOUT.slots;

  it('maps what the platforms cover: the top 12%, the caption in the bottom 20%, the rail on the right 15%', () => {
    expect(SAFE.top).toBeGreaterThanOrEqual(FRAME.h * 0.12);
    expect(SAFE.bottom).toBeLessThanOrEqual(FRAME.h * 0.8);
    expect(SAFE.right).toBeLessThanOrEqual(FRAME.w * 0.85);
    // the rail of buttons starts below the middle of the screen on all three platforms
    expect(SAFE.railTop).toBeLessThanOrEqual(FRAME.h * 0.45);
  });

  it('uses the screen: the board has only a little air on each side', () => {
    expect(BOARD_MARGIN).toBeGreaterThanOrEqual(24);
    expect(BOARD_MARGIN).toBeLessThanOrEqual(48);
    expect(LAYOUT.board.w).toBe(FRAME.w - 2 * BOARD_MARGIN);
    expect(LAYOUT.board.cx).toBe(FRAME.w / 2);
    const edge = ((BOARD_UNITS.h / 2 - BOARD_UNITS.pad) * LAYOUT.board.w) / BOARD_UNITS.w;
    expect(Math.abs(BOARD_FOOT - (LAYOUT.board.cy + edge))).toBeLessThanOrEqual(1);
    expect(Math.abs(BOARD_HEAD - (LAYOUT.board.cy - edge))).toBeLessThanOrEqual(1);
  });

  it('stacks five things on one centre line: the mark, the display, the board, the hand, the address', () => {
    expect(Object.keys(LAYOUT.slots).sort()).toEqual(['bar', 'hand', 'hook', 'mark', 'watermark']);
    expect(COLUMN.centre).toBe(FRAME.w / 2);
    expect(COLUMN.centre - COLUMN.left).toBe(COLUMN.right - COLUMN.centre);
    for (const [name, r] of Object.entries({ mark, hook, bar, watermark, hand })) expect(r.x + r.w / 2, name).toBe(COLUMN.centre);
    // the display and the hand share the column's two edges
    expect([hook.x, hook.w]).toEqual([COLUMN.left, COLUMN.width]);
    expect([hand.x, hand.w]).toEqual([COLUMN.left, COLUMN.width]);
    // top to bottom, and none of them over another
    const stack = [mark, hook, bar, { y: BOARD_HEAD, h: BOARD_FOOT - BOARD_HEAD }, hand, watermark];
    for (let i = 1; i < stack.length; i++) expect(stack[i]!.y).toBeGreaterThanOrEqual(stack[i - 1]!.y + stack[i - 1]!.h);
  });

  it('is symmetric about its own middle: the mark in a band above, the address in the same band below', () => {
    // the band above the display and the band under the hand are one height
    expect(hook.y).toBe(BAND);
    expect(FRAME.h - (hand.y + hand.h)).toBe(BAND);
    // and each holds its line in its very middle (vertically; the centre line does the rest)
    expect(mark.y + mark.h / 2).toBe(BAND / 2);
    expect(Math.abs(watermark.y + watermark.h / 2 - (FRAME.h - BAND / 2))).toBeLessThanOrEqual(0.5);
    // "a bit bigger than now": the capitals were 30 px
    expect(watermark.h).toBeGreaterThan(30);
    expect(watermark.h).toBeLessThanOrEqual(44);
  });

  it('puts the same air between the display, the board and the hand', () => {
    // owner, 2026-12-02: "space everything a bit more ... Equal spacing but a bit bigger."
    expect([BOARD_HEAD - (hook.y + hook.h), hand.y - BOARD_FOOT]).toEqual([NAME_GAP, NAME_GAP]);
    expect(NAME_GAP).toBeGreaterThanOrEqual(40);
    // the display is still tall enough for two lines of big letters, and the cards are still big
    expect(hook.h).toBeGreaterThanOrEqual(180);
    expect(hand.h * (256 / 356)).toBeGreaterThanOrEqual(COLUMN.width / 5.5);
  });

  it("keeps the display's words clear of the caption and the rail, and knows what now runs under the platforms", () => {
    for (const [name, r] of Object.entries({ hook, bar })) {
      expect(r.y + r.h, name).toBeLessThanOrEqual(SAFE.railTop);
      expect(r.x, name).toBeGreaterThanOrEqual(COLUMN.left);
      expect(r.x + r.w, name).toBeLessThanOrEqual(COLUMN.right);
    }
    expect(TEXT_COLUMN.right).toBeLessThanOrEqual(SAFE.right);
    expect(TEXT_COLUMN.left + TEXT_COLUMN.right).toBe(FRAME.w);
    // the cards begin above the caption line
    expect(hand.y).toBeLessThanOrEqual(SAFE.bottom);
    // KNOWN, and said in the guide and the pre-flight: the mark is where a top bar is, the address
    // where a caption is. The end card repeats the address in the clear.
    expect(mark.y + mark.h).toBeLessThanOrEqual(SAFE.top);
    expect(watermark.y).toBeGreaterThanOrEqual(SAFE.bottom);
  });

  it('lets a close-up melt away inside its band: behind the display above, behind the cards below', () => {
    const band = LAYOUT.boardBand;
    expect(band.top).toBeGreaterThan(hook.y);
    expect(band.top).toBeLessThan(hook.y + hook.h);
    expect(band.bottom).toBeGreaterThan(hand.y);
    expect(band.bottom).toBeLessThan(hand.y + hand.h);
    // at rest the whole board is inside it, with room for the melt on both sides
    expect(BOARD_HEAD - band.top).toBeGreaterThanOrEqual(80);
    expect(band.bottom - BOARD_FOOT).toBeGreaterThanOrEqual(80);
  });
});

describe('the turn rim and the bloom light', () => {
  // Owner, 2026-12-03: "the rim of the board during clips - follow behavior from game - so the rim
  // is highlighted only during player's turn", and "make available blooms on hand be visible as
  // bloom before they're being placed - by being highlighted like in the game".
  const scripts = FORMATS.flatMap((format) => samples(format).map((moments, i) => buildScript(format, moments, { number: i + 1 })));

  it('lights the rim only while the player can move: their turn, the game not over, nothing moving', () => {
    let windows = 0;
    for (const script of scripts) {
      for (const shot of script.shots) {
        const states = script.scenes[shot.scene]!.states;
        for (const w of turnWindows(script, shot)) {
          windows++;
          expect(w.from).toBeGreaterThanOrEqual(shot.from);
          expect(w.to).toBeLessThanOrEqual(shot.to);
          expect(w.to).toBeGreaterThan(w.from);
          // the board is at rest on a state in which the move is the player's
          for (const t of [w.from, (w.from + w.to) / 2, w.to - 1]) {
            const at = boardAtTime(shot, t);
            expect(at.step, `${script.id} at ${t}`).toBeNull();
            const state = states[at.base]!;
            expect([state.turnPlayer, state.actor, state.phase === 'GAME_OVER'], `${script.id} at ${t}`).toEqual([0, 0, false]);
          }
          // and no card has left the hand yet
          expect(shot.hand.plays.some((p) => p.at >= w.from && p.at < w.to), script.id).toBe(false);
        }
      }
    }
    expect(windows).toBeGreaterThan(scripts.length);
  });

  it('puts the lamp down once the player has moved, and keeps it down for the opponent', () => {
    for (const script of scripts) {
      for (const shot of script.shots) {
        const states = script.scenes[shot.scene]!.states;
        const steps = [...shot.steps].sort((a, b) => a.at - b.at);
        const last = steps[steps.length - 1];
        const windows = turnWindows(script, shot);
        // after the player's own last move of a shot the rim stays quiet to the end of it
        if (last && last.to > last.from && states[last.from]!.actor === 0) expect(windows.some((w) => w.to > last.at), script.id).toBe(false);
        // while the opponent is to move there is no window at all
        for (const step of steps) {
          if (states[step.from]!.actor !== 1) continue;
          expect(windows.some((w) => w.from < step.settle && w.to > step.at - 1), script.id).toBe(false);
        }
        // the light itself: full inside a window, gone a moment after it
        for (const w of windows) {
          expect(turnAt(script, shot, w.to - 1).light).toBe(w.to - 1 - w.from >= TURN_LIGHT.in || w.from <= shot.from ? 1 : turnAt(script, shot, w.to - 1).light);
          if (w.to + TURN_LIGHT.out < shot.to && !windows.some((o) => o !== w && o.from <= w.to + TURN_LIGHT.out && o.to > w.to)) expect(turnAt(script, shot, w.to + TURN_LIGHT.out).light).toBe(0);
        }
      }
      // a clip opens on its first frame as it closes on its last: the rim is the same at both ends
      if (script.loop) expect(turnAt(script, shotAt(script, 0), 0).light).toBe(turnAt(script, shotAt(script, script.durationMs), script.durationMs).light);
    }
  });

  it('in a clip where the opponent hits first, the rim is quiet for their move and comes on for the answer', () => {
    const story = scripts.filter((s) => s.format === 'story' && s.scenes[s.shots[0]!.scene]!.states[s.shots[0]!.start]!.actor === 1);
    expect(story.length).toBeGreaterThan(0);
    for (const script of story) {
      expect(turnWindows(script, script.shots[0]!)).toEqual([]);
      expect(turnAt(script, script.shots[0]!, 0).light).toBe(0);
      expect(script.shots.some((shot) => turnWindows(script, shot).length > 0)).toBe(true);
    }
  });

  it('lights only cards the engine says can Bloom right then, and only cards that are in the hand', () => {
    let lit = 0;
    for (const script of scripts) {
      for (const shot of script.shots) {
        const states = script.scenes[shot.scene]!.states;
        const held = new Set(shot.hand.cards.map((c) => c.id));
        for (const w of turnWindows(script, shot)) {
          const state = states[boardAtTime(shot, w.from).base]!;
          const can = new Set(bloomChoices(viewFor(state, 0)).flatMap((c) => c.cards.map((card) => card.id)));
          for (const id of w.blooms) {
            lit++;
            expect(can.has(id), `${script.id} card ${id}`).toBe(true);
            expect(held.has(id), `${script.id} card ${id}`).toBe(true);
          }
          expect(w.blooms).toEqual([...can].filter((id) => held.has(id)).sort((a, b) => a - b));
        }
      }
    }
    expect(lit).toBeGreaterThan(0);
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

  it('runs 8 to 24 seconds (Two Turns 12 to 36, Three Turns 16 to 42), with the end card up for 1.5 seconds', () => {
    // OWNER CHANGED THE RULE (2026-12-03): "it's okay if some clips are 30-40s too". (Before: 8 to 20
    // seconds, Two Turns 12 to 32.) The room is for a won game's ending on the planet after a long move.
    for (const format of FORMATS) expect(lengthLimits(format), format).toEqual(format === 'saga' ? { min: 16_000, max: 42_000 } : format === 'story' ? { min: 12_000, max: 36_000 } : { min: 8_000, max: 24_000 });
    for (const s of scripts) {
      expect(s.durationMs, s.id).toBeGreaterThanOrEqual(lengthLimits(s.format).min);
      expect(s.durationMs, s.id).toBeLessThanOrEqual(lengthLimits(s.format).max);
      // the full card holds 1.5 s and then lifts onto the first frame; the loop's compact card is 1.5 s
      // (a won game's ending on the planet is longer: see the tests of it below)
      expect(s.endCard.to - s.endCard.from, s.id).toBe(s.endCard.mode === 'full' ? (s.endCard.win ? WIN_ENDING.card : 1_500) + LOOP_LIFT : 1_500);
      if (s.endCard.mode === 'full') expect(s.endCard.to, s.id).toBe(s.durationMs);
    }
  });

  it('loops: in every format the last frame is the first frame', () => {
    // owner, 2026-12-02: "I like how most of them loop, embrace that"
    for (const s of scripts) {
      expect(s.loop, s.id).toBe(true);
      expect(JSON.stringify(poseAt(s, s.durationMs)), s.id).toBe(JSON.stringify(poseAt(s, 0)));
      // the first position is put back while the end card fully covers the frame
      const back = s.shots.at(-1)!;
      if (s.endCard.mode === 'full') {
        expect(back.from, s.id).toBeGreaterThanOrEqual(s.endCard.from + 280);
        expect(back.from, s.id).toBeLessThanOrEqual(s.endCard.to - s.endCard.out);
        expect([back.scene, back.start, back.steps.length], s.id).toEqual([s.shots[0]!.scene, s.shots[0]!.start, 0]);
      }
    }
  });

  it('moves slowly enough to follow: a tile takes at least a quarter of a second, and tiles never land in a blur', () => {
    // owner, 2026-12-02: "make all the movement in clips a bit slower"
    expect(PACE).toBeLessThanOrEqual(0.8);
    for (const s of scripts) {
      for (const shot of s.shots) {
        for (const step of shot.steps.filter((st) => st.to > st.from || s.format === 'ab')) {
          for (const tile of step.tiles) expect(tile.ms, `${s.id} ${tile.key}`).toBeGreaterThanOrEqual(260);
          const starts = step.tiles.map((x) => x.at).sort((a, b) => a - b);
          for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!, s.id).toBeGreaterThanOrEqual(60);
        }
        for (const play of shot.hand.plays) expect(play.ms, s.id).toBeGreaterThanOrEqual(280);
      }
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
      // (the two-turn story is replayed action by action in its own test below)
      if (s.format !== 'ab' && s.format !== 'howto' && s.format !== 'story' && s.format !== 'saga') {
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

  it('counts a move\'s points in one number a side, and the counts end on the real score change', () => {
    // owner, 2026-12-02: "the font of the -2 or -3 with big cuts doesn't look like FUTASAKU". The
    // number is now the game's own cut number: one per side of a move, counting as the tiles change.
    for (const s of scripts.filter((x) => ['spot', 'flip', 'comeback', 'close', 'blitz'].includes(x.format))) {
      const m = library.moments.find((x) => x.id === s.scenes[0]!.momentId)!;
      const before = rebuildMoment(m);
      const after = apply(before, m.key);
      for (const side of [0, 1] as const) {
        const counts = s.counts.filter((c) => c.side === side);
        expect(counts.length, s.id).toBeLessThanOrEqual(1);
        const delta = score(after, side) - score(before, side);
        expect(counts[0]?.ticks.at(-1)!.n ?? 0, `${s.id} side ${side}`).toBe(delta);
      }
      for (const c of s.counts) {
        // it steps by a tile's own worth (1, or 2 on gold), in time order, and never passes through nothing
        let last = 0;
        let at = -1;
        for (const tick of c.ticks) {
          expect([1, 2], s.id).toContain(Math.abs(tick.n - last));
          expect(tick.at).toBeGreaterThanOrEqual(at);
          last = tick.n;
          at = tick.at;
        }
        const total = c.ticks.at(-1)!.n;
        // ivory for what helps the player, the game's muted red for what costs them
        expect(c.tone, s.id).toBe((c.side === 0) === total > 0 ? 'good' : 'bad');
        // a big count is set a size larger, with the rule: three points or more
        expect(c.major).toBe(Math.abs(total) >= 3);
        // it holds after its last tile, then leaves; it is gone before the clip is
        expect(c.leave).toBeGreaterThan(at);
        expect(c.leave + COUNT_LEAVE_MS, s.id).toBeLessThan(s.durationMs);
      }
      // two counts never share a place
      const places = s.counts.map((c) => `${c.key}${c.below ? 'v' : '^'}`);
      expect(new Set(places).size, s.id).toBe(places.length);
    }
  });

  it('keeps the light on the move: every move has a spotlight on exactly the hexes that change', () => {
    for (const s of scripts) {
      const steps = s.shots.flatMap((shot) => shot.steps).filter((st) => st.to > st.from || s.format === 'ab');
      for (const step of steps) {
        const spot = s.spots.find((x) => x.from <= step.at && x.to >= step.at);
        expect(spot, `${s.id} @${step.at}`).toBeTruthy();
        expect([...spot!.keys].sort(), s.id).toEqual([...new Set(step.tiles.map((a) => a.key))].sort());
      }
    }
  });

  it('says who is who without a word: a ring on each real home in the first two seconds', () => {
    for (const s of scripts) {
      const first = s.scenes[s.shots[0]!.scene]!.states[0]!;
      expect(s.intro, s.id).toBeTruthy();
      expect(first.board[s.intro!.mine], s.id).toMatchObject({ owner: 0, root: true });
      expect(first.board[s.intro!.theirs], s.id).toMatchObject({ owner: 1, root: true });
      expect(s.intro!.from).toBeGreaterThan(0);
      expect(s.intro!.to).toBeLessThanOrEqual(2000);
    }
  });

  it('ends on the real result in plain words: the player in green over the opponent in red', () => {
    // (A puzzle whose answer wins the game says "YOU WIN." instead, also when the win only counts at
    // the end of that last turn. The library of 2026-12-11 has such a puzzle among the first three;
    // the library before did not, so this check used to look only at whether the game had ended.)
    const scored = scripts.filter((x) => (x.format === 'comeback' && !x.scenes[0]!.states[1]!.result) || (x.format === 'spot' && !x.facts.wins));
    expect(scored.some((x) => x.format === 'spot') && scored.some((x) => x.format === 'comeback')).toBe(true);
    for (const s of scored) {
      const cue = s.texts.find((c) => /^YOU \d+\.$/.test(c.lines[0] ?? ''));
      expect(cue, s.id).toBeTruthy();
      expect(cue!.lines).toEqual([`YOU ${s.facts.scoreAfter[0]}.`, `THEM ${s.facts.scoreAfter[1]}.`]);
      expect(cue!.tones).toEqual(['green', 'red']);
      expect(cue!.from, s.id).toBeGreaterThan(s.shots[0]!.steps[0]!.settle - 400);
    }
    for (const s of scripts.filter((x) => x.format === 'spot' && x.facts.wins)) {
      const cue = s.texts.find((c) => c.lines.join(' ') === 'YOU WIN.');
      expect(cue, s.id).toBeTruthy();
      expect(cue!.tone, s.id).toBe('green');
      expect(s.texts.some((c) => /^YOU \d+\.$/.test(c.lines[0] ?? '')), s.id).toBe(false);
    }
  });

  it('has one display and nothing else carrying words', () => {
    for (const s of scripts) for (const cue of s.texts) expect(cue.slot, s.id).toBe('hook');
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
    expect(s.texts.some((c) => /NO\.\s?007|#007/.test(c.lines.join(' ')))).toBe(false);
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
    // three looks, three answers, and the return to the first frame
    expect(s.shots.length).toBe(7);
    expect(s.shots.slice(0, 3).every((shot) => shot.steps.length === 0)).toBe(true);
    expect(s.shots.slice(3, 6).every((shot) => shot.steps.length === 1)).toBe(true);
    expect(s.texts.filter((c) => c.slot === 'hook' && /^(EASY|MEDIUM|HARD)\.$/.test(c.lines[0]!)).map((c) => c.lines[0])).toEqual(['EASY.', 'MEDIUM.', 'HARD.']);
    // in the answers, each label carries its level: "HARD: 3 PLACED." over "9 WIPED OUT."
    expect(s.texts.filter((c) => /^(EASY|MEDIUM|HARD): /.test(c.lines[0]!)).map((c) => c.lines[0]!.split(':')[0])).toEqual(['EASY', 'MEDIUM', 'HARD']);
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

describe('Two Turns: the longer clip', () => {
  // owner, 2026-12-02: "an option for longer clips, with 2 moves in it. Enemy and then player
  // comeback. Or grow and then enemy cut and player lost screen."
  const stories = library.moments.filter((m) => m.story);
  const built = (['strikeBack', 'heartbreak'] as const).flatMap((kind) =>
    stories.filter((m) => m.story!.kind === kind).slice(0, 4).map((m, i) => ({ m, s: buildScript('story', [m], { number: i + 1, hookVariant: i }) })));

  it('has both stories in the library, and offers them in turn', () => {
    expect(stories.filter((m) => m.story!.kind === 'strikeBack').length).toBeGreaterThanOrEqual(8);
    expect(stories.filter((m) => m.story!.kind === 'heartbreak').length).toBeGreaterThanOrEqual(4);
    const first = momentsFor('story', library.moments, new Set(), 0)![0]!;
    const second = momentsFor('story', library.moments, new Set(), 1)![0]!;
    expect([first.story!.kind, second.story!.kind].sort()).toEqual(['heartbreak', 'strikeBack']);
    // a story is never offered to another format, nor another moment to this one
    for (const format of FORMATS.filter((f) => f !== 'story')) expect(fits(format, [first]), format).not.toBeNull();
    expect(storyTurns(first.story!.kind)).toBe(2);
    expect(fits('story', [library.moments.find((m) => !m.story)!])).not.toBeNull();
  });

  it('replays both turns move for move: every board on screen is a state of the real game', () => {
    for (const { m, s } of built) {
      const states = storyStates(m);
      expect(s.scenes.length).toBe(1);
      expect(s.scenes[0]!.states.length).toBe(states.length);
      const steps = s.shots.flatMap((shot) => shot.steps);
      // one step per action that changes the board, in order, each from a state to the very next
      const moving = m.story!.line.map((_, i) => i).filter((i) => {
        const c = boardChange(states[i]!, states[i + 1]!);
        return c.added.length + c.removed.length + c.changed.length > 0;
      });
      expect(steps.map((st) => st.from), s.id).toEqual(moving);
      for (const st of steps) expect(st.to).toBe(st.from + 1);
      expect(steps.length).toBeGreaterThanOrEqual(2);
      // each turn has its own shot, and the second shows the player's real hand at that point
      const reply = s.shots[1]!;
      expect(reply.hand.cards.map((c) => c.id).sort()).toEqual(states[reply.start]!.hands[0].map((c) => c.id).sort());
      // the opponent's cards are real cards of theirs, and never come out of the player's hand
      const foe = s.shots.flatMap((shot) => shot.hand.foe ?? []);
      const theirs = new Set(states.flatMap((st) => st.hands[1].map((c) => c.id)));
      for (const f of foe) expect(theirs.has(f.card.id), s.id).toBe(true);
      const mine = new Set(states.flatMap((st) => st.hands[0].map((c) => c.id)));
      for (const p of s.shots.flatMap((shot) => shot.hand.plays)) expect(mine.has(p.card), s.id).toBe(true);
    }
  });

  it('tells each turn in plain words, and only says "you lost" when the game says so', () => {
    for (const { m, s } of built) {
      const last = storyStates(m).at(-1)!;
      const words = s.texts.map((c) => c.lines.join(' '));
      const lost = words.includes('YOU LOST.');
      expect(lost, s.id).toBe(last.result?.winner === 1);
      if (m.story!.kind === 'heartbreak') {
        expect(lost).toBe(true);
        expect(words).toContain('THEIR TURN.');
        expect(s.sounds.some((c) => c.name === 'lose'), s.id).toBe(true);
      } else {
        expect(words).toContain('YOUR TURN.');
        // behind in the middle, ahead at the end: both scores are shown as they really were
        expect(words).toContain(`YOU ${m.story!.scoreMid[0]}. THEM ${m.story!.scoreMid[1]}.`);
        expect(m.story!.scoreMid[0]).toBeLessThan(m.story!.scoreMid[1]);
        expect(s.facts.scoreAfter[0]).toBeGreaterThan(s.facts.scoreAfter[1]);
      }
      // the opponent's turn is told from the player's side of the board
      expect(words.some((w) => /^(THEY PLACE|YOU LOSE|YOUR HOME)/.test(w)), `${s.id}: ${words.join(' / ')}`).toBe(true);
      for (let t = 0; t <= s.durationMs; t += 50) expect(wordsOnScreen(s, t), `${s.id} @${t}`).toBeLessThanOrEqual(6);
    }
  });

  it('is the long one, loops like the rest, and its counts follow both sides of both turns', () => {
    for (const { m, s } of built) {
      expect(s.durationMs).toBeGreaterThanOrEqual(12_000);
      expect(s.durationMs).toBeLessThanOrEqual(32_000);
      expect(JSON.stringify(poseAt(s, s.durationMs)), s.id).toBe(JSON.stringify(poseAt(s, 0)));
      const states = storyStates(m);
      for (const side of [0, 1] as const) {
        const total = s.counts.filter((c) => c.side === side).reduce((n, c) => n + c.ticks.at(-1)!.n, 0);
        expect(total, `${s.id} side ${side}`).toBe(score(states.at(-1)!, side) - score(states[0]!, side));
      }
    }
  });
});

describe('the display', () => {
  it('shows one message at a time, in every clip of every format', () => {
    // the voice line, the turn banners and the scores all share the one display: none may be written
    // over another, and a countdown digit never shares it with words
    for (const s of everyScript()) {
      for (let t = 0; t <= s.durationMs; t += 20) {
        const lit = s.texts.filter((c) => textAlpha(c, t) > 0.35).map((c) => c.lines.join(' '));
        const counting = s.countdown.filter((c) => t >= c.at && t < c.at + c.ms).length;
        expect(lit.length + counting, `${s.id} @${t}: ${lit.join(' + ')}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('counts one point as a point', () => {
    const labels = new Set(everyScript().flatMap((s) => s.texts.map((c) => c.lines.join(' '))));
    for (const label of labels) expect(/(^|[^0-9])1 POINTS\b/.test(label), label).toBe(false);
  });
});

describe('the display\'s voice: one line of the game\'s own character per clip', () => {
  // owner, 2026-12-02: "make the display borrow some of the personality of the dot (the character
  // inside the display) so it's not that dry always. 1 personality message per clip."
  const scripts = everyScript();

  it('speaks exactly once in every clip of every format, in a line from the game\'s own pools', () => {
    for (const s of scripts) {
      expect(s.voice, s.id).not.toBeNull();
      const { kind, text, at } = s.voice!;
      expect(VOICE[kind].lines.map((line) => line.toUpperCase()), `${s.id} ${kind}`).toContain(text);
      // it is on the display once, written across it, for its full time, in its pool's colour
      const cues = s.texts.filter((c) => c.lines.join(' ') === text && c.from === at);
      expect(cues.length, `${s.id}: ${text}`).toBe(1);
      expect(cues[0]!.to - cues[0]!.from).toBe(VOICE_MS);
      expect(cues[0]!.tone).toBe(VOICE[kind].tone);
      expect(cues[0]!.pop).toBe(true);
      // no other line of any pool is on the display in the same clip
      const all = new Set(Object.values(VOICE).flatMap((pool) => pool.lines.map((line) => line.toUpperCase())));
      const spoken = s.texts.filter((c) => !c.stay && all.has(c.lines.join(' ')));
      expect(new Set(spoken.map((c) => c.from)).size, `${s.id}: ${spoken.map((c) => c.lines.join(' ')).join(' / ')}`).toBe(1);
      // the display thinks for a beat first, and the game's soft key tick marks the word
      expect(s.texts.some((c) => c.lines.join('') === '…' && c.from === at - VOICE_LEAD), s.id).toBe(true);
      expect(s.sounds.some((c) => c.name === 'key' && c.at === at), s.id).toBe(true);
      // and it is over before the end card
      expect(at + VOICE_MS, s.id).toBeLessThanOrEqual(s.endCard.from);
    }
  });

  it('only says what happened: a win is a win, a loss a loss, a comeback a real turn of the tide', () => {
    for (const s of scripts) {
      const kind = s.voice!.kind;
      const [mine, theirs] = s.facts.scoreAfter;
      if (kind === 'win') expect(s.facts.wins, s.id).toBe(true);
      if (kind === 'lose') expect(s.texts.some((c) => c.lines.join(' ') === 'YOU LOST.'), s.id).toBe(true);
      if (kind === 'comeback') {
        expect(['comeback', 'story', 'saga'], s.id).toContain(s.format);
        expect(mine, s.id).toBeGreaterThanOrEqual(theirs);
      }
      // the opponent's gloating lines only follow the opponent's own move
      if (['cut-mine', 'mega-hit', 'lead-them', 'lose'].includes(kind)) expect(['story', 'saga'], s.id).toContain(s.format);
    }
  });

  it('picks the kind from what the engine says the move did', () => {
    const base = { mine: true, blast: false, bloom: false, tilesGone: 0, wins: false, loses: false, comeback: false };
    expect(voiceKindFor({ ...base, wins: true, blast: true })).toBe('win');
    expect(voiceKindFor({ ...base, comeback: true, blast: true })).toBe('comeback');
    expect(voiceKindFor({ ...base, blast: true, tilesGone: 5 })).toBe('mega');
    expect(voiceKindFor({ ...base, tilesGone: 2, bloom: true })).toBe('cut-theirs');
    expect(voiceKindFor({ ...base, bloom: true })).toBe('bloom');
    expect(voiceKindFor(base)).toBe('lead-you');
    expect(voiceKindFor({ ...base, mine: false, loses: true, blast: true })).toBe('lose');
    expect(voiceKindFor({ ...base, mine: false, blast: true })).toBe('mega-hit');
    expect(voiceKindFor({ ...base, mine: false, tilesGone: 3 })).toBe('cut-mine');
    expect(voiceKindFor({ ...base, mine: false })).toBe('lead-them');
  });

  it('gives the same clip the same line every time, and different clips different lines', () => {
    expect(voiceLine('mega', 'p014|m1')).toEqual(voiceLine('mega', 'p014|m1'));
    const seen = new Set(Array.from({ length: 40 }, (_, i) => voiceLine('cut-theirs', `p${i}|m${i}`).text));
    expect(seen.size).toBeGreaterThanOrEqual(5);
    // capitals, as the game's display shows them
    for (const kind of Object.keys(VOICE) as (keyof typeof VOICE)[]) for (let i = 0; i < 12; i++) expect(voiceLine(kind, `k${i}`).text).toBe(voiceLine(kind, `k${i}`).text.toUpperCase());
  });
});

describe('Three Turns', () => {
  // owner, 2026-12-02: "make option for 3 moves clip"
  const long = library.moments.filter((m) => m.story && storyTurns(m.story.kind) === 3);
  const built = (['rally', 'lastWord'] as const).flatMap((kind) =>
    long.filter((m) => m.story!.kind === kind).slice(0, 4).map((m, i) => ({ m, s: buildScript('saga', [m], { number: i + 1, hookVariant: i }) })));

  it('has three-turn stories in the library, kept apart from the two-turn ones', () => {
    expect(long.filter((m) => m.story!.kind === 'rally').length).toBeGreaterThanOrEqual(8);
    const first = momentsFor('saga', library.moments, new Set(), 0)![0]!;
    expect(storyTurns(first.story!.kind)).toBe(3);
    expect(fits('story', [first])).not.toBeNull();
    expect(fits('saga', [library.moments.find((m) => m.story && storyTurns(m.story.kind) === 2)!])).not.toBeNull();
  });

  it('replays all three turns move for move, each in its own shot, with the real hand each time', () => {
    for (const { m, s } of built) {
      const states = storyStates(m);
      const moving = m.story!.line.map((_, i) => i).filter((i) => {
        const c = boardChange(states[i]!, states[i + 1]!);
        return c.added.length + c.removed.length + c.changed.length > 0;
      });
      const steps = s.shots.flatMap((shot) => shot.steps);
      expect(steps.map((st) => st.from), s.id).toEqual(moving);
      // three turns, three shots (and the fourth puts the first position back for the loop)
      const playing = s.shots.filter((shot) => shot.steps.length > 0);
      expect(playing.length, s.id).toBe(3);
      for (const shot of playing) expect(shot.hand.cards.map((c) => c.id).sort(), s.id).toEqual(states[shot.start]!.hands[0].map((c) => c.id).sort());
      // the mover alternates, and the shots follow it
      const movers = playing.map((shot) => states[shot.steps[0]!.from]!.actor);
      expect(movers, s.id).toEqual(m.story!.kind === 'rally' ? [0, 1, 0] : [1, 0, 1]);
    }
  });

  it('gives the real score after each of the first two turns, says whose turn is next, and rings that home', () => {
    for (const { m, s } of built) {
      const words = s.texts.map((c) => c.lines.join(' '));
      expect(words, s.id).toContain(`YOU ${m.story!.scoreMid[0]}. THEM ${m.story!.scoreMid[1]}.`);
      expect(words, s.id).toContain(`YOU ${m.story!.scoreMid2![0]}. THEM ${m.story!.scoreMid2![1]}.`);
      expect(words.filter((w) => w === 'YOUR TURN.' || w === 'THEIR TURN.').length, s.id).toBe(2);
      // one ring per change of turn, on the home of the side about to move
      const states = storyStates(m);
      expect(s.pulses.map((p) => p.side), s.id).toEqual(m.story!.kind === 'rally' ? [1, 0] : [0, 1]);
      for (const p of s.pulses) expect(states[0]!.board[p.key]?.root && states[0]!.board[p.key]?.owner === p.side, s.id).toBe(true);
      expect(words.includes('YOU LOST.'), s.id).toBe(states.at(-1)!.result?.winner === 1);
      if (m.story!.kind === 'rally') expect(s.facts.scoreAfter[0]).toBeGreaterThan(s.facts.scoreAfter[1]);
    }
  });

  it('is the longest clip, loops, and never has more than six words up', () => {
    for (const { s } of built) {
      expect(s.durationMs).toBeGreaterThanOrEqual(16_000);
      expect(s.durationMs).toBeLessThanOrEqual(42_000);
      expect(JSON.stringify(poseAt(s, s.durationMs)), s.id).toBe(JSON.stringify(poseAt(s, 0)));
      for (let t = 0; t <= s.durationMs; t += 50) expect(wordsOnScreen(s, t), `${s.id} @${t}`).toBeLessThanOrEqual(6);
    }
  });
});

describe('the opponent\'s move sounds the way the game plays it', () => {
  it('marks the sounds of the opponent\'s moves as theirs (duller, softer), and nobody else\'s', () => {
    const story = library.moments.filter((m) => m.story).slice(0, 12).map((m) => buildScript(storyTurns(m.story!.kind) === 3 ? 'saga' : 'story', [m], { number: 1 }));
    for (const s of story) {
      const states = s.scenes[0]!.states;
      const windows = s.shots.flatMap((shot) => shot.steps.map((st) => ({ from: st.at - 1400, to: st.settle, theirs: states[st.from]!.actor === 1 })));
      const theirs = s.sounds.filter((c) => c.theirs);
      expect(theirs.length, s.id).toBeGreaterThan(0);
      // every such sound belongs to a move the opponent made
      for (const cue of theirs) expect(windows.some((w) => w.theirs && cue.at >= w.from && cue.at <= w.to), `${s.id} ${cue.name}@${cue.at}`).toBe(true);
      // the player's own loss and the result keep their own sound
      for (const cue of theirs) expect(['cutMe', 'lose', 'win']).not.toContain(cue.name);
    }
    for (const s of everyScript().filter((x) => x.format !== 'story' && x.format !== 'saga')) expect(s.sounds.some((c) => c.theirs), s.id).toBe(false);
  });

  it('rings a home only when the turn changes hands, so one-move clips have none', () => {
    for (const s of everyScript().filter((x) => x.format !== 'story' && x.format !== 'saga')) expect(s.pulses.length, s.id).toBe(0);
    for (const m of library.moments.filter((x) => x.story).slice(0, 8)) {
      const s = buildScript(storyTurns(m.story!.kind) === 3 ? 'saga' : 'story', [m], { number: 1 });
      expect(s.pulses.length, s.id).toBe(storyTurns(m.story!.kind) - 1);
    }
  });
});

describe('a lost game ends on the planet too, and there the tile is taken', () => {
  // owner, 2026-12-03: "when clip is lost, still make the transition into the planet background in
  // end screen smooth - and make it loose a tile rather than grow you get me. reusing what we have,
  // but make it loosing the tile on the planet". (Before: a lost clip ended on the plain card.)
  const stories = library.moments.filter((m) => m.story).map((m) => ({ m, s: buildScript(storyTurns(m.story!.kind) === 3 ? 'saga' : 'story', [m], { number: 1 }) }));
  const lost = stories.filter((x) => x.s.endCard.win?.lost).map((x) => x.s);

  it('only when the engine says the game is lost', () => {
    expect(lost.length).toBeGreaterThanOrEqual(3);
    for (const { m, s } of stories) {
      // the engine's own word: the game the clip replays ends, and the other side is the winner
      const end = storyStates(m).at(-1)!;
      expect(s.facts.loses, s.id).toBe(end.result?.winner === 1);
      expect(s.facts.loses && s.facts.wins, s.id).toBe(false);
      expect(!!s.endCard.win?.lost, s.id).toBe(s.facts.loses);
      if (s.facts.loses) expect(s.texts.some((c) => c.lines.join(' ') === 'YOU LOST.'), s.id).toBe(true);
    }
    // no other format ends on a lost game
    for (const s of everyScript().filter((x) => x.format !== 'story' && x.format !== 'saga')) expect(s.facts.loses, s.id).toBe(false);
  });

  it('is told the way a won game is: the same gather, flight, beat, pull back, words and lift', () => {
    for (const s of lost) {
      const w = s.endCard.win!;
      expect({ gather: w.gather, land: w.land, pull: w.pullTo - w.pullFrom, words: w.words }, s.id).toEqual({ gather: WIN_ENDING.gather, land: WIN_ENDING.gather + WIN_ENDING.fly, pull: WIN_ENDING.pull, words: WIN_ENDING.words });
      expect(s.endCard.to, s.id).toBe(s.durationMs);
      const limits = lengthLimits(s.format);
      expect(s.durationMs, s.id).toBeLessThanOrEqual(limits.max);
      // "YOU LOST." has been read before the board starts to gather, and nothing is said after it
      const said = s.texts.find((c) => c.lines.join(' ') === 'YOU LOST.')!;
      expect(s.endCard.from - said.from, s.id).toBeGreaterThanOrEqual(900);
      const during = s.texts.filter((c) => c.to > s.endCard.from + 300 && c.from < s.endCard.to - LOOP_LIFT);
      expect(during.map((c) => c.lines.join(' ')), s.id).toEqual([]);
    }
  });

  it('still loops: the first position goes back once the planet covers the frame', () => {
    for (const s of lost) {
      const back = s.shots.at(-1)!;
      expect(back.from, s.id).toBe(s.endCard.from + s.endCard.win!.land);
      expect(JSON.stringify(poseAt(s, s.durationMs)), s.id).toBe(JSON.stringify(poseAt(s, 0)));
    }
  });

  it('sounds like a loss: a low swell, the landing, the game\'s own cut on the player\'s tile; nothing bright', () => {
    for (const s of lost) {
      const e = s.endCard;
      const after = s.sounds.filter((c) => c.at >= e.from);
      expect(after.some((c) => c.name === 'rise' && c.at === e.from && (c.semis ?? 0) <= -5), s.id).toBe(true);
      expect(after.some((c) => c.name === 'landTop' && c.at === e.from + e.win!.land), s.id).toBe(true);
      expect(after.some((c) => c.name === 'cutMe' && c.at > e.from + e.win!.land && c.at < e.from + e.win!.pullFrom), s.id).toBe(true);
      expect(after.filter((c) => ['lock', 'win', 'gold', 'finalTurns'].includes(c.name)).map((c) => c.name), s.id).toEqual([]);
    }
  });

  it('can be turned off, like the won one: then the clip ends on the plain card', () => {
    const { m } = stories.find((x) => x.s.endCard.win?.lost)!;
    const plain = buildScript(storyTurns(m.story!.kind) === 3 ? 'saga' : 'story', [m], { number: 1, planetEnding: false });
    expect(plain.endCard.win).toBeUndefined();
    expect(plain.facts.loses).toBe(true);
  });
});

describe('a won game ends on the planet', () => {
  // owner, 2026-12-02: "when it's 'you won' the board slowly transforms into a tile and flies to the
  // planet being placed there. And then the planet becomes the background ... No extra words,
  // explaining everything in this animation."
  const scripts = everyScript();
  // (a lost game ends on the planet too, since 2026-12-03: see the next block)
  const won = scripts.filter((s) => s.endCard.win && !s.endCard.win.lost);

  it('only when the engine says the game is won, and only in the formats that end on the result', () => {
    expect(won.length).toBeGreaterThanOrEqual(6);
    for (const s of scripts) {
      const should = s.facts.wins && WIN_ENDING_FORMATS.includes(s.format) && s.endCard.mode === 'full';
      expect(!!s.endCard.win && !s.endCard.win.lost, s.id).toBe(should);
    }
    // the engine's own word: every such clip is built on a moment whose game the player wins
    for (const s of won) {
      const m = library.moments.find((x) => x.id === s.scenes[0]!.momentId)!;
      expect(m.metrics.wins || m.metrics.finalTurnWin, s.id).toBe(true);
    }
    expect([...WIN_ENDING_FORMATS].sort()).toEqual(['blitz', 'close', 'comeback', 'saga', 'spot', 'story']);
  });

  it('is told in this order: gather, fly and land, a beat, pull back, the words, the lift', () => {
    for (const s of won) {
      const w = s.endCard.win!;
      expect(w.gather).toBe(WIN_ENDING.gather);
      expect(w.land).toBe(WIN_ENDING.gather + WIN_ENDING.fly);
      expect(w.pullFrom).toBeGreaterThan(w.land);
      expect(w.pullTo - w.pullFrom).toBe(WIN_ENDING.pull);
      // the words arrive while the view is still pulling back, and then have at least a second and a half
      expect(w.words).toBeGreaterThan(w.pullFrom);
      expect(w.words).toBeLessThan(w.pullTo);
      expect(WIN_ENDING.card - w.words).toBeGreaterThanOrEqual(1_500);
      expect(s.endCard.to, s.id).toBe(s.durationMs);
      // "slowly transforms": the board takes a full second to become a tile
      expect(w.gather).toBeGreaterThanOrEqual(1_000);
    }
  });

  it('says nothing: no word is on the display from the moment the board starts to gather', () => {
    for (const s of won) {
      const e = s.endCard;
      const during = s.texts.filter((c) => c.to > e.from + 300 && c.from < e.to - LOOP_LIFT);
      expect(during.map((c) => c.lines.join(' ')), s.id).toEqual([]);
    }
  });

  it('puts the first position back only once the planet covers the frame, so the loop still closes', () => {
    for (const s of won) {
      const e = s.endCard;
      const back = s.shots.at(-1)!;
      expect(back.from, s.id).toBe(e.from + e.win!.land);
      expect(back.steps.length).toBe(0);
      // the board that gathers is the board the game ended on, not the opening one
      const before = s.shots.at(-2)!;
      expect(before.to).toBe(back.from);
      expect(JSON.stringify(poseAt(s, s.durationMs)), s.id).toBe(JSON.stringify(poseAt(s, 0)));
    }
  });

  it('sounds like the game: the swell as it gathers, the game\'s tile landing when it lands', () => {
    for (const s of won) {
      const e = s.endCard;
      expect(s.sounds.some((c) => c.name === 'rise' && c.at === e.from), s.id).toBe(true);
      expect(s.sounds.some((c) => c.name === 'landTop' && c.at === e.from + e.win!.land), s.id).toBe(true);
      // and not the plain card's own cue
      expect(s.sounds.some((c) => c.name === 'finalTurns' && c.at >= e.from), s.id).toBe(false);
    }
  });

  it('never makes a clip too long, whichever won game it is', () => {
    // every won game in the library, in every format that can end on the planet
    let made = 0;
    for (const format of WIN_ENDING_FORMATS) {
      const used = new Set<string>();
      for (let n = 0; n < 400; n++) {
        const m = momentsFor(format, library.moments, used, 0, { won: true });
        if (!m) break;
        for (const x of m) used.add(x.id);
        const s = buildScript(format, m, { number: 1 });
        const limits = lengthLimits(format);
        expect(s.durationMs, s.id).toBeLessThanOrEqual(limits.max);
        expect(s.durationMs, s.id).toBeGreaterThanOrEqual(limits.min);
        if (!s.endCard.win) continue;
        made++;
        // and it never starts over the game: the last move has been played and the display has said its line
        const plain = buildScript(format, m, { number: 1, planetEnding: false });
        expect(plain.endCard.from - s.endCard.from, s.id).toBeGreaterThanOrEqual(0);
        expect(plain.endCard.from - s.endCard.from, s.id).toBeLessThanOrEqual(WIN_ENDING.spare);
        const said = s.voice ? s.voice.at + VOICE_MS : 0;
        expect(s.endCard.from, s.id).toBeGreaterThanOrEqual(said);
      }
    }
    expect(made).toBeGreaterThanOrEqual(60);
  });

  it('stays inside the format\'s length, and can be taken off a clip', () => {
    for (const s of won) {
      expect(s.durationMs, s.id).toBeLessThanOrEqual(lengthLimits(s.format).max);
      const m = s.scenes.map((scene) => library.moments.find((x) => x.id === scene.momentId)!);
      const plain = buildScript(s.format, m, { number: s.number, hookVariant: s.hookVariant, planetEnding: false });
      expect(plain.endCard.win, s.id).toBeUndefined();
      expect(plain.endCard.to - plain.endCard.from).toBe(1_500 + LOOP_LIFT);
      expect(plain.sounds.some((c) => c.name === 'finalTurns')).toBe(true);
    }
  });
});
