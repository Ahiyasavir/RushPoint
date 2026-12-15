import { describe, expect, it } from 'vitest';
import { appendTaskToStages, addableGames } from '../galleryAddToGame';

const task = { id: 'new', title: 'N' };
const st = (id: string, isFinal = false, tasks: unknown[] = [{ id: `${id}-t` }]) => ({ id, title: id, isFinal, tasks });

describe('appendTaskToStages', () => {
  it('adds to the last stage that is not the finale', () => {
    const r = appendTaskToStages([st('a'), st('b'), st('fin', true)], task);
    expect(r?.stageIndex).toBe(1);
    expect((r?.stages[1].tasks as { id: string }[]).map((x) => x.id)).toEqual(['b-t', 'new']);
    expect(r?.stages[2].tasks).toHaveLength(1);
  });
  it('uses the only stage, even when it is final', () => {
    expect(appendTaskToStages([st('fin', true)], task)?.stageIndex).toBe(0);
  });
  it('does not mutate the input', () => {
    const input = [st('a')];
    appendTaskToStages(input, task);
    expect(input[0].tasks).toHaveLength(1);
  });
  it('returns null when there is nowhere to put it', () => {
    expect(appendTaskToStages([], task)).toBeNull();
    expect(appendTaskToStages(undefined as never, task)).toBeNull();
  });
});

describe('addableGames', () => {
  it('lists the creator own games, newest first, never templates or deleted games', () => {
    const games = [
      { id: '1', title: 'Old', updatedAt: '2026-01-01T00:00:00Z', stages: [st('a')] },
      { id: '2', title: 'New', updatedAt: '2026-12-01T00:00:00Z', stages: [st('a')] },
      { id: '3', title: 'Tpl', isTemplate: true, stages: [st('a')] },
      { id: '4', title: 'Gone', deletedAt: '2026-12-02T00:00:00Z', stages: [st('a')] },
      { id: '5', title: 'Empty', stages: [] },
    ];
    expect(addableGames(games).map((g) => g.id)).toEqual(['2', '1']);
    expect(addableGames(null)).toEqual([]);
  });
});
