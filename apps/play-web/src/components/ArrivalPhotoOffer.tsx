import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18nContext';
import { photoArrivalOffer } from '../lib/photoArrival';
import { compressImageFile } from '../lib/imageResize';
import { uploadTaskPhoto } from '../services/firebase';
import { requestArrivalByPhoto } from '../services/calls';
import { Icon } from './Icon';

// photo-instead-of-gps (race 10.12 debrief #8). A team at the right door whose GPS cannot prove it
// sends a photo of the spot; the organizer looks and lets them in. Offered after a minute at the
// sealed mission, or at once when this phone's GPS failed. Any phone of the team may send it (the
// server resolves the team from the caller). Keyed by task id by its parent, so nothing crosses
// to the next mission.
const sentKey = (runId: string, taskId: string) => `rp-arrival-photo:${runId}:${taskId}`;

export default function ArrivalPhotoOffer({ ctx, taskId, gpsFailed, onSent }: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  taskId: string;
  gpsFailed: boolean;
  /** The door's GPS error is answered now; the parent clears it. */
  onSent?: () => void;
}) {
  const { t } = useT();
  const mountedAt = useRef(Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [phase, setPhase] = useState<'idle' | 'sending' | 'sent' | 'failed'>(() => {
    try { return sessionStorage.getItem(sentKey(ctx.runId, taskId)) === '1' ? 'sent' : 'idle'; } catch { return 'idle'; }
  });

  const offered = photoArrivalOffer({ sealedForMs: now - mountedAt.current, gpsFailed });
  useEffect(() => {
    if (offered) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [offered]);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || phase === 'sending') return;
    setPhase('sending');
    try {
      const blob = await compressImageFile(file).catch(() => file);
      const photoUrl = await uploadTaskPhoto(blob, { runId: ctx.runId, taskId });
      await requestArrivalByPhoto({ ...ctx, taskId, photoUrl });
      try { sessionStorage.setItem(sentKey(ctx.runId, taskId), '1'); } catch { /* the card still says sent */ }
      setPhase('sent');
      onSent?.();
    } catch {
      setPhase('failed');
    }
  }

  if (!offered && phase === 'idle') return null;

  if (phase === 'sent') {
    return (
      <div role="status" data-testid="arrival-photo-sent"
        className="mt-4 flex items-start gap-2.5 rounded-xl border-2 border-[#0F766E]/30 bg-[#0F766E]/[0.07] px-3 py-3">
        <span className="shrink-0 grid place-items-center w-9 h-9 rounded-xl bg-[#0F766E] text-white" aria-hidden="true">
          <Icon name="check" className="w-5 h-5" />
        </span>
        <span className="text-sm leading-snug">
          <span className="block font-black text-[#115E59]">{t.task.arrivalPhotoSentTitle}</span>
          <span className="block text-zinc-300">{t.task.arrivalPhotoSentBody}</span>
        </span>
      </div>
    );
  }

  return (
    <div data-testid="arrival-photo-offer" className="mt-4 rounded-xl border-2 border-dashed border-[#7C3AED]/35 bg-[#7C3AED]/[0.06] px-3 py-3 space-y-2.5">
      <p className="text-sm leading-snug">
        <span className="block font-black text-[#5B21B6]">{t.task.arrivalPhotoTitle}</span>
        <span className="block text-zinc-300">{t.task.arrivalPhotoBody}</span>
      </p>
      <label className={`w-full min-h-[48px] rounded-xl bg-[#7C3AED] text-white text-base font-black inline-flex items-center justify-center gap-2 ${phase === 'sending' ? 'opacity-70 pointer-events-none' : 'cursor-pointer'}`}
        data-testid="arrival-photo-pick">
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void onPick(e)} disabled={phase === 'sending'} />
        <Icon name="camera" className="w-5 h-5" />
        {phase === 'sending' ? t.task.arrivalPhotoSending : t.task.arrivalPhotoCta}
      </label>
      {phase === 'failed' && <p role="alert" className="text-sm text-ink-alert">{t.task.arrivalPhotoFailed}</p>}
    </div>
  );
}
