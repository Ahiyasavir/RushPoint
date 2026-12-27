/**
 * Reading a game code typed (or pasted) into the home page's code box.
 *
 * A copy of `apps/play-web/src/lib/joinCode.ts`'s `normalizeJoinCodeInput`, kept
 * honest by scripts/test-marketing-join-code.ts. The player app stays the only
 * authority on whether a code exists; this only cleans what we hand it.
 *
 * Dependency free on purpose: the page's client script imports it.
 *
 * Change: landing-home-1227.
 */

/** Generated codes are 6 characters; the headroom covers hand made ones. */
export const MAX_JOIN_CODE_LEN = 12;

const CODE_PARAM_RE = /code=([A-Za-z0-9]+)/i;

/** The Israeli keyboard: each Hebrew letter is the Latin key it sits on. */
const HEBREW_KEYBOARD: Record<string, string> = {
  '/': 'Q', "'": 'W', ק: 'E', ר: 'R', א: 'T', ט: 'Y', ו: 'U', ן: 'I', ם: 'O', פ: 'P',
  ש: 'A', ד: 'S', ג: 'D', כ: 'F', ע: 'G', י: 'H', ח: 'J', ל: 'K', ך: 'L',
  ז: 'Z', ס: 'X', ב: 'C', ה: 'V', נ: 'B', מ: 'N', צ: 'M',
};

export function normalizeJoinCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let s = raw.trim();

  const param = CODE_PARAM_RE.exec(s);
  if (param) {
    s = param[1];
  } else if (s.includes('://')) {
    s = s.slice(s.lastIndexOf('/') + 1);
  } else if (!/\s/.test(s)) {
    s = [...s].map((ch) => HEBREW_KEYBOARD[ch] ?? ch).join('');
  }

  return s.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, MAX_JOIN_CODE_LEN);
}

/** The player app, opened on this code. */
export function playerJoinUrl(playerOrigin: string, raw: string): string {
  const code = normalizeJoinCode(raw);
  return code ? `${playerOrigin}/?code=${encodeURIComponent(code)}` : `${playerOrigin}/`;
}
