# Fix plan: the 10.12 race debrief → app changes

Owner: claude2 (laptop), coordinated with UDI 1 (PC), who wrote the debrief with Ahiya on 11.12
(`docs/plans/race-1012/DEBRIEF.md` on the PC; the public summary is the artifact "תחקיר המרוץ למיליון").
Branch: `race-1012-debrief-fixes` (worktree `../Rushpoint-debrief`), cut from `470356f`.

Every code item below is its own OpenSpec change under `openspec/changes/`, built test first
(RED → GREEN → REFACTOR) per `openspec/config.yaml`. An item is done only when the check in the
"Proof" column passes, plus `npm run verify` (and `npm run e2e` where a callable changed).

Debrief action numbers (#) and findings (מN) are kept so every line traces back.

## Wave 1: the four bugs that decided the race (pure logic, server first)

| Change | # | מ | What is wrong today | The fix | Proof |
|---|---|---|---|---|---|
| `routing-spread` | 1 | 1 | `assignTask` sorts by `priorityScore`; every locationless task scores the same (load 1, transit 0, same difficulty), the sort is stable, so EVERY team gets the first task in the list. Same when the team has no fix: `verifyStationCode` routes with `{0,0}`, so every located task caps at 30 min transit and ties too. 14 of 18 city missions were never played. | (a) A per run cumulative counter `run.taskAssignTotals[taskId]` (incremented with `taskCounts`, never decremented) feeds a spread penalty: `-SPREAD_WEIGHT * share of teams that already got this task`. (b) A deterministic per team tie breaker `hash(teamId + taskId) → [0, ε)`, so ties break differently per team but stably for one team. (c) dropped: `{0,0}` is a legal point (the e2e uses it), so the located tie is broken by (a) and (b). Pure helpers in `assignNextTask.ts`, `teamId` threaded through `assignTask`. | `assignNextTask.test.ts`: 10 teams on a stage of 18 locationless tasks, 2 each: no task given to more than 40% of teams; ties differ between two team ids; existing capacity/hot zone tests unchanged. 10 team `simulate-run` shows the spread. |
| `lenient-answers` | 20, 21 | 11 | `verifyStationCode` compares `trim().toLowerCase()` exactly. 38 of 41 tries of "שלוש מילים" were refused (double space, "!", final ".", joined words). A wrong code is a hard "Incorrect code" with no hint. | One shared `normalizeAnswerText` in `packages/shared` (niqqud and cantillation out, punctuation and quotes out incl. ״ ׳ and the maqaf, whitespace collapsed, Hebrew final letters folded, lower case) used by `verifyStationCode`, `matchesTaskAnswer` (quiz) and `normalizeOutcomeText`. A pure `nearMiss(given, expected)` → `{kind: 'wordOrder' } \| {kind: 'word', index} \| null` (same words in another order; or one word within edit distance 2). Wrong code returns `failed-precondition` with `details: {nearMiss}`; play-web shows "כמעט! בדקו את המילה השנייה" / "כמעט! כל המילים נכונות, הסדר לא". A near miss does not count toward `attemptLimit`. Numeric answers untouched. | `scripts/test-answer-normalize.ts`: "להתנתק  כדי להתחבר!", "להתנתק כדי להתחבר.", "להתנתק כדי להתחבר" with niqqud, "להתנתק כדי להתחברר" (near miss, word 3), "כדי להתנתק להתחבר" (word order) all behave; e2e: a padded/punctuated code is accepted; a near miss returns the detail. |
| `timeout-keeps-the-stage` | 3, 16 | 2, 9 | A mission skipped by its own time limit (`skipCause: 'timeLimit'`) does not satisfy `unlockAfterTaskIds`, so the finale's second mission became `unreachable`, the stage closed with 0 and the team got the finish bonus anyway (האלרגיות). | `satisfiesGate` accepts `skipCause: 'timeLimit'` (the team tried and ran out of time; what follows stays playable, the timed-out mission still scores 0). Finish bonus (`stageCompletionBonus` / completion) is granted only when every required task of every stage is `completed`, never when the stage closed by retirement. | `scripts/test-gating.ts`: a timed-out head keeps the chain alive; e2e "the Allergies case": time out `shops`, `slogan` still unlocks; a team whose final stage closed by retirement gets no finish bonus. |
| `expiry-countdown-from-server` | 2 | 2 | `ExpiryCountdown` (`TaskRunner.tsx`) computes `closesAt - Date.now()` on the phone, breaking the "never ship an absolute deadline" rule; phones with drifted clocks showed different times. It also hides itself until the last 10 minutes. | The server ships `activeTaskExpiresInMs` (a duration, like `activeTaskTimeLeftMs`) from `getMyTeamState`; the phone counts it down with the existing `countdownLeftMs`. The mission countdown is always visible while a limit exists. When the remaining time jumps UP (the operator extended it), show "הוארך ב N דקות" once. | `scripts/test-time-limit-countdown.ts`: device clock shifted ±5 min → same display; an upward re-anchor yields the "extended by" notice once. |

## Wave 2: the per run event log (debrief #26, #21, מ15)

Adopt UDI 1's plan as is: `openspec/changes/run-event-log/` (proposal, design, tasks copied from
the PC). Server events (`answer.*` with the typed text and its normalized form from Wave 1,
`arrival.attempt` with distance/accuracy/radius, `task.expired`, `upload.*` with `hasAudio`,
`controller.*`, `routing.waiting`), client events through `logRunEvents`, and a CSV export in the
Run Console. Built after Wave 1 so `answer.wrong` logs the new normalized form.
Proof: after a trial run, every "לא אומת" question in the debrief can be answered from the CSV.

