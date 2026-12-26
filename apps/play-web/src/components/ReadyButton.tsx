// "We are ready" on the waiting screen (change: jaffa-race-screens). Information for the organizer: the
// start does not wait for it.
import { useState } from 'react';
import { useT } from '../i18nContext';
import { setTeamReady } from '../services/calls';
import { Button } from './ui';
import { Icon } from './Icon';

export default function ReadyButton({ ctx, ready, onChanged }: {
  ctx: { ownerUid: string; gameId: string; runId: string }; ready: boolean; onChanged: () => void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  if (ready || sent) {
    return (
      <p role="status" data-testid="team-ready" className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-center text-base font-bold text-white">
        <Icon name="check" className="w-5 h-5 shrink-0" />{t.flow.readyDone}
      </p>
    );
  }
  async function press() {
    setBusy(true); setFailed(false);
    try { await setTeamReady(ctx); setSent(true); onChanged(); } catch { setFailed(true); } finally { setBusy(false); }
  }
  return (
    <>
      {failed && <p role="alert" className="mb-2 text-center text-sm font-medium text-ink-alert">{t.flow.readyFailed}</p>}
      <Button loading={busy} onClick={() => void press()} data-testid="team-ready-cta">{t.flow.ready}</Button>
    </>
  );
}
