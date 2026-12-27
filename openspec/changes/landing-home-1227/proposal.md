## Why

The marketing home page was written for one reader (someone building a game) and offered the other
three very little. The audience has widened: people who already hold a game code, companies looking
for a team day, and people who want to join the community. None of them had a clear way in.

## What Changes

- **A code box in the first screen.** Type or paste a code (or a whole player link) and go straight to
  `player.rush-point.com/?code=…`. It is a plain GET form, so it works without JavaScript.
- **The climb, on the first screen.** Three tiny missions (a riddle, spelling the summit, lighting
  two flags) whose top is the community invite. A direct join link is always under it, so the game
  never locks the invite, and without script the card is a title and that link.
- **Two visible paths** next to it: company team day and build a game.
- **A WhatsApp community section** ("ביחד לפסגה"). The invite link is one constant,
  `WHATSAPP_COMMUNITY_URL` in `apps/marketing/src/utils/i18n.ts`. If it is emptied or is not a
  `https://chat.whatsapp.com/` link, the buttons ask for the link by mail instead.
- **A company team day section** with a small request builder. It sends through the existing
  `submitContactMessage` callable; no backend change.
- **A contact section on the home page**, sharing one form component with the contact page.
- **A station bar** that follows the reader down the page as a race: progress, the current station,
  and shortcuts to code, community, team day and contact.
- **A shorter page on a phone**: features scroll sideways, the planner and FAQ answers are folded,
  the doors and story strip are compact.

## Impact

- `apps/marketing` only, plus one new test (`scripts/test-marketing-join-code.ts`).
- No server code, no rules, no new dependency.
- Content schema: `homePages` gains a required `landing` object and loses `secondaryAction` and
  `ideasAction`. Both language files and the CMS config are updated together.

## Needs the owner's confirmation

- The community wording. It promises only what the group list shows: updates, and groups for
  development, marketing and companies.
- The team day wording, including the line offering a first pilot. It names no price, no client and
  no testimonial.
