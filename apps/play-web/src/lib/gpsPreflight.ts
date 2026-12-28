// gps-preflight (race 10.12 debrief #7). Research: web.dev's permission guidance (ask when the
// user expects it, say why first; a refusal is sticky, so recovery means Settings steps, not a
// second prompt) and WebKit's own bugs (Safari can report "prompt" for a denied site, so the
// verdict comes from the real getCurrentPosition answer, never from the Permissions API).
// Pure and total: scripts/test-gps-preflight.ts.

export type GpsPreflightVerdict = 'good' | 'weak' | 'denied' | 'off' | 'timeout' | 'unsupported';
export type GpsPreflightResult = { ok: true; accuracyM?: number } | { ok: false; code: number | 'unsupported' };

/** A fix this precise can prove arrival at a mission (the server's own radius is larger). */
export const GOOD_ACCURACY_M = 50;

export function gpsPreflightVerdict(r: GpsPreflightResult | null | undefined): GpsPreflightVerdict {
  if (!r || typeof r !== 'object') return 'timeout';
  if (r.ok === true) {
    const a = r.accuracyM;
    return typeof a === 'number' && Number.isFinite(a) && a >= 0 && a <= GOOD_ACCURACY_M ? 'good' : 'weak';
  }
  if (r.code === 'unsupported') return 'unsupported';
  if (r.code === 1) return 'denied';
  if (r.code === 2) return 'off';
  return 'timeout';
}

/** Which settings steps to show. An iPad reports itself as a Mac, but has touch points. */
export function gpsHelpPlatform(userAgent: string | null | undefined, maxTouchPoints = 0): 'ios' | 'android' | 'other' {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Macintosh/i.test(ua) && Number(maxTouchPoints) > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

// Asking again (Ahiya, 14.12: show the request again when they want to approve). A script cannot
// force a prompt after a refusal, but it can ask in the cases where the browser WILL show one:
// Chrome re-asks after a prompt that was closed rather than refused, and Safari on iPhone keeps a
// refusal only for the page it was given on, so a reload asks again. An answer that comes back
// faster than a person can read a prompt was the browser refusing on its own.
export const SILENT_REFUSAL_MS = 1500;

export type ReaskStep = 'done' | 'reload' | 'settings';

export function reaskNext(r: { verdict: GpsPreflightVerdict; elapsedMs: number; reloadedAlready: boolean } | null | undefined): ReaskStep {
  if (!r || typeof r !== 'object') return 'settings';
  if (r.verdict === 'off' || r.verdict === 'unsupported') return 'settings';
  if (r.verdict !== 'denied') return 'done';
  const fast = typeof r.elapsedMs === 'number' && Number.isFinite(r.elapsedMs) && r.elapsedMs >= 0 && r.elapsedMs < SILENT_REFUSAL_MS;
  return fast && r.reloadedAlready !== true ? 'reload' : 'settings';
}

/** Back from the phone's settings (the page is visible again): check by itself. */
export function recheckOnReturn(v: GpsPreflightVerdict | null | undefined): boolean {
  return v === 'denied' || v === 'off';
}
