# Proposal: timeout-keeps-the-stage

## Why
Race 10.12 debrief (מ2.4, action #3): האלרגיות ran out of time on "שלוש מילים" while they knew the
sentence. "להתנתק כדי להתחבר" has `unlockAfterTaskIds: ['shops']`; a `timeLimit` skip did not
satisfy the gate, so `unreachableTaskIds` retired it and the team's game ended with 0 in the finale.

## What changes
`satisfiesGate` accepts `skipped` with `skipCause: 'timeLimit'` (as it already did for `'operator'`).
The timed-out mission still scores 0; its dependents stay playable. Routing (`gateSatisfiedTaskIds`)
and stage retirement (`unreachableTaskIds`) both read this one rule.

## Non-goals
`expired` (an authored time window), `exclusive`, `unreachable`, `stageSatisfied` and legacy skips
keep closing their dependents. Debrief #16 (no finish bonus after a retired stage) moves to the
scoring wave: on this branch the +500 completion bonus and Z-score are already gone
(fair-final-score), and the 10.12 cause is removed by this change.
