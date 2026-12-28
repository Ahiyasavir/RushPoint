// Before the start (change: jaffa-race-screens): hear the sound, try the camera.
// The practice photo stays on this phone: it is never uploaded.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18nContext';
import { feedback, unlockAudio } from '../lib/sound';
import { Icon } from './Icon';
import PhotoViewfinder from './PhotoViewfinder';

function Row({ done, text, action, onTap, testid }: { done: boolean; text: string; action: string; onTap: () => void; testid: string }) {
  return (
    <li className="flex items-center gap-3 min-h-[48px]">
      <span aria-hidden="true" className={`shrink-0 grid place-items-center w-7 h-7 rounded-lg ${done ? 'bg-[#15803D] text-white' : 'border-2 border-zinc-500'}`}>
        {done && <Icon name="check" className="w-4 h-4" />}
      </span>
      <span className="flex-1 min-w-0 text-sm text-zinc-200">{text}</span>
      <button type="button" onClick={onTap} data-testid={testid} data-done={done || undefined}
        className="shrink-0 min-h-[44px] rounded-xl border border-glass-border bg-white px-4 text-sm font-bold text-ink-fire">{action}</button>
    </li>
  );
}

export default function ReadyChecks({ runId }: { runId: string }) {
  const { t } = useT();
  const [heard, setHeard] = useState(false);
  const [camera, setCamera] = useState(false);
  const [shot, setShot] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const url = useRef<string | null>(null);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  return (
    <section data-testid="ready-checks" className="my-3 w-full rounded-2xl border border-glass-border bg-white px-4 py-3 text-start">
      <h2 className="mb-1 text-base font-black text-zinc-100">{t.flow.checksTitle}</h2>
      <ul>
        <Row done={heard} text={heard ? t.flow.soundDone : t.flow.soundCheck} action={t.flow.play} testid="ready-sound"
          onTap={() => { unlockAudio(); feedback('alert'); setHeard(true); }} />
        <Row done={!!shot} text={shot ? t.flow.practiceDone : t.flow.practice} action={shot ? t.flow.again : t.flow.tryIt} testid="ready-practice"
          onTap={() => { setNote(''); setCamera(true); }} />
      </ul>
      {note && <p role="status" className="text-sm text-ink-amber" data-testid="ready-note">{note}</p>}
      {shot && <img src={shot} alt={t.task.photoPreview} className="mt-2 max-h-28 w-full rounded-xl bg-app-raised object-contain" data-testid="ready-photo" />}
      {camera && (
          <PhotoViewfinder selfie={false} runId={runId}
            onShot={(f) => {
              if (url.current) URL.revokeObjectURL(url.current);
              url.current = URL.createObjectURL(f);
              setShot(url.current); setCamera(false);
            }}
            onClose={() => setCamera(false)}
            onFallback={() => { setCamera(false); setNote(t.flow.practiceNoCamera); }} />
      )}
    </section>
  );
}
