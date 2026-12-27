// Text on the share images. A canvas that is not in the page draws left to right, so Hebrew
// punctuation lands on the wrong side. Like dir="auto": the first letter decides.
const LETTER = /[A-Za-z\u00C0-\u024F\u0590-\u08FF]/;

export function textDirection(text: string): 'rtl' | 'ltr' {
  const first = LETTER.exec(text)?.[0];
  return first && first >= '\u0590' ? 'rtl' : 'ltr';
}

/** `paragraph`: the whole text a wrapped line came from, so every line keeps its direction. */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, paragraph = text): void {
  ctx.direction = textDirection(paragraph);
  ctx.fillText(text, x, y);
}
