// The stops a route map draws: every located mission in play order (stage order,
// then task order). Shared by RoutePreviewMap and the Builder's Preview tab, which
// skips the map altogether when there is none (overnight UX 15.12: a big satellite
// map of the whole country was the Preview of a game played from home).
import { isValidCoord } from '@rushpoint/shared';

export interface RouteStopSource {
  order: number;
  tasks: {
    title?: string;
    locationless?: boolean;
    coordinates?: { lat: number; lng: number };
  }[];
}

export interface RouteStop { title: string; lat: number; lng: number }

export function routeStops(stages: readonly RouteStopSource[], untitled: string): RouteStop[] {
  return stages
    .slice().sort((a, b) => a.order - b.order)
    .flatMap((s) => s.tasks)
    .filter((t): t is RouteStopSource['tasks'][number] & { coordinates: { lat: number; lng: number } } =>
      !t.locationless && !!t.coordinates && isValidCoord(t.coordinates.lat, t.coordinates.lng)
      && (t.coordinates.lat !== 0 || t.coordinates.lng !== 0))
    .map((t) => ({ title: t.title || untitled, lat: t.coordinates.lat, lng: t.coordinates.lng }));
}
