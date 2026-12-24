// THE BROWSER'S BACK AND THE LESSONS. A lesson keeps ONE step in the page history, so Back ends the lesson instead of
// leaving the site. Left by the match menu (or by finishing), the step stays behind; the next Back lands under it and
// nothing on screen would change, so on the main menu the player's Back is finished for them (2026-12-24). In a match
// it is not: the page is not thrown away for a step the player never saw. Inside the Android app the button never
// follows a step like that (platform/app-back.ts).

export interface LessonBackEnv {
  history: { readonly state: unknown; pushState(state: unknown, unused: string, url: string): void; back(): void };
  href(): string;
  /** A lesson is being played, on screen. */
  running(): boolean;
  /** The main menu is on screen. */
  onMenu(): boolean;
  /** End the lesson and show the main menu. */
  exit(): void;
}

const isLesson = (state: unknown): boolean => !!state && typeof state === 'object' && (state as { futasakuTutorial?: unknown }).futasakuTutorial === true;

export const lessonBack = (env: LessonBackEnv) => {
  /** The page stood on a lesson's step when last seen (a window's own step over it carries the mark too). */
  let on = isLesson(env.history.state);
  return {
    /** A lesson starts: give Back something to end. */
    enter(chapter: number): void {
      try {
        if (!isLesson(env.history.state)) env.history.pushState({ futasakuTutorial: true, chapter }, '', env.href());
        on = true;
      } catch { /* history refused (a sandboxed frame) */ }
    },
    /** `popstate`. `owned`: it was an open window's own step (platform/back-closes-sheet.ts). */
    popped(owned: boolean): void {
      const was = on;
      on = isLesson(env.history.state);
      if (owned) return;
      if (env.running()) env.exit();
      else if (was && !on && env.onMenu()) env.history.back();
    },
  };
};
