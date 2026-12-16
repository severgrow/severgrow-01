// What Play online says when it cannot reach the server (2026-12-16, "final 20" item 8). No network
// at all says so; a silent server says the hub is already trying again (its own 10 s list poll, and
// at once when the browser comes back online), so the player never has to guess whether to tap.
import { ONLINE } from '../../../src/strings.js';

export const connectionLine = (message: string, online: boolean): string => {
  if (!online) return ONLINE.hubOffline;
  if (message === ONLINE.errNoAnswer || /did not answer just now/.test(message)) return ONLINE.hubRetrying;
  return message;
};
