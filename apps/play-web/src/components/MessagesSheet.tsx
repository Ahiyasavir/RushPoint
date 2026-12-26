// Every word from the organizers in one place (change: jaffa-race-screens): announcements and the HQ
// chat, newest first, with the reply box always at the bottom.
import { useState } from 'react';
import { CHAT_TEXT_MAX_LEN } from '@rushpoint/shared';
import { useT } from '../i18nContext';
import { sendTeamChatMessage } from '../services/calls';
import type { InboxItem } from '../lib/messageInbox';
import FullSheet from './FullSheet';

export default function MessagesSheet({ ctx, items, onClose }: {
  ctx: { ownerUid: string; gameId: string; runId: string }; items: InboxItem[]; onClose: () => void;
}) {
  const { t, lang } = useT();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function send() {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true); setFailed(false);
    try { await sendTeamChatMessage({ ...ctx, text: clean }); setText(''); }
    catch { setFailed(true); } // the words stay in the box
    finally { setSending(false); }
  }
  const clock = (at: number) => at > 0 ? new Date(at).toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <FullSheet title={t.flow.inboxTitle} onClose={onClose} closeLabel={t.flow.close} testid="messages"
      footer={<>
        {failed && <p role="alert" className="mb-2 text-sm font-medium text-ink-alert">{t.chat.sendFailedRetry}</p>}
        <div className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={CHAT_TEXT_MAX_LEN} dir="auto" disabled={sending}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void send(); } }}
            aria-label={t.chat.chatPlaceholder} placeholder={t.chat.chatPlaceholder} data-testid="messages-input"
            className="flex-1 min-w-0 min-h-[48px] rounded-xl border border-glass-border bg-white px-4 text-base text-zinc-100 placeholder:text-zinc-500" />
          <button type="button" onClick={() => void send()} disabled={sending || !text.trim()} data-testid="messages-send"
            className="shrink-0 min-h-[48px] rounded-xl bg-ink-fire px-5 text-base font-bold text-white disabled:opacity-50">{t.chat.chatSend}</button>
        </div>
      </>}>
      {items.length === 0 && <p dir="auto" className="py-8 text-center text-sm text-zinc-500">{t.chat.chatEmpty}</p>}
      <ul className="space-y-2.5">
        {items.map((m) => (
          <li key={m.id} data-testid="messages-item" data-fresh={m.fresh || undefined}
            className={`rounded-2xl border px-4 py-3 ${m.fresh ? 'border-accent bg-accent/[0.06]' : m.from === 'hq' ? 'border-glass-border bg-white' : 'border-glass-border bg-app-raised ms-8'}`}>
            <p className="text-[13px] text-zinc-500">
              <span className="tabular-nums">{clock(m.at)}</span>
              {m.from !== 'hq' && <> · <span dir="auto">{m.from === 'me' ? t.devices.youTag : m.name}</span></>}
              {m.fresh && <span className="font-bold text-ink-fire"> · {t.flow.newTag}</span>}
            </p>
            <p dir="auto" className="mt-0.5 text-base text-zinc-200 whitespace-pre-line">{m.text}</p>
          </li>
        ))}
      </ul>
    </FullSheet>
  );
}
