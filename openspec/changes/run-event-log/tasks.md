# Tasks: run-event-log

> Plan by UDI 1 (PC), 13.12. Wave 2 of the 10.12 debrief fix plan. TDD: every group starts RED.

## 1. Shared (pure)
- [ ] 1.1 RED `scripts/test-run-events.ts`: buildRunEvent, redactEventText, eventsToCsv, distanceOutcome.
- [ ] 1.2 GREEN `packages/shared/src/runEvents.ts`, `RunEvent` types, `FIRESTORE_PATHS.runEvent*`.

## 2. Server events
- [ ] 2.1 RED e2e scenario `run-event-log` (answer.wrong/right, arrival.attempt, controller.rejected, no secret in any event).
- [ ] 2.2 GREEN `functions/src/obs/runEvents.ts` + calls in verifyStationCode, submitTaskAnswer,
  submitSequenceStep, reportArrival, time-limit skip, controller paths, requestNextTask waiting.
- [ ] 2.3 Upload events in the API upload route (bytes, ms, hasAudio).

## 3. Client events
- [ ] 3.1 RED e2e: `logRunEvents` accepts client.*, rejects forged server types, denies strangers, rate limited.
- [ ] 3.2 GREEN callable + callable-hardening lists; `apps/play-web/src/lib/runEventLog.ts` + hooks.

## 4. Export and console
- [ ] 4.1 RED e2e: `exportRunEvents` owner ok, participant denied, paging.
- [ ] 4.2 GREEN callable + Run Console "Event log" panel (counts + CSV), he/en strings.

## 5. Rules, retention, verify
- [ ] 5.1 `firestore.rules` events match + `scripts/test-rules.mjs` cases.
- [ ] 5.2 `events` in `PII_BULK_SUBCOLLECTIONS`.
- [ ] 5.3 `npm run verify`, `npm run e2e`, `npm run i18n:check:strict`, preview of the panel.
