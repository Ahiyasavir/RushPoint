# Proposal: expiry-countdown-from-server

## Why
Race 10.12 debrief (מ2.2, מ2.3, action #2): "בכל טלפון הזמן קפץ והשתנה". The mission-window badge
(`ExpiryCountdown`) computed `closesAt - Date.now()` with the phone's own clock, against the
"never ship an absolute deadline" rule; phones with a drifted clock disagreed. It was also hidden
until the last 10 minutes, and when HQ extended limits mid-race (four times) the clock just jumped.

## What changes
- `expiresInMs(gate, launchedAt, nowMs)` in `packages/shared/src/schedule.ts` (pure).
- `getMyTeamState` ships `activeTaskExpiresInMs` (duration, server clock) beside `activeTaskTimeLeftMs`.
- play-web `ExpiryCountdown` counts that duration down from when it arrived (`countdownLeftMs`),
  always visible while a window exists (red only in the last 10 minutes).
- `countdownExtendedByMinutes(shown, fresh)`: a fresh value at least a minute above what the screen
  showed is an extension; the mission countdown shows "המטה הוסיף לכם N דקות" for 8 seconds.

## Non-goals
The per-team mission countdown (`TimeLimitCountdown`) already used a server duration; only the
extension notice is added there. Default time limits (#4, #28) are an authoring decision for Ahiya.
