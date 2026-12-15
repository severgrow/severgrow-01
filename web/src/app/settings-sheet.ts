// The Settings sheet: the Tutorial tiles (Settings → Tutorial), the sheet's words, its scroll, the
// switches, sliders and segmented keys, and the Lab presets. Moved out of main.ts unchanged and
// mounted where it used to run. `app` carries main.ts's functions and getters (setters where the
// sheet writes) for its live state; nothing here keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { LESSON, SETTINGS, TUTORIAL_REPLAY } from '../../../src/strings.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { canBuzz } from '../juice-plus/native-haptics.js';
import { TUTORIAL_LEVEL_COUNT, tutorialLevels } from '../logic/campaign.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { CONFIRM_MODES } from '../logic/forecast.js';
import { LAB_CATEGORIES, LAB_PRESETS, withLabPreset } from '../logic/lab-presets.js';
import type { LabCategory, LabPreset } from '../logic/lab-presets.js';
import { DETAILS } from '../logic/materials.js';
import { EFFECTS, SPEEDS, saveableSettings, soundLevel } from '../logic/settings.js';
import type { Settings } from '../logic/settings.js';
import { THEMES, THEME_IDS } from '../logic/themes.js';
import { GLOW_SETTINGS } from '../logic/topglow.js';
import { showFader } from '../ui/fader.js';
import type { Sound } from '../ui/sound.js';
import { $, store } from './shared.js';
import { syncSeg } from '../ui/seg.js';

export type SettingsSheetHooks = {
  readonly applyTheme: () => void;
  readonly closeAllSheets: () => void;
  readonly fastForward: () => void;
  gameOverDismissed: boolean;
  readonly LAB_ACTIVE_KEY: "severgrow.lab.active.v1";
  readonly LAB_BASE_KEY: "severgrow.lab.base.v1";
  labActiveId: string | null;
  labBaseline: Settings | null;
  labCategory: LabCategory;
  readonly render: () => void;
  readonly saveSettings: () => boolean;
  settings: Settings;
  readonly sound: Sound;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
};

