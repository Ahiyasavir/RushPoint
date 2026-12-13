// Challenge-a-friend (viral single-task teaser). Pure helpers shared by the
// play-web teaser route and the checkChallengeAnswer callable. The answer key
// is never shipped to the client — matchesTaskAnswer runs server-side only.
import type { Task } from './types';
import { matchAnswerOutcome, UNMATCHED_OUTCOME_ID } from './answerOutcomes';
import { answerTextMatches } from './answerText';

/**
 * Parse a `?challenge=<gameId>:<taskId>` deep-link value into its parts.
 * Splits on the FIRST colon (gameId before, taskId after) so a taskId may not
 * contain a colon, which our nanoid-style ids never do. Returns null for any
 * malformed / empty input so the teaser route can fall through cleanly.
 */
export function parseChallengeParam(
  raw: string | null | undefined,
): { gameId: string; taskId: string } | null {
  if (!raw) return null;
  const idx = raw.indexOf(':');
  if (idx <= 0) return null;
  const gameId = raw.slice(0, idx).trim();
  const taskId = raw.slice(idx + 1).trim();
  if (!gameId || !taskId) return null;
  return { gameId, taskId };
}

/** Build the deep-link param value for a task — inverse of parseChallengeParam. */
export function buildChallengeParam(gameId: string, taskId: string): string {
  return `${gameId}:${taskId}`;
}

/**
 * Case-insensitive answer match for quiz / numeric tasks. Lifted verbatim from
 * the runs module so submitTaskAnswer and checkChallengeAnswer share one source
 * of truth. SERVER-ONLY: never call with a key that reached the client.
 */
export function matchesTaskAnswer(
  task: Pick<Task, 'type' | 'numericAnswer' | 'numericTolerance' | 'answers'>,
  raw: string,
): boolean {
  if (task.type === 'numeric') {
    // Strict parse (wave-h #5): parseFloat is lenient — parseFloat('42abc') === 42,
    // so trailing garbage would grade correct. Number() rejects any non-numeric
    // tail. Trim first so whitespace-padded answers still grade; guard the empty
    // string because Number('') is 0 and would spuriously match numericAnswer:0.
    const t = raw.trim();
    const n = t === '' ? NaN : Number(t);
    if (Number.isNaN(n) || task.numericAnswer == null) return false;
    return Math.abs(n - task.numericAnswer) <= (task.numericTolerance ?? 0);
  }
  // quiz (and any answer-list task): match any accepted answer, leniently (change:
  // lenient-answers): spacing, punctuation, niqqud and final letters do not decide.
  return (task.answers ?? []).some((a) => answerTextMatches(raw, a));
}

/**
 * The teaser's verdict (checkChallengeAnswer). A question graded BY ANSWER (answer-scored-question)
 * has no `answers` list, so matchesTaskAnswer alone called every guess wrong: any NAMED outcome is
 * an answer the creator wrote and counts; the catch-all ("anything else earns N") does not.
 * SERVER-ONLY, like matchesTaskAnswer.
 */
export function challengeVerdict(
  task: Pick<Task, 'type' | 'numericAnswer' | 'numericTolerance' | 'answers' | 'answerOutcomes' | 'unmatchedPoints'>,
  raw: string,
): boolean {
  if (Array.isArray(task.answerOutcomes) && task.answerOutcomes.length > 0) {
    const m = matchAnswerOutcome(task, raw);
    return 'outcomeId' in m && m.outcomeId !== UNMATCHED_OUTCOME_ID;
  }
  return matchesTaskAnswer(task, raw);
}
