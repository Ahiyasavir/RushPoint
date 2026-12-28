// The collapsed leaderboard's motivating header (player-interface-alive).
//
// The peek used to say only "Leaderboard #3". The header now says what the
// number MEANS to the team holding the phone: how far the team above is, or by
// how much they lead. `boardHook` is the whole decision; the component only
// renders its verdict. Total: malformed input yields `unknown`, never a throw.
import { boardHook, rankRose, type BoardHookEntry } from '../apps/play-web/src/lib/boardHook';

let failures = 0;
function ok(cond: boolean, label: string, detail = '') {
  if (cond) { console.log(`  ok ${label}`); return; }
  failures += 1;
  console.error(`  FAIL ${label}${detail ? ` :: ${detail}` : ''}`);
}
const e = (teamId: string, rank: number, score: number): BoardHookEntry => ({ teamId, rank, score });
const board = [e('a', 1, 300), e('b', 2, 260), e('c', 3, 220), e('d', 4, 220), e('f', 5, 100)];

let h = boardHook(board, 'c', false);
ok(h.kind === 'gap' && h.rank === 3 && h.gap === 40 && h.aboveRank === 2, 'third place, 40 behind second', JSON.stringify(h));

h = boardHook(board, 'a', false);
ok(h.kind === 'lead' && h.rank === 1 && h.by === 40, 'leader leads by 40', JSON.stringify(h));

h = boardHook(board, 'd', false);
ok(h.kind === 'tie' && h.rank === 4, 'equal score with the team above is a tie', JSON.stringify(h));

h = boardHook([e('a', 1, 100), e('b', 1, 100)], 'b', false);
ok(h.kind === 'tiedLead' && h.rank === 1, 'shared first place is a tied lead', JSON.stringify(h));
h = boardHook([e('a', 1, 100), e('b', 1, 100)], 'a', false);
ok(h.kind === 'tiedLead', 'the other half of a shared first is a tied lead too', JSON.stringify(h));

h = boardHook([e('a', 1, 100)], 'a', false);
ok(h.kind === 'alone' && h.rank === 1, 'the only team on the board', JSON.stringify(h));

h = boardHook(board, 'zz', false);
ok(h.kind === 'unknown', 'own team missing is unknown', JSON.stringify(h));

h = boardHook(board, 'c', true);
ok(h.kind === 'place' && h.rank === 3, 'time_only shows the place, no points gap', JSON.stringify(h));

// Order of the array must not matter: the board is ordered by rank, not by index.
h = boardHook([board[2], board[0], board[1]], 'c', false);
ok(h.kind === 'gap' && h.gap === 40, 'unsorted input still finds the team directly above', JSON.stringify(h));

// A rank above whose score is LOWER (a stale or odd board) must never show a negative gap.
h = boardHook([e('a', 1, 50), e('b', 2, 80)], 'b', false);
ok(h.kind === 'place' && h.rank === 2, 'inverted scores fall back to the bare place', JSON.stringify(h));

// Malformed input never throws.
let threw = false;
try {
  ok(boardHook(undefined as unknown as BoardHookEntry[], 'a', false).kind === 'unknown', 'undefined board is unknown');
  ok(boardHook([e('a', Number.NaN, 10)], 'a', false).kind === 'unknown', 'NaN rank is unknown');
  ok(boardHook([e('a', 2, Number.NaN), e('b', 1, 10)], 'a', false).kind === 'place', 'NaN score shows only the place');
  ok(boardHook([null as unknown as BoardHookEntry, e('a', 1, 10)], 'a', false).kind === 'alone', 'a null row is skipped');
} catch (err) { threw = true; console.error(err); }
ok(!threw, 'never throws');

// Rank improvement detection for the row's rise animation.
ok(rankRose(4, 3) === true, '4 to 3 rose');
ok(rankRose(3, 3) === false, 'same rank did not rise');
ok(rankRose(2, 3) === false, 'falling is not rising');
ok(rankRose(undefined, 3) === false, 'the first sighting is not a rise');
ok(rankRose(3, undefined) === false, 'leaving the board is not a rise');

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nboard hook: all assertions passed');
