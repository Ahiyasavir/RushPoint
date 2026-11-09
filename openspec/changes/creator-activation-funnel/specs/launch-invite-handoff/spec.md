## ADDED Requirements

### Requirement: A created share link offers the next real step
After a creator creates a share link for a game, the share dialog SHALL offer two actions beside the link: play the game now (test drive) and launch a run with a join code. The dialog SHALL explain in one sentence that a share link shows the game and does not start a run.

#### Scenario: Next step after creating a link
- **WHEN** `createGameShareLink` succeeds in the share dialog
- **THEN** the dialog shows "play it now" and "launch a run" actions and the one-sentence explanation, in the creator's language

#### Scenario: Launch from the dialog
- **WHEN** the creator chooses "launch a run" in the dialog
- **THEN** the same launch path as the Builder's launch button runs, including its readiness and billing checks, and ends in the run console

### Requirement: The run console leads with the invite
While a live run has no team, the run console SHALL show an invite block as its first element: the join code in large type, a QR code, a WhatsApp share action and a copy action. Once at least one team exists the block SHALL shrink to a compact chip that still exposes the code.

#### Scenario: Fresh run on a phone
- **WHEN** a creator opens a just-launched run on a 375x667 viewport
- **THEN** the join code and the share action are visible without scrolling

#### Scenario: First team joined
- **WHEN** the run's first team appears
- **THEN** the invite block compacts to a chip and the code remains one tap away

#### Scenario: Share is cancelled
- **WHEN** the creator dismisses the OS share sheet
- **THEN** no error is shown and the invite block stays as it was
