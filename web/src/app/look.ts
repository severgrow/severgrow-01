// The look: applying the theme and materials to the page, the background spores, the splash, the
// terrarium and the logo. Moved out of main.ts unchanged and mounted where it used to run. `app`
// carries main.ts's functions and getters (setters where the look writes) for its live state; nothing
// here keeps a copy.
import type { State } from '../../../src/engine/index.js';
import { GAME_TITLE } from '../../../src/strings.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { splashPlan } from '../logic/candy.js';
import { MATERIAL_TOKENS, materialsOf } from '../logic/materials.js';
import type { MaterialLook } from '../logic/materials.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { cssVars, resolveColors } from '../logic/themes.js';
import type { Theme } from '../logic/themes.js';
import { mountPlanetLockup } from '../player/planet-lockup.js';
import type { BoardView } from '../ui/board.js';
import { warmPhotos } from '../ui/photo.js';
import type { Sound } from '../ui/sound.js';
import { $ } from './shared.js';

export type LookHooks = {
  readonly board: BoardView;
  readonly branding: typeof import("../player/branding.js") | null;
  lastAmbBoard: State['board'] | null;
  lastBoard: unknown;
  readonly look: () => MaterialLook;
  readonly render: () => void;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly sound: Sound;
  readonly theme: () => Theme;
};

