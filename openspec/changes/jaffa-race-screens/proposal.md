# jaffa-race-screens

## Why
Jaffa race debrief, 24.12.2026: the "take a photo" button sat below the fold, long mission text was
skimmed, photos were sent without a look, and teams did not notice that a mission ended or was closed.
Ahiya approved the phone sketches on 25.12.2026.

## What changes
1. Mission: numbered lines in the description become numbered steps, and the rest folds under "the full
   story". Text without numbered steps stays fully visible: hiding an instruction is worse than scrolling.
   The main button (photo, arrival, check in) stays at the bottom of the screen. The paid hint is on the
   card with its price, and asks before it charges.
2. Before sending a NEW photo: a full screen with the whole photo, rotate, retake and send.
3. After a mission: a full screen that waits for a tap, with the points and the next mission. Never in a
   sealed test, before a mission with a running countdown, or after a plain question with no place.
4. A mission the organizer closed or skipped: a full screen, once, with what comes next.
   `skipTaskForTeam` now stamps `closedTaskNotice` when the team was holding the mission.
5. Messages: one screen with announcements and HQ chat, newest first, with the reply box at the bottom.
6. Scanner: a full screen with the typed code under the camera.
7. Join: tighter form, join button always visible.
8. Waiting: a sound check, a practice photo that is never sent, and "we are ready" (`setTeamReady`,
   `RunTeam.readyAt`), shown to the organizer and staff. It informs only; nothing waits for it.

## Not in this change
A phone field for every game: the creator can already add one per game. No deploy.
