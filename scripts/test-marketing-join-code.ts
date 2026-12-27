/**
 * The code box on the marketing home page must read a code the same way the
 * player app does, or a code that works in the app is rejected (or silently
 * changed) on the page that sends people there.
 *
 * Change: landing-home-1227.
 *
 * The site cannot import the player app's module (it pulls @rushpoint/shared and
 * the app's own build), so it carries a small copy and THIS compares the two on
 * the inputs a phone and a group chat actually produce.
 *
 *   npx tsx scripts/test-marketing-join-code.ts
 */
import { normalizeJoinCodeInput as playNormalize } from '../apps/play-web/src/lib/joinCode';
import { normalizeJoinCode, playerJoinUrl, MAX_JOIN_CODE_LEN } from '../apps/marketing/src/utils/joinCode';

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = ''): void {
  checks += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` :: ${detail}` : ''}`);
}

const INPUTS: unknown[] = [
  'abc234',
  '  ab c2 34 ',
  'AB-C234',
  'https://player.rush-point.com/?code=EH3L25',
  'https://player.rush-point.com/?code=eh3l25&join=ABCD',
  'https://example.com/EH3L25',
  'קי3ך25',
  'הקוד שלכם: EH3L25',
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  '‏EH3L25‎',
  '',
  null,
  undefined,
  42,
];

for (const input of INPUTS) {
  const ours = normalizeJoinCode(input);
  const theirs = playNormalize(input);
  check(`same as the player app for ${JSON.stringify(input) ?? String(input)}`, ours === theirs, `${ours} vs ${theirs}`);
}

check('the cap matches', MAX_JOIN_CODE_LEN === 12, String(MAX_JOIN_CODE_LEN));
check(
  'a code becomes a ?code= link on the player app',
  playerJoinUrl('https://player.rush-point.com', 'eh3l25') === 'https://player.rush-point.com/?code=EH3L25',
  playerJoinUrl('https://player.rush-point.com', 'eh3l25'),
);
check(
  'an empty code goes to the plain join screen',
  playerJoinUrl('https://player.rush-point.com', '  ') === 'https://player.rush-point.com/',
  playerJoinUrl('https://player.rush-point.com', '  '),
);

console.log('');
if (failures > 0) {
  console.log(`MARKETING JOIN CODE TESTS FAILED :: ${failures} of ${checks}`);
  process.exit(1);
}
console.log(`ALL MARKETING JOIN CODE TESTS PASSED :: ${checks} checks`);
