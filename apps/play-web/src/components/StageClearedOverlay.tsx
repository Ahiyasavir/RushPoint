// "Stage cleared" (player-ui alive pass): a short card in the middle of the screen when a stage
// is done. The decision of WHEN lives in lib/playCelebrations.ts; this only draws it.
//
// It must never get in a racing team's way, so the whole layer is pointer-events-none: a tap goes
// straight through to whatever is under it (the next mission loads underneath and its buttons work),
// and the same tap, seen by a document listener, removes the card. It never covers the header's SOS
// or menu in any way that matters, because it cannot receive a tap at all. It removes itself after
// STAGE_CLEARED_MS. Under reduced motion it is shown static, with no spark burst.
import { useEffect, type CSSProperties } from 'react';
import { useT } from '../i18nContext';
import { Icon } from './Icon';
import { STAGE_CLEARED_MS } from '../lib/playCelebrations';

// Ten sparks on a circle; the direction is data, the classes stay static.
const SPARKS: { sx: number; sy: number; tone: string }[] = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return {
    sx: Math.round(Math.cos(a) * 72),
    sy: Math.round(Math.sin(a) * 72),
    tone: i % 2 === 0 ? 'bg-rp-fire' : 'bg-rp-amber',
  };
});

export default function StageClearedOverlay({ stageNo, points, onDone }: {
  stageNo: number | null; points: number | null; onDone: () => void;
}) {
  const { t } = useT();
  useEffect(() => {
    const id = window.setTimeout(onDone, STAGE_CLEARED_MS);
    // Capture + passive: we only LISTEN to the tap; it still reaches its real target.
    const onTap = () => onDone();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(); };
    document.addEventListener('pointerdown', onTap, { capture: true, passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', onTap, { capture: true });
      document.removeEventListener('keydown', onKey);
    };
  }, [onDone]);

  return (
    <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center px-6" data-testid="stage-cleared">
      <div role="status" dir="auto"
        className="relative flex flex-col items-center gap-2 rounded-3xl bg-app-card border border-rp-amber/40 shadow-card-hover px-8 py-6 text-center animate-stage-cleared-in motion-reduce:animate-none">
        <div className="relative grid place-items-center">
          {SPARKS.map((sp, i) => (
            <span key={i} aria-hidden="true"
              className={`absolute w-2 h-2 rounded-full ${sp.tone} animate-spark motion-reduce:hidden`}
              style={{ '--sx': `${sp.sx}px`, '--sy': `${sp.sy}px` } as CSSProperties} />
          ))}
          <span className="grid place-items-center w-20 h-20 rounded-full bg-gradient-fire text-white shadow-cta-glow" aria-hidden="true">
            <Icon name="flag" className="w-11 h-11" />
          </span>
        </div>
        <p className="mt-1 text-2xl font-black text-zinc-100">
          {stageNo !== null ? t.play.stageClearedTitle({ n: stageNo }) : t.play.stageClearedTitleAny}
        </p>
        {points !== null && (
          <p className="text-lg font-black text-[#15803D] tabular-nums" data-testid="stage-cleared-points">
            {t.play.stageClearedPoints({ n: points })}
          </p>
        )}
        <p className="text-sm text-zinc-400">{t.play.stageClearedNext}</p>
      </div>
    </div>
  );
}
