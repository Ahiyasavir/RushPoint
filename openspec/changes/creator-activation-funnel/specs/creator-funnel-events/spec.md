## ADDED Requirements

### Requirement: Funnel events are recorded from a closed set
The system SHALL accept creator funnel events through one authenticated callable, only for event names in the shared `FUNNEL_EVENTS` set, and SHALL record each to the structured API log with the caller's uid taken from the token.

#### Scenario: Known event
- **WHEN** a signed-in creator sends `launch_clicked` with a valid game id
- **THEN** the call succeeds and one structured log line carries the event, the uid and the game id

#### Scenario: Unknown event
- **WHEN** a caller sends a name outside the set
- **THEN** the call is refused with `invalid-argument` and nothing is logged as a funnel event

#### Scenario: Unauthenticated caller
- **WHEN** a caller without a token sends any event
- **THEN** the call is refused

### Requirement: Recording an event never costs a document or a screen
A funnel event SHALL NOT write to Firestore, SHALL carry no free text, and a failure to record SHALL NOT surface to the creator.

#### Scenario: No Firestore writes
- **WHEN** an event is recorded
- **THEN** the per-call operation counter shows zero writes

#### Scenario: Recording fails
- **WHEN** the callable errors or the network is down
- **THEN** the creator sees nothing and the screen behaves as before

#### Scenario: Oversized ids
- **WHEN** an id longer than the bound is sent
- **THEN** the call is refused with `invalid-argument`

### Requirement: The funnel is readable from the log
The events `builder_opened`, `launch_clicked`, `invite_shown`, `join_code_copied`, `join_code_shared`, `share_link_created`, `share_link_copied`, `try_alone_clicked` and `lobby_empty_seen` SHALL each be emitted at the moment the corresponding creator action or view occurs.

#### Scenario: Launch to invite
- **WHEN** a creator launches a run and the console shows the invite block
- **THEN** the log contains `launch_clicked` followed by `invite_shown` for that uid
