// The Experimental menu (test copy only): the poker duel (docs/POKER.md) and Spores
// (docs/SPORES.md), side by side. Each mode lives in its own folder and is loaded on demand.
export type Mode = 'poker' | 'spores';

export const showExperimental = (open: (m: Mode) => void, onExit: () => void) => {
  const page = document.createElement('main');
  page.className = 'experimental';
  page.setAttribute('aria-label', 'Experimental modes');
  page.innerHTML = `
    <h1>Experimental</h1>
    <div class="ex-modes">
      <button type="button" class="btn primary big" data-mode="poker">Poker duel</button>
      <button type="button" class="btn primary big" data-mode="spores">Spores</button>
    </div>
    <button type="button" class="btn link ex-back">Back to menu</button>`;
  page.style.cssText = 'position:fixed;inset:0;z-index:5;display:grid;align-content:center;justify-items:center;gap:16px;padding:16px;background:var(--c-bg);color:var(--c-text)';
  page.querySelector<HTMLElement>('.ex-modes')!.style.cssText = 'display:grid;gap:12px;width:min(320px,100%)';
  document.body.append(page);
  page.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      page.remove();
      open(b.dataset.mode as Mode);
    }),
  );
  page.querySelector('.ex-back')!.addEventListener('click', () => {
    page.remove();
    onExit();
  });
};
