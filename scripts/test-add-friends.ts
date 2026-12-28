// add-friends-first (race 10.12 debrief #6): adding a teammate's phone must be ONE scan or ONE
// WhatsApp tap, shown big at the top of the waiting screen until the team is complete or someone
// dismisses it. The decisions are pure and total in apps/play-web/src/lib/addFriends.ts.
import {
  addFriendsView, phonesChipInvites, whatsappShareUrl, newcomerNames, phoneTone, PHONE_TONES, addFriendsDismissKey,
} from '../apps/play-web/src/lib/addFriends';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) console.log(`  ok  ${name}`);
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}

const LINK = 'https://player.rush-point.com/?code=ABC123&join=XY7Q2P';
const dev = (uid: string, name?: string) => ({ uid, name, joinedAt: '2026-12-14T08:00:00Z' });

// 1. Shown with a link, hidden without one.
{
  const v = addFriendsView({ team: { id: 't', devices: [dev('t', 'נועה')] } as never, joinLink: LINK, dismissed: false });
  check('shown when there is a link and nobody dismissed it', v.show === true);
  check('lists the phones already in', v.phones.length === 1 && v.phones[0].name === 'נועה' && v.phones[0].initial === 'נ');
  check('unknown team size: no target, no remaining', v.target === null && v.remaining === null);
  const none = addFriendsView({ team: { id: 't' } as never, joinLink: null, dismissed: false });
  check('no link, nothing to show', none.show === false);
}

// 2. Team size known: counts down, and disappears once everyone is in.
{
  const team = { id: 't', memberCount: 4, deviceUids: ['t', 'b'], devices: [dev('t', 'נועה'), dev('b', 'Ben')] } as never;
  const v = addFriendsView({ team, joinLink: LINK, dismissed: false });
  check('target is the team size', v.target === 4);
  check('remaining counts the phones still missing', v.remaining === 2, JSON.stringify(v));
  const full = { id: 't', memberCount: 2, deviceUids: ['t', 'b'], devices: [dev('t'), dev('b')] } as never;
  check('a complete team does not see the card', addFriendsView({ team: full, joinLink: LINK, dismissed: false }).show === false);
}

// 3. Dismissed stays dismissed.
check('dismissed hides it', addFriendsView({ team: { id: 't' } as never, joinLink: LINK, dismissed: true }).show === false);

// 4. A team with no devices array still shows the creator phone, under the team's name.
{
  const v = addFriendsView({ team: { id: 't', displayName: 'Lions' } as never, joinLink: LINK, dismissed: false });
  check('falls back to the team phone', v.phones.length === 1 && v.phones[0].uid === 't' && v.phones[0].name === 'Lions');
}

// 5. Garbage never throws.
{
  let threw = false;
  try {
    addFriendsView({ team: null as never, joinLink: LINK, dismissed: false });
    addFriendsView({ team: { id: 't', devices: [null, 3, { uid: '' }] } as never, joinLink: LINK, dismissed: false });
    newcomerNames(null as never, null as never);
  } catch { threw = true; }
  check('junk input never throws', !threw);
}

// 6. WhatsApp link: the text and the join link together, encoded.
{
  const url = whatsappShareUrl('בואו לשחק איתנו', LINK);
  check('goes to wa.me', url.startsWith('https://wa.me/?text='));
  const text = decodeURIComponent(url.slice('https://wa.me/?text='.length));
  check('carries the text and the link', text.includes('בואו לשחק איתנו') && text.includes(LINK), text);
}

// 7. Newcomers: only phones that were not there before, by name.
{
  const names = newcomerNames(['a'], [dev('a', 'A'), dev('b', 'Ben'), dev('c')]);
  check('names the phones that just joined', names.length === 2 && names[0] === 'Ben' && names[1] === '', JSON.stringify(names));
  check('nothing new, nothing named', newcomerNames(['a', 'b'], [dev('a'), dev('b')]).length === 0);
}

// 8. Tone: deterministic, always one of the static classes (Tailwind sees only static strings).
{
  check('same uid, same tone', phoneTone('abc') === phoneTone('abc'));
  check('tone is from the declared list', PHONE_TONES.includes(phoneTone('zzz')) && PHONE_TONES.includes(phoneTone('')));
  const spread = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(phoneTone));
  check('different phones get different colours', spread.size >= 3);
}

// 9. Dismiss key is per run and team.
check('dismiss key names run and team', addFriendsDismissKey('r1', 't1') === 'rp-add-friends-dismissed:r1:t1');

// 10. During play the header chip INVITES (coloured "+") while phones are missing.
{
  check('size known and short: invite', phonesChipInvites({ id: 't', memberCount: 4, deviceUids: ['t'] } as never) === true);
  check('size known and complete: plain count', phonesChipInvites({ id: 't', memberCount: 2, deviceUids: ['t', 'b'] } as never) === false);
  check('size unknown, one phone: invite', phonesChipInvites({ id: 't' } as never) === true);
  check('size unknown, two phones: plain count', phonesChipInvites({ id: 't', deviceUids: ['t', 'b'] } as never) === false);
  check('junk: invite (fails toward showing the way in)', phonesChipInvites(null as never) === true);
}

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nadd-friends: all passed');
