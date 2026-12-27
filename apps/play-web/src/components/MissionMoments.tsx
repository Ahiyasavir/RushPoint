// Two moments a team must not miss (change: jaffa-race-screens): a mission done, and a mission the
// organizers closed. Both wait for a tap and both say what comes next.
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '../i18nContext';
import { feedback } from '../lib/sound';
import { Button } from './ui';
import { Icon } from './Icon';
import FullSheet from './FullSheet';
import { fireConfetti } from '../lib/confetti';
import { COUNT_UP_MS, countUpValue } from '../lib/countUp';
import { missionsLeft } from '../lib/goalGradient';
import type { MissionKind } from '../lib/missionKind';
import type { DoneStanding } from '../lib/doneStanding';

function NextCard({ label, title, kind }: { label: string; title: string; kind?: MissionKind | null }) {
  if (!kind) {
    return (
      <div className="w-full rounded-2xl border border-glass-border bg-white px-4 py-4 text-center" data-testid="next-mission">
        <p className="text-sm text-zinc-500">{label}</p>
        <p dir="auto" className="mt-1 text-xl font-bold text-zinc-100">{title}</p>
      </div>
    );
  }
  // The next mission in its own colour and icon: what is coming, before the tap.
  return (
    <div className="w-full flex items-center gap-3 rounded-2xl border-2 bg-white px-4 py-3 text-start animate-card-flip motion-reduce:animate-none" data-testid="next-mission"
      style={{ borderColor: kind.hex, backgroundImage: `linear-gradient(90deg, ${kind.hex}14, ${kind.hex}14)` }}>
      <span className={`shrink-0 grid place-items-center w-12 h-12 rounded-2xl ${kind.chip}`} aria-hidden="true">
        <Icon name={kind.icon} className="w-6 h-6" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold" style={{ color: kind.hex }}>{label}</span>
        <span dir="auto" className="block text-lg font-bold leading-snug text-zinc-100">{title}</span>
      </span>
    </div>
  );
}

/** The run as a race track: the team's marker moves one mission forward toward the finish flag. */
function RaceTrack({ done, total, label }: { done: number; total: number; label: string }) {
  const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [at, setAt] = useState(() => (reduced ? done : Math.max(0, done - 1)));
  useEffect(() => {
    const id = window.setTimeout(() => setAt(done), reduced ? 0 : 350);
    return () => window.clearTimeout(id);
  }, [done, reduced]);
  const pct = (n: number) => `${total > 0 ? Math.min(100, Math.max(0, (n / total) * 100)) : 0}%`;
  return (
    <div className="flex items-center gap-2" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>
      <div className="relative flex-1 min-w-0 h-10 px-4">
        <div className="relative h-full">
          <div className="absolute inset-x-0 top-1/2 -mt-1.5 h-3 rounded-full bg-[#F1E7DC]" />
          {/* Widths and offsets are logical, so in Hebrew the race runs right to left. */}
          <div className="absolute start-0 top-1/2 -mt-1.5 h-3 rounded-full bg-gradient-to-r from-[#16A34A] to-[#22C55E] transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: pct(at) }} />
          {total <= 12 && Array.from({ length: Math.max(0, total - 1) }, (_, i) => (
            <span key={i} aria-hidden="true" className="absolute top-1/2 -mt-1 -ms-1 w-2 h-2 rounded-full bg-white/90 border border-[#D6C7B8]" style={{ insetInlineStart: pct(i + 1) }} />
          ))}
          <span aria-hidden="true" data-testid="race-marker"
            className="absolute top-1/2 -mt-4 -ms-4 grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-rp-fire to-rp-amber text-white border-2 border-white shadow-md transition-[inset-inline-start] duration-700 ease-out motion-reduce:transition-none"
            style={{ insetInlineStart: pct(at) }}>
            <Icon name="users" className="w-4 h-4" />
          </span>
        </div>
      </div>
      <Icon name="finish" className="w-7 h-7 shrink-0 text-ink-fire" />
    </div>
  );
}

const CENTER = 'flex flex-col items-center justify-center gap-4 text-center';

