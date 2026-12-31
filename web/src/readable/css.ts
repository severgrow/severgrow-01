// The styles of the three cues, kept with them and injected once by whichever cue draws first.
// Rings are plain painted strokes; the flying tile moves by transform and opacity only.
export const READABLE_CSS = `
#board .rm-ring {
  stroke: none;
  pointer-events: none;
  transform-box: fill-box;
  transform-origin: center;
}
/* Who is who: a soft ring of light opening from each home, not a drawn line. */
#board .rm-me { fill: var(--rm-me); }
#board .rm-them { fill: var(--rm-them); }
#tile-flight {
  position: fixed;
  inset: 0;
  z-index: 6;
  overflow: hidden;
  pointer-events: none;
}
#tile-flight .tf-tile {
  position: absolute;
  left: 0;
  top: 0;
  background: color-mix(in srgb, var(--c-you) 26%, var(--c-bg));
}
#tile-flight .tf-tile > svg {
  display: block;
  width: 100%;
  height: 100%;
}
`;

export const ensureReadableCss = (): void => {
  if (typeof document === 'undefined' || document.getElementById('readable-style')) return;
  const style = document.createElement('style');
  style.id = 'readable-style';
  style.textContent = READABLE_CSS;
  document.head.append(style);
};