export function mountLook(app: LookHooks) {
  const { board, branding, look, render, sound, theme } = app;

  // ---------- the look ----------

  function applyTheme() {
    const t = theme();
    const root = document.documentElement;
    root.dataset.theme = t.id;
    for (const [k, v] of Object.entries(cssVars(t))) root.style.setProperty(k, v);
    const mat = materialsOf(t.id);
    for (const k of MATERIAL_TOKENS) root.style.setProperty(`--m-${k}`, mat.colors[k]);
    const lk = look();
    root.style.setProperty('--m-intensity', String(lk.intensity));
    root.style.setProperty('--m-rim', String(lk.rim));
    root.classList.toggle('mat-textures', lk.textures);
    root.classList.toggle('mat-motion', lk.motion);
    if (lk.textures && !IS_FUTA04) warmPhotos();
    root.classList.toggle('large-text', app.settings.largeText);
    root.classList.toggle('reduce-motion', app.settings.reduceMotion);
    sound.setReduceMotion(app.settings.reduceMotion);
    // overhaul Part 3: the decorations, all behind one switch (and quiet with Reduce motion)
    root.classList.toggle('eye-candy', app.settings.eyeCandy);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolveColors(t).bg);
    drawSpores(t.style.spores && !app.settings.reduceMotion);
    sound.tune(t.style.soundBase, t.style.soundWave);
    drawGround();
    drawLogo();
    render();
  }

  /** The board's ground, drawn again from the match's own terrain. */
  function drawGround() {
    if (app.session) {
      const t = theme();
      board.setup(app.session.state.config, app.session.state.terrain, t.style, look(), t.id);
      app.lastAmbBoard = null;
    }
    app.lastBoard = null;
  }

  /** Seven faint spores at fixed, spread-out places (no randomness needed). */
  function drawSpores(on: boolean) {
    const box = $('spores');
    if (!on) return box.replaceChildren();
    if (box.childElementCount) return;
    for (let i = 0; i < 7; i++) {
      const m = document.createElement('i');
      m.style.left = `${(i * 37 + 9) % 100}%`;
      m.style.top = `${100 + ((i * 23) % 30)}%`;
      m.style.setProperty('--t', `${46 + ((i * 13) % 30)}s`);
      m.style.setProperty('--d', `${-((i * 11) % 40)}s`);
      box.appendChild(m);
    }
  }

  /**
   * Part 3 B: the opening splash: a vein grows from a root to a tile and the game's name appears.
   * Once per visit, about 1.6s, never blocks a tap (a tap ends it), still with Reduce motion.
   */
  function showSplash() {
    let shown = false;
    try {
      shown = sessionStorage.getItem('severgrow.splash') === '1';
      sessionStorage.setItem('severgrow.splash', '1');
    } catch {
      shown = true;
    }
    const plan = splashPlan({ reduceMotion: app.settings.reduceMotion, on: app.settings.eyeCandy, shownThisVisit: shown });
    if (!plan.show) return;
    const c = resolveColors(theme());
    const box = $('splash');
    box.innerHTML = `<svg viewBox="0 0 220 120" width="260" height="142" aria-hidden="true">
    <path class="sp-vein" d="M40 92 C 70 92, 80 50, 110 52 S 160 30, 182 30" stroke="${c.you}" stroke-width="5" stroke-linecap="round" fill="none" pathLength="100"/>
    <circle cx="40" cy="92" r="13" fill="${c.you}"/><circle cx="40" cy="92" r="6" fill="${c.bg}"/>
    <polygon class="sp-tile" points="182,16 194,23 194,37 182,44 170,37 170,23" fill="${c.you}"/>
  </svg><p class="sp-name">${GAME_TITLE}</p>`;
    box.classList.toggle('still', !plan.animated);
    box.style.setProperty('--sp-ms', `${plan.ms}ms`);
    box.hidden = false;
    const end = () => {
      box.classList.add('out');
      setTimeout(() => (box.hidden = true), 320);
      document.removeEventListener('pointerdown', end, true);
    };
    document.addEventListener('pointerdown', end, true);
    setTimeout(end, plan.ms);
  }

  /** Part 3 F: the menu's terrarium: a glass dome with a little living board inside (Eye candy). */
  function drawTerrarium() {
    const box = $('terrarium');
    if (!app.settings.eyeCandy) return box.replaceChildren();
    const c = resolveColors(theme());
    const hex = (x: number, y: number, r: number, fill: string, cls = '') => {
      const p = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
      }).join(' ');
      return `<polygon class="${cls}" points="${p}" fill="${fill}"/>`;
    };
    const tiles = [
      [86, 104, c.you, 'tr-moss'],
      [104, 104, c.you, 'tr-moss d1'],
      [95, 89, c.you, 'tr-moss d2'],
      [122, 104, c.bot, 'tr-lava'],
      [131, 89, c.bot, 'tr-lava d1'],
    ] as const;
    box.innerHTML = `<svg viewBox="0 0 220 140" width="220" height="140" aria-hidden="true">
    <ellipse cx="110" cy="122" rx="78" ry="10" fill="#000" opacity=".25"/>
    <path d="M36 118 Q36 22 110 22 Q184 22 184 118 Z" class="tr-glass"/>
    <rect x="30" y="112" width="160" height="12" rx="6" class="tr-base"/>
    ${tiles.map(([x, y, f, cls]) => hex(x, y, 9.5, f, cls)).join('')}
    <path d="M86 104 L95 89 L104 104" stroke="${c.you}" stroke-width="2" fill="none" opacity=".7"/>
    <defs><radialGradient id="tr-spore-soft">
      <stop offset="0%" stop-color="${c.text}" stop-opacity="1"/>
      <stop offset="42%" stop-color="${c.text}" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="${c.text}" stop-opacity="0"/>
    </radialGradient></defs>
    <circle class="tr-spore" cx="80" cy="70" r="2.8" fill="url(#tr-spore-soft)"/><circle class="tr-spore d1" cx="130" cy="60" r="2.3" fill="url(#tr-spore-soft)"/><circle class="tr-spore d2" cx="105" cy="48" r="2.1" fill="url(#tr-spore-soft)"/>
    <path d="M52 40 Q70 28 92 27" class="tr-shine"/>
  </svg>`;
  }

  function drawLogo() {
    // THE PLANET's menu: the kanji alone, locked to the wordmark's width (player/planet-lockup.ts).
    if (branding) { branding.drawLogo(FEATURES.planet); if (FEATURES.planet) mountPlanetLockup(); return; }
    drawTerrarium();
    const c = resolveColors(theme());
    $('logo').innerHTML = `<svg viewBox="0 0 120 84" width="132" height="92" aria-hidden="true">
    <g stroke="${c.you}" stroke-width="3" stroke-linecap="round" fill="none">
      <path d="M60 50 L34 30"/><path d="M60 50 L86 30"/><path d="M60 50 L60 74" stroke-dasharray="2 6"/>
    </g>
    <polygon points="32,12 43,18.5 43,31.5 32,38 21,31.5 21,18.5" fill="${c.you}"/>
    <polygon points="88,12 99,18.5 99,31.5 88,38 77,31.5 77,18.5" fill="${c.bot}"/>
    <circle cx="60" cy="50" r="12" fill="${c.you}"/><circle cx="60" cy="50" r="5.5" fill="${c.bg}"/>
  </svg>`;
  }

  // ---------- screens and sheets ----------
  return { applyTheme, drawGround, showSplash };
}
