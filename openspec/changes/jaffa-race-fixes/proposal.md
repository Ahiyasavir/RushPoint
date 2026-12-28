# jaffa-race-fixes

## Why
Field race in Jaffa, 24.12.2026 (about 8 teams on production, which still ran the 3.11 build).
Five small things cost teams minutes. The sixth (invite teammates first) is already on this
branch as `add-friends-first`, so nothing is built for it here.

1. The organizer skipped a mission the team was NOT on, and the mission it WAS on vanished.
   `skipTaskForTeam` wrote `activeTaskId: null` for every skip. The record stayed `assigned`, so
   `assignNextInActiveStage` answered "already in flight" and never put the id back.
2. The scanner read a QR that is not ours and said nothing, so it looked broken.
3. Messages from the organizers arrived in silence, in a pocket.
4. Photos arrived sideways, and the preview is cropped, so nobody saw it before sending.
5. Teams named "1" or "number one" were confused with each other on the radio.

## What changes
1. A skip keeps the mission the team is holding, unless that mission was skipped or retired.
2. A foreign code shows one line, with the way out (type the code). It is still never submitted.
3. A new announcement or HQ chat message plays the alert cue once. Never for the backlog, for the
   team's own messages, or while the chat is open. The existing mute switch rules it.
4. A rotate button under the preview, and the preview shows the whole photo.
5. Teams get a number when play starts, in the order they joined. Shown to the team and in the
   organizer and staff consoles. A late team that starts itself (`autoStartLateJoiners`, off by
   default) gets none: `joinRun` must not open a transaction, and a duplicate number is worse than none. A name that is only a number is refused on the join form with a reason.
6. Mission text keeps its paragraphs: saving stripped the line breaks, and the phone did not show them.

## Not in this change
The mission screen redesign and the rest of the debrief. No deploy.
