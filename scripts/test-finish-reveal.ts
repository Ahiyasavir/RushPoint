// The finish as the peak (overnight-ux P8): the podium reveals third, second, first with a short
// stagger, and the finish celebration fires once per run, not once per mount or reload.
//   node --import tsx scripts/test-finish-reveal.ts
import {
  podiumColumns, PODIUM_STEP_MS, finishCelebrationKey, shouldCelebrateFinish, markFinishCelebrated,
} from '../apps/play-web/src/lib/finishReveal';

let failures = 0;
function ok(cond: boolean, label: string, detail = '') {
  if (cond) { console.log(`  ok ${label}`); return; }
  failures += 1;
  console.error(`  FAIL ${label}${detail ? ` :: ${detail}` : ''}`);
}

console.log('── podium order ──');
const three = [{ place: 1 as const, id: 'a' }, { place: 2 as const, id: 'b' }, { place: 3 as const, id: 'c' }];
{
  const cols = podiumColumns(three);
  ok(JSON.stringify(cols.map((c) => c.place)) === '[2,1,3]', 'drawn second, first, third (first in the middle)',
    JSON.stringify(cols.map((c) => c.place)));
  const d = Object.fromEntries(cols.map((c) => [c.place, c.delayMs]));
  ok(d[3] < d[2] && d[2] < d[1], 'revealed third, then second, then first', JSON.stringify(d));
  ok(d[3] === 0, 'third shows at once');
  ok(d[2] === PODIUM_STEP_MS && d[1] === 2 * PODIUM_STEP_MS, 'one step between each');
  ok(PODIUM_STEP_MS >= 200 && PODIUM_STEP_MS <= 600, 'the stagger is short (200 to 600 ms)');
  ok(cols.every((c) => c.entry !== null), 'every column carries its entry');
  ok(cols.find((c) => c.place === 1)?.entry?.id === 'a', 'the entry matches its place');
}
{
  const cols = podiumColumns([three[1], three[0]]);
  const d = Object.fromEntries(cols.map((c) => [c.place, c.delayMs]));
  ok(cols.find((c) => c.place === 3)?.entry === null, 'a missing place is an empty column');
  ok(d[2] === 0 && d[1] === PODIUM_STEP_MS, 'with no third, second opens the reveal');
}
{
  const cols = podiumColumns(three, true);
  ok(cols.every((c) => c.delayMs === 0), 'reduced motion: everything at once');
}
ok(podiumColumns(undefined as unknown as []).every((c) => c.entry === null), 'garbage: three empty columns');

console.log('── once per run ──');
function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
}
{
  const s = mem();
  const k = finishCelebrationKey('run1', 'team1');
  ok(k !== finishCelebrationKey('run2', 'team1') && k !== finishCelebrationKey('run1', 'team2'), 'the key is per run and per team');
  ok(shouldCelebrateFinish(s, k) === true, 'first time: celebrate');
  markFinishCelebrated(s, k);
  ok(shouldCelebrateFinish(s, k) === false, 'after it fired: not again (a reload does not replay it)');
  ok(shouldCelebrateFinish(s, finishCelebrationKey('run2', 'team1')) === true, 'the next run celebrates again');
}
{
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  ok(shouldCelebrateFinish(broken, 'k') === true, 'storage that throws: celebrate (fail open, the moment matters more)');
  let threw = false;
  try { markFinishCelebrated(broken, 'k'); } catch { threw = true; }
  ok(!threw, 'marking never throws');
  ok(shouldCelebrateFinish(null, 'k') === true, 'no storage at all: celebrate');
}

console.log(`\n${failures === 0 ? 'ALL FINISH REVEAL TESTS PASSED' : failures + ' TEST(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
