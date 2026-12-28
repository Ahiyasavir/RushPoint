// The join code drawn as separate boxes, like a game PIN (overnight-ux P4).
//
// ONE real <input> stays underneath (paste, autofill, backspace and the browser sim all keep
// working on it); the boxes are only a drawing of its value. What is decided here: how many boxes,
// which one is waiting for the next character, and what the answering continue button says when
// the code is not there yet.
//   node --import tsx scripts/test-code-boxes.ts
import { codeBoxes, codeEntryVerdict, JOIN_CODE_BOXES, MIN_JOIN_CODE_LEN } from '../apps/play-web/src/lib/codeBoxes';
import { normalizeJoinCodeInput, MAX_JOIN_CODE_LEN } from '../apps/play-web/src/lib/joinCode';

let failures = 0;
function ok(cond: boolean, label: string, detail = '') {
  if (cond) { console.log(`  ok ${label}`); return; }
  failures += 1;
  console.error(`  FAIL ${label}${detail ? ` :: ${detail}` : ''}`);
}
const chars = (b: ReturnType<typeof codeBoxes>) => b.map((x) => x.char || '_').join('');
const activeAt = (b: ReturnType<typeof codeBoxes>) => b.findIndex((x) => x.active);

console.log('── boxes ──');
ok(JOIN_CODE_BOXES === 6, 'six boxes: a generated code is six characters');
{
  const b = codeBoxes('', true);
  ok(b.length === 6 && chars(b) === '______', 'empty code: six empty boxes', chars(b));
  ok(activeAt(b) === 0, 'empty and focused: the first box waits');
}
{
  const b = codeBoxes('', false);
  ok(activeAt(b) === -1, 'not focused: no box waits');
}
{
  const b = codeBoxes('PLA', true);
  ok(chars(b) === 'PLA___', 'three typed: three filled, three empty', chars(b));
  ok(activeAt(b) === 3, 'the box after the last character waits (auto advance)');
  ok(b.filter((x) => x.filled).length === 3, 'filled flags match');
}
{
  const b = codeBoxes('PLAY01', true);
  ok(b.length === 6 && chars(b) === 'PLAY01', 'full code fills every box');
  ok(activeAt(b) === 5, 'full and focused: the last box keeps the focus mark (backspace edits it)');
}
{
  const b = codeBoxes('PLAY0', true);
  ok(activeAt(b) === 5, 'backspace from full: the waiting box moves back one');
}
{
  const b = codeBoxes('ABCDEFGH', true);
  ok(b.length === 8 && chars(b) === 'ABCDEFGH', 'a longer hand made code grows the row instead of hiding characters', chars(b));
}
{
  const b = codeBoxes('A'.repeat(40), true);
  ok(b.length === MAX_JOIN_CODE_LEN, 'never more boxes than the code cap');
}
{
  const b = codeBoxes(undefined as unknown as string, true);
  ok(b.length === 6 && chars(b) === '______', 'garbage value: six empty boxes');
}

console.log('── paste fills all ──');
{
  const b = codeBoxes(normalizeJoinCodeInput('https://player.rush-point.com/?code=play01'), true);
  ok(chars(b) === 'PLAY01', 'a pasted join link fills every box with the code', chars(b));
}
{
  const b = codeBoxes(normalizeJoinCodeInput('  pl ay-01 '), true);
  ok(chars(b) === 'PLAY01', 'a pasted code with spaces and a dash fills every box', chars(b));
}
{
  const b = codeBoxes(normalizeJoinCodeInput('פךאט01'), true);
  ok(chars(b) === 'PLTY01', 'a Hebrew keyboard is read as its Latin keys', chars(b));
}

console.log('── answering continue ──');
ok(MIN_JOIN_CODE_LEN === 4, 'the shortest code the screen will look up is four characters');
ok(codeEntryVerdict('') === 'empty', 'nothing typed: empty');
ok(codeEntryVerdict('PLA') === 'short', 'three characters: short');
ok(codeEntryVerdict('PLAY') === 'ready', 'four characters: ready');
ok(codeEntryVerdict('PLAY01') === 'ready', 'six characters: ready');
ok(codeEntryVerdict(null as unknown as string) === 'empty', 'garbage: empty');

console.log(`\n${failures === 0 ? 'ALL CODE BOX TESTS PASSED' : failures + ' TEST(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
