// A job for every phone that is not sending (player-ux-hooked). One phone answers; without this
// the others watch a card that says "someone else is sending". Deterministic: the same team on the
// same mission sees the same jobs after a reload, watching phones get different ones, and they
// rotate with every mission. Pinned by scripts/test-play-hooked.ts.

export type PhoneJob = 'read' | 'navigate' | 'check' | 'scout';

export function phoneJob(input: {
  deviceUids: readonly string[] | null | undefined; controllerUid: string; myUid: string;
  missionsDone: number; usesLocation: boolean;
}): PhoneJob | null {
  if (input.myUid === input.controllerUid) return null;
  const jobs: PhoneJob[] = input.usesLocation ? ['read', 'navigate', 'check', 'scout'] : ['read', 'check', 'scout'];
  const watching = (Array.isArray(input.deviceUids) ? input.deviceUids : [])
    .filter((id) => id !== input.controllerUid).sort();
  const seat = Math.max(0, watching.indexOf(input.myUid));
  const round = Number.isFinite(input.missionsDone) ? Math.max(0, Math.floor(input.missionsDone)) : 0;
  return jobs[(seat + round) % jobs.length];
}
