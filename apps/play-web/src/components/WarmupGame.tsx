// Something to do while the organizer has not started yet (change: player-ux-night-1227): a reflex
// game on one phone, passed around the team. lib/reflexGame.ts decides; nothing leaves the phone.
import { useEffect, useState } from 'react';
import { REFLEX_IDLE, reflexDelayMs, reflexGo, reflexTap } from '../lib/reflexGame';
import { useT } from '../i18nContext';
import { Card } from './ui';
import { Icon } from './Icon';

export default function WarmupGame() {
  const { t } = useT();
  const [s, setS] = useState(REFLEX_IDLE);

  useEffect(() => {
    if (s.phase !== 'waiting') return;
    const id = window.setTimeout(() => setS((cur) => reflexGo(cur, performance.now())), reflexDelayMs(Math.random()));
    return () => window.clearTimeout(id);
  }, [s.phase]);

  const face = s.phase === 'go' ? 'bg-[#15803D] text-white'
    : s.phase === 'waiting' ? 'bg-[#B45309] text-white'
      : 'bg-[#7E22CE] text-white';
  const label = s.phase === 'go' ? t.play.warmupGo
    : s.phase === 'waiting' ? t.play.warmupWait
      : s.phase === 'early' ? t.play.warmupEarly
        : s.phase === 'result' ? t.play.warmupResult({ ms: s.ms ?? 0 })
          : t.play.warmupStart;

  return (
    <Card className="p-4 mb-3 w-full" data-testid="warmup-game">
      <p className="flex items-center gap-1.5 text-sm font-black text-[#6B21A8]"><Icon name="bolt" className="w-4 h-4 shrink-0" />{t.play.warmupTitle}</p>
      <p className="mt-0.5 mb-3 text-sm text-zinc-400">{t.play.warmupHint}</p>
      {/* pointerdown, not click: a click waits for the finger to lift and would add its own time. */}
      <button type="button" data-testid="warmup-pad" data-phase={s.phase}
        onPointerDown={(e) => { if (e.button === 0) setS((cur) => reflexTap(cur, performance.now())); }}
        onKeyDown={(e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setS((cur) => reflexTap(cur, performance.now())); } }}
        className={`w-full min-h-[88px] rounded-2xl px-4 text-xl font-black select-none touch-manipulation ${face}`}>
        <span role="status" aria-live="assertive">{label}</span>
      </button>
      {s.best !== null && <p className="mt-2 text-center text-sm font-bold text-zinc-300" data-testid="warmup-best">{t.play.warmupBest({ ms: s.best })}</p>}
    </Card>
  );
}
