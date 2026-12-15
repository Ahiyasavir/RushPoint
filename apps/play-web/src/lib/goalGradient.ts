// Goal gradient progress and the lobby head start (overnight-ux-2026-12-15, P2 + P7).
//
// People speed up as the finish gets closer (Kivetz, Urminsky and Zheng, the goal gradient),
// so the progress line counts what is LEFT rather than "mission X of Y", and the last one
// says so. It reads `missionProgress`, so a partial stage (requiredTaskCount) and a skipped
// stage count exactly the way the bar beside it does.
//
// Endowed progress (Nunes and Dreze): a checklist that is already started feels closer to done.
// The waiting screen opens with "joined" ticked and "waiting for the start" in progress. There
// is deliberately NO "X teams are here": MyTeamState carries no joined count, and a made up
// number would be a lie told to children.
//
// Pure and total; covered by scripts/test-play-goal-gradient.ts.

export type MissionsLeft =
  | { kind: 'none' }
  | { kind: 'done' }
  | { kind: 'last' }
  | { kind: 'left'; n: number };

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function missionsLeft(progress: { done?: unknown; total?: unknown } | null | undefined): MissionsLeft {
  if (!progress || typeof progress !== 'object') return { kind: 'none' };
  const { done, total } = progress;
  if (!whole(done) || !whole(total) || total === 0) return { kind: 'none' };
  const left = total - Math.min(done, total);
  if (left <= 0) return { kind: 'done' };
  if (left === 1) return { kind: 'last' };
  return { kind: 'left', n: left };
}

export type LobbyStep = { id: 'joined' | 'waiting'; state: 'done' | 'active' };

/** The waiting screen's started checklist. A held team gets none: its hold card is the truth. */
export function lobbyChecklist({ held }: { held: boolean }): LobbyStep[] {
  if (held) return [];
  return [
    { id: 'joined', state: 'done' },
    { id: 'waiting', state: 'active' },
  ];
}
