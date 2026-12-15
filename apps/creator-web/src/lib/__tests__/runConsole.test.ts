// Run Console progressive disclosure (change: run-console-progressive-disclosure).
//
// The console's layout, grouping, badge counts, action severity, share links and
// human labels are all pure decisions, so they are proven here rather than in a
// component test runner creator-web does not have. The point of the extraction is
// that the badge on a FOLDED group and the content of the EXPANDED panel come from
// one pass over one state object, so they can never drift apart.
import { describe, it, expect } from 'vitest';
import {
  ALL_PANEL_IDS, GROUP_ORDER, PANEL_GROUP, SECTION_ORDER, DEFAULT_SECTION,
  PANEL_PRIORITY, panelPriority, panelWeight, panelSpan,
  buildRunConsolePlan, planPanels, planHasPanel,
  panelPlacement, buildRunConsoleSections, pinnedPanels, resolveSection, sectionStateKey,
  assignPanelColumns, buildPinnedLayout, pinnedPanelIds, consoleColumnCount, sectionColumnCount,
  gridTemplateClass, columnSpanClass,
  defaultSection, resolveSectionWithReason, summaryChips, sectionHasNew,
  type RunConsoleState, type PanelId, type GroupId, type SectionId, type ColumnCount,
  type RunStatus,
} from '../runConsoleLayout';
import {
  RUN_ACTION_IDS, classifyRunAction, runActionVariant, parseScoreDelta,
  runActionConsequence, runActionNeedsConfirm, teamRowActions,
} from '../runConsoleActions';
import { SHARE_ARTIFACT_IDS, buildShareArtifacts, type ShareArtifactId } from '../runShareArtifacts';
import { resolveTeamLabel, resolveTaskLabel, resolveEnumLabel, shortId } from '../runConsoleLabels';
import { PANEL_COPY, panelCopy } from '../runConsolePanelMeta';
import {
  SIGNAL_ORDER, SIGNAL_SEVERITY, buildRunSignals,
  type RunSignalInput, type SignalId,
} from '../runConsoleSignals';
import { translations } from '../../i18n';

// A state where every optional surface has something in it, so the plan is at its
// widest for the given status.
function fullState(status: RunConsoleState['status']): RunConsoleState {
  return {
    status,
    teamCount: 6,
    alertCount: 2,
    pendingPhotoCount: 5,
    photoQueueCount: 7,
    feedItemCount: 3,
    mediaGalleryCount: 9,
    chatThreadCount: 4,
    unreadChatThreads: 2,
    hotZoneActive: true,
    hasLeaderboard: true,
    hasStaffPin: true,
    surveyResultCount: 3,
    attentionTeamCount: 2,
    pausedTaskCount: 1,
    shareLinkCount: 7,
  };
}

// A brand new run: nobody joined, nothing submitted, nothing configured.
function emptyState(status: RunConsoleState['status']): RunConsoleState {
  return {
    status,
    teamCount: 0,
    alertCount: 0,
    pendingPhotoCount: 0,
    photoQueueCount: 0,
    feedItemCount: 0,
    mediaGalleryCount: 0,
    chatThreadCount: 0,
    unreadChatThreads: 0,
    hotZoneActive: false,
    hasLeaderboard: false,
    hasStaffPin: false,
    surveyResultCount: 0,
    attentionTeamCount: 0,
    pausedTaskCount: 0,
    shareLinkCount: 7,
  };
}

// The station QR sheet moved to the share surface (change: run-console-clarity):
// it is a share artifact, and pinning it unconditionally cost the incident
// controls the widest part of the page for the whole event.
// run-console-tabs-up-front: the join card, the broadcast and the live map moved
// into sections too, so the tabs are no longer two phone screens down.
// + invite (creator-activation-funnel): the join code leads a live run, a chip once teams are in.
const PRIMARY_PANELS: PanelId[] = ['startTeams', 'alerts', 'invite'];

describe('buildRunConsolePlan — catalogue totality', () => {
  it('assigns every panel to exactly one group', () => {
    for (const id of ALL_PANEL_IDS) {
      expect(PANEL_GROUP[id], id).toBeDefined();
      expect(GROUP_ORDER).toContain(PANEL_GROUP[id]);
    }
    // No duplicate ids in the catalogue.
    expect(new Set(ALL_PANEL_IDS).size).toBe(ALL_PANEL_IDS.length);
  });

  // The catalogue is the contract: a panel added to the console without being
  // grouped fails here (and, being a closed union, also fails typecheck).
  it('catalogues exactly the documented set of panels', () => {
    expect([...ALL_PANEL_IDS].sort()).toEqual([
      'alerts', 'analytics', 'broadcast', 'chat', 'feed', 'feedback', 'finalStandings',
      'flashMission', 'heatmap', 'hotZone', 'inbox', 'invite', 'joinShare', 'liveMap', 'liveStandings',
      'mediaGallery', 'photoReview', 'runSummary', 'shareScreens', 'staffChannel', 'staffInvite',
      'startTeams', 'stationQr', 'survey', 'taskAvailability', 'teams', 'trackables',
      'zones',
    ]);
    expect(ALL_PANEL_IDS.length).toBe(28); // + inbox (run-console-simplify), + invite (creator-activation-funnel)
  });

  it('renders every catalogued panel somewhere across the three run statuses', () => {
    const seen = new Map<PanelId, Set<GroupId>>();
    for (const status of ['draft', 'live', 'finished'] as const) {
      for (const group of buildRunConsolePlan(fullState(status)).groups) {
        for (const panel of group.panels) {
          const groups = seen.get(panel) ?? new Set<GroupId>();
          groups.add(group.id);
          seen.set(panel, groups);
        }
      }
    }
    for (const id of ALL_PANEL_IDS) {
      expect(seen.get(id), `${id} is never rendered`).toBeDefined();
      // A panel is never split across two groups.
      expect([...seen.get(id)!], id).toEqual([PANEL_GROUP[id]]);
    }
  });

  it('every panel count on a group matches its panel list', () => {
    for (const group of buildRunConsolePlan(fullState('live')).groups) {
      expect(group.summary.panelCount).toBe(group.panels.length);
    }
  });
});

describe('buildRunConsolePlan — the primary zone', () => {
  it('holds exactly the first five minutes controls on a live run', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const primary = plan.groups.find((g) => g.id === 'primary');
    expect(primary).toBeDefined();
    expect([...primary!.panels].sort()).toEqual([...PRIMARY_PANELS].sort());
  });

  it('never promotes a power user panel into the primary zone', () => {
    const promoted: PanelId[] = [
      'hotZone', 'flashMission', 'trackables', 'zones', 'photoReview', 'feed', 'chat',
      'liveStandings', 'finalStandings', 'teams', 'shareScreens', 'staffInvite', 'stationQr',
      'runSummary', 'analytics', 'heatmap', 'feedback', 'survey',
    ];
    for (const status of ['draft', 'live', 'finished'] as const) {
      const primary = buildRunConsolePlan(fullState(status)).groups.find((g) => g.id === 'primary');
      for (const id of promoted) {
        expect(primary?.panels ?? [], `${id} in primary at ${status}`).not.toContain(id);
      }
    }
  });

  it('is always the first group and is never collapsible', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    expect(plan.groups[0].id).toBe('primary');
    expect(plan.groups[0].collapsible).toBe(false);
    for (const g of plan.groups.slice(1)) expect(g.collapsible).toBe(true);
  });
});

describe('buildRunConsolePlan — status gating', () => {
  // Reports that read POST RUN artifacts (the emailed summary, the whole GPS
  // track, the finish screen survey) stay post run. Per task analytics do not:
  // `getRunAnalytics` is not finished gated server side, and the decision it
  // informs (take a failing stop out of play) can only be made mid run
  // (change: run-console-clarity).
  it('hides the post run reports while the run is live but keeps per task analytics', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    for (const id of ['runSummary', 'heatmap', 'feedback'] as PanelId[]) {
      expect(planHasPanel(plan, id), id).toBe(false);
    }
    expect(planHasPanel(plan, 'analytics')).toBe(true);
    expect(planHasPanel(plan, 'liveStandings')).toBe(true);
    expect(planHasPanel(plan, 'finalStandings')).toBe(false);
  });

  it('hides the live only tools once the run is finished', () => {
    const plan = buildRunConsolePlan(fullState('finished'));
    for (const id of ['hotZone', 'flashMission', 'trackables', 'zones', 'chat'] as PanelId[]) {
      expect(planHasPanel(plan, id), id).toBe(false);
    }
    expect(planHasPanel(plan, 'finalStandings')).toBe(true);
    expect(planHasPanel(plan, 'runSummary')).toBe(true);
  });

  it('keeps nothing live in the game group on a finished run (only the media browsed afterwards)', () => {
    const plan = buildRunConsolePlan(fullState('finished'));
    const game = plan.groups.find((g) => g.id === 'gameMechanics');
    // run-console-simplify: the feed and the media gallery moved to Game; nothing you OPERATE stays.
    for (const id of game?.panels ?? []) expect(['feed', 'mediaGallery'], id).toContain(id);
    expect(plan.groups.map((g) => g.id)).toContain('afterTheRun');
  });
});

