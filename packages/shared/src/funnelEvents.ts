// Creator funnel events (change: creator-activation-funnel).
//
// On 2026-11-08 four new creators built games and none got a player into a run. The API log
// could show where each one stopped only by inference, because the steps between "built" and
// "a player joined" are mostly client side (a dialog opened, a code copied). The console now
// reports those steps through recordFunnelEvent, which writes one structured log line each.
//
// The payload is untrusted, so the shape is CLOSED: a name from this list, two optional
// bounded ids, nothing else. No free text is accepted, so no event can carry a name or an
// email, and the uid is never taken from the payload (the callable reads it from the token).

export const FUNNEL_EVENTS = [
  'builder_opened',
  'launch_clicked',
  'invite_shown',
  'join_code_copied',
  'join_code_shared',
  'share_link_created',
  'share_link_copied',
  'try_alone_clicked',
  'lobby_empty_seen',
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

/** Firestore ids are far shorter; this only stops a client from using an id as a text field. */
export const MAX_FUNNEL_ID_LEN = 128;

export interface FunnelEventPayload {
  event: FunnelEvent;
  gameId?: string;
  runId?: string;
}

const EVENT_SET: ReadonlySet<string> = new Set(FUNNEL_EVENTS);
const FIELDS: ReadonlySet<string> = new Set(['event', 'gameId', 'runId']);

/** Total: any input yields a clean payload or null. Never throws. */
export function parseFunnelEvent(input: unknown): FunnelEventPayload | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  if (Object.keys(o).some((k) => !FIELDS.has(k))) return null;
  if (typeof o.event !== 'string' || !EVENT_SET.has(o.event)) return null;
  const out: FunnelEventPayload = { event: o.event as FunnelEvent };
  for (const key of ['gameId', 'runId'] as const) {
    const v = o[key];
    if (v === undefined) continue;
    if (typeof v !== 'string' || v.length === 0 || v.length > MAX_FUNNEL_ID_LEN) return null;
    out[key] = v;
  }
  return out;
}
