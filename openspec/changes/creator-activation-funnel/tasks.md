## 1. Shared contract and funnel callable (RED first)

- [x] 1.1 Write failing `scripts/test-funnel-events.ts`: closed enum, unknown name rejected, id length bound, no free-text field; run it and confirm it fails because `FUNNEL_EVENTS` does not exist
- [x] 1.2 Add `FUNNEL_EVENTS`, `FunnelEvent` and a validator to `packages/shared/src` (export from the barrel) until 1.1 is green
- [x] 1.3 Add failing assertions to `scripts/e2e-verify.mjs`: valid event ok, unknown event `invalid-argument`, no token refused, over-long id refused, zero Firestore writes (op counter)
- [x] 1.4 Implement `recordFunnelEvent` in `functions/src/admin/index.ts` (loggedCallable, auth marker, small per-uid rate budget, log only), re-export from `functions/src/index.ts`, declare it in the hardening lists
- [x] 1.5 Add the typed wrapper in `apps/creator-web/src/services/calls.ts` and `lib/funnelEvents.ts` (fire and forget, swallows errors)
- [x] 1.6 Refactor: confirm `test-callable-hardening` and the e2e coverage guard are green with the new callable

## 2. Run console invite block

- [x] 2.1 Write failing `scripts/test-run-console-invite-plan.ts`: invite pinned first at zero teams, compact at one or more, present for every live run
- [x] 2.2 Add the `invite` panel to `lib/runConsoleLayout.ts` and `lib/runConsolePanelMeta.ts` (icon, title, help, empty copy) until 2.1 is green
- [x] 2.3 Build the invite component in `RunConsolePage.tsx` (large code, QR, WhatsApp share via the existing share ladder, copy); all copy in `i18n.ts` HE and EN, plural Hebrew voice
- [x] 2.4 Preview at 375x667: code and share action visible without scrolling; compacts after the first team joins
- [x] 2.5 Emit `invite_shown`, `join_code_copied`, `join_code_shared`

## 3. Empty lobby and try it alone

- [x] 3.1 Extend the plan test, failing first: the empty state is part of the plan when teams are zero
- [x] 3.2 Render the waiting state in the teams panel (code, one sentence, "try it alone") with no new polling
- [x] 3.3 Extract the Builder's test-drive hand-off (popup plus same-tab fallback) into a shared helper and use it from both places
- [x] 3.4 Emit `lobby_empty_seen` and `try_alone_clicked`; preview the popup-allowed and popup-blocked paths

## 4. Share versus launch clarity

- [x] 4.1 Add the one-sentence explanation and the two next-step actions to `ShareLinkDialog.tsx` through host callbacks (no launch logic inside the dialog)
- [x] 4.2 Wire the callbacks in `DashboardPage.tsx` and `BuilderPage.tsx` to the existing launch and test-drive paths
- [x] 4.3 Emit `share_link_created`, `share_link_copied`, `launch_clicked`, `builder_opened`
- [x] 4.4 Preview: share a game, take each action, land in the right place

## 5. Dead share link

- [x] 5.1 Write failing `scripts/test-shared-game-gone-actions.ts`: every `gone` reason yields a way forward
- [x] 5.2 Add the "create your own game" action to the `gone` state of `SharedGamePage.tsx` (generic copy preserved); verify a signed-out visitor reaches the landing or login screen

## 6. Gates

- [x] 6.1 Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run creator:build`, `npm run e2e` and `npm run i18n:check:strict`, redirecting to a file and reading the real exit codes; all green with zero new PART B findings
- [ ] 6.2 After deploy, read the API log for one cohort and confirm the funnel events appear; answer the two open questions in design.md
