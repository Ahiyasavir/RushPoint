// Which kind of mission each task was, as far as this phone has been shown (player-ux-hooked).
// The server sends a mission's content only while it is held or just done, so the badge album has
// to remember it. A phone that joined late simply knows less: a badge can be missed, never faked.

export type KindMemory = Record<string, string>;

export const kindsKey = (runId: string, teamId: string) => `rp-kinds:${runId}:${teamId}`;

export function rememberKinds(stored: KindMemory, tasks: readonly { id: string; type?: string }[] | null | undefined): KindMemory {
  const base = stored ?? {};
  let next = base;
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || typeof task.id !== 'string' || typeof task.type !== 'string' || next[task.id] === task.type) continue;
    if (next === base) next = { ...base };
    next[task.id] = task.type;
  }
  return next;
}

/** Read what was remembered for this run, add what is on screen now, and keep it. */
export function missionKinds(key: string, tasks: readonly { id: string; type?: string }[] | null | undefined): KindMemory {
  let stored: KindMemory = {};
  try { stored = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { /* storage blocked or junk */ }
  const next = rememberKinds(stored, tasks);
  if (next !== stored) { try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* full or blocked */ } }
  return next;
}
