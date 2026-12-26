// Two moments a team must not miss (change: jaffa-race-screens): a mission done, and a mission the
// organizers closed. Both wait for a tap and both say what comes next.
import { useEffect } from 'react';
import { useT } from '../i18nContext';
import { feedback } from '../lib/sound';
import { Button } from './ui';
import { Icon } from './Icon';
import FullSheet from './FullSheet';

function NextCard({ label, title }: { label: string; title: string }) {
  return (
    <div className="w-full rounded-2xl border border-glass-border bg-white px-4 py-4 text-center" data-testid="next-mission">
      <p className="text-sm text-zinc-500">{label}</p>
      <p dir="auto" className="mt-1 text-xl font-bold text-zinc-100">{title}</p>
    </div>
  );
}

const CENTER = 'flex flex-col items-center justify-center gap-4 text-center';

export function MissionDoneScreen({ title, points, nextTitle, onNext }: {
  title: string; points: number | null; nextTitle?: string | null; onNext: () => void;
}) {
  const { t } = useT();
  return (
    <FullSheet title={t.flow.doneBar} testid="mission-done" bodyClassName={CENTER}
      footer={<Button onClick={onNext} data-testid="mission-done-next">{t.flow.toNext}</Button>}>
      <span className="grid place-items-center w-24 h-24 rounded-full bg-[#15803D] text-white animate-race-in motion-reduce:animate-none" aria-hidden="true">
        <Icon name="check" className="w-12 h-12" strokeWidth={3} />
      </span>
      <p dir="auto" role="status" className="text-2xl font-black text-zinc-100">{t.flow.doneTitle({ title })}</p>
      {points !== null && points > 0 && (
        <p className="text-lg font-bold text-[#15803D] tabular-nums" data-testid="mission-done-points">{t.flow.donePoints({ n: points })}</p>
      )}
      <NextCard label={t.flow.nextLabel} title={nextTitle ?? t.flow.findingNext} />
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
