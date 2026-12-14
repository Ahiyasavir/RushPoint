// Pure-logic tests for the story interstitial plan (change: player-simplify, E).
//
// A stage outro followed at once by the next stage's intro used to be two blocking overlays,
// two "continue" taps in a row. Now they are ONE card: both texts, the outro first, one tap,
// and that tap marks both beats seen.
//
// Properties: TOTAL (garbage in never throws, it just shows nothing), ONCE (a seen beat never
// comes back), ORDER (outro before intro), and NEVER MERGE BACKWARDS (an intro of a stage that
// is not after the completed one is not glued to its outro).
//
//   node --import tsx scripts/test-story-beats.ts
import { planStoryCard, type StoryCardPlan } from '../apps/play-web/src/lib/storyBeats';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

const beat = (title: string) => ({ title });
const never = () => false;
const kinds = (p: StoryCardPlan | null) => (p ? p.beats.map((b) => `${b.sid}:${b.kind}`).join(',') : 'null');

const s1Done = { stageId: 's1', order: 0, title: 'One', status: 'completed' as const, narrative: { outro: beat('bye one'), intro: beat('hi one') } };
const s2Active = { stageId: 's2', order: 1, title: 'Two', status: 'active' as const, narrative: { intro: beat('hi two'), outro: beat('bye two') } };

// ── back to back: one card ──────────────────────────────────────────────────
const both = planStoryCard([s1Done, s2Active], never);
check('outro + next intro, both unseen ⇒ ONE card with both beats', kinds(both) === 's1:outro,s2:intro', kinds(both));
check('the outro comes first', both?.beats[0]?.kind === 'outro');
check('each beat keeps its own stage order and title', both?.beats[0]?.order === 0 && both?.beats[1]?.order === 1 && both?.beats[1]?.stageTitle === 'Two');

// ── only one side pending ──────────────────────────────────────────────────
const seenOutro = (sid: string, kind: string) => sid === 's1' && kind === 'outro';
check('outro already seen ⇒ the intro alone', kinds(planStoryCard([s1Done, s2Active], seenOutro)) === 's2:intro');
const seenIntro = (sid: string, kind: string) => sid === 's2' && kind === 'intro';
check('intro already seen ⇒ the outro alone', kinds(planStoryCard([s1Done, s2Active], seenIntro)) === 's1:outro');
check('everything seen ⇒ nothing', planStoryCard([s1Done, s2Active], () => true) === null);

const s2NoIntro = { ...s2Active, narrative: { outro: beat('bye two') } };
check('next stage has no intro ⇒ the outro alone', kinds(planStoryCard([s1Done, s2NoIntro], never)) === 's1:outro');
const s2EmptyIntro = { ...s2Active, narrative: { intro: { title: '  ', body: '' } } };
check('an intro with no content is not a beat', kinds(planStoryCard([s1Done, s2EmptyIntro], never)) === 's1:outro');
const s1NoOutro = { ...s1Done, narrative: {} };
check('completed stage has no outro ⇒ the intro alone', kinds(planStoryCard([s1NoOutro, s2Active], never)) === 's2:intro');

// ── start of the game / end of the game ──────────────────────────────────────
const s1Active = { ...s1Done, status: 'active' as const };
check('first stage, nothing completed ⇒ its intro', kinds(planStoryCard([s1Active], never)) === 's1:intro');
check('last stage done, nothing active ⇒ its outro', kinds(planStoryCard([s1Done], never)) === 's1:outro');

// ── the most recently completed stage is the one that speaks ─────────────────
const s0Done = { stageId: 's0', order: -1, title: 'Zero', status: 'completed' as const, narrative: { outro: beat('bye zero') } };
check('only the latest completed outro is offered', kinds(planStoryCard([s0Done, s1Done, s2Active], never)) === 's1:outro,s2:intro');

// ── never glue backwards ─────────────────────────────────────────────────────
const sBackActive = { stageId: 'sb', order: 0, title: 'Back', status: 'active' as const, narrative: { intro: beat('hi back') } };
const s3Done = { stageId: 's3', order: 2, title: 'Three', status: 'completed' as const, narrative: { outro: beat('bye three') } };
check('an active stage ordered BEFORE the completed one is not merged', kinds(planStoryCard([s3Done, sBackActive], never)) === 's3:outro');

// ── totality ─────────────────────────────────────────────────────────────────
const junk: unknown[] = [null, undefined, 5, 'x', {}, [null], [{}], [{ status: 'active' }], [{ status: 'completed', narrative: null }]];
let junkOk = true;
for (const j of junk) {
  try { const p = planStoryCard(j as never, never); if (p !== null) junkOk = false; } catch { junkOk = false; }
}
check('garbage in ⇒ null, never a throw', junkOk);
let throwOk = true;
try { planStoryCard([s1Done, s2Active], () => { throw new Error('storage'); }); } catch { throwOk = false; }
check('a seen() that throws is read as not seen, never a crash', throwOk);
check('a seen() that throws still shows the beats', kinds(planStoryCard([s1Done, s2Active], () => { throw new Error('x'); })) === 's1:outro,s2:intro');

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
