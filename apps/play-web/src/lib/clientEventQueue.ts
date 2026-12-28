// run-event-log (race 10.12 debrief #26): the phone's diagnostic queue, pure. What a GPS watch,
// a camera or an upload retry went through is queued here and flushed to `logRunEvents` in small
// batches. Pure and total: the flushing side effect lives in runEventLog.ts.

export type ClientEventType = 'client.gps' | 'client.camera' | 'client.upload_retry' | 'client.crash' | 'client.clock' | 'client.video_sound';
export type ClientEventValue = string | number | boolean | null;
export interface ClientEvent { type: ClientEventType; taskId?: string; data: Record<string, ClientEventValue> }

/** Matches RUN_EVENT_CLIENT_BATCH_MAX on the server. */
export const CLIENT_EVENT_BATCH_MAX = 50;
/** A phone with no signal for an hour must not grow the queue without bound. */
export const CLIENT_EVENT_QUEUE_MAX = 200;
/** The same failure repeated inside this window is one event, not hundreds. */
export const CLIENT_EVENT_MIN_GAP_MS = 60_000;

/** Records the decision in `last` when it says yes. */
export function shouldRecordClientEvent(last: Map<string, number>, key: string, nowMs: number): boolean {
  if (!Number.isFinite(nowMs) || typeof key !== 'string') return false;
  const prev = last.get(key);
  if (prev !== undefined && nowMs - prev < CLIENT_EVENT_MIN_GAP_MS) return false;
  last.set(key, nowMs);
  return true;
}

export function enqueueClientEvent(queue: readonly ClientEvent[], event: ClientEvent): ClientEvent[] {
  if (!event || typeof event.type !== 'string' || !event.type.startsWith('client.')) return [...queue];
  const next = [...queue, event];
  return next.length > CLIENT_EVENT_QUEUE_MAX ? next.slice(next.length - CLIENT_EVENT_QUEUE_MAX) : next;
}

export function takeClientBatch(queue: readonly ClientEvent[]): { batch: ClientEvent[]; rest: ClientEvent[] } {
  return { batch: queue.slice(0, CLIENT_EVENT_BATCH_MAX), rest: queue.slice(CLIENT_EVENT_BATCH_MAX) };
}