export function mountSettingsSheet(app: SettingsSheetHooks) {
  const {
    applyTheme, closeAllSheets, fastForward, LAB_ACTIVE_KEY, LAB_BASE_KEY, render, saveSettings, sound,
    startGame,
  } = app;

  // ---------- the Tutorial (Settings → Tutorial) ----------
  // Owner (2026-10-24): "the first 9 levels are replayable as 'Tutorial' - available in settings -
  // plays the levels 1-9 levels exactly like in campaing." So this is an ENTRY POINT to the same
  // CAMPAIGN_LEVELS, never a parallel copy: the tiles are built from `tutorialLevels()` (references to
  // the campaign's own level objects) and start through the same `startGame` seam with the level's own
  // seed, bot and config. The ONE difference is the flag: a tutorial match writes nothing.
  function renderTutorialSheet() {
    $('tutorial-title').textContent = TUTORIAL_REPLAY.title;
    $('tutorial-hint').textContent = TUTORIAL_REPLAY.hint;
    $('tutorial-levels').replaceChildren(
      ...tutorialLevels().map((level) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'campaign-tile';
        b.dataset.level = level.id;
        const num = document.createElement('span');
        num.className = 'ct-num';
        num.textContent = String(level.number).padStart(2, '0');
        b.append(num);
        // The lesson's short name (owner, 2026-11-01), from the ONE map in src/strings.ts. It sits
        // under the number inside the same 56px plate, so the row, the 44px target and the sheet's
        // shape do not change. Level 10 is the send-off, has no name, and is not in this list.
        const name = LESSON.names[level.number];
        if (name) {
          const label = document.createElement('span');
          label.className = 'ct-name';
          label.textContent = name;
          b.append(label);
        }
        b.setAttribute('aria-label', TUTORIAL_REPLAY.levelAria(level.number, name));
        b.addEventListener('click', () => {
          sound.unlock();
          startTutorialLevel(level);
        });
        return b;
      }),
    );
  }

  /**
   * Opens a campaign level AS A TUTORIAL REPLAY. No unlock check on purpose: the Tutorial is offered
   * from Settings at any progress, and it cannot move progress in either direction — the record and
   * the resume save are both left alone (progressAfterMatch / save), so there is nothing to protect
   * with the campaign's order rule. It is the same level object the campaign plays, untouched.
   */
  function startTutorialLevel(level: CampaignLevel) {
    if (level.number < 1 || level.number > TUTORIAL_LEVEL_COUNT) return;
    closeAllSheets();
    app.gameOverDismissed = true;
    void startGame(level.seed, level.botLevel, null, level, null, true);
  }

  /** Fills the Settings sheet's words from src/strings.ts (SETTINGS). The markup carries keys
   * (`data-copy`), never copy, so the screen can be re-organised in one place (src/strings.ts). */
  function applySettingsCopy() {
    for (const el of document.querySelectorAll<HTMLElement>('#sheet-settings [data-copy]')) {
      const value = SETTINGS[el.dataset.copy as keyof typeof SETTINGS];
      if (typeof value === 'string') el.textContent = value;
    }
  }

  /**
   * The Settings plate's honest bottom edge (owner, 2026-10-26: at 320x568 the last row was cut
   * through the middle with no cue). The fade and the visible scrollbar are shown only while there
   * is something below the fold — never over a sheet that actually fits, and never when the player
   * has reached the end. `sheet-settings .sheet-fade` in style.css does the painting.
   */
  let settingsScrollBound = false;
  function syncSettingsScroll(): void {
    const panel = $('sheet-settings');
    const body = panel.querySelector<HTMLElement>('.sheet-body');
    if (!body) return;
    const more = panel.scrollHeight - panel.clientHeight - panel.scrollTop > 2;
    panel.dataset.scroll = more ? '1' : '0';
  }
  function bindSettingsScroll(): void {
    if (settingsScrollBound) return;
    settingsScrollBound = true;
    const panel = $('sheet-settings');
    panel.addEventListener('scroll', syncSettingsScroll, { passive: true });
    window.addEventListener('resize', syncSettingsScroll, { passive: true });
    const body = panel.querySelector<HTMLElement>('.sheet-body');
    if (body && typeof ResizeObserver !== 'undefined') new ResizeObserver(syncSettingsScroll).observe(body);
  }

  function syncSettingsForm() {
    // The Tutorial entry exists only where campaign levels do (the product channels). Hidden, not
    // removed, so the legacy sheet keeps the shape it has always had.
    $('settings-tutorial').hidden = !FEATURES.campaign;
    // Phones whose browser cannot vibrate (all iPhones) get an honest label, not a dead switch.
    const vib = document.querySelector<HTMLInputElement>('[data-setting="vibration"]')!;
    vib.disabled = !canBuzz(); // juice-plus 1: an iPhone app with haptics can buzz too
    $('vibration-label').textContent = vib.disabled ? SETTINGS.vibrationOff : SETTINGS.vibration;
    // On the Futasaku channels a phone that cannot vibrate does not show the row at all (owner, 2026-10-23).
    $('vibration-row').hidden = IS_FUTA04 && vib.disabled;
    for (const input of document.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.checked = !!app.settings[input.dataset.setting as keyof Settings];
    }
    for (const input of document.querySelectorAll<HTMLInputElement>('[data-volume]')) input.value = String(app.settings[input.dataset.volume as 'sfxVolume' | 'musicVolume']);
    // (the Sound fader: the menu's sound key or another device may have changed it since)
    const soundFader = document.querySelector<HTMLInputElement>('#sound-fader');
    if (soundFader) showFader(soundFader, soundLevel(app.settings));
    segmented('speed-seg', SPEEDS, app.settings.speed, (sp) => (sp === 'skip' ? 'Off' : cap(sp)), (sp) => {
      app.settings.speed = sp;
      if (sp === 'skip') fastForward();
    });
    segmented('palette-seg', THEME_IDS, app.settings.palette, (id) => THEMES[id].name, (id) => {
      app.settings.palette = id;
      applyTheme();
    });
    segmented('effects-seg', EFFECTS, app.settings.effects, cap, (e) => {
      app.settings.effects = e;
      sound.setEffects(e);
    });
    segmented('detail-seg', DETAILS, app.settings.materialDetail, cap, (d) => {
      app.settings.materialDetail = d;
      applyTheme();
    });
    segmented('glow-seg', GLOW_SETTINGS, app.settings.topGlow, cap, (g) => {
      app.settings.topGlow = g;
      render();
    });
    // "Confirm moves" (overhaul item 8): Smart asks only for risky moves; low-risk moves play at once with Undo
    segmented('confirm-seg', CONFIRM_MODES, app.settings.confirmPolicy, (x) => (x === 'smart' ? 'Smart' : cap(x)), (x) => {
      app.settings.confirmPolicy = x;
    });
    renderSettingsLab();
    bindSettingsScroll();
    syncSettingsScroll();
  }

  /** The Lab edits existing settings only. Every recipe starts from the saved
   * pre-Lab setup, so trying several recipes never accumulates hidden changes. */
  function applyLab(preset: LabPreset) {
    if (!app.labBaseline) {
      app.labBaseline = { ...app.settings };
      store.set(LAB_BASE_KEY, JSON.stringify(saveableSettings(app.labBaseline)));
    }
    app.settings = { ...withLabPreset(app.labBaseline, preset), level: app.settings.level };
    app.labActiveId = preset.id;
    store.set(LAB_ACTIVE_KEY, preset.id);
    finishLabChange();
  }

  function restoreLab() {
    if (!app.labBaseline) return;
    app.settings = { ...app.labBaseline, level: app.settings.level };
    app.labBaseline = null;
    app.labActiveId = null;
    store.remove(LAB_BASE_KEY);
    store.remove(LAB_ACTIVE_KEY);
    finishLabChange();
    $('lab-surprise').focus();
  }

  function finishLabChange() {
    saveSettings();
    sound.enabled = app.settings.sound;
    sound.setEffects(app.settings.effects);
    sound.setReduceMotion(app.settings.reduceMotion);
    if (app.settings.sound || app.settings.music) sound.unlock();
    sound.setMix(app.settings);
    sound.setMusic(app.settings.music);
    applyTheme();
    syncSettingsForm();
  }

  function renderSettingsLab() {
    const section = $('settings-lab') as HTMLDetailsElement;
    if (!section.open) return;
    const categories = $('lab-categories');
    const cards = $('lab-cards');
    categories.replaceChildren(...LAB_CATEGORIES.map((category) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.labCategory = category.id;
      button.setAttribute('aria-pressed', String(app.labCategory === category.id));
      button.textContent = category.label;
      button.addEventListener('click', () => {
        app.labCategory = category.id;
        renderSettingsLab();
        categories.querySelector<HTMLButtonElement>(`[data-lab-category="${category.id}"]`)?.focus();
      });
      return button;
    }));
    const selected = LAB_PRESETS.filter((preset) => preset.category === app.labCategory);
    cards.setAttribute('aria-label', `${app.labCategory} experiments`);
    cards.replaceChildren(...selected.map((preset) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lab-card';
      button.dataset.labPreset = preset.id;
      const active = app.labActiveId === preset.id && Object.entries(preset.values).every(([key, value]) => app.settings[key as keyof Settings] === value);
      button.setAttribute('aria-pressed', String(active));
      const number = document.createElement('span');
      number.className = 'lab-card-number';
      number.textContent = String(LAB_PRESETS.indexOf(preset) + 1).padStart(2, '0');
      const copy = document.createElement('span');
      copy.className = 'lab-card-copy';
      const title = document.createElement('strong');
      title.textContent = preset.title;
      const note = document.createElement('small');
      note.textContent = preset.note;
      copy.append(title, note);
      const readout = document.createElement('span');
      readout.className = 'lab-card-readout';
      readout.textContent = preset.readout;
      button.append(number, copy, readout);
      button.addEventListener('click', () => {
        applyLab(preset);
        cards.querySelector<HTMLButtonElement>(`[data-lab-preset="${preset.id}"]`)?.focus();
      });
      return button;
    }));
    const active = LAB_PRESETS.find((preset) => preset.id === app.labActiveId);
    const matching = active && Object.entries(active.values).every(([key, value]) => app.settings[key as keyof Settings] === value);
    $('lab-status').textContent = !app.labBaseline ? 'Your current setup is untouched.' : matching ? `${active.title} is on. Your original setup is saved.` : 'Custom mix is on. Your original setup is saved.';
    ($<HTMLButtonElement>('lab-restore')).disabled = !app.labBaseline;
  }

  const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);

  /** A row of radio-like buttons for one setting; picking one saves and redraws the form. */
  function segmented<T extends string>(id: string, values: readonly T[], current: T, label: (v: T) => string, pick: (v: T) => void) {
    syncSeg($(id), values.map((val) => ({ value: val, text: label(val), on: current === val })), (val) => {
      pick(val as T);
      saveSettings();
      syncSettingsForm();
    });
  }
  return { syncSettingsForm, applyLab, renderSettingsLab, renderTutorialSheet, restoreLab, applySettingsCopy, finishLabChange };
}
