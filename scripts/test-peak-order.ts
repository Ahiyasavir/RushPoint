// Pure-logic tests for the ORDER of the peak moments (overnight UX 15.12, item 4).
//
// A right answer that completes a stage used to open the "stage cleared" overlay over the green
// answer banner at once, hiding the peak. The overlay now waits until the banner's hold and the
// card's exit are over, so the two moments come one after another. It never waits on an answer
// that is lost (bounded), never under reduced motion, and a stage completed with no answer on this
// phone (a staff approval) opens at once. Run by scripts/run-unit-tests.mjs.
import {
  PEAK_SEQUENCE_MS, PEAK_RECHECK_MS, stageClearedDelayMs,
  noteAnswerSent, notePeakStarted, noteAnswerSettled, peakMarks,
} from '../apps/play-web/src/lib/peakOrder';
import { VERDICT_HOLD_MS, HELD_CARD_MAX_MS } from '../apps/play-web/src/lib/answerFeedback';
import { CARD_EXIT_MS } from '../apps/play-web/src/lib/cardExit';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

ok(PEAK_SEQUENCE_MS === VERDICT_HOLD_MS + CARD_EXIT_MS, 'the wait is exactly the banner hold plus the card exit');
ok(PEAK_RECHECK_MS > 0 && PEAK_RECHECK_MS <= 200, 'an answer in flight is rechecked soon');

const T = 1_000_000;
// No answer on this phone: at once.
ok(stageClearedDelayMs({ sentAt: null, peakAt: null }, T, false) === 0, 'no answer here: the overlay opens at once');
// The peak just started: wait for the rest of it.
ok(stageClearedDelayMs({ sentAt: T - 300, peakAt: T }, T, false) === PEAK_SEQUENCE_MS, 'peak just started: wait it out');
ok(stageClearedDelayMs({ sentAt: T - 900, peakAt: T - 400 }, T, false) === PEAK_SEQUENCE_MS - 400, 'part way: the rest only');
ok(stageClearedDelayMs({ sentAt: T - 900, peakAt: T - 700 }, T, false) === 0, 'peak over: at once');
// The team document can land BEFORE the reply (the server writes first): wait for the verdict.
ok(stageClearedDelayMs({ sentAt: T - 100, peakAt: null }, T, false) === PEAK_RECHECK_MS, 'answer in flight: check again soon');
ok(stageClearedDelayMs({ sentAt: T - HELD_CARD_MAX_MS - 1, peakAt: null }, T, false) === 0, 'a lost reply never holds the overlay back');
// A peak from an OLDER answer than the one in flight does not count.
ok(stageClearedDelayMs({ sentAt: T - 50, peakAt: T - 3000 }, T, false) === PEAK_RECHECK_MS, 'an older peak: still waiting on this answer');
// Reduced motion: no hold exists, so nothing waits.
ok(stageClearedDelayMs({ sentAt: T - 100, peakAt: T }, T, true) === 0, 'reduced motion: at once');
// A clock that jumps back never waits longer than one sequence.
const back = stageClearedDelayMs({ sentAt: T + 5000, peakAt: T + 5000 }, T, false);
ok(back >= 0 && back <= PEAK_SEQUENCE_MS, 'clock moved backwards: bounded');
// Total.
for (const junk of [null, undefined, 5, { sentAt: 'x', peakAt: NaN }]) {
  const r = total(() => stageClearedDelayMs(junk as never, T, false), `junk ${JSON.stringify(junk)}`);
  ok(r === 0, `junk marks (${JSON.stringify(junk)}): at once`);
}
ok(total(() => stageClearedDelayMs({ sentAt: T, peakAt: T }, NaN, false), 'junk now') === 0, 'junk now: at once');

// The marks the mission card leaves for the play screen.
noteAnswerSettled();
ok(peakMarks().sentAt === null && peakMarks().peakAt === null, 'settled: no marks');
noteAnswerSent(T);
ok(peakMarks().sentAt === T && peakMarks().peakAt === null, 'sent: in flight');
notePeakStarted(T + 200);
ok(peakMarks().peakAt === T + 200, 'the peak started');
noteAnswerSent(T + 5000);
ok(peakMarks().peakAt === null, 'a new answer clears the old peak');
noteAnswerSettled();
ok(peakMarks().sentAt === null, 'a wrong answer or a failure settles it');

console.log(`peak-order: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
