// The phone's score must be the number the board ranks on (race 10.12 follow up, 14.12).
// team.score counts mission points (and operator adjustments) only, so a paid hint, a
// flash award, a power up bonus or a captured zone moved the board while the phone's
// header stayed put: the demo showed 252 in play and 245 on the finish screen.
// participantPoints is the board's own points formula, before the published speed bonus.
import { describe, test, expect } from 'vitest';
import { buildRankings, participantPoints } from './index';
import type { Game, RunTeam } from '@rushpoint/shared';

const now = new Date(1_700_000_003_600_000).toISOString();

function game(preset: Game['scoringPreset']): Game {
  return {
    id: 'g', title: 'G', mode: 'individual', scoringPreset: preset,
    stages: [{ id: 's0', order: 0, title: 'S0', tasks: [
      { id: 't0', title: 'T', type: 'field', coordinates: { lat: 0, lng: 0 }, difficulty: 3,
        estimatedMinutes: 5, expectedDurationMinutes: 5, pointValue: 60, maxConcurrentTeams: 3 },
      { id: 't1', title: 'T', type: 'field', coordinates: { lat: 0, lng: 0 }, difficulty: 3,
        estimatedMinutes: 5, expectedDurationMinutes: 5, pointValue: 40, maxConcurrentTeams: 3 },
    ] }],
  } as unknown as Game;
}

const team = (bonusPenalty: number): RunTeam => ({
  id: 'a', displayName: 'a', status: 'active',
  startedAt: new Date(1_700_000_000_000).toISOString(),
  score: 100, bonusPenalty,
  stages: [{ stageId: 's0', status: 'active', tasks: [
    { taskId: 't0', taskIndex: 0, status: 'completed', earnedScore: 60 },
    { taskId: 't1', taskIndex: 1, status: 'completed', earnedScore: 40 },
  ] }],
} as unknown as RunTeam);

describe('participantPoints equals the board', () => {
  for (const preset of ['fixed_points_speed', 'smart_weighted'] as const) {
    test(`[${preset}] a paid hint (bonusPenalty 7) comes off the phone's score too`, () => {
      const t = team(7);
      const board = buildRankings(game(preset), [t], now);
      expect(participantPoints(game(preset), t)).toBe(board[0].points);
      expect(participantPoints(game(preset), t)).toBe(93);
    });
    test(`[${preset}] a bonus (negative bonusPenalty) is added`, () => {
      expect(participantPoints(game(preset), team(-25))).toBe(125);
    });
  }
  test('time_only keeps the stored score (the phone shows a clock there)', () => {
    expect(participantPoints(game('time_only'), team(7))).toBe(100);
  });
  test('a malformed bonusPenalty reads as 0, never NaN', () => {
    expect(participantPoints(game('smart_weighted'), team(Number.NaN))).toBe(100);
  });
});
