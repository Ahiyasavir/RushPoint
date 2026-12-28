# Proposal: time-up-screen

## Why
Race 10.12 debrief (#29, מ2 מ17): when a mission's own clock ran out the phone showed one line
("time ran out, you moved on") that teams did not notice or understand; some stood still.

## What changes
- `TimeUpSheet` (play-web PlayScreen): a full screen dialog driven by the existing
  `team.timeUpNotice`, shown once per notice (same localStorage key as before): an hourglass, "הזמן
  נגמר", the mission's name and that it scored nothing, and two buttons: "למשימה הבאה" (refresh) and
  "כתבו הודעה להנהלה" (opens the team chat with "לגבי המשימה "X": " already typed).
- `ChatPanel` takes an optional `initialText`.

## Proof
Preview with a 1 minute limit: the sheet appears, both buttons work (screenshots in the report).
