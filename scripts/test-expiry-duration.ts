// change: expiry-countdown-from-server (race 10.12 debrief מ2.2, #2).
// The mission-window badge on the phone computed `closesAt - Date.now()` with the PHONE's clock,
// so phones with a drifted clock showed different times ("בכל טלפון הזמן קפץ"). The server now ships
// the time left as a DURATION, like the per-team countdown. Pure; run by run-unit-tests.mjs.
import { expiresInMs } from '@rushpoint/shared';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}
const LAUNCH = '2026-12-10T17:00:00.000Z';
const L = Date.parse(LAUNCH);
const MIN = 60_000;

check('relative window: 30 min after launch, 10 min in → 20 min left',
  expiresInMs({ expiresAfterMinutes: 30 }, LAUNCH, L + 10 * MIN) === 20 * MIN);
check('absolute window', expiresInMs({ expiresAt: '2026-12-10T17:45:00.000Z' }, LAUNCH, L + 15 * MIN) === 30 * MIN);
check('both: the earlier one wins',
  expiresInMs({ expiresAfterMinutes: 60, expiresAt: '2026-12-10T17:20:00.000Z' }, LAUNCH, L) === 20 * MIN);
check('past the window: 0, never negative', expiresInMs({ expiresAfterMinutes: 5 }, LAUNCH, L + 9 * MIN) === 0);
check('no window: null', expiresInMs({}, LAUNCH, L) === null && expiresInMs(null, LAUNCH, L) === null);
check('relative window before launch: null', expiresInMs({ expiresAfterMinutes: 5 }, null, L) === null);
check('garbage now: null, not NaN', expiresInMs({ expiresAfterMinutes: 5 }, LAUNCH, NaN) === null);

if (failures > 0) { console.error(`\n${failures} FAILED`); process.exit(1); }
console.log('\nall passed');
