// Small stateless helpers and types that main.ts and the app/ modules share (moved out of main.ts
// unchanged when it was split). Nothing here holds state or runs anything when it loads.
import type { Player } from '../../../src/engine/index.js';
import type { TipId } from '../../../src/playtest/coach.js';

export const HUMAN: Player = 0;
export const BOT: Player = 1;

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* the in-memory Lab still works */ }
  },
};

export type CoachProgress = { step: number; taught: TipId[]; known: string[]; choice: number; summaryDone: boolean; tutorial?: { chapter: number; step: number; version?: 2 | 3; track?: string } };
export const freshCoach = (): CoachProgress => ({ step: 0, taught: [], known: [], choice: 0, summaryDone: false });
