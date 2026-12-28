// A canvas that is not in the page draws left to right, so Hebrew punctuation lands on the wrong
// side of the share images ("!סיימנו" shown as "סיימנו!" mirrored). Every card sets the direction
// from the text it draws.
import { readFileSync } from 'node:fs';
import { drawText, textDirection } from '../apps/play-web/src/lib/canvasText';

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) failed++;
};

check('Hebrew is right to left', textDirection('סיימנו!') === 'rtl');
check('English is left to right', textDirection('FINISHED!') === 'ltr');
check('the first letter decides', textDirection('40 נקודות') === 'rtl' && textDirection('Team הברקים') === 'ltr');
check('digits and signs alone stay left to right', textDirection('#1') === 'ltr' && textDirection('1:36') === 'ltr' && textDirection('') === 'ltr');

const drawn: string[] = [];
const ctx = {
  direction: 'inherit' as string,
  fillText(t: string, x: number, y: number) { drawn.push(`${this.direction}|${t}|${x},${y}`); },
};
drawText(ctx as never, 'כל הכבוד!', 1, 2);
drawText(ctx as never, '#1', 3, 4);
drawText(ctx as never, 'RushPoint?', 5, 6, 'מה זה');
check('each string is drawn in its own direction', drawn[0] === 'rtl|כל הכבוד!|1,2' && drawn[1] === 'ltr|#1|3,4');
check('a wrapped line follows its paragraph', drawn[2] === 'rtl|RushPoint?|5,6');

for (const card of ['storyCard', 'podiumCard', 'challengeCard', 'recapCollage']) {
  const src = readFileSync(new URL(`../apps/play-web/src/lib/${card}.ts`, import.meta.url), 'utf8');
  check(`${card} draws through drawText`, src.includes('drawText(ctx') && !src.includes('ctx.fillText('));
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL CANVAS TEXT DIRECTION TESTS PASSED');
process.exit(0);
