// The play screen's two small celebrations (player-ui alive pass).
//
//   1. "+N" floats off the score pill when the team's score goes UP.
//   2. A short "stage cleared" overlay, once per stage per team.
//
// Both are decided here, pure and total: garbage in celebrates nothing and never throws.
// The first value a screen sees is a BASELINE (a reload mid-run must not replay a gain),
// a sealed test-mode run shows no number, and the once-per-stage memory fails OPEN: a phone
// that refuses sessionStorage still sees the overlay, it just may see it again after a reload.
//
// Pinned by scripts/test-play-celebrations.ts.
import { beatHasContent, type StoryBeat } from '@rushpoint/shared';

/** How long the "+N" rises and fades. Matches the `float-up` keyframe in tailwind.config.js. */
export const SCORE_FLOAT_MS = 700;
/** How long the stage-cleared overlay stays up before it removes itself. */
export const STAGE_CLEARED_MS = 1800;

function finite(n: unknown): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** The whole-number change to float (negative = a charge, e.g. a paid hint), or 0.
 *  `prev` null/undefined = first load (a baseline). */
export function scoreGain(prev: unknown, next: unknown, sealed: boolean): number {
  if (sealed) return 0;
  const a = finite(prev);
  const b = finite(next);
  if (a === null || b === null) return 0;
  const d = Math.round(b - a);
  return d === 0 ? 0 : d;
}

export interface StageLike {
  stageId: string;
  order: number;
  status: string;
  earnedScore?: number;
  tasks?: readonly { earnedScore?: number }[];
}

function stageList(stages: unknown): StageLike[] {
  if (!Array.isArray(stages)) return [];
  return stages.filter((s): s is StageLike =>
    !!s && typeof s === 'object' && typeof (s as StageLike).stageId === 'string');
}

/** The ids of every completed stage, in array order. */
export function completedStageIds(stages: unknown): string[] {
  return stageList(stages).filter((s) => s.status === 'completed').map((s) => s.stageId);
}

function orderOf(s: StageLike): number {
  return finite(s.order) ?? 0;
}

/** The stage that completed since `prevCompleted` was recorded, or null. `prevCompleted` null =
 *  first observation (a baseline). Several at once yield the LATEST, so the team sees one overlay. */
export function newlyClearedStage(prevCompleted: readonly string[] | null, stages: unknown): StageLike | null {
  if (!Array.isArray(prevCompleted)) return null;
  const fresh = stageList(stages).filter((s) => s.status === 'completed' && !prevCompleted.includes(s.stageId));
  if (fresh.length === 0) return null;
  return fresh.reduce((best, s) => (orderOf(s) > orderOf(best) ? s : best));
}

/** The stage's points to show, or null (sealed, nothing earned, or junk). */
export function stagePoints(stage: unknown, sealed: boolean): number | null {
  if (sealed || !stage || typeof stage !== 'object') return null;
  const st = stage as StageLike;
  const tasks = Array.isArray(st.tasks) ? st.tasks : [];
  const pts = finite(st.earnedScore) ?? tasks.reduce((n, tk) => n + (finite(tk?.earnedScore) ?? 0), 0);
  const whole = Math.round(pts);
  return whole > 0 ? whole : null;
}

/** 1-based position of the stage in play order, or null when it is not in the list. */
export function stageNumber(stages: unknown, stageId: string): number | null {
  const sorted = [...stageList(stages)].sort((a, b) => orderOf(a) - orderOf(b));
  const i = sorted.findIndex((s) => s.stageId === stageId);
  return i < 0 ? null : i + 1;
}

export function stageClearedKey(runId: string, teamId: string, stageId: string): string {
  return `rp-stage-cleared:${runId}:${teamId}:${stageId}`;
}

interface KeyStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** True unless this stage's overlay was already shown on this phone. Fails OPEN. */
export function shouldShowStageCleared(key: string, storage: KeyStore | null | undefined): boolean {
  if (!storage) return true;
  try { return storage.getItem(key) === null; } catch { return true; }
}

/** Remember that the overlay was shown. Never throws. */
export function markStageClearedShown(key: string, storage: KeyStore | null | undefined): void {
  if (!storage) return;
  try { storage.setItem(key, '1'); } catch { /* fail open: it may show again after a reload */ }
}

/**
 * The creator's own story card (StoryInterstitial) is already the stage moment: an outro on the
 * stage just cleared, or an intro on the stage that opens. Two cards at once is noise, so ours
 * steps aside. Total: junk covers nothing.
 */
export function storyCoversStage(
  narratives: ReadonlyArray<{ stageId?: string; status?: string; narrative?: { intro?: StoryBeat; outro?: StoryBeat } } | null> | null | undefined,
  clearedStageId: string,
): boolean {
  if (!Array.isArray(narratives)) return false;
  for (const n of narratives) {
    if (!n || typeof n !== 'object') continue;
    if (n.stageId === clearedStageId && beatHasContent(n.narrative?.outro)) return true;
    if (n.status === 'active' && beatHasContent(n.narrative?.intro)) return true;
  }
  return false;
}
