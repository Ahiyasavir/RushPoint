// video-must-have-sound (race 10.12 debrief #18): the browser half. A live level meter on the
// recording stream (works on iPhone Safari, where decoding the finished .mov does not), and a
// decode-and-measure for a clip picked from the phone's own camera. Every failure resolves to
// "unknown", which never warns: a diagnostic must not stand between a team and its mission.
import { rmsLevel, recordedSoundVerdict, decodedSoundVerdict, type SoundVerdict } from './videoSound';

type AudioCtor = typeof AudioContext;
function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  return (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) ?? null;
}

export interface SoundMeter { stop(): { verdict: SoundVerdict; peakRms: number | null } }

export function startSoundMeter(stream: MediaStream): SoundMeter {
  const audioTracks = stream.getAudioTracks?.().length ?? 0;
  let peak: number | null = null;
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  try {
    const Ctor = audioCtor();
    if (Ctor && audioTracks > 0) {
      ctx = new Ctor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      void ctx.resume?.().catch(() => undefined);
      timer = setInterval(() => {
        try {
          analyser.getFloatTimeDomainData(buf);
          const level = rmsLevel(buf);
          peak = peak === null ? level : Math.max(peak, level);
        } catch { /* keep the last reading */ }
      }, 250);
    }
  } catch { peak = null; }
  return {
    stop() {
      if (timer) clearInterval(timer);
      try { void ctx?.close(); } catch { /* ignore */ }
      return { verdict: recordedSoundVerdict({ audioTracks, peakRms: peak }), peakRms: peak };
    },
  };
}

/** Decode a picked clip and measure it. Bounded in time; any failure is "unknown". */
export async function measurePickedClip(file: Blob, timeoutMs = 8000): Promise<{ verdict: SoundVerdict; peakRms: number | null }> {
  const Ctor = audioCtor();
  if (!Ctor) return { verdict: 'unknown', peakRms: null };
  let ctx: AudioContext | null = null;
  try {
    ctx = new Ctor();
    const bytes = await file.arrayBuffer();
    const decoded = await Promise.race([
      ctx.decodeAudioData(bytes),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!decoded) return { verdict: 'unknown', peakRms: null };
    let rms = 0;
    for (let c = 0; c < decoded.numberOfChannels; c++) rms = Math.max(rms, rmsLevel(decoded.getChannelData(c)));
    return { verdict: decodedSoundVerdict({ decoded: true, channels: decoded.numberOfChannels, rms }), peakRms: rms };
  } catch {
    return { verdict: 'unknown', peakRms: null };
  } finally {
    try { void ctx?.close(); } catch { /* ignore */ }
  }
}
