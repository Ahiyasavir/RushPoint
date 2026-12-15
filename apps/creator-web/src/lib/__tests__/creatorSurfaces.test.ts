import { describe, expect, it } from 'vitest';
import { offeredWizardPaths } from '../newGameWizard';
import { visibleGalleryTags, tagDisplayLabel } from '../galleryTags';
import { formatRunDate, historyRowEmphasis } from '../runHistoryRow';

describe('offeredWizardPaths', () => {
  it('hides the story path when no template can answer it', () => {
    expect(offeredWizardPaths([])).toEqual(['smart_build', 'scratch']);
    expect(offeredWizardPaths([{ groupKey: 'a' }])).toEqual(['smart_build', 'scratch']);
    expect(offeredWizardPaths(null as never)).toEqual(['smart_build', 'scratch']);
  });
  it('offers it once a genre-tagged template exists', () => {
    expect(offeredWizardPaths([{ groupKey: 'a', templateGenre: 'story' }])).toEqual(['smart_build', 'guided', 'scratch']);
  });
});

describe('visibleGalleryTags', () => {
  it('drops internal and test tags, keeps order', () => {
    expect(visibleGalleryTags(['demo', 'עיר', 'qa', 'לילה', 'spy', 'בדיקות', 'דוגמה'])).toEqual(['עיר', 'לילה']);
  });
  it('removes duplicates that only differ in spelling of separators', () => {
    expect(visibleGalleryTags(['כל-מקום', 'כל מקום'])).toEqual(['כל-מקום']);
  });
  it('is total', () => {
    expect(visibleGalleryTags(undefined)).toEqual([]);
    expect(visibleGalleryTags([4 as never, '', 'park'])).toEqual(['park']);
  });
  it('shows a tag without hyphens or underscores', () => {
    expect(tagDisplayLabel('כל-סוגי-המשימות')).toBe('כל סוגי המשימות');
    expect(tagDisplayLabel('team_building')).toBe('team building');
  });
});

describe('formatRunDate', () => {
  const now = Date.parse('2026-12-15T12:00:00');
  const labels = { today: 'היום', yesterday: 'אתמול' };
  it('says today and yesterday in words', () => {
    expect(formatRunDate('2026-12-15T09:30:00', 'he', now, labels)).toMatch(/^היום, 09:30$/);
    expect(formatRunDate('2026-12-14T21:05:00', 'he', now, labels)).toMatch(/^אתמול, 21:05$/);
  });
  it('writes the full month name, and the year only when it is not this year', () => {
    expect(formatRunDate('2026-12-03T10:00:00', 'he', now, labels)).toBe('3 בדצמבר');
    expect(formatRunDate('2025-11-03T10:00:00', 'he', now, labels)).toBe('3 בנובמבר 2025');
    expect(formatRunDate('2026-12-03T10:00:00', 'en', now, { today: 'Today', yesterday: 'Yesterday' })).toBe('December 3');
  });
  it('is total', () => {
    expect(formatRunDate(null, 'he', now, labels)).toBe('');
    expect(formatRunDate('nope', 'he', now, labels)).toBe('');
  });
});

describe('historyRowEmphasis', () => {
  it('only a run being played now gets the primary button', () => {
    expect(historyRowEmphasis('live')).toBe('primary');
    expect(historyRowEmphasis('open')).toBe('quiet');
    expect(historyRowEmphasis('finished')).toBe('quiet');
    expect(historyRowEmphasis(null)).toBe('quiet');
  });
});
