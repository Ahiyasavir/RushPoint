// The messages screen (change: jaffa-race-screens): announcements and HQ chat in one list, newest first.
export interface InboxItem { id: string; at: number; text: string; from: 'hq' | 'me' | 'other'; name?: string; fresh: boolean }

const ms = (iso: unknown): number => {
  const n = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(n) ? n : 0;
};

export function buildInbox(
  announcements: readonly { id: string; text: string; createdAt?: string }[],
  chat: readonly { id: string; text: string; at?: string; from: 'hq' | 'me' | 'other'; name?: string }[],
  /** When the screen was last opened: anything from the organizers after it is new. */
  seenAtMs: number,
): InboxItem[] {
  const rows: InboxItem[] = [
    ...announcements.map((a) => ({ id: `a:${a.id}`, at: ms(a.createdAt), text: a.text, from: 'hq' as const, fresh: ms(a.createdAt) > seenAtMs })),
    ...chat.map((c) => ({ id: `c:${c.id}`, at: ms(c.at), text: c.text, from: c.from, name: c.name, fresh: c.from === 'hq' && ms(c.at) > seenAtMs })),
  ];
  return rows.filter((r) => r.text.trim() !== '').sort((x, y) => y.at - x.at);
}
