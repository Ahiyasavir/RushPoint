// launch-checks (race 10.12 debrief #9, מ5 מ6): a game whose text still carries an authoring
// placeholder like "[שם הרחוב]" reached players. `launchPlaceholders` finds them so the Builder can
// warn before launch, and `launchWarnings` names the two settings that hurt the race (a one-team station every
// team passes, a located mission with a time limit under 15 minutes).
import { launchPlaceholders, launchWarnings } from '../packages/shared/src/launchChecks';
import type { Game } from '../packages/shared/src/types';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(detail ?? '')); }
};
const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: `Mission ${id}`, type: 'self_report', difficulty: 1, estimatedMinutes: 5, pointValue: 10, ...extra,
});
const game = (stages: unknown[], extra: Record<string, unknown> = {}) => ({ title: 'G', stages, ...extra }) as unknown as Game;

{
  const g = game([{ id: 's1', order: 0, title: 'Stage', tasks: [
    task('a', { description: 'לכו לרחוב [שם הרחוב] ומצאו את השלט' }),
    task('b', { title: 'מצאו את [X]' }),
    task('c', { description: 'see [the map](https://example.com) and [ ] nothing' }),
    task('d', { hint: 'ב[מספר] הבית' }),
  ] }], { instructions: { body: 'Welcome', bodyHe: 'ברוכים הבאים ל[שם האירוע]' } });
  const found = launchPlaceholders(g);
  check('a placeholder in a description is found, with where it is', found.some((p) => p.taskId === 'a' && p.field === 'description' && p.text === '[שם הרחוב]'), found);
  check('a placeholder in a title is found', found.some((p) => p.taskId === 'b' && p.field === 'title'), found);
  check('a placeholder in a hint is found', found.some((p) => p.taskId === 'd' && p.field === 'hint'), found);
  check('a placeholder in the opening is found', found.some((p) => p.field === 'instructions.bodyHe'), found);
  check('a markdown link and empty brackets are not placeholders', !found.some((p) => p.taskId === 'c'), found);
}
{
  check('a clean game has no placeholders', launchPlaceholders(game([{ id: 's', order: 0, title: 'S', tasks: [task('x')] }])).length === 0);
  check('garbage never throws', launchPlaceholders(null as unknown as Game).length === 0 && launchWarnings(null as unknown as Game).length === 0);
}
{
  const g = game([
    { id: 's1', order: 0, title: 'Only one', tasks: [task('solo', { maxConcurrentTeams: 1 })] },
    { id: 's2', order: 1, title: 'Many', isFinal: true, requiredTaskCount: 2, tasks: [
      task('m1', { maxConcurrentTeams: 1 }), task('m2'),
      task('tight', { coordinates: { lat: 31.7, lng: 35.2 }, timeLimitMinutes: 10 }),
      task('ok', { coordinates: { lat: 31.7, lng: 35.2 }, timeLimitMinutes: 20 }),
      task('nolocation', { locationless: true, timeLimitMinutes: 5 }),
    ] },
  ]);
  const w = launchWarnings(g);
  check('a one-team station in a stage every team must pass is warned', w.some((x) => x.code === 'singleTeamStation' && x.taskId === 'solo'), w);
  check('a one-team station in a stage with alternatives is not', !w.some((x) => x.taskId === 'm1'), w);
  check('a located mission with a limit under 15 minutes is warned', w.some((x) => x.code === 'shortLocatedLimit' && x.taskId === 'tight'), w);
  check('a 20 minute located limit and a locationless 5 minute limit are not', !w.some((x) => x.taskId === 'ok' || x.taskId === 'nolocation'), w);
}

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL LAUNCH CHECK TESTS PASSED');
process.exit(0);
