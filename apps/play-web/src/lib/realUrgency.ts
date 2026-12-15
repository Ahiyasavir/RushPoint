// REAL urgency on a mission countdown (change: player-notifications-and-real-urgency, Part A;
// overnight UX 15.12).
//
// Pressure only from a clock the SERVER enforces (a mission's time limit or its window), which
// reaches the phone as a duration. Two rules on top of the fuse's own phases
// (lib/timeLimitCountdown.ts):
//   1. the last minute is urgent (red, a gentle pulse; reduced motion keeps the colour only, in
//      index.css). A short sprint whose length is known does not START red: the floor applies from
//      half of it. A window whose length the phone does not know (the ring only ever saw part of it)
//      gets the plain one minute rule, so a window first seen at 50 s no longer draws green;
//   2. ONE short buzz when the countdown crosses ten seconds, once per mission, silent when muted,
//      under reduced motion, or where the phone cannot vibrate.
// Pure and total. Pinned by scripts/test-real-urgency.ts.
import { countdownPhase, type CountdownPhase } from './timeLimitCountdown';

export const URGENT_LAST_MS = 60_000;
export const BUZZ_AT_MS = 10_000;
/** One short pulse: a tap on the wrist, not an alarm. */
export const URGENT_BUZZ: number[] = [90];

const DEPTH: Record<CountdownPhase, number> = { calm: 0, hurry: 1, critical: 2, final: 3, up: 4 };

const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * The phase to draw: the fuse's own phase, never less urgent than the last minute rule.
 * `lengthKnown` = `total` is the mission's real length (a time limit); false for a window whose
 * whole the phone never saw.
 */
export function urgentCountdownPhase(left: number, total: number | null | undefined, lengthKnown = true): CountdownPhase {
  if (!num(left)) return 'calm';
  const base = countdownPhase(left, total);
  const cap = lengthKnown && num(total) && total > 0 ? total / 2 : Infinity;
  const floor: CountdownPhase = left <= 0 ? 'up'
    : left <= Math.min(BUZZ_AT_MS, cap) ? 'final'
      : left <= Math.min(URGENT_LAST_MS, cap) ? 'critical'
        : 'calm';
  return DEPTH[floor] > DEPTH[base] ? floor : base;
}

/** The phase ENTERED going from `prevLeft` to `left` (same rules as countdownMilestone), or null. */
export function urgentMilestone(prevLeft: number | null | undefined, left: number, total: number | null | undefined, lengthKnown = true): CountdownPhase | null {
  if (!num(prevLeft) || !num(left) || left >= prevLeft) return null;
  const before = urgentCountdownPhase(prevLeft, total, lengthKnown);
  const now = urgentCountdownPhase(left, total, lengthKnown);
  return DEPTH[now] > DEPTH[before] ? now : null;
}

/** The ten second buzz, or null. Fires only on the tick that CROSSES the line. */
export function tenSecondBuzz(
  prevLeft: number | null | undefined,
  left: number,
  env: { alreadyBuzzed: boolean; soundOn: boolean; reducedMotion: boolean; supported: boolean },
): number[] | null {
  if (!env || typeof env !== 'object') return null;
  if (env.alreadyBuzzed === true || env.soundOn !== true || env.reducedMotion === true || env.supported !== true) return null;
  if (!num(prevLeft) || !num(left)) return null;
  if (!(prevLeft > BUZZ_AT_MS && left <= BUZZ_AT_MS && left > 0)) return null;
  return [...URGENT_BUZZ];
}
