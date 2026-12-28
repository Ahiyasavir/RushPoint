// ─── Per run event log (change: run-event-log) ───────────────────────────────
// Race 10.12 debrief (מ15): 38 of 41 answers to one station were rejected and nothing recorded what
// was typed; 308 of 323 arrival attempts failed and nothing recorded why. These pure helpers shape
// an event before the server stores it at users/{o}/games/{g}/runs/{r}/events/{id}, redact what
// players typed, label an arrival verdict and export the log as CSV. Total: nothing here throws.
//
// `data` is FLAT (string | number | boolean | null) by construction: the CSV stays trivial and the
// `.set({merge})` dotted-key footgun cannot occur. Each type declares the keys it may carry, so an
// answer key or any other secret cannot ride along by accident.

export type RunEventType =
  | 'answer.wrong' | 'answer.right'
  | 'arrival.attempt' | 'arrival.photo'
  | 'task.expired'
  | 'upload.done' | 'upload.failed'
  | 'controller.rejected' | 'controller.claimed' | 'controller.transferred'
  | 'routing.waiting'
  | 'client.gps' | 'client.camera' | 'client.upload_retry' | 'client.crash' | 'client.clock'
  | 'client.video_sound';

export type RunEventValue = string | number | boolean | null;

export interface RunEvent {
  type: RunEventType;
  /** Server ISO time, never the device clock (a client's own time goes in data.clientAt). */
  at: string;
  source: 'server' | 'client';
  teamId?: string;
  deviceUid?: string;
  taskId?: string;
  data: Record<string, RunEventValue>;
}

export const RUN_EVENT_TEXT_MAX = 120;
export const RUN_EVENT_DATA_MAX_KEYS = 16;

/** The keys each event type may carry. Anything else is dropped. */
export const RUN_EVENT_KEYS: Readonly<Record<RunEventType, readonly string[]>> = {
  'answer.wrong': ['typed', 'normalized', 'attempt', 'nearMiss', 'callable'],
  'answer.right': ['typed', 'normalized', 'attempt', 'callable'],
  'arrival.attempt': ['distanceM', 'accuracyM', 'radiusM', 'outcome'],
  // photo-instead-of-gps (debrief #8): a team sent a photo from the spot for the organizer to let it in.
  'arrival.photo': ['url'],
  'task.expired': ['assignedAt', 'limitMin', 'cause'],
  'upload.done': ['kind', 'bytes', 'ms', 'contentType', 'hasAudio'],
  'upload.failed': ['kind', 'bytes', 'ms', 'contentType', 'error'],
  'controller.rejected': ['callable'],
  'controller.claimed': ['fromUid'],
  'controller.transferred': ['fromUid', 'toUid'],
  'routing.waiting': ['candidates', 'stageId'],
  // `phase`: 'preflight' for the waiting-screen check (gps-preflight, debrief #7), absent while playing.
  'client.gps': ['error', 'accuracyM', 'phase', 'clientAt'],
  'client.camera': ['error', 'path', 'clientAt'],
  'client.upload_retry': ['kind', 'attempt', 'error', 'clientAt'],
  'client.crash': ['message', 'where', 'clientAt'],
  'client.clock': ['skewMs', 'clientAt'],
  // video-must-have-sound (debrief #18): what the phone measured, and whether the team sent it anyway.
  'client.video_sound': ['verdict', 'source', 'peakRms', 'sentAnyway', 'clientAt'],
};

export function isRunEventType(x: unknown): x is RunEventType {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(RUN_EVENT_KEYS, x);
}

/** Trimmed, whitespace collapsed, control characters removed, at most RUN_EVENT_TEXT_MAX chars. */
export function redactEventText(text: unknown): string {
  if (typeof text !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, RUN_EVENT_TEXT_MAX).join('');
}

function cleanValue(v: unknown): RunEventValue | undefined {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return redactEventText(v);
  return undefined; // objects, arrays, functions: never stored
}

function cleanId(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= 128 ? v : undefined;
}

/**
 * A validated event, or null when the type is unknown or the source may not write it (a phone can
 * only log `client.*`; it must never forge an answer or an arrival).
 */
export interface RunEventFields {
  source: 'server' | 'client'; teamId?: string; deviceUid?: string; taskId?: string; data?: Record<string, unknown>;
}

export function buildRunEvent(type: RunEventType, fields: RunEventFields, nowIso: string): RunEvent | null {
  if (!isRunEventType(type)) return null;
  const f: RunEventFields = fields && typeof fields === 'object' ? fields : { source: 'server' };
  const source = f.source === 'client' ? 'client' : 'server';
  if (source === 'client' && !type.startsWith('client.')) return null;
  const data: Record<string, RunEventValue> = {};
  const raw = f.data && typeof f.data === 'object' ? f.data : {};
  for (const key of RUN_EVENT_KEYS[type]) {
    if (Object.keys(data).length >= RUN_EVENT_DATA_MAX_KEYS) break;
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const v = cleanValue((raw as Record<string, unknown>)[key]);
    if (v !== undefined) data[key] = v;
  }
  const event: RunEvent = { type, at: nowIso, source, data };
  const teamId = cleanId(f.teamId); if (teamId) event.teamId = teamId;
  const deviceUid = cleanId(f.deviceUid); if (deviceUid) event.deviceUid = deviceUid;
  const taskId = cleanId(f.taskId); if (taskId) event.taskId = taskId;
  return event;
}

/** The log's label for an arrival attempt. Garbage is `too_far`, never `unsealed`. */
export function distanceOutcome(distM: number, accuracyM: number, radiusM: number): 'unsealed' | 'too_far' | 'low_accuracy' {
  if (!Number.isFinite(distM) || !Number.isFinite(radiusM)) return 'too_far';
  if (Number.isFinite(accuracyM) && accuracyM > radiusM) return 'low_accuracy';
  return distM <= radiusM ? 'unsealed' : 'too_far';
}

const FIXED_COLUMNS = ['at', 'type', 'source', 'teamId', 'deviceUid', 'taskId'] as const;

function csvCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  let s = String(v);
  // CSV injection: a cell that Excel would read as a formula is prefixed with a quote.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180, CRLF rows, UTF-8 BOM. Header = fixed columns + the sorted union of data keys. */
export function eventsToCsv(events: readonly RunEvent[]): string {
  const list = Array.isArray(events) ? events : [];
  const dataKeys = Array.from(new Set(list.flatMap((e) => Object.keys(e?.data ?? {})))).sort();
  const rows = [[...FIXED_COLUMNS, ...dataKeys].join(',')];
  for (const e of list) {
    if (!e) continue;
    rows.push([
      ...FIXED_COLUMNS.map((c) => csvCell((e as unknown as Record<string, unknown>)[c])),
      ...dataKeys.map((k) => csvCell(e.data?.[k])),
    ].join(','));
  }
  return '﻿' + rows.join('\r\n') + '\r\n';
}
