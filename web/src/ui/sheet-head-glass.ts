// THE HEAD IS THE SHEET'S OWN GLASS (Steam pass D5, owner 2026-12-16: "everything looks intentional").
// A sheet's title row stays put while its rows scroll, and it blurs the rows that pass under it. But a
// sheet is itself blurred glass, and a blur inside a blur sees only the sheet: in Chromium (Chrome,
// Edge, Android, a desktop build) the row then laid the sheet's tint over itself a second time and
// drew a darker, hard-edged band across the head wherever the board behind was bright (up to 118 of
// 255 per channel under the pause title, measured). The head only needs its blur once something has
// scrolled under it, so the sheet says when that is (`data-under`, style.css) and is plain glass at rest.
//
// One passive listener for every sheet, and nothing runs unless a sheet scrolls.

/** Every window whose title row stays while its rows scroll: the sheets, and the Result window. */
const SHEETS = '.sheet, .go-result-sheet';

/** '1' once the sheet's rows have moved under its head, '0' at the top. */
export const headUnder = (scrollTop: number): '0' | '1' => (scrollTop > 0 ? '1' : '0');

const mark = (sheet: HTMLElement) => {
  const under = headUnder(sheet.scrollTop);
  if (sheet.dataset.under !== under) sheet.dataset.under = under;
};

export const mountSheetHeadGlass = (doc: Document = document): (() => void) => {
  const onScroll = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.matches(SHEETS)) mark(target);
  };
  // A sheet that opens again where it was left is read when it opens, not on its next scroll.
  const onOpen = (records: MutationRecord[]) => {
    for (const record of records) {
      const sheet = record.target as HTMLElement;
      if (!sheet.hidden) mark(sheet);
    }
  };
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  const observer = new MutationObserver(onOpen);
  for (const sheet of doc.querySelectorAll<HTMLElement>(SHEETS)) observer.observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
  return () => { doc.removeEventListener('scroll', onScroll, { capture: true }); observer.disconnect(); };
};
