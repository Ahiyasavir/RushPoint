# player-notifications-and-real-urgency

## Why
Ahiya, 15.12 (overnight UX): bring in time pressure and notifications outside the game.
Two guard rails, because many players are minors: every pressure message says something TRUE,
and every notification is one the player asked for.

## Part A: real time pressure (built overnight 15.12)
Pressure that comes from facts the server already holds:
- A mission's own countdown turns urgent in its last minute: red, a gentle pulse, one short
  vibration at ten seconds. Reduced motion: colour only.
- "קבוצת X רק N נקודות מאחוריכם" / "עוד N נקודות ואתם עוקפים את X": only from the published
  board, only when true (the rank toast, P10, already decides who passed whom).
- "נשארו 5 דקות למשחק" when the run itself has a real end time; no line when it does not.
Never: invented scarcity ("only 2 teams can still win"), a countdown that is not enforced, or a
loss framed as the player's fault.

## Part B: notifications outside the game (needs Ahiya's decision before building)
Web Push on the PWA (Android Chrome; iOS only for an installed home screen app, 16.4+).
Requires a VAPID key pair created by Ahiya and stored in functions/.env (Claude does not create or
move keys), a service worker push handler, a `pushSubscriptions` store keyed by team, and a
callable that sends. Opt in only, asked at a moment of value (after joining: "נעדכן אתכם כשהמשחק
מתחיל?"), never on first load.
Messages, each tied to a real event of THIS run:
1. The game starts in 15 minutes / the organizer pressed start.
2. Results are published (the organizer's reveal).
3. The team's photo album / recap is ready.
4. The organizer's announcement, if the creator marks it "also as a notification".
Not sent: reminders to come back after the run ended, nightly or streak messages, marketing.
Creators (adults) can get email reminders that already exist; push for creators is a later step.

## Open questions for Ahiya
- Approve Part B, and create the VAPID keys yourself (one command, I will give it to you).
- Which of the four messages to ship first.
