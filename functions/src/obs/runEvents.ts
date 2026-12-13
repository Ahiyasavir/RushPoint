// Per run event log writer (change: run-event-log; race 10.12 debrief מ15).
//
// The server records, at the points where it already decides, what happened to each team: what was
// typed and how it was judged, why an arrival did or did not unseal, who was refused control. The
// shape is decided by the pure `buildRunEvent` (@rushpoint/shared runEvents.ts), which keeps a
// declared set of flat keys per type, so an answer key cannot ride along.
//
// BEST EFFORT, NEVER THROWS INTO THE CALLER: telemetry must not fail a submission. Callers write
// AFTER their transaction resolves, so a retried transaction does not log twice. Callers do not
// await it on the hot path unless they want to (`void recordRunEvent(...)` is fine).
import { FIRESTORE_PATHS, buildRunEvent } from '@rushpoint/shared';
import type { RunEventType } from '@rushpoint/shared';
import { db } from '../firebase';
import { logBestEffort } from './log';

export interface RunEventTarget { ownerUid: string; gameId: string; runId: string }

export async function recordRunEvent(
  target: RunEventTarget,
  type: RunEventType,
  fields: { teamId?: string; deviceUid?: string; taskId?: string; data?: Record<string, unknown> },
  source: 'server' | 'client' = 'server',
): Promise<void> {
  try {
    if (!target?.ownerUid || !target.gameId || !target.runId) return;
    const event = buildRunEvent(type, { ...fields, source }, new Date().toISOString());
    if (!event) return;
    await db.collection(FIRESTORE_PATHS.runEventsCol(target.ownerUid, target.gameId, target.runId)).add(event);
  } catch (err) {
    logBestEffort('recordRunEvent', { type, runId: target?.runId, teamId: fields?.teamId }, err);
  }
}
