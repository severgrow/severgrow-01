// CONTENT STUDIO — the page (open to everyone; loaded by web/content/entry.ts).
//
// THE WHOLE PAGE IS ONE MOVE (owner, 2026-12-10: "make 'generate clips' be the first visible thing, but
// lowkey - so it's easy to just tap and see what the engine does ... there's too much text"):
// tap Generate -> real clips are dealt, turn over and play -> tap one -> post it. Everything else
// (what to make, presets, the words to copy, the Planner) is folded away until it is wanted.
// NOTHING PLAYS WHILE ANYTHING LOADS, and what plays is warmed first (src/studio/smooth.ts).
// Everything shown is painted by `drawFrame` from a script built on real engine states.
import './studio.css';
import { loadLibrary } from './library.js';
import { drawCover, drawFrame, loadArt, warmSharedArt } from './render.js';
import { captureQueue } from './capture.js';
import type { StudioArt } from './render.js';
import { coverOf, exportClip, exportSupport } from './export.js';
import type { ExportResult, ExportSupport } from './export.js';
import { mixSound } from './audio.js';
import { preflight } from './preflight.js';
import { loadExtra, loadPageSounds, loadPrefs, loadSeen, loadState, saveExtra, savePageSounds, savePrefs, saveSeen, saveState } from './store.js';
import { mountPageSound } from './page-sound.js';
import { dealIn } from './deal.js';
import { warmClip } from './warm.js';
import { cardArtUrl } from '../ui/card-art.js';
import { dressAsCard, fanOut } from './format-cards.js';
import { mountGridPreview } from './grid-preview.js';
import { mountReel } from './reel.js';
import type { ReelClip, ReelMode } from './reel.js';
import { SHOWCASE_FORMATS, reelOrder } from '../../../src/studio/showcase.js';
import { choice, toggle } from './controls.js';
import { WORDMARK_URL } from '../player/branding.js';
import type { FinderReply, FinderRequest } from './finder.worker.js';
import { MIX_SAMPLE_RATE } from '../../../src/studio/loudness.js';
import type { Moment, MomentDifficulty } from '../../../src/studio/moments.js';
import { verifyMoment } from '../../../src/studio/moments.js';
import { FORMATS, FORMAT_INFO, FRAME, WIN_ENDING_FORMATS, buildAnswerScript, buildScript, hooksFor } from '../../../src/studio/script.js';
import { coverLines, coverMoment, coverSeries } from '../../../src/studio/cover.js';
import { EARNED_SETS, SETS_LIVE, clipSet, isClipSet } from '../../../src/studio/sets.js';
import type { ClipScript, FormatId } from '../../../src/studio/script.js';
import { SPEEDS, cleanSpeed, playedMs, scriptTime, soundAtSpeed } from '../../../src/studio/speed.js';
import {
  PLATFORMS, PLATFORM_NAME, acceptPlan, boardOf, chooseHook, freshMomentsFor, hookReport, logPost, markSeen, momentsFor, parseState, planWeek, recommend, removePost, roller, statsBy, unseenCount, usedMomentIds,
} from '../../../src/studio/planner.js';
import type { PlannedClip, Platform, StudioState } from '../../../src/studio/planner.js';
import { APP_NAME, bioLink, captionsEntry, postKit, sharePlan, sourceTagFor, wordsToCopy } from '../../../src/studio/postkit.js';
import { SHARE_APP, SHARE_TARGETS, UPLOAD_URL, shareLabel, shareStatus } from '../../../src/studio/share.js';
import type { ShareTarget, ShareView } from '../../../src/studio/share.js';
import type { PostKit } from '../../../src/studio/postkit.js';
import { botCheck, postingCalendar, runway, runwayLine } from '../../../src/studio/extras.js';
import { zipStore } from '../../../src/studio/zip.js';
import { COUNTS, STARTERS, describePrefs, recipeFromQuery, recipeQuery, removePreset, savePreset, wantsShowcase, withLast } from '../../../src/studio/prefs.js';
import type { PrefsBook, StudioPrefs } from '../../../src/studio/prefs.js';
import { DRAW_BUDGET, FRAME_MS, artToRelease, bigPlan, fallingBehind, galleryPlan, resting, slowerBig, slowerGallery } from '../../../src/studio/smooth.js';
import type { Rate } from '../../../src/studio/smooth.js';

export type StudioHooks = {
  /** New players by link tag in the last 7 days, read from the admin page's data (null: no admin sign-in on this device). */
  sources: (() => Promise<{ label: string; count: number }[] | null>) | null;
};

type Item = {
  clip: PlannedClip;
  moments: Moment[];
  script: ClipScript;
  kit: PostKit;
  art: StudioArt | null;
  canvas: HTMLCanvasElement;
  card: HTMLElement;
  selected: boolean;
  kept: boolean;
  reroll: number;
  /** A won clip ends on the planet (the board becomes a tile and lands there) unless this is off. */
  planetEnding: boolean;
  /** On screen now (it may play), and near the screen (its boards are photographed). */
  visible: boolean;
  near: boolean;
  /** Its boards could not be photographed: the card offers "Try again". */
  failed: boolean;
  /** When its photographs were last made or shown: the longest unseen are let go first. */
  seen: number;
  /** Where on the gallery's own clock this clip began. */
  t0: number;
};

type Child = Node | string | null | false | undefined;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | number> = {}, ...children: Child[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = String(v);
    else if (k === 'text') node.textContent = String(v);
    else if (typeof v === 'boolean') {
      if (v) node.setAttribute(k, '');
    } else node.setAttribute(k, String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
};
const kids = (...children: Child[]): (Node | string)[] => children.filter((c): c is Node | string => !!c);
// EVERY KEY IS THE GAME'S KEY (owner, 2026-12-09: "reusing systems, buttons, dark glass etc from the
// actual game"): `.btn` wears the live game's matte dark-glass key under `html.v075` (polish-075.css),
// and the one key that leads a moment (`primary`) wears the game's suggested-key glow (studio.css).
const button = (label: string, onClick: () => void, cls = ''): HTMLButtonElement => {
  const b = h('button', { type: 'button', class: `btn st-btn ${/\bprimary\b/.test(cls) ? '' : 'ghost '}${cls}`.trim(), text: label });
  b.addEventListener('click', onClick);
  return b;
};

const todayText = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const download = (name: string, data: Uint8Array | string, type: string): void => {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};

/** Can this browser hand a video file to another app (a phone's share sheet)? */
const canShareVideo = (): boolean => {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Uint8Array(8)], 'clip.mp4', { type: 'video/mp4' })] });
  } catch {
    return false;
  }
};

/** Can this browser hand a picture to another app (a phone's share sheet, where "Save Image" keeps it in the photos)? */
const canSharePicture = (): boolean => {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Uint8Array(8)], 'cover.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
};

const copyQuietly = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const copyText = async (text: string, from: HTMLElement): Promise<void> => {
  const was = from.textContent;
  try {
    await navigator.clipboard.writeText(text);
    from.textContent = 'Copied';
  } catch {
    const area = h('textarea', { class: 'st-copy-fallback' });
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    from.textContent = ok ? 'Copied' : 'Select and copy';
  }
  setTimeout(() => {
    from.textContent = was;
  }, 1400);
};

const csvCell = (text: string): string => `"${text.replace(/"/g, '""')}"`;

