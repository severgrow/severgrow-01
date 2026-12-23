// PACT on /test (docs/PACT.md section 13): matches played out in Node, so a browser check can open the
// page at the moment it is about (my pick, my power, theirs, a guess, a HOLD) instead of playing up to
// it. The other seat is the shipped bot with the page's own botWord and botUse; mine is a practice bot.
import { newMatch, viewFor } from '../../../src/engine/index.js';
import type { Player, State } from '../../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { guess, mustPick, newPact, pick, stepPact, usePower } from '../../../src/pact/index.js';
import type { PactState, PowerId } from '../../../src/pact/index.js';
import { botUse, botWord, newPactRun, pactBotFor } from '../../src/pact-mode/run.js';
import { encodeSave } from '../../src/logic/persist.js';
import { RUN, SAVE, myMove } from './pact-player.js';

/** A position the page can open: the match exactly as it stands, and the table beside it. */
export type Position = { seed: number; bot: number; state: State; ps: PactState };
/** What happened at the table: before each of my moves (`mine`), or something in the turn just played. */
export type Happening = { k: 'pick' | 'mine' } | { k: 'use' | 'guess' | 'sprung'; seat: Player };

/**
 * Plays `seed` until `stop` says so. My seat takes `power` and keeps it. A `mine` or `pick` stops
 * exactly there; anything their turn brings stops at the start of that turn, so the page plays it.
 */
export const playTo = (seed: number, power: PowerId | null, stop: (h: Happening, at: Position) => boolean): Position | null => {
  const bot = pactBotFor(seed);
  let s = newMatch(seed);
  let ps = newPact(seed);
  if (power && !ps.offer.includes(power)) return null;
  let turnStart: Position = { seed, bot, state: s, ps };
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 700; i++) {
    const now = (): Position => ({ seed, bot, state: s, ps });
    if (s.turnNumber !== turnStart.state.turnNumber) turnStart = now();
    if (s.actor === 0) {
      if (mustPick(ps, s, 0)) {
        if (stop({ k: 'pick' }, now())) return now();
        ps = pick(ps, s, 0, power ?? ps.offer[0]);
      }
      if (stop({ k: 'mine' }, now())) return now();
      s = stepPact(ps, s, myMove(s)).state;
      continue;
    }
    const w = botWord(ps, s, 1, bot);
    if (w?.k === 'pick') ps = pick(ps, s, 1, w.power);
    else if (w) {
      if (stop({ k: 'guess', seat: 1 }, turnStart)) return turnStart;
      ps = guess(ps, s, 1, w.power);
    }
    const u = botUse(ps, s, 1);
    if (u) {
      if (stop({ k: 'use', seat: 1 }, turnStart)) return turnStart;
      ({ ps, state: s } = usePower(ps, s, 1, u.key));
      continue;
    }
    const x = stepPact(ps, s, chooseLevelAction(viewFor(s, 1), bot as BotLevel, botSeed(s.seed, bot as BotLevel, s.turnNumber, s.history?.length ?? 0)));
    if (x.sprung !== null && stop({ k: 'sprung', seat: x.sprung }, turnStart)) return turnStart;
    ({ ps, state: s } = x);
  }
  return null;
};

/** The first seed from `from` that reaches the moment, so a retrained bot moves the seed, never the check. */
export const find = (what: string, from: number, power: PowerId | null, stop: (h: Happening, at: Position) => boolean): Position => {
  for (let seed = from; seed < from + 60; seed++) {
    const at = playTo(seed, power, stop);
    if (at) {
      console.log(`${what}: seed ${seed}, turn ${at.state.turnNumber}, bot ${at.bot}`);
      return at;
    }
  }
  throw new Error(`no seed from ${from} reaches: ${what}`);
};

/** The storage a page needs to open that match from the PACT key (unprefixed keys). */
export const storageOf = (p: Position): Record<string, string> => ({
  [SAVE]: encodeSave({ seed: p.seed, actions: [], coach: null, level: p.bot as BotLevel, base: p.state }),
  [RUN]: JSON.stringify({ ...newPactRun(p.seed, p.bot), ps: p.ps }),
});
