import { useState } from 'react';
import { useT } from '../i18nContext';
import { Icon } from './Icon';

// The paid hint, on the card with its price (change: jaffa-race-screens). It used to hide in a menu, and
// stuck teams did not find it. It charges points, so a tap asks first.
export default function HintOffer({ label, cost, disabled, onReveal }: { label: string; cost: number; disabled: boolean; onReveal: () => void }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const box = 'mt-3 w-full rounded-2xl border-2 border-[#0F766E]/30 bg-[#0F766E]/[0.06] px-4';
  if (!asking) {
    return (
      <button type="button" disabled={disabled} onClick={() => setAsking(true)} data-testid="hint-offer"
        className={`${box} flex items-center gap-2 min-h-[48px] text-start text-sm font-bold text-[#115E59] disabled:opacity-50`}>
        <Icon name="bulb" className="w-5 h-5 shrink-0" /><span>{label}</span>
      </button>
    );
  }
  return (
    <div className={`${box} py-3`} role="group" data-testid="hint-confirm">
      <p className="text-sm font-bold text-[#115E59]">{t.flow.hintAsk({ cost })}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={disabled} onClick={() => { setAsking(false); onReveal(); }} data-testid="hint-confirm-yes"
          className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-bold disabled:opacity-50">{t.flow.hintYes}</button>
        <button type="button" onClick={() => setAsking(false)}
          className="flex-1 min-h-[44px] rounded-xl border border-glass-border bg-white text-sm font-semibold text-zinc-300">{t.flow.hintNo}</button>
      </div>
    </div>
  );
}
