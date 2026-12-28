// "You went from place 4 to place 3" (player-ux-hooked). Climbs only: a drop is never announced
// here (players are teens; the published board already tells whoever looks).

export function rankClimb(prev: number | null | undefined, now: number | null | undefined): { from: number; to: number } | null {
  if (!Number.isInteger(prev) || !Number.isInteger(now)) return null;
  const from = prev as number;
  const to = now as number;
  return to >= 1 && from > to ? { from, to } : null;
}
