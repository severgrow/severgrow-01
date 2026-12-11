// CONTENT STUDIO — the saved moment library (web/studio-data/moments.json), loaded on demand.
import type { Moment, MomentKind } from '../../../src/studio/moments.js';

export type Library = {
  version: number;
  firstSeed: number;
  games: number;
  positions: number;
  found: Record<MomentKind, number>;
  foundTotal: number;
  moments: Moment[];
  /** Moments of an earlier library that were not chosen again: found by id (a saved plan, a kept clip), never dealt. */
  retired?: Moment[];
};

const LIBRARY_URL = new URL('../../studio-data/moments.json', import.meta.url).href;

let job: Promise<Library> | null = null;

export const loadLibrary = (): Promise<Library> => {
  job ??= fetch(LIBRARY_URL).then((r) => {
    if (!r.ok) throw new Error(`The moment library did not load (${r.status}).`);
    return r.json() as Promise<Library>;
  });
  return job;
};
