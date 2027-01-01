import type { DisplayEvent } from './display-readout.js';
import { PINNED } from '../logic/motion.js';
import { FlavourDeck, rivalCapFor } from './led-flavour.js';
import type { Reaction } from './led-flavour.js';
import { faceDuration } from './led-face.js';
import { ArtDeck, artDuration } from './led-art.js';
import type { LedArt } from './led-art.js';
import type { LedMotif, LedTone } from './led-cells.js';

export type DisplayFrame = {
  text: string;
  mode: LedTone;
  pulse?: boolean;
  /** Stronger alarm blink for idle re-prompts. */
  alarm?: boolean;
  compact?: boolean;
  motif?: LedMotif;
  flash?: 'cut' | 'bloom';
  /**
   * A steady STATE word, not a message: the cockpit dims it and it does not expire on its own
   * (owner, 2026-11-20: "a steady, dim WAIT" while the opponent is thinking).
   */
  ambient?: boolean;
  /** See DisplayEvent.keep. */
  keep?: true;
};

/** Hard floor: no LED message may be replaced sooner than this in normal play. */
export const DISPLAY_MIN_DWELL_MS = PINNED.displayDwell;
/** The larger floor a LESSON message gets (owner, 2026-10-20): 2 s, so a teaching line is readable. */
export const LESSON_MIN_DWELL_MS = PINNED.lessonDwell;

const STEP_WORDS = new Set(['DRAW', 'DRAW!', 'GROW', 'GROW!', 'THROW', 'THROW!', 'BLOOM', 'BLOOM!', 'SKIP?', 'PASS']);

/** Step / skip cues that must never linger after the turn moves on (incl. hint "SKIP"). */
const STEP_CUE = /^(DRAW|GROW|THROW|BLOOM|SKIP|PASS)\??!?$/;

/**
 * AN INSTRUCTION, NOT A RESULT (owner, 2027-01-01: "never show on display action that's been taken eg if shows throw and
 * player throws the display changes the same second"). What the player is asked to do, or is about to do, is true only
 * until it is done: it never holds the glass against what comes next, and it goes with its step. Only results hold.
 */
const CUE = /^(?:(?:DRAW|GROW|THROW|BLOOM|SKIP|PASS)\??!?|YOUR TURN|CANCEL|CLEAR|FLIP|(?:GROW|BLOOM|PICK|BOMB|BLAST|PLACE|MEGA)(?: .*)?)$/;
export const isCue = (text: string): boolean => CUE.test(text);

const normStep = (text: string) => text.replace(/[!?]+$/, '');

/** True when `shown` is an old step cue that `next` should replace. */
const isObsoleteStepCue = (shown: string, next: string) =>
  STEP_CUE.test(shown) && STEP_CUE.test(next) && normStep(shown) !== normStep(next);

/** Identity for dwell: same text/motif may keep blinking; a different key must wait. */
const messageKey = (frame: DisplayFrame) => (frame.motif ? `\0motif:${frame.motif}` : frame.text);

/** One match-scoped clock owns the sign. Its resting face is always the real score. */
export class DisplayMachine {
  private instruction = 'DRAW';
  private scoreText = '0:0';
  private active: DisplayEvent | null = null;
  private timer = 0;
  private idleTimer = 0;
  private idleReturn = 0;
  private blinkTimer = 0;
  private dwellTimer = 0;
  private epoch = 0;
  private eventCount = 0;
  private flavour = new FlavourDeck();
  private art = new ArtDeck();
  private idleCycles = 0;
  /** Sticky idle re-prompt: step word keeps blinking until the player acts. */
  private urgency = false;
  /**
   * The steady resting word for a state that lasts (the opponent is thinking). It is what `rest()`
   * paints while it is set; a real message still wins, and the word returns when the message ends.
   */
  private ambientWord: string | null = null;
  private ambientMode: LedTone = 'score';
  /** A drag is holding a word on the sign; timers and idle reminders stay out of the way. */
  private held = false;
  /**
   * A lesson message is on screen (levels 1-10): the sign keeps the score and real play facts
   * (priority 30+: a result, a wrong-tap answer) and drops its own step words, hints and idle
   * prompts, so two displays never say different things at once.
   */
  private quiet = false;
  /** The score is held on the sign (a lesson is pointing at it): nothing replaces it. */
  private scoreHeld = false;
  /** The dwell that applies right now: a lesson message gets the longer floor. */
  private dwellMs(): number {
    return this.quiet ? LESSON_MIN_DWELL_MS : DISPLAY_MIN_DWELL_MS;
  }

