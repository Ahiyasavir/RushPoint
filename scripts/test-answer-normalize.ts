// Pure tests for lenient text answers (change: lenient-answers; race 10.12 debrief מ11, #20).
// On 10.12, 38 of 41 tries at the "three words" station were refused although most teams knew the
// sentence: the server compared trim().toLowerCase() exactly, so a double space, a "!", a final "."
// or a joined word failed. Run by scripts/run-unit-tests.mjs via `npm test`. No emulator.
import { normalizeAnswerText, answerTextMatches, answerNearMiss } from '@rushpoint/shared';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  ✗ ${msg}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const SLOGAN = 'להתנתק כדי להתחבר';

// ── normalizeAnswerText ──────────────────────────────────────────────────────
ok(normalizeAnswerText('  להתנתק   כדי  להתחבר ') === 'להתנתק כדי להתחבר', 'whitespace trimmed and collapsed');
ok(normalizeAnswerText('להתנתק כדי להתחבר!') === 'להתנתק כדי להתחבר', 'trailing ! removed');
ok(normalizeAnswerText('להתנתק, כדי להתחבר.') === 'להתנתק כדי להתחבר', 'comma and period removed');
ok(normalizeAnswerText('"להתנתק כדי להתחבר"') === 'להתנתק כדי להתחבר', 'straight quotes removed');
ok(normalizeAnswerText('״להתנתק כדי להתחבר״') === 'להתנתק כדי להתחבר', 'Hebrew gershayim removed');
ok(normalizeAnswerText('לְהִתְנַתֵּק כְּדֵי לְהִתְחַבֵּר') === 'להתנתק כדי להתחבר', 'niqqud removed');
ok(normalizeAnswerText('להתנתק־כדי־להתחבר') === 'להתנתק כדי להתחבר', 'maqaf becomes a space, not a join');
ok(normalizeAnswerText('Rush-Point') === 'rush point', 'hyphen becomes a space, lower case');
ok(normalizeAnswerText('שלום') === normalizeAnswerText('שלומ'), 'final mem folded');
ok(normalizeAnswerText('ארץ') === normalizeAnswerText('ארצ'), 'final tsadi folded');
ok(normalizeAnswerText('') === '', 'empty stays empty');
ok(normalizeAnswerText(undefined as unknown as string) === '', 'non string is empty (total)');
ok(normalizeAnswerText('42') === '42', 'digits kept');

// ── answerTextMatches ────────────────────────────────────────────────────────
for (const typed of [
  'להתנתק  כדי להתחבר!', 'להתנתק כדי להתחבר.', ' להתנתק כדי להתחבר ', 'להתנתק כדי להתחבר 🙂',
  'לְהִתְנַתֵּק כְּדֵי לְהִתְחַבֵּר', 'להתנתק כדילהתחבר', 'להתנתקכדילהתחבר',
]) ok(answerTextMatches(typed, SLOGAN), `accepted: "${typed}"`);
for (const typed of ['כדי להתנתק להתחבר', 'להתנתק כדי', 'להתחבר', 'להתנתק כדי להתחברר', '', '!!!']) {
  ok(!answerTextMatches(typed, SLOGAN), `refused: "${typed}"`);
}
ok(!answerTextMatches('anything', ''), 'an empty key never matches');
ok(!answerTextMatches('', ''), 'empty vs empty never matches');
ok(answerTextMatches(' !!! ', '!!!'), 'never stricter than before: a symbols-only key still matches itself');
ok(answerTextMatches('ABC123', 'abc123'), 'never stricter than before: case');

// ── answerNearMiss ───────────────────────────────────────────────────────────
ok(eq(answerNearMiss('כדי להתנתק להתחבר', SLOGAN), { kind: 'wordOrder' }), 'same words, other order');
ok(eq(answerNearMiss('להתנתק כדי להתחברר', SLOGAN), { kind: 'word', index: 3 }), 'third word one letter off');
ok(eq(answerNearMiss('להתנטק כדי להתחבר', SLOGAN), { kind: 'word', index: 1 }), 'first word one letter off');
ok(eq(answerNearMiss('להתנתק כדי', SLOGAN), { kind: 'missingWord' }), 'one word missing');
ok(eq(answerNearMiss('להתנתק כדי להתחבר עכשיו', SLOGAN), { kind: 'extraWord' }), 'one word too many');
ok(answerNearMiss('שלום עולם', SLOGAN) === null, 'unrelated answer is no near miss');
ok(answerNearMiss('לצאת כדי לנשום', SLOGAN) === null, 'two words wrong is no near miss');
ok(answerNearMiss(SLOGAN, SLOGAN) === null, 'a correct answer is not a near miss');
ok(answerNearMiss('', SLOGAN) === null, 'empty is no near miss');
ok(answerNearMiss('אב', 'אבג') === null, 'one short word: a near miss must not hand over a 3 letter code');
ok(eq(answerNearMiss('jerusalm', 'jerusalem'), { kind: 'word', index: 1 }), 'single long word one letter off');

console.log(`test-answer-normalize: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
