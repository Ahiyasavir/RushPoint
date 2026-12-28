// The live social pull (overnight-ux-2026-12-15, P10).
//
// When the PUBLISHED board moves, one friendly line: "you passed X!" or "X passed you, N points
// ahead". Players are minors (ICO Children's Code, standard 13), so the rules are strict and
// live here rather than in a component:
//   - only during a live run and only on a published board;
//   - the first sighting is a baseline, never a toast;
//   - never a line about last place: being passed INTO last place stays silent;
//   - at most ONE toast per board change: the nearest team wins;
//   - drawing level is not passing (strict rank order on both sides).
// Pure and total; covered by scripts/test-play-rank-change.ts.

export interface RankRow { teamId: string; rank: number; score: number; teamName: string }

export type RankToast =
  | { kind: 'passed'; teamName: string }
  | { kind: 'passedBy'; teamName: string; gap: number | null };

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function clean(rows: unknown): RankRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is RankRow => !!r && typeof r === 'object'
    && typeof (r as RankRow).teamId === 'string' && finite((r as RankRow).rank));
}

export function rankChangeToast(
  prev: readonly RankRow[] | null | undefined,
  next: readonly RankRow[] | null | undefined,
  myTeamId: string,
  opts: { live: boolean; published: boolean; timeOnly: boolean },
): RankToast | null {
  if (!opts || !opts.live || !opts.published) return null;
  const before = clean(prev);
  const after = clean(next);
  if (before.length === 0 || after.length === 0) return null;
  const mePrev = before.find((r) => r.teamId === myTeamId);
  const meNext = after.find((r) => r.teamId === myTeamId);
  if (!mePrev || !meNext) return null;
  const prevRank = new Map(before.map((r) => [r.teamId, r.rank]));
  const named = (r: RankRow) => typeof r.teamName === 'string' && r.teamName.trim().length > 0;

  const others = after.filter((r) => r.teamId !== myTeamId && prevRank.has(r.teamId));
  // Teams that were strictly above me and are now strictly below.
  const passed = others.filter((r) => (prevRank.get(r.teamId) as number) < mePrev.rank && r.rank > meNext.rank);
  // Teams that were strictly below me and are now strictly above.
  const passedBy = others.filter((r) => (prevRank.get(r.teamId) as number) > mePrev.rank && r.rank < meNext.rank);

  if (meNext.rank < mePrev.rank && passed.length > 0) {
    const nearest = [...passed].sort((x, y) => x.rank - y.rank)[0];
    return named(nearest) ? { kind: 'passed', teamName: nearest.teamName.trim() } : null;
  }
  if (meNext.rank > mePrev.rank && passedBy.length > 0) {
    const lastRank = Math.max(...after.map((r) => r.rank));
    if (meNext.rank >= lastRank) return null; // never announce last place, shared or not
    const nearest = [...passedBy].sort((x, y) => y.rank - x.rank)[0];
    if (!named(nearest)) return null;
    const gap = !opts.timeOnly && finite(nearest.score) && finite(meNext.score) && nearest.score - meNext.score > 0
      ? nearest.score - meNext.score : null;
    return { kind: 'passedBy', teamName: nearest.teamName.trim(), gap };
  }
  return null;
}
