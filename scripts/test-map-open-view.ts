// Pure-logic tests — where the Builder's location map OPENS when the edited mission
// has no pin, and whether a click may drop a pin at the current zoom
// (change: overnight-ux-2026-12-15, creator editor item 7).
//
// The audit found the picker opening at zoom 8 over the whole country on satellite
// tiles, and ONE click there dropped a pin in the middle of the country: a mission
// that every team would be routed to, authored by accident. Two decisions fix it:
//
//   1. the opening view: the mission's own pin, else the game's pins, else the
//      creator's own position when the browser ALREADY granted it (we never prompt
//      for it here), else Jerusalem at CITY zoom, never the country;
//   2. the click verdict: below a street-level zoom a click does not place a pin, it
//      zooms toward the click and the map says "zoom in to choose a point".
//
//   node --import tsx scripts/test-map-open-view.ts
import {
  resolveInitialView,
  pinPlacementVerdict,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  CITY_ZOOM,
  HERE_ZOOM,
  MIN_PIN_ZOOM,
  SELF_ZOOM,
} from '../apps/creator-web/src/lib/mapAnchor';

let failures = 0;
function ok(label: string, cond: boolean): void {
  if (cond) { console.log(`  ✓ ${label}`); return; }
  failures++;
  console.error(`  ✗ ${label}`);
}
function eq(label: string, actual: unknown, expected: unknown): void {
  ok(`${label} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}

const HERE = { lat: 32.0853, lng: 34.7818 }; // Tel Aviv
const PIN = { lat: 31.7767, lng: 35.2345 };

console.log('\n── the default is a CITY, not the country ──');
{
  ok('the default zoom is at least city zoom (12)', DEFAULT_ZOOM >= 12);
  eq('the default zoom is CITY_ZOOM', DEFAULT_ZOOM, CITY_ZOOM);
  ok('the default centre is Jerusalem (lat 31.7 to 31.85)', DEFAULT_CENTER[1] > 31.7 && DEFAULT_CENTER[1] < 31.85);
  ok('the default centre is Jerusalem (lng 35.15 to 35.25)', DEFAULT_CENTER[0] > 35.15 && DEFAULT_CENTER[0] < 35.25);
  const v = resolveInitialView({ self: null, anchors: [], viewportPx: 300 });
  eq('nothing placed, no position: Jerusalem at city zoom', v, { kind: 'point', center: DEFAULT_CENTER, zoom: CITY_ZOOM });
}

console.log('\n── the creator\'s own position, only when already granted ──');
{
  const v = resolveInitialView({ self: null, anchors: [], here: HERE, viewportPx: 300 });
  eq('a granted position opens the map there', v, { kind: 'point', center: [HERE.lng, HERE.lat], zoom: HERE_ZOOM });
  ok('the position view is at least street level, so a click there may place a pin', HERE_ZOOM >= MIN_PIN_ZOOM);
  const anchored = resolveInitialView({ self: null, anchors: [PIN], here: HERE, viewportPx: 300 });
  eq('the game\'s pins win over the creator\'s position', anchored.kind, 'bounds');
  const own = resolveInitialView({ self: PIN, anchors: [], here: HERE, viewportPx: 300 });
  eq('the mission\'s own pin wins over everything', own, { kind: 'point', center: [PIN.lng, PIN.lat], zoom: SELF_ZOOM });
  for (const bad of [null, undefined, { lat: 0, lng: 0 }, { lat: NaN, lng: 3 }, { lat: 200, lng: 1 }, 'x']) {
    const w = resolveInitialView({ self: null, anchors: [], here: bad as never, viewportPx: 300 });
    eq(`a malformed position (${JSON.stringify(bad)}) falls back to the city`, w, { kind: 'point', center: DEFAULT_CENTER, zoom: CITY_ZOOM });
  }
}

console.log('\n── a click places a pin only at street level ──');
{
  eq('country zoom: no pin, zoom in toward the click', pinPlacementVerdict(8),
    { kind: 'zoomIn', zoom: MIN_PIN_ZOOM + 1 });
  eq('city zoom: no pin yet', pinPlacementVerdict(CITY_ZOOM).kind, 'zoomIn');
  eq('exactly the threshold: place', pinPlacementVerdict(MIN_PIN_ZOOM), { kind: 'place' });
  eq('closer than the threshold: place', pinPlacementVerdict(17.3), { kind: 'place' });
  ok('the threshold is street level (13.5 to 15)', MIN_PIN_ZOOM >= 13.5 && MIN_PIN_ZOOM <= 15);
  ok('the mission\'s own pin opens at a zoom that allows moving it', SELF_ZOOM >= MIN_PIN_ZOOM);
  // Total: an unreadable zoom never blocks a creator (fail open, the pin is draggable).
  for (const z of [NaN, undefined, null, Infinity, 'x']) {
    eq(`an unreadable zoom (${String(z)}) places`, pinPlacementVerdict(z as never), { kind: 'place' });
  }
  // Zooming in from a shallow zoom never zooms OUT, and never past the ceiling.
  const v = pinPlacementVerdict(13.9);
  ok('the zoom-in target is above the current zoom', v.kind === 'zoomIn' && v.zoom > 13.9);
}

console.log(failures === 0 ? '\n✅ map-open-view: all assertions passed\n'
  : `\n❌ map-open-view: ${failures} assertion(s) failed\n`);
process.exit(failures === 0 ? 0 : 1);
