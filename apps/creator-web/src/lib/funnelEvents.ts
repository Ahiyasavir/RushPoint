// Creator funnel steps (change: creator-activation-funnel).
//
// Fire and forget, same as the engagement flush: analytics is never load bearing, so a refusal,
// a rate limit or a dead network is swallowed here and the screen behaves exactly as before.
import type { FunnelEvent } from '@rushpoint/shared';
import { recordFunnelEvent } from '../services/calls';

export function trackFunnel(event: FunnelEvent, ids: { gameId?: string; runId?: string } = {}): void {
  const payload: { event: FunnelEvent; gameId?: string; runId?: string } = { event };
  if (ids.gameId) payload.gameId = ids.gameId;
  if (ids.runId) payload.runId = ids.runId;
  try {
    void recordFunnelEvent(payload).catch(() => { /* analytics is never load bearing */ });
  } catch {
    // A synchronous throw (no app instance yet) is swallowed for the same reason.
  }
}
