// player-ux-night-1227: "picking your next mission" sat for 5 seconds and more, because routing asked
// the GPS for a fresh fix before even sending the request. Routing needs no precise fix (the server
// routes without one), so it takes the watcher's recent fix, or waits briefly and goes without.
import { readFileSync } from 'node:fs';
import { rememberFix, recentFix, routingFix, ROUTING_FIX_MAX_AGE_MS } from '../apps/play-web/src/lib/routingFix';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(detail ?? '')); }
};

async function main() {
  check('nothing remembered yet', recentFix(1_000) === null);
  rememberFix(32.1, 34.8, 1_000);
  check('a fresh fix is handed out', recentFix(2_000)?.lat === 32.1);
  check('an old fix is not', recentFix(1_000 + ROUTING_FIX_MAX_AGE_MS + 1) === null);
  rememberFix(Number.NaN, 34.8, 5_000);
  check('junk does not replace a good fix', recentFix(5_000)?.lat === 32.1);

  let asked = 0;
  const hang = () => { asked++; };
  const fromWatcher = await routingFix(hang, { now: () => 2_000, waitMs: 20 });
  check('a recent watcher fix skips the GPS request', fromWatcher?.lng === 34.8 && asked === 0, { fromWatcher, asked });

  const late = () => new Promise<void>(() => undefined);
  const t0 = Date.now();
  const none = await routingFix(() => { void late(); }, { now: () => 10_000_000, waitMs: 30 });
  check('a hanging GPS does not hold routing', none === null && Date.now() - t0 < 1_000, none);

  const quick = await routingFix((cb) => cb(31.7, 35.2), { now: () => 10_000_000, waitMs: 30 });
  check('a quick answer is used', quick?.lat === 31.7 && quick?.lng === 35.2, quick);
  const denied = await routingFix((_cb, onDenied) => onDenied(), { now: () => 10_000_000, waitMs: 30 });
  check('a denial routes without a fix', denied === null);

  // The root cause, pinned: the routing effect must not wait on withLocation itself (5 s timeout)
  // before sending, and the play screen's watcher must feed the shortcut.
  const src = (p: string) => readFileSync(new URL(`../apps/play-web/src/${p}`, import.meta.url), 'utf8');
  const runner = src('components/TaskRunner.tsx');
  check('the routing effect asks through routingFix', runner.includes('void routingFix(withLocation).then((fix) => requestRouting(fix ?? undefined));'));
  check('no direct GPS wait before routing', !/withLocation\(\s*\(lat, lng\) => \{ void requestRouting/.test(runner));
  check('the play screen watcher remembers its fix', src('screens/PlayScreen.tsx').includes('rememberFix(lat, lng);'));

  if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
  console.log('\nALL ROUTING FIX TESTS PASSED');
  process.exit(0);
}
void main();
