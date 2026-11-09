## Why

On 2026-11-08 four brand-new creators signed up, all on phones, and none got a single player into a run. The API log (read-only, per user) shows where each one stopped:

- two built a game, made a **share link** (`createGameShareLink`), opened it themselves, and never called `launchRun` (one then deleted the game and reopened the dead link: `share-link:not-found`);
- one launched a run 36 s after creating the game, then went back to editing (8 `updateGame`) without ever opening the run's lobby (`listRunTeams` never called);
- one launched in 69 s, opened the run console, and polled an empty lobby for ~3.5 min before leaving. Zero errors from the server for any of them.

The platform's value starts only when a second person is in a run. Today the creator is not led there. The funnel is `built game → launched run → players arrived`, and 0 of 4 got past the second step to the third.

## What Changes

- "Share game" and "launch a run" are told apart in the UI. Right after a share link is created, the dialog offers the next real step: *play it now* / *launch a run with a join code*.
- After `launchRun` the creator lands on a run console whose first thing is the **invite**: a big join code, a QR, a one-tap WhatsApp share, a copy button. Nothing about the invite is hidden below the fold on a phone.
- An empty lobby is a **waiting state with a job**: the code stays visible, and a "try it alone" button starts a test drive (the existing `testDrive` launch) so the creator sees the player side in under a minute.
- A share link whose game was deleted shows a friendly page with a "create your own game" action instead of a bare not-found.
- Creator-funnel events are logged server-side (builder opened, launch clicked, invite shown, join code copied/shared, share link created/copied, try-alone clicked) so the next cohort can be read from the log without guessing.

## Capabilities

### New Capabilities
- `launch-invite-handoff`: share-vs-launch wording and the post-share / post-launch next-step prompts, and the invite block at the top of the run console.
- `empty-lobby-guidance`: the waiting state of a run with no teams and the "try it alone" action.
- `dead-share-link-recovery`: what a visitor sees on a share link that no longer resolves.
- `creator-funnel-events`: a closed set of funnel events recorded to the API log.

### Modified Capabilities
<!-- none: the existing specs (accurate-launch-welcome, share-branding) are not changed in requirement; this adds beside them -->

## Impact

- **creator-web**: `components/ShareLinkDialog.tsx`, `pages/RunConsolePage.tsx` (+ `lib/runConsoleLayout.ts` plan), `pages/SharedGamePage.tsx`, `pages/BuilderPage.tsx` / `pages/DashboardPage.tsx` (event calls only), `i18n.ts` (HE + EN), new `lib/funnelEvents.ts`.
- **functions**: ONE new callable `recordFunnelEvent` (authenticated, closed event enum, rate limited, writes only to the structured log, no Firestore write). Typed wrapper in `services/calls.ts`, e2e coverage in `scripts/e2e-verify.mjs`.
- **shared types**: `FUNNEL_EVENTS` const + type in `packages/shared`.
- **rules / indexes / env**: none.
- Surfaces touched: shared types, one callable, creator-web. play-web is NOT touched.

## Non-goals

- No change to scoring, routing, run lifecycle, or what `launchRun` does or costs.
- No new Firestore collection, no analytics vendor, no session recording.
- No player-side (play-web) changes; the one anonymous join seen at 19:04 is investigated separately, not fixed here.
- No automated e-mails to creators. Outreach stays a manual, human-approved action.
