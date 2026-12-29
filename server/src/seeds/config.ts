/**
 * LAUNCH BONUS (owner, 2026-12-14, at the official 1.0 launch): the beta's double payout stays on
 * as a "launch bonus" until the owner says to end it. Ending it is this number back to 1.
 *
 * Started as the BETA PAYOUT MULTIPLIER (owner, 2026-10-26): "temporarily until i say to revert - lets keep the
 * same seeds payout system we have already, but make it pay double - twice as much as currently -
 * so all beta testers are encouraged more to get involved properly in the territory side of the
 * game. including bonuses and all".
 *
 * ONE number, applied at the single decision point (`planSeedReward`), so every paying path moves
 * together and reverting is this line back to 1: campaign first-clears, chapter bonuses, level 10's
 * 100, and every duel and training outcome.
 *
 * The daily CAP doubles with it. Doubling awards while leaving the cap at 600 would take the
 * doubling back at the ceiling, and the players who play most are exactly the ones it is meant to
 * encourage. The COUNT limits (`dailyMatches`, `pairDailyMatches`) are deliberately NOT doubled:
 * those guard how many matches may pay at all (anti-farming), not how much each pays.
 *
 * PRICES ARE UNTOUCHED - a tile still costs 100. A challenge costs NOTHING (owner, 2026-10-29): it
 * is a tile put at stake, never a Seed payment. That is the whole point: the payout rises and the
 * price does not, so Territory is reachable sooner.
 *
 * Receipts are idempotent and store the amount actually paid, so anything settled before this keeps
 * its old figure and a replayed clear returns that old figure. Only NEW settlements are doubled.
 */
export const LAUNCH_BONUS_MULTIPLIER = 2;

/** Economy v1. Only the server decides an award; previously settled entries keep their amount. */
export const SEED_ECONOMY = Object.freeze({
  version: 1,
  tileCost: 100,
  /** What selling a tile back returns. Owner, 2026-10-27: "selling your tile for 100 seeds"; then
   *  2026-11-04: "Replace the selling icon button with 'Sell' and pay 50 seeds for that instead of 100". */
  tileSaleReturn: 50,
  utcDailyRepeatableCap: 600,
  /**
   * QUITTING NO LONGER COSTS THE WINNER (owner, 2026-12-01): when a duel ends by resignation or by
   * the clock, the winner is paid the normal win and the player who quit or timed out is paid
   * nothing. Before this such a duel paid nobody, so a losing player could quit to take the reward away.
   *
   * It pays only once the duel has really been played: the engine's turn counter (starts at 1, one
   * per player-turn) must have reached this number, i.e. each side has finished three turns. Below
   * it a forfeit still pays nobody, so two accounts cannot farm wins by joining and quitting at once.
   * The daily and same-opponent limits apply to a forfeit win exactly as to any other win.
   */
  forfeitPaysFromTurn: 7,
  online: {
    queue: { win: 30, loss: 8, draw: 12, dailyMatches: 20, pairDailyMatches: 5 },
    friend: { win: 15, loss: 4, draw: 6, dailyMatches: 10, pairDailyMatches: 3 },
    training: { win: 10, loss: 3, draw: 0, dailyMatches: 5, pairDailyMatches: 0 },
  },
} as const);

/**
 * Territory challenges (docs/online/TERRITORY-CHALLENGES.md). There is NO Seed price since 2026-10-29: a
 * challenge is free, and the challenger puts one of their OWN tiles at stake instead
 * (`server/src/seeds/stake.ts`). The timers below are not economy values: they are the defender's
 * answer window and the outer bound on a linked duel that never resolves.
 *
 * THE ANSWER WINDOW (owner, 2026-11-08): 48 hours for a challenge sent from now on. A row already
 * waiting keeps the `expires_at` it was given — this constant is read only when a challenge is
 * created, never to rewrite one. It is not the linked-duel turn clock (`TERRITORY_TURN_TIMEOUT_MS`
 * in `service.ts`), which stays 24 hours.
 */
