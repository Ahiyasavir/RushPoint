// Race 24.12 (Jaffa) fixes, pure logic (change: jaffa-race-fixes).
//   npx tsx scripts/test-jaffa-race-fixes.ts
import { activeTaskIdAfterSkip } from '../packages/shared/src/taskSkip';
import { isForeignQr } from '../packages/shared/src/qrPayload';
import { assignTeamNumbers, isNumberOnlyName, teamNumberOf } from '../packages/shared/src/teamNumber';
import { stripUnsafeMultilineText } from '../packages/shared/src/validation';
import { newMessageIds } from '../apps/play-web/src/lib/messageCue';
import { nextTurns, rotatedSize } from '../apps/play-web/src/lib/rotatePhoto';

let failures = 0;
function eq(label: string, actual: unknown, expected: unknown): void {
  const good = JSON.stringify(actual) === JSON.stringify(expected);
  if (!good) failures++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${label}${good ? '' : ` :: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`}`);
}

// 1. skip
const st = (tasks: [string, string][], status = 'active') => ({ status, tasks: tasks.map(([taskId, s]) => ({ taskId, status: s })) });
eq('skip another mission: the held one stays', activeTaskIdAfterSkip([st([['a', 'assigned'], ['b', 'skipped']])], 'a'), 'a');
eq('skip the held mission: cleared', activeTaskIdAfterSkip([st([['a', 'skipped'], ['b', 'unassigned']])], 'a'), null);
eq('the skip ended the stage and retired the held one: cleared', activeTaskIdAfterSkip([st([['a', 'skipped'], ['b', 'skipped']], 'completed')], 'a'), null);
eq('nothing held: null', activeTaskIdAfterSkip([st([['a', 'unassigned']])], null), null);
eq('stale id with no record: null', activeTaskIdAfterSkip([st([['a', 'unassigned']])], 'zz'), null);
eq('held mission in another stage (operator route) stays', activeTaskIdAfterSkip([st([['a', 'skipped']]), st([['z', 'assigned']], 'locked')], 'z'), 'z');
eq('lost pointer is repaired from the in-flight record', activeTaskIdAfterSkip([st([['a', 'assigned'], ['b', 'skipped']])], null), 'a');

// 2. scanner
eq('our code is not foreign', isForeignQr('RP1:MAGIC77'), false);
eq('a url is foreign', isForeignQr('https://example.com'), true);
eq('a broken RP1 payload is foreign', isForeignQr('RP1:  '), true);
eq('nothing read is not foreign', [isForeignQr(''), isForeignQr('  '), isForeignQr(null), isForeignQr(undefined)], [false, false, false, false]);

// 3. message cue
const at = (ms: number) => new Date(ms).toISOString();
const base = { sinceMs: 1000, seen: new Set<string>() };
eq('a new message cues', newMessageIds([{ id: 'm', createdAt: at(2000) }], base), ['m']);
eq('backlog is silent', newMessageIds([{ id: 'm', createdAt: at(500) }], base), []);
eq('already cued is silent', newMessageIds([{ id: 'm', createdAt: at(2000) }], { ...base, seen: new Set(['m']) }), []);
eq('own message is silent', newMessageIds([{ id: 'm', createdAt: at(2000), mine: true }], base), []);
eq('no or bad time is silent', newMessageIds([{ id: 'm' }, { id: 'n', createdAt: 'x' }], base), []);

// 4. rotation
eq('turns cycle', [0, 1, 2, 3].map(nextTurns), [1, 2, 3, 0]);
eq('a quarter turn swaps the sides', rotatedSize(720, 1280, 1), { width: 1280, height: 720 });
eq('a half turn keeps them', rotatedSize(720, 1280, 2), { width: 720, height: 1280 });

// 5. team number
const team = (id: string, joinedAt?: string, teamNumber?: number) => ({ id, joinedAt, teamNumber });
eq('numbers follow the join order', assignTeamNumbers([team('b', at(2)), team('a', at(1))], ['a', 'b']), { a: 1, b: 2 });
eq('a later start continues, and never renumbers', assignTeamNumbers([team('a', at(1), 1), team('b', at(2), 2), team('c', at(3))], ['c']), { c: 3 });
eq('only the started teams get one', assignTeamNumbers([team('a', at(1)), team('b', at(2))], ['b']), { b: 1 });
eq('a numbered team is left alone', assignTeamNumbers([team('a', at(1), 4)], ['a']), {});
eq('same moment: a stable order by id', assignTeamNumbers([team('b', at(1)), team('a', at(1))], ['a', 'b']), { a: 1, b: 2 });
eq('missing join time goes last', assignTeamNumbers([team('a'), team('b', at(1))], ['a', 'b']), { b: 1, a: 2 });
eq('a junk stored number is ignored', [teamNumberOf({ teamNumber: 0 }), teamNumberOf({ teamNumber: 2.5 }), teamNumberOf({}), teamNumberOf({ teamNumber: 3 })], [null, null, null, 3]);
eq('number-only names', ['1', ' 12 ', 'מספר אחד', 'קבוצה 3', 'קבוצה שלוש', 'team 2', 'Number One', '#4'].map(isNumberOnlyName), Array(8).fill(true));
eq('real names', ['הנשרים', 'קבוצה', 'שבע הכוכבים', '3 הברווזים', 'אחד העם', '', 'Team Rocket'].map(isNumberOnlyName), Array(7).fill(false));

// 6. paragraphs survive a save
eq('paragraphs are kept', stripUnsafeMultilineText('a\r\n\r\nb\nc'), 'a\n\nb\nc');
eq('no more than one empty line', stripUnsafeMultilineText('a\n\n\n\nb'), 'a\n\nb');
eq('spoofing characters still go', stripUnsafeMultilineText('a\u202Eb\n\u0007c\u200B'), 'ab\nc');

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
