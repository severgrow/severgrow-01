// CONTENT STUDIO — the display's VOICE: one line of the game's own character per clip.
//
// Owner, 2026-12-02: "make the display borrow some of the personality of the dot (the character
// inside the display) so it's not that dry always. 1 personality message per clip."
//
// In free play the game's display is the opponent, commentator and judge in one: dry, exact, with a
// punchline (web/src/player/led-flavour.ts, RIVAL_POOLS). These are those lines, word for word, by
// the same kinds of moment. A clip never invents one: web/tests/studio-route.test.ts holds this
// table equal to the game's, so a line changed in the game changes here or the test fails.
//
// The kinds read from the PLAYER's side, as in the game: 'cut-theirs' is the player cutting the
// opponent (the display, as the opponent, says "RUDE."); 'cut-mine' is the opponent cutting the
// player (it says "GOT U").
export const VOICE = Object.freeze({
  'cut-theirs': { tone: 'ivory', lines: ['Auch!', 'damn!', 'RUDE.', 'NOTED.', 'I SAW THAT', 'OK. WAR.', 'WHY THO', 'FILED: RUDE', 'HEY! MINE!', 'BRUH.'] },
  'cut-mine': { tone: 'ivory', lines: ['GOT U', 'hehehe', 'SNIP.', 'MINE NOW', 'CALLED IT', 'SO CLEAN', 'YOINK', 'TIMBER!', 'SNACK.'] },
  'loss': { tone: 'ivory', lines: ['GOT U', 'hehehe', 'TIDY.', 'NOTHING PERSONAL', 'TOLD YOU', 'OOPS.'] },
  'mega': { tone: 'ivory', lines: ['Heeey easy girl', 'Auch!', 'damn!', 'TOO MUCH', 'OK THAT HURT', 'MY EARS'] },
  'mega-hit': { tone: 'ivory', lines: ['hehehe', 'GOT U', 'BOOM. SORRY.', 'NOT SORRY', 'PHYSICS.', 'TADA!'] },
  'bloom': { tone: 'ivory', lines: ['SHOW-OFF', 'PRETTY. RUDE.', 'OK FLORIST', 'NOTED.', 'FANCY.', 'OH WOW.'] },
  'comeback': { tone: 'ivory', lines: ['damn!', 'PLOT TWIST', 'WAIT WHAT', 'NEW PLAN', 'HOW?'] },
  'lead-you': { tone: 'ivory', lines: ['FOR NOW.', 'ALLOWED.', 'STILL FINE', 'ENJOY IT. BRIEFLY.', 'HMM. OK.'] },
  'lead-them': { tone: 'ivory', lines: ['hehehe', 'COMFY.', 'AS USUAL', 'LOOKING GOOD'] },
  'win': { tone: 'ivory', lines: ['GG. RESPECT.', 'damn!', 'REMATCH. NOW.', 'I LET U. NO.', 'TEACH ME'] },
  'lose': { tone: 'ivory', lines: ['GOT U', 'GG. NEXT.', 'hehehe', 'TOO EASY', 'AGAIN?'] },
} as const);

export type VoiceKind = keyof typeof VOICE;
export type VoiceTone = (typeof VOICE)[VoiceKind]['tone'];

const fnv = (text: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  // one more stir, so keys that differ by a digit do not land on the same line of a short pool
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2c1b3c6d);
  hash ^= hash >>> 12;
  return hash >>> 0;
};

/**
 * The line for one clip: the same clip always gets the same line, and clips that differ get
 * different ones. The display shows capitals, as the game's does.
 */
export const voiceLine = (kind: VoiceKind, key: string): { text: string; tone: VoiceTone } => {
  const pool = VOICE[kind];
  return { text: pool.lines[fnv(`${kind}|${key}`) % pool.lines.length]!.toUpperCase(), tone: pool.tone };
};

/**
 * WHICH KIND A MOVE EARNS, from what the engine says it did. `mine`: the player made the move.
 * A win is a win first; a turn of the tide is a comeback; then the size and shape of the move.
 */
export const voiceKindFor = (o: { mine: boolean; blast: boolean; bloom: boolean; tilesGone: number; wins: boolean; loses: boolean; comeback: boolean }): VoiceKind => {
  if (o.mine) return o.wins ? 'win' : o.comeback ? 'comeback' : o.blast ? 'mega' : o.tilesGone >= 1 ? 'cut-theirs' : o.bloom ? 'bloom' : 'lead-you';
  return o.loses ? 'lose' : o.blast ? 'mega-hit' : o.tilesGone >= 1 ? 'cut-mine' : 'lead-them';
};