export const WORLD_CHALLENGE_TTL_MS = 48 * 60 * 60 * 1000;
export const WORLD_CHALLENGE_STALE_MS = 7 * 24 * 60 * 60 * 1000;
/** At most this many OPEN outgoing challenges per challenger, and incoming per defender. */
export const WORLD_CHALLENGE_OPEN_LIMIT = 3;
/** Rows older than this are no longer listed in a player's outgoing history. */
export const WORLD_CHALLENGE_LIST_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The last Campaign level the economy pays for. One constant, because three places must agree: the
 * award guard here, the admin's chapter rollup, and the campaign data. It moved 50 → 70 on
 * 2026-10-18 when chapters IV-VII were added, and 70 → 100 on 2026-11-12 with chapters VIII-X.
 */
export const CAMPAIGN_LEVEL_REWARD_MAX = 100;

/**
 * The strongest bot a Training ticket may name (bot levels are 1-9, `src/bots/levels.ts`). The
 * server's own copy of the boundary, in ONE constant: `issueTraining` rejects anything above it, so
 * the page and the server can never disagree about the top of the Training ladder.
 */
// 12 since 2026-11-12: Practice Hard and Blitz rotate the rivals (bots 10-12) in at the top, so a
// ticket may name one. Verifying it needs bots-v0.12, which this server lists in its features.
export const MAX_TRAINING_BOT = 12;

/**
 * The Campaign's first-clear payment and the chapter bonus at every tenth level.
 *
 * Levels 31-70 were added 2026-10-18. The cap moved from 50 to 70 in the same change, because a
 * level past the cap would have paid NOTHING and returned null — a "no reward" answer that looks
 * like a bug to the player and like a decision to the next reader. The tiers below are the owner's:
 * 50 for the three intro levels, then 15 / 20 / 25 as the levels get longer, with chapter bonuses
 * at every tenth level (60 and 70 are new, and larger: the late campaign is the long haul).
 */
export const campaignSeedReward = (level: number): { firstWin: number; chapter: number } | null => {
  if (!Number.isInteger(level) || level < 1 || level > CAMPAIGN_LEVEL_REWARD_MAX) return null;
  // 71-100 (owner decision 2026-11-12): the final arc against the rivals pays 30 per first clear.
  const firstWin = level <= 3 ? 50 : level <= 20 ? 15 : level <= 40 ? 20 : level <= 70 ? 25 : 30;
  const chapter = ({ 10: 50, 20: 60, 30: 75, 40: 90, 50: 125, 60: 150, 70: 200, 80: 250, 90: 300, 100: 500 } as Record<number, number>)[level] ?? 0;
  return { firstWin, chapter };
};

export const utcDay = (epochMs: number): string => new Date(epochMs).toISOString().slice(0, 10);

/**
 * The Campaign level number inside a recorded settlement key (`campaign:c3-22` → 22), or `null`.
 *
 * The level id is treated as an OPAQUE STRING, exactly as the admin shaper does: nothing in the
 * Seeds core imports the campaign definitions (docs/online/ADMIN.md, and the isolation guard in
 * tests/campaign/isolation.test.ts), so the ordinal is read straight out of the stored key with a
 * local pattern rather than a table lookup. The `campaign:c<chapter>-<level>` shape is the one the
 * settle path builds (`server/src/seeds/service.ts`); a key without it has no level, which is how a
 * player who never played the campaign honestly reports none.
 */
export const campaignLevelOfSourceKey = (sourceKey: string): number | null => {
  const match = /^campaign:c\d+-(\d+)$/.exec(sourceKey);
  return match ? Number(match[1]) : null;
};

/**
 * The tutorial's one payment (owner, 2026-10-24): winning level 10, the final lesson, pays 100
 * Seeds once — exactly one Territory claim. Levels 1-9 teach and pay nothing. Its receipt is
 * `lesson:10` (one per player, like a Campaign first clear).
 *
 * OWNER DECISION (2026-10-25), asked directly and answered: "nah 10th level pays 100 so its all
 * good". So the amounts `campaignSeedReward` carries for levels 1-9 are NOT to be paid: those
 * levels are the tutorial, their authored openings are not what the server replays, and level 10's
 * 100 is the deliberate reward for finishing the teaching. Do not enable a proof for 1-9 to "close
 * the gap" — that gap is the design.
 */
export const LESSON_SEED_REWARD = Object.freeze({ level: 10, seeds: 100 });
