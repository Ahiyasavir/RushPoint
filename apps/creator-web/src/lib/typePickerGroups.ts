// Which mission kinds the editor's type picker shows up front (change:
// overnight-ux-2026-12-15). Nine equal tiles, each with its own sparkle and "?",
// asked a teacher to weigh nine options they mostly do not need. The four shown
// big are the most used kinds in the mission bank (photo 145, quiz 17, numeric 5,
// station 4; geofence ranks third there but is a technical term a first-time
// creator should not meet first). Everything else sits behind "more kinds".
import type { TaskType } from '@rushpoint/shared';
import { TYPE_PICKER_ORDER } from './wizardLogic';

export const PRIMARY_TASK_TYPES: readonly TaskType[] = ['photo', 'quiz', 'smart_station', 'numeric'];

export interface TypePickerGroups {
  primary: TaskType[];
  more: TaskType[];
  /** Open the "more kinds" fold by default: the chosen kind must never be hidden. */
  moreOpen: boolean;
}

export function typePickerGroups(active: TaskType): TypePickerGroups {
  const primary = TYPE_PICKER_ORDER.filter((t) => PRIMARY_TASK_TYPES.includes(t))
    .sort((a, b) => PRIMARY_TASK_TYPES.indexOf(a) - PRIMARY_TASK_TYPES.indexOf(b));
  const more = TYPE_PICKER_ORDER.filter((t) => !PRIMARY_TASK_TYPES.includes(t));
  return { primary, more, moreOpen: !PRIMARY_TASK_TYPES.includes(active) };
}