export const mountStudio = async (root: HTMLElement, hooks: StudioHooks): Promise<void> => {
  root.classList.add('studio');
  // The live game's finish from the first paint: the clip capture writes these two classes on the
  // page anyway when it draws its first board (capture.ts), and the page's keys are the game's keys.
  document.documentElement.classList.add('v075', 'test-typography-v2');
  const library = await loadLibrary();
  let extra = loadExtra();
  let state: StudioState = loadState();
  // NEW MOMENTS ON EVERY PRESS (owner, 2026-12-11: "the clips generate the same moments all the time -
  // make it very easy to refresh the moments for completely new scenarios"): what this device has
  // been shown, oldest first. Generate and "Another moment" deal around it (planner.ts).
  let shown: string[] = loadSeen();
  // EVERY PRESS IS ROLLED (owner, 2026-12-11: "they always should be random"): the planner is given a
  // new number each time and deals from it (src/studio/planner.ts, `roll`). The last one is kept for
  // the door, so a test can say which deal it was looking at.
  // (A test that must see the same deals every run sets `window.__studioRoll` before the page loads:
  // the rolls then come from that number, in order. Nothing else sets it.)
  let lastRoll = 0;
  const fixedRoll = (window as unknown as { __studioRoll?: unknown }).__studioRoll;
  const fixedRolls = typeof fixedRoll === 'number' ? roller(fixedRoll) : null;
  const newRoll = (): number => {
    let n = 0;
    if (fixedRolls) n = Math.floor(fixedRolls() * 0xffffffff);
    else {
      try {
        n = crypto.getRandomValues(new Uint32Array(1))[0]!;
      } catch {
        n = Math.floor(Math.random() * 0xffffffff);
      }
    }
    lastRoll = n >>> 0;
    return lastRoll;
  };
  const support: ExportSupport = await exportSupport();
  const pool = (): Moment[] => [...library.moments, ...extra.filter((m) => !library.moments.some((x) => x.id === m.id))];
  /** A moment by its id: one that can be dealt, or a retired one (a clip kept from an earlier library still opens). */
  const find = (id: string): Moment | undefined => pool().find((m) => m.id === id) ?? library.retired?.find((m) => m.id === id);
  const persist = (): void => {
    if (!saveState(state)) note('This browser is not saving the plan (storage is blocked). Use Export to keep it.');
  };

  // ---- shell ---------------------------------------------------------------------------------
  const status = h('p', { class: 'st-status', role: 'status' });
  // THE CLIP PANEL COVERS THE PAGE (owner, 2026-12-06: "taping export mp4 or share to TikTok doesn't
  // do anything"): every message used to land in the page's line, behind the open panel, so a tap
  // that started a minute of work showed nothing. While a clip is open its messages go to the line
  // at the foot of its own panel, beside the buttons that were tapped.
  const panelLine = h('p', { class: 'st-share-line', role: 'status' });
  let panelNote: { item: Item; text: string } | null = null;
  let noteTarget: Item | null = null;
  const note = (text: string): void => {
    if (noteTarget) {
      panelNote = { item: noteTarget, text };
      panelLine.textContent = text;
      return;
    }
    status.textContent = text;
  };
  // THE GAME'S SOUNDS ON THE PAGE (owner, 2026-12-09, idea 5): page-sound.ts; one key turns them off
  let pageSounds = loadPageSounds();
  const sounds = mountPageSound(root, () => pageSounds);
  const soundKey = h('button', { type: 'button', class: 'btn ghost st-btn small st-sound-key', 'aria-pressed': String(pageSounds), 'aria-label': 'Page sounds', title: 'The game\'s own sounds on this page', text: pageSounds ? 'Sound' : 'Muted' });
  const setPageSounds = (on: boolean): void => {
    pageSounds = on;
    savePageSounds(pageSounds);
    soundKey.textContent = pageSounds ? 'Sound' : 'Muted';
    soundKey.setAttribute('aria-pressed', String(pageSounds));
    paintStage();
  };
  soundKey.addEventListener('click', () => setPageSounds(!pageSounds));
  // "What is FUTASAKU?": the showcase reel, opening on How to Play (reel.ts, below)
  const whatKey = h('button', { type: 'button', class: 'btn ghost st-btn small st-what-key', 'aria-label': 'What is FUTASAKU?', title: 'What is FUTASAKU?' },
    h('span', { class: 'st-what-long', text: 'What is FUTASAKU?' }), h('span', { class: 'st-what-short', 'aria-hidden': 'true', text: '?' }));
  const tabMake = h('button', { type: 'button', class: 'seg-btn st-tab', role: 'tab', text: 'Clips' });
  const tabPlan = h('button', { type: 'button', class: 'seg-btn st-tab', role: 'tab', text: 'Planner' });
  tabMake.addEventListener('click', () => show('make'));
  tabPlan.addEventListener('click', () => show('plan'));
  // THE GAME'S OWN HEAD (owner, 2026-12-09: "very FUTASAKU"): the plain mark the game's menus use,
  // the menu's Besley wordmark and an engraved label, then the two places as one segmented key.
  const head = h('header', { class: 'st-head' },
    h('div', { class: 'st-title' },
      h('img', { class: 'st-mark', src: WORDMARK_URL, alt: '', width: 96, height: 30 }),
      h('div', {}, h('h1', { class: 'st-word', text: 'FUTASAKU' }), h('p', { class: 'st-kicker', text: 'Content Studio' }))),
    h('div', { class: 'st-head-keys' }, h('nav', { class: 'seg st-tabs', role: 'tablist', 'aria-label': 'Studio' }, tabMake, tabPlan), soundKey, whatKey),
  );
  const makeView = h('section', { class: 'st-view' });
  const planView = h('section', { class: 'st-view', hidden: true });
  const detail = h('section', { class: 'st-detail', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'One clip' });
  root.append(head, makeView, planView, detail);
  let placeStatus = (): void => {};
  const show = (which: 'make' | 'plan'): void => {
    makeView.hidden = which !== 'make';
    planView.hidden = which !== 'plan';
    tabMake.classList.toggle('on', which === 'make');
    tabPlan.classList.toggle('on', which === 'plan');
    tabMake.setAttribute('aria-selected', String(which === 'make'));
    tabPlan.setAttribute('aria-selected', String(which === 'plan'));
    if (which === 'plan') { planView.prepend(status); paintPlanner(); } else placeStatus();
    wake();
  };

  // ---- the gallery ---------------------------------------------------------------------------
  // A CLIP IS DEALT FACE DOWN, TURNS OVER, THEN PLAYS (owner, 2026-12-10: "ultra laggy at first. Make
  // it load intentionally to load it up until smooth 60 video"). Only the clips near the screen are
  // made: each one's boards are photographed and the clip is warmed (warm.ts) with nothing else
  // moving, then its cover shows. When the last of them is ready they all play. The rest are made as
  // they are scrolled to, and the ones longest out of sight are let go (src/studio/smooth.ts).
  let items: Item[] = [];
  const gallery = h('div', { class: 'st-gallery' });
  // WHAT TO DO HERE, IN THREE STEPS (owner, 2026-12-11: "the whole ui ux a bit confusing. make it more
  // clear"): shown where the clips will be, and gone as soon as there are clips.
  const steps = h('ol', { class: 'st-steps', 'aria-label': 'How it works' },
    // (a handful of words: the page still opens with almost none, the owner's rule of 2026-12-10)
    h('li', { text: 'Generate' }),
    h('li', { text: 'Tap a clip' }),
    h('li', { text: 'Share or save' }));
  const onScreen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const item = items.find((i) => i.card === e.target);
      if (item) item.visible = e.isIntersecting;
    }
    wake();
  });
  const nearScreen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const item = items.find((i) => i.card === e.target);
      if (item) item.near = e.isIntersecting;
    }
    void pump();
  }, { rootMargin: '360px 0px' });

  const PREVIEW_W = 270;
  const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Boards are being photographed for the gallery: nothing in it plays meanwhile. */
  let loading = false;
  /** The deal's flight: no board is photographed under it. */
  let dealt: Promise<void> = Promise.resolve();
  let seenCount = 0;
  /** What one preview frame costs on this device (ms), from the last clip warmed. */
  let galleryCost: number = DRAW_BUDGET[60];
  const paintCard = (item: Item, art: StudioArt): void => {
    const g = item.canvas.getContext('2d')!;
    const k = item.canvas.width / FRAME.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    drawCover(g, item.script, art);
  };
  const letGo = (): void => {
    const held = items.filter((i) => i.art).sort((x, y) => x.seen - y.seen);
    const drop = new Set(artToRelease(held.map((i) => i.clip.id), new Set(items.filter((i) => i.near).map((i) => i.clip.id))));
    for (const i of held) if (drop.has(i.clip.id) && i !== open) i.art = null;
  };
  // THE SAME CLIP IS NEVER PHOTOGRAPHED TWICE AT ONCE (owner, 2026-12-10): the gallery and the grid
  // preview both want a clip's small pictures; they share the one request.
  const smallJobs = new WeakMap<ClipScript, Promise<StudioArt>>();
  const smallArt = (item: Item): Promise<StudioArt> => {
    if (item.art) return Promise.resolve(item.art);
    const script = item.script;
    let job = smallJobs.get(script);
    if (!job) {
      const mine = loadArt(script, 640);
      job = mine;
      smallJobs.set(script, mine);
      const done = (): void => {
        if (smallJobs.get(script) === mine) smallJobs.delete(script);
      };
      mine.then(done, done);
    }
    return job;
  };
  const pump = async (): Promise<void> => {
    if (loading) return;
    loading = true;
    let done = 0;
    try {
      await dealt;
      for (;;) {
        // an opened clip (or the showcase) loads alone; the gallery goes on when it closes
        if (open || reel.isOpen) break;
        const waiting = items.filter((i) => i.near && !i.art && !i.failed);
        const item = waiting[0];
        if (!item) break;
        paintGenerate(`Dealing ${done + 1} of ${done + waiting.length}`);
        try {
          const art = await smallArt(item);
          if (!items.includes(item)) continue;
          const cost = await warmClip(item.script, art, item.canvas.width, () => items.includes(item));
          if (!items.includes(item)) continue;
          galleryCost = cost;
          item.art = art;
          item.seen = ++seenCount;
          item.t0 = galleryClock;
          paintCard(item, art);
          item.card.classList.add('ready');
          item.card.removeAttribute('aria-busy');
        } catch {
          item.failed = true;
          item.card.classList.add('failed');
          item.card.removeAttribute('aria-busy');
        }
        done++;
      }
    } finally {
      loading = false;
      paintGenerate();
      letGo();
      plan = null;
      wake();
    }
  };

  // A CARD READS LIKE THE GAME (owner, 2026-12-09): the format's name in the menu's serif, then its
  // number and facts engraved small, as the game prints its quiet labels.
  const tagsOf = (item: Item): string => [item.clip.id.toUpperCase(), item.clip.difficulty, item.script.endCard.win?.lost ? 'lost' : item.script.endCard.win ? 'won' : null, item.kept ? 'kept' : null].filter(Boolean).join(' · ');
  const paintLabel = (el: Element, item: Item): void => {
    el.replaceChildren(h('span', { class: 'st-card-name', text: FORMAT_INFO[item.clip.format].name }), h('span', { class: 'st-card-tags', text: tagsOf(item) }));
  };

  const makeItem = (clip: PlannedClip, moments: Moment[], kept: boolean): Item => {
    const script = buildScript(clip.format, moments, { number: clip.number, hookVariant: clip.hookVariant, set: clip.set ?? null });
    const canvas = h('canvas', { class: 'st-phone-screen', width: PREVIEW_W * 2, height: PREVIEW_W * 2 * (FRAME.h / FRAME.w) });
    const pick = h('input', { type: 'checkbox', class: 'st-pick', 'aria-label': `Select ${clip.id} for the ZIP` });
    const caption = h('p', { class: 'st-card-label' });
    // the phone is a real key (the keyboard and a screen reader can open a clip); face down it shows
    // the game's own card back, and the clip's picture comes over it when it is ready
    const openKey = h('button', { type: 'button', class: 'st-phone-open', 'aria-label': `Open ${clip.id.toUpperCase()}, ${FORMAT_INFO[clip.format].name}`, 'data-sound': 'none' }, canvas);
    openKey.style.setProperty('--st-back', `url("${cardArtUrl('back')}")`);
    const retry = button('Try again', () => {
      item.failed = false;
      card.classList.remove('failed');
      card.setAttribute('aria-busy', 'true');
      void pump();
    }, 'small st-retry');
    const card = h('article', { class: 'st-card', 'aria-busy': 'true' },
      h('div', { class: 'st-phone' }, openKey, retry, h('label', { class: 'st-pick-wrap', title: 'Select for the ZIP' }, pick)),
      h('div', { class: 'st-card-foot' }, h('div', { class: 'st-card-text' }, caption)),
    );
    const item: Item = { clip: { ...clip, hookText: script.hookText }, moments, script, kit: postKit(script), art: null, canvas, card, selected: false, kept, reroll: 0, planetEnding: true, visible: false, near: false, failed: false, seen: 0, t0: 0 };
    paintLabel(caption, item);
    pick.addEventListener('change', () => {
      item.selected = pick.checked;
      card.classList.toggle('picked', pick.checked);
      paintBatchBar();
    });
    openKey.addEventListener('click', () => {
      sounds.play('card');
      // while choosing clips for the ZIP a tap on a clip chooses it
      if (selecting) {
        pick.checked = !pick.checked;
        pick.dispatchEvent(new Event('change'));
        return;
      }
      openDetail(item);
    });
    onScreen.observe(card);
    nearScreen.observe(card);
    return item;
  };

  const refreshCard = (item: Item): void => {
    paintLabel(item.card.querySelector('.st-card-label')!, item);
  };

  const setItems = (next: Item[]): void => {
    for (const old of items) {
      if (next.includes(old)) continue;
      onScreen.unobserve(old.card);
      nearScreen.unobserve(old.card);
    }
    items = next;
    gallery.replaceChildren(...items.map((i) => i.card));
    paintBatchBar();
    plan = null;
    foot.hidden = items.length === 0;
    steps.hidden = items.length > 0;
    if (!loading) paintGenerate();
  };

  /** Keep a clip: it joins the plan and its series number is spent. */
  const keep = (item: Item): void => {
    if (item.kept) {
      state = acceptPlan(state, [item.clip]);
    } else {
      item.kept = true;
      state = acceptPlan(state, [item.clip]);
      refreshCard(item);
    }
    persist();
  };

  // THE SPEED every clip plays at, on the page and in the file (owner, 2026-12-03). The script is not
  // changed: the same clip is played faster or slower (src/studio/speed.ts).
  // THE SETTINGS ARE REMEMBERED (owner, 2026-12-09: "make the menu more flexible and more
  // customisable"): the page opens as it was left on this device, and a set of settings can be kept
  // under a name (src/studio/prefs.ts). Nothing here changes how a clip is built.
  let book: PrefsBook = loadPrefs(SETS_LIVE);
  // A RECIPE LINK (owner, 2026-12-09, idea 6): `?make=flip&n=3` opens the page set up so, on any device
  const linked = recipeFromQuery(location.search, SETS_LIVE);
  const start = linked ?? book.last;
  const speedSelect = choice('Speed', SPEEDS.map((sp) => ({ value: String(sp.value), text: `${sp.value}×`, title: sp.name })), String(start.speed));
  const speed = (): number => cleanSpeed(speedSelect.value);

  // THE SHOWCASE REEL (owner, 2026-12-09, ideas 4 and 8): reel.ts. Its clips are real clips, built as
  // the gallery builds them; they take no series number and are not kept in the plan.
  const reelClip = (format: FormatId, used: Set<string>): ReelClip | null => {
    const picks = momentsFor(format, pool(), used, 0, { won: format !== 'howto', exciting: true }) ?? momentsFor(format, pool(), used, 0, {});
    if (!picks) return null;
    for (const m of picks) used.add(m.id);
    return { script: buildScript(format, picks, { number: 1, hookVariant: 0, set: null }), label: FORMAT_INFO[format].name };
  };
  const reelClips = (mode: ReelMode): ReelClip[] => {
    const used = new Set<string>();
    if (mode === 'page' && items.length) {
      return reelOrder(items.map((i) => i.clip.format))
        .map((i) => (i < 0 ? reelClip('howto', used) : { script: items[i]!.script, label: FORMAT_INFO[items[i]!.clip.format].name }))
        .filter((c): c is ReelClip => !!c);
    }
    return SHOWCASE_FORMATS.map((f) => reelClip(f, used)).filter((c): c is ReelClip => !!c);
  };
  const reel = mountReel({
    clips: reelClips,
    // a showcase clip is warmed like any other before it plays, and the page learns its rate from it
    loadArt: async (script) => {
      const art = await loadArt(script, 1000);
      const cost = await warmClip(script, art, 720, () => reel.isOpen);
      bPlan = { ...bPlan, rate: bigPlan(cost).rate };
      return art;
    },
    onPlay: () => wake(),
    soundOn: () => pageSounds,
    setSound: (on) => setPageSounds(on),
    bed: () => bedOn(),
    melody: () => melodyOn(),
    score: () => scoreOn(),
    onOpen: () => {
      document.documentElement.classList.add('st-detail-open');
      wake();
    },
    onClose: () => {
      document.documentElement.classList.remove('st-detail-open');
      void pump();
      wake();
    },
  });
  root.append(reel.el);
  whatKey.addEventListener('click', () => reel.open('starter'));

  // ONE CLOCK, AND IT STOPS (owner, 2026-12-10: "smooth 60"; docs/VISUAL-CONVENTIONS.md: no idle
  // loops). It runs only while something is moving: the showcase, an opened clip that is playing, or
  // gallery clips on screen that are loaded, not resting and not waiting for a board. It plays at the
  // rate the device holds (src/studio/smooth.ts): 60 where a frame fits, 30 where it does not, and it
  // steps down by itself when frames come late. `wake()` starts it again; anything a person does wakes it.
  let clockOn = false;
  let lastPaint = 0;
  let lastInput = performance.now();
  /** The gallery's own clock (ms): it stands still while the gallery loads, rests or is covered. */
  let galleryClock = 0;
  let plan: { rate: Rate; cards: number; of: number } | null = null;
  let bPlan: { rate: Rate; width: 720 | 540 } = { rate: 60, width: 720 };
  const gaps: number[] = [];
  let gapsOf = '';
  const wake = (): void => {
    if (clockOn) return;
    clockOn = true;
    requestAnimationFrame(tick);
  };
  const galleryMoves = (now: number): boolean => !makeView.hidden && !loading && !reduced() && !resting(now, lastInput) && items.some((i) => i.visible && i.art);
  const tick = (now: number): void => {
    clockOn = false;
    if (document.hidden) {
      lastPaint = 0;
      return;
    }
    const mode = reel.isOpen ? 'reel' : open ? 'clip' : 'gallery';
    if (mode === 'gallery' && !galleryMoves(now)) {
      lastPaint = 0;
      return;
    }
    const showing = mode === 'gallery' ? items.filter((i) => i.visible && i.art) : [];
    if (mode === 'gallery' && (!plan || plan.of !== showing.length)) plan = { ...galleryPlan(galleryCost, showing.length), of: showing.length };
    const rate = mode === 'gallery' ? plan!.rate : bPlan.rate;
    // not this frame: a 120 Hz screen, or a device playing at 30
    if (lastPaint && now - lastPaint < FRAME_MS[rate] - 4) {
      wake();
      return;
    }
    const gap = lastPaint ? now - lastPaint : 0;
    const dt = Math.min(gap, 100);
    lastPaint = now;
    if (gapsOf !== mode) {
      gapsOf = mode;
      gaps.length = 0;
    }
    if (gap > 0 && gap < 400) gaps.push(gap);
    if (gaps.length > 120) gaps.splice(0, 60);
    if (mode === 'reel') {
      reel.paint(now);
      if (bPlan.rate === 60 && fallingBehind(gaps, rate)) {
        bPlan = { ...bPlan, rate: 30 };
        gaps.length = 0;
      }
      wake();
      return;
    }
    if (mode === 'clip') {
      paintDetail(dt);
      if (!clipReady || !playing || showCover) {
        lastPaint = 0;
        return;
      }
      if (fallingBehind(gaps, rate)) {
        const slower = slowerBig(bPlan);
        if (slower) setBigPlan(slower);
        gaps.length = 0;
      }
      wake();
      return;
    }
    galleryClock += dt;
    for (const item of showing.slice(0, plan!.cards)) {
      const span = playedMs(item.script, speed()) + (item.script.loop ? 0 : 700);
      const t = scriptTime(item.script, speed(), Math.max(0, galleryClock - item.t0) % span);
      const g = item.canvas.getContext('2d')!;
      const k = item.canvas.width / FRAME.w;
      g.setTransform(k, 0, 0, k, 0, 0);
      drawFrame(g, item.script, item.art!, t);
      item.seen = ++seenCount;
    }
    if (fallingBehind(gaps, rate)) {
      const slower = slowerGallery(plan!);
      if (slower) {
        plan = { ...slower, of: plan!.of };
        // (so a new count of clips on screen is planned from what this device really held)
        galleryCost = slower.rate === 30 && slower.cards === plan.of ? DRAW_BUDGET[60] / plan.of + 0.01 : DRAW_BUDGET[30] / slower.cards;
      }
      gaps.length = 0;
    }
    wake();
  };
  // anything a person does wakes the clock, and counts as a touch for the gallery's rest
  const touched = (): void => {
    lastInput = performance.now();
    wake();
  };
  for (const kind of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'input', 'click'] as const) root.addEventListener(kind, touched, { passive: true });
  root.addEventListener('scroll', touched, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });

  // ---- generate ------------------------------------------------------------------------------
  // WHAT TO MAKE, as the game's own choice keys (controls.ts): every format is one key, with the
  // thing it needs as its quiet line, so someone who has never seen the game can choose.
  const WEEK_HINT = 'A sensible mix for a week of posts.';
  const formatSelect = choice('Format', [{ value: 'week', text: 'Week mix', title: WEEK_HINT }, ...FORMATS.map((f) => ({ value: f, text: FORMAT_INFO[f].name, title: `Needs ${FORMAT_INFO[f].needs}.` }))], start.format, 'st-formats st-hand', dressAsCard);
  fanOut(formatSelect.el);
  const formatNote = h('p', { class: 'st-format-note' });
  const countSelect = choice('How many', COUNTS.map((n) => ({ value: String(n), text: String(n) })), String(start.count));
  const diffSelect = choice('Difficulty', ['any', 'easy', 'medium', 'hard'].map((d) => ({ value: d, text: d === 'any' ? 'Any' : `${d[0]!.toUpperCase()}${d.slice(1)}` })), start.difficulty);
  const fpsSelect = choice('Frames per second', [{ value: '30', text: '30 fps' }, { value: '60', text: '60 fps' }], String(start.fps));
  // how many moves a clip shows (owner, 2026-12-03): a week of one-move clips, of Two Turns, or of Three Turns
  const movesSelect = choice('Moves in a clip', [{ value: 'any', text: 'Any', title: 'Any number of moves' }, { value: '1', text: '1', title: '1 move' }, { value: '2', text: '2', title: '2 moves' }, { value: '3', text: '3', title: '3 moves' }], start.moves);
  const movesWanted = (): 1 | 2 | 3 | undefined => (movesSelect.value === '1' ? 1 : movesSelect.value === '2' ? 2 : movesSelect.value === '3' ? 3 : undefined);
  // the four switches, the Settings sheet's own rows
  // the quiet background notes: on unless the owner turns them off (a clip mixed without them is re-mixed)
  const bedRow = toggle('Background notes', '', start.bed);
  const bedBox = bedRow.input;
  const bedOn = (): boolean => bedBox.checked;
  // A MELODY over those notes (owner, 2026-12-11): one quiet lead, composed afresh for every clip
  // (src/studio/melody.ts), off until it is switched on
  const melodyRow = toggle('Melody', 'A quiet tune on top, new for every clip.', start.melody);
  const melodyBox = melodyRow.input;
  const melodyOn = (): boolean => melodyBox.checked;
  // THE FULL MUSIC (owner, 2026-12-12): the whole score of src/music in place of those two: more
  // instruments taking turns, a key change in the longer clips, a record's crackle and wobble
  const scoreRow = toggle('Full music', 'More instruments, key changes, a record\'s crackle. Replaces the two above.', start.score);
  const scoreBox = scoreRow.input;
  const scoreOn = (): boolean => scoreBox.checked;
  // won games first: their clips end on the planet (the board becomes a tile and lands there)
  const wonRow = toggle('Won games first', 'They end on the planet.', start.won);
  const wonBox = wonRow.input;
  // EXCITING MOVES ONLY, on unless the owner turns it off (owner, 2026-12-03: "a filter that will
  // narrow clips down to most exciting ones, so there's no wack weak moves on it -- unless they're
  // followed by a game changing move in either way"): see src/studio/excitement.ts
  const excitingRow = toggle('Exciting moves only', '', start.exciting);
  const excitingBox = excitingRow.input;
  // SHOW OFF THE EARNED SETS (owner, 2026-12-06, clip idea 4): every third clip of a series, you wear
  // Dune, Ocean or Void and the end card says at which level it is yours (src/studio/sets.ts).
  const setsRow = toggle('New sets', 'Every third clip wears Dune, Ocean or Void.', start.sets);
  const setsBox = setsRow.input;

  const current = (): StudioPrefs => ({
    format: formatSelect.value as StudioPrefs['format'],
    count: Number(countSelect.value),
    moves: movesSelect.value as StudioPrefs['moves'],
    difficulty: diffSelect.value as StudioPrefs['difficulty'],
    speed: speed(),
    fps: fpsSelect.value === '60' ? 60 : 30,
    bed: bedBox.checked,
    melody: melodyBox.checked,
    score: scoreBox.checked,
    won: wonBox.checked,
    exciting: excitingBox.checked,
    sets: setsBox.checked,
  });
  // GENERATE IS THE FIRST THING ON THE PAGE, AND QUIET (owner, 2026-12-10: "the first visible thing,
  // but lowkey - so it's easy to just tap and see what the engine does"): the game's plain key, no
  // glow, with what it will make in one line beside it and the recipe folded away under "Change".
  const generateKey = button('Generate', () => generate(), 'st-generate');
  const recipeLine = h('p', { class: 'st-recipe-line', 'aria-live': 'polite' });
  /** While boards are photographed the key says how far the deal is; otherwise what it will make. */
  const paintGenerate = (dealing?: string): void => {
    const n = Number(countSelect.value);
    // with clips on the page the key says what a press does now: NEW ones
    const words = `Generate ${n} ${items.length ? 'new ' : ''}clip${n === 1 ? '' : 's'}`;
    generateKey.textContent = dealing ?? words;
    againKey.textContent = words;
    if (dealing) generateKey.setAttribute('aria-busy', 'true');
    else generateKey.removeAttribute('aria-busy');
  };
  // AT THE FOOT OF THE CLIPS, THE SAME KEY AGAIN and how many moments are still unseen: on a phone
  // the first key is a long scroll away by then.
  const againKey = button('Generate', () => {
    // back to the top of the page, where the new clips are dealt from the first key
    root.scrollTo({ top: 0, behavior: 'auto' });
    generate();
  }, 'st-again');
  const leftLine = h('p', { class: 'st-left' });
  const startOver = button('Start over', () => {
    shown = [];
    saveSeen(shown);
    paintLeft();
    note('Every moment is back in the draw.');
  }, 'small st-start-over');
  const foot = h('div', { class: 'st-foot', hidden: true }, againKey, h('div', { class: 'st-foot-words' }, leftLine, startOver));
  const paintLeft = (): void => {
    const all = pool();
    const left = unseenCount(all, usedMomentIds(state), shown);
    leftLine.textContent = `Every press uses moments you have not seen: ${left} of ${all.length} left.`;
    startOver.hidden = shown.length === 0;
  };
  /** These moments have been on the page. */
  const sawMoments = (moments: readonly Moment[]): void => {
    shown = markSeen(shown, moments.map((m) => m.id));
    saveSeen(shown);
    paintLeft();
  };
  // the choices that do not apply are shown, but off: a week picks its own difficulty, and a single
  // format already says how many moves its clips show
  const paintRecipe = (): void => {
    const week = formatSelect.value === 'week';
    movesSelect.disabled = !week;
    diffSelect.disabled = week;
    formatNote.textContent = week ? WEEK_HINT : `Needs ${FORMAT_INFO[formatSelect.value as FormatId].needs}.`;
    const p = current();
    if (!loading) paintGenerate();
    // the count is on the key beside it
    recipeLine.replaceChildren(h('span', { class: 'st-recipe-label', text: 'Making' }), ` ${describePrefs(p).split(' · ').slice(1).join(' · ')}`);
    paintPresets();
  };
  const remember = (): void => {
    book = withLast(book, current());
    savePrefs(book);
    paintRecipe();
  };
  const apply = (p: StudioPrefs): void => {
    const speedWas = speed();
    formatSelect.value = p.format;
    countSelect.value = String(p.count);
    movesSelect.value = p.moves;
    diffSelect.value = p.difficulty;
    speedSelect.value = String(p.speed);
    fpsSelect.value = String(p.fps);
    bedBox.checked = p.bed;
    melodyBox.checked = p.melody;
    scoreBox.checked = p.score;
    wonBox.checked = p.won;
    excitingBox.checked = p.exciting;
    setsBox.checked = p.sets;
    if (speed() !== speedWas) for (const i of items) i.t0 = galleryClock;
    remember();
  };
  for (const c of [formatSelect, countSelect, movesSelect, diffSelect, fpsSelect]) c.onChange(remember);
  // how fast every clip plays, on the page and in the file (the same clip, only faster or slower)
  speedSelect.onChange(() => {
    for (const i of items) i.t0 = galleryClock;
    remember();
  });
  for (const box of [bedBox, melodyBox, scoreBox, wonBox, excitingBox, setsBox]) box.addEventListener('change', remember);

  // PRESETS: a few starting recipes, then the ones kept on this device under a name
  const presetRow = h('div', { class: 'st-presets', role: 'group', 'aria-label': 'Presets' });
  const presetName = h('input', { class: 'st-field st-preset-name', type: 'text', maxlength: 24, placeholder: 'Name these settings', 'aria-label': 'Preset name' });
  // the recipe as a link: the page's own address with these settings on it, nothing else
  const recipeLink = (): string => `${location.origin}${location.pathname}?${recipeQuery(current())}`;
  const linkKey = button('Copy recipe link', () => {
    void copyText(recipeLink(), linkKey);
    note('Link copied.');
  }, 'small st-link-key');
  const presetSave = h('form', { class: 'st-preset-save' }, presetName, h('button', { type: 'submit', class: 'btn ghost st-btn small', text: 'Save preset' }), linkKey);
  presetSave.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = presetName.value.trim();
    if (!name) {
      presetName.focus();
      return;
    }
    book = savePreset(book, name, current());
    savePrefs(book);
    presetName.value = '';
    note(`Saved "${name}" on this device.`);
    paintPresets();
  });
  const same = (a: StudioPrefs, b: StudioPrefs): boolean => JSON.stringify(a) === JSON.stringify(b);
  function paintPresets(): void {
    const now = current();
    const chip = (name: string, prefs: StudioPrefs, kept: boolean): HTMLElement => {
      const on = same(now, { ...prefs, sets: kept ? prefs.sets : now.sets, bed: kept ? prefs.bed : now.bed, melody: kept ? prefs.melody : now.melody, score: kept ? prefs.score : now.score, speed: kept ? prefs.speed : now.speed, fps: kept ? prefs.fps : now.fps });
      const use = h('button', { type: 'button', class: `btn ghost st-btn st-chip${on ? ' on' : ''}`, title: describePrefs(prefs), 'aria-pressed': String(on), text: name });
      // a starting recipe sets what to make; it keeps the owner's own sound, speed, frame rate and sets
      use.addEventListener('click', () => {
        apply(kept ? prefs : { ...prefs, sets: now.sets, bed: now.bed, melody: now.melody, score: now.score, speed: now.speed, fps: now.fps });
      });
      if (!kept) return use;
      const drop = h('button', { type: 'button', class: 'btn ghost st-btn st-chip-drop', 'aria-label': `Remove the preset ${name}`, text: '×' });
      drop.addEventListener('click', () => {
        book = removePreset(book, name);
        savePrefs(book);
        note(`Removed the preset "${name}".`);
        paintPresets();
      });
      return h('span', { class: 'st-chip-kept' }, use, drop);
    };
    presetRow.replaceChildren(...STARTERS.map((p) => chip(p.name, p.prefs, false)), ...book.presets.map((p) => chip(p.name, p.prefs, true)));
  }
  const generate = (): void => {
    const format = formatSelect.value as FormatId | 'week';
    const count = Number(countSelect.value);
    const difficulty = diffSelect.value === 'any' ? undefined : (diffSelect.value as MomentDifficulty);
    const keptItems = items.filter((i) => i.kept);
    const drafts: Item[] = [];
    const skipped: string[] = [];
    // a new press also moves to other boards than the clips it replaces
    const avoid = new Set(items.filter((i) => !i.kept).flatMap((i) => i.moments.map(boardOf)));
    let recycled = 0;
    if (format === 'week') {
      const moves = movesWanted();
      const o = { won: wonBox.checked, exciting: excitingBox.checked, sets: setsBox.checked, seen: shown, avoid, roll: newRoll() };
      const plan = planWeek(pool(), state, count, todayText(), moves ? { ...o, moves } : o);
      for (const clip of plan.clips) drafts.push(makeItem(clip, plan.moments.get(clip.id)!, false));
      skipped.push(...plan.skipped);
      recycled = plan.recycled;
    } else {
      const used = usedMomentIds(state);
      const boards = new Set<string>();
      let number = state.counters[format];
      const rand = roller(newRoll());
      for (let i = 0; i < count; i++) {
        const pick = freshMomentsFor(format, pool(), used, shown, 0, { boards, difficulty, tale: i, won: wonBox.checked, exciting: excitingBox.checked, avoid, rand });
        const picks = pick.moments;
        if (!picks) {
          skipped.push(excitingBox.checked ? `${FORMAT_INFO[format].name}: no unused exciting moment left (${FORMAT_INFO[format].needs}). Turn off "Exciting moves only", or find more moments.` : `${FORMAT_INFO[format].name}: no unused moment left (${FORMAT_INFO[format].needs}).`);
          break;
        }
        if (pick.recycled) recycled++;
        for (const m of picks) {
          used.add(m.id);
          boards.add(boardOf(m));
        }
        // the posting log chooses the hook line, as for a generated week (chooseHook)
        const hookVariant = chooseHook(state, format, hooksFor(format, picks), number).variant;
        const clip: PlannedClip = { id: `${FORMAT_INFO[format].code}${String(number).padStart(3, '0')}`, format, number, momentIds: picks.map((m) => m.id), hookVariant, hookText: '', difficulty: format === 'spot' || format === 'blitz' ? picks[0]!.difficulty : null, day: 0, made: todayText(), ...(setsBox.checked && clipSet(number) ? { set: clipSet(number)! } : {}) };
        drafts.push(makeItem(clip, picks, false));
        number++;
      }
    }
    setItems([...drafts, ...keptItems]);
    sawMoments(drafts.flatMap((d) => d.moments));
    // the new clips come into view when the open recipe has pushed them off the screen
    const top = tools.getBoundingClientRect().top;
    if (drafts.length && top > innerHeight * 0.55) tools.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    // they are dealt from the Generate key as the game deals a hand (deal.ts), face down; only then
    // are their boards photographed (the flight is never fought), and they turn over one by one
    if (drafts.length) {
      dealt = dealIn(drafts.map((d) => d.card), generateKey, sounds.play).then(() => sounds.play('done'));
      void pump();
    }
    // said plainly when the library ran out of unseen moments of a kind and showed old ones again
    const again = recycled ? ` ${recycled} ${recycled === 1 ? 'was' : 'were'} shown before: no other moment of that kind is left.` : '';
    note(skipped.length ? skipped.join(' ') : drafts.length ? `${drafts.length} new clip${drafts.length === 1 ? '' : 's'}. Tap one to watch, share or save.${again}` : '');
  };

  // ---- batch export --------------------------------------------------------------------------
  const batchBar = h('div', { class: 'st-batch' });
  const silentRow = toggle('Silent copies too', '', false);
  const answersRow = toggle('Answer clips too', '', false);
  const silentToo = silentRow.input;
  const answersToo = answersRow.input;
  let busy = false;
  let selecting = false;
  const selectAll = button('Select all', () => {
    const all = items.filter((i) => i.selected).length !== items.length;
    for (const i of items) {
      i.selected = all;
      (i.card.querySelector('.st-pick') as HTMLInputElement).checked = all;
      i.card.classList.toggle('picked', all);
    }
    paintBatchBar();
  }, 'small');
  // THE PROFILE GRID BEFORE POSTING (owner, 2026-12-09, idea 7): grid-preview.ts
  const gridPreview = mountGridPreview(() => document.documentElement.classList.remove('st-detail-open'));
  root.append(gridPreview.el);
  // PLAIN NAMES (owner, 2026-12-11): "Play all" was "Showcase", "Profile grid" was "Grid preview".
  const showKey = button('Play all', () => reel.open('page'), 'small st-show-key');
  const gridKey = button('Profile grid', () => {
    document.documentElement.classList.add('st-detail-open');
    gridPreview.open(items.map((i) => ({ id: i.clip.id, script: i.script, art: () => smallArt(i) })));
  }, 'small st-grid-key');
  // CHOOSING CLIPS FOR ONE ZIP IS A MODE (owner, 2026-12-11): every clip used to carry an unexplained
  // empty circle. The circles now show only after "Select"; there a tap on a clip chooses it, and the
  // bar at the foot says what to do. "Done" leaves and clears the choice.
  const selectKey = button('Select', () => setSelecting(!selecting), 'small st-select-key');
  selectKey.setAttribute('aria-pressed', 'false');
  const setSelecting = (on: boolean): void => {
    selecting = on;
    gallery.classList.toggle('selecting', on);
    selectKey.textContent = on ? 'Done' : 'Select';
    selectKey.classList.toggle('on', on);
    selectKey.setAttribute('aria-pressed', String(on));
    note(on ? 'Tap the clips you want in one ZIP file.' : '');
    if (!on) {
      for (const i of items) {
        i.selected = false;
        (i.card.querySelector('.st-pick') as HTMLInputElement).checked = false;
        i.card.classList.remove('picked');
      }
    }
    paintBatchBar();
  };
  const tools = h('div', { class: 'st-tools', hidden: true }, showKey, gridKey, selectKey);
  const batchMore = h('details', { class: 'st-more st-batch-more' }, h('summary', { text: 'Also put in the ZIP' }), h('div', { class: 'st-fold-body' }, silentRow.row, answersRow.row));
  const paintBatchBar = (): void => {
    const chosen = items.filter((i) => i.selected);
    selectAll.textContent = items.length && chosen.length === items.length ? 'Select none' : 'Select all';
    tools.hidden = items.length === 0;
    if (selecting && items.length === 0) {
      setSelecting(false);
      return;
    }
    // the bar is there only while choosing, so it never sits over the previews otherwise
    batchBar.hidden = !selecting;
    const go = button(chosen.length ? `Export ${chosen.length} as one ZIP` : 'Tap the clips to export', () => void exportBatch(chosen), 'primary');
    go.disabled = !support.video || busy || chosen.length === 0;
    // two keys in one row; the two rarer switches wait in a fold, so the bar stays low on a phone
    batchBar.replaceChildren(selectAll, go, batchMore);
  };

  const exportOne = async (script: ClipScript, silent: boolean, label: string, onProgress?: (fraction: number, what: string) => void): Promise<ExportResult> =>
    exportClip(script, { fps: Number(fpsSelect.value) === 60 ? 60 : 30, silent, bed: bedOn(), melody: melodyOn(), score: scoreOn(), speed: speed(), onProgress: onProgress ?? ((p, what) => note(`${label}: ${what} (${Math.round(p * 100)}%)`)) });

  // ---- share to TikTok or Instagram ------------------------------------------------------------
  // ONE VIDEO PER CLIP, made once and used by every button (owner, 2026-12-06: "rethink how to do it
  // smartly"). A browser opens its share sheet only straight from a tap, and making the video takes
  // longer than a tap lasts, so the first tap makes it (and copies the caption while the tap still
  // counts) and the second hands it over. The video is kept per clip and per setting (frame rate,
  // speed, background notes), so a change of speed makes a new one instead of sharing the old.
  type Made = { file: File; bytes: Uint8Array; sound: ExportResult['sound'] };
  const made = new WeakMap<ClipScript, Map<string, Made>>();
  const videoKey = (): string => `${Number(fpsSelect.value) === 60 ? 60 : 30}|${speed()}|${bedOn() ? 1 : 0}${melodyOn() ? 'm' : ''}${scoreOn() ? 's' : ''}`;
  const madeFor = (item: Item): Made | undefined => made.get(item.script)?.get(videoKey());
  /** The video being made now, for the buttons' progress. */
  let making: { item: Item; percent: number; step: string } | null = null;
  // EACH APP GETS ITS OWN WORDS (owner, 2026-12-06): a tap copies the words of the app that was
  // tapped ("Save video" copies TikTok's). Which app's words the clipboard holds is remembered per
  // clip, so a message never says "paste it" about the other app's caption.
  const captionCopied = new WeakMap<ClipScript, ShareTarget | null>();
  const copyWords = async (item: Item, target: ShareTarget | null): Promise<boolean> => {
    const ok = await copyQuietly(wordsToCopy(item.kit, target));
    if (ok) captionCopied.set(item.script, target);
    return ok;
  };
  /** True when the clipboard holds the words for this app (copied now, or by an earlier tap). */
  const holdsWordsFor = (item: Item, target: ShareTarget): boolean => captionCopied.get(item.script) === target;
  const shareButtons = new Map<ShareTarget, HTMLButtonElement>();
  let saveButton: HTMLButtonElement | null = null;

  const viewOf = (item: Item): ShareView => ({
    phase: making?.item === item ? 'making' : madeFor(item) ? 'ready' : 'idle',
    sheet: canShareVideo(),
    percent: making?.item === item ? making.percent : 0,
    ...(making?.item === item ? { step: making.step } : {}),
    copied: captionCopied.has(item.script),
    ...(captionCopied.get(item.script) ? { copiedApp: SHARE_APP[captionCopied.get(item.script)!] } : {}),
  });
  /** Progress, written straight into the open panel's buttons and line (no repaint per frame). */
  const showProgress = (item: Item): void => {
    if (open !== item) return;
    const view = viewOf(item);
    for (const [target, b] of shareButtons) b.textContent = shareLabel(target, view);
    if (saveButton) saveButton.textContent = view.phase === 'making' ? shareLabel('tiktok', view) : 'Save video';
    panelNote = null;
    panelLine.textContent = shareStatus(view);
  };

  const markPosted = (item: Item, platform: Platform): boolean => {
    keep(item);
    if (state.posts.some((p) => p.clipId === item.clip.id && p.platform === platform)) return false;
    state = logPost(state, { clipId: item.clip.id, platform, date: todayText(), views: 0, likes: 0, comments: 0, shares: 0, visits: 0 });
    persist();
    return true;
  };

  /** Make the clip's video (the first tap). The tap itself copies the caption, while it still counts. */
  const makeVideo = (item: Item, target: ShareTarget | null, then: (have: Made) => void): void => {
    if (busy) {
      note(making ? `Still making the video (${Math.round(making.percent)}%). Tap again when it is ready.` : 'Another export is running. Tap again when it has finished.');
      return;
    }
    if (!support.video) {
      note(support.reason);
      return;
    }
    void copyWords(item, target);
    const key = videoKey();
    busy = true;
    making = { item, percent: 0, step: 'starting' };
    showProgress(item);
    exportOne(item.script, false, item.clip.id, (p, what) => {
      if (making?.item !== item) return;
      making.percent = Math.round(p * 100);
      making.step = what;
      showProgress(item);
    })
      .then((out) => {
        const have: Made = { file: new File([out.mp4 as Uint8Array<ArrayBuffer>], `${item.clip.id}.mp4`, { type: 'video/mp4' }), bytes: out.mp4, sound: out.sound };
        const byKey = made.get(item.script) ?? new Map<string, Made>();
        byKey.set(key, have);
        made.set(item.script, byKey);
        keep(item);
        busy = false;
        making = null;
        then(have);
      })
      .catch((err: unknown) => {
        busy = false;
        making = null;
        note(`The video could not be made: ${err instanceof Error ? err.message : String(err)}`);
      })
      .finally(() => {
        if (open === item) paintSide(item);
      });
  };

  /** "Share to TikTok" / "Share to Instagram". */
  const share = (item: Item, target: ShareTarget): void => {
    const app = SHARE_APP[target];
    const have = madeFor(item);
    if (!have) {
      makeVideo(item, target, (ready) => {
        const plan = sharePlan(canShareVideo(), ready.sound);
        note(`${shareStatus({ ...viewOf(item), phase: 'ready' })}${plan.warning ? ` ${plan.warning}` : ''}`);
      });
      return;
    }
    // straight from the tap: the share sheet FIRST (a browser may refuse it after anything else has
    // used the tap), then the caption again as a second chance (the first tap already copied it)
    const plan = sharePlan(canShareVideo(), have.sound);
    if (plan.way === 'sheet') {
      const sharing = navigator.share({ files: [have.file] });
      const copying = copyWords(item, target);
      sharing
        .then(async () => {
          const copied = (await copying) || holdsWordsFor(item, target);
          const logged = markPosted(item, target);
          note(`Shared. ${copied ? `The caption for ${app} is copied: paste it there.` : `Copy the caption for ${app} from the post kit.`}${logged ? ` Logged as posted on ${app} today in the Planner.` : ''}`);
          if (open === item) paintSide(item);
        })
        .catch((err: unknown) => note(err instanceof Error && err.name === 'AbortError'
          ? 'Not shared: the share sheet was closed.'
          : `The share sheet did not open (${err instanceof Error ? err.message : String(err)}). "Save video" keeps it on this device, to post from there.`));
      return;
    }
    download(`${item.clip.id}.mp4`, have.bytes, 'video/mp4');
    window.open(UPLOAD_URL[target], '_blank', 'noopener');
    void copyWords(item, target).then((ok) => {
      const logged = markPosted(item, target);
      const where = target === 'ig' ? 'Instagram is open: press Create and drop the file in.' : `${app}'s upload page is open: drop the file in.`;
      note(`The video is saved and ${where} ${ok || holdsWordsFor(item, target) ? `The caption for ${app} is copied: paste it there.` : `Copy the caption for ${app} from the post kit.`}${logged ? ` Logged as posted on ${app} today in the Planner; remove it there if you do not post.` : ''}`);
      if (open === item) paintSide(item);
    });
  };

  /** "Save video": the same video, kept on this device (made first when it does not exist yet). */
  const saveVideo = (item: Item): void => {
    const save = (have: Made): void => {
      download(`${item.clip.id}.mp4`, have.bytes, 'video/mp4');
      note(`${item.clip.id}.mp4 is saved.${have.sound === 'wav' ? ' This browser could not put the sound inside it.' : ''}${canShareVideo() ? ' To keep it in your photos, use "Share now" and choose Save Video.' : ''}`);
    };
    const have = madeFor(item);
    if (have) save(have);
    else makeVideo(item, null, save);
  };

  const exportBatch = async (chosen: Item[]): Promise<void> => {
    if (busy || !chosen.length) return;
    busy = true;
    paintBatchBar();
    try {
      const files: { name: string; data: Uint8Array }[] = [];
      const lines: string[] = [];
      const rows: string[] = ['file,format,caption,hashtags,shorts_title,pinned_comment,answer_reply,link_tiktok,link_shorts,link_reels,for_tiktok,for_instagram,for_shorts'];
      for (const [n, item] of chosen.entries()) {
        const label = `Clip ${n + 1} of ${chosen.length} (${item.clip.id})`;
        const out = await exportOne(item.script, false, label);
        files.push({ name: `${item.clip.id}.mp4`, data: out.mp4 }, { name: `covers/${item.clip.id}.jpg`, data: out.cover }, { name: `covers/${item.clip.id}-3x4.jpg`, data: out.coverGrid });
        if (out.wav) files.push({ name: `sound/${item.clip.id}.wav`, data: out.wav });
        if (silentToo.checked) files.push({ name: `silent/${item.clip.id}-silent.mp4`, data: (await exportOne(item.script, true, `${label}, silent copy`)).mp4 });
        if (answersToo.checked && item.clip.format === 'spot') {
          const answer = await exportOne(buildAnswerScript(item.moments[0]!, item.clip.number), false, `${label}, answer clip`);
          files.push({ name: `answers/${item.clip.id}-answer.mp4`, data: answer.mp4 });
        }
        lines.push(captionsEntry(item.script, item.kit));
        const k = item.kit;
        rows.push([`${item.clip.id}.mp4`, FORMAT_INFO[item.clip.format].name, k.caption, k.hashtags.join(' '), k.title, k.pinnedComment, k.answerReply ?? '', k.links.tiktok, k.links.yt, k.links.ig, k.forApp.tiktok.full, k.forApp.ig.full, k.forApp.yt.full].map(csvCell).join(','));
        keep(item);
      }
      const text = new TextEncoder();
      files.push({ name: 'captions.txt', data: text.encode(`${lines.join('\n\n')}\n`) }, { name: 'captions.csv', data: text.encode(`${rows.join('\n')}\n`) });
      files.push({ name: 'posting-calendar.ics', data: text.encode(postingCalendar(chosen.map((i, n) => ({ clip: { ...i.clip, day: i.clip.day || n + 1 }, caption: i.kit.caption, hashtags: i.kit.hashtags, link: i.kit.links.tiktok })), todayText(), 18)) });
      const d = new Date();
      download(`futasaku-clips-${todayText()}.zip`, zipStore(files, { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() }), 'application/zip');
      note(`Done: ${chosen.length} clip${chosen.length === 1 ? '' : 's'} in one ZIP, with a cover picture each, captions.txt, captions.csv and a posting calendar.`);
    } catch (err) {
      note(`The export stopped: ${err instanceof Error ? err.message : String(err)}`);
    }
    busy = false;
    paintBatchBar();
  };

  // ---- fresh moments (the worker) ------------------------------------------------------------
  const runwayText = h('p', { class: 'st-runway' });
  const paintRunway = (): void => {
    runwayText.textContent = runwayLine(runway(pool(), state));
    paintLeft();
  };
  let worker: Worker | null = null;
  const findButton = button('Find fresh moments', () => {
    if (worker) {
      worker.terminate();
      worker = null;
      findButton.textContent = 'Find fresh moments';
      note('Stopped. What was found is kept.');
      return;
    }
    worker = new Worker(new URL('./finder.worker.ts', import.meta.url), { type: 'module' });
    const request: FinderRequest = { firstSeed: Math.floor(Math.random() * 0xffffffff) >>> 0, games: 40 };
    let found = 0;
    findButton.textContent = 'Stop finding';
    note('Playing 40 games in the background.');
    worker.onmessage = (event: MessageEvent<FinderReply>): void => {
      const reply = event.data;
      const fresh = reply.moments.filter((m) => verifyMoment(m).ok && !find(m.id));
      found += fresh.length;
      if (fresh.length) extra = saveExtra([...extra, ...fresh]);
      paintRunway();
      note(`Game ${reply.done} of ${reply.games}: ${found} new moments.`);
      if (reply.done >= reply.games) {
        worker?.terminate();
        worker = null;
        findButton.textContent = 'Find fresh moments';
        note(`Finished: ${found} new moments.`);
      }
    };
    worker.postMessage(request);
  }, 'small');

  // WHAT IT MAKES, FOLDED AWAY: one dark-glass panel under "Change". What to make and how many, the
  // four switches, the rarer choices, presets.
  const recipe = h('section', { id: 'st-recipe', class: 'st-controls st-recipe', 'aria-label': 'What to make', hidden: true },
    h('div', { class: 'st-group st-group-what' }, formatSelect.el, formatNote),
    h('div', { class: 'st-group' }, h('span', { class: 'st-label', text: 'How many' }), countSelect.el),
    h('div', { class: 'st-switches' }, excitingRow.row, wonRow.row, setsRow.row, bedRow.row, melodyRow.row, scoreRow.row),
    h('details', { class: 'st-more' }, h('summary', { text: 'More options' }),
      h('div', { class: 'st-more-grid' },
        h('div', { class: 'st-group' }, h('span', { class: 'st-label', text: 'Moves in a clip' }), movesSelect.el),
        h('div', { class: 'st-group' }, h('span', { class: 'st-label', text: 'Difficulty' }), diffSelect.el),
        h('div', { class: 'st-group' }, h('span', { class: 'st-label', text: 'Speed' }), speedSelect.el),
        h('div', { class: 'st-group' }, h('span', { class: 'st-label', text: 'Frame rate' }), fpsSelect.el))),
    h('div', { class: 'st-group st-group-presets' }, h('span', { class: 'st-label', text: 'Presets' }), presetRow, presetSave));
  const changeKey = h('button', { type: 'button', class: 'btn ghost st-btn small st-change-key', 'aria-expanded': 'false', 'aria-controls': 'st-recipe', text: 'Options' });
  changeKey.addEventListener('click', () => {
    recipe.hidden = !recipe.hidden;
    changeKey.setAttribute('aria-expanded', String(!recipe.hidden));
    changeKey.textContent = recipe.hidden ? 'Options' : 'Done';
    changeKey.classList.toggle('on', !recipe.hidden);
  });
  const startRow = h('div', { class: 'st-start' }, generateKey, h('div', { class: 'st-start-words' }, recipeLine, changeKey));
  placeStatus = () => startRow.after(status);
  makeView.append(...kids(
    startRow,
    status,
    recipe,
    // a browser that cannot make the video at all is told plainly (it can still browse and copy)
    !support.video ? h('p', { class: 'st-warn', text: support.reason }) : null,
    tools,
    steps,
    gallery,
    foot,
    batchBar,
  ));
  paintRecipe();
  if (linked) {
    // a link's recipe becomes this device's settings; the address keeps only what is not the recipe
    remember();
    const rest = new URLSearchParams(location.search);
    for (const k of ['make', 'n', 'moves', 'level', 'speed', 'fps', 'notes', 'won', 'exciting', 'sets']) rest.delete(k);
    history.replaceState(history.state, '', `${location.pathname}${rest.toString() ? `?${rest.toString()}` : ''}${location.hash}`);
  }
  // `?show`: straight into the showcase; with a recipe, How to Play and then the recipe's own clips
  const showOnLoad = wantsShowcase(location.search);

  // ---- the detail view -----------------------------------------------------------------------
  let open: Item | null = null;
  let bigArt: StudioArt | null = null;
  let playing = true;
  let clipTime = 0;
  let safeZones = false;
  /** The open clip is ready to play: its big boards photographed, the clip warmed, its sound mixed. */
  let clipReady = false;
  let prepRun = 0;
  /** The big preview shows the cover picture instead of the clip (a still: painted once, not per frame). */
  let showCover = false;
  let coverPainted: { script: ClipScript; art: StudioArt; lines: boolean } | null = null;
  /** Each clip's cover picture, made as soon as its panel is open, so one tap can hand it over. */
  const covers = new WeakMap<ClipScript, File>();
  let audio: AudioContext | null = null;
  let voice: AudioBufferSourceNode | null = null;
  let mixed: { script: ClipScript; buffer: AudioBuffer; lufs: number; peakDb: number; bed: boolean; melody: boolean; score: boolean; speed: number } | null = null;
  const big = h('canvas', { class: 'st-big', width: 720, height: 1280 });
  const scrub = h('input', { type: 'range', class: 'st-scrub', min: 0, max: 1000, value: 0, 'aria-label': 'Time in the clip' });
  const side = h('div', { class: 'st-side' });

  const stopVoice = (): void => {
    try {
      voice?.stop();
    } catch {
      /* already stopped */
    }
    voice = null;
  };
  const startVoice = (): void => {
    stopVoice();
    // ONE SOUND SWITCH for the whole page (owner, 2026-12-10, fewer things): the head's key, this
    // panel's and the showcase's are the same switch
    if (!pageSounds || !clipReady || !audio || !mixed || !open || mixed.script !== open.script || !playing || showCover) return;
    voice = audio.createBufferSource();
    voice.buffer = mixed.buffer;
    voice.connect(audio.destination);
    // (the mix is on the played clip's clock; `clipTime` is a moment of the script)
    voice.start(0, Math.min(mixed.buffer.duration - 0.01, clipTime / mixed.speed / 1000));
  };
  const ensureMix = async (item: Item): Promise<void> => {
    if (mixed?.script === item.script && mixed.bed === bedOn() && mixed.melody === melodyOn() && mixed.score === scoreOn() && mixed.speed === speed()) return;
    const withBed = bedOn();
    const withMelody = melodyOn();
    const withScore = scoreOn();
    const at = speed();
    const done = await mixSound(soundAtSpeed(item.script, at), { bed: withBed, melody: withMelody, score: withScore });
    const ctx = audio ?? new AudioContext({ sampleRate: MIX_SAMPLE_RATE });
    audio = ctx;
    const buffer = ctx.createBuffer(2, done.channels[0]!.length, MIX_SAMPLE_RATE);
    buffer.copyToChannel(done.channels[0] as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(done.channels[1] as Float32Array<ArrayBuffer>, 1);
    if (open === item) mixed = { script: item.script, buffer, lufs: done.lufs, peakDb: done.peakDb, bed: withBed, melody: withMelody, score: withScore, speed: at };
  };

  const paintDetail = (dt: number): void => {
    if (!open || !clipReady) return;
    const item = open;
    if (playing && !showCover) {
      clipTime += dt * speed();
      const span = item.script.durationMs + (item.script.loop ? 0 : 600 * speed());
      if (clipTime >= span) {
        clipTime = 0;
        startVoice();
      }
      scrub.value = String(Math.round((Math.min(clipTime, item.script.durationMs) / item.script.durationMs) * 1000));
    }
    const art = bigArt ?? item.art;
    if (!art) return;
    const g = big.getContext('2d')!;
    const k = big.width / FRAME.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (showCover) {
      if (coverPainted?.script === item.script && coverPainted.art === art && coverPainted.lines === safeZones) return;
      // ("Safe zones" on a cover draws what a profile grid keeps of it)
      drawCover(g, item.script, art, { safeZones });
      coverPainted = { script: item.script, art, lines: safeZones };
      return;
    }
    coverPainted = null;
    drawFrame(g, item.script, art, Math.min(clipTime, item.script.durationMs), { safeZones });
  };
  const setBigPlan = (next: { rate: Rate; width: 720 | 540 }): void => {
    bPlan = next;
    if (big.width === next.width) return;
    big.width = next.width;
    big.height = Math.round(next.width * (FRAME.h / FRAME.w));
    coverPainted = null;
  };

  // AN OPENED CLIP LOADS ON PURPOSE, THEN PLAYS (owner, 2026-12-10: "load it up until smooth 60
  // video"). Its cover shows at once, with a line of progress under it; behind that its boards are
  // photographed big, the clip is warmed at the size it plays at (warm.ts) and its sound is mixed.
  // Nothing moves meanwhile. Then it plays from its first frame, with its sound, at the rate this
  // device holds.
  const SOUND_WAIT_MS = 6000;
  const loadFill = h('span', { class: 'st-load-fill' });
  const loadBar = h('div', { class: 'st-load', role: 'progressbar', 'aria-label': 'Getting the clip ready', 'aria-valuemin': 0, 'aria-valuemax': 100 }, loadFill);
  const clipRetry = h('button', { type: 'button', class: 'btn ghost st-btn small st-clip-retry', hidden: true, text: 'Try again' });
  clipRetry.addEventListener('click', () => {
    if (open) void prepare(open);
  });
  const setLoad = (p: number): void => {
    loadFill.style.scale = `${p} 1`;
    loadBar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  };
  /** Who finds a puzzle clip's move (the bots are asked once per moment, inside the load, never while it plays). */
  const botFacts = new Map<string, ReturnType<typeof botCheck>>();
  const prepare = async (item: Item): Promise<void> => {
    const run = ++prepRun;
    const stale = (): boolean => run !== prepRun || open !== item;
    clipReady = false;
    stopVoice();
    detail.classList.remove('failed');
    clipRetry.hidden = true;
    detail.classList.add('loading');
    setLoad(0.06);
    const g = big.getContext('2d')!;
    const k = big.width / FRAME.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (item.art) drawCover(g, item.script, item.art);
    else {
      g.fillStyle = '#07080a';
      g.fillRect(0, 0, FRAME.w, FRAME.h);
    }
    if (pageSounds) {
      // (a browser that will not give a sound context still shows the clip: it plays silent)
      try {
        audio ??= new AudioContext({ sampleRate: MIX_SAMPLE_RATE });
        void audio.resume().catch(() => undefined);
      } catch {
        audio = null;
      }
    }
    // the sound is the slowest part (it is mixed on this thread), so its takes are fetched while the
    // pictures load; it is waited for at the end, so that nothing heavy is left to run under the clip
    const mix = pageSounds ? ensureMix(item).catch(() => undefined) : null;
    try {
      // (an opened clip goes before the previews that are waiting to be photographed: lane.ts)
      const art = await loadArt(item.script, 1300, { urgent: true });
      if (stale()) return;
      setLoad(0.5);
      const cost = await warmClip(item.script, art, 720, () => !stale(), (done, of) => setLoad(0.5 + 0.4 * (done / of)));
      if (stale()) return;
      bigArt = art;
      setBigPlan(bigPlan(cost));
      warmCover(item);
      const first = item.moments[0];
      if (first && (item.clip.format === 'spot' || item.clip.format === 'ab' || item.clip.format === 'blitz') && !botFacts.has(first.id)) botFacts.set(first.id, botCheck(first));
      if (mix) await Promise.race([mix, new Promise((r) => setTimeout(r, SOUND_WAIT_MS))]);
      if (stale()) return;
    } catch (err) {
      if (stale()) return;
      // A CLIP THAT DID NOT LOAD IS NOT PLAYED (owner, 2026-12-10: "sometimes the board is empty"):
      // it used to be marked ready all the same and played over whatever pictures were left. It now
      // stays on its cover, says why at the foot of the panel, and offers to try again.
      bigArt = null;
      playing = false;
      paintStage();
      detail.classList.remove('loading');
      detail.classList.add('failed');
      clipRetry.hidden = false;
      const was = noteTarget;
      noteTarget = item;
      note(`This clip did not load: ${err instanceof Error ? err.message : String(err)}. Tap "Try again".`);
      noteTarget = was;
      return;
    }
    setLoad(1);
    detail.classList.remove('loading');
    clipReady = true;
    clipTime = 0;
    playing = !reduced();
    lastPaint = 0;
    gaps.length = 0;
    paintSide(item);
    paintStage();
    startVoice();
    wake();
  };

  /** Make the open clip's cover picture ahead of the tap (a share sheet only opens straight from one). */
  const warmCover = (item: Item): void => {
    const script = item.script;
    const art = bigArt;
    if (!art || open !== item || covers.has(script)) return;
    void coverOf(script, art).then((jpg) => {
      covers.set(script, new File([jpg as Uint8Array<ArrayBuffer>], `${item.clip.id}-cover.jpg`, { type: 'image/jpeg' }));
    }).catch(() => undefined);
  };
  /** "Save cover picture": to the photos through the share sheet on a phone, a download elsewhere. */
  const saveCover = (item: Item): void => {
    const have = covers.get(item.script);
    const name = `${item.clip.id}-cover.jpg`;
    const keepFile = (file: File): void => {
      void file.arrayBuffer().then((b) => download(name, new Uint8Array(b), 'image/jpeg'));
      note(`${name} is saved. When you post, choose it as the cover.`);
    };
    if (!have) {
      const art = bigArt;
      if (!art) {
        note('The cover is still being drawn. Tap again in a moment.');
        return;
      }
      const script = item.script;
      void coverOf(script, art).then((jpg) => {
        const file = new File([jpg as Uint8Array<ArrayBuffer>], name, { type: 'image/jpeg' });
        covers.set(script, file);
        if (canSharePicture()) note('The cover is ready. Tap "Save cover picture" again to put it in your photos.');
        else keepFile(file);
      }).catch((err: unknown) => note(`The cover could not be made: ${err instanceof Error ? err.message : String(err)}`));
      return;
    }
    if (!canSharePicture()) {
      keepFile(have);
      return;
    }
    // straight from the tap, before anything else uses it
    navigator.share({ files: [have] })
      .then(() => note('Cover handed over. "Save Image" keeps it in your photos; when you post, choose it as the cover.'))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') note('Not saved: the share sheet was closed.');
        else keepFile(have);
      });
  };

  const rebuild = async (item: Item, reloadArt: boolean): Promise<void> => {
    item.script = buildScript(item.clip.format, item.moments, { number: item.clip.number, hookVariant: item.clip.hookVariant, planetEnding: item.planetEnding, set: item.clip.set ?? null });
    item.clip = { ...item.clip, hookText: item.script.hookText, momentIds: item.moments.map((m) => m.id), difficulty: item.clip.format === 'spot' || item.clip.format === 'blitz' ? item.moments[0]!.difficulty : null };
    item.kit = postKit(item.script);
    refreshCard(item);
    if (open === item) paintTitle(item);
    mixed = null;
    stopVoice();
    if (item.kept) keep(item);
    clipTime = 0;
    if (reloadArt) {
      // another moment: its boards are photographed afresh, big ones now, the gallery's once the panel closes
      item.art = null;
      bigArt = null;
      item.card.classList.remove('ready');
      item.card.setAttribute('aria-busy', 'true');
      if (open === item) {
        paintSide(item);
        await prepare(item);
      } else void pump();
      return;
    }
    if (item.art) paintCard(item, item.art);
    if (open === item) {
      warmCover(item);
      paintSide(item);
      if (pageSounds) void ensureMix(item).then(() => {
        startVoice();
        if (open === item) paintSide(item);
      }, () => undefined);
      wake();
    }
  };

  const copyRow = (label: string, text: string): HTMLElement => {
    const copy = button('Copy', () => void copyText(text, copy), 'small');
    return h('div', { class: 'st-kit-row' }, h('div', { class: 'st-kit-text' }, h('span', { class: 'st-kit-label', text: label }), h('p', { text })), copy);
  };

  // THE PANEL IS FOLDED (owner, 2026-12-10: "there's too much text. Simpler or less"): the clip, its
  // few keys and the share bar are always there; everything else is a fold, closed until wanted
  // (a fold remembers being opened while the page lives; the check opens by itself when a line is red).
  const foldOpen: Record<string, boolean> = { change: true };
  const fold = (id: string, title: string, ...children: Child[]): HTMLDetailsElement => {
    const d = h('details', { class: 'st-more st-fold', 'data-fold': id }, h('summary', { text: title }), h('div', { class: 'st-fold-body' }, ...children));
    d.open = foldOpen[id] ?? false;
    d.addEventListener('toggle', () => {
      foldOpen[id] = d.open;
    });
    return d;
  };

  // THE CLIP'S OWN KEYS, under it: play, sound, safe zones. Built once; `paintStage` writes their state.
  const playKey = button('Pause', () => togglePlay(), 'small st-play-key');
  const stageSound = button('Sound', () => {
    setPageSounds(!pageSounds);
    paintStage();
    if (!pageSounds) {
      stopVoice();
      return;
    }
    const item = open;
    if (!item) return;
    audio ??= new AudioContext({ sampleRate: MIX_SAMPLE_RATE });
    void audio.resume().catch(() => undefined);
    void ensureMix(item).then(() => {
      startVoice();
      if (open === item) paintSide(item);
    }, () => undefined);
  }, 'small st-clip-sound');
  stageSound.dataset.sound = 'none';
  const safeKey = button('Safe zones', () => {
    safeZones = !safeZones;
    paintStage();
  }, 'small st-safe-key');
  const paintStage = (): void => {
    playKey.textContent = playing ? 'Pause' : 'Play';
    stageSound.textContent = pageSounds ? 'Sound' : 'Muted';
    stageSound.setAttribute('aria-pressed', String(pageSounds));
    safeKey.classList.toggle('on', safeZones);
    safeKey.setAttribute('aria-pressed', String(safeZones));
  };
  /** Play or pause: the key, a tap on the clip itself, or the space bar. */
  const togglePlay = (): void => {
    if (!open || !clipReady) return;
    playing = !playing;
    paintStage();
    if (playing) startVoice();
    else stopVoice();
    wake();
  };

  const paintSide = (item: Item): void => {
    const hooks = hooksFor(item.clip.format, item.moments);
    const kit = item.kit;
    // (what the photographs' own self-check looked at: capture.ts, src/studio/shots.ts)
    const seen = (open === item && bigArt ? bigArt : item.art)?.scenes.reduce((n, sc) => ({ tiles: n.tiles + sc.checked.tiles, shots: n.shots + sc.checked.shots }), { tiles: 0, shots: 0 }) ?? null;
    const checks = preflight(item.script, item.moments, mixed?.script === item.script && mixed.speed === speed() ? mixed : null, speed(), seen);
    const allGood = checks.every((c) => c.ok);
    const coverButton = button(showCover ? 'Show the clip' : 'Show the cover', () => {
      showCover = !showCover;
      coverButton.textContent = showCover ? 'Show the clip' : 'Show the cover';
      coverButton.classList.toggle('on', showCover);
      if (showCover) stopVoice();
      else startVoice();
    }, showCover ? 'on' : '');
    const puzzle = item.clip.format === 'spot' || item.clip.format === 'ab' || item.clip.format === 'blitz';
    const found = puzzle ? botFacts.get(item.moments[0]!.id) : undefined;
    const fact = h('p', { class: 'st-fact' });
    if (found) {
      const mark = (ok: boolean): string => (ok ? 'finds it' : 'misses it');
      fact.append(h('span', { text: `Easy bot ${mark(found.easy)} · Medium bot ${mark(found.medium)} · Hard bot ${mark(found.hard)}.` }));
      if (found.line) {
        const copy = button('Copy', () => void copyText(found.line!, copy), 'small');
        fact.append(h('span', { class: 'st-fact-line', text: ` "${found.line}"` }), copy);
      }
    }
    const exportButton = (label: string, silent: boolean, answer: boolean): HTMLButtonElement => {
      const b = button(label, () => {
        if (busy) {
          note(making ? `Still making the video (${Math.round(making.percent)}%). Tap again when it is ready.` : 'Another export is running. Tap again when it has finished.');
          return;
        }
        if (!support.video) {
          note(support.reason);
          return;
        }
        busy = true;
        const script = answer ? buildAnswerScript(item.moments[0]!, item.clip.number) : item.script;
        const name = `${item.clip.id}${answer ? '-answer' : ''}${silent ? '-silent' : ''}`;
        exportOne(script, silent, name)
          .then((out) => {
            download(`${name}.mp4`, out.mp4, 'video/mp4');
            if (out.wav) download(`${name}.wav`, out.wav, 'audio/wav');
            if (!answer) keep(item);
            note(`${name}.mp4 saved.${out.sound === 'wav' ? ' The sound is in the WAV file beside it.' : ''}`);
          })
          .catch((err: unknown) => note(`The export stopped: ${err instanceof Error ? err.message : String(err)}`))
          .finally(() => {
            busy = false;
          });
      }, 'small');
      return b;
    };
    // THE SHARE BAR, at the foot of the panel under the thumb: one button per app, "Save video", and
    // the panel's own line, where every step and every message of this clip shows.
    const view = viewOf(item);
    shareButtons.clear();
    const shareRow = h('div', { class: 'st-share-row' });
    for (const target of SHARE_TARGETS) {
      const b = button(shareLabel(target, view), () => share(item, target), 'primary st-share');
      b.dataset.target = target;
      if (view.phase === 'ready') b.classList.add('ready');
      shareButtons.set(target, b);
      shareRow.append(b);
    }
    saveButton = button(view.phase === 'making' ? shareLabel('tiktok', view) : 'Save video', () => saveVideo(item), 'st-save');
    const postedOn = SHARE_TARGETS.filter((t) => state.posts.some((p) => p.clipId === item.clip.id && p.platform === t)).map((t) => SHARE_APP[t]);
    panelLine.textContent = panelNote?.item === item ? panelNote.text : !support.video ? support.reason : shareStatus(view);
    const shareBar = h('div', { class: 'st-sharebar' },
      shareRow,
      saveButton,
      panelLine,
      postedOn.length ? h('p', { class: 'st-hint', text: `Logged as posted on ${postedOn.join(' and ')}.` }) : null,
    );
    const facts = item.script.facts;
    const ending = !item.script.endCard.win ? null : item.script.endCard.win.lost ? 'a tile is lost on the planet' : 'ends on the planet';
    const wears = item.script.set ? `you wear ${EARNED_SETS.find((x) => x.id === item.script.set)!.name}` : null;
    side.replaceChildren(...kids(
      h('p', { class: 'st-side-facts', text: [facts.board, `score ${facts.scoreBefore.join(':')} → ${facts.scoreAfter.join(':')}`, `${(item.script.durationMs / 1000).toFixed(1)} s`, ending, wears].filter(Boolean).join(' · ') }),
      fold('change', 'Edit this clip',
        // every choice says what it is (owner, 2026-12-11: "a bit confusing. make it more clear")
        h('span', { class: 'st-label', text: 'Opening line' }),
        h('div', { class: 'st-hooks', role: 'group', 'aria-label': 'Opening line' }, ...hooks.map((lines, i) => {
          const b = button(lines.join(' '), () => {
            item.clip = { ...item.clip, hookVariant: i };
            void rebuild(item, false);
          }, i === item.script.hookVariant ? 'on' : '');
          return b;
        })),
        h('span', { class: 'st-label', text: 'Moment, speed, ending' }),
        h('div', { class: 'st-row' },
          // ANOTHER MOMENT: the same kind of clip from a game not shown before (it was "Re-roll the moment")
          button('Another moment', () => {
            item.reroll++;
            const used = usedMomentIds(state);
            for (const other of items) if (other !== item) for (const m of other.moments) used.add(m.id);
            const o = { exciting: excitingBox.checked, tale: item.reroll, avoid: new Set(item.moments.map(boardOf)), rand: roller(newRoll()) };
            const pick = freshMomentsFor(item.clip.format, pool(), used, markSeen(shown, item.moments.map((m) => m.id)), 0, item.clip.difficulty && item.clip.format === 'spot' ? { ...o, difficulty: item.clip.difficulty } : o);
            const picks = pick.moments;
            if (!picks || picks.every((m, i) => m.id === item.moments[i]?.id)) {
              note(excitingBox.checked ? 'No other exciting moment fits. Turn off "Exciting moves only", or find fresh moments in the Planner.' : 'No other moment fits. Find fresh moments in the Planner.');
              return;
            }
            item.moments = picks;
            sawMoments(picks);
            if (pick.recycled) note('Every moment of this kind has been shown, so this one comes round again.');
            void rebuild(item, true);
          }, 'small st-swap'),
          // the speed of every clip, here too: one tap steps to the next speed
          button(`Speed: ${SPEEDS.find((sp) => sp.value === speed())!.name}`, () => {
            const at = SPEEDS.findIndex((sp) => sp.value === speed());
            speedSelect.value = String(SPEEDS[(at + 1) % SPEEDS.length]!.value);
            remember();
            stopVoice();
            paintSide(item);
            if (pageSounds) void ensureMix(item).then(() => {
              startVoice();
              if (open === item) paintSide(item);
            }, () => undefined);
          }, speed() === 1 ? 'small' : 'small on'),
          // a won game ends on the planet, and so does a lost one (there the tile is taken); one tap
          // takes that ending off or puts it back
          (facts.wins || facts.loses) && WIN_ENDING_FORMATS.includes(item.clip.format) ? button(!item.planetEnding ? 'Ending: plain card' : facts.loses ? 'Ending: tile lost on the planet' : 'Ending: tile to the planet', () => {
            item.planetEnding = !item.planetEnding;
            void rebuild(item, false);
          }, item.planetEnding ? 'small on' : 'small') : null,
        ),
        // keeping: the clip stays when new ones are generated, and its moment is never dealt again
        h('div', { class: 'st-row' },
          item.kept
            ? h('p', { class: 'st-hint st-kept-note', text: 'Kept: it stays here when you generate new clips.' })
            : button('Keep this clip', () => {
              keep(item);
              paintSide(item);
              note(`${item.clip.id.toUpperCase()} is kept: it stays here when you generate new clips.`);
            }, 'small st-keep'))),
      (() => {
        // the check: one line when it is clear, open by itself when a line is red
        const d = fold('check', allGood ? 'Ready to post: all checks passed' : 'Before you post: look at the red line',
          h('p', { class: 'st-hint', text: `The move: ${facts.answer}.` }),
          h('ul', { class: 'st-checks' }, ...checks.map((c) => h('li', { class: c.ok ? 'ok' : 'bad' }, h('strong', { text: `${c.ok ? '✓' : '✗'} ${c.label}` }), h('span', { text: ` ${c.detail}` })))),
          mixed?.script === item.script ? null : h('p', { class: 'st-hint', text: 'With the sound on, its level is checked too.' }));
        if (!allGood) d.open = true;
        return d;
      })(),
      fold('cover', 'Cover picture',
        h('div', { class: 'st-row' }, coverButton, button('Save cover picture', () => saveCover(item), 'st-cover-save')),
        h('p', { class: 'st-hint st-cover-hint', text: 'Made for your profile grid. When you post, choose it under "Edit cover".' })),
      fold('words', 'Captions and links to copy',
        found ? fact : null,
        copyRow(`For ${APP_NAME.tiktok}: caption + hashtags`, kit.forApp.tiktok.full),
        copyRow(`For ${APP_NAME.tiktok}: pinned first comment`, kit.pinnedComment),
        copyRow(`For ${APP_NAME.ig}: caption + hashtags`, kit.forApp.ig.full),
        copyRow(`For ${APP_NAME.yt}: title`, kit.title),
        copyRow(`For ${APP_NAME.yt}: description`, kit.forApp.yt.full),
        kit.answerReply ? copyRow('Answer, to reply with later', kit.answerReply) : null,
        copyRow('Caption alone', kit.caption),
        copyRow('Hashtags alone', kit.hashtags.join(' ')),
        h('p', { class: 'st-hint', text: 'A link in a caption cannot be tapped. Put one in each profile, once:' }),
        ...PLATFORMS.map((p) => copyRow(`Profile link for ${PLATFORM_NAME[p]}`, bioLink(p))),
        ...PLATFORMS.map((p) => copyRow(`This clip's own link for ${PLATFORM_NAME[p]}`, kit.links[p]))),
      fold('files', 'More files',
        !support.video ? h('p', { class: 'st-warn', text: support.reason }) : null,
        h('div', { class: 'st-row' },
          exportButton('Silent copy', true, false),
          item.clip.format === 'spot' ? exportButton('Answer clip', false, true) : null),
        item.clip.format === 'spot' ? h('p', { class: 'st-hint', text: 'The answer clip is a short reply for when people ask.' }) : null,
        support.video && !support.aac ? h('p', { class: 'st-hint st-sound-note', text: support.reason }) : null),
      shareBar,
    ));
  };

  const openDetail = (item: Item): void => {
    const first = !open;
    open = item;
    noteTarget = item;
    if (panelNote?.item !== item) panelNote = null;
    bigArt = null;
    mixed = null;
    clipTime = 0;
    playing = true;
    showCover = false;
    coverPainted = null;
    scrub.value = '0';
    detail.hidden = false;
    document.documentElement.classList.add('st-detail-open');
    paintTitle(item);
    stepKeys.hidden = items.length < 2;
    paintSide(item);
    paintStage();
    // focus lands on Play, so Space pauses and Escape closes straight away
    if (first) playKey.focus({ preventScroll: true });
    void prepare(item);
  };
  const closeDetail = (): void => {
    const was = open;
    noteTarget = null;
    prepRun++;
    clipReady = false;
    detail.classList.remove('failed', 'loading');
    clipRetry.hidden = true;
    stopVoice();
    void audio?.suspend().catch(() => undefined);
    open = null;
    bigArt = null;
    detail.hidden = true;
    detail.classList.remove('loading');
    document.documentElement.classList.remove('st-detail-open');
    // back to where the person was, and the gallery goes on (a re-rolled clip is photographed now)
    was?.card.querySelector<HTMLElement>('.st-phone-open')?.focus({ preventScroll: true });
    void pump();
    wake();
  };
  /** The clip before or after this one, without closing the panel. */
  const step = (by: number): void => {
    if (!open || items.length < 2) return;
    const at = items.indexOf(open);
    openDetail(items[(at + by + items.length) % items.length]!);
  };
  scrub.addEventListener('input', () => {
    if (!open) return;
    clipTime = (Number(scrub.value) / 1000) * open.script.durationMs;
    startVoice();
  });
  big.addEventListener('click', () => togglePlay());
  const detailTitle = h('h2', { class: 'st-detail-title' });
  function paintTitle(item: Item): void {
    detailTitle.replaceChildren(FORMAT_INFO[item.clip.format].name, h('span', { class: 'st-detail-id', text: item.clip.id.toUpperCase() }));
  }
  const closeKey = button('Close', () => closeDetail(), 'small st-close');
  const stepKeys = h('div', { class: 'st-step-keys' },
    h('button', { type: 'button', class: 'btn ghost st-btn small st-step', 'aria-label': 'Previous clip', text: '‹' }),
    h('button', { type: 'button', class: 'btn ghost st-btn small st-step', 'aria-label': 'Next clip', text: '›' }));
  stepKeys.children[0]!.addEventListener('click', () => step(-1));
  stepKeys.children[1]!.addEventListener('click', () => step(1));
  detail.append(
    h('div', { class: 'st-detail-bar' }, detailTitle, h('div', { class: 'st-detail-keys' }, stepKeys, closeKey)),
    h('div', { class: 'st-stage' }, h('div', { class: 'st-phone big' }, big, loadBar, clipRetry), scrub, h('div', { class: 'st-stage-keys' }, playKey, stageSound, safeKey)),
    side);
  window.addEventListener('keydown', (e) => {
    if (!open || reel.isOpen || gridPreview.isOpen) return;
    const at = e.target as HTMLElement | null;
    if (e.key === 'Escape') {
      closeDetail();
      return;
    }
    if (at?.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ' && !at?.closest('button, summary, a')) {
      e.preventDefault();
      togglePlay();
    }
  });

  // ---- the planner ---------------------------------------------------------------------------
  const paintPlanner = (): void => {
    const kept = [...state.clips].reverse();
    const clipSelect = h('select', { class: 'st-field', 'aria-label': 'Clip' }, ...kept.map((c) => h('option', { value: c.id, text: `${c.id.toUpperCase()} · ${FORMAT_INFO[c.format].name}` })));
    const platformSelect = h('select', { class: 'st-field', 'aria-label': 'Platform' }, ...PLATFORMS.map((p) => h('option', { value: p, text: PLATFORM_NAME[p] })));
    const dateField = h('input', { type: 'date', class: 'st-field', value: todayText(), 'aria-label': 'Date posted' });
    const number = (label: string): HTMLInputElement => h('input', { type: 'number', class: 'st-field st-num', min: 0, step: 1, inputmode: 'numeric', placeholder: label, 'aria-label': label });
    const fields = { views: number('Views'), likes: number('Likes'), comments: number('Comments'), shares: number('Shares'), visits: number('Visits') };
    const fill = (clipId: string, platform: Platform): void => {
      const post = state.posts.find((p) => p.clipId === clipId && p.platform === platform);
      clipSelect.value = clipId;
      platformSelect.value = platform;
      if (post) dateField.value = post.date;
      for (const key of Object.keys(fields) as (keyof typeof fields)[]) fields[key].value = post ? String(post[key]) : '';
    };
    const table = (title: string, by: 'format' | 'hook' | 'difficulty'): HTMLElement => {
      const rows = statsBy(state, by);
      return h('div', { class: 'st-table-wrap' }, h('h3', { text: title }), rows.length
        ? h('table', { class: 'st-table' },
          h('thead', {}, h('tr', {}, ...['', 'Posts', 'Views', 'Likes /1k', 'Comments /1k', 'Shares /1k', 'Visits /1k'].map((t) => h('th', { text: t })))),
          h('tbody', {}, ...rows.map((r) => h('tr', {}, ...[r.label, r.posts, r.views.toLocaleString('en'), r.likeRate, r.commentRate, r.shareRate, r.visitRate].map((v) => h('td', { text: String(v) }))))))
        : h('p', { class: 'st-hint', text: 'Nothing logged yet.' }));
    };
    const importer = h('input', { type: 'file', accept: 'application/json,.json', class: 'st-file', 'aria-label': 'Import a plan file' });
    importer.addEventListener('change', () => {
      const file = importer.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        try {
          state = parseState(JSON.parse(text));
          persist();
          restoreKept();
          paintPlanner();
          note(`Imported: ${state.clips.length} clips and ${state.posts.length} log lines.`);
        } catch {
          note('That file is not a Content Studio plan.');
        }
      });
    });
    planView.replaceChildren(...kids(
      h('div', { class: 'st-panel st-working' }, h('h2', { text: "What's working" }), h('p', { class: 'st-recommend', text: recommend(state) }),
        // THE PLANNER LEARNS WHICH HOOKS WIN (owner, 2026-12-06): what it found, or how it gets there
        ...(hookReport(state).length
          ? hookReport(state).map((line) => h('p', { class: 'st-recommend st-hook-line', text: line }))
          : [h('p', { class: 'st-hint st-hook-line', text: 'Hook lines: each format tries its opening lines in turn. Once one clearly brings more visits, two of every three new clips open with it.' })])),
      h('div', { class: 'st-panel' }, h('h2', { text: 'Posting log' }),
        kept.length
          ? h('div', { class: 'st-log-form' }, clipSelect, platformSelect, dateField, ...Object.values(fields),
            button('Save', () => {
              const n = (f: HTMLInputElement): number => Math.max(0, Math.floor(Number(f.value) || 0));
              state = logPost(state, { clipId: clipSelect.value, platform: platformSelect.value as Platform, date: dateField.value || todayText(), views: n(fields.views), likes: n(fields.likes), comments: n(fields.comments), shares: n(fields.shares), visits: n(fields.visits) });
              persist();
              paintPlanner();
              note('Saved.');
            }, 'primary'))
          : h('p', { class: 'st-hint', text: 'Share or keep a clip first.' }),
        hooks.sources
          ? button('Fill in visits from the admin page', () => {
            void hooks.sources!().then((week) => {
              if (!week) {
                note('The admin page did not answer. Type the visits in by hand.');
                return;
              }
              let filled = 0;
              for (const post of state.posts) {
                const hit = week.find((s) => s.label === sourceTagFor(post.platform, post.clipId));
                if (hit) {
                  state = logPost(state, { ...post, visits: Math.max(post.visits, hit.count) });
                  filled++;
                }
              }
              persist();
              paintPlanner();
              note(filled ? `Filled in ${filled} log line${filled === 1 ? '' : 's'} with new players from the last 7 days.` : 'No new players from a clip link in the last 7 days.');
            });
          })
          : null,
        state.posts.length
          ? h('table', { class: 'st-table' },
            h('thead', {}, h('tr', {}, ...['Clip', 'Where', 'Date', 'Views', 'Likes', 'Comments', 'Shares', 'Visits', ''].map((t) => h('th', { text: t })))),
            h('tbody', {}, ...[...state.posts].reverse().map((p) => h('tr', {},
              ...[p.clipId.toUpperCase(), PLATFORM_NAME[p.platform], p.date, p.views, p.likes, p.comments, p.shares, p.visits].map((v) => h('td', { text: String(v) })),
              h('td', {}, button('Edit', () => fill(p.clipId, p.platform), 'small'), button('Remove', () => {
                state = removePost(state, p.clipId, p.platform);
                persist();
                paintPlanner();
              }, 'small'))))))
          : null),
      h('div', { class: 'st-panel' }, table('By format', 'format'), table('By hook line', 'hook'), table('By difficulty', 'difficulty')),
      // THE LIBRARY the clips come from, and more of it (moved here from the first screen, 2026-12-10)
      h('div', { class: 'st-panel st-library' }, h('h2', { text: 'Library' }),
        h('p', { class: 'st-hint st-library-line', text: `${pool().length} moments from ${library.games.toLocaleString('en')} games.` }),
        runwayText,
        h('div', { class: 'st-row' }, findButton)),
      h('div', { class: 'st-panel' }, h('h2', { text: 'Where this is kept' }),
        h('p', { class: 'st-hint', text: 'The plan and the log are saved in this browser on this device only. Export backs them up; Import loads them.' }),
        h('div', { class: 'st-row' }, button('Export the plan', () => download(`futasaku-content-plan-${todayText()}.json`, JSON.stringify(state, null, 1), 'application/json')), h('label', { class: 'st-btn st-import' }, h('span', { text: 'Import a plan' }), importer))),
    ));
  };

  /** Bring the kept clips back into the gallery (after a reload or an import). */
  const restoreKept = (): void => {
    const keptItems: Item[] = [];
    for (const clip of [...state.clips].reverse().slice(0, 28)) {
      const moments = clip.momentIds.map(find).filter((m): m is Moment => !!m);
      if (moments.length !== clip.momentIds.length) continue;
      try {
        keptItems.push(makeItem(clip, moments, true));
      } catch {
        /* a clip whose moment no longer fits its format is left out of the gallery, not the log */
      }
    }
    setItems(keptItems);
  };

  paintRunway();
  restoreKept();
  show('make');
  if (linked) note(`Opened with a shared recipe: ${describePrefs(current())}.`);
  // what every clip shares (cards, faces, grain, the planet) is made ready while the page is idle,
  // so the first tap on Generate does not pay for it
  const idle = (fn: () => void): void => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 600);
  };
  idle(() => void warmSharedArt());
  if (showOnLoad) {
    if (linked) generate();
    reel.open(linked ? 'page' : 'starter');
  }

  // ---- the command-line exporter's door (scripts/studio-export.ts drives this in headless Chromium)
  const files = new Map<string, Uint8Array>();
  type Spec = { format: FormatId; momentIds: string[]; number: number; hookVariant: number; fps?: 30 | 60; silent?: boolean; answer?: boolean; bed?: boolean; melody?: boolean; score?: boolean; planetEnding?: boolean; speed?: number; set?: string };
  (window as unknown as { __studio: unknown }).__studio = {
    ready: true,
    /** The page's own sounds and the showcase, for the browser suite. */
    page: () => ({
      plays: sounds.plays, soundStarted: sounds.started, reel: reel.now, reelOpen: reel.isOpen, gridOpen: gridPreview.isOpen,
      // the loading and the clock (src/studio/smooth.ts)
      loading, clockOn, gallery: { rate: plan?.rate ?? null, cards: plan?.cards ?? 0, clock: galleryClock, made: items.filter((i) => i.art).length, of: items.length },
      clip: { open: !!open, ready: clipReady, playing, rate: bPlan.rate, width: big.width, time: clipTime, failed: detail.classList.contains('failed') },
      photographs: captureQueue(),
      // new moments on every press: what is on the page, and how much of the library is still unseen
      moments: items.map((i) => ({ id: i.clip.id, kept: i.kept, moments: i.moments.map((m) => m.id), board: i.moments.map(boardOf) })),
      shown: shown.length, unseen: unseenCount(pool(), usedMomentIds(state), shown), selecting, roll: lastRoll,
    }),
    library: () => ({ moments: pool().length, games: library.games, found: library.foundTotal }),
    plan: (count: number, saved: unknown, today: string, o: { won?: boolean; moves?: 1 | 2 | 3; exciting?: boolean; sets?: boolean; roll?: number } = {}) => {
      const plan = planWeek(pool(), parseState(saved), count, today, o);
      return { clips: plan.clips, skipped: plan.skipped };
    },
    /** Only the cover picture of a clip (no video): `<id>.jpg` in the files, and what it shows. */
    cover: async (spec: Spec) => {
      const moments = spec.momentIds.map(find).filter((m): m is Moment => !!m);
      const script = buildScript(spec.format, moments, { number: spec.number, hookVariant: spec.hookVariant, planetEnding: spec.planetEnding !== false, set: isClipSet(spec.set) ? spec.set : null });
      files.set(`${script.id}.jpg`, await coverOf(script, await loadArt(script, 1800)));
      return { name: script.id, at: coverMoment(script), lines: coverLines(script), series: coverSeries(script) };
    },
    run: async (spec: Spec) => {
      const moments = spec.momentIds.map(find).filter((m): m is Moment => !!m);
      const script = spec.answer ? buildAnswerScript(moments[0]!, spec.number) : buildScript(spec.format, moments, { number: spec.number, hookVariant: spec.hookVariant, planetEnding: spec.planetEnding !== false, set: isClipSet(spec.set) ? spec.set : null });
      const at = cleanSpeed(spec.speed);
      const out = await exportClip(script, { fps: spec.fps ?? 30, silent: !!spec.silent, bed: spec.bed !== false, melody: spec.melody === true, score: spec.score === true, speed: at });
      const name = `${script.id}${spec.answer ? '-answer' : ''}${spec.silent ? '-silent' : ''}`;
      files.set(`${name}.mp4`, out.mp4);
      files.set(`${name}.jpg`, out.cover);
      files.set(`${name}-3x4.jpg`, out.coverGrid);
      if (out.wav) files.set(`${name}.wav`, out.wav);
      const checks = preflight(script, moments, out.lufs !== null && out.peakDb !== null ? { lufs: out.lufs, peakDb: out.peakDb } : null, at);
      return {
        name, frames: out.frames, fps: out.fps, sound: out.sound, lufs: out.lufs, peakDb: out.peakDb, durationMs: playedMs(script, at), speed: at, bytes: out.mp4.length,
        hook: script.hookText, facts: script.facts, kit: postKit(script), captions: captionsEntry(script), checks, sounds: script.sounds,
        files: [...files.keys()].filter((f) => f.startsWith(name)),
      };
    },
    size: (name: string) => files.get(name)?.length ?? 0,
    read: (name: string, offset: number, length: number) => {
      const part = files.get(name)?.subarray(offset, offset + length) ?? new Uint8Array(0);
      let text = '';
      for (let i = 0; i < part.length; i += 0x8000) text += String.fromCharCode(...part.subarray(i, i + 0x8000));
      return btoa(text);
    },
    drop: (name: string) => files.delete(name),
  };
};
