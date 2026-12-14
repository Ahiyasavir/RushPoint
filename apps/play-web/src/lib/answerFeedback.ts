// The answer verdict on the mission card (race 10.12 debrief, player feel). A right
// answer used to get a blip and a slide with nothing on the card saying "right"; a
// wrong one got a small red line far below the inputs. These are the decisions behind
// the new verdict, kept pure so they are tested (scripts/test-answer-feedback.ts).
//
// Total: every function answers for any input and never throws.

/** How long a right answer holds its green state before the card leaves. */
export const VERDICT_HOLD_MS = 450;

/**
 * The longest an answer card is kept on screen while its answer is in flight. The server writes
 * the next mission before the reply arrives, so the card is held to show the verdict; this bound
 * releases it whatever happens (a lost reply, a bug), so a hold can never strand a team.
 */
export const HELD_CARD_MAX_MS = 8_000;

/** The wrong-answer shake (matches .rp-wrong-shake in index.css). */
export const WRONG_SHAKE_MS = 300;

/** Hold for a right answer: none under reduced motion, so nothing waits on a flourish. */
export function verdictHoldMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : VERDICT_HOLD_MS;
}

/** An empty field: the submit nudges (focus + shake) instead of calling the server. */
export function isBlankAnswer(value: string | null | undefined): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

/**
 * Is this rejection a WRONG ANSWER (shake, buzz) rather than a failure (network,
 * capacity)? Reads the structured code and the near-miss marker only, never the
 * message text (the failureCopy.ts rule).
 */
export function isWrongAnswerRejection(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const nm = (e as { details?: { nearMiss?: unknown } }).details?.nearMiss;
  if (nm && typeof nm === 'object') return true;
  const code = (e as { code?: unknown }).code;
  if (typeof code !== 'string') return false;
  return code.replace(/^functions\//, '') === 'failed-precondition';
}

/** Tries left on a mission with an attempt limit, or null when there is no limit to show. */
export function attemptsLeft(limit: number | undefined, wrongSoFar: number): number | null {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) return null;
  const used = typeof wrongSoFar === 'number' && Number.isFinite(wrongSoFar) ? Math.max(0, wrongSoFar) : 0;
  return Math.max(0, Math.floor(limit - used));
}
