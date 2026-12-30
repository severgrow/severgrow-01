// TWO JOBS THAT WANT THE SAME TWO ROWS (2026-12-30). Selling a tile, settling a duel for it, erasing its owner and
// the owner's own edits each lock a tile and the map, not all in one order. When two of them meet, Postgres
// undoes one of them whole and says so; done again a moment later, it simply works. Only for work whose every
// effect is inside the transaction: nothing of the undone try is left behind.
const TRIES = 3;
const undoneByPostgres = (error: unknown): boolean => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === '40P01' || code === '40001';
};

export const againIfDeadlocked = async <T>(work: () => Promise<T>): Promise<T> => {
  for (let tried = 1; ; tried++) {
    try {
      return await work();
    } catch (error) {
      if (tried >= TRIES || !undoneByPostgres(error)) throw error;
    }
  }
};
