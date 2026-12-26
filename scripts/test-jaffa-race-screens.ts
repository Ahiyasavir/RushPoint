// change: jaffa-race-screens. The decisions behind the new phone screens.
//   npx tsx scripts/test-jaffa-race-screens.ts
import { splitMissionText } from '../packages/shared/src/missionText';
import { completedTaskIds, newlyCompletedTask, nextIsTimed, opensDoneScreen } from '../apps/play-web/src/lib/missionDone';
import { buildInbox } from '../apps/play-web/src/lib/messageInbox';

let failures = 0;
function eq(label: string, got: unknown, want: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` :: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
}

eq('numbered lines are steps, the rest is the story', splitMissionText('Hi there.\n\n1. Go\n2) Find\n3. Shoot\n\nBye.'),
  { steps: ['Go', 'Find', 'Shoot'], story: 'Hi there.\n\nBye.', foldStory: true });
eq('plain text is never folded', splitMissionText('a\n\nb'), { steps: [], story: 'a\n\nb', foldStory: false });
eq('one numbered line is not a list', splitMissionText('1. only'), { steps: [], story: '1. only', foldStory: false });
eq('a year or a decimal is not a step', splitMissionText('1948. a\n1949. b\n1.5 km').steps, []);
eq('steps with no story have nothing to fold', splitMissionText('1. a\r\n2. b'), { steps: ['a', 'b'], story: '', foldStory: false });
eq('junk does not throw', [undefined, null, 5, {}].map((x) => splitMissionText(x).steps.length), [0, 0, 0, 0]);

const st = (...s: [string, string][]) => [{ tasks: s.map(([taskId, status]) => ({ taskId, status })) }];
eq('a reload is not a completion', newlyCompletedTask(null, st(['a', 'completed'])), null);
eq('a new completion is found', newlyCompletedTask(completedTaskIds(st(['a', 'assigned'])), st(['a', 'completed'], ['b', 'assigned']))?.taskId, 'a');
eq('a skip is not a completion', newlyCompletedTask(new Set(), st(['a', 'skipped'])), null);
eq('missing stages do not throw', [newlyCompletedTask(new Set(), undefined), completedTaskIds(null).size], [null, 0]);
const done = { sealed: false, storyShown: false, type: 'photo', located: false };
eq('photo opens it, a plain question does not, a located question does',
  [opensDoneScreen(done), opensDoneScreen({ ...done, type: 'quiz' }), opensDoneScreen({ ...done, type: 'quiz', located: true })], [true, false, true]);
eq('never in a sealed test, over a story card, or for an unknown mission',
  [opensDoneScreen({ ...done, sealed: true }), opensDoneScreen({ ...done, storyShown: true }), opensDoneScreen({ ...done, type: null }), opensDoneScreen(null)], [false, false, false, false]);
eq('a countdown mission is not covered', [nextIsTimed({ timeLimitMinutes: 5 }, null), nextIsTimed({}, 1000), nextIsTimed({}, null), nextIsTimed(null, undefined)], [true, true, false, false]);

const inbox = buildInbox([{ id: '1', text: 'lunch', createdAt: '2026-12-24T10:00:00Z' }],
  [{ id: '1', text: 'hello', at: '2026-12-24T10:05:00Z', from: 'hq' }, { id: '2', text: 'ok', at: '2026-12-24T10:06:00Z', from: 'me' }, { id: '3', text: ' ', from: 'hq' }],
  Date.parse('2026-12-24T10:01:00Z'));
eq('inbox: newest first, ids do not collide, blanks dropped', inbox.map((i) => i.id), ['c:2', 'c:1', 'a:1']);
eq('inbox: only new lines from the organizers are marked', inbox.map((i) => i.fresh), [false, true, false]);

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
