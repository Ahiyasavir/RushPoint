import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthGate';
import { useT } from './LanguageContext';
import { useLiveRuns } from '../hooks/useLiveRuns';
import { dockPlacement, livePillTarget, recentLiveRuns, selectFeaturedRun, shouldShowBar } from '../hooks/liveRunsPolling';
import { useIsMobile } from '../hooks/useMediaQuery';

// The live-run pill (overnight UX 15.12; was the floating ActiveRunBar,
// docs/wave-a/active-run-bar.md).
//
// The old bar floated over every page, and on a phone it covered half a game card
// with a red "End run" button one tap away from a thumb scrolling the dashboard.
// Ending a run is irreversible and belongs to the run console, where the creator
// can see who is still playing. This is now only a way BACK to the run:
//   • placement 'header': rendered inside the global header, in the document flow,
//     so it can never cover content;
//   • placement 'floating': the Builder has no global header, so there it floats in
//     its empty desktop corner (and is not drawn on a phone Builder at all).
// `dockPlacement` decides which mount draws it, so exactly one ever does.
export default function ActiveRunBar({ placement }: { placement: 'header' | 'floating' }) {
  const { user } = useAuth();
  const t = useT();
  const r = t.liveRuns;
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { runs } = useLiveRuns();
  const isMobile = useIsMobile();

  // Only runs being played NOW (change: active-run-bar-recent): a run nobody ended
  // stays `live` forever. Older open runs live in /live and the run history.
  const recent = recentLiveRuns(runs, Date.now());
  const featured = selectFeaturedRun(recent);
  if (!shouldShowBar({ authed: !!user, featured, pathname })) return null;
  if (dockPlacement(pathname, isMobile) !== placement) return null;
  const target = livePillTarget(recent);
  if (!target || !featured) return null;

  const title = target.count > 1 ? r.pillMany({ n: target.count }) : (featured.gameTitle || r.untitled);
  const label = `${r.barBadge}: ${title}. ${r.reenter}`;

  return (
    <button
      type="button"
      onClick={() => nav(target.to)}
      aria-label={label}
      title={label}
      className={`${placement === 'floating' ? 'fixed z-30 bottom-4 start-4 shadow-lg bg-[--surface-1]' : 'bg-rp-alert/[0.07]'} inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full border border-rp-alert/40 hover:bg-rp-alert/[0.12] ps-3 pe-3.5 py-1.5 text-[13px] font-semibold text-[--ink-1] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60`}
    >
      <span aria-hidden="true" className="w-2 h-2 rounded-full bg-rp-alert animate-pulse shrink-0" />
      <span className="text-ink-alert shrink-0">{r.barBadge}</span>
      <span className="min-w-0 max-w-[180px] truncate text-[--ink-2] font-medium" dir="auto">{title}</span>
    </button>
  );
}
