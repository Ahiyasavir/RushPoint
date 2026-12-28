// photo-instead-of-gps (race 10.12 debrief #8). GPS fails indoors and between tall buildings
// (Actionbound says the same of its own check-ins), and on 10.12 teams stood at the right door
// unable to open the mission. After a minute at a sealed mission, or at once when the phone's GPS
// failed, the card offers "send a photo from the spot": the organizer sees it and lets them in.
// Pure and total: scripts/test-photo-arrival.ts.

export const PHOTO_ARRIVAL_AFTER_MS = 60_000;

export function photoArrivalOffer(s: { sealedForMs: number; gpsFailed: boolean } | null | undefined): boolean {
  if (!s || typeof s !== 'object') return false;
  if (s.gpsFailed === true) return true;
  return typeof s.sealedForMs === 'number' && Number.isFinite(s.sealedForMs) && s.sealedForMs >= PHOTO_ARRIVAL_AFTER_MS;
}
