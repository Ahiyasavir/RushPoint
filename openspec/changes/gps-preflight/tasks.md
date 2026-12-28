# Tasks: gps-preflight
- [x] RED: `scripts/test-gps-preflight.ts` (gameUsesLocation incl. hidden, benched, 0,0, safe zone, junk; verdicts; platform)
- [x] GREEN: `packages/shared/src/locationUse.ts`, `apps/play-web/src/lib/gpsPreflight.ts`
- [x] RED e2e: `usesLocation` true for a pinned game, false for a locationless one (scenario "photo arrival")
- [x] GREEN: `getMyTeamState` game.usesLocation; `client.gps` gains `phase`
- [x] `GpsCheckCard` on the waiting screen (narrow and wide); i18n HE/EN
- [x] Gates and screenshots
