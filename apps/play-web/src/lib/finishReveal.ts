// The finish as the peak (overnight-ux P8). Pure and total; pinned by scripts/test-finish-reveal.ts.
//
// - The podium is DRAWN second, first, third (first in the middle, tallest) but REVEALED third,
//   then second, then first, one short step apart, so the winner is the last thing to land.
// - The finish celebration (confetti, the rank-up sound) fires once per run and team. It used to be
//   once per MOUNT, so every reload of the finish screen replayed the climax.

export const PODIUM_STEP_MS = 350;

type Place = 1 | 2 | 3;
const DRAW_ORDER: readonly Place[] = [2, 1, 3];

export interface PodiumColumn<E> { place: Place; entry: E | null; delayMs: number }

export function podiumColumns<E extends { place: Place }>(podium: readonly E[], reducedMotion = false): PodiumColumn<E>[] {
  const list = Array.isArray(podium) ? podium : [];
  const present = ([3, 2, 1] as Place[]).filter((p) => list.some((e) => e?.place === p));
  return DRAW_ORDER.map((place) => {
    const entry = list.find((e) => e?.place === place) ?? null;
    const step = present.indexOf(place);
    return { place, entry, delayMs: reducedMotion || step < 0 ? 0 : step * PODIUM_STEP_MS };
  });
}

interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function finishCelebrationKey(runId: string, teamId: string): string {
  return `rp-finish-celebrated:${runId}:${teamId}`;
}

/** Fails OPEN: storage that is missing or throws means celebrate, the moment matters more. */
export function shouldCelebrateFinish(storage: StorageLike | null | undefined, key: string): boolean {
  try { return !storage || storage.getItem(key) !== '1'; } catch { return true; }
}

export function markFinishCelebrated(storage: StorageLike | null | undefined, key: string): void {
  try { storage?.setItem(key, '1'); } catch { /* private mode: it may replay once, never crash */ }
}
