// The segmented selector's buttons, painted IN PLACE.
//
// Every selector in Settings used to rebuild its buttons on each tap. That threw away the pressed
// button (focus fell back to the page) and made a travelling plate impossible: the lit side could
// only vanish here and appear there. Painting in place keeps the buttons, and a two-way selector
// ("Hand side: Right / Left") gets ONE PLATE that travels between its sides (owner, 2026-12-13,
// detail 2 of the "Eight details"). The plate is the selector's own ::before (style.css,
// `.seg[data-plate]`), moved by `--seg-at`; three or more choices keep their own lit key, because
// their keys are not equally wide.

export interface SegChoice { value: string; text: string; on: boolean }

/** What a paint has to do, as plain data (tested without a screen). */
export const segPlan = (have: readonly string[], choices: readonly Pick<SegChoice, 'value' | 'on'>[]): { reuse: boolean; plateAt: number | null } => ({
  reuse: have.length === choices.length && have.every((value, i) => value === choices[i]!.value),
  plateAt: choices.length === 2 ? Math.max(0, choices.findIndex((c) => c.on)) : null,
});

/** Paint `choices` into the selector `group`; `pick` runs when a choice is tapped. */
export const syncSeg = (group: Element, choices: readonly SegChoice[], pick: (value: string) => void): void => {
  const el = group as HTMLElement;
  const have = [...el.children].filter((b): b is HTMLButtonElement => b instanceof HTMLButtonElement && b.classList.contains('seg-btn'));
  const plan = segPlan(have.length === el.children.length ? have.map((b) => b.dataset.value ?? '') : [], choices);
  const buttons = plan.reuse ? have : choices.map((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn';
    b.dataset.value = c.value;
    b.setAttribute('role', 'radio');
    return b;
  });
  buttons.forEach((b, i) => {
    const c = choices[i]!;
    b.classList.toggle('on', c.on);
    b.setAttribute('aria-checked', String(c.on));
    if (b.textContent !== c.text) b.textContent = c.text;
    b.onclick = () => pick(c.value);
  });
  if (!plan.reuse) el.replaceChildren(...buttons);
  if (plan.plateAt === null) { delete el.dataset.plate; el.style.removeProperty('--seg-at'); }
  else { el.dataset.plate = ''; el.style.setProperty('--seg-at', String(plan.plateAt)); }
};
