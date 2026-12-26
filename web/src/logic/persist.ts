// Saving the current game in the browser, so a reload (or a phone rotation that reloads the
// page) continues the same game against the same level. v0.7: only the seed, the action list
// and the rules version are kept; resuming replays them (the engine is deterministic), so a
// save is small. A game started from a set position (the browser tests, the lab) also keeps
// that position as its `base`; the game itself never writes one for an ordinary game.
import { CURRENT_RULES_VERSION, PREVIOUS_03_RULES_VERSION, PREVIOUS_BLOOM_RULES_VERSION, PREVIOUS_MEGA_RULES_VERSION, PREVIOUS_RULES_VERSION, replay, rulesConfig } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import { isBotLevel } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { difficultyById } from './difficulty.js';
import type { DifficultyId } from './difficulty.js';
import { rulesFor } from './match-rules.js';

export const SAVE_KEY = 'severgrow.save.v7';
/**
 * `difficulty` records the TRAINING tier this offline match came from, so a reloaded game still
 * writes its one-game carry-over when it ends (see `logic/difficulty.ts`). Optional: a save without
 * it is a game started outside the tiers (a URL seed, the lab, a campaign level).
 * `blitz` marks an EXPERIMENTAL Blitz match (/test/ only) and `map` is the campaign level number
 * whose board it plays, so a reload continues the same kind of match.
 */
export type Saved<C> = { seed: number; actions: readonly Action[]; coach: C | null; level: BotLevel; base?: State | null; difficulty?: DifficultyId; blitz?: boolean; map?: number };
export type Loaded<C> = Saved<C> & { state: State };

export const encodeSave = <C>(s: Saved<C>): string => JSON.stringify({ v: 7, rules: CURRENT_RULES_VERSION, seed: s.seed, actions: s.actions, coach: s.coach, level: s.level, ...(s.base ? { base: s.base } : {}), ...(s.difficulty ? { difficulty: s.difficulty } : {}), ...(s.blitz ? { blitz: true } : {}), ...(s.map !== undefined ? { map: s.map } : {}) });

/** Replay older saves under their recorded rules, then snapshot active matches before
 * continuing with current Futasaku 0.4 rules. Their board, hands, and event history are preserved. */
export const decodeSave = <C>(raw: string | null): Loaded<C> | null => {
  try {
    const s = JSON.parse(raw ?? '') as { v?: number; rules?: string; seed?: number; actions?: Action[]; coach?: C | null; level?: number; base?: State; difficulty?: DifficultyId; blitz?: boolean; map?: number };
    const legacy = s?.rules === PREVIOUS_RULES_VERSION;
    const older03 = s?.rules === PREVIOUS_03_RULES_VERSION;
    const oldMega = s?.rules === PREVIOUS_MEGA_RULES_VERSION;
    const oldBloom = s?.rules === PREVIOUS_BLOOM_RULES_VERSION;
    if (s?.v !== 7 || (!legacy && !older03 && !oldMega && !oldBloom && s.rules !== CURRENT_RULES_VERSION) || !Number.isSafeInteger(s.seed) || !Array.isArray(s.actions)) return null;
    const originalBase = s.base ?? null;
    if (originalBase && (!originalBase.board || !originalBase.hands || !originalBase.config || typeof originalBase.phase !== 'string' || !Array.isArray(originalBase.fruitKnown))) return null;
    const oldConfig = legacy || older03 || oldMega || oldBloom ? rulesConfig(s.rules!)! : null;
    const base = originalBase && oldConfig ? { ...originalBase, config:{...originalBase.config,deckFinalTurns:oldConfig.deckFinalTurns,expandedBloom:oldConfig.expandedBloom !== false,strengthTiebreak:false} } : originalBase;
    const restored = base ? s.actions.reduce<State>(rulesFor(base).apply, base) : replay(s.seed!, s.actions, oldConfig ?? {});
    const state = oldConfig && restored.phase !== 'GAME_OVER'
      ? { ...restored,config:{...restored.config,deckFinalTurns:true,strengthenLimitPerGame:-1,expandedBloom:true,strengthTiebreak:true},startingPlayer:restored.startingPlayer ?? (restored.turnNumber % 2 ? restored.turnPlayer : (1-restored.turnPlayer) as 0|1),deckFinal:null }
      : restored;
    // Any bot a match can be played against, rivals included (a campaign level from 74 on): a match
    // saved against a rival must resume against that rival, never quietly against level 7.
    const level: BotLevel = typeof s.level === 'number' && isBotLevel(s.level) ? s.level : 7;
    // A tier id that no longer exists (or junk) is dropped, exactly as an unknown level is.
    const difficulty = typeof s.difficulty === 'string' && difficultyById(s.difficulty) ? s.difficulty : undefined;
    const step = difficulty ? { difficulty } : {};
    // Blitz is /test/-only and its flag is inert elsewhere; the map is only kept when it is a
    // positive level number, so junk can never become a label.
    const blitz = s.blitz === true ? { blitz: true } : {};
    const map = Number.isSafeInteger(s.map) && s.map! > 0 ? { map: s.map! } : {};
    // A migrated match continues from one exact snapshot. Its earlier actions were
    // replayed under the recorded rules; replaying them under the new rules later
    // could otherwise change a deck-end position on the next reload.
    if (oldConfig && state.phase !== 'GAME_OVER') return { seed:s.seed!,actions:[],coach:s.coach ?? null,level,base:state,state, ...step, ...blitz, ...map };
    return { seed: s.seed!, actions: s.actions, coach: s.coach ?? null, level, base, state, ...step, ...blitz, ...map };
  } catch {
    return null;
  }
};
