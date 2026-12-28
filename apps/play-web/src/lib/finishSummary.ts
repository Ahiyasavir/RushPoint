// The finish screen's decisions (change: player-simplify, G). Pure and total:
// no DOM, no React, any input maps. Pinned by scripts/test-finish-summary.ts.
//
// - A podium needs three teams. One or two teams drew a lone tower that only
//   repeated the board right under it.
// - The stats say what the player lived through: missions done and time. The
//   score is the screen's hero already, so it is not said twice. "Stages done",
//   "fastest stage" and "hints used" were the game's own vocabulary, not the
//   player's, and are gone.
// - ONE share button. When there is more than one thing to share (a team photo,
//   a podium) the same button opens a short choice, result first.
// - The rank row keeps its space while the board can still arrive, so the score
//   card does not jump when the rank lands.

export const PODIUM_MIN_TEAMS = 3;

export function showPodium(rankingsCount: number): boolean {
  return Number.isFinite(rankingsCount) && rankingsCount >= PODIUM_MIN_TEAMS;
}

interface StageLike { tasks?: ReadonlyArray<{ status?: string }> | null }

export function countMissionsDone(stages: ReadonlyArray<StageLike> | null | undefined): number {
  if (!Array.isArray(stages)) return 0;
  let n = 0;
  for (const s of stages) {
    const tasks = s?.tasks;
    if (!Array.isArray(tasks)) continue;
    for (const task of tasks) if (task?.status === 'completed') n += 1;
  }
  return n;
}

export type FinishStat =
  | { kind: 'missions'; count: number }
  | { kind: 'time'; seconds: number | null };

export function finishStats(input: { isTimeOnly: boolean; totalSec: number | null | undefined; missionsDone: number }): FinishStat[] {
  const stats: FinishStat[] = [{ kind: 'missions', count: Math.max(0, input.missionsDone | 0) }];
  // time_only: the time IS the hero number, so it is not repeated here.
  if (!input.isTimeOnly) {
    const s = input.totalSec;
    stats.push({ kind: 'time', seconds: typeof s === 'number' && Number.isFinite(s) ? s : null });
  }
  return stats;
}

export type ShareChoice = 'result' | 'photo' | 'podium';

export function finishShareChoices(input: { hasPhoto: boolean; podiumShown: boolean }): {
  mode: 'direct' | 'choose';
  choices: ShareChoice[];
} {
  const choices: ShareChoice[] = ['result'];
  if (input.hasPhoto) choices.push('photo');
  if (input.podiumShown) choices.push('podium');
  return { mode: choices.length > 1 ? 'choose' : 'direct', choices };
}

export function rankSlot(input: { published: boolean; rank: number | null | undefined }): 'rank' | 'reserve' | 'none' {
  const r = input.rank;
  if (typeof r === 'number' && Number.isFinite(r) && r >= 1) return 'rank';
  return input.published ? 'none' : 'reserve';
}
