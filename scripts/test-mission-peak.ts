// Pure-logic tests for the mission card's peak moments (overnight UX 2026-12-15, P1 P5 P6 P9 P11):
// which celebration line a right answer gets, when a streak upgrades it, how many points the
// green banner may claim, the photo mission's reward label, the vibration patterns, and when a
// sealed mission's "you made it" moment plays. Run by scripts/run-unit-tests.mjs via `npm test`.
import {
  CHEER_KEYS, STREAK_LINE_FROM, cheerLine, streakIncludingThis, rightAnswerPoints, photoReward,
  PEAK_VIBRATE, peakVibration, ARRIVAL_MOMENT_MS, MISSION_ENTER_MS, isArrivalMoment, rememberSealed,
} from '../apps/play-web/src/lib/missionPeak';
import { VERDICT_HOLD_MS } from '../apps/play-web/src/lib/answerFeedback';
import { CARD_EXIT_MS } from '../apps/play-web/src/lib/cardExit';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

// ── The line: varied, stable per mission, a streak upgrades it ──────────────────
ok(CHEER_KEYS.length >= 4, 'at least four lines to vary between');
const a = cheerLine('task-a', 1);
ok(a.kind === 'cheer', 'one right answer is a plain cheer');
ok(JSON.stringify(cheerLine('task-a', 1)) === JSON.stringify(a), 'same mission, same line (stable for tests)');
const seen = new Set<string>();
for (let i = 0; i < 40; i++) { const l = cheerLine(`t${i}`, 1); if (l.kind === 'cheer') seen.add(l.key); }
ok(seen.size >= 3, `the line varies across missions (saw ${seen.size} of ${CHEER_KEYS.length})`);
for (const l of [cheerLine('x', 0), cheerLine('', 1), cheerLine(undefined as unknown as string, NaN)]) {
  ok(l.kind === 'cheer' && CHEER_KEYS.includes(l.key), 'junk input still yields a real cheer key');
}
ok(STREAK_LINE_FROM === 3, 'a streak line from three in a row');
ok(cheerLine('task-a', 2).kind === 'cheer', 'two in a row is still a plain cheer');
const s = cheerLine('task-a', 3);
ok(s.kind === 'streak' && s.n === 3, 'three in a row says so');
const s7 = cheerLine('task-a', 7.6);
ok(s7.kind === 'streak' && s7.n === 7, 'a streak count is a whole number');

ok(streakIncludingThis(2, false) === 3, 'the record has not landed: this answer is added');
ok(streakIncludingThis(3, true) === 3, 'the record is counted already: not twice');
ok(streakIncludingThis(0, true) === 1, 'a counted right answer is at least one');
ok(total(() => streakIncludingThis(NaN, false), 'streak') === 1, 'junk trailing counts as zero');

// ── The points the banner may claim: never invented ─────────────────────────────
ok(rightAnswerPoints({ earned: 120, pointValue: 100, preset: 'smart_weighted', sealed: false }) === 120, 'the stored score wins');
ok(rightAnswerPoints({ earned: 120, pointValue: 100, preset: 'fixed_points_speed', sealed: true }) === null, 'a sealed run shows no number');
ok(rightAnswerPoints({ earned: undefined, pointValue: 100, preset: 'fixed_points_speed', sealed: false }) === 100, 'fixed points: the authored value before the record lands');
ok(rightAnswerPoints({ earned: undefined, pointValue: 100, preset: 'smart_weighted', sealed: false }) === null, 'smart scoring: no guess before the record');
ok(rightAnswerPoints({ earned: undefined, pointValue: 100, preset: 'fixed_points_speed', sealed: false, scoredByAnswer: true }) === null, 'points by answer: no guess');
ok(rightAnswerPoints({ earned: 50, pointValue: 100, preset: 'time_only', sealed: false }) === null, 'time only has no points');
ok(rightAnswerPoints({ earned: 0, pointValue: 0, preset: 'fixed_points_speed', sealed: false }) === null, 'zero shows no number');
ok(rightAnswerPoints({ earned: 99.6, pointValue: 0, preset: 'smart_weighted', sealed: false }) === 100, 'whole points');
ok(total(() => rightAnswerPoints(null as never), 'points') === null, 'junk is null');

