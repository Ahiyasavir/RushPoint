// Lenient comparison for typed text answers (change: lenient-answers).
//
// Race 10.12 (debrief מ11): 38 of 41 tries at the "three words" station were refused, most of
// them by teams that knew the sentence. The server compared trim().toLowerCase() exactly, so a
// double space, a "!", a final ".", a joined word or a final letter failed, and the phone only
// said "wrong code". This module is the one place that decides "is this the same text", used by
// station codes, quiz answers and answer outcomes. Numeric answers do not come through here.
//
// SERVER-ONLY for comparisons: never call with a key that reached the client. Pure and total.

const NIQQUD = /[֑-ֽֿ-ׇ]/g;          // niqqud + cantillation (not the maqaf)
const JOINERS = /[־\-‐-―_/\\]/g;           // maqaf, hyphens, dashes, slashes → space
const NOT_WORD = /[^\p{L}\p{N}\s]/gu;                    // punctuation, quotes, emoji → gone
const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

/** Text as it is compared: no niqqud or punctuation, final letters folded, one space, lower case. */
export function normalizeAnswerText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFC')
    .replace(NIQQUD, '')
    .replace(JOINERS, ' ')
    .replace(NOT_WORD, '')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same answer: equal after normalizing, or equal once spaces are ignored ("כדילהתחבר"). */
export function answerTextMatches(given: unknown, expected: unknown): boolean {
  // Never stricter than the comparison it replaced: what trim().toLowerCase() accepted, this
  // accepts too (a key made only of symbols normalizes to '' and would otherwise never match).
  if (typeof given === 'string' && typeof expected === 'string' && expected.trim() !== ''
    && given.trim().toLowerCase() === expected.trim().toLowerCase()) return true;
  const g = normalizeAnswerText(given);
  const e = normalizeAnswerText(expected);
  if (!g || !e) return false;
  return g === e || g.replace(/ /g, '') === e.replace(/ /g, '');
}

export type AnswerNearMiss =
  | { kind: 'wordOrder' }               // every word right, the order is not
  | { kind: 'word'; index: number }     // one word (1-based) is a letter or two off
  | { kind: 'missingWord' }             // one word is missing, the rest are right and in order
  | { kind: 'extraWord' };              // one word too many, the rest are right and in order

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

// How far off a single word may be and still be "almost". A word under 4 letters never is: a near
// miss on a short code would hand the code over.
function closeWord(given: string, expected: string): boolean {
  if (expected.length < 4) return false;
  const d = editDistance(given, expected);
  return d > 0 && d <= (expected.length >= 7 ? 2 : 1);
}

/** a with exactly one element removed equals b, in order. */
function oneRemoved(longer: string[], shorter: string[]): boolean {
  if (longer.length !== shorter.length + 1) return false;
  for (let skip = 0; skip < longer.length; skip++) {
    if (longer.every((w, i) => i === skip || w === shorter[i < skip ? i : i - 1])) return true;
  }
  return false;
}

/**
 * Why a WRONG answer is almost right, or null. Says which word, never what it should be. Only for
 * text answers; a correct or empty answer is never a near miss. Pure and total.
 */
export function answerNearMiss(given: unknown, expected: unknown): AnswerNearMiss | null {
  if (answerTextMatches(given, expected)) return null;
  const g = normalizeAnswerText(given).split(' ').filter(Boolean);
  const e = normalizeAnswerText(expected).split(' ').filter(Boolean);
  if (g.length === 0 || e.length === 0) return null;

  if (g.length === e.length) {
    if (e.length > 1 && [...g].sort().join(' ') === [...e].sort().join(' ')) return { kind: 'wordOrder' };
    const off = e.map((w, i) => (w === g[i] ? -1 : i)).filter((i) => i >= 0);
    if (off.length === 1 && closeWord(g[off[0]], e[off[0]])) return { kind: 'word', index: off[0] + 1 };
    return null;
  }
  if (e.length >= 2 && oneRemoved(e, g)) return { kind: 'missingWord' };
  if (oneRemoved(g, e)) return { kind: 'extraWord' };
  return null;
}
