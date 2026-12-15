import { describe, expect, it } from 'vitest';
import type { LiveRunSummary } from '@rushpoint/shared';
import {
  LIVE_RUNS_POLL_MS,
  barMode,
  dockPlacement,
  livePillTarget,
  pollDelayFor,
  recentLiveRuns,
  selectFeaturedRun,
  shouldShowBar,
} from '../liveRunsPolling';

function run(over: Partial<LiveRunSummary> & { runId: string }): LiveRunSummary {
  return {
    ownerUid: 'o1',
    gameId: 'g1',
    gameTitle: 'Game',
    accessCode: 'ABC123',
    participantCount: 0,
    launchedAt: null,
    unackedAlerts: 0,
    ...over,
  };
}

describe('liveRunsPolling — poll cadence', () => {
  it('polls every 10s while visible with subscribers', () => {
    expect(LIVE_RUNS_POLL_MS).toBe(10_000);
    expect(pollDelayFor({ hidden: false, subscribers: 1 })).toBe(10_000);
  });

  it('pauses (null) while the tab is hidden', () => {
    expect(pollDelayFor({ hidden: true, subscribers: 3 })).toBeNull();
  });

  it('pauses (null) when nothing is subscribed', () => {
    expect(pollDelayFor({ hidden: false, subscribers: 0 })).toBeNull();
  });
});

describe('liveRunsPolling — featured run selection', () => {
  it('returns null for no runs', () => {
    expect(selectFeaturedRun([])).toBeNull();
    expect(selectFeaturedRun(null)).toBeNull();
  });

  it('returns the only run', () => {
    const a = run({ runId: 'r1' });
    expect(selectFeaturedRun([a])).toBe(a);
  });

  it('prefers the most recently launched run, nulls last', () => {
    const older = run({ runId: 'r1', launchedAt: '2026-07-20T10:00:00.000Z' });
    const newer = run({ runId: 'r2', launchedAt: '2026-07-21T10:00:00.000Z' });
    const never = run({ runId: 'r3', launchedAt: null });
    expect(selectFeaturedRun([older, newer, never])).toBe(newer);
    expect(selectFeaturedRun([never, older])).toBe(older);
  });

  // Race to Zion 14.10 (D08): three empty runs were launched that morning by mistake, and the bar
  // led to the newest of them while the real run, launched two days earlier, held every team.
  it('D08: the run with players beats an empty run launched after it', () => {
    const real = run({ runId: 'real', launchedAt: '2026-10-12T15:00:00.000Z', participantCount: 60, updatedAt: '2026-10-14T06:40:00.000Z' });
    const dup = run({ runId: 'dup', launchedAt: '2026-10-14T06:25:00.000Z', participantCount: 0, updatedAt: '2026-10-14T06:25:00.000Z' });
    expect(selectFeaturedRun([dup, real])?.runId).toBe('real');
  });

  it('D08: between two runs with players, the one played most recently wins', () => {
    const a = run({ runId: 'a', launchedAt: '2026-10-14T06:00:00.000Z', participantCount: 4, updatedAt: '2026-10-14T06:05:00.000Z' });
    const b = run({ runId: 'b', launchedAt: '2026-10-12T06:00:00.000Z', participantCount: 4, updatedAt: '2026-10-14T08:00:00.000Z' });
    expect(selectFeaturedRun([a, b])?.runId).toBe('b');
  });

  it('tie-breaks deterministically on runId', () => {
    const a = run({ runId: 'aaa', launchedAt: '2026-07-21T10:00:00.000Z' });
    const b = run({ runId: 'bbb', launchedAt: '2026-07-21T10:00:00.000Z' });
    expect(selectFeaturedRun([a, b])).toBe(a);
    expect(selectFeaturedRun([b, a])).toBe(a);
  });
});

