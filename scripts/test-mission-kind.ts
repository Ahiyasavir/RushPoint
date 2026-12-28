// player-ui-colour (Ahiya 14.12: "simpler and more colourful"): every mission type has its own
// colour and icon on the mission card, the way the strongest playful apps colour-code content.
// The colour is decoration, never the only signal: the chip always carries a word too.
import { missionKind, MISSION_KINDS, choiceTone, CHOICE_TONES } from '../apps/play-web/src/lib/missionKind';
import { contrastRatio } from './lib/playA11yScan';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(detail ?? '')); }
};
const TYPES = ['field', 'smart_station', 'photo', 'self_report', 'quiz', 'numeric', 'geofence', 'sequence', 'survey'] as const;

for (const type of TYPES) {
  const k = missionKind(type);
  check(`${type} has a kind with an icon and a label key`, !!k && typeof k.icon === 'string' && typeof k.label === 'string', k);
}
check('an unknown type falls back to a neutral kind, never throws', missionKind('nope' as never).label === 'mission' && missionKind(undefined as never).label === 'mission');
check('kinds are visually distinct (at least 6 colours)', new Set(Object.values(MISSION_KINDS).map((k) => k.hex)).size >= 6);
for (const k of Object.values(MISSION_KINDS)) {
  check(`white chip text on ${k.hex} passes AA (4.5:1)`, contrastRatio('#FFFFFF', k.hex) >= 4.5, contrastRatio('#FFFFFF', k.hex));
}
for (const tone of CHOICE_TONES) {
  check(`white choice number on ${tone.hex} passes AA`, contrastRatio('#FFFFFF', tone.hex) >= 4.5, contrastRatio('#FFFFFF', tone.hex));
}
check('choice tones cycle and never throw', choiceTone(0) === CHOICE_TONES[0] && choiceTone(CHOICE_TONES.length) === CHOICE_TONES[0] && choiceTone(-1) === CHOICE_TONES[0]);
// Tailwind sees only static class strings: every class must be a literal, never built.
check('class strings are literals carrying their hex', Object.values(MISSION_KINDS).every((k) => k.chip.includes(k.hex)) && CHOICE_TONES.every((c) => c.badge.includes(c.hex)));

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL MISSION KIND TESTS PASSED');
process.exit(0);
