// Run console invite block and empty lobby (change: creator-activation-funnel).
//
// On 2026-11-08 one new creator launched a run and polled an empty lobby for three and a half
// minutes, another launched and never looked at the lobby at all. The console now LEADS with the
// invite: while nobody has joined it is the first pinned panel, full size; once a team is in it
// shrinks to a chip that still exposes the code, and it never disappears while the run is live
// (a late joiner can arrive at any moment). An empty, loaded, live lobby is a waiting state with
// a job, never a blank list.
//   npx tsx scripts/test-run-console-invite-plan.ts
import {
  buildRunConsolePlan, pinnedPanelIds, buildPinnedLayout, pinnedPanels, panelPlacement,
  inviteMode, isLobbyWaiting, PANEL_PRIORITY, ALL_PANEL_IDS,
  type RunConsoleState,
} from '../apps/creator-web/src/lib/runConsoleLayout';
import { PANEL_COPY } from '../apps/creator-web/src/lib/runConsolePanelMeta';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

function state(status: RunConsoleState['status'], teamCount: number, alertCount = 0): RunConsoleState {
  return {
    status, teamCount, alertCount,
    pendingPhotoCount: 0, photoQueueCount: 0, feedItemCount: 0, mediaGalleryCount: 0,
    chatThreadCount: 0, unreadChatThreads: 0, hotZoneActive: false, hasLeaderboard: teamCount > 0,
    hasStaffPin: false, surveyResultCount: 0, attentionTeamCount: 0, pausedTaskCount: 0,
    shareLinkCount: 4,
  };
}

// ── The invite is a pinned, catalogued panel ─────────────────────────────────
check('invite is in the catalogue', ALL_PANEL_IDS.includes('invite'));
check('invite is pinned, not a section panel', panelPlacement('invite') === 'pinned');
check('invite is ranked', PANEL_PRIORITY.includes('invite'));
check('invite has copy metadata (icon, help)', !!PANEL_COPY.invite?.icon && PANEL_COPY.invite.hasHelp === true);

// ── First while nobody has joined, on every lane count ───────────────────────
for (const columns of [1, 2, 3] as const) {
  const plan = buildRunConsolePlan(state('live', 0));
  const first = buildPinnedLayout(plan, columns, { teamCount: 0 }).columns[0]?.[0];
  check(`zero teams, ${columns} lane(s): invite is the first pinned panel`, first === 'invite', String(first));
}
check('zero teams: invite outranks even an open alert',
  pinnedPanelIds(buildRunConsolePlan(state('live', 0, 1)), { teamCount: 0 })[0] === 'invite');
check('zero teams: invite is full size', inviteMode(0) === 'full');

// ── Compact, never gone, once a team is in ───────────────────────────────────
for (const teamCount of [1, 2, 40]) {
  const plan = buildRunConsolePlan(state('live', teamCount));
  check(`${teamCount} team(s): invite still pinned`, pinnedPanels(plan).includes('invite'));
  check(`${teamCount} team(s): invite is compact`, inviteMode(teamCount) === 'compact');
}
check('with teams, an open alert leads the pinned zone again',
  pinnedPanelIds(buildRunConsolePlan(state('live', 3, 2)), { teamCount: 3 })[0] === 'alerts');
check('junk team counts read as full, never throw',
  inviteMode(Number.NaN) === 'full' && inviteMode(-1) === 'full');

// ── Only for a live run ──────────────────────────────────────────────────────
check('a finished run has no invite', !pinnedPanels(buildRunConsolePlan(state('finished', 0))).includes('invite'));

// ── The empty lobby is a waiting state, not a blank list ─────────────────────
check('live, loaded, zero teams: waiting', isLobbyWaiting({ status: 'live', teamCount: 0, teamsLoaded: true }));
check('not loaded yet is not "nobody came"', !isLobbyWaiting({ status: 'live', teamCount: 0, teamsLoaded: false }));
check('one team: not waiting', !isLobbyWaiting({ status: 'live', teamCount: 1, teamsLoaded: true }));
check('finished and empty: not waiting', !isLobbyWaiting({ status: 'finished', teamCount: 0, teamsLoaded: true }));

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall invite plan checks passed');
