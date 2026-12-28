import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { parseStationQrPayload } from '@rushpoint/shared';
import { useT } from '../i18nContext';
import { Button, Input } from './ui';
import FullSheet from './FullSheet';

// Lazy loaded (React.lazy in TaskRunner) so jsQR + the camera code stay OUT of
// the main bundle — same rule as the MapLibre map chunk. This component owns a
// camera MediaStream + a requestAnimationFrame decode loop; every hit is gated
// through parseStationQrPayload (a foreign QR is named on screen, never
// submitted), and the first RP1: payload fires onDecode once and stops. All
// media tracks are stopped and the RAF loop cancelled on every unmount path —
// a camera stream must never outlive the component.

// Native Barcode Detection API (Chromium on Android) — typed locally so we need
// no @types package. jsQR is the cross-browser canvas fallback.
interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> }
interface BarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike;
}

export default function QrScanner({ onDecode, onClose, codeLabel, parse = parseStationQrPayload, hint, foreignText, typeLabel }: {
  /** What the typed code is called on this mission. */
  codeLabel: string;
  onDecode: (code: string) => void;
  onClose: () => void;
  /** What a scanned QR means; null = not ours. Default: a station code (the join screen reads links). */
  parse?: (raw: string) => string | null;
  hint?: string;
  foreignText?: string;
  typeLabel?: string;
}) {
  const { t } = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [typed, setTyped] = useState('');
  const [denied, setDenied] = useState(false);
  // jaffa-race-fixes: silence over a foreign code looked like a broken scanner.
  const [foreign, setForeign] = useState(false);
  // Issue 51: TaskRunner passes a new onDecode every render, and the camera effect used to depend
  // on it, so every team-state refresh stopped the camera and opened it again ("it keeps turning
  // off and on"). The camera opens ONCE per mount; the latest callback is read through this ref.
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const parseRef = useRef(parse);
  parseRef.current = parse;

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');

    const win = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
    const detector = win.BarcodeDetector ? new win.BarcodeDetector({ formats: ['qr_code'] }) : null;

    // A single decoded string → parse, and if it is one of ours, fire once.
    function handle(raw: string | null | undefined): boolean {
      if (typeof raw !== 'string') return false;
      const code = parseRef.current(raw);
      if (code == null) {
        // A blank read is a camera glitch, not a foreign code.
        if (raw.trim()) setForeign(true);
        return false;
      }
      onDecodeRef.current(code);
      return true;
    }

    async function tick() {
      if (cancelled || !video || video.readyState < 2) {
        raf = requestAnimationFrame(tick);
        return;
      }
      try {
        if (detector) {
          const hits = await detector.detect(video);
          for (const h of hits) {
            if (handle(h.rawValue)) return;
          }
        } else {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (w && h) {
            canvas.width = w;
            canvas.height = h;
            const g = canvas.getContext('2d', { willReadFrequently: true });
            if (g) {
              g.drawImage(video, 0, 0, w, h);
              const img = g.getImageData(0, 0, w, h);
              const found = jsQR(img.data, w, h);
              if (found && handle(found.data)) return;
            }
          }
        }
      } catch {
        // A transient decode error is not fatal — keep scanning.
      }
      if (!cancelled) raf = requestAnimationFrame(tick);
    }

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        raf = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) setDenied(true);
      }
    })();

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      if (video) video.srcObject = null;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  return (
    <FullSheet title={t.flow.scanTitle} onClose={onClose} closeLabel={t.flow.close} testid="qr-sheet" bodyClassName="space-y-3"
      footer={(
        // The way out of a code that will not scan, without leaving the camera (jaffa-race-screens).
        <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) onDecode(typed.trim()); }}>
          <label htmlFor="qr-typed" className="mb-1.5 block text-sm text-zinc-400">{typeLabel ?? t.flow.typeInstead}</label>
          <div className="flex gap-2">
            <Input id="qr-typed" value={typed} dir={typed ? 'auto' : undefined} onChange={(e) => setTyped(e.target.value)} placeholder={codeLabel}
              autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" data-testid="qr-typed" className="!py-3 min-w-0" />
            <Button type="submit" disabled={!typed.trim()} data-testid="qr-typed-submit" className="!w-auto shrink-0 !py-3 px-6">{t.flow.confirm}</Button>
          </div>
        </form>
      )}>
      {denied ? (
        <p className="text-sm text-zinc-500 text-center">{t.task.cameraDenied}</p>
      ) : (
        <>
          <div className="relative w-full overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: '1 / 1', maxHeight: '45dvh' }}>
            <video ref={videoRef} playsInline autoPlay muted
              className="absolute inset-0 w-full h-full object-cover" />
          </div>
          {foreign ? (
            <p role="alert" data-testid="qr-foreign" className="rounded-xl bg-rp-amber/15 border border-rp-amber/40 px-3 py-2 text-sm font-semibold text-ink-amber text-center">
              {foreignText ?? t.task.scanForeign}
            </p>
          ) : (
            <p className="text-sm text-zinc-500 text-center">{hint ?? t.task.scanQrHint}</p>
          )}
        </>
      )}
    </FullSheet>
  );
}
