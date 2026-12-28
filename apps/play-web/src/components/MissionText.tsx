import { useState } from 'react';
import { splitMissionText } from '@rushpoint/shared';
import { useT } from '../i18nContext';

// Mission text (change: jaffa-race-screens): numbered lines become steps and the story folds under them.
// Text with no numbered steps is shown whole. The parent keys it per mission, so a story opened on one
// mission is not open on the next.
export default function MissionText({ text }: { text: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const { steps, story, foldStory } = splitMissionText(text);
  const body = story && <p dir="auto" className="text-zinc-300 text-base leading-relaxed mb-3 whitespace-pre-line" data-testid="mission-story">{story}</p>;
  if (steps.length === 0) return body || null;
  return (
    <>
      <ol className="mb-2 space-y-2.5" data-testid="mission-steps">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3">
            <span aria-hidden="true" className="shrink-0 grid place-items-center w-7 h-7 rounded-full bg-[#1c1917] text-white text-sm font-bold">{i + 1}</span>
            <span dir="auto" className="min-w-0 pt-0.5 text-base leading-snug text-zinc-200">{s}</span>
          </li>
        ))}
      </ol>
      {foldStory && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="mission-story-toggle"
          className="mx-auto flex items-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-zinc-300">
          {t.flow.fullStory}<span aria-hidden="true" className={`text-[10px] ${open ? 'rotate-180' : ''}`}>▼</span>
        </button>
      )}
      {open && body}
    </>
  );
}
