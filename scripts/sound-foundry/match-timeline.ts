// SOUND FOUNDRY: the sound timeline of one REAL bot game, at the game's own pace (dev tool).
//   npx tsx scripts/sound-foundry/match-timeline.ts [seed] > timeline.json
// Each entry is a palette sound, when it plays (seconds), its note (for note sets) and whose it is.
// Seat 0 is "me"; seat 1 plays as the opponent (the same sounds, duller). `foundry.py --match-file`
// mixes it into the "listen to a whole match" file.
import { apply, coordKey, newGame } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { playGame } from '../../src/sim/run.js';

const seed = Number(process.argv[2] ?? 7);
const rec = playGame(seed, ['greedy', 'greedy']);
type Cue = { at: number; sound: string; note?: number; theirs?: boolean };
const out: Cue[] = [];
let t = 0.2;
const cue = (sound: string, who: number, note?: number, dt = 0) => out.push({ at: +(t + dt).toFixed(3), sound, ...(note === undefined ? {} : { note }), ...(who === 1 ? { theirs: true } : {}) });
for (let i = 0; i < 7; i++) { cue('deal-card', 0, i); t += 0.08; }
t += 0.6;
let st: State = newGame(seed);
let turnOf = -1;
for (const a of rec.actions) {
  const before = st;
  const who = before.actor;
  if (before.turnPlayer !== turnOf && before.phase === 'DRAW') { turnOf = before.turnPlayer; cue('turn', who); t += 0.55; }
  st = apply(st, a);
  const cut = Object.keys(before.board).filter((k) => before.board[k] && !before.board[k]!.root && !st.board[k]).length;
  if (a.t === 'Draw') { cue('draw', who); t += 0.36; }
  else if (a.t === 'Sprout') {
    const k = coordKey(a.coord); const was = before.board[k]; const now = st.board[k];
    cue(was && was.owner !== who ? 'take' : was ? 'strengthen' : 'wood', who, Math.max(0, Math.min(8, (now?.strength ?? 1) - 1))); t += 0.42;
  } else if (a.t === 'Bloom') {
    a.hexes.forEach((_, i) => { cue('bloom-tile', who, Math.min(8, i)); t += 0.30; });
    cue(a.hexes.length >= 5 ? 'bloom-grand' : 'bloom', who); t += a.hexes.length >= 5 ? 0.9 : 0.55;
  } else if (a.t === 'PlayFruit') { cue('bomb', who); t += 0.75; }
  else if (a.t === 'MegaBomb') { cue('blast', who); t += 1.3; }
  else if (a.t === 'Discard') { cue('throw', who); t += 0.5; }
  if (cut > 0 && a.t !== 'MegaBomb') {
    const mine = who === 0;
    if (!mine) { cue('cut-me', 0); t += 0.4; }
    else {
      cue(cut >= 8 ? 'cut-huge' : cut >= 5 ? 'cut-big' : 'cut', 0); t += 0.16;
      if (cut >= 3) for (let i = 0; i < Math.min(6, Math.ceil(cut / 2)); i++) { cue('cut-tick', 0, Math.max(0, 7 - i)); t += 0.10; }
      t += 0.35;
    }
  }
  if (st.phase === 'GAME_OVER') { t += 0.5; cue(st.result?.winner === 0 ? 'win' : st.result?.winner === null ? 'draw-game' : 'lose', 0); t += 1.6; }
}
console.log(JSON.stringify({ seed, seconds: +t.toFixed(2), turns: rec.turns, cues: out }));
