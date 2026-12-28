// Which organizer messages deserve a sound right now (change: jaffa-race-fixes). In Jaffa messages
// landed in silence, in a pocket. Pure: the caller plays one cue when this returns anything.

export interface CueableMessage { id: string; createdAt?: string | null; mine?: boolean }

/**
 * Ids of messages written after `sinceMs` (this screen opened), not our own and not cued yet.
 * An absent or broken time counts as backlog: a missing sound beats one for old news.
 */
export function newMessageIds(
  messages: readonly CueableMessage[],
  { sinceMs, seen }: { sinceMs: number; seen: ReadonlySet<string> },
): string[] {
  return messages
    .filter((m) => m.mine !== true && !seen.has(m.id) && Date.parse(m.createdAt ?? '') > sinceMs)
    .map((m) => m.id);
}
