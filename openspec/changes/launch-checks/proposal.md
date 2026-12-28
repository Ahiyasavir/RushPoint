# Proposal: launch-checks

## Why
Race 10.12 debrief (#9, מ5 מ6): mission text still holding an authoring placeholder reached players.
The mission bank writes "[הוראות ליוצר: ...]" into missions ON PURPOSE (12 bank missions do), so the
gap is structural: nothing stopped a game launching with one left in.

## What changes
- `packages/shared/src/launchChecks.ts` (pure, total): `launchPlaceholders(game)` finds `[text]`
  (not a markdown link, not empty) in the opening, stage titles and each mission's title,
  description and hint; `launchWarnings(game)` names a one-team station in a stage every team must
  pass, and a located mission with a time limit under 15 minutes.
- REVISED 14.12 (Ahiya: "אל תעשה שאי אפשר, תעשה שזה יראה אזהרה"): a placeholder is a WARNING, never
  a refusal. `launchRun` accepts it (e2e pins that). `computeGameWarnings` in
  `apps/creator-web/src/lib/gameReadiness.ts` lists each mission with one, kept out of
  `computeGameReadiness`/`canLaunchGame`; the readiness panel shows them under "כדאי לבדוק לפני
  ההשקה", and a real launch from the Builder or the Dashboard asks "להשיק בכל זאת?" first.

## Non-goals
Showing `launchWarnings` in the Builder (pure and tested; UI follows).
