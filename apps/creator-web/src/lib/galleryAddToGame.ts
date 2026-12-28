// "Add this mission to a game" from the Gallery (overnight UX 15.12). The mission
// detail used to be a dead end: it said "open the library inside the Builder", so
// a creator who found a mission they liked had to remember it, open a game, open
// the library and search for it again. These are the pure halves of that path.

interface StageLike { isFinal?: boolean; tasks?: unknown[] }

/**
 * Append a mission to the game's last stage that is not the finale (a finale
 * usually holds the closing moment, and a copied mission belongs before it), or
 * to the only stage there is. New arrays all the way down; the input is untouched.
 */
export function appendTaskToStages<S extends StageLike, T>(
  stages: readonly S[] | null | undefined, task: T,
): { stages: (S & { tasks: unknown[] })[]; stageIndex: number } | null {
  if (!Array.isArray(stages) || stages.length === 0) return null;
  let idx = -1;
  for (let i = stages.length - 1; i >= 0; i--) {
    if (stages[i] && stages[i].isFinal !== true) { idx = i; break; }
  }
  if (idx === -1) idx = stages.length - 1;
  const next = stages.map((s, i) => {
    const tasks = Array.isArray(s?.tasks) ? [...s.tasks] : [];
    if (i === idx) tasks.push(task);
    return { ...s, tasks };
  });
  return { stages: next, stageIndex: idx };
}

interface GameLike {
  id: string; title?: string; isTemplate?: boolean; deletedAt?: unknown;
  updatedAt?: unknown; createdAt?: unknown; stages?: unknown[];
}

function stamp(g: GameLike): number {
  const v = Date.parse(String(g.updatedAt ?? g.createdAt ?? ''));
  return Number.isFinite(v) ? v : 0;
}

/** The games a mission can be added to: own, live (not trashed, not a template), with a stage. */
export function addableGames<G extends GameLike>(games: readonly G[] | null | undefined): G[] {
  if (!Array.isArray(games)) return [];
  return games
    .filter((g) => g && typeof g.id === 'string' && g.isTemplate !== true && !g.deletedAt
      && Array.isArray(g.stages) && g.stages.length > 0)
    .sort((a, b) => stamp(b) - stamp(a));
}
