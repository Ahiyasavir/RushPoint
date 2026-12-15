// Overnight UX 15.12: the Preview tab drew a big satellite map for a game with no located
// mission. The stop list the map draws is now a pure helper so the tab can skip the map.
import { describe, it, expect } from 'vitest';
import { routeStops } from '../routeStops';

describe('routeStops', () => {
  it('returns located tasks in stage order, skipping locationless and unplaced ones', () => {
    const stops = routeStops([
      { order: 2, tasks: [{ title: 'c', coordinates: { lat: 31.7, lng: 35.2 } }] },
      { order: 1, tasks: [
        { title: 'a', coordinates: { lat: 31.1, lng: 35.1 } },
        { title: 'x', locationless: true, coordinates: { lat: 31.1, lng: 35.1 } },
        { title: 'y' },
        { title: 'z', coordinates: { lat: 0, lng: 0 } },
        { title: 'bad', coordinates: { lat: 999, lng: 35 } },
      ] },
    ], 'untitled');
    expect(stops.map((s) => s.title)).toEqual(['a', 'c']);
  });
  it('a game with no located mission has no stops', () => {
    expect(routeStops([{ order: 1, tasks: [{ title: 'q', locationless: true }] }], 'u')).toEqual([]);
  });
  it('names an untitled stop with the fallback', () => {
    expect(routeStops([{ order: 1, tasks: [{ coordinates: { lat: 31, lng: 35 } }] }], 'ללא שם')[0].title).toBe('ללא שם');
  });
});