describe('buildRunConsolePlan — empty group suppression', () => {
  it('omits a group whose panels are all empty at the current state', () => {
    const plan = buildRunConsolePlan(emptyState('finished'));
    const ids = plan.groups.map((g) => g.id);
    // Nothing left to operate once the run is over.
    expect(ids).not.toContain('gameMechanics');
    // The share surface always has the access code, and the teams list always
    // renders (its own empty state is the invitation to share the code).
    expect(ids).toContain('shareAndScreens');
    expect(ids).toContain('teamsAndScores');
  });

  // The rail used to CHANGE SHAPE mid run: moderation existed only while a queue
  // was non empty, so approving the last photo deleted the destination the
  // organizer was standing on (change: run-console-clarity).
  it('keeps the moderation and report destinations for the whole live run', () => {
    const ids = buildRunConsolePlan(emptyState('live')).groups.map((g) => g.id);
    expect(ids).toContain('moderation');
    expect(ids).toContain('afterTheRun');
  });

  it('keeps the alert panel out of the primary zone when there is no alert', () => {
    const plan = buildRunConsolePlan(emptyState('live'));
    expect(planHasPanel(plan, 'alerts')).toBe(false);
    expect(planHasPanel(plan, 'liveMap')).toBe(false); // no team has reported yet
    expect(planHasPanel(plan, 'joinShare')).toBe(true);
  });

  it('shows the staff invite panel only once a PIN exists', () => {
    expect(planHasPanel(buildRunConsolePlan(emptyState('live')), 'staffInvite')).toBe(false);
    expect(planHasPanel(buildRunConsolePlan(fullState('live')), 'staffInvite')).toBe(true);
  });
});

describe('buildRunConsolePlan — folded group summaries', () => {
  it('reports pending photos and unread chat threads on the moderation group', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const moderation = plan.groups.find((g) => g.id === 'moderation');
    expect(moderation?.summary.pendingPhotos).toBe(5);
    expect(moderation?.summary.unreadChats).toBe(2);
  });

  it('reports an active hot zone on the game mechanics group', () => {
    const active = buildRunConsolePlan(fullState('live')).groups.find((g) => g.id === 'gameMechanics');
    expect(active?.summary.hotZoneActive).toBe(true);
    const idle = buildRunConsolePlan({ ...fullState('live'), hotZoneActive: false })
      .groups.find((g) => g.id === 'gameMechanics');
    expect(idle?.summary.hotZoneActive).toBe(false);
  });

  it('reports the team count on the teams group from the same value the panel renders', () => {
    const state = { ...fullState('live'), teamCount: 11 };
    const teams = buildRunConsolePlan(state).groups.find((g) => g.id === 'teamsAndScores');
    expect(teams?.summary.teamCount).toBe(state.teamCount);
  });

  it('reports zero rather than a stale count when a queue empties', () => {
    const state = { ...fullState('live'), pendingPhotoCount: 0, unreadChatThreads: 0 };
    const moderation = buildRunConsolePlan(state).groups.find((g) => g.id === 'moderation');
    expect(moderation?.summary.pendingPhotos).toBe(0);
    expect(moderation?.summary.unreadChats).toBe(0);
  });
});

describe('planPanels', () => {
  it('lists the panels of one group and nothing else', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    expect(planPanels(plan, 'primary').sort()).toEqual([...PRIMARY_PANELS].sort());
    expect(planPanels(plan, 'gameMechanics')).toContain('hotZone');
    expect(planPanels(plan, 'gameMechanics')).not.toContain('teams');
  });
});

// ── Section navigation (change: run-console-density) ────────────────────────
// The accordions are gone: the console is a Builder style rail plus ONE visible
// section. The property that replaces "is it expanded?" is REACHABILITY — a
// panel that lands in no section is not merely collapsed, it is invisible and
// unreachable, which is strictly worse than the scrolling it replaced.
describe('panelPlacement — every panel is reachable in exactly one place', () => {
  it('places every catalogued panel either pinned or in exactly one section', () => {
    const seen = new Map<PanelId, string>();
    for (const id of ALL_PANEL_IDS) {
      const where = panelPlacement(id);
      expect(where, id).toBeDefined();
      expect(where === 'pinned' || SECTION_ORDER.includes(where as SectionId), id).toBe(true);
      expect(seen.has(id)).toBe(false);
      seen.set(id, where);
    }
    expect(seen.size).toBe(ALL_PANEL_IDS.length);
  });

  it('pins exactly the primary group and sections everything else', () => {
    for (const id of ALL_PANEL_IDS) {
      const expected = PANEL_GROUP[id] === 'primary' ? 'pinned' : PANEL_GROUP[id];
      expect(panelPlacement(id), id).toBe(expected);
    }
  });

  it('derives the section order from the group order with the pinned group removed', () => {
    expect(SECTION_ORDER).toEqual(GROUP_ORDER.filter((g) => g !== 'primary'));
    expect(SECTION_ORDER).not.toContain('primary' as GroupId);
    expect(new Set(SECTION_ORDER).size).toBe(SECTION_ORDER.length);
  });
});

describe('buildRunConsoleSections / pinnedPanels', () => {
  it('covers every visible panel exactly once across the pinned zone and the sections', () => {
    for (const status of ['draft', 'live', 'finished'] as const) {
      const plan = buildRunConsolePlan(fullState(status));
      const visible = plan.groups.flatMap((g) => g.panels);
      const rendered = [
        ...pinnedPanels(plan),
        ...buildRunConsoleSections(plan).flatMap((s) => s.panels),
      ];
      expect([...rendered].sort(), status).toEqual([...visible].sort());
      expect(new Set(rendered).size, status).toBe(rendered.length);
    }
  });

  it('lists the sections in the section order and never an empty one', () => {
    const sections = buildRunConsoleSections(buildRunConsolePlan(emptyState('live')));
    const ids = sections.map((s) => s.id);
    expect(ids).toEqual(SECTION_ORDER.filter((id) => ids.includes(id)));
    for (const s of sections) expect(s.panels.length, s.id).toBeGreaterThan(0);
    // Nothing to operate on a run nobody has joined: that section does not exist.
    const finished = buildRunConsoleSections(buildRunConsolePlan(emptyState('finished')))
      .map((s) => s.id);
    expect(finished).not.toContain('gameMechanics');
  });

  it('carries the same summary the plan computed, so a rail badge cannot drift', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const moderation = buildRunConsoleSections(plan).find((s) => s.id === 'moderation');
    expect(moderation?.summary.pendingPhotos).toBe(5);
    expect(moderation?.summary.unreadChats).toBe(2);
    expect(moderation?.summary.panelCount).toBe(moderation?.panels.length);
  });

  it('never puts a pinned panel in a section', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const sectioned = buildRunConsoleSections(plan).flatMap((s) => s.panels);
    for (const id of PRIMARY_PANELS) expect(sectioned, id).not.toContain(id);
  });
});

describe('resolveSection', () => {
  const live = buildRunConsoleSections(buildRunConsolePlan(fullState('live')));

  it('defaults to the section an organizer needs during an incident', () => {
    // run-console-simplify: "עכשיו" (what is waiting for you) is the live console's home.
    expect(DEFAULT_SECTION).toBe('moderation');
    expect(resolveSection(live, null)).toBe('moderation');
    expect(resolveSection(live, undefined)).toBe('moderation');
  });

  it('honours a valid stored selection', () => {
    expect(resolveSection(live, 'moderation')).toBe('moderation');
  });

  it('falls back to the default rather than showing nothing for a stale or junk id', () => {
    for (const bad of ['', 'primary', 'somethingRemoved', '{']) {
      expect(resolveSection(live, bad), bad).toBe('moderation');
    }
  });

  it('falls back to the first available section when the default is not rendered', () => {
    const finished = buildRunConsoleSections(buildRunConsolePlan({
      ...fullState('finished'), hasLeaderboard: false, teamCount: 0,
    }));
    const resolved = resolveSection(finished, 'gameMechanics');
    expect(finished.map((s) => s.id)).toContain(resolved);
  });

  it('returns null only when there is no section at all', () => {
    expect(resolveSection([], 'moderation')).toBeNull();
  });

  it('namespaces the stored selection per run', () => {
    expect(sectionStateKey('run1')).not.toBe(sectionStateKey('run2'));
    expect(sectionStateKey('run1')).toContain('run1');
  });
});

// ── Column placement (change: run-console-density) ───────────────────────────
describe('panel priority / weight / span catalogue', () => {
  it('ranks exactly the catalogued panels, once each', () => {
    expect([...PANEL_PRIORITY].sort()).toEqual([...ALL_PANEL_IDS].sort());
    expect(new Set(PANEL_PRIORITY).size).toBe(PANEL_PRIORITY.length);
  });

  it('gives every catalogued panel a positive weight and a legal span', () => {
    for (const id of ALL_PANEL_IDS) {
      expect(panelWeight(id), id).toBeGreaterThan(0);
      expect([1, 2], id).toContain(panelSpan(id));
    }
  });

  it('ranks an incident control ahead of anything consulted after the run', () => {
    for (const late of ['runSummary', 'analytics', 'heatmap', 'feedback', 'survey'] as PanelId[]) {
      expect(panelPriority('alerts'), late).toBeLessThan(panelPriority(late));
      expect(panelPriority('teams'), late).toBeLessThan(panelPriority(late));
    }
  });

  it('is total over an unknown id instead of throwing or dropping it', () => {
    const unknown = 'panelAddedByALaterLane' as PanelId;
    expect(panelPriority(unknown)).toBe(PANEL_PRIORITY.length);
    expect(panelWeight(unknown)).toBeGreaterThan(0);
    expect(panelSpan(unknown)).toBe(1);
  });
});

