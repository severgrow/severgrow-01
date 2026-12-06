// CONTENT STUDIO — the POST KIT (pure): the words that go with a clip.
//
// Captions ask a real question so people answer; hashtags are a handful, not a wall; nothing here
// claims a ranking, a review or a number the game cannot back. The pinned comment and the link use
// the same address the watermark shows.
import { FORMAT_INFO } from './script.js';
import type { ClipScript } from './script.js';
import { PLATFORMS } from './planner.js';
import type { Platform } from './planner.js';

export const SITE = 'futasaku.com';

/**
 * EACH APP GETS ITS OWN WORDS (owner, 2026-12-06). What is pasted under a clip on one app:
 * `caption` without the hashtags, `full` with them, and the comment to pin first, if the app has a
 * use for one.
 */
export type AppWords = { caption: string; hashtags: string[]; full: string; firstComment: string | null };

export type PostKit = {
  caption: string;
  hashtags: string[];
  /** The caption and hashtags together, ready to paste (TikTok's words). */
  full: string;
  pinnedComment: string;
  /** The words for each app, ready to paste there. */
  forApp: Record<Platform, AppWords>;
  /** For clips that ask a question: the answer, to reply with later. */
  answerReply: string | null;
  /** YouTube Shorts title (100 characters at most). */
  title: string;
  links: Record<Platform, string>;
};

/**
 * The tracked link for a clip on a platform. The game stores `from` (and the clip id after it) on a
 * player's first visit, so the admin page's "New-player sources" shows `tiktok-p014`.
 */
export const trackedLink = (platform: Platform, clipId: string): string => `https://${SITE}/?from=${platform}&c=${clipId}`;

/**
 * The one link for an app's PROFILE ("link in bio"). A caption's address cannot be tapped on
 * Instagram or TikTok, so that is where a viewer really goes; the game stores it as the app's tag.
 */
export const bioLink = (platform: Platform): string => `https://${SITE}/?from=${platform}`;

/** The source tag the game records for a tracked link (see web/src/logic/activity-queue.ts). */
export const sourceTagFor = (platform: Platform, clipId: string): string => `${platform}-${clipId}`;

/** Where TikTok takes a video from a computer's browser. */
export const TIKTOK_UPLOAD_URL = 'https://www.tiktok.com/upload';

/**
 * HOW A CLIP GETS TO TIKTOK WITHOUT A DOWNLOAD STEP (owner, 2026-12-02: "a button for share on
 * TikTok so I can post straight away without downloading"). A web page cannot post into a TikTok
 * account by itself: that needs an app approved by TikTok and a server holding the owner's sign-in.
 * What a page can do is hand the finished video to the phone's own share sheet, where TikTok is one
 * tap away. Where the browser has no share sheet for files (most computers), the honest next best is
 * to save the file, copy the caption and open TikTok's upload page.
 */
export type SharePlan = { way: 'sheet' | 'upload'; warning: string | null };
export const sharePlan = (canShareFiles: boolean, sound: 'aac' | 'wav' | 'none'): SharePlan => ({
  way: canShareFiles ? 'sheet' : 'upload',
  warning: sound === 'wav' ? 'This browser cannot put the sound inside the video, so the shared video is silent. Chrome and Edge can.' : null,
});

const pick = <T>(items: readonly T[], n: number): T => items[((n % items.length) + items.length) % items.length]!;

