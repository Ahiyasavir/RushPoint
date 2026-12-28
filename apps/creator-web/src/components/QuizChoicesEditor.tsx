// Dynamic Quiz answer editor (change: v2.1-builder-shell-redesign).
//
// Replaces the two newline-split textareas with a list of isolated choice rows —
// each its own text input, with a "correct" toggle and a delete button, plus an
// Add choice action. Maps to the unchanged `Task.choices` / `Task.answers` arrays
// via the pure helpers in lib/quizFields.ts, so the on-disk schema is identical
// and the change is fully backward-compatible.
//
// Local row state (seeded once from the task) is the source of truth for the UI so
// clearing a field to retype it never makes the row vanish; the cleaned model is
// pushed to the parent on every change for the existing debounced auto-save.
import { useState } from 'react';
import type { Task } from '@rushpoint/shared';
import {
  type QuizChoice,
  choicesFromTask,
  choicesToTask,
  addChoice,
  removeChoice,
  setChoiceText,
  toggleCorrect,
} from '../lib/quizFields';
import { Button, Input, Label } from './ui';
import { useT } from './LanguageContext';
import { TAP_INLINE } from '../lib/interaction';
import { Icon } from './Icon';

export default function QuizChoicesEditor({
  task,
  onChange,
  revealError = false,
  onTouch,
}: {
  task: Task;
  onChange: (p: Pick<Task, 'choices' | 'answers'>) => void;
  // Reveal gating (change: builder-first-task-flow): the two seeded empty rows
  // below invite authoring, so the "mark a correct answer" message must not
  // greet them. It speaks once the creator has edited the choice list, or once
  // the finish control has revealed every blocker.
  revealError?: boolean;
  onTouch?: () => void;
}) {
  const b = useT().builder;
  const [rows, setRows] = useState<QuizChoice[]>(() => {
    const initial = choicesFromTask(task);
    // Always show at least two empty rows to invite multiple-choice authoring.
    if (initial.length === 0) return [addChoice([])[0], addChoice([])[0]];
    return initial;
  });

  // Update local UI state, then flush the cleaned model up for auto-save.
  const apply = (next: QuizChoice[]) => {
    onTouch?.();
    setRows(next);
    onChange(choicesToTask(next));
  };

  const anyCorrect = rows.some((r) => r.correct && r.text.trim() !== '');

  return (
    <div className="space-y-1.5">
      <Label>{b.answerChoices}</Label>
      <div className="space-y-1">
        {rows.map((row, i) => (
          <div key={row.id} className="flex items-center gap-2">
            {/* A branded toggle, not the OS checkbox (change: overnight-ux-2026-12-15):
                the native box rendered as a blue 14px square, a target nobody could hit
                on a phone and a colour from outside the product. 44px, a drawn check,
                and aria-pressed says the state. */}
            <button
              type="button"
              aria-pressed={row.correct}
              aria-label={b.markCorrectAria(i + 1)}
              onClick={() => apply(toggleCorrect(rows, row.id))}
              className={`shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg border inline-flex items-center justify-center gap-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60 ${
                row.correct ? 'border-rp-go bg-rp-go/15 text-ink-go' : 'border-[--rp-border] bg-[--surface-1] text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2]'}`}
            >
              <Icon name="check" className={`w-4 h-4 ${row.correct ? '' : 'opacity-40'}`} />
              <span>{b.correct}</span>
            </button>
            <Input
              value={row.text}
              onChange={(e) => apply(setChoiceText(rows, row.id, e.target.value))}
              placeholder={b.choicePlaceholder(i + 1)}
              className="flex-1 min-w-0"
              dir="auto"
            />
            <button
              type="button"
              onClick={() => apply(removeChoice(rows, row.id))}
              className={`${TAP_INLINE} text-neon-red shrink-0 rounded hover:bg-neon-red/10 disabled:opacity-30 disabled:hover:bg-transparent`}
              aria-label={`${b.deleteTask} ${i + 1}`}
              disabled={rows.length <= 1}
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      <Button variant="ghost" className="text-xs" onClick={() => apply(addChoice(rows))}>
        + {b.addChoice}
      </Button>

      {revealError && !anyCorrect && (
        <p className="text-[13px] text-ink-amber">
          {b.quizNeedsCorrect}
        </p>
      )}
    </div>
  );
}
