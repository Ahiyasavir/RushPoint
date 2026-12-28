// The join code drawn as separate boxes, like a game PIN (overnight-ux P4). Pure and total.
//
// The screen keeps ONE real <input> (transparent, laid over the boxes): paste, autofill, the
// keyboard's own backspace, the Hebrew keyboard mapping in normalizeJoinCodeInput and every script
// that types into the field keep working on it unchanged. The boxes only DRAW its value, so there is
// no per-box state to split, merge or lose. Pinned by scripts/test-code-boxes.ts.
import { MAX_JOIN_CODE_LEN } from './joinCode';

/** A generated access code is six characters (generateCode in functions/src/runs/index.ts). */
export const JOIN_CODE_BOXES = 6;
/** The shortest code the screen will look up; shorter answers "the code is not complete" instead. */
export const MIN_JOIN_CODE_LEN = 4;

export interface CodeBox { char: string; filled: boolean; active: boolean }

/**
 * One box per character, at least six. A longer hand made code grows the row rather than hiding
 * characters. The box waiting for the next character is `active` while the field has focus; with
 * every box full the last one keeps the mark, because that is the one backspace edits.
 */
export function codeBoxes(code: unknown, focused: boolean): CodeBox[] {
  const value = typeof code === 'string' ? code.slice(0, MAX_JOIN_CODE_LEN) : '';
  const count = Math.min(MAX_JOIN_CODE_LEN, Math.max(JOIN_CODE_BOXES, value.length));
  const activeIndex = focused ? Math.min(value.length, count - 1) : -1;
  return Array.from({ length: count }, (_, i) => ({
    char: value[i] ?? '',
    filled: i < value.length,
    active: i === activeIndex,
  }));
}

/** What the continue button answers with: it is never disabled for a missing code. */
export function codeEntryVerdict(code: unknown): 'empty' | 'short' | 'ready' {
  const len = typeof code === 'string' ? code.length : 0;
  if (len === 0) return 'empty';
  return len < MIN_JOIN_CODE_LEN ? 'short' : 'ready';
}
