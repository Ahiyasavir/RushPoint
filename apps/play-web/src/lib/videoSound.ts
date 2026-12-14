// video-must-have-sound (race 10.12 debrief #18). A clip that reaches the organizers without
// sound is a mission redone. The verdict warns ONLY on proof (research: WebKit cannot decode the
// audio of an iPhone .mov in WebAudio even when it plays with sound, so a failed decode proves
// nothing). Recording in the app: the stream's audio tracks and a live level meter. A picked file:
// decode it and measure. Pure and total: scripts/test-video-sound.ts.

export type SoundVerdict = 'sound' | 'silent' | 'unknown';

/** Below this the clip is silence (about -54 dBFS): a quiet room still measures above it. */
export const SILENCE_RMS = 0.002;

export function rmsLevel(samples: ArrayLike<number> | null | undefined): number {
  if (!samples || typeof samples.length !== 'number' || samples.length === 0) return 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    sum += v * v;
    n++;
  }
  return n === 0 ? 0 : Math.sqrt(sum / n);
}

export function recordedSoundVerdict(r: { audioTracks: number; peakRms: number | null } | null | undefined): SoundVerdict {
  if (!r || typeof r !== 'object') return 'unknown';
  if (r.audioTracks === 0) return 'silent';
  if (typeof r.peakRms !== 'number' || !Number.isFinite(r.peakRms)) return 'unknown';
  return r.peakRms < SILENCE_RMS ? 'silent' : 'sound';
}

export function decodedSoundVerdict(r: { decoded: boolean; channels?: number; rms?: number } | null | undefined): SoundVerdict {
  if (!r || typeof r !== 'object' || r.decoded !== true) return 'unknown';
  if (r.channels === 0) return 'silent';
  if (typeof r.rms !== 'number' || !Number.isFinite(r.rms)) return 'unknown';
  return r.rms < SILENCE_RMS ? 'silent' : 'sound';
}
