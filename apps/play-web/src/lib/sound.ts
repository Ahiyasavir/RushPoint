// Audio + haptic feedback for the field game (change: audio-haptic-feedback).
//
// Sounds are SYNTHESIZED in-code via the Web Audio API — short oscillator/gain
// envelopes, no audio asset files, nothing fetched. Each cue also fires a device
// vibration via the existing haptics helper. Both are governed by ONE persistent
// mute toggle (store.loadSound()). Everything degrades silently: no Web Audio, no
// Vibration API, or audio not yet unlocked (iOS autoplay policy) → no-op, never a
// throw, never a queued-then-replayed cue.
import { haptic } from './haptics';
import { loadSound } from '../store';
import { playReward, warmReward, type RewardSound } from './rewardSound';

// ── Pure, DOM-free core (unit-tested in scripts/test-sound.ts) ───────────────

// hurry / tick / timeUp: the mission countdown's moments (change: mission-countdown-fuse).
// wrong: a wrong answer, and ONLY a wrong answer (race 10.12 debrief, player feel).
export type Cue = 'task' | 'stage' | 'alert' | 'rankUp' | 'hurry' | 'tick' | 'timeUp' | 'wrong';

export const CUES: Cue[] = ['task', 'stage', 'alert', 'rankUp', 'hurry', 'tick', 'timeUp', 'wrong'];

/** A short synthesizable envelope: notes played in sequence over durationMs. */
export interface Envelope {
  /** Frequencies (Hz) played as a quick sequence — one entry = a single blip. */
  freqs: number[];
  /** Total envelope length in milliseconds. */
  durationMs: number;
  type: OscillatorType;
  /** Peak gain in (0,1]. Kept modest so cues are a confirmation, not a jolt. */
  gain: number;
}

export const ENVELOPES: Record<Cue, Envelope> = {
  // Single soft blip — frequent, so it stays gentle.
  task:   { freqs: [660],            durationMs: 120, type: 'sine',     gain: 0.18 },
  // Two-note rising — a small "level up".
  stage:  { freqs: [523, 784],       durationMs: 220, type: 'triangle', gain: 0.22 },
  // Three-note arpeggio — a celebratory rank climb.
  rankUp: { freqs: [523, 659, 988],  durationMs: 300, type: 'triangle', gain: 0.22 },
  // Urgent two-tone — shared by SOS send and staff SOS receive.
  alert:  { freqs: [880, 620, 880],  durationMs: 260, type: 'square',   gain: 0.25 },
  // Countdown: two quick rising notes at half time / the final stretch: "move!", not an alarm.
  hurry:  { freqs: [740, 988],       durationMs: 160, type: 'triangle', gain: 0.2 },
  // One short high click per second in the last seconds. Very short and quiet: it repeats.
  tick:   { freqs: [1320],           durationMs: 50,  type: 'square',   gain: 0.08 },
  // Time up: a falling buzz.
  timeUp: { freqs: [440, 330, 220],  durationMs: 420, type: 'sawtooth', gain: 0.18 },
  // Wrong answer: one short, low, soft dip. A nudge to try again, never a buzzer of shame.
  wrong:  { freqs: [220, 175],       durationMs: 180, type: 'triangle', gain: 0.2 },
};

/**
 * The cues that say "you did it" are real struck sounds (rewardSound.ts). Their ENVELOPES stay as the
 * fallback, so a device that cannot build the graph still hears something.
 */
const REWARD_CUES: Partial<Record<Cue, RewardSound>> = { task: 'task', stage: 'stage', rankUp: 'rankUp' };

/** Haptic pattern paired with each cue (see lib/haptics.ts). */
export const CUE_HAPTIC: Record<Cue, 'tap' | 'success' | 'warn' | 'error'> = {
  task:   'success',
  stage:  'success',
  rankUp: 'success',
  alert:  'error',
  hurry:  'warn',
  tick:   'tap',
  timeUp: 'error',
  wrong:  'warn',
};

/**
 * A buzz of its own for a cue that must feel unlike every other (used instead of the
 * CUE_HAPTIC pattern). Only `wrong` has one: two short thumps, so a team learns the
 * feel of a miss without looking at the screen.
 */
export const CUE_VIBRATE: Partial<Record<Cue, number[]>> = {
  wrong: [70, 50, 70],
};

/** Vibrate a custom pattern: feature detected, silent under reduced motion, never throws. */
function vibratePattern(pattern: number[]): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    navigator.vibrate(pattern);
  } catch {
    /* unsupported / blocked: silent no-op */
  }
}

