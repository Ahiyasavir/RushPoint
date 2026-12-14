// ─── Launch checks (change: launch-checks; race 10.12 debrief #9, מ5 מ6) ──────────────────────
// Pure and total. `launchPlaceholders` finds authoring placeholders ("[שם הרחוב]") still in text
// players will read; launchRun refuses while any remain. `launchWarnings` names settings that hurt
// the 10.12 race but may be intended, so the Builder shows them and never blocks on them.
import type { Game, Task } from './types';

export interface LaunchPlaceholder { stageId?: string; taskId?: string; field: string; text: string }
export type LaunchWarningCode = 'singleTeamStation' | 'shortLocatedLimit';
export interface LaunchWarning { code: LaunchWarningCode; stageId: string; taskId: string }

/** A located mission needs walking time: under this its clock is mostly the walk. */
export const SHORT_LOCATED_LIMIT_MIN = 15;

// "[something]" not followed by "(" (a markdown link), with a non-blank inside, up to 40 chars.
const PLACEHOLDER = /\[([^\]\n]{1,40})\](?!\()/g;

function placeholdersIn(text: unknown): string[] {
  if (typeof text !== 'string' || !text.includes('[')) return [];
  const out: string[] = [];
  for (const m of text.matchAll(PLACEHOLDER)) if (m[1].trim() !== '') out.push(m[0]);
  return out;
}

const TASK_TEXT_FIELDS = ['title', 'description', 'hint'] as const;

export function launchPlaceholders(game: Game | null | undefined): LaunchPlaceholder[] {
  const found: LaunchPlaceholder[] = [];
  if (!game || typeof game !== 'object') return found;
  const ins = (game as Game).instructions;
  for (const field of ['title', 'body', 'bodyHe'] as const) {
    for (const text of placeholdersIn(ins?.[field])) found.push({ field: `instructions.${field}`, text });
  }
  for (const stage of Array.isArray(game.stages) ? game.stages : []) {
    for (const text of placeholdersIn(stage?.title)) found.push({ stageId: stage.id, field: 'stage.title', text });
    for (const task of Array.isArray(stage?.tasks) ? stage.tasks : []) {
      for (const field of TASK_TEXT_FIELDS) {
        for (const text of placeholdersIn((task as unknown as Record<string, unknown>)[field])) {
          found.push({ stageId: stage.id, taskId: task.id, field, text });
        }
      }
    }
  }
  return found;
}

function isLocated(task: Task): boolean {
  const c = task.coordinates;
  return !task.locationless && !!c && Number.isFinite(c.lat) && Number.isFinite(c.lng);
}

export function launchWarnings(game: Game | null | undefined): LaunchWarning[] {
  const out: LaunchWarning[] = [];
  if (!game || typeof game !== 'object') return out;
  for (const stage of Array.isArray(game.stages) ? game.stages : []) {
    const tasks = Array.isArray(stage?.tasks) ? stage.tasks : [];
    const required = typeof stage.requiredTaskCount === 'number' ? stage.requiredTaskCount : tasks.length;
    const everyTeamPasses = required >= tasks.length;
    for (const task of tasks) {
      if (everyTeamPasses && tasks.length > 0 && task.maxConcurrentTeams === 1) {
        out.push({ code: 'singleTeamStation', stageId: stage.id, taskId: task.id });
      }
      const limit = task.timeLimitMinutes;
      if (isLocated(task) && typeof limit === 'number' && limit > 0 && limit < SHORT_LOCATED_LIMIT_MIN) {
        out.push({ code: 'shortLocatedLimit', stageId: stage.id, taskId: task.id });
      }
    }
  }
  return out;
}
