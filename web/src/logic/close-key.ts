// A CLOSE KEY (owner, 2026-12-12: "Fix all 10"; the tenth finding: the close sound was finished and
// never played). Every key that closes a sheet or a pane says so: `data-close` (the game's sheets),
// `data-profile-close`, or the label "Close" (the planet's panes, the result, install, accounts).
// Such a key speaks with the close sound IN PLACE of the key click: one sound per key, never two.
export const CLOSE_KEY_SELECTOR = '[data-close], [data-profile-close], [aria-label="Close"]';

/** Whether a pressed element is, or sits inside, a Close key. */
export const isCloseKey = (el: { closest(selector: string): unknown }): boolean => !!el.closest(CLOSE_KEY_SELECTOR);
