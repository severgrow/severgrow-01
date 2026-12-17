// CARDS UNDER THE ONE LAMP (AAA pass items 4 and 5): every hand card in the live game carries one
// pre-drawn light layer, made once with the card. Its ::before is the far shadow a picked card casts
// and its ::after the sheen under the mouse (ui/card-light.css, loaded by polish-075.css). The 0.4
// line has neither the sheet nor the layer.

/** Give a newly made hand card its light layer (live game only; nothing to do elsewhere). */
export const addCardLight = (card: HTMLElement): void => {
  if (!document.documentElement.classList.contains('v075')) return;
  const layer = document.createElement('span');
  layer.className = 'card-light';
  layer.setAttribute('aria-hidden', 'true');
  card.append(layer);
};
