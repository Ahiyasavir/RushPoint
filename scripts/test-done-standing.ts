// player-ux-night-1227: the "mission done" screen may say where the team stands, from the PUBLISHED
// board only. The board lags a few seconds behind the phone, so the team's own fresh score is used.
// Players are teens: a team in last place gets nothing at all.
import { doneStanding } from '../apps/play-web/src/lib/doneStanding';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};
const row = (teamId: string, rank: number, score: number, teamName = teamId.toUpperCase()) => ({ teamId, rank, score, teamName });
const on = { live: true, published: true, timeOnly: false, sealed: false };
const board = [row('a', 1, 100), row('me', 2, 40), row('c', 3, 30), row('d', 4, 0)];

eq('the fresh score moves the team up before the board catches up', doneStanding(board, 'me', 110, on), { rank: 1, of: 4, line: { kind: 'behind', teamName: 'A', gap: 10 } });
eq('a close team ahead is named', doneStanding(board, 'me', 95, on), { rank: 2, of: 4, line: { kind: 'ahead', teamName: 'A', gap: 5 } });
eq('a far gap says the rank only', doneStanding(board, 'me', 45, on), { rank: 2, of: 4, line: null });
eq('an older fresh score never lowers the board score', doneStanding(board, 'me', 10, on), { rank: 2, of: 4, line: { kind: 'behind', teamName: 'C', gap: 10 } });
eq('last place gets nothing', doneStanding(board, 'd', 0, on), null);
eq('alone on the board gets nothing', doneStanding([row('me', 1, 40)], 'me', 40, on), null);
eq('an unpublished board gets nothing', doneStanding(board, 'me', 40, { ...on, published: false }), null);
eq('test mode gets nothing', doneStanding(board, 'me', 40, { ...on, sealed: true }), null);
eq('a time only game gets nothing', doneStanding(board, 'me', 40, { ...on, timeOnly: true }), null);
eq('a finished run gets nothing', doneStanding(board, 'me', 40, { ...on, live: false }), null);
eq('a team missing from the board gets nothing', doneStanding(board, 'zz', 40, on), null);
eq('junk is survived', doneStanding(undefined, 'me', Number.NaN, on), null);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL DONE STANDING TESTS PASSED');