describe('assignPanelColumns', () => {
  it('places every catalogued panel exactly once at every column count', () => {
    for (const columns of [1, 2, 3] as ColumnCount[]) {
      const flat = assignPanelColumns(ALL_PANEL_IDS, columns).columns.flat();
      expect([...flat].sort(), String(columns)).toEqual([...ALL_PANEL_IDS].sort());
      expect(new Set(flat).size, String(columns)).toBe(ALL_PANEL_IDS.length);
    }
  });

  it('leaves the phone layout exactly as the plan produced it', () => {
    const panels = planPanels(buildRunConsolePlan(fullState('live')), 'primary');
    const layout = assignPanelColumns(panels, 1);
    expect(layout.columns).toEqual([panels]);
    expect(layout.gridColumns).toBe(1);
    expect(assignPanelColumns(ALL_PANEL_IDS, 1).columns).toEqual([ALL_PANEL_IDS]);
  });

  it('is deterministic and stable', () => {
    const a = assignPanelColumns(ALL_PANEL_IDS, 3);
    const b = assignPanelColumns(ALL_PANEL_IDS, 3);
    expect(a).toEqual(b);
  });

  it('never makes more lanes than panels or than the requested column count', () => {
    expect(assignPanelColumns(['teams'], 3).columns.length).toBe(1);
    expect(assignPanelColumns(['teams', 'alerts'], 3).columns.length).toBe(2);
    expect(assignPanelColumns(ALL_PANEL_IDS, 2).columns.length).toBe(2);
    for (const layout of [assignPanelColumns(ALL_PANEL_IDS, 3)]) {
      for (const lane of layout.columns) expect(lane.length).toBeGreaterThan(0);
    }
  });

  it('produces no lane at all for an empty panel list', () => {
    const layout = assignPanelColumns([], 3);
    expect(layout.columns).toEqual([]);
    expect(layout.spans).toEqual([]);
    expect(layout.gridColumns).toBe(1);
  });

  it('puts the highest priority panel at the top of the first lane', () => {
    const layout = assignPanelColumns(['survey', 'alerts', 'analytics'], 3);
    expect(layout.columns[0][0]).toBe('alerts');
  });

  it('gives a lane holding the wide live map a span of two and sums the spans', () => {
    const layout = assignPanelColumns(['liveMap', 'broadcast', 'stationQr'], 3);
    const mapLane = layout.columns.findIndex((lane) => lane.includes('liveMap'));
    expect(layout.spans[mapLane]).toBe(2);
    for (let i = 0; i < layout.spans.length; i++) {
      if (i !== mapLane) expect(layout.spans[i]).toBe(1);
    }
    expect(layout.gridColumns).toBe(layout.spans.reduce((a, b) => a + b, 0));
  });

  it('places an id it has never heard of exactly once, at the tail', () => {
    const unknown = 'panelAddedByALaterLane' as PanelId;
    const layout = assignPanelColumns(['alerts', unknown, 'teams'], 2);
    const flat = layout.columns.flat();
    expect(flat.filter((p) => p === unknown).length).toBe(1);
    expect([...flat].sort()).toEqual(['alerts', 'teams', unknown].sort());
  });
});

describe('buildPinnedLayout', () => {
  // run-console-tabs-up-front: the join card is no longer pinned. With nobody in
  // yet the console OPENS on the section that holds it (defaultSection), and it
  // stays reachable there for a late joiner at every team count.
  it('never pins the join card, and leads with an open alert', () => {
    const plan = buildRunConsolePlan(emptyState('live'));
    expect(buildPinnedLayout(plan, 3, { teamCount: 0 }).columns.flat()).not.toContain('joinShare');

    const busy = buildRunConsolePlan(fullState('live'));
    const during = buildPinnedLayout(busy, 3, { teamCount: 6 });
    expect(during.columns[0][0]).toBe('alerts');
    expect(during.columns.flat()).not.toContain('joinShare');
    expect(planPanels(busy, 'shareAndScreens')).toContain('joinShare');
  });

  it('lays out only the panels the pinned zone decided to keep', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const flat = buildPinnedLayout(plan, 3, { teamCount: 6 }).columns.flat();
    expect([...flat].sort()).toEqual([...pinnedPanelIds(plan, { teamCount: 6 })].sort());
  });

  it('collapses to one lane on a phone, in the pinned zone order', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const layout = buildPinnedLayout(plan, 1, { teamCount: 6 });
    expect(layout.columns).toEqual([pinnedPanelIds(plan, { teamCount: 6 })]);
  });
});

// ── P7: setup artifacts release the primary zone (change: run-console-clarity) ─
// The station QR sheet is needed intensely for five minutes and then becomes
// reference material, but it used to be pinned unconditionally and hold prime
// pixels for the whole event, pushing the teams table and the photo queue below
// the fold. It is a SHARE artifact, so it moves to the share surface where the
// join link, the TV screen and the staff link already live. Nothing becomes
// unreachable: the reachability property below still covers the catalogue.
describe('pinnedPanelIds', () => {
  it('keeps the station QR sheet out of the always on screen zone', () => {
    expect(panelPlacement('stationQr')).toBe('shareAndScreens');
    const plan = buildRunConsolePlan(fullState('live'));
    for (const teamCount of [0, 1, 6]) {
      expect(pinnedPanelIds(plan, { teamCount }), String(teamCount)).not.toContain('stationQr');
    }
    expect(planPanels(plan, 'shareAndScreens')).toContain('stationQr');
  });

  it('keeps the join card out of the pinned zone and reachable in share and screens', () => {
    const quiet = buildRunConsolePlan(emptyState('live'));
    expect(pinnedPanelIds(quiet, { teamCount: 0 })).not.toContain('joinShare');
    expect(planPanels(quiet, 'shareAndScreens')).toContain('joinShare');
    const busy = buildRunConsolePlan(fullState('live'));
    expect(pinnedPanelIds(busy, { teamCount: 6 })[0]).toBe('alerts');
    // Never removed: a late joiner can arrive at any moment.
    expect(planPanels(busy, 'shareAndScreens')).toContain('joinShare');
  });

  it('lays out exactly the pinned panels of the plan, at every team count', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    for (const teamCount of [0, 1, 12]) {
      expect([...pinnedPanelIds(plan, { teamCount })].sort(), String(teamCount))
        .toEqual([...pinnedPanels(plan)].sort());
    }
  });
});

describe('consoleColumnCount / sectionColumnCount', () => {
  it('is one column on a phone, whatever else is true', () => {
    expect(consoleColumnCount({ medium: false, wide: false })).toBe(1);
    // A hook that has not resolved yet reports false for both: still a phone.
    expect(consoleColumnCount({ medium: false, wide: true })).toBe(1);
  });

  it('widens with the viewport', () => {
    expect(consoleColumnCount({ medium: true, wide: false })).toBe(2);
    expect(consoleColumnCount({ medium: true, wide: true })).toBe(3);
  });

  // The pane is full width since the rail moved to the top: it gets every lane (2026-10-07).
  it('gives the section pane the same lanes as the page', () => {
    expect(sectionColumnCount(1)).toBe(1);
    expect(sectionColumnCount(2)).toBe(2);
    expect(sectionColumnCount(3)).toBe(3);
  });
});

describe('grid class lookup', () => {
  it('returns a static, interpolation free class for every reachable width', () => {
    for (const n of [1, 2, 3, 4, 5, 99]) {
      const cls = gridTemplateClass(n);
      expect(cls, String(n)).toBeTruthy();
      expect(cls, String(n)).not.toContain('${');
      expect(cls).toContain('grid-cols-1');
    }
    for (const span of [1, 2, 3]) {
      expect(columnSpanClass(span), String(span)).not.toContain('${');
    }
    expect(columnSpanClass(1)).toBe('');
    expect(columnSpanClass(2)).toContain('col-span-2');
  });
});

