// Futa04 presentation only. The existing guide, effects and danger warning still supply every
// word; prompts float over the map and disappear as soon as a move begins. No layout row.
import { IS_FUTA04 } from '../channel.js';

type Notice = { node: HTMLElement; priority: 'routine' | 'major'; text: string };

export const INFORMATION_CSS = `
.futa04-information .game {
  grid-template-rows: var(--hud-h, 48px) var(--race-h, 0px) minmax(0, 1fr);
}
.futa04-information .game > .play { grid-row: 3; }
.futa04-information-blocked #futa04-information-rail,
.futa04-information-blocked #step-cue { visibility: hidden; }
/* Long Bloom labels must stay inside their existing desktop message/control column. */
.futa04-information[data-layout='side'] .table-row > .moves { flex-wrap: wrap; align-content: center; gap: 4px; }
.futa04-information[data-layout='side'] .table-row > .moves > .btn { max-width: 100%; white-space: normal; line-height: 1.15; }
.futa04-information #turn-pill,
.futa04-information #edge-wash,
.futa04-information #idle-tip { display: none !important; }
.futa04-information #futa04-information-rail {
  position: absolute;
  inset: 6px 8px auto;
  z-index: 6;
  box-sizing: border-box;
  min-width: 0;
  height: 28px;
  pointer-events: none;
}
.futa04-information #step-cue { display:none !important; }
/* A playable card is lit by its glow, never by a line (owner, 2026-11-14: no contour on a card).
   This is the fallback before the deck's own card stylesheet is injected; the step rules in
   smart-cockpit.ts carry the real per-suit light. */
.futa04-information .dock .hand .card.playable {
  border-color: transparent;
  box-shadow: 0 0 7px color-mix(in srgb, var(--c-accent) 16%, transparent);
}
.futa04-information .dock .hand .card.futa04-bloom-card {
  border-color: transparent;
  box-shadow: 0 0 10px color-mix(in srgb, var(--c-accent) 28%, transparent), inset 0 0 7px color-mix(in srgb, var(--c-accent) 8%, transparent);
}
/* Picked toward a Bloom (or in the Bloom being painted): the Bloom's own aqua, as on the board.
   The #hand id is load-bearing, not decoration: the lifted-card rule in cards.ts (five classes,
   on the card-art-ready lifted card, injected LATER) and the generic Grow edge light below both
   outrank a class-only selector, so this rule silently lost the border and the glow and a selected
   Bloom looked exactly like any playable card. An id beats any number of classes, and the Grow
   edge light excludes this class explicitly. */
html.futa04-information #hand .card.futa04-bloom-pick {
  /* No border line (owner, 2026-11-14: "never do the contour frame when selected"): the aqua glow
     alone marks the pick, and it wraps the printed card (player/cards.ts). */
  border-color: transparent;
  box-shadow: 0 0 3px rgba(143, 211, 201, 0.48), 0 0 12px 2px rgba(143, 211, 201, 0.28);
}
.futa04-information .dock .hand.waiting .card {
  opacity: .46 !important;
  filter: grayscale(.85) brightness(.72) !important;
  box-shadow: none !important;
  transition: opacity calc(var(--dur-quick) * var(--anim,1)) ease-out, filter calc(var(--dur-quick) * var(--anim,1)) ease-out, translate var(--dur-quick) var(--ease-settle) !important;
}
.futa04-information #moves .futa04-skip {
  color: var(--c-muted); background: transparent; border: 1px solid var(--c-line);
  opacity: .6; text-decoration: none;
}
.futa04-information #moves .futa04-skip:hover,
.futa04-information #moves .futa04-skip:focus-visible { opacity: 1; }
.futa04-information .futa04-combination { display: inline-flex; align-items: center; gap: 2px; }
.futa04-information .futa04-mini-card {
  display: grid; place-items: center; width: 14px; height: 28px; border: 1px solid currentColor;
  border-radius: 4px; font-size: 10px; line-height: 1; padding: 2px; box-sizing: border-box;
}
.futa04-information .futa04-mini-card .c-num { font-size: 10px; padding: 0; }
.futa04-information .futa04-mini-card .c-suit svg { width: 10px; height: 10px; }
.futa04-information .futa04-combination .s0 { color: var(--c-moss); }
.futa04-information .futa04-combination .s1 { color: var(--c-ash); }
.futa04-information .futa04-combination .s2 { color: var(--c-dew); }
.futa04-information .futa04-combination .s3 { color: var(--c-ember); }
.futa04-information #moves .kind { min-height: 44px; padding: 4px 7px; }
.futa04-information #moves .bloom-toggle::after { content: '⌄'; margin-left: 4px; }
.futa04-information[data-thumb] .dock .table-row > .moves {
  flex-direction: row; flex-wrap: nowrap; align-items: center; gap: 4px;
}
.futa04-information[data-thumb] .dock .table-row > .moves .btn {
  width: auto; max-width: none; min-width: 44px; min-height: 44px;
  margin: 0; padding: 4px 7px; flex: 0 0 auto;
}
.futa04-information #moves .futa04-compact-control { width: 44px; padding: 6px; }
.futa04-information #moves .futa04-compact-control svg { width: 22px; height: 22px; }
.futa04-information #moves .bloom-toggle.futa04-compact-control::after { display: none; }

/* Skip spans exactly the bulb + ordering controls; Bloom has its own remaining column. */
.futa04-information { --futa04-tool-size: 28px; --futa04-tool-gap: 16px; }
.futa04-information[data-thumb] { --futa04-tool-size: 44px; --futa04-tool-gap: 4px; }
.futa04-information .dock .table-row > .moves:is(:has(.futa04-skip), :has(.kind)) {
  display: grid; grid-template-columns: minmax(44px, 1fr) repeat(2, var(--futa04-tool-size));
  grid-template-rows: 44px; gap: var(--futa04-tool-gap); align-items: center;
}
.futa04-information[data-thumb='left'] .dock .table-row > .moves:is(:has(.futa04-skip), :has(.kind)) { grid-template-columns: repeat(3, var(--futa04-tool-size)); justify-content: start; }
.futa04-information .dock .table-row > .moves > .kind { grid-column: 1; grid-row: 1; max-width: 100%; width: auto; justify-self: center; }
.futa04-information .dock .table-row > .moves > .futa04-skip {
  grid-column: 2 / 4; grid-row: 1; width: 100%; min-width: 0; max-width: none;
  height: var(--futa04-tool-size) !important; min-height: var(--futa04-tool-size) !important; margin: 0; padding: 0 6px;
  position: relative; box-sizing: border-box;
}
.futa04-information:not([data-thumb]) .dock .table-row { grid-template-rows: 0 44px 28px minmax(20px, 1fr); row-gap: 4px; }
.futa04-information:not([data-thumb]) .dock .table-row > .moves { grid-row: 2; }
.futa04-information:not([data-thumb]) #futa04-actions { grid-row: 3; justify-content: flex-end; }
.futa04-information:not([data-thumb]) #moves > .futa04-skip::after { content:''; position:absolute; inset:-8px; }
.futa04-information #moves .bloom-options { max-height: min(50dvh, 320px); overflow-y: auto; }
.futa04-information .futa04-combination { max-width:100%; }
.futa04-information .futa04-mini-card { flex-shrink: 1; min-width: 8px; padding-inline: 0; }
.futa04-information .pile-label { display: none; }
.futa04-information #deck.coach-glow { box-shadow: none; }
.futa04-information #discard.futa04-bloom-draw .pile-top { border-color: transparent; }
/* Picked for the Throw: 1.2x, not the old 1.31x. With the bigger 72pt phone card the end of the
   fan at 1.31x pushed its rotated corner ~4px off the screen edge (futa04-critical measures every
   hand card's box inside the viewport). 1.2x still lifts the picked card well above the 62pt card
   it used to be (86 vs 81 px) and keeps the complete silhouette on screen. */
.futa04-information #hand .card.futa04-throw-picked {
  filter: grayscale(1) !important; border-color: transparent; box-shadow: none !important;
  transform: perspective(500px) rotate(var(--rot, 0deg)) translateY(calc(var(--dy, 0px) - 18px)) scale(1.2);
}
.futa04-information[data-thumb] #hand .card.futa04-throw-picked {
  transform: translate(var(--lx, 0px), var(--ly, 0px)) rotate(var(--rot, 0deg)) scale(1.2);
}
.futa04-information #futa04-information-subline {
  min-width: 0;
  width: 100%;
  min-height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.futa04-information #futa04-notice-slot { min-width: 0; width: 100%; text-align: center; }
.futa04-information #futa04-help-slot { min-width: 0; pointer-events: auto; }
.futa04-information #futa04-help-slot:empty { display: none; }
.futa04-information #futa04-notice-slot > :not([data-information-active='true']) { display: none !important; }
.futa04-information #futa04-notice-slot > [data-information-active='true'] {
  position: static !important;
  inset: auto !important;
  transform: none !important;
  opacity: 1 !important;
  display: block;
  max-width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  box-shadow: none;
  font-size: .75rem;
  font-weight: 450;
  line-height: 1;
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  color: var(--c-text);
  text-shadow: 0 1px 5px rgba(0,0,0,.85);
  pointer-events: none;
}
.futa04-information #futa04-information-rail[data-notice-priority='routine'] #futa04-notice-slot { opacity: .78; }
.futa04-information #futa04-notice-slot > .bad,
.futa04-information #futa04-notice-slot > #root-warn { color: var(--c-danger); }
.futa04-information #futa04-notice-slot > .good { color: var(--c-you); }
.futa04-information #futa04-notice-slot > #root-warn i { display: none; }
.futa04-information body.paused #futa04-information-rail,
.futa04-information body.paused #step-cue { visibility: hidden; }

/* The box: one stable cockpit, with a centre display and a right action slot. */
html.futa04-information .dock > #futa04-box {
  --box-tools: 140px; --box-pile: 50px; --box-piles: calc(2 * var(--box-pile) + 8px);
  /* THE DRAW SWELL, AS ONE NUMBER. The two piles scale by this during Draw and the grid reserves
     the room it needs, so the swell can never eat the middle control column. Owner, 2026-11-20:
     "during DRAW the piles size up - make them size up a tiny bit more, like 8% more, so it's even
     more tappable and obvious". 1.16 x 1.08 = 1.2532, so the drawn face is 62.65px wide instead of
     58px on every phone and on desktop below 1500px (same 50px instrument there). */
  --draw-pile-scale: 1.2532;
  --hardware-surface:
    radial-gradient(ellipse 24px 12px at 7% 0%,rgba(222,213,188,.045),transparent 80%),
    radial-gradient(ellipse 19px 10px at 97% 100%,rgba(224,211,180,.035),transparent 80%),
    linear-gradient(155deg,#242624,#1a1c1b 52%,#171918);
  display: grid; position: relative; inset: auto; width: 100%; height: 104px;
  grid-template-columns: var(--box-piles) minmax(0, 1fr) var(--box-tools);
  grid-template-rows: 44px 44px; gap: 4px 6px; padding: 6px;
  box-sizing: border-box; border: 0; border-radius: 0; background: none; box-shadow: none; align-items: end;
  transition: grid-template-columns 240ms ease;
}
/* The Draw cockpit reserves the enlarged piles' own width, so the middle control column (where the
   optional Bloom button is laid out during Grow) keeps the same 8px of air it has always had:
   clearance = --box-piles - pile - draw gap + 6 - pile * scale = 133 - 50 - 18 + 6 - 62.66 = 8.3px.
   At 128px the 8% bigger piles would have left only 3.3px. */
html.futa04-information[data-step='draw'] .dock > #futa04-box { --box-piles: 133px; }
html.futa04-information[data-thumb] .dock > #futa04-box {
  position: absolute; top: 8px; left: 4px; width: calc(100% - 8px);
  height: 122px; grid-template-rows: 44px 48px; align-content: end;
}
html.futa04-information[data-thumb] .dock #futa04-box > .moves {
  grid-template-rows: 44px 48px;
}
html.futa04-information .dock #futa04-box > .piles {
  display: flex; position: relative; grid-column: 1; grid-row: 1 / 3;
  gap: 8px; align-items: flex-end; justify-content: center; height: 100%;
  transform: translateX(var(--futa04-draw-shift, 0px));
  /* Returning to Grow is immediate: an exiting pile must never sit over Skip. */
  transition: none;
}
html.futa04-information[data-step='draw'] .dock #futa04-box > .piles {
  gap: 18px; justify-content: flex-start;
  transition: transform 300ms cubic-bezier(.2,.8,.2,1), gap 240ms ease;
}
/* The Draw cockpit may visually overlap the empty Moves region on small phones.
   Its transparent group must not intercept the enlarged pile buttons. */
html.futa04-information[data-step='draw'] .dock #futa04-box > .moves { pointer-events: none; }
html.futa04-information[data-step='draw'] .dock #futa04-box > .moves > * { pointer-events: auto; }
html.futa04-information .dock #futa04-box > .piles > .pile {
  position: relative; inset: auto; grid-area: auto; width: var(--box-pile); height: 100%;
  margin: 0; flex: 0 0 var(--box-pile); min-width: 0;
  transform-origin: left bottom; transition: transform 240ms cubic-bezier(.18,.8,.25,1);
}
html.futa04-information .dock #futa04-box #deck .pile-stack { inset: 0; }
/* The face, halo and meter share one edge. Draw scales the whole instrument, including
   its two-digit meter, while the surrounding grid reserves the extra width. */
html.futa04-information[data-step='draw'] .dock #futa04-box > .piles > .pile.ready {
  transform: scale(var(--draw-pile-scale, 1.2532)); animation: futa04-draw-pile-breathe 1.8s ease-in-out 240ms infinite;
}
html.futa04-information[data-thumb][data-step='draw'] .dock #futa04-box > .piles > .pile.ready {
  transform: translateY(10px) scale(var(--draw-pile-scale, 1.2532));
}
@keyframes futa04-draw-pile-breathe { 0%,100% { scale: 1; } 50% { scale: 1.035; } }
html.futa04-information[data-step='draw'] .dock #futa04-box .pile.ready .pile-card {
  transform: none; animation: none !important;
}
html.futa04-information .dock #futa04-box .gd-ring { display: none !important; }
html.futa04-information .dock #futa04-box .gd-halo {
  box-shadow: 0 0 24px 2px rgba(var(--gd-cream), .72);
}
html.futa04-information.reduce-motion .dock #futa04-box > .piles > .pile.ready { animation: none; }
@media (prefers-reduced-motion: reduce) {
  html.futa04-information .dock #futa04-box > .piles > .pile.ready { animation: none; }
}
html.futa04-information .dock #futa04-box .pile-card {
  --pile-h: 71px; --cw: 50px; --ch: 71px; width: 50px; height: 71px;
}
html.futa04-information .dock #futa04-box .pile { justify-content: flex-start; }
html.futa04-information .dock #futa04-box .pile-meta {
  position: absolute; inset: auto auto 0 0; width: var(--box-pile);
  height: 18px; justify-self: stretch; pointer-events: none;
}
html.futa04-information .dock #futa04-box :is(#deck,#discard) .pile-meta .pile-count { position: absolute; inset: 0 auto auto 0; height: 18px; }
html.futa04-information .dock #futa04-box .pile-count.pile-meter {
  display: flex; align-items: center; justify-content: center; gap: 3px; position: relative;
  width: 34px; min-width: 34px; height: 18px; padding: 1px 0;
  border: 0; border-radius: 3px;
  background: #111312; color: #e8e1cd;
  box-shadow: none;
  font: 700 10px/10px var(--font-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums; letter-spacing: 0; box-sizing: border-box;
}
html.futa04-information .dock #futa04-box .pile-count.pile-meter::before {
  content:''; position:absolute; inset:0; border-radius:0; pointer-events:none;
  background:url('./hardware/counter-frame-supplied.webp') center / contain no-repeat; z-index:0;
}
html.futa04-information .dock #futa04-box .pile-meter-window {
  position: relative; display: block; flex: 0 0 11px; width: 11px; height: 10px; z-index:1;
  overflow: hidden; border-right: 0; box-shadow: none; background:#0c0d0c;
}
html.futa04-information .dock #futa04-box .pile-meter-drum { position: absolute; top: 0; left: 0; width: 100%; height: 20px; }
html.futa04-information .dock #futa04-box .pile-meter-face {
  /* The digit is centred in its window, not 1px below it. A top:1px nudge moved the face down —
     the drum's travel is the window's own height, so the offset moved the resting digit too: its
     text box sat 1.0px low (0 top gap, -2 bottom) and its ink 0.55px low in the 11x10 window
     (owner, 2026-10-29: the counters' numbers were not centred in the tiny box). Centred it is
     0.00 on the text box and 0.45 on the ink, both inside the 0.5px the audit asks for. */
  position: relative; display: grid; place-items: center; width: 100%;
  height: 10px; white-space: nowrap; font: inherit;
  text-shadow: 0 1px 1px #020303, 0 -1px rgba(255,250,225,.12);
  background: transparent;
}
html.futa04-information .dock #futa04-box #deck.low .pile-meter { color: var(--c-gold); }
html.futa04-information .dock #futa04-box #deck.lesson-pile-low .pile-meter { color: #ffd98a; }
html.futa04-information .dock #futa04-box > .moves {
  display: grid; position: static; inset: auto; grid-column: 2 / 4; grid-row: 1 / 3;
  width: 100%; height: 100%; min-height: 0; max-height: none;
  grid-template-columns: minmax(0, 1fr) var(--box-tools); grid-template-rows: 44px 44px;
  gap: 4px 6px; padding: 0; align-items: end; justify-content: stretch;
}
html.futa04-information .dock #futa04-box #moves > .kind {
  grid-column: 1; grid-row: 1 / 3; width: 100%; min-width: 0; max-width: 100%;
  height: 100%; min-height: 60px; padding: 4px 4px 6px; justify-self: stretch;
  display: flex; align-items: flex-end; justify-content: center;
  background: transparent; border: 0; outline: 0; box-shadow: none; border-radius: 0;
}
html.futa04-information .dock #futa04-box #moves > .kind:is(:hover,:focus-visible,.on) {
  background: transparent; box-shadow: none;
}
html.futa04-information .dock #futa04-box #moves > .kind:focus-visible {
  outline: 2px solid var(--c-accent); outline-offset: -2px;
}
html.futa04-information .dock #futa04-box #moves > :is(.futa04-skip,.cancel,.empty-continue,.primary:not(.kind)) {
  grid-column: 2; grid-row: 1; justify-self: end; width: 92px; max-width: 100%;
  height: 44px !important; min-height: 44px !important; padding: 0 6px;
  margin: 0; border-radius: 6px; font-size: 13px;
}
html.futa04-information .dock #futa04-box #moves:has(> .cancel) > .futa04-skip { display: none; }
html.futa04-information .dock #futa04-box #moves > .cancel { background: transparent; color: var(--c-muted); }
html.futa04-information .dock #futa04-box #moves > .futa04-skip::after { display: none; }
html.futa04-information .dock #futa04-box #futa04-actions {
  position: static; inset: auto; grid-column: 3; grid-row: 2;
  width: 140px; height: 44px; display: flex; justify-content: flex-end; gap: 4px; z-index: 4;
}
html.futa04-information .dock #futa04-box #futa04-actions > .hand-slot {
  width: 44px; height: 44px; flex: 0 0 44px; inset: auto;
}
html.futa04-information .dock #futa04-box #futa04-actions > .hand-slot::after { display: none; }
html.futa04-information .dock #futa04-box #futa04-help-button[hidden] { display: grid; visibility: hidden; pointer-events: none; }
html.futa04-information[data-cockpit='left'] .dock #futa04-box { grid-template-columns: var(--box-tools) minmax(0,1fr) var(--box-piles); }
html.futa04-information[data-cockpit='left'] .dock #futa04-box > .piles { grid-column: 3; }
html.futa04-information[data-cockpit='left'][data-step='draw'] .dock #futa04-box > .piles { justify-content: flex-end; }
/* On the right edge the ready pile grows inward, never past the glass. */
html.futa04-information[data-cockpit='left'] .dock #futa04-box > .piles > .pile { transform-origin: right bottom; }
html.futa04-information[data-cockpit='left'] .dock #futa04-box > .moves { grid-column: 1 / 3; grid-template-columns: var(--box-tools) minmax(0,1fr); }
html.futa04-information[data-cockpit='left'] .dock #futa04-box #moves > .kind { grid-column: 2; }
html.futa04-information[data-cockpit='left'] .dock #futa04-box #moves > :is(.futa04-skip,.cancel,.empty-continue,.primary:not(.kind)) { grid-column: 1; justify-self: end; }
html.futa04-information[data-cockpit='left'] .dock #futa04-box #futa04-actions { grid-column: 1; justify-content: flex-start; }
html.futa04-information .dock #futa04-box #futa04-actions .i { width: 20px; height: 20px; }
html.futa04-information .dock #futa04-box .futa04-combination {
  display: flex; justify-content: center; flex-wrap: wrap; gap: 3px; max-width: 100%;
}
html.futa04-information .dock #futa04-box .futa04-mini-card {
  flex: 0 0 20px; width: 20px; height: 34px; min-width: 20px; padding: 2px;
}
html.futa04-information .dock #futa04-box .futa04-mini-card .c-num { font-size: 13px; }
html.futa04-information .dock #futa04-box .futa04-mini-card .c-suit svg { width: 13px; height: 13px; }
html.futa04-information .dock #futa04-box #moves .bloom-toggle::after { display: none; }
html.futa04-information .dock #futa04-box #moves > .bloom-toggle::before {
  content: '⌄'; position: absolute; right: 3px; bottom: 0; color: var(--c-muted);
}
html.futa04-information .dock #futa04-box #moves > .bloom-toggle { position: relative; }
html.futa04-information .dock #futa04-box #moves .bloom-options {
  left: calc(var(--box-piles) + 6px); right: auto; bottom: calc(100% + 6px);
  width: max-content; min-width: 0; max-width: min(280px, calc(100% - var(--box-piles) - 12px));
  max-height: min(45dvh,320px); z-index: 8; padding: 8px; box-sizing: border-box;
}
html.futa04-information[data-cockpit='left'] .dock #futa04-box #moves .bloom-options {
  left: 6px;
}
html.futa04-information #board .badge.weak { display: none !important; }
html.futa04-information #board .futa04-boink { transform-box: fill-box; transform-origin: center; }
html.futa04-information[data-step='throw'] #futa04-box #deck {
  opacity: .48; filter: grayscale(.7); transition: opacity var(--ix-open) ease, filter var(--ix-open) ease;
}
/* The Throw pile is the target of the Throw step, so it is never dimmed there: the deck
   recedes, the pile is the brightest thing in the cockpit. (The pile's own .dim used to apply.) */
html.futa04-information[data-step='throw'] #futa04-box #discard {
  opacity: 1;
  /* THE LIGHT IS BAKED, NEVER INTERPOLATED (0.8s polish). This pile also SCALES in the Throw step,
     and a filter transitioning on a node that is moving re-rasterises it on every frame - the
     documented trap (docs/DECISIONS.md, "never a filter on an animating node"). The brightness is
     now a STATIC per-state value: it is simply lit when the step arrives, and the arrival is carried
     by the halo's own opacity (compositor-only). Nothing about the light is lost; only the per-frame
     re-raster is. */
  filter: brightness(1.14) saturate(1.03);
  transition: opacity var(--ix-open) var(--ix-ease-open);
}
/* In a lesson the card is the first cue. The pile lights only once it can receive that card. */
html.futa04-information[data-lesson][data-step='throw'] #futa04-box #discard:not(.futa04-throw-target) {
  opacity: .64;
  filter: none;
}
html.futa04-information[data-lesson][data-step='throw'] #futa04-box #discard:not(.futa04-throw-target) .gd-halo {
  opacity: 0;
  transition: none;
}
/* A picked card swells its target once, on the acknowledgement beat (owner, 2026-10-30:
   "make the pile bigger after player selects a card to throw"). Transform only: nothing reflows,
   so the hand and the neighbouring deck never move. It scales about the pile's own centre, never
   the page's.

   WHY 1.16 and not more: the pile is a 50x92-96 box inside the cockpit plate, whose inner height
   is 104px on a wide screen — 92 * 1.16 is 106.7, the same 1.3px lip the Draw step's own 1.16
   swell has always had. At 1.24 the pile starts poking out of the plate (measured 6.5px), so this
   is the honest maximum, not a taste value. The art stays crisp: the card is drawn from a
   256x356px atlas cell into a ~58x82 CSS px box (still a 4.4x downscale) and the pile is not
   promoted with will-change, so the resting state rasterises at the swollen size. */
html.futa04-information:not([data-step='draw']) #futa04-box #discard {
  transform-origin: 50% 50%;
  transition:
    transform var(--dur-ack) var(--ease-standard),
    opacity var(--ix-close) var(--ix-ease-close);
}
html.futa04-information #futa04-box #discard.futa04-throw-target {
  transform: scale(1.16);
  opacity: 1;
  filter: brightness(1.18) saturate(1.04);
  z-index: 2;
  /* The swell eases; the baked light does not interpolate (see the throw-step rule above). */
  transition:
    transform var(--dur-ack) var(--ease-standard),
    opacity var(--ix-open) var(--ix-ease-open);
}
/* The existing edge light, a step stronger — but only its FALLOFF. Owner, 2026-10-30: "remove the
   outer contour rectangle around discard pile" when throwing. The contour was this layer's hard,
   zero-blur ring ( 0 0 0 1.5px rgba(232,150,120,.55) ): spread-only, so it painted a 1px rounded
   rectangle hugging the card — measured in the browser as a sharp 1px spike at the pile's edges
   (rgb 82,43,35 against a rgb 23,23,23 backdrop). Only the ring goes; the soft ember light stays. */
html.futa04-information #futa04-box #discard.futa04-throw-target .gd-halo {
  opacity: 1;
  box-shadow: 0 0 26px 4px color-mix(in srgb, var(--fa-light, #f2ede4) 42%, transparent);
}
/* Reduce motion: the pile still ENDS bigger — the size is information, not decoration — and only
   the transition is dropped, so it is simply bigger the moment the card is picked. */
html.futa04-information.reduce-motion #futa04-box #discard.futa04-throw-target {
  transform: scale(1.16);
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  html.futa04-information #futa04-box #discard.futa04-throw-target { transform: scale(1.16); transition: none; }
}
/* The resting throw light: the same contour removal as the picked state. The old ring was
   0 0 0 1px rgba(218,104,80,.38); what is left is the falloff alone. The colour is now the
   cockpit's --fa-light, the same light the hand is tap-lit with (owner, 2026-11-15: "use the same on
   ... discard pile during throw"); only the alpha differs, which is what keeps Throw quiet. */
html.futa04-information[data-step='throw'] #discard .gd-halo {
  /* The light's ARRIVAL is this opacity, on the shared beat: the halo's shadow is a static,
     per-state value, so the only thing that moves is alpha on a composited layer. */
  opacity: .62; transition: opacity var(--ix-open) var(--ix-ease-open);
  box-shadow: 0 0 22px 2px color-mix(in srgb, var(--fa-light, #f2ede4) 32%, transparent);
}
html.futa04-information[data-step='throw'] #discard .gd-ring { animation: none !important; opacity: 0; }
/* Reduce motion for the throw light's alpha: the halo keeps its static per-state shadow, only the
   fade goes. Declared here, after the rule it neutralises. */
html.futa04-information.reduce-motion[data-step='throw'] #discard .gd-halo {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  html.futa04-information[data-step='throw'] #futa04-box #discard .gd-halo { transition: none; }
}
/* The hand is a drag surface (Grow and the new swipe-up Throw): it must own the vertical gesture,
   or the browser pans the page instead and the drag layer never sees the swipe. "none" also
   disables double-tap zoom, which "manipulation" did. */
html.futa04-information #hand .card { touch-action: none; }
/* A short edge light belongs to each card, and follows its fan rotation and lift. A card picked
   toward a Bloom opts out: its edge is the Bloom's aqua (see the bloom-pick rule above), never the
   green of a plain Grow. A coach-advised card opts out too: it carries the cream advice halo below,
   so one card never wears two glows. Mirrors the live rule in smart-cockpit.ts (the same state must
   read the same whichever sheet is injected last). ONE COLOUR for the whole cockpit: --fa-light,
   the project off-white (owner, 2026-11-15: "make it less intense and closer to off-white"), after the version
   mixed from each card's own --suit painted a rainbow hand nobody asked for. */
html.futa04-information[data-step='grow'] #hand:not(.waiting) .card.playable:not(.dim):not(.futa04-bloom-pick):not(.coach-glow) {
  box-shadow: 0 0 5px color-mix(in srgb, var(--fa-light, #f2ede4) 64%, transparent),
    0 0 14px 2px color-mix(in srgb, var(--fa-light, #f2ede4) 38%, transparent),
    0 0 24px 5px color-mix(in srgb, var(--fa-light, #f2ede4) 15%, transparent),
    0 5px 14px rgba(3,8,6,.42);
}
/* The coach's suggested card at rest: a cream halo, blurred along the printed edge (owner,
   2026-11-14: no contour frames). Nothing here is a hard ring; the generic .coach-glow in
   style.css is already a blur. Kept at (1,2,0) on purpose: the Grow edge light excludes this class,
   and every Throw rule (1,3,0 or more) must outrank it, so one card never wears two colours and
   Throw's ember always wins while a card is pickable. */
html.futa04-information #hand .card.coach-glow {
  box-shadow:
    0 0 4px color-mix(in srgb, var(--c-accent) 60%, transparent),
    0 0 14px 2px color-mix(in srgb, var(--c-accent) 34%, transparent),
    0 5px 15px rgba(5,16,9,.30);
}
/* Scale is separate from the fan's rotate/translate, preserving its hit targets. */
@keyframes futa04-card-breathe { 0%,100% { scale: 1; } 50% { scale: 1.055; } }
html.futa04-information[data-step='grow'][data-futa04-waiting='true'] #hand:not(.waiting) .card.playable:not(.lifted) {
  animation: futa04-card-breathe 1.35s ease-in-out infinite;
}
html.futa04-information[data-step='grow'][data-futa04-waiting='true'] #moves > :is(.kind[data-kind^='bloom-'],.bloom-toggle):not(.on) .futa04-combination {
  animation: futa04-card-breathe 1.35s ease-in-out infinite;
}
/* THROW: the SAME light and the SAME geometry as Grow, held lower — never by a filter, never by a
   hard line (owner, 2026-11-14: no contour frame, especially no double). The old
   outline-color: ... !important drew a 1.5px ring on top of this glow; it is gone.
   OWNER, 2026-11-15: "glow when time to throw should be around the hand - just like during grow,
   but with lower color saturation". So the reach, the layer count (tight edge + mid halo + wide
   wash) and the printed corner are the Grow ones; only the colour is quieter. Two computed
   changes, never a filter (this node breathes, and a filter would re-rasterise every card each
   frame): alpha and saturation (--fa-light mixed 65/35 with its own neutral grey, HSL .35 → ~.11).
   Owner, 2026-11-15: "during throw ... make the colors less intense by 20%", so the glow's three
   layers are now .29/.18/.06 — 80% of the .36/.22/.08 they were, same shape and same 24px reach.
   The same owner, same day: "opacity is too low on all - increase by 12% and keep it like that
   everywhere", so the card sits at .92 in the idle AND yielded states (.82 x 1.12 = .92).
   Mirrors the live rule in smart-cockpit.ts. */
html.futa04-information[data-step='throw'] #hand:not(.waiting) .card:not(.futa04-throw-picked) {
  opacity: 1;
  box-shadow: 0 0 5px color-mix(in srgb, color-mix(in srgb, var(--fa-light, #f2ede4) 65%, #8b8882) 29%, transparent),
    0 0 14px 2px color-mix(in srgb, color-mix(in srgb, var(--fa-light, #f2ede4) 65%, #8b8882) 18%, transparent),
    0 0 24px 5px color-mix(in srgb, color-mix(in srgb, var(--fa-light, #f2ede4) 65%, #8b8882) 6%, transparent),
    0 5px 14px rgba(16,10,9,.34);
  animation: futa04-card-breathe 1.35s ease-in-out infinite;
}
/* The lesson's suggested card is lifted out of the fan: still, one clean shadow, no green edge.
   (!important is needed: the playable/throw rules above are more specific and injected later.) */
html.futa04-information #hand .card.tutorial-target-card {
  animation: none !important;
  box-shadow:
    inset 1px 1px 0 rgba(243,232,202,.25),
    inset -1px -1.5px 0 rgba(0,0,0,.32),
    0 16px 26px -12px rgba(0,0,0,.88),
    0 2px 6px -2px rgba(0,0,0,.55),
    0 0 20px rgba(233,216,173,.14) !important;
}
/* Selected for the Throw: the hand-off. This card's light is gone (depth only) and the rest of the
   hand yields (next rule), so the only lit thing left is the Throw pile — .futa04-throw-target
   below turns its halo up to peak .42. Same rule in smart-cockpit.ts. */
html.futa04-information[data-step='throw'] #hand:not(.waiting) .card.futa04-throw-picked {
  opacity: 1; box-shadow: 0 4px 11px rgba(16,10,9,.30) !important;
}
/* The rest of the hand yields while a card is picked, keeping the SAME .92 opacity as the unpicked
   Throw hand (owner: "keep it like that everywhere") — the yield is light only, not a second
   dimming. The .dock #hand.hand part is load-bearing: the product's fan recede (ui/instrument.css)
   pins .82 on every card while one is lifted, and this rule has to outrank it. */
html.futa04-information[data-step='throw'] .dock #hand.hand:not(.waiting):has(.futa04-throw-picked) .card:not(.futa04-throw-picked) {
  opacity: 1;
  box-shadow: 0 0 4px color-mix(in srgb, color-mix(in srgb, var(--fa-light, #f2ede4) 65%, #8b8882) 8%, transparent),
    0 0 10px 1px color-mix(in srgb, color-mix(in srgb, var(--fa-light, #f2ede4) 65%, #8b8882) 4%, transparent),
    0 4px 11px rgba(16,10,9,.30);
}
html.futa04-information:is(.futa04-move-active,.futa04-information-blocked,.reduce-motion) #hand .card { animation: none !important; }
html.futa04-information:is(.futa04-move-active,.futa04-information-blocked,.reduce-motion) #moves .futa04-combination { animation: none !important; }
@media (prefers-reduced-motion: reduce) {
  html.futa04-information #hand .card, html.futa04-information #moves .futa04-combination { animation: none !important; }
}

/* Shared cockpit hardware: a 44px touch target, compact matte face and quiet edge light. */
html.futa04-information #futa04-box {
  --control-size: 44px;
  --control-gap: 4px;
  --control-ivory: #f5edda;
  --control-amber: #c49658;
  --control-ember: #c96e5c;
}
html.futa04-information .dock #futa04-box #futa04-actions {
  width: calc(3 * var(--control-size) + 2 * var(--control-gap));
  height: var(--control-size);
  gap: var(--control-gap);
}
html.futa04-information .dock #futa04-box #futa04-actions > .hand-slot {
  width: var(--control-size); height: var(--control-size); flex-basis: var(--control-size);
}
html.futa04-information .dock #futa04-box #moves > :is(.futa04-skip,.cancel,.empty-continue,.primary:not(.kind)).futa04-hardware-control {
  width: var(--control-size); min-width: var(--control-size); max-width: var(--control-size);
  height: var(--control-size) !important; min-height: var(--control-size) !important;
  padding: 0; justify-self: end;
}
html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control) {
  display: grid; place-items: center; box-sizing: border-box;
  width: var(--control-size); height: var(--control-size); min-width: var(--control-size); min-height: var(--control-size);
  margin: 0; padding: 0; border: 0; border-radius: 12px;
  background: #111312;
  color: var(--control-ivory); opacity: 1;
  box-shadow: none;
  text-decoration: none; touch-action: manipulation;
  transition: border-color .16s ease, box-shadow .16s ease, color .16s ease, opacity .16s ease, transform var(--dur-ack) var(--ease-standard);
}
html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control) :is(svg,.i) {
  display: block; width: 21px; height: 21px;
}
html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control):is(:hover,:focus-visible,[aria-pressed='true'],.on) {
  color: #fff1cf; box-shadow: 0 0 9px rgba(196,150,88,.22);
}
html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control):focus-visible {
  outline: 2px solid #ffe1a7; outline-offset: 2px;
}
html.futa04-information .dock #futa04-box #moves .futa04-skip.futa04-hardware-control {
  color: #c4c1b7; opacity: .77;
}
html.futa04-information .dock #futa04-box #moves .futa04-control-clear { color: #d38c7c; }
html.futa04-information .dock #futa04-box #moves .futa04-control-clear:is(:hover,:focus-visible) {
  color: #ed9b87; box-shadow: 0 0 9px rgba(201,110,92,.2);
}
html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control):disabled {
  opacity: .68;
}
html.futa04-information .dock #futa04-box #moves .bloom-options .futa04-hardware-control {
  display: inline-grid; vertical-align: middle; margin: 3px;
}
@media (prefers-reduced-motion: reduce) {
  html.futa04-information .dock #futa04-box :is(#futa04-actions > .hand-slot, #moves .futa04-hardware-control) { transition: none; }
}
`;