  /** Queued step announcement while a higher-priority event finishes. */
  private pendingStep: string | null = null;
  private frame: DisplayFrame = { text: '', mode: 'score' };
  /** When the current message identity first landed on the sign (0 = nothing real yet). */
  private shownAt = 0;
  /** Next distinct messages waiting for the 1s minimum dwell. */
  private queue: DisplayFrame[] = [];
  /**
   * Speed scale for step holds (1 = normal). Prefer `--anim` / game Speed.
   * Skip (0) is floored so the cue stays readable.
   */
  constructor(
    private readonly show: (frame: DisplayFrame) => void,
    private readonly holdScale: () => number = () => 1,
  ) {}

  private now() { return Date.now(); }

  private remainingDwell(): number {
    // (the score and WAIT are what the glass reads when nothing is said: they hold nothing up either)
    const f = this.frame, resting = f.ambient || (f.mode === 'score' && !f.motif && !f.alarm);
    if (this.shownAt === 0 || (!this.quiet && (resting || isCue(f.text)))) return 0;
    return Math.max(0, this.dwellMs() - (this.now() - this.shownAt));
  }

  /** Ms until a newly queued frame will land (0 if it can paint now). */
  private delayUntilPaint(): number {
    const rem = this.remainingDwell();
    if (rem <= 0 && this.queue.length === 0) return 0;
    return rem + this.queue.length * this.dwellMs();
  }

  private clearDwellQueue() {
    this.queue.length = 0;
    window.clearTimeout(this.dwellTimer);
    this.dwellTimer = 0;
  }

  /**
   * Empty the dwell queue without losing a STEP word that was waiting in it.
   *
   * The step word is the sign's whole job, so an event that clears the queue (a hint, a play fact)
   * must not swallow it: it moves to `pendingStep` and lands when the event ends. It used to vanish
   * for the rest of the step — with the 2026-11-20 "GROW 1 during throw" bug the THROW! cue was
   * queued behind the Grow word, the next event cleared the queue, and THROW! never appeared.
   */
  private retireQueuedSteps() {
    for (const frame of this.queue) if (STEP_CUE.test(frame.text)) this.pendingStep = frame.text;
    // A fight's result stays in its place: the next message follows it. A word held by a drag does not wait for it.
    const kept = this.held ? [] : this.queue.filter((frame) => frame.keep);
    this.clearDwellQueue();
    this.queue.push(...kept);
    this.scheduleDwellFlush();
  }

  private displayNow(frame: DisplayFrame) {
    this.frame = frame;
    this.shownAt = this.now();
    this.show(frame);
  }

  private scheduleDwellFlush() {
    if (this.dwellTimer || this.queue.length === 0) return;
    const wait = this.remainingDwell();
    this.dwellTimer = window.setTimeout(() => {
      this.dwellTimer = 0;
      const next = this.queue.shift();
      if (!next) return;
      this.displayNow(next);
      if (this.queue.length) this.scheduleDwellFlush();
    }, wait);
  }

  /**
   * Paint a frame. Distinct messages wait out the 1s dwell (FIFO queue).
   * Same message may update pulse/alarm/mode immediately — idle blink stays live.
   * @returns ms until this frame is/was painted (0 if now or same-message tweak).
   */
  private emit(frame: DisplayFrame, opts?: { force?: boolean }): number {
    if (messageKey(this.frame) === messageKey(frame)) {
      if (this.frame.mode === frame.mode && this.frame.pulse === frame.pulse &&
        this.frame.alarm === frame.alarm && this.frame.flash === frame.flash &&
        this.frame.compact === frame.compact && this.frame.motif === frame.motif) return 0;
      // Presentation-only change on the same message: no dwell reset.
      this.frame = frame;
      this.show(frame);
      return 0;
    }
    // The score ticking on is the same readout, not another message: a stale number is never kept a second for its dwell.
    const ticks = frame.mode === 'score' && this.frame.mode === 'score' && !frame.ambient && !this.frame.ambient && !!this.frame.text && !!frame.text;
    if (opts?.force || ticks) {
      this.clearDwellQueue();
      this.displayNow(frame);
      return 0;
    }
    const delay = this.delayUntilPaint();
    if (delay <= 0) {
      this.displayNow(frame);
      return 0;
    }
    this.queue.push(frame);
    this.scheduleDwellFlush();
    return delay;
  }

