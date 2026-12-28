// player-ux-night-1227: the finish screen read the score off the PUBLISHED board, which lags the
// phone, so a team that had just seen 60 was told its final score was 40. A board that is behind the
// team's own score is brought up to date for that team; an up to date or higher board is untouched.
import { freshenBoard } from '../apps/play-web/src/lib/freshBoard';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};
const on = { timeOnly: false, sealed: false };
const board = [
  { teamId: 'a', rank: 1, score: 50, points: 50 },
  { teamId: 'me', rank: 2, score: 40, points: 40 },
  { teamId: 'c', rank: 3, score: 30, points: 30 },
];
const pick = (rows: ReadonlyArray<{ teamId: string; rank: number; score: number }>) => rows.map((r) => [r.teamId, r.rank, r.score]);

eq('a board behind the phone is raised and re-ranked', pick(freshenBoard(board, 'me', 80, on)), [['me', 1, 80], ['a', 2, 50], ['c', 3, 30]]);
eq('an up to date board is the same object', freshenBoard(board, 'me', 40, on) === board, true);
eq('a lower phone score never lowers the board', freshenBoard(board, 'me', 10, on) === board, true);
eq('the speed bonus stays on top of the fresh points',
  pick(freshenBoard([{ teamId: 'me', rank: 1, score: 44, points: 40, speedBonus: 4 }], 'me', 60, on)), [['me', 1, 64]]);
eq('a published bonus is not mistaken for a lag',
  freshenBoard([{ teamId: 'me', rank: 1, score: 44, points: 40, speedBonus: 4 }], 'me', 40, on).map((r) => r.score), [44]);
eq('a time only game is untouched', freshenBoard(board, 'me', 80, { ...on, timeOnly: true }) === board, true);
eq('test mode is untouched', freshenBoard(board, 'me', 80, { ...on, sealed: true }) === board, true);
eq('a team that is not on the board changes nothing', freshenBoard(board, 'zz', 80, on) === board, true);
eq('junk score changes nothing', freshenBoard(board, 'me', Number.NaN, on) === board, true);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL FRESH BOARD TESTS PASSED');
