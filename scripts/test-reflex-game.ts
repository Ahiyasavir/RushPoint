// player-ux-night-1227: something to do in the waiting lobby. A reflex game on one phone, passed
// around the team: tap when it turns green. Nothing is stored or sent, no streaks, no pressure.
import { reflexTap, reflexGo, REFLEX_IDLE, reflexDelayMs } from '../apps/play-web/src/lib/reflexGame';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};

const waiting = reflexTap(REFLEX_IDLE, 0);
eq('first tap starts waiting', waiting, { phase: 'waiting', best: null });
eq('tapping while waiting is too early', reflexTap(waiting, 100), { phase: 'early', best: null });
const go = reflexGo(waiting, 1000);
eq('green', go, { phase: 'go', best: null, goAt: 1000 });
const result = reflexTap(go, 1320);
eq('tap on green gives the time', result, { phase: 'result', best: 320, ms: 320 });
const again = reflexGo(reflexTap(result, 2000), 3000);
eq('a slower round keeps the best', reflexTap(again, 3500), { phase: 'result', best: 320, ms: 500 });
eq('a faster round replaces it', reflexTap(again, 3200), { phase: 'result', best: 200, ms: 200 });
eq('green is ignored unless waiting', reflexGo(result, 5000), result);
eq('after too early, a tap waits again', reflexTap(reflexTap(waiting, 1), 2), { phase: 'waiting', best: null });
eq('a clock that went backwards reads zero', reflexTap(go, 900).ms, 0);
eq('delay stays between 1.2 and 3.5 seconds', [reflexDelayMs(0), reflexDelayMs(0.999999)].map((n) => n >= 1200 && n <= 3500), [true, true]);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL REFLEX GAME TESTS PASSED');
