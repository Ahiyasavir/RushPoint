// Pure-logic tests for the answer verdict on the mission card
// (apps/play-web/src/lib/answerFeedback.ts): how long a right answer holds its green
// state, when a tap on an empty field nudges instead of sending, which rejections are
// a WRONG answer (and so shake and buzz) rather than a failure, and how many tries are
// left. Run by scripts/run-unit-tests.mjs via `npm test`.
import {
  VERDICT_HOLD_MS, WRONG_SHAKE_MS, HELD_CARD_MAX_MS, verdictHoldMs, isBlankAnswer, isWrongAnswerRejection, attemptsLeft,
} from '../apps/play-web/src/lib/answerFeedback';
import { CUES, ENVELOPES, CUE_HAPTIC, CUE_VIBRATE } from '../apps/play-web/src/lib/sound';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

// ── The green hold never slows a racing team ─────────────────────────────────────
ok(VERDICT_HOLD_MS > 0 && VERDICT_HOLD_MS < 500, 'hold is under half a second');
ok(verdictHoldMs(false) === VERDICT_HOLD_MS, 'motion allowed: hold');
ok(verdictHoldMs(true) === 0, 'reduced motion: no hold');
ok(WRONG_SHAKE_MS === 300, 'shake is 300 ms');
ok(Number.isFinite(HELD_CARD_MAX_MS) && HELD_CARD_MAX_MS > VERDICT_HOLD_MS && HELD_CARD_MAX_MS <= 10_000, 'a held card is always released, within 10 s');

// ── Blank answers nudge, never send ──────────────────────────────────────────────
for (const v of ['', '   ', '\n\t', undefined, null, 42 as unknown as string]) {
  ok(total(() => isBlankAnswer(v as string), 'blank') === true, `${JSON.stringify(v)} is blank`);
}
for (const v of ['a', ' 0 ', '0', 'שלום']) ok(isBlankAnswer(v) === false, `${JSON.stringify(v)} is an answer`);

// ── Which rejections are a wrong answer ──────────────────────────────────────────
ok(isWrongAnswerRejection({ code: 'functions/failed-precondition' }) === true, 'failed-precondition is wrong');
ok(isWrongAnswerRejection({ code: 'failed-precondition' }) === true, 'bare failed-precondition is wrong');
ok(isWrongAnswerRejection({ code: 'unavailable', details: { nearMiss: { kind: 'word', index: 2 } } }) === true, 'a near miss is wrong');
for (const e of [{ code: 'functions/unavailable' }, { code: 'internal' }, { code: 'resource-exhausted' }, new Error('x'), null, undefined, 'str', 7]) {
  ok(total(() => isWrongAnswerRejection(e), 'wrong?') === false, `${JSON.stringify(e)} is not a wrong answer`);
}

// ── Attempts left ────────────────────────────────────────────────────────────────
ok(attemptsLeft(3, 1) === 2, '3 limit, 1 wrong: 2 left');
ok(attemptsLeft(3, 5) === 0, 'never negative');
ok(attemptsLeft(undefined, 2) === null, 'no limit: nothing to show');
for (const lim of [0, -1, NaN, Infinity]) ok(attemptsLeft(lim, 0) === null, `limit ${lim}: nothing to show`);
ok(attemptsLeft(3, NaN) === 3, 'a nonsense count does not eat tries');

// ── The wrong cue exists, is its own sound and its own buzz ──────────────────────
ok(CUES.includes('wrong'), "CUES has 'wrong'");
const w = ENVELOPES.wrong;
ok(!!w && w.freqs.every((f) => f > 0 && f < 330), 'wrong is a short LOW tone');
ok(!!w && w.durationMs > 0 && w.durationMs <= 250, 'wrong is short');
ok(!!w && w.gain > 0 && w.gain <= 0.25, 'wrong is soft');
ok(Array.isArray(CUE_VIBRATE.wrong) && CUE_VIBRATE.wrong.length > 0, 'wrong has its own vibrate pattern');
ok(!!CUE_HAPTIC.wrong, 'wrong has a haptic fallback entry');
// Distinct: no other cue shares its envelope or its buzz.
const others = CUES.filter((c) => c !== 'wrong');
ok(others.every((c) => JSON.stringify(ENVELOPES[c]) !== JSON.stringify(w)), 'no other cue sounds like wrong');
ok(others.every((c) => CUE_VIBRATE[c] === undefined), "only 'wrong' carries a custom buzz");

console.log(`\ntest-answer-feedback: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
