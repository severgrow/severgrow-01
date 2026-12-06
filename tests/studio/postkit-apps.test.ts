// CONTENT STUDIO — each app gets its own words (owner, 2026-12-06: "do all 1-4").
//
// A caption written for TikTok is wrong on Instagram: an address in an Instagram caption cannot be
// tapped, and Instagram reads the caption to decide who is shown the clip. So the post kit writes the
// words per app, and the share buttons copy the words of the app that was tapped.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { buildScript, FORMATS } from '../../src/studio/script.js';
import { momentsFor, PLATFORMS } from '../../src/studio/planner.js';
import { bioLink, captionsEntry, postKit, wordsToCopy } from '../../src/studio/postkit.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const scripts = FORMATS.map((f) => buildScript(f, momentsFor(f, library.moments, new Set())!, { number: 14 }));

describe('each app gets its own words', () => {
  it('TikTok: the question and the hashtags, with the address in a pinned first comment', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      const t = kit.forApp.tiktok;
      expect(t.caption, s.id).toBe(kit.caption);
      expect(t.full, s.id).toBe(`${kit.caption}\n\n${kit.hashtags.join(' ')}`);
      expect(t.full, s.id).toBe(kit.full);
      expect(t.firstComment, s.id).toBe(kit.pinnedComment);
      expect(t.full, s.id).not.toMatch(/link in bio/i);
    }
  });

  it('Instagram: the question, what the game is in plain words, "link in bio", and no address', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      const ig = kit.forApp.ig;
      const [question, description, bio, tags, ...more] = ig.full.split('\n\n');
      expect(more, s.id).toEqual([]);
      expect(question, s.id).toBe(kit.caption);
      // the words people search for, in a sentence a person would write
      for (const word of ['FUTASAKU', 'free', 'strategy', 'card', 'board', 'browser']) expect(description, `${s.id}: ${word}`).toContain(word);
      expect(description!.length, s.id).toBeLessThanOrEqual(220);
      expect(bio, s.id).toBe('Play free: link in bio.');
      expect(tags, s.id).toBe(kit.hashtags.join(' '));
      // an address in an Instagram caption is dead text: it is never written there
      expect(ig.full, s.id).not.toMatch(/https?:|futasaku\.com|www\./i);
      expect(ig.firstComment, s.id).toBeNull();
      expect(ig.caption, s.id).toBe([question, description, bio].join('\n\n'));
      expect(ig.full.length, s.id).toBeLessThanOrEqual(600);
    }
  });

  it('the Instagram description says what the clip shows, per format, and repeats on no two formats', () => {
    const lines = scripts.map((s) => postKit(s).forApp.ig.full.split('\n\n')[1]!);
    expect(new Set(lines).size).toBe(FORMATS.length);
  });

  it('YouTube Shorts: the question, the address in words, the hashtags', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      const yt = kit.forApp.yt;
      expect(yt.full, s.id).toBe(`${kit.caption}\n\nPlay free: futasaku.com\n\n${kit.hashtags.join(' ')}`);
      expect(yt.firstComment, s.id).toBe(kit.pinnedComment);
    }
  });

  it('no app\'s words make a claim the game cannot back, name a move, promise a puzzle or use a long dash', () => {
    for (const s of scripts) {
      const kit = postKit(s);
      for (const p of PLATFORMS) {
        const all = `${kit.forApp[p].full} ${kit.forApp[p].firstComment ?? ''}`;
        expect(all, `${s.id} ${p}`).not.toMatch(/#1\b|number one|best game|award|rated|stars|reviews?|millions?|viral|download now|app store/i);
        expect(all, `${s.id} ${p}`).not.toMatch(/puzzle/i);
        expect(all, `${s.id} ${p}`).not.toMatch(/\b(bloom|blast|sprout|strangle|sever|overgrow|meld)\b/i);
        expect(all, `${s.id} ${p}`).not.toMatch(/[—–]/);
      }
    }
  });

  it('a share button copies the words of the app that was tapped; saving copies TikTok\'s', () => {
    const kit = postKit(scripts[0]!);
    expect(wordsToCopy(kit, 'ig')).toBe(kit.forApp.ig.full);
    expect(wordsToCopy(kit, 'tiktok')).toBe(kit.forApp.tiktok.full);
    expect(wordsToCopy(kit, null)).toBe(kit.full);
    expect(wordsToCopy(kit, 'ig')).not.toBe(wordsToCopy(kit, 'tiktok'));
  });

  it('gives one link for each app\'s profile, which the game stores as that app\'s tag', () => {
    expect(bioLink('ig')).toBe('https://futasaku.com/?from=ig');
    expect(bioLink('tiktok')).toBe('https://futasaku.com/?from=tiktok');
    expect(bioLink('yt')).toBe('https://futasaku.com/?from=yt');
  });

  it('the captions file carries each app\'s words', () => {
    const text = captionsEntry(scripts[0]!);
    for (const word of ['For TikTok:', 'For Instagram:', 'For Shorts:', 'Play free: link in bio.', 'Pinned comment:']) expect(text).toContain(word);
  });
});
