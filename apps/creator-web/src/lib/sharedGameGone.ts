// What a dead share link offers (change: creator-activation-funnel).
//
// 2026-11-08: a new creator deleted their game, reopened its share link, met a bare "not found"
// and left. Every dead reason now carries one action: make a game of your own. It always lands on
// the app root (the dashboard when signed in, the sign in screen when not) and never stores the
// dead token as a "return here after sign in", which would loop the visitor back to this page.
//
// Pure: no React, no router. The copy stays generic on purpose: after a delete the token document
// is gone and the server answers `share-link:not-found`, exactly as for a link that never existed.

export const GONE_REASONS = ['not-found', 'revoked', 'expired'] as const;
export type GoneReason = (typeof GONE_REASONS)[number];

export type GoneAction = {
  href: string;
  /** Which dictionary label to show. */
  label: 'create' | 'signUpAndCreate';
  /** Always false: a dead link is not somewhere to come back to. */
  returnToLink: false;
};

export function goneAction(_reason: GoneReason, signedIn: boolean, baseUrl: string): GoneAction {
  return {
    href: baseUrl || '/',
    label: signedIn ? 'create' : 'signUpAndCreate',
    returnToLink: false,
  };
}
