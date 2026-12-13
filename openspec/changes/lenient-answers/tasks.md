# Tasks: lenient-answers

## 1. RED
- [x] 1.1 `scripts/test-answer-normalize.ts` (the 10.12 variants, never-stricter, near-miss kinds,
  short code guard). Failed: module missing.
- [x] 1.2 `scripts/test-near-miss-copy.ts` for the phone's reader of `details.nearMiss`. Failed: module missing.
- [x] 1.3 e2e: "ZIOM" refused with `nearMiss {word, 1}`; "  zion! " accepted for key "ZION".

## 2. GREEN
- [x] 2.1 `answerText.ts` + barrel; quiz and outcome matching use it.
- [x] 2.2 `verifyStationCode`: lenient compare, `details.nearMiss`, no attempt spent on a near miss.
- [x] 2.3 play-web `lib/nearMissCopy.ts`, TaskRunner message, he/en strings.

## 3. Verify
- [x] 3.1 41 + 10 pure assertions, outcome and challenge suites, functions vitest, play-web typecheck, i18n:check.
- [ ] 3.2 `npm run e2e` (with the rest of Wave 1).
