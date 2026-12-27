// Share a game by link, without publishing it (change: game-share-link).
//
// The creator's half of the feature: mint a link, see what it allows and how
// often it has been opened, and turn it off. Everything here is one round trip to
// a callable — the collection behind it is closed to clients in both directions.
//
// Deliberately NOT the existing ShareSheet: that one shares a PUBLIC promo URL
// and offers to publish the game, which is the exact thing this flow exists to
// avoid. It does borrow the same three affordances (QR, copy, native share),
// because a link people send from a phone needs all three.
import { useEffect, useRef, useState } from 'react';
import { usePlanGate } from './PlanSheet';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import type { GameShareLink, ShareLinkRefusal } from '@rushpoint/shared';
import { Button, Spinner } from './ui';
import { useT } from './LanguageContext';
import { dialog } from './dialog';
import { toast } from './toast';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useModalDismiss } from '../hooks/useModalDismiss';
import {
  createGameShareLink, listGameShareLinks, revokeGameShareLink, updateGameShareLink,
} from '../services/calls';
import { sharedGamePath } from '../lib/publicCreatorPath';
import { TAP_TARGET } from '../lib/interaction';
import { trackFunnel } from '../lib/funnelEvents';

type LinkRow = GameShareLink & { refusal?: ShareLinkRefusal | null };

