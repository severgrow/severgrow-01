// What the game tells a watched first session (record.ts, mount.ts). Nobody listens unless the test address was opened
// with `?watch`, so for every player this is one empty call.
export type PlayNote =
  /** I made a move: its kind, and the level I am on (0: not a level). */
  | { readonly what: 'move'; readonly kind: string; readonly level: number }
  /** I tapped what cannot be used now, in this phase of the turn. */
  | { readonly what: 'wrong'; readonly phase: string }
  | { readonly what: 'end'; readonly won: boolean | null }
  /** A screen opened ('game' starts or returns to a match). */
  | { readonly what: 'screen'; readonly name: string }
  /** The page was hidden, or came back. */
  | { readonly what: 'away' } | { readonly what: 'back' };

let listener: ((n: PlayNote) => void) | null = null;
export const playtestNote = (n: PlayNote): void => { listener?.(n); };
export const listenToPlay = (fn: (n: PlayNote) => void): void => { listener = fn; };
