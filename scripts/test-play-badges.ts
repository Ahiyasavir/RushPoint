// player-ux-hooked: the badge album. Every badge is a fact about the team's own run (no luck, no
// speed, no dates), so it survives a reload and can never be "lost". A locked slot is shown only
// when the team can really earn it. Wrong answers are not always recorded by the server, so there is no "right first
// time" badge. A sealed test-mode run has no album at all.
import { albumBadges, badgeRowX, newBadges, type BadgeInput } from '../apps/play-web/src/lib/badges';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};
const done = (taskId: string, at: number, extra: object = {}) => ({ taskId, status: 'completed', completedAt: `2026-12-27T10:0${at}:00Z`, ...extra });
const todo = (taskId: string) => ({ taskId, status: 'unassigned' });
const earned = (i: BadgeInput) => albumBadges(i).filter((b) => b.earned).map((b) => b.id);
const slots = (i: BadgeInput) => albumBadges(i).map((b) => b.id);
const base: BadgeInput = {
  records: [todo('a'), todo('b'), todo('c'), todo('d')], kinds: {}, phones: 1,
  teamMode: true, flashWon: false, sealed: false, progress: { done: 0, total: 4 },
};

eq('a new team sees only slots it can surely earn', slots(base), ['start', 'streak', 'half', 'crew', 'finish']);
eq('and none is earned yet', earned(base), []);
eq('a solo game has no crew slot', slots({ ...base, teamMode: false }), ['start', 'streak', 'half', 'finish']);
eq('a photo mission on screen opens the camera slot', slots({ ...base, kinds: { a: 'photo' } }).includes('camera'), true);
eq('an answer mission opens the solver slot', slots({ ...base, kinds: { a: 'numeric' } }).includes('solver'), true);
eq('two missions in, three kinds impossible before three are seen', slots({ ...base, kinds: { a: 'quiz', b: 'photo' } }).includes('explorer'), false);

const one: BadgeInput = { ...base, records: [done('a', 1), todo('b'), todo('c'), todo('d')], kinds: { a: 'quiz' }, progress: { done: 1, total: 4 } };
eq('first mission: the first step, and a riddle solved', earned(one), ['start', 'solver']);
eq('a photo counts as a photo even with an unknown kind', earned({ ...one, kinds: {}, records: [done('a', 1, { photoUrl: 'x' }), todo('b'), todo('c'), todo('d')] }), ['start', 'camera']);
eq('two phones earn the crew badge', earned({ ...base, phones: 2 }), ['crew']);
eq('a won flash mission shows, only once won', earned({ ...base, flashWon: true }), ['flash']);

const three: BadgeInput = { ...base, records: [done('a', 1), done('b', 2), done('c', 3), todo('d')], kinds: { a: 'quiz', b: 'photo', c: 'field' }, progress: { done: 3, total: 4 } };
eq('three in a row, half way, three kinds', earned(three), ['start', 'camera', 'solver', 'streak', 'explorer', 'half']);
eq('a skip in the middle breaks the three', earned({ ...three, records: [done('a', 1), { taskId: 'b', status: 'skipped', completedAt: '2026-12-27T10:02:00Z' }, done('c', 3), done('d', 4)] }).includes('streak'), false);
eq('the finish badge at the end', earned({ ...three, records: [done('a', 1), done('b', 2), done('c', 3), done('d', 4)], progress: { done: 4, total: 4 } }).includes('finish'), true);
eq('a three mission game has no half badge', slots({ ...base, records: [todo('a'), todo('b'), todo('c')], progress: { done: 0, total: 3 } }).includes('half'), false);
eq('a sealed run has no album', albumBadges({ ...three, sealed: true }), []);

eq('what this mission unlocked', newBadges(one, 'a'), ['start', 'solver']);
eq('the third mission unlocks the rest', newBadges(three, 'c'), ['streak', 'explorer']);
eq('the crew badge is never credited to a mission', newBadges({ ...one, phones: 3 }, 'a'), ['start', 'solver']);
eq('an unknown mission unlocks nothing', newBadges(three, 'zz'), []);
eq('junk is survived', albumBadges({ ...base, records: null as never, kinds: null as never, progress: null as never }).filter((b) => b.earned), []);

// The share card draws the earned badges in one centred row (1080 px wide card).
eq('three badges sit centred', badgeRowX(3), [434, 540, 646]);
eq('all nine stay inside the card', badgeRowX(9).every((x) => x - 42 >= 40 && x + 42 <= 1040), true);
eq('no badges, no row', badgeRowX(0), []);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL PLAY BADGE TESTS PASSED');
