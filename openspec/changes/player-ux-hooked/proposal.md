# Proposal: player-ux-hooked

## Why
Ahiya, 27.12: make the player interface as hard to put down as possible, with advanced engagement
techniques. Players are teens, so only honest ones: no fake countdowns, no loss traps, no nagging,
no random points, no badge for hurrying, no public last place.

What the screen already had: sounds and haptics, confetti, score count-up, a race track, streaks,
published-board rank, the close-race line, milestones, a lobby warm-up. Missing: something to collect,
something for the phones that are not sending, and a moment when the team climbs.

## What changes
- A badge album per run. Every badge is a fact about the team's own progress. A locked slot shows how
  to earn it and appears only when the team can really earn it. Shown on "mission done" and on finish.
- A job for every watching phone (read aloud, navigate, check, look around), rotating each mission.
- "You climbed from place 4 to place 3" on "mission done" (climbs only).
- The next mission card flips in; a tiny buzz under every tapped button.
- No server change: everything is read from what the phone already receives.

## Load budget
The merge with the live branch had raised the play-web budgets. They are back at 256,000 B (entry) and
269,000 B (initial): the staff console's copy now ships with the console. The new screens are a chunk of
their own that fails quietly, and the finish screen is prefetched once the race starts.

## Not done on purpose
- "Right first time" badge: the server records wrong answers only for some mission settings.
- Random bonus points: would change the ranking between teams.
