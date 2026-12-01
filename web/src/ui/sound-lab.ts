// THE SOUND LAB (sound rework, Phase 3): `futasaku.com/test/?sound=lab`. Hidden, linked from nowhere,
// test copy only (ui/sound.ts `soundTestMode`), loaded only when asked for. Phone-friendly.
//
//   * play every sound of the palette, and A/B it against the recording it replaced
//   * tile notes 1-9 in order; a "my move / opponent's move" switch (theirs: duller, 3 dB softer)
//   * a fast fake match: a REAL bot game's sounds at the game's own pace, to hear how busy it gets
//   * a volume and a pitch slider per sound, and "Copy settings" to paste back to whoever is mixing
//
// It owns its own engine (the same RecordedFx, the same files), so nothing here touches the game.
import { apply, coordKey, newGame } from '../../../src/engine/index.js';
import type { State } from '../../../src/engine/index.js';
import { playGame } from '../../../src/sim/run.js';
import { PALETTE, RecordedFx } from './recorded.js';
import type { PaletteName, PlayOpts } from './recorded.js';

/** What each sound replaced (the recording the game played before Phase 3), for A/B. */
export const OLD_TAKE: Partial<Record<PaletteName, string>> = {
  key: 'ui_press_04', card: 'ui_key_01', hex: 'rock_click_03', toggleOn: 'ui_flick_01', toggleOff: 'ui_flick_02', close: 'ui_tape_close_04',
  undo: 'ui_flick_02', illegal: 'metal_dull_03', done: 'wood_click_01', draw: 'card_flick_01', drawPile: 'card_fan_cards_01', deal: 'card_fan_01',
  throw: 'wood_drop_04', land: 'tile_land_01', landTake: 'tile_land_01', gold: 'glass_tap_03', strengthen: 'wood_stack_02', timer: 'glass_tap_soft_02',
  finalTurns: 'glass_tap_soft_01', notify: 'glass_tap_03', chatIn: 'glass_tap_soft_02', seedTick: 'glass_tap_03', cutTick: 'glass_tap_soft_02',
  closing: 'wood_stack_02', coins: 'coins_04', bloomCard: 'wood_stack_10', bloom: 'wood_block_drop_01', cut: 'wood_drop_heavy_03',
  cutBig: 'wood_drop_heavy_03', cutMe: 'metal_dull_03', bomb: 'wood_drop_heavy_04', blast: 'wood_drop_heavy_03', turn: 'glass_ring_01',
  matchFound: 'wood_block_drop_01', win: 'coins_04', lose: 'metal_dull_01', dealCard: 'card_fan_01', landTop: 'tile_land_01',
  bloomGrand: 'wood_block_drop_01', cutHuge: 'wood_drop_heavy_03', winGrand: 'coins_04',
};

export type LabCue = { at: number; name: PaletteName; step?: number; theirs?: boolean };

/** One real bot game as a list of sounds at the game's own pace (seat 0 is "me"). Pure. */
export const fakeMatch = (seed: number): { seconds: number; cues: LabCue[] } => {
  const rec = playGame(seed, ['greedy', 'greedy']);
  const cues: LabCue[] = [];
  let t = 0.2;
  const cue = (name: PaletteName, who: number, step?: number) => cues.push({ at: t, name, ...(step === undefined ? {} : { step }), ...(who === 1 ? { theirs: true } : {}) });
  for (let i = 0; i < 7; i++) { cue('dealCard', 0, i); t += 0.08; }
  t += 0.6;
  let st: State = newGame(seed);
  let turnOf = -1;
  for (const a of rec.actions) {
    const before = st;
    const who = before.actor;
    if (before.turnPlayer !== turnOf && before.phase === 'DRAW') { turnOf = before.turnPlayer; cue('turn', who); t += 0.55; }
    st = apply(st, a);
    const cut = Object.keys(before.board).filter((k) => before.board[k] && !before.board[k]!.root && !st.board[k]).length;
    if (a.t === 'Draw') { cue(a.from === 'deck' ? 'draw' : 'drawPile', who); t += 0.36; }
    else if (a.t === 'Sprout') {
      const k = coordKey(a.coord);
      const was = before.board[k];
      cue(was && was.owner !== who ? 'landTake' : was ? 'strengthen' : 'land', who, (st.board[k]?.strength ?? 1) - 1); t += 0.42;
    } else if (a.t === 'Bloom') {
      a.hexes.forEach((_, i) => { cue('bloomCard', who, i); t += 0.3; });
      cue(a.hexes.length >= 5 ? 'bloomGrand' : 'bloom', who); t += a.hexes.length >= 5 ? 0.9 : 0.55;
    } else if (a.t === 'PlayFruit') { cue('bomb', who); t += 0.75; }
    else if (a.t === 'MegaBomb') { cue('blast', who); t += 1.3; }
    else if (a.t === 'Discard') { cue('throw', who); t += 0.5; }
    if (cut > 0 && a.t !== 'MegaBomb') {
      if (who !== 0) { cue('cutMe', 0); t += 0.4; }
      else {
        cue(cut >= 8 ? 'cutHuge' : cut >= 5 ? 'cutBig' : 'cut', 0); t += 0.16;
        if (cut >= 3) for (let i = 0; i < Math.min(6, Math.ceil(cut / 2)); i++) { cue('cutTick', 0, i); t += 0.1; }
        t += 0.35;
      }
    }
    if (st.phase === 'GAME_OVER') { t += 0.5; cue(st.result?.winner === 0 ? 'win' : st.result?.winner === null ? 'drawGame' : 'lose', 0); t += 1.6; }
  }
  return { seconds: t, cues };
};

