// The ORDER of the peak moments (overnight UX 15.12).
//
// A right answer that completes a stage holds the card green (VERDICT_HOLD_MS) and then slides it
// out (CARD_EXIT_MS). The team document often lands BEFORE the reply (the server writes first), so
// the play screen used to open "stage cleared" at once, over the green banner, and the peak was
// never seen. The overlay now waits for the hold and the exit, so the moments come one after the
// other. The mission card leaves marks here (sent, peak started, settled); the play screen asks
// `stageClearedDelayMs`. Bounded: a lost reply never holds the overlay back for longer than the
// card itself is held (HELD_CARD_MAX_MS). Reduced motion has no hold, so nothing waits.
// Pinned by scripts/test-peak-order.ts.
import { VERDICT_HOLD_MS, HELD_CARD_MAX_MS } from './answerFeedback';
import { CARD_EXIT_MS } from './cardExit';

export const PEAK_SEQUENCE_MS = VERDICT_HOLD_MS + CARD_EXIT_MS;
/** While an answer is in flight, look again this soon. */
export const PEAK_RECHECK_MS = 120;

export interface PeakMarks { sentAt: number | null; peakAt: number | null }

const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** How long to wait before the stage cleared overlay opens. 0 = now. */
export function stageClearedDelayMs(marks: PeakMarks | null | undefined, nowMs: number, reducedMotion: boolean): number {
  if (reducedMotion === true || !marks || typeof marks !== 'object' || !num(nowMs)) return 0;
  const { sentAt, peakAt } = marks;
  const peakForThisAnswer = num(peakAt) && (!num(sentAt) || peakAt >= sentAt);
  if (peakForThisAnswer) {
    const since = nowMs - (peakAt as number);
    if (since < 0) return PEAK_SEQUENCE_MS; // clock moved back: one sequence at most
    return Math.max(0, PEAK_SEQUENCE_MS - since);
  }
  if (num(sentAt)) {
    const since = nowMs - sentAt;
    if (since >= 0 && since <= HELD_CARD_MAX_MS) return PEAK_RECHECK_MS;
  }
  return 0;
}

// The marks themselves: one phone, one mission card at a time.
let marks: PeakMarks = { sentAt: null, peakAt: null };
/** An answer left this phone; its verdict is not known yet. */
export function noteAnswerSent(at: number): void { marks = { sentAt: num(at) ? at : null, peakAt: null }; }
/** The right answer's green banner went up. */
export function notePeakStarted(at: number): void { marks = { ...marks, peakAt: num(at) ? at : null }; }
/** A wrong answer, a failure, or no peak to wait for. */
export function noteAnswerSettled(): void { marks = { sentAt: null, peakAt: null }; }
export function peakMarks(): PeakMarks { return { ...marks }; }
