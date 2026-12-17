// The ISO week from a calendar date, in plain integer arithmetic (no clock, no Date), so the page
// and the server name the same week for the same day. The caller supplies the date (UTC).
import type { WeekKey } from './types.js';

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const DAYS_BEFORE = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;

/** Day of the year, 1-366. */
const dayOfYear = (y: number, m: number, d: number): number => DAYS_BEFORE[m - 1]! + d + (m > 2 && isLeap(y) ? 1 : 0);

/** Weekday 1 (Monday) .. 7 (Sunday), Sakamoto's method. */
export const isoWeekday = (y: number, m: number, d: number): number => {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4] as const;
  const yy = m < 3 ? y - 1 : y;
  const dow = (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + t[m - 1]! + d) % 7; // 0 = Sunday
  return dow === 0 ? 7 : dow;
};

/** 53 when the year starts on a Thursday, or a leap year starts on a Wednesday; else 52. */
export const isoWeeksInYear = (y: number): number => {
  const jan1 = isoWeekday(y, 1, 1);
  return jan1 === 4 || (isLeap(y) && jan1 === 3) ? 53 : 52;
};

/** The ISO week a date belongs to: its year (which may differ from the date's) and number. */
export const isoWeek = (y: number, m: number, d: number): { year: number; week: number } => {
  if (![y, m, d].every(Number.isInteger) || m < 1 || m > 12 || d < 1 || d > 31) throw new RangeError(`not a date: ${y}-${m}-${d}`);
  const week = Math.floor((dayOfYear(y, m, d) - isoWeekday(y, m, d) + 10) / 7);
  if (week < 1) return { year: y - 1, week: isoWeeksInYear(y - 1) };
  if (week > isoWeeksInYear(y)) return { year: y + 1, week: 1 };
  return { year: y, week };
};

/** "2026-W51" for a date. */
export const weekKeyOf = (y: number, m: number, d: number): WeekKey => {
  const w = isoWeek(y, m, d);
  return `${w.year}-W${String(w.week).padStart(2, '0')}` as WeekKey;
};

/** Checks a week key's shape: "YYYY-Www" with a week that exists in that year. */
export const isWeekKey = (k: string): k is WeekKey => {
  const m = /^(\d{4})-W(\d{2})$/.exec(k);
  if (!m) return false;
  const w = Number(m[2]);
  return w >= 1 && w <= isoWeeksInYear(Number(m[1]));
};
