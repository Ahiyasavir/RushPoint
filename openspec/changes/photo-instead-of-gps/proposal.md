# photo-instead-of-gps (race 10.12 debrief #8)

## Why
GPS fails indoors and between tall buildings. On 10.12 teams stood at the right door and could not open the mission; the organizer could let them in but did not know who was there.

## What
- On a sealed (arrival gated) mission the card offers "photograph the spot and send" after a minute, or at once when this phone's GPS failed or was too coarse (`photoArrivalOffer`).
- Any phone of the team uploads the photo to its own folder and calls the new callable `requestArrivalByPhoto`. The server checks the photo is the caller's own upload for this run (the `requireStorageUrl` IDOR guard), that the team holds the mission, stores `arrivalPhoto {url, at, by}` on the mission record and logs `arrival.photo`. It opens nothing by itself, and is a no-op once the team is in. Rate limited (6 a minute).
- The run console lists the requests above the signals strip, oldest first, with the photo and a "let them in" button (the existing `markTeamArrived`).
- The phone keeps "the organizers have your photo" for the rest of the session.

## Research
Actionbound's forum on indoor play: GPS check-ins fail indoors, offer a fallback that does not need GPS.