/** Whether a leaderboard change is a genuine improvement (strictly lower rank). */
export function isRankUp(prev: number | undefined, next: number | undefined): boolean {
  if (typeof prev !== 'number' || typeof next !== 'number') return false;
  if (!Number.isFinite(prev) || !Number.isFinite(next)) return false;
  if (prev < 1 || next < 1) return false; // ranks are 1-based; guard nonsense
  return next < prev;
}

/** The mute gate: feedback fires only when sound is enabled. */
export function shouldFeedback(soundEnabled: boolean): boolean {
  return soundEnabled === true;
}

/** How long after a cue a REDUNDANT one is swallowed (change: test-mode-game-feel). */
export const QUIET_WINDOW_MS = 1_500;

/**
 * Should a backstop cue be swallowed because one just played?
 *
 * Two paths cue the same completion: the submit handler fires the moment the
 * server answers, and PlayScreen's poll effect fires when the completed-task count
 * grows on the next refresh. The poll effect has to stay — it is the only cue for a
 * completion this device did not submit (a staff photo approval, a geofence auto
 * check-in) — so the duplicate is suppressed at the cue instead, by time.
 *
 * Total, and fails OPEN: an unknown/nonsense last-cue time means "nothing played
 * recently", so a missing cue is never traded for a suppressed one.
 */
export function withinQuietWindow(lastAt: number | null, now: number, windowMs = QUIET_WINDOW_MS): boolean {
  if (typeof lastAt !== 'number' || !Number.isFinite(lastAt)) return false;
  if (typeof now !== 'number' || !Number.isFinite(now)) return false;
  const since = now - lastAt;
  if (since < 0) return false; // clock moved backwards — treat as quiet
  return since < windowMs;
}

// ── Web Audio plumbing (DOM-bound; not imported by the pure test) ────────────

let ctx: AudioContext | null = null;

type AudioCtor = typeof AudioContext;
function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * Create or resume the shared AudioContext. Must be called from a user gesture
 * (tap/click/keydown) to satisfy the iOS/Safari autoplay policy. Idempotent and
 * a silent no-op where Web Audio is unavailable.
 */
export function unlockAudio(): void {
  try {
    const Ctor = audioCtor();
    if (!Ctor) return;
    if (!ctx) {
      ctx = new Ctor({ latencyHint: 'interactive' });
      warmReward(ctx);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* unsupported / blocked — silent no-op */
  }
}

/**
 * Play the synthesized cue. Drops silently (never queues) if the context is
 * missing or not yet unlocked (running). Never throws.
 */
export function playCue(cue: Cue): void {
  try {
    if (!ctx || ctx.state !== 'running') return; // not unlocked → drop, don't queue
    const reward = REWARD_CUES[cue];
    if (reward) {
      try { playReward(ctx, reward); return; } catch { /* fall through to the plain envelope */ }
    }
    const env = ENVELOPES[cue];
    const now = ctx.currentTime;
    const total = env.durationMs / 1000;
    const step = total / env.freqs.length;
    env.freqs.forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gainNode = ctx!.createGain();
      osc.type = env.type;
      osc.frequency.value = freq;
      const start = now + i * step;
      const end = start + step;
      // Quick attack, exponential release so notes don't click.
      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(env.gain, start + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gainNode).connect(ctx!.destination);
      osc.start(start);
      osc.stop(end);
    });
  } catch {
    /* audio glitch — never break the surrounding flow */
  }
}

/**
 * Fire the unified cue: sound + vibration, gated by the persistent mute toggle.
 * When sound is off, neither plays.
 */
let lastCueAt: number | null = null;

export function feedback(cue: Cue): void {
  if (!shouldFeedback(loadSound())) return;
  lastCueAt = Date.now();
  playCue(cue);
  const custom = CUE_VIBRATE[cue];
  if (custom) vibratePattern(custom);
  else haptic(CUE_HAPTIC[cue]);
}

/**
 * Fire a cue only if nothing cued in the last `QUIET_WINDOW_MS`.
 *
 * For BACKSTOP cues — the poll-driven ones that exist to catch a change this
 * device did not cause. A cue the player's own tap earned should call `feedback`
 * directly and always play.
 */
export function feedbackIfQuiet(cue: Cue): void {
  if (withinQuietWindow(lastCueAt, Date.now())) return;
  feedback(cue);
}

/**
 * The cue's SOUND only, gated by the same mute toggle. For a cue that repeats (the countdown's
 * per second tick): the last seconds carry ONE buzz of their own (lib/realUrgency.ts), not one per
 * second.
 */
export function feedbackSoundOnly(cue: Cue): void {
  if (!shouldFeedback(loadSound())) return;
  lastCueAt = Date.now();
  playCue(cue);
}
