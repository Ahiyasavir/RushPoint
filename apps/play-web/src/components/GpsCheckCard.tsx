import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18nContext';
import { gpsPreflightVerdict, gpsHelpPlatform, reaskNext, recheckOnReturn, type GpsPreflightVerdict, type GpsPreflightResult } from '../lib/gpsPreflight';
import { logClientEvent } from '../lib/runEventLog';
import { Icon } from './Icon';

// gps-preflight (race 10.12 debrief #7). On 10.12 teams learned their phone gave no location only at
// the first located mission. Before the start, for a game that uses location: say WHY first, then ask
// (web.dev: a prompt the user expects is the one they accept), and answer a refusal with the steps for
// the phone in hand, because a browser never asks twice. The verdict comes from the real fix, never
// from the Permissions API (Safari can call a refused site "prompt").
const okKey = (runId: string) => `rp-gps-ok:${runId}`;

function readOk(runId: string): boolean {
  try { return localStorage.getItem(okKey(runId)) === '1'; } catch { return false; }
}

// Asking again (Ahiya, 14.12). "reloaded" = this tab already reloaded once to make the browser ask
// again (never twice: a second silent refusal means Settings). "pending" = ask as soon as the page is
// back, so the prompt appears without another tap; honoured for a minute only.
const reloadedKey = (runId: string) => `rp-gps-reloaded:${runId}`;
const pendingKey = (runId: string) => `rp-gps-reask:${runId}`;
function ss(k: string): string | null { try { return sessionStorage.getItem(k); } catch { return null; } }
function ssSet(k: string, v: string | null) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* best effort */ } }

/** A re-ask that reloaded the page is still waiting to show its prompt. */
export function gpsReaskPending(runId: string): boolean {
  const at = Number(ss(pendingKey(runId)));
  return Number.isFinite(at) && at > 0 && Date.now() - at < 60_000;
}

