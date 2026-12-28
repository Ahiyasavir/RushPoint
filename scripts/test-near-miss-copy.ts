// Which message a refused station code shows (change: lenient-answers; race 10.12 debrief מ11).
// "כמעט!" with the word to check instead of a bare "wrong code". Reads the rejection's `details`
// only, never its message text. Run by scripts/run-unit-tests.mjs. No emulator.
import { nearMissFromError } from '../apps/play-web/src/lib/nearMissCopy';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  ✗ ${msg}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const err = (details: unknown) => Object.assign(new Error('Incorrect code'), { code: 'functions/failed-precondition', details });

ok(eq(nearMissFromError(err({ nearMiss: { kind: 'wordOrder' } })), { kind: 'wordOrder' }), 'word order');
ok(eq(nearMissFromError(err({ nearMiss: { kind: 'word', index: 2 } })), { kind: 'word', index: 2 }), 'second word');
ok(eq(nearMissFromError(err({ nearMiss: { kind: 'missingWord' } })), { kind: 'missingWord' }), 'missing word');
ok(eq(nearMissFromError(err({ nearMiss: { kind: 'extraWord' } })), { kind: 'extraWord' }), 'extra word');
ok(nearMissFromError(err(undefined)) === null, 'no details: plain wrong code');
ok(nearMissFromError(err({ nearMiss: { kind: 'word', index: 0 } })) === null, 'a bad index is ignored');
ok(nearMissFromError(err({ nearMiss: { kind: 'word', index: '2' } })) === null, 'a non number index is ignored');
ok(nearMissFromError(err({ nearMiss: { kind: 'secret' } })) === null, 'an unknown kind is ignored');
ok(nearMissFromError('boom') === null, 'not an error object: null (total)');
ok(nearMissFromError(null) === null, 'null: null');

console.log(`test-near-miss-copy: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
