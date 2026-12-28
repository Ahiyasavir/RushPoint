// The live social pull (overnight-ux-2026-12-15, P10): when the PUBLISHED board moves,
// a friendly one line toast. "You passed X!" when this team went up past a team;
// "X passed you, N points ahead" when one went past them. Players are minors (ICO
// Children's Code standard 13): only during a live run, only on a published board,
// never a line about last place, at most one toast per board change.
//
//   node --import tsx scripts/test-play-rank-change.ts
import { rankChangeToast, type RankRow } from '../apps/play-web/src/lib/rankChange';
import { translations } from '../apps/play-web/src/i18n';
import '../apps/play-web/src/i18n.staff'; // fills t.staff, so it is checked like the rest

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}
const row = (teamId: string, rank: number, score: number): RankRow => ({ teamId, rank, score, teamName: teamId.toUpperCase() });
const live = { live: true, published: true, timeOnly: false };
const j = (v: unknown) => JSON.stringify(v);

const before = [row('a', 1, 300), row('b', 2, 200), row('me', 3, 150), row('d', 4, 100)];
// I go from 3rd to 2nd past b.
const iPassed = [row('a', 1, 300), row('me', 2, 220), row('b', 3, 200), row('d', 4, 100)];
check('passing a team names it', j(rankChangeToast(before, iPassed, 'me', live)) === j({ kind: 'passed', teamName: 'B' }), j(rankChangeToast(before, iPassed, 'me', live)));
// d passes me: I go 3rd → 4th? That is last, so it must stay silent.
const dPassedToLast = [row('a', 1, 300), row('b', 2, 200), row('d', 3, 160), row('me', 4, 150)];
check('being passed into last place is never announced', rankChangeToast(before, dPassedToLast, 'me', live) === null);
// b passes me while I stay above d.
const before2 = [row('a', 1, 300), row('me', 2, 200), row('b', 3, 150), row('d', 4, 100)];
const bPassed = [row('a', 1, 300), row('b', 2, 212), row('me', 3, 200), row('d', 4, 100)];
check('being passed names the team and the gap', j(rankChangeToast(before2, bPassed, 'me', live)) === j({ kind: 'passedBy', teamName: 'B', gap: 12 }), j(rankChangeToast(before2, bPassed, 'me', live)));
check('time only: being passed carries no points', j(rankChangeToast(before2, bPassed, 'me', { ...live, timeOnly: true })) === j({ kind: 'passedBy', teamName: 'B', gap: null }));
// Two teams passed in one change: ONE toast, the nearest (now directly below me).
const jump = [row('me', 1, 400), row('a', 2, 300), row('b', 3, 200), row('d', 4, 100)];
check('two passes in one change make one toast, the nearest team', j(rankChangeToast(before, jump, 'me', live)) === j({ kind: 'passed', teamName: 'A' }));
// Gates.
check('first sighting is a baseline', rankChangeToast(null, iPassed, 'me', live) === null);
check('no toast when the run is not live', rankChangeToast(before, iPassed, 'me', { ...live, live: false }) === null);
check('no toast on an unpublished board', rankChangeToast(before, iPassed, 'me', { ...live, published: false }) === null);
check('no change, no toast', rankChangeToast(before, before, 'me', live) === null);
check('my team missing, no toast', rankChangeToast(before, iPassed, 'zz', live) === null);
// Others swapping below/above me does not concern me.
const othersSwap = [row('b', 1, 310), row('a', 2, 300), row('me', 3, 150), row('d', 4, 100)];
check('a swap among other teams is silent', rankChangeToast(before, othersSwap, 'me', live) === null);
// Moving to a tie is not a pass.
const tie = [row('a', 1, 300), row('b', 2, 200), row('me', 2, 200), row('d', 4, 100)];
check('drawing level is not passing', rankChangeToast(before, tie, 'me', live) === null);
// Passing a team that is now last: allowed, but the copy says nothing about last.
check('garbage never throws', rankChangeToast([null, { teamId: 3 }] as never, 'x' as never, 'me', live) === null);
check('a nameless team is not announced', rankChangeToast(before, iPassed.map((r) => r.teamId === 'b' ? { ...r, teamName: '  ' } : r), 'me', live) === null);

// ── the copy ─────────────────────────────────────────────────────────────────
const he = translations.he.liveOps; const en = translations.en.liveOps;
check('he: passed', he.rankPassed({ name: 'האריות' }) === 'עקפתם את האריות!', he.rankPassed({ name: 'האריות' }));
check('he: passed by, points', he.rankPassedBy({ name: 'האריות', n: 12 }) === 'האריות עקפו אתכם, 12 נקודות מכם', he.rankPassedBy({ name: 'האריות', n: 12 }));
check('he: passed by, one point', he.rankPassedBy({ name: 'האריות', n: 1 }) === 'האריות עקפו אתכם, נקודה אחת מכם');
check('he: passed by, no points', he.rankPassedBy({ name: 'האריות', n: null }) === 'האריות עקפו אתכם');
check('no copy mentions last place', ![he.rankPassed({ name: 'x' }), he.rankPassedBy({ name: 'x', n: 3 }), en.rankPassed({ name: 'x' }), en.rankPassedBy({ name: 'x', n: 3 })].some((s) => /אחרון|last/i.test(s)));
check('en: one point is singular', /1 point ahead/.test(en.rankPassedBy({ name: 'x', n: 1 })), en.rankPassedBy({ name: 'x', n: 1 }));
check('he: the own row tag', he.youTag === 'אתם');

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
