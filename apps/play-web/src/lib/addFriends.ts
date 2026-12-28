// add-friends-first (race 10.12 debrief #6). Teams raced on one phone because adding the others
// sat in a collapsed panel. Researched against Spotify Jam (one Invite screen: QR first, then a
// share link, nothing to type), Kahoot (the QR stays big on the lobby while people join) and
// Goosechase (game code + team name + passcode: the friction to avoid). So: one card at the top
// of the waiting screen, a big QR, a WhatsApp button, the phones already in as coloured circles,
// and it leaves once the team is complete or someone taps "everyone is in".
// Pure and total; scripts/test-add-friends.ts.
import { teamAttendance } from '@rushpoint/shared';

/** Static class strings, so Tailwind emits them. Dark enough for white initials (AA). */
export const PHONE_TONES: readonly string[] = [
  'bg-[#7E22CE]', 'bg-[#BE185D]', 'bg-[#0F766E]', 'bg-[#C2410C]', 'bg-[#1D4ED8]', 'bg-[#15803D]',
];

export interface FriendPhone { uid: string; name: string; initial: string; tone: string }
export interface AddFriendsView {
  show: boolean;
  phones: FriendPhone[];
  /** The team's declared size, or null when the game never asked. */
  target: number | null;
  /** Phones still missing, or null when the size is unknown. */
  remaining: number | null;
}

interface DeviceLike { uid?: unknown; name?: unknown }
interface TeamLike { id?: unknown; displayName?: unknown; devices?: unknown; deviceUids?: unknown; memberCount?: unknown }

export function phoneTone(uid: string): string {
  let h = 0;
  const s = typeof uid === 'string' ? uid : '';
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PHONE_TONES[h % PHONE_TONES.length];
}

function phonesOf(team: TeamLike): FriendPhone[] {
  const raw: unknown[] = Array.isArray(team.devices) && team.devices.length > 0
    ? team.devices
    : (typeof team.id === 'string' && team.id ? [{ uid: team.id, name: team.displayName }] : []);
  const out: FriendPhone[] = [];
  for (const d of raw) {
    if (!d || typeof d !== 'object') continue;
    const { uid, name } = d as DeviceLike;
    if (typeof uid !== 'string' || !uid) continue;
    const n = typeof name === 'string' ? name.trim() : '';
    out.push({ uid, name: n, initial: n ? Array.from(n)[0].toUpperCase() : '', tone: phoneTone(uid) });
  }
  return out;
}

export function addFriendsView(input: { team: TeamLike | null | undefined; joinLink: string | null; dismissed: boolean }): AddFriendsView {
  const team: TeamLike = input?.team && typeof input.team === 'object' ? input.team : {};
  const phones = phonesOf(team);
  let target: number | null = null;
  let remaining: number | null = null;
  try {
    const a = teamAttendance(team as never);
    target = a.declared;
    remaining = a.missing;
  } catch { /* unknown size: fail open, keep showing */ }
  const complete = remaining !== null && remaining <= 0;
  const show = typeof input?.joinLink === 'string' && input.joinLink !== '' && input.dismissed !== true && !complete;
  return { show, phones, target, remaining };
}

/** Opens WhatsApp with the message and the join link, the way Israeli teams actually share. */
export function whatsappShareUrl(text: string, link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`;
}

/** Names of phones that were not in `prevUids` (empty string for an unnamed phone). */
export function newcomerNames(prevUids: readonly string[] | null | undefined, devices: unknown): string[] {
  const prev = new Set(Array.isArray(prevUids) ? prevUids : []);
  if (!Array.isArray(devices)) return [];
  const out: string[] = [];
  for (const d of devices) {
    if (!d || typeof d !== 'object') continue;
    const { uid, name } = d as DeviceLike;
    if (typeof uid !== 'string' || !uid || prev.has(uid)) continue;
    out.push(typeof name === 'string' ? name.trim() : '');
  }
  return out;
}

export function addFriendsDismissKey(runId: string, teamId: string): string {
  return `rp-add-friends-dismissed:${runId}:${teamId}`;
}

/**
 * Should the game header's phones chip INVITE (a coloured "+", opening the big card) rather than
 * just count? Yes while phones are missing; with an unknown team size, while there is only one.
 * Fails toward inviting: a wrong "invite" costs a colour, a wrong "count" hides the way in.
 */
export function phonesChipInvites(team: TeamLike | null | undefined): boolean {
  if (!team || typeof team !== 'object') return true;
  try {
    const a = teamAttendance(team as never);
    if (a.declared !== null) return a.short;
    return a.attached <= 1;
  } catch {
    return true;
  }
}
