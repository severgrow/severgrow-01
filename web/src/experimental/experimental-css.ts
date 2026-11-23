// EXPERIMENTAL MODES: their styles, injected once and scoped under #experimental (docs/ARCHITECTURE.md,
// "Styles"). Colours are the game's tokens; cards and keys are the game's own classes.
export const EXPERIMENTAL_CSS = `
#experimental {
  position: fixed; inset: 0; z-index: 40; overflow-y: auto;
  background: var(--c-bg); color: var(--fu-cream); font-family: var(--font-ui);
  padding: max(10px, env(safe-area-inset-top)) 16px max(12px, env(safe-area-inset-bottom));
}
#experimental .xp-play {
  display: flex; flex-direction: column; gap: 6px; max-width: 560px; margin: 0 auto; min-height: 100%;
  --cw: min(58px, calc((100vw - 32px - 24px) / 5));
  --ch: calc(var(--cw) * 1.39);
}
#experimental .xp-play.xp-spores { --cw: min(54px, calc((100vw - 32px - 28px) / 8)); }
#experimental .xp-head { display: flex; align-items: center; gap: 10px; min-height: 44px; }
#experimental .xp-where { flex: 1; text-align: center; color: var(--fu-cream-55); font-size: var(--instrument-label-size, .6875rem); letter-spacing: var(--instrument-tracking, .08em); text-transform: uppercase; }
#experimental .xp-score { white-space: nowrap; }
#experimental .xp-you { color: var(--c-you); }
#experimental .xp-them { color: var(--c-bot); }
#experimental .xp-gold { color: var(--c-gold); }
#experimental > .xp-play > svg.xp-board { width: 100%; flex: 1 1 auto; min-height: 250px; max-height: 46vh; touch-action: manipulation; }
/* THE MATCH BOARD'S OWN RULES, for this board too. style.css scopes them to #board (the match's
   board); these mirror them exactly, so the stones sit in the middle of their hex and the ground
   and gold read as they do in a match. Source: style.css (#board .seed-stone, .gold-frame, .hex). */
#experimental svg.xp-board .seed-stone { pointer-events: none; transform-box: view-box; transform-origin: 0 0; }
#experimental svg.xp-board .gold-frame { pointer-events: none; filter: drop-shadow(0 0 1.6px rgba(231, 181, 83, .32)); }
#experimental svg.xp-board .gold-frame.empty { filter: drop-shadow(0 0 2.1px rgba(236, 187, 88, .40)); }
#experimental svg.xp-board .gold-frame.occupied .gold-frame-art { opacity: .92; }
html.futa04-information #experimental svg.xp-board :is(.hex.normal, .hex.rich) { stroke: none; }
/* an empty hex's number: the charcoal stone, set quietly into the ground */
#experimental svg.xp-board .xp-empty-stone { opacity: .62; }
/* homes: none in the poker duel; in Spores my tree only (the opponent's volcano never shows) */
#experimental svg.xp-board:not(.xp-with-home) .l-homes { display: none; }
#experimental svg.xp-board.xp-with-home .l-homes > :not([data-key="-2,2"]) { display: none; }
/* the menu's one key height (style.css, --menu-key-h), as on the PLAY submenu */
#experimental .menu-buttons .btn { min-height: var(--menu-key-h); height: var(--menu-key-h); }
/* THE MATCH'S LEGAL HEXES AND PREVIEWS, for this board too. smart-cockpit.ts scopes them to #board;
   these mirror them exactly: a recessed well, the cream invite glow rolling out from home, the
   flat preview hex with its number stone. Source: player/smart-cockpit.ts. */
html.futa04-information #experimental svg.xp-board .l-over .receptive-well {
  fill:rgba(225,216,190,.045); stroke:rgba(5,6,5,.66); stroke-width:2.5; pointer-events:none;
}
html.futa04-information #experimental svg.xp-board .l-over .receptive-well.kind-strengthen { fill:rgba(99,171,96,.11); }
html.futa04-information #experimental svg.xp-board .l-over .target-invite {
  fill:#ded6bd; stroke:none; opacity:0; pointer-events:none;
  animation:target-invite 2400ms cubic-bezier(.45,0,.55,1) infinite both;
}
html.futa04-information #experimental svg.xp-board .l-over .target-invite.kind-strengthen { fill:#a6d49b; }
@media (prefers-reduced-motion:reduce) { html.futa04-information #experimental svg.xp-board .l-over .target-invite { animation:none; opacity:0; } }
html.futa04-information.reduce-motion #experimental svg.xp-board .l-over .target-invite { animation:none; opacity:0; }
html.futa04-information #experimental svg.xp-board .l-over .target.kind-grow {
  fill:#ded6bd; fill-opacity:calc(.10 + var(--near,0) * .22);
  stroke:color-mix(in srgb,#d8c8a5 76%,var(--light-core,#f5d8a4) 24%);
  stroke-width:1.45; stroke-opacity:calc(.42 + var(--near,0) * .4);
  stroke-dasharray:none; animation:target-in .2s ease-out both;
  transition:fill-opacity .14s ease,stroke-opacity .14s ease;
}
html.futa04-information #experimental svg.xp-board .l-over .target.kind-strengthen {
  stroke-dasharray:none; stroke-width:1.45; fill-opacity:calc(.10 + var(--near,0) * .22);
  stroke-opacity:calc(.42 + var(--near,0) * .4); animation:target-in .2s ease-out both;
  transition:fill-opacity .14s ease,stroke-opacity .14s ease;
  fill:#a6d49b; stroke:color-mix(in srgb,#a5d294 76%,var(--light-core,#f5d8a4) 24%);
}
html.futa04-information #experimental svg.xp-board .l-over .target.kind-grow:hover,
html.futa04-information #experimental svg.xp-board .l-over .target.kind-strengthen:hover { fill-opacity:.24; stroke-opacity:.72; }
html.futa04-information #experimental svg.xp-board .l-over :is(.selected,.ghost-tile) {
  stroke-dasharray:none; stroke-width:1.2; fill-opacity:.19; stroke-opacity:.74; pointer-events:none;
}
html.futa04-information #experimental svg.xp-board .l-over :is(.selected,.ghost-tile):is(.kind-strengthen,.kind-grow) { fill:#a6d49b; stroke:#a5d294; }
#experimental > .levels-inner { margin: 0 auto; }
#experimental .xp-num { font-weight: 700; font-size: 17px; text-anchor: middle; dominant-baseline: middle; fill: var(--c-muted); opacity: .85; pointer-events: none; }
#experimental .xp-mark { font-size: 13px; text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
#experimental .xp-damp { fill: #76a8f5; }
#experimental .xp-rot { fill: var(--c-danger); }
#experimental .xp-void { fill: var(--c-bg); opacity: .92; pointer-events: none; }
#experimental .xp-ring { fill: none; pointer-events: none; stroke-width: 2.5; }
#experimental .xp-risk { stroke: var(--c-danger); stroke-dasharray: 5 4; }
#experimental .xp-picked { stroke: var(--c-accent); stroke-width: 3.5; }
#experimental .xp-row { display: flex; justify-content: center; gap: 6px; min-height: var(--ch); }
#experimental .xp-row .card { width: var(--cw); height: var(--ch); position: relative; cursor: default; }
#experimental .xp-slot { opacity: .2; border-style: dashed; background: transparent; }
/* the hand: the match's own fan (style.css .hand .card: --rot/--dy per card, --n overlap) */
#experimental .xp-hand { display: flex; justify-content: center; padding: 22px 0 4px; min-height: calc(var(--ch) + 30px); }
#experimental .xp-hand .card { width: var(--cw); height: var(--ch); position: relative; cursor: pointer; font: inherit; padding: 0; --lift: 18px; }
#experimental .xp-hand .card.lifted { z-index: 2; box-shadow: 0 0 0 2px var(--instrument-selection, var(--c-accent)); }
/* the score: the game's LED display (the supplied hardware frame, the dot-matrix window) */
#experimental .xp-led { position: relative; align-self: center; width: 184px; height: 80px; background: url('hardware/display-frame-supplied.webp') center / 100% 100% no-repeat; }
#experimental .xp-led canvas { position: absolute; left: 50%; top: 39.5px; transform: translate(-50%, -50%); }
/* the run's Seeds: the number with the game's Seeds icon */
#experimental .xp-seeds { display: inline-flex; align-items: center; gap: 5px; color: var(--c-gold); white-space: nowrap; }
#experimental .xp-price { display: inline-flex; align-items: center; gap: 4px; }
#experimental .card.xp-glow { box-shadow: 0 0 0 2px var(--c-gold), 0 0 10px color-mix(in srgb, var(--c-gold) 55%, transparent); }
#experimental .xp-badge { position: absolute; z-index: 2; right: 3px; bottom: 2px; font-size: .62rem; color: var(--c-text); background: rgba(20,21,21,.85); border-radius: 3px; padding: 0 3px; }
#experimental .xp-bonus { position: absolute; z-index: 2; right: 3px; top: 3px; font-size: .62rem; color: var(--c-gold); background: rgba(20,21,21,.85); border-radius: 3px; padding: 0 3px; }
#experimental .xp-line { margin: 0; text-align: center; min-height: 1.35em; font-size: .86rem; letter-spacing: .02em; color: var(--fu-cream); }
#experimental .xp-line strong, #experimental .num { color: var(--fu-cream); }
/* a number on a key takes the key's own ink (cream keys read dark) */
#experimental .btn .num { color: inherit; }
#experimental .xp-quiet { color: var(--fu-cream-55); font-size: var(--instrument-label-size, .6875rem); letter-spacing: var(--instrument-tracking, .08em); text-transform: uppercase; }
#experimental .xp-boss { color: var(--c-danger); font-size: var(--instrument-label-size, .6875rem); letter-spacing: var(--instrument-tracking, .08em); text-transform: uppercase; }
#experimental .xp-dock { display: grid; justify-items: center; gap: 8px; min-height: 92px; text-align: center; }
#experimental .xp-buttons { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
#experimental .xp-buttons .btn { min-height: 44px; }
#experimental .xp-target { display: flex; align-items: center; gap: 8px; }
#experimental .xp-bar { flex: 1; height: 6px; border-radius: 3px; background: var(--fu-cream-14); overflow: hidden; }
#experimental .xp-fill { height: 100%; background: var(--fu-cream); }
#experimental .xp-counts { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 14px; color: var(--fu-cream-55); font-size: var(--instrument-label-size, .6875rem); letter-spacing: var(--instrument-tracking, .08em); text-transform: uppercase; }
#experimental .xp-muts { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
#experimental .xp-mut { font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; text-align: center; padding: 6px 2px; color: var(--fu-cream); border: 1px solid var(--fu-cream-28); border-radius: 6px; min-height: 28px; overflow-wrap: anywhere; }
#experimental .xp-mut.empty { border-style: dashed; opacity: .4; }
#experimental .xp-offers { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
#experimental .xp-offer { position: relative; display: grid; gap: 4px; text-align: left; padding: 10px 10px 10px 12px; border: 1px solid var(--fu-cream-28); border-radius: 8px; background: var(--dark-glass, var(--c-surface)); color: var(--fu-cream); font: inherit; cursor: pointer; min-height: 88px; }
#experimental .xp-offer:disabled { opacity: .5; cursor: default; }
#experimental .xp-offer.sold { border-style: dashed; background: transparent; opacity: .35; }
#experimental .xp-price { position: absolute; right: 10px; top: 8px; color: var(--c-gold); }
#experimental .xp-end { flex: 1; display: grid; align-content: center; justify-items: center; gap: 12px; text-align: center; }
#experimental .xp-end :is(h2, h3) { margin: 0; }
#experimental .xp-table { display: grid; grid-template-columns: auto auto; gap: 2px 16px; text-align: left; font-size: .85rem; }
#experimental .xp-levels { display: flex; gap: 8px; justify-content: center; }
@media (prefers-reduced-motion: reduce) { #experimental .xp-hand .card { transition: none; } }
`;
