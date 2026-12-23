// PACT on /test (docs/PACT.md section 13): matches played out in Node, so a browser check can open the
// page at the moment it is about (my pick, their raise, my raise) instead of playing up to it, and so
// the suite's seeds can be chosen for what happens in them. Same moves and same table talk as the
// page: the shipped bots, the page's own tracker and its own BOT_SAYS.
import { apply, newMatch, viewFor } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactAction } from '../../../src/bots/pact/index.js';
import type { WeekKey } from '../../../src/pact/index.js';
import { BOT_SAYS, PactTracker, newPactRun, pactBotFor } from '../../src/pact-mode/run.js';
import type { PactMoment, PactRun } from '../../src/pact-mode/run.js';
import { encodeSave } from '../../src/logic/persist.js';

export type Position = { seed: number; bot: number; log: Action[]; run: PactRun; state: State };
/** What my seat does at the table: which of the three it picks, and whether it answers a raise with a right call. */
export type Mine = { pick: (offer: readonly string[]) => string; callRaise?: boolean };

/**
 * Plays seed `seed` until `stop` says so (asked at each point where my seat could speak, before it
 * does) or to the end. My seat plays the level-9 bot chasing its own pact.
 */
export const playTo = (seed: number, week: WeekKey, mine: Mine, stop: (t: PactTracker) => boolean = () => false): Position & { tracker: PactTracker; moments: PactMoment[]; stopped: boolean } => {
  let s = newMatch(seed);
  const bot = pactBotFor(seed);
  const tracker = new PactTracker(newPactRun(seed, week, bot), s);
  const log: Action[] = [];
  const moments: PactMoment[] = [];
  const at = (stopped: boolean) => ({ seed, bot, log, run: tracker.run, state: s, tracker, moments, stopped });
  let turn = -1;
  while (s.phase !== 'GAME_OVER' && log.length < 600) {
    const seat = s.actor;
    if (s.turnNumber !== turn && seat === s.turnPlayer) {
      turn = s.turnNumber;
      if (seat === 0) {
        if (stop(tracker)) return at(true);
        if (tracker.mustPick(0)) moments.push(tracker.say({ k: 'pick', seat: 0, pact: mine.pick(tracker.run.offer) }));
        if (tracker.owesAnswer(0)) {
          const theirs = tracker.current().seats[1].pick!.pact;
          moments.push(tracker.say(mine.callRaise ? { k: 'call', seat: 0, named: theirs } : { k: 'stand', seat: 0 }));
        }
      } else for (const say of BOT_SAYS) { const w = say(tracker); if (w) moments.push(tracker.say(w)); }
    }
    const level = (seat === 0 ? 9 : bot) as BotLevel;
    const v = viewFor(s, seat);
    const bs = botSeed(s.seed, level, s.turnNumber, s.history?.length ?? 0);
    const seen = tracker.botSeen(seat);
    const a = seen ? pactAction(v, level, bs, seen) : chooseLevelAction(v, level, bs);
    s = apply(s, a);
    log.push(a);
    moments.push(...tracker.sync(log).moments);
  }
  return at(false);
};

/** The storage a page needs to open that match from the PACT key (unprefixed keys). */
export const storageOf = (p: Position): Record<string, string> => ({
  'severgrow.save.v7': encodeSave({ seed: p.seed, actions: p.log, coach: null, level: p.bot, base: null } as never),
  'severgrow.pact.run.v1': JSON.stringify(p.run),
});
