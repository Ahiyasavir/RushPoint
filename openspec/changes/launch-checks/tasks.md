# Tasks: launch-checks
- [x] 1.1 RED `scripts/test-launch-checks.ts` (placeholders found with where they are; links and
  empty brackets ignored; warnings for one-team stations and short located limits). Failed: module missing.
- [x] 1.2 GREEN `launchChecks.ts`, exported from the shared barrel.
- [x] 2.1 RED e2e scenario "launch-checks": a game with "[street name]" is refused with the detail;
  once filled in it launches.
- [x] 2.2 GREEN `assertGameLaunchable(game, { rehearsal })`.
- [x] 3.1 Builder readiness code `taskHasPlaceholder` + he/en strings.
- [ ] 3.2 `npm run verify`, `npm run e2e`.

## Revision 14.12: warning, not a wall
- [x] RED: `launchWarnings.test.ts` (creator-web): a placeholder does not block, is listed as a warning, junk never throws, a hidden mission is skipped
- [x] `computeGameWarnings`; `taskHasPlaceholder` removed from `computeGameReadiness`
- [x] Server refusal removed; e2e now asserts launchRun ACCEPTS the game
- [x] Builder panel lists warnings; Builder and Dashboard launch ask "להשיק בכל זאת?"