describe('liveRunsPolling — bar visibility', () => {
  const featured = run({ runId: 'r1', gameId: 'g1' });

  it('is hidden when unauthenticated or there is no live run', () => {
    expect(shouldShowBar({ authed: false, featured, pathname: '/' })).toBe(false);
    expect(shouldShowBar({ authed: true, featured: null, pathname: '/' })).toBe(false);
  });

  it('is shown on ordinary routes', () => {
    expect(shouldShowBar({ authed: true, featured, pathname: '/' })).toBe(true);
    expect(shouldShowBar({ authed: true, featured, pathname: '/gallery' })).toBe(true);
    expect(shouldShowBar({ authed: true, featured, pathname: '/build/g1' })).toBe(true);
  });

  it('is hidden on the console of the featured run', () => {
    expect(shouldShowBar({ authed: true, featured, pathname: '/run/g1/r1' })).toBe(false);
  });

  // The wrong-run bug: with two live runs the bar features run A, so sitting in
  // run B's console used to still show a bar whose "End run" finalizes run A.
  it('is hidden on ANY run console, not only the featured run\'s', () => {
    expect(shouldShowBar({ authed: true, featured, pathname: '/run/g9/r9' })).toBe(false);
    expect(shouldShowBar({ authed: true, featured, pathname: '/run/g1/r2' })).toBe(false);
    expect(shouldShowBar({ authed: true, featured, pathname: '/run/g2/r1' })).toBe(false);
  });

  it('still shows on routes that merely start with the run prefix', () => {
    expect(shouldShowBar({ authed: true, featured, pathname: '/runs' })).toBe(true);
    expect(shouldShowBar({ authed: true, featured, pathname: '/run' })).toBe(true);
    expect(shouldShowBar({ authed: true, featured, pathname: '/run/g1' })).toBe(true);
  });

  it('is hidden on the live-runs overview', () => {
    expect(shouldShowBar({ authed: true, featured, pathname: '/live' })).toBe(false);
    expect(shouldShowBar({ authed: true, featured, pathname: '/live/anything' })).toBe(false);
  });
});

describe('liveRunsPolling — layout mode', () => {
  it('is compact inside the Builder workspace', () => {
    expect(barMode('/build/g1')).toBe('compact');
  });

  it('is full elsewhere', () => {
    expect(barMode('/')).toBe('full');
    expect(barMode('/gallery')).toBe('full');
    expect(barMode('/settings')).toBe('full');
  });
});

// change: active-run-bar-recent. A run nobody ended stays `live` forever; the floating bar
// is about runs being played NOW (the same rule the run history badge uses).
describe('liveRunsPolling — recentLiveRuns', () => {
  const NOW = Date.parse('2026-10-04T08:00:00Z');
  const hourAgo = new Date(NOW - 3600_000).toISOString();
  it('keeps a run launched an hour ago and drops one from last month', () => {
    const fresh = run({ runId: 'fresh', launchedAt: hourAgo });
    const old = run({ runId: 'old', launchedAt: '2026-08-18T10:00:00Z' });
    expect(recentLiveRuns([old, fresh], NOW).map((r) => r.runId)).toEqual(['fresh']);
  });
  it('keeps a run with no launch time (a missing field never hides a real event)', () => {
    expect(recentLiveRuns([run({ runId: 'x', launchedAt: null })], NOW).map((r) => r.runId)).toEqual(['x']);
  });
  it('only old runs open ⇒ nothing to feature', () => {
    const featured = selectFeaturedRun(recentLiveRuns([run({ runId: 'old', launchedAt: '2026-08-18T10:00:00Z' })], NOW));
    expect(featured).toBeNull();
  });
  it('is total on junk', () => {
    expect(recentLiveRuns(null, NOW)).toEqual([]);
    expect(recentLiveRuns(undefined, NOW)).toEqual([]);
  });
});

describe('live run pill (overnight UX 15.12)', () => {
  it('lives in the header on every normal page, floats only in the desktop Builder', () => {
    expect(dockPlacement('/', false)).toBe('header');
    expect(dockPlacement('/', true)).toBe('header');
    expect(dockPlacement('/gallery', true)).toBe('header');
    expect(dockPlacement('/build/g1', false)).toBe('floating');
    expect(dockPlacement('/build/g1', true)).toBe('none');
  });
  it('one run opens its console, several open the overview', () => {
    expect(livePillTarget([run({ runId: 'r1', gameId: 'g9' })])).toEqual({ to: '/run/g9/r1', count: 1 });
    expect(livePillTarget([run({ runId: 'r1' }), run({ runId: 'r2' })])).toEqual({ to: '/live', count: 2 });
    expect(livePillTarget([])).toBeNull();
    expect(livePillTarget(null)).toBeNull();
  });
});
