// The finish screen's score count-up (player-interface-alive). Pure: the
// component drives it with requestAnimationFrame. It must never settle on a
// wrong number, so the end (and reduced motion, and any garbage clock) returns
// the exact rounded target.

export const COUNT_UP_MS = 1200;
export const STAGGER_STEP_MS = 80;

export function easeOutCubic(t: number): number {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  return 1 - (1 - t) ** 3;
}

export function countUpValue(target: number, elapsedMs: number, durationMs: number, reducedMotion = false): number {
  if (!Number.isFinite(target)) return 0;
  const end = Math.round(target);
  if (reducedMotion || !(durationMs > 0) || !Number.isFinite(elapsedMs) || elapsedMs >= durationMs) return end;
  if (elapsedMs <= 0) return 0;
  const v = Math.round(end * easeOutCubic(elapsedMs / durationMs));
  return end >= 0 ? Math.min(end, Math.max(0, v)) : Math.max(end, Math.min(0, v));
}

export function staggerDelayMs(index: number, step = STAGGER_STEP_MS): number {
  return Number.isFinite(index) && index > 0 ? Math.floor(index) * step : 0;
}
