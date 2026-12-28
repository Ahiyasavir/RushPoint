// Which story beats the play screen shows right now, as ONE card (change: player-simplify, E).
//
// A chapter closes with an outro and the next opens with an intro. Shown one after the other
// they were two blocking overlays and two "continue" taps in a row, with nothing in between.
// When both are pending they become one card: the outro first, then the intro, one tap, and
// that tap marks both seen.
//
// Pure and total: no React, no storage (the caller passes `seen`), no throw.
import { beatHasContent, type StoryBeat } from '@rushpoint/shared';

export interface StoryNarrativeInput {
  stageId?: string;
  order?: number;
  title?: string;
  status?: string;
  narrative?: { intro?: StoryBeat; outro?: StoryBeat } | null;
}

export interface StoryCardBeat {
  sid: string;
  kind: 'intro' | 'outro';
  order: number;
  stageTitle: string;
  beat: StoryBeat;
}

export interface StoryCardPlan {
  /** One or two beats, outro first. Never empty. */
  beats: StoryCardBeat[];
}

function safeSeen(seen: (sid: string, kind: 'intro' | 'outro') => boolean, sid: string, kind: 'intro' | 'outro'): boolean {
  try { return seen(sid, kind) === true; } catch { return false; }
}

function valid(n: unknown): n is StoryNarrativeInput & { stageId: string; order: number } {
  if (!n || typeof n !== 'object') return false;
  const x = n as StoryNarrativeInput;
  return typeof x.stageId === 'string' && x.stageId !== '' && typeof x.order === 'number' && Number.isFinite(x.order);
}

export function planStoryCard(
  narratives: ReadonlyArray<StoryNarrativeInput | null> | null | undefined,
  seen: (sid: string, kind: 'intro' | 'outro') => boolean,
): StoryCardPlan | null {
  if (!Array.isArray(narratives)) return null;
  const list = narratives.filter(valid);
  const completed = list.filter((n) => n.status === 'completed').sort((a, b) => b.order - a.order)[0];
  const active = list.find((n) => n.status === 'active');

  const beats: StoryCardBeat[] = [];
  const outro = completed?.narrative?.outro;
  if (completed && beatHasContent(outro) && !safeSeen(seen, completed.stageId, 'outro')) {
    beats.push({ sid: completed.stageId, kind: 'outro', order: completed.order, stageTitle: completed.title ?? '', beat: outro! });
  }
  const intro = active?.narrative?.intro;
  if (active && beatHasContent(intro) && !safeSeen(seen, active.stageId, 'intro')) {
    // Glue only forwards: an intro of a stage that is not AFTER the completed one belongs to a
    // different moment, so it waits for its own card.
    const follows = !completed || active.order > completed.order;
    if (beats.length === 0 || follows) {
      beats.push({ sid: active.stageId, kind: 'intro', order: active.order, stageTitle: active.title ?? '', beat: intro! });
    }
  }
  return beats.length > 0 ? { beats } : null;
}
