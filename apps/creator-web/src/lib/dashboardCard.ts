// Pure decisions for the Dashboard game card and its post-run loop
// (overnight UX 15.12). No React, no Firebase: the vitest node lane runs them.
//
// What the card says must be TRUE: "0 runs" beside a live run, a shouted Latin
// "DEMO" for a creator called "Demo Creator", and "No description yet." filler
// on every new game were the audit's findings. The recap and the first-run
// milestone read only what `listMyRuns` already returns; nothing is invented.

export interface UserLike {
  displayName?: string | null;
  email?: string | null;
}

/**
 * The word the dashboard greets the creator by, in the casing they gave it, or
 * null when there is nothing human to say (the caller then greets without a
 * name). An email local part that looks like a generated id is not a name.
 */
export function greetingName(user: UserLike | null | undefined): string | null {
  if (!user || typeof user !== 'object') return null;
  const display = typeof user.displayName === 'string' ? user.displayName.trim() : '';
  if (display) return display.split(/\s+/)[0] || null;
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  const local = email.split('@')[0] ?? '';
  if (!local || local.length > 20 || /\d{3,}/.test(local)) return null;
  return local;
}

/** Runs to show on the card: never fewer than the run that is live right now. */
export function cardRunCount(playCount: unknown, live: boolean): number {
  const n = typeof playCount === 'number' && Number.isFinite(playCount) ? Math.max(0, Math.floor(playCount)) : 0;
  return live ? Math.max(n, 1) : n;
}

/** The description to show, or null: an empty card is better than filler copy. */
export function cardDescription(description: unknown): string | null {
  const s = typeof description === 'string' ? description.trim() : '';
  return s || null;
}

export interface RunRowLike {
  gameId: string;
  runId: string;
  gameTitle?: string;
  status?: string;
  launchedAt?: string | null;
  finishedAt?: string | null;
  createdAt?: string | null;
  participantCount?: number;
  isTestDrive?: boolean;
}

export interface RunRecap {
  runId: string;
  gameId: string;
  gameTitle: string;
  participantCount: number;
}

function isRealFinished(r: unknown): r is RunRowLike {
  if (!r || typeof r !== 'object') return false;
  const x = r as RunRowLike;
  return typeof x.gameId === 'string' && typeof x.runId === 'string'
    && x.status === 'finished' && x.isTestDrive !== true
    && typeof x.participantCount === 'number' && x.participantCount > 0;
}

function finishedMs(r: RunRowLike): number {
  const v = Date.parse(r.finishedAt ?? r.launchedAt ?? r.createdAt ?? '');
  return Number.isFinite(v) ? v : Number.NEGATIVE_INFINITY;
}

/**
 * The latest finished real run of each game: the "N people played" recap and the
 * "run it again" invitation hang off it. Test drives and runs nobody joined are
 * skipped, so the recap only ever reports a real event.
 */
export function latestRealRunByGame(runs: readonly unknown[] | null | undefined): Map<string, RunRecap> {
  const out = new Map<string, RunRecap & { at: number }>();
  if (!Array.isArray(runs)) return new Map();
  for (const r of runs) {
    if (!isRealFinished(r)) continue;
    const at = finishedMs(r);
    const prev = out.get(r.gameId);
    if (prev && prev.at >= at) continue;
    out.set(r.gameId, {
      runId: r.runId, gameId: r.gameId, gameTitle: r.gameTitle ?? '',
      participantCount: r.participantCount as number, at,
    });
  }
  return new Map([...out].map(([k, { at: _at, ...v }]) => [k, v]));
}

/**
 * The once-only "your first event is done" moment. Fires only when the creator
 * has exactly ONE finished real run (so an established creator is never told
 * their hundredth run was their first) and has not seen it yet.
 */
export function firstRunMilestone(runs: readonly unknown[] | null | undefined, seen: boolean): RunRecap | null {
  if (seen || !Array.isArray(runs)) return null;
  const real = runs.filter(isRealFinished);
  if (real.length !== 1) return null;
  const r = real[0];
  return { runId: r.runId, gameId: r.gameId, gameTitle: r.gameTitle ?? '', participantCount: r.participantCount as number };
}

const MILESTONE_PREFIX = 'rp-milestone-first-run';
export function firstRunMilestoneKey(uid: string | null | undefined): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return `${MILESTONE_PREFIX}:${clean || 'anon'}`;
}
