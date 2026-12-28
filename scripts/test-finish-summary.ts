// The finish screen's decisions (change: player-simplify, G).
//
// One share button, a podium only when there IS a podium (three teams or more),
// stats that say what the player lived (missions, time) instead of stage jargon,
// and a rank slot that keeps its space while the board can still arrive, so the
// score card does not jump when the rank lands.
//   node --import tsx scripts/test-finish-summary.ts
import {
  showPodium, countMissionsDone, finishStats, finishShareChoices, rankSlot,
} from '../apps/play-web/src/lib/finishSummary';

let failures = 0;
function ok(cond: boolean, label: string, detail = '') {
  if (cond) { console.log(`  ok ${label}`); return; }
  failures += 1;
  console.error(`  FAIL ${label}${detail ? ` :: ${detail}` : ''}`);
}

// ── podium ───────────────────────────────────────────────────────────────────
ok(showPodium(0) === false, 'no board: no podium');
ok(showPodium(1) === false, 'one team: no podium (a lone tower is not a podium)');
ok(showPodium(2) === false, 'two teams: no podium');
ok(showPodium(3) === true, 'three teams: podium');
ok(showPodium(40) === true, 'many teams: podium');
ok(showPodium(Number.NaN) === false && showPodium(-1) === false, 'garbage: no podium');

// ── missions done ────────────────────────────────────────────────────────────
const stages = [
  { tasks: [{ status: 'completed' }, { status: 'skipped' }, { status: 'completed' }] },
  { tasks: [{ status: 'assigned' }, { status: 'completed' }] },
  { tasks: [] },
];
ok(countMissionsDone(stages) === 3, 'counts completed missions across stages, never skipped ones');
ok(countMissionsDone([]) === 0, 'no stages: 0');
ok(countMissionsDone(undefined) === 0, 'missing stages: 0');
ok(countMissionsDone([{ tasks: undefined } as unknown as { tasks: { status: string }[] }]) === 0, 'a stage without tasks counts 0');

// ── stats ────────────────────────────────────────────────────────────────────
const points = finishStats({ isTimeOnly: false, totalSec: 345, missionsDone: 8 });
ok(JSON.stringify(points.map((s) => s.kind)) === JSON.stringify(['missions', 'time']),
  'points game: missions and time (the score is already the hero)', JSON.stringify(points));
ok(points.find((s) => s.kind === 'time')?.seconds === 345, 'time carries the seconds');
ok(points.find((s) => s.kind === 'missions')?.count === 8, 'missions carries the count');

const timeOnly = finishStats({ isTimeOnly: true, totalSec: 345, missionsDone: 8 });
ok(JSON.stringify(timeOnly.map((s) => s.kind)) === JSON.stringify(['missions']),
  'time-only game: the time is the hero, so the stats do not repeat it', JSON.stringify(timeOnly));

const unfinished = finishStats({ isTimeOnly: false, totalSec: null, missionsDone: 2 });
ok(unfinished.find((s) => s.kind === 'time')?.seconds === null, 'a team that never finished keeps the time stat with no seconds');

const kindsEverywhere = [points, timeOnly, unfinished].flat().map((s) => s.kind as string);
ok(!kindsEverywhere.some((k) => /stage|hint|fastest/i.test(k)), 'no stage, fastest stage or hint stats, ever');

// ── one share button ─────────────────────────────────────────────────────────
const plain = finishShareChoices({ hasPhoto: false, podiumShown: false });
ok(plain.mode === 'direct' && plain.choices.length === 1 && plain.choices[0] === 'result',
  'nothing else to share: the button shares the result at once');
const withPhoto = finishShareChoices({ hasPhoto: true, podiumShown: false });
ok(withPhoto.mode === 'choose' && JSON.stringify(withPhoto.choices) === JSON.stringify(['result', 'photo']),
  'a team photo: the one button opens a choice, result first');
const all = finishShareChoices({ hasPhoto: true, podiumShown: true });
ok(JSON.stringify(all.choices) === JSON.stringify(['result', 'photo', 'podium']), 'all three, result first');
const podiumOnly = finishShareChoices({ hasPhoto: false, podiumShown: true });
ok(JSON.stringify(podiumOnly.choices) === JSON.stringify(['result', 'podium']), 'podium without a photo');

// ── rank slot ────────────────────────────────────────────────────────────────
ok(rankSlot({ published: false, rank: undefined }) === 'reserve', 'board not out yet: keep the space');
ok(rankSlot({ published: true, rank: 2 }) === 'rank', 'published with my rank: show it');
ok(rankSlot({ published: false, rank: 2 }) === 'rank', 'a rank in hand is shown');
ok(rankSlot({ published: true, rank: undefined }) === 'none', 'published without me: no empty gap');
ok(rankSlot({ published: true, rank: 0 }) === 'none', 'rank 0 is not a rank');

console.log(failures === 0 ? '\n✅ finish summary: ALL PASS' : `\n❌ finish summary: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
