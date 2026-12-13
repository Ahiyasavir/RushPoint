# Proposal: lenient-answers

## Why
Race 10.12 debrief (מ11, actions #20, #21): 41 tries to type the "three words" sentence, 38 refused;
one team tried 24 times, another ran out of time knowing the answer. `verifyStationCode` compared
`trim().toLowerCase()` exactly, so a double space, "!", a final ".", a joined word or a final letter
failed, and the phone only said "wrong code".

## What changes
- `packages/shared/src/answerText.ts`: `normalizeAnswerText` (niqqud out, maqaf/hyphen → space,
  punctuation and emoji out, final letters folded, whitespace collapsed, lower case),
  `answerTextMatches` (normalized equal, or equal ignoring spaces; never stricter than the old
  compare), `answerNearMiss` (`wordOrder`, `word` + 1-based index, `missingWord`, `extraWord`; a word
  under 4 letters is never "almost", so a short code is not handed over).
- Used by `verifyStationCode`, `matchesTaskAnswer` (quiz) and `normalizeOutcomeText` (outcomes).
- A refused station code carries `details.nearMiss`; a near miss does not spend an attempt.
- play-web shows "כמעט! בדקו את המילה השנייה" (and the order / missing / extra variants).

## Non-goals
Numeric answers unchanged. Logging the typed text is the run-event-log change (Wave 2).
