import { describe, expect, it } from 'vitest';
import {
  greetingName,
  cardRunCount,
  cardDescription,
  latestRealRunByGame,
  firstRunMilestone,
  type RunRowLike,
} from '../dashboardCard';

function row(over: Partial<RunRowLike> & { runId: string }): RunRowLike {
  return {
    gameId: 'g1',
    gameTitle: 'Game',
    status: 'finished',
    launchedAt: '2026-12-10T10:00:00Z',
    finishedAt: '2026-12-10T11:00:00Z',
    createdAt: '2026-12-10T09:00:00Z',
    participantCount: 12,
    isTestDrive: false,
    ...over,
  };
}

describe('greetingName', () => {
  it('uses the first word of the display name in its own casing', () => {
    expect(greetingName({ displayName: 'Demo Creator', email: 'x@y.z' })).toBe('Demo');
    expect(greetingName({ displayName: 'אחיה סביר', email: null })).toBe('אחיה');
  });
  it('falls back to the email local part, then to null', () => {
    expect(greetingName({ displayName: '  ', email: 'dana@x.com' })).toBe('dana');
    expect(greetingName({ displayName: null, email: null })).toBeNull();
    expect(greetingName(null)).toBeNull();
  });
  it('never returns a raw technical id', () => {
    expect(greetingName({ displayName: null, email: 'a1b2c3d4e5f6g7h8i9j0k1l2@x.com' })).toBeNull();
  });
});

describe('cardRunCount', () => {
  it('never says zero runs while one is live', () => {
    expect(cardRunCount(0, true)).toBe(1);
    expect(cardRunCount(3, true)).toBe(3);
    expect(cardRunCount(2, false)).toBe(2);
  });
  it('is total', () => {
    expect(cardRunCount(undefined, false)).toBe(0);
    expect(cardRunCount(Number.NaN, false)).toBe(0);
    expect(cardRunCount(-4, false)).toBe(0);
  });
});

describe('cardDescription', () => {
  it('returns null instead of filler for an empty description', () => {
    expect(cardDescription('')).toBeNull();
    expect(cardDescription('   ')).toBeNull();
    expect(cardDescription(undefined)).toBeNull();
    expect(cardDescription(' A game ')).toBe('A game');
  });
});

describe('latestRealRunByGame', () => {
  it('keeps the latest FINISHED real run per game, skipping test drives and empty runs', () => {
    const map = latestRealRunByGame([
      row({ runId: 'a', finishedAt: '2026-12-01T10:00:00Z', participantCount: 5 }),
      row({ runId: 'b', finishedAt: '2026-12-05T10:00:00Z', participantCount: 9 }),
      row({ runId: 'c', finishedAt: '2026-12-09T10:00:00Z', isTestDrive: true }),
      row({ runId: 'd', finishedAt: '2026-12-09T10:00:00Z', participantCount: 0 }),
      row({ runId: 'e', status: 'live', finishedAt: null }),
      row({ runId: 'f', gameId: 'g2', participantCount: 3 }),
    ]);
    expect(map.get('g1')?.runId).toBe('b');
    expect(map.get('g1')?.participantCount).toBe(9);
    expect(map.get('g2')?.runId).toBe('f');
  });
  it('is total on junk', () => {
    expect(latestRealRunByGame(null).size).toBe(0);
    expect(latestRealRunByGame([null as never, 4 as never]).size).toBe(0);
  });
});

describe('firstRunMilestone', () => {
  it('celebrates the one and only finished real run, once', () => {
    const runs = [row({ runId: 'a', participantCount: 14, gameTitle: 'Park race' })];
    expect(firstRunMilestone(runs, false)).toEqual({ runId: 'a', gameId: 'g1', gameTitle: 'Park race', participantCount: 14 });
    expect(firstRunMilestone(runs, true)).toBeNull();
  });
  it('does not fire for an established creator with many runs', () => {
    expect(firstRunMilestone([row({ runId: 'a' }), row({ runId: 'b' })], false)).toBeNull();
  });
  it('does not count test drives or empty runs', () => {
    expect(firstRunMilestone([row({ runId: 'a', isTestDrive: true })], false)).toBeNull();
    expect(firstRunMilestone([row({ runId: 'a', participantCount: 0 })], false)).toBeNull();
    expect(firstRunMilestone(undefined, false)).toBeNull();
  });
});
