// Where the team stands, for the "mission done" screen (change: player-ux-night-1227). Pure and total.
//
// From the published board only. The board lags a few seconds behind the phone, so the team's own
// fresh score replaces its row (never lowering it) and the ranks are recounted. Players are minors
// (ICO Children's Code, standard 13): a team in last place gets nothing, and the line about a
// neighbour follows closeRace.ts exactly.
import { closeRaceLine, type CloseRaceLine } from './closeRace';
import type { RankRow } from './rankChange';

export interface DoneStanding { rank: number; of: number; line: CloseRaceLine | null }

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function doneStanding(
  rows: readonly RankRow[] | null | undefined,
  myTeamId: string,
  myScore: number,
  opts: { live: boolean; published: boolean; timeOnly: boolean; sealed: boolean },
): DoneStanding | null {
  if (!opts || opts.live !== true || opts.published !== true || opts.timeOnly === true || opts.sealed === true) return null;
  if (!Array.isArray(rows)) return null;
  const board = rows.filter((r): r is RankRow => !!r && typeof r.teamId === 'string' && finite(r.score));
  const mine = board.find((r) => r.teamId === myTeamId);
  if (!mine || board.length < 2) return null;
  const score = finite(myScore) ? Math.max(myScore, mine.score) : mine.score;
  const scored = board.map((r) => (r.teamId === myTeamId ? { ...r, score } : r));
  const ranked = scored.map((r) => ({ ...r, rank: 1 + scored.filter((o) => o.score > r.score).length }));
  const rank = ranked.find((r) => r.teamId === myTeamId)!.rank;
  if (rank >= Math.max(...ranked.map((r) => r.rank))) return null;
  return { rank, of: ranked.length, line: closeRaceLine(ranked, myTeamId, opts) };
}
