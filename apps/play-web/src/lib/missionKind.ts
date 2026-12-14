// player-ui-colour (Ahiya 14.12: "simpler and more colourful"). Research: playful apps (Duolingo)
// paint content in a bright, wide palette on white and avoid grey; hunt apps (Goosechase) lead each
// mission with what KIND of mission it is. So every mission type gets its own colour + icon + word
// on the card, and every quiz choice its own numbered colour. Colour is never the only signal: the
// chip always carries a word and the choice a number (colour-blind players, sunlight).
//
// Class strings are STATIC literals (Tailwind only emits what it can read in source). Each hex is
// at least 4.5:1 against white, pinned by scripts/test-mission-kind.ts.
import type { IconName } from '@rushpoint/shared';
import type { TaskType } from '@rushpoint/shared';

export type MissionKindLabel = 'quiz' | 'photo' | 'code' | 'arrive' | 'done' | 'number' | 'steps' | 'survey' | 'mission';
export interface MissionKind { label: MissionKindLabel; icon: IconName; hex: string; chip: string; tint: string }

export const MISSION_KINDS: Record<TaskType | 'fallback', MissionKind> = {
  quiz:          { label: 'quiz',    icon: 'bulb',        hex: '#7E22CE', chip: 'bg-[#7E22CE] text-white', tint: 'bg-[#7E22CE]/[0.07]' },
  photo:         { label: 'photo',   icon: 'camera',      hex: '#BE185D', chip: 'bg-[#BE185D] text-white', tint: 'bg-[#BE185D]/[0.07]' },
  smart_station: { label: 'code',    icon: 'key',         hex: '#0F766E', chip: 'bg-[#0F766E] text-white', tint: 'bg-[#0F766E]/[0.07]' },
  field:         { label: 'arrive',  icon: 'flag',        hex: '#C2410C', chip: 'bg-[#C2410C] text-white', tint: 'bg-[#C2410C]/[0.07]' },
  geofence:      { label: 'arrive',  icon: 'pin',         hex: '#C2410C', chip: 'bg-[#C2410C] text-white', tint: 'bg-[#C2410C]/[0.07]' },
  self_report:   { label: 'done',    icon: 'checkCircle', hex: '#15803D', chip: 'bg-[#15803D] text-white', tint: 'bg-[#15803D]/[0.07]' },
  numeric:       { label: 'number',  icon: 'hundred',     hex: '#1D4ED8', chip: 'bg-[#1D4ED8] text-white', tint: 'bg-[#1D4ED8]/[0.07]' },
  sequence:      { label: 'steps',   icon: 'shuffle',     hex: '#4338CA', chip: 'bg-[#4338CA] text-white', tint: 'bg-[#4338CA]/[0.07]' },
  survey:        { label: 'survey',  icon: 'ballot',      hex: '#0369A1', chip: 'bg-[#0369A1] text-white', tint: 'bg-[#0369A1]/[0.07]' },
  fallback:      { label: 'mission', icon: 'target',      hex: '#57534E', chip: 'bg-[#57534E] text-white', tint: 'bg-[#57534E]/[0.07]' },
};

export function missionKind(type: TaskType | null | undefined): MissionKind {
  return (typeof type === 'string' && Object.prototype.hasOwnProperty.call(MISSION_KINDS, type) && (type as string) !== 'fallback')
    ? MISSION_KINDS[type as TaskType]
    : MISSION_KINDS.fallback;
}

export interface ChoiceTone { hex: string; badge: string; edge: string }
/** One colour per answer, numbered, chunky bottom edge in the same hue (the "3D" press). */
export const CHOICE_TONES: readonly ChoiceTone[] = [
  { hex: '#1D4ED8', badge: 'bg-[#1D4ED8] text-white', edge: 'border-[#1D4ED8]/35 shadow-[0_4px_0_#1D4ED833]' },
  { hex: '#7E22CE', badge: 'bg-[#7E22CE] text-white', edge: 'border-[#7E22CE]/35 shadow-[0_4px_0_#7E22CE33]' },
  { hex: '#0F766E', badge: 'bg-[#0F766E] text-white', edge: 'border-[#0F766E]/35 shadow-[0_4px_0_#0F766E33]' },
  { hex: '#BE185D', badge: 'bg-[#BE185D] text-white', edge: 'border-[#BE185D]/35 shadow-[0_4px_0_#BE185D33]' },
  { hex: '#B45309', badge: 'bg-[#B45309] text-white', edge: 'border-[#B45309]/35 shadow-[0_4px_0_#B4530933]' },
  { hex: '#15803D', badge: 'bg-[#15803D] text-white', edge: 'border-[#15803D]/35 shadow-[0_4px_0_#15803D33]' },
];

export function choiceTone(index: number): ChoiceTone {
  const i = Number.isInteger(index) && index >= 0 ? index % CHOICE_TONES.length : 0;
  return CHOICE_TONES[i];
}
