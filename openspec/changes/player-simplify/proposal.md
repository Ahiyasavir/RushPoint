# player-simplify

## Why
Ahiya, 14.12: the player screen should be as simple, clear and pleasant as possible.
Three parallel audits (web research, a code inventory, a 54-screenshot walkthrough, 14.12) found
the same thing: the mission is clear, but everything around it competes with it. The in-run header
carries seven elements. Progress is said three times. The lobby ends in a full-width red SOS. The
join screen offers about ten actions, and the finish screen shows the rank three times.

Principles we applied (sources: NN/g progressive disclosure and cognitive load, Hick, Duolingo's
single bottom action, Google Maps glanceable directions, Geocaching's two-button header):
1. One main action per screen, everything else one tap away.
2. Say each fact once.
3. Show it instead of explaining it: delete help text that describes the control right beside it.
4. Rare controls go into the ⋯ menu. Safety (SOS) stays visible, always.
5. Nothing new that the player has to read.

## What changes
### A. In-run header (PlayScreen)
- Visible: game name, score, SOS, ⋯. How to play, share progress, call the organizer and the phones
  count move into the ⋯ menu (the call action goes at the top of it). The share icon in the menu
  is not a camera, so it does not collide with photo missions.
- Progress appears once (the header bar). The card's "stop X of Y" line goes.
### B. Lobby (waiting)
- No score pill before the start.
- SOS is not a full-width red slab on a calm screen: it stays in the header like everywhere else.
- The rules box keeps its three rules (a debrief requirement) but is told right: chat is named where
  it really lives, and the way back no longer assumes a QR code.
### C. Mission card (TaskRunner)
- Sealed card: no "arrival" kind chip (it repeats the flag and the title), and no help line that
  explains the button beneath it.
- One countdown per mission: the sooner of the window and the time limit.
- Photo: no "save to phone" after capture, and one status line while sending.
- Duplicate lines go: the sequence "step N of M ✓" (the step bar shows it), the poll's second
  "no right answer" line, the geofence error's three lines (now one).
- A bought hint is visible the moment it is bought.
### D. "עוד" drawer
- The label names what is inside (chat with HQ), so the escape hatch is findable.
### E. Back-to-back story beats
- A stage outro followed at once by the next stage's intro is shown as one card with one tap.
### F. Join
- Step one has the code box, continue and the demo. The how-it-works tiles go. The "one
  representative per team" note no longer contradicts "everyone on their own phone".
### G. Finish screen
- One share button. No podium for fewer than three teams. No stage jargon in the stats. The
  survey sits behind one tap below the board.

## Not changed
SOS and its sheet, the time-up sheet, the held banner, the offline banner, the viewer take-over:
field-proven safety and recovery surfaces. The scoring itself (the live 225 vs final 219 gap seen
in the demo is the final-score rules; it is logged as a follow-up, not changed here).
