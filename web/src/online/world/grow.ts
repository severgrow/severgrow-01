// WHAT HAPPENED TO A GROW (2026-12-30). A dropped connection used to say "No Seeds were taken" even when the
// tile had been grown and paid for. Only a clear no from the server says that. No answer is asked about once
// more with the SAME request (the server grows a request once); still nothing, and the page says so.
import { DuelError } from '../../../../server/src/client.js';

export type GrowOutcome = 'grown' | 'refused' | 'unknown';

export const refusedClearly = (error: unknown): boolean => error instanceof DuelError && error.status >= 400 && error.status < 500;

export const growOutcome = async (ask: () => Promise<unknown>): Promise<GrowOutcome> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await ask(); return 'grown'; } catch (error) { if (refusedClearly(error)) return 'refused'; }
  }
  return 'unknown';
};
