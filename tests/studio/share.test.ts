// CONTENT STUDIO — getting a finished clip to TikTok or Instagram (owner, 2026-12-06: "taping export
// mp4 or share to TikTok doesn't do anything. We also need an instagram button please").
import { describe, expect, it } from 'vitest';
import { SHARE_TARGETS, SHARE_APP, UPLOAD_URL, aacSpecificConfig, shareLabel, shareStatus } from '../../src/studio/share.js';
import { TIKTOK_UPLOAD_URL } from '../../src/studio/postkit.js';

describe('the share targets', () => {
  it('are TikTok and Instagram, each logged under its own Planner platform', () => {
    expect([...SHARE_TARGETS]).toEqual(['tiktok', 'ig']);
    expect(SHARE_APP.tiktok).toBe('TikTok');
    expect(SHARE_APP.ig).toBe('Instagram');
  });

  it('open each app\'s own web page on a computer without a share sheet', () => {
    expect(UPLOAD_URL.tiktok).toBe(TIKTOK_UPLOAD_URL);
    expect(UPLOAD_URL.ig).toMatch(/^https:\/\/www\.instagram\.com\//);
  });
});

describe('what a share button says', () => {
  it('names its app before the video exists', () => {
    expect(shareLabel('tiktok', { phase: 'idle', sheet: true })).toBe('Share to TikTok');
    expect(shareLabel('ig', { phase: 'idle', sheet: false })).toBe('Share to Instagram');
  });

  it('shows the progress while the video is being made, so a tap is never silent', () => {
    expect(shareLabel('tiktok', { phase: 'making', sheet: true, percent: 42 })).toBe('Making the video… 42%');
    expect(shareLabel('ig', { phase: 'making', sheet: true, percent: 0 })).toBe('Making the video… 0%');
  });

  it('asks for the second tap once the video is ready', () => {
    expect(shareLabel('tiktok', { phase: 'ready', sheet: true })).toBe('Share now: TikTok');
    expect(shareLabel('ig', { phase: 'ready', sheet: true })).toBe('Share now: Instagram');
    expect(shareLabel('tiktok', { phase: 'ready', sheet: false })).toBe('Post on TikTok');
    expect(shareLabel('ig', { phase: 'ready', sheet: false })).toBe('Post on Instagram');
  });
});

describe('the line under the share buttons', () => {
  it('says what the first tap does', () => {
    expect(shareStatus({ phase: 'idle', sheet: true })).toMatch(/first tap makes the video/i);
    expect(shareStatus({ phase: 'idle', sheet: false })).toMatch(/saves the video/i);
  });

  it('says the caption is already on the clipboard when the video is ready', () => {
    const line = shareStatus({ phase: 'ready', sheet: true, copied: true });
    expect(line).toMatch(/share sheet/i);
    expect(line).toMatch(/caption is copied/i);
    expect(shareStatus({ phase: 'ready', sheet: true, copied: false })).toMatch(/copy the caption/i);
  });

  it('names the app whose words were copied, because each app has its own', () => {
    // owner, 2026-12-06 (clip idea 2): Instagram's caption is not TikTok's
    const line = shareStatus({ phase: 'ready', sheet: true, copied: true, copiedApp: 'Instagram' });
    expect(line).toMatch(/caption for Instagram is copied/);
    expect(line).toMatch(/other app's button copies its own/);
  });

  it('carries the progress while making', () => {
    expect(shareStatus({ phase: 'making', sheet: true, percent: 7, step: 'Encoding frame 3 of 360' })).toBe('Making the video: Encoding frame 3 of 360 (7%)');
  });
});

describe('the sound track\'s codec description', () => {
  // An AAC track carries a two-byte AudioSpecificConfig. WebKit has a reported bug where its encoder
  // hands back wrong bytes for it; the page writes its own, which are fixed by the format it asks for.
  it('is AAC-LC at the mix rate, in two channels', () => {
    expect([...aacSpecificConfig(48_000, 2)]).toEqual([0x11, 0x90]);
    expect([...aacSpecificConfig(44_100, 2)]).toEqual([0x12, 0x10]);
    expect([...aacSpecificConfig(44_100, 1)]).toEqual([0x12, 0x08]);
  });

  it('refuses a rate AAC has no index for', () => {
    expect(() => aacSpecificConfig(47_000, 2)).toThrow();
  });
});