const CSS = `
#sound-lab { position: fixed; inset: 0; z-index: 10000; overflow: auto; -webkit-overflow-scrolling: touch; background: #131415; color: #e8ddc5;
  font: 14px/1.4 system-ui, sans-serif; padding: max(14px, env(safe-area-inset-top)) 14px 40px; }
#sound-lab h1 { font-size: 18px; margin: 0 0 4px; } #sound-lab h2 { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; opacity: .6; margin: 22px 0 8px; }
#sound-lab p { margin: 0 0 10px; opacity: .75; }
#sound-lab button { min-height: 44px; min-width: 44px; padding: 0 12px; margin: 0 6px 6px 0; border-radius: 8px; border: 1px solid #4a4b4d; background: #222324; color: inherit; font: inherit; }
#sound-lab button[aria-pressed="true"] { background: #e8ddc5; color: #131415; }
#sound-lab .row { display: grid; grid-template-columns: 1fr auto auto; gap: 6px 8px; align-items: center; padding: 10px 0 14px; }
#sound-lab .row b { font-weight: 600; } #sound-lab .row small { display: block; opacity: .55; }
#sound-lab .sl { grid-column: 1 / -1; display: grid; grid-template-columns: 52px 1fr 44px; gap: 8px; align-items: center; opacity: .85; }
#sound-lab input[type=range] { width: 100%; }
`;

