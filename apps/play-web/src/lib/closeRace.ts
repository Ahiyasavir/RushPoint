// The "close race" line (change: player-notifications-and-real-urgency, Part A; overnight UX 15.12).
//
// One quiet, TRUE line from the published live board: the team directly ahead is within reach
// ("עוד N נקודות ואתם עוקפים את X"), or the team directly behind is close ("X רק N נקודות
// מאחוריכם"). Players are minors (ICO Children's Code, standard 13), so the rules live here:
//   - only a published board, only a live run, never test mode, never a time only game;
//   - never about last place: no line for a team in last place (shared or not), and a team in last
//     place is never named as the one behind;
//   - only the DIRECTLY adjacent team, and only with a real points gap (level is not close);
//   - the overtake line wins when both are true: it is something the team can do;
//   - at most once per board change: the play screen shows a line only when its key is new.
// Pure and total. Pinned by scripts/test-close-race.ts.
import type { RankRow } from './rankChange';

export type CloseRaceLine =
  | { kind: 'ahead'; teamName: string; gap: number }
  | { kind: 'behind'; teamName: string; gap: number };

export const CLOSE_RACE_MIN_MARGIN = 10;
export const CLOSE_RACE_SHARE = 0.1;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** "Within reach": about a tenth of the scores at play, never under a small floor. */
export function closeRaceMargin(a: number, b: number): number {
  const top = Math.max(finite(a) ? a : 0, finite(b) ? b : 0);
  return Math.max(CLOSE_RACE_MIN_MARGIN, Math.round(top * CLOSE_RACE_SHARE));
}

function clean(rows: unknown): RankRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is RankRow => !!r && typeof r === 'object'
    && typeof (r as RankRow).teamId === 'string' && finite((r as RankRow).rank));
}

const nameOf = (r: RankRow): string | null =>
  typeof r.teamName === 'string' && r.teamName.trim().length > 0 ? r.teamName.trim() : null;

export function closeRaceLine(
  rows: readonly RankRow[] | null | undefined,
  myTeamId: string,
  opts: { live: boolean; published: boolean; timeOnly: boolean; sealed: boolean },
): CloseRaceLine | null {
  if (!opts || typeof opts !== 'object') return null;
  if (opts.live !== true || opts.published !== true || opts.timeOnly === true || opts.sealed === true) return null;
  const board = clean(rows);
  const me = board.find((r) => r.teamId === myTeamId);
  if (!me || !finite(me.score) || board.length < 2) return null;
  const lastRank = Math.max(...board.map((r) => r.rank));
  if (me.rank >= lastRank) return null; // never a line for a team in last place

  const others = board.filter((r) => r.teamId !== myTeamId);
  const aheadRanks = others.filter((r) => r.rank < me.rank).map((r) => r.rank);
  const behindRanks = others.filter((r) => r.rank > me.rank).map((r) => r.rank);

  if (aheadRanks.length > 0) {
    const nearest = Math.max(...aheadRanks);
    const cands = others.filter((r) => r.rank === nearest && finite(r.score) && r.score > me.score);
    if (cands.length === 1) {
      const a = cands[0];
      const gap = Math.round(a.score - me.score);
      const name = nameOf(a);
      if (name && gap > 0 && gap <= closeRaceMargin(a.score, me.score)) return { kind: 'ahead', teamName: name, gap };
    }
  }
  if (behindRanks.length > 0) {
    const nearest = Math.min(...behindRanks);
    if (nearest >= lastRank) return null; // the team behind is last: never named
    const cands = others.filter((r) => r.rank === nearest && finite(r.score) && r.score < me.score);
    if (cands.length === 1) {
      const b = cands[0];
      const gap = Math.round(me.score - b.score);
      const name = nameOf(b);
      if (name && gap > 0 && gap <= closeRaceMargin(me.score, b.score)) return { kind: 'behind', teamName: name, gap };
    }
  }
  return null;
}

/** What makes two lines "the same line", so a board change that says nothing new stays quiet. */
export function closeRaceKey(line: CloseRaceLine | null | undefined): string | null {
  if (!line || typeof line !== 'object') return null;
  return `${line.kind}:${line.teamName}:${line.gap}`;
}
