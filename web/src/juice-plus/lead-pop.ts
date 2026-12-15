// JUICE PASS 13: the lead change lands on the number (/test only; docs/JUICE-PLUS.md). The score that
// takes the lead pops once as its count lands. The first point of a match takes it from nobody.
export const LEAD_POP = Object.freeze({ scale: 1.22, ms: 280 });

/** The scoreboard number to pop for this lead change (`start` is [mine, theirs] before the count). */
export const leadPopTarget = (lead: 'taken' | 'lost' | null, start: readonly [number, number]): 'score-you' | 'score-bot' | null => {
  if (lead === 'taken') return start[1] > 0 ? 'score-you' : null;
  if (lead === 'lost') return start[0] > 0 ? 'score-bot' : null;
  return null;
};

export const leadPopFrames = (): Keyframe[] => [
  { transform: 'scale(1)' },
  { transform: `scale(${LEAD_POP.scale})`, offset: 0.35 },
  { transform: 'scale(1)' },
];
