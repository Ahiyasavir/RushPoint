// launch-checks, revised 14.12 (Ahiya): a "[placeholder]" left in a mission is a WARNING before
// launch, never a wall. It must stay out of the launch guard and appear in computeGameWarnings.
import { describe, it, expect } from 'vitest';
import type { Game, Stage, Task } from '@rushpoint/shared';
import { blankTask } from '../wizardLogic';
import { computeGameReadiness, canLaunchGame, computeGameWarnings, splitTestDriveReadiness } from '../gameReadiness';

function task(p: Partial<Task> = {}): Task {
  return { ...blankTask('t1'), title: 'Ready', coordinates: { lat: 31.77, lng: 35.21 }, ...p };
}
function game(tasks: Task[]): Game {
  const stage: Stage = { id: 's1', order: 0, title: 'Stage one', tasks };
  return { id: 'g1', stages: [stage] } as unknown as Game;
}

describe('a placeholder warns but never blocks', () => {
  const withPh = game([task({ id: 'a', description: 'Walk to [street name] and look up' })]);

  it('does not block the launch', () => {
    expect(computeGameReadiness(withPh).some((i) => i.code === 'taskHasPlaceholder')).toBe(false);
    expect(canLaunchGame(withPh)).toBe(true);
    expect(splitTestDriveReadiness(withPh).soft.length).toBe(0);
  });

  it('is listed as a warning that points at the mission', () => {
    const w = computeGameWarnings(withPh);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ code: 'taskHasPlaceholder', stageId: 's1', taskId: 'a', taskTitle: 'Ready' });
  });

  it('a clean game has no warnings, and junk never throws', () => {
    expect(computeGameWarnings(game([task({ description: 'Walk to King George street' })]))).toEqual([]);
    expect(computeGameWarnings(null)).toEqual([]);
    expect(computeGameWarnings({ stages: [null] } as never)).toEqual([]);
  });

  it('a benched mission is not warned about', () => {
    const benched = game([task({ id: 'b', description: '[x]', hidden: true } as Partial<Task>)]);
    expect(computeGameWarnings(benched)).toEqual([]);
  });
});

// The two settings that hurt the 10.12 race (debrief מ5, מ6) and may still be intended: the
// Builder lists them beside the placeholder warning, and they never block.
describe('a short limit on a located mission warns', () => {
  it('a cap of one team is NOT a Builder warning: it is every new mission\'s default', () => {
    const g = game([task({ id: 'a', maxConcurrentTeams: 1 }), task({ id: 'b' })]);
    expect(computeGameWarnings(g)).toEqual([]);
  });
  it('a located mission with under 15 minutes warns; a locationless one does not', () => {
    const g = game([task({ id: 'a', timeLimitMinutes: 10 }), task({ id: 'b', timeLimitMinutes: 10, locationless: true, coordinates: undefined })]);
    expect(computeGameWarnings(g)).toEqual([expect.objectContaining({ code: 'shortLocatedLimit', stageId: 's1', stageTitle: 'Stage one', taskId: 'a', taskTitle: 'Ready' })]);
    expect(canLaunchGame(g)).toBe(true);
  });
  it('a benched mission is not warned about', () => {
    expect(computeGameWarnings(game([task({ id: 'a', timeLimitMinutes: 5, hidden: true } as Partial<Task>)]))).toEqual([]);
  });
});
