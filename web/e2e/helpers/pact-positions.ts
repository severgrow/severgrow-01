// PACT on /test (docs/PACT.md section 13): matches played out in Node, so a browser check can open the
// page at the moment it is about (my pick, their raise, my raise) instead of playing up to it, and so
// the suite's seeds can be chosen for what happens in them. Same moves and same table talk as the
// page: the shipped bots, the page's own tracker and its own BOT_SAYS.
import { apply, legalActions, newMatch, viewFor } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactAction } from '../../../src/bots/pact/index.js';
import { ownTurnOf } from '../../../src/pact/index.js';
import type { WeekKey } from '../../../src/pact/index.js';
import { BOT_SAYS, PactTracker, newPactRun, pactBotFor } from '../../src/pact-mode/run.js';
import type { PactMoment, PactRun } from '../../src/pact-mode/run.js';
import { plainMoves } from './pact-player.js';
import { encodeSave } from '../../src/logic/persist.js';

export type Position = { seed: number; bot: number; log: Action[]; run: PactRun; state: State };
/**
 * What my seat does: which of the three it picks; `plain`, whether it plays plain moves (pact-player.ts)
 * or chases its pact; `call`, one call from its own turn `at`, right or wrong. It passes on raises.
 */
export type Mine = { pick: (offer: readonly string[]) => string; plain?: boolean; call?: { at: number; right: boolean } };
/** The wrong name my seat calls: neither theirs nor, when it can help it, its own. */
export const wrongName = (offer: readonly string[], theirs: string, mine: string): string =>
  offer.find((id) => id !== theirs && id !== mine) ?? offer.find((id) => id !== theirs)!;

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
        if (tracker.owesAnswer(0)) moments.push(tracker.say({ k: 'stand', seat: 0 }));
        const c = tracker.current();
        if (mine.call && !c.calls.some((x) => x.caller === 0) && ownTurnOf(tracker.position(), 0) >= mine.call.at && tracker.canCall(0)) {
          const theirs = c.seats[1].pick!.pact;
          moments.push(tracker.say({ k: 'call', seat: 0, named: mine.call.right ? theirs : wrongName(tracker.run.offer, theirs, c.seats[0].pick!.pact) }));
        }
      } else for (const say of BOT_SAYS) { const w = say(tracker); if (w) moments.push(tracker.say(w)); }
    }
    const level = (seat === 0 ? 9 : bot) as BotLevel;
    const v = viewFor(s, seat);
    const bs = botSeed(s.seed, level, s.turnNumber, seat === 0 ? log.length : s.history?.length ?? 0);
    const seen = tracker.botSeen(seat);
    const a = seat === 0 && mine.plain ? plainMoves(legalActions(v))[0]! : seen ? pactAction(v, level, bs, seen) : chooseLevelAction(v, level, bs);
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
