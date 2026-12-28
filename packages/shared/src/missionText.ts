// Mission text as steps + story (change: jaffa-race-screens). Pure and total.
// Numbered lines written by the creator ("1. go to..", "2) find..") become the steps; everything else is
// the story and folds away. Text without at least two steps is returned whole and never folded.

export interface MissionText { steps: string[]; story: string; foldStory: boolean }

const STEP = /^\s*(\d{1,2})\s*[.)]\s+(\S.*)$/;

export function splitMissionText(text: unknown): MissionText {
  const raw = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim() : '';
  const whole: MissionText = { steps: [], story: raw, foldStory: false };
  if (!raw) return whole;
  const steps: string[] = [];
  const rest: string[] = [];
  for (const line of raw.split('\n')) {
    const m = STEP.exec(line);
    // Only the next number in order is a step, so a date or a list of years is not mistaken for one.
    if (m && Number(m[1]) === steps.length + 1) steps.push(m[2].trim());
    else rest.push(line);
  }
  if (steps.length < 2) return whole;
  const story = rest.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { steps, story, foldStory: story !== '' };
}
