## ADDED Requirements

### Requirement: An empty run explains what to do
When a live run has zero teams, the teams area of the run console SHALL show a waiting state containing the join code, one sentence telling the creator to send it to players who join on their phones, and a "try it alone" action. It SHALL NOT render a blank list.

#### Scenario: No teams yet
- **WHEN** the run console renders with zero teams
- **THEN** the waiting state with code, instruction and "try it alone" is shown instead of an empty list

#### Scenario: A team arrives
- **WHEN** the first team joins
- **THEN** the waiting state is replaced by the team list without a page reload

### Requirement: Try it alone uses the existing test drive
The "try it alone" action SHALL open the player experience for the same game through the existing test-drive launch, and SHALL NOT create a team or any run document by itself.

#### Scenario: Popup allowed
- **WHEN** the creator taps "try it alone" and the browser allows the new tab
- **THEN** the test drive opens in a new tab and the console tab stays on the run

#### Scenario: Popup blocked
- **WHEN** the browser blocks the new tab
- **THEN** the test drive opens in the current tab so the button still does what it says

#### Scenario: No extra reads
- **WHEN** the waiting state is shown
- **THEN** it adds no polling or Firestore reads beyond what the console already performs