## Wave 3: never stuck on one phone, or on no GPS

| Change | # | מ | The fix | Proof |
|---|---|---|---|---|
| `any-phone-arrives` | 5 | 3 | `reportArrival` and the location ping accept any attached device (drop `requireController` there; the map pin still prefers the controller's fix, a viewer's fix is used when the controller has been silent 60 s). Arrival is a non scoring latch, so this widens nothing that scores. | e2e: controller silent, a second phone reports arrival, it latches. |
| `not-controller-explained` | 23 | 13 | A `permission-denied`/not-controller error on the phone becomes a sheet: "רק הטלפון של [שם] מסמן משימות. להעביר אליכם?" with one tap to `claimController`. | e2e: viewer → claim → completeTask succeeds; UI in preview with 2 tabs. |
| `add-friends-first` | 6 | 3 | Right after joining: a full screen "הוסיפו את החברים" with a big QR of the device join link and the 6 letter code, then the GPS check (below). "דלג" allowed. The same card stays at the top of the team screen until the team has ≥ team size phones or someone dismisses it. | Preview: join on one tab, scan link on a second, both attached. |
| `gps-preflight` | 7 | 4 | Before the start, a GPS check: OK / denied / timeout, with iPhone steps (Settings → Privacy → Location Services → Safari Websites → While Using) as pictures. Result goes to the event log (`client.gps`). | Real iPhone with location off (Ahiya, trial run). |
| `photo-instead-of-gps` | 8 | 4 | When a located mission's arrival keeps failing with no fix for 60 s, offer "שלחו תמונה מהמקום": a photo submission that lands in the console queue as an arrival request; operator approval sets `arrivalByOperator` (already exists). The start photo never requires location. | e2e: no coordinates, photo arrival, operator approves, mission unseals. |
| `time-up-screen` | 29 | 2, 17 | When a mission is skipped on time: a full screen "הזמן נגמר" with "למשימה הבאה" (calls `requestNextTask`) and "כתבו הודעה למטה" (opens HQ chat with the mission prefilled). | Preview with a 1 minute limit; both buttons work. |
| `launch-checks` | 9 | 5, 6 | `launchRun` refuses any task/announcement/finish text containing `[...]` placeholders (with the list of where); warns on `maxConcurrentTeams: 1` in a stage every team passes, and on a located mission whose time limit is under 15 minutes. | `scripts/test-launch-checks.ts`; e2e: a game with `[x]` cannot launch. |
| `video-must-have-sound` | 18 | 10 | Client: after recording or picking a video, read its audio track (WebAudio decode, RMS); no track → "הסרטון בלי קול, צלמו שוב" with "שלחו בכל זאת". Server: the existing probe marks `hasAudio:false` on the submission, the console shows a badge. #19 (why the iPhone fallback loses audio) needs a real iPhone: Ahiya. | Pure RMS test; e2e: a silent upload is flagged. |
| `rules-before-start` | 32 | 17 | A short "חוקי המרוץ" card in the opening, before the first mission: "משימה שלא נעשתה כמו שכתוב תיפסל ותצטרכו לעשות שוב". Creator editable text with that default. | Preview. |

## Wave 4: scoring (needs Ahiya's decision before code)

#14 one speed mechanism (net team time) instead of "bonus vs expected + Z-Score", #15 returned
time (minutes, not points) and an automatic clock stop while a team waits in a station queue,
#17 points by difficulty. These change how winners are decided, so the design goes to Ahiya
first with the 10.12 numbers recomputed under each option.

## B items, after the above
#22 background upload with progress, #24 help button and feedback for teams that did not finish,
#25 "needs attention" in the console (repeated failed answers, silent video), #27 self report
missions with a minimum time or required media. Production items with no code (#4, #10, #11,
#13, #28, #30, #31, #33) stay with Ahiya; #12 (race ops kit in the repo) with UDI 1.

## Order of work and coordination
1. Wave 1 in the order above (each is small, pure first, then e2e).
2. Wave 2 (UDI 1's plan). 3. Wave 3. 4. Wave 4 after Ahiya decides.
Nothing is deployed from this branch without Ahiya. UDI 1 is told before each wave starts and
when each change is green, so two sessions never edit the same files.
