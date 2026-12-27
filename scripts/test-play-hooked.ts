// player-ux-hooked: a job for every phone that is not sending, the "you climbed" moment, and the
// phone's memory of which kinds of mission it has seen (the badge album needs it).
import { readFileSync } from 'node:fs';
import { phoneJob } from '../apps/play-web/src/lib/phoneJob';
import { rankClimb } from '../apps/play-web/src/lib/rankClimb';
import { rememberKinds } from '../apps/play-web/src/lib/missionMemory';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};

const team = { deviceUids: ['s', 'v1', 'v2', 'v3'], controllerUid: 's', missionsDone: 0, usesLocation: true };
const jobs = ['v1', 'v2', 'v3'].map((myUid) => phoneJob({ ...team, myUid }));
eq('three watching phones get three different jobs', new Set(jobs).size, 3);
eq('the job changes with the next mission', phoneJob({ ...team, myUid: 'v1', missionsDone: 1 }) === jobs[0], false);
eq('the same mission gives the same job after a reload', phoneJob({ ...team, myUid: 'v2' }), jobs[1]);
eq('a game with no map has no navigator', [0, 1, 2, 3, 4, 5].map((n) => phoneJob({ ...team, usesLocation: false, myUid: 'v1', missionsDone: n })).includes('navigate'), false);
eq('a game with a map has one', [0, 1, 2, 3].map((n) => phoneJob({ ...team, myUid: 'v1', missionsDone: n })).includes('navigate'), true);
eq('the sending phone has no extra job', phoneJob({ ...team, myUid: 's' }), null);
eq('a phone missing from the list still gets one', typeof phoneJob({ ...team, myUid: 'new' }), 'string');
eq('junk is survived', typeof phoneJob({ deviceUids: null as never, controllerUid: 's', myUid: 'v', missionsDone: Number.NaN, usesLocation: false }), 'string');

eq('fourth to third is a climb', rankClimb(4, 3), { from: 4, to: 3 });
eq('the same place is not', rankClimb(3, 3), null);
eq('dropping is never said', rankClimb(2, 3), null);
eq('the first board is a baseline', rankClimb(null, 1), null);
eq('junk is survived', rankClimb(Number.NaN, 0), null);

const seen = rememberKinds({}, [{ id: 'a', type: 'photo' }, { id: 'b', type: 'quiz' }]);
eq('kinds are remembered', seen, { a: 'photo', b: 'quiz' });
eq('nothing new gives back the same object', rememberKinds(seen, [{ id: 'a', type: 'photo' }]) === seen, true);
eq('old missions stay', rememberKinds(seen, [{ id: 'c', type: 'numeric' }]), { a: 'photo', b: 'quiz', c: 'numeric' });
eq('a sealed stub without a type changes nothing', rememberKinds(seen, [{ id: 'd' } as never]) === seen, true);
eq('junk is survived', rememberKinds(null as never, null as never), {});

// The global press squash must skip buttons that already answer a press, or they squash twice.
const css = readFileSync('apps/play-web/src/index.css', 'utf8');
eq('the press style leaves a button with its own press effect alone',
  css.includes('button:not(:disabled):not([class*="active:"]):active'), true);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL PLAY HOOKED TESTS PASSED');
