// The finish screen's score count-up (player-interface-alive).
//
// The number climbs from 0 to the team's score over ~1.2 s. The one thing it
// must never do is SETTLE on a wrong number, so the value function is pure and
// pinned here: exact target at and after the end, exact target under reduced
// motion, never past the target, monotone, total on garbage.
import { countUpValue, easeOutCubic, staggerDelayMs, COUNT_UP_MS } from '../apps/play-web/src/lib/countUp';

let failures = 0;
function ok(cond: boolean, label: string, detail = '') {
  if (cond) { console.log(`  ok ${label}`); return; }
  failures += 1;
  console.error(`  FAIL ${label}${detail ? ` :: ${detail}` : ''}`);
}

ok(COUNT_UP_MS >= 1000 && COUNT_UP_MS <= 1500, 'duration is about 1.2 s');
ok(easeOutCubic(0) === 0 && easeOutCubic(1) === 1, 'ease endpoints');
ok(easeOutCubic(0.5) > 0.5, 'ease OUT: past halfway at half time');
ok(easeOutCubic(-1) === 0 && easeOutCubic(2) === 1, 'ease clamps');

ok(countUpValue(0, 0, 1200) === 0, 'starts at 0');
ok(countUpValue(347, 1200, 1200) === 347, 'exact at the end');
ok(countUpValue(347, 99999, 1200) === 347, 'exact long after the end');
ok(countUpValue(347, 0, 1200, true) === 347, 'reduced motion shows the final value at once');
ok(countUpValue(347, 600, 0) === 347, 'zero duration shows the final value');

for (const target of [1, 7, 99, 347, 1000, 12345]) {
  let prev = -Infinity, monotone = true, inRange = true;
  for (let t = 0; t <= 1300; t += 16) {
    const v = countUpValue(target, t, 1200);
    if (v < prev) monotone = false;
    if (v < 0 || v > target || !Number.isInteger(v)) inRange = false;
    prev = v;
  }
  ok(monotone && inRange && prev === target, `target ${target}: monotone integers that land exactly`);
}
// Negative scores (penalties) count DOWN to the exact value.
ok(countUpValue(-40, 1200, 1200) === -40, 'negative target lands exactly');
ok(countUpValue(-40, 300, 1200) <= 0 && countUpValue(-40, 300, 1200) >= -40, 'negative target stays in range');

let threw = false;
try {
  ok(countUpValue(Number.NaN, 500, 1200) === 0, 'NaN target is 0');
  ok(countUpValue(100, Number.NaN, 1200) === 100, 'NaN elapsed shows the final value');
  ok(countUpValue(100, -50, 1200) === 0, 'negative elapsed is the start');
  ok(countUpValue(12.6, 1200, 1200) === 13, 'a fractional target lands on its rounding');
} catch (err) { threw = true; console.error(err); }
ok(!threw, 'never throws');

ok(staggerDelayMs(0) === 0 && staggerDelayMs(3) === 240, 'stagger steps 80 ms');
ok(staggerDelayMs(-1) === 0 && staggerDelayMs(Number.NaN) === 0, 'stagger is total');

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\ncount up: all assertions passed');
