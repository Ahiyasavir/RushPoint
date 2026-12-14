# Proposal: add-friends-first

## Why
Race 10.12 debrief #6: teams played on one phone. "Add a phone" lived in a panel the team had to
open, and the second phone then had to type codes. Ahiya (14.12): make adding phones to a team as
accessible, clear and simple as possible.

Research: Spotify Jam leads with one Invite screen, QR first, a share link second, nothing to type.
Kahoot keeps the QR big in the lobby while people join. Goosechase asks for game code + team name +
team passcode: the friction to avoid.

## What changes
- `apps/play-web/src/lib/addFriends.ts` (pure, total): `addFriendsView` (show until the team is
  complete or dismissed; phones in, team size, still missing), `whatsappShareUrl`, `newcomerNames`,
  `phoneTone` (static colour classes), `addFriendsDismissKey`.
- `components/AddFriendsCard.tsx`: first thing on the waiting screen of a team game. A 220px QR of
  the existing one-scan device link, a big green "שליחה בוואטסאפ" button (wa.me with the link),
  "שיתוף בדרך אחרת", the phones already in as coloured initials plus dashed empty circles for who is
  missing, a live cheer when a phone arrives, the typed code as a no-camera fallback, and
  "כולם כבר בפנים" to dismiss (per run and team, localStorage).
- The device-controls panel below starts folded in a team game, so the QR is not shown twice.

## Non-goals
No server change: the link, the device code and `joinTeamAsDevice` already exist.
