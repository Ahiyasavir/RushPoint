// Overnight UX 15.12: the Builder header carries ONE primary action (launch), one secondary
// (test run) and a quiet autosave status. Everything else lives in one ⋯ menu.
import { describe, it, expect } from 'vitest';
import { builderHeaderPlan } from '../builderHeaderPlan';

const base = { isMobile: false, hasBeenRun: false, saveNeedsAttention: false, hasQuickSetup: false };

describe('builderHeaderPlan', () => {
  it('desktop at rest: only the test run sits on the bar, no save button', () => {
    const p = builderHeaderPlan(base);
    expect(p.bar).toEqual(['testRun']);
    expect(p.bar).not.toContain('saveNow');
    expect(p.menu).toEqual(['undo', 'redo', 'prints', 'exportFile', 'importFile', 'share']);
  });

  it('past runs appear only once the game has been run', () => {
    expect(builderHeaderPlan(base).menu).not.toContain('pastRuns');
    expect(builderHeaderPlan({ ...base, hasBeenRun: true }).menu).toContain('pastRuns');
  });

  it('a save that needs attention brings the save button back to the bar', () => {
    const p = builderHeaderPlan({ ...base, saveNeedsAttention: true });
    expect(p.bar[0]).toBe('saveNow');
    expect(p.menu).not.toContain('saveNow');
  });

  it('phone: nothing secondary on the bar, test run and quick setup in the menu', () => {
    const p = builderHeaderPlan({ ...base, isMobile: true, hasQuickSetup: true });
    expect(p.bar).toEqual([]);
    expect(p.menu).toContain('testRun');
    expect(p.menu).toContain('quickSetup');
    expect(p.menu).not.toContain('saveNow');
  });

  it('phone with a failing save: save is the first menu item', () => {
    const p = builderHeaderPlan({ ...base, isMobile: true, saveNeedsAttention: true });
    expect(p.menu[0]).toBe('saveNow');
  });

  it('desktop never lists quick setup in the menu (the header pill owns it)', () => {
    expect(builderHeaderPlan({ ...base, hasQuickSetup: true }).menu).not.toContain('quickSetup');
  });

  it('no action is offered twice', () => {
    for (const isMobile of [true, false]) for (const hasBeenRun of [true, false]) for (const s of [true, false]) {
      const p = builderHeaderPlan({ isMobile, hasBeenRun, saveNeedsAttention: s, hasQuickSetup: true });
      const all = [...p.bar, ...p.menu];
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