/** Mount after player enhancements (including mountGuide). No game state or settings change. */
export const mountInformation = () => {
  const root = document.documentElement;
  const game = document.getElementById('game');
  const wrap = document.getElementById('board-wrap');
  if (!IS_FUTA04 || !game || !wrap || document.getElementById('futa04-information-rail')) return;
  root.classList.add('futa04-information');
  const cockpit = document.querySelector<HTMLElement>('#dock > .table-row');
  if (cockpit) { cockpit.id = 'futa04-box'; cockpit.setAttribute('role', 'group'); cockpit.setAttribute('aria-label', 'Turn controls'); }
  const style = document.createElement('style');
  style.id = 'futa04-information-style';
  style.textContent = INFORMATION_CSS;
  document.head.append(style);

  const rail = document.createElement('div');
  rail.id = 'futa04-information-rail';
  const subline = document.createElement('div');
  subline.id = 'futa04-information-subline';
  const notices = document.createElement('div');
  notices.id = 'futa04-notice-slot';
  notices.setAttribute('role', 'status');
  notices.setAttribute('aria-live', 'polite');
  notices.setAttribute('aria-atomic', 'true');
  const help = document.createElement('div');
  help.id = 'futa04-help-slot';
  subline.append(notices, help);
  rail.append(subline);
  wrap.append(rail);

  // The fixed LED now owns routine phase instructions; no idle prompt timers remain.
  const cue = document.getElementById('step-cue');
  if (cue) { cue.setAttribute('aria-hidden', 'true'); cue.inert = true; }
  const captions = document.getElementById('captions');
  // The message now has one live region; floating score numbers keep their existing rendering.
  captions?.setAttribute('aria-live', 'off');
  const banner = document.getElementById('banner');
  if (banner) {
    banner.removeAttribute('aria-hidden');
    notices.append(banner);
  }
  const warning = document.getElementById('root-warn');
  if (warning) {
    warning.removeAttribute('role');
    notices.append(warning);
  }

  let current: Notice | null = null;
  let timer = 0;
  const announceChange = () => rail.dispatchEvent(new CustomEvent('futa04-noticechange', { bubbles: true }));
  const update = () => {
    for (const child of notices.children) (child as HTMLElement).removeAttribute('data-information-active');
    const shown = current?.node.isConnected && (current.priority === 'major' || !warning || warning.hidden)
      ? current
      : warning && !warning.hidden
        ? { node: warning, priority: 'major' as const, text: warning.textContent ?? '' }
        : null;
    if (shown) {
      shown.node.dataset.informationActive = 'true';
      rail.dataset.noticePriority = shown.priority;
    } else delete rail.dataset.noticePriority;
    announceChange();
  };
  const expire = () => {
    clearTimeout(timer);
    current = null;
    update();
  };
  const priorityFor = (node: HTMLElement, text: string): Notice['priority'] =>
    node.id === 'banner' || !/\b(threw away|took (?:a |an |the |Moss|Ash|Dew|Ember|Fruit)|nothing to play)\b/i.test(text) ? 'major' : 'routine';
  const take = (node: HTMLElement) => {
    const text = node.textContent?.trim() ?? '';
    if (!text) return;
    if (current && current.node !== node) current.node.removeAttribute('data-information-active');
    if (node.parentElement !== notices) notices.append(node);
    current = { node, priority: priorityFor(node, text), text };
    clearTimeout(timer);
    // Important outcomes get room to finish; routine opponent bookkeeping yields immediately
    // when the player acts. Original caption animations still own their DOM cleanup.
    timer = window.setTimeout(expire, current.priority === 'major' ? 3500 : 1800);
    update();
  };

  if (captions) {
    for (const caption of captions.querySelectorAll<HTMLElement>('.caption')) take(caption);
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes)
        if (node instanceof HTMLElement && node.classList.contains('caption')) take(node);
    }).observe(captions, { childList: true });
  }
  if (banner) new MutationObserver(() => take(banner)).observe(banner, { childList: true, characterData: true, subtree: true });
  if (warning) new MutationObserver(update).observe(warning, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => {
    if (current && !current.node.isConnected) expire();
  }).observe(notices, { childList: true });

  const clearRoutine = () => {
    if (current?.priority === 'routine') expire();
  };
  for (const event of ['pointerdown', 'keydown'] as const)
    window.addEventListener(event, clearRoutine, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) expire();
  });
  update();
  return { clearRoutine };
};
