import { useEffect, useRef, useState } from 'react';
import type { RunTeam } from '@rushpoint/shared';
import { useT } from '../i18nContext';
import { buildDeviceJoinLink } from '../lib/deviceJoinLink';
import { addFriendsView, whatsappShareUrl, newcomerNames, addFriendsDismissKey } from '../lib/addFriends';
import { routeShare } from '../lib/shareLadder';
import { Icon } from './Icon';

// add-friends-first (race 10.12 debrief #6). Teams raced on one phone because "add a phone" sat in a
// collapsed panel. This is the first thing a team sees after joining: a big QR, a WhatsApp button,
// the phones already in as coloured circles (with empty ones for who is still missing), and a
// short cheer when a phone arrives. It leaves when the team is complete or someone taps "everyone
// is in". The device controls (who sends answers) stay in TeamDevicesPanel below.
function readDismissed(key: string): boolean {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}

export default function AddFriendsCard({ team, ctx, always = false }: {
  team: RunTeam;
  ctx: { runId: string; code?: string };
  /** Opened on purpose (the game drawer): shown even if dismissed or the team is complete. */
  always?: boolean;
}) {
  const { t } = useT();
  const key = addFriendsDismissKey(ctx.runId, team.id);
  const [dismissed, setDismissed] = useState(() => readDismissed(key));
  const [qr, setQr] = useState<string | null>(null);
  const [cheer, setCheer] = useState<string | null>(null);
  const joinLink = team.deviceJoinCode && ctx.code
    ? buildDeviceJoinLink(window.location.origin, ctx.code, team.deviceJoinCode)
    : null;
  const computed = addFriendsView({ team, joinLink, dismissed: always ? false : dismissed });
  const view = { ...computed, show: always ? !!joinLink : computed.show };

  useEffect(() => {
    if (!view.show || !joinLink) return;
    let alive = true;
    void import('qrcode')
      .then((m) => m.default.toDataURL(joinLink, { margin: 1, width: 480, errorCorrectionLevel: 'M' }))
      .then((url) => { if (alive) setQr(url); })
      .catch(() => { /* the WhatsApp button and the typed code still work */ });
    return () => { alive = false; };
  }, [view.show, joinLink]);

  // A short cheer each time a phone arrives (the team-doc snapshot brings it live).
  const prevUids = useRef<string[] | null>(null);
  const uids = view.phones.map((p) => p.uid).join(',');
  useEffect(() => {
    const now = view.phones.map((p) => p.uid);
    if (prevUids.current !== null) {
      const names = newcomerNames(prevUids.current, team.devices ?? []);
      if (names.length > 0) {
        setCheer(t.devices.friendsJoined({ name: names[names.length - 1] }));
        const id = window.setTimeout(() => setCheer(null), 3500);
        prevUids.current = now;
        return () => window.clearTimeout(id);
      }
    }
    prevUids.current = now;
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uids]);

  if (!view.show || !joinLink) return null;

  function dismiss() {
    try { localStorage.setItem(key, '1'); } catch { /* still hides for this visit */ }
    setDismissed(true);
  }

  const empty = view.remaining !== null ? Math.min(view.remaining, 6) : (view.phones.length <= 1 ? 1 : 0);

  return (
    <section data-testid="add-friends" aria-labelledby="add-friends-title"
      className="w-full rounded-2xl border-2 border-[#0F766E]/30 bg-[#0F766E]/[0.06] px-4 py-4 mb-3 text-center space-y-3">
      <div className="space-y-1">
        <h2 id="add-friends-title" className="text-lg font-black text-[#115E59]">{t.devices.friendsTitle}</h2>
        <p className="text-sm text-zinc-300 leading-snug">{t.devices.friendsSub}</p>
      </div>

      <div className="mx-auto w-[184px] h-[184px] rounded-2xl bg-white p-2 border-2 border-[#0F766E]/30 shadow-sm grid place-items-center">
        {qr
          ? <img src={qr} alt={t.devices.friendsQrAlt} width={168} height={168} className="w-[168px] h-[168px]" />
          : <div className="w-[168px] h-[168px] rounded-xl bg-app-raised animate-pulse" aria-hidden="true" />}
      </div>

      <a href={whatsappShareUrl(t.devices.friendsShareText, joinLink)} target="_blank" rel="noopener noreferrer"
        data-testid="add-friends-whatsapp"
        className="flex items-center justify-center gap-2 w-full min-h-[52px] rounded-2xl bg-[#15803D] text-white text-base font-black border-b-4 border-[#166534] active:translate-y-[2px] active:border-b-2">
        <Icon name="chat" className="w-5 h-5" />{t.devices.friendsWhatsapp}
      </a>
      <button type="button"
        onClick={() => void routeShare({ blob: null, filename: 'rushpoint-join.png', text: t.devices.friendsShareText, url: joinLink, title: 'RushPoint' })}
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-semibold text-[#115E59] underline-offset-2 hover:underline">
        <Icon name="link" className="w-4 h-4" />{t.devices.friendsOtherShare}
      </button>

      <div className="space-y-2">
        <p className="text-sm font-bold text-zinc-200" data-testid="add-friends-count">
          {t.devices.friendsCount({ n: view.phones.length, target: view.target })}
        </p>
        <ul className="flex flex-wrap justify-center gap-3">
          {view.phones.map((p) => (
            <li key={p.uid} className="flex flex-col items-center gap-1 w-14">
              <span className={`grid place-items-center w-11 h-11 rounded-full text-white text-lg font-black ${p.tone}`} aria-hidden="true">
                {p.initial || <Icon name="user" className="w-5 h-5" />}
              </span>
              <span dir="auto" className="text-[12px] text-zinc-300 truncate max-w-full">{p.name || t.devices.deviceFallbackName}</span>
            </li>
          ))}
          {Array.from({ length: empty }, (_, i) => (
            <li key={`empty-${i}`} className="flex flex-col items-center gap-1 w-14" aria-hidden="true">
              <span className="grid place-items-center w-11 h-11 rounded-full border-2 border-dashed border-[#0F766E]/40 text-[#0F766E]">
                <Icon name="plus" className="w-5 h-5" />
              </span>
              <span className="text-[12px] text-zinc-500">{t.devices.friendsWaitingSlot}</span>
            </li>
          ))}
        </ul>
        <p role="status" aria-live="polite" className="min-h-[1.25rem] text-sm font-black text-[#15803D]">{cheer ?? ''}</p>
      </div>

      {team.deviceJoinCode && (
        <p className="text-[13px] text-zinc-500 leading-snug">
          {t.devices.friendsNoCamera({ code: team.deviceJoinCode })}
        </p>
      )}

      {!always && <button type="button" onClick={dismiss} data-testid="add-friends-dismiss"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-semibold text-zinc-400 hover:underline">
        <Icon name="check" className="w-4 h-4" />{t.devices.friendsAllIn}
      </button>}
    </section>
  );
}