const TAGS: Readonly<Record<ClipScript['format'], string[]>> = Object.freeze({
  spot: ['#strategygame', '#boardgame', '#cardgame', '#brainteaser', '#futasaku'],
  flip: ['#oddlysatisfying', '#boardgame', '#cardgame', '#strategygame', '#futasaku'],
  comeback: ['#comeback', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  emh: ['#brainteaser', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  ab: ['#wouldyourather', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  blitz: ['#speedrun', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  howto: ['#howtoplay', '#boardgame', '#cardgame', '#strategygame', '#futasaku'],
  close: ['#soclose', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  story: ['#plottwist', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
  saga: ['#plottwist', '#strategygame', '#boardgame', '#cardgame', '#futasaku'],
});

const captionFor = (s: ClipScript): string => {
  const n = s.number;
  const pad = String(n).padStart(3, '0');
  switch (s.format) {
    case 'spot':
      return pick([
        `Spot the Move #${pad}. One move is clearly best. Which one would you play?`,
        `Spot the Move #${pad}. Did you see it before the countdown ended?`,
        `Spot the Move #${pad}. Be honest: did you find it, or did you wait for the answer?`,
      ], n);
    case 'flip':
      return pick([`One move, ${s.scenes.length ? Math.abs(s.facts.swing) : ''} points. Would you have seen it coming?`.replace('  ', ' '), 'One move did all of that. How many times did you watch it?', 'Which tile was the most satisfying?'], n);
    case 'comeback':
      return pick([`Down ${s.facts.scoreBefore[1] - s.facts.scoreBefore[0]} with almost nothing left. Would you have found this?`, 'Is this the best comeback you have seen on a board this small?', 'Losing until the very last move. Has this ever happened to you?'], n);
    case 'emh':
      return pick(['Easy, medium, hard. How far did you get? Tell me your score out of 3.', 'Three boards. Which one stopped you?', 'Most people get the first one. Did you get all three?'], n);
    case 'ab':
      return pick(['A or B? Comment before the answer.', 'Which move would you play, A or B? No cheating.', 'A or B: which one did you pick, and why?'], n);
    case 'blitz':
      return pick(['30 seconds a turn. Would you have found it in time?', '30 seconds a turn, no undo. Could you play this fast?', 'The clock was almost out. What would you have played?'], n);
    case 'howto':
      return pick(['The whole game in 15 seconds. Which part do you want explained next?', 'Match cards, place tiles, bomb theirs. Does it make sense in 15 seconds?', 'That is the game. What would you try first?'], n);
    case 'close':
      return pick(['One card away. What is the closest you have come to a perfect move?', 'So close. Would you have kept waiting for that card?', 'One card short. Bad luck, or bad planning?'], n);
    case 'story':
      return s.facts.scoreAfter[0] > s.facts.scoreAfter[1]
        ? pick(['They hit first. Would you have found the answer?', 'Two turns, and the lead changes twice. Did you see the reply coming?', 'Behind after their turn, ahead after yours. What would you have played?'], n)
        : pick(['It looked won. Where did it go wrong?', 'One turn from winning. Would you have played it differently?', 'That one hurt. What would you have done instead?'], n);
    case 'saga':
      return s.facts.scoreAfter[0] > s.facts.scoreAfter[1]
        ? pick(['Three turns, and the lead changes every time. Who did you think had it?', 'Ahead, behind, ahead again. Would you have kept your nerve?', 'They took the lead for exactly one turn. What would you have played?'], n)
        : pick(['They got the last word. Where would you have stopped them?', 'Three turns, one ending. Did you see it coming?', 'So close, twice. What would you have done differently?'], n);
  }
};

/** What the game is, in the words people type into a search box. One sentence, true of every clip. */
const WHAT_IT_IS = 'FUTASAKU is a free strategy game of cards and tiles on a small hex board, played in the browser.';

/** What this clip shows, in one plain sentence (Instagram reads the caption to decide who sees a clip). */
const WHAT_IT_SHOWS: Readonly<Record<ClipScript['format'], string>> = Object.freeze({
  spot: 'A real position from a real game: one move is clearly the best.',
  flip: 'One real move, and most of the board changes hands.',
  comeback: 'A real game that looked lost until the last move.',
  emh: 'Three real positions, from easy to hard.',
  ab: 'Two real moves from one position. Only one is right.',
  blitz: 'A real 30 second turn, with the clock running.',
  howto: 'The rules in 15 seconds: match cards, place tiles, bomb theirs.',
  close: 'A real game where the perfect move was one card away.',
  story: 'Two real turns in a row, exactly as they were played.',
  saga: 'Three real turns in a row, exactly as they were played.',
});

/** The line that sends an Instagram viewer to the profile: an address in a caption there is dead text. */
export const LINK_IN_BIO = 'Play free: link in bio.';

const appWords = (caption: string, hashtags: string[], firstComment: string | null): AppWords => ({ caption, hashtags, full: `${caption}\n\n${hashtags.join(' ')}`, firstComment });

/**
 * The words for each app:
 *   - TikTok: the question (comments are what its feed rewards) and the hashtags; the address goes
 *     in a pinned first comment.
 *   - Instagram: the question, then what the game is and what the clip shows in plain words (the
 *     caption is what Instagram searches), then "link in bio". Never an address: it cannot be tapped.
 *   - YouTube Shorts: the question and the address in words (a description shows it).
 */
const wordsFor = (s: ClipScript, caption: string, hashtags: string[], pinnedComment: string): Record<Platform, AppWords> => ({
  tiktok: appWords(caption, hashtags, pinnedComment),
  ig: appWords([caption, `${WHAT_IT_SHOWS[s.format]} ${WHAT_IT_IS}`, LINK_IN_BIO].join('\n\n'), hashtags, null),
  yt: appWords(`${caption}\n\nPlay free: ${SITE}`, hashtags, pinnedComment),
});

/** What a tap copies: the words of the app that was tapped; "Save video" (no app) copies TikTok's. */
export const wordsToCopy = (kit: PostKit, target: Platform | null): string => (target ? kit.forApp[target].full : kit.full);

const titleFor = (s: ClipScript): string => {
  const pad = String(s.number).padStart(3, '0');
  const base: Record<ClipScript['format'], string> = {
    spot: `Can you find the best move? #${pad}`,
    flip: 'One move changes the whole board',
    comeback: `Down ${s.facts.scoreBefore[1] - s.facts.scoreBefore[0]} and one move left`,
    emh: 'Easy, medium, hard: how far can you get?',
    ab: 'A or B? Pick the better move',
    blitz: '30 seconds to find the move',
    howto: 'How to play FUTASAKU in 15 seconds',
    close: 'One card away from the perfect move',
    story: s.facts.scoreAfter[0] > s.facts.scoreAfter[1] ? 'They hit first. Watch the answer' : 'It looked won, until their turn',
    saga: s.facts.scoreAfter[0] > s.facts.scoreAfter[1] ? 'Three turns, and the lead changes every time' : 'Three turns, and they get the last word',
  };
  const title = s.format === 'howto' ? base.howto : `${base[s.format]} | FUTASAKU`;
  return title.slice(0, 100);
};

/** Everything to paste when posting one clip. */
export const postKit = (s: ClipScript): PostKit => {
  const caption = captionFor(s);
  const hashtags = TAGS[s.format].slice(0, 5);
  const asks = s.format === 'spot' || s.format === 'emh' || s.format === 'ab' || s.format === 'blitz';
  const answerReply = !asks
    ? null
    : s.format === 'emh'
      ? `Answers: ${s.facts.answer}. How many did you get?`
      : `Answer: ${s.facts.answer}${s.format === 'ab' ? '' : ` (${s.facts.wins ? 'it wins the game' : `the score goes from ${s.facts.scoreBefore.join(':')} to ${s.facts.scoreAfter.join(':')}`})`}. Did you see it?`;
  const links = Object.fromEntries(PLATFORMS.map((p) => [p, trackedLink(p, s.id)])) as Record<Platform, string>;
  const pinnedComment = `Play it free: ${SITE}, no download`;
  return {
    caption,
    hashtags,
    full: `${caption}\n\n${hashtags.join(' ')}`,
    pinnedComment,
    forApp: wordsFor(s, caption, hashtags, pinnedComment),
    answerReply,
    title: titleFor(s),
    links,
  };
};

/** The short name of each app, as the captions file and the post kit head its words. */
export const APP_NAME: Readonly<Record<Platform, string>> = Object.freeze({ tiktok: 'TikTok', ig: 'Instagram', yt: 'Shorts' });

/** One clip's lines in the batch's captions file. */
export const captionsEntry = (s: ClipScript, kit: PostKit = postKit(s)): string =>
  [
    `${s.id}.mp4  —  ${FORMAT_INFO[s.format].name}${s.difficulty ? ` (${s.difficulty})` : ''}`,
    `Caption:        ${kit.caption}`,
    `Hashtags:       ${kit.hashtags.join(' ')}`,
    `Shorts title:   ${kit.title}`,
    `Pinned comment: ${kit.pinnedComment}`,
    ...(kit.answerReply ? [`Answer reply:   ${kit.answerReply}`] : []),
    `Link (TikTok):  ${kit.links.tiktok}`,
    `Link (Shorts):  ${kit.links.yt}`,
    `Link (Reels):   ${kit.links.ig}`,
    ...PLATFORMS.flatMap((p) => [`For ${APP_NAME[p]}:`, ...kit.forApp[p].full.split('\n').map((line) => `  ${line}`)]),
  ].join('\n');
