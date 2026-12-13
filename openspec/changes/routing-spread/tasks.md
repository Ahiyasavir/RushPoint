# Tasks: routing-spread

## 1. RED
- [x] 1.1 `functions/src/routing/routingSpread.test.ts`: 10 teams × 2 of 18 locationless missions,
  no mission above 40% of teams and at least 14 played; ties differ per team, stable per team; a
  popular mission loses to a fresh one; a much nearer mission still wins; (the `{0,0}` rule was dropped, see proposal) and
  does not collapse located missions onto one. Failed: `chooseTask is not a function` (7/7).

## 2. GREEN
- [x] 2.1 `chooseTask`, `teamTieBreak`, `SPREAD_WEIGHT` in `assignNextTask.ts`.
- [x] 2.2 `assignTask` uses `chooseTask`, reads/increments `taskAssignTotals`; `claimSpecificTask`
  increments it too; the routing call passes `teamId`.

## 3. Verify
- [x] 3.1 functions typecheck; `vitest` 598 passed.
- [ ] 3.2 `npm run e2e` and the 10 team `simulate-run` (with the rest of Wave 1).
