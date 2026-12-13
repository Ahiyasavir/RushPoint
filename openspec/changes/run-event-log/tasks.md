# Tasks: run-event-log

> Plan by UDI 1 (PC), 13.12. Wave 2 of the 10.12 debrief fix plan. TDD: every group starts RED.

## 1. Shared (pure)
- [x] 1.1 RED `scripts/test-run-events.ts`: buildRunEvent, redactEventText, eventsToCsv, distanceOutcome.
- [x] 1.2 GREEN `packages/shared/src/runEvents.ts`, `RunEvent` types, `FIRESTORE_PATHS.runEvent*`.

## 2. Server events
- [~] 2.1 e2e assertions inside the existing scenarios: answer.wrong (typed, normalized, nearMiss),
  answer.right, controller.rejected, no secretCode, participant cannot read. arrival.attempt: still to add.
- [~] 2.2 GREEN `functions/src/obs/runEvents.ts`; done: verifyStationCode, reportArrival (too_far
  throttled to 1/min per team and mission), resolveCallerTeam controller refusal. Left: submitTaskAnswer,
  submitSequenceStep, time-limit skip, claim/transfer, requestNextTask waiting.
- [ ] 2.3 Upload events in the API upload route (bytes, ms, hasAudio).

## 3. Client events
- [ ] 3.1 RED e2e: `logRunEvents` accepts client.*, rejects forged server types, denies strangers, rate limited.
- [ ] 3.2 GREEN callable + callable-hardening lists; `apps/play-web/src/lib/runEventLog.ts` + hooks.

## 4. Export and console
- [ ] 4.1 RED e2e: `exportRunEvents` owner ok, participant denied, paging.
- [ ] 4.2 GREEN callable + Run Console "Event log" panel (counts + CSV), he/en strings.

## 5. Rules, retention, verify
- [x] 5.1 `firestore.rules` events match + `scripts/test-rules.mjs` cases.
- [x] 5.2 `events` in `PII_BULK_SUBCOLLECTIONS`.
- [ ] 5.3 `npm run verify`, `npm run e2e`, `npm run i18n:check:strict`, preview of the panel.
