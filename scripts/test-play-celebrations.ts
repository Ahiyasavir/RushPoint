// Pure-logic tests for the play screen's two small celebrations (player-ui alive pass):
//   1. "+N" floating off the score pill when the team's score goes UP.
//   2. A short "stage cleared" overlay, once per stage per team, never replayed on reload.
//
// Properties held throughout: TOTAL (garbage in never throws, it just celebrates nothing),
// NO FIRST-LOAD REPLAY (the first value seen is a baseline, not a gain), SEALED STAYS SEALED
// (a test-mode run shows no number), and STORAGE FAILS OPEN (a phone that refuses
// sessionStorage still sees the overlay; it simply may see it again after a reload).
//
//   node --import tsx scripts/test-play-celebrations.ts
import {
  scoreGain, completedStageIds, newlyClearedStage, stagePoints, stageNumber,
  stageClearedKey, shouldShowStageCleared, markStageClearedShown,
  SCORE_FLOAT_MS, STAGE_CLEARED_MS, storyCoversStage,
} from '../apps/play-web/src/lib/playCelebrations';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

// ── scoreGain ────────────────────────────────────────────────────────────────
check('first load (prev null) is a baseline, not a gain', scoreGain(null, 120, false) === 0);
check('first load (prev undefined) is a baseline, not a gain', scoreGain(undefined, 120, false) === 0);
check('an increase is the delta', scoreGain(100, 150, false) === 50);
check('no change is 0', scoreGain(100, 100, false) === 0);
// 14.12: a paid hint must SHOW its cost; a silent drop read as "the hint was free".
check('a decrease (a paid hint) is the signed delta', scoreGain(100, 80, false) === -20);
check('sealed test mode never floats a decrease', scoreGain(100, 80, true) === 0);
check('sealed test mode never floats', scoreGain(100, 150, true) === 0);
check('a fractional gain is rounded', scoreGain(10, 12.6, false) === 3);
check('a gain that rounds to 0 is 0', scoreGain(10, 10.2, false) === 0);
const junk: unknown[] = [NaN, Infinity, -Infinity, '5', {}, [], true, null, undefined];
let junkOk = true;
for (const a of junk) for (const b of junk) {
  try { if (scoreGain(a, b, false) !== 0) junkOk = false; } catch { junkOk = false; }
}
check('non-numeric / non-finite inputs never float and never throw', junkOk);
check('a finite prev and a junk next is 0', scoreGain(10, NaN, false) === 0);

// ── stages ───────────────────────────────────────────────────────────────────
const S = (stageId: string, order: number, status: string, earnedScore?: number, taskScores: (number | undefined)[] = []) => ({
  stageId, order, status, earnedScore,
  tasks: taskScores.map((s) => ({ earnedScore: s, status: 'completed' })),
});
const stages = [S('a', 0, 'completed', undefined, [10, 20]), S('b', 1, 'active'), S('c', 2, 'locked')];
check('completedStageIds lists only completed stages', JSON.stringify(completedStageIds(stages)) === '["a"]');
check('completedStageIds of junk is []', completedStageIds(null).length === 0 && completedStageIds(undefined).length === 0
  && completedStageIds('x' as unknown as never).length === 0);

check('first observation (prev null) clears nothing', newlyClearedStage(null, stages) === null);
check('nothing new clears nothing', newlyClearedStage(['a'], stages) === null);
const after = [S('a', 0, 'completed'), S('b', 1, 'completed', 40), S('c', 2, 'active')];
check('a newly completed stage is returned', newlyClearedStage(['a'], after)?.stageId === 'b');
const jump = [S('a', 0, 'completed'), S('b', 1, 'completed'), S('c', 2, 'completed'), S('d', 3, 'active')];
check('two stages cleared at once returns the LATEST one (one overlay, not two)', newlyClearedStage(['a'], jump)?.stageId === 'c');
check('junk stages clear nothing and never throw', (() => {
  try { return newlyClearedStage([], null) === null && newlyClearedStage([], [null as unknown as never, 5 as unknown as never]) === null; }
  catch { return false; }
})());

check('stagePoints prefers the stored stage total', stagePoints(after[1], false) === 40);
check('stagePoints falls back to the sum of task scores', stagePoints(stages[0], false) === 30);
check('stagePoints is null with nothing to show', stagePoints(S('x', 0, 'completed'), false) === null);
check('stagePoints of zero is null (no "+0" brag)', stagePoints(S('x', 0, 'completed', 0), false) === null);
check('stagePoints is null in sealed test mode', stagePoints(after[1], true) === null);
check('stagePoints ignores junk task scores', stagePoints(S('x', 0, 'completed', undefined, [5, NaN as unknown as number, undefined]), false) === 5);
check('stagePoints of junk is null', stagePoints(null, false) === null);

check('stageNumber is 1-based play order', stageNumber(after, 'b') === 2);
check('stageNumber follows order, not array position', stageNumber([S('z', 5, 'locked'), S('y', 1, 'completed')], 'y') === 1);
check('stageNumber of an unknown stage is null', stageNumber(after, 'nope') === null);

// ── once per stage per team ──────────────────────────────────────────────────
const k1 = stageClearedKey('run1', 'teamA', 'b');
check('the key carries run, team and stage', k1.includes('run1') && k1.includes('teamA') && k1.includes('b'));
check('different teams get different keys', k1 !== stageClearedKey('run1', 'teamB', 'b'));
check('different runs get different keys', k1 !== stageClearedKey('run2', 'teamA', 'b'));

const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
check('an unseen stage shows', shouldShowStageCleared(k1, store));
markStageClearedShown(k1, store);
check('a seen stage does not show again (reload)', !shouldShowStageCleared(k1, store));
check('another team on the same phone still sees its own', shouldShowStageCleared(stageClearedKey('run1', 'teamB', 'b'), store));
const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
check('storage that throws fails OPEN (shows)', shouldShowStageCleared(k1, throwing));
check('marking with throwing storage never throws', (() => { try { markStageClearedShown(k1, throwing); return true; } catch { return false; } })());
check('no storage at all fails open', shouldShowStageCleared(k1, null));

// ── timings ──────────────────────────────────────────────────────────────────
check('the float lasts 700 ms', SCORE_FLOAT_MS === 700);
check('the overlay is short (about 1.8 s, never more than 2.5 s)', STAGE_CLEARED_MS >= 1500 && STAGE_CLEARED_MS <= 2500);

// ── storyCoversStage: the creator's own story card IS the stage moment (no two cards at once) ──
const beat = { title: 'גויסתם', body: 'היסודות מאחוריכם.' };
const nar = (stageId: string, status: string, n: Record<string, unknown>) => ({ stageId, status, order: 0, title: '', narrative: n });
check('an outro on the cleared stage covers it', storyCoversStage([nar('s1', 'completed', { outro: beat }), nar('s2', 'active', {})] as never, 's1') === true);
check('an intro on the stage that opens covers it', storyCoversStage([nar('s1', 'completed', {}), nar('s2', 'active', { intro: beat })] as never, 's1') === true);
check('no story: our card shows', storyCoversStage([nar('s1', 'completed', {}), nar('s2', 'active', {})] as never, 's1') === false);
check('an empty beat is no story', storyCoversStage([nar('s1', 'completed', { outro: { title: '', body: '' } })] as never, 's1') === false);
check('junk never throws and covers nothing', storyCoversStage(null as never, 's1') === false && storyCoversStage([null] as never, 's1') === false);

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