/** The absolute URL a recipient opens. Built from the app's own origin + base. */
export function shareLinkUrl(token: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${window.location.origin}${base}${sharedGamePath(token)}`;
}

const EXPIRY_CHOICES = [0, 7, 30, 90] as const;

// creator-activation-funnel (2026-11-08): two of four new creators made a share link, opened it
// themselves and never launched a run, because a share link SHOWS the game and nothing said so.
// Once a link exists the dialog names the difference and offers the two real next steps. The
// host page owns both actions; this dialog never imports launch logic.
export default function ShareLinkDialog({ gameId, gameTitle, onClose, onPlayNow, onLaunchRun }: {
  gameId: string;
  gameTitle: string;
  onClose: () => void;
  /** Test drive the game (the host's existing path). */
  onPlayNow?: () => void;
  /** Launch a real run with a join code (the host's existing launch path, with its checks). */
  onLaunchRun?: () => void;
}) {
  const t = useT();
  const s = t.share;
  const planGate = usePlanGate();
  // Community games stay in their account: the two doors that move one are not offered (the server holds them too).
  const mayMove = planGate.plan?.canMoveGames !== false;
  const [links, setLinks] = useState<LinkRow[] | null>(null);
  const [allowCopy, setAllowCopy] = useState(true);
  const [revealAnswers, setRevealAnswers] = useState(false);
  // Starting a run WRITES into this creator's own account, so unlike the other
  // two switches it is off until they turn it on, and the server refuses on
  // absence rather than on falsity (shareLinkLaunchRefusal).
  const [allowLaunch, setAllowLaunch] = useState(false);
  const [expiresInDays, setExpiresInDays] = useState<number>(0);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [qr, setQr] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState(false);
  // On a phone the dialog has scrolled down to the create button by now; bring the next step back
  // into view so it is seen, not just rendered above the fold.
  const nextStepRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (justCreated) nextStepRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [justCreated]);
  useModalDismiss(onClose);

  async function reload() {
    const { links } = await listGameShareLinks({ gameId });
    setLinks(links);
  }

  useEffect(() => {
    void reload().catch(() => setLinks([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  useEffect(() => {
    if (!qrFor) { setQr(''); return; }
    QRCode.toDataURL(shareLinkUrl(qrFor), { margin: 1, width: 220 }).then(setQr).catch(() => setQr(''));
  }, [qrFor]);

  // In-flight guarded (the same reason ShareSheet guards publish): two clicks in
  // one React batch would mint two links.
  const create = useAsyncAction(async () => {
    try {
      await createGameShareLink({
        gameId,
        allowCopy: allowCopy && mayMove,
        revealAnswers,
        allowLaunch: allowLaunch && mayMove,
        ...(expiresInDays > 0 ? { expiresInDays } : {}),
      });
      trackFunnel('share_link_created', { gameId });
      setJustCreated(true);
      await reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      toast.error(message.includes('active share links') ? s.limitReached : s.error);
    }
  });

  // Per-link, so one row's toggle does not disable the others (the same reason
  // the revoke action is keyed).
  const update = useAsyncAction(async (
    token: string,
    patch: { allowCopy?: boolean; revealAnswers?: boolean; allowLaunch?: boolean },
  ) => {
    try {
      await updateGameShareLink({ token, ...patch });
      await reload();
    } catch { toast.error(s.error); }
  }, (token) => token);

  const revoke = useAsyncAction(async (token: string) => {
    const ok = await dialog.confirm(`${s.confirmRevokeTitle}\n\n${s.confirmRevokeBody}`, s.revoke, true);
    if (!ok) return;
    try {
      await revokeGameShareLink({ token });
      await reload();
    } catch { toast.error(s.error); }
  }, (token) => token);

  async function copyLink(token: string) {
    try {
      await navigator.clipboard.writeText(shareLinkUrl(token));
      trackFunnel('share_link_copied', { gameId });
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
    } catch { /* no clipboard permission — the field below is selectable */ }
  }

  async function nativeShare(token: string) {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (!nav.share) { void copyLink(token); return; }
    try {
      await nav.share({ title: gameTitle, text: s.shareText({ title: gameTitle }), url: shareLinkUrl(token) });
    } catch { /* the sheet was dismissed */ }
  }

  function stateLabel(link: LinkRow): { text: string; tone: string } {
    if (link.refusal === 'revoked') return { text: s.stateRevoked, tone: 'text-[--ink-3]' };
    if (link.refusal === 'expired') return { text: s.stateExpired, tone: 'text-[--ink-3]' };
    return { text: s.stateActive, tone: 'text-ink-go' };
  }

  const live = (links ?? []).filter((l) => !l.refusal);
  const dead = (links ?? []).filter((l) => !!l.refusal);

  return createPortal(
    // No `items-center`: a dialog taller than a phone screen was centred by overflowing UPWARD, past
    // scrollTop 0, so its title, close button and the next step were unreachable (found at 375x667,
    // creator-activation-funnel). `my-auto` on the panel centres when it fits and pins to the top
    // when it does not.
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-center p-4 overflow-y-auto">
      {/* The backdrop is a real <button>, not a clickable <div>: click-to-dismiss
          then costs no keyboard trap and no onClick on a non-interactive element,
          and the content below is a SIBLING rather than a child, so no
          stopPropagation is needed to keep a click inside from closing it. */}
      <button type="button" aria-label={s.close} onClick={onClose} className="absolute inset-0 w-full h-full cursor-default" />
      <div
        className="relative bg-app-card border border-glass-border rounded-2xl w-full max-w-lg p-5 my-auto"
        role="dialog"
        aria-modal="true"
        aria-label={s.title}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold">{s.title}</h3>
            <p className="text-xs text-[--ink-3] mt-1">{s.subtitle}</p>
          </div>
          <button
            onClick={onClose}
            aria-label={s.close}
            title={s.close}
            className={`${TAP_TARGET} -me-2 shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] text-lg leading-none`}
          >
            ✕
          </button>
        </div>

        {/* ── The next real step, once a link exists (creator-activation-funnel) ── */}
        {justCreated && (onPlayNow || onLaunchRun) && (
          <div ref={nextStepRef} className="rounded-xl border border-rp-fire/40 bg-rp-fire/5 p-3 mb-4 scroll-mt-4" data-testid="share-next-step">
            <p dir="auto" className="text-sm text-[--ink-1] mb-2">{s.nextStepExplain}</p>
            <div className="flex flex-wrap gap-2">
              {onLaunchRun && (
                <Button className="min-h-11" onClick={() => { onClose(); onLaunchRun(); }}>
                  {s.nextStepLaunch}
                </Button>
              )}
              {onPlayNow && (
                <Button variant="ghost" className="min-h-11" onClick={() => { onClose(); onPlayNow(); }}>
                  {s.nextStepPlay}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* ── What the next link will allow ── */}
        <div className="rounded-xl border border-[--rp-border] p-3 space-y-3 mb-4">
          {mayMove && (<label className="flex items-start gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={allowCopy}
              onChange={(e) => setAllowCopy(e.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">{s.allowCopy}</span>
              <span className="block text-xs text-[--ink-3]">{s.allowCopyHelp}</span>
            </span>
          </label>)}
          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={revealAnswers}
              onChange={(e) => setRevealAnswers(e.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">{s.revealAnswers}</span>
              <span className="block text-xs text-[--ink-3]">{mayMove ? s.revealAnswersHelp : s.revealAnswersHelpViewOnly}</span>
            </span>
          </label>
          {mayMove && (<label className="flex items-start gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={allowLaunch}
              onChange={(e) => setAllowLaunch(e.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">{s.allowLaunch}</span>
              <span className="block text-xs text-[--ink-3]">{s.allowLaunchHelp}</span>
            </span>
          </label>)}
          {!mayMove && (<button type="button" onClick={() => planGate.blocked('share')} className="min-h-[44px] w-full rounded-lg text-start text-sm font-semibold text-ink-fire">{t.plan.shareNote}</button>)}
          {planGate.sheet}
          <div>
            <div className="text-xs text-[--ink-3] mb-1">{s.expiry}</div>
            <div className="flex flex-wrap gap-1.5">
              {EXPIRY_CHOICES.map((d) => (
                <button
                  key={d}
                  onClick={() => setExpiresInDays(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    expiresInDays === d
                      ? 'border-rp-fire/60 bg-rp-fire/10 text-ink-fire'
                      : 'border-[--rp-border] text-[--ink-3] hover:text-[--ink-1]'
                  }`}
                >
                  {d === 0 ? s.expiryNever : s.expiryDays({ n: d })}
                </button>
              ))}
            </div>
          </div>
          <Button onClick={() => void create.run()} loading={create.busy} className="w-full">
            {create.busy ? s.creating : s.createCta}
          </Button>
        </div>

        {/* ── The links that exist ── */}
        <div className="text-xs font-medium text-[--ink-3] mb-2">{s.listTitle}</div>
        {links === null && <Spinner label={s.creating} />}
        {links !== null && links.length === 0 && (
          <p className="text-sm text-[--ink-3]">{s.empty}</p>
        )}

        <ul className="space-y-2">
          {[...live, ...dead].map((link) => {
            const state = stateLabel(link);
            return (
              <li key={link.token} className="rounded-xl border border-[--rp-border] p-3">
                <div className="flex items-center gap-2 flex-wrap text-xs mb-2">
                  <span className={`font-medium ${state.tone}`}>{state.text}</span>
                  {!link.allowCopy && <span className="text-[--ink-3]">· {s.stateCopyOff}</span>}
                  {link.revealAnswers && <span className="text-ink-alert">· {s.stateAnswers}</span>}
                  {link.allowLaunch && <span className="text-ink-go">· {s.stateLaunchOn}</span>}
                  <span className="text-[--ink-3] ms-auto">
                    {s.stats({ views: link.viewCount ?? 0, copies: link.copyCount ?? 0 })}
                  </span>
                </div>

                {!link.refusal && (
                  <>
                    <div
                      className="text-xs text-[--ink-2] break-all bg-[--surface-2] rounded-lg px-2 py-1.5 mb-2 select-all"
                      dir="ltr"
                    >
                      {shareLinkUrl(link.token)}
                    </div>
                    {link.expiresAt && (
                      <div className="text-[11px] text-[--ink-3] mb-2">
                        {s.expiresOn({ date: new Date(link.expiresAt).toLocaleDateString() })}
                      </div>
                    )}

                    {/* What THIS link allows, changeable in place. A link is a URL
                        somebody already has: "let them start a run too" must not
                        mean minting a second one and chasing whoever holds the
                        first. Every link made before the launch permission existed
                        gets it here too. */}
                    <div className="flex flex-wrap gap-3 mb-2 text-xs">
                      {([
                        ['allowCopy', s.stateAllowCopy, link.allowCopy === true],
                        ['revealAnswers', s.stateAnswers, link.revealAnswers === true],
                        ['allowLaunch', s.stateLaunchOn, link.allowLaunch === true],
                      ] as const).map(([field, label, on]) => (
                        <label key={field} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={update.isBusy(link.token)}
                            onChange={(e) => void update.run(link.token, { [field]: e.target.checked })}
                          />
                          <span className={on ? 'text-[--ink-1]' : 'text-[--ink-3]'}>{label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button variant="subtle" className="text-xs min-h-0 py-1.5" onClick={() => void copyLink(link.token)}>
                        {copiedToken === link.token ? s.copied : s.copyLink}
                      </Button>
                      <Button
                        variant="ghost"
                        className="text-xs min-h-0 py-1.5"
                        onClick={() => setQrFor(qrFor === link.token ? null : link.token)}
                      >
                        {qrFor === link.token ? s.hideQr : s.showQr}
                      </Button>
                      <Button variant="ghost" className="text-xs min-h-0 py-1.5" onClick={() => void nativeShare(link.token)}>
                        {s.menuLabel}
                      </Button>
                      <Button
                        variant="ghost"
                        className="text-xs min-h-0 py-1.5 text-ink-alert ms-auto"
                        loading={revoke.isBusy(link.token)}
                        onClick={() => void revoke.run(link.token)}
                      >
                        {s.revoke}
                      </Button>
                    </div>
                    {qrFor === link.token && qr && (
                      <img src={qr} alt={s.showQr} className="mx-auto mt-3 rounded-lg bg-white p-2 w-[220px] h-[220px]" />
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
