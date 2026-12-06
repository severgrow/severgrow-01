// CONTENT STUDIO — getting a finished clip to TikTok or Instagram (pure: words and bytes only).
//
// Owner, 2026-12-06: "taping export mp4 or share to TikTok doesn't do anything. We also need an
// instagram button please. Rethink how to do it smartly."
//
// A web page cannot post into an account by itself; it can hand the finished video to the phone's
// own share sheet, where both apps are one tap away. A browser opens that sheet only straight from a
// tap, and making the video takes longer than a tap lasts, so it is two taps: the first makes the
// video (and copies the caption while the tap still counts), the second opens the sheet. Every step
// shows on the button that was tapped and on the line under it, inside the clip's own panel.
import { TIKTOK_UPLOAD_URL } from './postkit.js';
import type { Platform } from './planner.js';

/** Where a clip can be sent from its panel. Each is logged under its own Planner platform. */
export const SHARE_TARGETS = ['tiktok', 'ig'] as const satisfies readonly Platform[];
export type ShareTarget = (typeof SHARE_TARGETS)[number];

/** The app's own name, on the button. */
export const SHARE_APP: Readonly<Record<ShareTarget, string>> = Object.freeze({ tiktok: 'TikTok', ig: 'Instagram' });

/**
 * Where a computer without a share sheet for files is sent, with the video saved and the caption
 * copied. Instagram has no upload address of its own: its home page has the Create button.
 */
export const UPLOAD_URL: Readonly<Record<ShareTarget, string>> = Object.freeze({
  tiktok: TIKTOK_UPLOAD_URL,
  ig: 'https://www.instagram.com/',
});

export type SharePhase = 'idle' | 'making' | 'ready';
export type ShareView = {
  phase: SharePhase;
  /** This browser can hand a video file to other apps (a phone's share sheet). */
  sheet: boolean;
  /** 0–100 while making. */
  percent?: number;
  /** What the maker is doing now ("Encoding frame 3 of 360"). */
  step?: string;
  /** The caption reached the clipboard on the first tap. */
  copied?: boolean;
  /** Whose words the clipboard holds (each app has its own); absent after "Save video". */
  copiedApp?: string;
};

/** The words on one share button. */
export const shareLabel = (target: ShareTarget, view: ShareView): string => {
  if (view.phase === 'making') return `Making the video… ${Math.round(view.percent ?? 0)}%`;
  if (view.phase === 'ready') return view.sheet ? `Share now: ${SHARE_APP[target]}` : `Post on ${SHARE_APP[target]}`;
  return `Share to ${SHARE_APP[target]}`;
};

/** The line under the share buttons. */
export const shareStatus = (view: ShareView): string => {
  if (view.phase === 'making') return `Making the video: ${view.step ?? 'starting'} (${Math.round(view.percent ?? 0)}%)`;
  const caption = !view.copied
    ? 'Copy the caption from the post kit above.'
    : view.copiedApp
      ? `The caption for ${view.copiedApp} is copied: paste it there. The other app's button copies its own.`
      : 'The caption is copied: paste it in the app.';
  if (view.phase === 'ready') {
    return view.sheet
      ? `The video is ready. Tap "Share now" and choose the app in your share sheet. ${caption}`
      : `The video is ready. "Post on" saves it and opens the app's page: drop the file in. ${caption}`;
  }
  return view.sheet
    ? 'Two taps: the first tap makes the video (about a minute on a phone), the second opens your share sheet with it.'
    : 'This saves the video, copies the caption and opens the app\'s upload page.';
};

const AAC_RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350];

/**
 * The AAC track's AudioSpecificConfig (ISO 14496-3): object type 2 (AAC-LC, the `mp4a.40.2` the
 * exporter asks for), the sampling-rate index, the channel count, then three zero flags. Written by
 * the page rather than taken from the encoder: WebKit has a reported bug where its AudioEncoder
 * describes its own output wrongly (reported November 2025), which would leave a shared video with a
 * sound track the apps cannot read.
 */
export const aacSpecificConfig = (sampleRate: number, channels: number): Uint8Array => {
  const index = AAC_RATES.indexOf(sampleRate);
  if (index < 0) throw new Error(`AAC has no sampling-rate index for ${sampleRate} Hz`);
  const bits = (2 << 11) | (index << 7) | ((channels & 0xf) << 3);
  return new Uint8Array([bits >> 8, bits & 0xff]);
};
