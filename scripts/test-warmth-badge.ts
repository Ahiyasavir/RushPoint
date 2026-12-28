// Pure-logic tests for the sealed mission's "getting warmer" distance badge
// (apps/play-web/src/lib/warmth.ts). No DOM, no GPS: the badge's colour step, its
// closer/farther arrow and its one hurry cue are decided here, so they are pinned
// here. Run by scripts/run-unit-tests.mjs via `npm test`.
import {
  warmthBucket, warmthClass, WARMTH_BUCKETS, TREND_STEP_METERS, HURRY_LINE_METERS,
  nextTrend, hurryCrossing, type WarmthBucket, type Trend,
} from '../apps/play-web/src/lib/warmth';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

// ── Buckets: >500 neutral, <=500 amber, <=200 orange, <=80 fire, <=30 green ────────
const cases: Array<[number, WarmthBucket]> = [
  [5000, 'far'], [501, 'far'], [500, 'm500'], [300, 'm500'], [201, 'm500'],
  [200, 'm200'], [81, 'm200'], [80, 'm80'], [31, 'm80'], [30, 'm30'], [5, 'm30'], [0, 'm30'],
];
for (const [m, b] of cases) ok(warmthBucket(m) === b, `${m} m is ${b} (got ${warmthBucket(m)})`);
// Total: nonsense input reads as the neutral bucket, never a throw and never "you are here".
for (const bad of [NaN, Infinity, -Infinity, -5, undefined as unknown as number, null as unknown as number, '40' as unknown as number]) {
  ok(total(() => warmthBucket(bad), `bucket(${String(bad)})`) === 'far', `bucket(${String(bad)}) is far`);
}

// ── Classes: one static string per bucket, all distinct ──────────────────────────
ok(WARMTH_BUCKETS.length === 5, 'five buckets');
const classes = WARMTH_BUCKETS.map((b) => warmthClass(b));
ok(new Set(classes).size === 5, 'every bucket has its own look');
ok(classes.every((c) => typeof c === 'string' && c.length > 0 && !c.includes('${')), 'class strings are static');
ok(warmthClass('m30').includes('green'), 'right here is green');
ok(warmthClass('far').includes('app-raised'), 'far is the neutral surface');
ok(total(() => warmthClass('nope' as WarmthBucket), 'class(unknown)') === warmthClass('far'), 'unknown bucket falls back to neutral');

// ── Trend: an arrow only after a real move of TREND_STEP_METERS ──────────────────
ok(TREND_STEP_METERS === 15, 'step is 15 m');
let s: Trend = { anchor: null, direction: null };
s = nextTrend(s, 300);
ok(s.anchor === 300 && s.direction === null, 'first fix sets the anchor, no arrow');
s = nextTrend(s, 290);
ok(s.anchor === 300 && s.direction === null, '10 m of jitter: no arrow, anchor kept');
s = nextTrend(s, 285);
ok(s.anchor === 285 && s.direction === 'closer', '15 m closer: closer arrow, anchor moves');
s = nextTrend(s, 290);
ok(s.anchor === 285 && s.direction === 'closer', 'small step back keeps the last arrow');
s = nextTrend(s, 301);
ok(s.anchor === 301 && s.direction === 'farther', '16 m away: farther arrow');
// Jitter can never accumulate into a false arrow: each 10 m wobble is judged from the anchor.
let j: Trend = { anchor: null, direction: null };
for (const m of [200, 210, 200, 210, 200, 190, 200]) j = nextTrend(j, m);
ok(j.direction === null && j.anchor === 200, 'back and forth wobble never shows an arrow');
// Total on garbage.
const g = total(() => nextTrend({ anchor: 100, direction: 'closer' }, NaN), 'trend(NaN)');
ok(!!g && g.anchor === 100 && g.direction === 'closer', 'a bad reading leaves the trend as it was');
const g2 = total(() => nextTrend(undefined as unknown as Trend, 50), 'trend(undefined state)');
ok(!!g2 && g2.anchor === 50 && g2.direction === null, 'a missing state starts fresh');

// ── Hurry: once, on crossing INTO 50 m ───────────────────────────────────────────
ok(HURRY_LINE_METERS === 50, 'hurry line is 50 m');
ok(hurryCrossing(60, 49, false) === true, '60 to 49 crosses: cue');
ok(hurryCrossing(60, 50, false) === true, 'exactly 50 counts as inside');
ok(hurryCrossing(60, 49, true) === false, 'already cued: silent');
ok(hurryCrossing(null, 20, false) === false, 'first fix already inside: no crossing, silent');
ok(hurryCrossing(40, 30, false) === false, 'already inside: silent');
ok(hurryCrossing(120, 70, false) === false, 'still outside: silent');
for (const [a, b] of [[NaN, 20], [60, NaN], [Infinity, 20], [-1, 20]] as const) {
  ok(total(() => hurryCrossing(a, b, false), 'hurry') === false, `hurry(${a}, ${b}) is silent`);
}

console.log(`\ntest-warmth-badge: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
