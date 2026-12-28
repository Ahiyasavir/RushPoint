// video-must-have-sound (race 10.12 debrief #18): clips reached the organizers with no sound.
// The phone warns before sending, ONLY on proof: no audio track while recording, or a level that
// never left silence. A picked file that cannot be decoded (iPhone .mov in WebAudio, a WebKit bug)
// is "unknown" and never warns. Pure: apps/play-web/src/lib/videoSound.ts.
import { rmsLevel, recordedSoundVerdict, decodedSoundVerdict, SILENCE_RMS } from '../apps/play-web/src/lib/videoSound';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) console.log(`  ok  ${name}`); else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}

// 1. rmsLevel
check('silence is 0', rmsLevel(new Float32Array(1000)) === 0);
const sine = new Float32Array(4800).map((_, i) => 0.5 * Math.sin(i / 10));
check('a 0.5 sine is about 0.35', Math.abs(rmsLevel(sine) - 0.3536) < 0.01, String(rmsLevel(sine)));
check('empty is 0', rmsLevel(new Float32Array(0)) === 0);
check('junk is 0', rmsLevel(null as never) === 0);
check('NaN samples are ignored', rmsLevel(Float32Array.from([NaN, 0.5, -0.5])) > 0);

// 2. recorded (live meter during the take)
check('no audio track: silent', recordedSoundVerdict({ audioTracks: 0, peakRms: null }) === 'silent');
check('a track that never rose above silence: silent', recordedSoundVerdict({ audioTracks: 1, peakRms: SILENCE_RMS / 4 }) === 'silent');
check('a track with real level: sound', recordedSoundVerdict({ audioTracks: 1, peakRms: 0.05 }) === 'sound');
check('a track with no meter reading: unknown, never silent', recordedSoundVerdict({ audioTracks: 1, peakRms: null }) === 'unknown');
check('junk: unknown', recordedSoundVerdict(null as never) === 'unknown');

// 3. picked file (decoded)
check('decode failed: unknown', decodedSoundVerdict({ decoded: false }) === 'unknown');
check('decoded, no channels: silent', decodedSoundVerdict({ decoded: true, channels: 0, rms: 0 }) === 'silent');
check('decoded, quiet: silent', decodedSoundVerdict({ decoded: true, channels: 2, rms: SILENCE_RMS / 10 }) === 'silent');
check('decoded, audible: sound', decodedSoundVerdict({ decoded: true, channels: 1, rms: 0.1 }) === 'sound');
check('junk: unknown', decodedSoundVerdict(undefined as never) === 'unknown');

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nvideo-sound: all passed');