describe('classifyRunAction', () => {
  it('classifies every catalogued action exactly once', () => {
    expect(new Set(RUN_ACTION_IDS).size).toBe(RUN_ACTION_IDS.length);
    for (const id of RUN_ACTION_IDS) {
      expect(['routine', 'cautionary', 'destructive'], id).toContain(classifyRunAction(id));
    }
  });

  it('treats ending the run and rewriting a score as destructive', () => {
    expect(classifyRunAction('finalizeRun')).toBe('destructive');
    expect(classifyRunAction('adjustTeamScore')).toBe('destructive');
  });

  // Pausing a task (change: live-task-pause) is reversible, but it removes a scoring opportunity
  // from every team not yet at the stop; putting it back only ever adds one. CLOSING is final for
  // every team already playing (change: live-task-close-rules): the team on it is moved off, and
  // each team's stage shrinks. So it is destructive and confirmed.
  it('treats pausing as cautionary, closing as destructive and confirmed, restoring as routine', () => {
    expect(classifyRunAction('pauseTask')).toBe('cautionary');
    expect(classifyRunAction('closeTask')).toBe('destructive');
    expect(runActionNeedsConfirm('closeTask')).toBe(true);
    expect(runActionConsequence('closeTask').reversible).toBe(false);
    expect(classifyRunAction('resumeTask')).toBe('routine');
  });

  it('treats skipping, hiding and deactivating as cautionary', () => {
    expect(classifyRunAction('skipStage')).toBe('cautionary');
    // Skipping ONE mission (change: skip-single-task) still takes a scoring
    // opportunity away, so it carries the same weight as the whole stage skip.
    expect(classifyRunAction('skipTask')).toBe('cautionary');
    expect(runActionVariant('skipTask')).toBe('subtle');
    expect(classifyRunAction('deactivateAnnouncement')).toBe('cautionary');
    expect(classifyRunAction('hideFeedPhoto')).toBe('cautionary');
  });

  it('leaves the everyday controls routine', () => {
    for (const id of ['startTeams', 'refreshStandings', 'inviteStaff', 'acknowledgeAlert',
      'broadcastAnnouncement', 'pushFlashMission', 'printStationQr', 'copyShareLink'] as const) {
      expect(classifyRunAction(id), id).toBe('routine');
    }
  });

  // Releasing a team the safe-zone latch is holding is the ONLY way a human can
  // unstick a player whose phone cannot produce the fix the latch demands
  // (change: out-of-bounds-recovery). A red destructive confirm would make staff
  // hesitate over a safety action.
  it('keeps releasing a stuck out-of-bounds team a routine, unscary action', () => {
    expect(classifyRunAction('clearTeamOutOfBounds')).toBe('routine');
    expect(runActionVariant('clearTeamOutOfBounds')).not.toBe('danger');
  });

  it('drives the button variant from the classification', () => {
    expect(runActionVariant('finalizeRun')).toBe('danger');
    expect(runActionVariant('adjustTeamScore')).toBe('danger');
    expect(runActionVariant('startTeams')).toBe('primary');
    expect(runActionVariant('skipStage')).toBe('subtle');
  });
});

describe('parseScoreDelta (re exported for the console)', () => {
  it('accepts a deliberate signed whole number', () => {
    expect(parseScoreDelta('5')).toBe(5);
    expect(parseScoreDelta('-3')).toBe(-3);
  });

  it('rejects anything that would submit a no op adjustment', () => {
    for (const bad of ['', '  ', 'abc', '0']) expect(parseScoreDelta(bad), bad).toBeNull();
  });
});

// The URLs are pinned as literals: consolidating the two old cards must not
// change a link a host has already shared with players or a screen.
const SHARE_INPUT = {
  playUrl: 'https://play.example',
  accessCode: 'ABC123',
  ownerUid: 'owner1',
  gameId: 'game1',
  runId: 'run1',
  hasStaffPin: false,
  status: 'live' as const,
};
function byId(list: ReturnType<typeof buildShareArtifacts>, id: ShareArtifactId) {
  return list.find((a) => a.id === id)!;
}

describe('buildShareArtifacts', () => {
  it('lists exactly one entry per shareable artifact', () => {
    const list = buildShareArtifacts(SHARE_INPUT);
    expect(list.map((a) => a.id).sort()).toEqual([...SHARE_ARTIFACT_IDS].sort());
    expect(new Set(list.map((a) => a.id)).size).toBe(SHARE_ARTIFACT_IDS.length);
  });

  it('marks the recap unavailable while the run is live rather than dropping it', () => {
    const list = buildShareArtifacts(SHARE_INPUT);
    expect(byId(list, 'recap').available).toBe(false);
    expect(byId(list, 'recap').unavailableUntilFinished).toBe(true);
    expect(byId(list, 'joinLink').available).toBe(true);
  });

  it('makes the recap available and the join link stale once the run is finished', () => {
    const list = buildShareArtifacts({ ...SHARE_INPUT, status: 'finished' });
    expect(byId(list, 'recap').available).toBe(true);
    expect(byId(list, 'joinLink').available).toBe(false);
    expect(byId(list, 'accessCode').available).toBe(true);
  });

  it('offers the staff link only once a staff PIN exists', () => {
    expect(byId(buildShareArtifacts(SHARE_INPUT), 'staffLink').available).toBe(false);
    expect(byId(buildShareArtifacts({ ...SHARE_INPUT, hasStaffPin: true }), 'staffLink').available).toBe(true);
  });

  it('produces exactly the URLs the two old cards produced', () => {
    const list = buildShareArtifacts({ ...SHARE_INPUT, hasStaffPin: true, status: 'finished' });
    expect(byId(list, 'accessCode').url).toBeNull();
    expect(byId(list, 'accessCode').copyValue).toBe('ABC123');
    expect(byId(list, 'joinLink').url).toBe('https://play.example/?code=ABC123');
    expect(byId(list, 'boardLink').url).toBe('https://play.example/?board=ABC123');
    expect(byId(list, 'ceremonyLink').url).toBe('https://play.example/?board=ABC123&ceremony');
    expect(byId(list, 'tvScreen').url).toBe('https://play.example/?tv=ABC123');
    expect(byId(list, 'recap').url).toBe('https://play.example/?recap=ABC123');
    expect(byId(list, 'staffLink').url).toBe('https://play.example/?staff=owner1.game1.run1');
    for (const a of list) expect(a.copyValue, a.id).not.toBe('');
  });

  it('escapes the staff context the same way the old staff card did', () => {
    const list = buildShareArtifacts({ ...SHARE_INPUT, hasStaffPin: true, gameId: 'g a/me' });
    expect(byId(list, 'staffLink').url).toBe('https://play.example/?staff=owner1.g%20a%2Fme.run1');
  });

  it('flags the audience links that must publish the board before they are shared', () => {
    const list = buildShareArtifacts(SHARE_INPUT);
    expect(byId(list, 'boardLink').requiresPublish).toBe(true);
    expect(byId(list, 'ceremonyLink').requiresPublish).toBe(true);
    expect(byId(list, 'tvScreen').requiresPublish).toBe(true);
    expect(byId(list, 'joinLink').requiresPublish).toBe(false);
    expect(byId(list, 'staffLink').requiresPublish).toBe(false);
  });
});

