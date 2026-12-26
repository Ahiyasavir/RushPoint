// "Mission done" screen (change: jaffa-race-screens): when it opens. Pure and total.
// In Jaffa the next mission slid in by itself and teams missed that anything had happened, so this one
// waits for a tap. It never costs a team time it is being measured on: not before a countdown mission.

interface Rec { taskId: string; status: string; earnedScore?: number }
interface Stage { tasks?: Rec[] }

export function completedTaskIds(stages: readonly Stage[] | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const s of stages ?? []) for (const t of s?.tasks ?? []) if (t?.status === 'completed') out.add(t.taskId);
  return out;
}

/** The mission completed since the last look. Null on the first look (a reload is not a completion). */
export function newlyCompletedTask(prev: Set<string> | null, stages: readonly Stage[] | null | undefined): Rec | null {
  if (!prev) return null;
  for (const s of stages ?? []) for (const t of s?.tasks ?? []) if (t?.status === 'completed' && !prev.has(t.taskId)) return t;
  return null;
}

const PLAIN_ANSWERS = new Set(['quiz', 'numeric', 'survey', 'sequence']);

export interface DoneInput {
  sealed: boolean;
  /** The creator's story card is this moment already. */
  storyShown: boolean;
  /** Type and place of the finished mission, when this phone had it on screen. */
  type?: string | null;
  located: boolean;
}
export function opensDoneScreen(i: DoneInput | null | undefined): boolean {
  if (!i || i.sealed || i.storyShown || !i.type) return false;
  return i.located || !PLAIN_ANSWERS.has(i.type);
}

/** The next mission is running against a clock: get out of its way. */
export function nextIsTimed(next: { timeLimitMinutes?: unknown } | null | undefined, timeLeftMs: unknown): boolean {
  return (typeof next?.timeLimitMinutes === 'number' && next.timeLimitMinutes > 0)
    || (typeof timeLeftMs === 'number' && Number.isFinite(timeLeftMs));
}
