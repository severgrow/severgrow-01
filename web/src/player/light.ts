/**
 * ONE LIGHT contract for the cockpit's light.
 *
 * The display is the only emitter in the cockpit. Everything that catches its light
 * (the baked bloom around the dots, the legal-target rim, a hover catch, the lesson
 * pointer and the outcome light) reads the same six-tone vocabulary from here, and
 * every tone is `{ core, bloom, angle }`:
 *
 *   core  the lit-dot ink (identical to the glyph fill the LED painter draws)
 *   bloom a LOW-ALPHA tint of that ink, for rims/shadows/halos — never a fill colour
 *   angle the direction of the soft falloff, degrees clockwise from +x
 *
 * The active tone reaches CSS as `--light-core`, `--light-bloom`, `--light-angle` (and the
 * capped rest opacity `--light-bloom-op`). `publishLight` names the tone on <html> as
 * `data-light-tone`, and one generated rule (`lightToneCss`) gives its values to the parts of
 * the page that read the light (`LIGHT_SCOPES`); amber, the resting tone, sits on :root. It
 * writes only when the tone actually changes: the bloom must never re-bake or change strength
 * per frame.
 *
 * Ownership colours are never replaced. The light only ever adds a low-alpha rim on top
 * of the owner's own material. A top-rank tile's glow is NOT part of this contract: it
 * belongs to that tile (its rank and its owner's material) and must never follow the
 * display's tone, or every top tile would swing colour as the display talks.
 */
import type { LedTone } from './led-cells.js';

/** The six reachable light tones. `score` is a display mode, not a room colour. */
export type LightTone = Exclude<LedTone, 'score'>;

export type LightSpec = {
  core: string;
  bloom: string;
  angle: number;
  /** rest opacity of the baked bloom (never above `LIGHT_CAPS.bloomPeak`) */
  peak: number;
};

/** The one angle the whole light leans at: a touch clockwise, never sideways enough to smear. */
export const LIGHT_ANGLE = 22;

/* The bloom's rest strength. THREE owner passes have dimmed it, and each peak is the ORIGINAL
   value x 0.65 x 0.85 x 0.85 (= x 0.4696):
     2026-10-20  x 0.65  "the display glow is too strong right now, reduce its intensity by
                          around 35%"
     2026-10-21  x 0.85  "decrease its glow strength by 15%"
     2026-10-21  x 0.85  "decrease the strength of the casting glow of the display by another
                          15% of current strength"
   (.44->.207, .46->.216, .42->.197). The colour, the angle and the falloff shape are untouched,
   and the photosensitivity ceiling (`LIGHT_CAPS.bloomPeak`) is unchanged. */
export const LIGHT_TONES: Record<LightTone, LightSpec> = {
  amber: { core: '#f5d8a4', bloom: 'rgba(255,195,104,.30)', angle: LIGHT_ANGLE, peak: .207 },
  red: { core: '#e4705e', bloom: 'rgba(234,68,48,.32)', angle: LIGHT_ANGLE, peak: .216 },
  green: { core: '#a9d886', bloom: 'rgba(143,210,111,.28)', angle: LIGHT_ANGLE, peak: .207 },
  ivory: { core: '#f5ead1', bloom: 'rgba(255,233,182,.26)', angle: LIGHT_ANGLE, peak: .197 },
  pink: { core: '#edabc0', bloom: 'rgba(237,150,178,.26)', angle: LIGHT_ANGLE, peak: .197 },
  cyan: { core: '#a7d3d0', bloom: 'rgba(132,209,206,.24)', angle: LIGHT_ANGLE, peak: .197 },
};

/**
 * Hard caps from the owner's brief. Everything that animates light is checked against
 * these, in code and in `web/tests/light.test.ts`:
 *   - a flash is at most 60 ms and never more than 35% white;
 *   - the idle alarm blinks by switching the dots OFF for `alarmOffMs` of every `alarmMs` (owner,
 *     2026-10-22: "make it flash a bit more by using negative space"), 1 Hz, never a strobe;
 *   - the baked bloom's peak is capped;
 *   - a major event may catch the display's bezel, but only by an opacity step on the
 *     already-baked sprite, and never past the bloom cap.
 */
export const LIGHT_CAPS = {
  flashMs: 60,
  flashWhite: .35,
  alarmMs: 1000,
  alarmOffMs: 200,
  bloomPeak: .55,
  reflect: 1.18,
  /** how far the baked bloom reaches from a lit dot, in CSS px along the angle */
  reach: 52,
  /**
   * The light reaches this much further BELOW a lit dot than above it (owner, 2026-10-20:
   * "stretch it out a tiny bit more downwards - on to the undo and match intel buttons", then
   * again 2026-10-21: "tilt it even more downwards, less above the screen more on the buttons
   * below"). 1.25 was not enough, so the lower tail is now nearly twice the upper one: the bloom
   * plainly leans onto the keys beneath the display instead of haloing evenly.
   */
  reachDown: 1.9,
  /**
   * How much of the reach is kept ABOVE the dots (owner, 2026-10-21: "less above the screen"). The
   * upper side is trimmed, not removed, so the glow still starts at the glyphs rather than under
   * them.
   */
  reachUp: 0.8,
} as const;