/** The team's total, counting up from where it stood before this mission. */
function useCountUp(base: number, gain: number): number {
  const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [value, setValue] = useState(() => (reduced ? base + gain : base));
  useEffect(() => {
    if (reduced) { setValue(base + gain); return undefined; }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      setValue(base + countUpValue(gain, elapsed, COUNT_UP_MS));
      if (elapsed < COUNT_UP_MS) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [base, gain, reduced]);
  return value;
}

// player-ux-night-1227: a finished mission is the peak of the loop, so it looks like one and says
// where the team stands: what it earned, how far along the race it is, its streak, and (from a
// published board only, never for last place: lib/doneStanding.ts) its place. Nothing that pushes
// the team to hurry.
export function MissionDoneScreen({ title, points, score = null, progress, streak = 0, standing = null, nextTitle, nextKind = null, onNext, extras = null }: {
  title: string; points: number | null; score?: number | null; progress?: { done: number; total: number };
  streak?: number; standing?: DoneStanding | null; nextTitle?: string | null; nextKind?: MissionKind | null; onNext: () => void;
  /** player-ux-hooked: the separately loaded climb and badge moments (components/Juice.tsx). */
  extras?: ReactNode;
}) {
  const { t } = useT();
  const gain = points !== null && points > 0 ? points : 0;
  const total = useCountUp(typeof score === 'number' ? score - gain : 0, gain);
  useEffect(() => { fireConfetti({ count: 80, durationMs: 1800 }); }, []);
  const left = missionsLeft(progress);
  return (
    <FullSheet title={t.flow.doneBar} testid="mission-done" bodyClassName="flex flex-col items-center gap-3 text-center"
      footer={<Button onClick={onNext} data-testid="mission-done-next">{t.flow.toNext}</Button>}>
      <div className="w-full rounded-3xl px-4 py-5 text-white shadow-[0_14px_30px_-16px_rgba(21,128,61,0.9)] [@media(max-height:640px)]:py-3"
        style={{ background: 'linear-gradient(135deg, #166534 0%, #0F766E 100%)' }}>
        <span className="mx-auto mb-2 grid place-items-center w-20 h-20 rounded-full bg-white text-[#15803D] animate-score-pop motion-reduce:animate-none [@media(max-height:640px)]:w-14 [@media(max-height:640px)]:h-14" aria-hidden="true">
          <Icon name="check" className="w-11 h-11 [@media(max-height:640px)]:w-8 [@media(max-height:640px)]:h-8" strokeWidth={3} />
        </span>
        <p dir="auto" role="status" className="text-xl font-black leading-tight">{t.flow.doneTitle({ title })}</p>
        {gain > 0 && (
          <p className="mt-2 inline-block rounded-full bg-[#FEF3C7] px-4 py-1 text-lg font-black text-[#92400E] tabular-nums" data-testid="mission-done-points">{t.flow.donePoints({ n: gain })}</p>
        )}
      </div>
      {extras}
      {progress && progress.total > 0 && (
        <div className="w-full rounded-2xl border border-glass-border bg-white px-4 py-3" data-testid="mission-done-progress">
          <div className="mb-2 flex items-center justify-between gap-2 text-sm font-bold text-zinc-200">
            <span>{left.kind === 'left' ? t.play.missionsLeft({ n: left.n })
              : left.kind === 'last' ? t.play.missionLast
                : t.play.missionCounter({ current: progress.total, total: progress.total })}</span>
            {typeof score === 'number' && (
              <span className="inline-flex items-center gap-1 text-[#92400E] tabular-nums" data-testid="mission-done-total">
                <Icon name="star" className="w-4 h-4 text-[#D97706]" />{t.flow.doneTotal({ n: total })}
              </span>
            )}
          </div>
          <RaceTrack done={progress.done} total={progress.total} label={t.play.progressLabel({ done: progress.done, total: progress.total })} />
          {(streak >= 2 || standing) && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {standing && (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-[#7E22CE] px-3 py-0.5 text-sm font-bold text-white" data-testid="mission-done-rank">
                  <Icon name="trophy" className="w-4 h-4" />{t.flow.doneRank({ rank: standing.rank, of: standing.of })}
                </p>
              )}
              {streak >= 2 && (
                <p className="inline-flex items-center rounded-full bg-rp-fire/15 border border-rp-fire/30 px-3 py-0.5 text-sm font-bold text-ink-fire" data-testid="mission-done-streak">
                  {t.play.streak({ n: streak })}
                </p>
              )}
            </div>
          )}
          {standing?.line && (
            <p dir="auto" className="mt-2 text-sm font-semibold text-zinc-300" data-testid="mission-done-race">
              {standing.line.kind === 'ahead'
                ? t.liveOps.closeRaceAhead({ name: standing.line.teamName, n: standing.line.gap })
                : t.liveOps.closeRaceBehind({ name: standing.line.teamName, n: standing.line.gap })}
            </p>
          )}
        </div>
      )}
      <NextCard label={t.flow.nextLabel} title={nextTitle ?? t.flow.findingNext} kind={nextTitle ? nextKind : null} />
    </FullSheet>
  );
}

export function MissionClosedScreen({ title, nextTitle, onOk }: { title: string; nextTitle?: string | null; onOk: () => void }) {
  const { t } = useT();
  useEffect(() => { feedback('alert'); }, []);
  return (
    <FullSheet title={t.flow.closedBar} testid="mission-closed" bodyClassName={CENTER}
      footer={<Button onClick={onOk} data-testid="mission-closed-ok">{t.flow.closedOk}</Button>}>
      <p dir="auto" role="status" className="text-2xl font-black text-zinc-100">{t.flow.closedTitle({ title })}</p>
      <p className="text-base text-zinc-300">{t.flow.closedBody}</p>
      <NextCard label={t.flow.continueWith} title={nextTitle ?? t.flow.findingNext} />
    </FullSheet>
  );
}
