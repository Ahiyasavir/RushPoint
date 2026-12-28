// The Dashboard game card's inline-vs-overflow action split (change:
// dashboard-card-actions-overflow).
//
// Mirrors the Run Console's `teamRowActions` (lib/runConsoleActions.ts): a small
// inline set plus an overflow, decided by a PURE function so the "which action
// sits where" call is unit testable and no action can ever be silently dropped.
//
// The card keeps ONE primary verb inline (Edit, or Open the live run); Launch, Test run, Run
// history, Publish-or-Unpublish, Share and Delete collapse into the "⋯" overflow,
// Delete last as the destructive one (the same least-to-most-destructive ordering
// TEAM_ROW_OVERFLOW uses). The component maps each id to its existing handler and
// its existing `d.card*` label; this helper owns only the ordering + the
// publish/unpublish visibility decision, never the wiring.

export type DashboardCardActionId =
  | 'edit' | 'openRun' | 'launch' | 'testRun' | 'history' | 'publish' | 'unpublish'
  | 'shareLink' | 'delete';

export interface DashboardCardActions {
  /** ONE primary: ['edit'], or ['openRun'] while a run is live (overnight UX 15.12). */
  inline: DashboardCardActionId[];
  /** [<edit when live>, launch, testRun, history, <publish|unpublish>, shareLink, delete], delete last. */
  overflow: DashboardCardActionId[];
}

/**
 * The card's inline-vs-overflow split. Pure and total: publish vs unpublish is
 * resolved from the game's visibility, delete is always the final (destructive)
 * overflow entry, and a null or malformed game yields the publish variant rather
 * than throwing.
 */
export function dashboardCardActions(
  game: { visibility?: string } | null | undefined,
  opts?: { live?: boolean },
): DashboardCardActions {
  const live = opts?.live === true;
  const isPublic =
    typeof game === 'object' && game !== null && (game as { visibility?: unknown }).visibility === 'public';
  const publishToggle: DashboardCardActionId = isPublic ? 'unpublish' : 'publish';
  return {
    inline: live ? ['openRun'] : ['edit'],
    // ONE share verb, and it is the read-only link to the game itself
    // (change: game-share-link). It replaced the public promo link, which was
    // the wrong thing behind a button called "share": that URL only works once
    // the game is PUBLISHED, and on a published game with instant play it drops
    // the reader into a solo demo run instead of showing them the game. Sharing
    // must not depend on publishing — that is the whole point of the link.
    // One primary per card (overnight UX 15.12): Launch was an orange twin of
    // Edit, with an external-link arrow it did not deserve. It leads the menu now.
    overflow: [...(live ? ['edit' as const] : []), 'launch', 'testRun', 'history', publishToggle, 'shareLink', 'delete'],
  };
}
