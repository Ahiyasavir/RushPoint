// Pure-logic tests for REAL urgency on a mission countdown (change:
// player-notifications-and-real-urgency, Part A; overnight UX 15.12).
//
// A countdown the server enforces turns urgent in its last minute (red, a gentle pulse), and the
// phone gives ONE short buzz at ten seconds, once per mission, silent when muted or under reduced
// motion. Never for an invented clock: the decision only ever reads a duration the server sent.
// Run by scripts/run-unit-tests.mjs via `npm test`.
import {
  URGENT_LAST_MS, BUZZ_AT_MS, URGENT_BUZZ, urgentCountdownPhase, urgentMilestone, tenSecondBuzz,
} from '../apps/play-web/src/lib/realUrgency';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

ok(URGENT_LAST_MS === 60_000, 'urgent means the last minute');
ok(BUZZ_AT_MS === 10_000, 'the buzz comes at ten seconds');
ok(Array.isArray(URGENT_BUZZ) && URGENT_BUZZ.length === 1 && URGENT_BUZZ[0] > 0 && URGENT_BUZZ[0] <= 120,
  'the buzz is ONE short pulse');

// ── The phase: red in the last minute ─────────────────────────────────────────────
// A mission window whose length the phone does not know (expiry): the ring used to take the
// first value it SAW as the whole, so a window first seen at 50 s drew green at 50 s.
ok(urgentCountdownPhase(50_000, 50_000, false) === 'critical', 'window first seen at 50 s: red, not green');
ok(urgentCountdownPhase(50_000, null, false) === 'critical', 'unknown length, 50 s left: red');
ok(urgentCountdownPhase(61_000, null, false) !== 'critical', 'unknown length, 61 s left: not red yet');
ok(urgentCountdownPhase(9_000, 50_000, false) === 'final', 'window, 9 s left: the final seconds');
ok(urgentCountdownPhase(0, null, false) === 'up', 'zero is time up');
// A time limit whose length IS known (limit): a long mission goes red at one minute.
ok(urgentCountdownPhase(59_000, 600_000) === 'critical', '10 min limit, 59 s left: red');
ok(urgentCountdownPhase(61_000, 600_000) === 'hurry', '10 min limit, 61 s left: still amber (past half time)');
ok(urgentCountdownPhase(400_000, 600_000) === 'calm', '10 min limit, 6:40 left: calm');
ok(urgentCountdownPhase(60_000, 120_000) === 'critical', '2 min limit: red from one minute (was 30 s)');
// A short sprint must not START red: the floor applies only from half of a known length.
ok(urgentCountdownPhase(55_000, 60_000) !== 'critical', '1 min sprint at 55 s: not red at the start');
ok(urgentCountdownPhase(30_000, 60_000) === 'critical', '1 min sprint at 30 s: red from half');
ok(urgentCountdownPhase(9_000, 60_000) === 'final', '1 min sprint at 9 s: final');
// Never LESS urgent than the fuse's own phase.
ok(urgentCountdownPhase(14_000, 60_000) === 'critical', 'the fuse already says critical: kept');
// Total.
for (const bad of [NaN, Infinity, undefined, null, '5' as unknown]) {
  const r = total(() => urgentCountdownPhase(bad as number, 60_000), `phase(${String(bad)})`);
  ok(r === 'calm', `junk left (${String(bad)}) is calm, never urgent`);
}
ok(total(() => urgentCountdownPhase(30_000, NaN), 'junk total') === 'critical', 'junk total: the plain one-minute rule');

// ── The moments follow the same phase ────────────────────────────────────────────
ok(urgentMilestone(61_000, 59_000, 600_000) === 'critical', 'crossing one minute is the critical moment');
ok(urgentMilestone(null, 59_000, 600_000) === null, 'first paint marks nothing');
ok(urgentMilestone(59_000, 61_000, 600_000) === null, 'time added back marks nothing');
ok(urgentMilestone(30_000, 29_000, 600_000) === null, 'inside one phase, nothing');
ok(urgentMilestone(11_000, 9_000, 600_000) === 'final', 'crossing ten seconds is the final moment');
ok(urgentMilestone(61_000, 9_000, null, false) === 'final', 'a jump across two lines reports the deeper');

// ── The ten second buzz: once, real, quiet when asked ──────────────────────────────
const env = { alreadyBuzzed: false, soundOn: true, reducedMotion: false, supported: true };
const buzz = tenSecondBuzz(11_000, 10_000, env);
ok(Array.isArray(buzz) && buzz.length === 1, 'crossing ten seconds buzzes once, one pulse');
ok(tenSecondBuzz(10_400, 9_400, env) !== null, 'any tick that crosses the line counts');
ok(tenSecondBuzz(9_000, 8_000, env) === null, 'already under ten seconds: no buzz (no buzz on every tick)');
ok(tenSecondBuzz(null, 9_000, env) === null, 'opened with 9 s left (first paint): no buzz');
ok(tenSecondBuzz(12_000, 11_000, env) === null, 'above ten seconds: no buzz');
ok(tenSecondBuzz(11_000, 0, env) === null, 'time up is not the ten second buzz');
ok(tenSecondBuzz(9_000, 11_000, env) === null, 'time added back: no buzz');
ok(tenSecondBuzz(11_000, 9_000, { ...env, alreadyBuzzed: true }) === null, 'once per mission');
ok(tenSecondBuzz(11_000, 9_000, { ...env, soundOn: false }) === null, 'muted: silent');
ok(tenSecondBuzz(11_000, 9_000, { ...env, reducedMotion: true }) === null, 'reduced motion: silent');
ok(tenSecondBuzz(11_000, 9_000, { ...env, supported: false }) === null, 'no vibration API: nothing');
ok(total(() => tenSecondBuzz(NaN, NaN, env), 'junk') === null, 'junk input: nothing');
ok(total(() => tenSecondBuzz(11_000, 9_000, undefined as never), 'no env') === null, 'no env: nothing');

console.log(`real-urgency: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
