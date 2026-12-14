// gps-preflight (race 10.12 debrief #7): does this game ever need the phone's location?
// Read by getMyTeamState so the waiting screen can offer a GPS check before the start, when no
// mission has been handed out yet and the phone cannot tell on its own. Pure and total.
import { playableTasks } from './hiddenTask';

interface Pt { lat?: unknown; lng?: unknown }
const isPlace = (c: Pt | null | undefined): boolean =>
  !!c && typeof c.lat === 'number' && typeof c.lng === 'number'
  && Number.isFinite(c.lat) && Number.isFinite(c.lng) && !(c.lat === 0 && c.lng === 0);

export function gameUsesLocation(game: { stages?: unknown; safeZone?: unknown } | null | undefined): boolean {
  try {
    if (!game || typeof game !== 'object') return false;
    if (game.safeZone && typeof game.safeZone === 'object') return true;
    const stages = Array.isArray(game.stages) ? game.stages : [];
    for (const s of stages) {
      if (!s || typeof s !== 'object') continue;
      for (const t of playableTasks(s as never) as Array<Record<string, unknown>>) {
        if (!t || typeof t !== 'object' || t.locationless === true) continue;
        const smart = (t.smart && typeof t.smart === 'object') ? t.smart as { stationCoords?: Pt } : {};
        if (isPlace(smart.stationCoords) || isPlace(t.coordinates as Pt)) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
