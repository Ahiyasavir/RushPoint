// A dead share link offers a way forward (change: creator-activation-funnel).
//
// On 2026-11-08 a new creator deleted their game and then reopened its share link: a bare
// "not found" with nothing to do next, and they left. Every dead reason now carries a primary
// action to make a game of one's own. The copy stays generic: after a delete the token is gone
// and the server cannot tell "deleted" from "never existed", so the page must not claim either.
//   npx tsx scripts/test-shared-game-gone-actions.ts
import { goneAction, GONE_REASONS } from '../apps/creator-web/src/lib/sharedGameGone';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

check('covers the three reasons the page knows', GONE_REASONS.length === 3
  && ['not-found', 'revoked', 'expired'].every((r) => (GONE_REASONS as readonly string[]).includes(r)));

for (const reason of GONE_REASONS) {
  for (const signedIn of [true, false]) {
    const a = goneAction(reason, signedIn, '/');
    check(`${reason}, ${signedIn ? 'signed in' : 'signed out'}: there is a way forward`, !!a && !!a.href, JSON.stringify(a));
    check(`${reason}, ${signedIn ? 'signed in' : 'signed out'}: it lands on the app root (dashboard or sign in), not the dead link`,
      a.href === '/', a.href);
    check(`${reason}, ${signedIn ? 'signed in' : 'signed out'}: it never asks to return to the dead link`, a.returnToLink === false);
  }
}
check('signed out: the label invites signing up', goneAction('not-found', false, '/').label === 'signUpAndCreate');
check('signed in: the label invites creating', goneAction('not-found', true, '/').label === 'create');
check('respects the router base behind the playtest proxy', goneAction('revoked', false, '/creator/').href === '/creator/');
check('an empty base falls back to the root', goneAction('expired', true, '').href === '/');

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall gone action checks passed');
