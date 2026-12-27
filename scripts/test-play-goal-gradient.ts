// Goal gradient progress and the lobby head start (overnight-ux-2026-12-15, P2 + P7).
//
// P2: the progress label counts what is LEFT ("עוד 3 משימות לסיום"), and exactly one left
// reads as the last mission. It rides on missionProgress, so partial stages
// (requiredTaskCount) and skipped stages count the same way the bar does.
// P7: the waiting screen opens with a checklist already started: joined (done), waiting
// for the start (in progress). No invented team count: MyTeamState carries none.
//
//   node --import tsx scripts/test-play-goal-gradient.ts
import { missionsLeft, lobbyChecklist } from '../apps/play-web/src/lib/goalGradient';
import { missionProgress } from '../apps/play-web/src/lib/missionProgress';
import { translations } from '../apps/play-web/src/i18n';
import '../apps/play-web/src/i18n.staff'; // fills t.staff, so it is checked like the rest

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

const rec = (status: string) => ({ status });
const stage = (statuses: string[], extra: Record<string, unknown> = {}) => ({ status: 'active', tasks: statuses.map(rec), ...extra });

// ── missionsLeft ─────────────────────────────────────────────────────────────
check('three left is a count', JSON.stringify(missionsLeft(missionProgress([stage(['completed', 'completed', 'assigned', 'pending', 'pending'])])))
  === JSON.stringify({ kind: 'left', n: 3 }));
check('exactly one left is the last mission', missionsLeft(missionProgress([stage(['completed', 'assigned'])])).kind === 'last');
check('nothing left is done', missionsLeft(missionProgress([stage(['completed'], { status: 'completed' })])).kind === 'done');
check('no missions at all is none', missionsLeft(missionProgress([])).kind === 'none');
check('garbage is none, never a throw', missionsLeft(undefined as never).kind === 'none'
  && missionsLeft({ done: NaN, total: 3 } as never).kind === 'none');
// requiredTaskCount: 2 of 4 needed, 1 done → one left, the last.
check('a partial stage counts its requirement, not every task',
  missionsLeft(missionProgress([stage(['completed', 'assigned', 'pending', 'pending'], { requiredTaskCount: 2 })])).kind === 'last');
// A skipped stage credits its whole requirement, so the next stage decides what is left.
const skipped = missionProgress([{ status: 'completed', tasks: [rec('skipped'), rec('skipped')] }, stage(['assigned', 'pending'])]);
check('a skipped stage counts as done', JSON.stringify(missionsLeft(skipped)) === JSON.stringify({ kind: 'left', n: 2 }));
check('a single mission game is the last mission from the start', missionsLeft(missionProgress([stage(['assigned'])])).kind === 'last');

// ── the copy ─────────────────────────────────────────────────────────────────
const he = translations.he.play; const en = translations.en.play;
check('he: three left', he.missionsLeft({ n: 3 }) === 'עוד 3 משימות לסיום', he.missionsLeft({ n: 3 }));
check('he: last mission', he.missionLast === 'משימה אחרונה!');
check('he: one left reads as the last mission, never "1 משימות"', he.missionsLeft({ n: 1 }) === he.missionLast);
check('en: one left is singular', !/1 missions/.test(en.missionsLeft({ n: 1 })), en.missionsLeft({ n: 1 }));

// ── lobbyChecklist ──────────────────────────────────────────────────────────
const steps = lobbyChecklist({ held: false });
check('the checklist starts with joined, already done', steps[0]?.id === 'joined' && steps[0]?.state === 'done');
check('the second step is waiting, in progress', steps[1]?.id === 'waiting' && steps[1]?.state === 'active');
check('exactly two steps', steps.length === 2);
check('a held team gets no checklist (its hold card explains the wait)', lobbyChecklist({ held: true }).length === 0);
check('he: joined label', he.lobbyStepJoined === 'נרשמתם');
check('he: waiting label', he.lobbyStepWaiting === 'מחכים להתחלה');

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
