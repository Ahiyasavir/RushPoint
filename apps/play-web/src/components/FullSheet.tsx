// One full phone screen over the game (change: jaffa-race-screens): a title bar and a button bar that
// stay put, and a middle that scrolls only when it has to. Rendered on <body>, because the mission card
// animates with a transform and a fixed child of a transformed parent is not fixed to the screen.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export default function FullSheet({ title, onClose, closeLabel, footer, children, testid, bodyClassName = '' }: {
  title: string;
  /** Absent: the screen is left only through its own button. */
  onClose?: () => void;
  closeLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
  testid: string;
  bodyClassName?: string;
}) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      try { before?.focus?.({ preventScroll: true }); } catch { /* element gone */ }
    };
  }, []);
  return createPortal(
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testid}
      className="fixed inset-0 z-[55] bg-app-bg outline-none">
      <div className="mx-auto flex h-[100dvh] w-full max-w-md flex-col">
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-glass-border bg-white px-5 pt-[env(safe-area-inset-top,0px)]">
          <h2 id={titleId} dir="auto" className="min-w-0 truncate py-3 text-base font-bold text-zinc-100">{title}</h2>
          {onClose && (
            <button type="button" onClick={onClose} data-testid={`${testid}-close`}
              className="shrink-0 inline-flex items-center gap-1 min-h-[44px] ps-3 text-sm font-semibold text-zinc-300">
              {closeLabel}<span aria-hidden="true">✕</span>
            </button>
          )}
        </div>
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 ${bodyClassName}`} data-testid={`${testid}-body`}>{children}</div>
        {footer && <div className="shrink-0 border-t border-glass-border bg-white px-5 pt-3 rp-safe-b">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