  /**
   * The resting face is asked for on every sync (a poll, a repaint, an idle tick) and it is the SAME
   * face each time, so it must never STACK in the dwell queue. `emit` dedupes against what is on the
   * glass, not against what is already waiting, so without this guard every call during a dwell
   * pushed another copy: the queue grew without bound and each flush repainted the glass, which
   * turned the idle blink from a composited opacity animation into main-thread work (measured
   * 2026-11-20: 105-138 begin-main frames / 3 s at 4x CPU against a limit of 90; with this guard,
   * back inside it). Waiting for the dwell is still what happens — it just waits ONCE.
   */
  private rest() {
    if (this.urgency || this.held) return;
    const resting: DisplayFrame = this.ambientWord
      ? { text: this.ambientWord, mode: this.ambientMode, ambient: true }
      : { text: this.scoreText, mode: 'score' };
    if (this.queue.some((frame) => messageKey(frame) === messageKey(resting))) return;
    if (this.ambientWord) {
      // A STATE word is what the glass reads while nothing else owns it. It takes the sign at the
      // next legal moment — never in front of a word that is still inside its 1 s floor, because the
      // floor is the one promise the sign always keeps (owner brief, 2026-11-20). Against the other
      // resting face (the score) it therefore waits at most one dwell, which is imperceptible next
      // to the turn hand-over, and it never cuts a message.
      this.emit({ text: this.ambientWord, mode: this.ambientMode, ambient: true });
      return;
    }
    this.emit({ text: this.scoreText, mode: 'score' });
  }
  /**
   * Set (or clear) the steady resting word for a lasting state. It paints only when nothing else
   * owns the sign, so an active action message is preserved exactly as it was; when that message
   * finishes, `finish()` returns to this word instead of a blank beat. A null clears it and restores
   * the score.
   */
  setAmbient(text: string | null, mode: LedTone = 'score') {
    if (text === this.ambientWord && mode === this.ambientMode) return;
    this.ambientWord = text;
    this.ambientMode = mode;
    this.glanceDue = text === 'WAIT' && ++this.waits >= this.nextGlance;
    if (this.active || this.held || this.urgency) return;
    this.clearTimers();
    this.clearDwellQueue();
    if (this.glance()) return;
    this.rest();
    if (text) {
      // A state word is steady: no idle blink, no 2s blank beat.
      window.clearTimeout(this.idleTimer);
      window.clearTimeout(this.idleReturn);
    } else this.scheduleIdle();
  }
  /**
   * NOW AND THEN THE DOT LOOKS UP AT THE TABLE while the opponent thinks (owner, 2026-12-31): never on the first two waits of
   * a game, three times a game at most, once through, then the steady WAIT. It is not a message, so it holds nothing up:
   * whatever the opponent does takes the glass at once. A wait often begins under your own last "+3", so it is due, not lost.
   */
  private waits = 0;
  private glances = 0;
  private nextGlance = 3;
  private glanceDue = false;
  private glance(): boolean {
    if (!this.glanceDue || this.quiet || this.reduced() || this.glances >= 3) return false;
    this.glanceDue = false;
    this.glances++;
    this.nextGlance = this.waits + 4 + (this.eventCount + this.scoreText.charCodeAt(0)) % 4;
    const look = () => {
      if (this.active || this.held || !this.ambientWord) return;
      this.displayNow({ text: '', mode: 'ivory', motif: 'look' });
      this.shownAt = 0;
      this.idleReturn = window.setTimeout(() => this.rest(), faceDuration('look'));
    };
    const gate = this.delayUntilPaint();
    if (gate > 0) this.idleReturn = window.setTimeout(look, gate); else look();
    return true;
  }
  /** Scale a hold by Speed; never stretch under reduce-motion (caller already shortened). */
  private scaled(ms: number): number {
    const raw = this.holdScale();
    const scale = !Number.isFinite(raw) || raw <= 0 ? 0.5 : Math.max(0.45, Math.min(2, raw));
    return Math.round(ms * scale);
  }
  score(you: number, opp: number) {
    const next = `${you}:${opp}`;
    if (next === this.scoreText) return;
    this.scoreText = next;
    if (this.scoreHeld) { this.emit({ text: next, mode: 'score' }, { force: true }); return; }
    if (!this.active && !this.urgency && !this.frame.pulse && !this.frame.alarm) this.rest();
  }
  setQuiet(on: boolean) {
    if (on === this.quiet) return;
    this.quiet = on;
    if (on) {
      this.urgency = false;
      this.clearUrgencyPaint();
      if (!this.active) { this.clearTimers(); this.clearDwellQueue(); this.rest(); }
    } else {
      this.interact();
    }
  }
  phase(text: string) {
    if (this.quiet) {
      this.instruction = text;
      // A lesson keeps its own step words off the sign, but an idle wake blinking the OLD step is
      // a stale cue: drop it as soon as the step moves on, exactly as supersedeStep does in play.
      if (this.urgency && isObsoleteStepCue(this.frame.text, this.idleWord(text))) {
        this.urgency = false;
        this.clearUrgencyPaint();
        this.rest();
        this.scheduleIdle();
      }
      return;
    }
    if (text !== this.instruction) { this.stepMoved(text); return; }
    if (!isObsoleteStepCue(this.frame.text, text)
      && !(this.active && isObsoleteStepCue(this.active.message, text))) {
      return;
    }
    if (STEP_WORDS.has(text)) this.supersedeStep(text);
    else this.interact();
  }
  /** The step is done: every word that asked for it goes in this same moment, off the glass and out of the queue. */
  private stepMoved(text: string) {
    this.instruction = text;
    this.queue = this.queue.filter((frame) => !isCue(frame.text));
    this.pendingStep = null;
    if (STEP_WORDS.has(text)) {
      if (this.active && isCue(this.active.message) && !this.held) { this.clearTimers(); this.active = null; }
      this.supersedeStep(text);
      return;
    }
    if (this.held || (this.active && !isCue(this.active.message))) return;
    this.urgency = false;
    this.clearUrgencyPaint();
    this.clearTimers();
    this.active = null;
    if (!this.glance()) this.rest();
    this.scheduleIdle();
  }
  /** My turn begins: WAIT gives way to YOUR TURN, and YOUR TURN to the first step. Nothing in between. */
  turn() {
    if (this.quiet || this.held || (this.active && !isCue(this.active.message))) return;
    const step = this.instruction;
    this.active = null;
    this.event({ message: 'YOUR TURN', priority: 20, duration: 1300, mode: 'green' });
    if (STEP_WORDS.has(step)) this.pendingStep = step;
  }

