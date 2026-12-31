// WHAT IS NEXT (2026-12-31): one quiet line on the card of a won level, in the place that said "Next level unlocked"
// over a key that says "Next level". It names the nearest thing worth playing for and how far it is: a key on the
// menu that is still shut, a skin the campaign gives, or the next board. Nothing to hurry for, nothing that runs out
// (owner's rule: no fake urgency), and never a mode the player has not seen yet (owner, 2026-12-27).
//
// Pure: facts in, a goal out. The words are NEXT_GOAL's (src/strings.ts).
export type Goal = { what: 'practice' | 'online' | 'skin' | 'board'; left: number; skin?: string };

/**
 * `level`: the one just won. `shut`: the level that opens a shut key, or null. `skinAt`: the skin a level gives, by its
 * name, or null. `last`: the campaign's last level. A new board comes with every ten levels (docs/game/SKINS.md).
 */
export const nextGoal = (o: {
  level: number; last: number;
  shut: (mode: 'practice' | 'online') => number | null;
  skinAt: (level: number) => string | null;
}): Goal | null => {
  if (o.level < 1 || o.level >= o.last) return null;
  for (const what of ['practice', 'online'] as const) {
    const at = o.shut(what);
    if (at !== null && at > o.level) return { what, left: at - o.level };
  }
  const chapter = Math.floor(o.level / 10) * 10 + 10;
  const skin = o.skinAt(chapter);
  if (skin) return { what: 'skin', left: chapter - o.level, skin };
  // the board changes on the level after a chapter's last one, so that is the one that has to be won
  return chapter < o.last ? { what: 'board', left: chapter - o.level } : null;
};
