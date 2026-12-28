// What the Run Console makes LOUD (overnight-ux-2026-12-15, creator audit).
//
// The audit found the top of the console shouting: three equally orange buttons
// (start all teams, refresh standings, invite staff) and a join code, the thing a
// host reads out most, sitting in a small card off to the side. A screen with three
// primaries has none. So the console has ONE primary action at a time, decided here
// from the run's state, and the JSX only asks which control it is.
//
// Pure and total: junk counts read as zero, and nothing is guessed before the teams
// have loaded (an empty list that is merely LOADING must not light up "share").

import type { PanelId, RunStatus } from './runConsoleLayout';

/** The one control that may wear the primary look, or none. */
export type ConsolePrimary = 'shareJoin' | 'startTeams' | null;
export type EmphasisControl = 'shareJoin' | 'startTeams' | 'refreshStandings' | 'inviteStaff';

function count(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

export function consolePrimaryAction(s: {
  status: RunStatus;
  teamsLoaded: boolean;
  teamCount: number;
  waitingToStart: number;
}): ConsolePrimary {
  if (!s || s.status === 'finished' || !s.teamsLoaded) return null;
  // Teams are standing at the start line: starting them is the job.
  if (count(s.waitingToStart) > 0) return 'startTeams';
  // A live run nobody has joined: getting the code out is the only job.
  if (s.status === 'live' && count(s.teamCount) === 0) return 'shareJoin';
  return null;
}

/** Primary for the decided control, an outline for every other one. */
export function controlVariant(id: EmphasisControl, primary: ConsolePrimary): 'primary' | 'ghost' {
  return id === primary ? 'primary' : 'ghost';
}

/** Joined teams that have not started yet. Removed and finished teams never count. */
export function teamsWaitingToStart(
  teams: ReadonlyArray<{ launched?: boolean; removed?: boolean; finished?: boolean }> | null | undefined,
): number {
  if (!Array.isArray(teams)) return 0;
  return teams.filter((tm) => !!tm && !tm.launched && tm.removed !== true && !tm.finished).length;
}

/** The join code leads the console for as long as anyone can still join. */
export function showJoinHero(status: RunStatus): boolean {
  return status !== 'finished';
}

/**
 * The pinned zone with the invite lifted out into the hero. An open SOS is the
 * one thing allowed ABOVE the hero: a join code must never push a distress call
 * down the page. Nothing else moves and nothing is dropped.
 */
export function splitPinnedForHero(
  pinned: readonly PanelId[],
  heroShown: boolean,
): { aboveHero: PanelId[]; lanes: PanelId[] } {
  const list = Array.isArray(pinned) ? [...pinned] : [];
  if (!heroShown) return { aboveHero: [], lanes: list };
  return {
    aboveHero: list.filter((id) => id === 'alerts'),
    lanes: list.filter((id) => id !== 'alerts' && id !== 'invite'),
  };
}
