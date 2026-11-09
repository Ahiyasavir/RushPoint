## ADDED Requirements

### Requirement: A dead share link offers a way forward
When a share link does not resolve (not found, revoked or expired), the shared-game page SHALL keep its existing reason text and SHALL add a primary action to create a game of one's own.

#### Scenario: Link to a deleted game
- **WHEN** a visitor opens a share link whose game was deleted
- **THEN** the page shows the not-found text and a "create your own game" action

#### Scenario: Revoked or expired link
- **WHEN** the link is revoked or expired
- **THEN** the page shows the matching reason text and the same action

#### Scenario: Signed-out visitor
- **WHEN** the visitor is not signed in and takes the action
- **THEN** they reach the creator sign-in or landing screen and not an error

### Requirement: The page does not claim why a link is dead
The page SHALL NOT claim the game was deleted unless the server said so, and no server change SHALL retain a deleted game's token to enable that claim.

#### Scenario: Generic copy
- **WHEN** the server answers `share-link:not-found`
- **THEN** the copy does not state who removed the game or when
