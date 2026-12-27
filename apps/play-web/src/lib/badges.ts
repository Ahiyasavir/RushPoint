// The badge album (player-ux-hooked). Pure and total; pinned by scripts/test-play-badges.ts.
//
// Every badge is a fact about the team's own run: no luck, no speed, no calendar. So nothing can
// be "lost", a reload changes nothing, and there is no reason to hurry or to keep checking the
// phone. A locked slot is listed only when this team can really earn it (players are teens: an
// unreachable slot in a collection would be a hook made of nothing).
//
// No "right first time" badge: the server records wrong answers only for some mission settings.

export type BadgeId = 'start' | 'camera' | 'solver' | 'streak' | 'explorer' | 'half' | 'crew' | 'flash' | 'finish';

export interface BadgeRecord { taskId: string; status: string; completedAt?: string; photoUrl?: string }

export interface BadgeInput {
  /** Every mission record of the run, all stages. */
  records: readonly BadgeRecord[];
  /** taskId -> mission type, for the missions this phone has been shown (lib/missionMemory.ts). */
  kinds: Readonly<Record<string, string>>;
  phones: number;
  teamMode: boolean;
  flashWon: boolean;
  sealed: boolean;
  progress: { done: number; total: number };
}

export interface Badge { id: BadgeId; earned: boolean }

const SOLVER_KINDS = new Set(['quiz', 'numeric', 'sequence', 'smart_station']);
const ROW = 3;

/** Longest run of completed missions with no skip between them, in the order they ended. */
function longestRow(records: readonly BadgeRecord[]): number {
  const ended = records
    .filter((r) => r.status === 'completed' || (r.status === 'skipped' && !!r.completedAt))
    .sort((a, b) => (Date.parse(a.completedAt ?? '') || 0) - (Date.parse(b.completedAt ?? '') || 0));
  let best = 0;
  let row = 0;
  for (const r of ended) {
    row = r.status === 'completed' ? row + 1 : 0;
    best = Math.max(best, row);
  }
  return best;
}

export function albumBadges(input: BadgeInput): Badge[] {
  if (!input || input.sealed) return [];
  const records = Array.isArray(input.records) ? input.records.filter((r): r is BadgeRecord => !!r && typeof r.taskId === 'string') : [];
  const kinds = input.kinds ?? {};
  const done = Number(input.progress?.done) || 0;
  const total = Number(input.progress?.total) || 0;
  const completed = records.filter((r) => r.status === 'completed');
  const seen = records.map((r) => kinds[r.taskId]).filter((k): k is string => typeof k === 'string');
  const camera = completed.some((r) => !!r.photoUrl || kinds[r.taskId] === 'photo');
  const solver = completed.some((r) => SOLVER_KINDS.has(kinds[r.taskId] ?? ''));
  const explorer = new Set(completed.map((r) => kinds[r.taskId]).filter(Boolean)).size >= ROW;

  const slot = (id: BadgeId, listed: boolean, earned: boolean): Badge[] => (listed || earned ? [{ id, earned }] : []);
  return [
    ...slot('start', total > 0, completed.length > 0),
    ...slot('camera', seen.includes('photo'), camera),
    ...slot('solver', seen.some((k) => SOLVER_KINDS.has(k)), solver),
    ...slot('streak', total >= ROW, longestRow(records) >= ROW),
    ...slot('explorer', new Set(seen).size >= ROW, explorer),
    ...slot('half', total >= 4, total >= 4 && done * 2 >= total),
    ...slot('crew', input.teamMode === true, input.teamMode === true && input.phones >= 2),
    ...slot('flash', false, input.flashWon === true),
    ...slot('finish', total > 0, total > 0 && done >= total),
  ];
}

/** x centres of a row of badge discs, centred on the 1080 px share card. */
export function badgeRowX(count: number): number[] {
  const step = 106;
  return Array.from({ length: count }, (_, i) => 540 + (i - (count - 1) / 2) * step);
}

/** Badges that are the team's because of THIS mission: never the ones about phones or flashes. */
export function newBadges(input: BadgeInput, taskId: string): BadgeId[] {
  const records = Array.isArray(input?.records) ? input.records : [];
  if (!records.some((r) => r?.taskId === taskId && r.status === 'completed')) return [];
  const before: BadgeInput = {
    ...input,
    records: records.map((r) => (r?.taskId === taskId ? { taskId: r.taskId, status: 'unassigned' } : r)),
    progress: { done: Math.max(0, (Number(input.progress?.done) || 0) - 1), total: Number(input.progress?.total) || 0 },
  };
  const had = new Set(albumBadges(before).filter((b) => b.earned).map((b) => b.id));
  return albumBadges(input)
    .filter((b) => b.earned && !had.has(b.id) && b.id !== 'crew' && b.id !== 'flash')
    .map((b) => b.id);
}