export default function GpsCheckCard({ runId, mode = 'preflight', onGood }: {
  runId: string;
  /** 'mission': shown under a mission whose arrival could not get a location. */
  mode?: 'preflight' | 'mission';
  onGood?: () => void;
}) {
  const { t } = useT();
  const g = t.gpsCheck;
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<GpsPreflightVerdict | null>(() => (mode === 'preflight' && readOk(runId) ? 'good' : null));
  const [reloaded, setReloaded] = useState(() => ss(reloadedKey(runId)) === '1');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const platform = gpsHelpPlatform(typeof navigator !== 'undefined' ? navigator.userAgent : '', typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);

  function finish(r: GpsPreflightResult, reask = false, startedAt = 0) {
    const v = gpsPreflightVerdict(r);
    if (reask && v === 'denied' && reaskNext({ verdict: v, elapsedMs: Date.now() - startedAt, reloadedAlready: reloaded }) === 'reload') {
      // The browser refused without showing anything. Safari on iPhone keeps a refusal only for
      // this page, so reload once and ask the moment it is back.
      logClientEvent('client.gps', 'preflight:reask-reload', { error: 'denied', accuracyM: null, phase: 'reask' });
      ssSet(reloadedKey(runId), '1');
      ssSet(pendingKey(runId), String(Date.now()));
      window.location.reload();
      return;
    }
    if (reask && v === 'denied') { ssSet(reloadedKey(runId), '1'); setReloaded(true); }
    const acc = r.ok && typeof r.accuracyM === 'number' ? Math.round(r.accuracyM) : null;
    setVerdict(v);
    setAccuracy(acc);
    setBusy(false);
    try { if (v === 'good') localStorage.setItem(okKey(runId), '1'); } catch { /* the check still showed */ }
    if (v === 'good') { ssSet(reloadedKey(runId), null); setReloaded(false); }
    logClientEvent('client.gps', `${mode}:${v}`, { error: v === 'good' || v === 'weak' ? null : v, accuracyM: acc, phase: reask ? 'reask' : mode });
    if (v === 'good') onGood?.();
  }

  const busyRef = useRef(false);
  function check(reask = false) {
    if (busyRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) { finish({ ok: false, code: 'unsupported' }); return; }
    busyRef.current = true;
    setBusy(true);
    const startedAt = Date.now();
    const done = (r: GpsPreflightResult) => { busyRef.current = false; finish(r, reask, startedAt); };
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => done({ ok: true, accuracyM: p.coords.accuracy }),
        (e) => done({ ok: false, code: e?.code ?? 3 }),
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
      );
    } catch {
      done({ ok: false, code: 3 });
    }
  }

  // Back from a reload that was made to ask again: ask now, so the prompt is simply there.
  useEffect(() => {
    if (!gpsReaskPending(runId)) return;
    ssSet(pendingKey(runId), null);
    check(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  // Back from the phone's settings after a refusal: check by itself, no tap needed.
  const verdictRef = useRef(verdict);
  verdictRef.current = verdict;
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && recheckOnReturn(verdictRef.current)) check(false); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (verdict === 'good') {
    return (
      <div data-testid="gps-check-good" role="status"
        className="flex items-center gap-2.5 rounded-2xl border-2 border-[#15803D]/30 bg-[#15803D]/[0.08] px-4 py-3 text-start">
        <span className="shrink-0 grid place-items-center w-9 h-9 rounded-xl bg-[#15803D] text-white" aria-hidden="true">
          <Icon name="check" className="w-5 h-5" />
        </span>
        <span className="text-sm font-bold text-[#166534]">{accuracy != null ? g.good({ m: accuracy }) : g.goodNoNumber}</span>
      </div>
    );
  }

  // First refusal: offer to ask again (one tap). Only once that has been tried, the settings steps.
  const offerReask = verdict === 'denied' && !reloaded;
  const steps = verdict === 'denied' && !offerReask
    ? (platform === 'ios' ? g.deniedIos : platform === 'android' ? g.deniedAndroid : g.deniedOther)
    : verdict === 'off'
      ? (platform === 'ios' ? g.offIos : platform === 'android' ? g.offAndroid : g.offOther)
      : null;
  const problem = offerReask ? g.deniedReask
    : verdict === 'denied' ? g.deniedTitle
    : verdict === 'off' ? g.offTitle
    : verdict === 'weak' ? g.weak({ m: accuracy })
    : verdict === 'timeout' ? g.timeout
    : verdict === 'unsupported' ? g.unsupported
    : null;
  const bad = verdict === 'denied' || verdict === 'off' || verdict === 'unsupported';

  return (
    <section data-testid="gps-check" aria-labelledby="gps-check-title"
      className={`rounded-2xl border-2 px-4 py-4 text-start space-y-3 ${bad ? 'border-[#B91C1C]/30 bg-[#B91C1C]/[0.06]' : verdict ? 'border-[#B45309]/35 bg-[#B45309]/[0.07]' : 'border-[#0F766E]/30 bg-[#0F766E]/[0.06]'}`}>
      <div className="flex items-start gap-3">
        <span className={`shrink-0 grid place-items-center w-10 h-10 rounded-xl text-white ${bad ? 'bg-[#B91C1C]' : verdict ? 'bg-[#B45309]' : 'bg-[#0F766E]'}`} aria-hidden="true">
          <Icon name="pin" className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <h2 id="gps-check-title" className="text-base font-black text-zinc-100">{mode === 'mission' ? g.missionTitle : g.title}</h2>
          <p className="text-sm text-zinc-300 leading-snug">{problem ?? (mode === 'mission' ? g.missionWhy : g.why)}</p>
        </div>
      </div>
      {steps && (
        <ol data-testid="gps-check-steps" className="space-y-1.5 ps-1">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-zinc-200">
              <span className="shrink-0 grid place-items-center w-6 h-6 rounded-full bg-white/80 border border-glass-border text-xs font-black" aria-hidden="true">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      )}
      <button type="button" onClick={() => check(verdict === 'denied')} disabled={busy} data-testid="gps-check-run"
        className="w-full min-h-[48px] rounded-xl bg-[#0F766E] text-white text-base font-black disabled:opacity-70 inline-flex items-center justify-center gap-2">
        <Icon name={busy ? 'refresh' : 'pin'} className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
        {busy ? g.checking : offerReask ? g.reask : verdict ? g.again : g.run}
      </button>
    </section>
  );
}
