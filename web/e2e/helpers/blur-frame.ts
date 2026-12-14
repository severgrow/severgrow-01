// PLACED BY A BLUR (2026-12-14). An element that blurs what is behind it (`backdrop-filter`) also
// becomes the frame its absolutely placed and fixed children are placed in. A browser that cannot
// blur ignores the rule, the frame is gone, and the child is placed in some outer box instead: the
// Paused window's Close key, written "right 0, top 50%" of its header, landed beside RESUME, half
// off the plate. Nothing may owe its place to a blur: the element that frames a child must do so
// with or without one (`position: relative`).
//
// Run in the page: every visible positioned box whose frame is its ancestor's blur and nothing else.
export const placedByABlur = (): string[] => {
  const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.classList.length ? `.${[...e.classList].slice(0, 2).join('.')}` : ''}`;
  const frames = (cs: CSSStyleDeclaration) => {
    const any = cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain)
      || /transform|filter|perspective/.test(cs.willChange) || (!!cs.containerType && cs.containerType !== 'normal');
    return { absolute: any || cs.position !== 'static', fixed: any };
  };
  const found = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
    if (!el.checkVisibility()) continue;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (frames(acs)[cs.position]) break; // framed here with or without a blur
      const blur = acs.backdropFilter || (acs as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter;
      if (blur && blur !== 'none') { found.add(`${name(el)} is placed in ${name(a)} only because ${name(a)} blurs`); break; }
    }
  }
  return [...found];
};
