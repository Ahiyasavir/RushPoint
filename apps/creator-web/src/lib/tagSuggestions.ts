// Popular-tag suggestions without the platform's own internal and test tags
// (overnight UX 15.12). `loadPopularTags` ranks the tags of every published game,
// and the platform's own QA and demo games are published too, so "qa", "spy",
// "demo" and "בדיקות" were offered to every creator as recommended tags.
//
// The list is DECLARED, never inferred: a tag is hidden when it, or one of its
// parts split on a hyphen, underscore or space, is on this list.

export const INTERNAL_TAG_DENYLIST: readonly string[] = [
  // English internal and test words
  'qa', 'test', 'tests', 'testing', 'demo', 'spy', 'dev', 'debug', 'internal',
  'e2e', 'seed', 'sample', 'tmp', 'temp', 'staging', 'sandbox', 'playtest',
  // Hebrew
  'בדיקה', 'בדיקות', 'טסט', 'טסטים', 'דמו', 'ניסיון', 'ניסוי', 'דוגמה', 'דוגמא',
  // Internal game names
  'סנסנה', 'sansana',
];

const DENY = new Set(INTERNAL_TAG_DENYLIST);

export function isInternalTag(tag: string): boolean {
  const norm = (tag ?? '').trim().toLowerCase();
  if (norm === '') return true;
  if (DENY.has(norm)) return true;
  return norm.split(/[-_\s]+/).some((part) => DENY.has(part));
}

/** The chips to offer: popular order kept, internal tags and tags already on the game dropped. */
export function visibleTagSuggestions(popular: readonly string[], have: readonly string[], max = 12): string[] {
  const owned = new Set(have.map((t) => t.trim().toLowerCase()));
  return popular
    .filter((t) => !isInternalTag(t) && !owned.has(t.trim().toLowerCase()))
    .slice(0, max);
}
