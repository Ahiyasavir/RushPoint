// photo-instead-of-gps (race 10.12 debrief #8): a team at the right door with no usable GPS sends
// a photo of the spot; the organizer sees it and lets them in (markTeamArrived, which already
// exists). Pure parts: apps/play-web/src/lib/photoArrival.ts (when the phone offers it) and
// apps/creator-web/src/lib/arrivalPhotoRequests.ts (what the console lists).
import { photoArrivalOffer, PHOTO_ARRIVAL_AFTER_MS } from '../apps/play-web/src/lib/photoArrival';
import { pendingArrivalPhotos } from '../apps/creator-web/src/lib/arrivalPhotoRequests';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) console.log(`  ok  ${name}`); else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}

// 1. When the phone offers the photo
check('not right away when GPS works', photoArrivalOffer({ sealedForMs: 5_000, gpsFailed: false }) === false);
check('after a minute at a sealed mission', photoArrivalOffer({ sealedForMs: PHOTO_ARRIVAL_AFTER_MS, gpsFailed: false }) === true);
check('immediately when GPS failed', photoArrivalOffer({ sealedForMs: 0, gpsFailed: true }) === true);
check('unknown time, no failure: no', photoArrivalOffer({ sealedForMs: NaN, gpsFailed: false }) === false);
check('junk: no', photoArrivalOffer(null as never) === false);

// 2. What the console lists
const stages = (tasks: unknown[]) => [{ id: 's', status: 'active', tasks }];
const teams = new Map<string, unknown>([
  ['t1', stages([{ taskId: 'a', status: 'assigned', arrivalPhoto: { url: 'https://x/1.jpg', at: '2026-12-14T10:02:00Z', by: 'u1' } }])],
  ['t2', stages([{ taskId: 'b', status: 'assigned', arrivedAt: '2026-12-14T10:03:00Z', arrivalPhoto: { url: 'https://x/2.jpg', at: '2026-12-14T10:01:00Z', by: 'u2' } }])],
  ['t3', stages([{ taskId: 'c', status: 'assigned', arrivalPhoto: { url: 'https://x/3.jpg', at: '2026-12-14T10:00:00Z', by: 'u3' } }])],
  ['t4', stages([{ taskId: 'd', status: 'completed', arrivalPhoto: { url: 'https://x/4.jpg', at: '2026-12-14T09:00:00Z', by: 'u4' } }])],
  ['t5', stages([{ taskId: 'e', status: 'assigned', arrivalPhoto: { url: 42 } }])],
  ['t6', 'garbage'],
]);
const names = new Map([['t1', 'Lions'], ['t3', 'Owls']]);
const list = pendingArrivalPhotos(teams, names);
check('lists only teams still waiting at the door', list.length === 2, JSON.stringify(list));
check('oldest request first', list[0]?.teamId === 't3' && list[1]?.teamId === 't1');
check('carries name, mission and photo', list[1]?.teamName === 'Lions' && list[1]?.taskId === 'a' && list[1]?.url === 'https://x/1.jpg');
check('junk never throws', pendingArrivalPhotos(null as never, null as never).length === 0);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nphoto-arrival: all passed');
