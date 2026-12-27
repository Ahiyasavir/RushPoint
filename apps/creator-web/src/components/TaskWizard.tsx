// 3-step task wizard for the slide-in context panel
// (change: v2.1-builder-shell-redesign). Progressive disclosure replaces the old
// flat scroll form. Fully localized (he/en via useT) and compacted so each step
// fits the panel without scrolling.
//
// Step order is Details -> Interaction -> Placement (change:
// builder-first-task-flow): naming is the first thing asked and the only forward
// gate, placement is last and never blocks. Validation messages are withheld
// until the creator dirties the field group they concern or presses the finish
// control, so a brand new task is never greeted by its own errors.
import { useEffect, useRef, useState, type ReactNode, type ChangeEvent, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Task, TaskStep, TaskType, TaskMedia } from '@rushpoint/shared';
import {
  normalizeTriggerMode, parseYouTubeId, youTubeEmbedUrl,
  validateOrderItems, ORDER_ITEMS_MIN, ORDER_ITEMS_MAX,
  validateSurveyChoices, SURVEY_CHOICES_MIN, SURVEY_CHOICES_MAX,
  locationLeakWarnings,
  // video-submission-task: the SAME range verdict the server's save guard reads.
  VIDEO_DURATION_LIMITS, videoDurationProblem,
} from '@rushpoint/shared';
import { Button, Input, Label, Textarea } from './ui';
import { TAP_CLUSTER, TAP_INLINE, TAP_TARGET, TAP_TEXT } from '../lib/interaction';
import { dialog } from './dialog';
import { useModalDismiss } from '../hooks/useModalDismiss';
import { uploadTaskMedia, ingestTaskMediaFromUrl } from '../services/firebase';
import { useT } from './LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import { OverflowMenu } from './OverflowMenu';
import LocationStep from './LocationStep';
import QuizChoicesEditor from './QuizChoicesEditor';
import { BuilderIcon, TRIGGER_ICON_NAME, TYPE_ICON_NAME } from './builderIcons';
import {
  type WizardStep, type WizardStepKey, WIZARD_STEP_ORDER,
  stepKeyAt, stepIndexOf, canGoNext, canGoBack, taskPlacementState, isTaskInteractionValid,
} from '../lib/wizardLogic';
// Step 3's settings rows and which one is open (change: mission-editor-value-rows).
import { type OptInGroupKey, defaultActiveGroups, openOnly } from '../lib/taskOptInGroups';
import MissionSettingsRows from './MissionSettingsRows';
import {
  type RevealState, type ValidationField,
  initialRevealState, markTouched, shouldReveal, nextFinishAction, taskRevealBlockers,
} from '../lib/taskValidationGating';
import OutcomesEditor from './OutcomesEditor';
import SentenceFill from './SentenceFill';
import { hasOpenSlots, extractSlotValues, fillTemplate, generateCode } from '../lib/sentenceForm';
import { enableOutcomes, disableOutcomes } from '../lib/outcomeEditor';
import {
  type TaskSample, type SampleOverwriteField, applySample, samplesForType, sampleWouldOverwrite,
} from '../lib/taskTemplates';
// The 2-option location picker's pure decisions (change: task-location-mode-consolidation).
import {
  type LocationChoice, TIGHT_PRESET_M, DEFAULT_RADIUS_M, CHOICE_ICON_MODE,
  radiusBelowFloor, enforcedRadiusM,
  locationChoiceOf, skipsGpsCheck, locationChoicePatch, radiusPatch, skipGpsPatch,
} from '../lib/locationPicker';
// הקמה מהירה, guided mode (change: quick-setup-guided-editor): what this editor
// shows while the flow is driving it. The decisions are all THERE; here we obey.
import {
  guidedEditorView, guidedLocationView, GUIDED_BODY_CLASS, GUIDED_KEEP_CLASS,
} from '../lib/guidedEditor';
import { Icon } from './Icon';
import { typePickerGroups } from '../lib/typePickerGroups';
import { ICON_PATHS } from '@rushpoint/shared';
import { isAcceptedTaskMedia } from '../lib/mediaAccept';

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export default function TaskWizard({
  task, onChange, onRemove, onDone, onClose, closeLabel, gameId, siblings, revealAll,
  focusTab, focusGroup, focusNonce, guided, guidedAnchor, onExitGuided, gameAnchors, onRegenerate, scoringPreset, bare,
}: {
  /**
   * Guided, inside the full-screen setup flow (change: setup-flow-full-screen): the flow already says
   * which mission this is and owns the way out, so the editor drops its own context strip and shows
   * only the one control it was pointed at.
   */
  bare?: boolean;
  /** The game's scoring preset: decides which scoring control step 3 shows (change: mission-editor-value-rows). */
  scoringPreset?: unknown;
  task: Task; onChange: (t: Task) => void; onRemove?: () => void; onDone: () => void;
  /**
   * Swap this mission for the closest one in the bank (change: mission-regenerate).
   * Offered here as well as on the card, because the editor is where a creator is
   * looking when they decide they do not want this mission.
   */
  onRegenerate?: () => void;
  onClose: () => void; closeLabel: string; gameId?: string;
  // The other tasks of the SAME stage (change: unlockable-tasks) — the
  // prerequisite multi-select offers exactly these, so cross-stage/unknown ids
  // can't even be authored from the UI.
  siblings?: Task[];
  // Set when the editor was opened by following a readiness entry that names this
  // task: the creator arrived by clicking the statement of the problem, so the
  // form must not be silent (change: builder-first-task-flow).
  revealAll?: boolean;
  // הקמה מהירה / Quick Setup (change: quick-setup-wizard): a step that targets a
  // field in THIS mission says which tab owns it and which collapsed group it
  // hides in. Both are decided by lib/quickSetup's table, never here — this editor
  // only obeys. `focusNonce` (not the values) is the trigger, so activating the
  // same step twice navigates twice.
  focusTab?: 'location' | 'details' | 'execution' | null;
  focusGroup?: OptInGroupKey | 'locationAdvanced' | null;
  focusNonce?: number;
  // GUIDED MODE (change: quick-setup-guided-editor). True while הקמה מהירה is on
  // screen: the editor then answers ONE question — the control `guidedAnchor`
  // names — and everything the template already decided (which kind of mission
  // this is, its samples, the tab strip, delete, the editor's own next/back) is
  // withheld until the creator leaves the flow. `onExitGuided` IS that exit, and
  // it is offered inside the strip so "I want to change something else" is never
  // a dead end. Every unknown falls back to the full editor — see lib/guidedEditor.
  guided?: boolean;
  guidedAnchor?: string | null;
  onExitGuided?: () => void;
  // Every PLACED mission of the WHOLE game (change: location-picker-game-anchor)
  // — not `siblings`, which is this stage only, and a creator's second mission is
  // routinely in a different stage from the first. Decides the view the map opens
  // on when THIS mission has no pin yet, so mission two starts on mission one's
  // street instead of on a zoom-8 view of the country.
  gameAnchors?: readonly { lat: number; lng: number }[];
}) {
  const t = useT();
  const b = t.builder;
  // Phone width: the step tabs collapse to their numerals except the active one
  // (change: builder-mobile-simplification). Declared with the other top-level
  // hooks, above every conditional in this component.
  const isMobile = useIsMobile();
  const [step, setStep] = useState<WizardStep>(1);
  // Next on a mission with no name answers instead of going dead (change: blank-start-clarity).
  const [nameAsked, setNameAsked] = useState(false);
  // Which validation messages may be shown. Lives here and resets on mount (the
  // panel is keyed by task id), because the persistent, game wide record of what
  // is broken is the readiness surface, not this editor.
  const [reveal, setReveal] = useState<RevealState>(() => initialRevealState({ revealAll }));
  // Re-opening the SAME task from a readiness entry does not remount the panel,
  // so honour a late revealAll too.
  useEffect(() => { if (revealAll) setReveal((s) => (s.revealAll ? s : { ...s, revealAll: true })); }, [revealAll]);
  const touch = (f: ValidationField) => setReveal((s) => markTouched(s, f));
  const revealed = (f: ValidationField) => shouldReveal(reveal, f);
  const set = (p: Partial<Task>) => onChange({ ...task, ...p });
  const setSmart = (p: Record<string, unknown>) =>
    onChange({ ...task, smart: { enabled: true, verificationType: task.smart?.verificationType ?? 'code_verification', ...task.smart, ...p } });

  // Which optional field GROUPS are mounted (change:
  // task-editor-progressive-disclosure, revised by
  // builder-nondestructive-disclosure). Held here rather than in the step body so
  // the state survives hopping between steps. Every group mounts COLLAPSED; a
  // populated one advertises itself through its chip's count badge rather than by
  // unfolding — see lib/taskOptInGroups.
  const [active, setActive] = useState<Record<OptInGroupKey, boolean>>(() => defaultActiveGroups(task));
  // At most one settings row open at a time (lib/taskOptInGroups `openOnly`); toggling writes
  // nothing to the task (change: mission-editor-value-rows).
  const toggle = (k: OptInGroupKey) => setActive((a) => openOnly(a, k));
  const groups = { active, toggle };

  // The Location step's own collapsed panel (radius / skip-GPS / hide-location +
  // its clue) — lifted up from LocationStepBody so Quick Setup can open it the
  // same way it opens an execution-tab chip. Not part of `active`/`OptInGroupKey`:
  // those drive the execution tab's chip row, and this panel has no chip at all.
  const [locAdvOpen, setLocAdvOpen] = useState(false);

  // Quick Setup deep navigation. Opening the group is what makes a field that
  // lives behind a chip reachable at all; the scroll + focus + ring is done by the
  // Builder's useQuickSetupFocus against the `data-qs-field` anchors below, which
  // retries for a few frames precisely so it can wait for this tab switch.
  useEffect(() => {
    if (!focusNonce) return;
    if (focusTab) setStep(stepIndexOf(focusTab) as WizardStep);
    // Set, not just opened: a step that does NOT target the Advanced panel (e.g.
    // the map pin, right after a step that DID) must actively CLOSE it, or it is
    // left covering the map from the previous step — the panel has no idea a
    // later step no longer needs it, since nothing else in this flow ever closes
    // it again once opened.
    setLocAdvOpen(focusGroup === 'locationAdvanced');
    if (focusGroup && focusGroup !== 'locationAdvanced') setActive({ ...defaultActiveGroups(task), [focusGroup]: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce]);

  // What this editor renders right now. Every branch below reads `view`; nothing
  // below re-derives "are we guided?" for itself.
  const view = guidedEditorView({ guided, anchor: guidedAnchor });

  // ── Guided isolation (change: quick-setup-guided-editor) ────────────────────
  // Find the section that HOLDS the current step's control, mark it, and only
  // THEN let the hiding rule apply to its siblings. Survivor first is the whole
  // safety argument: the CSS is scoped to `.rp-guided`, which is added last, so a
  // control that never appears leaves the editor untouched rather than empty.
  //
  // A DOM query rather than a prop threaded through every section: the anchors
  // already exist (they are what Quick Setup's focus ring aims at) and there are
  // two dozen of them spread across three step bodies and a dozen sub-components.
  // Wrapping each one by hand would mean a new field silently opting OUT of
  // isolation, which is the failure this codebase keeps re-learning; here a field
  // with no anchor simply isolates nothing. Same retry budget and the same
  // tolerance as `useQuickSetupFocus` in QuickSetup.tsx, and for the same reason:
  // the tab switch above lands a render or two later.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const clear = (): void => {
      root.querySelectorAll(`.${GUIDED_BODY_CLASS}`).forEach((el) => el.classList.remove(GUIDED_BODY_CLASS));
      root.querySelectorAll(`.${GUIDED_KEEP_CLASS}`).forEach((el) => el.classList.remove(GUIDED_KEEP_CLASS));
    };
    clear();
    const anchor = view.isolateAnchor;
    if (!anchor) return undefined;
    let poll: number | undefined;
    const deadline = performance.now() + 3000;
    const apply = (): void => {
      const target = root.querySelector(`[data-qs-field="${CSS.escape(anchor)}"]`);
      if (!target) {
        if (performance.now() < deadline) poll = window.setTimeout(apply, 60);
        return;
      }
      const body = target.closest('[data-qs-body]');
      // No list to isolate within, or the anchor IS the whole list (the location
      // step marks its own root `coordinates`): there is nothing to subtract, and
      // subtracting nothing is the correct answer, not a retry.
      if (!body || body === target) return;
      let keeper: Element = target;
      while (keeper.parentElement && keeper.parentElement !== body) keeper = keeper.parentElement;
      if (keeper.parentElement !== body) return;
      keeper.classList.add(GUIDED_KEEP_CLASS);
      body.classList.add(GUIDED_BODY_CLASS);
    };
    poll = window.setTimeout(apply, 0);
    return () => {
      if (poll) window.clearTimeout(poll);
      clear();
    };
    // `step` and `task.type` both change WHICH sections exist, so the marks have
    // to be recomputed; `focusNonce` re-runs it when the same step is re-activated.
  }, [view.isolateAnchor, step, task.type, focusNonce]);

  // Each step body derives the location state it needs for itself: the Location
  // step reasons in the creator's two choices (lib/locationPicker), the
  // interaction step in "does this task have a GPS gate" (for the pause-clock
  // warning). Nothing at this level needs either, so nothing is computed here.

  const STEP_LABEL: Record<WizardStepKey, string> = {
    location: b.stepLocation, details: b.stepDetails, execution: b.stepExecution,
  };
  const STEP_SHORT: Record<WizardStepKey, string> = {
    location: b.stepLocationShort, details: b.stepDetailsShort, execution: b.stepExecutionShort,
  };
  const stepKey = stepKeyAt(step);
  const lastStep = WIZARD_STEP_ORDER.length;
  // The reveal-gated messages this task would show. The finish control reveals
  // them once and then closes; it is never disabled.
  const blockers = taskRevealBlockers(task);
  const next = () => {
    if (canGoNext(stepKey, task)) { setStep((s) => (s + 1) as WizardStep); return; }
    setNameAsked(true);
    rootRef.current?.querySelector<HTMLInputElement>('[data-qs-field="title"]')?.focus();
  };
  const finish = () => {
    if (nextFinishAction(reveal, blockers) === 'reveal') {
      setReveal((s) => blockers.reduce((acc, f) => markTouched(acc, f), s));
      // Every reveal-gated message lives on the interaction step, so landing
      // there IS landing on the first offender.
      setStep(stepIndexOf('execution') as WizardStep);
      return;
    }
    onDone();
  };

  return (
    <div className="flex flex-col h-full min-h-0" ref={rootRef}>
      {/* Step tabs (single line) + close — one compact row, no separate title bar.
          On a phone only the ACTIVE step spells its name (change:
          builder-mobile-simplification): three equal thirds of a 390px row left
          each label ~70px, so the third step read "…ביצוע ותו" — a truncated tab is
          a tab that has stopped naming anything. The other two collapse to their
          number, which is what the row was already using as their primary mark,
          and the active one takes the space they give up. */}
      {/* Skipped entirely in guided mode. Hiding the tabs and the ⋯ menu left this
          row holding a single unlabelled ✕ against 44px of empty width — a stray
          glyph on its own line, above a header that was about to draw its own
          box. The close control moves INTO that header instead, which is also
          where it stops being nameless. */}
      {!view.showContextStrip && (
      <div className="flex items-center gap-1.5 pb-2 shrink-0">
        {/* Hidden in guided mode: the flow chooses the tab, so a tab strip is
            three controls that can only take the creator away from the one thing
            they were just asked for. The guided header below takes its place. */}
        {view.showTabs ? (
        <div role="tablist" className="flex gap-1.5 flex-1 min-w-0">
        {/* Tabs and bodies both read WIZARD_STEP_ORDER, so a tab and the body
            under it can never disagree. */}
        {WIZARD_STEP_ORDER.map((key, i) => {
          const s = (i + 1) as WizardStep;
          const active = s === step; const done = s < step;
            // On a phone every tab keeps a SHORT word (change: overnight-ux-2026-12-15):
            // collapsing the others to a bare number, or to a bare ✓ once done, left two
            // boxes that named nothing. One word each fits a 390px row; the full name
            // stays in the accessible name.
            const shortName = isMobile;
            return (
            <button key={key} role="tab" aria-selected={active} onClick={() => setStep(s)}
              aria-label={shortName ? STEP_LABEL[key] : undefined}
              className={`min-w-0 min-h-[44px] rounded-lg border px-2 py-1.5 flex items-center justify-center gap-1.5 transition-colors flex-1 ${
                active ? 'border-rp-fire bg-rp-fire/10 text-ink-fire'
                  : done ? 'border-rp-go/40 text-ink-go' : 'border-[--rp-border] text-[--ink-3] hover:bg-[--surface-2]'}`}>
              <span className="text-[12px] font-semibold shrink-0" aria-hidden={done || undefined}>{done ? '✓' : s}</span>
              <span className="text-[12px] font-medium truncate">{shortName ? STEP_SHORT[key] : STEP_LABEL[key]}</span>
            </button>
          );
        })}
        </div>
        ) : <span className="flex-1 min-w-0" />}
        {/* Destructive and meta actions live HERE, away from the navigation row
            (change: builder-mobile-simplification) — the same move the stage's
            ✕ made into its settings pane. Rendered only when the task can be
            deleted at all (the stage's last mission cannot), so a menu never
            opens onto nothing. */}
        {(onRemove || onRegenerate) && view.showTaskMenu && (
          <div className="shrink-0">
            <OverflowMenu
              label="⋯" // i18n-ignore universal overflow glyph, named by ariaLabel
              ariaLabel={b.taskMoreMenuAria}
              triggerClassName="w-11 h-11 justify-center rounded-lg text-lg leading-none text-[--ink-3]"
            >
              {/* Regenerate sits ABOVE delete and outside its danger styling: it is
                  the repeatable action, delete is the terminal one, and a menu that
                  puts them side by side in the same colour invites the wrong press
                  (change: mission-regenerate). */}
              {onRegenerate && (
                <button
                  role="menuitem"
                  onClick={onRegenerate}
                  className="w-full text-start px-3 py-2.5 text-[13px] text-[--ink-1] rounded-lg hover:bg-[--surface-2] transition-colors"
                >
                  {b.regenerateTask}
                </button>
              )}
              {onRemove && (
                <button
                  role="menuitem"
                  onClick={onRemove}
                  className="w-full text-start px-3 py-2.5 text-[13px] text-ink-alert rounded-lg hover:bg-rp-alert/10 transition-colors"
                >
                  {b.deleteTask}
                </button>
              )}
            </OverflowMenu>
          </div>
        )}
        <button onClick={onClose} aria-label={closeLabel}
          className={`${TAP_TARGET} shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] text-lg leading-none`}>
          ✕
        </button>
      </div>
      )}

      {/* ── The guided header (change: quick-setup-guided-editor) ───────────────
          While the flow is driving, this REPLACES the editor's tab row. It is one
          line, and it answers only what the card above it does not:

            • WHAT KIND of mission this is — read-only by design. The kind is the
              template's decision and no Quick Setup step can target `task.type`
              (it is not in QUICK_SETUP_FIELDS), so offering the picker here would
              be offering to undo work nobody asked about. It is LABELLED rather
              than left as a bare chip: an unlabelled chip beside a title looks
              exactly like the pickable chips two steps away, and a creator who
              taps it and gets nothing has been told the screen is broken.
            • the way OUT, because "hidden until you leave the flow" is only fair
              if leaving is one tap;
            • the editor's own close, moved here from the tab row — hiding the tabs
              and the ⋯ menu left that row holding a single unlabelled ✕ against
              44px of empty width.

          It does NOT name the mission. It used to, with the mission's summary
          under it, and then the step card directly above grew the same two lines
          when the flow's two cards were merged into one (change:
          quick-setup-one-card) — so the mission was being named twice, an inch
          apart. The card is the one that says it, because that is the message the
          creator is meant to read. */}
      {view.showContextStrip && !bare && (
        <div role="group" aria-label={b.guidedGroupAria} className="shrink-0 mb-2.5 pb-1.5 flex items-center gap-2 border-b border-[--rp-border]">
          <span className="inline-flex items-center gap-1.5 min-w-0 rounded-full bg-[--surface-2] border border-[--rp-border] ps-2 pe-2.5 py-1 text-[13px] text-[--ink-2]">
            <span className="text-[--ink-3] shrink-0">{b.guidedTypeLabel}</span>
            <BuilderIcon name={TYPE_ICON_NAME[task.type]} className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium text-[--ink-1] truncate">{typeMetaOf(b)[task.type].label}</span>
          </span>
          {onExitGuided && (
            /* A REAL 44px target (lib/interaction's lesson, applied here by hand):
               styled down to inline text this is line-height tall, and it is the
               only door out of guided mode inside the editor. Given a border rather
               than an underline for the same reason the chip is labelled — it is
               the one thing on this row that DOES something. */
            <button
              type="button"
              onClick={onExitGuided}
              className="ms-auto shrink-0 min-h-[44px] px-2.5 rounded-lg border border-[--rp-border] text-[13px] text-[--ink-2] hover:text-[--ink-1] hover:bg-[--surface-2] transition-colors"
            >
              {b.guidedEditEverything}
            </button>
          )}
          <button onClick={onClose} aria-label={closeLabel}
            className={`${TAP_TARGET} shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] text-lg leading-none${onExitGuided ? '' : ' ms-auto'}`}>
            ✕
          </button>
        </div>
      )}

      {/* Step body. Pure flexbox column (no height:100% hops) so step 1's map can
          grow to fill; the other steps scroll only inside themselves if ever
          needed. */}
      <div className="flex-1 min-h-0 pe-0.5 flex flex-col">
        {/* The location step is one tall control, not a list of sections, so the
            `[data-qs-body]` rule cannot reach inside it — `guidedLocationView` is
            its own subtraction. */}
        {stepKey === 'location' && <LocationStepBody task={task} set={set} b={b} advOpen={locAdvOpen} setAdvOpen={setLocAdvOpen} gameAnchors={gameAnchors}
          guided={guidedLocationView({ guided, anchor: view.isolateAnchor, choice: locationChoiceOf(task) })} />}
        {/* `overscroll-contain` on each step body (change: creator-mobile-mechanics):
            this editor is a bottom sheet on a phone, sitting over a Builder that
            is itself a stack of scrollers. Without containment, reaching the end
            of a step hands the gesture straight to whatever is behind the sheet,
            which reads as the sheet sticking while the page rubber-bands under
            it. The two gallery modals already do this; the Builder's own
            containers never got it. */}
        {/* `data-qs-body` marks the LIST guided isolation subtracts within — the
            direct children of these wrappers are the sections a step can keep. */}
        {stepKey === 'details' && <div data-qs-body className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2"><DetailsStepBody task={task} set={set} b={b} replace={onChange} gameId={gameId} showTypePicker={view.showTypePicker} nameAsked={nameAsked} /></div>}
        {stepKey === 'execution' && <div data-qs-body className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2"><ExecutionStepBody task={task} set={set} setSmart={setSmart} replace={onChange} b={b} groups={groups} revealed={revealed} touch={touch} siblings={siblings} preset={scoringPreset} /></div>}
      </div>

      {/* Footer. The "this task cannot be completed" line is a response to an
          edit or to a finish attempt, never a greeting on a brand new task. */}
      {stepKey === 'execution' && !isTaskInteractionValid(task) && blockers.some(revealed) && (
        <p className="text-[13px] text-ink-fire leading-snug pt-1 shrink-0">{b.interactionIncomplete}</p>
      )}
      {/* Footer: NAVIGATION ONLY, and exactly one primary (change:
          builder-mobile-simplification). It used to carry four controls — back,
          a bare red "delete mission" link, next AND done — of which two were
          near-duplicates and one was destructive. On a phone that is four targets
          in a 44px row, with the delete sitting between the two the thumb is
          actually aiming for.
          • Delete moved to the ⋯ menu in the header, and now asks first.
          • "Done" is gone from steps 1 and 2. It closed the sheet, which is
            exactly what the header's ✕ does, so the creator was being asked to
            choose between two buttons with the same outcome and no way to tell
            them apart. It stays as the LAST step's primary, where it is the real
            end of the flow and still runs the blocker reveal.
          Leaving early from any step is unchanged: ✕ (and Esc) close, and the
          draft is flushed on unmount. The persistent record of what is still
          broken is the readiness surface, not this footer. */}
      {/* Hidden in guided mode: the flow owns "what next" and shows its own bar in
          this very sheet, so a second next/done pair here is two primaries with
          different meanings a step apart. ✕ still closes the editor. */}
      {view.showFooterNav && (
      <div className="flex items-center gap-2 pt-2 shrink-0 border-t border-[--rp-border] mt-2">
        {canGoBack(step) ? (
          <Button variant="ghost" onClick={() => setStep((s) => (s - 1) as WizardStep)}>
            {/* A drawn arrow that turns with the page direction: in Hebrew "back" points
                right and "next" points left. A typed ← / → never turned. */}
            <span className="inline-flex items-center gap-1.5"><Icon name="arrowUp" className="w-4 h-4 shrink-0 -rotate-90 rtl:rotate-90" />{b.back}</span>
          </Button>
        ) : <span />}
        <div className="ms-auto flex items-center gap-2">
          {step < lastStep ? (
            <Button onClick={next}>
              <span className="inline-flex items-center gap-1.5">{b.next}<Icon name="arrowUp" className="w-4 h-4 shrink-0 rotate-90 rtl:-rotate-90" /></span>
            </Button>
          ) : (
            /* Never disabled: the first press reveals every unrevealed blocker and
               keeps the editor open (landing on the offending step), the next
               closes. */
            <Button onClick={finish}>{b.done}</Button>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

type B = ReturnType<typeof useT>['builder'];

// A stored mission can lack `coordinates` altogether (an imported or legacy game):
// the location step read `.lat` off undefined and crashed the whole Builder to the
// error screen. (0,0) is the codebase's "unplaced" sentinel (lib/mapAnchor).
const UNPLACED_COORDS = { lat: 0, lng: 0 } as const;

// Opt-in group state, owned by the wizard and shared with step 3.
type Groups = {
  active: Record<OptInGroupKey, boolean>;
  toggle: (k: OptInGroupKey) => void;
};

// ── The modular opt-in primitive (change: task-editor-progressive-disclosure) ──
// Deliberately NOT the ui-kit `Advanced` accordion. An accordion is one trigger
// over one panel, so folding every optional field behind it just relocates the
// wall of controls one click away. Here each group is either a small CHIP or the
// real fields with their own Remove control, so a creator only ever sees the
// groups they asked for.
//
// A group is mounted on load whenever it already holds content
// (lib/taskOptInGroups) — an authored hint is never hidden behind a chip.
function OptInChip({ label, count, onClick, b }: {
  label: string; count: number; onClick: () => void; b: B;
}) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border border-[--rp-border] px-3 py-1.5 text-[12px] text-[--ink-2] hover:bg-[--surface-2] hover:text-[--ink-1] transition-colors">
      <span aria-hidden className="text-[--ink-3]">+</span>
      <span>{label}</span>
      {count > 0 && (
        <span className="rounded-full bg-rp-fire/10 text-ink-fire px-1.5 py-px text-[12px]">{b.sectionSetCount(count)}</span>
      )}
    </button>
  );
}

// An opted-in group: a titled block whose control folds it back to a chip.
// The control HIDES ONLY — it never clears the fields (change:
// builder-nondestructive-disclosure). Whatever is set here survives the fold and
// keeps showing on the chip's count badge, so a creator can put a section away
// without losing what they typed. Styling is neutral, not `hover:text-neon-red`:
// a danger colour on a non-destructive control is the same lie in reverse.
function OptInGroup({ title, onHide, hideLabel, children }: {
  title: string; onHide: () => void; hideLabel: string; children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-[--rp-border] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[--ink-3] uppercase tracking-wider">{title}</span>
        <button type="button" onClick={onHide} aria-label={hideLabel} title={hideLabel}
          className={`${TAP_INLINE} shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] leading-none`}>
          ✕
        </button>
      </div>
      {children}
    </div>
  );
}

// "Hide location" + its clue (change: hidden-location-task), lifted out of the old
// `rules` section so it can live inside the Location step's Advanced panel — it
// only ever applied to a located task (types/index.ts: "layers on any located
// task"), so it belongs beside the control that governs location, not three
// sections away.
//
// Guard: a hidden spot with no GPS check could never be verified as found, so the
// control is withheld (with a reason) while "skip the GPS check" is on rather than
// offering a combination that produces an unfindable task.
// ⚠ This is a CLIENT-ONLY rule. `checkHiddenLocationTask` (packages/shared/src/geo.ts)
// encodes it, but nothing under `functions/src` calls it — only test-hidden-location.ts
// does. A direct `updateGame` call CAN still persist hidden + instant today. Do not
// describe this as server-enforced until a save/launch door actually calls it.
function HideLocationField({ task, set, b }: { task: Task; set: (p: Partial<Task>) => void; b: B }) {
  if (skipsGpsCheck(task)) {
    return <p className="text-[13px] text-[--ink-3] leading-snug">{b.locHideNeedsGps}</p>;
  }
  return (
    <div>
      <label className="flex items-start gap-2 cursor-pointer" data-qs-field="locationHidden">
        <input type="checkbox" className="mt-0.5" checked={!!task.hideLocation}
          onChange={(e) => set(e.target.checked
            ? { hideLocation: true }
            : { hideLocation: undefined, locationClue: undefined, locationClueHe: undefined })} />
        <span>
          <span className="text-[13px] font-medium text-[--ink-1]">{b.hideLocation}</span>
          <span className="block text-[13px] text-[--ink-3] leading-snug">{b.hideLocationDesc}</span>
        </span>
      </label>
      {task.hideLocation && (
        <div className="mt-1.5">
          <Label dense>{b.locationClueField}</Label>
          <Textarea dense data-qs-field="locationClue" value={task.locationClue ?? ''} onChange={(e) => set({ locationClue: e.target.value })}
            placeholder={b.locationCluePlaceholder} rows={2} dir="auto" />
          {taskPlacementState(task) === 'unplaced' ? (
            // A hidden task is still a located task — the placement step's
            // "not placed yet" state and the readiness surface are what
            // guarantee real coordinates exist before the run launches.
            <p className="text-[13px] text-ink-fire mt-1">{b.hideLocationNeedsCoords}</p>
          ) : !task.locationClue?.trim() && (
            <p className="text-[13px] text-[--ink-3] mt-1">{b.hideLocationNeedsClue}</p>
          )}
          {/* Leak guard (change: hidden-location-leak-guard): title/description
              still ship to players, so warn if they name the place. Advisory only. */}
          {(() => {
            const leaks = locationLeakWarnings(task);
            if (leaks.length === 0) return null;
            return (
              <p className="text-[13px] text-ink-fire mt-1">
                {leaks.length === 2 ? b.hideLocationLeakBoth
                  : leaks[0] === 'title' ? b.hideLocationLeakTitle
                  : b.hideLocationLeakDesc}
              </p>
            );
          })()}
        </div>
      )}
    </div>
  );
}

// ── Step 1: Location ──
// TWO top-level choices only (change: task-location-mode-consolidation):
// Anywhere / Specific location. Every technical control — the radius number,
// "skip the GPS check" and "hide location" — lives in ONE Advanced panel nested
// under Specific location, so a creator who touches nothing still gets today's
// 40 m arrival check. The four stored `TriggerMode` values are unchanged: see
// lib/locationPicker for why 'instant' stays a LOCATED task rather than being
// folded into 'anywhere'.
function LocationStepBody({ task, set, b, advOpen, setAdvOpen, gameAnchors, guided }: {
  task: Task; set: (p: Partial<Task>) => void; b: B;
  // What a הקמה מהירה step leaves on screen here (change:
  // quick-setup-guided-editor). DISPLAY only — the stored placement is untouched,
  // and both flags are true whenever the flow is not driving this step.
  guided?: { showModeChooser: boolean; showAdvanced: boolean };
  /** See TaskWizard's prop of the same name. */
  gameAnchors?: readonly { lat: number; lng: number }[];
  // Lifted to TaskWizard (change: quick-setup-mobile-visibility) so a הקמה מהירה
  // step targeting the radius / skip-GPS / hide-location clue can open this panel
  // the same way a step targets an execution-tab chip.
  advOpen: boolean; setAdvOpen: (fn: (o: boolean) => boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  // Escape closes the expanded map. Only while it IS expanded — this component
  // renders the inline map the rest of the time.
  useModalDismiss(() => setExpanded(false), undefined, expanded);
  const choice = locationChoiceOf(task);
  const CHOICES: { choice: LocationChoice; label: string; sub: string; desc: string }[] = [
    { choice: 'anywhere', label: b.locAnywhere, sub: b.locAnywhereSub, desc: b.locAnywhereDesc },
    { choice: 'specific', label: b.locSpecific, sub: b.locSpecificSub, desc: b.locSpecificDesc },
  ];
  // Escape closes the advanced dialog. Bound while it is open only, so the wizard's
  // own Escape handling is untouched the rest of the time.
  useEffect(() => {
    if (!advOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAdvOpen(() => false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advOpen, setAdvOpen]);
  const showModeChooser = guided?.showModeChooser !== false;
  const showAdvanced = guided?.showAdvanced !== false;
  const radius = task.geofenceRadiusMeters ?? DEFAULT_RADIUS_M;
  const skipGps = skipsGpsCheck(task);
  const onChange = (lat: number, lng: number) => set({ coordinates: { lat, lng } });
  return (
    // `overflow-y-auto` is the SAFETY VALVE for the map's min-height floor, not the
    // layout strategy: on any normal panel everything fits and no scrollbar appears.
    // It only engages on a viewport too short for a usable map, where scrolling to a
    // real map beats staring at a clipped one.
    <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto overscroll-contain" data-qs-field="coordinates">
      {showModeChooser && (
      <div className="shrink-0">
        <Label>{b.fireQuestion}</Label>
        {/* ── The answers, a partition, and the settings tile ───────────────────
            Third revision, and the two failures before it are why this shape is
            what it is. It began as a card INSIDE this row, which read as a third
            answer to "where can this be done?" (d4be1fd measured it: same height,
            same border, same icon-over-label). The fix demoted it to a small
            underlined link, which cured that and made it invisible - Ahiya could
            not find the settings at all.

            So it is back in the row at full size, with a literal PARTITION between
            it and the answers, which is what he asked for. The line is the whole
            argument: the two choices live to one side of it and are a closed set,
            and what is past it is plainly not a member of that set. The tile is
            also a different SHAPE (a fixed square, not a flexing half) and carries
            sliders rather than the pin/globe vocabulary.

            And it no longer opens an accordion. An accordion pushed the map down
            and put the settings in a 45%-tall scroll box, which is how the radius
            note ended up wrapping to three lines. It opens its own dialog now:
            nothing moves, and the settings get a full-width surface. */}
        <div className="flex items-stretch gap-2 mt-1.5">
          {/* `min-w-0` lets the two answers SHRINK. Without it a grid column refuses
              to go below its content width, so on a narrow panel the pair stayed wide
              and pushed the settings tile into the margin (reported: "they are too
              wide and then advanced options goes into the edge"). The tile beside
              them is `shrink-0`, so it keeps its size and the answers give up the
              space instead - which is the right way round, because the tile is
              already the smallest thing in the row. */}
          <div className="grid grid-cols-2 gap-2 flex-1 min-w-0 [&>button]:min-w-0">
            {CHOICES.map((c) => {
              const active = choice === c.choice;
              return (
                <button key={c.choice} type="button" onClick={() => set(locationChoicePatch(task, c.choice))}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 py-4 px-2 transition-colors ${
                    active
                      ? 'border-rp-fire bg-rp-fire/10 text-ink-fire shadow-soft'
                      : 'border-[--rp-border] text-[--ink-2] hover:bg-[--surface-2] hover:border-[--ink-3]'}`}>
                  <BuilderIcon name={TRIGGER_ICON_NAME[CHOICE_ICON_MODE[c.choice]]} className="w-7 h-7" />
                  <span className="text-[14px] font-semibold leading-tight text-center">{c.label}</span>
                  <span className="text-[13px] leading-tight text-center opacity-70">{c.sub}</span>
                </button>
              );
            })}
          </div>

          {showAdvanced && choice === 'specific' && (
            <>
              {/* THE PARTITION. Not decoration - it is the thing that stops the
                  tile beside it being read as a third answer. */}
              <div aria-hidden className="w-px self-stretch bg-[--rp-border]" />
              <button
                type="button"
                onClick={() => setAdvOpen(() => true)}
                title={b.locAdvanced}
                aria-haspopup="dialog"
                data-qs-field="locationAdvanced"
                className="shrink-0 w-[76px] flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed
                  border-[--rp-border] bg-[--surface-2] text-[--ink-2] py-4 px-1.5 transition-colors
                  hover:border-[--ink-3] hover:bg-[--surface-3] hover:text-[--ink-1]"
              >
                <BuilderIcon name="tune" className="w-6 h-6" />
                <span className="text-[12px] font-semibold leading-tight text-center">{b.locAdvancedShort}</span>
              </button>
            </>
          )}
        </div>
        <p className="text-[13px] text-[--ink-3] leading-snug mt-1.5">
          {choice === 'anywhere' ? b.locAnywhereDesc : b.locSpecificDesc}
        </p>
      </div>
      )}

      {/* ── Advanced settings, in their OWN window ─────────────────────────────
          It used to be an accordion in the flow. Two costs, both reported: opening
          it shoved the map down the screen, and it squeezed the settings into a
          45%-tall scroll box - which is why the radius explanation wrapped onto
          three lines. Ahiya: "I cannot stand this scrolling and accordion, it
          complicates things too much ... I want a real window of its own."

          A dialog answers both at once: nothing in the step moves, and the content
          gets a full-width surface where the prose fits on one or two lines. It is
          portalled to the body so `fixed inset-0` resolves against the VIEWPORT and
          not against the wizard's own scroll container. */}
      {showAdvanced && choice === 'specific' && advOpen && createPortal(
        // The backdrop is deliberately NOT click-to-dismiss: that needs an onClick on a
        // non-interactive div, and scripts/test-creator-a11y-scan.ts holds a baseline for
        // those which "ratchets DOWN only - never raise it". Closing is covered three ways
        // that are all real controls: the labelled ✕, the Done button, and Escape.
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={b.locAdvanced}
            className="w-full max-w-lg max-h-[85vh] overflow-y-auto overscroll-contain rounded-xl
              border border-[--rp-border] bg-[--surface-1] shadow-2xl"
          >
            <div className="flex items-start gap-3 px-4 pt-4 pb-2">
              <div className="min-w-0 text-start">
                <h2 className="text-sm font-semibold text-[--ink-1]">{b.locAdvanced}</h2>
                <p className="mt-1 text-xs text-[--ink-3]">{b.locAdvancedHint}</p>
              </div>
              <button
                type="button"
                onClick={() => setAdvOpen(() => false)}
                aria-label={b.exclusiveClose}
                title={b.exclusiveClose}
                className={`${TAP_TARGET} ms-auto -me-2 shrink-0 rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2]`}
              >✕</button>
            </div>
            <div className="px-4 pb-4 space-y-4">
              <div>
                <Label dense>{b.locRadiusLabel}</Label>
                <div className="flex items-center gap-1.5 flex-wrap" data-qs-field="geofenceRadiusMeters">
                  <Input dense type="number" min={1} className="w-24" value={radius}
                    onChange={(e) => set(radiusPatch(task, Math.max(1, parseInt(e.target.value) || DEFAULT_RADIUS_M)))} />
                  <span className="text-[13px] text-[--ink-3]">{b.metersShort}</span>
                  {/* The two old top-level buttons, demoted to one-tap presets. */}
                  <div className="flex gap-1 ms-auto">
                    <Button variant="ghost" className="text-[13px] px-2 py-1"
                      onClick={() => set(radiusPatch(task, TIGHT_PRESET_M))}>{b.locRadiusPresetTight({ m: TIGHT_PRESET_M })}</Button>
                    <Button variant="ghost" className="text-[13px] px-2 py-1"
                      onClick={() => set(radiusPatch(task, DEFAULT_RADIUS_M))}>{b.locRadiusPresetDefault}</Button>
                  </div>
                </div>
                <p className="text-[13px] text-[--ink-3] leading-snug mt-1">{b.locRadiusHelp}</p>
                {/* A radius under the floor is not a stricter mission, it is one the
                    server cannot honour literally. Say what will actually happen,
                    rather than letting a creator discover it by failing to check in
                    at their own mission. */}
                {radiusBelowFloor(radius) && (
                  <p className="text-[13px] text-[--ink-3] leading-snug mt-1">
                    {b.locRadiusFloorNote({ m: enforcedRadiusM(radius) })}
                  </p>
                )}
              </div>

              <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" className="mt-0.5" checked={skipGps}
                  onChange={(e) => set(skipGpsPatch(task, e.target.checked))} />
                <span>
                  <span className="text-[13px] font-medium text-[--ink-1]">{b.locSkipGps}</span>
                  <span className="block text-[13px] text-[--ink-3] leading-snug">{b.locSkipGpsDesc}</span>
                </span>
              </label>

              {/* Hide location moved here from the old, disconnected `rules`
                  section: it only ever applied to a located task. */}
              <HideLocationField task={task} set={set} b={b} />

              <div className="pt-1">
                <Button onClick={() => setAdvOpen(() => false)}>{b.done}</Button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* "Not placed yet" (change: builder-first-task-flow). A located task that
          still carries the {0,0} sentinel says so plainly, in the same calm
          informational register the mode explanation uses. Deliberately NOT the
          rp-fire error styling: at this point in the flow it is an unfinished step,
          not a mistake. The launch refusal lives on the readiness surface.

          ONE LINE, and no body copy: the explanatory paragraph turned this into a
          card that covered the map when it was floated there, and stole three lines
          when it sat in flow. The title states the situation and the button acts on
          it, which is all this moment needs. */}
      {choice === 'specific' && taskPlacementState(task) === 'unplaced' && (
        <div className="shrink-0 flex items-center gap-2 rounded-lg bg-[--surface-2] px-2.5 py-1.5">
          <Icon name="pin" className="w-3.5 h-3.5" />
          <p className="text-[13px] text-[--ink-2] min-w-0 flex-1 truncate">{b.notPlacedTitle}</p>
          <Button variant="ghost" className="text-[13px] shrink-0 px-2 py-0.5" onClick={() => setExpanded(true)}>{b.notPlacedAction}</Button>
        </div>
      )}

      {/* The map shows for EVERY Specific location task, including one that skips
          the GPS check — such a task still has a pin and is still routed to, which
          is exactly why 'instant' lives on this side of the picker.

          The map is the ONLY flex-1 element here, and the single control floating on
          it is "enlarge" — deliberately one, at a corner. The previous revision put a
          settings chip and a multi-line "not placed" card on top of the map too, and
          on a map this size that hid the very thing the step exists for. */}
      {/* min-h floor: `flex-1` alone let the map shrink to whatever was left after
          the question, the two choice buttons and LocationPicker's own search row —
          on a short panel that was a ~200px strip nobody can place a pin on. A map
          below this size is not a smaller map, it is a broken control, so it holds
          280px and the step scrolls in the rare case that does not fit. Everything
          else on this step was already cut to earn this space. */}
      {choice === 'specific' ? (
        <div className="flex-1 min-h-[max(320px,min(52dvh,440px))] flex flex-col relative">
          {/* Handed to the MAP rather than positioned here (change:
              builder-ux-round-2). This wrapper spans LocationPicker's search row AND
              the coordinates field below the tiles, so anchoring to it put the
              button on the search button (top) and then on the coordinates input
              (bottom) — two bugs from the same wrong assumption. `cornerControl`
              places it in the map's own coordinate space, beside MapModeToggle. */}
          {/* `cooperativeGestures`: a wheel scroll over this map now scrolls the
              PANEL, and zooms only with ctrl/⌘ held. This map lives inside a
              scrolling step, so it used to swallow every scroll aimed at bringing
              the rest of itself into view — the creator's "super uncomfortable"
              (change: quick-setup-one-card). Which makes the enlarge control the
              real answer to "let me see all of it", so it stops being a 28px
              translucent glyph. */}
          <LocationStep coordinates={task.coordinates ?? UNPLACED_COORDS} onChange={onChange} fill anchors={gameAnchors} cooperativeGestures
            cornerControl={(
              /* A LABELLED, opaque, 44px control. It was a `w-7 h-7` ⛶ on a
                 `bg-[--surface-1]/90` wash over map tiles: 28px against the house
                 minimum of 44 (lib/interaction), no text, and an icon that reads as
                 a decoration at that size over a busy topo map. The creator's
                 verdict was that it is "almost invisible" — and it is the control
                 that answers their other complaint, so it has to be findable. */
              <button type="button" onClick={() => setExpanded(true)}
                title={b.enlargeMap}
                className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl border border-[--rp-border] bg-[--surface-1] text-[13px] font-medium text-[--ink-1] hover:bg-[--surface-2] shadow-soft">
                <Icon name="expand" className="w-4 h-4" />
                <span>{b.enlargeMap}</span>
              </button>
            )} />
        </div>
      ) : (
        <p className="text-xs text-[--ink-3] bg-[--surface-2] rounded-lg px-3 py-2 shrink-0">
          {b.anywhereInfo}
        </p>
      )}

      {/* Rendered via a portal to document.body: an ancestor's `transform`
          (the sliding panel) would otherwise trap this `position: fixed` modal. */}
      {expanded && choice === 'specific' && createPortal(
        <div role="dialog" aria-modal="true" aria-label={b.mapModalTitle} className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4 sm:p-8" onClick={() => setExpanded(false)}>
          <div className="bg-[--surface-1] rounded-2xl border border-[--rp-border] shadow-soft w-[92vw] h-[86vh] max-w-5xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-2.5 shrink-0 border-b border-[--rp-border]">
              <span className="font-medium text-sm text-[--ink-1]">{b.mapModalTitle}</span>
              <button onClick={() => setExpanded(false)} aria-label={b.closePanel}
                className={`${TAP_TARGET} rounded-lg text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] text-lg leading-none`}>✕</button>
            </div>
            <div className="flex-1 min-h-0 p-3 flex flex-col">
              <LocationStep coordinates={task.coordinates ?? UNPLACED_COORDS} onChange={onChange} fill anchors={gameAnchors} />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// ── Quiz grading mode (change: quiz-ordering) ──
// One grading mode per quiz task: classic (choices / typed answers) OR ordering
// (players arrange 3 to 10 items). Switching modes clears the OTHER mode's
// fields behind a confirm, so a task can never carry both answer keys at once
// (updateGame rejects the mix server-side).
function QuizModeSection({ task, set, b, revealed, touch }: {
  task: Task; set: (p: Partial<Task>) => void; b: B;
  revealed: (f: ValidationField) => boolean; touch: (f: ValidationField) => void;
}) {
  const [ordering, setOrdering] = useState(!!task.orderItems && task.orderItems.length > 0);

  const switchMode = async (toOrdering: boolean) => {
    if (toOrdering === ordering) return;
    const losing = toOrdering
      ? (task.choices?.length ?? 0) > 0 || (task.answers?.length ?? 0) > 0
      : (task.orderItems?.length ?? 0) > 0;
    if (losing && !(await dialog.confirm(b.orderingModeSwitchConfirm))) return;
    setOrdering(toOrdering);
    set(toOrdering ? { choices: undefined, answers: undefined } : { orderItems: undefined });
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1.5" role="tablist">
        {([false, true] as const).map((mode) => (
          <button key={String(mode)} role="tab" aria-selected={ordering === mode}
            onClick={() => void switchMode(mode)}
            className={`flex-1 rounded-lg border py-1.5 text-xs transition-colors ${
              ordering === mode
                ? 'border-rp-fire bg-rp-fire/10 text-ink-fire font-medium'
                : 'border-[--rp-border] text-[--ink-3] hover:bg-[--surface-2]'}`}>
            {mode ? b.quizModeOrdering : b.quizModeChoices}
          </button>
        ))}
      </div>
      {ordering
        ? <OrderingItemsEditor task={task} set={set} b={b}
            revealError={revealed('quizOrdering')} onTouch={() => touch('quizOrdering')} />
        : <QuizChoicesEditor task={task} onChange={(p) => set(p)}
            revealError={revealed('quizChoices')} onTouch={() => touch('quizChoices')} />}
    </div>
  );
}

// Ordering list editor: rows are local UI state (a cleared field never vanishes
// mid-typing); only a VALID cleaned list (3 to 10 distinct non-empty items, in
// the authored = correct order) is pushed up as `orderItems` — an invalid
// transient state pushes undefined so the debounced auto-save (updateGame
// validates server-side) is never wedged, and the Done gate stays closed.
function OrderingItemsEditor({ task, set, b, revealError, onTouch }: {
  task: Task; set: (p: Partial<Task>) => void; b: B; revealError: boolean; onTouch: () => void;
}) {
  const [rows, setRows] = useState<{ id: string; text: string }[]>(() => {
    const initial = (task.orderItems ?? []).map((text) => ({ id: uuid(), text }));
    while (initial.length < ORDER_ITEMS_MIN) initial.push({ id: uuid(), text: '' });
    return initial;
  });

  const apply = (next: { id: string; text: string }[]) => {
    // The creator engaged with the item list, so its message may speak from now
    // on. The auto padded empty rows above never trigger this.
    onTouch();
    setRows(next);
    const clean = next.map((r) => r.text).filter((t2) => t2.trim() !== '');
    if (clean.length >= ORDER_ITEMS_MIN && validateOrderItems(clean) === null) {
      set({ orderItems: clean, choices: undefined, answers: undefined });
    } else {
      set({ orderItems: undefined, choices: undefined, answers: undefined });
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    apply(next);
  };

  const clean = rows.map((r) => r.text).filter((t2) => t2.trim() !== '');
  const error = !revealError
    ? null
    : clean.length < ORDER_ITEMS_MIN || clean.length > ORDER_ITEMS_MAX
      ? b.orderingCountError
      : validateOrderItems(clean) !== null
        ? b.orderingDuplicateError
        : null;

  return (
    <div className="space-y-1.5">
      <Label dense>{b.orderingItemsLead}</Label>
      <div className="space-y-1">
        {rows.map((row, i) => (
          <div key={row.id} className="flex items-center gap-2">
            <span className="text-[13px] text-[--ink-3] w-4 text-end shrink-0">{i + 1}.</span>
            <Input dense value={row.text} dir="auto" className="flex-1 min-w-0"
              onChange={(e) => apply(rows.map((r) => (r.id === row.id ? { ...r, text: e.target.value } : r)))} />
            <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${b.mediaMoveUp} ${i + 1}`}
              className={`${TAP_CLUSTER} text-[--ink-3] hover:text-[--ink-1] disabled:opacity-30 shrink-0 rounded hover:bg-[--surface-2] disabled:hover:bg-transparent text-xs`}>↑</button>
            <button onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`${b.mediaMoveDown} ${i + 1}`}
              className={`${TAP_CLUSTER} text-[--ink-3] hover:text-[--ink-1] disabled:opacity-30 shrink-0 rounded hover:bg-[--surface-2] disabled:hover:bg-transparent text-xs`}>↓</button>
            <button onClick={() => apply(rows.filter((r) => r.id !== row.id))} disabled={rows.length <= 1}
              aria-label={`${b.deleteTask} ${i + 1}`}
              className={`${TAP_CLUSTER} text-neon-red shrink-0 rounded hover:bg-neon-red/10 disabled:opacity-30 disabled:hover:bg-transparent text-xs`}>✕</button>
          </div>
        ))}
      </div>
      <Button variant="ghost" className="text-xs" disabled={rows.length >= ORDER_ITEMS_MAX}
        onClick={() => apply([...rows, { id: uuid(), text: '' }])}>
        + {b.orderingAddItem}
      </Button>
      <span className="text-[13px] text-[--ink-3] ms-2">{clean.length}/{ORDER_ITEMS_MAX}</span>
      {error && <p className="text-[13px] text-ink-amber">{error}</p>}
    </div>
  );
}

// ── Survey (change: survey-tasks) — optional choices editor ──
// A survey has NO right answer. Leaving the list empty makes it a FREE-TEXT
// survey; adding 2–8 options makes it a single-pick poll. Rows are local UI
// state; only a VALID 2–8 non-empty list is pushed as `surveyChoices` (an
// invalid/partial transient state pushes undefined ⇒ free-text, mirroring the
// ordering editor and the server-side validateSurveyChoices gate).
function SurveyChoicesSection({ task, set, b, revealError, touch }: {
  task: Task; set: (p: Partial<Task>) => void; b: B; revealError: boolean; touch: () => void;
}) {
  const [choices, setChoices] = useState(!!task.surveyChoices && task.surveyChoices.length > 0);
  const [rows, setRows] = useState<{ id: string; text: string }[]>(() => {
    const initial = (task.surveyChoices ?? []).map((text) => ({ id: uuid(), text }));
    while (initial.length < SURVEY_CHOICES_MIN) initial.push({ id: uuid(), text: '' });
    return initial;
  });

  const apply = (next: { id: string; text: string }[]) => {
    touch();
    setRows(next);
    const clean = next.map((r) => r.text.trim()).filter((t2) => t2 !== '');
    set({ surveyChoices: validateSurveyChoices(clean) === null ? clean : undefined });
  };

  const clean = rows.map((r) => r.text.trim()).filter((t2) => t2 !== '');
  const error = choices ? validateSurveyChoices(clean) : null;

  return (
    <div className="space-y-2">
      <p className="text-[13px] text-[--ink-3] leading-snug">{b.surveyLead}</p>
      <div className="flex gap-1.5" role="tablist">
        {([false, true] as const).map((mode) => (
          <button key={String(mode)} role="tab" aria-selected={choices === mode}
            onClick={() => {
              setChoices(mode);
              if (!mode) set({ surveyChoices: undefined });
              else apply(rows);
            }}
            className={`flex-1 rounded-lg border py-1.5 text-xs transition-colors ${
              choices === mode
                ? 'border-rp-fire bg-rp-fire/10 text-ink-fire font-medium'
                : 'border-[--rp-border] text-[--ink-3] hover:bg-[--surface-2]'}`}>
            {mode ? b.surveyModeChoices : b.surveyModeText}
          </button>
        ))}
      </div>
      {choices && (
        <div className="space-y-1.5">
          <Label dense>{b.surveyChoicesLead}</Label>
          <div className="space-y-1">
            {rows.map((row, i) => (
              <div key={row.id} className="flex items-center gap-1.5">
                <span className="text-[13px] text-[--ink-3] w-4 text-end shrink-0">{i + 1}.</span>
                <Input dense value={row.text} dir="auto" className="flex-1 min-w-0"
                  placeholder={b.surveyChoicePlaceholder(i + 1)}
                  onChange={(e) => apply(rows.map((r) => (r.id === row.id ? { ...r, text: e.target.value } : r)))} />
                <button onClick={() => apply(rows.filter((r) => r.id !== row.id))} disabled={rows.length <= SURVEY_CHOICES_MIN}
                  aria-label={`${b.deleteTask} ${i + 1}`}
                  className={`${TAP_INLINE} text-neon-red shrink-0 rounded hover:bg-neon-red/10 disabled:opacity-30 disabled:hover:bg-transparent text-xs`}>✕</button>
              </div>
            ))}
          </div>
          <Button variant="ghost" className="text-xs" disabled={rows.length >= SURVEY_CHOICES_MAX}
            onClick={() => apply([...rows, { id: uuid(), text: '' }])}>
            + {b.surveyAddChoice}
          </Button>
          <span className="text-[13px] text-[--ink-3] ms-2">{clean.length}/{SURVEY_CHOICES_MAX}</span>
          {error && revealError && <p className="text-[13px] text-ink-amber">{b.surveyChoicesError}</p>}
        </div>
      )}
    </div>
  );
}

// The nine task types' label + one-line description, read by both the picker
// (step 2) and the "nothing to configure" note (step 3).
// THREE strings per type, and the difference matters (change: builder-ux-round-2):
//   label — the button
//   short — the CAPTION under the type grid. A caption is glanced at, not read, so
//           it names the interaction in two or three words.
//   desc  — the full sentence, kept for the RichTooltip body and Step 3's
//           `noConfigNote`, where the creator has deliberately asked for detail.
// The caption used to reuse `desc`, which is why one verbose sentence had to serve
// three surfaces at once and read as clutter in the one that needed brevity.
function typeMetaOf(b: B): Record<TaskType, { label: string; short: string; desc: string }> {
  return {
    smart_station: { label: b.typeStation, short: b.typeStationShort, desc: b.typeStationDesc },
    photo: { label: b.typePhoto, short: b.typePhotoShort, desc: b.typePhotoDesc },
    quiz: { label: b.typeQuiz, short: b.typeQuizShort, desc: b.typeQuizDesc },
    numeric: { label: b.typeNumeric, short: b.typeNumericShort, desc: b.typeNumericDesc },
    field: { label: b.typeField, short: b.typeFieldShort, desc: b.typeFieldDesc },
    self_report: { label: b.typeSelfReport, short: b.typeSelfReportShort, desc: b.typeSelfReportDesc },
    geofence: { label: b.typeGeofence, short: b.typeGeofenceShort, desc: b.typeGeofenceDesc },
    sequence: { label: b.typeSequence, short: b.typeSequenceShort, desc: b.typeSequenceDesc },
    survey: { label: b.typeSurvey, short: b.typeSurveyShort, desc: b.typeSurveyDesc },
  };
}

// ── Step 2: Details & type ──
// EXACTLY three controls (change: task-editor-progressive-disclosure): title,
// description, task type. Difficulty moved to the "timer / points" opt-in group
// on step 3, beside the point value it actually interacts with; every other
// optional field became a chip there too. This step is the one a creator must
// answer, so it asks nothing else.
function DetailsStepBody({ task, set, b, replace, gameId, showTypePicker = true, nameAsked = false }: {
  task: Task; set: (p: Partial<Task>) => void; b: B; replace: (t: Task) => void;
  // Media is authored here now (change: task-media-durability), and the upload path
  // needs the game id to build its storage prefix.
  gameId?: string;
  // Guided mode hides "how do teams complete this?" — the flow is pointing at a
  // mission that already HAS a kind, and re-deciding that mid-step is the one
  // choice it is not asking for (lib/guidedEditor). DISPLAY only, per that
  // module's rule 2: nothing here is written, so the type is untouched.
  showTypePicker?: boolean;
  nameAsked?: boolean;
}) {
  // Which type's sample list is open (only for a type that offers more than one).
  const [samplePickerFor, setSamplePickerFor] = useState<TaskType | null>(null);
  const [moreTypesOpen, setMoreTypesOpen] = useState(false);
  const groupsOfTypes = typePickerGroups(task.type);
  const TYPE_META = typeMetaOf(b);

  // Fill-in-the-sentence (change: composer-v2-sentence-setup). The template is the description as it
  // was WITH its creator brackets, kept per mission so a filled blank stays a blank to edit. When the
  // text is rewritten by hand and no longer matches it, the form steps aside for the plain text box.
  const [sentenceTemplate, setSentenceTemplate] = useState<string | null>(
    () => (hasOpenSlots(task.description) ? task.description ?? null : null));
  useEffect(() => {
    setSentenceTemplate(hasOpenSlots(task.description) ? task.description ?? null : null);
    // Only on a NEW mission: within one mission the template must outlive the brackets it fills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);
  const sentenceValues = sentenceTemplate ? extractSlotValues(sentenceTemplate, task.description ?? '') : null;

  // ── Inspiration Mode (change: builder-first-task-flow) ──
  // One click turns an empty task into a working, completable example of any
  // type, which the creator then edits instead of authoring from nothing.
  const OVERWRITE_LABEL: Record<SampleOverwriteField, string> = {
    title: b.sampleFieldTitle, description: b.sampleFieldDescription, answerKey: b.sampleFieldAnswerKey,
  };
  const applyTypeSample = async (ty: TaskType, sample: TaskSample) => {
    setSamplePickerFor(null);
    const overwrites = sampleWouldOverwrite(task, sample);
    if (overwrites.length > 0) {
      const names = overwrites.map((f) => OVERWRITE_LABEL[f]).join(', ');
      if (!(await dialog.confirm(b.sampleOverwriteConfirm(names)))) return;
    }
    // Applying a sample marks NOTHING touched: a sample always produces a
    // completable task, so there is no message to reveal.
    replace(applySample({ ...task, type: ty }, sample));
  };
  const onSampleClick = (ty: TaskType) => {
    const samples = samplesForType(ty);
    if (samples.length === 0) return;
    if (samples.length === 1) { void applyTypeSample(ty, samples[0]); return; }
    setSamplePickerFor((cur) => (cur === ty ? null : ty));
  };

  return (
    <>
      <div>
        <Label dense>{b.titleField}</Label>
        <Input dense data-qs-field="title" value={task.title} onChange={(e) => set({ title: e.target.value })} placeholder={b.titlePlaceholder} dir="auto" autoFocus />
        {/* The naming gate is the wizard's ONLY forward gate, so it states its
            reason beside the field. Calm register: this is a hint, not an error. */}
        {task.title.trim() === '' && (
          <p className={`text-[13px] leading-snug mt-1 ${nameAsked ? 'text-ink-fire font-semibold' : 'text-[--ink-3]'}`}>{b.titleRequiredHint}</p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label dense>{b.descriptionField}</Label>
        {sentenceTemplate && sentenceValues && (
          <SentenceFill template={sentenceTemplate} values={sentenceValues} anchor="description"
            onChange={(values) => set({ description: fillTemplate(sentenceTemplate, values) })} />
        )}
        <Textarea dense {...(sentenceTemplate && sentenceValues ? {} : { 'data-qs-field': 'description' })}
          value={task.description ?? ''} onChange={(e) => set({ description: e.target.value })} placeholder={b.descriptionPlaceholder} rows={2} dir="auto" />
      </div>

      {/* A picture belongs WITH the mission description, not three clicks away
          (change: task-media-durability). This used to live at the bottom of step 3
          behind an opt-in chip, so a creator had to reach the last step and then guess
          which chip hid the file picker. It now lives here instead — but folded to a
          single small chip by default (same footprint the step-3 opt-in chip had), so
          a task with no media doesn't pay for a whole upload section's worth of
          vertical space. MediaSection owns its own fold state; see the note there. */}
      <div data-qs-field="media">
        <MediaSection task={task} set={set} b={b} gameId={gameId} replace={replace} />
      </div>

      {showTypePicker && (
      <div>
        <Label dense>{b.howComplete}</Label>
        {/* Compact type picker: icon + label grid, with a one-line description for
            the active type below.
            TWO columns on a phone (change: builder-mobile-simplification). At
            three, a tile inside the mission sheet is ~110px wide and `pe-12`
            already reserves 48px of that for the sparkle and the tooltip, leaving
            ~35px of text — every label rendered as "…מ" and the creator was being
            asked to choose between nine options they could not read. Two columns
            cost about 70px of height and buy back the whole label. Same lesson the
            new-game path cards learned (see NewGameWizard): never truncate a
            choice. */}
        {/* Four kinds big, the rest folded (change: overnight-ux-2026-12-15). Nine equal
            tiles, each carrying its own sparkle and "?", made a teacher weigh nine
            options and eighteen tiny buttons. The help and the sample now live ONCE,
            under the grid, for the kind that is chosen (lib/typePickerGroups). */}
        {(() => {
          const pick = (ty: TaskType) => set(
            // survey (change: survey-tasks): pure data collection defaults
            // to 0 points (only when leaving the blank-task default of 100).
            ty === 'survey' && task.type !== 'survey' && task.pointValue === 100
              ? { type: ty, pointValue: 0 }
              : { type: ty },
          );
          const tile = (ty: TaskType, big: boolean) => {
            const active = task.type === ty;
            return (
              <button key={ty} type="button" onClick={() => pick(ty)} aria-pressed={active}
                className={`w-full min-h-[44px] flex items-center gap-2 rounded-lg border px-3 text-start transition-colors ${
                  big ? 'py-2.5' : 'py-1.5'} ${
                  active ? 'border-rp-fire bg-rp-fire/10 text-ink-fire' : 'border-[--rp-border] text-[--ink-2] hover:bg-[--surface-2]'}`}>
                <BuilderIcon name={TYPE_ICON_NAME[ty]} className={`${big ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`} />
                <span className={`${big ? 'text-sm' : 'text-[13px]'} font-medium truncate`}>{TYPE_META[ty].label}</span>
              </button>
            );
          };
          const showMore = moreTypesOpen || groupsOfTypes.moreOpen;
          return (
            <>
              <div className="grid grid-cols-2 gap-1.5">{groupsOfTypes.primary.map((ty) => tile(ty, true))}</div>
              {showMore && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-1.5">{groupsOfTypes.more.map((ty) => tile(ty, false))}</div>
              )}
              {!groupsOfTypes.moreOpen && (
                <button type="button" onClick={() => setMoreTypesOpen((o) => !o)} aria-expanded={showMore}
                  className={`${TAP_TEXT} mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-[--ink-2] hover:text-[--ink-1]`}>
                  {showMore ? b.typePickerLess : b.typePickerMore}
                  <Icon name="chevronDown" className={`w-4 h-4 transition-transform ${showMore ? 'rotate-180' : ''}`} />
                </button>
              )}
            </>
          );
        })()}
        {/* ONE help line for the chosen kind: its name and the full explanation, in
            plain sight rather than behind a 16px hover-only "?", and one sample button. The caption used
            to be the bare short form ("שאלה"), which read as an orphan label. */}
        <div className="mt-2 rounded-lg bg-[--surface-2] px-3 py-2 flex items-center gap-3">
          <div className="shrink-0 w-20 text-[--ink-2]" aria-hidden="true">{TYPE_ANIM[task.type]}</div>
          <p className="flex-1 min-w-0 text-[13px] text-[--ink-2] leading-snug">
            <span className="font-semibold text-[--ink-1]">{TYPE_META[task.type].label}: </span>{TYPE_META[task.type].desc}
          </p>
        </div>
        {samplesForType(task.type).length > 0 && (
          <div className="relative">
            <button type="button" onClick={() => onSampleClick(task.type)}
              aria-label={b.loadSampleFor(TYPE_META[task.type].label)}
              aria-expanded={samplePickerFor === task.type}
              className={`${TAP_TEXT} mt-1 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-fire hover:underline`}>
              <Icon name="sparkle" className="w-4 h-4" />{b.loadSampleActive}
            </button>
            {/* A kind with several samples offers its labelled list. */}
            {samplePickerFor === task.type && (
              <div className="absolute z-20 top-full mt-1 start-0 min-w-[12rem] w-max max-w-[15rem] rounded-lg border border-[--rp-border] bg-[--surface-1] shadow-soft p-1">
                <p className="px-1.5 py-1 text-[12px] text-[--ink-3]">{b.samplePickTitle(TYPE_META[task.type].label)}</p>
                {samplesForType(task.type).map((sample) => (
                  <button key={sample.label} type="button" dir="auto"
                    onClick={() => void applyTypeSample(task.type, sample)}
                    className="w-full min-h-[44px] text-start rounded px-1.5 py-1 text-[13px] text-[--ink-2] hover:bg-[--surface-2] hover:text-[--ink-1] truncate">
                    {sample.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </>
  );
}


// ── Task media (images / videos / YouTube) — change: task-media-attachments ──
// Upload image/video files from the computer (→ Firebase Storage) or paste a
// YouTube link (→ canonical embed). Each entry has an optional caption and can be
// reordered / removed. Client-side validation mirrors the server (normalizeTaskMedia).
function MediaSection({ task, set, b, gameId, replace }: {
  task: Task; set: (p: Partial<Task>) => void; b: B; gameId?: string;
  // Needed for the post-upload commit: `set` patches the task captured by THIS render,
  // which is stale by the time a multi-second upload resolves. See `latest` below.
  replace?: (t: Task) => void;
}) {
  const media = task.media ?? [];
  // Folded to a small chip by default — the SAME footprint the old step-3 opt-in chip
  // had — so a task with no media doesn't pay for a whole upload section's worth of
  // space in the details step. Open whenever the task already carries media: an
  // authored attachment must never hide behind an unclicked chip (same doctrine as
  // `defaultActiveGroups` in taskOptInGroups.ts). This is local, per-mount state —
  // media is no longer a registered opt-in group (change: task-media-durability), so
  // there is no shared `groups.active` to read; the section owns its own fold.
  const [open, setOpen] = useState(media.length > 0);
  const [ytUrl, setYtUrl] = useState('');
  const [ytError, setYtError] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState(false);

  const commit = (next: TaskMedia[]) => set({ media: next.length ? next : undefined });

  // The latest task, readable from an async callback (change: task-media-durability).
  // `set`/`commit` build `{...task, ...patch}` from the render closure, so an upload that
  // takes eight seconds committed a task snapshot from BEFORE it started — silently
  // reverting every edit made while the file was going up, and losing the first of two
  // parallel uploads. A ref is the only thing here that is current at await-resolution.
  const latest = useRef(task);
  latest.current = task;
  const [dragOver, setDragOver] = useState(false);
  // A boolean, not a one-member string union: there is exactly one way this can
  // fail from the creator's side (the source site would not release the picture),
  // and a literal like 'blocked' in a .tsx reads to the i18n scanner as UI copy
  // that bypasses the dictionary. It was right to flag it.
  const [dropBlocked, setDropBlocked] = useState(false);

  // ONE ingest path for every source (change: drop-media-onto-the-editor). The
  // file picker, a file dragged from the desktop and a picture dragged out of
  // another browser tab all end here, so the durability rules below — the
  // server's own accept predicate, and reading `latest.current` rather than the
  // render closure — cannot apply to one route and not another.
  const ingestFile = async (file: File) => {
    setUploadError(false);
    setDropBlocked(false);
    setUploadPct(0);
    try {
      const { url, kind } = await uploadTaskMedia(file, { gameId: gameId ?? 'draft', taskId: task.id }, setUploadPct);
      // The SAME predicate the server enforces. An upload that returns a url the server
      // will not accept used to look like a success and then quietly vanish on the next
      // autosave; the creator finds out now instead.
      if (!isAcceptedTaskMedia({ kind, url })) { setUploadError(true); return; }
      const entry: TaskMedia = { id: uuid(), kind, url };
      const current = latest.current;
      const next = [...(current.media ?? []), entry];
      if (replace) replace({ ...current, media: next });
      else commit(next);
    } catch {
      setUploadError(true);
    } finally {
      setUploadPct(null);
    }
  };

  const onPickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (!file) return;
    await ingestFile(file);
  };

  // ── Drop ────────────────────────────────────────────────────────────────────
  //
  // Two different things arrive on a drop, and conflating them is what makes this
  // feature feel broken:
  //
  //   A FILE — dragged from the desktop, Photos, Finder/Explorer. `files` is
  //   populated and this is exactly the picker's path. Always works.
  //
  //   A URL — dragged out of another browser TAB. The browser hands over
  //   `text/uri-list` (and `text/html`) and `files` is EMPTY: the page never gives
  //   up the bytes. So the picture has to be fetched, and a cross-origin image is
  //   only readable if its host sends CORS headers. Wikimedia and Unsplash do;
  //   Google Images thumbnails do not. That is a property of the SOURCE, not of
  //   this code, so the failure is reported as what it is rather than as a generic
  //   upload error — and `mediaDropBlocked` tells the creator the one thing that
  //   always works instead.
  //
  // Storing the foreign URL directly is not an option worth considering: the
  // server's accept-set is compiled to our own upload origins, so it would save
  // "successfully" and then be dropped on a later autosave — the exact silent
  // data loss `normalizeStagesMedia` exists to prevent.
  const dropUrlFrom = (dt: DataTransfer): string | null => {
    const uri = dt.getData('text/uri-list') || dt.getData('text/plain') || '';
    const direct = uri.split('\n').map((l) => l.trim()).find((l) => /^https?:\/\//i.test(l));
    if (direct) return direct;
    // Some sources only offer the dragged element's markup.
    const html = dt.getData('text/html') || '';
    const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
    return m && /^https?:\/\//i.test(m[1]) ? m[1] : null;
  };

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (uploadPct !== null) return;
    const dt = e.dataTransfer;
    const file = dt.files?.[0];
    if (file) { await ingestFile(file); return; }
    const url = dropUrlFrom(dt);
    if (!url) return;
    setDropBlocked(false);
    setUploadError(false);
    setUploadPct(0);
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error('fetch failed');
      const blob = await res.blob();
      if (!/^(image|video)\//.test(blob.type)) { setDropBlocked(true); setUploadPct(null); return; }
      const name = (url.split('/').pop() || 'image').split('?')[0] || 'image';
      setUploadPct(null);
      await ingestFile(new File([blob], name, { type: blob.type }));
    } catch {
      // The browser could not read it — almost always CORS. Before giving up, ask
      // the SERVER to fetch it (change: server-side-url-ingest): it is not bound by
      // the browser's same-origin rules, so this is what makes a drag from Google
      // Images work at all. Second, not first, so the server is asked to make an
      // outbound request only when the browser genuinely cannot.
      try {
        const viaServer = await ingestTaskMediaFromUrl(url, { gameId: gameId ?? 'draft', taskId: task.id });
        if (viaServer && isAcceptedTaskMedia(viaServer)) {
          const current = latest.current;
          const next = [...(current.media ?? []), { id: uuid(), ...viaServer } as TaskMedia];
          if (replace) replace({ ...current, media: next });
          else commit(next);
          setUploadPct(null);
          return;
        }
        // `null` means there is no self-hosted API here (local dev), so the honest
        // answer is still the CORS refusal rather than inventing a second one.
        setDropBlocked(true);
      } catch {
        setDropBlocked(true);
      }
      setUploadPct(null);
    }
  };

  const addYouTube = () => {
    const id = parseYouTubeId(ytUrl);
    if (!id) { setYtError(true); return; }
    commit([...media, { id: uuid(), kind: 'youtube', url: youTubeEmbedUrl(id) }]);
    setYtUrl('');
    setYtError(false);
  };

  const removeAt = (i: number) => commit(media.filter((_, idx) => idx !== i));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= media.length) return;
    const next = [...media];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const setCaption = (i: number, caption: string) =>
    commit(media.map((m, idx) => (idx === i ? { ...m, caption: caption || undefined } : m)));

  if (!open) {
    return <OptInChip label={b.chipAttachMedia} count={media.length} onClick={() => setOpen(true)} b={b} />;
  }

  return (
    <OptInGroup title={b.mediaField} hideLabel={b.hideSection} onHide={() => setOpen(false)}>
      {media.length > 0 && (
        <ul className="space-y-2">
          {media.map((m, i) => (
            <li key={m.id} className="flex gap-2 items-start rounded-lg border border-[--rp-border] p-2">
              <div className="w-16 h-16 shrink-0 rounded-md overflow-hidden bg-[--surface-2] flex items-center justify-center">
                {m.kind === 'image'
                  ? <img src={m.url} alt="" className="w-full h-full object-cover" />
                  : m.kind === 'video'
                    ? <video src={m.url} className="w-full h-full object-cover" muted />
                    : <span className="text-2xl" aria-hidden>▶</span>}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-[13px] text-[--ink-3] truncate">
                  {m.kind === 'youtube' ? b.mediaKindYouTube : m.kind === 'video' ? b.mediaKindVideo : b.mediaKindImage}
                </div>
                <Input dense value={m.caption ?? ''} onChange={(e) => setCaption(i, e.target.value)}
                  placeholder={b.mediaCaptionPlaceholder} dir="auto" />
              </div>
              {/* Three ADJACENT glyph controls, so TAP_CLUSTER (36px) not the 44px
                  box: stacked 44s would make this row taller than the thumbnail it
                  belongs to, and `gap-2` keeps the mandated 8px between them so
                  "reorder" and "delete this picture" can't merge into one strip. */}
              <div className="flex flex-col gap-2 shrink-0">
                <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={b.mediaMoveUp}
                  className={`${TAP_CLUSTER} rounded text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] disabled:opacity-30 disabled:hover:bg-transparent text-xs`}>↑</button>
                <button onClick={() => move(i, 1)} disabled={i === media.length - 1} aria-label={b.mediaMoveDown}
                  className={`${TAP_CLUSTER} rounded text-[--ink-3] hover:text-[--ink-1] hover:bg-[--surface-2] disabled:opacity-30 disabled:hover:bg-transparent text-xs`}>↓</button>
                <button onClick={() => removeAt(i)} aria-label={b.mediaRemove}
                  className={`${TAP_CLUSTER} rounded text-neon-red hover:bg-neon-red/10 text-xs`}>✕</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Upload from computer, or DROP onto this zone (change:
          drop-media-onto-the-editor). The whole box is the target, not the link:
          a drop target the size of a text link is one a creator misses. */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`rounded-xl border-2 border-dashed px-3 py-3 transition-colors ${
          dragOver ? 'border-rp-fire bg-rp-fire/5' : 'border-[--rp-border]'}`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <label className="cursor-pointer text-xs text-ink-fire hover:underline">
            + {b.mediaUpload}
            <input type="file" accept="image/*,video/*" className="hidden" onChange={onPickFile} disabled={uploadPct !== null} />
          </label>
          <span className="text-[13px] text-[--ink-3]">{b.mediaDropHint}</span>
          {uploadPct !== null && <span className="text-[13px] text-[--ink-3]">{uploadPct}%</span>}
          {uploadError && <span className="text-[13px] text-neon-red">{b.mediaUploadError}</span>}
        </div>
        {dropBlocked && (
          <p className="text-[13px] text-neon-red mt-1.5">{b.mediaDropBlocked}</p>
        )}
      </div>

      {/* YouTube link */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Input dense value={ytUrl} onChange={(e) => { setYtUrl(e.target.value); setYtError(false); }}
            placeholder={b.mediaYouTubePlaceholder} dir="ltr" className="flex-1 min-w-0" />
          <Button variant="ghost" onClick={addYouTube} disabled={!ytUrl.trim()}>{b.mediaAddYouTube}</Button>
        </div>
        {ytError && <span className="text-[13px] text-neon-red">{b.mediaYouTubeError}</span>}
      </div>
    </OptInGroup>
  );
}

// Lightweight animated SVGs, one per task type, shown beside the chosen kind's help line.
const TYPE_ANIM: Record<TaskType, ReactNode> = {
  field: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <circle cx="60" cy="26" r="8" fill="#D85A30" />
      <polygon points="54,30 66,30 60,43" fill="#D85A30" />
      <circle cx="60" cy="26" r="8" fill="none" stroke="#D85A30" strokeWidth="1.5">
        <animate attributeName="r" values="8;26" dur="1.5s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.8;0" dur="1.5s" repeatCount="indefinite" />
      </circle>
      <circle cx="60" cy="26" r="8" fill="none" stroke="#D85A30" strokeWidth="1.5">
        <animate attributeName="r" values="8;26" dur="1.5s" begin="0.55s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.8;0" dur="1.5s" begin="0.55s" repeatCount="indefinite" />
      </circle>
    </svg>
  ),
  photo: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <rect x="24" y="19" width="72" height="32" rx="5" fill="#7F77DD22" stroke="#7F77DD" strokeWidth="1.5" />
      <rect x="45" y="13" width="30" height="10" rx="3" fill="#7F77DD22" stroke="#7F77DD" strokeWidth="1.5" />
      <circle cx="60" cy="35" r="9" fill="none" stroke="#7F77DD" strokeWidth="1.5" />
      <circle cx="60" cy="35" r="4" fill="#7F77DD">
        <animate attributeName="opacity" values="1;0.2;1" dur="2s" repeatCount="indefinite" />
      </circle>
      <path d={ICON_PATHS.star[0].d} transform="translate(79 16) scale(0.458)" fill="#FFD700" stroke="none" opacity="0">
        <animate attributeName="opacity" values="0;1;0" dur="2s" begin="0.4s" repeatCount="indefinite" />
      </path>
    </svg>
  ),
  quiz: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <rect x="16" y="7" width="88" height="13" rx="4" fill="#88888815" stroke="#888" strokeWidth="1" />
      <rect x="16" y="24" width="88" height="13" rx="4" fill="#D85A3022" stroke="#D85A30" strokeWidth="1.5" />
      <rect x="16" y="41" width="88" height="13" rx="4" fill="#88888815" stroke="#888" strokeWidth="1" />
      <text x="97" y="35" fontSize="9" fill="#D85A30" opacity="0">✓
        <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.35;0.55;1" dur="2s" repeatCount="indefinite" />
      </text>
    </svg>
  ),
  numeric: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <rect x="22" y="14" width="76" height="30" rx="5" fill="#7F77DD22" stroke="#7F77DD" strokeWidth="1.5" />
      <text x="55" y="35" textAnchor="middle" fontSize="16" fill="currentColor" fontWeight="600">42</text>
      <line x1="72" y1="22" x2="72" y2="38" stroke="#7F77DD" strokeWidth="2">
        <animate attributeName="opacity" values="1;0;1" dur="0.9s" repeatCount="indefinite" />
      </line>
    </svg>
  ),
  smart_station: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <rect x="11" y="18" width="17" height="22" rx="3" fill="#D85A3022" stroke="#D85A30" strokeWidth="1.5" />
      <rect x="33" y="18" width="17" height="22" rx="3" fill="#D85A3022" stroke="#D85A30" strokeWidth="1.5" />
      <rect x="55" y="18" width="17" height="22" rx="3" fill="#D85A3022" stroke="#D85A30" strokeWidth="1.5" />
      <rect x="77" y="18" width="17" height="22" rx="3" fill="#D85A3022" stroke="#D85A30" strokeWidth="1.5" />
      <text x="19" y="34" textAnchor="middle" fontSize="11" fill="#D85A30" fontWeight="600" opacity="0">R
        <animate attributeName="opacity" values="0;1;1" keyTimes="0;0.1;1" dur="2s" repeatCount="indefinite" />
      </text>
      <text x="41" y="34" textAnchor="middle" fontSize="11" fill="#D85A30" fontWeight="600" opacity="0">P
        <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.25;0.38;1" dur="2s" repeatCount="indefinite" />
      </text>
      <text x="63" y="34" textAnchor="middle" fontSize="11" fill="#D85A30" fontWeight="600" opacity="0">2
        <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.45;0.58;1" dur="2s" repeatCount="indefinite" />
      </text>
      <text x="85" y="34" textAnchor="middle" fontSize="11" fill="#D85A30" fontWeight="600" opacity="0">4
        <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.62;0.75;1" dur="2s" repeatCount="indefinite" />
      </text>
      <text x="103" y="35" fontSize="13" fill="#4CAF50" opacity="0">✓
        <animate attributeName="opacity" values="0;0;1" keyTimes="0;0.82;0.9" dur="2s" repeatCount="indefinite" />
      </text>
    </svg>
  ),
  self_report: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <path d={ICON_PATHS.star[0].d} transform="translate(4 25) scale(0.833)" fill="#FFD700" stroke="none" />
      <path d={ICON_PATHS.star[0].d} transform="translate(24 25) scale(0.833)" fill="#FFD700" stroke="none" />
      <path d={ICON_PATHS.star[0].d} transform="translate(44 25) scale(0.833)" fill="#FFD700" stroke="none" />
      <path d={ICON_PATHS.star[0].d} transform="translate(64 25) scale(0.833)" fill="#888888" stroke="none">
        <animate attributeName="fill" values="#888888;#888888;#FFD700;#FFD700" keyTimes="0;0.45;0.6;1" dur="2s" repeatCount="indefinite" />
      </path>
      <path d={ICON_PATHS.star[0].d} transform="translate(84 25) scale(0.833)" fill="#888888" stroke="none">
        <animate attributeName="fill" values="#888888;#888888;#888888;#FFD700;#FFD700" keyTimes="0;0.6;0.75;0.85;1" dur="2s" repeatCount="indefinite" />
      </path>
    </svg>
  ),
  geofence: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <circle cx="60" cy="30" r="4" fill="#D85A30" />
      <circle cx="60" cy="30" fill="none" stroke="#D85A30" strokeWidth="1.5">
        <animate attributeName="r" values="4;24" dur="2s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.8;0" dur="2s" repeatCount="indefinite" />
      </circle>
      <circle cx="60" cy="30" fill="none" stroke="#D85A30" strokeWidth="1.5">
        <animate attributeName="r" values="4;24" dur="2s" begin="0.65s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.6;0" dur="2s" begin="0.65s" repeatCount="indefinite" />
      </circle>
      <circle cx="35" cy="46" r="4" fill="#378ADD">
        <animateMotion path="M0,0 L25,-16" dur="2s" repeatCount="indefinite" />
      </circle>
    </svg>
  ),
  sequence: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <circle cx="20" cy="30" r="11" fill="#D85A30" opacity="0.3">
        <animate attributeName="opacity" values="0.3;1;1;0.3" keyTimes="0;0.1;0.35;0.45" dur="2s" repeatCount="indefinite" />
      </circle>
      <text x="20" y="34" textAnchor="middle" fontSize="10" fill="white" fontWeight="bold">1</text>
      <line x1="32" y1="30" x2="48" y2="30" stroke="currentColor" strokeWidth="1.2" opacity="0.35" />
      <polygon points="46,27 50,30 46,33" fill="currentColor" opacity="0.35" />
      <circle cx="60" cy="30" r="11" fill="#D85A30" opacity="0.3">
        <animate attributeName="opacity" values="0.3;0.3;1;1;0.3" keyTimes="0;0.35;0.45;0.68;0.78" dur="2s" repeatCount="indefinite" />
      </circle>
      <text x="60" y="34" textAnchor="middle" fontSize="10" fill="white" fontWeight="bold">2</text>
      <line x1="72" y1="30" x2="88" y2="30" stroke="currentColor" strokeWidth="1.2" opacity="0.35" />
      <polygon points="86,27 90,30 86,33" fill="currentColor" opacity="0.35" />
      <circle cx="100" cy="30" r="11" fill="#D85A30" opacity="0.3">
        <animate attributeName="opacity" values="0.3;0.3;0.3;1;1;0.3" keyTimes="0;0.65;0.75;0.85;0.95;1" dur="2s" repeatCount="indefinite" />
      </circle>
      <text x="100" y="34" textAnchor="middle" fontSize="10" fill="white" fontWeight="bold">3</text>
    </svg>
  ),
  survey: (
    <svg viewBox="0 0 120 60" className="w-full h-14">
      <rect x="20" y="9" width="80" height="12" rx="3" fill="#88888815" stroke="#888" strokeWidth="1" />
      <rect x="20" y="25" width="80" height="12" rx="3" fill="#378ADD22" stroke="#378ADD" strokeWidth="1.5" />
      <rect x="20" y="41" width="80" height="12" rx="3" fill="#88888815" stroke="#888" strokeWidth="1" />
      <circle cx="27" cy="15" r="2.5" fill="none" stroke="#888" strokeWidth="1" />
      <circle cx="27" cy="31" r="2.5" fill="#378ADD">
        <animate attributeName="opacity" values="0;1;1" keyTimes="0;0.4;1" dur="2s" repeatCount="indefinite" />
      </circle>
      <circle cx="27" cy="47" r="2.5" fill="none" stroke="#888" strokeWidth="1" />
    </svg>
  ),
};

// ── Step 3: Execution, verification & enhancements ──
// The REQUIRED, type-conditional verification fields come first and are never
// hideable — a quiz with no answers or a sequence with no steps is not a task,
// so putting either behind a chip would let a creator save something unplayable.
// Everything optional follows as a row of opt-in chips (change:
// task-editor-progressive-disclosure).
function ExecutionStepBody({ task, set, setSmart, replace, b, groups, revealed, touch, siblings, preset }: {
  task: Task; set: (p: Partial<Task>) => void; setSmart: (p: Record<string, unknown>) => void;
  // visible-time-estimates: the other tasks of the SAME stage. Only used to measure
  // the median walking leg behind the suggested estimate.
  siblings?: Task[];
  // The whole-task setter, kept for the editors below that rewrite a task wholesale.
  replace: (t: Task) => void;
  b: B; groups: Groups;
  revealed: (f: ValidationField) => boolean; touch: (f: ValidationField) => void;
  /** The game's scoring preset (change: mission-editor-value-rows). */
  preset?: unknown;
}) {
  const located = (() => { const m = normalizeTriggerMode(task); return m === 'radius' || m === 'exact'; })();
  const TYPE_META = typeMetaOf(b);


  return (
    <>
      <div className="space-y-2">
        {task.type === 'smart_station' && (
          <div className="space-y-2">
            {/* answer-scored-question: ONE code, or several codes each with its own
                points (the operator decides which code to hand out). */}
            <label className="flex items-center gap-2 text-xs text-[--ink-2]">
              <input type="checkbox" checked={(task.answerOutcomes?.length ?? 0) > 0}
                onChange={(e) => { touch('stationCode'); replace(e.target.checked ? enableOutcomes(task) : disableOutcomes(task)); }} />
              {b.outcomes.severalCodes}
            </label>
            {(task.answerOutcomes?.length ?? 0) > 0 ? (
              <OutcomesEditor task={task} replace={replace} kind="codes" />
            ) : (
              <div>
                <Label dense>{b.secretCode}</Label>
                <div className="flex items-center gap-2">
                  <Input dense data-qs-field="smart.secretCode" value={task.smart?.secretCode ?? ''} placeholder={b.secretCodePlaceholder} dir="auto"
                    onChange={(e) => {
                      touch('stationCode');
                      setSmart({ verificationType: 'code_verification', secretCode: e.target.value, hasCode: true });
                    }} />
                  {/* composer-v2-sentence-setup: one press for a code nobody guesses. */}
                  <button type="button"
                    onClick={() => { touch('stationCode'); setSmart({ verificationType: 'code_verification', secretCode: generateCode(), hasCode: true }); }}
                    className={`${TAP_TEXT} shrink-0 px-3 rounded-lg border border-[--rp-border] bg-[--surface-2] text-[13px] text-[--ink-1] hover:border-rp-fire/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60`}>
                    {b.generateCode}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {task.type === 'photo' && (
          <div className="space-y-2">
            {/* audio-tasks / video-submission-task: capture a photo (default), an
                audio clip or a short video. Writes to task.smart.captureKind
                (never top-level). */}
            <div>
              <Label dense>{b.captureKindLabel}</Label>
              <div className="flex gap-2">
                {(['photo', 'audio', 'video'] as const).map((k) => {
                  const active = (task.smart?.captureKind ?? 'photo') === k;
                  const label = k === 'photo' ? b.captureKindPhoto
                    : k === 'audio' ? b.captureKindAudio
                    : b.captureKindVideo;
                  return (
                    <button key={k} type="button"
                      onClick={() => setSmart({ verificationType: 'photo_upload', captureKind: k })}
                      className={`px-3 py-1.5 rounded-lg text-sm border ${active
                        ? 'border-rp-fire bg-rp-fire/10 text-ink-fire font-medium'
                        : 'border-[--rp-border] text-[--ink-2] hover:bg-[--surface-2]'}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
              {(task.smart?.captureKind ?? 'photo') === 'audio' && (
                <p className="text-xs text-[--ink-3] mt-1">{b.captureKindAudioHint}</p>
              )}
              {task.smart?.captureKind === 'video' && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-[--ink-3]">{b.captureKindVideoHint}</p>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Label dense>{b.videoMinSecondsLabel}</Label>
                      <Input dense type="number" inputMode="numeric"
                        value={task.smart?.videoMinSeconds ?? ''}
                        placeholder={String(VIDEO_DURATION_LIMITS.defaultMinSeconds)}
                        onChange={(e) => setSmart({
                          verificationType: 'photo_upload',
                          // Cleared ⇒ undefined, never null or 0. buildSavePayload
                          // drops undefined keys inside `stages`, so "unset" arrives
                          // ABSENT — which every optional server guard accepts. A
                          // null would arrive as a malformed value and be refused.
                          videoMinSeconds: e.target.value === '' ? undefined : Number(e.target.value),
                        })} />
                    </div>
                    <div className="flex-1">
                      <Label dense>{b.videoMaxSecondsLabel}</Label>
                      <Input dense type="number" inputMode="numeric"
                        value={task.smart?.videoMaxSeconds ?? ''}
                        placeholder={String(VIDEO_DURATION_LIMITS.defaultMaxSeconds)}
                        onChange={(e) => setSmart({
                          verificationType: 'photo_upload',
                          videoMaxSeconds: e.target.value === '' ? undefined : Number(e.target.value),
                        })} />
                    </div>
                  </div>
                  <p className="text-xs text-[--ink-3]">
                    {b.videoDurationRangeHint({
                      floor: VIDEO_DURATION_LIMITS.floorSeconds,
                      ceiling: VIDEO_DURATION_LIMITS.ceilingSeconds,
                    })}
                  </p>
                  {/* Inline validation from the SAME function the server's save
                      guard reads, so the Builder can never show green on a range
                      updateGame will refuse. */}
                  {videoDurationProblem(task.smart?.videoMinSeconds, task.smart?.videoMaxSeconds) && (
                    <p className="text-xs text-[--danger]">
                      {b.videoDurationProblem({
                        floor: VIDEO_DURATION_LIMITS.floorSeconds,
                        ceiling: VIDEO_DURATION_LIMITS.ceilingSeconds,
                      })}
                    </p>
                  )}
                </div>
              )}
            </div>
            {/* camera-switch D4: a selfie mission opens the players' camera on the
                FRONT side. Photo and video only (a recording has no camera). Unticked
                ⇒ undefined, which buildSavePayload drops, so it arrives ABSENT. */}
            {(task.smart?.captureKind ?? 'photo') !== 'audio' && (
              <label className="flex items-center gap-2 text-xs text-[--ink-2]">
                <input data-qs-field="smart.preferredCamera" type="checkbox" checked={task.smart?.preferredCamera === 'front'}
                  onChange={(e) => setSmart({ verificationType: 'photo_upload', preferredCamera: e.target.checked ? 'front' : undefined })} />
                {b.selfieCamera}
              </label>
            )}
            <label className="flex items-center gap-2 text-xs text-[--ink-2]">
              <input data-qs-field="smart.autoApprove" type="checkbox" checked={task.smart?.autoApprove ?? false}
                onChange={(e) => setSmart({ verificationType: 'photo_upload', autoApprove: e.target.checked })} />
              {b.autoApprove}
            </label>
            {/* The checkbox was always here; what it never said was the cost of
                leaving it OFF. Every submission then waits for a person during
                the run, and with 15 teams that person is the bottleneck. */}
            <p className="text-xs text-[--ink-3]">{b.autoApproveHint}</p>
          </div>
        )}
        {task.type === 'quiz' && (
          <div data-qs-field="answers" className="space-y-2">
            {/* answer-scored-question: points by answer. Each row's text is a button
                the players tap, and its points replace the mission's points. */}
            {!(task.orderItems && task.orderItems.length > 0) && (
              <label className="flex items-center gap-2 text-xs text-[--ink-2]">
                <input type="checkbox" checked={(task.answerOutcomes?.length ?? 0) > 0}
                  onChange={(e) => { touch('quizChoices'); replace(e.target.checked ? enableOutcomes(task) : disableOutcomes(task)); }} />
                {b.outcomes.pointsByAnswer}
              </label>
            )}
            {(task.answerOutcomes?.length ?? 0) > 0
              ? <OutcomesEditor task={task} replace={replace} kind="answers" />
              : <QuizModeSection task={task} set={set} b={b} revealed={revealed} touch={touch} />}
          </div>
        )}
        {task.type === 'numeric' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label dense>{b.correctNumber}</Label>
              <Input dense data-qs-field="numericAnswer" type="number" value={task.numericAnswer ?? ''}
                onChange={(e) => {
                  touch('numericAnswer');
                  set({ numericAnswer: e.target.value === '' ? undefined : parseFloat(e.target.value) });
                }} />
            </div>
            <div>
              <Label dense>{b.tolerance}</Label>
              <Input dense type="number" min={0} value={task.numericTolerance ?? 0}
                onChange={(e) => set({ numericTolerance: Math.max(0, parseFloat(e.target.value) || 0) })} />
            </div>
          </div>
        )}
        {task.type === 'sequence' && (
          <div data-qs-field="steps">
            <StepsEditor steps={task.steps ?? []} b={b}
              onChange={(steps) => { touch('sequenceSteps'); set({ steps }); }} />
          </div>
        )}
        {task.type === 'survey' && (
          <div data-qs-field="surveyChoices">
            <SurveyChoicesSection task={task} set={set} b={b}
              revealError={revealed('surveyChoices')} touch={() => touch('surveyChoices')} />
          </div>
        )}
        {(task.type === 'smart_station' || task.type === 'photo') && (
          <div>
            <Label dense>{b.extendedInstructions}</Label>
            <Textarea dense data-qs-field="smart.longInstructions" value={task.smart?.longInstructions ?? ''} rows={2} placeholder={b.extendedPlaceholder} dir="auto"
              onChange={(e) => setSmart({ longInstructions: e.target.value })} />
          </div>
        )}
        {(task.type === 'field' || task.type === 'self_report' || task.type === 'geofence') && (
          <p className="text-xs text-[--ink-3] bg-[--surface-2] rounded-lg px-3 py-2">{b.noConfigNote(TYPE_META[task.type].desc)}</p>
        )}
      </div>

      {/* ── Optional settings as value rows (change: mission-editor-value-rows) ──
          One line each, saying its value; opening one closes the others and
          writes nothing. Each row is its own section, so Quick Setup's guided
          isolation keeps exactly the row that holds its target. */}
      <MissionSettingsRows task={task} set={set} siblings={siblings ?? []} preset={preset}
        open={groups.active} onToggle={groups.toggle} located={located} />
    </>
  );
}


function StepsEditor({ steps, onChange, b }: { steps: TaskStep[]; onChange: (s: TaskStep[]) => void; b: B }) {
  const update = (i: number, p: Partial<TaskStep>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <div className="space-y-2">
      <Label dense>{b.orderedSteps}</Label>
      {steps.map((s, i) => (
        <div key={s.id} className="flex gap-2 items-start">
          <span className="text-xs text-[--ink-3] mt-2.5 w-3">{i + 1}</span>
          <div className="flex-1 space-y-1">
            <Input dense value={s.prompt} onChange={(e) => update(i, { prompt: e.target.value })} placeholder={b.stepPrompt} dir="auto" />
            <Input dense value={s.answer ?? ''} onChange={(e) => update(i, { answer: e.target.value })} placeholder={b.stepAnswer} dir="auto" />
          </div>
          <button className={`${TAP_INLINE} shrink-0 rounded text-neon-red hover:bg-neon-red/10 text-sm mt-1.5`}
            aria-label={`${b.deleteTask} ${i + 1}`} onClick={() => onChange(steps.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <Button variant="ghost" className="text-xs" onClick={() => onChange([...steps, { id: uuid(), prompt: '', answer: '' }])}>
        + {b.addStep}
      </Button>
    </div>
  );
}
