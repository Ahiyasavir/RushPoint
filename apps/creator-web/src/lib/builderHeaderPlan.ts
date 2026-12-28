// Which Builder header controls sit on the bar and which live behind the one ⋯ menu
// (overnight UX 15.12). The audit counted about fourteen controls competing on the
// header: a "save" button although autosave is on, "past runs" on a game never run,
// prints, undo, redo and a File menu. The bar now carries the title, the autosave
// status, the test run (secondary) and the launch (the one primary); everything else
// is one menu. Pure and total so the split is decided once and tested.

export type BuilderHeaderAction =
  | 'saveNow' | 'undo' | 'redo' | 'prints' | 'exportFile' | 'importFile' | 'share'
  | 'pastRuns' | 'testRun' | 'quickSetup';

export interface BuilderHeaderPlanInput {
  /** Phone-class viewport (the header collapses harder there). */
  isMobile: boolean;
  /** The game has been played at least once, so past runs have something to show. */
  hasBeenRun: boolean;
  /** The autosave is failing, offline, stalled or slow: the manual save returns. */
  saveNeedsAttention: boolean;
  /** The game carries Quick Setup steps (a phone has no header pill for them). */
  hasQuickSetup: boolean;
}

export interface BuilderHeaderPlan {
  /** Secondary controls rendered on the bar, in order (launch is always there). */
  bar: BuilderHeaderAction[];
  /** Items of the ⋯ menu, in order. */
  menu: BuilderHeaderAction[];
}

export function builderHeaderPlan(input: BuilderHeaderPlanInput): BuilderHeaderPlan {
  const { isMobile, hasBeenRun, saveNeedsAttention, hasQuickSetup } = input;
  const bar: BuilderHeaderAction[] = [];
  const menu: BuilderHeaderAction[] = [];

  // The manual save exists for a save that did not land. While autosave is healthy it
  // is noise next to a status that already says "saved".
  if (saveNeedsAttention) (isMobile ? menu : bar).push('saveNow');

  if (isMobile) {
    menu.push('testRun');
    if (hasQuickSetup) menu.push('quickSetup');
  } else {
    bar.push('testRun');
  }

  menu.push('undo', 'redo', 'prints', 'exportFile', 'importFile', 'share');
  if (hasBeenRun) menu.push('pastRuns');
  return { bar, menu };
}
