// The position used to ask for the next mission (change: player-ux-night-1227). Pure apart from a
// timer. Routing needs no precise fix (requestNextTask routes without one, by station load), so it
// must never hold the next mission back: take the play screen watcher's recent fix, else ask the GPS
// and give it only a moment. Arrival and check-in still ask for their own fresh fix (withLocation).

export const ROUTING_FIX_MAX_AGE_MS = 60_000;
export const ROUTING_FIX_WAIT_MS = 1_500;

export interface Fix { lat: number; lng: number }
type Ask = (cb: (lat: number, lng: number) => void, onDenied: () => void) => void;

let last: (Fix & { atMs: number }) | null = null;

export function rememberFix(lat: number, lng: number, atMs: number = Date.now()): void {
  if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(atMs)) last = { lat, lng, atMs };
}

export function recentFix(nowMs: number = Date.now()): Fix | null {
  return last && nowMs - last.atMs <= ROUTING_FIX_MAX_AGE_MS ? { lat: last.lat, lng: last.lng } : null;
}

export function routingFix(ask: Ask, opts: { now?: () => number; waitMs?: number } = {}): Promise<Fix | null> {
  const known = recentFix((opts.now ?? Date.now)());
  if (known) return Promise.resolve(known);
  return new Promise((resolve) => {
    let done = false;
    const finish = (fix: Fix | null) => { if (done) return; done = true; clearTimeout(timer); resolve(fix); };
    const timer = setTimeout(() => finish(null), opts.waitMs ?? ROUTING_FIX_WAIT_MS);
    ask((lat, lng) => finish({ lat, lng }), () => finish(null));
  });
}
