# Overnight UX pass, 14.12 to 15.12 07:00

Ahiya: the player screen (mainly) and the creator console should be as comfortable, simple,
pleasant and engaging as possible, using principles that make people want to stay and feel at
home. Research first, then a large plan, then implementation and verification.

## Research (14.12, three parallel agents, reports summarised here)
- Method for AI-built UI (frontend-design skill, impeccable, axe, Playwright): brief before pixels,
  tokens only, screenshot critique loop with a fixed rubric (one primary action obvious in one
  second, one accent, spacing rhythm), stress content, a restraint pass, automated probes.
- Engagement psychology, ethical (users are minors): self determination theory (competence,
  autonomy, relatedness) is what makes games pull; goal gradient and endowed progress (Kivetz,
  Nunes and Dreze); Doherty threshold (feedback under 400 ms); peak end rule; Jakob's law
  (Kahoot PIN, Instagram stories, Duolingo path). Avoid with minors: cross day streaks, fake
  urgency, guilt copy, random rewards tied to points, public last place, feeds after the game,
  pushes outside a live run (ICO Children's Code standard 13).
- Tooling: axe-core 4 installed OUTSIDE the repo (C:/Users/Public/rp-ux-tools, dev only, nothing
  ships) plus uxcheck.cjs: axe WCAG 2.2 AA, tap targets under 44 px, clipped and offscreen text,
  text under 12 px, horizontal scroll. The repo's own gates stay the authority.

## Player (play-web)
P1 Peak on a right answer: one full width green moment with the points (+N), a short vibration
   and the existing sound, then the next mission. The header must not jump to the next mission
   before the card leaves. (Doherty, peak end)
P2 Goal gradient progress: the progress label counts what is LEFT ("עוד 3 משימות לסיום"), and the
   last one says so ("משימה אחרונה!"). (goal gradient)
P3 Press feedback on every button: a slight squash on press (scale 0.97, 120 ms), no layout
   change, reduced motion respected. (microinteractions, tap feedback under 100 ms)
P4 Join code as separate boxes, like a Kahoot PIN: auto advance, paste fills all, backspace goes
   back, one accessible input underneath. (Jakob's law)
P5 Arrival moment: when a sealed mission opens, "הגעתם!" with a pulse and a vibration before the
   mission text. (anticipation)
P6 New mission entrance: the card arrives with a short reveal (fade and rise, 240 ms). (curiosity)
P7 Lobby head start: the waiting screen shows the team's progress already started ("נרשמתם ✓")
   and how many teams are already in (real count only). (endowed progress, social proof)
P8 Finish as the peak and the end: the rank lands with a celebration, the podium reveals third,
   second, first when there is one. (peak end)
P9 Photo mission states its reward and its waiting state plainly ("+150 אחרי אישור", "נשלח,
   מחכים לאישור"). (competence, no silence)

### From Ahiya's sources (Hooked: trigger, action, reward, investment; fast first win)
P10 Trigger inside the run, social pull: when the published board moves, a friendly one line
    toast ("עקפתם את האריות!" / "האריות עקפו אתכם, 12 נקודות מכם"). Only during a live run,
    only with a published board, never "last place". (FOMO within the event, friendly competition)
P11 Varied reward: the celebration line on a right answer varies ("יש!", "בול!", "אלופים!",
    "מדויק!"), streak lines grow. A content surprise, never random POINTS. (variable reward)
P12 Investment: the team's own name and colour appear on its own row and finish card; what the
    team made (photos) is on the finish recap. (investment)
P13 Fast first win: the demo starts in one tap from the join screen and the first mission is an
    easy one; no form before value. (instant wow)
Kept out on purpose (players are minors, ICO standard 13): pushes outside a live run, cross day
streaks, fake urgency, guilt copy. For CREATORS (adults) the external trigger is fair: the
post run recap and the "run it again" button, and the existing event reminders.

## Creator (creator-web)
Items are filled in from the creator screenshot audit (C1..Cn below), ranked by impact for a
non technical teacher: time to first playable game, defaults, undo over confirm, visible
autosave, empty states that act, milestone celebrations once each.

## How each item is built
- Logic in a pure helper with a scripts/test-*.ts written first and seen failing.
- Copy through t.*, Hebrew plural voice, no dashes, no stock emoji, counts at one.
- Layout verified at 375x812 (phone) and, for creator, 1440x900, through screenshots plus uxcheck.
- Safety controls (SOS, time up, held, offline) are never covered or moved.

## Gates at the end
turbo typecheck lint, unit lane, i18n strict, creator:build, play:build, bundle:budget, e2e with
RUSHPOINT_EMULATOR_PORT_OFFSET=1000. Nothing is pushed, deployed or committed without Ahiya.

## Progress log
- 23:50 research done, tool installed, plan written.
- 00:10 P4 P8 P12 P13 (join, finish) done; P2 P3 P7 P10 P12 (play screen, lobby, board) done; finish stat contrast fixed (ink value, accent edge). Waiting: TaskRunner agent (P1 P5 P6 P9 P11), creator audit.
- 00:30 Ahiya asked to add time pressure and notifications outside the game. Part A (REAL urgency: last minute of a mission countdown turns urgent, "N points behind you" from the published board, run end warning when a real end exists) is built tonight after the TaskRunner agent finishes (it owns the countdown files). Part B (Web Push) needs keys Ahiya creates and his choice of messages: spec in openspec/changes/player-notifications-and-real-urgency/proposal.md. Four creator agents launched (console, builder header/settings, mission editor/map, dashboard/wizard/gallery).
- 01:12 usage limit hit 00:40 to 01:10, all five agents stopped mid work; resumed from where they stopped. Mailbox re-armed.
- 01:20 P1 P5 P6 P9 P11 done (mission peak banner, arrival veil, card reveal, photo reward on fixed-points games only, cheerStreak at one). Launched real-urgency agent (Part A + stage overlay after the peak + header label clip).
- 01:35 Run Console done: join code hero with QR, one primary action (runConsoleEmphasis), no 'N כרטיסים', end run as outline button, quiet sound line.
- 01:45 Builder done: header diet (one primary, ⋯ menu, words on badges), stage ⋯ delete, 'שלב הסיום', no map for locationless preview, settings two cards + plain names + advanced, internal tag filter. Open: TaskWizard tags should use visibleTagSuggestions; ready banner duplicates pill.
- 02:00 Dashboard/wizard/gallery/history done: one primary per card, dock pill in header, RTL arrows, fixed wizard height, story path hidden when empty, gallery add to game, wallet redirect, Hebrew dates, recap + run again, first run milestone. Auditor's count mismatch NOT reproduced.
- 02:15 Mission editor done: Hebrew units + difficulty words, 4 big types + more, quiz toggle, RTL arrows, phone tab labels, map opens local street view + refuses country-zoom pins; fixed Builder crash on a mission without coordinates.
- 02:50 real urgency done (last minute red, one buzz at 10 s, close race line from published board; run end warning NOT built: no run end reaches the phone). Overlay waits for the peak. Gates: typecheck/lint/shared+creator tests, unit lane 453, i18n strict, all builds, bundle (budget 266k to 268k, noted), base all 0; functions vitest only the 23 known disk-full upload tests. Fixed: count-at-one declarations, quick-setup-flow source test after header diet. e2e running.
- 03:20 e2e ALL PASS 152/152 after stopping the dev stack (first run died on machine memory, heap OOM, no product check failed). Morning doc docs/OVERNIGHT-UX-2026-12-15.md written.
- 03:55 small polish: Advanced accordion rows min 44px (dense 36px). Ready banner kept on purpose: it carries a first timer sentence the pill does not. Gates for it: tap targets, brand classes, creator typecheck 0.