/** The LED glyph inks. One map for the painter and the light, so they cannot drift. */
export const LED_INK: Record<LightTone, { fill: string; glow: string }> = {
  amber: { fill: LIGHT_TONES.amber.core, glow: 'rgba(255,195,104,.78)' },
  red: { fill: LIGHT_TONES.red.core, glow: 'rgba(234,68,48,.82)' },
  green: { fill: LIGHT_TONES.green.core, glow: 'rgba(143,210,111,.70)' },
  ivory: { fill: LIGHT_TONES.ivory.core, glow: 'rgba(255,233,182,.66)' },
  pink: { fill: LIGHT_TONES.pink.core, glow: 'rgba(237,150,178,.65)' },
  cyan: { fill: LIGHT_TONES.cyan.core, glow: 'rgba(132,209,206,.58)' },
};

const KNOWN = LIGHT_TONES as Record<string, LightSpec | undefined>;

/** Any tone (including `score`, which borrows amber) as its light tone, never unknown. */
export const toneFor = (tone: LedTone | string): LightTone =>
  (tone === 'score' ? 'amber' : (KNOWN[tone] ? tone : 'amber')) as LightTone;

/** The contract for a tone. An unrecognised tone falls back to amber rather than throwing mid-frame. */
export const lightTone = (tone: LedTone | string): LightSpec => LIGHT_TONES[toneFor(tone)];

/**
 * The baked bloom's alpha as a function of normalised distance from a lit dot (0 at the
 * dot, 1 at the edge of the reach). A 1.5-power falloff: a bright core with a long, gently
 * fading tail that still reaches zero exactly at the edge. Strictly monotonic, so the
 * sprite never draws a ring, and shallow enough at the rim that the last step is invisible.
 */
export const bloomProfile = (t: number): number => {
  if (!(t > 0)) return 1;
  if (t >= 1) return 0;
  return Math.pow(1 - t, 1.5);
};

/**
 * WHERE THE LIGHT IS READ. A custom property written on <html> is inherited by every element, so a
 * tone change there made Chrome recompute the style of the WHOLE page (measured on a Grow at 4x CPU:
 * a 652-element pass of 37-52 ms, twice per Grow and four times per throw and the opponent's turn).
 * Only these parts read the light; each is small, and the tone's values are given to them alone:
 *   #smart-led-bloom        the display's baked bloom (its rest, its alarm blink, its bezel catch)
 *   #match-chat-toggle      the chat key's lit icon
 *   #smart-context          the Match Intel key's lit ring
 *   .l-over, .l-draw        the board's legal targets and the Bloom being painted
 *   #futa04-outcome-light   the outcome's wash
 *   #tutorial-focus         the lesson's pointer
 *   #sheet-menu             the pause menu's lead keys
 *   .world-grid, .world-key the Planet's keys
 *   .dw-key                 the desk window's keys (their hover and lit backlight)
 * Each is one id or class (so Chrome re-checks just those elements when the tone changes). A rule
 * that reads `--light-*` anywhere else would stay amber during a beat: web/tests/light-scope.test.ts
 * reads every stylesheet and fails on one.
 */
export const LIGHT_SCOPES = [
  '#smart-led-bloom', '#match-chat-toggle', '#smart-context', '.l-over', '.l-draw', '#futa04-outcome-light', '#tutorial-focus',
  '#sheet-menu', '.world-grid', '.world-key', '.dw-key',
] as const;

const declarations = (spec: LightSpec): string =>
  `--light-core:${spec.core};--light-bloom:${spec.bloom};--light-angle:${spec.angle}deg;--light-bloom-op:${spec.peak};`;

/** The light as CSS: amber at rest on :root, every other tone on the lit parts only. */
export const lightToneCss = (): string =>
  [
    `:root{${declarations(LIGHT_TONES.amber)}}`,
    ...(Object.keys(LIGHT_TONES) as LightTone[]).filter((tone) => tone !== 'amber')
      .map((tone) => `html[data-light-tone='${tone}'] :is(${LIGHT_SCOPES.join(',')}){${declarations(LIGHT_TONES[tone])}}`),
  ].join('\n');

const SHEET_ID = 'light-tones';

let published: LightTone | null = null;
/** The tone the DISPLAY owns. An outcome may borrow the room for its beat, then hand it back. */
let displayTone: LightTone = 'amber';

/**
 * Publish the active tone. Called when the display's mode (or an outcome) changes — never per
 * frame. The rule above is added with the first tone. Returns the contract it published.
 */
export function publishLight(tone: LedTone | string): LightSpec {
  const key = toneFor(tone);
  const spec = LIGHT_TONES[key];
  if (published !== key && typeof document !== 'undefined') {
    if (!document.getElementById(SHEET_ID)) {
      const sheet = document.createElement('style');
      sheet.id = SHEET_ID;
      sheet.textContent = lightToneCss();
      document.head.append(sheet);
    }
    document.documentElement.setAttribute('data-light-tone', key);
  }
  published = key;
  return spec;
}

/** The display's own tone: remembered so a borrowed outcome tone can be handed back. */
export function publishDisplayLight(tone: LedTone | string): LightSpec {
  displayTone = toneFor(tone);
  return publishLight(displayTone);
}

/** Hand the room back to the display after an outcome beat. One write, not a loop. */
export const restoreDisplayLight = (): LightSpec => publishLight(displayTone);

/** The tone currently published (amber until the display says otherwise). */
export const activeLightTone = (): LightTone => published ?? 'amber';

/** The contract currently published, for canvas work that cannot read CSS variables. */
export const activeLight = (): LightSpec => LIGHT_TONES[activeLightTone()];

/** Test-only reset, so a suite can start from a known publication. */
export const resetLightForTests = () => { published = null; displayTone = 'amber'; };
