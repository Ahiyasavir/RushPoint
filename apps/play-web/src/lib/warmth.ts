// "Getting warmer": the sealed located mission's distance badge (race 10.12 debrief,
// player feel). While a team walks to a mission that opens on arrival, the distance is
// the one number that matters, so it is drawn as a game rather than a line of text:
// a colour step by distance, an arrow when the team really moved closer or farther,
// and ONE hurry cue on first crossing into the last 50 m.
//
// Pure and total (pinned by scripts/test-warmth-badge.ts): nonsense input reads as the
// neutral "far" look, never as "you are here", and never throws.

export type WarmthBucket = 'far' | 'm500' | 'm200' | 'm80' | 'm30';

export const WARMTH_BUCKETS: readonly WarmthBucket[] = ['far', 'm500', 'm200', 'm80', 'm30'];

/** Which colour step a distance in metres falls in. Total: bad input is 'far'. */
export function warmthBucket(meters: number): WarmthBucket {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return 'far';
  if (meters <= 30) return 'm30';
  if (meters <= 80) return 'm80';
  if (meters <= 200) return 'm200';
  if (meters <= 500) return 'm500';
  return 'far';
}

// Static class strings ONLY (Tailwind sees literals, never a built name). Text shades
// are 700+ or ink tokens: both apps are light, so a pale shade would vanish outdoors.
const WARMTH_CLASS: Record<WarmthBucket, string> = {
  far:  'bg-app-raised border-glass-border text-zinc-100',
  m500: 'bg-amber-50 border-amber-300 text-amber-800',
  m200: 'bg-orange-50 border-orange-400 text-orange-800',
  m80:  'bg-rp-fire/15 border-rp-fire text-ink-fire',
  m30:  'bg-green-50 border-green-600 text-green-800',
};

export function warmthClass(bucket: WarmthBucket): string {
  return WARMTH_CLASS[bucket] ?? WARMTH_CLASS.far;
}

/** A move smaller than this is GPS wobble, not walking. */
export const TREND_STEP_METERS = 15;

export interface Trend {
  /** The distance the last arrow was judged from (null before the first fix). */
  anchor: number | null;
  direction: 'closer' | 'farther' | null;
}

/**
 * Fold one new distance into the trend. The anchor moves only when the team really
 * moved TREND_STEP_METERS from it, so wobble back and forth can never add up to an
 * arrow; the last real arrow stays until the next real move.
 */
export function nextTrend(prev: Trend, meters: number): Trend {
  const state: Trend = prev && typeof prev === 'object'
    ? { anchor: typeof prev.anchor === 'number' && Number.isFinite(prev.anchor) ? prev.anchor : null, direction: prev.direction ?? null }
    : { anchor: null, direction: null };
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return state;
  if (state.anchor === null) return { anchor: meters, direction: null };
  const delta = meters - state.anchor;
  if (Math.abs(delta) < TREND_STEP_METERS) return state;
  return { anchor: meters, direction: delta < 0 ? 'closer' : 'farther' };
}

/** The last stretch: crossing into it plays the hurry cue once. */
export const HURRY_LINE_METERS = 50;

/**
 * Did this reading cross INTO the hurry line? Needs a previous reading outside it,
 * so a team that opens the card already standing there is not buzzed for nothing.
 */
export function hurryCrossing(prevMeters: number | null, meters: number, alreadyCued: boolean): boolean {
  if (alreadyCued) return false;
  if (typeof prevMeters !== 'number' || !Number.isFinite(prevMeters) || prevMeters < 0) return false;
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return false;
  return prevMeters > HURRY_LINE_METERS && meters <= HURRY_LINE_METERS;
}
