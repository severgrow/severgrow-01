/** How long past its own end a movement of the ritual is waited for. */
export const RITUAL_GRACE_MS = 400;

type Moving = Pick<Animation, 'finished' | 'effect'>;

/**
 * Wait until these movements have ended, but never much longer than they last. A browser can keep an
 * animation's `finished` promise open for good after an interruption (interface-motion.ts bounds its
 * windows for the same reason), and the ritual lies over the whole match: seen once on 2026-12-30, it
 * stayed up for 30 s. `sleep` is the ritual's own, so a skip or an end still cuts the wait short.
 */
export const movementsEnd = async (movements: readonly (Moving | null)[], sleep: (ms: number) => Promise<void>): Promise<void> => {
  const moving = movements.filter((m): m is Moving => m !== null);
  if (!moving.length) return;
  const longest = Math.max(...moving.map((m) => Number(m.effect?.getComputedTiming().endTime ?? 0) || 0));
  await Promise.race([Promise.allSettled(moving.map((m) => m.finished)), sleep(longest + RITUAL_GRACE_MS)]);
};
