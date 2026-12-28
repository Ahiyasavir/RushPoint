// Which tags the Gallery shows, and how (overnight UX 15.12). The platform's own
// QA and demo games are published, so "qa", "spy", "demo" and "בדיקות" sat in the
// popular-tags row and on cards. The deny-list itself is the Builder's
// (`lib/tagSuggestions.ts`): one list, so the two surfaces cannot drift.
import { isInternalTag } from './tagSuggestions';

/** A tag as a person reads it: separators become spaces. */
export function tagDisplayLabel(tag: string): string {
  return String(tag ?? '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The tags to show, in order: no internal tags, no blanks, no spelling twins. */
export function visibleGalleryTags(tags: readonly unknown[] | null | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    if (typeof t !== 'string' || !t.trim() || isInternalTag(t)) continue;
    const key = tagDisplayLabel(t).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}
