# Proposal: any-phone-arrives

## Why
Race 10.12 debrief (#5, מ3): teams stood at a located mission while the one phone allowed to prove
arrival had no GPS fix. Arrival is a latch that scores nothing, so restricting it to the controller
protected nothing.

## What changes
- `reportArrival` accepts any phone attached to the team (no `requireController`). Answers and
  completions still require the controller.
- play-web: a viewing phone probes arrival only when the answering phone has gone quiet
  (`senderQuiet`), so a healthy team still makes one probe stream, not three.

## Proof
e2e: a viewing phone's `reportArrival` is not refused as not-controller.