describe('resolveTeamLabel / resolveTaskLabel', () => {
  const teams = [{ id: 'team-aaaaaaaaaa', displayName: 'The Foxes' }, { id: 'team-b', displayName: '' }];
  const fallback = (id: string) => `unknown (${id})`;

  it('shows the display name of a known team', () => {
    expect(resolveTeamLabel('team-aaaaaaaaaa', teams, fallback)).toBe('The Foxes');
  });

  it('falls back to a marked short id for an unknown team', () => {
    expect(resolveTeamLabel('zzzzzzzzzzzzzzzz', teams, fallback)).toBe('unknown (zzzzzzzz)');
  });

  it('falls back when the known team has no display name', () => {
    expect(resolveTeamLabel('team-b', teams, fallback)).toBe('unknown (team-b)');
  });

  it('does not throw on an empty collection or an empty id', () => {
    expect(resolveTeamLabel('anything', [], fallback)).toBe('unknown (anything)');
    expect(resolveTeamLabel('', [], fallback)).toBe('unknown ()');
  });

  it('shows the title of a known task and a marked short id otherwise', () => {
    const titles = new Map([['task-1', 'Find the fountain']]);
    expect(resolveTaskLabel('task-1', titles, fallback)).toBe('Find the fountain');
    expect(resolveTaskLabel('task-9999999999', titles, fallback)).toBe('unknown (task-999)');
    expect(resolveTaskLabel('task-1', new Map(), fallback)).toBe('unknown (task-1)');
  });

  it('shortens an id to eight characters, as the console always has', () => {
    expect(shortId('abcdefghijkl')).toBe('abcdefgh');
    expect(shortId('abc')).toBe('abc');
    expect(shortId('')).toBe('');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Clarity and navigation (change: run-console-clarity)
//
// The owner's complaint was "some of the things there are not 100% clear and it
// is really complicated to navigate". Every fix below is a PURE decision, so it
// is proven here and the page only renders what these modules returned.
// ═════════════════════════════════════════════════════════════════════════════

// ── P1: what needs you right now ─────────────────────────────────────────────
function quietSignals(status: RunStatus = 'live'): RunSignalInput {
  return {
    status,
    alertCount: 0,
    outOfBoundsCount: 0,
    overduePhotoCount: 0,
    pendingPhotoCount: 0,
    stuckTeamCount: 0,
    heldForConsentCount: 0,
    unreadChatThreads: 0,
    pausedTaskCount: 0,
    teamCount: 4,
    unstartedTeamCount: 0,
    strandedLateJoinerCount: 0,
    teamsWithMembersOffline: 0,
    unverifiedArrivalCount: 0,
  };
}

describe('buildRunSignals — a flash mission waiting for you', () => {
  // Found 2026-10-04: a team sent a flash mission that needs the organizer's approval and the
  // "needs you now" strip said nothing, while a mission photo in the same state did get a chip.
  it('says so, as a warning that opens the flash panel', () => {
    const out = buildRunSignals({ ...quietSignals('live'), pendingFlashCount: 2 } as RunSignalInput);
    expect(out.map((s) => [s.id, s.count, s.severity, s.panel])).toEqual([['flashPending', 2, 'warn', 'flashMission']]);
  });
  it('stays quiet with nothing waiting', () => {
    expect(buildRunSignals({ ...quietSignals('live'), pendingFlashCount: 0 } as RunSignalInput)).toEqual([]);
  });
  it('has copy in both languages that reads right at one', () => {
    expect(translations.he.runConsole.signal.flashPending({ n: 1 })).not.toMatch(/(^|\s)1 [֐-׿]/);
    expect(translations.en.runConsole.signal.flashPending({ n: 1 })).toMatch(/^1 /);
  });
});

describe('buildRunSignals — biased to silence', () => {
  it('says nothing at all about a run where nothing is wrong', () => {
    expect(buildRunSignals(quietSignals('live'))).toEqual([]);
  });

  it('says nothing about a finished run, whatever the counters still hold', () => {
    const noisy: RunSignalInput = {
      ...quietSignals('finished'),
      alertCount: 3, pendingPhotoCount: 9, stuckTeamCount: 4, unreadChatThreads: 2,
    };
    expect(buildRunSignals(noisy)).toEqual([]);
  });

  it('treats an absent, malformed or negative counter as zero rather than an alarm', () => {
    const junk = {
      ...quietSignals('live'),
      alertCount: undefined,
      stuckTeamCount: Number.NaN,
      pendingPhotoCount: -4,
      unreadChatThreads: Number.POSITIVE_INFINITY,
      heldForConsentCount: '3',
      pausedTaskCount: null,
      outOfBoundsCount: {},
    } as unknown as RunSignalInput;
    expect(buildRunSignals(junk)).toEqual([]);
  });

  it('never throws on a completely empty input object', () => {
    expect(() => buildRunSignals({} as unknown as RunSignalInput)).not.toThrow();
  });
});

describe('buildRunSignals — the catalogue', () => {
  it('declares every signal exactly once with a severity', () => {
    expect(new Set(SIGNAL_ORDER).size).toBe(SIGNAL_ORDER.length);
    for (const id of SIGNAL_ORDER) {
      expect(['critical', 'warn', 'info'], id).toContain(SIGNAL_SEVERITY[id]);
    }
  });

  it('raises each signal from its own counter', () => {
    const cases: [Partial<RunSignalInput>, SignalId][] = [
      [{ alertCount: 1 }, 'sos'],
      [{ outOfBoundsCount: 1 }, 'outOfBounds'],
      [{ overduePhotoCount: 1, pendingPhotoCount: 1 }, 'photoOverdue'],
      [{ stuckTeamCount: 2 }, 'teamsStuck'],
      [{ heldForConsentCount: 1 }, 'heldForConsent'],
      [{ pendingPhotoCount: 3 }, 'photoPending'],
      [{ unreadChatThreads: 1 }, 'unreadChat'],
      [{ pausedTaskCount: 2 }, 'tasksPaused'],
      [{ teamCount: 0 }, 'nobodyJoined'],
      [{ unstartedTeamCount: 2 }, 'notStarted'],
      [{ strandedLateJoinerCount: 1, unstartedTeamCount: 1 }, 'lateJoinerStranded'],
    ];
    for (const [patch, id] of cases) {
      const ids = buildRunSignals({ ...quietSignals('live'), ...patch }).map((s) => s.id);
      expect(ids, id).toContain(id);
    }
  });

  it('carries the count that justified the signal', () => {
    const [signal] = buildRunSignals({ ...quietSignals('live'), stuckTeamCount: 3 });
    expect(signal.id).toBe('teamsStuck');
    expect(signal.count).toBe(3);
  });

  // change: late-joiner-autostart. In run ijI9JMITSf8C9heN1Cwp a team joined after
  // the start, sat 27 minutes with nothing on screen and had to press SOS to be
  // noticed. `notStarted` already existed but is INFO and means "you have not
  // pressed start yet" - a different, unalarming situation. A team stranded AFTER
  // play began is the urgent one, and it must not be told as the calm one.
  it('tells a stranded late joiner apart from a run that has not started', () => {
    const signals = buildRunSignals({
      ...quietSignals('live'), unstartedTeamCount: 1, strandedLateJoinerCount: 1,
    });
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lateJoinerStranded');
    // Same team, told twice, would be noise on the screen that matters most.
    expect(ids).not.toContain('notStarted');
    expect(signals.find((s) => s.id === 'lateJoinerStranded')?.severity).toBe('warn');
    expect(signals.find((s) => s.id === 'lateJoinerStranded')?.count).toBe(1);
  });

  // change: every-member-plays. A team of six sharing one phone was indistinguishable
  // from a solo player on every screen, because memberCount and deviceUids were never
  // compared. INFO, not a warning: sharing a phone is a legitimate way to play, and
  // crying wolf would teach an organizer to ignore the strip.
  it('surfaces teams whose members have no phone, as information rather than alarm', () => {
    const signals = buildRunSignals({ ...quietSignals('live'), teamsWithMembersOffline: 3 });
    const chip = signals.find((s) => s.id === 'membersOffline');
    expect(chip).toBeDefined();
    expect(chip?.severity).toBe('info');
    expect(chip?.count).toBe(3);
  });

  // change: station-wait-clock. Every station open to a team is full: its clock is stopped and
  // the organizer is the only one who can do anything about it (open a station, raise a cap).
  it('surfaces teams waiting for a free station, answered in the teams panel', () => {
    const signals = buildRunSignals({ ...quietSignals('live'), waitingForStationCount: 2 });
    const chip = signals.find((s) => s.id === 'waitingForStation');
    expect(chip?.severity).toBe('warn');
    expect(chip?.count).toBe(2);
    expect(chip?.panel).toBe('teams');
  });

  it('says nothing when no team waits for a station, or an older backend does not say', () => {
    expect(buildRunSignals({ ...quietSignals('live'), waitingForStationCount: 0 }).map((s) => s.id)).not.toContain('waitingForStation');
    expect(buildRunSignals(quietSignals('live')).map((s) => s.id)).not.toContain('waitingForStation');
    expect(buildRunSignals({ ...quietSignals('finished'), waitingForStationCount: 3 })).toEqual([]);
  });

  it('says nothing when every team is fully connected or unknowable', () => {
    const ids = buildRunSignals({ ...quietSignals('live'), teamsWithMembersOffline: 0 }).map((s) => s.id);
    expect(ids).not.toContain('membersOffline');
  });

  // change: arrival-needs-a-usable-fix. The server now lets a team through a check-in
  // its GPS could not prove, once the grace window has passed — because refusing
  // forever made a 4m mission, and any courtyard with no sky, permanently unwinnable.
  // The count exists so an organizer can SEE that, and for nothing else.
  it('surfaces arrivals accepted without a precise fix', () => {
    const signals = buildRunSignals({ ...quietSignals('live'), unverifiedArrivalCount: 4 });
    const chip = signals.find((s) => s.id === 'arrivalsUnverified');
    expect(chip).toBeDefined();
    expect(chip?.count).toBe(4);
  });

  // INFO, deliberately. The overwhelmingly common cause is bad reception, not a player
  // at home — the server let them through precisely BECAUSE refusing was the worse
  // bug. Ranking this as a warning would accuse the ordinary case.
  it('reports unverified arrivals as information, never as an accusation', () => {
    const chip = buildRunSignals({ ...quietSignals('live'), unverifiedArrivalCount: 1 })
      .find((s) => s.id === 'arrivalsUnverified');
    expect(chip?.severity).toBe('info');
  });

  it('stays silent when every arrival was proven', () => {
    const ids = buildRunSignals({ ...quietSignals('live'), unverifiedArrivalCount: 0 }).map((s) => s.id);
    expect(ids).not.toContain('arrivalsUnverified');
  });

  // A quiet run must stay quiet: the strip is only worth reading if it is empty when
  // nothing is wrong.
  it('does not add the chip to an otherwise silent run', () => {
    expect(buildRunSignals(quietSignals('live'))).toEqual([]);
  });

  it('still says "not started" for teams waiting BEFORE the organizer pressed start', () => {
    const ids = buildRunSignals({ ...quietSignals('live'), unstartedTeamCount: 3 }).map((s) => s.id);
    expect(ids).toContain('notStarted');
    expect(ids).not.toContain('lateJoinerStranded');
  });

  it('lets one queue occupy one chip: overdue photos suppress the pending chip', () => {
    const ids = buildRunSignals({ ...quietSignals('live'), pendingPhotoCount: 5, overduePhotoCount: 2 })
      .map((s) => s.id);
    expect(ids).toContain('photoOverdue');
    expect(ids).not.toContain('photoPending');
  });

  it('says nothing about who joined while the team list has not loaded yet (overnight 2026-09-29)', () => {
    // Played: opening the console of a run with five teams, the strip said "nobody has joined yet"
    // for the seconds before the first team poll landed. An unknown count is not a zero.
    const ids = buildRunSignals({ ...quietSignals('live'), teamCount: null, unstartedTeamCount: 0 }).map((s) => s.id);
    expect(ids).not.toContain('nobodyJoined');
  });

  it('does not nag about unstarted teams when nobody has joined at all', () => {
    const ids = buildRunSignals({ ...quietSignals('live'), teamCount: 0, unstartedTeamCount: 0 })
      .map((s) => s.id);
    expect(ids).toEqual(['nobodyJoined']);
  });
});

describe('buildRunSignals — ordering', () => {
  const loud: RunSignalInput = {
    status: 'live',
    alertCount: 1,
    outOfBoundsCount: 1,
    overduePhotoCount: 1,
    pendingPhotoCount: 4,
    stuckTeamCount: 2,
    heldForConsentCount: 1,
    unreadChatThreads: 3,
    pausedTaskCount: 1,
    teamCount: 5,
    unstartedTeamCount: 1,
    strandedLateJoinerCount: 1,
    teamsWithMembersOffline: 1,
    unverifiedArrivalCount: 0,
  };

  it('puts every critical signal before every warning and every warning before every note', () => {
    const rank = { critical: 0, warn: 1, info: 2 } as const;
    const ranks = buildRunSignals(loud).map((s) => rank[s.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('breaks ties with the console panel priority, which nothing else read', () => {
    const criticals = buildRunSignals(loud).filter((s) => s.severity === 'critical');
    const priorities = criticals.map((s) => panelPriority(s.panel));
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
  });

  it('is deterministic', () => {
    expect(buildRunSignals(loud)).toEqual(buildRunSignals(loud));
  });
});

describe('buildRunSignals — every signal leads somewhere', () => {
  it('names only catalogued panels', () => {
    for (const id of SIGNAL_ORDER) {
      const signals = buildRunSignals({
        status: 'live',
        alertCount: 1, outOfBoundsCount: 1, overduePhotoCount: 1, pendingPhotoCount: 4,
        stuckTeamCount: 1, heldForConsentCount: 1, unreadChatThreads: 1, pausedTaskCount: 1,
        teamCount: 0, unstartedTeamCount: 1, strandedLateJoinerCount: 1,
        teamsWithMembersOffline: 1,
    unverifiedArrivalCount: 0,
      });
      void id;
      for (const s of signals) expect(ALL_PANEL_IDS, s.id).toContain(s.panel);
    }
  });

  // The property that makes the strip trustworthy: a chip that navigates
  // nowhere is worse than no chip. Every panel a signal names must be either
  // pinned or inside exactly one section of the SAME state's plan.
  it('names a panel that the plan for that same state actually renders', () => {
    const state: RunConsoleState = {
      ...fullState('live'), teamCount: 0, pendingPhotoCount: 4, photoQueueCount: 6,
    };
    const plan = buildRunConsolePlan(state);
    const reachable = new Set<PanelId>([
      ...pinnedPanels(plan),
      ...buildRunConsoleSections(plan).flatMap((s) => s.panels),
    ]);
    const signals = buildRunSignals({
      status: 'live',
      alertCount: state.alertCount, outOfBoundsCount: 2, overduePhotoCount: 1,
      pendingPhotoCount: state.pendingPhotoCount, stuckTeamCount: 2, heldForConsentCount: 1,
      unreadChatThreads: state.unreadChatThreads, pausedTaskCount: state.pausedTaskCount,
      teamCount: 0, unstartedTeamCount: 0, strandedLateJoinerCount: 0,
      teamsWithMembersOffline: 0,
    unverifiedArrivalCount: 0,
    });
    expect(signals.length).toBeGreaterThan(0);
    for (const s of signals) expect([...reachable], s.id).toContain(s.panel);
  });
});

// ── P2: every rail entry states its state ────────────────────────────────────
describe('summaryChips — no mute rail entry', () => {
  // overnight-ux-2026-12-15: a quiet section may say nothing (no more "7 cards"),
  // but every chip it does show must be well formed.
  it('gives every chip of every section a finite value and a known tone', () => {
    for (const status of ['draft', 'live', 'finished'] as RunStatus[]) {
      for (const state of [fullState(status), emptyState(status)]) {
        for (const section of buildRunConsoleSections(buildRunConsolePlan(state))) {
          const chips = summaryChips(section.summary);
          for (const chip of chips) {
            expect(Number.isFinite(chip.value), `${section.id}/${chip.key}`).toBe(true);
            expect(['neutral', 'warn', 'alert'], chip.key).toContain(chip.tone);
          }
        }
      }
    }
  });

  it('reports teams needing attention from the rail, not only inside the panel', () => {
    const state = { ...fullState('live'), teamCount: 6, attentionTeamCount: 3 };
    const teams = buildRunConsoleSections(buildRunConsolePlan(state)).find((s) => s.id === 'teamsAndScores');
    expect(teams?.summary.attentionTeams).toBe(3);
    const chip = summaryChips(teams!.summary).find((c) => c.key === 'attention');
    expect(chip?.value).toBe(3);
    expect(chip?.tone).toBe('warn');
  });

  it('reports paused tasks, share links and reports on the sections that were mute', () => {
    const state = { ...fullState('live'), pausedTaskCount: 2, shareLinkCount: 7 };
    const sections = buildRunConsoleSections(buildRunConsolePlan(state));
    const mechanics = sections.find((s) => s.id === 'gameMechanics');
    expect(mechanics?.summary.pausedTasks).toBe(2);
    const share = sections.find((s) => s.id === 'shareAndScreens');
    expect(share?.summary.shareLinks).toBe(7);
    expect(summaryChips(share!.summary).length).toBeGreaterThan(0);
    const after = sections.find((s) => s.id === 'afterTheRun');
    expect(after?.summary.reportCount).toBe(after?.panels.length);
  });

  it('never counts cards for a quiet section', () => {
    expect(summaryChips({ panelCount: 3 })).toEqual([]);
  });
});

// ── P3: a rail that keeps its shape, and an explained relocation ─────────────
describe('defaultSection / resolveSectionWithReason', () => {
  const live = buildRunConsoleSections(buildRunConsolePlan(fullState('live')));
  const finished = buildRunConsoleSections(buildRunConsolePlan(fullState('finished')));

  it('opens a finished run on its reports and a live run on "Now"', () => {
    expect(defaultSection('finished')).toBe('afterTheRun');
    expect(defaultSection('live')).toBe('moderation');
    expect(defaultSection('draft')).toBe('moderation');
    expect(DEFAULT_SECTION).toBe(defaultSection('live'));
    expect(resolveSection(finished, null, 'finished')).toBe('afterTheRun');
  });

  it('reports that a real section became empty, so the console can say so', () => {
    const sparse = buildRunConsoleSections(buildRunConsolePlan(emptyState('finished')));
    expect(sparse.map((s) => s.id)).not.toContain('gameMechanics');
    const moved = resolveSectionWithReason(sparse, 'gameMechanics', 'finished');
    expect(moved.reason).toBe('sectionEmptied');
    expect(sparse.map((s) => s.id)).toContain(moved.id);
  });

  it('does not dress an absent or unusable stored selection up as a relocation', () => {
    for (const bad of [null, undefined, '', '{', 'somethingRemoved', 'primary']) {
      const r = resolveSectionWithReason(live, bad, 'live');
      expect(r.reason, String(bad)).toBe('default');
      expect(r.id, String(bad)).toBe('moderation');
    }
  });

  it('honours a valid stored selection without a notice', () => {
    expect(resolveSectionWithReason(live, 'moderation', 'live')).toEqual({
      id: 'moderation', reason: 'requested',
    });
  });

  it('reports nothing to show only when there really is nothing', () => {
    expect(resolveSectionWithReason([], 'moderation', 'live')).toEqual({ id: null, reason: 'none' });
  });

  // The C1 defect, stated as an equality: handling the last photo, reading the
  // last chat or hiding the last feed item must not delete a destination.
  it('keeps the rail exactly the same shape however full the queues are', () => {
    const shapes = new Set<string>();
    for (const photoQueueCount of [0, 7]) {
      for (const chatThreadCount of [0, 4]) {
        for (const feedItemCount of [0, 3]) {
          const plan = buildRunConsolePlan({
            ...fullState('live'), photoQueueCount, chatThreadCount, feedItemCount,
            pendingPhotoCount: photoQueueCount,
          });
          shapes.add(buildRunConsoleSections(plan).map((s) => s.id).join('>'));
        }
      }
    }
    expect([...shapes]).toHaveLength(1);
  });
});

// ── P4: one consequence table for every control ──────────────────────────────
describe('runActionConsequence — the table is the contract', () => {
  it('classifies every catalogued action exactly once', () => {
    for (const id of RUN_ACTION_IDS) {
      const c = runActionConsequence(id);
      expect(c, id).toBeDefined();
      expect(['nobody', 'oneTeam', 'allTeams', 'public'], id).toContain(c.audience);
      expect(typeof c.reversible, id).toBe('boolean');
      expect(typeof c.confirm, id).toBe('boolean');
      expect(c.copyKey, id).toBeTruthy();
    }
  });

  it('confirms anything destructive', () => {
    for (const id of RUN_ACTION_IDS) {
      if (classifyRunAction(id) === 'destructive') {
        expect(runActionNeedsConfirm(id), id).toBe(true);
      }
    }
  });

  it('confirms anything the public will see', () => {
    for (const id of RUN_ACTION_IDS) {
      if (runActionConsequence(id).audience === 'public') {
        expect(runActionNeedsConfirm(id), id).toBe(true);
      }
    }
  });

  it('does not put a confirm in front of the routine live ops loop', () => {
    // A host pushes announcements constantly. A modal on every one is how a
    // confirm stops being read at all, which is what makes the four that matter
    // worth confirming.
    for (const id of ['broadcastAnnouncement', 'refreshStandings', 'sendChatReply',
      'approvePhoto', 'resumeTask'] as const) {
      expect(runActionNeedsConfirm(id), id).toBe(false);
    }
  });

  it('confirms the four controls that used to fire with nothing said', () => {
    for (const id of ['startTeams', 'publishStandings', 'acknowledgeAlert', 'skipStage'] as const) {
      expect(runActionNeedsConfirm(id), id).toBe(true);
    }
    // Skipping ONE mission (change: skip-single-task) removes a scoring
    // opportunity from one team and cannot be undone.
    expect(runActionConsequence('skipTask')).toMatchObject({
      audience: 'oneTeam', reversible: false, confirm: true,
    });
  });

  it('records that acknowledging an alert cannot be undone', () => {
    // The alerts query is `acknowledged == false`: the row never comes back.
    expect(runActionConsequence('acknowledgeAlert').reversible).toBe(false);
  });

  it('keeps the safety release unconfirmed and unscary', () => {
    expect(runActionNeedsConfirm('clearTeamOutOfBounds')).toBe(false);
    expect(runActionConsequence('clearTeamOutOfBounds').audience).toBe('oneTeam');
    expect(runActionVariant('clearTeamOutOfBounds')).not.toBe('danger');
  });

  it('leaves a read only action affecting nobody', () => {
    for (const id of ['loadAnalytics', 'loadHeatmap', 'exportAnalyticsCsv', 'refreshSurvey'] as const) {
      expect(runActionConsequence(id).audience, id).toBe('nobody');
      expect(runActionNeedsConfirm(id), id).toBe(false);
    }
  });

  it('explains every action in both languages', () => {
    const he = translations.he.runConsole.consequence as Record<string, string>;
    const en = translations.en.runConsole.consequence as Record<string, string>;
    for (const id of RUN_ACTION_IDS) {
      const key = runActionConsequence(id).copyKey;
      expect(typeof he[key], `he.${key}`).toBe('string');
      expect(he[key]?.trim(), `he.${key}`).not.toBe('');
      expect(typeof en[key], `en.${key}`).toBe('string');
      expect(en[key]?.trim(), `en.${key}`).not.toBe('');
    }
  });
});

describe('teamRowActions — a row that fits a phone', () => {
  const ok = { level: 'ok' } as const;
  const stuck = { level: 'stuck' } as const;

  it('splits the row controls with no duplicate and no loss', () => {
    for (const team of [{}, { outOfBounds: true }]) {
      for (const attention of [ok, stuck]) {
        const { inline, overflow } = teamRowActions(team, attention);
        const all = [...inline, ...overflow];
        expect(new Set(all).size, JSON.stringify(team)).toBe(all.length);
        expect([...all].sort()).toEqual(
          [...(team.outOfBounds ? ['clearTeamOutOfBounds'] : []), 'adjustTeamScore', 'holdTeam', 'removeTeam', 'renameTeam', 'routeTeam', 'sendBack', 'skipStage', 'skipTask'].sort(),
        );
      }
    }
  });

  it('never puts more than one control directly on the row', () => {
    for (const team of [{}, { outOfBounds: true }]) {
      expect(teamRowActions(team, stuck).inline.length).toBeLessThanOrEqual(1);
    }
  });

  it('never puts a destructive control directly on the row', () => {
    for (const team of [{}, { outOfBounds: true }]) {
      for (const id of teamRowActions(team, ok).inline) {
        expect(classifyRunAction(id), id).not.toBe('destructive');
      }
    }
  });

  it('keeps the safety release immediate and out of the overflow', () => {
    const held = teamRowActions({ outOfBounds: true }, stuck);
    expect(held.inline).toEqual(['clearTeamOutOfBounds']);
    expect(held.overflow).not.toContain('clearTeamOutOfBounds');
    expect(teamRowActions({}, ok).inline).toEqual([]);
  });

  // send-team-back: Ahiya, 2026-09-25: "I have no button at all to send a team back, make sure
  // there is one." Every row offers it; it is cautionary (confirmed, previewed), never destructive.
  it('offers "send back" on every team row', () => {
    for (const team of [{}, { outOfBounds: true }]) {
      for (const attention of [ok, stuck]) {
        const { inline, overflow } = teamRowActions(team, attention);
        expect([...inline, ...overflow]).toContain('sendBack');
      }
    }
    expect(classifyRunAction('sendBack')).toBe('cautionary');
    expect(runActionNeedsConfirm('sendBack')).toBe(true);
    expect(runActionConsequence('sendBack').audience).toBe('oneTeam');
  });

  it('is total over a malformed row', () => {
    expect(() => teamRowActions(undefined as never, undefined as never)).not.toThrow();
    expect(teamRowActions(undefined as never, undefined as never).overflow.length).toBeGreaterThan(0);
  });

  // (change: post-review-fixes C) The verdict was computed, passed, and dropped.
  // The whole point of the split was that urgent things must not be buried, so a
  // flagged team surfaces its remedial control instead of hiding it in the menu.
  it('promotes the single task skip for a stuck team', () => {
    const stuckRow = teamRowActions({}, stuck);
    expect(stuckRow.inline).toEqual(['skipTask']);
    expect(stuckRow.overflow).not.toContain('skipTask');
    expect(stuckRow.overflow).toEqual(['skipStage', 'sendBack', 'routeTeam', 'holdTeam', 'adjustTeamScore', 'renameTeam', 'removeTeam']);
  });

  it('promotes nothing for a calm or merely watched team', () => {
    for (const at of [ok, { level: 'watch' } as const]) {
      expect(teamRowActions({}, at).inline, at.level).toEqual([]);
      expect(teamRowActions({}, at).overflow, at.level).toContain('skipTask');
    }
    // A verdict the console could not compute promotes nothing either.
    expect(teamRowActions({}, null).inline).toEqual([]);
  });

  it('lets the safety release outrank the attention verdict', () => {
    const both = teamRowActions({ outOfBounds: true }, stuck);
    expect(both.inline).toEqual(['clearTeamOutOfBounds']);
    expect(both.overflow).toContain('skipTask');
  });

  // team-lifecycle-controls (field report 2026-09-27): start ONE team, pause, remove.
  it('puts "start this team" on the row of a team that has not started', () => {
    const row = teamRowActions({ launched: false }, ok);
    expect(row.inline).toEqual(['startTeam']);
    // Pausing or routing a team that is not playing means nothing.
    expect(row.overflow).not.toContain('holdTeam');
    expect(row.overflow).not.toContain('routeTeam');
    expect(row.overflow).toContain('removeTeam');
    // Unknown launch state is NOT "not started": the row stays as it was.
    expect(teamRowActions({}, ok).inline).toEqual([]);
  });

  it('offers resume, on the row, for a paused team', () => {
    const row = teamRowActions({ launched: true, held: true }, stuck);
    expect(row.inline).toEqual(['resumeTeam']);
    expect([...row.inline, ...row.overflow]).not.toContain('holdTeam');
    // A safety release still outranks it.
    expect(teamRowActions({ launched: true, held: true, outOfBounds: true }, ok).inline).toEqual(['clearTeamOutOfBounds']);
  });

  it('offers only "bring back" for a removed team', () => {
    expect(teamRowActions({ launched: true, removed: true }, stuck)).toEqual({ inline: [], overflow: ['restoreTeam'] });
  });

  // route-team-to-mission: "send to a mission" on every playing team's row.
  it('offers "send to a mission" to a playing team, confirmed', () => {
    expect(teamRowActions({ launched: true }, ok).overflow).toContain('routeTeam');
    expect(classifyRunAction('routeTeam')).toBe('cautionary');
    expect(runActionNeedsConfirm('routeTeam')).toBe(true);
    expect(runActionConsequence('routeTeam').audience).toBe('oneTeam');
  });

  it('classifies the lifecycle actions', () => {
    expect(classifyRunAction('startTeam')).toBe('routine');
    expect(runActionNeedsConfirm('startTeam')).toBe(false);
    expect(classifyRunAction('resumeTeam')).toBe('routine');
    expect(classifyRunAction('restoreTeam')).toBe('routine');
    expect(classifyRunAction('holdTeam')).toBe('cautionary');
    expect(classifyRunAction('removeTeam')).toBe('cautionary');
    expect(runActionNeedsConfirm('removeTeam')).toBe(true);
    for (const id of ['startTeam', 'holdTeam', 'resumeTeam', 'removeTeam', 'restoreTeam'] as const) {
      expect(runActionConsequence(id).audience, id).toBe('oneTeam');
    }
  });
});

// ── P4 (B2): a link that publishes says so before the click ──────────────────
describe('buildShareArtifacts — publish warning', () => {
  it('marks the audience links that publish the board on a live run', () => {
    const list = buildShareArtifacts(SHARE_INPUT);
    for (const id of ['boardLink', 'ceremonyLink', 'tvScreen'] as ShareArtifactId[]) {
      expect(byId(list, id).publishesOnShare, id).toBe(true);
    }
    for (const id of ['accessCode', 'joinLink', 'staffLink', 'recap'] as ShareArtifactId[]) {
      expect(byId(list, id).publishesOnShare, id).toBe(false);
    }
  });

  // (change: post-review-fixes B) The warning never asked whether the board was
  // ALREADY published, so a host who published an hour ago was told for the rest
  // of the run that copying the TV link would publish the standings.
  it('warns about nothing once the standings are already published', () => {
    const list = buildShareArtifacts({ ...SHARE_INPUT, published: true });
    for (const a of list) expect(a.publishesOnShare, a.id).toBe(false);
    // The links are still audience facing; only the warning goes away.
    expect(byId(list, 'boardLink').requiresPublish).toBe(true);
    expect(byId(list, 'tvScreen').requiresPublish).toBe(true);
  });

  it('still warns while the standings are unpublished, and when the state is unknown', () => {
    for (const input of [{ ...SHARE_INPUT, published: false }, SHARE_INPUT]) {
      const list = buildShareArtifacts(input);
      // An unknown publish state must WARN: a missing warning silently reveals
      // live standings to every player, a spurious one is only noise.
      for (const id of ['boardLink', 'ceremonyLink', 'tvScreen'] as ShareArtifactId[]) {
        expect(byId(list, id).publishesOnShare, id).toBe(true);
      }
    }
  });

  it('publishes nothing on share once the run is finished', () => {
    // After the finish the published flag IS the host's staged reveal decision
    // (change: manual-leaderboard-reveal): sharing must never pre-empt it.
    const list = buildShareArtifacts({ ...SHARE_INPUT, status: 'finished' });
    for (const a of list) expect(a.publishesOnShare, a.id).toBe(false);
  });
});

// ── P5: every panel has a name, an explanation and an empty state ────────────
describe('PANEL_COPY — the panel copy catalogue', () => {
  it('covers exactly the catalogued panels, once each', () => {
    expect(Object.keys(PANEL_COPY).sort()).toEqual([...ALL_PANEL_IDS].sort());
  });

  it('gives every panel an icon and a structural contract', () => {
    for (const id of ALL_PANEL_IDS) {
      const copy = panelCopy(id);
      expect(copy.icon, id).toBeTruthy();
      expect(typeof copy.hasHelp, id).toBe('boolean');
      expect(typeof copy.hasEmpty, id).toBe('boolean');
      expect(copy.hasHelp, id).toBe(true);
    }
  });

  it('names and explains every panel in both languages', () => {
    for (const [lang, dict] of [['he', translations.he], ['en', translations.en]] as const) {
      const panels = dict.runConsole.panel as Record<string, { title: string; help: string; empty?: string }>;
      for (const id of ALL_PANEL_IDS) {
        expect(panels[id], `${lang}.${id}`).toBeDefined();
        expect(panels[id].title.trim(), `${lang}.${id}.title`).not.toBe('');
        expect(panels[id].help.trim(), `${lang}.${id}.help`).not.toBe('');
        if (panelCopy(id).hasEmpty) {
          expect(panels[id].empty?.trim(), `${lang}.${id}.empty`).toBeTruthy();
        }
      }
    }
  });

  it('keeps decoration out of the translated title', () => {
    // The icon is a property of the panel, not of the copy: an emoji baked into
    // a Hebrew string is not translatable content and made titles untestable.
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const [lang, dict] of [['he', translations.he], ['en', translations.en]] as const) {
      const panels = dict.runConsole.panel as Record<string, { title: string }>;
      for (const id of ALL_PANEL_IDS) {
        expect(emoji.test(panels[id].title), `${lang}.${id}.title`).toBe(false);
      }
    }
  });
});

// ── P6: no machine identifier where a name belongs ──────────────────────────
describe('resolveEnumLabel', () => {
  const labels = { sos: 'Distress', technical: 'Technical fault' };
  const fallback = (raw: string) => `unknown (${raw})`;

  it('prefers the human label', () => {
    expect(resolveEnumLabel('sos', labels, fallback)).toBe('Distress');
  });

  it('never returns the raw stored value', () => {
    for (const raw of ['stationary', 'SOS', 'weird_new_enum', '']) {
      const out = resolveEnumLabel(raw, labels, fallback);
      expect(out, raw).not.toBe(raw);
      expect(out, raw).toBe(`unknown (${raw})`);
    }
  });

  it('is total over anything that is not a string', () => {
    for (const raw of [null, undefined, 3, {}, []]) {
      expect(() => resolveEnumLabel(raw, labels, fallback)).not.toThrow();
      expect(resolveEnumLabel(raw, labels, fallback)).toBe('unknown ()');
    }
  });

  it('does not accept an inherited or empty label as a name', () => {
    expect(resolveEnumLabel('toString', labels, fallback)).toBe('unknown (toString)');
    expect(resolveEnumLabel('blank', { blank: '  ' }, fallback)).toBe('unknown (blank)');
  });
});

// ── run-console-tabs-up-front (field report 2026-09-25) ──────────────────────
// The section tabs sat two phone screens down because FIVE panels were pinned
// above them. The pinned zone now holds only what is urgent everywhere.
describe('run-console-tabs-up-front: a small pinned zone', () => {
  it('moves the join card, the broadcast and the live map into sections', () => {
    expect(PANEL_GROUP.joinShare).toBe('shareAndScreens');
    expect(PANEL_GROUP.broadcast).toBe('gameMechanics');
    expect(PANEL_GROUP.liveMap).toBe('teamsAndScores');
  });

  // creator-activation-funnel: plus the invite, which is a one row chip once teams are in.
  it('pins only the control bar and the invite chip during play when nothing is wrong', () => {
    const plan = buildRunConsolePlan({ ...fullState('live'), alertCount: 0 });
    expect(pinnedPanels(plan)).toEqual(['startTeams', 'invite']);
  });

  it('pins alerts only while there is one', () => {
    expect(pinnedPanels(buildRunConsolePlan({ ...fullState('live'), alertCount: 2 }))).toContain('alerts');
    expect(pinnedPanels(buildRunConsolePlan({ ...fullState('live'), alertCount: 0 }))).not.toContain('alerts');
  });

  it('pins nothing once the run has finished and no alert is open', () => {
    expect(pinnedPanels(buildRunConsolePlan({ ...fullState('finished'), alertCount: 0 }))).toEqual([]);
  });

  it('keeps every moved panel reachable in its section', () => {
    const plan = buildRunConsolePlan(fullState('live'));
    const sections = buildRunConsoleSections(plan);
    const where = (p: PanelId) => sections.find((s) => s.panels.includes(p))?.id;
    expect(where('joinShare')).toBe('shareAndScreens');
    expect(where('broadcast')).toBe('gameMechanics');
    expect(where('liveMap')).toBe('teamsAndScores');
  });
});

describe('run-console-tabs-up-front: where the console opens', () => {
  it('opens on share and screens while nobody has joined, so the join code is the first thing seen', () => {
    expect(defaultSection('live', 0)).toBe('shareAndScreens');
    expect(defaultSection('draft', 0)).toBe('shareAndScreens');
  });
  it('opens on "Now" once anyone has joined', () => {
    expect(defaultSection('live', 3)).toBe('moderation');
  });
  it('a finished run still opens on the reports', () => {
    expect(defaultSection('finished', 0)).toBe('afterTheRun');
  });
  it('an unknown team count keeps the live default', () => {
    expect(defaultSection('live')).toBe('moderation');
  });
  it('resolution uses the team-aware default', () => {
    const sections = buildRunConsoleSections(buildRunConsolePlan(emptyState('live')));
    expect(resolveSectionWithReason(sections, null, 'live', 0).id).toBe('shareAndScreens');
  });
});

describe('run-console-tabs-up-front: sectionHasNew', () => {
  it('is true only when a count GREW since the section was last looked at', () => {
    expect(sectionHasNew({ pendingPhotos: 1 }, { pendingPhotos: 3 })).toBe(true);
    expect(sectionHasNew({ pendingPhotos: 3 }, { pendingPhotos: 1 })).toBe(false);
    expect(sectionHasNew({ pendingPhotos: 2 }, { pendingPhotos: 2 })).toBe(false);
  });
  it('a first look (nothing recorded) is not "new": the badge already says how many', () => {
    expect(sectionHasNew(undefined, { unreadChats: 4 })).toBe(false);
  });
  it('a count appearing from nothing is new', () => {
    expect(sectionHasNew({}, { attentionTeams: 1 })).toBe(true);
  });
  it('ignores the structural panelCount and garbage values', () => {
    expect(sectionHasNew({ panelCount: 2 }, { panelCount: 5 })).toBe(false);
    expect(sectionHasNew({ pendingPhotos: 'x' as never }, { pendingPhotos: NaN as never })).toBe(false);
  });
});
