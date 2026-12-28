// Failure-surfacing decisions, extracted from the components so they can be
// tested (change: play-no-silent-failures). play-web has no component test
// runner, so anything left inside a .tsx can only be eyeballed — these four
// pure functions are covered by scripts/test-failure-visibility.ts.
//
// HARD RULE for every classifier here: read the rejection's `code` ONLY, never
// its free-form `message`. Classifying by message text is how an untranslated
// server string ("Missing or insufficient permissions") ends up rendered to a
// Hebrew-speaking volunteer. No code ⇒ 'generic' ⇒ localized fallback copy.

import { isDailyQuotaRejection, staffRefusal } from '@rushpoint/shared';

// ─── 1. Task-card message tone ───────────────────────────────────────────────
// TaskRunner's single `msg` sink carries BOTH progress ("Uploading photo…") and
// rejections ("Too far, 120m away") and used to render them in identical neutral
// grey. The tone travels with the text so the two can never be confused again.
// 'wrong' is a WRONG ANSWER (race 10.12 debrief, player feel): not a failure of the app, so it
// is drawn as a bold pill right under the inputs, where the player is looking, instead of a
// small red line at the bottom of the card.
export type MessageTone = 'error' | 'progress' | 'wrong';

export interface TaskMessage {
  text: string;
  tone: MessageTone;
  /** A second line under a wrong answer: how many tries are left, when that applies. */
  detail?: string;
  /** A step that was accepted: the line carries a drawn check (it used to append a glyph). */
  good?: boolean;
}

/** Static Tailwind class string for a task-card message of this tone. */
export function taskMessageClass(tone: MessageTone): string {
  if (tone === 'wrong') {
    return 'mt-3 mx-auto flex w-fit max-w-full items-start gap-2 rounded-2xl border-2 border-rp-alert bg-rp-alert/10 px-4 py-2 text-sm font-bold text-ink-alert';
  }
  return tone === 'error'
    ? 'text-center text-sm mt-3 font-medium text-rp-alert'
    : 'text-center text-sm mt-3 text-zinc-300';
}

// ─── 2. Staff-console rejections ─────────────────────────────────────────────
export type StaffFailureKey =
  | 'sessionExpired'
  | 'signedInAsPlayer'
  | 'notFound'
  | 'rateLimited'
  | 'dailyCapacity'
  | 'offline'
  | 'notAllowed'
  | 'removedTitle'
  | 'generic';

export interface StaffFailure {
  /** Key into `t.staff` — the copy the volunteer actually reads. */
  key: StaffFailureKey;
  /**
   * The staff custom token is no longer accepted, so nothing on this screen can
   * succeed again. The console offers a button back to the PIN screen; it never
   * signs the volunteer out on its own.
   */
  sessionExpired: boolean;
}

/**
 * Read a Firebase/HttpsError `code` off an unknown rejection, stripping the
 * `functions/` prefix. Returns '' when there is no usable code — which is the
 * signal to fall back to generic localized copy rather than echo anything.
 */
function bareCode(e: unknown): string {
  if (!e || typeof e !== 'object') return '';
  const raw = (e as { code?: unknown }).code;
  if (typeof raw !== 'string') return '';
  return raw.replace(/^functions\//, '');
}

/**
 * Who is signed in on this browser right now. Firebase keeps ONE user per origin, shared by every
 * tab, so joining the game as a player in another tab replaces the staff identity here too (issue
 * #16, 2026-10-05). Optional: without it an identity refusal reads as an expired session, as before.
 */
export interface StaffIdentityHint {
  signedInAsPlayer?: boolean;
}

export function classifyStaffError(e: unknown, hint: StaffIdentityHint = {}): StaffFailure {
  // Before the code switch: the daily-quota refusal arrives AS a
  // `resource-exhausted`, so the switch would tell a volunteer to "wait a moment"
  // during an outage that lasts until the quota resets. Structured marker only.
  if (isDailyQuotaRejection(e)) return { key: 'dailyCapacity', sessionExpired: false };
  // Also before the switch (change: staff-capabilities): both arrive as `permission-denied`, which
  // the switch reads as an expired session. A marshal whose code lacks a permission would then be
  // sent to the PIN screen, where the same code is refused again. Structured marker only.
  const refusal = staffRefusal(e);
  if (refusal === 'missing') return { key: 'notAllowed', sessionExpired: false };
  if (refusal === 'removed') return { key: 'removedTitle', sessionExpired: false };
  switch (bareCode(e)) {
    // Firestore/Functions emit these only for a genuinely rejected identity, not
    // for a transient hiccup — so mapping them to "session expired" is safe.
    case 'permission-denied':
    case 'unauthenticated':
      // Same way back to the sign-in screen either way, but the player case names the cause, so the
      // volunteer knows retyping the code here will hold only once the other tab stops playing.
      return { key: hint.signedInAsPlayer ? 'signedInAsPlayer' : 'sessionExpired', sessionExpired: true };
    case 'not-found':
      return { key: 'notFound', sessionExpired: false };
    case 'resource-exhausted':
      return { key: 'rateLimited', sessionExpired: false };
    case 'unavailable':
    case 'deadline-exceeded':
      return { key: 'offline', sessionExpired: false };
    default:
      return { key: 'generic', sessionExpired: false };
  }
}

// ─── 3. Staff announcement payload ───────────────────────────────────────────
export interface AnnouncementPayload {
  message: string;
  messageHe?: string;
}

/**
 * Build the `pushAnnouncement` payload from the composer's two fields, or null
 * when there is nothing to send.
 *
 * The load-bearing case is HEBREW ONLY. Participants render
 * `lang === 'he' && messageHe ? messageHe : message` (LiveOps.tsx), so shipping
 * a Hebrew-only announcement with an empty `message` would show an EMPTY bubble
 * to every English-language participant. We duplicate the Hebrew into `message`
 * instead: the callable contract is unchanged (`message` stays a non-empty
 * string) and everyone sees the text the volunteer meant to broadcast.
 */
export function announcementPayload(en: string, he: string): AnnouncementPayload | null {
  const e = (en ?? '').trim();
  const h = (he ?? '').trim();
  if (!e && !h) return null;
  if (!e) return { message: h, messageHe: h };
  if (!h) return { message: e };
  return { message: e, messageHe: h };
}

// ─── 4. Routing-wait retry reveal ────────────────────────────────────────────
const ROUTING_RETRY_AFTER_MS = 12_000;

/**
 * Should the "finding your next task" card show its retry button yet?
 * Hidden for the first ~12s (routing normally lands well inside that), then
 * revealed. Once the player has retried at least once the option stays visible
 * immediately, so a second retry never costs another 12s wait.
 */
export function shouldOfferRetry(waitedMs: number, attempt: number): boolean {
  if (attempt > 0) return true;
  if (!Number.isFinite(waitedMs)) return false;
  return waitedMs >= ROUTING_RETRY_AFTER_MS;
}
