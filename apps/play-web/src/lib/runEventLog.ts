// run-event-log (race 10.12 debrief #26): the phone side. Diagnostics are queued by the pure
// clientEventQueue and flushed to `logRunEvents`: every 15 s while there is something to send, and
// when the page is hidden (the moment a player locks the phone or switches app). Best effort
// everywhere: a diagnostic must never cost the player anything, so every failure is swallowed and
// the batch goes back to the front of the queue.
import { logRunEvents, type Ctx } from '../services/calls';
import {
  enqueueClientEvent, shouldRecordClientEvent, takeClientBatch,
  type ClientEvent, type ClientEventType, type ClientEventValue,
} from './clientEventQueue';

let queue: ClientEvent[] = [];
const lastByKey = new Map<string, number>();
let ctx: Ctx | null = null;
let timer: number | null = null;
let flushing = false;

/** Queue one diagnostic. `key` collapses repeats of the same failure to one a minute. */
export function logClientEvent(type: ClientEventType, key: string, data: Record<string, ClientEventValue>, taskId?: string): void {
  try {
    if (!shouldRecordClientEvent(lastByKey, `${type}:${key}`, Date.now())) return;
    queue = enqueueClientEvent(queue, { type, taskId, data: { ...data, clientAt: new Date().toISOString() } });
  } catch { /* never */ }
}

export async function flushClientEvents(): Promise<void> {
  if (flushing || !ctx || queue.length === 0) return;
  flushing = true;
  const { batch, rest } = takeClientBatch(queue);
  queue = rest;
  try {
    await logRunEvents({ ...ctx, events: batch });
  } catch {
    queue = [...batch, ...queue].slice(0, 200);
  } finally {
    flushing = false;
  }
}

const onHidden = () => { if (document.visibilityState === 'hidden') void flushClientEvents(); };

/** Start flushing for this run. Returns the stop function (for a useEffect cleanup). */
export function startClientEventLog(runCtx: Ctx): () => void {
  ctx = runCtx;
  if (timer == null) timer = window.setInterval(() => { void flushClientEvents(); }, 15_000);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    document.removeEventListener('visibilitychange', onHidden);
    if (timer != null) { window.clearInterval(timer); timer = null; }
    void flushClientEvents();
    ctx = null;
  };
}

/** GeolocationPositionError → a stable label for the log. */
export function gpsErrorLabel(code: number | undefined): string {
  return code === 1 ? 'denied' : code === 2 ? 'unavailable' : code === 3 ? 'timeout' : 'unknown';
}
