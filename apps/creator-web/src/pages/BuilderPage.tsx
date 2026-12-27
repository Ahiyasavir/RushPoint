import { usePlanGate } from '../components/PlanSheet';
import { translations } from '../i18n';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { askToSaveAccount } from '../components/SaveAccountSheet';
import { accountGateFor, isGuest, guestSaveMoment, readGuestEdits, bumpGuestEdits, softAskSeen, markSoftAskSeen } from '../lib/guestCreator';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { isPlacedCoord } from '../lib/mapAnchor';
// Keeping a popover inside the viewport (change: popover-stays-on-screen) — the
// measured fix for a readiness panel that rendered 180px off a 375px phone screen.
import { popoverPlacement, type PopoverPlacement } from '../lib/popoverPlacement';
// What to tell a creator about a save still in flight (change: save-tells-the-truth).
import { saveHealth } from '../lib/saveHealth';
import type { ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type {
  Game, Stage, Task, ScoringPreset, RegistrationField, GameMode, GameInstructions, GameBranding,
} from '@rushpoint/shared';
import { gameHasOperatorNotes, extractQuickSetupSteps } from '@rushpoint/shared';
import { PRESET_LABELS, WRONG_ANSWER_LEVEL_ORDER, PAYMENTS_ENABLED, isAllowedWebhookUrl, validateUnlockGraph, partialStageStarvationWarning, maxCompletableTasks, effectiveExclusiveGroups, exclusiveUnlockRisks, normalizeTags, isTaskHidden, playableTasks, pruneDanglingPrerequisites } from '@rushpoint/shared';
// Safe-zone authoring (change: expose-enforced-settings) — the SAME validator the
// server applies, plus the pure derivation that seeds the boundary from the stops.
import { suggestSafeZone, validateSafeZone, SAFE_ZONE_MAX_RADIUS_M } from '@rushpoint/shared';
import { defaultCodeCapabilities } from '@rushpoint/shared';
import { instructionsVideoUrl } from '@rushpoint/shared';
import { printsUrl } from '../lib/printDocs';
import { CapabilityChecklist } from '../components/StaffCodesPanel';
import { resolvePlayOrigin, CANONICAL_PLAY_URL } from '@rushpoint/shared';
import { openPlayTab, handOffTestDrive, closePlayTab, testDriveUrl } from '../lib/testDriveHandoff';
import { trackFunnel } from '../lib/funnelEvents';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, MeasuringStrategy,
  useSensor, useSensors,
} from '@dnd-kit/core';
import type {
  Announcements, DragEndEvent, DragStartEvent, KeyboardCoordinateGetter, ScreenReaderInstructions,
} from '@dnd-kit/core';
import { getGame, updateGame, launchRun, listLiveRuns, exportGameFile, importGameFile, loadPopularTags, recordMissionSignals } from '../services/calls';
import { decideLaunchOverLiveRun, formatLaunchWhen } from '../lib/liveRunGuard';
import { useLanguage } from '../components/LanguageContext';
// Creator-owned portability (change: game-file-export-import): the SAME pure
// parser the server runs, so the Builder can refuse a bad file instantly.
import { parseGameFile, gameFileFilename, type GameFile } from '@rushpoint/shared';
import { downloadJson } from '../lib/downloadFile';
import { resolveWizardTarget, SAMPLE_STEP_PREFIX, type TemplateWizardStep } from '@rushpoint/shared';
import { Advanced, Badge, Button, Card, EmptyState, Input, Label, Select, TagChips, Textarea } from '../components/ui';
import { LoadingState } from '../components/LoadingState';
import { OverflowMenu } from '../components/OverflowMenu';
import ShareLinkDialog from '../components/ShareLinkDialog';
import { LaunchLiftoff } from '../components/LaunchLiftoff';
import { enabledGameFeatureCount } from '../lib/gameFeatureToggles';
import { dialog } from '../components/dialog';
import { toast } from '../components/toast';
import ZonePlanOffer from '../components/ZonePlanOffer';
import { useT } from '../components/LanguageContext';
import { useAuth } from '../components/AuthGate';
// First-open explainer (change: guided-new-game-wizard). Yields to Quick Setup and
// to the full tour, so in practice it reaches the creator who started from scratch
// — the one person the product guides nowhere else.
import BuilderSpotlight from '../components/BuilderSpotlight';
import { useGuidanceCandidate, useGuidanceSlot } from '../components/GuidanceProvider';
// One mapping from a rejection to copy a creator can act on
// (change: creator-no-silent-failures).
import { describeCallFailure, type CallFailure } from '../lib/callFeedback';
import TaskLibrary from '../components/TaskLibrary';
import StageRail, { STAGE_DROP_PREFIX, railAwareCollisionDetection } from '../components/StageRail';
import TaskCanvas from '../components/TaskCanvas';
import TaskCard, { GROUP_STYLES, type TaskGroupBadge } from '../components/TaskCard';
import ExclusiveGroupsModal from '../components/ExclusiveGroupsModal';
import TaskWizard from '../components/TaskWizard';
import {
  QuickSetupBar, QuickSetupBlocked, QuickSetupWelcome,
  QuickSetupCelebration, useQuickSetupFocus,
} from '../components/QuickSetup';
import {
  INITIAL_QUICK_SETUP_STATE, quickSetupReducer, quickSetupSteps, outstandingQuickSetupIds,
  quickSetupLaunchBlockers, currentQuickSetupStep, quickSetupProgress,
  quickSetupFocusPlan, shouldAutoOpenQuickSetup, missionSummaryLine,
  quickSetupStorageKey, readQuickSetupRecord, writeQuickSetupRecord, isJustCreatedNavState,
  isQuickSetupDecision,
  reachedFinishLine,
  type QuickSetupState, type QuickSetupAction, type TaskEditorTab, type TaskOptInGroup,
  type QuickSetupCopyKey,
} from '../lib/quickSetup';
import {
  moveItem, moveTaskBetweenStages, clampRequiredTaskCount,
  normalizeGroups, setTaskGroup, removeTaskFromGroups, groupIndexOfTask,
} from '../lib/reorder';
import { useHistory } from '../lib/useHistory';
import { initDraft, replaceDraft, isDirty, commit, type DraftState } from '../lib/taskDraft';
import { blankTask, shouldAutoOpenFirstTask } from '../lib/wizardLogic';
// ONE readiness computation, shared by the persistent panel and the launch guard
// (change: builder-first-task-flow), so the two can never drift.
import { groupReadinessIssues, computeGameReadiness, computeGameWarnings, canLaunchGame, splitTestDriveReadiness, shouldAutoOpenReadiness, type ReadinessCode, type ReadinessIssue } from '../lib/gameReadiness';
import { storyFieldCount } from '../lib/wizardSections';
import { stageSettingsState, stageChips } from '../lib/stageSettings';
import type { StageSettingsState } from '../lib/stageSettings';
import { parseTagsInput } from '../lib/tags';
import { TAP_INLINE, TAP_TARGET } from '../lib/interaction';
import { buildSavePayload } from '../lib/savePayload';
// Regenerate one mission from the bank (change: mission-regenerate). The pure
// decision lives in lib/regenerateMission; the memory of what has already been
// offered for a mission lives in lib/regenerateHistory.
import { loadMissionBank, missionBankNow, loadMissionStats, missionStatsNow } from '../lib/missionBank';
import {
  missionTagProfile, missionRoleAt, regenerateContext, chooseRegeneratedMission,
  applyRegeneratedMission, seedFor, swapPlace, withPlaceLine,
} from '../lib/regenerateMission';
import { readOfferedKeys, recordOfferedKey } from '../lib/regenerateHistory';
import { readTaste, writeTaste, recordTaste, tasteTagsForTask, recordLaunchTaste, bankKeyForTask, swapGameFit } from '../lib/tasteProfile';
import { normalizeBrandColor, normalizeHttpsUrl, hasBrandingValue } from '../lib/gamePresentation';
import { PREVIEWED_STORAGE_KEY, readPreviewedGames, writePreviewedGames } from '../lib/creatorOnboarding';
// Builder header stage/mission breadcrumb (change: builder-clarity-mission-hierarchy).
import { builderBreadcrumbState } from '../lib/builderBreadcrumb';
// The open mission is addressed by the URL (change: builder-mission-editor-route),
// so the phone's back gesture closes the editor instead of leaving the Builder.
import {
  readOpenMissionId, missionEditorSearch, resolveOpenMission, missionEditorNavAction,
} from '../lib/missionEditorRoute';
// Responsive Builder header (change: builder-simplification-round-3): below the
// Tailwind `sm` boundary the header's secondary controls collapse into ONE
// OverflowMenu. Branching on the hook (rather than rendering both rows and hiding
// one with CSS) keeps a single menu instance, so the two copies cannot drift.
import { useIsMobile } from '../hooks/useMediaQuery';
// Which header controls sit on the bar and which behind the one ⋯ menu (overnight UX 15.12).
import { builderHeaderPlan, type BuilderHeaderAction } from '../lib/builderHeaderPlan';
import { visibleTagSuggestions } from '../lib/tagSuggestions';
import { routeStops } from '../lib/routeStops';
import { Icon, type IconName } from '../components/Icon';
import SetupFlow from '../components/SetupFlow';
import { EventDateRow } from '../components/EventDateRow';
import { returnsToReady } from '../lib/walkEnding';
import MissionFeed from '../components/MissionFeed';
import { wantsMissionFeed } from '../lib/quickStart';
import BuildingMoment from '../components/BuildingMoment';
import { track } from '../lib/track';
import { OPEN_SETUP_NAV_STATE, wantsSetupFlow, setupFlowSteps, keepSeenSentenceSteps, withSwappedSteps, confirmEditedSamples } from '../lib/quickSetup';

// MapLibre is heavy (~500KB). The located-task map lives in lazy LocationStep
// (fetched only when a located task editor opens); the preview route map is split
// the same way here so it stays out of the main builder bundle.
const RoutePreviewMap = lazyWithRetry('routePreviewMap', () => import('../components/RoutePreviewMap'));

// One styling for every header menu item, so the File menu and the phone-width
// overflow menu can never drift apart (change: builder-simplification-round-3).
// Where the participant app lives, resolved exactly as the Dashboard/RunConsole
// resolve it (dev derives it from this origin; production reads VITE_PLAY_URL).
const PLAY_URL = import.meta.env.DEV
  ? resolvePlayOrigin(window.location.origin)
  : ((import.meta.env.VITE_PLAY_URL as string | undefined) ?? CANONICAL_PLAY_URL);

const HEADER_MENU_ITEM_CLASS =
  'w-full justify-start text-start min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-medium text-[--ink-2] hover:text-[--ink-1] hover:bg-[--surface-2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/50';

// Lightweight placeholder while a map chunk + engine load.
function MapSkeleton({ className = 'h-44' }: { className?: string }) {
  const b = useT().builder;
  return (
    <div className={`${className} rounded-lg border border-[--rp-border] bg-[--surface-2] animate-pulse flex items-center justify-center gap-2 text-xs text-[--ink-3]`}>
      <Icon name="map" className="w-4 h-4" /> {b.loadingMapShort}
    </div>
  );
}

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

// One time "you are going live" confirmation (change: creator-first-launch-confirm).
// A novice cannot tell the free Test run rehearsal from the real launch, so the
// FIRST real launch a creator ever runs asks once, gated by a per uid localStorage
// flag mirroring the guided tour's `rp-tour-seen`. After that first confirmed
// launch, launches proceed with no dialog so experienced creators are never nagged.
// The same key is shared with the Dashboard game card so confirming in either place
// counts. Fails safe: a blocked / throwing localStorage reads as "not yet confirmed"
// so the emotional check still shows once rather than being swallowed.
const FIRST_LAUNCH_CONFIRMED_PREFIX = 'rp-first-launch-confirmed';
function firstLaunchConfirmedKey(uid: string | null | undefined): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return `${FIRST_LAUNCH_CONFIRMED_PREFIX}:${clean || 'anon'}`;
}
function hasConfirmedFirstLaunch(uid: string | null | undefined): boolean {
  try { return localStorage.getItem(firstLaunchConfirmedKey(uid)) === '1'; }
  catch { return false; }
}
function markFirstLaunchConfirmed(uid: string | null | undefined): void {
  try { localStorage.setItem(firstLaunchConfirmedKey(uid), '1'); }
  catch { /* storage blocked: the confirm simply shows again next time */ }
}

/**
 * Keyboard arrow navigation for the Builder's drags (change: builder-dnd-groups).
 *
 * dnd-kit ships `sortableKeyboardCoordinates`, which navigates GEOMETRICALLY. That
 * breaks down on the task canvas, which is a 2-column grid rendered right-to-left:
 * "down" from the first card lands between rows and reads as a dead key, and after
 * one horizontal step the walk gets stuck. Since what the creator is editing is an
 * ORDERED LIST, this getter walks the sortable order instead: Down/Up are always
 * next/previous, and Left/Right follow the document's writing direction. Predictable
 * in either language, in either branch of the canvas, and unaffected by the column
 * count. Cross-STAGE moves stay on the card's ⋯ menu, which is a real listbox.
 */
const arrowKeyCoordinates: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const rtl = typeof document !== 'undefined' && document.dir === 'rtl';
  const forward = event.code === 'ArrowDown' || event.code === (rtl ? 'ArrowLeft' : 'ArrowRight');
  const back = event.code === 'ArrowUp' || event.code === (rtl ? 'ArrowRight' : 'ArrowLeft');
  if (!forward && !back) return undefined;
  event.preventDefault();

  const activeId = context.active?.id;
  if (activeId == null) return undefined;
  const self = context.droppableContainers.get(activeId);
  const containerId = self?.data.current?.sortable?.containerId;
  if (containerId == null) return undefined;

  // Siblings of the SAME sortable context, in their current sort order.
  const siblings = Array.from(context.droppableContainers.values())
    .filter((c) => c.data.current?.sortable?.containerId === containerId)
    .sort((a, b) => (a.data.current?.sortable?.index ?? 0) - (b.data.current?.sortable?.index ?? 0));
  const at = siblings.findIndex((c) => c.id === activeId);
  const target = siblings[at + (forward ? 1 : -1)];
  // Fall back to the containers' own rects: immediately after the lift the
  // measuring pass may not have produced a collisionRect / droppableRects yet, and
  // returning undefined there would silently SWALLOW the creator's first arrow key.
  const targetRect = target && (context.droppableRects.get(target.id) ?? target.rect.current);
  const from = context.collisionRect
    ?? context.active?.rect.current.translated
    ?? context.active?.rect.current.initial;
  if (!targetRect || !from) return undefined;

  // Translate the pointer by the gap between the dragged rect and the target rect;
  // dnd-kit derives the collision rect from that delta.
  return { x: currentCoordinates.x + (targetRect.left - from.left), y: currentCoordinates.y + (targetRect.top - from.top) };
};

/**
 * Structural corruption a creator cannot reach from the editor, repaired on load.
 *
 * Today that is exactly one thing: an `unlockAfterTaskIds` entry naming a mission
 * that is not in the same stage. `validateUnlockGraph` calls it an error, the save
 * door refuses the WHOLE game for it, and the readiness panel reports it on the
 * stage as "requires more missions than it can yield" — a sentence about a number
 * the creator cannot act on, because the id itself is rendered nowhere. Everything
 * else readiness reports has a control behind it and is deliberately left alone.
 *
 * Returns the SAME object when nothing needed repair, so the caller can tell.
 */
function repairGame(game: Game): Game {
  let changed = false;
  const stages = game.stages.map((s) => {
    const tasks = pruneDanglingPrerequisites(s.tasks);
    if (tasks.every((t, i) => t === s.tasks[i])) return s;
    changed = true;
    return { ...s, tasks };
  });
  return changed ? { ...game, stages } : game;
}

function blankStage(order: number, title: string): Stage {
  // requiredTaskCount defaults to 1 (change: adaptive-difficulty-routing): a creator
  // who drops several tasks into one level almost always means "each team does ONE
  // of these" (a branching level routed per team), not "do them all". Undefined
  // still means "all tasks" for already-saved games — only NEW stages default to 1.
  // The "complete N of M" control (rendered once m > 1) is where it is raised.
  return { id: uuid(), order, title, tasks: [blankTask()], requiredTaskCount: 1 };
}

// The exact fields persisted by updateGame live in ../lib/savePayload, React-free, so
// a pure test can assert that every builder-editable field actually reaches the wire
// (change: surface-invisible-fields — the wrong-answer-cost selector patched local
// state and was never sent, because the literal that used to live here omitted
// `scoringOptions`). The dirty check stays defined in terms of that same payload, so
// the two can never drift apart.
const serializeGame = (g: Game) => JSON.stringify(buildSavePayload(g));

// 'unsaved' = a save is PENDING (the debounce has not fired yet). 'failed' = a
// save was attempted and rejected. Those two used to be the same value, which is
// how a lost evening looked exactly like a normal one-second pause
// (change: creator-no-silent-failures).
type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed';
const AUTOSAVE_DELAY = 1500;

// The persistent shell's top-level views (change: v2.1-builder-shell-redesign).
type BuilderTab = 'build' | 'preview' | 'analytics' | 'settings';
const BUILDER_TAB_IDS: BuilderTab[] = ['build', 'preview', 'analytics', 'settings'];

// Inline-editable game title promoted into the shell header. Enter blurs (which
// autosaves via the debounced patch); an empty value reverts to the prior title.
function EditableTitle({ title, onCommit }: { title: string; onCommit: (t: string) => void }) {
  const fallback = useT().builder.untitledGame;
  return (
    <h2
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      dir="auto"
      onKeyDown={(e) => {
        // Enter commits (blur flushes), Escape reverts. Both explicitly blur so
        // the title never stays in edit mode or inserts a stray line break.
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.textContent = title || fallback;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const v = e.currentTarget.textContent?.trim() ?? '';
        if (v && v !== title) onCommit(v);
        else e.currentTarget.textContent = title || fallback;
      }}
      data-qs-field="game.title"
      // Phone: `flex-1` with no cap, because the header row no longer has a tab
      // strip to leave room for (change: builder-mobile-simplification) and a
      // 12ch cap on a one-line bar rendered the game's name as "מש…". From `sm`
      // the caps come back — there the strip is real and the title must yield.
      className="text-lg font-bold text-[--ink-1] outline-none rounded px-1 -mx-1 border-b border-transparent focus:border-rp-fire flex-1 sm:flex-none min-w-[6ch] max-w-none sm:max-w-[14ch] lg:max-w-[18ch] xl:max-w-[26ch] 2xl:max-w-[34ch] whitespace-nowrap overflow-hidden text-ellipsis"
    >
      {title || fallback}
    </h2>
  );
}

// Records the dashboard checklist's one non-derivable step (design D2):
// previewing is a Builder tab, not a mutation, so it leaves no trace in
// Firestore. Local-only and best-effort — a blocked localStorage just means the
// step reads as not done.
function markGamePreviewed(gameId: string) {
  try {
    const prev = readPreviewedGames(localStorage.getItem(PREVIEWED_STORAGE_KEY));
    if (prev.includes(gameId)) return;
    localStorage.setItem(PREVIEWED_STORAGE_KEY, writePreviewedGames([...prev, gameId]));
  } catch { /* storage unavailable — the step simply stays unticked */ }
}

/** The mission swap, outside any component so the setup walk and the stage canvas share it. */
function regenerateMissionIn(game: Game, source: Task | undefined, uid: string | undefined, onNothingLeft: () => void): { task: Task; steps: TemplateWizardStep[] } | null {
  if (!source) return null;

  // The SLOT's role, not the task's: whatever mission ends up first has to be
  // one a group can walk up to and begin with, and the bank tags its openers
  // and finales for exactly that reason. Found in the browser — the first real
  // press replaced this game's opening mission with a mid-game one.
  const si = game.stages.findIndex((st) => st.tasks.some((t) => t.id === source.id));
  const ti = si < 0 ? -1 : game.stages[si].tasks.findIndex((t) => t.id === source.id);
  const role = missionRoleAt(si, ti, game.stages.length, si < 0 ? 0 : game.stages[si].tasks.length);

  void loadMissionBank();
  void loadMissionStats();
  const offeredKeys = readOfferedKeys(uid, game.id, source.id);
  const fit = swapGameFit(game, source.id, missionBankNow());
  const spot = swapPlace(game, source.id, [translations.he.dashboard.wizard.goToPlace, translations.en.dashboard.wizard.goToPlace]);
  const picked = chooseRegeneratedMission({
    bank: missionBankNow(),
    profile: missionTagProfile(source, role),
    context: regenerateContext(game, source),
    place: source.placeTrack ?? spot.place,
    drift: offeredKeys.length,
    offeredKeys,
    seed: seedFor(source.id, offeredKeys.length),
    taste: readTaste(uid),
    missionStats: missionStatsNow(),
    inGameKeys: fit.inGameKeys,
    audiences: fit.audiences,
  });
  if (!picked) { onNothingLeft(); return null; }

  let built: Task;
  try {
    built = picked.build();
  } catch {
    // A bank entry that cannot build is a content defect, not a reason to take
    // the Builder down with it.
    onNothingLeft();
    return null;
  }

  recordOfferedKey(uid, game.id, source.id, picked.key);
  // composer-v2-taste: swapping a mission away says "not this kind".
  writeTaste(uid, recordTaste(readTaste(uid), tasteTagsForTask(source, missionBankNow()), -1));
  // composer-v2-learning: a bank mission swapped away teaches the bank. Fire-and-forget.
  const swappedKey = bankKeyForTask(source, missionBankNow());
  if (swappedKey) void recordMissionSignals({ swapped: [swappedKey] }).catch(() => undefined);
  const task = withPlaceLine(applyRegeneratedMission(source, built), picked.tags, { ...spot, place: source.placeTrack ?? spot.place });
  // The swapped-in mission's OWN setup steps (28.10, found live: they were never added, while one
  // swap path kept the old mission's, so a stone-tower mission asked "what does the key open?").
  // Marked the way the composer marks them, so a sample answer still blocks the launch.
  const stageId = si < 0 ? '' : game.stages[si].id;
  const steps = (picked.setup ?? [])
    .filter((st) => st && typeof st.field === 'string' && st.field !== '' && !(st.field === 'coordinates' && task.locationless === true))
    .map((st, i) => ({
      id: `${st.sample ? SAMPLE_STEP_PREFIX : ''}qs-swap-${task.id}-${offeredKeys.length}-${i}-${st.field}`,
      stageId, taskId: task.id, targetFieldPath: st.field, instructionPrompt: st.prompt, isRequired: st.required === true,
    }));
  return { task, steps };
}

