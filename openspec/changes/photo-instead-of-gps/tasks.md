# Tasks: photo-instead-of-gps
- [x] RED: `scripts/test-photo-arrival.ts` (offer timing; console list: waiting only, oldest first, junk)
- [x] GREEN: `apps/play-web/src/lib/photoArrival.ts`, `apps/creator-web/src/lib/arrivalPhotoRequests.ts`
- [x] RED e2e scenario "photo arrival": refused before the mission is held, foreign photo refused, recorded, opens nothing, let in, no-op after, event logged
- [x] GREEN: `requestArrivalByPhoto` callable, `RunTaskRecord.arrivalPhoto`, `arrival.photo` event, rate limit, export
- [x] Phone `ArrivalPhotoOffer` in the sealed card; console list with "let them in"; i18n HE/EN
- [x] Gates and screenshots