// ── The photo reward label ───────────────────────────────────────────────────────
const r1 = photoReward({ pointValue: 150, preset: 'fixed_points_speed', sealed: false, needsReview: true });
ok(!!r1 && r1.points === 150 && r1.afterApproval === true, 'needs review: +150 after approval');
const r2 = photoReward({ pointValue: 150, preset: 'fixed_points_speed', sealed: false, needsReview: false });
ok(!!r2 && r2.points === 150 && r2.afterApproval === false, 'auto approve: +150');
ok(photoReward({ pointValue: 150, preset: 'smart_weighted', sealed: false, needsReview: false }) === null,
  'smart scoring: the authored value is not what the team earns, so no promise');
ok(photoReward({ pointValue: 150, preset: 'time_only', sealed: false, needsReview: true }) === null, 'time only: no reward line');
ok(photoReward({ pointValue: 150, preset: 'fixed_points_speed', sealed: true, needsReview: true }) === null, 'sealed: no reward line');
ok(photoReward({ pointValue: 0, preset: 'fixed_points_speed', sealed: false, needsReview: true }) === null, 'zero points: no line');
ok(photoReward({ pointValue: Number.NaN, preset: 'fixed_points_speed', sealed: false, needsReview: true }) === null, 'junk: no line');

// ── Vibration: short, guarded by the mute toggle, reduced motion and support ────
for (const k of ['right', 'arrival'] as const) {
  const p = PEAK_VIBRATE[k];
  ok(Array.isArray(p) && p.length > 0 && p.reduce((x, y) => x + y, 0) <= 400, `${k} buzz is short`);
  ok(JSON.stringify(peakVibration(k, { soundOn: true, reducedMotion: false, supported: true })) === JSON.stringify(p), `${k}: buzzes when allowed`);
  ok(peakVibration(k, { soundOn: false, reducedMotion: false, supported: true }) === null, `${k}: muted is silent`);
  ok(peakVibration(k, { soundOn: true, reducedMotion: true, supported: true }) === null, `${k}: reduced motion is still`);
  ok(peakVibration(k, { soundOn: true, reducedMotion: false, supported: false }) === null, `${k}: no API, nothing`);
}
ok(JSON.stringify(PEAK_VIBRATE.right) !== JSON.stringify(PEAK_VIBRATE.arrival), 'arrival feels different from a right answer');

// ── Timing budget ────────────────────────────────────────────────────────────────
ok(VERDICT_HOLD_MS + CARD_EXIT_MS <= 900, 'right answer to next mission stays under 900 ms');
ok(ARRIVAL_MOMENT_MS >= 600 && ARRIVAL_MOMENT_MS <= 1000, 'arrival moment is about 800 ms');
ok(MISSION_ENTER_MS === 240, 'the entrance is 240 ms');

// ── When the arrival moment plays ────────────────────────────────────────────────
let mem: string[] = [];
mem = rememberSealed(mem, 'm1', true);
ok(isArrivalMoment(mem, 'm1', false) === true, 'seen sealed, now open: the moment plays');
ok(isArrivalMoment(mem, 'm1', true) === false, 'still sealed: nothing');
ok(isArrivalMoment(mem, 'm2', false) === false, 'a mission never seen sealed (a reload): nothing');
ok(isArrivalMoment([], 'm1', false) === false, 'empty memory: nothing');
ok(total(() => isArrivalMoment(null as never, undefined as never, false), 'arrival') === false, 'junk: nothing');
mem = rememberSealed(mem, 'm1', true);
ok(mem.filter((x) => x === 'm1').length === 1, 'remembered once');
ok(rememberSealed(mem, 'm3', false).length === mem.length, 'an open mission is not remembered');
let big: string[] = [];
for (let i = 0; i < 100; i++) big = rememberSealed(big, `k${i}`, true);
ok(big.length <= 20 && big.includes('k99'), 'memory is bounded and keeps the newest');

console.log(`mission-peak: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