export default function BuilderPage() {
  const { gameId } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  // Did this mount come straight from the new-game wizard? Read ONCE into a ref
  // rather than off `location` on every render: the answer is a property of the
  // navigation that opened this page, and the Quick Setup effect below must give
  // the same answer whether it runs on mount or after a later re-render.
  const justCreated = useRef(isJustCreatedNavState(location.state));
  // The composer asks for the setup walk itself (change: setup-flow-full-screen): Ahiya wanted it to
  // open by itself, before the ordinary builder is ever shown. Read in the same breath as the stamp
  // above, because that stamp is consumed (replaced) right after.
  const openSetupOnArrival = useRef(wantsSetupFlow(location.state));
  // Fresh from the composer the mission feed comes first, once: the stamp is spent below, because
  // React Router state survives a reload.
  const openFeedOnArrival = useRef(wantsMissionFeed(location.state));
  const arrivedWithPlan = useRef(justCreated.current || openSetupOnArrival.current || openFeedOnArrival.current);
  const readyChecked = useRef(false);
  const [feedOpen, setFeedOpen] = useState(() => wantsMissionFeed(location.state));
  const buildStartedAt = useRef((location.state as { rpBuildStartedAt?: unknown } | null)?.rpBuildStartedAt);
  const feedOpenRef = useRef(false);
  feedOpenRef.current = feedOpen;
  // Consume the stamp once read (change: quick-setup-reachable). Router state lives
  // in history.state, which SURVIVES a reload, so leaving it in place deferred the
  // invitation on every refresh too. The ref above keeps this mount's answer.
  useEffect(() => {
    if (justCreated.current) nav(location.pathname + location.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // creator-activation-funnel: one funnel step per game opened, so "launched, then went back to
  // editing" can be told apart from an autosave flush in the log.
  useEffect(() => { if (gameId) trackFunnel('builder_opened', { gameId }); }, [gameId]);
  const planGate = usePlanGate();
  const { user } = useAuth();
  const t = useT();
  const b = t.builder;
  const q = t.quickSetup;
  const { lang } = useLanguage();
  const TAB_LABEL: Record<BuilderTab, string> = {
    build: b.tabBuild, preview: b.tabPreview, analytics: b.tabAnalytics, settings: b.tabSettings,
  };
  // `game` flows through an undo/redo history so every edit (typing, reorder,
  // delete) can be reverted. `setGame` is the history-aware setter handed to the
  // sub-steps; undo/redo restore prior snapshots and the autosave effect then
  // persists them just like any other change.
  const history = useHistory<Game | null>(null);
  const game = history.state;
  // Every edit passes through `confirmEditedSamples`: a creator who writes their own answer over a
  // bank sample, in the setup walk or the mission editor alike, owns that field from then on (28.10).
  const setGame = (g: Game) => (history.set as (g: Game) => void)(confirmEditedSamples(history.state, g));
  const { undo, redo, canUndo, canRedo } = history;
  const [tab, setTab] = useState<BuilderTab>('build');
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  // The readiness surface (change: builder-first-task-flow): a persistent list of
  // every launch blocker, openable without attempting a launch. `focusIssue`
  // carries an activated entry down to the build tab, which opens the offending
  // task with its message already visible.
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [focusIssue, setFocusIssue] = useState<{ stageId: string; taskId: string; nonce: number } | null>(null);
  // "Your game is ready" nudge (change: creator-ready-nudge). When nothing blocks
  // the launch and the game has never been run, the green ready state is otherwise
  // buried in the collapsed readiness pill; this surfaces a one line, dismissible
  // banner near the launch controls so a first time creator knows they are done.
  const [readyNudgeDismissed, setReadyNudgeDismissed] = useState(false);
  // ── הקמה מהירה / Quick Setup (change: quick-setup-wizard) ──
  // A template's setup instructions, as pointers at the fields they are about. The
  // step list and everything derived from it live in lib/quickSetup; what is held
  // here is only the flow's own position, the one pending navigation, and the
  // launch refusal.
  const [qsState, setQsState] = useState<QuickSetupState>(INITIAL_QUICK_SETUP_STATE);
  const [qsLoadedFor, setQsLoadedFor] = useState<string | null>(null);
  const [quickSetupFocus, setQuickSetupFocus] = useState<
    { stageId: string; taskId: string; tab: TaskEditorTab | null; group: TaskOptInGroup | null; nonce: number } | null
  >(null);
  const [qsFocusAnchor, setQsFocusAnchor] = useState<{ anchor: string | null; nonce: number }>({ anchor: null, nonce: 0 });
  const [qsBlockers, setQsBlockers] = useState<TemplateWizardStep[]>([]);
  // The finish-line moment fires on the flow's OWN transition into `done`, never on
  // a load that happens to find an already-finished game — congratulating someone
  // for something they did last week is worse than saying nothing.
  const [qsCelebrating, setQsCelebrating] = useState(false);
  // Launch is a save + a single opaque `launchRun` round-trip with no on-screen
  // feedback until now (change: creator-launch-liftoff). While it is in flight we
  // show the <LaunchLiftoff> overlay and disable the launch buttons.
  const [launching, setLaunching] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('saved');
  // Why the last save failed. Persistent (never a toast): the whole failure mode
  // of this bug class is a creator who looks up ten minutes later.
  const [saveError, setSaveError] = useState<CallFailure | null>(null);

  // ── Telling the truth about a save that has not landed (change: save-tells-the-truth)
  //
  // The callable SDK waits 70s before rejecting, so `status === 'saving'` used to mean
  // BOTH "in progress" and "stuck for over a minute", and the creator was told nothing
  // until the timeout. `saveHealth` escalates on elapsed time instead - but it needs a
  // clock that MOVES, or the status would be decided once at save time and never
  // re-render. The interval runs ONLY while a save is in flight and stops the moment
  // it lands, so an idle Builder ticks nothing.
  const saveStartedAt = useRef<number | null>(null);
  const [saveTick, setSaveTick] = useState(0);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const sync = (): void => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  useEffect(() => {
    if (status !== 'saving') return;
    const id = setInterval(() => setSaveTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  const saveHealthState = useMemo(
    () => saveHealth({ status, startedAtMs: saveStartedAt.current, nowMs: Date.now(), online }),
    // `saveTick` is the whole point of the dependency list: it is what makes an
    // in-flight save re-evaluate every second instead of freezing on its first verdict.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, online, saveTick],
  );
  const saveLevel = saveHealthState.level;
  const [error, setError] = useState<string | null>(null);
  const [gameMissing, setGameMissing] = useState(false);
  const [loadKey, setLoadKey] = useState(0);
  // Share this game by link, published or not (change: game-share-link).
  const [shareOpen, setShareOpen] = useState(false);

  // Refs let the debounced auto-save and the beforeunload guard read the latest
  // game/saved-snapshot without re-subscribing on every keystroke.
  const gameRef = useRef<Game | null>(null);
  const savedSnapshot = useRef<string>('');
  // Auto-open-first-task guard (change: builder-first-task-flow). Lives HERE, not
  // in StepStages, because StepStages unmounts on a tab switch — a per-mount ref
  // reset and re-opened the editor each time the creator returned to Build on a
  // still-blank task. Keyed on game id so a genuinely new game still auto-opens once.
  const autoOpenedGameRef = useRef<string | null>(null);
  const saveTimer = useRef<number>();
  // Monotonic id of the newest save started. A save only stamps `savedSnapshot`
  // (or the failure status) if it is still the latest in flight, so an
  // out-of-order resolution of a superseded save can't roll the dirty-check back
  // to a stale snapshot (data-safety: stale-snapshot stamp).
  const saveSeq = useRef(0);
  // Hidden file picker behind the Builder's "load a copy" action.
  const importInput = useRef<HTMLInputElement>(null);
  // Phone-class viewport ⇒ the header's secondary controls live in one menu.
  const isMobile = useIsMobile();
  useEffect(() => { gameRef.current = game; }, [game]);

  useEffect(() => {
    if (!gameId) return;
    setError(null);
    void getGame({ gameId })
      .then(({ game }) => {
        // REPAIR ON THE WAY IN (change: builder-dangling-prerequisite-wedge). A
        // stage carrying a prerequisite id that belongs to no mission of that stage
        // is refused by `updateGame` — so a game already holding one can never be
        // saved again, and nothing in the editor shows the offending id (the
        // prerequisite selector lists same-stage missions only). The move path that
        // wrote them is fixed, but the games it already wrote are stored; loading
        // one repaired leaves the game DIRTY, so the ordinary autosave persists the
        // repair by itself. Reference-equal when there was nothing to repair, so a
        // healthy game is never marked dirty by merely being opened.
        // A locked shared-launch copy is never repaired or saved: the server refuses every edit to it
        // (change: shared-launch-opens-console), so a "repair" would only produce a failing autosave.
        const repaired = game.sharedLaunch?.locked === true ? game : repairGame(game);
        history.reset(repaired);
        savedSnapshot.current = serializeGame(game);
        setStatus(repaired === game ? 'saved' : 'unsaved');
      })
      .catch((e) => {
        // A game that is not in this account stays missing however often we retry, and the server's
        // words are English: this person needs the way out, not the reason.
        setGameMissing((e as { code?: string })?.code === 'functions/not-found');
        setError(e instanceof Error ? e.message.replace('Firebase: ', '') : b.cannotLoad);
      });
  }, [gameId, loadKey]);

  function patch(p: Partial<Game>) { history.set((g) => (g ? { ...g, ...p } : g)); }

  // Persist only when there are real changes; safe to call eagerly (no-op when
  // the current state already matches what was last saved).
  const save = useCallback(async (): Promise<boolean> => {
    const g = gameRef.current;
    if (!g) return true;
    const snap = serializeGame(g);
    if (snap === savedSnapshot.current) return true;
    const seq = ++saveSeq.current;
    saveStartedAt.current = Date.now();
    setStatus('saving');
    try {
      await updateGame(buildSavePayload(g));
      // Ignore a superseded (out-of-order) resolution: a newer save has already
      // taken ownership of `savedSnapshot`, so stamping this older snap would
      // wrongly mark the game dirty (or persist a stale snapshot).
      if (seq === saveSeq.current) {
        savedSnapshot.current = snap;
        setSaveError(null);
        // A guest's free edits (lib/guestCreator): after GUEST_FREE_EDITS saved edits, keeping on
        // building needs an account, so a guest who declines loses at most a few minutes of work.
        // Swapping in the feed is tasting, not building: it never spends them.
        if (guestRef.current && !feedOpenRef.current) {
          const edits = bumpGuestEdits(g.id);
          const missionOpen = new URLSearchParams(window.location.search).has('task');
          if (guestSaveMoment({ guest: true, edits, softSeen: true, missionOpen }) === 'required') askRequiredSave();
        }
        // If the user kept editing during the round-trip, stay 'unsaved'.
        const latest = gameRef.current;
        setStatus(latest && serializeGame(latest) !== snap ? 'unsaved' : 'saved');
      }
      return true;
    } catch (e) {
      // This used to be `catch { setStatus('unsaved') }` — indistinguishable
      // from a save that simply had not fired yet. Say it failed, say why, and
      // keep saying it until a save succeeds.
      console.error('[builder] updateGame failed:', e);
      if (seq === saveSeq.current) {
        const failure = describeCallFailure(e, { online: navigator.onLine });
        setSaveError(failure);
        setStatus('failed');
        // A validation rejection points at a specific stage/task. Open the
        // readiness panel so the creator sees WHICH one, instead of just a
        // generic "save failed" (no new copy — reuses the readiness surface).
        // The decision is one testable predicate rather than an inline condition
        // (change: builder-readiness-autoopen). It now fires only on a GENUINE
        // structural refusal: the save door no longer rejects an unfinished answer
        // key at all (change: builder-draft-save-tolerance), which is what used to
        // make this reopen on every autosave the moment a quiz was picked.
        if (failure.key === 'rejected' && shouldAutoOpenReadiness('saveRejected')) setReadinessOpen(true);
      }
      return false;
    }
  }, []);

  // ── Guest creators (change: creator-acquisition-and-return) ──────────────────
  // Asked softly once when the composed game first opens, then required after the free edits.
  const guest = isGuest(user);
  const guestRef = useRef(guest);
  guestRef.current = guest;
  const requiredAsking = useRef(false);
  function askRequiredSave() {
    if (requiredAsking.current) return;
    requiredAsking.current = true;
    void askToSaveAccount('continue', { required: true }).finally(() => { requiredAsking.current = false; });
  }
  // Closing the tab as a guest: the browser's own "leave site?" prompt, the last safety net.
  useEffect(() => {
    if (!guest) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [guest]);

  // Debounced auto-save: mark dirty immediately, persist after a short pause.
  useEffect(() => {
    if (!game) return;
    if (serializeGame(game) === savedSnapshot.current) return;
    // Editing on does NOT clear a failure: until a save actually succeeds the
    // work is still only in this tab. Downgrading 'failed' → 'unsaved' here
    // would quietly re-hide the very thing the creator needs to see.
    setStatus((s) => (s === 'failed' ? s : 'unsaved'));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void save(); }, AUTOSAVE_DELAY);
    return () => window.clearTimeout(saveTimer.current);
  }, [game, save]);

  // ── AND IT HAS TO RECOVER BY ITSELF (change: save-tells-the-truth, revised) ──
  //
  // Telling the truth was only half the job. Reported from production: go offline,
  // come back, and the header says the save FAILED "and does not stop saying it for a
  // very long time" - a refresh was the only thing that fixed it.
  //
  // Nothing was retrying. The autosave effect below is keyed on `[game, save]`, so it
  // only fires when the creator EDITS something; a creator who is simply waiting for
  // their connection edits nothing, so the failed state was terminal. The `online`
  // listener above existed purely to colour a message, while holding the one piece of
  // information that should have driven the repair.
  //
  // Retry on the offline -> online EDGE, not on the value: `save()` sets status, which
  // would re-enter this effect and spin if it depended on status. And unconditional
  // rather than gated on 'failed': `save()` is already a no-op when the snapshot
  // matches, so a clean Builder pays nothing, while a HUNG save (still inside the SDK's
  // 70s timeout, never rejected, so never 'failed') is rescued too - its own
  // `saveSeq` guard discards the stale resolution when it finally lands.
  const wasOnline = useRef(online);
  useEffect(() => {
    const prev = wasOnline.current;
    wasOnline.current = online;
    if (online && !prev) void save();
  }, [online, save]);

  // Warn before leaving/closing the tab with unsaved edits.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const g = gameRef.current;
      if (g && serializeGame(g) !== savedSnapshot.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // `beforeunload` only fires on real browser unloads, NOT on SPA route changes,
  // so an in-app navigation (back button, browser back/forward) used to abandon
  // both a still-pending debounced edit AND a prior FAILED save. Flush any
  // pending debounced save when the Builder unmounts: save() is a no-op when the
  // game already matches what was last saved, so a clean game unmounts silently.
  // `save` is stable ([] deps), so this cleanup runs only on unmount.
  useEffect(() => () => {
    window.clearTimeout(saveTimer.current);
    const g = gameRef.current;
    if (g && serializeGame(g) !== savedSnapshot.current) void save();
  }, [save]);

  // In-app "back to games" guard: the back button is the Builder's main exit (the
  // global app nav is hidden here). Flush + persist before leaving; only if that
  // save fails do we surface it and let the creator decide, rather than silently
  // dropping the divergence the failure banner is warning about. A clean game
  // navigates straight through with no prompt.
  const leaveToGames = useCallback(async () => {
    window.clearTimeout(saveTimer.current);
    const g = gameRef.current;
    const dirty = !!g && serializeGame(g) !== savedSnapshot.current;
    if (dirty && !(await save())) {
      if (!(await dialog.confirm(b.saveFailed))) return;
    }
    nav('/');
  }, [save, nav, b.saveFailed]);

  // Keyboard undo/redo: Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y). When focus
  // is in a text field we defer to the browser's native field-level undo so we
  // don't yank away game state the user can't see being edited.
  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      const n = el as HTMLElement | null;
      if (!n) return false;
      const tag = n.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const isUndo = key === 'z' && !e.shiftKey;
      const isRedo = (key === 'z' && e.shiftKey) || key === 'y';
      if (!isUndo && !isRedo) return;
      if (isEditable(e.target)) return;
      e.preventDefault();
      if (isUndo) undo();
      else redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // ── Creator-owned portability (change: game-file-export-import) ──
  // A game the creator holds a file of is a game no infrastructure failure can
  // take away. Export saves the game after any pending edit so the file is never
  // one autosave behind what is on screen.
  async function exportToFile() {
    if (!game) return;
    if (planGate.blocked('export', game.title)) return;
    window.clearTimeout(saveTimer.current);
    if (!(await save())) { await dialog.alert(b.saveFailed); return; }
    try {
      const { file } = await exportGameFile({ gameId: game.id });
      downloadJson(file, gameFileFilename(game.title));
    } catch (e) {
      await dialog.alert(e instanceof Error ? e.message : b.exportFailed);
    }
  }

  // Importing INSIDE the Builder loads the file over the game you have open — it
  // does not spawn a copy. A fresh-document import can never carry the admin
  // template metadata (the file format deliberately excludes it, so a hand-edited
  // file cannot forge a template), which is why importing a template's own file
  // used to hand back an ordinary game in "my games" and leave the template
  // untouched. Replacing in place keeps the document — and therefore its template
  // flag, its id, its join codes and its run history — exactly where it was.
  // The Dashboard's import still creates a new game; that is the "I have a file
  // and no game yet" door.
  /**
   * Lift the creator's own notes out of the player-facing text of a game that is
   * ALREADY here.
   *
   * The import door does this for every new file, but a game imported before that
   * existed is stranded: participants keep reading "[הערת מפעיל - למחוק]…" and no
   * screen ever mentions it. Same pure extraction, same single updateGame write,
   * and it CONFIRMS first because it rewrites authored prose.
   */
  async function cleanUpOperatorNotes() {
    if (!game) return;
    const result = extractQuickSetupSteps(game);
    if (result.wizardSteps.length === 0) { toast.info(q.extractNone); return; }
    const cleaned = result.stages.reduce((n, stage, i) => n + stage.tasks.filter(
      (task, j) => task.description !== game.stages[i]?.tasks[j]?.description
        || task.title !== game.stages[i]?.tasks[j]?.title,
    ).length, 0);
    if (!(await dialog.confirm(
      q.extractSummary({ steps: result.wizardSteps.length, cleaned }), q.cleanupCta,
    ))) return;
    // A pending autosave would otherwise land after this and write the notes back.
    window.clearTimeout(saveTimer.current);
    try {
      await updateGame({
        gameId: game.id,
        stages: result.stages,
        ...(result.instructions ? { instructions: result.instructions } : {}),
        wizardSteps: result.wizardSteps,
      });
      // Re-read for the same reason the file import does: the server normalizes
      // what it stored, and re-stamping savedSnapshot stops the fresh content
      // from reading as an unsaved edit and being written back over.
      setLoadKey((k) => k + 1);
      toast.success(q.extractDone(result.wizardSteps.length));
    } catch (e) {
      await dialog.alert(e instanceof Error ? e.message : q.extractFailed);
    }
  }

  async function importFromFile(file: File) {
    if (!game) return;
    let doc: unknown;
    try {
      doc = JSON.parse(await file.text());
    } catch {
      await dialog.alert(b.importNotAFile); return;
    }
    // Client-side pre-check with the SAME pure parser the server runs, so an
    // obviously bad file fails instantly with the real reason instead of a round trip.
    const pre = parseGameFile(doc);
    if (pre.errors.length > 0) { await dialog.alert(pre.errors.join(' · ')); return; }
    // Overwriting authored work is a destructive action — ask, and name the game
    // being overwritten so the answer is about the right one.
    if (!(await dialog.confirm(b.importReplaceConfirm(game.title), b.importReplaceCta, true))) return;
    // Any pending autosave would land AFTER the import and write the old content
    // straight back over it.
    window.clearTimeout(saveTimer.current);
    try {
      await importGameFile({ file: doc as GameFile, targetGameId: game.id });
      // Re-read rather than patch local state: the server normalizes media,
      // strips display chars and fills defaults, so the document it stored is the
      // only trustworthy version of what was just imported. Bumping loadKey re-runs
      // the same getGame effect the page loads with, which also re-stamps
      // savedSnapshot — so the freshly imported content is not immediately seen as
      // an unsaved edit and written back over.
      setLoadKey((k) => k + 1);
      toast.success(b.importDone);
    } catch (e) {
      await dialog.alert(e instanceof Error ? e.message : b.importFailed);
    }
  }

  // `fromWalk`: the setup walk has just told the creator a test run works before everything is ready,
  // so its unfinished-game warning would only ask again what they already chose (research 29.10).
  async function saveAndLaunch(testDrive = false, { fromWalk = false }: { fromWalk?: boolean } = {}) {
    if (!game) return;
    if (!testDrive) trackFunnel('launch_clicked', { gameId: game.id });
    // A TEST DRIVE opens the participant app, not the organizer console
    // (change: test-drive-straight-to-play). "בדיקה" means "show me my game the
    // way a player sees it"; the console — a QR code and the live-ops panel — is
    // the thing you use to RUN an event, and landing there made the button
    // indistinguishable from a real launch. The Builder tab is left exactly where
    // it was so the creator can keep editing after looking.
    //
    // ── Every refusal is decided BEFORE the play tab is opened ────────────────
    // These checks are pure functions of `game`, which is already in state, so
    // they cost nothing to run first — and running them first is the whole point:
    // a tab parked on about:blank steals focus the moment it opens, so a creator
    // whose game was not ready used to land on a blank page while the explanation
    // sat in the tab they were no longer looking at. The readiness dialog now
    // happens with the Builder still in front, and the tab opens only once the
    // rehearsal is actually going to happen.
    const quickSetupMissing = quickSetupLaunchBlockers(game);
    let needFirstLaunchConfirm = false;
    if (testDrive) {
      // A rehearsal is for looking at an UNFINISHED game, so an unplaced pin or a
      // stage that can't be fully won is a warning, not a wall (change:
      // test-drive-not-ready-warning). Only what launchRun itself refuses is fatal.
      const { hard, soft } = splitTestDriveReadiness(game);
      if (hard.length > 0) {
        if (shouldAutoOpenReadiness('launchBlocked')) setReadinessOpen(true);
        await dialog.alert(b.launchBlockedSeeReadiness);
        return;
      }
      if (!fromWalk && (soft.length > 0 || quickSetupMissing.length > 0)) {
        const ok = await dialog.confirm(
          b.testDriveNotReadyBody(soft.length + quickSetupMissing.length),
          b.testDriveNotReadyCta,
        );
        // Declined ⇒ show them exactly what to fix, in the surface that lists it.
        if (!ok) {
          if (soft.length > 0 && shouldAutoOpenReadiness('launchBlocked')) setReadinessOpen(true);
          else if (quickSetupMissing.length > 0) setQsBlockers(quickSetupMissing);
          return;
        }
      }
    } else {
      // ONE launch rule (change: builder-first-task-flow). This used to be four
      // sequential guards, each naming a single offender in its own alert and
      // returning, so three broken tasks cost three failed launch attempts. The
      // rules now live in lib/gameReadiness, which also renders the persistent
      // readiness panel, so the guard and the panel cannot disagree. A refused
      // launch points at the panel instead of naming one offender.
      if (!canLaunchGame(game)) {
        if (shouldAutoOpenReadiness('launchBlocked')) setReadinessOpen(true);
        await dialog.alert(b.launchBlockedSeeReadiness);
        return;
      }
      // הקמה מהירה (change: quick-setup-wizard). SECOND, deliberately: a structural
      // readiness blocker still reports first, so the two refusals never interleave
      // and the creator is never handed two different lists for one press. This one
      // catches what readiness structurally cannot — a template placeholder is a
      // perfectly VALID answer key, and a mission whose media was never replaced is
      // perfectly complete.
      if (quickSetupMissing.length > 0) { setQsBlockers(quickSetupMissing); return; }
      // launch-checks (race 10.12 debrief #9), revised 14.12: a "[placeholder]" still in a mission
      // is ASKED about, never refused. Declining opens the panel, which lists every one.
      const warnings = computeGameWarnings(game);
      if (warnings.length > 0) {
        const go = await dialog.confirm(
          b.placeholderWarnBody(warnings.length, warnings[0].taskTitle || b.untitledTask),
          b.placeholderWarnCta, false, { title: b.placeholderWarnTitle },
        );
        if (!go) { setReadinessOpen(true); return; }
      }
      // The one time "am I sure" gate before a creator's FIRST real launch ever
      // (change: creator-first-launch-confirm). Only the real launch is gated, never
      // Test run. A cancel just aborts before any liftoff overlay shows.
      // Ask, but do NOT burn the one-time flag yet — a save/launch failure below
      // must leave the gate intact for the creator's next attempt. Marked only
      // after launchRun actually succeeds.
      if (!hasConfirmedFirstLaunch(user?.uid)) {
        // Registered for the length of the await, and cleared in `finally` so a
        // throw cannot leave the Builder's guidance permanently suppressed
        // (change: builder-guidance-arbiter, design D5).
        setLaunchConfirming(true);
        let confirmed = false;
        try {
          confirmed = await dialog.confirm(b.firstLaunchConfirmBody, b.firstLaunchConfirmCta);
        } finally {
          setLaunchConfirming(false);
        }
        if (!confirmed) return;
        needFirstLaunchConfirm = true;
      }
    }

    // Opened only now that nothing left can refuse the launch, and still before
    // the `save()` await, because a popup opened after an async gap is blocked by
    // Safari and Firefox. It is parked on about:blank and pointed at the run once
    // the code exists; the remaining failure paths below close it rather than
    // leaving a blank tab behind.
    // NOT `noopener`: with that feature the browser returns null by design, and
    // we need the handle to point the tab at the run once the code exists. The
    // opener link is severed immediately after navigating instead.
    // D06/D09 (race 14.10): every press of "הפעל ריצה" on the race morning made a new, empty live run
    // and jumped to it, while the teams joined the run launched two days earlier. A game that is
    // already running is OPENED. Only the real launch asks; a test run never does, and so never
    // needs this await before its popup opens below.
    // A guest saves the game to an account before it goes out to real people; a test drive never asks
    // (change: creator-acquisition-and-return). After saving, the launch simply carries on.
    if (accountGateFor(testDrive ? 'testDrive' : 'launch', isGuest(user)) === 'needsAccount') {
      if (!(await askToSaveAccount('launch'))) return;
    }
    if (!testDrive) {
      const choice = await decideLaunchOverLiveRun({
        gameId: game.id,
        fetchLiveRuns: async () => (await listLiveRuns({})).runs,
        confirm: (m, cta, danger) => dialog.confirm(m, cta, danger, { title: b.liveRunExistsTitle }),
        copy: { existsBody: b.liveRunExistsBody, openCta: b.liveRunOpenCta, anotherBody: b.liveRunAnotherBody, anotherCta: b.liveRunAnotherCta },
        formatWhen: (iso) => formatLaunchWhen(iso, lang),
      });
      if (choice.kind === 'open') { nav(`/run/${choice.run.gameId}/${choice.run.runId}`); return; }
      if (choice.kind === 'cancel') return;
      if (!(await planGate.confirmLaunch(game.title))) return;
    }
    const playTab = testDrive ? openPlayTab() : null;
    // True once the tab has been sent somewhere real. Every path that ends
    // WITHOUT handing off closes it, so a failed save can't strand the creator on
    // a blank tab.
    let handedOff = false;
    // A late failure explains itself in the Builder tab, so close the blank one
    // FIRST — otherwise the alert is invisible behind the tab the browser just
    // focused, which is the exact trap this whole ordering exists to avoid.
    const closeUnusedPlayTab = () => { if (!handedOff) closePlayTab(playTab); };
    window.clearTimeout(saveTimer.current);
    // Show the liftoff overlay for the whole save+launch wait, and always clear it
    // in a `finally` so a save/readiness refusal or an error can never leave it
    // stuck open (change: creator-launch-liftoff). On success `nav(...)` unmounts
    // the Builder before the flag would matter.
    setLaunching(true);
    try {
      // Don't launch on top of a failed save — the run would use stale/unsaved data.
      if (!(await save())) { closeUnusedPlayTab(); await dialog.alert(b.saveFailed); return; }
      try {
        const { runId, accessCode } = await launchRun({ gameId: game.id, testDrive });
        // composer-v2-taste: every mission still in a game that really launches is a "yes, this kind".
        if (!testDrive) {
          recordLaunchTaste(user?.uid, game.stages, missionBankNow());
          // composer-v2-learning: every bank mission still in a launched game was KEPT. Fire-and-forget.
          const kept = game.stages.flatMap((st) => st.tasks).map((t) => bankKeyForTask(t, missionBankNow())).filter((k): k is string => !!k);
          if (kept.length > 0) void recordMissionSignals({ kept }).catch(() => undefined);
        }
        // Launch succeeded — now it's safe to burn the one-time first-launch gate.
        if (needFirstLaunchConfirm) markFirstLaunchConfirmed(user?.uid);
        if (testDrive) {
          // Popup blocked: handOffTestDrive sends this tab instead (lib/testDriveHandoff.ts).
          handedOff = true;
          handOffTestDrive(playTab, testDriveUrl(PLAY_URL, accessCode));
          return;
        }
        nav(`/run/${game.id}/${runId}`);
      } catch (e) {
        closeUnusedPlayTab();
        const msg = e instanceof Error ? e.message : '';
        // Out of free runs + credits → offer to open the wallet. In free mode
        // launches never fail for billing, so just surface any other error.
        if (PAYMENTS_ENABLED && /credit|pro/i.test(msg) && await dialog.confirm(msg, b.goToWallet)) {
          nav('/wallet');
        } else if (!PAYMENTS_ENABLED || !/credit|pro/i.test(msg)) {
          // Generic failure: the raw server string is English, so show the
          // localized copy and keep the raw error in the console.
          console.error('[RushPoint] launch failed:', e);
          await dialog.alert(b.launchFailed);
        }
      }
    } finally {
      closeUnusedPlayTab();
      setLaunching(false);
    }
  }

  // Readiness, computed ONCE per game change (change: builder-readiness-autoopen).
  // It used to be recomputed twice per render — once for the ready nudge below and
  // again inside ReadinessPanel — walking every stage and task both times, which is
  // what made the blocker count visibly flicker while typing. The panel now receives
  // this array as a prop instead of re-deriving it, so the nudge and the panel are
  // literally the same value and cannot disagree mid-render.
  //
  // MUST stay above the early returns below: a hook after a conditional return runs
  // a different number of times between renders (React #300 — see CLAUDE.md).
  // `game` is null until the load resolves, so the null case yields no issues rather
  // than pretending an unloaded game is broken.
  const readiness = useMemo(() => (game ? computeGameReadiness(game) : []), [game]);
  // Shown in the panel and asked about at launch, never a blocker (launch-checks, 14.12).
  const launchWarningList = useMemo(() => (game ? computeGameWarnings(game) : []), [game]);

  // Quick Setup, all DERIVED from the live game on every change: what the pill
  // counts and what the launch guard refuses can therefore never disagree with what
  // the creator actually filled in, and no stored flag can outlive an emptied field.
  // A game IMPORTED before extraction ran on the import path still carries the
  // creator's own to-do notes inside the text PARTICIPANTS read, and nothing in
  // the product would ever have said so. Offer the same cleanup the import door
  // now performs — but only when there is something to clean AND no setup steps
  // exist yet, so a game that has already been through it is never nagged.
  const needsNoteCleanup = useMemo(
    () => (game?.wizardSteps ?? []).length === 0 && gameHasOperatorNotes(game),
    [game],
  );
  const [cleanupDismissed, setCleanupDismissed] = useState(false);
  const qsSteps = useMemo(() => quickSetupSteps(game), [game]);
  const seenSetupSteps = useRef<TemplateWizardStep[]>([]);
  const setupSteps = useMemo(() => {
    const steps = keepSeenSentenceSteps(game, setupFlowSteps(game), seenSetupSteps.current);
    seenSetupSteps.current = steps;
    return steps;
  }, [game]);
  const qsOutstanding = useMemo(() => outstandingQuickSetupIds(game), [game]);
  const qsCtx = useMemo(() => ({ steps: qsSteps, outstanding: qsOutstanding }), [qsSteps, qsOutstanding]);
  // Mutually exclusive by status: the bar shows on `running`, the context card on
  // `intro`, so the two can never be on screen together.
  const qsStep = currentQuickSetupStep(qsState, qsSteps);
  // The full-screen setup walk (change: setup-flow-full-screen) is how Quick Setup is done now: every
  // entry that used to start the step card (the invitation, the menu, the launch refusal) opens it,
  // and the composer opens it on arrival. `resume` decides where it starts (lib/setupFlow firstBeat).
  const [setupFlow, setSetupFlow] = useState<{ resume: boolean; ready?: boolean } | null>(null);
  const setupOpen = setupFlow !== null || qsState.status === 'running';
  const swapMission = (stageId: string, taskId: string): boolean => {
    if (!game) return false;
    const src = game.stages.find((st) => st.id === stageId)?.tasks.find((x) => x.id === taskId);
    const swap = regenerateMissionIn(game, src, user?.uid, () => { void dialog.alert(t.builder.regenerateNothingLeft); });
    if (!swap) return false;
    // The swapped-in mission keeps the slot's id: the old mission's steps go, its own come.
    seenSetupSteps.current = seenSetupSteps.current.filter((s) => s.taskId !== taskId);
    setGame(withSwappedSteps({
      ...game,
      stages: game.stages.map((st) => st.id !== stageId ? st : { ...st, tasks: st.tasks.map((x) => x.id === taskId ? swap.task : x) }),
    }, taskId, swap.steps));
    return true;
  };
  const guestGameId = guest ? game?.id : undefined;
  // One thing on screen at a time: nothing floats over an open mission, or over the save sheet.
  const missionOpen = new URLSearchParams(location.search).has('task');
  const [saveAsking, setSaveAsking] = useState(false);
  useEffect(() => {
    if (!guestGameId) return;
    const moment = guestSaveMoment({ guest: true, edits: readGuestEdits(guestGameId), softSeen: softAskSeen(guestGameId), missionOpen });
    if (moment === 'required') { askRequiredSave(); return; }
    // Let them read their game first: the soft ask waits until the reveal and the walk are closed.
    if (moment !== 'soft' || setupOpen || feedOpen || missionOpen) return;
    const timer = window.setTimeout(() => {
      markSoftAskSeen(guestGameId);
      setSaveAsking(true);
      void askToSaveAccount('reveal').finally(() => setSaveAsking(false));
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [guestGameId, setupOpen, feedOpen, missionOpen]);
  useEffect(() => {
    if (!game || !openSetupOnArrival.current) return;
    openSetupOnArrival.current = false;
    if (openFeedOnArrival.current) {
      openFeedOnArrival.current = false;
      setFeedOpen(true);
      nav(`${location.pathname}${location.search}`, { replace: true, state: OPEN_SETUP_NAV_STATE });
      return;
    }
    // Always, even with nothing to fill: the plan and the route at the end are the point of arriving
    // from the composer (Ahiya: "the game is ready, then it shows him the plan"), not only the fields.
    setSetupFlow({ resume: false });
  }, [game]);
  // Coming back to a game that waits for its date (change: creator-stays-to-the-end): once a visit, the
  // ready screen with its countdown, or the walk when something is still open. Then they came to edit.
  useEffect(() => {
    if (!game || readyChecked.current) return;
    readyChecked.current = true;
    const key = `rp-ready-seen:${game.id}`;
    let seen = arrivedWithPlan.current;
    try { seen = seen || sessionStorage.getItem(key) !== null; sessionStorage.setItem(key, '1'); } catch { /* a blocked store only means it shows again */ }
    if (returnsToReady({ gameId, eventAt: game.eventAt, nowIso: new Date().toISOString(), path: location.pathname, search: location.search, seen })) {
      setSetupFlow({ resume: true, ready: true });
    }
  }, [game]);
  // WHICH mission the flow is on, for the guided mission editor (change:
  // quick-setup-guided-editor). Resolved from the step itself so it is right the
  // moment the flow is on screen, before the navigation effect has written
  // `quickSetupFocus` — a creator who reloads mid-flow has no such state yet.
  const qsGuidedTaskId = game && qsStep ? resolveWizardTarget(game, qsStep)?.taskId ?? null : null;
  // Is the mission editor open? Derived from the SAME URL the editor derives
  // itself from (change: builder-mission-editor-route), so the two cannot
  // disagree about it — this used to be a `qsOverlayActive` boolean passed DOWN
  // to make the sheet shrink itself, which is the negotiation that change removed.
  // What it decides now is only WHERE the הקמה מהירה instruction renders.
  const missionEditorOpen = Boolean(resolveOpenMission(game, readOpenMissionId(location.search)));
  /**
   * WHERE the הקמה מהירה card renders (change: quick-setup-one-card).
   *
   * INSIDE the mission editor, above its content, at every width — the creator's
   * own words: *"it also looks better that the setup instructions are above the
   * mission itself."* And it is the honest reading of the flow: the instruction
   * and the control it points at are one thing, so they belong in one column that
   * scrolls together, not a card hovering over a different part of the screen.
   *
   * It was briefly floated on desktop while the real defect was still
   * misdiagnosed: the focus scrim (`.rp-qs-scrim`, `absolute inset-0 z-20` in the
   * canvas column) has `pointer-events-auto` and the editor pane carried no
   * z-index from `lg` up, so `document.elementFromPoint` on the card's own "הבא"
   * returned the scrim and the press advanced the flow about one time in three.
   * That is fixed where it lives — the pane declares `lg:relative lg:z-30`
   * (SlidePanel) and the scrim goes inert while the editor is open — so the card
   * no longer has to run away from it.
   */
  const qsCardInline = missionEditorOpen;

  // ── Guidance arbitration (change: builder-guidance-arbiter). Each surface below
  //    declares ONLY its own eligibility; `GuidanceProvider` decides which single
  //    one may be on screen, using the order in lib/builderGuidance.ts. Declared
  //    here, above the early returns, because these are hooks (React #300).
  const qsWantsScreen = setupOpen || feedOpen || qsState.status === 'welcome' || Boolean(qsStep) || qsCelebrating;
  const qsVisible = useGuidanceSlot('quick-setup', qsWantsScreen);
  const nudgeVisible = useGuidanceSlot(
    'ready-nudge',
    !isMobile && !readyNudgeDismissed && readiness.length === 0 && (game?.playCount ?? 0) === 0,
  );
  // A launch confirmation is an awaited dialog, so it has no render to gate — it
  // registers for the length of the await instead (design D5), which is enough to
  // suppress the nudge and to make a concurrent "?" press defer rather than stack.
  const [launchConfirming, setLaunchConfirming] = useState(false);
  useGuidanceCandidate('launch-confirm', launchConfirming);
  // Quick Setup FOCUS MODE (change: quick-setup-wizard). While any Quick Setup
  // surface is up — welcome, a chapter's intro card, or the running bar — the
  // canvas is a distraction, not help: the creator's whole job right now is one
  // field, and the stage rail plus the rest of the mission grid competed for
  // attention against it. `StepStages` hides the rail and scrims the canvas
  // behind these three statuses; `closed`/`done`/`idle` restore the ordinary view.
  const qsFocusMode = qsState.status === 'welcome' || qsState.status === 'running';

  // Restore this creator's postponements for THIS game. Per uid and per game, so
  // two accounts on one browser, or two games of one account, never share them.
  useEffect(() => {
    if (!game || qsLoadedFor === game.id) return;
    setQsLoadedFor(game.id);
    try {
      const rec = readQuickSetupRecord(localStorage.getItem(quickSetupStorageKey(user?.uid, game.id)));
      // AUTO-INVITE. A creator who just cloned a template does not know this flow
      // exists, and the fields it is about are exactly the ones a template cannot
      // fill for them — waiting to be discovered is waiting for a half-configured
      // launch. The invitation is an OVERLAY, never a jump: nothing on the canvas
      // moves until they say yes, and `shouldAutoOpenQuickSetup` offers it only
      // once (a stored record of any status is a decision we must not override).
      if (shouldAutoOpenQuickSetup({
        // Only a DECISION suppresses the invitation (change: quick-setup-reachable).
        // A stale untouched `idle` record — written by the old persist effect on
        // the landing from the wizard — reads as no record, which is what lets
        // creators already stuck behind one get the invitation back.
        hasRecord: isQuickSetupDecision(rec),
        outstanding: outstandingQuickSetupIds(game).length,
        total: quickSetupSteps(game).length,
        // Landing from the new-game wizard DEFERS the invitation to the next
        // visit rather than stacking a second guided flow onto the one the
        // creator just finished. Nothing is recorded, so the offer is intact.
        justCreated: justCreated.current,
      })) {
        setQsState((prev) => quickSetupReducer(prev, { type: 'invite' }, {
          steps: quickSetupSteps(game), outstanding: outstandingQuickSetupIds(game),
        }));
        return;
      }
      setQsState(rec
        // Never restore INTO the running flow: a bar that reappears on load would
        // interrupt a creator who came back to do something else entirely.
        ? { status: rec.status === 'running' || rec.status === 'welcome' ? 'closed' : rec.status, index: rec.index, deferred: rec.deferred }
        : INITIAL_QUICK_SETUP_STATE);
    } catch { setQsState(INITIAL_QUICK_SETUP_STATE); }
  }, [game?.id, qsLoadedFor, user?.uid]);

  // Persist. Best-effort: a blocked storage just means postponements are forgotten
  // between sessions, which is a smaller failure than a Builder that throws.
  useEffect(() => {
    if (!game || qsLoadedFor !== game.id) return;
    try {
      const key = quickSetupStorageKey(user?.uid, game.id);
      // An untouched state is not a decision and is never stored (change:
      // quick-setup-reachable). Writing it on the landing from the wizard is what
      // used to suppress the invitation forever; a stale one is removed so the
      // next visit reads "never decided".
      if (!isQuickSetupDecision(qsState)) {
        localStorage.removeItem(key);
        return;
      }
      localStorage.setItem(key, writeQuickSetupRecord(qsState));
    } catch { /* storage unavailable */ }
  }, [qsState, game?.id, qsLoadedFor, user?.uid]);

  // The scroll + focus + ring, against the `data-qs-field` anchors. It retries for a
  // few frames, which is what lets it wait for the drawer's slide-in and the editor's
  // tab switch without either of those having to call back.
  useQuickSetupFocus(qsFocusAnchor.anchor, qsFocusAnchor.nonce);

  /**
   * Take the creator to a step's field.
   *
   * Every hop is decided by data (lib/quickSetup's table), never by a branch per
   * field: which tab of the console, which stage, which mission, which editor tab,
   * which collapsed group, which control. A step whose field the Builder has no
   * anchor for still lands them on the right mission with the instruction on screen
   * — it degrades, it does not fail.
   */
  const goToQuickSetupStep = useCallback((step: TemplateWizardStep) => {
    if (!game) return;
    const target = resolveWizardTarget(game, step);
    if (!target) return;
    const plan = quickSetupFocusPlan(target);
    const nonce = Date.now();
    if (target.scope === 'game') {
      // The game primer lives on the Settings tab; the title is in the shell header,
      // which is on screen whatever tab is open.
      setTab(plan.anchor === 'game.instructions' ? 'settings' : 'build');
      setQuickSetupFocus(null);
    } else {
      setTab('build');
      setActiveStageId(target.stageId);
      setQuickSetupFocus({
        stageId: target.stageId, taskId: target.taskId,
        tab: plan.wizardStep, group: plan.optInGroup, nonce,
      });
    }
    setQsFocusAnchor({ anchor: plan.anchor, nonce });
  }, [game]);

  // Navigate whenever the ACTIVE step changes — including when the flow re-enters a
  // postponed step, so "come back to this later" really does come back to it.
  //
  // Gated on `running` alone, which is what makes the flow context-first: while the
  // welcome or a chapter's intro card is up, NOTHING on the canvas moves. The
  // creator reads where they are about to be taken, and the drawer, the tab switch
  // and the scroll all happen after they say go.
  useEffect(() => {
    if (!qsStep) return;
    goToQuickSetupStep(qsStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qsStep?.id, qsState.status]);

  // The finish line. Fires only when the creator FINISHES (`running → done`). The
  // stored record loads after the first render, so "any transition into done" also
  // matched every page load and reopened the dialog on each visit.
  const qsPrevStatus = useRef(qsState.status);
  useEffect(() => {
    if (reachedFinishLine(qsPrevStatus.current, qsState.status)) setQsCelebrating(true);
    qsPrevStatus.current = qsState.status;
  }, [qsState.status]);

  const dispatchQs = useCallback((action: QuickSetupAction) => {
    setQsState((prev) => quickSetupReducer(prev, action, qsCtx));
  }, [qsCtx]);
  // Leaving the walk is leaving Quick Setup: recorded as `closed` like the card's ✕ always was, so the
  // invitation is not offered again on this game and the menu still resumes it.
  const closeSetupFlow = useCallback(() => {
    setSetupFlow(null);
    setQsState((prev) => (prev.status === 'running' || prev.status === 'welcome' ? quickSetupReducer(prev, { type: 'close' }, qsCtx) : prev));
  }, [qsCtx]);

  /**
   * What the flow needs to SAY about a step: which copy slot to speak from, and —
   * for the context card — which mission it is, in the creator's own words.
   *
   * Derived rather than stored, exactly like everything else here, so renaming a
   * mission changes what the card says on the very next render.
   */
  const quickSetupPresentation = useCallback((step: TemplateWizardStep | null): {
    copyKey: QuickSetupCopyKey;
    taskTitle: string | null;
    summary: string;
    scope: 'game' | 'stage' | 'task';
  } => {
    if (!game || !step) return { copyKey: 'fallback', taskTitle: null, summary: '', scope: 'game' };
    const target = resolveWizardTarget(game, step);
    if (!target) return { copyKey: 'fallback', taskTitle: null, summary: '', scope: 'game' };
    const { copy } = quickSetupFocusPlan(target);
    if (target.scope !== 'task') return { copyKey: copy, taskTitle: null, summary: '', scope: target.scope };
    const task = game.stages.find((s) => s.id === target.stageId)?.tasks.find((x) => x.id === target.taskId);
    return {
      copyKey: copy,
      taskTitle: task?.title?.trim() || b.untitledTask,
      summary: missionSummaryLine(task?.description),
      scope: 'task',
    };
  }, [game, b]);

  /** Where a step lives, for the launch modal's rows. Never a raw id. */
  const quickSetupLabel = useCallback((step: TemplateWizardStep): string => {
    if (!game) return '';
    const target = resolveWizardTarget(game, step);
    if (!target || target.scope === 'game') return t.quickSetup.inGame;
    const stage = game.stages.find((s) => s.id === target.stageId);
    const task = stage?.tasks.find((x) => x.id === target.taskId);
    const parts = [stage ? t.quickSetup.inStage(stage.title || b.untitledStage) : '',
      task ? t.quickSetup.inTask(task.title || b.untitledTask) : ''];
    return parts.filter(Boolean).join(' · ');
  }, [game, t, b]);

  if (error && !game && gameMissing) return (
    <Card className="p-8 text-center space-y-4">
      <div className="text-ink-amber flex justify-center"><Icon name="alert" className="w-8 h-8" /></div>
      <p className="font-semibold text-[--ink-1]">{b.gameMissingTitle}</p>
      <p className="text-sm text-[--ink-3]">{b.gameMissingSub}</p>
      <Button onClick={() => nav('/')}>{b.gameMissingCta}</Button>
    </Card>
  );
  if (error && !game) return (
    <Card className="p-8 text-center space-y-4">
      <div className="text-ink-amber flex justify-center"><Icon name="alert" className="w-8 h-8" /></div>
      <p className="font-semibold text-[--ink-1]">{b.cannotLoad}</p>
      <p className="text-sm text-[--ink-3]">{error}</p>
      <Button onClick={() => { setError(null); setLoadKey((k) => k + 1); }}>{b.tryAgain}</Button>
    </Card>
  );
  if (!game) return <LoadingState messages={b.loadingGame} />;
  // A launch copy from a share link that did not allow copying: it can be RUN, not edited
  // (change: shared-launch-opens-console). Say so, instead of an editor whose every save fails.
  if (game.sharedLaunch?.locked === true) {
    return (
      <Card className="max-w-lg mx-auto mt-10 p-6 text-center space-y-3">
        <div className="text-[--ink-3] flex justify-center" aria-hidden="true" data-testid="builder-share-locked"><Icon name="lock" className="w-8 h-8" /></div>
        <p className="font-semibold text-[--ink-1]" dir="auto">{game.title}</p>
        <p className="text-sm text-[--ink-2]">{t.sharedGame.launchLockedCopy}</p>
        <Button onClick={() => nav('/live')}>{t.sharedGame.launchLockedToRuns}</Button>
      </Card>
    );
  }

  // Hide the Analytics tab until the game has actually been run: pre-launch it can
  // only render an empty "no analytics yet" message, which reads as broken to a
  // first-time creator. Once playCount > 0 the tab returns exactly as before.
  const hasBeenRun = (game.playCount ?? 0) > 0;
  const visibleTabIds = BUILDER_TAB_IDS.filter((id) => id !== 'analytics' || hasBeenRun);
  // Guard the active-tab-hidden edge: if the current tab is no longer in the
  // visible list (e.g. analytics was selected then hidden), fall back to 'build'.
  const activeTab: BuilderTab = visibleTabIds.includes(tab) ? tab : 'build';
  // The header diet (overnight UX 15.12): title, autosave status, test run, launch on
  // the bar; every other control is an item of ONE ⋯ menu at every width.
  const headerPlan = builderHeaderPlan({
    isMobile,
    hasBeenRun,
    saveNeedsAttention: saveHealthState.needsAttention,
    hasQuickSetup: qsSteps.length > 0,
  });
  const headerMenuItem = (action: BuilderHeaderAction) => {
    switch (action) {
      case 'saveNow':
        return <button key={action} role="menuitem" onClick={() => { void save(); }} title={b.saveNowHint} className={HEADER_MENU_ITEM_CLASS}>{b.saveNow}</button>;
      case 'undo':
        return <button key={action} role="menuitem" onClick={undo} disabled={!canUndo} title={`${b.undo} (Ctrl+Z)`} /* i18n-ignore keyboard shortcut */ className={`${HEADER_MENU_ITEM_CLASS} disabled:opacity-30 disabled:pointer-events-none`}>↶ {b.undo}</button>;
      case 'redo':
        return <button key={action} role="menuitem" onClick={redo} disabled={!canRedo} title={`${b.redo} (Ctrl+Shift+Z)`} /* i18n-ignore keyboard shortcut */ className={`${HEADER_MENU_ITEM_CLASS} disabled:opacity-30 disabled:pointer-events-none`}>↷ {b.redo}</button>;
      case 'prints':
        return <button key={action} role="menuitem" data-testid="builder-prints" onClick={() => nav(printsUrl(game.id))} className={`${HEADER_MENU_ITEM_CLASS} flex items-center gap-2`}><Icon name="printer" className="w-4 h-4" aria-hidden /> {t.hostSheet.printsButton}</button>;
      case 'exportFile':
        return <button key={action} role="menuitem" onClick={() => { void exportToFile(); }} title={b.exportFileHint} className={HEADER_MENU_ITEM_CLASS}>{b.exportFile}</button>;
      case 'importFile':
        return <button key={action} role="menuitem" onClick={() => { if (!planGate.blocked('import')) importInput.current?.click(); }} title={b.importFileHint} className={HEADER_MENU_ITEM_CLASS}>{b.importFile}</button>;
      case 'share':
        return <button key={action} role="menuitem" onClick={() => setShareOpen(true)} className={HEADER_MENU_ITEM_CLASS}>{t.share.menuLabel}</button>;
      case 'pastRuns':
        return <button key={action} role="menuitem" onClick={() => nav(`/history?game=${encodeURIComponent(gameId ?? '')}`)} title={b.pastRunsHint} className={`${HEADER_MENU_ITEM_CLASS} flex items-center gap-2`}><Icon name="finish" className="w-4 h-4" aria-hidden /> {b.pastRuns}</button>;
      case 'testRun':
        return <button key={action} role="menuitem" onClick={() => { void saveAndLaunch(true); }} title={b.launchTestRunHint} className={HEADER_MENU_ITEM_CLASS}>{b.launchTestRun}</button>;
      case 'quickSetup':
        return <button key={action} role="menuitem" onClick={() => dispatchQs({ type: 'resume' })} className={HEADER_MENU_ITEM_CLASS}>{q.menuItem(qsOutstanding.length)}</button>;
    }
  };

  return (
    // Fills the fixed-height main (App sets it for /build/*): header is fixed, the
    // body flexes to the remaining height. The page itself never scrolls.
    <div className="h-full flex flex-col rounded-2xl border border-[--rp-border] bg-[--surface-1]/60 overflow-hidden shadow-soft">
      {planGate.sheet}
      <LaunchLiftoff
        open={launching}
        title={t.launch.title}
        messages={[t.launch.step1, t.launch.step2, t.launch.step3]}
      />
      {/* First-open explainer (change: guided-new-game-wizard). Mounted BEFORE the
          Quick Setup surfaces below and handed their live status, because it must
          yield to them: a templated game auto-invites Quick Setup on this same
          mount, and stacking two guided overlays is worse than showing neither. In
          practice that makes this the SCRATCH creator's explainer. */}
      {/* The spotlight no longer needs telling what else is on screen — it declares
          candidacy and GuidanceProvider answers (change: builder-guidance-arbiter). */}
      <BuilderSpotlight paused={missionOpen || saveAsking} />
      {/* הקמה מהירה: the floating step bar and the launch refusal
          (change: quick-setup-wizard). Both are fixed-position, so they stay legible
          over the mission drawer — which is exactly where the creator is while they
          follow a step. */}
      {/* The one-time invitation. Offered on a freshly cloned template rather than
          waiting to be discovered — and it moves nothing on the canvas until the
          creator accepts, so declining costs exactly one click. */}
      {feedOpen && !game && <BuildingMoment />}
      {feedOpen && game && (
        <MissionFeed
          game={game}
          buildStartedAt={buildStartedAt.current}
          onSwap={swapMission}
          onTitle={(title) => setGame({ ...game, title })}
          onFlush={save}
          onDone={() => { setFeedOpen(false); setSetupFlow({ resume: false }); }}
        />
      )}
      {setupOpen && game && (
        <SetupFlow
          game={game}
          steps={setupSteps}
          resume={setupFlow?.resume !== false}
          startReady={setupFlow?.ready === true}
          onRegenerate={swapMission}
          onTaskChange={(stageId, task) => setGame({
            ...game,
            stages: game.stages.map((st) => st.id !== stageId ? st : { ...st, tasks: st.tasks.map((x) => x.id === task.id ? task : x) }),
          })}
          onGameChange={setGame}
          gameAnchors={(game.stages ?? []).flatMap((st) => st.tasks ?? []).map((x) => x.coordinates).filter(isPlacedCoord)}
          onDone={closeSetupFlow}
          onFlush={save}
          onHome={() => { closeSetupFlow(); void Promise.resolve(save()).finally(() => nav('/')); }}
          onSaveAccount={isGuest(user) ? () => { void askToSaveAccount('bar'); } : undefined}
          onLaunch={() => { track('launch_pressed'); closeSetupFlow(); void saveAndLaunch(false); }}
          onTestDrive={() => { track('test_drive_pressed'); void saveAndLaunch(true, { fromWalk: true }); }}
          onEditMyself={(stageId, taskId) => {
            track('walk_left');
            closeSetupFlow();
            if (stageId && taskId) goToQuickSetupStep({ id: 'edit-myself', stageId, taskId, targetFieldPath: 'title', instructionPrompt: '', isRequired: false });
          }}
        />
      )}
      {qsVisible && qsState.status === 'welcome' && (
        <QuickSetupWelcome
          remaining={qsOutstanding.length}
          onBegin={() => dispatchQs({ type: 'begin' })}
          onSkip={() => dispatchQs({ type: 'close' })}
        />
      )}
      {/* The step card floats unless it is rendering INSIDE the editor sheet (see
          `qsCardInline`), so exactly ONE instruction is ever on screen — which is
          what let `reserveTop` and the 62dvh/88dvh height branch be deleted rather
          than re-tuned (change: builder-mission-editor-route, design D5). */}
      {qsVisible && qsStep && !qsCardInline && !setupOpen && (
        <QuickSetupBar
          step={qsStep}
          index={quickSetupProgress(qsState, qsSteps).step - 1}
          total={qsSteps.length}
          copyKey={quickSetupPresentation(qsStep).copyKey}
          taskTitle={quickSetupPresentation(qsStep).taskTitle}
          summary={quickSetupPresentation(qsStep).summary}
          scope={quickSetupPresentation(qsStep).scope}
          onNext={() => dispatchQs({ type: 'next' })}
          onBack={qsState.index > 0 ? () => dispatchQs({ type: 'back' }) : undefined}
          onDefer={() => dispatchQs({ type: 'defer' })}
          onClose={() => dispatchQs({ type: 'close' })}
        />
      )}
      {qsVisible && qsCelebrating && <QuickSetupCelebration onClose={() => setQsCelebrating(false)} remaining={qsOutstanding.length} />}
      {/* Deliberately NOT arbitrated: this is the refusal that answers a launch
          press, not a guidance overlay. Suppressing it would make the launch button
          look dead. */}
      <QuickSetupBlocked
        blockers={qsBlockers}
        labelFor={quickSetupLabel}
        onClose={() => setQsBlockers([])}
        onGo={(step) => {
          setQsBlockers([]);
          const idx = qsSteps.findIndex((x) => x.id === step.id);
          // Enter the FLOW at that step rather than merely scrolling to it, so the
          // instruction travels with the creator and "next" keeps working from there.
          if (idx >= 0) dispatchQs({ type: 'jump', index: idx });
          else goToQuickSetupStep(step);
        }}
      />
      {/* ── Persistent shell header bar: logo · back · title · save · tabs · launch.
          This is the only header in the Builder (the global app nav is hidden),
          so the workspace gets the full viewport height. ── */}
      {/* ONE line at every width (change: builder-mobile-simplification).
          It used to `flex-wrap` with the tab strip forced onto its own full-width
          line, which on a 390px phone produced THREE rows — controls, the overflow
          trigger that no longer fit beside them, then the tabs — roughly 120px of
          chrome above a canvas that had ~240px left for missions. Wrapping is now
          impossible by construction (`flex-nowrap` everywhere) and the row is made
          to fit instead, by moving things out rather than by squeezing them:
          the tab strip becomes a bottom bar on a phone (BuilderTabBar, below), the
          duplicate save button is dropped (it is already in the overflow menu), and
          readiness folds into the launch button. What is left is five controls:
          back · title · save dot · more · launch. */}
      <header className="shrink-0 flex flex-nowrap items-center gap-x-1.5 px-2 py-1.5 sm:gap-x-3 sm:px-4 sm:py-0 h-14 border-b border-[--rp-border] bg-[--surface-1]">
        <button onClick={() => { void leaveToGames(); }} aria-label={b.backToGames} className="flex items-center justify-center gap-1 min-h-11 min-w-11 text-xs text-[--ink-3] hover:text-[--ink-1] shrink-0 rounded-lg border border-[--rp-border] px-2 py-1 hover:bg-[--surface-2] transition-colors">
          <span className="text-sm leading-none">←</span> <span className="hidden sm:inline">{b.backToGames}</span>
        </button>
        <EditableTitle title={game.title} onCommit={(t) => patch({ title: t })} />
        {/* A FAILED save gets its own colour and its own word — it can never be
            read as an ordinary pending save (change: creator-no-silent-failures). */}
        <span className={`text-xs flex items-center gap-1.5 shrink-0 ${saveLevel === 'failed' || saveLevel === 'offline' || saveLevel === 'stalled' ? 'text-ink-alert font-semibold' : 'text-[--ink-3]'}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${
            saveLevel === 'failed' || saveLevel === 'offline' || saveLevel === 'stalled' ? 'bg-rp-alert'
              : saveLevel === 'saving' || saveLevel === 'slow' ? 'bg-rp-amber animate-pulse'
              : status === 'unsaved' ? 'bg-rp-amber'
              : 'bg-rp-go'}`} />
          {/* Below `xl` the WORD is dropped and the coloured dot carries the state —
              it frees the pixels the tab strip needs on a small laptop, and the
              explicit save button sits right beside it. A FAILED save is the one
              state that must never be reduced to a dot, so it keeps its word at
              every width. The accessible name is unaffected either way. */}
          {/* A save that has not landed must never keep saying the word for a save
              that is landing (change: save-tells-the-truth). The SDK waits 70s before
              rejecting, so "saving" used to mean both "in progress" and "stuck for a
              minute". These states keep their word at EVERY width for the same reason
              a failure does: a coloured dot cannot say "check your connection". */}
          <span className={saveHealthState.needsAttention ? undefined : 'hidden sm:inline'}>
            {saveLevel === 'failed' ? b.saveFailedShort
              : saveLevel === 'offline' ? b.saveOffline
              : saveLevel === 'stalled' ? b.saveStalled
              : saveLevel === 'slow' ? b.saveSlow
              : saveLevel === 'saving' ? b.saving
              : status === 'unsaved' ? b.unsaved
              : b.saved}
          </span>
        </span>

        {/* The manual save returns only when autosave needs attention (overnight UX
            15.12): beside a status that already says "saved" it was noise, and it is
            still the one button that unconditionally retries when a save is stuck.
            Never disabled while a save is in flight (change: save-tells-the-truth). */}
        {headerPlan.bar.includes('saveNow') && (
          <button
            onClick={() => { void save(); }}
            title={b.saveNowHint}
            className="shrink-0 min-h-[44px] px-3 rounded-lg text-xs font-semibold border border-rp-alert/50 text-ink-alert hover:bg-rp-alert/10 transition-colors"
          >
            {b.saveNow}
          </button>
        )}

        {/* The hidden picker backing "load a copy" stays mounted at EVERY width —
            only its trigger moves into the overflow menu on a phone. */}
        <input
          ref={importInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importFromFile(f);
          }}
        />

        {/* Centered tab strip. Desktop only — on a phone the same tablist renders
            as <BuilderTabBar> at the BOTTOM of the shell (change:
            builder-mobile-simplification). Moving between Build, Preview and
            Settings is the most frequent action in this screen and it was living
            in the least reachable pixels on a 6.7" phone; at the bottom it is in
            the thumb zone and it stops competing with the launch button for the
            one header row. `data-tour="builder-tabs"` travels with whichever one
            is mounted, so the guided tour still finds exactly one anchor. */}
        {!isMobile && (
        <nav role="tablist" data-tour="builder-tabs" className="flex-1 min-w-0 flex items-center justify-center gap-1 overflow-x-auto">
          {visibleTabIds.map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => { void save(); setTab(id); if (id === 'preview' && gameId) markGamePreviewed(gameId); }}
              className={`shrink-0 whitespace-nowrap min-h-[44px] px-2.5 xl:px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                activeTab === id
                  ? 'bg-rp-fire/10 text-ink-fire'
                  : 'text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2]'}`}
            >
              {TAB_LABEL[id]}
            </button>
          ))}
        </nav>
        )}

        {/* Readiness, beside the launch controls: everything that would refuse a
            launch, listed at once, before a launch is attempted. */}
        <ReadinessPanel
          issues={readiness}
          warnings={launchWarningList}
          open={readinessOpen}
          // On a phone the trigger is gone and the LAUNCH button carries the
          // state instead (change: builder-mobile-simplification) — the popover
          // still mounts here, anchored to this zero-width slot, so the list and
          // its navigate-to-the-offender behaviour are unchanged.
          showTrigger={!isMobile}
          onToggle={() => setReadinessOpen((o) => !o)}
          onActivate={(issue) => {
            setReadinessOpen(false);
            if (!issue.stageId) return; // an empty game has nothing to navigate to
            setTab('build');
            setActiveStageId(issue.stageId);
            // A STAGE-level blocker (stageUnwinnable / stageHasNoTask) names no
            // mission, and this used to simply return — so the row that says
            // "clicking opens what needs fixing" opened nothing at all, on the one
            // blocker whose fix is not in a mission editor. It is forwarded with an
            // empty taskId, which StepStages reads as "open the STAGE".
            setFocusIssue({ stageId: issue.stageId, taskId: issue.taskId ?? '', nonce: Date.now() });
          }}
        />

        {/* הקמה מהירה (change: quick-setup-wizard). Sits beside readiness on
            purpose: the two answer different questions — "is this game structurally
            launchable?" and "have I filled in what this template asked for?" — and a
            creator working through a template needs both in one place. Renders
            nothing at all for a game with no setup steps. */}
        {/* Desktop header only (change: builder-mobile-simplification). Measured
            on a 375px phone the bar had ~56px of free width and the game's own
            NAME was the thing being squeezed into it — "משחק ללא שם" rendered as
            "מש…", which identifies nothing. This pill is a resume door, and on a
            phone the flow already announces itself far more loudly than a 48px
            chip: the welcome card, the floating step bar and the launch-refusal
            dialog are all full-width surfaces. Giving its width to the title is
            the better trade at that size. */}
        {!isMobile && (
          <QuickSetupChip
            remaining={qsOutstanding.length}
            total={qsSteps.length}
            onResume={() => dispatchQs({ type: 'resume' })}
          />
        )}

        {/* The SECONDARY launch (a rehearsal run) collapses into the menu on a
            phone; the PRIMARY launch always stays on the bar. */}
        {headerPlan.bar.includes('testRun') && (
          <Button variant="ghost" loading={launching} onClick={() => saveAndLaunch(true)} className="shrink-0" title={b.launchTestRunHint}>{b.launchTestRun}</Button>
        )}
        {/* The primary launch. On a phone it ALSO carries readiness (change:
            builder-mobile-simplification): with blockers outstanding it turns amber,
            shows their count and opens the readiness list instead of attempting a
            launch that `saveAndLaunch` would refuse anyway. One control, the same
            guarantee — a creator still cannot launch past an unmet requirement, and
            the refusal now arrives as the list of what to fix rather than as an
            error after the fact. At desktop widths the separate readiness pill is
            still there, so nothing changes. */}
        {isMobile && readiness.length > 0 ? (
          <button
            type="button"
            data-tour="builder-launch"
            onClick={() => setReadinessOpen((o) => !o)}
            aria-expanded={readinessOpen}
            aria-label={b.readinessAria(readiness.length)}
            className="shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-rp-amber/60 bg-rp-amber/10 text-ink-amber text-sm font-semibold transition-colors hover:bg-rp-amber/20"
          >
            <Icon name="alert" className="w-4 h-4 shrink-0" />
            <span>{b.launchRun}</span>
            <span aria-hidden className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rp-amber text-white text-[12px] font-bold leading-none tabular-nums">{readiness.length}</span>
          </button>
        ) : (
          <Button onClick={() => saveAndLaunch(false)} loading={launching} data-tour="builder-launch" className="shrink-0">{b.launchRun}</Button>
        )}

        {/* ONE menu holding every secondary header control, at every width
            (overnight UX 15.12; on a phone since builder-simplification-round-3).
            Back, title, save status, tabs, readiness and the primary launch stay on
            the bar: save status is a safety signal and readiness gates launching.
            Undo and redo keep their keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z). */}
        <div className="shrink-0">
          <OverflowMenu
            label="⋯" // i18n-ignore universal overflow glyph, named by ariaLabel
            ariaLabel={b.headerMoreMenuAria}
            triggerClassName="min-h-[44px] w-11 justify-center rounded-lg text-lg leading-none"
          >
            {headerPlan.menu.map(headerMenuItem)}
          </OverflowMenu>
        </div>
      </header>

      {shareOpen && game && (
        <ShareLinkDialog gameId={game.id} gameTitle={game.title} onClose={() => setShareOpen(false)}
          onPlayNow={() => void saveAndLaunch(true)} onLaunchRun={() => void saveAndLaunch()} />
      )}

      {/* ── Persistent failed-save banner ──────────────────────────────────
          Deliberately NOT a toast: a toast auto-dismisses in ~3 seconds, and
          the entire failure mode here is a creator who notices ten minutes
          later. It stays until a save succeeds. Retry is offered only when
          retrying could plausibly work — on a lost session it would just fail
          again and hide the real fix. */}
      {saveError && (
        <div
          role="status"
          className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rp-alert/40 bg-rp-alert/10 px-4 py-2 text-xs text-[--ink-1]"
        >
          <span className="font-semibold text-ink-alert">{b.saveFailedBanner}</span>
          <span className="text-[--ink-2] text-start">{t.callFailure[saveError.key]}</span>
          {saveError.retryable && (
            <Button
              variant="ghost"
              className="min-h-0 px-2.5 py-1 text-[13px] rounded-lg ms-auto"
              onClick={() => { void save(); }}
            >
              {b.saveFailedRetry}
            </Button>
          )}
        </div>
      )}

      {/* ── "Your game is ready" nudge (change: creator-ready-nudge) ──────────
          Nothing blocks the launch AND the game has never been run, so the
          creator can go live but has no obvious signal they are done. One line,
          dismissible, right under the launch controls. It reuses the readiness
          ready title and never shows once the game has a run or the creator
          dismisses it.
          NOT SHOWN AT ALL on a phone (change: builder-mobile-simplification). On
          844px of screen it wrapped to three lines and spent ~145px saying that
          nothing is wrong — the single largest thing on a canvas that had ~240px
          left for actual missions, and the creator had to dismiss it every session
          to get that space back. Nothing is lost: readiness is folded into the
          launch button at that width, so a ready game is exactly the game whose
          launch button is the ordinary orange one, and an unready game's button is
          amber with the count. The banner survives on desktop, where the row it
          occupies is not competing with anything. */}
      {nudgeVisible && !readyNudgeDismissed && readiness.length === 0 && (game.playCount ?? 0) === 0 && (
        <div
          role="status"
          className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rp-go/40 bg-rp-go/10 px-4 py-2 text-xs text-[--ink-1]"
        >
          <span aria-hidden>✓</span>
          <span className="font-semibold text-ink-go">{b.readinessReadyTitle}</span>
          <span className="text-[--ink-2] text-start">{b.readyNudge}</span>
          <button
            type="button"
            onClick={() => setReadyNudgeDismissed(true)}
            aria-label={t.common.dismiss}
            className="ms-auto shrink-0 min-h-[44px] -my-2 rounded-lg border border-[--rp-border] px-3 py-1 text-[13px] text-[--ink-3] hover:bg-[--surface-2] hover:text-[--ink-1] transition-colors"
          >
            {t.common.dismiss}
          </button>
        </div>
      )}

      {/* Leftover creator notes in player-facing text. Shown only on the build
          tab, only while there is something to clean, and dismissible — it is an
          offer, not a blocker, and a creator who likes their text as it is must
          be able to say so and never see it again this session. */}
      {needsNoteCleanup && !cleanupDismissed && activeTab === 'build' && !qsFocusMode && (
        <div className="shrink-0 mx-2 mt-2 rounded-xl border border-rp-amber/50 bg-rp-amber/5 px-3 py-2 flex items-start gap-3">
          <Icon name="broom" className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[--ink-1]">{q.cleanupTitle}</p>
            <p className="text-xs text-[--ink-3] leading-snug mt-0.5">{q.cleanupBody}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button onClick={() => { void cleanUpOperatorNotes(); }}>{q.cleanupCta}</Button>
            <button
              type="button"
              onClick={() => setCleanupDismissed(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] transition-colors"
            >
              {q.cleanupDismiss}
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 p-2 overflow-hidden">
        {/* Build tab manages its own 3-pane overflow; the other tabs scroll
            inside their own pane so the page never gains a scrollbar. */}
        {activeTab === 'build' && <StepStages game={game} setGame={setGame} onSwapSteps={(taskId, steps) => history.set((g) => (g ? withSwappedSteps(g, taskId, steps) : g))} onUndo={undo} activeStageId={activeStageId} setActiveStageId={setActiveStageId} focusIssue={focusIssue} quickSetupFocus={quickSetupFocus} quickSetupFocusMode={qsFocusMode} autoOpenedGameRef={autoOpenedGameRef}
          quickSetupInlineBar={qsVisible && qsStep && qsCardInline && !setupOpen ? (
            <QuickSetupBar
              inline
              /* Guided is the layout that puts this card in its own column from
                 `lg` up (see ContextPanel), which is where its height cap must
                 lift (change: guided-card-should-not-scroll). */
              beside={qsFocusMode}
              step={qsStep}
              index={quickSetupProgress(qsState, qsSteps).step - 1}
              total={qsSteps.length}
              copyKey={quickSetupPresentation(qsStep).copyKey}
              taskTitle={quickSetupPresentation(qsStep).taskTitle}
              summary={quickSetupPresentation(qsStep).summary}
              scope={quickSetupPresentation(qsStep).scope}
              onNext={() => dispatchQs({ type: 'next' })}
              onBack={qsState.index > 0 ? () => dispatchQs({ type: 'back' }) : undefined}
              onDefer={() => dispatchQs({ type: 'defer' })}
              onClose={() => dispatchQs({ type: 'close' })}
            />
          ) : null}
          /* Guided editing (change: quick-setup-guided-editor). While the flow is
             RUNNING, the mission editor it just opened answers one question at a
             time; `anchor` is the control the current step points at. Gated on
             `qsFocusMode` — the SAME gate the canvas scrim reads — rather than on
             `running` alone. Gating on `running` was tried and is wrong: a chapter
             intro card leaves the status at `intro` with the editor still open, so
             the full editor flashed back — three tabs, the type grid, a second
             next button — underneath the card the creator was mid-sentence in.
             `qsStep` is not part of the test either, for the same reason: it is
             null while an intro card is up (that card reads `qsIntro`), which is
             exactly the window the flash appeared in.
             `close` (not `reset`) is the exit: the flow is postponed with its
             progress intact, which is what "edit everything" means and not "throw
             the setup away". */
          quickSetupGuided={qsFocusMode
            ? {
                taskId: qsGuidedTaskId,
                anchor: qsFocusAnchor.anchor,
                onExit: () => dispatchQs({ type: 'close' }),
              }
            : null} />}
        {activeTab === 'preview' && <div className="h-full overflow-y-auto"><StepPreview game={game} /></div>}
        {activeTab === 'settings' && <div className="h-full overflow-y-auto"><div className="max-w-6xl"><StepDetails game={game} patch={patch} qsAnchor={qsFocusAnchor} /></div></div>}
        {activeTab === 'analytics' && (
          <Card className="p-10 text-center space-y-3">
            <div className="text-[--ink-3] flex justify-center"><Icon name="chart" className="w-8 h-8" /></div>
            <p className="font-semibold text-[--ink-1]">{b.analyticsTitle}</p>
            <p className="text-sm text-[--ink-3]">{b.analyticsBody}</p>
            <Button onClick={() => nav('/live')}>{b.analyticsOpenRuns}</Button>
          </Card>
        )}
      </div>

      {/* Phone-width tab bar. A flex CHILD of the shell, not a fixed overlay: the
          shell is already a full-height flex column, so a sibling row is laid out
          around rather than painted over — no z-index to lose against the mission
          sheet, and no phantom padding to keep in sync with its height. */}
      {isMobile && (
        <BuilderTabBar
          tabs={visibleTabIds}
          active={activeTab}
          label={TAB_LABEL}
          onSelect={(id) => { void save(); setTab(id); if (id === 'preview' && gameId) markGamePreviewed(gameId); }}
        />
      )}
    </div>
  );
}

// ── Phone tab bar (change: builder-mobile-simplification) ────────────────────
// The header's tab strip, moved to the thumb zone. Same roles, same labels, same
// handler — only the position and the touch target change. Icons are decorative
// and paired with their word, never on their own: a builder's three surfaces are
// not conventional enough for a glyph alone to name them.
const BUILDER_TAB_ICON: Record<BuilderTab, IconName> = {
  build: 'puzzle', preview: 'eye', settings: 'gear', analytics: 'chart',
};

function BuilderTabBar({ tabs, active, label, onSelect }: {
  tabs: readonly BuilderTab[];
  active: BuilderTab;
  label: Record<BuilderTab, string>;
  onSelect: (id: BuilderTab) => void;
}) {
  return (
    <nav
      role="tablist"
      data-tour="builder-tabs"
      // pb-[env(safe-area-inset-bottom)] so the row clears a gesture bar rather
      // than sitting under it on a device that has one.
      className="shrink-0 flex items-stretch gap-1 border-t border-[--rp-border] bg-[--surface-1] px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      {tabs.map((id) => {
        const on = active === id;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(id)}
            className={`flex-1 min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 transition-colors ${
              on ? 'bg-rp-fire/10 text-ink-fire' : 'text-[--ink-3] hover:bg-[--surface-2] hover:text-[--ink-1]'}`}
          >
            <Icon name={BUILDER_TAB_ICON[id]} className="w-5 h-5" />
            <span className="text-[12px] font-medium truncate max-w-full px-1">{label[id]}</span>
          </button>
        );
      })}
    </nav>
  );
}

// ── Readiness surface (change: builder-first-task-flow) ──────────────────────
// The header's Quick Setup door, in words (overnight UX 15.12). The shared
// QuickSetupPill showed a bolt and a bare number below 2xl, so a creator saw "10"
// with no idea of what. Same anchor (`data-tour="quick-setup-pill"`) and the same
// resume action; renders nothing for a game with no Quick Setup.
function QuickSetupChip({ remaining, total, onResume }: { remaining: number; total: number; onResume: () => void }) {
  const t = useT();
  const b = t.builder;
  const q = t.quickSetup;
  if (total === 0) return null;
  const done = remaining === 0;
  return (
    <button
      type="button"
      onClick={onResume}
      data-tour="quick-setup-pill"
      title={done ? q.allDoneBody : q.remaining(remaining)}
      aria-label={done ? q.allDoneTitle : q.remaining(remaining)}
      className={`shrink-0 flex items-center gap-1.5 whitespace-nowrap min-h-[44px] rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors ${
        done ? 'border-rp-go/40 text-ink-go hover:bg-rp-go/10' : 'border-rp-fire/40 text-ink-fire hover:bg-rp-fire/10'}`}
    >
      {done ? <span aria-hidden>✓</span> : <Icon name="bolt" className="w-4 h-4 shrink-0" />}
      <span className="hidden lg:inline">{done ? b.quickSetupChipDone : b.quickSetupChip(remaining)}</span>
      {!done && <span aria-hidden className="lg:hidden tabular-nums">{remaining}</span>}
    </button>
  );
}

// The one place a creator learns why a launch would be refused. It lists EVERY
// blocking issue at once (`computeGameReadiness` is also the launch guard), it
// is reachable without attempting a launch, and each entry navigates to the
// thing to fix. An empty result is the ready-to-launch state.
// `issues` is a PROP, not re-derived here (change: builder-readiness-autoopen):
// the parent already computed it under a useMemo, and computing it again made the
// same walk run twice per render for no gain.
// `showTrigger` false (phone width, change: builder-mobile-simplification) renders
// the popover WITHOUT its own pill: the launch button in the header opens it, so a
// second control saying the same thing would be one more thing to read on the row
// this change exists to shorten. The wrapper still renders, zero-width, because the
// popover positions against it — hiding the whole component would take the list
// with it, and the list is the part that matters.
/** What the readiness popover asks for. 22rem, the width it has always rendered at
 *  on a roomy screen — `popoverPlacement` narrows it only when a viewport cannot
 *  hold it (change: popover-stays-on-screen). */
const READINESS_PANEL_WIDTH_PX = 352;

function ReadinessPanel({ issues, warnings = [], open, onToggle, onActivate, showTrigger = true }: {
  issues: ReadinessIssue[]; warnings?: ReadinessIssue[]; open: boolean; onToggle: () => void; onActivate: (issue: ReadinessIssue) => void;
  showTrigger?: boolean;
}) {
  const b = useT().builder;
  const ISSUE_LABEL: Record<ReadinessCode, string> = {
    stageHasNoTask: b.issueStageHasNoTask,
    taskNotCompletable: b.issueTaskNotCompletable,
    taskNotPlaced: b.issueTaskNotPlaced,
    taskNotNamed: b.issueTaskNotNamed,
    taskHasPlaceholder: b.issueTaskHasPlaceholder,
    shortLocatedLimit: b.issueShortLocatedLimit,
    stageUnwinnable: b.issueStageUnwinnable,
  };
  const where = (issue: ReadinessIssue): string => {
    const stage = issue.stageTitle || b.untitledStage;
    return issue.taskId ? `${stage} · ${issue.taskTitle || b.untitledTask}` : stage;
  };

  // Keep the popover on screen (change: popover-stays-on-screen).
  //
  // MEASURED, not guessed: on a phone `showTrigger` is false, so the wrapper below is
  // a ZERO-WIDTH slot and the old `end-0 w-[22rem] max-w-[calc(100vw-1.5rem)]` put the
  // box at left 204 -> right 555 on a 375px viewport. 180px off screen, 49% visible,
  // and `scrollWidth` stayed 375 so the overflow was CLIPPED rather than scrollable.
  // The max-width cap computed to exactly 351px and changed nothing, because a maximum
  // width bounds how WIDE a box is and never WHERE it sits. In RTL the lost half is
  // the half every Hebrew line begins on, and on a phone this popover IS the launch
  // button's action — so the one control that starts a game opened an unreadable
  // explanation of why it would not.
  //
  // Tailwind cannot express a runtime pixel value (a computed class compiles to no
  // CSS at all), so the clamp is applied as an inline style and the defeated classes
  // are removed rather than left to look protective.
  const slotRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPlacement(null); return; }
    const measure = (): void => {
      const slot = slotRef.current;
      if (!slot) return;
      const rect = slot.getBoundingClientRect();
      const viewport = popoverPlacement({
        anchorLeft: rect.left,
        anchorWidth: rect.width,
        preferredWidth: READINESS_PANEL_WIDTH_PX,
        viewportWidth: document.documentElement.clientWidth,
        rtl: getComputedStyle(document.documentElement).direction !== 'ltr',
      });
      // `popoverPlacement` answers in VIEWPORT pixels, which is the only frame the
      // clamp can be expressed in. But the popover is absolutely positioned, so its
      // `left` is measured from its CONTAINING BLOCK — this zero-width slot — not
      // from the viewport. Setting the viewport number directly moved the box to
      // slot.left + left and it was still 192px off screen; the browser said so, the
      // types did not. Convert once, here, at the boundary between the two frames.
      setPlacement({ ...viewport, left: viewport.left - rect.left });
    };
    measure();
    // An orientation change while the popover is open would otherwise leave a stale
    // placement, which is the same defect in a different costume.
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  return (
    <div ref={slotRef} className="relative shrink-0">
      {showTrigger && (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={b.readinessAria(issues.length)}
        className={`flex items-center gap-1.5 whitespace-nowrap min-h-[44px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
          issues.length === 0
            ? 'border-rp-go/40 text-ink-go hover:bg-[--surface-2]'
            : 'border-rp-amber/50 text-ink-amber hover:bg-[--surface-2]'}`}
      >
        {issues.length === 0 ? <span aria-hidden>✓</span> : <Icon name="alert" className="w-4 h-4 shrink-0" />}
        {/* Words, not a bare count (overnight UX 15.12): "10" beside a warning icon
            said nothing about what the 10 were. Below lg the count stays. */}
        <span className="hidden lg:inline">{issues.length === 0 ? b.readinessReadyPill : b.readinessPill(issues.length)}</span>
        {issues.length > 0 && <span className="lg:hidden"><Badge color="gold">{b.readinessCount(issues.length)}</Badge></span>}
      </button>
      )}

      {open && (
        <div
          ref={panelRef}
          // `end-0`, `w-[22rem]` and `max-w-[calc(100vw-1.5rem)]` are GONE on purpose:
          // all three were defeated by the zero-width anchor, and leaving them would
          // tell the next reader the cap is still protecting them. Geometry has one
          // owner now. `left: 0` until measured so the first paint cannot flash off
          // screen; `popoverPlacement` is total, so this is never NaN.
          style={{ left: placement?.left ?? 0, width: placement?.width ?? READINESS_PANEL_WIDTH_PX }}
          className="absolute z-50 top-full mt-1 rounded-xl border border-[--rp-border] bg-[--surface-1] shadow-soft">
          <Advanced dense title={b.readinessTitle} open onToggle={onToggle}>
            {issues.length === 0 ? (
              <EmptyState icon="rocket" title={b.readinessReadyTitle} body={b.readinessReadyBody} />
            ) : (
              <div className="space-y-1">
                <p className="text-[13px] text-[--ink-3] leading-snug">{b.readinessIntro}</p>
                <ul className="space-y-1 max-h-72 overflow-y-auto">
                  {/* One row per KIND of problem (change: quick-setup-reachable):
                      six missions without a pin are one job, not six identical
                      rows. A group of one keeps its exact location; a bigger
                      group opens its first offender, and fixing it shrinks the
                      count, so the list still walks the creator through all. */}
                  {groupReadinessIssues(issues).map((group) => {
                    const issue = group.first;
                    const many = group.count > 1;
                    return (
                      <li key={group.code}>
                        <button
                          type="button"
                          onClick={() => onActivate(issue)}
                          disabled={!issue.stageId}
                          className="w-full text-start rounded-lg border border-[--rp-border] px-2 py-1.5 hover:bg-[--surface-2] disabled:hover:bg-transparent disabled:opacity-70"
                        >
                          <span className="block text-[12px] text-[--ink-1]">
                            {many ? b.issueGroup[group.code](group.count) : ISSUE_LABEL[issue.code]}
                          </span>
                          {issue.stageId && (
                            <span dir="auto" className="block text-[13px] text-[--ink-3] truncate">
                              {many ? b.issueGroupHint : where(issue)}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {warnings.length > 0 && (
              <div className="mt-2 space-y-1" data-testid="readiness-warnings">
                <p className="text-[13px] font-semibold text-ink-amber">{b.readinessWarningsTitle}</p>
                <ul className="space-y-1">
                  {groupReadinessIssues(warnings).map((group) => (
                    <li key={group.code}>
                      <button
                        type="button"
                        onClick={() => onActivate(group.first)}
                        className="w-full text-start rounded-lg border border-rp-amber/50 px-2 py-1.5 hover:bg-[--surface-2]"
                      >
                        <span className="block text-[12px] text-[--ink-1]">
                          {group.count > 1 ? b.issueGroup[group.code](group.count) : ISSUE_LABEL[group.code]}
                        </span>
                        <span dir="auto" className="block text-[13px] text-[--ink-3] truncate">
                          {group.count > 1 ? b.issueGroupHint : where(group.first)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Advanced>
        </div>
      )}
    </div>
  );
}

// ── Step 1: Details ──
function StepDetails({ game, patch, qsAnchor }: {
  game: Game; patch: (p: Partial<Game>) => void;
  // Passed straight through to the primer editor, which is the one settings control
  // a הקמה מהירה step can point at (change: quick-setup-wizard).
  qsAnchor?: { anchor: string | null; nonce: number };
}) {
  const b = useT().builder;
  const [advReg, setAdvReg] = useState(false);
  const [advScore, setAdvScore] = useState(false);
  const [advFeatures, setAdvFeatures] = useState(false);
  const [advMore, setAdvMore] = useState(false);
  const modeLabel: Record<GameMode, string> = { individual: b.modeIndividual, team: b.modeTeam };
  return (
    // Two plain-language groups side by side on a wide screen (overnight UX 15.12):
    // one long column left half the screen empty. Advanced integrations (chat
    // webhooks) sit in their own collapsed "מתקדם" group at the bottom.
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
    <Card className="p-5 space-y-4">
      <h2 className="text-sm font-semibold text-[--ink-1]">{b.settingsGroupAbout}</h2>
      <EventDateRow game={game} onGameChange={(g) => patch({ eventAt: g.eventAt })} />
      <div>
        <Label>{b.mode}</Label>
        <div className="flex gap-2">
          {(['individual', 'team'] as GameMode[]).map((m) => (
            <button key={m} onClick={() => patch({ mode: m })}
              className={`flex-1 min-h-[44px] py-2 rounded-lg text-sm border ${
                game.mode === m ? 'border-rp-fire/50 bg-rp-fire/10 text-ink-fire' : 'border-[--rp-border] text-[--ink-3]'}`}>
              {modeLabel[m]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <Label>{b.shortDescription}</Label>
        <Input value={game.description ?? ''} onChange={(e) => patch({ description: e.target.value })} placeholder={b.shortDescriptionPlaceholder} dir="auto" />
      </div>
      <PresentationField game={game} patch={patch} />

      <InstructionsField game={game} patch={patch} qsAnchor={qsAnchor} />
      <TagsField game={game} patch={patch} />
    </Card>
    <Card className="p-5 space-y-4">
      <h2 className="text-sm font-semibold text-[--ink-1]">{b.settingsGroupRules}</h2>
      <Advanced title={b.advScoring} open={advScore} onToggle={() => setAdvScore(!advScore)}>
        <Label>{b.scoringPreset}</Label>
        <div className="space-y-2">
          {(Object.keys(PRESET_LABELS) as ScoringPreset[]).map((p) => (
            <button key={p} onClick={() => patch({ scoringPreset: p })}
              className={`w-full text-start p-3 rounded-lg border ${
                game.scoringPreset === p ? 'border-rp-fire/50 bg-rp-fire/10' : 'border-[--rp-border]'}`}>
              <div className="text-sm font-medium text-[--ink-2]">{b.presetLabels[p].name}</div>
              <div className="text-xs text-[--ink-3]">{b.presetLabels[p].desc}</div>
            </button>
          ))}
        </div>

        {/* Wrong-answer cost (change: wrong-answer-cost). Absent = 'off', which is
            exactly how every game authored before this change behaves, so nothing
            in flight changes. New games are seeded at DEFAULT_WRONG_ANSWER_LEVEL. */}
        <Label>{b.wrongAnswerCost}</Label>
        <p className="text-xs text-[--ink-3] -mt-2 mb-2">{b.wrongAnswerCostHint}</p>
        {(() => {
          const current = game.scoringOptions?.wrongAnswerPenalty ?? 'off';
          return (
            <>
              <Select aria-label={b.wrongAnswerCost} value={current}
                onChange={(e) => patch({ scoringOptions: { ...(game.scoringOptions ?? {}), wrongAnswerPenalty: e.target.value as typeof current } })}>
                {WRONG_ANSWER_LEVEL_ORDER.map((lv) => (
                  <option key={lv} value={lv}>{b.wrongAnswerLevels[lv].name}</option>
                ))}
              </Select>
              <p className="text-xs text-[--ink-3] mt-1">{b.wrongAnswerLevels[current].desc}</p>
            </>
          );
        })()}
      </Advanced>


      {/* Feature toggles grouped into one collapsed section (change: builder-settings-grouping).
          Presentation-only: each checkbox's checked/onChange is copied verbatim, so what
          saves and how it saves is byte-for-byte unchanged. The badge count honors the
          per-field defaults (photo feed defaults ON) via the pure enabledGameFeatureCount. */}
      <Advanced title={b.featuresSection} open={advFeatures} onToggle={() => setAdvFeatures(!advFeatures)}
        meta={<Badge>{b.featuresOnBadge(enabledGameFeatureCount(game))}</Badge>}>
        <label title={b.instantPlayHelp} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.allowInstantPlay}
            onChange={(e) => patch({ allowInstantPlay: e.target.checked })} />
          {b.instantPlayLabel}
        </label>

        {/* Live photo feed (change: live-photo-feed): default ON; absent = enabled. */}
        <label title={b.photoFeedHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={game.photoFeedEnabled !== false}
            onChange={(e) => patch({ photoFeedEnabled: e.target.checked })} />
          {b.photoFeedLabel}
        </label>
        {/* UGC disclosure (change: feed-ugc-safety, D7): run-wide visibility + organizer responsibility. */}
        <p className="text-xs text-[--ink-3] -mt-2">{b.photoFeedResponsibility}</p>

        {/* A team that joins after the start (change: late-joiner-autostart):
            default OFF. The console flags a stranded late joiner either way; this
            only decides whether the platform starts them without being asked. */}
        <label title={b.autoStartLateJoinersHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.autoStartLateJoiners}
            onChange={(e) => patch({ autoStartLateJoiners: e.target.checked })} />
          {b.autoStartLateJoinersLabel}
        </label>

        {/* Approve every media submission automatically (change: late-joiner-autostart):
            default OFF. Copied onto the run at launch, so changing it here affects the
            NEXT run, never one already in flight. */}
        <label title={b.autoApproveAllMediaHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.autoApproveAllMedia}
            onChange={(e) => patch({ autoApproveAllMedia: e.target.checked })} />
          {b.autoApproveAllMediaLabel}
        </label>

        {/* Staff permissions default (change: staff-capabilities). What a new staff code may do;
            each code can still be changed on the run screen during the game. Absent = everything,
            so an untouched game behaves exactly as before. */}
        <details className="rounded-lg border border-[--rp-border] px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-[--ink-1] min-h-[44px] flex items-center">{b.staffDefaultsTitle}</summary>
          <p className="text-xs text-[--ink-3] mt-1 mb-2">{b.staffDefaultsHint}</p>
          <CapabilityChecklist
            value={defaultCodeCapabilities(game.staffDefaults)}
            onChange={(next) => patch({ staffDefaults: { capabilities: next } })}
          />
        </details>

        {/* Everyone on their own phone (change: every-member-plays): default OFF.
            Fails open on an unknown headcount - a game that never collects member
            names cannot hold anyone, because it does not know how many people a team
            is. The hint says so rather than letting a creator switch it on and wonder
            why nothing happened. */}
        <label title={b.requireAllMembersOnlineHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.requireAllMembersOnline}
            onChange={(e) => patch({ requireAllMembersOnline: e.target.checked })} />
          {b.requireAllMembersOnlineLabel}
        </label>

        {/* Power-ups (change: power-ups): default OFF; absent = disabled. */}
        <label title={b.powerUpsHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.powerUpsEnabled}
            onChange={(e) => patch({ powerUpsEnabled: e.target.checked })} />
          {b.powerUpsLabel}
        </label>

        {/* Staged leaderboard reveal (change: manual-leaderboard-reveal): default OFF
            (absent = auto publish on finalize, the pre-existing behaviour). When ON,
            finalizeRun leaves the board unpublished and the creator reveals it from
            the run console. */}
        <label title={b.manualRevealHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.manualLeaderboardReveal}
            onChange={(e) => patch({ manualLeaderboardReveal: e.target.checked })} />
          {b.manualRevealLabel}
        </label>

        {/* Test mode (change: test-mode-hidden-scoring): default OFF. When ON the
            PARTICIPANT payload carries no score and no right/wrong verdict, every
            answer completes and moves on, and the run finishes neutrally. Scoring
            keeps running underneath — the creator's console, analytics and
            leaderboard are unchanged, which is what the help text says. */}
        <label title={b.testModeHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.testMode}
            onChange={(e) => patch({ testMode: e.target.checked })} />
          {b.testModeLabel}
        </label>
        {/* The three caveats that actually bite, stated where the decision is made
            rather than left for the creator to discover mid-run. */}
        {game.testMode && <p className="text-xs text-[--ink-3] -mt-2">{b.testModeCaveats}</p>}

        {/* Task-library priority (change: task-library-priority-boost): default OFF
            (absent = normal popularity ranking). When ON, every task published from
            this game sorts to the top of every creator's task library search. */}
        <label title={b.pinnedFirstHint} className="flex items-center gap-2 text-sm text-[--ink-2] cursor-pointer">
          <input type="checkbox" checked={!!game.pinnedFirst}
            onChange={(e) => patch({ pinnedFirst: e.target.checked })} />
          {b.pinnedFirstLabel}
        </label>
      </Advanced>

      <Advanced title={b.advRegistration} open={advReg} onToggle={() => setAdvReg(!advReg)}>
        <RegFields game={game} patch={patch} />
      </Advanced>

      <SafeZoneField game={game} patch={patch} />

      <Advanced title={b.settingsAdvancedGroup} open={advMore} onToggle={() => setAdvMore(!advMore)}>
        <WebhookField game={game} patch={patch} />
      </Advanced>
    </Card>
    </div>
  );
}

// Game intro primer (change: game-intro-instructions): an optional collapsible
// Presentation (change: surface-invisible-fields): the cover image is the hero of the
// public game page and the brand name/colour drive the name and accent of five
// participant screens — all of it rendered, none of it authorable until now. The URL
// and the colour are normalized on commit by the same pure helpers the unit tests
// drive, so a half-typed value never reaches updateGame.
function PresentationField({ game, patch }: { game: Game; patch: (p: Partial<Game>) => void }) {
  const b = useT().builder;
  const [open, setOpen] = useState(false);
  // The cover URL keeps the RAW typed string while the field has focus — normalizing
  // on every keystroke would delete the value the moment it stops parsing ("https:/").
  const [rawCover, setRawCover] = useState(game.coverImage ?? '');
  const brand = game.branding ?? {};
  const color = normalizeBrandColor(brand.primaryColor);

  // An emptied brand section must persist as undefined: the player screens resolve
  // `branding?.name ?? title`, so `{ name: '' }` would render an empty game name.
  function setBrand(p: Partial<GameBranding>) {
    const next = { ...brand, ...p };
    patch({ branding: hasBrandingValue(next) ? next : undefined });
  }

  return (
    <Advanced title={b.presentationSectionTitle} open={open} onToggle={() => setOpen(!open)}>
      <div className="space-y-3">
        <p className="text-xs text-[--ink-3]">{b.presentationHint}</p>
        <div>
          <Label>{b.coverImageLabel}</Label>
          <Input
            type="url"
            value={rawCover}
            onChange={(e) => setRawCover(e.target.value)}
            onBlur={() => {
              const clean = normalizeHttpsUrl(rawCover);
              setRawCover(clean ?? '');
              patch({ coverImage: clean });
            }}
            placeholder="https://…" // i18n-ignore — canonical sample https URL, not translatable copy
            dir="ltr"
          />
          <p className="text-xs text-[--ink-3] mt-1">{b.coverImageHint}</p>
        </div>
        <div>
          <Label>{b.brandNameLabel}</Label>
          <Input
            value={brand.name ?? ''}
            onChange={(e) => setBrand({ name: e.target.value })}
            placeholder={game.title}
            dir="auto"
          />
          <p className="text-xs text-[--ink-3] mt-1">{b.brandNameHint}</p>
        </div>
        <div>
          <Label>{b.brandColorLabel}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={color ?? '#ff5722'}
              onChange={(e) => setBrand({ primaryColor: normalizeBrandColor(e.target.value) })}
              className="h-9 w-14 rounded-lg border border-glass-border bg-transparent"
              aria-label={b.brandColorLabel}
            />
            {color && (
              <>
                <span className="text-xs text-[--ink-3]" dir="ltr">{color}</span>
                <button
                  type="button"
                  onClick={() => setBrand({ primaryColor: undefined })}
                  className="ms-auto text-xs text-[--ink-3] underline"
                >
                  {b.brandColorClear}
                </button>
              </>
            )}
          </div>
          <p className="text-xs text-[--ink-3] mt-1">{b.brandColorHint}</p>
        </div>
      </div>
    </Advanced>
  );
}

// "How to play" section (title + bilingual body + optional https image). Shown to
// players before the run starts and behind a "How to play" button in-game. Rides
// the existing updateGame wrapper; the server cleans/https-guards on save.
function InstructionsField({ game, patch, qsAnchor }: {
  game: Game; patch: (p: Partial<Game>) => void;
  // הקמה מהירה (change: quick-setup-wizard): the primer lives behind a collapsed
  // disclosure, and a step that points at it must not scroll to a control that is
  // not mounted. The nonce (not a boolean) is what makes a SECOND activation open
  // it again after the creator collapsed it.
  qsAnchor?: { anchor: string | null; nonce: number };
}) {
  const b = useT().builder;
  const [open, setOpen] = useState(false);
  const ins = game.instructions ?? {};
  useEffect(() => {
    if (qsAnchor?.anchor === 'game.instructions') setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qsAnchor?.nonce]);
  function set(p: Partial<GameInstructions>) {
    patch({ instructions: { ...ins, ...p } });
  }
  return (
    <Advanced title={b.instructionsSectionTitle} open={open} onToggle={() => setOpen(!open)}>
      <div className="space-y-3" data-qs-field="game.instructions">
        <p className="text-xs text-[--ink-3]">{b.instructionsHint}</p>
        <div>
          <Label>{b.instructionsTitleLabel}</Label>
          <Input value={ins.title ?? ''} onChange={(e) => set({ title: e.target.value })} dir="auto" />
        </div>
        <div>
          <Label>{b.instructionsBodyLabel}</Label>
          <Textarea rows={3} value={ins.body ?? ''} onChange={(e) => set({ body: e.target.value })} dir="auto" />
        </div>
        <div>
          <Label>{b.instructionsBodyHeLabel}</Label>
          <Textarea rows={3} value={ins.bodyHe ?? ''} onChange={(e) => set({ bodyHe: e.target.value })} dir="auto" />
        </div>
        <div>
          <Label>{b.instructionsImageLabel}</Label>
          <Input
            type="url"
            value={ins.imageUrl ?? ''}
            onChange={(e) => set({ imageUrl: e.target.value })}
            placeholder="https://…" // i18n-ignore — canonical sample https URL, not translatable copy
            dir="ltr"
          />
        </div>
        <InstructionsVideoField value={ins.videoUrl ?? ''} onCommit={(videoUrl) => set({ videoUrl: videoUrl || undefined })} />
      </div>
    </Advanced>
  );
}

// A YouTube video as the instructions (issue 48, Ahiya 2026-10-06: "שאני אוכל להכניס לינק מיוטיוב והם
// ממש יוכלו לצפות בסרטון לפני ההזנקה"). The field keeps what the creator typed; only a link that is
// really a YouTube video (any share form) or an empty field is committed, as the canonical embed URL,
// so autosave never sends a link the server would drop. The preview shows the exact player view.
function InstructionsVideoField({ value, onCommit }: { value: string; onCommit: (embedUrl: string) => void }) {
  const b = useT().builder;
  const [raw, setRaw] = useState(value);
  // Resync only when the stored value moves from outside (undo, load), never on the creator's own
  // keystrokes: what this field last committed is remembered, and only a different value replaces raw.
  const committed = useRef(value);
  useEffect(() => { if (value !== committed.current) { committed.current = value; setRaw(value); } }, [value]);
  const embed = instructionsVideoUrl({ videoUrl: raw });
  const invalid = raw.trim() !== '' && !embed;
  function change(next: string) {
    setRaw(next);
    const e = instructionsVideoUrl({ videoUrl: next });
    if (next.trim() === '') { committed.current = ''; onCommit(''); }
    else if (e) { committed.current = e; onCommit(e); }
  }
  return (
    <div>
      <Label>{b.instructionsVideoLabel}</Label>
      <p className="mb-1.5 text-xs text-[--ink-3]">{b.instructionsVideoHint}</p>
      <div className="flex items-center gap-2">
        <Input
          type="url"
          value={raw}
          onChange={(e) => change(e.target.value)}
          placeholder="https://youtu.be/…" // i18n-ignore — a sample link, not translatable copy
          dir="ltr"
          aria-invalid={invalid || undefined}
          data-testid="instructions-video"
        />
        {raw.trim() !== '' && (
          <button type="button" onClick={() => change('')}
            className="shrink-0 min-h-[44px] px-3 rounded-lg text-sm text-[--ink-2] hover:text-[--ink-1] hover:bg-[--surface-2]">
            {b.instructionsVideoRemove}
          </button>
        )}
      </div>
      {invalid && <p role="alert" className="mt-1.5 text-xs text-ink-alert">{b.instructionsVideoInvalid}</p>}
      {embed && (
        <div className="mt-2 relative w-full max-w-md overflow-hidden rounded-xl border border-[--rp-border] bg-black" style={{ aspectRatio: '16 / 9' }}>
          <iframe src={embed} title={b.instructionsVideoLabel} loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen className="absolute inset-0 h-full w-full" />
        </div>
      )}
    </div>
  );
}

// Chat integration (change: chat-integrations): an owner pastes a Slack/Teams
// incoming-webhook URL. Validated client-side (same shared allow-list the server
// enforces) on blur — only an empty or valid URL is committed, so autosave never
// POSTs an invalid URL the server would reject.
// The comma-separated tags input. The visible field keeps the RAW string the
// creator typed (so spaces and commas survive as they type "chutz, park"); the
// clean Game.tags array is derived via parseTagsInput on every change. Without
// this, binding value={tags.join(', ')} + split-on-change consumed the separator
// mid-typing and made the field unusable for more than one tag.
function TagsField({ game, patch }: { game: Game; patch: (p: Partial<Game>) => void }) {
  const b = useT().builder;
  const [raw, setRaw] = useState(game.tags.join(', '));
  // Popular gallery tags offered as one-tap "quick add" chips. Loaded once, shared
  // with the task-tags field; a failed fetch resolves to [] so the row just hides.
  const [popular, setPopular] = useState<string[]>([]);
  useEffect(() => { let live = true; void loadPopularTags().then((t) => { if (live) setPopular(t); }); return () => { live = false; }; }, []);
  // Resync the raw string only when the persisted tags diverge from what the raw
  // string would produce — i.e. an async load or undo/redo, NOT the creator's own
  // keystrokes (which must keep their in-progress separators intact).
  useEffect(() => {
    const derived = parseTagsInput(raw);
    if (JSON.stringify(derived) !== JSON.stringify(game.tags)) setRaw(game.tags.join(', '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.tags]);
  // Only suggest tags the game does not already carry (case-insensitive). normalizeTags
  // on add makes the tap idempotent regardless, so this is purely to keep the row tidy.
  // Internal and test tags (qa, demo, בדיקות...) are never offered (lib/tagSuggestions).
  const suggestions = visibleTagSuggestions(popular, game.tags, 12);
  return (
    <div>
      <Label>{b.tagsLabel}</Label>
      <Input
        value={raw}
        onChange={(e) => { setRaw(e.target.value); patch({ tags: parseTagsInput(e.target.value) }); }}
        placeholder={b.tagsPlaceholder}
        dir="auto"
      />
      {/* The comma rule was already stated in the label and the creator STILL
          reported that commas do nothing — the missing thing was feedback, not
          copy (change: game-task-tags). Typing a comma now visibly splits one
          chip into two. */}
      <TagChips tags={game.tags} className="mt-1.5" more={b.moreTags} max={20} />
      {suggestions.length > 0 && (
        <div className="mt-2">
          <p className="text-[13px] text-[--ink-3] mb-1">{b.popularTags}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {suggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                dir="auto"
                onClick={() => patch({ tags: normalizeTags([...game.tags, tag]) })}
                className="inline-flex items-center max-w-full truncate min-h-[44px] px-3 py-0.5 rounded-full text-[13px] font-medium border border-dashed border-rp-fire/40 bg-rp-fire/5 text-ink-fire hover:bg-rp-fire/10"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-[--ink-3] mt-1">{b.tagsHelp}</p>
    </div>
  );
}

function WebhookField({ game, patch }: { game: Game; patch: (p: Partial<Game>) => void }) {
  const b = useT().builder;
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(game.integrationWebhookUrl ?? '');
  const [err, setErr] = useState('');
  // Keep the field in sync when the game loads async or an undo/redo restores a prior
  // value — otherwise the box would show a stale URL that no longer matches what saves.
  useEffect(() => { setVal(game.integrationWebhookUrl ?? ''); }, [game.integrationWebhookUrl]);
  function commit() {
    const raw = val.trim();
    if (raw === '') { setErr(''); patch({ integrationWebhookUrl: '' }); return; }
    if (!isAllowedWebhookUrl(raw)) { setErr(b.webhookInvalid); return; }
    setErr('');
    patch({ integrationWebhookUrl: raw });
  }
  const configured = (game.integrationWebhookUrl ?? '').trim() !== '';
  return (
    <Advanced
      title={b.webhookLabel}
      open={open}
      onToggle={() => setOpen(!open)}
      meta={configured
        ? <span className="rounded-full bg-rp-fire/10 text-ink-fire px-1.5 py-px text-[12px]">{b.sectionSetCount(1)}</span>
        : undefined}
    >
      <Input
        type="url"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        placeholder="https://hooks.slack.com/services/…" // i18n-ignore — canonical sample webhook URL, not translatable copy
        dir="ltr"
      />
      {err
        ? <p className="text-ink-alert text-xs mt-1">{err}</p>
        : <p className="text-xs text-[--ink-3] mt-1">{b.webhookHelp}</p>}
    </Advanced>
  );
}

// Safe-zone boundary (change: expose-enforced-settings). The server ENFORCED this
// field in two places — `updateLocation` flags a team outside it and routing stops
// assigning tasks — while nothing in either app could set it, so the whole chain was
// dead unless a creator hand-edited a game file. This is the missing author.
//
// The radius is the only number typed. The centre comes from `suggestSafeZone`, the
// pure derivation over the stops already placed, so the creator turns the boundary on
// rather than inventing coordinates. Clearing sends `null` (an explicit clear) and
// never `undefined`, which `updateGame` would read as "field not sent".
function SafeZoneField({ game, patch }: { game: Game; patch: (p: Partial<Game>) => void }) {
  const b = useT().builder;
  const [open, setOpen] = useState(false);
  const zone = game.safeZone ?? null;
  const [radius, setRadius] = useState(String(zone?.radiusMeters ?? ''));
  const [err, setErr] = useState('');
  useEffect(() => { setRadius(String(game.safeZone?.radiusMeters ?? '')); }, [game.safeZone?.radiusMeters]);

  const suggestion = suggestSafeZone(game.stages);

  function enable() {
    if (!suggestion) return;
    setErr('');
    setRadius(String(suggestion.radiusMeters));
    patch({ safeZone: { center: suggestion.center, radiusMeters: suggestion.radiusMeters } });
  }

  function commitRadius() {
    if (!zone) return;
    const next = Number(radius);
    // The same rule the server applies, asked of the same validator, so the Builder
    // can never offer a boundary `updateGame` would refuse.
    const check = validateSafeZone({ center: zone.center, radiusMeters: next });
    if (!check.ok) {
      setErr(b.safeZoneRadiusInvalid(SAFE_ZONE_MAX_RADIUS_M));
      setRadius(String(zone.radiusMeters));
      return;
    }
    setErr('');
    patch({ safeZone: check.value });
  }

  return (
    <Advanced title={b.safeZoneSectionTitle} open={open} onToggle={() => setOpen(!open)}>
      <div className="space-y-3">
        <p className="text-xs text-[--ink-3]">{b.safeZoneHint}</p>
        {!zone ? (
          <>
            <Button variant="ghost" onClick={enable} disabled={!suggestion}>
              {b.safeZoneEnable}
            </Button>
            <p className="text-xs text-[--ink-3]">
              {suggestion ? b.safeZoneEnableHint : b.safeZoneNeedsTasks}
            </p>
          </>
        ) : (
          <>
            <div>
              <Label>{b.safeZoneRadiusLabel}</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={SAFE_ZONE_MAX_RADIUS_M}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                onBlur={commitRadius}
                dir="ltr"
              />
              {err
                ? <p className="text-ink-alert text-xs mt-1">{err}</p>
                : <p className="text-xs text-[--ink-3] mt-1">{b.safeZoneRadiusHint}</p>}
            </div>
            <p className="text-xs text-[--ink-3]" dir="ltr">
              {zone.center.lat.toFixed(5)}, {zone.center.lng.toFixed(5)}
            </p>
            {suggestion && suggestion.coversAllTasks === false && (
              <p className="text-xs text-ink-amber">{b.safeZoneTooSpread}</p>
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={enable} disabled={!suggestion}>
                {b.safeZoneRecenter}
              </Button>
              <Button variant="subtle" onClick={() => { setErr(''); setRadius(''); patch({ safeZone: null }); }}>
                {b.safeZoneClear}
              </Button>
            </div>
          </>
        )}
      </div>
    </Advanced>
  );
}

// Narrative chapters (change: narrative-chapters): author an optional intro beat
// (shown when the chapter opens) and outro beat (shown when it closes) for a stage.
// Bilingual body (EN + HE) so the participant sees copy in their language.
function StageStory({ stage, onChange }: { stage: Stage; onChange: (n: Stage['narrative']) => void }) {
  const b = useT().builder;
  const [open, setOpen] = useState(false);
  const n = stage.narrative ?? {};
  function setIntro(p: Partial<NonNullable<Stage['narrative']>['intro']>) {
    onChange({ ...n, intro: { ...n.intro, ...p } });
  }
  function setOutro(p: Partial<NonNullable<Stage['narrative']>['outro']>) {
    onChange({ ...n, outro: { ...n.outro, ...p } });
  }
  // Compact inline editor (change: task-builder-ui). The five story fields used
  // to be a full-width stack of roomy textareas that swallowed the whole stage
  // column when opened; they now live in a dense two-column grid (one column on
  // narrow screens) with the long explanation demoted to the header tooltip, so
  // the task canvas keeps its room. Every field is still here.
  const filledCount = storyFieldCount(stage.narrative);
  return (
    <Advanced
      dense
      title={b.storyTitle}
      open={open}
      onToggle={() => setOpen(!open)}
      meta={filledCount > 0
        ? <span className="rounded-full bg-rp-fire/10 text-ink-fire px-1.5 py-px text-[12px]">{b.sectionSetCount(filledCount)}</span>
        : undefined}
    >
      <div className="space-y-2" title={b.storyHint}>
        <div>
          <Label dense>{b.storyIntroTitle}</Label>
          <Input dense value={n.intro?.title ?? ''} onChange={(e) => setIntro({ title: e.target.value })}
            placeholder={b.storyIntroTitlePlaceholder} dir="auto" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <Label dense>{b.storyIntroBodyEn}</Label>
            <Textarea dense rows={2} value={n.intro?.body ?? ''} onChange={(e) => setIntro({ body: e.target.value })} dir="auto" />
          </div>
          <div>
            <Label dense>{b.storyIntroBodyHe}</Label>
            <Textarea dense rows={2} value={n.intro?.bodyHe ?? ''} onChange={(e) => setIntro({ bodyHe: e.target.value })} dir="auto" />
          </div>
          <div>
            <Label dense>{b.storyOutroBodyEn}</Label>
            <Textarea dense rows={2} value={n.outro?.body ?? ''} onChange={(e) => setOutro({ body: e.target.value })} dir="auto" />
          </div>
          <div>
            <Label dense>{b.storyOutroBodyHe}</Label>
            <Textarea dense rows={2} value={n.outro?.bodyHe ?? ''} onChange={(e) => setOutro({ bodyHe: e.target.value })} dir="auto" />
          </div>
        </div>
      </div>
    </Advanced>
  );
}

function RegFields({ game, patch }: { game: Game; patch: (p: Partial<Game>) => void }) {
  const b = useT().builder;
  function add() {
    const f: RegistrationField = { id: uuid(), label: b.newFieldLabel, type: 'text', required: false, level: 'member' };
    patch({ registrationFields: [...game.registrationFields, f] });
  }
  function update(id: string, p: Partial<RegistrationField>) {
    patch({ registrationFields: game.registrationFields.map((f) => (f.id === id ? { ...f, ...p } : f)) });
  }
  function remove(id: string) {
    patch({ registrationFields: game.registrationFields.filter((f) => f.id !== id) });
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-[--ink-3]">{b.regNameNote}</p>
      {game.registrationFields.map((f) => (
        <div key={f.id} className="flex flex-wrap gap-2 items-center">
          <Input value={f.label} onChange={(e) => update(f.id, { label: e.target.value })} disabled={f.id === 'name'} />
          <Select aria-label={b.regFieldTypeAria} value={f.type} onChange={(e) => update(f.id, { type: e.target.value as RegistrationField['type'] })}>
            <option value="text">{b.regTypeText}</option><option value="number">{b.regTypeNumber}</option>
            <option value="phone">{b.regTypePhone}</option><option value="checkbox">{b.regTypeCheckbox}</option><option value="select">{b.regTypeSelect}</option>
          </Select>
          <Select aria-label={b.regFieldLevelAria} value={f.level} onChange={(e) => update(f.id, { level: e.target.value as RegistrationField['level'] })}>
            <option value="member">{b.regLevelMember}</option><option value="team">{b.regLevelTeam}</option>
          </Select>
          <label className="flex items-center gap-1 text-xs text-[--ink-3]">
            <input type="checkbox" checked={f.required} onChange={(e) => update(f.id, { required: e.target.checked })} />{b.regRequired}
          </label>
          {f.id !== 'name' && <button className={`${TAP_INLINE} shrink-0 rounded text-ink-alert hover:bg-rp-alert/10 text-xs`} aria-label={`${b.removeItem} ${f.label}`} onClick={() => remove(f.id)}>✕</button>}
        </div>
      ))}
      <Button variant="subtle" onClick={add}>+ {b.regAddField}</Button>
    </div>
  );
}

// ── Step 2: Stages & Tasks ──

// A calm, READ-ONLY at-rest status chip (change: wave-k stage-settings-sidepanel).
// It appears ONLY when a stage setting is non-default, so a default stage shows none
// of them. It advertises a folded setting so nothing is lost — it is NOT a button:
// the single door into the settings is the ⚙ pill (which opens the side panel), so
// the chips no longer duplicate that entry point ("two doors to one room").
function StatusChip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 rounded-full border border-[--rp-border] bg-[--surface-2]/40
        ps-2 pe-2.5 py-1 text-[13px] font-medium text-[--ink-2] tabular-nums"
    >
      {children}
    </span>
  );
}

// One labelled control inside the stage-settings drawer: a friendly icon + title
// over the actual control, generously spaced so the drawer reads as a short list
// of choices rather than a dense form.
function SettingRow({ icon, title, hint, children }: {
  icon: IconName; title: string; hint?: string; children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} className="w-5 h-5 shrink-0 mt-0.5 text-[--ink-3]" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="text-xs font-semibold text-[--ink-2]" title={hint}>{title}</div>
        <div className="text-xs text-[--ink-3]">{children}</div>
      </div>
    </div>
  );
}

function AddTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 h-11 rounded-xl border border-dashed border-[--rp-border] text-[--ink-3]
                 flex items-center justify-center gap-1.5 text-sm
                 hover:border-rp-fire/60 hover:text-ink-fire transition"
    >
      <span className="text-lg leading-none">＋</span>{label}
    </button>
  );
}

function StepStages({ game, setGame, onSwapSteps, activeStageId, setActiveStageId, focusIssue, quickSetupFocus, quickSetupFocusMode, autoOpenedGameRef, quickSetupInlineBar, quickSetupGuided, onUndo: undo }: {
  game: Game; setGame: (g: Game) => void;
  /** Move a swapped mission's setup steps on the LATEST game (a functional update). */
  onSwapSteps: (taskId: string, steps: TemplateWizardStep[]) => void;
  /** The Builder's history undo, offered by the toast after a card regenerate (composer-v2-phase0). */
  onUndo: () => void;
  activeStageId: string | null; setActiveStageId: (id: string) => void;
  // An activated readiness entry (change: builder-first-task-flow). The `nonce`
  // makes re-activating the SAME entry a new request.
  focusIssue?: { stageId: string; taskId: string; nonce: number } | null;
  // An activated הקמה מהירה step (change: quick-setup-wizard). Same nonce trick,
  // plus WHERE inside the mission editor the target field lives.
  quickSetupFocus?: { stageId: string; taskId: string; tab: TaskEditorTab | null; group: TaskOptInGroup | null; nonce: number } | null;
  // Quick Setup FOCUS MODE: hide the stage rail and scrim the canvas so only the
  // active mission's editor (rendered as a sibling, never dimmed) and the
  // floating Quick Setup card compete for attention.
  quickSetupFocusMode?: boolean;
  // Parent-owned auto-open guard (survives this component's tab-switch remounts).
  autoOpenedGameRef: { current: string | null };
  // The live הקמה מהירה step, already rendered by the parent in its INLINE form,
  // to be placed inside the mission editor (change: builder-mission-editor-route).
  // Non-null only while the editor is open; the parent hides its floating copy for
  // exactly that period, so one instruction is on screen and nothing overlaps.
  quickSetupInlineBar?: ReactNode;
  // Guided editing (change: quick-setup-guided-editor): non-null while the flow is
  // RUNNING. `anchor` is the current step's `data-qs-field`; the editor keeps that
  // control and withholds every unrelated one until `onExit` is taken.
  quickSetupGuided?: { taskId: string | null; anchor: string | null; onExit: () => void } | null;
}) {
  const b = useT().builder;
  // Swap count per card, so a regenerated card plays its spin (change: composer-v2-phase0).
  const [regenNonce, setRegenNonce] = useState<Record<string, number>>({});
  // "Not now" on the arrange-by-area offer, for this visit to the Builder (change: composer-v2-zones).
  const [zoneOfferDismissed, setZoneOfferDismissed] = useState(false);
  // The signed-in creator, for the per-creator regenerate memory
  // (change: mission-regenerate). A browser holds several accounts, and one
  // creator's "already seen" must not narrow another's pool.
  const { user } = useAuth();
  // Where this game is ALREADY placed (change: location-picker-game-anchor). The
  // map picker for a mission with no pin opens on these instead of on a zoom-8
  // view of the whole country, so the neighbourhood is found once per GAME rather
  // than once per mission. Game-wide, not stage-wide: mission two is routinely in
  // a different stage from mission one. Read only at the picker's mount, so the
  // camera never re-fits itself while the creator is aiming (see lib/mapAnchor).
  const gameAnchors = useMemo(
    () => (game?.stages ?? [])
      .flatMap((st) => st.tasks ?? [])
      .map((t) => t.coordinates)
      .filter(isPlacedCoord),
    [game],
  );
  const [libraryFor, setLibraryFor] = useState<string | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  // The stage-settings drawer starts CLOSED (change: wave-k stage-editor-redesign)
  // so the stage reads calm at rest — just its name and task cards. It collapses
  // again whenever the creator switches stages, keeping every stage calm by default.
  const [settingsOpen, setSettingsOpen] = useState(false);
  // ── The open mission lives in the URL (change: builder-mission-editor-route) ──
  //
  // This was `useState<{stageId, taskId, revealAll?}>`, set by SIX call sites and
  // cleared by FIVE, with nothing tying it to the page's history. On a phone —
  // where back is the primary navigation — back therefore did not close the
  // editor, it left the Builder entirely, which is the most destructive thing
  // available. One addressable value replaces eleven scattered assignments and
  // hands dismissal to the platform.
  //
  // `stageId` is gone from the state on purpose: it is DERIVED from the task id
  // (resolveOpenMission), so the open mission and the stage the Builder thinks it
  // is in can no longer disagree. They used to, whenever a mission was dragged to
  // another stage while its editor was open — see moveTaskToStage below, which
  // only had to close the editor because the pair could go stale.
  const location = useLocation();
  const nav = useNavigate();
  // Read at call time, never closed over: the helpers below run from handlers and
  // effects, where a search captured at render would be one navigation behind.
  const searchRef = useRef(location.search);
  searchRef.current = location.search;
  // Did WE push the live editor entry? It decides whether closing consumes an
  // entry (`back`) or clears one we never made (`replace`) — a `back` we did not
  // earn walks a deep-linked creator straight off the site.
  const weOwnEntryRef = useRef(false);
  // A mission we just asked to open, pending its arrival in `game` (see the stale
  // address effect).
  const pendingOpenRef = useRef<string | null>(null);
  // `revealAll` stays LOCAL and keyed by task id. It is transient intent ("show
  // this mission's validation now" — the creator arrived from the readiness
  // surface), not a location: putting it in the URL would make a shared link
  // shout at whoever opened it, and keying it stops it leaking onto the next
  // mission the creator opens.
  const [revealForTaskId, setRevealForTaskId] = useState<string | null>(null);

  const openMissionId = readOpenMissionId(location.search);
  const openMission = resolveOpenMission(game, openMissionId);

  /**
   * Open a mission, switch missions, or close the editor.
   *
   * The ONE door — every former `setEditing(...)` call site routes through here,
   * so all six entry points and five exits share one history discipline instead
   * of each deciding for itself. Which of push/replace/back/none applies is
   * `missionEditorNavAction`, tested exhaustively in
   * scripts/test-mission-editor-route.ts.
   */
  const setEditing = useCallback((next: { taskId: string; revealAll?: boolean } | null) => {
    const taskId = next?.taskId ?? null;
    setRevealForTaskId(next?.revealAll && taskId ? taskId : null);
    const action = missionEditorNavAction(readOpenMissionId(searchRef.current), taskId, weOwnEntryRef.current);
    if (action === 'none') return;
    pendingOpenRef.current = taskId;
    if (action === 'back') { weOwnEntryRef.current = false; nav(-1); return; }
    nav({ search: missionEditorSearch(searchRef.current, taskId) }, { replace: action === 'replace' });
    if (action === 'push') weOwnEntryRef.current = true;
  }, [nav]);

  // Whatever closed the editor — our ✕, Escape, or the creator's own back gesture
  // — we no longer hold an entry. Deriving this from the URL is why there is no
  // `popstate` listener here: nothing has to tell our own back() from the user's.
  useEffect(() => { if (!openMissionId) weOwnEntryRef.current = false; }, [openMissionId]);

  // A stale address: the URL names a task this game does not have — deleted,
  // belonging to another game, or hand-typed. Clear it with REPLACE (never push,
  // which could trap someone in a back-button loop) and open nothing. No error
  // surface: a dead link to a mission is not something the creator can act on.
  useEffect(() => {
    if (!openMissionId || openMission) { pendingOpenRef.current = null; return; }
    // A mission we JUST asked to open can be absent from `game` for one render if
    // the state update that adds it and this navigation are not batched together
    // (addTask does both in one handler). Give it exactly one pass before
    // declaring the address dead.
    if (pendingOpenRef.current === openMissionId) { pendingOpenRef.current = null; return; }
    nav({ search: missionEditorSearch(searchRef.current, null) }, { replace: true });
  }, [openMissionId, openMission, nav]);
  // Enforce the invariant the Builder UI implies — `isFinal` is only offered on
  // the LAST stage. The server treats ANY isFinal stage as the finale (finishing
  // the team on completion, runs/helpers.ts), so an isFinal flag left on a
  // non-last stage after an add/reorder/delete would end the run early and make
  // every later stage unreachable. Stripping it here (the single chokepoint all
  // stage mutations flow through) keeps the flag pinned to the last stage; the
  // real last stage still ends the run via the server's positional fallback.
  function setStages(next: Stage[]) {
    const last = next.length - 1;
    const stages = next.map((s, i) => (i !== last && s.isFinal ? { ...s, isFinal: undefined } : s));
    setGame({ ...game, stages });
  }
  // Native HTML5 drag reorder: move a stage then re-sequence `order`.
  function moveStage(from: number, to: number) {
    setStages(moveItem(game.stages, from, to).map((s, i) => ({ ...s, order: i })));
  }
  function addStage() {
    const s = blankStage(game.stages.length, b.stageDefaultTitle(game.stages.length + 1));
    setStages([...game.stages, s]);
    setActiveStageId(s.id);
  }
  function updateStage(id: string, p: Partial<Stage>) {
    setStages(game.stages.map((s) => (s.id === id ? { ...s, ...p } : s)));
  }
  // ── Mutually exclusive task groups (wave-b task 5) ──
  // A group = task ids of this stage of which a team may complete at most ONE; the
  // rest lock (skip) once one is done. All the semantics (inert groups, first group
  // wins a contested id, the completion ceiling vs requiredTaskCount) live in the
  // pure @rushpoint/shared `mutualExclusion` module — the UI only edits the array.
  // Every write funnels through `normalizeGroups`, so the array that reaches the
  // server already obeys the rules `effectiveExclusiveGroups` reads it by (ids of
  // this stage only, deduped, first group wins a contested id, no empty groups).
  function setExclusiveGroups(stage: Stage, groups: { id: string; taskIds: string[] }[] | undefined) {
    updateStage(stage.id, { exclusiveGroups: normalizeGroups(groups, stage.tasks.map((t) => t.id)) });
  }
  function removeExclusiveGroup(stage: Stage, groupId: string) {
    setExclusiveGroups(stage, (stage.exclusiveGroups ?? []).filter((g) => g.id !== groupId));
  }
  /** Put one task in exactly one group (or none). `create` makes the group in the
   *  same update, so "new group + first member" is a single undo step. */
  function assignTaskGroup(stage: Stage, taskId: string, groupId: string | null, create = false) {
    const next = setTaskGroup(stage.exclusiveGroups, taskId, groupId, create);
    if (next === stage.exclusiveGroups) return;
    setExclusiveGroups(stage, next);
  }
  function removeStage(id: string) {
    const remaining = game.stages.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i }));
    setStages(remaining);
    if (activeStageId === id) setActiveStageId(remaining[0]?.id ?? '');
  }
  /** Deleting a stage destroys every task inside it and there is no undo once the
   *  Builder's autosave lands, so it ASKS FIRST and names what it will take
   *  (change: builder-nondestructive-disclosure). The control used to be labelled
   *  "close" and fired straight into removeStage — one misread click from losing a
   *  whole stage. Matches the confirmation posture of deleteGame / skipTaskForTeam. */
  async function confirmRemoveStage(stage: Stage) {
    const taskCount = stage.tasks?.length ?? 0;
    const ok = await dialog.confirm(
      b.deleteStageConfirm(stage.title?.trim() || b.stageTitlePlaceholder, taskCount),
      b.deleteStageCta,
      true,
    );
    if (ok) removeStage(stage.id);
  }
  // The stage shown in the centre canvas (default to the first).
  const activeStage = game.stages.find((s) => s.id === activeStageId) ?? game.stages[0];
  function insertFromLibrary(stageId: string, task: Task) {
    const stage = game.stages.find((s) => s.id === stageId);
    if (!stage) return;
    // A blank, untouched first task is replaced rather than appended.
    const blankOnly = stage.tasks.length === 1 && !stage.tasks[0].title && stage.tasks[0].coordinates.lat === 0;
    updateStage(stageId, { tasks: blankOnly ? [task] : [...stage.tasks, task] });
  }
  // ── Task drag & drop (wave-a task 7) ──
  // Reorder inside one stage: pure `moveItem`, task count unchanged so
  // requiredTaskCount stays valid by construction.
  function reorderTasks(stageId: string, from: number, to: number) {
    const stage = game.stages.find((s) => s.id === stageId);
    if (!stage) return;
    const tasks = moveItem(stage.tasks, from, to);
    if (tasks === stage.tasks) return;
    updateStage(stageId, { tasks });
  }
  // Move a task to another stage (rail drop, or the card's non-drag fallback).
  // `moveTaskBetweenStages` re-clamps BOTH stages' requiredTaskCount — skipping
  // either side leaves an unwinnable stage (required > tasks). It also refuses to
  // empty the source stage and returns the same array reference on a no-op.
  // `moveTaskBetweenStages` also strips the task from the SOURCE stage's exclusive
  // groups — they are stage scoped, so a left-behind id is inert and would
  // silently shrink a real group to one member with no trace in the UI.
  function moveTaskToStage(fromStageId: string, taskId: string, toStageId: string, toIndex?: number) {
    const next = moveTaskBetweenStages(game.stages, fromStageId, taskId, toStageId, toIndex);
    if (next === game.stages) return;
    setStages(next);
    // The editor no longer has to close here: the stage is DERIVED from the task
    // id now (change: builder-mission-editor-route), so a moved mission simply
    // resolves to its new stage on the next render instead of leaving a stale
    // (stageId, taskId) pair behind. Keeping it open is also the better
    // behaviour — moving a mission is not a reason to throw away what the
    // creator was writing in it.
  }

  // ── One DndContext for the whole Builder body (change: builder-dnd-groups) ──
  // A cross-container drag (canvas card → stage rail) needs the rail and the
  // canvas inside the SAME context, so the context lives here and both children
  // only declare items. State is committed ONLY in onDragEnd, never in onDragOver,
  // so one drag is exactly one `useHistory` undo step.
  const [activeDrag, setActiveDrag] = useState<{ type: 'task' | 'stage'; id: string } | null>(null);
  const sensors = useSensors(
    // A short press + movement tolerance: without it a tap on a card (which opens
    // the panel) and a scroll swipe on a tablet both register as drags.
    useSensor(PointerSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    // Touch devices: a longer press-and-hold starts a drag, so a plain finger
    // swipe scrolls the workspace instead of accidentally reordering. Without a
    // dedicated TouchSensor, drag-reorder is unreliable on a phone/tablet.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: arrowKeyCoordinates }),
  );
  const dragName = (id: string): string => {
    for (const s of game.stages) {
      if (s.id === id) return s.title || b.untitledStage;
      const t = s.tasks.find((x) => x.id === id);
      if (t) return t.title || b.untitledTask;
    }
    return id;
  };
  // dnd-kit's default announcements are English-only strings baked into the
  // library, so they are replaced wholesale — this is the whole justification for
  // the drag being a first-class (rather than the only) way to move a task.
  const screenReaderInstructions: ScreenReaderInstructions = { draggable: b.dndInstructions };
  const announcements: Announcements = {
    onDragStart: ({ active }) => b.dndPickedUp(dragName(String(active.id))),
    onDragOver: ({ active, over }) => {
      if (!over) return undefined;
      const overId = String(over.id);
      const name = dragName(String(active.id));
      return overId.startsWith(STAGE_DROP_PREFIX)
        ? b.dndOverStage(name, dragName(overId.slice(STAGE_DROP_PREFIX.length)))
        : b.dndOverTask(name, dragName(overId));
    },
    onDragEnd: ({ active }) => b.dndDropped(dragName(String(active.id))),
    onDragCancel: ({ active }) => b.dndCancelled(dragName(String(active.id))),
  };
  function onDragStart(e: DragStartEvent) {
    const type = e.active.data.current?.type;
    setActiveDrag(type === 'stage' || type === 'task' ? { type, id: String(e.active.id) } : null);
  }
  function onDragEnd(e: DragEndEvent) {
    setActiveDrag(null);
    const { active, over } = e;
    if (!over) return;
    const aData = active.data.current as { type?: string; stageId?: string } | undefined;
    const overId = String(over.id);

    // ── A stage was dragged onto another stage: reorder the rail. ──
    if (aData?.type === 'stage') {
      const from = game.stages.findIndex((s) => s.id === active.id);
      const to = game.stages.findIndex((s) => s.id === overId);
      if (from >= 0 && to >= 0 && from !== to) moveStage(from, to);
      return;
    }
    if (aData?.type !== 'task' || !aData.stageId) return;
    const taskId = String(active.id);

    // ── A task was dropped on a stage rail entry: append it to that stage. ──
    if (overId.startsWith(STAGE_DROP_PREFIX)) {
      const toStageId = overId.slice(STAGE_DROP_PREFIX.length);
      if (toStageId !== aData.stageId) moveTaskToStage(aData.stageId, taskId, toStageId);
      return;
    }
    // ── A task was dropped on another task. ──
    const overStage = game.stages.find((s) => s.tasks.some((t) => t.id === overId));
    if (!overStage) return;
    const toIndex = overStage.tasks.findIndex((t) => t.id === overId);
    if (overStage.id === aData.stageId) {
      const from = overStage.tasks.findIndex((t) => t.id === taskId);
      if (from >= 0 && from !== toIndex) reorderTasks(overStage.id, from, toIndex);
    } else {
      moveTaskToStage(aData.stageId, taskId, overStage.id, toIndex);
    }
  }
  const draggedTask = activeDrag?.type === 'task'
    ? game.stages.flatMap((s) => s.tasks).find((t) => t.id === activeDrag.id)
    : undefined;

  /**
   * Delete ONE mission, with every consequence its stage carries
   * (change: mission-card-actions).
   *
   * Extracted from the mission editor's own ✕ menu, where it had lived inline,
   * because the mission CARD now offers the same action and a second copy of this
   * would be a second chance to forget one of the three cleanups: a dangling
   * prerequisite id fails save-time validation and wedges the autosave, a
   * now-oversized `requiredTaskCount` leaves the stage unwinnable, and a group
   * quietly shrunk to one member stops being exclusive with nothing on screen
   * saying so. One implementation, two call sites.
   *
   * Refuses the LAST mission of a stage: a stage with no missions is a readiness
   * blocker, and offering an action whose only outcome is a new error is not an
   * action. The callers hide the control in that case.
   */
  async function removeTask(stageId: string, taskId: string): Promise<void> {
    const stage = game.stages.find((s) => s.id === stageId);
    const task = stage?.tasks.find((t) => t.id === taskId);
    if (!stage || !task || stage.tasks.length <= 1) return;
    // ASK FIRST (change: builder-mobile-simplification). Name the thing, then act
    // — the same posture as confirmRemoveStage, deleteGame and skipTaskForTeam.
    const ok = await dialog.confirm(
      b.deleteTaskConfirm(task.title?.trim() || b.untitledTask),
      b.deleteTask,
      true,
    );
    if (!ok) return;
    const nextTasks = stage.tasks
      .filter((x) => x.id !== taskId)
      .map((x) => {
        if (!x.unlockAfterTaskIds?.includes(taskId)) return x;
        const rest = x.unlockAfterTaskIds.filter((id) => id !== taskId);
        return { ...x, unlockAfterTaskIds: rest.length > 0 ? rest : undefined };
      });
    const nextGroups = stage.exclusiveGroups
      ? removeTaskFromGroups(stage.exclusiveGroups, taskId)
      : undefined;
    updateStage(stage.id, {
      tasks: nextTasks,
      // Clamped against what the stage can YIELD, not its raw task count
      // (change: stage-winnability) — and against the POST-delete groups.
      requiredTaskCount: clampRequiredTaskCount(
        stage.requiredTaskCount,
        maxCompletableTasks({ tasks: nextTasks, exclusiveGroups: nextGroups }),
      ),
      ...(stage.exclusiveGroups ? { exclusiveGroups: nextGroups } : {}),
    });
    if (openMission?.task.id === taskId) setEditing(null);
  }

  /**
   * Copy a mission into the same stage, right after the original
   * (change: mission-card-actions).
   *
   * A FRESH id, and deliberately nothing else carried over that is keyed to the
   * old one: `unlockAfterTaskIds` is dropped, because a copy that inherits "only
   * after mission 3" is a copy the creator did not ask for and would have to
   * discover. The copy is NOT added to any exclusive group either — joining a
   * "pick one of these" set is an authoring decision, and silently making the
   * duplicate an alternative of its own original would change what the stage
   * yields without a word on screen.
   *
   * The title is marked as a copy so two identical rows are distinguishable at a
   * glance; everything else is verbatim, which is the point of the action.
   */
  function duplicateTask(stageId: string, taskId: string): void {
    const stage = game.stages.find((s) => s.id === stageId);
    const at = stage?.tasks.findIndex((t) => t.id === taskId) ?? -1;
    if (!stage || at < 0) return;
    const source = stage.tasks[at];
    const copy: Task = {
      ...source,
      id: crypto.randomUUID(),
      title: b.duplicatedTaskTitle(source.title?.trim() || b.untitledTask),
      unlockAfterTaskIds: undefined,
    };
    const tasks = [...stage.tasks.slice(0, at + 1), copy, ...stage.tasks.slice(at + 1)];
    updateStage(stage.id, { tasks });
    setSettingsOpen(false);
    setEditing({ taskId: copy.id });
  }

  /**
   * Swap this mission for the closest bank mission, and drift on repeat
   * (change: mission-regenerate).
   *
   * The ask this answers is the one the Builder had no word for: *this slot is
   * right, this mission is not, give me another one like it.* Writing a
   * replacement by hand or hunting the library both cost more than the whole
   * generation did.
   *
   * Everything that DECIDES lives in `lib/regenerateMission.ts` and is pure — the
   * profile derived from the outgoing mission, the similarity score, the drift and
   * the merge. This function only gathers the inputs and commits the result, which
   * is what keeps the algorithm assertable without a DOM
   * (scripts/test-mission-regenerate.ts).
   *
   * Three things worth not re-deriving later:
   *
   *   - DRIFT IS THE PRESS COUNT. The offered history for this mission IS how many
   *     times it has been regenerated, so the two can never disagree; a separate
   *     counter would be a second source of truth for one fact.
   *   - ONE HISTORY ENTRY. The swap commits through `updateStage`, the same path
   *     every other edit takes, so the Builder's existing undo reverses it in one
   *     press. That is what buys the right to ask no confirmation: the action is
   *     destructive to the mission's text, and the answer to that is a cheap undo,
   *     not a dialog in front of a button meant to be pressed repeatedly.
   *   - SYNCHRONOUS BANK. `missionBankNow()` is the last successful load or the
   *     authored bank compiled into the bundle, never empty, so the button answers
   *     a press immediately. `loadMissionBank()` is fired and NOT awaited, so an
   *     admin's edit is picked up by the next press.
   */
  function regeneratedTaskFor(source: Task | undefined): { task: Task; steps: TemplateWizardStep[] } | null {
    return regenerateMissionIn(game, source, user?.uid, () => { void dialog.alert(b.regenerateNothingLeft); });
  }

  /**
   * The EDITOR's swap: the panel commits the mission itself (see `regenerateTask`), so only the setup
   * steps are moved here, through a functional update that cannot write back a stale mission.
   */
  function regeneratedTaskForEditor(source: Task | undefined): Task | null {
    const swap = regeneratedTaskFor(source);
    if (!swap || !source) return null;
    // AFTER the panel's own synchronous flush, which writes the game as this render saw it (old
    // steps); queued behind it, the functional update lands on the game that flush produced.
    queueMicrotask(() => onSwapSteps(source.id, swap.steps));
    return swap.task;
  }

  /**
   * The CARD's regenerate: compute the replacement and commit it to the stage.
   *
   * The editor has its own path (`onRegenerate` on ContextPanel) and deliberately
   * does NOT reuse this one. The editor holds a local draft of the open mission
   * and `applyRegeneratedMission` preserves the task id, so the panel's `key`
   * does not change and it never remounts — committing behind its back would
   * leave the draft holding the OLD mission, and its own autosave would write
   * that back over the replacement a moment later. So the editor commits through
   * its own change handler, and this function serves the card only.
   */
  function regenerateTask(stageId: string, taskId: string): void {
    const stage = game.stages.find((s) => s.id === stageId);
    const at = stage?.tasks.findIndex((t) => t.id === taskId) ?? -1;
    if (!stage || at < 0) return;
    const swap = regeneratedTaskFor(stage.tasks[at]);
    if (!swap) return;
    // Like the setup walk's swap: the slot keeps its id, so the old mission's steps go, its own come.
    setGame(withSwappedSteps({
      ...game,
      stages: game.stages.map((st) => (st.id === stage.id ? { ...st, tasks: st.tasks.map((t, i) => (i === at ? swap.task : t)) } : st)),
    }, taskId, swap.steps));
    // composer-v2-phase0: the card spins, and the way back is one press away. Undo is the Builder's
    // own history, so it restores exactly the mission that was there.
    setRegenNonce((m) => ({ ...m, [taskId]: (m[taskId] ?? 0) + 1 }));
    toast.info(b.regenerateDone, { action: { label: b.regenerateUndo, onClick: undo } });
  }

  /**
   * Bench a mission, or bring it back (change: mission-card-actions).
   *
   * The Builder's only answer to "not this one, not this time" was DELETE, which
   * loses the work. A benched mission stays in the template — authored, editable,
   * exported, one click from returning — and takes no part in the game: it is left
   * out of every run `launchRun` builds, it is not published to the gallery, and
   * readiness stops demanding a name or a pin for it. See shared/hiddenTask.
   *
   * `undefined` rather than `false` when un-benching, so the field goes back to
   * ABSENT: `buildSavePayload` drops undefined keys inside `stages`, and absent is
   * what every reader of this field treats as playable. Writing `false` would work
   * too, but it would leave the mark of a decision on a mission that no longer
   * carries one.
   *
   * The stage's `requiredTaskCount` is re-clamped on the way in: benching a
   * mission lowers what the stage can yield, and "complete 3 of 3" with one
   * benched is a stage no team can finish. Coming back OUT does not raise it —
   * the creator's authored number is theirs, and a count that grew on its own
   * would be a change nobody asked for.
   */
  function toggleTaskHidden(stageId: string, taskId: string): void {
    const stage = game.stages.find((s) => s.id === stageId);
    const task = stage?.tasks.find((t) => t.id === taskId);
    if (!stage || !task) return;
    const nextHidden = !isTaskHidden(task);
    const tasks = stage.tasks.map((t) => (t.id === taskId ? { ...t, hidden: nextHidden || undefined } : t));
    updateStage(stage.id, {
      tasks,
      ...(nextHidden
        ? {
            requiredTaskCount: clampRequiredTaskCount(
              stage.requiredTaskCount,
              maxCompletableTasks({ tasks, exclusiveGroups: stage.exclusiveGroups }),
            ),
          }
        : {}),
    });
    if (nextHidden && openMission?.task.id === taskId) setEditing(null);
  }

  function addTask(stageId: string) {
    const stage = game.stages.find((s) => s.id === stageId);
    if (!stage) return;
    const t = blankTask();
    updateStage(stageId, { tasks: [...stage.tasks, t] });
    setSettingsOpen(false);
    setEditing({ taskId: t.id });
  }

  // Both derived from the ONE addressed task id, so they cannot disagree.
  const editingTask = openMission?.task ?? null;
  const editingStage = openMission ? game.stages.find((s) => s.id === openMission.stageId) ?? null : null;

  // Builder header breadcrumb (change: builder-clarity-mission-hierarchy): the
  // wizard's open task only counts toward the breadcrumb while it belongs to the
  // currently active stage, so a mission in another stage never shows here. The
  // stage now comes from the task itself (change: builder-mission-editor-route),
  // so the "stale pair" this guard was written against can no longer occur — the
  // guard stays because the ACTIVE-stage condition is still a real one.
  const breadcrumbState = builderBreadcrumbState(
    game.stages,
    activeStage?.id,
    openMission?.stageId === activeStage?.id ? openMission.task.id : undefined,
    { untitledStage: b.untitledStage, untitledMission: b.untitledTask },
  );
  const breadcrumbText = breadcrumbState && (
    breadcrumbState.mission
      ? `${b.breadcrumbStage(breadcrumbState.stageNumber, breadcrumbState.stageName)} → ${b.breadcrumbMission(breadcrumbState.mission.number, breadcrumbState.mission.name)}`
      : b.breadcrumbStage(breadcrumbState.stageNumber, breadcrumbState.stageName)
  );

  // The PLAYABLE count, not the raw one (change: mission-card-actions). Every
  // "N of M" the Builder shows has to be the M the run will actually contain —
  // a benched mission still counted here told the creator "4 of 7" while the
  // launched run held 6, which is the Builder contradicting itself about the
  // game it just built.
  const m = activeStage ? playableTasks(activeStage).length : 0;
  const isLastStage = !!activeStage && game.stages[game.stages.length - 1]?.id === activeStage.id;
  // Scheduled-release: the first stage opens at run start, so timed release only
  // applies to later stages (a timed "drop" of a chapter mid-game / on day N).
  const isFirstStage = !!activeStage && game.stages[0]?.id === activeStage.id;

  // Group membership for the badges, derived from the SHARED `effectiveExclusiveGroups`
  // so a badge can never claim something the server would not enforce (a 1-member
  // group is inert there and therefore badge-less here).
  const activeEffectiveGroups = activeStage ? effectiveExclusiveGroups(activeStage) : [];
  const groupOf = (taskId: string): TaskGroupBadge | undefined => {
    const i = groupIndexOfTask(activeEffectiveGroups, taskId);
    if (i < 0) return undefined;
    return { index: i, letter: b.exclusiveGroupLetter(i), size: activeEffectiveGroups[i].length };
  };

  // Which advanced settings apply / are non-default for the active stage — the
  // pure decision core that drives the calm-at-rest header (change: wave-k).
  const settings = activeStage ? stageSettingsState(activeStage, { isFirstStage }) : null;
  // Collapse the settings drawer whenever the shown stage changes, so every stage
  // opens calm regardless of the last stage's drawer state.
  useEffect(() => { setSettingsOpen(false); }, [activeStage?.id]);

  // First-task auto-open (change: builder-first-task-flow). A brand-new blank
  // game drops the creator straight into naming their first task instead of
  // leaving them to find and click the seeded "Untitled task" card. The ref
  // guard fires this AT MOST ONCE per mount, so it never re-opens the editor
  // after the creator closes it, and `shouldAutoOpenFirstTask` refuses any game
  // that is not a single untouched blank task (see wizardLogic).
  useEffect(() => {
    if (autoOpenedGameRef.current === game.id) return;
    autoOpenedGameRef.current = game.id;
    const target = shouldAutoOpenFirstTask(game);
    if (target) setEditing({ taskId: target.taskId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Land on the offending task when a readiness entry is activated, with its
  // message already visible.
  useEffect(() => {
    if (!focusIssue) return;
    // No mission named ⇒ the blocker is the STAGE's own (an unreachable completion
    // count, an empty stage). The fix lives in the stage settings pane, so open
    // THAT — closing it, which is what this effect did for every issue alike, left
    // the creator on a stage with no indication of what to change.
    if (!focusIssue.taskId) {
      setEditing(null);
      setSettingsOpen(true);
      return;
    }
    setSettingsOpen(false);
    setEditing({ taskId: focusIssue.taskId, revealAll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusIssue?.nonce]);

  // Same landing for a הקמה מהירה step, minus `revealAll`: the creator arrived to
  // FILL a field, not because something is broken, so the editor must not greet
  // them with every validation message the mission could ever show.
  useEffect(() => {
    if (!quickSetupFocus?.taskId) return;
    setSettingsOpen(false);
    setEditing({ taskId: quickSetupFocus.taskId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickSetupFocus?.nonce]);

  // Phone width: the stage header collapses into the rail pill and the ⚙ settings
  // pane (change: builder-mobile-simplification). Declared with the other hooks,
  // above every early return this component has, so the hook order is fixed —
  // the rules-of-hooks lane exists because of exactly this mistake.
  const isMobile = useIsMobile();

  return (
    // Fills the shell body; each pane manages its own overflow so the task panel
    // gets the full height and never clips, and the page never scrolls.
    <div className="h-full min-h-0 flex flex-col gap-1.5">
      {/* ── Stage/mission breadcrumb (change: builder-clarity-mission-hierarchy) ──
          The hierarchy was never labelled on screen — a creator inferred which
          stage was open and which mission they were editing purely from
          rail-vs-canvas layout position. Live-derived off state the Builder
          already holds; no new Firestore read.
          Desktop only (change: builder-mobile-simplification): on a phone the
          stage rail's ACTIVE pill already reads "שלב 1 · חימום", so the breadcrumb
          repeated it one line above in a paler colour. */}
      {breadcrumbText && !isMobile && (
        <div
          className="shrink-0 px-1 text-xs font-medium text-[--ink-3] truncate"
          data-tour="builder-breadcrumb"
          title={breadcrumbText}
        >
          {breadcrumbText}
        </div>
      )}
      {/* Areas from the pins (change: composer-v2-zones): one stage per area, in walking order. */}
      {!quickSetupFocusMode && !zoneOfferDismissed && (
        <ZonePlanOffer
          game={game}
          onDismiss={() => setZoneOfferDismissed(true)}
          onApply={(plan) => {
            setGame({ ...game, stages: plan.stages, ...(plan.wizardSteps ? { wizardSteps: plan.wizardSteps } : {}) });
            if (!plan.stages.some((st) => st.id === activeStageId)) setActiveStageId(plan.stages[0].id);
            toast.success(b.zonePlanDone(plan.zoneCount), { action: { label: b.regenerateUndo, onClick: undo } });
          }}
        />
      )}
      <div className="flex-1 min-h-0">
    <DndContext
      sensors={sensors}
      // Type-aware (R1): the rail's two co-located droppables would otherwise
      // tie under plain closestCenter and silently no-op one of the gestures.
      collisionDetection={railAwareCollisionDetection}
      accessibility={{ announcements, screenReaderInstructions }}
      // Always-remeasure is what lets a droppable that MOUNTS mid-drag (a row the
      // virtualizer reveals while auto-scrolling) still be a valid target.
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveDrag(null)}
    >
    <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 h-full min-h-0">
      {/* ── Left rail: stage navigator (also the cross-stage drop target).
          On a phone it stacks on top as a horizontal, scrollable stage strip
          so the canvas below gets the full width.
          Hidden entirely in Quick Setup FOCUS MODE (change: quick-setup-wizard):
          the flow already drives which stage is active, so the rail is one more
          thing competing for attention with nothing left for it to do. ── */}
      {!quickSetupFocusMode && (
        <StageRail
          stages={game.stages}
          activeStageId={activeStage?.id ?? null}
          onSelect={setActiveStageId}
          onAdd={addStage}
          taskDragging={activeDrag?.type === 'task'}
        />
      )}

      {/* ── Centre canvas: the active stage. No wrapping Card — the shell already
          contains it; the task cards provide the structure. A flex column: the
          stage header is fixed, the task canvas flexes and owns the ONLY scroll
          (no more nested double-scrollbar), the add-tiles stay pinned below.
          `relative` so the focus-mode scrim (below) can cover exactly this
          region and nothing outside it — the mission editor (`ContextPanel`)
          renders as this div's OWN sibling in the row below, never inside it,
          so it is never scrimmed. ── */}
      <div data-tour="builder-canvas" className="relative flex-1 min-w-0 min-h-0 sm:h-full flex flex-col gap-3 pe-1 pt-0.5">
        {activeStage && (
          <>
            <div className="shrink-0 space-y-2">
            {/* Title row — the calm centre of the stage at rest: just the name,
                the finale toggle on the last stage, and delete.
                Desktop only (change: builder-mobile-simplification). On a phone
                this cost 56px to restate a name the active rail pill already
                shows, and it did it with an always-live <input>, which on a touch
                screen is a tap magnet that opens the keyboard by accident — with a
                bare red ✕ that destroys the whole stage sitting right beside it.
                Renaming, the finale toggle and delete all moved INTO the gear stage
                settings pane, one deliberate tap away, where delete can also carry
                its own heading rather than being a loose glyph. */}
            {!isMobile && (
            <div className="flex items-center gap-2">
              <Input value={activeStage.title} onChange={(e) => updateStage(activeStage.id, { title: e.target.value })} className="flex-1" placeholder={b.stageTitlePlaceholder} dir="auto" />
              {/* "שלב הסיום", not a bare "אחרון" (overnight UX 15.12): the tooltip says
                  what it does, which the old one-word checkbox never did. */}
              {isLastStage && (
                <label title={b.finalStageHint} className="flex items-center gap-1.5 min-h-[44px] text-xs text-[--ink-2] shrink-0 cursor-pointer">
                  <input type="checkbox" checked={!!activeStage.isFinal}
                    onChange={(e) => updateStage(activeStage.id, { isFinal: e.target.checked })} />{b.finalLabel}
                </label>
              )}
              {/* Delete is a LABELLED item in the stage's own menu, never a bare red ✕
                  beside the name field (overnight UX 15.12). Still confirmed by
                  confirmRemoveStage, which names what it will take. */}
              {game.stages.length > 1 && (
                <div className="shrink-0">
                  <OverflowMenu
                    label="⋯" // i18n-ignore universal overflow glyph, named by ariaLabel
                    ariaLabel={b.stageMenuAria}
                    triggerClassName="min-h-[44px] w-11 justify-center rounded-lg text-lg leading-none"
                  >
                    <button role="menuitem" data-testid="stage-delete" onClick={() => void confirmRemoveStage(activeStage)}
                      className={`${HEADER_MENU_ITEM_CLASS} text-ink-alert hover:text-ink-alert hover:bg-rp-alert/10`}>
                      {b.deleteStage}
                    </button>
                  </OverflowMenu>
                </div>
              )}
            </div>
            )}

            {/* ── Settings bar (change: wave-k stage-editor-redesign) ──────────
                ONE thin row: a single "stage settings" affordance plus at-rest
                summary chips that appear ONLY for a non-default setting. A calm
                default stage shows just the settings toggle; a configured stage
                advertises what is set with a tappable chip, so a folded setting is
                never lost. The old three stacked setting boxes are gone from the
                surface — they live in the drawer below. */}
            {settings && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  // The single door into the settings: opening the side panel closes
                  // any open task editor so only one right-hand pane is ever mounted.
                  onClick={() => { setEditing(null); setSettingsOpen((o) => !o); }}
                  aria-expanded={settingsOpen}
                  aria-label={b.stageSettingsAria(settings.activeCount)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] rounded-full border px-3 py-1 text-[13px] font-medium transition-colors
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60
                    ${settingsOpen
                      ? 'border-rp-fire/50 bg-rp-fire/10 text-ink-fire'
                      : 'border-[--rp-border] bg-[--surface-2]/60 text-[--ink-2] hover:bg-[--surface-2] hover:text-[--ink-1]'}`}
                >
                  <Icon name="gear" className="w-4 h-4" />
                  <span>{b.stageSettings}</span>
                  {settings.activeCount > 0 && (
                    <span aria-hidden className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-rp-fire text-white text-[12px] font-bold leading-none tabular-nums">{settings.activeCount}</span>
                  )}
                  <span aria-hidden className={`transition-transform duration-200 ${settingsOpen ? 'rotate-90' : ''}`}>›</span>
                </button>

                {/* Read-only status chips — one per non-default setting, derived by
                    the pure `stageChips`. They only advertise a folded setting; the
                    gear pill above is the single way to open the settings to change it.
                    The completion chip reads in words ("3 מתוך 6 משימות") instead of
                    the old ambiguous target fraction. Exclusive groups also show their
                    colourblind-safe letter badge on each task card. */}
                {stageChips(settings).map((kind) => {
                  switch (kind) {
                    case 'completion':
                      return (
                        <StatusChip key={kind} title={b.completionChipAria(settings.requiredValue, m)}>
                          <span>{b.completionChipLabel(settings.requiredValue, m)}</span>
                        </StatusChip>
                      );
                    case 'release':
                      return (
                        <StatusChip key={kind} title={b.releaseChipAria(settings.releaseMinutes)}>
                          <Icon name="alarm" className="w-3.5 h-3.5" />
                          <span>{settings.releaseMinutes} {b.releaseUnitShort}</span>
                        </StatusChip>
                      );
                    case 'story':
                      return (
                        <StatusChip key={kind} title={b.storyTitle}>
                          <Icon name="book" className="w-3.5 h-3.5" />
                          <span>{b.storyTitle}</span>
                        </StatusChip>
                      );
                    case 'groups':
                      return (
                        <StatusChip key={kind} title={b.exclusiveChipAria(b.exclusiveGroupLetter(0), settings.groupCount)}>
                          <Icon name="shuffle" className="w-3.5 h-3.5" />
                          <span>{b.taskCount(settings.groupCount)}</span>
                        </StatusChip>
                      );
                    default:
                      return null;
                  }
                })}
              </div>
            )}

            {/* The advanced controls now live in the StageSettingsPanel side pane
                (opened by the gear pill), so they no longer sit on the calm surface. */}

            {/* Warnings stay ALWAYS visible — the unwinnable-stage guard must
                surface whether or not the panel is open (invariant). */}
            {/* Exclusion ceiling vs requiredTaskCount: an explicit count above what
                the groups leave attainable ends the stage early (see
                docs/wave-b/mutually-exclusive-tasks.md §2.2). Non-blocking. */}
            {typeof activeStage.requiredTaskCount === 'number'
              && activeStage.requiredTaskCount > maxCompletableTasks(activeStage) && (
              <button
                type="button"
                onClick={() => { setEditing(null); setSettingsOpen(true); }}
                className="text-xs text-ink-amber underline decoration-dotted cursor-pointer hover:opacity-80 text-start"
              >
                <Icon name="alert" className="w-4 h-4 inline-block align-text-bottom me-1" />{b.exclusiveUnwinnableWarn}
              </button>
            )}

            {/* Unlockable tasks (change: unlockable-tasks): warn when the required
                completion count exceeds the tasks that can actually complete. */}
            {validateUnlockGraph(activeStage).warnings.length > 0 && (
              <button
                type="button"
                onClick={() => { setEditing(null); setSettingsOpen(true); }}
                className="text-xs text-ink-amber underline decoration-dotted cursor-pointer hover:opacity-80 text-start"
              >
                <Icon name="alert" className="w-4 h-4 inline-block align-text-bottom me-1" />{b.unlockRequiredCountWarn}
              </button>
            )}

            {/* Unreachable branch (change: unreachable-task-strand): a task gated
                on a member of an exclusive group dies for every team that picks a
                different alternative. Advisory ONLY — the shape is legitimate
                branching content and the server now retires the dead branch, so
                this never blocks a save or a launch. */}
            {exclusiveUnlockRisks(activeStage).slice(0, 1).map((risk) => (
              <p key={risk.taskId} className="text-xs text-ink-amber">
                <Icon name="alert" className="w-4 h-4 inline-block align-text-bottom me-1" />{b.exclusiveUnlockRiskWarn(
                  activeStage.tasks.find((t) => t.id === risk.taskId)?.title || risk.taskId,
                  activeStage.tasks.find((t) => t.id === risk.prerequisiteId)?.title || risk.prerequisiteId,
                )}
              </p>
            ))}

            {/* Partial-stage starvation (WO-6): a partial stage that mixes
                locationless + located tasks routes locationless first, so a
                physical station may never be visited. Non-blocking warning. */}
            {partialStageStarvationWarning(activeStage) && (
              <button
                type="button"
                onClick={() => { setEditing(null); setSettingsOpen(true); }}
                className="text-xs text-ink-amber underline decoration-dotted cursor-pointer hover:opacity-80 text-start"
              >
                <Icon name="alert" className="w-4 h-4 inline-block align-text-bottom me-1" />{b.partialStarvationWarn}
              </button>
            )}
            </div>

            <div className="flex-1 min-h-0">
              <TaskCanvas
                tasks={activeStage.tasks}
                activeTaskId={openMission?.stageId === activeStage.id ? openMission.task.id : undefined}
                onSelect={(taskId) => { setSettingsOpen(false); setEditing({ taskId }); }}
                stageId={activeStage.id}
                groupOf={groupOf}
                moveTargets={game.stages
                  .map((s, i) => ({ id: s.id, label: s.title || b.stageLabel(i + 1) }))
                  .filter((s) => s.id !== activeStage.id)}
                onMoveToStage={(taskId, toStageId) => moveTaskToStage(activeStage.id, taskId, toStageId)}
                onDuplicate={(taskId) => duplicateTask(activeStage.id, taskId)}
                onRegenerate={(taskId) => regenerateTask(activeStage.id, taskId)}
                regenNonces={regenNonce}
                onToggleHidden={(taskId) => toggleTaskHidden(activeStage.id, taskId)}
                /* Withheld for the last mission of a stage: a stage with none is a
                   readiness blocker, so the only outcome would be a new error. */
                onDelete={activeStage.tasks.length > 1
                  ? (taskId) => { void removeTask(activeStage.id, taskId); }
                  : undefined}
                /* ADD SITS AT THE END OF THE LIST, NOT BELOW THE CANVAS
                   (change: add-a-mission-follows-the-missions).
 
                   This row used to be a sibling under TaskCanvas, which is
                   `flex-1` — so on a stage with ONE mission it sat 380px below it
                   on an 812px phone. Nearly half the screen between the list and
                   the button that adds to it, with the void reading as the end of
                   the page. Passed as the canvas's own list footer it follows the
                   last mission and scrolls with it, and it still renders on an
                   empty stage (see TaskCanvas's early return).
 
                   `mb-12` on a phone keeps it clear of <ActiveRunBar>, a
                   `fixed … bottom-20 start-4` pill that floats over whatever the
                   canvas's last row happens to be. It only appears while a run is
                   live, and when it does it landed squarely on "add a mission". */
                footer={(
                  <div className="flex gap-2 mt-2.5 mb-12 sm:mb-0">
                    <AddTile label={b.addTask} onClick={() => addTask(activeStage.id)} />
                    <AddTile label={b.fromLibrary} onClick={() => setLibraryFor(activeStage.id)} />
                  </div>
                )}
              />
            </div>
          </>
        )}
        {/* Quick Setup FOCUS MODE scrim (change: quick-setup-wizard). A translucent,
            blurred layer over the canvas, meant to sit UNDER the mission editor,
            which is this div's sibling.
 
            IT SWALLOWED THE FLOW'S OWN "NEXT" (change: quick-setup-one-card). The
            scrim is `absolute inset-0 z-20` inside the canvas column and spans the
            whole canvas area; the editor pane overlaps that area and, from `lg`
            up, carried no z-index at all. With `pointer-events-auto` on the scrim,
            `document.elementFromPoint` on the Quick Setup card's own "הבא" button
            — which renders INSIDE that pane — returned `DIV.rp-qs-scrim`. The
            press advanced the flow roughly one time in three, which reads as an
            app that has stopped responding, not as a stacking bug, and it is a
            large part of why the flow felt broken. The pane now declares
            `lg:relative lg:z-30` (see SlidePanel) so it paints above.
 
            AND the scrim stops eating clicks whenever the editor is open. Blocking
            the dimmed grid is worth something — a half-seen task card behind the
            scrim is not where the creator's attention belongs, and opening a
            different mission mid-flow desyncs the card from the canvas — but it is
            worth much less than a primary button that works two presses out of
            three. While the editor is open the flow's controls live inside it, so
            the scrim goes inert and any stacking surprise costs a stray click on
            the canvas rather than a dead button. With no editor open (the welcome
            card, a game-level step) nothing of ours is over the canvas and the
            block still holds. */}
        {quickSetupFocusMode && (
          <div
            aria-hidden
            // `.rp-qs-scrim` (index.css), not `bg-[--surface-1]/75`: Tailwind
            // cannot apply an opacity modifier to an arbitrary CSS custom
            // property, so that class compiled to no rule and the "scrim" was
            // actually fully transparent (blur only, no tint).
            className={`rp-qs-scrim absolute inset-0 z-20 rounded-xl transition-opacity duration-300 ${
              quickSetupInlineBar ? 'pointer-events-none' : 'pointer-events-auto'}`}
          />
        )}
      </div>

      {libraryFor && (
        <TaskLibrary
          onInsert={(task) => insertFromLibrary(libraryFor, task)}
          onClose={() => setLibraryFor(null)}
        />
      )}

      {/* Stage settings as a slide-in side pane — the same shell as the task
          editor (change: wave-k stage-settings-sidepanel). It and the task editor
          are mutually exclusive (one right-hand pane), so opening it shrinks the
          centre canvas horizontally instead of pushing the task grid down. */}
      {settingsOpen && activeStage && settings && !openMission && (
        <StageSettingsPanel
          key={activeStage.id}
          stage={activeStage}
          settings={settings}
          effectiveGroups={activeEffectiveGroups}
          onUpdateStage={(p) => updateStage(activeStage.id, p)}
          onOpenGroups={() => setGroupsOpen(true)}
          onClose={() => setSettingsOpen(false)}
          // Phone only: the name, the finale toggle and delete moved off the
          // canvas into this pane (change: builder-mobile-simplification). Passing
          // `undefined` at desktop widths is what keeps that section from appearing
          // twice — the canvas still owns them there.
          identity={isMobile ? {
            isLastStage: game.stages[game.stages.length - 1]?.id === activeStage.id,
            canDelete: game.stages.length > 1,
            onDelete: () => { setSettingsOpen(false); void confirmRemoveStage(activeStage); },
          } : undefined}
        />
      )}

      {openMission && editingStage && editingTask && (
        <ContextPanel
          key={editingTask.id}
          task={editingTask}
          gameId={game.id}
          revealAll={revealForTaskId === editingTask.id}
          focus={quickSetupFocus && quickSetupFocus.taskId === editingTask.id ? quickSetupFocus : null}
          siblings={editingStage.tasks}
          gameAnchors={gameAnchors}
          scoringPreset={game.scoringPreset}
          quickSetupStep={quickSetupInlineBar}
          /* Guided only when the flow is pointing at THIS mission. The identity
             comes from the STEP's own resolved target, not from `quickSetupFocus`
             above: that state is written by the navigation effect, which is gated
             on `running`, so it is null for a creator who reloads mid-flow and
             lands on an intro card — the editor was open (the URL carries it) and
             the flow owned it, but the test said otherwise and the full editor
             came back under the card. An editor opened beside a flow aimed at a
             different mission still stays whole.

             EITHER id counts, and both are needed. `quickSetupFocus` alone misses
             the reload case above; the step's target alone misses the frame or two
             between a step advancing and the navigation effect swapping the open
             mission, where the editor still holds the previous one. Together they
             say "this editor belongs to the flow", which is the question being
             asked. */
          guided={quickSetupGuided
            && (quickSetupGuided.taskId === editingTask.id || quickSetupFocus?.taskId === editingTask.id)
            ? quickSetupGuided : null}
          onFlush={(t) => updateStage(editingStage.id, { tasks: editingStage.tasks.map((x) => (x.id === t.id ? t : x)) })}
          /* Returns the replacement rather than committing it — the panel owns the
             open mission's draft and commits through its own change handler. See
             `regenerateTask` for why the two paths are separate. */
          onRegenerate={() => regeneratedTaskForEditor(editingTask)}
          /* The SAME delete the mission card's ⋯ menu runs (change:
             mission-card-actions) — see `removeTask`, which owns the confirm and
             the three stage-level cleanups a delete drags behind it. */
          onRemove={editingStage.tasks.length > 1
            ? () => { void removeTask(editingStage.id, editingTask.id); }
            : undefined}
          onClose={() => setEditing(null)}
        />
      )}

      {/* Grouping editor. One radio group per task ⇒ a task can be in at most one
          group by construction, and the whole editor is keyboard native with no
          drag involved (deliberate: grouping must never depend on a gesture). */}
      {groupsOpen && activeStage && (
        <ExclusiveGroupsModal
          stage={activeStage}
          onAssign={(taskId, groupId, create) => assignTaskGroup(activeStage, taskId, groupId, create)}
          onRemoveGroup={(groupId) => removeExclusiveGroup(activeStage, groupId)}
          onClose={() => setGroupsOpen(false)}
        />
      )}

      {/* The dragged card is rendered OUTSIDE the scroll container, so a windowed
          row that unmounts as the canvas auto-scrolls cannot kill the drag. */}
      <DragOverlay dropAnimation={null}>
        {draggedTask
          ? <div className="w-72 opacity-90 pointer-events-none"><TaskCard task={draggedTask} onClick={() => {}} group={groupOf(draggedTask.id)} /></div>
          : null}
      </DragOverlay>
    </div>
    </DndContext>
      </div>
    </div>
  );
}

// Slide-in context panel (Component 4, change: v2.1-builder-shell-redesign).
// Keeps a LOCAL draft (lib/taskDraft) as the input source so the panel's fields
// stay responsive, but flushes each edit to global state *immediately* so the
// canvas and the undo/redo buttons reflect it in real time. `useHistory` coalesces
// a typing burst into one undo step, and the server save stays debounced via its
// own effect — so live flushing here doesn't spam the backend.
// Hardware-accelerated transform slide-in.
function ContextPanel({ task, onFlush, onClose, onRemove, gameId, siblings, revealAll, focus, quickSetupStep, gameAnchors, guided, onRegenerate, scoringPreset }: {
  task: Task; onFlush: (t: Task) => void; onClose: () => void; onRemove?: () => void; gameId?: string;
  /** The game's scoring preset: step 3 shows only the scoring control it reads (change: mission-editor-value-rows). */
  scoringPreset?: unknown;
  siblings?: Task[];
  // Every PLACED mission of the whole game (change: location-picker-game-anchor):
  // the view an unplaced mission's map opens on. Drilled rather than contexted —
  // it is one optional array on a path `gameId` and `siblings` already take.
  gameAnchors?: readonly { lat: number; lng: number }[];
  // The live הקמה מהירה step, rendered INSIDE this editor while it is full-screen
  // (change: builder-mission-editor-route, design D5). See the note at the render
  // site below for why it stopped being a floating bar.
  quickSetupStep?: ReactNode;
  // Opened from a readiness entry: show that task's validation messages at once.
  revealAll?: boolean;
  // Opened by a הקמה מהירה step (change: quick-setup-wizard): which editor tab owns
  // the target field and which collapsed group it hides in.
  focus?: { tab: TaskEditorTab | null; group: TaskOptInGroup | null; nonce: number } | null;
  // Guided editing (change: quick-setup-guided-editor) — see lib/guidedEditor.
  guided?: { anchor: string | null; onExit: () => void } | null;
  /**
   * Produce a replacement for the open mission, or `null` when the bank has
   * nothing further to offer (change: mission-regenerate). It RETURNS the task
   * instead of committing it, so this panel puts it through its own change
   * handler and keeps its draft and global state in step: the task id survives a
   * regenerate, so this panel is never remounted, and a commit made behind it
   * would be overwritten by its own autosave a moment later.
   */
  onRegenerate?: () => Task | null;
}) {
  const b = useT().builder;
  const [state, setState] = useState<DraftState>(() => initDraft(task));
  /**
   * MOUNTED ALREADY OPEN (change: quick-setup-one-card).
   *
   * This used to start `false` and be flipped by a mount effect, so the panel's
   * VISIBILITY — not just its animation — depended on a second render landing:
   * until the flip, SlidePanel holds it at `max-lg:translate-y-full`, a full
   * viewport below the fold. When that flip did not land, the mission editor, the
   * Quick Setup card inside it and its "next" button were all off-screen with
   * nothing on the page saying why. Measured repeatedly while stepping through
   * the flow: the panel's computed transform read `translateY(604px)` in a 604px
   * viewport, on some remounts and not others.
   *
   * It was `requestAnimationFrame` first (throttled to zero on a tab that is not
   * compositing — the trap `useQuickSetupFocus` documents at length), then a
   * `setTimeout`, which still failed on some remounts. The pattern is the bug:
   * every step of the flow REMOUNTS this component (`key={editingTask.id}`), so a
   * 200 ms entrance was being re-run dozens of times per session and only had to
   * miss once to strand the creator.
   *
   * So the entrance is gone rather than repaired. The panel is open when it is
   * mounted, which is the only state that was ever correct; `shown` stays as
   * SlidePanel's prop because the stage-settings pane and the desktop
   * width-animation still read it, and because a future entrance belongs in CSS —
   * where the resting state is on-screen and an animation that never runs costs
   * nothing.
   */
  const [shown] = useState(true);
  const stateRef = useRef(state);
  stateRef.current = state;



  // Safety flush on unmount — normally a no-op since every edit flushes live, but
  // guards against any edit that hasn't reached global state yet (close or switch).
  useEffect(() => () => {
    if (isDirty(stateRef.current)) onFlush(stateRef.current.draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChange(t: Task) {
    // Update the local draft (keeps inputs responsive) and push to global state
    // immediately so the canvas + undo/redo update live. commit() keeps the draft
    // and committed in sync so the unmount safety flush stays a no-op.
    setState((d) => commit(replaceDraft(d, t)));
    onFlush(t);
  }

  function close() { onClose(); }

  // One handler for both render branches below, so the guided and unguided
  // editors cannot drift about what the action does.
  const regenerate = onRegenerate
    ? () => { const next = onRegenerate(); if (next) handleChange(next); }
    : undefined;

  // Esc closes the panel (flush-on-unmount preserves the draft).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Inline third pane, via the shared SlidePanel shell (change: wave-k
  // stage-settings-sidepanel) — the stage-settings pane reuses the exact same shell
  // so the two disclosures slide/size/collapse identically. The centre canvas
  // (flex-1 min-w-0) yields the space; no separate title bar here (the close control
  // lives in the wizard's tab row, reclaiming ~45px of chrome for the content).
  return (
    <SlidePanel shown={shown} variant="fullscreen" wide={!!guided}>
      {/* הקמה מהירה, rendered IN FLOW at the top of the editor rather than as a
          floating bar over it (change: builder-mission-editor-route, design D5).
          The bar used to be a separate fixed z-50 element claiming the same corner
          as this sheet, and the two negotiated by hand through a `reserveTop` prop
          that cost the editor a third of its height (88dvh → 62dvh) at exactly the
          moment the creator had the most to read. Both earlier attempts are
          recorded in the change: painting the sheet over the bar hid the
          instruction, painting it under hid the editor's own tab row. Neither can
          happen to something that is inside the editor. */}
      {/* GUIDED, ON A WIDE SCREEN, THE INSTRUCTION SITS BESIDE THE WORK — NOT ON TOP
          OF IT (change: guided-uses-the-whole-screen).
 
          Stacked, the card is `shrink-0` above a `flex-1` body, so its height comes
          straight out of the control the step is about. Measured on the map step at
          a 620px window: card 201px, leaving the wizard's scroller 247px, so the
          map block's own `min-h-[280px]` could not be honoured and the map rendered
          202px tall — a strip you cannot place a pin on, which is the whole purpose
          of that step. The pane is 946px wide while guided and the card needs ~320
          of them, so the height was being spent on a column that had width to
          spare.
 
          Beside, the card costs the map NOTHING vertically: same card, same copy,
          same component — only the axis changes, and only from `lg` up, where the
          pane is an inline column. Below `lg` the pane is the whole phone screen
          and stacking is the only thing that fits, which is why this is
          `lg:flex-row` and not a second layout. */}
      {guided ? (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:items-stretch">
          {/* The column is `lg:w-[20rem]` and owns its own height, so the card
              inside it is unbounded and never scrolls (change:
              guided-card-should-not-scroll). `overflow-y-auto` stays on the COLUMN
              as a last resort for a viewport shorter than the instruction itself —
              a container that can scroll is not the same as a card that does. */}
          <div className="shrink-0 lg:w-[20rem] lg:overflow-y-auto flex flex-col">{quickSetupStep}</div>
          <div className="flex-1 min-h-0 p-2.5">
            <TaskWizard task={state.draft} onChange={handleChange} onRegenerate={regenerate} onRemove={onRemove} onDone={close} onClose={close} closeLabel={b.closePanel} gameId={gameId} siblings={siblings} revealAll={revealAll} gameAnchors={gameAnchors} scoringPreset={scoringPreset}
              focusTab={focus?.tab ?? null} focusGroup={focus?.group ?? null} focusNonce={focus?.nonce}
              guided={!!guided} guidedAnchor={guided?.anchor ?? null} onExitGuided={guided?.onExit} />
          </div>
        </div>
      ) : (
        <>
          {quickSetupStep}
          <div className="flex-1 min-h-0 p-2.5">
            <TaskWizard task={state.draft} onChange={handleChange} onRegenerate={regenerate} onRemove={onRemove} onDone={close} onClose={close} closeLabel={b.closePanel} gameId={gameId} siblings={siblings} revealAll={revealAll} gameAnchors={gameAnchors} scoringPreset={scoringPreset}
              focusTab={focus?.tab ?? null} focusGroup={focus?.group ?? null} focusNonce={focus?.nonce}
              /* This branch is the NOT-guided one, so these are constants — the
                 optional chains that used to be here narrowed to `never`. */
              guided={false} guidedAnchor={null} onExitGuided={undefined} />
          </div>
          {/* gameId flows Builder → ContextPanel → TaskWizard for the media upload path */}
        </>
      )}
    </SlidePanel>
  );
}

// Shared slide-in side-pane shell (change: wave-k stage-settings-sidepanel).
// Extracted from the task editor so the stage-settings pane presents identically:
// a width-clipping <aside> that grows from 0 (no sibling reflow, the centre canvas
// yields), holding a fixed-width panel that slides in via transform. From lg up it
// is an inline pane; below lg it becomes a full-height sheet pinned to the inline
// end (a hard 500px pane would otherwise be pushed off a phone screen). The caller
// owns `shown` so it can drive the mount slide-in. The `!` widths win over the
// inline style, which only drives the lg open/close animation.
//
// `variant` (change: builder-mission-editor-route):
//
//   'sheet'      — today's behaviour, and what StageSettingsPanel still uses.
//                  Below `lg` a BOTTOM sheet at a definite `h-[88dvh]`.
//   'fullscreen' — the mission editor. Below `lg` it takes the whole viewport.
//
// The mission editor went full-screen to end a negotiation, not to gain a little
// room. It used to give up a third of its height (88dvh → 62dvh, the deleted
// `reserveTop` prop) whenever the floating הקמה מהירה bar was up, because the bar
// was a separate fixed z-50 element claiming the same corner as this sheet's z-40.
// Both ways of resolving that by paint order failed and are recorded in the change:
// over the bar hid the instruction, under it hid the editor's own tab row. The
// instruction now renders INSIDE the editor (see ContextPanel), so there is nothing
// left to negotiate and no height to surrender.
//
// What the bottom-sheet shape was protecting still holds and is NOT lost by going
// full-screen: the panel is a flex column whose BODY is the only scroller and whose
// footer (`הבא`, save, delete) is pinned, so the primary action stays above the
// keyboard. A top-anchored panel with a `100dvh`-era height was what pushed that
// footer under the keyboard originally; here the height is the viewport itself, and
// `interactive-widget=resizes-content` (index.html) makes the viewport actually
// shrink when the keyboard opens.
//
// The height stays DEFINITE rather than a max, in both variants: the column inside
// needs a constraining parent, and `h-full` against an `h-auto` parent resolves to
// `auto` — which is how the body once grew instead of scrolling and dropped the
// footer 360px below the sheet.
//
// `env(safe-area-inset-*)`: an installed PWA draws under the notch. play-web learned
// this and has `.rp-safe-t`; creator-web has no equivalent, and a full-screen surface
// is the first thing here that reaches the physical top edge, so the insets are
// applied directly.
/**
 * How wide the inline pane is, from `lg` up (change: guided-uses-the-whole-screen).
 *
 * Declared ONCE. It used to be the same expression typed out in three places, under
 * a comment claiming the copies "cannot drift" — which is a hope, not a mechanism.
 *
 * `PANEL_W` is the ordinary pane: narrow on purpose, because the canvas behind it is
 * live and is what the creator is going back to.
 *
 * `PANEL_W_GUIDED` is the pane while Quick Setup is driving. There the canvas behind
 * is covered by the focus scrim and is INERT — it is not context you can use, it is
 * dead space, and at a 1266px viewport it was two thirds of the screen. The creator's
 * words: the map should get that room. So the pane takes it and every step benefits,
 * not only the map one — the sequence editor, the media picker and the quiz choices
 * are all cramped in 500px for the same reason.
 *
 * Widening the ONE pane rather than moving the map out into the canvas area is
 * deliberate: a map that renders in two different containers is two mount points and
 * two lifecycles for one MapLibre instance, and this repo has paid for that shape
 * before. `20rem` of canvas is left showing so "where am I" still has an answer.
 * Below `lg` neither value is used — `max-lg:!w-full` makes the pane full-screen.
 */
const PANEL_W = 'min(500px, calc(100vw - 1.5rem))';
const PANEL_W_GUIDED = 'min(1000px, calc(100vw - 20rem))';

function SlidePanel({ shown, children, variant = 'sheet', wide = false }: {
  shown: boolean; children: ReactNode; variant?: 'sheet' | 'fullscreen';
  /** Quick Setup is driving: take the room the inert canvas is wasting. */
  wide?: boolean;
}) {
  const full = variant === 'fullscreen';
  const width = wide ? PANEL_W_GUIDED : PANEL_W;
  return (
    <aside
      // `lg:relative lg:z-30` is load-bearing, not decoration (change:
      // quick-setup-one-card). Below `lg` this aside is `fixed … z-40`, which is
      // already above the Quick Setup focus scrim; from `lg` up it was an INLINE
      // pane with no z-index at all, while the scrim — its sibling, inside the
      // canvas column — is `absolute inset-0 z-20`. The scrim spans the whole
      // canvas area, this pane overlaps it, and `auto` loses to `20`, so on a
      // desktop the scrim painted OVER the mission editor. The scrim also carries
      // `pointer-events-auto` by design (it blocks the dimmed grid behind it), so
      // it swallowed clicks aimed at the editor — including the Quick Setup card's
      // own "next", which renders INSIDE this pane. `document.elementFromPoint` on
      // that button returned `DIV.rp-qs-scrim`. The symptom was a flow whose
      // primary button worked about one press in three, which reads as an app that
      // has stopped responding rather than as a stacking bug. The scrim's own
      // comment already said it must never cover the editor; this is what makes
      // that true.
      className={`shrink-0 self-stretch h-full overflow-hidden transition-[width] duration-200 ease-out lg:relative lg:z-30
        max-lg:fixed max-lg:inset-x-0 max-lg:z-40 max-lg:!w-full max-lg:p-0 max-lg:shadow-soft
        ${full
          ? 'max-lg:inset-y-0 max-lg:h-[100dvh]'
          : 'max-lg:bottom-0 max-lg:top-auto max-lg:h-[88dvh]'}`}
      style={{ width: shown ? width : 0 }}
    >
      <div
        style={{
          willChange: 'transform',
          width,
          // Full-screen is the only surface in this console that reaches the
          // device's physical top and bottom edges, so it is the only one that has
          // to know about the notch and the home indicator. Inline rather than a
          // Tailwind class because `env()` is not expressible as one.
          ...(full ? {
            paddingTop: 'env(safe-area-inset-top, 0px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          } : {}),
        }}
        className={`h-full flex flex-col rounded-xl border border-[--rp-border] bg-[--surface-1] overflow-hidden
          max-lg:!w-full max-lg:h-full transition-transform duration-200 ease-out
          ${full
            ? 'max-lg:rounded-none max-lg:border-0'
            : 'max-lg:rounded-b-none max-lg:rounded-t-2xl max-lg:border-b-0'}
          ${shown ? 'translate-x-0 max-lg:translate-y-0' : 'translate-x-full max-lg:translate-x-0 max-lg:translate-y-full'}`}
      >
        {children}
      </div>
    </aside>
  );
}

// Stage settings, in the SAME slide-in shell as the task editor (change: wave-k
// stage-settings-sidepanel). Opened by the ⚙ pill; Esc closes it, mirroring the
// task editor. Holds every advanced control (completion count, timed release,
// exclusive groups entry, chapter story) — each offered only when it applies to
// this stage. Presentation only; all state still flows through `onUpdateStage`.
function StageSettingsPanel({ stage, settings, effectiveGroups, onUpdateStage, onOpenGroups, onClose, identity }: {
  stage: Stage;
  settings: StageSettingsState;
  effectiveGroups: string[][];
  onUpdateStage: (p: Partial<Stage>) => void;
  onOpenGroups: () => void;
  onClose: () => void;
  /** Present at phone width only: the stage's name, finale flag and delete, which
   *  the canvas no longer shows there (change: builder-mobile-simplification). */
  identity?: { isLastStage: boolean; canDelete: boolean; onDelete: () => void };
}) {
  const b = useT().builder;
  // Playable only — see the note on the Builder's own `m` above.
  const m = playableTasks(stage).length;
  // What the stage can actually YIELD (change: stage-winnability). Exclusive groups
  // are alternatives, so three pairs yield three completions, never six — the
  // control must not offer a value the game can never satisfy.
  const ceiling = maxCompletableTasks(stage);
  const req = stage.requiredTaskCount ?? m;
  // Mounted already open — see the note on the task editor's `shown`.
  const [shown] = useState(true);



  // Esc closes the pane, matching the task editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <SlidePanel shown={shown}>
      <div className="flex-1 min-h-0 p-2.5 flex flex-col">
        {/* Header: gear, title and close ✕ in one compact row, like the wizard's tab row. */}
        <div className="flex items-center gap-1.5 pb-2 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Icon name="gear" className="w-5 h-5" />
            <span className="text-sm font-semibold text-[--ink-1] truncate">{b.stageSettings}</span>
          </div>
          <button onClick={onClose} aria-label={b.closePanel}
            className={`${TAP_TARGET} shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] text-lg leading-none`}>
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pe-0.5 space-y-3.5">
          {/* Phone: the stage's own name, first — it is the thing a creator opens
              this pane to change most often, and it is the one control the canvas
              gave up. Same `onUpdateStage` path as before, so the field is still a
              plain live edit feeding the Builder's autosave. */}
          {identity && (
            <SettingRow icon="tag" title={b.stageTitlePlaceholder}>
              <Input
                value={stage.title}
                onChange={(e) => onUpdateStage({ title: e.target.value })}
                placeholder={b.stageTitlePlaceholder}
                aria-label={b.stageTitlePlaceholder}
                dir="auto"
              />
              {identity.isLastStage && (
                <label title={b.finalStageHint} className="mt-2 flex items-center gap-2 min-h-[44px] text-xs text-[--ink-2]">
                  <input
                    type="checkbox"
                    checked={!!stage.isFinal}
                    onChange={(e) => onUpdateStage({ isFinal: e.target.checked })}
                  />
                  {b.finalLabel}
                </label>
              )}
              {identity.isLastStage && <p className="text-xs text-[--ink-3] mt-0.5">{b.finalStageHint}</p>}
            </SettingRow>
          )}

          <p className="text-xs text-[--ink-3]">{b.stageSettingsIntro}</p>

          {/* Task completion — how many of the pool a team must finish */}
          {settings.requiredApplies && (
            <SettingRow icon="checkCircle" title={b.settingCompletionTitle}>
              <div className="flex items-center flex-wrap gap-1.5 text-start">
                <span>{b.completionLead}</span>
                <Select
                  className="w-auto py-1"
                  value={String(req)}
                  aria-label={b.settingCompletionTitle}
                  onChange={(e) => {
                    const n = parseInt(e.target.value);
                    onUpdateStage({ requiredTaskCount: n >= ceiling ? undefined : n });
                  }}
                >
                  {Array.from({ length: ceiling }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                  {/* A value saved BEFORE the cap existed stays visible rather than
                      the control silently jumping to a number nobody chose. It is
                      disabled, and the warning below offers the correction. */}
                  {req > ceiling && <option value={req} disabled>{req}</option>}
                </Select>
                <span>{b.completionOf(m)}{req < m ? b.completionRouted : b.completionAll}</span>
              </div>
              {/* Stage winnability (change: stage-winnability): say WHY the choices
                  stop below the task count, so the cap reads as a rule and not a bug. */}
              {ceiling < m && (
                <p className="mt-1 text-xs text-[--ink-3]">{b.completionCappedByGroups(ceiling, m)}</p>
              )}
              {req > ceiling && (
                <p className="mt-1 text-xs text-ink-amber">
                  <Icon name="alert" className="w-4 h-4 inline-block align-text-bottom me-1" />{b.completionStoredUnreachable(req, ceiling)}{' '}
                  <button
                    type="button"
                    className="underline hover:text-[--ink-1]"
                    onClick={() => onUpdateStage({ requiredTaskCount: ceiling >= m ? undefined : ceiling })}
                  >{b.completionFixToCeiling(ceiling)}</button>
                </p>
              )}
            </SettingRow>
          )}

          {/* Timed release — when this later stage opens */}
          {settings.releaseApplies && (
            <SettingRow icon="alarm" title={b.settingReleaseTitle} hint={b.releaseAfterUnit}>
              <div className="flex items-center flex-wrap gap-1.5 text-start">
                <span>{b.releaseLead}</span>
                <Input
                  type="number"
                  min={0}
                  className="w-16 py-1"
                  value={stage.releaseAfterMinutes ?? ''}
                  placeholder="0"
                  aria-label={b.releaseAfterUnit}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    onUpdateStage({ releaseAfterMinutes: Number.isFinite(n) && n > 0 ? n : undefined });
                  }}
                />
                <span>{b.releaseUnitShort}</span>
              </div>
            </SettingRow>
          )}

          {/* Alternative tasks — the exclusive-group editor lives in its own focused
              modal; here we show the current groups and a clear way in. The task
              cards carry the colourblind-safe letter badges. */}
          {settings.groupsApply && (
            <SettingRow icon="shuffle" title={b.settingGroupsTitle} hint={b.exclusiveHint}>
              <div className="flex flex-wrap items-center gap-2">
                {effectiveGroups.map((members, gi) => {
                  const letter = b.exclusiveGroupLetter(gi);
                  const st = GROUP_STYLES[gi % GROUP_STYLES.length];
                  return (
                    <span
                      key={letter}
                      title={b.exclusiveChipAria(letter, members.length)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[--rp-border] ps-1 pe-2 py-0.5"
                    >
                      <span className={`inline-flex items-center justify-center w-[18px] h-[18px] rounded border text-[12px] font-bold leading-none ${st.badge}`}>{letter}</span>
                      <span className="tabular-nums">{b.taskCount(members.length)}</span>
                    </span>
                  );
                })}
                {effectiveGroups.length === 0 && <span className="text-[--ink-4]">{b.exclusiveNoGroups}</span>}
                <button
                  type="button"
                  className="rounded-full border border-rp-fire/40 bg-rp-fire/10 text-ink-fire px-2.5 py-0.5 hover:bg-rp-fire/15 transition-colors"
                  onClick={onOpenGroups}
                >{b.exclusiveOpenEditor}</button>
              </div>
            </SettingRow>
          )}

          {/* Chapter story — the existing sub-disclosure. */}
          <StageStory stage={stage} onChange={(n) => onUpdateStage({ narrative: n })} />

          {/* Phone: delete, LAST and clearly separated. It used to be a bare red ✕
              beside the stage's own title field on the canvas — a destructive
              action one mis-tap from a text input, wearing no label. It still goes
              through `confirmRemoveStage`, which names what it will take. */}
          {identity?.canDelete && (
            <div className="pt-1 border-t border-[--rp-border]">
              <button
                type="button"
                onClick={identity.onDelete}
                className="mt-2.5 w-full min-h-[44px] rounded-lg border border-rp-alert/40 text-ink-alert text-sm font-medium hover:bg-rp-alert/10 transition-colors"
              >
                {b.deleteStage}
              </button>
            </div>
          )}
        </div>
      </div>
    </SlidePanel>
  );
}

// ── Step 3: Preview ──
function StepPreview({ game }: { game: Game }) {
  const b = useT().builder;
  // This tab answers "what IS this game", so it counts and times only what will
  // be played (change: mission-card-actions).
  const taskCount = game.stages.reduce((s, st) => s + playableTasks(st).length, 0);
  const estMin = game.stages.flatMap((s) => playableTasks(s)).reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
  const modeLabel: Record<GameMode, string> = { individual: b.modeIndividual, team: b.modeTeam };
  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-xl font-bold" dir="auto">{game.title || b.untitledGame}</h2>
        <p className="text-[--ink-2] text-sm" dir="auto">{game.description}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge>{modeLabel[game.mode]}</Badge>
        <Badge color="green">{b.presetLabels[game.scoringPreset].name}</Badge>
        <Badge>{b.badgeStages(game.stages.length)}</Badge>
        <Badge>{b.badgeTasks(taskCount)}</Badge>
        <Badge>{b.badgeMinutes(estMin)}</Badge>
      </div>
      <ol className="space-y-2">
        {game.stages.map((s, i) => (
          <li key={s.id} className="flex items-center gap-3">
            <span className="w-6 h-6 rounded-full bg-rp-fire/15 text-ink-fire text-xs flex items-center justify-center">{i + 1}</span>
            <span className="text-sm text-[--ink-2]" dir="auto">{s.title}</span>
            <span className="text-xs text-[--ink-3]">
              {b.taskCount(playableTasks(s).length)}{playableTasks(s).length > 1 ? b.routedSuffix : ''}
              {s.isFinal ? ` · ${b.finalTag}` : ''}
            </span>
          </li>
        ))}
      </ol>

      {/* No map when no mission has a location (overnight UX 15.12): a satellite
          map of the whole country was the Preview of a game played from home, and
          the MapLibre chunk is not even fetched for it now. */}
      {routeStops(game.stages, '').length > 0 ? (
        <div>
          <Label>{b.routePreview}</Label>
          <Suspense fallback={<MapSkeleton className="h-64" />}>
            <RoutePreviewMap stages={game.stages} className="h-64" />
          </Suspense>
        </div>
      ) : (
        <p data-testid="preview-no-route" className="flex items-center gap-2 rounded-lg border border-[--rp-border] bg-[--surface-2] px-3 py-2.5 text-sm text-[--ink-2]">
          <Icon name="map" className="w-4 h-4 shrink-0 text-[--ink-3]" aria-hidden />
          {b.noRouteLocationless}
        </p>
      )}

      <p className="text-xs text-[--ink-3]">{b.previewLaunchNote}</p>
    </Card>
  );
}
