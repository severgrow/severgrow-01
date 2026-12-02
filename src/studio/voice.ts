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
  'cut-theirs': { tone: 'green', lines: ['Auch!', 'damn!', 'RUDE.', 'NOTED.', 'I SAW THAT', 'OK. WAR.', 'WHY THO', 'FILED: RUDE'] },
  'cut-mine': { tone: 'red', lines: ['GOT U', 'hehehe', 'SNIP.', 'MINE NOW', 'AS PREDICTED', 'TEXTBOOK.', 'YOINK'] },
  'loss': { tone: 'red', lines: ['GOT U', 'hehehe', 'TIDY.', 'NOTHING PERSONAL', 'EXPECTED.'] },
  'mega': { tone: 'green', lines: ['Heeey easy girl', 'Auch!', 'damn!', 'EXCESSIVE.', 'OK THAT HURT'] },
  'mega-hit': { tone: 'red', lines: ['hehehe', 'GOT U', 'BOOM. SORRY.', 'NOT SORRY', 'PHYSICS.'] },
  'bloom': { tone: 'green', lines: ['SHOW-OFF', 'PRETTY. ANNOYING.', 'OK FLORIST', 'NOTED.'] },
  'comeback': { tone: 'pink', lines: ['damn!', 'PLOT TWIST', 'WAIT WHAT', 'RECALCULATING'] },
  'lead-you': { tone: 'green', lines: ['TEMPORARY.', 'I ALLOW IT', 'STILL FINE', 'ENJOY IT. BRIEFLY.'] },
  'lead-them': { tone: 'red', lines: ['hehehe', 'COMFY.', 'AS EXPECTED', 'SCORE: CORRECT'] },
  'win': { tone: 'green', lines: ['GG. RESPECT.', 'damn!', 'REMATCH. NOW.', 'I LET YOU. NO.'] },
  'lose': { tone: 'red', lines: ['GOT U', 'GG. NEXT.', 'hehehe', 'AS CALCULATED'] },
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
