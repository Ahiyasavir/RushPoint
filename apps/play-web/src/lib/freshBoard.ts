// The published board, brought up to date for this team (change: player-ux-night-1227). Pure, total.
//
// The board is a snapshot refreshed on a throttle, so right after the last mission it still holds the
// old score while the phone (participantPoints, the same arithmetic) already has the new one. A team
// must never be told a lower final score than the one it just saw.
export interface BoardRow { teamId: string; rank: number; score: number; points?: number; speedBonus?: number }

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function freshenBoard<T extends BoardRow>(
  rows: T[], myTeamId: string, myScore: number, opts: { timeOnly: boolean; sealed: boolean },
): T[] {
  if (opts.timeOnly || opts.sealed || !finite(myScore) || !Array.isArray(rows)) return rows;
  const mine = rows.find((r) => r.teamId === myTeamId);
  if (!mine) return rows;
  const bonus = finite(mine.speedBonus) ? mine.speedBonus : 0;
  const boardPoints = finite(mine.points) ? mine.points : mine.score - bonus;
  if (!(boardPoints < myScore)) return rows;
  const next = rows.map((r) => (r === mine ? { ...r, points: myScore, score: myScore + bonus } : r));
  // Stable: teams level on score keep the order the server gave them.
  return next.sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
}
