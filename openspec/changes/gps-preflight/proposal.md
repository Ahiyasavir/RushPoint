# gps-preflight (race 10.12 debrief #7)

## Why
On 10.12 teams found out their phone gave no location only at the first located mission, with the clock running.

## What
- `getMyTeamState` sends `game.usesLocation` (`gameUsesLocation`, packages/shared/src/locationUse.ts): true when a playable mission has a place or the game has a safe zone. Before the start no mission is handed out, so the phone cannot tell on its own.
- The waiting screen shows `GpsCheckCard` only for such games: why first, then a "check location" button (getCurrentPosition, 12 s, high accuracy).
- Verdicts (`lib/gpsPreflight.ts`): good (accuracy within 50 m), weak, denied, off, timeout, unsupported. A refusal shows the settings steps for the phone in hand (iPhone, Android, other), because a browser never asks twice.
- The verdict comes from the real fix, never the Permissions API (Safari can report "prompt" for a refused site).
- Each check is logged as `client.gps` with `phase: 'preflight'`. A good result is remembered per run, so a reload shows one green line.
- Asking again (Ahiya, 14.12): a refusal first offers "ask for location again". A browser that refuses with no prompt (answer within `SILENT_REFUSAL_MS`) gets ONE reload that asks the moment the page is back, which is what makes Safari on iPhone ask again; a second refusal, or one the person chose, shows the settings steps. Back from settings (the page visible again) the check runs by itself. The same card appears under a sealed mission whose arrival could not get a location, and a good answer retries the arrival. Pure parts: `reaskNext`, `recheckOnReturn` (`scripts/test-gps-preflight.ts`).

## Research
web.dev permission best practices (explain, then ask when expected; recovery is Settings), Apple developer forums (two iOS layers: Location Services, then Safari Websites).
