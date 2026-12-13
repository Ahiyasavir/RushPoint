// "Almost!" for a refused station code (change: lenient-answers; race 10.12 debrief מ11).
// verifyStationCode attaches `details.nearMiss` when the answer is a word or an order away. This
// reads that structured detail only (never the message text) and validates it, so a malformed or
// future kind falls back to the plain "wrong code". Pure and total; scripts/test-near-miss-copy.ts.
import type { AnswerNearMiss } from '@rushpoint/shared';

export function nearMissFromError(e: unknown): AnswerNearMiss | null {
  if (!e || typeof e !== 'object') return null;
  const nm = (e as { details?: { nearMiss?: unknown } }).details?.nearMiss;
  if (!nm || typeof nm !== 'object') return null;
  const kind = (nm as { kind?: unknown }).kind;
  if (kind === 'wordOrder' || kind === 'missingWord' || kind === 'extraWord') return { kind };
  if (kind === 'word') {
    const index = (nm as { index?: unknown }).index;
    return typeof index === 'number' && Number.isInteger(index) && index >= 1 && index <= 50 ? { kind, index } : null;
  }
  return null;
}
