// Simple line icons drawn as SVG (no emoji, no image files). 24x24, currentColor.
const wrap = (body: string, extra = '') =>
  `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const ICONS: Record<string, string> = {
  gear: wrap('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  menu: wrap('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  history: wrap('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>'),
  close: wrap('<path d="M6 6l12 12M18 6L6 18"/>'),
  // The pause panel's tool row (owner, 2026-10-23): a question mark for How to play, a flag for
  // Report a problem.
  help: wrap('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.7M12 17.2h0"/>'),
  flag: wrap('<path d="M6 21V4"/><path d="M6 4h11l-2.2 4L17 12H6"/>'),
  back: wrap('<path d="M15 5l-7 7 7 7"/>'),
  shield: wrap('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M12 8v5M12 16h0"/>'),
  target: wrap('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  replay: wrap('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>'),
  sort: wrap('<path d="M8 19V5M4.5 8.5L8 5l3.5 3.5M16 5v14M12.5 15.5L16 19l3.5-3.5"/>'),
  undo: wrap('<path d="M5 11a7 7 0 1 1 2.1 5"/><path d="M5 5v6h6"/>'),
  skip: wrap('<path d="M5 6l7 6-7 6zM12 6l7 6-7 6z" fill="currentColor"/>'),
  coach: wrap('<path d="M4 6h16v10H9l-5 4z"/><path d="M8 10h8M8 13h5"/>'),
  // Step 7: the three turn steps, for the welcome card
  deck: wrap('<rect x="7" y="4" width="11" height="15" rx="2"/><path d="M5 7v12a2 2 0 0 0 2 2h9"/>'),
  sprout: wrap('<path d="M12 21v-9"/><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z"/><path d="M12 14c0-3-2.5-5-6-5 0 3.5 2.5 5 6 5z"/>'),
  throw: wrap('<rect x="5" y="9" width="10" height="12" rx="2" transform="rotate(-12 10 15)"/><path d="M14 6l5-3M15.5 9.5l5-.5"/>'),
  // The inbox (inbox/): a tray with its mouth open.
  tray: wrap('<path d="M4 13.5 6.6 6h10.8L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><path d="M4 13.5h4.4a3.6 3.6 0 0 0 7.2 0H20"/>'),
  sound: wrap('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  // Match chat's direct mute key (owner, 2026-10-26): the same speaker as `sound`, crossed out.
  // Stroke-only, in the shared 24px line vocabulary — never an emoji.
  mute: wrap('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6"/>'),
  unmute: wrap('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  // A territory tile: the board's own hexagon, flat and quiet. Used by the Territory menu entry
  // next to the player's tile count (owner brief, 2026-10-20); the shape is the game's tile, not a
  // new illustration.
  // Share: a box with an arrow rising out of it, the platforms' own share mark in the line set.
  share: wrap('<path d="M12 3.5v11M8 7l4-3.5L16 7"/><path d="M8.5 10H6.5A1.5 1.5 0 0 0 5 11.5v7A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-2"/>'),
  tile: wrap('<path d="M12 3.4 19.6 8v8L12 20.6 4.4 16V8z" fill="currentColor" fill-opacity=".14"/>'),
};

/** The inner drawings of the suit symbols (24x24): Moss (leaf), Ash (flake), Dew (drop), Ember (flame). */
export const SUIT_BODY: readonly string[] = [
  '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" fill="currentColor" fill-opacity=".25"/><path d="M5 19L14 10"/>',
  '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M12 3l-2 2.5M12 3l2 2.5M12 21l-2-2.5M12 21l2-2.5"/>',
  '<path d="M12 3c4 5 6.5 8.3 6.5 11.3a6.5 6.5 0 0 1-13 0C5.5 11.3 8 8 12 3z" fill="currentColor" fill-opacity=".25"/>',
  '<path d="M12 21c-4 0-6.5-2.7-6.5-6.2 0-3.6 3-5.5 3.6-9.8 2.8 1.6 3.2 4.4 2.9 6 1.2-.6 1.9-1.9 2-3.2 2.6 2.1 4.5 4.4 4.5 7.2 0 3.4-2.5 6-6.5 6z" fill="currentColor" fill-opacity=".25"/>',
];

/** Suit symbols as plain line icons. */
export const SUIT_SVG: readonly string[] = SUIT_BODY.map((b) => wrap(b));

/** Fills every <span class="i" data-icon="..."> placeholder in the page. */
export const fillIcons = (root: ParentNode = document) => {
  for (const el of root.querySelectorAll<HTMLElement>('.i[data-icon]')) {
    if (!el.firstChild) el.innerHTML = ICONS[el.dataset.icon!] ?? '';
  }
};

/**
 * v0.6 Fruit card: a mushroom cap with spores drifting off it (24x24, line style). Drawn in
 * the card's own ink; no suit colour.
 */
export const FRUIT_SVG = wrap(
  '<path d="M4 13c0-5 3.6-8.5 8-8.5S20 8 20 13z" fill="currentColor" fill-opacity=".18"/>' +
    '<path d="M10 13v4.5a2 2 0 0 0 4 0V13"/>' +
    '<circle cx="9" cy="9.5" r=".9" fill="currentColor"/><circle cx="13.5" cy="8" r=".9" fill="currentColor"/><circle cx="16" cy="11" r=".7" fill="currentColor"/>' +
    '<circle cx="6" cy="4.5" r=".6" fill="currentColor"/><circle cx="18.5" cy="4" r=".5" fill="currentColor"/><circle cx="20.5" cy="7.5" r=".45" fill="currentColor"/>',
);

/** Futa04 bomb: full round body, tilted collar, curved fuse and a restrained star spark. */
export const BOMB_SVG = /* @__PURE__ */ wrap(
  '<circle cx="9.8" cy="14.2" r="7.2" fill="currentColor" fill-opacity=".2"/>' +
  '<path d="m11.9 7.3 1.3-3.5 3.2 1.2-1.3 3.5M14.9 4.3C17.1 1.2 18.7 1.5 20 3.4"/>' +
  '<path d="M5.3 14.3c.3-2.6 1.8-4.6 4-5.1" stroke-width="1.15"/>' +
  '<path class="bomb-spark" d="m20 1 .6 2 2-.6-1 1.7 1.8 1-2.1.2.1 2-1.4-1.5-1.5 1 .4-2-1.8-.8 2-.6Z" fill="currentColor" fill-opacity=".16" stroke-width="1.1"/>',
);

/** Tiny corner mark: omit the star/glint so the body and curved fuse stay readable. */
export const BOMB_INDEX_SVG = /* @__PURE__ */ wrap(
  '<circle cx="10" cy="14" r="7" fill="currentColor" fill-opacity=".2"/>' +
  '<path d="m12.5 7.5 1-3 3 1-1 3M15 5c2-3 4-3 5-1"/>',
);
