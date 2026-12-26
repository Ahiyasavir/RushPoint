# Proposal: player-ux-night-1227

## Why
Ahiya, 26.12: make the player screen as comfortable and sticky as possible, easy to add phones and
find your way, more colourful and fun. Players are teens: no fake urgency, no guilt, no public last
place, no random points.

Measured on 390x664 and 375x553 (real journey, emulator):
1. "My team is already in" is a small link under the join button, below the fold. A teammate with the
   event code creates a second team.
2. A phone without the link has no way to use the team phone's QR.
3. In the lobby "you are in, wait for the start" sits far below the invite, GPS and readiness cards.
4. 375x553 in game: the header takes a third of the screen.
5. Code mission: the Hebrew placeholder renders in a monospace font, the button says only "אמת", the
   wrong-code message lands below the fold.
6. "Mission done" is static: no progress, no streak, nothing that says how far the team is.

## What changes
- Join form (team games): a two-way choice on top, "new team" or "my team is already in".
- Code screen and attach form: "scan QR" reads the team phone's add-phone QR (or the event link).
- Menu: the phones row says what it does.
- Lobby: the status is a coloured hero on top, above the invite and the rules.
- Short screens: a tighter header.
- Code entry: readable placeholder, clearer button, the refusal next to the field.
- Mission done: confetti, progress bar "1 of 4", running score, team streak.
- Next mission: routing no longer waits up to 5 s for a fresh GPS fix before it is even sent.
- Mission card: a coloured top band and tint from its kind (lib/missionKind).
