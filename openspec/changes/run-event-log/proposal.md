# Proposal: run-event-log

> Written by UDI 1 (PC) on 13.12 from the 10.12 debrief; copied here unchanged in substance.
> Implemented in Wave 2 of `docs/events/2026-12-10-hanukkah-race/FIX-PLAN.md`.

## Why
The 10.12 Jerusalem race debrief (finding מ15) could not answer basic questions about its own run:
- 38 of 41 answers to the "three words" station were rejected. **What players typed is stored
  nowhere**: `verifyStationCode` throws `Incorrect code` and `loggedCallable` logs only the
  callable name, uid, latency and error, never the payload.
- `reportArrival` was called 323 times and unsealed 15 times. **Why the other 308 failed (distance,
  GPS accuracy, radius) is not recorded.**
- Time-limit expiries, upload duration/failures, video files without an audio track, controller
  fights ("not-controller"), station-queue waits, GPS/camera permission failures and client crashes
  left no trace. The container log that held the little there was is rolling and not per run.

Every race is also our product test. Without a per-run record, each debrief is half guesswork.

## What changes (capability)
A **per-run event log**: an append-only, owner-readable record of what happened to every team
during a run, written by the server at the decision points and by the participant app for
failures only the phone can see, exportable from the Run Console.

1. **Server events** (written by the Cloud Functions that already make the decision):
   - `answer.wrong` / `answer.right`: task, team, device, the submitted text (bounded, trimmed),
     its normalized form, attempt number. Covers `verifyStationCode`, `submitTaskAnswer`,
     `submitSequenceStep`.
   - `arrival.attempt`: distance to target (m), reported GPS accuracy (m), radius (m), outcome
     (`unsealed` / `too_far` / `low_accuracy` / `not_controller`).
   - `task.expired`: task, team, assigned-at, limit (min), effective limit after mid-run edits.
   - `upload.done` / `upload.failed`: kind, bytes, duration ms, content type, and for video
     whether an audio stream is present.
   - `controller.rejected`, `controller.claimed`, `controller.transferred`.
   - `routing.waiting`: team got no task because every candidate was capped (station queue).
2. **Client events** through a new callable **`logRunEvents`** (batched, rate limited, run-scoped):
   GPS permission denied / timeout / low accuracy, camera or microphone failure and which capture
   path was used (in-app recorder vs native camera fallback), upload retry, ErrorBoundary crash,
   device clock skew vs the server.
3. **Console export**: the Run Console gets an "Event log" download (CSV) and a count per event
   type, so the next debrief starts from data.

## Surfaces touched
- `packages/shared`: `RunEvent` type, event-type enum, `FIRESTORE_PATHS.runEvents*`, pure
  `buildRunEvent` / `redactEventText` / `eventsToCsv` helpers.
- `functions/`: a small `recordRunEvent` writer + calls from the callables above; **new callable
  `logRunEvents`**; **new callable `exportRunEvents`** (owner/staff, returns rows for CSV).
- `apps/play-web`: a batching client logger (`lib/runEventLog.ts`) + typed wrapper in
  `services/calls.ts`; hooks at GPS watch, camera open, upload, ErrorBoundary.
- `apps/creator-web`: Run Console "Event log" panel (counts + CSV download) + wrapper.
- `firestore.rules`: `runs/{runId}/events/{id}`: owner read, client write denied.
- `functions/src/maintenance`: `events` joins the 90-day run-data prune.

## Non-goals
- No real-time alerting or dashboards built on the log (the console only counts and exports).
- No change to any scoring, routing or answer-checking behaviour (lenient matching is the separate
  change `lenient-answers`; this one records what was typed and its normalized form).
- No logging of answer keys, hint text or secret codes. No GPS track duplication (that stays in
  `locationTrack`).
- No analytics vendor, no third-party SDK.
- Participants cannot read the log.
