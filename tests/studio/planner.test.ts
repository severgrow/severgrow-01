// CONTENT STUDIO — the planner and the post kit.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { buildScript, FORMATS } from '../../src/studio/script.js';
import {
  acceptPlan, emptyState, formatWeights, logPost, momentsFor, movesOf, parseState, planWeek, recommend, statsBy, usedMomentIds, weekRotation, wonGame,
} from '../../src/studio/planner.js';
import type { PlannedClip, StudioState } from '../../src/studio/planner.js';
import { TIKTOK_UPLOAD_URL, captionsEntry, postKit, sharePlan, sourceTagFor, trackedLink } from '../../src/studio/postkit.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const even = Object.fromEntries(FORMATS.map((f) => [f, 1])) as ReturnType<typeof formatWeights>;

describe('generate a week', () => {
  it('rotates sensibly: puzzles on three days, one loop, one comeback, one explainer, one story', () => {
    // OWNER CHANGED THE RULE (2026-12-02, "a bit more losing clips too"): the week had four Spot the
    // Move clips and no story; the seventh day is now a Two Turns clip, and a lost game comes first.
    const week = weekRotation(7, even).map((d) => d.format);
    expect(week.length).toBe(7);
    expect(week.filter((f) => f === 'spot').length).toBe(3);
    expect(week.filter((f) => f === 'story').length).toBe(1);
    expect(week.filter((f) => f === 'flip').length).toBe(1);
    expect(week.filter((f) => f === 'comeback').length).toBe(1);
    expect(week.filter((f) => f === 'howto').length).toBe(1);
    const two = weekRotation(14, even).map((d) => d.format);
    expect(two.length).toBe(14);
    // two weeks show every format, the longer Two Turns clip among them
    expect(new Set(two).size).toBe(FORMATS.length);
    expect(two.filter((f) => f === 'story').length).toBe(2);
    // every week of seven or more has a story (owner, 2026-12-02: "an option for longer clips")
    for (const n of [7, 8, 10, 14]) expect(weekRotation(n, even).some((d) => d.format === 'story'), `${n} clips`).toBe(true);
    // and from nine clips up, a Three Turns clip as well (owner: "make option for 3 moves clip")
    for (const n of [9, 10, 14]) expect(weekRotation(n, even).some((d) => d.format === 'saga'), `${n} clips`).toBe(true);
    expect(weekRotation(8, even).some((d) => d.format === 'saga')).toBe(false);
    expect(weekRotation(6, even).some((d) => d.format === 'story')).toBe(false);
    expect(two.filter((f) => f === 'howto').length).toBe(1);
  });

  it('mixes puzzle difficulty', () => {
    const d = weekRotation(7, even).filter((x) => x.format === 'spot').map((x) => x.difficulty);
    expect(new Set(d)).toEqual(new Set(['easy', 'medium', 'hard']));
  });

  it('never repeats a moment or a board in the week, and never reuses a moment later', () => {
    let state = emptyState();
    const seen = new Set<string>();
    for (let week = 0; week < 3; week++) {
      const plan = planWeek(library.moments, state, 14, '2026-12-02');
      expect(plan.clips.length + plan.skipped.length).toBe(14);
      expect(plan.clips.length).toBeGreaterThanOrEqual(12);
      const boards: string[] = [];
      for (const clip of plan.clips) {
        for (const id of clip.momentIds) {
          expect(seen.has(id), `${clip.id} reuses ${id}`).toBe(false);
          seen.add(id);
          boards.push(String(library.moments.find((m) => m.id === id)!.level));
        }
        // every planned clip really builds
        expect(() => buildScript(clip.format, plan.moments.get(clip.id)!, { number: clip.number, hookVariant: clip.hookVariant })).not.toThrow();
      }
      if (week === 0) expect(new Set(boards).size).toBe(boards.length);
      state = acceptPlan(state, plan.clips);
    }
    expect(usedMomentIds(state).size).toBe(seen.size);
    expect(new Set(state.clips.map((c) => c.id)).size).toBe(state.clips.length);
  });

  it('numbers a series without gaps or repeats', () => {
    let state = emptyState();
    const ids: string[] = [];
    for (let week = 0; week < 2; week++) {
      const plan = planWeek(library.moments, state, 7, '2026-12-02');
      ids.push(...plan.clips.filter((c) => c.format === 'spot').map((c) => c.id));
      state = acceptPlan(state, plan.clips);
    }
    // (three Spot the Move clips a week since the seventh day became a story)
    expect(ids).toEqual(['p001', 'p002', 'p003', 'p004', 'p005', 'p006']);
  });

  it('re-rolls to a different moment', () => {
    const a = momentsFor('spot', library.moments, new Set(), 0)!;
    const b = momentsFor('spot', library.moments, new Set(), 1)!;
    expect(a[0]!.id).not.toBe(b[0]!.id);
  });
});

