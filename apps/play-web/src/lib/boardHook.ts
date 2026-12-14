// The collapsed leaderboard's header line (player-interface-alive).
//
// "Leaderboard #3" says where a team is, not what to do about it. The header
// now names the motivating number: the gap to the team directly above, or the
// lead over the team below. Pure and total: any malformed board degrades to a
// less specific verdict (`place`, then `unknown`), never a throw and never a
// negative or invented gap.

export interface BoardHookEntry { teamId: string; rank: number; score: number }

export type BoardHook =
  /** Own team not on the board (or the board is unreadable): keep the plain heading. */
  | { kind: 'unknown' }
  /** A place with no points sentence: time_only games, or scores that cannot be compared. */
  | { kind: 'place'; rank: number }
  /** Behind the team directly above by `gap` points. */
  | { kind: 'gap'; rank: number; gap: number; aboveRank: number }
  /** Same score as the team directly above. */
  | { kind: 'tie'; rank: number }
  /** First, ahead of second by `by` points. */
  | { kind: 'lead'; rank: number; by: number }
  /** First, sharing it. */
  | { kind: 'tiedLead'; rank: number }
  /** First and the only team on the board. */
  | { kind: 'alone'; rank: number };

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function boardHook(rankings: readonly BoardHookEntry[] | null | undefined, myTeamId: string, timeOnly: boolean): BoardHook {
  if (!Array.isArray(rankings)) return { kind: 'unknown' };
  const rows = rankings.filter((r): r is BoardHookEntry => !!r && typeof r.teamId === 'string' && finite(r.rank));
  const mine = rows.find((r) => r.teamId === myTeamId);
  if (!mine) return { kind: 'unknown' };
  const rank = mine.rank;
  if (timeOnly || !finite(mine.score)) return { kind: 'place', rank };

  const others = rows.filter((r) => r.teamId !== myTeamId);
  // Same rank, or a strictly better rank: the nearest such row is "the team above".
  const sameRank = others.filter((r) => r.rank === rank);
  const above = others.filter((r) => r.rank < rank).sort((x, y) => y.rank - x.rank)[0];

  if (rank === 1 || !above) {
    if (sameRank.length > 0) return { kind: 'tiedLead', rank };
    if (others.length === 0) return { kind: 'alone', rank };
    const below = others.filter((r) => r.rank > rank).sort((x, y) => x.rank - y.rank)[0];
    if (!below || !finite(below.score)) return { kind: 'place', rank };
    const by = mine.score - below.score;
    if (by > 0) return { kind: 'lead', rank, by };
    if (by === 0) return { kind: 'tiedLead', rank };
    return { kind: 'place', rank };
  }
  if (sameRank.length > 0) return { kind: 'tie', rank };
  if (!finite(above.score)) return { kind: 'place', rank };
  const gap = above.score - mine.score;
  if (gap > 0) return { kind: 'gap', rank, gap, aboveRank: above.rank };
  if (gap === 0) return { kind: 'tie', rank };
  return { kind: 'place', rank };
}

/** Did the team's rank improve between two sightings? The first sighting is not a rise. */
export function rankRose(prev: number | undefined, next: number | undefined): boolean {
  return finite(prev) && finite(next) && next < prev;
}
