# Proposal: player-ui-colour

## Why
Ahiya, 14.12: "simplify the player interface as much as possible, and make it a bit more colourful".
Research before design (Duolingo design guidance; Goosechase; timer UX): playful apps paint content
in a bright, wide palette on white and avoid grey; buttons read as physical with a solid darker edge
and a real press; hunt apps lead each mission with what kind of mission it is; a timer must be
readable without scrolling, must not cover the main action, and must not rely on colour alone.

## What changes
- `lib/missionKind.ts`: every mission type has a colour, icon and word (question purple, photo pink,
  code teal, arrive orange, do it green, number blue, steps indigo, survey sky). The chip replaces
  the "המשימה שלכם" eyebrow, which said nothing the card does not say (simpler).
- Quiz choices: each answer its own numbered colour badge with a coloured edge.
- Buttons: solid darker edge under the primary and ghost buttons, press moves the button down.
- Progress: thicker; done = green, current = brand orange, ahead = soft track.
- Score: a gold pill with a star.
- Mission window timer: a ring that drains, big digits and a word, green → amber → red on the same
  thresholds as the time-limit fuse.
All colours ≥ 4.5:1 against white for their text (pinned by `scripts/test-mission-kind.ts`).
