// CONTENT STUDIO — three small things the owner did not ask for (pure).
//
//   1. WHO FINDS IT: the game's own bots are shown a puzzle; which of them play the answer?
//      A true line for a caption ("The Medium bot misses this one.").
//   2. THE POSTING CALENDAR: the week as a calendar file, one reminder per clip with its caption
//      inside, so the phone says "post p014" at the right time with the words ready.
//   3. THE RUNWAY: how many unused moments are left per format, in days of posting.
import { apply, viewFor } from '../engine/index.js';
import { botSeed, chooseLevelAction, LEVELS } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { FORMATS, FORMAT_INFO, fits } from './script.js';
import type { FormatId } from './script.js';
import { rebuildMoment } from './moments.js';
import type { Moment } from './moments.js';
import { usedMomentIds } from './planner.js';
import type { PlannedClip, StudioState } from './planner.js';
import { isBlitzBoard } from './finder.js';

// ---- 1. who finds it -------------------------------------------------------------------------

/** The strongest bot of each Practice tier (docs/SPEC.md, Difficulty). */
export const TIER_BOTS: Readonly<Record<'easy' | 'medium' | 'hard', BotLevel>> = Object.freeze({ easy: LEVELS[3]!, medium: LEVELS[6]!, hard: LEVELS[8]! });

export type BotCheck = { easy: boolean; medium: boolean; hard: boolean; line: string | null };

const sameBoard = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Show the puzzle to the Easy, Medium and Hard bots and see who plays the answer. Deterministic:
 * the bots are, and their seed is derived from the position exactly as the game derives it.
 */
export const botCheck = (m: Moment): BotCheck => {
  const state = rebuildMoment(m);
  const answer = apply(state, m.key).board;
  const finds = (level: BotLevel): boolean => {
    const action = chooseLevelAction(viewFor(state, 0), level, botSeed(state.seed, level, state.turnNumber, state.history?.length ?? 0));
    try {
      return sameBoard(apply(state, action).board, answer);
    } catch {
      return false;
    }
  };
  const easy = finds(TIER_BOTS.easy);
  const medium = finds(TIER_BOTS.medium);
  const hard = finds(TIER_BOTS.hard);
  const line = !hard
    ? 'Even the Hard bot misses this one.'
    : !medium
      ? 'The Medium bot misses this one. The Hard bot finds it.'
      : !easy
        ? 'The Easy bot misses this one.'
        : null;
  return { easy, medium, hard, line };
};

// ---- 2. the posting calendar -----------------------------------------------------------------

/** Days since 1970-01-01 for a calendar date, and back (no clock is read anywhere). */
const toDays = (y: number, m: number, d: number): number => {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
};
const fromDays = (z0: number): { y: number; m: number; d: number } => {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
};

/** `date` (YYYY-MM-DD) plus a number of days. */
export const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  const out = fromDays(toDays(y ?? 1970, m ?? 1, d ?? 1) + days);
  return `${out.y}-${String(out.m).padStart(2, '0')}-${String(out.d).padStart(2, '0')}`;
};

const icsText = (text: string): string => text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;');
const fold = (line: string): string => {
  // RFC 5545: lines are at most 75 octets; longer ones continue on a line that starts with a space
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73));
    rest = ` ${rest.slice(73)}`;
  }
  parts.push(rest);
  return parts.join('\r\n');
};

export type CalendarClip = { clip: PlannedClip; caption: string; hashtags: string[]; link: string };

/**
 * The week as an .ics file: clip `day` 1 is on `start`, each at `hour`:00 in the phone's own time
 * zone, with a reminder 10 minutes before and the caption, hashtags and link in the notes.
 */
export const postingCalendar = (clips: readonly CalendarClip[], start: string, hour = 18): string => {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FUTASAKU//Content Studio//EN', 'CALSCALE:GREGORIAN'];
  clips.forEach((entry, i) => {
    const date = addDays(start, Math.max(0, (entry.clip.day || i + 1) - 1)).replace(/-/g, '');
    const hh = String(Math.max(0, Math.min(23, Math.floor(hour)))).padStart(2, '0');
    const title = `Post ${entry.clip.id}: ${FORMAT_INFO[entry.clip.format].name}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${entry.clip.id}-${date}@futasaku-content-studio`,
      `DTSTAMP:${date}T000000Z`,
      `DTSTART:${date}T${hh}0000`,
      `DTEND:${date}T${hh}1500`,
      fold(`SUMMARY:${icsText(title)}`),
      fold(`DESCRIPTION:${icsText(`${entry.caption}\n\n${entry.hashtags.join(' ')}\n\nLink for the bio: ${entry.link}\nPinned comment: Play it free: futasaku.com, no download`)}`),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      fold(`DESCRIPTION:${icsText(title)}`),
      'TRIGGER:-PT10M',
      'END:VALARM',
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
};

// ---- 3. the runway ---------------------------------------------------------------------------

export type Runway = { format: FormatId; left: number };

/** Unused moments left per format (Easy / Medium / Hard needs one of each, so it counts triples). */
export const runway = (library: readonly Moment[], state: StudioState): Runway[] => {
  const used = usedMomentIds(state);
  const free = library.filter((m) => !used.has(m.id));
  return FORMATS.map((format) => {
    if (format === 'emh') {
      const puzzles = free.filter((m) => m.kinds.includes('puzzle'));
      return { format, left: Math.min(...(['easy', 'medium', 'hard'] as const).map((d) => puzzles.filter((m) => m.difficulty === d).length)) };
    }
    if (format === 'blitz') return { format, left: free.filter((m) => fits('blitz', [m]) === null && isBlitzBoard(m.level)).length };
    return { format, left: free.filter((m) => fits(format, [m]) === null).length };
  });
};

/** The runway in plain words: how long the puzzles last at one a day. */
export const runwayLine = (rows: readonly Runway[]): string => {
  const puzzles = rows.find((r) => r.format === 'spot')?.left ?? 0;
  const low = rows.filter((r) => r.left < 3).map((r) => FORMAT_INFO[r.format].name);
  const base = `${puzzles} unused Spot the Move positions: about ${Math.floor(puzzles / 4)} weeks at four a week.`;
  return low.length ? `${base} Running low: ${low.join(', ')}. Press "Find fresh moments".` : base;
};
