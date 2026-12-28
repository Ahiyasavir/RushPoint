# Design: run-event-log

> By UDI 1 (PC), 13.12. Adjustment by claude2: `normalizeAnswerForLog` is `normalizeAnswerText`
> from `packages/shared/src/answerText.ts` (change `lenient-answers`), the comparison's own form.

## Already recorded (found 13.12, claude2)
Answers were NOT unrecorded: since 26.8 (post-run-player-report) every station/quiz answer is kept as
`RunTaskRecord.answerLog` (first 5 + the last, per team and task) and exported in the Run Console
player report. The 10.12 typed answers are likely readable there. The event log adds a run-wide,
uncapped answer timeline; its new information is arrivals, control refusals, expiries and the phone.

## Data model
Path (new, in `FIRESTORE_PATHS`): `users/{ownerUid}/games/{gameId}/runs/{runId}/events/{eventId}`
(`runEvent(...)`, `runEventsCol(...)`). Append-only, Admin SDK writes only.

```ts
// packages/shared/src/types/index.ts
export type RunEventType =
  | 'answer.wrong' | 'answer.right'
  | 'arrival.attempt'
  | 'task.expired'
  | 'upload.done' | 'upload.failed'
  | 'controller.rejected' | 'controller.claimed' | 'controller.transferred'
  | 'routing.waiting'
  | 'client.gps' | 'client.camera' | 'client.upload_retry' | 'client.crash' | 'client.clock';

export interface RunEvent {
  type: RunEventType;
  at: string;            // server ISO time (never the device clock)
  source: 'server' | 'client';
  teamId?: string;
  deviceUid?: string;
  taskId?: string;
  data: Record<string, string | number | boolean | null>; // flat, bounded (see redaction)
}
```

`data` is a **flat** map (no nested objects, no arrays) so CSV export is trivial and the
`.set({merge})` dotted-key footgun cannot occur. Each event is a new doc via `.add()`.

## Pure shared helpers: `packages/shared/src/runEvents.ts`
- `buildRunEvent(type, fields, nowIso)` → validated `RunEvent`; drops unknown keys per type,
  coerces non-finite numbers to `null`, caps every string at 120 chars, caps `data` at 16 keys.
- `redactEventText(text)` → trimmed, whitespace-collapsed, max 120 chars, control chars removed.
  Used for submitted answers. **Never** receives the answer key.
- The normalized form of an answer is `normalizeAnswerText` (shared with the comparison), so the
  log shows both "what was typed" and "what it was compared as".
- `eventsToCsv(events)` → header = union of `data` keys, RFC-4180 quoting, UTF-8 BOM (Hebrew in Excel).
- `distanceOutcome(distM, accuracyM, radiusM)` → `'unsealed' | 'too_far' | 'low_accuracy'`
  (pure, mirrors the existing reportArrival verdict; used for the log label only).

## Server writer: `functions/src/obs/runEvents.ts`
`recordRunEvent(paths, event)`: best-effort, **never throws into the caller** (wrapped try/catch,
failure counted in the structured log). Not called inside transactions: callers write the event
after their transaction resolves, so a retried transaction does not double-log.

| Callable / path | File | Event |
|---|---|---|
| `verifyStationCode` (wrong + right) | `functions/src/index.ts` | `answer.wrong` / `answer.right` with `typed`, `normalized`, `attempt`, `nearMiss` |
| `submitTaskAnswer`, `submitSequenceStep` | `functions/src/runs/index.ts` | same |
| `reportArrival` | `functions/src/runs/index.ts` | `arrival.attempt` with `distanceM`, `accuracyM`, `radiusM`, `outcome` |
| time-limit skip (`skipCause: 'timeLimit'`) | `functions/src/runs/index.ts` | `task.expired` with `assignedAt`, `limitMin` |
| upload route + `attachSubmissionMedia` | API `uploadRoute.js` | `upload.done` / `upload.failed` with `bytes`, `ms`, `contentType`, `hasAudio` (ffprobe as in `mediaServing.js`; absent ⇒ `null`) |
| `resolveCallerTeam(..., requireController)` rejection | `functions/src/runs/index.ts` | `controller.rejected` with `callable` |
| `claimController`, `transferController` | `functions/src/runs/index.ts` | `controller.claimed` / `controller.transferred` |
| `requestNextTask` with no task because of caps | `functions/src/runs/index.ts` | `routing.waiting` (once per team per 60 s via a team-doc stamp) |

## Client callable: `logRunEvents`
- `functions/src/runs/index.ts`, re-exported from `functions/src/index.ts`.
- Auth: participant must belong to the run (`resolveCallerTeam` without `requireController`).
- Input: `{ ownerUid, gameId, runId, events: ClientEvent[] }`, max 20 per call; only `client.*`
  types accepted (a client cannot forge `answer.*` or `arrival.*`). `enforceRateLimit(uid, 'logRunEvents')`.
- Server stamps `at`, `source: 'client'`, `deviceUid`, `teamId`; client time goes into
  `data.clientAt` and the skew into `client.clock`.
- Declared in the callable-hardening lists (`scripts/lib/callableHardening.mjs`).

`apps/play-web/src/lib/runEventLog.ts`: in-memory queue, flush every 15 s or at 20 events or on
`visibilitychange: hidden`; drop on failure after one retry (telemetry never blocks play). Hooks:
GPS watch error/denied/accuracy, camera/mic open failure + capture path, upload retry,
`ErrorBoundary.componentDidCatch`, clock skew on first `getMyTeamState`.

## Export: `exportRunEvents`
Owner or run-scoped staff. Pages through `events` ordered by `at` (≤ 5,000 rows per call, cursor).
Run Console panel ("Event log": counts per type + "Download CSV" via `eventsToCsv`), text via `t.*`.

## Security rules
```
match /events/{eventId} {
  allow read:  if isOwner(uid);
  allow write: if false;
}
```
Covered in `scripts/test-rules.mjs` (owner read ok, participant read denied, any client write denied).

## Retention
`'events'` joins `PII_BULK_SUBCOLLECTIONS` in `functions/src/maintenance/index.ts` (90 days, and on
account deletion). Submitted text may contain names, so it is PII.

## Test strategy
- **Pure (`scripts/test-run-events.ts`)**: `buildRunEvent` drops unknown keys, caps strings, nulls
  non-finite numbers, rejects nested values; `redactEventText`; `eventsToCsv` quoting, BOM, Hebrew,
  union header; `distanceOutcome` boundaries.
- **e2e (`scripts/e2e-verify.mjs`, scenario `run-event-log`)**: wrong code "להתנתק  כדי להתחבר!"
  style input → `answer.wrong` with the redacted text and **no field equal to the secret**; right code
  → `answer.right`; far `reportArrival` → `too_far` with a finite distance, inside → `unsealed`;
  non-controller `completeTask` → `controller.rejected`; `logRunEvents` accepts `client.gps`, rejects a
  forged `answer.wrong`, denies a stranger; `exportRunEvents` owner ok, participant denied; the
  callable coverage guard sees both callables.
- **Rules**, **secrecy** (no event contains `smart.secretCode`), **UI** in preview + `i18n:check:strict`.
