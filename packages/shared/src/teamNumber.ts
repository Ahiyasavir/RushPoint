// A team's number in the race (change: jaffa-race-fixes). Teams pick their own names, and over a
// radio "team number one" and "the team called 1" are the same words. The number is given by the
// server when play starts, in join order, and never changes after that. Pure and total.

export interface NumberedTeam { id: string; joinedAt?: string | null; teamNumber?: unknown }

/** The stored number when it is a real one (a positive whole number), else null. */
export function teamNumberOf(team: { teamNumber?: unknown } | null | undefined): number | null {
  const n = team?.teamNumber;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}

/** One past the highest number already given. */
export function nextTeamNumber(teams: readonly { teamNumber?: unknown }[]): number {
  return teams.reduce((max, t) => Math.max(max, teamNumberOf(t) ?? 0), 0) + 1;
}

/** Numbers for the teams starting now. `all` is every team of the run, so numbers never repeat. */
export function assignTeamNumbers(all: readonly NumberedTeam[], startingIds: readonly string[]): Record<string, number> {
  const starting = new Set(startingIds);
  const out: Record<string, number> = {};
  let next = nextTeamNumber(all);
  // Unknown join time sorts last; ids break ties so a double press gives the same answer.
  const key = (t: NumberedTeam) => t.joinedAt || '\uffff';
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const t of [...all].sort((a, b) => cmp(key(a), key(b)) || cmp(a.id, b.id))) {
    if (starting.has(t.id) && teamNumberOf(t) === null) out[t.id] = next++;
  }
  return out;
}

const PREFIX = /^(?:קבוצה|קבוצת|צוות|מספר|team|group|number|no\.?|#)\s*/i;
const NUMBER_WORDS = new Set([
  'אחד', 'אחת', 'שתיים', 'שניים', 'שלוש', 'שלושה', 'ארבע', 'ארבעה', 'חמש', 'חמישה', 'שש', 'שישה',
  'שבע', 'שבעה', 'שמונה', 'תשע', 'תשעה', 'עשר', 'עשרה',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
]);

/** "1", "מספר אחד", "קבוצה 3": a name that will be confused with the team numbers. */
export function isNumberOnlyName(name: string | null | undefined): boolean {
  let rest = (name ?? '').trim();
  for (let i = 0; i < 3 && PREFIX.test(rest); i++) rest = rest.replace(PREFIX, '');
  return /^\d+$/.test(rest) || NUMBER_WORDS.has(rest.toLowerCase());
}
