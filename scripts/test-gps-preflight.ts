// gps-preflight (race 10.12 debrief #7): teams found out their phone had no location only at the
// first located mission. A check on the waiting screen, only for games that use location, with
// steps for the phone in hand. Pure parts: packages/shared/src/locationUse.ts and
// apps/play-web/src/lib/gpsPreflight.ts.
import { gameUsesLocation } from '../packages/shared/src/locationUse';
import { gpsPreflightVerdict, gpsHelpPlatform, GOOD_ACCURACY_M, reaskNext, recheckOnReturn, SILENT_REFUSAL_MS } from '../apps/play-web/src/lib/gpsPreflight';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) console.log(`  ok  ${name}`); else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}
const g = (tasks: unknown[]) => ({ stages: [{ id: 's', tasks }] }) as never;

// 1. gameUsesLocation
check('a pinned mission uses location', gameUsesLocation(g([{ id: 'a', coordinates: { lat: 31.7, lng: 35.2 } }])) === true);
check('a hidden pinned mission uses location', gameUsesLocation(g([{ id: 'a', locationHidden: true, coordinates: { lat: 31.7, lng: 35.2 } }])) === true);
check('a station pin counts', gameUsesLocation(g([{ id: 'a', smart: { stationCoords: { lat: 31.7, lng: 35.2 } } }])) === true);
check('locationless only: no', gameUsesLocation(g([{ id: 'a', locationless: true, coordinates: { lat: 31.7, lng: 35.2 } }])) === false);
check('the 0,0 sentinel is not a place', gameUsesLocation(g([{ id: 'a', coordinates: { lat: 0, lng: 0 } }])) === false);
check('a benched (hidden) mission does not count', gameUsesLocation(g([{ id: 'a', hidden: true, coordinates: { lat: 31.7, lng: 35.2 } }])) === false);
check('a game safe zone counts', gameUsesLocation({ stages: [], safeZone: { center: { lat: 1, lng: 1 }, radiusMeters: 100 } } as never) === true);
check('junk never throws', gameUsesLocation(null as never) === false && gameUsesLocation({ stages: [null] } as never) === false);

// 2. verdict
check('a precise fix is good', gpsPreflightVerdict({ ok: true, accuracyM: 12 }) === 'good');
check('the edge counts as good', gpsPreflightVerdict({ ok: true, accuracyM: GOOD_ACCURACY_M }) === 'good');
check('a coarse fix is weak', gpsPreflightVerdict({ ok: true, accuracyM: 900 }) === 'weak');
check('a fix with no accuracy is weak, not good', gpsPreflightVerdict({ ok: true }) === 'weak');
check('code 1 is denied', gpsPreflightVerdict({ ok: false, code: 1 }) === 'denied');
check('code 2 is off', gpsPreflightVerdict({ ok: false, code: 2 }) === 'off');
check('code 3 is timeout', gpsPreflightVerdict({ ok: false, code: 3 }) === 'timeout');
check('no geolocation at all', gpsPreflightVerdict({ ok: false, code: 'unsupported' }) === 'unsupported');
check('junk is timeout (try again), never good', gpsPreflightVerdict(null as never) === 'timeout');

// 3. platform for the help steps
check('iPhone', gpsHelpPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari') === 'ios');
check('iPad as Mac with touch', gpsHelpPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari', 5) === 'ios');
check('a Mac without touch is other', gpsHelpPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari', 0) === 'other');
check('Android', gpsHelpPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome') === 'android');
check('junk is other', gpsHelpPlatform(undefined as never) === 'other');

// 4. asking again (Ahiya, 14.12: "show them the request again when they want to approve").
// A browser that refused SILENTLY (no prompt shown, the answer came at once) gets one reload,
// which makes Safari on iPhone ask again; a refusal the person actually made, or a second silent
// one after the reload, gets the settings steps.
check('a good answer ends the asking', reaskNext({ verdict: 'good', elapsedMs: 50, reloadedAlready: false }) === 'done');
check('a fast refusal reloads to ask again', reaskNext({ verdict: 'denied', elapsedMs: 40, reloadedAlready: false }) === 'reload');
check('a fast refusal after the reload goes to settings', reaskNext({ verdict: 'denied', elapsedMs: 40, reloadedAlready: true }) === 'settings');
check('a refusal the person chose goes to settings, no reload loop', reaskNext({ verdict: 'denied', elapsedMs: SILENT_REFUSAL_MS + 2000, reloadedAlready: false }) === 'settings');
check('location off goes to settings', reaskNext({ verdict: 'off', elapsedMs: 40, reloadedAlready: false }) === 'settings');
check('a timeout is not a refusal', reaskNext({ verdict: 'timeout', elapsedMs: 12000, reloadedAlready: false }) === 'done');
check('junk never reloads', reaskNext(null as never) === 'settings' && reaskNext({ verdict: 'denied', elapsedMs: NaN, reloadedAlready: false }) === 'settings');
check('coming back from settings rechecks a refusal', recheckOnReturn('denied') && recheckOnReturn('off'));
check('coming back does not recheck a good or unasked state', !recheckOnReturn('good') && !recheckOnReturn(null) && !recheckOnReturn('unsupported'));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\ngps-preflight: all passed');
