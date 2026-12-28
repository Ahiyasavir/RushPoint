// The waiting-lobby reflex game (change: player-ux-night-1227). Pure and total; the component owns
// the timer. The best time lives only while the screen is open: nothing stored, nothing sent.
export type ReflexPhase = 'idle' | 'waiting' | 'go' | 'result' | 'early';
export interface ReflexState { phase: ReflexPhase; best: number | null; goAt?: number; ms?: number }

export const REFLEX_IDLE: ReflexState = { phase: 'idle', best: null };

export function reflexDelayMs(random: number): number {
  return 1200 + Math.floor(Math.min(1, Math.max(0, random)) * 2300);
}

export function reflexGo(s: ReflexState, nowMs: number): ReflexState {
  return s.phase === 'waiting' ? { phase: 'go', best: s.best, goAt: nowMs } : s;
}

export function reflexTap(s: ReflexState, nowMs: number): ReflexState {
  if (s.phase === 'waiting') return { phase: 'early', best: s.best };
  if (s.phase === 'go') {
    const ms = Math.max(0, Math.round(nowMs - (s.goAt ?? nowMs)));
    return { phase: 'result', best: s.best === null ? ms : Math.min(s.best, ms), ms };
  }
  return { phase: 'waiting', best: s.best };
}
