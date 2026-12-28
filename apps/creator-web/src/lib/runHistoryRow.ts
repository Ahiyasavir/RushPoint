// Run history row decisions (overnight UX 15.12): a natural date and one loud
// button per screen, not one per row.
import type { RunHistoryBadge } from './runHistoryBadge';

const DAY_MS = 24 * 3600_000;

function dayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * "היום, 18:30" / "אתמול, 21:05" / "3 בדצמבר" / "3 בנובמבר 2025". Formatted in the
 * APP language, not the browser's: a Hebrew page on an English browser printed
 * English months, and the short Hebrew month ("בדצמ׳") read backwards beside the
 * year in a right to left row.
 */
export function formatRunDate(
  iso: string | null | undefined, lang: 'he' | 'en', now: number,
  labels: { today: string; yesterday: string },
): string {
  if (typeof iso !== 'string') return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const locale = lang === 'en' ? 'en-US' : 'he-IL';
  const days = Math.round((dayStart(now) - dayStart(ms)) / DAY_MS);
  if (days === 0 || days === 1) {
    const time = new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${days === 0 ? labels.today : labels.yesterday}, ${time}`;
  }
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return new Date(ms).toLocaleDateString(locale, {
    day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Only a run being played right now earns the primary button. */
export function historyRowEmphasis(badge: RunHistoryBadge | null | undefined): 'primary' | 'quiet' {
  return badge === 'live' ? 'primary' : 'quiet';
}
