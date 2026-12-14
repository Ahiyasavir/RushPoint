# Proposal: not-controller-explained

## Why
Race 10.12 debrief (#23, מ13): a phone that had lost the answering role got "control moved to
another phone" and nothing else; the team did not know one phone answers, or how to get it back.

## What changes
- The refusal text says that one phone sends answers and that a take-over button just appeared, and
  the phone refreshes at once so it shows the existing viewer card with its take-over button
  (`claimController`, unchanged).
