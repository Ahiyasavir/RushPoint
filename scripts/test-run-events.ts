// change: run-event-log (race 10.12 debrief מ15, #26). The pure half of the per run event log:
// shaping an event, redacting typed text, the CSV export and the arrival verdict label.
//   npx tsx scripts/test-run-events.ts
import {
  buildRunEvent, redactEventText, eventsToCsv, distanceOutcome,
  RUN_EVENT_TEXT_MAX, RUN_EVENT_DATA_MAX_KEYS,
} from '../packages/shared/src/runEvents';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}
const j = (x: unknown) => JSON.stringify(x);
const NOW = '2026-12-10T18:00:00.000Z';

console.log('\n— redactEventText —');
check('trims and collapses whitespace', redactEventText('  להתנתק   כדי\nלהתחבר ') === 'להתנתק כדי להתחבר');
check('removes control characters', redactEventText('a\u0000b\u0007c') === 'abc');
check(`caps at ${RUN_EVENT_TEXT_MAX} characters`, redactEventText('x'.repeat(500)).length === RUN_EVENT_TEXT_MAX);
check('non-strings become empty', redactEventText(null) === '' && redactEventText(42 as never) === '');

console.log('\n— buildRunEvent —');
const wrong = buildRunEvent('answer.wrong', {
  source: 'server', teamId: 't1', taskId: 'shops', deviceUid: 'd1',
  data: { typed: '  להתנתק  כדי להתחבר! ', normalized: 'להתנתק כדי להתחבר', attempt: 2 },
}, NOW);
check('stamps the server time and type', wrong?.at === NOW && wrong?.type === 'answer.wrong' && wrong?.source === 'server');
check('keeps ids', wrong?.teamId === 't1' && wrong?.taskId === 'shops' && wrong?.deviceUid === 'd1');
check('redacts strings inside data', wrong?.data.typed === 'להתנתק כדי להתחבר!');
check('keeps numbers', wrong?.data.attempt === 2);
check('drops keys that are not declared for the type',
  buildRunEvent('answer.wrong', { source: 'server', data: { typed: 'a', secretCode: 'ZION' } }, NOW)?.data.secretCode === undefined);
check('non-finite numbers become null',
  buildRunEvent('arrival.attempt', { source: 'server', data: { distanceM: NaN, accuracyM: Infinity } }, NOW)?.data.distanceM === null);
check('nested values are dropped, never stored',
  buildRunEvent('arrival.attempt', { source: 'server', data: { distanceM: { x: 1 } as never } }, NOW)?.data.distanceM === undefined);
check('an unknown type is refused (null)', buildRunEvent('nope' as never, { source: 'server', data: {} }, NOW) === null);
check('a client source may only carry client.* types',
  buildRunEvent('answer.wrong', { source: 'client', data: { typed: 'a' } }, NOW) === null
  && buildRunEvent('client.gps', { source: 'client', data: { error: 'denied' } }, NOW) !== null);
const many: Record<string, number> = {};
for (let i = 0; i < 40; i++) many[`k${i}`] = i;
const crash = buildRunEvent('client.crash', { source: 'client', data: { message: 'x', ...many } }, NOW);
check(`data is capped at ${RUN_EVENT_DATA_MAX_KEYS} keys`, !!crash && Object.keys(crash.data).length <= RUN_EVENT_DATA_MAX_KEYS);
check('garbage input does not throw', buildRunEvent('client.gps', null as never, NOW) !== undefined);

console.log('\n— distanceOutcome —');
check('inside the radius with a good fix: unsealed', distanceOutcome(20, 10, 50) === 'unsealed');
check('outside: too_far', distanceOutcome(120, 10, 50) === 'too_far');
check('fix coarser than the radius: low_accuracy', distanceOutcome(20, 300, 50) === 'low_accuracy');
check('garbage: too_far, never unsealed', distanceOutcome(NaN, 10, 50) === 'too_far');

console.log('\n— eventsToCsv —');
const csv = eventsToCsv([
  wrong!,
  buildRunEvent('arrival.attempt', { source: 'server', teamId: 't2', data: { distanceM: 120, outcome: 'too_far' } }, NOW)!,
]);
check('starts with a UTF-8 BOM (Hebrew in Excel)', csv.charCodeAt(0) === 0xfeff);
const lines = csv.slice(1).split('\r\n');
check('header is the fixed columns + the union of data keys',
  lines[0] === 'at,type,source,teamId,deviceUid,taskId,attempt,distanceM,normalized,outcome,typed', lines[0]);
check('one row per event (+ header, + trailing newline)', lines.length === 4, j(lines.length));
check('Hebrew survives', csv.includes('להתנתק כדי להתחבר!'));
check('RFC 4180 quoting of comma and quote',
  eventsToCsv([buildRunEvent('answer.wrong', { source: 'server', data: { typed: 'a,"b"' } }, NOW)!]).includes('"a,""b"""'));
check('a formula-looking cell is neutralised (CSV injection)',
  eventsToCsv([buildRunEvent('answer.wrong', { source: 'server', data: { typed: '=HYPERLINK("x")' } }, NOW)!]).includes(`"'=HYPERLINK(""x"")"`));
check('no events: header only', eventsToCsv([]).slice(1) === 'at,type,source,teamId,deviceUid,taskId\r\n');

console.log(`\n${failures === 0 ? 'ALL RUN EVENT TESTS PASSED' : failures + ' FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
