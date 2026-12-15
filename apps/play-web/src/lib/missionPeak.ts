// The mission card's peak moments (overnight UX 2026-12-15, plan items P1 P5 P6 P9 P11).
//
//   P1/P11  a right answer gets ONE clear moment: a green banner with a short line that varies
//           between missions (stable per mission, so a test can pin it) and the points, when
//           the points are known. A streak upgrades the line. The line is a content surprise,
//           never a random number of points.
//   P5      a sealed mission that opens on this phone plays "you made it" for ARRIVAL_MOMENT_MS.
//   P6      a new mission card enters over MISSION_ENTER_MS (the CSS owns the motion).
//   P9      a photo mission states its reward before capture.
//
// Pure and total: every function answers for any input and never throws.
// Pinned by scripts/test-mission-peak.ts.

/** The celebration lines, as i18n keys under `t.task` (short: they are read in half a second). */
export const CHEER_KEYS = ['cheer0', 'cheer1', 'cheer2', 'cheer3', 'cheer4', 'cheer5'] as const;
export type CheerKey = typeof CHEER_KEYS[number];

/** From this many right answers in a row the line says the streak instead. */
export const STREAK_LINE_FROM = 3;

/** How long the "you made it" moment covers an opened mission. */
export const ARRIVAL_MOMENT_MS = 800;
/** The new mission card's entrance (matches .rp-mission-enter in index.css). */
export const MISSION_ENTER_MS = 240;

export type CheerLine = { kind: 'cheer'; key: CheerKey } | { kind: 'streak'; n: number };

function whole(n: unknown): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null;
}

/** A small stable hash of the mission id, so the same mission always gets the same line. */
function stableIndex(id: unknown, size: number): number {
  const s = typeof id === 'string' ? id : '';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return size > 0 ? h % size : 0;
}

/** The line for a right answer on `taskId`, given the streak INCLUDING this answer. */
export function cheerLine(taskId: string, streak: number): CheerLine {
  const n = whole(streak);
  if (n !== null && n >= STREAK_LINE_FROM) return { kind: 'streak', n: Math.floor(streak) };
  return { kind: 'cheer', key: CHEER_KEYS[stableIndex(taskId, CHEER_KEYS.length)] };
}

/**
 * The streak the banner speaks of: the SAME trailing run the header's streak chip counts
 * (`computeStreak` over the team's records), plus this answer when its record has not landed
 * on this phone yet. One number on screen, never two that disagree.
 */
export function streakIncludingThis(trailing: number, thisCounted: boolean): number {
  const n = typeof trailing === 'number' && Number.isFinite(trailing) && trailing > 0 ? Math.floor(trailing) : 0;
  return thisCounted === true ? Math.max(1, n) : n + 1;
}

export interface PointsInput {
  /** The completed record's stored score, once the team document has it. */
  earned?: number;
  /** The authored value on the mission. */
  pointValue?: number;
  preset?: string;
  /** Test mode: the run shows no score at all. */
  sealed?: boolean;
  /** The mission scores by WHICH answer was given, so the authored value says nothing. */
  scoredByAnswer?: boolean;
}

/**
 * The points the green banner may claim, or null for "show the line only".
 * Never invented: the stored score first; before it lands, the authored value only where it
 * IS the score (fixed points, one value for any right answer).
 */
export function rightAnswerPoints(input: PointsInput): number | null {
  if (!input || typeof input !== 'object') return null;
  if (input.sealed === true || input.preset === 'time_only') return null;
  const earned = whole(input.earned);
  if (earned !== null) return earned > 0 ? earned : null;
  if (input.preset !== 'fixed_points_speed' || input.scoredByAnswer === true) return null;
  const pv = whole(input.pointValue);
  return pv !== null && pv > 0 ? pv : null;
}

/**
 * A photo mission's reward before capture: "+150 after approval" or "+150", or null.
 * Only where the authored value IS what the team earns (fixed points): under smart scoring a
 * mission worth 150 can pay 40, and a number on the card is a promise to a child.
 */
export function photoReward(input: {
  pointValue?: number; preset?: string; sealed?: boolean; needsReview: boolean;
}): { points: number; afterApproval: boolean } | null {
  if (!input || typeof input !== 'object') return null;
  if (input.sealed === true || input.preset !== 'fixed_points_speed') return null;
  const pv = whole(input.pointValue);
  if (pv === null || pv <= 0) return null;
  return { points: pv, afterApproval: input.needsReview === true };
}

/** The two peak buzzes. Short, and unlike each other so the hand learns them. */
export const PEAK_VIBRATE: Record<'right' | 'arrival', number[]> = {
  right: [25, 45, 60],
  arrival: [40, 70, 40, 70, 90],
};

/** Which buzz to play, or null: the mute toggle, reduced motion and a missing API all win. */
export function peakVibration(
  kind: 'right' | 'arrival',
  env: { soundOn: boolean; reducedMotion: boolean; supported: boolean },
): number[] | null {
  if (!env || env.soundOn !== true || env.reducedMotion === true || env.supported !== true) return null;
  return PEAK_VIBRATE[kind] ?? null;
}

/** Did this mission just open on THIS phone (seen sealed here, open now)? A reload never replays it. */
export function isArrivalMoment(seenSealed: readonly string[], taskId: string, sealedNow: boolean): boolean {
  if (!Array.isArray(seenSealed) || typeof taskId !== 'string' || !taskId) return false;
  return sealedNow !== true && seenSealed.includes(taskId);
}

const SEALED_MEMORY = 20;

/** Remember a mission seen sealed (bounded, newest kept). */
export function rememberSealed(seenSealed: readonly string[], taskId: string, sealedNow: boolean): string[] {
  const list = Array.isArray(seenSealed) ? seenSealed.filter((x) => typeof x === 'string') : [];
  if (sealedNow !== true || typeof taskId !== 'string' || !taskId || list.includes(taskId)) return list;
  return [...list, taskId].slice(-SEALED_MEMORY);
}
