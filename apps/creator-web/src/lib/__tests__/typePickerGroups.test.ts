// The mission-type picker shows the four most common kinds big, the rest behind
// "more kinds" (change: overnight-ux-2026-12-15). Pure verdict, tested first.
import { describe, it, expect } from 'vitest';
import { typePickerGroups, PRIMARY_TASK_TYPES } from '../typePickerGroups';
import { TYPE_PICKER_ORDER } from '../wizardLogic';

describe('typePickerGroups', () => {
  it('shows exactly four primary kinds, photo and quiz among them', () => {
    expect(PRIMARY_TASK_TYPES).toHaveLength(4);
    expect(PRIMARY_TASK_TYPES).toContain('photo');
    expect(PRIMARY_TASK_TYPES).toContain('quiz');
  });
  it('covers every kind exactly once across primary and more', () => {
    const g = typePickerGroups('photo');
    const all = [...g.primary, ...g.more];
    expect(all).toHaveLength(TYPE_PICKER_ORDER.length);
    expect(new Set(all)).toEqual(new Set(TYPE_PICKER_ORDER));
  });
  it('keeps "more" folded while the chosen kind is a primary one', () => {
    expect(typePickerGroups('quiz').moreOpen).toBe(false);
  });
  it('opens "more" when the chosen kind lives there, so the selection is never hidden', () => {
    expect(typePickerGroups('geofence').moreOpen).toBe(true);
    expect(typePickerGroups('survey').moreOpen).toBe(true);
  });
  it('fails open on an unknown kind (shows everything rather than hide the selection)', () => {
    expect(typePickerGroups('bogus' as never).moreOpen).toBe(true);
  });
});
