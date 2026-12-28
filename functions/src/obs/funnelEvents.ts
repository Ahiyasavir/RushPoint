// recordFunnelEvent (change: creator-activation-funnel).
//
// On 2026-11-08 four new creators built games and none got a player into a run. The steps that
// mattered (a share dialog, a copied code, an empty lobby) happen in the browser, so the log could
// only half tell where each one stopped. The console now reports them here.
//
// Same posture as reportClientEvent: the payload is a CLOSED shape (parseFunnelEvent), the uid
// comes from the token, and the only effect is one structured log line. This module deliberately
// imports no database handle, so a funnel event cannot cost a document (pinned by
// scripts/test-funnel-events.ts). The client fires and forgets, so a refusal here never reaches
// a screen.
import * as functions from 'firebase-functions';
import { parseFunnelEvent } from '@rushpoint/shared';
import { loggedCallable, logFunnelEvent } from './log';
import { requireAuth } from '../auth';
import { enforceRateLimit } from '../rateLimitStore';

export const recordFunnelEvent = loggedCallable('recordFunnelEvent', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'recordFunnelEvent');
  const event = parseFunnelEvent(data);
  if (!event) throw new functions.https.HttpsError('invalid-argument', 'Malformed funnel event');
  logFunnelEvent({ uid, ...event });
  return { ok: true };
});
