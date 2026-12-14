// THE WORDS OF AN ERROR THAT ARE FIT FOR A PLAYER (2026-12-13). The server writes a sentence with
// every refusal, and that sentence is said as it is. An answer WITHOUT one (a gateway's bare 502 /
// 503 / 546, a wrong address) reaches the page as the client's own technical line, "Request failed
// with status 503."; a dead connection as the browser's, "Failed to fetch". Neither is ever shown:
// the caller says what happened in the game's words instead. web/tests/error-words.test.ts.
import { DuelError } from '../../../server/src/client.js';

/** True when the error is an answer that carried no sentence from the server. */
export const bareAnswer = (error: unknown): boolean =>
  error instanceof DuelError && (error.code === 'HTTP_ERROR' || !error.message.trim());

/** The server's own sentence, or `fallback` when the error has none a player should read. */
export const playerWords = (error: unknown, fallback: string): string =>
  error instanceof DuelError && !bareAnswer(error) ? error.message : fallback;
