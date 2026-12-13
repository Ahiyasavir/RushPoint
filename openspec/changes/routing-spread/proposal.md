# Proposal: routing-spread

## Why
Race 10.12 debrief (מ1, action #1): every team that reached the city stage got the same four
missions; 14 of 18 written missions were never played. `assignTask` sorted candidates by
`priorityScore`, every locationless mission scored exactly the same (load 1, transit 0, same
difficulty) and the stable sort gave the first one in the list to everybody. A team with no GPS fix
had the same tie on located missions: coordinate-free completions route with `{0,0}`, which capped
every walk at 30 minutes.

## What changes
- `chooseTask(candidates, ctx)` (pure) picks the mission: `priorityScore` minus a spread penalty
  (up to `SPREAD_WEIGHT` = 0.25 for the mission the run has given most often) plus a stable per-team
  tie break (FNV-1a of teamId + taskId, below 0.001).
- `run.taskAssignTotals[taskId]`: incremented with `taskCounts` in `assignTask` and
  `claimSpecificTask`, never decremented.
- (Dropped) treating `{0,0}` as "distance unknown": `{0,0}` is a legal point that the e2e suite and
  real callers use, so it cannot mean "no fix". The located tie is broken by the per team tie break
  and the spread penalty instead; passing a real fix from `verifyStationCode` is a follow-up.
- `assignTask` takes a trailing optional `teamId`; `assignNextInActiveStage` passes it.

## Non-goals
No change to capacity caps, gates, hot zones or adaptive difficulty. The spread is a nudge: it
never outweighs a full station or a much shorter walk.