const clip = (id: string, format: PlannedClip['format'], difficulty: PlannedClip['difficulty'], hookText = 'ONE MOVE IS BEST.'): PlannedClip =>
  ({ id, format, number: Number(id.slice(1)), momentIds: ['m1'], hookVariant: 0, hookText, difficulty, day: 1, made: '2026-12-01' });

const logged = (): StudioState => {
  let s = emptyState();
  s = acceptPlan(s, [clip('p001', 'spot', 'easy'), clip('p002', 'spot', 'easy'), clip('p003', 'spot', 'hard'), clip('p004', 'spot', 'hard'), clip('f001', 'flip', null, 'WAIT FOR IT.'), clip('f002', 'flip', null, 'WAIT FOR IT.')]);
  const post = (clipId: string, views: number, comments: number, visits: number) => {
    s = logPost(s, { clipId, platform: 'tiktok', date: '2026-12-02', views, likes: Math.round(views / 20), comments, shares: 1, visits });
  };
  post('p001', 1000, 4, 2);
  post('p002', 1000, 6, 2);
  post('p003', 1000, 16, 3);
  post('p004', 1000, 14, 3);
  post('f001', 2000, 3, 1);
  post('f002', 2000, 3, 1);
  return s;
};

describe("what's working", () => {
  it('says what to log when there is too little to compare', () => {
    expect(recommend(emptyState())).toMatch(/at least 3 posts/);
  });

  it('finds the clearest real difference and says it in plain English', () => {
    // across formats, puzzles draw far more comments than the loops in this log
    expect(recommend(logged())).toBe('Spot the Move clips get 7× the comments. Make more of those.');
    // with only puzzles posted, the difference is the difficulty
    const s = logged();
    const puzzlesOnly: StudioState = { ...s, posts: s.posts.filter((p) => p.clipId.startsWith('p')) };
    expect(recommend(puzzlesOnly)).toBe('Hard positions get 3× the comments. Make more of those.');
  });

  it('adds up the log per format, hook and difficulty', () => {
    const s = logged();
    const formats = statsBy(s, 'format');
    expect(formats.find((g) => g.key === 'spot')).toMatchObject({ posts: 4, views: 4000, comments: 40, commentRate: 10 });
    expect(formats.find((g) => g.key === 'flip')).toMatchObject({ posts: 2, views: 4000, commentRate: 1.5 });
    expect(statsBy(s, 'difficulty').map((g) => g.key).sort()).toEqual(['easy', 'hard']);
    expect(statsBy(s, 'hook').length).toBe(2);
  });

  it('weights the next week toward what works, within sane limits', () => {
    const w = formatWeights(logged());
    expect(w.spot).toBeGreaterThan(1);
    expect(w.flip).toBeLessThan(1);
    expect(w.flip).toBeGreaterThanOrEqual(0.5);
    expect(w.howto).toBe(1);
    const boosted = weekRotation(14, { ...even, ab: 2.5 }).filter((d) => d.format === 'ab').length;
    expect(boosted).toBeGreaterThan(weekRotation(14, even).filter((d) => d.format === 'ab').length);
  });

  it('one log line per clip and platform; a new one replaces the old', () => {
    let s = logged();
    s = logPost(s, { clipId: 'p001', platform: 'tiktok', date: '2026-12-03', views: 5000, likes: 0, comments: 0, shares: 0, visits: 0 });
    expect(s.posts.filter((p) => p.clipId === 'p001').length).toBe(1);
    expect(s.posts.find((p) => p.clipId === 'p001')!.views).toBe(5000);
  });

  it('reads an exported file back, and drops anything malformed', () => {
    const s = logged();
    expect(parseState(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseState(null)).toEqual(emptyState());
    expect(parseState({ clips: [{ id: '<script>', format: 'spot' }], posts: [{ clipId: 'p001', platform: 'myspace' }] }).clips.length).toBe(0);
    expect(parseState({ posts: [{ clipId: 'p001', platform: 'yt', views: -4, likes: 'many' }] }).posts[0]).toMatchObject({ views: 0, likes: 0 });
  });
});

describe('the post kit', () => {
  const scripts = FORMATS.map((f) => buildScript(f, momentsFor(f, library.moments, new Set())!, { number: 14 }));

  it('writes a short caption that asks a question', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      expect(kit.caption, s.id).toMatch(/\?/);
      expect(kit.caption.length, s.id).toBeLessThanOrEqual(120);
    }
  });

  it('uses three to five relevant hashtags, never a wall', () => {
    for (const s of scripts) {
      const tags = postKit(s).hashtags;
      expect(tags.length).toBeGreaterThanOrEqual(3);
      expect(tags.length).toBeLessThanOrEqual(5);
      expect(new Set(tags).size).toBe(tags.length);
      for (const tag of tags) expect(tag).toMatch(/^#[a-z]+$/);
      expect(tags.some((t) => ['#strategygame', '#boardgame', '#cardgame'].includes(t))).toBe(true);
      expect(tags).not.toContain('#puzzle');
    }
  });

  it('never makes a ranking, review or download claim', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      const all = [kit.caption, kit.title, kit.pinnedComment, kit.answerReply ?? '', ...s.texts.flatMap((c) => c.lines)].join(' ');
      expect(all, s.id).not.toMatch(/#1\b|number one|best game|award|rated|stars|reviews?|millions?|viral|download now|app store/i);
      // the game has no puzzle mode: no caption, title or reply may promise one
      expect(all, s.id).not.toMatch(/puzzle/i);
      // and a stranger does not know the game's own words for its moves
      expect(all, s.id).not.toMatch(/\b(bloom|blast|sprout|strangle|sever|overgrow|meld)\b/i);
    }
  });

  it('pins the free-to-play line and gives puzzles an answer to reply with', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      expect(kit.pinnedComment).toBe('Play it free: futasaku.com, no download');
      expect(kit.title.length).toBeLessThanOrEqual(100);
      expect(kit.title).toMatch(/FUTASAKU/);
      const puzzle = ['spot', 'emh', 'ab', 'blitz'].includes(s.format);
      expect(kit.answerReply !== null, s.id).toBe(puzzle);
      if (kit.answerReply) expect(kit.answerReply).toMatch(/^Answers?: /);
    }
  });

  it('builds a tracked link per platform that the game can store as one tag', () => {
    expect(trackedLink('tiktok', 'p014')).toBe('https://futasaku.com/?from=tiktok&c=p014');
    expect(postKit(scripts[0]!).links).toEqual({ tiktok: 'https://futasaku.com/?from=tiktok&c=p014', yt: 'https://futasaku.com/?from=yt&c=p014', ig: 'https://futasaku.com/?from=ig&c=p014' });
    expect(sourceTagFor('yt', 'p014')).toBe('yt-p014');
    expect(sourceTagFor('tiktok', 'p014')).toMatch(/^[a-z0-9-]{1,32}$/);
  });

  it('writes a captions file entry with everything needed to post', () => {
    const text = captionsEntry(scripts[0]!);
    for (const word of ['p014.mp4', 'Caption:', 'Hashtags:', 'Shorts title:', 'Pinned comment:', 'Answer reply:', 'Link (TikTok):']) expect(text).toContain(word);
  });
});

