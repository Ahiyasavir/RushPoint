// Overnight UX 15.12: the popular-tag chips leaked internal and test tags (qa, spy, demo,
// בדיקות, סנסנה) into every creator's settings. A declared deny list filters them.
import { describe, it, expect } from 'vitest';
import { isInternalTag, visibleTagSuggestions, INTERNAL_TAG_DENYLIST } from '../tagSuggestions';

describe('isInternalTag', () => {
  it('flags every declared internal tag, case and space insensitive', () => {
    for (const t of ['qa', 'QA', ' spy ', 'demo', 'Demo', 'test', 'בדיקות', 'בדיקה', 'סנסנה', 'e2e']) {
      expect(isInternalTag(t)).toBe(true);
    }
  });
  it('flags compound tags with an internal part', () => {
    expect(isInternalTag('qa-run')).toBe(true);
    expect(isInternalTag('test_game')).toBe(true);
    expect(isInternalTag('demo game')).toBe(true);
  });
  it('keeps real tags', () => {
    for (const t of ['ירושלים', 'משפחות', 'חנוכה', 'outdoor', 'team-building', 'מכל-מקום', 'latest', 'testimony']) {
      expect(isInternalTag(t)).toBe(false);
    }
  });
  it('treats an empty tag as internal (never offer a blank chip)', () => {
    expect(isInternalTag('  ')).toBe(true);
  });
  it('the deny list is declared lower case', () => {
    for (const t of INTERNAL_TAG_DENYLIST) expect(t).toBe(t.toLowerCase().trim());
  });
});

describe('visibleTagSuggestions', () => {
  it('drops internal tags and tags the game already has, keeps order, caps the count', () => {
    const popular = ['qa', 'ירושלים', 'demo', 'Family', 'בדיקות', 'חנוכה', 'סנסנה', 'outdoor'];
    expect(visibleTagSuggestions(popular, ['family'], 2)).toEqual(['ירושלים', 'חנוכה']);
    expect(visibleTagSuggestions(popular, [])).toEqual(['ירושלים', 'Family', 'חנוכה', 'outdoor']);
  });
});
