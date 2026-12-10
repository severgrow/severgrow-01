// CONTENT STUDIO — one job at a time.
//
// ONE BOARD AT A TIME (owner, 2026-12-10: "not all the skin tile actually load - sometimes the board
// is empty and only the tiles that grew show up on clips"). Every clip's board is photographed on
// one hidden stage with the game's one board view and its one pair of skins. Two photographs at the
// same moment (a preview still being made while a clip is opened, the grid preview, a share) took
// the stage from each other: tiles, stones and positions went missing. A lane runs them in turn.
//
// - `urgent` goes before the jobs that are waiting (an opened clip before the gallery's), never
//   before the one that is running.
// - A job that reports no progress for `stallMs` is given up on, so one stuck picture can never
//   block every clip after it. It is told (`alive()` turns false) and must stop touching the stage.

export type Turn = {
  /** False once this job has been given up on (or has ended): stop, and touch nothing shared. */
  alive: () => boolean;
  /** "Still working": restarts the stall clock. */
  beat: () => void;
};

export type Lane = {
  run: <T>(job: (turn: Turn) => Promise<T>, o?: { urgent?: boolean }) => Promise<T>;
  /** Jobs asked for and not yet started. */
  readonly waiting: number;
  readonly busy: boolean;
};

type Queued = { start: () => void; urgent: boolean };

export const makeLane = (stallMs: number): Lane => {
  const queue: Queued[] = [];
  let busy = false;

  const next = (): void => {
    if (busy) return;
    const job = queue.shift();
    if (!job) return;
    busy = true;
    job.start();
  };

  const run = <T>(job: (turn: Turn) => Promise<T>, o: { urgent?: boolean } = {}): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const start = (): void => {
        let over = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const end = (): boolean => {
          if (over) return false;
          over = true;
          if (timer !== null) clearTimeout(timer);
          busy = false;
          return true;
        };
        const watch = (): void => {
          if (over) return;
          if (timer !== null) clearTimeout(timer);
          timer = setTimeout(() => {
            if (!end()) return;
            reject(new Error('a board picture took too long and was given up on'));
            next();
          }, stallMs);
        };
        watch();
        let work: Promise<T>;
        try {
          work = job({ alive: () => !over, beat: watch });
        } catch (err) {
          work = Promise.reject(err);
        }
        work.then(
          (value) => {
            if (!end()) return;
            resolve(value);
            next();
          },
          (err: unknown) => {
            if (!end()) return;
            reject(err);
            next();
          },
        );
      };
      const entry: Queued = { start, urgent: !!o.urgent };
      if (entry.urgent) {
        // after the urgent ones already waiting, before the rest
        const at = queue.findIndex((q) => !q.urgent);
        queue.splice(at === -1 ? queue.length : at, 0, entry);
      } else queue.push(entry);
      next();
    });

  return {
    run,
    get waiting() {
      return queue.length;
    },
    get busy() {
      return busy;
    },
  };
};
