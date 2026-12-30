// A LIVE GAME'S CLOCK RUNS WHETHER THE BOARD IS OPEN OR NOT (2026-12-30). One lost read used to leave the
// player on the menu while their turn ran out. The opener is asked again, a little later each time; what
// it answers is whether the board is really open.
export const openUntil = async (
  open: () => Promise<boolean | void>,
  { waits = [500, 1500, 3000, 5000] }: { waits?: readonly number[] } = {},
): Promise<boolean> => {
  for (let i = 0; ; i++) {
    if (await open().catch(() => false)) return true;
    const wait = waits[i];
    if (wait === undefined) return false;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
};
