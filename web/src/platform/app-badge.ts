// The app icon shows how many matches wait on you (2026-12-16, "final 20" item 6), the same count the
// tab title already shows (online/lobby.ts yourTurnCount). Badging API only: an installed app on
// Chrome, Edge or Safari (macOS, iOS 16.4+ home-screen apps); elsewhere it does nothing.
type Badging = { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export const createTurnBadge = (nav: Navigator = navigator) => {
  const b = nav as Navigator & Badging;
  let shown = -1;
  return (count: number): void => {
    const n = Math.max(0, Math.floor(count));
    if (n === shown || !b.setAppBadge || !b.clearAppBadge) return;
    shown = n;
    void (n > 0 ? b.setAppBadge.call(nav, n) : b.clearAppBadge.call(nav)).catch(() => {});
  };
};