export const mountSoundLab = (): void => {
  if (typeof document === 'undefined' || document.getElementById('sound-lab')) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const root = document.createElement('div');
  root.id = 'sound-lab';
  document.body.append(root);

  const fx = new RecordedFx();
  let ctx: AudioContext | null = null;
  let theirs = false;
  const tweak: Partial<Record<PaletteName, { gain: number; semis: number }>> = {};
  const unlock = () => {
    if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
    ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(ctx.destination);
    fx.attach(ctx, out);
  };
  const play = (name: PaletteName, opts: PlayOpts = {}) => {
    unlock();
    const t = tweak[name];
    fx.play(name, { ...opts, ...(theirs || opts.theirs ? { theirs: true } : {}), gain: (opts.gain ?? 1) * (t?.gain ?? 1), semis: (opts.semis ?? 0) + (t?.semis ?? 0) });
  };
  const old = (name: PaletteName) => {
    const take = OLD_TAKE[name];
    if (take) void new Audio(new URL(`audio/sfx/${take}.mp3`, document.baseURI).href).play().catch(() => undefined);
  };
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', parent: HTMLElement = root): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    parent.append(e);
    return e;
  };
  const button = (label: string, fn: () => void, parent: HTMLElement = root) => { const b = el('button', label, parent); b.type = 'button'; b.addEventListener('click', fn); return b; };

  el('h1', 'FUTASAKU sound lab');
  el('p', 'Tap anything to hear it. The first tap switches audio on. iPhone: check the silent switch.');
  button('Close the lab', () => { root.remove(); style.remove(); });
  const side = button('My move', () => { theirs = !theirs; side.textContent = theirs ? "Opponent's move (duller, softer)" : 'My move'; side.setAttribute('aria-pressed', String(theirs)); });

  el('h2', 'Tile notes: card values 1 to 9');
  const notes = el('div');
  for (let v = 1; v <= 9; v++) button(String(v), () => play('land', { step: v - 1 }), notes);
  button('1 → 9', () => { unlock(); for (let v = 0; v < 9; v++) setTimeout(() => play('land', { step: v }), v * 330); }, notes);
  el('h2', 'A Bloom, a cut, a payout');
  const runs = el('div');
  button('Bloom of 5', () => { unlock(); for (let i = 0; i < 5; i++) setTimeout(() => play('bloomCard', { step: i }), i * 300); setTimeout(() => play('bloom'), 5 * 300 + 260); }, runs);
  button('Big cut', () => { unlock(); play('cutBig'); for (let i = 0; i < 5; i++) setTimeout(() => play('cutTick', { step: i }), 160 + i * 100); }, runs);
  button('Deal 7', () => { unlock(); for (let i = 0; i < 7; i++) setTimeout(() => play('dealCard', { gain: 0.78 + 0.22 * (i / 6) }), i * 80); }, runs);
  button('Deal 4', () => { unlock(); for (let i = 0; i < 4; i++) setTimeout(() => play('dealCard', { gain: 0.78 + 0.22 * (i / 3) }), i * 80); }, runs);
  button('Seeds payout', () => { unlock(); play('coins'); for (let i = 1; i <= 7; i++) setTimeout(() => play('seedTick', { step: i }), 260 + i * 90); }, runs);

  el('h2', 'A whole match, at the game\'s pace');
  const match = el('div');
  let timers: number[] = [];
  const stop = () => { timers.forEach((id) => clearTimeout(id)); timers = []; status.textContent = ''; };
  const status = el('p');
  for (const seed of [14, 7, 5]) {
    button(`Play match ${seed}`, () => {
      stop(); unlock();
      const m = fakeMatch(seed);
      status.textContent = `Match ${seed}: about ${Math.round(m.seconds)} s, ${m.cues.length} sounds.`;
      for (const c of m.cues) timers.push(window.setTimeout(() => play(c.name, { ...(c.step === undefined ? {} : { step: c.step }), ...(c.theirs ? { theirs: true } : {}) }), c.at * 1000));
    }, match);
  }
  button('Stop', stop, match);

  el('h2', 'Every sound');
  for (const name of Object.keys(PALETTE) as PaletteName[]) {
    const voice = PALETTE[name];
    const row = el('div');
    row.className = 'row';
    const label = el('div', '', row);
    el('b', name, label);
    el('small', `${voice.layer} · ${voice.file}${'also' in voice ? ` (+${voice.also.length} in rotation)` : ''}`, label);
    button('Play', () => play(name, 'pitch' in voice ? { step: 0 } : {}), row);
    const ab = button('Old', () => old(name), row);
    if (!OLD_TAKE[name]) ab.disabled = true;
    const slider = (what: 'gain' | 'semis', min: number, max: number, step: number, start: number, show: (v: number) => string) => {
      const line = el('label', '', row);
      line.className = 'sl';
      el('span', what === 'gain' ? 'Volume' : 'Pitch', line);
      const input = el('input', '', line);
      input.type = 'range'; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(start);
      const out = el('span', show(start), line);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        tweak[name] = { gain: 1, semis: 0, ...tweak[name], [what]: v };
        out.textContent = show(v);
      });
    };
    slider('gain', 0, 2, 0.05, 1, (v) => `${Math.round(v * 100)}%`);
    slider('semis', -12, 12, 1, 0, (v) => (v > 0 ? `+${v}` : String(v)));
  }
  el('h2', 'Send your changes back');
  const copied = el('p', 'Move the sliders until it sounds right, then copy and paste the result to whoever is mixing.');
  button('Copy settings', () => {
    const changed = Object.fromEntries(Object.entries(tweak).filter(([, t]) => t && (t.gain !== 1 || t.semis !== 0)));
    const text = JSON.stringify(changed);
    void navigator.clipboard?.writeText(text).then(() => { copied.textContent = `Copied: ${text}`; }, () => { copied.textContent = text; });
    if (!navigator.clipboard) copied.textContent = text;
  });
};
