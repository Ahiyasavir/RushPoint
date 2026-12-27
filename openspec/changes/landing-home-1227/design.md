## Decisions

- **Three short missions won over two other hooks.** A hidden code scattered down the page would be
  finished by almost nobody and hides content; a mock chat would look like members who do not exist.
  The missions start with one tap on the first screen and show what the product does. No timer, no
  timeout, and the invite is one tap away without playing.
- **The structure tests stay true.** The folded blocks are still on the page, in the same order
  relative to the playable mission; they are inside `<details>`, not removed.

- **Fonts stay as `packages/brand/tokens.mjs` declares them** (Rubik, Assistant, JetBrains Mono).
  They are what the site and the apps ship, and both Rubik and Assistant cover Hebrew.
- **The code normalizer is copied, not imported.** The marketing site does not depend on play-web.
  `scripts/test-marketing-join-code.ts` runs both normalizers on the same inputs so they cannot drift.
- **The request builder reuses the contact callable.** The choices are written into the message body,
  so the owner reads one mail and no new endpoint or schema exists to secure.
- **No scroll-jacking and no timers.** The race theme is a progress bar and station badges. Every
  animation sits behind `prefers-reduced-motion: no-preference`.
- **FAQ is native `<details>`**, and the planner is folded the same way, so both work without script.

## Known limits

- On a throttled phone the largest paint is the hero headline and it waits for the display web font.
  The live page did the same before this change. `Layout.astro` deliberately preloads only the body
  face; changing that is a separate decision.
- The forms were exercised against a mocked API, not the live callable.
