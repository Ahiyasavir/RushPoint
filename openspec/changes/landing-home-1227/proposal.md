## Why

The marketing home page was written for one reader (someone building a game) and offered the other
three very little. The audience has widened: people who already hold a game code, companies looking
for a team day, and people who want to join the community. None of them had a clear way in.

## What Changes

- **A code box in the first screen.** Type or paste a code (or a whole player link) and go straight to
  `player.rush-point.com/?code=…`. It is a plain GET form, so it works without JavaScript.
- **The community, on the first screen.** RushPoint Live, the WhatsApp community of the people who
  race in Jerusalem: a big green join button, and under it three tiny missions that end at the same
  invite. A slim band asks once more after the playable mission, and again at the finish line.
- **Two visible paths** next to it: company team day and play a mission.
- The invite link is one constant, `WHATSAPP_COMMUNITY_URL` in `apps/marketing/src/utils/i18n.ts`.
- **A company team day section** with a small request builder. It sends through the existing
  `submitContactMessage` callable; no backend change.
- **A contact section on the home page**, sharing one form component with the contact page.
- **A station bar** that follows the reader down the page as a race: progress, the current station,
  and shortcuts to code, community, team day and contact.
- **A shorter page.** The occasion picker is gone (the four doors already ask that), and "how it
  works", "what the system does", the mission ideas and the station planner are one folded section
  under a single build button. FAQ answers are folded.
- **Order:** code and community, team days, contact, then everything for the curious.

## Impact

- `apps/marketing` only, plus one new test (`scripts/test-marketing-join-code.ts`).
- No server code, no rules, no new dependency.
- Content schema: `homePages` gains a required `landing` object and loses `secondaryAction` and
  `ideasAction`. Both language files and the CMS config are updated together.

## Needs the owner's confirmation

- That the RushPoint Live community is meant to be joined by strangers from a public page.
- The community wording. It promises nothing beyond joining.
- The team day wording, including the line offering a first pilot. It names no price, no client and
  no testimonial.
