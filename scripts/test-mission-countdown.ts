// Pure-logic tests for the mission card's countdown choice and its hint slot
// (apps/play-web/src/lib/missionCountdown.ts, apps/play-web/src/lib/hintSlot.ts).
//
// player-simplify C: a mission can carry two clocks, the window it is open in
// (`activeTaskExpiresInMs`) and the team's own time limit (`activeTaskTimeLeftMs`). The server
// enforces both; the card shows ONE, the one that ends sooner. And a hint the team bought must be
// visible the moment it is bought: while the request runs the slot says so, and a hint the server
// already recorded as used is never offered for a price again.
// Run by scripts/run-unit-tests.mjs via `npm test`.
import { pickMissionCountdown } from '../apps/play-web/src/lib/missionCountdown';
import { hintSlot } from '../apps/play-web/src/lib/hintSlot';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

// ── One countdown per mission ────────────────────────────────────────────────────
ok(pickMissionCountdown(undefined, undefined) === null, 'no clocks: nothing');
ok(pickMissionCountdown(null, null) === null, 'null clocks: nothing');
ok(pickMissionCountdown(60_000, undefined) === 'expiry', 'only a window: the window');
ok(pickMissionCountdown(undefined, 60_000) === 'limit', 'only a limit: the limit');
ok(pickMissionCountdown(120_000, 60_000) === 'limit', 'the limit ends sooner: the limit');
ok(pickMissionCountdown(60_000, 120_000) === 'expiry', 'the window ends sooner: the window');
ok(pickMissionCountdown(60_000, 60_000) === 'limit', 'a tie: the limit (it carries the fuse moments)');
// A clock already at zero is the sooner one: its "time is up" line is what matters now.
ok(pickMissionCountdown(0, 300_000) === 'expiry', 'window closed: the window says so');
ok(pickMissionCountdown(300_000, 0) === 'limit', 'time up: the limit says so');
// Garbage is absence, never a crash and never a winner.
for (const bad of [NaN, Infinity, -Infinity, '5' as unknown as number, {} as unknown as number]) {
  ok(total(() => pickMissionCountdown(bad, 60_000), 'bad window') === 'limit', `window ${String(bad)} is ignored`);
  ok(total(() => pickMissionCountdown(60_000, bad), 'bad limit') === 'expiry', `limit ${String(bad)} is ignored`);
}
ok(pickMissionCountdown(-5, 60_000) === 'expiry', 'a negative window reads as closed, the sooner one');

// ── The hint slot ────────────────────────────────────────────────────────────────
ok(hintSlot({ hasHint: false }) === 'none', 'no hint authored: nothing');
ok(hintSlot({ hasHint: true }) === 'offer', 'a hint not bought: the offer');
ok(hintSlot({ hasHint: true, free: true }) === 'offerFree', 'a free hint: the free offer');
ok(hintSlot({ hasHint: true, pending: true }) === 'pending', 'bought, on its way: pending, never the offer again');
ok(hintSlot({ hasHint: true, pending: true, text: 'x' }) === 'shown', 'the text wins over pending');
ok(hintSlot({ hasHint: true, text: 'look under the bench' }) === 'shown', 'bought: shown');
ok(hintSlot({ hasHint: true, text: '   ' }) === 'offer', 'a blank text is not a hint');
// The server recorded it (taskHintsUsed) but this phone lost the text (reload, another phone):
// fetch it again without a price, never ask them to pay twice.
ok(hintSlot({ hasHint: true, used: true }) === 'refetch', 'already used, text lost: show again for free');
ok(hintSlot({ hasHint: true, used: true, pending: true }) === 'pending', 'already used, refetching: pending');
ok(hintSlot({ hasHint: true, used: true, text: 'x' }) === 'shown', 'already used with text: shown');
ok(total(() => hintSlot(undefined as never), 'undefined input') === 'none', 'no input: nothing');

console.log(`\ntest-mission-countdown: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
