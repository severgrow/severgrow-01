// The account's place in the campaign (owner brief, 2026-11-01): the one authenticated read that
// raises this device's record and settles the menu's suggestion, the re-check on every return to the
// foreground, and whether this server can check a random campaign deal. Moved out of main.ts
// unchanged and mounted where it used to run, so its two listeners are added at the same point of
// the boot. The cached answer is still read by main.ts itself, before the first menu paint; `app`
// lends that state (`accountClears`, `campaignProgress`, `campaignRandomDeals`) through accessors.
import type { CampaignProgress } from '../../../src/campaign/index.js';
import { FEATURES } from '../channel.js';
import { syncAccountCampaignProgress } from '../logic/account-campaign-sync.js';
import { fetchServerFeatures, mergeFurtherAheadProgress } from '../logic/account-progress.js';
import { refreshRandomDeals } from '../logic/campaign-deals.js';
import { fetchAccountHighestLevel, loadAccountClears } from '../menu/account-clears.js';
import { onlineBuildEnabled } from '../online/config.js';
import { store } from './shared.js';

export type AccountLevelHooks = {
  accountClears: readonly number[] | null;
  campaignProgress: CampaignProgress;
  campaignRandomDeals: boolean;
  readonly layoutMenu: (canContinue: boolean) => void;
  readonly renderCampaignScreen: () => void;
  readonly renderLevelGrid: () => void;
  readonly saveCampaignProgress: () => boolean;
  readonly shownScreen: 'menu' | 'levels' | 'campaign' | 'game' | null;
  readonly syncMenuResume: () => boolean;
  /** The account's levels have moved this device's record (accounts/corner-key.ts). */
  readonly known: () => void;
};

export function mountAccountLevel(app: AccountLevelHooks) {
  const { layoutMenu, renderCampaignScreen, renderLevelGrid, saveCampaignProgress, syncMenuResume } = app;

  async function syncRandomDeals(): Promise<void> {
    if (!FEATURES.campaign || !onlineBuildEnabled()) return;
    app.campaignRandomDeals = await refreshRandomDeals(store, fetchServerFeatures);
  }

  /**
   * THE ONE ACCOUNT READ (owner brief, 2026-11-01). Signed-in only, at most once per player per page
   * session, and cached on the device. The answer serves BOTH consumers: it raises the local record
   * (the existing account-place rule) and it is the account half of the menu's suggestion. A
   * failure/absence is silent and leaves the device record exactly as it is.
   *
   * The answer is the account's FURTHEST verified Campaign level (`campaignHighestLevel`, one indexed
   * `max` over its campaign receipts) — never `campaign_clears`, which only holds reward-proof rows.
   * Levels unlock in order, so `levelsFromHighest` turns that one number into the cleared chapter-1
   * levels the suggestion unions.
   */
  async function syncAccountLevel(opts: { fresh?: boolean } = {}): Promise<void> {
    if (!FEATURES.campaign || !onlineBuildEnabled()) return;
    const beforeProgress = app.campaignProgress;
    const beforeClears = app.accountClears;
    const result = await loadAccountClears({
      ...(opts.fresh ? { fresh: true } : {}),
      storage: store,
      fetchHighest: fetchAccountHighestLevel,
    });
    let highest: number | null | undefined;
    if (result.status === 'signed-out') {
      app.accountClears = null;
      highest = null;
    } else if (result.status === 'ok') {
      app.accountClears = result.levels;
      highest = result.highest;
      const after = mergeFurtherAheadProgress(app.campaignProgress, result.levels);
      if (after !== app.campaignProgress) {
        app.campaignProgress = after;
        saveCampaignProgress();
      }
    } else {
      highest = undefined;
    }
    // Further-ahead snapshot sync (migration 0023): pull account progress, merge, push when local wins.
    // Silent on older servers / failures; never blocks a duel or a level.
    const synced = await syncAccountCampaignProgress({
      storage: store,
      local: app.campaignProgress,
      serverHighest: highest ?? (app.accountClears && app.accountClears.length > 0 ? app.accountClears[app.accountClears.length - 1]! : null),
    });
    if (synced.localChanged) {
      app.campaignProgress = synced.progress;
      saveCampaignProgress();
    }
    if (app.accountClears === beforeClears && app.campaignProgress === beforeProgress) return;
    app.known();
    // The menu's LEVEL <n> entry and the suggestion are painted from progress; repaint in place so a
    // boot that was already showing level 1 now names the account's real level, without a reload.
    if (app.shownScreen === 'menu') layoutMenu(syncMenuResume());
    else if (app.shownScreen === 'campaign') renderCampaignScreen();
    else if (app.shownScreen === 'levels') renderLevelGrid();
  }
  // A callback is covered by the initial read below. An identity change later refreshes in place.
  let accountLevelBooted = false;
  window.addEventListener('futasaku:identity', () => { if (accountLevelBooted) void syncAccountLevel(); });
  // Every device knows the highest level (owner, 2026-11-08: "on some devices im at level 59 and some
  // other 60"): ask the account again on start and whenever the app comes back to the foreground (a
  // home-screen app is resumed, not restarted), at most once a minute. The level only ever goes up.
  const ACCOUNT_RECHECK_MS = 60_000;
  let accountCheckedAt = 0;
  const recheckAccountLevel = (): void => {
    const now = Date.now();
    if (now - accountCheckedAt < ACCOUNT_RECHECK_MS) return;
    accountCheckedAt = now;
    void syncAccountLevel({ fresh: true });
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheckAccountLevel(); });
  /**
   * Boot's one background read, once the sign-in has settled: a signed-in account's place comes from
   * the server (a guest never asks). The cached answer painted first; the server's (higher) answer
   * follows, and repaints the menu if it moves.
   */
  const bootAccountLevel = (): void => {
    accountLevelBooted = true;
    void syncAccountLevel().then(() => recheckAccountLevel());
    void syncRandomDeals();
  };
  return { syncAccountLevel, bootAccountLevel };
}
