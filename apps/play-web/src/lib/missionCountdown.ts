// player-simplify C: ONE countdown per mission.
//
// A mission can carry two clocks: the window it is open in (`activeTaskExpiresInMs`, drawn as a
// ring) and the team's own time limit (`activeTaskTimeLeftMs`, drawn as a fuse). Both used to be
// drawn, one above the other, so a team read two numbers counting down and had to work out which
// one mattered. The one that matters is the one that ends sooner. The SERVER enforces both; this
// decides only which is drawn. A tie goes to the limit, which carries the fuse's moments (half
// time, final stretch). Total: garbage is treated as absent, never thrown on.
// Pinned by scripts/test-mission-countdown.ts.

export type MissionCountdown = 'expiry' | 'limit';

function usable(ms: unknown): ms is number {
  return typeof ms === 'number' && Number.isFinite(ms);
}

export function pickMissionCountdown(expiresInMs: unknown, timeLeftMs: unknown): MissionCountdown | null {
  const hasExpiry = usable(expiresInMs);
  const hasLimit = usable(timeLeftMs);
  if (hasExpiry && hasLimit) return (expiresInMs as number) < (timeLeftMs as number) ? 'expiry' : 'limit';
  if (hasExpiry) return 'expiry';
  if (hasLimit) return 'limit';
  return null;
}
