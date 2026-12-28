# Tasks: expiry-countdown-from-server

## 1. RED
- [x] 1.1 `scripts/test-expiry-duration.ts` (relative, absolute, earliest wins, clamps at 0, null cases).
  Failed: `expiresInMs is not a function`.
- [x] 1.2 `scripts/test-time-limit-countdown.ts`: `countdownExtendedByMinutes` (10 min, rounding, poll
  noise, under a minute, downward, first paint, garbage). Failed: missing export.
- [x] 1.3 e2e: `activeTaskExpiresInMs` is a number inside the 12 s window.

## 2. GREEN
- [x] 2.1 `expiresInMs`; `activeTaskExpiresInMs` in `getMyTeamState`; the client type.
- [x] 2.2 `ExpiryCountdown` on the server duration; extension notice in `TimeLimitCountdown`; he/en strings.

## 3. Verify
- [ ] 3.1 `npm run verify`, `npm run e2e`; preview of both countdowns.