  /**
   * Move to a new step word. Respect the 1s dwell on whatever is showing, but drop
   * obsolete SKIP/GROW/DRAW cues from the queue/active slot so THROW! (etc.) is next.
   */
  private supersedeStep(text: string) {
    // A drag is holding a word on the glass: remember the step that moved on and say it on release
    // instead of dropping the cue for the rest of the step.
    if (this.held) { this.pendingStep = text; return; }
    this.queue = this.queue.filter((frame) => !isObsoleteStepCue(frame.text, text));
    this.pendingStep = null;
    this.urgency = false;
    this.clearUrgencyPaint();
    // Stale step/skip hint or announcement: cancel its hold timer and queue the new word.
    if (this.active && isObsoleteStepCue(this.active.message, text)) {
      this.clearTimers();
      this.active = null;
      this.announceStep(text);
      return;
    }
    if (this.active) {
      this.pendingStep = text;
      return;
    }
    // Idle urgency / leftover face still showing an old step word.
    if (isObsoleteStepCue(this.frame.text, text)) {
      this.announceStep(text);
      return;
    }
    this.announceStep(text);
  }
  private clearTimers() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.idleTimer);
    window.clearTimeout(this.idleReturn);
    window.clearTimeout(this.blinkTimer);
  }
  private reduced() {
    return typeof document !== 'undefined' &&
      (document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion:reduce)').matches);
  }
  /** ~1/8 soft variance: sometimes drop the bang or shorten the hold. */
  private stepPersonality(text: string): { shown: string; duration: number } {
    const seed = (this.scoreText.charCodeAt(0) || 0) + this.eventCount + text.length;
    const roll = seed % 8;
    if (roll === 0 && text.endsWith('!')) return { shown: text.slice(0, -1), duration: this.scaled(1600) };
    if (roll === 1) return { shown: text, duration: this.scaled(1700) };
    return { shown: text, duration: this.scaled(2000) };
  }
  /**
   * Show GROW!/THROW!/DRAW! (blink in the last stretch), then score.
   * Always finishes the previous message first (queues if needed).
   */
  private announceStep(text: string) {
    if (this.held) return;
    if (this.active) {
      this.pendingStep = text;
      return;
    }
    this.pendingStep = null;
    this.clearTimers();
    this.urgency = false;
    this.clearUrgencyPaint();
    const { shown, duration } = this.reduced()
      ? { shown: text, duration: this.scaled(1200) }
      : this.stepPersonality(text);
    // Logical hold never undercuts the visual 1s floor.
    const hold = Math.max(this.dwellMs(), duration);
    const id = ++this.epoch;
    // Below WAIT (20) and play moments so a turn cue can still interrupt; above idle hints.
    this.active = { message: shown, priority: 18, duration: hold, mode: 'amber' };
    this.eventCount++;
    const gate = this.emit({ text: shown, mode: 'amber', compact: true });
    const blinkAt = gate + Math.max(320, hold - Math.min(500, Math.round(hold * 0.28)));
    this.blinkTimer = window.setTimeout(() => {
      if (id !== this.epoch || this.held) return;
      this.emit({ text: shown, mode: 'amber', compact: true, pulse: true });
    }, blinkAt);
    this.timer = window.setTimeout(() => this.finish(id), gate + hold);
  }
  /** A face or a line for this moment, or null. Never twice in a row for one kind. */
  private pickReaction(event: DisplayEvent): Reaction | null {
    if (!event.flavour || this.quiet) return null;
    return this.flavour.draw(event.flavour.kind, event.flavour.pool, event.key ?? `${event.message}:${this.eventCount}`);
  }
  /** Drop alarm/pulse on the current face without resetting its dwell clock. */
  private clearUrgencyPaint() {
    if (!this.frame.alarm && !this.frame.pulse) return;
    this.frame = { ...this.frame, alarm: false, pulse: false };
    this.show(this.frame);
  }
  /** The sign opens up with the player's finished games (lines a game; the 点 from a few games). */
  setPersonality(gamesPlayed: number) {
    this.flavour.setRivalCap(rivalCapFor(gamesPlayed));
    this.art.setGames(gamesPlayed);
  }
  private pickArt(event: DisplayEvent): LedArt | null {
    if (!event.anim?.length || this.reduced()) return null;
    const key = event.key ?? `${event.message}:${this.eventCount}`;
    return event.anim.find(art => this.art.take(art, key)) ?? null;
  }
  event(event: DisplayEvent) {
    if (this.scoreHeld) return;
    if (this.quiet && event.priority < 30) return;
    if (this.active && this.active.priority > event.priority) return;
    this.held = false;
    this.urgency = false;
    this.clearTimers();
    this.retireQueuedSteps();
    this.clearUrgencyPaint();
    this.active = event;
    this.eventCount++;
    // The match is over: its step went with it ("LOSS", the score, then a lost "THROW", 2026-12-31).
    if (event.priority >= 100) { this.pendingStep = null; this.instruction = 'FUTASAKU'; }
    const id = ++this.epoch;
    const reaction = this.reduced() ? null : this.pickReaction(event);
    const tone = event.flavour?.pool.tone ?? event.mode ?? 'amber';
    // Logical duration also respects the 1s visual floor so finish aligns with paint.
    const duration = Math.max(this.dwellMs(), event.duration);
    const gate = this.emit({
      text: event.message, mode: event.mode ?? 'amber', compact: event.message.length <= 12,
      ...(event.accent ? { flash: event.accent } : {}), ...(event.pulse ? { pulse: true } : {}), ...(event.keep ? { keep: true } : {}),
    });
    // The fact lands first and holds for its full duration. A picture (if one was earned) and a reaction may only follow it.
    const steps: { frame: DisplayFrame; ms: number }[] = [];
    const art = this.pickArt(event);
    if (art) steps.push({ frame: { text: '', mode: tone, motif: art }, ms: Math.max(this.dwellMs(), artDuration(art)) });
    if (reaction && 'face' in reaction) steps.push({ frame: { text: '', mode: tone, motif: reaction.face }, ms: Math.max(this.dwellMs(), faceDuration(reaction.face)) });
    else if (reaction) for (const beat of reaction.beats) steps.push({ frame: { text: beat, mode: tone, compact: true }, ms: this.dwellMs() });
    const next = () => {
      if (id !== this.epoch) return;
      const step = steps.shift();
      if (!step) { this.finish(id); return; }
      this.emit(step.frame);
      this.timer = window.setTimeout(next, step.ms);
    };
    this.timer = window.setTimeout(next, gate + duration);
  }
  hint(text: string) { if (this.quiet) return; this.event({ message: text, priority: 20, duration: 1050, mode: 'amber' }); }
  /**
   * Hold a word on the sign for the length of a drag; `release` restores the resting face.
   *
   * `immediate` is for a word that is a STATE CHANGE, not a drag (the in-game replay's REPLAY
   * sign): it must be on the glass in the same frame, because the board starts moving then. A
   * drag word keeps its dwell; a lesson's action line is already forced (`quiet`).
   */
  hold(text: string, mode: LedTone = 'amber', opts?: { immediate?: boolean }) {
    this.held = true;
    this.urgency = false;
    this.clearTimers();
    this.retireQueuedSteps();
    this.clearUrgencyPaint();
    this.active = null;
    // A lesson's action line owns the sign: it never waits behind the score, a result or any
    // other message (owner, 2026-10-20: the ACTION is always first in levels 1-10). Outside a
    // lesson (a drag word) the dwell is unchanged.
    this.emit({ text, mode, compact: text.length <= 12 }, { force: this.quiet || opts?.immediate === true });
  }
  /** Hold the score itself on the sign (the lesson that teaches the score); `release` ends it. */
  holdScore() {
    this.scoreHeld = true;
    this.held = true;
    this.urgency = false;
    this.clearTimers();
    this.clearDwellQueue();
    this.clearUrgencyPaint();
    this.active = null;
    this.emit({ text: this.scoreText, mode: 'score' }, { force: true });
  }
  release() {
    this.scoreHeld = false;
    if (!this.held) return;
    this.held = false;
    const next = this.pendingStep;
    this.pendingStep = null;
    if (next) {
      // The step moved on while a word was held: the new step word takes the glass (behind its own
      // dwell), so releasing a drag never leaves the sign on a score with the cue missing.
      this.announceStep(next);
      return;
    }
    this.rest();
    this.scheduleIdle();
  }
  private finish(id: number) {
    if (id !== this.epoch) return;
    this.active = null;
    // THE STEADY STATE WORD OWNS THE GAP. While the opponent thinks, the sign goes straight back to
    // its dim WAIT instead of a blank beat and a score the player is not looking at.
    if (this.ambientWord) {
      this.clearTimers();
      if (!this.glance()) this.rest();
      return;
    }
    if (this.pendingStep) {
      const next = this.pendingStep;
      this.pendingStep = null;
      this.announceStep(next);
      return;
    }
    // Prefer the next step word soon; otherwise a short blank beat, then score.
    if (STEP_WORDS.has(this.instruction)) {
      this.rest();
      this.scheduleIdle(2200);
      return;
    }
    this.emit({ text: '', mode: 'score' });
    this.idleReturn = window.setTimeout(() => {
      if (this.active || this.held || this.urgency) return;
      this.rest();
      this.scheduleIdle(8000);
    }, 2000);
  }
  private scheduleIdle(delay = 2500) {
    window.clearTimeout(this.idleTimer);
    if (this.active || this.held || this.urgency) return;
    // A LESSON is quiet by design (the window carries the words), but the sign must still come back
    // to life when the player goes idle — otherwise it sits dark for the whole level, which reads as
    // broken (owner, 2026-10-21). So `quiet` no longer suppresses the idle prompt; it only changes
    // which word is re-prompted and how long a message holds.
    if (this.instruction === 'WAIT' || this.instruction === 'OPPONENT TURN' || this.instruction === 'FUTASAKU') return;
    this.idleTimer = window.setTimeout(() => {
      if (this.active || this.held || this.urgency) return;
      this.idleCycles++;
      // Re-prompt the step word only — no idle motif chatter. In a lesson the instruction is an
      // action line ("TAP DRAW PILE"), so it is reduced to its step word first.
      const word = this.idleWord(this.instruction);
      if (!STEP_WORDS.has(word)) {
        // Blank beat — never touch sticky urgency (already guarded above).
        this.emit({ text: '', mode: 'score' });
        this.idleReturn = window.setTimeout(() => {
          if (this.active || this.held || this.urgency) return;
          this.rest();
          this.scheduleIdle(8000);
        }, 2000);
        return;
      }
      // Sticky urgency: keep blinking until the player starts the next move (tutorial spirit).
      const soft = (this.idleCycles + this.eventCount) % 8 === 0 && word.endsWith('!');
      this.urgency = true;
      this.clearDwellQueue();
      this.emit({ text: soft ? word.slice(0, -1) : word, mode: 'amber', pulse: true, alarm: true, compact: true });
    }, delay);
  }
  /**
   * A lesson went quiet, and the step word is only a phase name (DRAW / GROW / THROW). The idle
   * prompt above needs a step word to re-light, so a quiet sign gets one derived from the phase —
   * that is what makes the display come back to life instead of staying dark.
   */
  idleWord(word: string): string {
    if (STEP_WORDS.has(word)) return word;
    if (!this.quiet) return word;
    if (word === 'TAP DRAW PILE' || word === 'DRAW') return 'DRAW';
    if (word.startsWith('TAP LIT') || word.startsWith('PICK') || word.startsWith('CHOOSE')) return 'GROW';
    if (word.startsWith('THROW') || word.startsWith('TAP THROW')) return 'THROW';
    if (word.startsWith('TAP BLOOM') || word.startsWith('TAP »')) return 'GROW';
    return word;
  }
  interact() {
    window.clearTimeout(this.idleTimer);
    window.clearTimeout(this.idleReturn);
    this.idleCycles = 0;
    if (this.held) return;
    // Sticky idle urgency holds until hold/event/phase/reset — a fidget tap must not dismiss it.
    if (this.urgency) return;
    if (!this.active) {
      this.rest();
      this.scheduleIdle();
    }
  }
  reset(text: string, you = 0, opp = 0) {
    ++this.epoch;
    this.clearTimers();
    this.clearDwellQueue();
    this.active = null;
    this.held = false;
    this.urgency = false;
    this.pendingStep = null;
    this.eventCount = 0;
    this.flavour.reset();
    this.art.reset();
    this.idleCycles = 0;
    this.waits = 0;
    this.glances = 0;
    this.nextGlance = 3;
    this.glanceDue = false;
    this.instruction = text;
    this.scoreText = `${you}:${opp}`;
    this.shownAt = 0;
    this.frame = { text: '', mode: 'score' };
    if (STEP_WORDS.has(text)) {
      // Opening face is the step word (same as before — no 1s score flash first).
      this.announceStep(text);
    } else {
      this.emit({ text: this.scoreText, mode: 'score' }, { force: true });
      this.scheduleIdle();
    }
  }
  repaint() { this.show(this.frame); }
}