describe('getting a clip to TikTok', () => {
  it('uses the phone\'s share sheet where there is one, and TikTok\'s upload page where there is not', () => {
    // owner, 2026-12-02: "a button for share on TikTok so I can post straight away without downloading"
    expect(sharePlan(true, 'aac')).toEqual({ way: 'sheet', warning: null });
    expect(sharePlan(false, 'aac')).toEqual({ way: 'upload', warning: null });
    expect(TIKTOK_UPLOAD_URL).toMatch(/^https:\/\/www\.tiktok\.com\//);
  });

  it('says so when the browser could not put the sound inside the video', () => {
    expect(sharePlan(true, 'wav').warning).toMatch(/silent/);
    expect(sharePlan(true, 'none').warning).toBeNull();
  });
});

describe('losing clips', () => {
  // owner, 2026-12-02: "a bit more losing clips too"
  it('offers the lost game first, then alternates with the won one', () => {
    for (const format of ['story', 'saga'] as const) {
      const picks = [0, 1, 2, 3].map((skip) => momentsFor(format, library.moments, new Set(), skip)![0]!);
      const lost = picks.map((m) => m.story!.kind === 'heartbreak' || m.story!.kind === 'lastWord');
      expect(lost, format).toEqual([true, false, true, false]);
    }
  });

  it('puts a lost game in every week of seven, week after week, and mixes lost and won in a fortnight', () => {
    const tales = (count: number, state = emptyState()): { lost: number; won: number; plan: ReturnType<typeof planWeek> } => {
      const plan = planWeek(library.moments, state, count, '2026-12-02');
      const kinds = plan.clips.filter((c) => c.format === 'story' || c.format === 'saga').flatMap((c) => plan.moments.get(c.id)!.map((m) => m.story!.kind));
      const lost = kinds.filter((k) => k === 'heartbreak' || k === 'lastWord').length;
      return { lost, won: kinds.length - lost, plan };
    };
    // one week: its one story is a lost game; and the week after it, again
    let state = emptyState();
    for (let week = 0; week < 3; week++) {
      const made = tales(7, state);
      expect([made.lost, made.won], `week ${week + 1}`).toEqual([1, 0]);
      state = acceptPlan(state, made.plan.clips);
    }
    // a fortnight tells three stories: lost, won, lost
    const fortnight = tales(14);
    expect([fortnight.lost, fortnight.won]).toEqual([2, 1]);
  });
});

describe('won games first', () => {
  // owner, 2026-12-02: "make it easy to regenerate on some of the clips with won"
  it('offers a won game where the format has one, and otherwise the usual pick', () => {
    for (const format of ['spot', 'blitz', 'comeback', 'story', 'saga'] as const) {
      const pick = momentsFor(format, library.moments, new Set(), 0, { won: true })![0]!;
      expect(wonGame(pick), format).toBe(true);
    }
    // re-rolling keeps to won games while there are more
    const a = momentsFor('spot', library.moments, new Set(), 0, { won: true })![0]!;
    const b = momentsFor('spot', library.moments, new Set(), 1, { won: true })![0]!;
    expect(a.id).not.toBe(b.id);
    expect(wonGame(b)).toBe(true);
  });

  it('gives a week more won clips than the usual week has', () => {
    const count = (won: boolean): number => {
      const plan = planWeek(library.moments, emptyState(), 7, '2026-12-02', { won });
      return plan.clips.filter((c) => plan.moments.get(c.id)!.every(wonGame)).length;
    };
    expect(count(true)).toBeGreaterThan(count(false));
    expect(count(true)).toBeGreaterThanOrEqual(4);
  });
});

describe('a week of one-move, two-move or three-move clips', () => {
  // owner, 2026-12-03: "add an option in studio to generate 1, 2 or 3 moves clips"
  const week = (moves: 1 | 2 | 3 | undefined, count = 7): string[] => planWeek(library.moments, emptyState(), count, '2026-12-03', moves ? { moves } : {}).clips.map((c) => c.format);

  it('counts the moves of each format: Two Turns is two, Three Turns is three, every other is one', () => {
    for (const format of FORMATS) expect(movesOf(format), format).toBe(format === 'saga' ? 3 : format === 'story' ? 2 : 1);
  });

  it('makes every clip of the week a clip of that many moves', () => {
    expect(week(2)).toEqual(Array.from({ length: 7 }, () => 'story'));
    expect(week(3)).toEqual(Array.from({ length: 7 }, () => 'saga'));
    const one = week(1, 10);
    expect(one).toHaveLength(10);
    expect(one.every((f) => movesOf(f as (typeof FORMATS)[number]) === 1)).toBe(true);
    // a one-move week is still a mixed week: the usual formats, never one of them twice running
    expect(new Set(one).size).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < one.length; i++) expect(one[i], `day ${i + 1}`).not.toBe(one[i - 1]);
  });

  it('leaves the usual week alone when no number of moves is asked for', () => {
    expect(week(undefined)).toEqual(weekRotation(7, even).map((d) => d.format));
    expect(week(undefined)).toContain('story');
  });

  it('never shows a board twice in such a week, and still puts won games first when asked', () => {
    for (const moves of [2, 3] as const) {
      const plan = planWeek(library.moments, emptyState(), 7, '2026-12-03', { moves, won: true });
      const ids = plan.clips.flatMap((c) => c.momentIds);
      expect(new Set(ids).size).toBe(ids.length);
      expect(plan.clips.some((c) => plan.moments.get(c.id)!.every(wonGame))).toBe(true);
    }
  });
});
