import ArrivalPhotoOffer from './ArrivalPhotoOffer';
import GpsCheckCard, { gpsReaskPending } from './GpsCheckCard';
import { startSoundMeter, measurePickedClip, type SoundMeter } from '../lib/videoSoundMeter';
import type { SoundVerdict } from '../lib/videoSound';
import { logClientEvent } from '../lib/runEventLog';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  haversineKm, defaultRadiusFor, cooldownRemainingSeconds, resolveVideoDuration,
  // How long the server holds a coarse fix before letting it through anyway, so the
  // app can press again for the player at the right moment rather than guessing
  // (change: arrival-needs-a-usable-fix).
  COARSE_FIX_GRACE_MS,
} from '@rushpoint/shared';
// Reduced to the devices this team actually has, the same way the server reduces it at
// submit time, so the two never disagree about what the team is waiting for
// (change: every-member-plays).
import { computeStreak, contributionView, effectiveContributorRequirement, normalizeContentType, autoApproveLengthVerdict, resendVerdict } from '@rushpoint/shared';
import type { RunStageRecord, TaskMedia } from '@rushpoint/shared';
import {
  completeTask, requestNextTask, verifyStationCode, submitStationPhoto, requestTaskHint, reportArrival,
  // The ONLY mutation a non-controller device may make (change: every-member-plays).
  contributeToTask,
  submitTaskAnswer, submitSequenceStep, triggerSOS, revealTaskAnswer,
  type MyTeamState, type SafeTask,
} from '../services/calls';
// The card's two decisions, kept pure so they can be tested without a DOM
// (change: play-card-simplification): which single status line to show, and
// which secondary actions belong behind the overflow.
import { selectMissionNotice, type MissionNotice } from '../lib/missionNotice';
import MissionExtras from './MissionExtras';
import { uploadTaskMedia, uploadTaskPoster, createVideoStream, finishVideoStream, uid } from '../services/firebase';
import type { StreamUpload } from '../lib/streamUpload';
import { createPendingUploads, type PendingUploads } from '../lib/pendingUpload';
import { applyOrientationIntent } from '../lib/orientation';
import type { BgKind } from '../lib/backgroundMedia';
import {
  countdownLeftMs, formatCountdown, countdownFraction,
  countdownExtendedByMinutes, type CountdownPhase,
} from '../lib/timeLimitCountdown';
import { backgroundMedia } from '../services/backgroundMedia';
import { compressImageWithReport, warnsSlowUpload } from '../lib/imageResize';
import { nextTurns, rotatePhoto } from '../lib/rotatePhoto';
import {
  canSwitchCamera, initialFacing, planCameraSwitch, readCameraChoice, shouldMirror, writeCameraChoice,
  type Facing,
} from '../lib/cameraChoice';
import {
  getUploadProgress, subscribeUploadProgress,
  getUploadRetrying, subscribeUploadRetrying,
} from '../lib/uploadResiliency';
import { withLocation } from '../utils/withLocation';
import { routingFix } from '../lib/routingFix';
// What the organizer decided about this team's own submission, and why
// (change: rejection-tells-the-player). Total; silent on anything malformed.
import { submissionVerdict } from '../lib/submissionVerdict';
// One truthful status per media mission, from the SERVER record (change: submission-status-truth).
import {
  submissionPhase, pickSubmissionRecord, submissionStands,
  type SubmissionPhase, type SubmissionServerRecord, type SubmissionFailReason,
} from '../lib/submissionStatus';
// A cancelled camera must never destroy the photo already in hand
// (change: camera-capture-never-eats-a-photo).
import { pickedFileVerdict } from '../lib/capturePick';
import { useT } from '../i18nContext';
import type { Session } from '../store';
import { Button, Card, Input, Progress } from '../components/ui';
import { dialog } from '../components/dialog';
import { quizAttemptGuard, TAP_TARGET } from '../lib/interaction';
import { navigationTarget, wazeUrl, googleMapsUrl } from '../lib/navigateTo';
import { currentAssignedRec } from '../lib/currentMission';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { taskMessageClass, shouldOfferRetry, type TaskMessage } from '../lib/failureCopy';
import { nearMissFromError } from '../lib/nearMissCopy';
import { Working } from './Working';
import { capturePosterFrame, posterTaskId } from '../lib/posterFrame';
import PhotoViewfinder from './PhotoViewfinder';
import FullSheet from './FullSheet';
import MissionText from './MissionText';
import HintOffer from './HintOffer';
import { estimateUploadEta, etaLabel, readUplinkSample, uplinkPrior, type EtaLabel } from '../lib/uploadEta';
import { currentPrior, localStorageOrNull, useUploadEta } from '../hooks/useUploadEta';
import { LoadingView } from './LoadingView';
import { feedback, feedbackSoundOnly } from '../lib/sound';
// The card's peak moments (overnight UX 2026-12-15): the right-answer banner, the arrival moment,
// the photo reward line. Pure decisions, pinned by scripts/test-mission-peak.ts.
import { cheerLine, streakIncludingThis, rightAnswerPoints, photoReward, peakVibration, isArrivalMoment, rememberSealed, ARRIVAL_MOMENT_MS } from '../lib/missionPeak';
import { loadSound } from '../store';
// The answer verdict and the walking badge (race 10.12 debrief, player feel): pure decisions,
// pinned by scripts/test-answer-feedback.ts and scripts/test-warmth-badge.ts.
import { verdictHoldMs, isBlankAnswer, isWrongAnswerRejection, attemptsLeft, WRONG_SHAKE_MS, HELD_CARD_MAX_MS } from '../lib/answerFeedback';
import { warmthBucket, warmthClass, nextTrend, hurryCrossing, type Trend } from '../lib/warmth';
import { StopwatchIcon, FlameIcon, BoltIcon, HourglassIcon } from './FuseIcons';
import { resolveCardExit } from '../lib/cardExit';
import {
  gpsRetryDelayMs, offlineSubmitGate, withoutOfflineNudge, helpAlreadySent, blockedGuidance, BLOCKED_HELP_KEY,
  canCompleteWithoutLocation,
  checkInNeedsNoFix,
} from '../lib/stuckGuards';
import {
  CAMERA_OPEN_DEADLINE_MS, withCameraDeadline, captureProfileFor, type CaptureProfile,
  MAX_PARTICIPANT_VIDEO_BYTES, recorderTimesliceFor, recorderEngineFromUserAgent,
  videoTypeFromName, pickedClipVerdict,
  recordedClipVerdict, CLIP_SHORT_FRACTION,
} from '../lib/videoCapture';
import { mediaHashOf } from '../lib/mediaHash';
import { Icon, type IconName } from './Icon';
import { missionKind, choiceTone, type MissionKind } from '../lib/missionKind';
import { pickMissionCountdown } from '../lib/missionCountdown';
import { urgentCountdownPhase, urgentMilestone, tenSecondBuzz } from '../lib/realUrgency';
import { noteAnswerSent, notePeakStarted, noteAnswerSettled } from '../lib/peakOrder';
import { hintSlot } from '../lib/hintSlot';

// A media mission with nothing in flight on this device (change: submission-status-truth).
const IDLE_MEDIA_STAGE = { taskId: null, stage: 'idle', failed: null } as const;

// Lazy scanner — jsQR + camera code stay out of the main bundle (MapLibre rule).
// lazyWithRetry so a stale-shell chunk 404 self-heals instead of hanging the
// scanner overlay on a spinner after a redeploy (wave-g robustness #2).
const QrScanner = lazyWithRetry('qrscanner', () => import('./QrScanner'));

// Creator-authored task media (change: task-media-attachments): images render as
// <img>, uploaded videos as inline <video controls>, YouTube as a lazy iframe embed
// (the url is the canonical /embed/<id> form, validated server-side). Captions use
// dir="auto" so Hebrew/English both render correctly. Rendered only when non-empty.
function TaskMediaGallery({ media }: { media: TaskMedia[] }) {
  return (
    <div className="space-y-2 mb-3">
      {media.map((m) => (
        <figure key={m.id} className="m-0">
          {m.kind === 'image' ? (
            <img src={m.url} alt={m.caption ?? ''} loading="lazy"
              className="w-full rounded-lg border border-glass-border" />
          ) : m.kind === 'video' ? (
            <video src={m.url} controls preload="metadata"
              className="w-full rounded-lg border border-glass-border" />
          ) : (
            <div className="relative w-full rounded-lg overflow-hidden border border-glass-border" style={{ aspectRatio: '16 / 9' }}>
              <iframe src={m.url} title={m.caption ?? 'YouTube'} loading="lazy"
                allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen className="absolute inset-0 w-full h-full" />
            </div>
          )}
          {m.caption && <figcaption dir="auto" className="text-xs text-zinc-500 mt-1">{m.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

// The main button stays at the bottom of the screen while a long mission scrolls behind it (change:
// jaffa-race-screens; in Jaffa "take a photo" sat below the fold). It sticks inside the mission CARD, so
// every wrapper between it and the card must be `display: contents`.
const DOCK = 'sticky bottom-0 z-10 -mx-5 mt-3 px-5 pt-4 pb-3 rounded-b-2xl bg-gradient-to-t from-white from-75% to-white/0';

export default function TaskRunner({ session, state, stage, onChanged, role = 'sender', senderName, onTakeOver, onOpenChat, onCompletionPending }: {
  session: Session; state: MyTeamState; stage: RunStageRecord; onChanged: () => void;
  /** A completion of the mission in hand was sent (true) or refused (false), so the screen can stop
   *  the race clock at the TAP when this mission ends the race (issue 46). */
  onCompletionPending?: (pending: boolean) => void;
  /** Opens the team↔organizer chat, when the run has one (change: submission-status-truth). */
  onOpenChat?: () => void;
  // Shared team devices (change: team-phones-simple, D3). ONE phone answers for the team; the
  // others are viewers. A viewer may still SEND MEDIA (a photo or clip is evidence, not a guess,
  // and the server accepts it from any attached phone), so on a media mission it gets the normal
  // capture controls. On any other mission its controls are replaced by ONE card that says who is
  // answering and offers "send from my phone": never a screen of greyed-out buttons.
  role?: 'sender' | 'viewer';
  /** The answering phone's name, for the viewer card. */
  senderName?: string;
  /** Take the answering role on this phone (claimController), from the viewer card. */
  onTakeOver?: () => void;
}) {
  const { t } = useT();
  const isViewer = role === 'viewer';
  const ctx = useMemo(
    () => ({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId }),
    [session.ownerUid, session.gameId, session.runId],
  );
  const [busy, setBusy] = useState(false);
  // Same-batch double-tap guard (wave-g robustness #3): `setBusy(true)` is async,
  // so two taps dispatched in ONE React batch (a mobile ghost-tap / jittery tap)
  // both read `busy === false` and BOTH fire the callable before the `disabled`
  // re-render lands — the exact window `useAsyncAction` exists to close. These
  // handlers are heterogeneous (withLocation callbacks, value-returning) so they
  // use the same in-flight-guard PATTERN via a synchronous ref instead: `begin`
  // rejects a re-entrant tap, `end` releases (paired with the existing busy state
  // for the disabled/frozen UI). `submitStationPhoto` is the one whose double-fire
  // is costliest (a wasted second upload), so closing this window matters most for
  // photo/audio even though the server is idempotent under a genuine double-submit.
  const inFlight = useRef(false);
  function begin(): boolean {
    if (inFlight.current) return false; // re-entrant tap in the same batch — ignore
    inFlight.current = true;
    setBusy(true);
    return true;
  }
  function end() {
    inFlight.current = false;
    setBusy(false);
  }
  // The task card's message sink carries BOTH progress ("uploading…") and
  // rejections ("too far"). They used to render identically in neutral grey with
  // no aria-live, so a player could not tell a failure from progress and a screen
  // reader announced neither (change: play-no-silent-failures). The tone now
  // travels with the text; `showError` / `showProgress` are the only writers.
  const [msg, setMsg] = useState<TaskMessage | null>(null);
  const showError    = (text: string) => setMsg({ text, tone: 'error' });
  const showProgress = (text: string) => setMsg({ text, tone: 'progress' });
  const clearMsg     = () => setMsg(null);
  // A wrong ANSWER, as opposed to a failure: drawn as a pill under the inputs, with the tries left.
  const showWrong    = (text: string, detail?: string) => setMsg(detail ? { text, tone: 'wrong', detail } : { text, tone: 'wrong' });
  // The answer verdict on the card (race 10.12 debrief, player feel): `right` holds the picked
  // option or the field green for a moment before the card leaves; `wrong` shakes it. `n` is a
  // fresh stamp per verdict, so two wrong answers in a row shake twice. Keyed by task id, so it
  // can never colour the next mission.
  const [answerVerdict, setAnswerVerdict] = useState<{ taskId: string; kind: 'right' | 'wrong'; n: number } | null>(null);
  // The mission on screen right now, for a timer that outlives the render that set it.
  const liveTaskId = useRef<string | undefined>(undefined);
  const [hint, setHint] = useState<string | null>(null);
  // The mission whose hint request is running (player-simplify C), keyed by task id so it can
  // never mark the next mission's hint as pending; its own double-tap guard, separate from the
  // submit guard, so asking for a hint never freezes the answer controls.
  const [hintPendingFor, setHintPendingFor] = useState<string | null>(null);
  const hintInFlight = useRef(false);
  const [routingError, setRoutingError] = useState(false);
  const [routingAttempt, setRoutingAttempt] = useState(0);
  // Transient "every station is full" state — distinct from routingError so the
  // team sees a friendly waiting card + auto-retry instead of a dead-end.
  const [stationBusy, setStationBusy] = useState(false);
  // Stuck-player guard (change: stuck-player-guards): the host-help affordance is
  // remembered PER TASK. As a run-wide boolean nothing ever reset it, so a team
  // that raised the alarm once saw "sent" on every later task and could never call
  // for help again — on the only escape hatch a stuck geofence player has.
  const [helpSentFor, setHelpSentFor] = useState<string | null>(null);
  // A located `field` check-in has no background watcher (unlike geofence), so a
  // permanently-denied GPS permission used to be a dead end: warn + stop, with no
  // in-card route to a human. This latches on a GPS failure for a located field
  // task and surfaces the SAME requestHelp affordance the geofence/blocked cards
  // use. Reset whenever the task changes (below, with hint/msg).
  const [fieldGpsFailed, setFieldGpsFailed] = useState(false);
  // photo-instead-of-gps (debrief #8): which sealed mission this phone's GPS could not prove.
  const [arrivalGpsFailedFor, setArrivalGpsFailedFor] = useState<string | null>(null);
  // Asking again (Ahiya, 14.12): the location card reloaded the page so the browser would ask again;
  // show it right away so its prompt and its answer are on screen.
  const [gpsReaskAfterReload, setGpsReaskAfterReload] = useState(() => gpsReaskPending(ctx.runId));
  // Issue 46 (Ahiya, 2026-10-06): "ברגע שאני לוחץ סמן כהושלם הטיימר חייב להפסיק". The mission whose
  // completion is on its way: its countdown stands still from the TAP until the next mission replaces
  // the card, and runs again only if the send is refused. Keyed by task id, so it can never freeze
  // the next mission's clock.
  const [stoppedFor, setStoppedFor] = useState<string | null>(null);
  function stopClocks(taskId: string | undefined) { if (taskId) setStoppedFor(taskId); onCompletionPending?.(true); }
  function resumeClocks() { setStoppedFor(null); onCompletionPending?.(false); }
  // Blocked-player guidance (change: blocked-player-guidance): the server's own
  // verdict for the safe-zone soft-pause, straight off the routing response. The
  // out-of-bounds card used to render from the `team.outOfBounds` BOOLEAN alone and
  // said the same accusatory sentence for "you walked out" and "we could not place
  // you". This is read-only information — nothing here decides the block.
  const [blockInfo, setBlockInfo] = useState<{ reason: string | null; metersOutside: number | null } | null>(null);
  // Single in-flight guard: a slow requestNextTask must not be re-fired on every
  // poll/re-render while the team is unassigned (thundering herd).
  const routingInFlight = useRef(false);

  // Optimistic card-out (change: optimistic-card-out): on a server-confirmed
  // success the outgoing task card plays a brief slide+fade before the run
  // advances, so a correct answer shows forward motion at 0ms of the transition.
  // Correctness NEVER depends on the animation — progression is driven only by a
  // bounded JS timer (or a synchronous call under reduced motion), never by an
  // animationend/transitionend event. So a dropped/janky/skipped animation still
  // advances the run. `exiting` toggles the .rp-card-exit class on the card.
  // Keyed by the mission that is leaving (overnight UX P6): when the next mission lands during the
  // exit, it must enter, not inherit the fade-out of the card before it.
  const [exitingId, setExitingId] = useState<string | null>(null);
  const exitTimer = useRef<number | null>(null);
  // Clear a pending card-out timer on unmount so navigating away mid-exit is a
  // harmless no-op (no double-advance, no setState on an unmounted component).
  useEffect(() => () => { if (exitTimer.current !== null) window.clearTimeout(exitTimer.current); }, []);
  // Advance the run on a CONFIRMED success. If motion is allowed, mark the card
  // exiting and defer onChanged by a BOUNDED timer; otherwise advance now. The
  // one-shot guard is a local `fired` closure so it is scoped to THIS submission
  // (a component-level ref would strand a later task in the same stage). Resetting
  // `exiting` on advance keeps the next card/Working from inheriting the fade.
  function advanceWithCardExit() {
    // Every success path that moves the team on comes through here: the clocks stop now, not when
    // the next mission arrives (issue 46).
    stopClocks(task?.id);
    let fired = false;
    const runOnChanged = () => { if (fired) return; fired = true; exitTimer.current = null; setExitingId(null); setHeldTask(null); onChanged(); };
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const plan = resolveCardExit(reduced);
    if (!plan.animate) { runOnChanged(); return; }
    setExitingId(task?.id ?? null);
    exitTimer.current = window.setTimeout(runOnChanged, plan.delayMs);
  }

  // A RIGHT answer: hold the card green for VERDICT_HOLD_MS (under half a second), then the usual
  // exit. The clocks stop at once, so the hold never costs a racing team time; under reduced
  // motion there is no hold at all. If the poll has already moved the card on, the timer does
  // nothing: the next mission is on screen and must not be advanced again.
  function celebrateThenAdvance() {
    const id = task?.id;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // A survey has no right answer, so it has nothing to hold green for.
    const hold = task?.type === 'survey' ? 0 : verdictHoldMs(reduced);
    if (!id || hold === 0) { noteAnswerSettled(); advanceWithCardExit(); return; }
    stopClocks(id);
    // The stage cleared overlay waits for this peak to finish (lib/peakOrder.ts).
    notePeakStarted(Date.now());
    // The one peak (overnight UX P1): the green banner below reads this verdict, and the buzz
    // replaces the generic success tap the cue just fired. The sound stays the existing cue.
    setAnswerVerdict({ taskId: id, kind: 'right', n: Date.now() });
    peakBuzz('right');
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => {
      exitTimer.current = null;
      if (liveTaskId.current === id) advanceWithCardExit();
    }, hold);
  }

  // Keep THIS card on screen while its answer is in flight (see `heldTask`).
  function holdCard() { if (task) { setHeldTask(task); noteAnswerSent(Date.now()); } }
  function releaseCard() { setHeldTask(null); noteAnswerSettled(); }

  // A WRONG answer: shake what was picked or typed and play the one cue reserved for it.
  function markWrong() {
    const id = task?.id;
    if (id) setAnswerVerdict({ taskId: id, kind: 'wrong', n: Date.now() });
    feedback('wrong');
  }

  // The task currently assigned to this team: in the active stage, or a VISIT an operator sent it to
  // in another stage (currentAssignedRec; overnight 2026-09-29, the phone showed no mission for it).
  const assignedRec = currentAssignedRec(stage, state.team.stages);
  const unassigned  = stage.tasks.filter((t) => t.status === 'unassigned');

  // M2 / wave-f (next-task-regression, Bug A): are ALL remaining (unassigned)
  // tasks GENUINELY gated (routing cannot hand any of them out yet)? wave D omits
  // non-assigned task content from the payload, so we can no longer look a task up
  // in `activeStageTasks` to answer this (that lookup is always undefined now and
  // made EVERY unassigned task look "locked" — a false dead-end even while routing
  // could assign one this instant). The authoritative signal is the server's
  // `lockedTaskIds` (release/unlock-gated ids), driven by game-rule + team-record
  // state, not by whether content happens to be on the wire.
  const lockedIds = state.lockedTaskIds ?? [];
  const allRemainingLocked = unassigned.length > 0
    && unassigned.every((rec) => lockedIds.includes(rec.taskId));

  // If multi-task stage and nothing assigned yet, request a routing decision once.
  // A failed request surfaces a retryable error instead of an infinite spinner.
  // Every phone asks, viewers included (D15, race 14.10): a team whose controller phone had gone
  // was left with viewers that never asked, and so with no mission at all. The server returns the
  // mission already in flight, so a second phone asking cannot hand the team a second one.
  useEffect(() => {
    if (assignedRec || unassigned.length === 0) return;
    if (routingInFlight.current) return; // don't stampede a slow request
    routingInFlight.current = true;
    setRoutingError(false);
    // wave-f (next-task-regression, Bug B): routing does NOT require a GPS fix —
    // the server defaults an absent location to a constant and routes by load
    // (requestNextTask: `teamLoc = lat/lng ?? {0,0}`). So a GPS denial/timeout
    // must NOT map to the terminal "couldn't get your next task" dead-end (a 5 s
    // timeout indoors / on a permission prompt is common, and the retry just
    // re-timed-out). We try for a precise fix, but on failure route WITHOUT coords
    // (degraded transit, still assigns) instead of erroring. `routingError` now
    // fires ONLY on a genuine requestNextTask rejection — its honest meaning.
    const requestRouting = (coords?: { lat: number; lng: number }) =>
      requestNextTask({ ...ctx, ...(coords ?? {}) })
        .then((res) => {
          if (res.outOfBounds) {
            // The safe-zone soft-pause. Keep the server's reason + distance so the
            // card can say WHICH block this is and how far back the boundary is.
            setBlockInfo({ reason: res.reason ?? null, metersOutside: res.metersOutside ?? null });
            setStationBusy(false);
            routingInFlight.current = false;
            return;
          }
          setBlockInfo(null);
          if (res.reason === 'stationsFull') {
            // Transient: every eligible station is at capacity. Show the waiting
            // card and auto-retry with backoff rather than dead-ending on an error
            // that retry could never clear.
            setStationBusy(true);
            window.setTimeout(() => {
              routingInFlight.current = false;
              setRoutingAttempt((n) => n + 1);
            }, 5000 + Math.random() * 3000);
            return;
          }
          setStationBusy(false);
          routingInFlight.current = false;
          onChanged();
        })
        .catch(() => { routingInFlight.current = false; setRoutingError(true); });
    // player-ux-night-1227: a fresh GPS fix could take 5 s before the request was even sent, so the
    // next mission hung on "picking your mission". The watcher's recent fix, or a short wait.
    void routingFix(withLocation).then((fix) => requestRouting(fix ?? undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignedRec, unassigned.length, routingAttempt]);

  // Routing wait (change: play-no-silent-failures): "finding your next task" used
  // to be a motionless sentence with no spinner and no escape, able to sit for the
  // whole ~70s callable deadline. Track the wait so the card can reveal a retry.
  const [routingWaitMs, setRoutingWaitMs] = useState(0);
  useEffect(() => {
    if (assignedRec || unassigned.length === 0) return;
    setRoutingWaitMs(0);
    const started = Date.now();
    const id = window.setInterval(() => setRoutingWaitMs(Date.now() - started), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignedRec?.taskId, unassigned.length, routingAttempt]);

  const liveTask: SafeTask | undefined = assignedRec
    ? state.activeStageTasks.find((t) => t.id === assignedRec.taskId)
    : undefined;
  // The answer card stays on screen while its answer is in flight (race 10.12 debrief, player
  // feel). The server writes the completion AND the next assignment before the callable returns,
  // and the team-document listener refreshes on that write, so the next mission used to replace
  // the card before the reply arrived: a right answer could never be shown as right. Held only
  // from send to verdict (+ the green moment); a wrong answer or a failure releases it at once,
  // and a safety timer releases it whatever happens, so a stuck hold can never strand a team.
  const [heldTask, setHeldTask] = useState<SafeTask | null>(null);
  useEffect(() => {
    if (!heldTask) return;
    const id = window.setTimeout(() => setHeldTask(null), HELD_CARD_MAX_MS);
    return () => window.clearTimeout(id);
  }, [heldTask]);
  const task: SafeTask | undefined = heldTask ?? liveTask;
  // Read by celebrateThenAdvance's timer: it advances only the mission it celebrated.
  useEffect(() => { liveTaskId.current = task?.id; });
  // The verdict that belongs to the mission on screen (a stale one from the last mission is ignored).
  const verdictHere = answerVerdict && task && answerVerdict.taskId === task.id ? answerVerdict : null;
  const verdictKind = verdictHere?.kind ?? null;
  const wrongNonce = verdictHere?.kind === 'wrong' ? verdictHere.n : 0;

  // ── The automatic second press (change: arrival-needs-a-usable-fix) ─────────
  //
  // The server refuses a fix too coarse to prove arrival and asks the player to hold
  // still; COARSE_FIX_GRACE_MS later it accepts regardless. Without this, the player
  // has to work that out and press again themselves — and the message does not say
  // "press again in ten seconds", because putting a number on it would document the
  // way through the gate.
  //
  // So the app presses for them, exactly ONCE per mission. One press, a short "hold
  // still", and it resolves itself. A second refusal is left alone: by then the
  // window has passed and anything still refusing is a real problem the player needs
  // to see, not something more waiting will fix.
  const coarseRetryRef = useRef<number | null>(null);
  const coarseRetriedFor = useRef<string | null>(null);
  // TaskRunner does NOT remount between missions (see the keying note on the entry
  // components), so a pending retry from the previous mission would fire against the
  // next one. Cancel on every task change, and on unmount.
  useEffect(() => () => {
    if (coarseRetryRef.current !== null) {
      window.clearTimeout(coarseRetryRef.current);
      coarseRetryRef.current = null;
    }
  }, [assignedRec?.taskId]);

  // Clear a revealed hint / message when the assigned task changes.
  useEffect(() => {
    setHint(null); setMsg(null); setFieldGpsFailed(false);
    setJustSent(null); setReplacingFor(null);
    setMediaStage(IDLE_MEDIA_STAGE);
  }, [assignedRec?.taskId]);

  // Wrong-answer cost (change: wrong-answer-cost): what a wrong answer just cost,
  // and the retry lockout it started. The SERVER is the only authority (it
  // re-checks on submit); this drives the countdown and stops the player from
  // spending a call they already know will be refused.
  // SCOPED TO THE TASK IT WAS EARNED ON. TaskRunner outlives a reassignment (see
  // the hint/message reset above), so a bare number would carry task A's lockout
  // onto task B — a team whose task expired, was skipped by staff, or was
  // re-routed in a partial stage would find B's submit button dead with a
  // countdown naming no reason. Keyed state makes a task change clear it.
  const [cooldown, setCooldown] = useState<{ taskId: string | null; until: number }>(
    { taskId: null, until: 0 },
  );
  const cooldownUntil = cooldown.taskId === (assignedRec?.taskId ?? null) ? cooldown.until : 0;
  const setCooldownUntil = (until: number) => {
    const taskId = assignedRec?.taskId ?? null;
    // Raise-only WITHIN one task, so an out-of-order response can't shorten a
    // live lockout; a different task replaces it outright.
    setCooldown((c) => (c.taskId === taskId ? { taskId, until: Math.max(c.until, until) } : { taskId, until }));
  };
  // Wrong-answer retry lockout (changes: wrong-answer-cost, retry-lockout-clock-skew).
  // The server decides the lockout against its OWN clock and ships a REMAINING
  // DURATION (`answerCost.cooldownRemainingMs`, and `retryAfterMs` on every wrong
  // submission). We immediately turn that duration into a deadline on the LOCAL
  // clock — the same clock the tick below reads — so both sides of the countdown
  // subtraction come from one clock and device clock skew cancels exactly. Before
  // this, an absolute server instant was compared to the device clock, so a phone
  // running hours behind froze its own answer controls for hours.
  // The absolute `cooldownUntil` is used ONLY as a fallback for a server that has
  // not shipped the duration yet, and it is still the server's authority that
  // decides: this state merely stops the player spending a call it will refuse.
  const applyServerLockout = (remainingMs: number | undefined, legacyUntil: number | undefined) => {
    if (typeof remainingMs === 'number' && Number.isFinite(remainingMs) && remainingMs > 0) {
      setCooldownUntil(Date.now() + remainingMs);
    } else if (remainingMs === undefined && typeof legacyUntil === 'number' && legacyUntil > 0) {
      setCooldownUntil(legacyUntil);
    }
  };
  const serverCooldownMs = task?.answerCost?.cooldownRemainingMs;
  const serverCooldownUntil = task?.answerCost?.cooldownUntil;
  useEffect(() => {
    applyServerLockout(serverCooldownMs, serverCooldownUntil);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverCooldownMs, serverCooldownUntil, assignedRec?.taskId]);
  // photo-instead-of-gps: when a sealed mission opens (GPS, or the organizer let the team in),
  // a GPS error from the door must not stay under the opened mission.
  const sealedNow = task?.arrivalPending === true;
  const wasSealed = useRef(sealedNow);
  useEffect(() => {
    if (wasSealed.current && !sealedNow) setMsg(null);
    wasSealed.current = sealedNow;
  }, [sealedNow]);
  // The arrival moment (overnight UX P5): a mission this phone saw SEALED that is open now gets
  // "you made it" for ARRIVAL_MOMENT_MS, a pulse and a buzz. Visual only: the mission body renders
  // under it at once (the veil is aria-hidden), and a reload never replays it.
  const seenSealed = useRef<string[]>([]);
  const [arrivedFor, setArrivedFor] = useState<string | null>(null);
  const openTaskId = task?.id;
  useEffect(() => {
    if (!openTaskId) return;
    if (isArrivalMoment(seenSealed.current, openTaskId, sealedNow)) {
      seenSealed.current = seenSealed.current.filter((x) => x !== openTaskId);
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      setArrivedFor(openTaskId);
      peakBuzz('arrival');
      return;
    }
    seenSealed.current = rememberSealed(seenSealed.current, openTaskId, sealedNow);
  }, [openTaskId, sealedNow]);
  useEffect(() => {
    if (!arrivedFor) return;
    const id = window.setTimeout(() => setArrivedFor(null), ARRIVAL_MOMENT_MS);
    return () => window.clearTimeout(id);
  }, [arrivedFor]);
  const [cooldownNow, setCooldownNow] = useState(() => Date.now());
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    setCooldownNow(Date.now());
    const id = window.setInterval(() => setCooldownNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);
  const cooldownLeft = cooldownRemainingSeconds(cooldownUntil, cooldownNow);

  // Wrong answers seen on THIS device, this session (change: play-touch-rtl-a11y).
  // The participant payload carries smart.attemptLimit but never the team's
  // server-side taskAttempts, so this is an optimistic lower bound on attempts
  // used — which makes the "attempts left" it feeds an UPPER bound, never an
  // understatement. The server stays the only authority on the real cap.
  //
  // MUST stay above the `if (!task)` early returns below. It used to sit next to
  // its only reader (`applyAnswerCost`), *after* them — so any render with no
  // assigned task ran one hook fewer than the render before it, and React threw
  // #300 "rendered fewer hooks than expected", crashing the whole tree to the
  // ErrorBoundary. `task` is null whenever routing has not yet handed back the
  // next mission, so this fired on SOME (not all) task transitions — whichever
  // ones actually rendered the waiting state. That intermittency is why it read
  // as random in production: the callable had already succeeded server-side, so
  // the player saw "something went wrong" on an action that had really worked,
  // and a reload resumed with the points banked.
  const [wrongAttempts, setWrongAttempts] = useState<Record<string, number>>({});

  // ── Rehearsal control (change: test-drive-rehearsal-control) ───────────────
  // A creator pressing "בדיקה" walks their own game from a desk, where three
  // things a real player has are missing: they are not standing at the place,
  // they do not remember the answer they wrote weeks ago, and there is no staff
  // member to approve a photo. ONE button resolves whichever of those THIS
  // mission needs, so the control is in the same spot and means the same thing
  // everywhere — instead of the three scattered, type-specific bypasses this
  // replaces.
  //
  // Answers are FILLED IN, never auto-submitted: the human still presses the
  // mission's own submit button, so the real submit → scoring → routing path
  // runs exactly as it does for a player. That is the point of a rehearsal.
  const [rehearsal, setRehearsal] = useState<{ taskId: string; value?: string; order?: string[] } | null>(null);
  const [rehearsing, setRehearsing] = useState(false);
  const fillFor = (id: string) => (rehearsal?.taskId === id ? rehearsal.value : undefined);

  // Every interactive element freezes for viewers; a submission that loses a
  // race with a mid-flight control transfer maps to a friendly localized message.
  // ── One submission per press, not per press-until-routing (live run 2026-09-17) ──
  //
  // "After I pressed send on the video it DID submit, but it still let me submit it
  // again, and that wastes memory." Exactly right: `end()` clears `busy` the moment the
  // callable resolves, while the mission stays on screen until routing hands back the
  // next one. In that window the control is live with the clip still loaded, so one
  // more press re-uploads the whole file - 4.6MB in that run.
  //
  // ── The submission's truth (change: submission-status-truth) ──────────────────
  //
  // That window used to be closed by a `sentFor` latch folded into `frozen`. It closed
  // the window, and it also produced the three worst screens of the 2026-09-25 report,
  // reproduced in the running app: an upload bar reading "starting upload" plus a button
  // stuck on "working" for the WHOLE review wait (UploadProgress rendered on `busy`,
  // and `busy` was `frozen`); a rejection card saying "try again" above controls the
  // latch kept disabled (it only cleared on a task change, and a rejection keeps the
  // task); and a pending submission that vanished on reload (it lived only in `msg`).
  //
  // Now the SERVER record drives the screen (lib/submissionStatus.ts), and `justSent`
  // bridges the gap until the team snapshot carries it: that is what still closes the
  // double-send window. `mediaStage` is this device's own in-flight step.
  const [justSent, setJustSent] = useState<
    { taskId: string; status: 'pending' | 'approved'; submittedAt: string; photoUrl: string } | null
  >(null);
  const [mediaStage, setMediaStage] = useState<
    { taskId: string | null; stage: 'idle' | 'uploading' | 'saving'; failed: SubmissionFailReason | null }
  >(IDLE_MEDIA_STAGE);
  // "Send a different one" while waiting for approval re-opens the capture controls.
  const [replacingFor, setReplacingFor] = useState<string | null>(null);
  const upload = useUploadStore();

  // Photo, audio and video missions are all `type: 'photo'` (audio/video carry smart.captureKind).
  // Stated positively, so a mission type added later is never mistaken for a media mission.
  const isMediaMission = task?.type === 'photo';
  // The UI is frozen only for a viewer on a NON-media mission (team-phones-simple D3); a viewer
  // may send media. Routing and answers stay with the answering phone via `isViewer`.
  const readOnly = isViewer && !isMediaMission;
  const frozen = busy || readOnly;
  const submissionRecord = task
    ? pickSubmissionRecord(
      (state.team as { taskSubmissions?: Record<string, SubmissionServerRecord> }).taskSubmissions?.[task.id],
      justSent && justSent.taskId === task.id ? justSent : null,
    )
    : null;
  const stageHere = task && mediaStage.taskId === task.id ? mediaStage : { stage: 'idle' as const, failed: null };
  const phase: SubmissionPhase = submissionPhase({
    local: {
      preparing: false,
      uploading: stageHere.stage === 'uploading',
      uploadPct: upload.pct,
      retrying: stageHere.stage === 'uploading' && upload.retrying,
      saving: stageHere.stage === 'saving',
      failed: stageHere.failed,
    },
    server: submissionRecord,
  });
  const showWaitingCard = isMediaMission && !!task && submissionStands(phase) && replacingFor !== task.id;

  // ── Everyone does their part (change: every-member-plays) ──────────────────
  //
  // `requiredContributors` is reduced HERE to the devices actually attached, the same
  // way the server reduces it at submit time, so the two never disagree about what the
  // team is waiting for. A mission authored for four contributors and played by a team
  // of two shows "0 of 2", not an impossible "0 of 4".
  // The organizer's verdict on THIS mission's submission (change:
  // rejection-tells-the-player). `task` is undefined while routing hands back the
  // next mission, and the helper is silent on that, so no notice can flash between
  // missions.
  // ── A captured photo must outlive a remount (change: photo-survives-a-remount) ──
  //
  // Diagnosed from the live run of 2026-09-17, run A20PW01e22Uim8p7XEVK. The player
  // submitted on סחר חליפין, the picture vanished and they were back on the capture
  // screen; they shot it again and it went through. The server logs show exactly that:
  // the upload SUCCEEDED (83KB written to disk at 08:29:41) and no submitStationPhoto
  // ever followed it. Two independent faults compounded.
  //
  // 1. The capture lived only in PhotoEntry's own useState. `task` is null whenever
  //    routing has not handed back a mission, and TaskRunner early-returns then - so a
  //    routing round-trip, a reconnect or any refresh unmounted PhotoEntry and took the
  //    photo with it.
  // 2. A successful upload was thrown away when the submit that followed it failed, so
  //    the retry re-uploaded the same picture. That is why the run left an orphan file
  //    on disk with no submission attached.
  //
  // Keyed by task id, like PhotoEntry's own `key`, so a photo can never cross into the
  // next mission - the failure that `key` was added to prevent. Cleared on success.
  const capturedRef = useRef<Map<string, { file: File; sent?: boolean }>>(new Map());

  // The capture-time upload (change: media-upload-reliability, D1/D4). Every kind starts uploading
  // the moment its capture exists, so the transfer overlaps the player looking at their own photo
  // or clip, and send only awaits it (usually already landed) and saves. A retake aborts the old
  // transfer; a failed SUBMIT reuses the landed upload instead of sending every byte again.
  // One instance for the life of TaskRunner (it is not remounted between missions); entries are
  // keyed by task id so a mission can never be handed another mission's upload.
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [, setUploadsVersion] = useState(0);
  const pendingRef = useRef<PendingUploads<{ url: string; contentType: string }> | null>(null);
  if (!pendingRef.current) {
    pendingRef.current = createPendingUploads(
      (blob, contentType, signal, taskId) => (
        contentType.startsWith('image/') || contentType.startsWith('audio/')
          ? uploadTaskMedia(contentType.startsWith('image/') ? 'photo' : 'audio', blob, { runId: sessionRef.current.runId, taskId, contentType, signal })
          : uploadVideoRef.current(blob, contentType, signal, taskId)
      ),
      () => setUploadsVersion((v) => v + 1),
    );
  }
  const pending = pendingRef.current;

  // Resumable clip streams, one per task (video-upload-speed D4). A recorded take streams while it
  // is filmed; anything else (a picked file, a WebKit one-blob recording) gets a stream at send, so
  // every clip resumes from the server's offset instead of restarting. Where there is no session
  // route (emulator lane, or an older server) it falls back to the plain upload.
  const streamsRef = useRef(new Map<string, StreamUpload>());
  function dropStream(taskId: string) {
    const s = streamsRef.current.get(taskId);
    if (s) { s.abort(); streamsRef.current.delete(taskId); }
  }
  function startStream(taskId: string, contentType: string) {
    dropStream(taskId);
    const s = createVideoStream({ runId: sessionRef.current.runId, taskId, contentType });
    if (s) streamsRef.current.set(taskId, s);
  }
  async function uploadVideo(blob: Blob, contentType: string, signal: AbortSignal, taskId: string): Promise<{ url: string; contentType: string }> {
    let s = streamsRef.current.get(taskId);
    if (!s || !s.matches(blob)) {
      dropStream(taskId);
      s = createVideoStream({ runId: sessionRef.current.runId, taskId, contentType }) ?? undefined;
      if (s) { s.append(blob); streamsRef.current.set(taskId, s); }
    }
    if (s) {
      try {
        const url = await finishVideoStream(s, blob, signal);
        streamsRef.current.delete(taskId);
        return { url, contentType: normalizeContentType(contentType) };
      } catch (e) {
        const code = String((e as { code?: unknown })?.code ?? '');
        if (code !== 'session/unsupported' && code !== 'session/mismatch') throw e;
        streamsRef.current.delete(taskId);
      }
    }
    return uploadTaskMedia('video', blob, { runId: sessionRef.current.runId, taskId, contentType, signal });
  }
  // The pending-upload starter is created once; it reaches the current uploadVideo through a ref.
  const uploadVideoRef = useRef(uploadVideo);
  uploadVideoRef.current = uploadVideo;

  // A video's poster frame (video-upload-speed D7), started the moment the clip exists so it rides
  // along with the capture-time upload. One per task; a retake replaces it. Resolves to a URL or
  // undefined, never rejects.
  const posterRef = useRef<{ taskId: string; blob: Blob; promise: Promise<string | undefined> } | null>(null);
  function posterFor(taskId: string, blob: Blob): Promise<string | undefined> {
    const cur = posterRef.current;
    if (cur && cur.taskId === taskId && cur.blob === blob) return cur.promise;
    const runId = sessionRef.current.runId;
    const promise = (async () => {
      try {
        const frame = await capturePosterFrame(blob);
        if (!frame) return undefined;
        return await uploadTaskPoster(frame, { runId, taskId: posterTaskId(taskId) });
      } catch {
        return undefined;
      }
    })();
    posterRef.current = { taskId, blob, promise };
    return promise;
  }

  const verdict = submissionVerdict(state.team, task?.id);
  const attachedDevices = Math.max(1, new Set(state.team.deviceUids ?? [state.team.id]).size);
  const contributorsNeeded = effectiveContributorRequirement(
    task?.requiredContributors, attachedDevices,
  );
  const contributedUids = (task && state.team.taskContributions?.[task.id]) || [];
  const myUid = uid();
  // One rule for what the phone shows (contributionView, Ahiya 2026-10-05): the submitting phone
  // counts as having done its part, so a one-phone team sees no extra button at all.
  const contribution = contributionView({
    need: contributorsNeeded, contributors: contributedUids, myUid, isSender: !isViewer,
  });
  const [contributing, setContributing] = useState(false);
  async function contribute() {
    if (!task || contributing) return;
    setContributing(true);
    try {
      await contributeToTask({ ...ctx, taskId: task.id });
      onChanged();
    } catch (e) {
      // A contribution is additive and idempotent, so a failure costs nothing and the
      // player can simply tap again - but it must still SAY so. CLAUDE.md records a
      // safety callable whose silent catch left a stuck player with no feedback.
      setMsg(submitError(e, t.task.failed));
    } finally { setContributing(false); }
  }
  // The GRADED answer controls additionally freeze during a wrong-answer retry
  // lockout. Deliberately narrower than `frozen`: a cooling-down team can still
  // reveal a hint, call for help, or trigger SOS.
  const answerFrozen = frozen || cooldownLeft > 0;
  // A residual storage-path rejection (change: fix-photo-camera-capture): normal
  // camera capture always uploads to the team folder, but map any leftover
  // storage-path error to plain "retake" copy rather than the developer message.
  function isStoragePathError(e: unknown): boolean {
    const raw = e instanceof Error ? e.message : '';
    return /team folder|could not be saved|לתיקיית הקבוצה|לשמור את התמונה/.test(raw);
  }

  // Returns the classification, not just the text: every value this produces is
  // a rejection, so it is always the 'error' tone. Callers pass it to setMsg.
  function submitError(e: unknown, fallback: string): TaskMessage {
    const raw = e instanceof Error ? e.message : '';
    // attached-phone-uploads: the upload route refused this device's folder. Its own sentence,
    // because a generic "upload failed" is what hid the second-phone bug for months.
    if ((e as { code?: unknown } | null)?.code === 'storage/not-your-folder') {
      return { text: t.task.uploadNotAllowedHere, tone: 'error' };
    }
    if (raw.includes('not-controller')) {
      // not-controller-explained (race 10.12 debrief #23, מ13): say who answers now and how to take
      // it back, and refresh at once so this phone shows the viewer card with its take-over button.
      void onChanged();
      return { text: t.devices.controlMoved, tone: 'error' };
    }
    if (raw.includes('same-media-rejected-twice')) return { text: t.task.resendSamePhotoRefused, tone: 'error' };
    // The common server rejections are stable English `failed-precondition`
    // messages — localize them (keeping the distance number) instead of leaking
    // untranslated text to the player.
    const tooFar = raw.match(/Too far from the spot \((\d+)\s*m away\)/i);
    if (tooFar) return { text: t.task.tooFar({ m: Number(tooFar[1]) }), tone: 'error' };
    if (raw.includes('Not within the POI radius')) return { text: t.task.notWithinRadius, tone: 'error' };
    if (raw.includes('This task has expired')) return { text: t.task.submitExpired, tone: 'error' };
    if (raw.includes('Location required to check in here')) return { text: t.task.locationRequired, tone: 'error' };
    if (raw.includes('keep following the clue')) return { text: t.task.notHereYet, tone: 'error' };
    if (raw.includes('This task is not available yet')) return { text: t.task.notAvailableYet, tone: 'error' };
    if (raw.includes('No hint available')) return { text: t.task.noHint, tone: 'error' };
    if (raw.includes('already finished')) return { text: t.task.raceFinished, tone: 'error' };
    if (raw.includes('No active stage')) return { text: t.task.noActiveStageSubmit, tone: 'error' };
    if (raw.includes('not found')) return { text: t.task.stateGone, tone: 'error' };
    // Default: NEVER leak an un-whitelisted English server message into a
    // Hebrew-default participant app — fall back to the localized copy.
    return { text: fallback, tone: 'error' };
  }

  // M4: don't fire a submit while offline — the callable would fail with a raw
  // network error on tap. Short-circuit with a localized nudge instead (the
  // ConnectionBanner already shows the offline state). Returns true when blocked.
  //
  // Stuck-player guard (change: stuck-player-guards): `navigator.onLine` is a
  // browser heuristic that reads false on some WORKING connections, and when it is
  // wrong it is cleared only by an `online` event that never fires. Blocking on it
  // unconditionally was a live button that did nothing, forever. The gate now
  // nudges ONCE per task and then defers to the network — the server is the
  // authority and will reject if the submission truly cannot be made.
  const offlineNudgedFor = useRef<string | null>(null);
  const offlineNudge = useRef<string | null>(null);
  useEffect(() => {
    const back = () => setMsg((cur) => withoutOfflineNudge(cur, offlineNudge.current));
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  function blockedOffline(offlineMsg: string = t.task.offlineSubmit): boolean {
    const gate = offlineSubmitGate({
      online: typeof navigator === 'undefined' ? undefined : navigator.onLine,
      nudgedForTaskId: offlineNudgedFor.current,
      taskId: assignedRec?.taskId ?? '',
    });
    offlineNudgedFor.current = gate.nudgedForTaskId;
    if (gate.blocked) {
      offlineNudge.current = `${offlineMsg} ${t.task.offlineTapAgain}`;
      showError(offlineNudge.current);
      return true;
    }
    return false;
  }

  if (!task) {
    // Station-full waiting state (WO-1): a transient, auto-retrying card — never
    // the terminal routingError. Shown only while we're not already erroring out.
    if (stationBusy && !routingError) {
      return (
        <Card className="p-6 text-center space-y-2">
          <div className="flex justify-center text-ink-amber"><Icon name="hourglass" className="w-8 h-8" /></div>
          <p className="text-sm font-semibold text-zinc-200">{t.task.stationBusyTitle}</p>
          <p className="text-xs text-zinc-500">{t.task.stationBusyBody}</p>
        </Card>
      );
    }
    if (routingError) {
      return (
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-ink-alert">{t.task.routingError}</p>
          <Button onClick={() => { setRoutingError(false); setRoutingAttempt((n) => n + 1); }}>
            {t.task.retryRouting}
          </Button>
        </Card>
      );
    }
    // M1: the server soft-pauses routing while the team is outside the play area.
    //
    // blocked-player-guidance: this card used to be the whole story — one accusatory
    // sentence, no distance, no re-check, no human — for FOUR different situations
    // the server already distinguishes. It now renders the server's own verdict:
    // what is blocking them, how far back it is (only when the server vouched for
    // that number), that staff can release them, and both escape hatches. The client
    // still decides nothing: "check again" is a SERVER round trip, and there is no
    // path here that clears the block locally.
    if (state.team.outOfBounds || blockInfo) {
      const guidance = blockedGuidance({ reason: blockInfo?.reason, metersOutside: blockInfo?.metersOutside });
      const blockedHelpSent = helpAlreadySent(helpSentFor, BLOCKED_HELP_KEY);
      const copy = guidance.kind === 'outside'
        ? { icon: 'alert' as IconName, title: t.task.outOfBoundsTitle, body: t.task.outOfBoundsBody }
        : guidance.kind === 'unconfirmed'
          ? { icon: 'antenna' as IconName, title: t.task.locationUnsureTitle, body: t.task.locationUnsureBody }
          : guidance.kind === 'released'
            ? { icon: 'checkCircle' as IconName, title: t.task.blockedClearTitle, body: t.task.blockedClearBody }
            : { icon: 'hourglass' as IconName, title: t.task.blockedCheckingTitle, body: t.task.blockedCheckingBody };
      return (
        <Card className="p-6 text-center space-y-2" data-testid="blocked-card" data-blocked-kind={guidance.kind}>
          <div className="flex justify-center text-zinc-300"><Icon name={copy.icon} className="w-8 h-8" /></div>
          <p role="status" aria-live="polite"
            className={`text-sm font-semibold ${guidance.kind === 'released' ? 'text-ink-fire' : guidance.kind === 'outside' ? 'text-ink-alert' : 'text-ink-amber'}`}>
            {copy.title}
          </p>
          <p className="text-xs text-zinc-500">{copy.body}</p>
          {guidance.metersBack != null && (
            <p className="text-xs text-zinc-400" data-testid="blocked-distance">
              {t.task.blockedDistance({ m: guidance.metersBack })}
            </p>
          )}
          <p className="text-xs text-zinc-500">{t.task.blockedStaffCanRelease}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button variant="ghost" data-testid="blocked-recheck" onClick={() => {
              // Ask the SERVER again — that is how a staff release or a recovered
              // fix is discovered. Clear the single-flight ref first, exactly like
              // the routing retry, or the effect short-circuits.
              routingInFlight.current = false;
              setRoutingAttempt((n) => n + 1);
            }}>
              {t.task.blockedCheckAgain}
            </Button>
            {blockedHelpSent
              ? <p className="text-xs text-ink-fire font-medium" data-testid="blocked-help-sent">{t.task.helpSent}</p>
              : <button
                  onClick={() => { void requestHelp(BLOCKED_HELP_KEY); }}
                  data-testid="blocked-help"
                  className="inline-flex items-center min-h-[44px] text-xs font-semibold text-ink-alert bg-rp-alert/10 border border-rp-alert/30 rounded-full px-4 py-2 hover:bg-rp-alert/20">
                  {t.task.requestHelp}
                </button>}
          </div>
        </Card>
      );
    }
    // M2 / wave-f: EVERY remaining task is genuinely gated (server `lockedTaskIds`
    // covers all of them) so routing has nothing to hand out — explain the gate
    // instead of spinning forever. Per wave D privacy the gated task titles are NOT
    // shipped, so the copy no longer promises a visible list.
    if (allRemainingLocked) {
      return (
        <Card className="p-6 text-center space-y-2">
          <div className="flex justify-center text-zinc-400"><Icon name="lock" className="w-8 h-8" /></div>
          <p className="text-sm font-semibold text-zinc-200">{t.task.lockedOnlyTitle}</p>
          <p className="text-xs text-zinc-500">{t.task.lockedOnlyBody}</p>
        </Card>
      );
    }
    // A visible spinner for the whole wait, and after ~12s the same retry the
    // routingError branch already offers, so a slow assignment is never a
    // motionless dead end (change: play-no-silent-failures).
    return (
      <Card className="p-6 text-center">
        <Working messages={[t.task.workingChecking, t.task.workingLocating, t.task.workingPrepping]}>
          {shouldOfferRetry(routingWaitMs, routingAttempt) && (
            <Button variant="ghost" data-testid="routing-retry" onClick={() => {
              // Clear the single-flight guard: the player explicitly asked for
              // another attempt, and without this the effect would short-circuit.
              routingInFlight.current = false;
              setRoutingAttempt((n) => n + 1);
            }}>
              {t.task.retryRouting}
            </Button>
          )}
        </Working>
      </Card>
    );
  }

  // H2: a stuck geofence player is never dead-ended — this raises an SOS/host
  // alert (same channel as the SOS button) so the host can step in. Best-effort
  // location, never blocks on it.
  // `forId` is the id the "sent" state latches onto: the assigned task for a stuck
  // geofence, the BLOCKED_HELP_KEY constant for the blocked card (which has no task
  // at all — it used to latch `task!.id` and could therefore never be raised from
  // there). helpAlreadySent() then re-arms the affordance whenever that id changes.
  async function requestHelp(forId: string) {
    const coords = await new Promise<{ lat?: number; lng?: number }>((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve({});
      // Never wait on a browser that does not answer (7.10 QA): the help call goes out anyway.
      window.setTimeout(() => resolve({}), 9000);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve({}),
        { timeout: 8000 },
      );
    });
    try {
      await triggerSOS({ ...ctx, ...coords });
      // Scoped to the situation it was raised for — a later task re-arms the button.
      setHelpSentFor(forId);
    } catch {
      // This calls triggerSOS — the SAFETY path. PlayScreen's own SOS button has
      // always surfaced a failure (`dialog.alert(t.play.sosFailed)`); this second
      // entry point to the SAME callable swallowed it, so a stuck player tapped
      // "send help", nothing was sent, and nothing on screen said so — the button
      // did not even change state, because `setHelpSentFor` is only reached on
      // success. Reuses the existing copy, which already says what to do instead.
      showError(t.play.sosFailed);
    }
  }

  // Submit a check-in through completeTask (field / self_report / geofence all use
  // it). Sends REAL coords when the argument is present, OMITS them when not — never
  // synthetic at-the-spot coords (that would leak a hidden task's secret location and
  // pollute the movement heatmap). Callers decide when omission is allowed.
  // `onRefused` replaces the generic failure line, for a send the phone knew might be refused (D44).
  async function submitCheckIn(coords?: { lat: number; lng: number; accuracyMeters?: number }, onRefused?: () => void) {
    try { await completeTask({ ...ctx, taskId: task!.id, ...(coords ?? {}) }); feedback('task'); advanceWithCardExit(); }
    catch (e) {
      resumeClocks();
      // A fix too coarse to prove arrival comes back as `unavailable`, NOT as
      // `failed-precondition` (change: arrival-needs-a-usable-fix). The two need
      // different advice: "you are not there" means walk, "we cannot see you well
      // enough" means stand still for a moment. Telling a player at the right spot to
      // walk somewhere is how a check-in becomes a dead end.
      const code = (e && typeof e === 'object' && 'code' in e
        ? String((e as { code?: unknown }).code ?? '') : '').replace(/^functions\//, '');
      // 'progress' and not 'error': the player is probably standing in the right
      // place and the phone simply does not know it yet, so this reads as "nearly
      // there" rather than as a rejection.
      if (code === 'unavailable') {
        setMsg({ text: t.task.fixTooCoarse, tone: 'progress' });
        // Press again for them once the server's grace window has opened — see the
        // note on `coarseRetryRef`. `+1500` clears the window with room for clock
        // skew between this phone and the server, which is the only reason to be
        // generous here: arriving early just gets the same "hold still" back.
        const forTask = task?.id ?? null;
        if (forTask && coarseRetriedFor.current !== forTask && coords) {
          coarseRetriedFor.current = forTask;
          coarseRetryRef.current = window.setTimeout(() => {
            coarseRetryRef.current = null;
            // The mission may have changed while we waited (a staff skip, a
            // force-assign). Re-read it rather than trusting the closure.
            if (!task || task.id !== forTask) return;
            // A FRESH fix, not the stale one that was just refused: ten seconds is
            // usually exactly what a cold GPS needed, so re-sending the old reading
            // would throw away the whole point of waiting.
            withLocation(
              (lat, lng, accuracyMeters) => { void submitCheckIn({ lat, lng, accuracyMeters }); },
              // No fix at all on the retry: leave the "hold still" message standing.
              // The player can still press the button themselves.
              () => undefined,
            );
          }, COARSE_FIX_GRACE_MS + 1500);
        }
      }
      // Only the server's "you must be here" (failed-precondition) is the location refusal the
      // caller asked to word itself; a network or other failure keeps its own honest message.
      else if (onRefused && code === 'failed-precondition') { onRefused(); }
      else { setMsg(submitError(e, t.task.failed)); }
    }
    finally { end(); }
  }

  async function field() {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    stopClocks(task?.id);
    // Issue 46: a mission the server checks WITHOUT a location is sent AT ONCE. It used to wait for a
    // GPS fix first (up to 5 s, or a permission prompt indoors), and the server stamps completion
    // when the call arrives, so that wait was counted in the team's real time. Only an explicitly
    // location-free mission: a PINNED "mark complete" is proximity-checked and still needs its fix.
    if (checkInNeedsNoFix(task)) { void submitCheckIn(); return; }
    withLocation(
      // The accuracy rides along so the server can judge whether this fix is good
      // enough to PROVE arrival (change: arrival-needs-a-usable-fix).
      (lat, lng, accuracyMeters) => { void submitCheckIn({ lat, lng, accuracyMeters }); },
      () => {
        // Test run (server-authoritative run.isTestDrive, tied to the TEST RUN banner):
        // accept the check-in from anywhere so the creator can rehearse from their desk.
        // Send NO synthetic coords — the server bypass keys on the run flag, not location.
        if (session.isTestDrive) { void submitCheckIn(); return; }
        // self_report / locationless tasks need no coordinates: the server enforces
        // proximity only when the task carries real coords, so submit WITHOUT a fix
        // (never synthetic coords) rather than stranding a player who declined the
        // permission prompt. A genuinely located field task still warns and does not
        // submit blind — the server needs its proximity coords.
        if (canCompleteWithoutLocation(task)) { void submitCheckIn(); return; }
        // A genuinely located field task with no fix: SEND IT ANYWAY, and let the server decide
        // (D44, race 14.10). The phone cannot know whether the organizer already let this team
        // in, and the server accepts a let-in as the proof; "המצחינות" were let in at the start and
        // never checked in, because this branch refused to send. Only when the server refuses do
        // we warn, and open the same "request help" escape hatch the geofence/blocked cards use so
        // a player who permanently denied location still has an in-card route to a human.
        void submitCheckIn(undefined, () => {
          setFieldGpsFailed(true);
          showError(t.task.gpsWarning);
        });
      },
    );
  }

  // Geofence auto-fires only on-site; a test run gives the creator an explicit
  // "I'm here" escape hatch (real coords when granted, omitted when not) so the
  // course is walkable from the desk. Only rendered when session.isTestDrive.
  async function geofenceTestCheckIn() {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    withLocation(
      // The accuracy rides along so the server can judge whether this fix is good
      // enough to PROVE arrival (change: arrival-needs-a-usable-fix).
      (lat, lng, accuracyMeters) => { void submitCheckIn({ lat, lng, accuracyMeters }); },
      () => { void submitCheckIn(); },
    );
  }

  // play-task-gating: manual "we got here" for a SEALED hidden-location task.
  // The background watcher already probes on every GPS tick; this covers a player
  // whose last fix is stale. It awards nothing — it only asks the server to
  // re-check proximity and unseal the task. `arrived:false` is a normal answer,
  // not an error, and never carries a distance.
  async function checkArrival() {
    if (blockedOffline(t.task.arrivalNeedsOnline)) return;
    if (!begin()) return;
    clearMsg();
    const submitArrival = async (coords?: { lat: number; lng: number; accuracyMeters?: number }) => {
      try {
        const res = await reportArrival({ ...ctx, taskId: task!.id, lat: coords?.lat, lng: coords?.lng, accuracyMeters: coords?.accuracyMeters });
        if (res.arrived) { showProgress(t.task.arrivalUnlocked); onChanged(); }
        // Probably in the right place with a phone that cannot see it well yet: "stand still",
        // never "walk on" (the same advice the check-in path gives for the same verdict).
        else if (res.retriable) { setMsg({ text: t.task.fixTooCoarse, tone: 'progress' }); setArrivalGpsFailedFor(task!.id); }
        else showError(t.task.notThereYet);
      } catch (e) { setMsg(submitError(e, t.task.notThereYet)); }
      finally { end(); }
    };
    withLocation(
      (lat, lng, accuracyMeters) => { void submitArrival({ lat, lng, accuracyMeters }); },
      () => {
        // Test run: unseal from anywhere (desk rehearsal). No synthetic coords — the
        // server bypass keys on run.isTestDrive, never on faked/leaked hidden coords.
        if (session.isTestDrive) { void submitArrival(); return; }
        showError(t.task.gpsWarning); setArrivalGpsFailedFor(task!.id); end();
      },
    );
  }

  // The rehearsal button's one handler. The SERVER decides what this mission
  // needs — the client only knows the sanitized payload, which by design contains
  // no answers at all — and this dispatches on that verdict.
  async function rehearse() {
    if (!task) return;
    setRehearsing(true);
    clearMsg();
    try {
      const r = await revealTaskAnswer({
        ...ctx,
        taskId: task.id,
        stepIndex: state.team.taskStepProgress?.[task.id] ?? 0,
      });
      if (r.kind === 'answer') {
        // Staged for the human to submit — never auto-submitted.
        setRehearsal({ taskId: task.id, value: r.answer });
      } else if (r.kind === 'ordering') {
        setRehearsal({ taskId: task.id, order: r.order });
      } else if (r.kind === 'approved') {
        // The server approved/completed the media mission; nothing to fill in.
        feedback('task');
        advanceWithCardExit();
      } else if (r.kind === 'arrive') {
        // Defer to the mission's OWN action, so the rehearsal path and the real
        // path stay the same code. Each already falls back to a coordinate-less
        // submit on a test drive, which the server accepts.
        if (task.arrivalPending) { void checkArrival(); }
        else if (task.type === 'geofence') { void geofenceTestCheckIn(); }
        else { void field(); }
      } else {
        // 'none' — a survey has no right answer, and saying so beats a dead button.
        showProgress(t.task.rehearseNothing);
      }
    } catch (e) {
      setMsg(submitError(e, t.task.failed));
    } finally {
      setRehearsing(false);
    }
  }

  async function verify(code: string) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    holdCard();
    let advancing = false;
    try {
      await verifyStationCode({ ...ctx, teamId: state.team.id, taskId: task!.id, code });
      feedback('task');
      advancing = true;
      celebrateThenAdvance();
    } catch (e) {
      if (e instanceof Error && e.message.includes('not-controller')) { showError(t.devices.controlMoved); void onChanged(); return; }
      // lenient-answers: "almost" says which part to check, instead of a bare "wrong code".
      const nm = nearMissFromError(e);
      const copy = !nm ? t.task.wrongCode
        : nm.kind === 'wordOrder' ? t.task.nearMissWordOrder
          : nm.kind === 'word' ? t.task.nearMissWord({ n: nm.index })
            : nm.kind === 'missingWord' ? t.task.nearMissMissingWord
              : t.task.nearMissExtraWord;
      // A wrong CODE shakes and gets the pill; a network or capacity failure keeps the plain line.
      if (isWrongAnswerRejection(e)) { markWrong(); showWrong(copy); } else showError(copy);
    } finally { if (!advancing) releaseCard(); end(); }
  }

  // Approve first, upload in the background (change: background-media-upload). When the mission, or
  // the whole run, approves media automatically, nobody needs to see the file before the team goes
  // on: the server approves on the spot (`mediaDeferred`), the team is routed on, and the upload
  // already in flight is handed to the background queue, which attaches the file when it lands.
  // The server makes the call: when it would NOT approve (a clip outside its length range, or the
  // switch changed), it writes nothing and this returns the reply so the caller uploads first.
  // Returns true when the submission is done.
  async function sendDeferred(
    kind: BgKind, blob: Blob, contentType: string, lengthSeconds?: number,
  ): Promise<{ done: true } | { done: false; lengthHold?: 'short' | 'long' | 'unknown' }> {
    const tk = task!;
    if (tk.smart?.autoApprove !== true && state.run.autoApproveAllMedia !== true) return { done: false };
    const taskId = tk.id;
    setMediaStage({ taskId, stage: 'saving', failed: null });
    const duration = typeof lengthSeconds === 'number' && Number.isFinite(lengthSeconds) && lengthSeconds > 0 ? lengthSeconds : undefined;
    const res = await submitStationPhoto({
      ...ctx, teamId: state.team.id, taskId, mediaDeferred: true, contentType,
      ...(duration !== undefined ? { mediaDurationSec: duration } : {}),
    });
    if (!res.deferred) return { done: false, lengthHold: res.lengthHold };
    // The capture-time upload keeps going; the queue owns it now. A clip's poster rides along and
    // never holds the clip (it resolves to undefined on any failure).
    const upload = pending.handOff(taskId, blob, contentType);
    const poster = kind === 'video' ? posterFor(taskId, blob) : Promise.resolve(undefined);
    const firstTry = Promise.all([upload, poster]).then(([up, posterUrl]) => ({ ...up, ...(posterUrl ? { posterUrl } : {}) }));
    if (kind === 'video') posterRef.current = null;
    await backgroundMedia.enqueue({
      id: `${taskId}-${Date.now()}`, ctx, taskId, kind, contentType, blob,
      ...(duration !== undefined ? { durationSec: duration } : {}), createdAt: Date.now(),
    }, firstTry);
    if (kind === 'photo') capturedRef.current.delete(taskId);
    setJustSent({ taskId, status: 'approved', submittedAt: new Date().toISOString(), photoUrl: '' });
    setMediaStage({ taskId, stage: 'idle', failed: null });
    setReplacingFor(null);
    onChanged();
    return { done: true };
  }

  // Camera capture → compressed upload → submit (change: fix-photo-camera-capture).
  // No pasted-URL path any more, so the "own team folder" storage-path rejection
  // can't be reached by a normal player; the guard maps any residual storage-path
  // error to plain "retake" copy instead of the developer-oriented message.
  async function photo(file: File, mediaHash?: string | null) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    const taskId = task!.id;
    try {
      if ((await sendDeferred('photo', file, 'image/jpeg')).done) return;
      // The upload began when the photo was taken (pendingUpload). If it already landed, or
      // the SUBMIT failed last time, the bytes are on the server and are reused, never re-sent.
      if (!pending.ready(taskId, file)) setMediaStage({ taskId, stage: 'uploading', failed: null });
      const { url } = await pending.take(taskId, file, 'image/jpeg');
      setMediaStage({ taskId, stage: 'saving', failed: null });
      const res = await submitStationPhoto({
        ...ctx, teamId: state.team.id, taskId: task!.id, photoUrl: url,
        // rejected-photo-resend: lets the server recognise a picture it already rejected.
        ...(mediaHash ? { mediaHash } : {}),
      });
      // Landed. Keep the picture, forget its upload: a rejection then shows the player what
      // they sent, and a new send can never quietly re-submit the rejected file.
      pending.forget(taskId);
      capturedRef.current.set(task!.id, { file, sent: true });
      setJustSent({ taskId: task!.id, status: res.autoApproved ? 'approved' : 'pending', submittedAt: new Date().toISOString(), photoUrl: url });
      setMediaStage({ taskId, stage: 'idle', failed: null });
      setReplacingFor(null);
      onChanged();
    } catch (e) {
      setMediaStage({ taskId, stage: 'idle', failed: 'unknown' });
      if (isStoragePathError(e)) showError(t.task.photoSaveRetry); else setMsg(submitError(e, t.task.uploadFailed));
    } finally { end(); }
  }

  // audio-tasks: a recorded clip rides the SAME photo pipeline — upload the blob
  // to Storage, then submitStationPhoto with the declared contentType so the
  // server validates it against the task's captureKind.
  async function audio(blob: Blob, contentType: string) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    const taskId = task!.id;
    try {
      if ((await sendDeferred('audio', blob, contentType)).done) return;
      if (!pending.ready(taskId, blob)) setMediaStage({ taskId, stage: 'uploading', failed: null });
      const up = await pending.take(taskId, blob, contentType);
      setMediaStage({ taskId, stage: 'saving', failed: null });
      const res = await submitStationPhoto({
        ...ctx, teamId: state.team.id, taskId: task!.id, photoUrl: up.url, contentType: up.contentType,
      });
      pending.forget(taskId);
      setJustSent({ taskId: task!.id, status: res.autoApproved ? 'approved' : 'pending', submittedAt: new Date().toISOString(), photoUrl: up.url });
      setMediaStage({ taskId, stage: 'idle', failed: null });
      setReplacingFor(null);
      onChanged();
    } catch (e) {
      setMediaStage({ taskId, stage: 'idle', failed: 'unknown' });
      setMsg(submitError(e, t.task.uploadFailed));
    } finally { end(); }
  }

  // video-submission-task: a recorded clip rides the SAME pipeline as photo/audio.
  async function video(blob: Blob | File, contentType: string, lengthSeconds?: number) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    const taskId = task!.id;
    try {
      if ((await sendDeferred('video', blob, contentType, lengthSeconds)).done) return;
      if (!pending.ready(taskId, blob)) setMediaStage({ taskId, stage: 'uploading', failed: null });
      const poster = posterFor(taskId, blob);
      const up = await pending.take(taskId, blob, contentType);
      setMediaStage({ taskId, stage: 'saving', failed: null });
      // The poster had the whole clip upload to finish; it gets at most POSTER_WAIT_MS more and is
      // otherwise simply left out (video-upload-speed D7: a poster never delays a submission).
      const posterUrl = await Promise.race([poster, new Promise<undefined>((r) => setTimeout(() => r(undefined), POSTER_WAIT_MS))]);
      const res = await submitStationPhoto({
        ...ctx, teamId: state.team.id, taskId: task!.id, photoUrl: up.url, contentType: up.contentType,
        // Omitted, never null, when absent (the undefined-to-null transport rule).
        ...(posterUrl ? { posterUrl } : {}),
        ...(typeof lengthSeconds === 'number' && Number.isFinite(lengthSeconds) && lengthSeconds > 0 ? { mediaDurationSec: lengthSeconds } : {}),
      });
      posterRef.current = null;
      // Owner rule (2026-09-26): a clip outside the length range is not approved automatically.
      if (res.lengthHold) setMsg({ text: t.task.videoHeldForLength, tone: 'progress' });
      pending.forget(taskId);
      setJustSent({ taskId: task!.id, status: res.autoApproved ? 'approved' : 'pending', submittedAt: new Date().toISOString(), photoUrl: up.url });
      setMediaStage({ taskId, stage: 'idle', failed: null });
      setReplacingFor(null);
      onChanged();
    } catch (e) {
      setMediaStage({ taskId, stage: 'idle', failed: 'unknown' });
      setMsg(submitError(e, t.task.uploadFailed));
    } finally { end(); }
  }

  // Presence-gated answer tasks (change: quiz-location-verification): when the
  // creator required the team to be at the spot, the server gate needs GPS on the
  // submit. Fetch it via withLocation and pass lat/lng; a GPS-denied device gets
  // the same guidance as a field check-in instead of a bare server rejection.
  // Tasks without requirePresence submit exactly as before (no GPS prompt).
  function submitWithOptionalPresence(run: (coords: { lat: number; lng: number } | undefined) => Promise<void>): void {
    if (task?.requirePresence) {
      withLocation(
        (lat, lng) => { void run({ lat, lng }); },
        () => { showError(t.task.gpsWarning); end(); },
      );
    } else {
      void run(undefined);
    }
  }

  // Turn a wrong-answer response into the local message + lockout. A `replay`
  // (a network retry of the identical answer) charged nothing, so it must not
  // inflate the local attempt count either.
  function applyAnswerCost(
    res: { penalty?: number; retryAfterMs?: number; cooldownUntil?: number; replay?: boolean },
    fallback: string,
  ) {
    applyServerLockout(res.retryAfterMs, res.cooldownUntil);
    markWrong();
    if (res.replay) { showWrong(fallback); return; }
    const id = task!.id;
    const used = (wrongAttempts[id] ?? 0) + 1;
    setWrongAttempts((w) => ({ ...w, [id]: (w[id] ?? 0) + 1 }));
    // Tries left, only on a mission with an attempt limit: information, never a scolding.
    const left = attemptsLeft(task?.smart?.attemptLimit, used);
    const detail = left === null ? undefined : t.task.attemptsLeftLine({ n: left });
    if (res.penalty && res.penalty > 0) showWrong(t.task.answerCostCharged({ points: res.penalty }), detail);
    else if (task?.answerCost) showWrong(t.task.answerCostNone, detail);
    else showWrong(fallback, detail);
  }

  // quiz / numeric / survey — submit a typed or chosen answer
  async function answer(text: string) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    submitWithOptionalPresence(async (coords) => {
      holdCard();
      let advancing = false;
      try {
        const res = await submitTaskAnswer({ ...ctx, taskId: task!.id, answer: text, ...(coords ?? {}) });
        // Test mode (change: test-mode-hidden-scoring) MUST be checked first. A
        // sealed run omits `correct` entirely, so falling through to the normal
        // branch would read undefined as falsy and show "not quite" on EVERY
        // answer — announcing a wrong verdict on the correct ones, in the one mode
        // whose entire purpose is to announce nothing.
        // The cue fires on EVERY sealed submission, and it is the SAME cue a
        // correct answer gets in a normal game — which is exactly why it leaks
        // nothing: in test mode there is no other branch to contrast it with.
        // Without it a sealed run answered twenty questions in total silence,
        // with a grey line of text as the only receipt (change: test-mode-game-feel).
        if (res.recorded) { advancing = true; feedback('task'); showProgress(t.task.testModeAnswerRecorded); advanceWithCardExit(); }
        else if (res.correct) { advancing = true; feedback('task'); celebrateThenAdvance(); }
        else applyAnswerCost(res, t.task.notQuite);
      } catch (e) {
        setMsg(submitError(e, t.task.failed));
      } finally { if (!advancing) releaseCard(); end(); }
    });
  }

  // ordering quiz (change: quiz-ordering) — submit the player's arrangement.
  // A wrong arrangement keeps their layout (they refine, not restart).
  async function submitOrdered(items: string[]) {
    if (blockedOffline()) return;
    if (!begin()) return;
    clearMsg();
    submitWithOptionalPresence(async (coords) => {
      holdCard();
      let advancing = false;
      try {
        const res = await submitTaskAnswer({ ...ctx, taskId: task!.id, orderedAnswer: items, ...(coords ?? {}) });
        // Same ordering rule as `answer()` above — `recorded` first (test mode).
        if (res.recorded) { advancing = true; feedback('task'); showProgress(t.task.testModeAnswerRecorded); advanceWithCardExit(); }
        else if (res.correct) { advancing = true; feedback('task'); celebrateThenAdvance(); }
        else applyAnswerCost(res, t.task.orderingWrong);
      } catch (e) {
        setMsg(submitError(e, t.task.failed));
      } finally { if (!advancing) releaseCard(); end(); }
    });
  }

  // sequence — submit the current ordered step. Returns whether the step was
  // accepted so the input is cleared only on success (P3).
  async function sequenceStep(stepIndex: number, ans: string): Promise<boolean> {
    if (blockedOffline()) return false;
    // Re-entrant tap while a step is in flight → not accepted, so the input keeps
    // what the player typed (no double submit, no premature clear).
    if (!begin()) return false;
    clearMsg();
    try {
      const res = await submitSequenceStep({ ...ctx, taskId: task!.id, stepIndex, answer: ans || undefined });
      // `recorded` FIRST (test mode): a sealed run omits `stepCorrect` entirely, so
      // the normal branch would read undefined as falsy and call every step wrong —
      // announcing a verdict in the one mode built to announce none.
      if (res.recorded) {
        feedback('task');
        onChanged();
        // No "step N of M" line under the button (player-simplify C): the step bar above
        // already moved, and it says so.
        return true;
      }
      if (res.stepCorrect) {
        feedback('task');
        onChanged();
      } else { markWrong(); showWrong(t.task.notQuite); }
      return !!res.stepCorrect;
    } catch (e) {
      setMsg(submitError(e, t.task.failed));
      return false;
    } finally { end(); }
  }

  // geofence — auto check-in once the watcher reports we're inside the radius.
  // Viewer phones never auto-fire: the controller's arrival completes the task.
  // Returns whether the check-in SUCCEEDED so the watcher can un-latch and retry
  // on a failed arrival (change: nightly geofence-latch fix) — otherwise a single
  // transient/rejected completeTask would freeze auto check-in for good.
  function geofenceArrive(la: number, ln: number, accuracyMeters?: number): Promise<boolean> {
    if (isViewer || blockedOffline()) return Promise.resolve(false);
    // A check-in is already in flight (the watcher fired again before the first
    // resolved) — report "arrived" so GeofenceAuto stays latched and lets the
    // in-flight call decide; it un-latches itself on a genuine failure.
    if (!begin()) return Promise.resolve(true);
    clearMsg();
    // The fix's accuracy goes with it, or the server reads a ±300 m fix as precise (overnight
    // 2026-09-29, scripts/test-arrival-sends-accuracy.ts). A coarse fix comes back `unavailable`:
    // "stand still", and the watcher un-latches and tries again on the next fix.
    return completeTask({ ...ctx, taskId: task!.id, lat: la, lng: ln, accuracyMeters })
      .then(() => { feedback('task'); advanceWithCardExit(); return true; })
      .catch((e) => {
        const code = String((e as { code?: unknown } | null)?.code ?? '').replace(/^functions\//, '');
        if (code === 'unavailable') setMsg({ text: t.task.fixTooCoarse, tone: 'progress' });
        else setMsg(submitError(e, t.task.checkinFailed));
        return false;
      })
      .finally(() => end());
  }

  async function revealHint() {
    if (hint || !task) return;
    // Guard the confirm + the charge as ONE unit so a same-batch double tap can't
    // open two dialogs or fire two requestTaskHint charges. player-simplify C: its OWN
    // guard, not the shared `begin()`. Sharing it froze the answer controls with a
    // spinner on SEND for as long as the hint request took (~19 s on a cold function,
    // 14.12), while the hint's own place showed nothing, so a paid hint read as lost.
    if (hintInFlight.current) return;
    hintInFlight.current = true;
    const taskId = task.id;
    try {
      // Hint auto escalation: when the server flagged the hint FREE, skip the
      // cost confirmation (the charge decision is re-made server-side anyway).
      // Already used (taskHintsUsed): the server returns it again without a
      // charge, so there is no price to confirm either.
      if (!task.hintFreeNow && !hintUsed) {
        const cost = task.hintPenalty ?? 25;
        if (!(await dialog.confirm(t.task.hintConfirm({ cost }), { confirmLabel: t.task.hintConfirmBtn }))) return;
      }
      // From the confirm on, the hint's own place says it is on its way.
      setHintPendingFor(taskId);
      const res = await requestTaskHint({ ...ctx, taskId });
      // The mission may have changed while the request ran: never show A's hint on B.
      if (liveTaskId.current !== taskId) return;
      setHint(res.hint);
      if (res.penalty === 0 && res.free && !res.alreadyUsed) showProgress(t.task.hintRevealedFree);
      // A paid hint moved the score: refresh now so the header shows the charge at once
      // (the server's score is the board's points, which already include it).
      else if (!res.alreadyUsed && res.penalty > 0) onChanged();
    } catch (e) {
      if (liveTaskId.current === taskId) setMsg(submitError(e, t.task.noHint));
    } finally {
      hintInFlight.current = false;
      setHintPendingFor((p) => (p === taskId ? null : p));
    }
  }

  // player-ui-colour (Ahiya 14.12, simpler): "your mission" said nothing the card does not already
  // say, so the eyebrow carries only the mission's KIND as a coloured chip. player-simplify C: the
  // "stop X of Y" beside it went too, because the header's progress bar already says it.
  const kindChip = (kind: MissionKind) => (
    <div className="mb-2 flex items-center gap-2" data-testid="mission-kind" data-kind={kind.label}>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${kind.chip}`}>
        <Icon name={kind.icon} className="w-3.5 h-3.5" />{t.task.kind[kind.label]}
      </span>
    </div>
  );

  // player-simplify C: the hint's one place on the card, right under the answer controls. Decided
  // by lib/hintSlot.ts: the text once it is here, a "the hint is on its way" line from the moment
  // the team confirms (it used to show nothing and put a spinner on the ANSWER button instead), and
  // a free "show the hint again" when the server recorded the hint as used but this phone lost the
  // text, so nobody is asked to pay twice.
  const hintUsed = !!task && ((state.team as { taskHintsUsed?: unknown }).taskHintsUsed as unknown[] | undefined)?.includes?.(task.id) === true;
  const slot = hintSlot({ hasHint: !!task?.hasHint, text: hint, pending: !!task && hintPendingFor === task.id, used: hintUsed, free: !!task?.hintFreeNow });
  const hintBlock = slot === 'shown' ? (
    <p dir="auto" data-testid="task-hint" className="mt-3 text-sm text-zinc-200 bg-app-raised rounded-lg px-3 py-2 flex items-start gap-1.5"><Icon name="bulb" className="w-4 h-4 shrink-0 mt-0.5 text-ink-amber" /><span>{hint}</span></p>
  ) : slot === 'pending' ? (
    <p role="status" aria-live="polite" data-testid="task-hint-pending" className="mt-3 text-sm text-zinc-400 bg-app-raised rounded-lg px-3 py-2 flex items-center gap-1.5">
      <Icon name="bulb" className="w-4 h-4 shrink-0 text-ink-amber" />{t.task.hintOnItsWay}
    </p>
  ) : slot === 'refetch' && !isViewer ? (
    <div className="mt-3">
      <button onClick={() => { void revealHint(); }} disabled={readOnly} aria-label={t.task.hintShowAgain}
        data-testid="task-hint-again"
        className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-ink-warm bg-app-raised border border-glass-border rounded-full px-4 py-2 disabled:opacity-40">
        <Icon name="bulb" className="w-4 h-4" /> {t.task.hintShowAgain}
      </button>
    </div>
  ) : null;

  // The rehearsal bar. ONE control, same place on every mission, label chosen by
  // what the mission needs — so the creator learns it once. Rendered only on a
  // test drive (server-authoritative `run.isTestDrive`, the same flag the TEST RUN
  // banner keys off), so a real participant never sees it.
  const rehearseLabel =
    task.arrivalPending || task.type === 'field' || task.type === 'self_report' || task.type === 'geofence'
      ? t.task.rehearseHere
      : task.type === 'photo'
        ? t.task.rehearseApprove
        : t.task.rehearseFill;
  //
  // NOT the shared <Button>: that one is `w-full py-3.5` — a full-width thumb CTA
  // by design — so dropping it into a flex row next to text took the whole width
  // and crushed the label to one word per line. This is a compact inline control
  // instead, and the row is `flex-wrap` so on a narrow phone the button drops to
  // its own line rather than squeezing the text again.
  const rehearseBar = session.isTestDrive ? (
    <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-rp-amber/40 bg-app-raised px-3 py-2">
      <Icon name="flask" className="w-5 h-5 shrink-0 text-ink-amber" />
      {/* min-w keeps the text from collapsing into a one-word column; below it
          the button wraps instead. */}
      <span className="text-[13px] text-ink-warm flex-1 min-w-[7rem] leading-snug">{t.task.rehearseHelp}</span>
      <button
        type="button"
        disabled={rehearsing || frozen}
        onClick={() => { void rehearse(); }}
        data-testid="task-rehearse"
        className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg
          border border-rp-amber/60 bg-white/85 text-xs font-bold text-ink-warm
          active:scale-[0.98] transition-transform
          disabled:opacity-50 disabled:active:scale-100
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60"
      >
        {rehearsing && (
          <span className="w-3.5 h-3.5 rounded-full border-2 border-current/30 border-t-current animate-spin shrink-0"
            aria-hidden="true" />
        )}
        {rehearseLabel}
      </button>
    </div>
  ) : null;

  // play-task-gating: SEALED hidden-location task. The server has not confirmed
  // arrival, so the payload literally contains no title, no type and no inputs —
  // there is nothing to render but the clue. This is not a UI-level hide; there
  // is nothing in devtools either.
  if (task.arrivalPending) {
    return (
      // Keyed per mission and per seal, so each new card plays its entrance once (overnight UX P6).
      <Card key={`sealed-${task.id}`} className={exitingId === task.id ? 'p-5 rp-card-exit' : 'p-5 rp-mission-enter'} data-testid="task-card" data-task-sealed="true" data-task-id={task.id}>
        {rehearseBar}
        {/* player-simplify C: no "arrival" kind chip here. It repeated the flag icon and the title
            right under it, and the help lines that explained the button and the map beside them went
            too: the distance badge and the button say it. */}
        {/* located-mission-arrival: a VISIBLE located mission is sealed until arrival too. It ships
            its name and its point (they are on the map anyway), so the card says where to go; the
            mission itself opens when the team gets there. A hidden mission keeps its clue card. */}
        {!task.locationHidden ? (
          <>
            <h2 className="text-2xl font-bold mb-2 flex items-center gap-2"><Icon name="flag" className="w-6 h-6 shrink-0 text-ink-fire" /><span dir="auto">{task.title}</span></h2>
            <div className="rounded-lg bg-app-raised border border-glass-border px-3 py-2.5 mb-1" data-testid="sealed-located">
              <p className="text-sm font-semibold text-zinc-200 mb-1">{t.task.walkToPoint}</p>
              <DistanceBadge key={`dist-${task.id}`} task={task} warm />
            </div>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-bold mb-2 flex items-center gap-2"><Icon name="compass" className="w-6 h-6 shrink-0 text-ink-fire" />{t.task.sealedTitle}</h2>
            <div className="rounded-lg bg-app-raised border border-glass-border px-3 py-2.5 mb-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-warm mb-1">
                {t.task.hiddenBadge}
              </div>
              {(task.locationClueHe || task.locationClue) && (
                <p dir="auto" className="text-sm text-zinc-200" data-testid="sealed-clue">
                  {task.locationClueHe || task.locationClue}
                </p>
              )}
            </div>
          </>
        )}

        {task.media && task.media.length > 0 && <TaskMediaGallery media={task.media} />}

        {/* Viewer mode is `pointer-events-none` ONLY. It used to also carry
            `opacity-60`, which is the same mistake the Button variant map (ui.tsx)
            already documents for its disabled skin: opacity composites the element
            toward the page, so it dims the LABEL as hard as the fill. Measured
            against the primary CTA on this card, white on the gradient falls from
            5.18:1 to 2.62:1 — under AA, and under even the 3:1 large-text floor —
            while the mission text drops from 17.49:1 to 4.58:1. No alpha fixes it:
            at 0.85, still readable-looking, the CTA label is 4.05:1.

            And the tradeoff is upside down. A disabled control may be low contrast
            (WCAG 1.4.3 exempts inactive components), but a viewer phone is not
            looking at a disabled control — it is looking at the MISSION, which is
            the whole reason a teammate is holding a phone at all. Most of a team
            is viewers, reading this outdoors, in sun.

            Nothing is lost by dropping it: `pointer-events-none` still refuses the
            tap, `aria-disabled` still announces it, and the run already renders an
            explicit "{name} is playing" banner above the mission (PlayScreen),
            which says in words what the dimming only hinted at. */}
        {/* EVERY entry component below is keyed by `task.id`.
          (change: entry-state-must-not-outlive-its-mission)

          TaskRunner does NOT remount when routing hands out the next mission —
          the parent resets its own state with an effect on `assignedRec?.taskId`,
          which is proof the instance survives. So when two consecutive missions
          use the SAME entry component, React reuses the instance and every piece
          of local state crosses the boundary with it: the number typed for the
          previous numeric task, the station code, the half-finished sequence
          answer — and, worst of all, PhotoEntry's captured `file` and `preview`.
          A player who photographed mission A and was then routed to mission B
          (a staff skip, or a partial-completion stage auto-skipping the rest)
          found mission B already holding mission A's photo, primed to submit,
          with nothing on screen suggesting it was stale.

          Two of these were already keyed, each with a comment explaining this
          exact failure for its own case. The rule simply never travelled to the
          other seven. It is a property of the BRANCH, not of any one component:
          a new task type added here needs the key too. */}
      {readOnly ? (
        <ViewerCard senderName={senderName} onTakeOver={onTakeOver} />
      ) : (
        <div className={DOCK}>
          <Button disabled={frozen} onClick={checkArrival} data-testid="task-check-arrival">
            {task.locationHidden ? t.task.checkArrival : t.task.imHere}
          </Button>
        </div>
      )}
      {!session.isTestDrive && (
        <ArrivalPhotoOffer key={`arrival-photo-${task.id}`} ctx={ctx} taskId={task.id} gpsFailed={arrivalGpsFailedFor === task.id} onSent={clearMsg} />
      )}
      {!session.isTestDrive && !readOnly && (arrivalGpsFailedFor === task.id || gpsReaskAfterReload) && (
        <div className="mt-3">
          <GpsCheckCard key={`gps-ask-${task.id}`} runId={ctx.runId} mode="mission"
            onGood={() => { setArrivalGpsFailedFor(null); setGpsReaskAfterReload(false); void checkArrival(); }} />
        </div>
      )}

        {slot === 'offer' && <HintOffer key={`hint-${task.id}`} label={hintButtonLabel(t, task)} cost={task.hintPenalty ?? 25} disabled={frozen} onReveal={() => { void revealHint(); }} />}
        {slot === 'offerFree' && (
          <div className="mt-3">
            <button onClick={() => { void revealHint(); }} disabled={frozen}
              aria-label={hintButtonLabel(t, task)}
              className="inline-flex items-center min-h-[44px] px-3 py-2 -ms-3 rounded-lg text-xs text-ink-warm hover:underline disabled:opacity-40">
              <Icon name="bulb" className="w-4 h-4 inline-block align-text-bottom" /> {hintButtonLabel(t, task)}
            </button>
          </div>
        )}
        {hintBlock}
        {msg && <TaskMessageLine msg={msg} />}
      </Card>
    );
  }

  const countdown = pickMissionCountdown(state.activeTaskExpiresInMs, state.activeTaskTimeLeftMs);
  // The right-answer peak (overnight UX P1, P11): the line varies per mission and grows with a
  // streak; the points only when they are known (the stored record, or a fixed value).
  const sealedRun = state.game.testMode === true;
  // The streak is the header chip's own count (computeStreak, same order as PlayScreen), so the
  // banner and the chip never name two different numbers. A session-free, in-run count only.
  const peakRecord = verdictKind === 'right' ? findTaskRecord(state.team.stages, task.id) : undefined;
  const peakLine = verdictKind === 'right' && task.type !== 'survey'
    ? cheerLine(task.id, streakIncludingThis(
      computeStreak(
        state.team.stages
          .flatMap((s) => s.tasks)
          .filter((rec) => rec.status === 'completed' || rec.status === 'skipped')
          .map((rec) => ({ status: rec.status, completedAt: rec.completedAt }))
          .sort((a, b) => (a.completedAt ? Date.parse(a.completedAt) : 0) - (b.completedAt ? Date.parse(b.completedAt) : 0)),
        { now: new Date().toISOString() },
      ).streak,
      peakRecord?.status === 'completed',
    ))
    : null;
  const peakPoints = peakLine
    ? rightAnswerPoints({
      earned: peakRecord?.earnedScore,
      pointValue: task.pointValue,
      preset: state.game.scoringPreset,
      sealed: sealedRun,
      scoredByAnswer: Array.isArray(task.choicePoints) && task.choicePoints.length > 0,
    })
    : null;
  // P9: a photo mission says what it is worth before capture, and whether that waits for approval.
  const reward = isMediaMission
    ? photoReward({
      pointValue: task.pointValue,
      preset: state.game.scoringPreset,
      sealed: sealedRun,
      needsReview: task.smart?.autoApprove !== true && state.run.autoApproveAllMedia !== true,
    })
    : null;
  // The missions whose main button is docked: a check-in, and a photo that is not already waiting for review.
  const isPhotoMission = isMediaMission && task.smart?.captureKind !== 'audio' && task.smart?.captureKind !== 'video';
  const docksAction = task.type === 'field' || task.type === 'self_report' || (isPhotoMission && !showWaitingCard);
  return (
    // Keyed per mission (and apart from the sealed card), so a new mission enters with a short
    // reveal (overnight UX P6) and the arrival moment can sit over the opened one (P5).
    <Card key={`open-${task.id}`} className={exitingId === task.id ? 'p-5 relative rp-card-exit' : 'p-5 relative rp-mission-enter'} data-testid="task-card" data-task-type={task.type} data-task-id={task.id}
      // player-ux-night-1227: the card wears the colour of its kind of mission, so a photo mission
      // and a question are told apart before a word is read (the chip below still says it in words).
      style={{ borderTop: `6px solid ${missionKind(task.type).hex}`, backgroundImage: `linear-gradient(180deg, ${missionKind(task.type).hex}17, #ffffff00 140px)` }}>
      {peakLine && (
        // ONE peak for a right answer: full width over the top of the card, so nothing below moves.
        <div role="status" aria-live="polite" data-testid="answer-peak"
          className="rp-peak-banner absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 rounded-t-2xl bg-green-800 px-5 py-4 text-white shadow-lg">
          <span className="flex items-center gap-2 text-2xl font-extrabold leading-none">
            <Icon name="checkCircle" className="w-7 h-7 shrink-0" strokeWidth={2.5} />
            {peakLine.kind === 'streak' ? t.task.cheerStreak({ n: peakLine.n }) : t.task[peakLine.key]}
          </span>
          {peakPoints !== null && (
            <span className="flex items-baseline gap-1.5" data-testid="answer-peak-points">
              <span dir="ltr" className="text-3xl font-extrabold tabular-nums leading-none">+{peakPoints}</span>
              <span className="text-sm font-semibold">{t.task.pointsShort}</span>
            </span>
          )}
        </div>
      )}
      {arrivedFor === task.id && (
        // Visual only: the mission below is already rendered and read; this covers it for a moment.
        <div aria-hidden="true" data-testid="arrival-moment"
          className="rp-arrival-veil pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl bg-white">
          <div className="flex flex-col items-center gap-3">
            <span className="rp-arrival-pulse grid place-items-center w-20 h-20 rounded-full bg-rp-go/15 text-ink-go">
              <Icon name="flag" className="w-10 h-10" strokeWidth={2.5} />
            </span>
            <span className="text-4xl font-extrabold text-ink-go">{t.task.arrivedBig}</span>
          </div>
        </div>
      )}
      {rehearseBar}
      {kindChip(missionKind(task.type))}
      {/* Legibility (change: fix-play-screen-hierarchy): the primary task text was
          too small/low-contrast. Bigger title + higher-contrast body (play-web's
          reversed zinc scale ⇒ zinc-300 is darker on the light theme). */}
      <h2 dir="auto" className="text-2xl font-bold mb-2">{task.title}</h2>
      {reward && !showWaitingCard && (
        <p className="mb-3 inline-flex items-baseline gap-1.5 rounded-full bg-accent/10 border border-accent/30 px-3 py-1 text-sm font-bold text-ink-fire" data-testid="photo-reward">
          <span dir="ltr" className="tabular-nums">+{reward.points}</span>
          {reward.afterApproval && <span>{t.task.rewardAfterApproval}</span>}
        </p>
      )}
      {task.description && <MissionText key={`text-${task.id}`} text={task.description} />}
      {task.media && task.media.length > 0 && <TaskMediaGallery media={task.media} />}
      {task.smart?.longInstructions && <p dir="auto" className="text-zinc-300 text-base mb-3">{task.smart.longInstructions}</p>}

      {/* Prefixed key (change: duplicate-sibling-keys). Both this and
          <MissionExtras> below are direct children of the SAME <Card> and both
          keyed to force a per-mission remount — so keying both to a bare
          `task.id` gave one parent two children with the identical key. React
          logged "Encountered two children with the same key … the behavior is
          unsupported and could change", and under a duplicate key reconciliation
          is undefined: it may match the wrong element or drop one. That voids the
          exact guarantee both keys were added for — a countdown or an open
          overflow menu surviving into the next mission. Keys need only be unique
          among SIBLINGS, so a per-component prefix keeps the remount and removes
          the collision. */}
      {/* ONE countdown per mission (player-simplify C): the window and the time limit used to
          draw one above the other, two numbers running down. The one that ends sooner is the one
          that matters (lib/missionCountdown.ts). The server enforces both; this is display. */}
      {countdown === 'expiry' && (
        <ExpiryCountdown key={`expiry-${task.id}`} taskId={task.id} leftMs={state.activeTaskExpiresInMs} onExpired={onChanged} />
      )}
      {countdown === 'limit' && (
        <TimeLimitCountdown key={`limit-${task.id}`} taskId={task.id} leftMs={state.activeTaskTimeLeftMs} paused={state.team.held === true || stoppedFor === task.id}
          totalMs={typeof task.timeLimitMinutes === 'number' && task.timeLimitMinutes > 0 ? task.timeLimitMinutes * 60_000 : null}
          onTimeUp={onChanged} />
      )}

      {task.locationHidden ? (
        // Treasure-hunt task: no pin, no distance — only the clue guides the player.
        <div className="rounded-lg bg-app-raised border border-glass-border px-3 py-2.5 mb-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-warm mb-1">
            <Icon name="compass" className="w-3.5 h-3.5 inline-block align-text-bottom" /> {t.task.hiddenBadge}
          </div>
          {(task.locationClueHe || task.locationClue) && (
            <p dir="auto" className="text-sm text-zinc-200">{task.locationClueHe || task.locationClue}</p>
          )}
        </div>
      ) : (
        // Distance stays PRIMARY: on a located mission it is the one number that
        // decides whether you walk or look around. The navigate hand-off moves
        // into the overflow with the rest of the recovery kit.
        <DistanceBadge task={task} />
      )}

      {/* ONE status line, not a stack (change: play-card-simplification). The
          pause-clock notice and all four wrong-answer-cost states used to be two
          independently-rendered boxes that could both be on screen at once, above
          the mission itself. `selectMissionNotice` picks the single one that
          changes what the player does next; the testids below are preserved so a
          cooldown/cost assertion still finds its element. */}
      <MissionNoticeLine
        notice={selectMissionNotice({
          pausesTimer: task.pausesTimer,
          answerCost: task.answerCost,
          cooldownLeft,
        })}
      />

      {/* EVERYONE DOES THEIR PART (change: every-member-plays).
          Rendered OUTSIDE the action wrapper below, which is `pointer-events-none` for a
          non-controller - and a non-controller is exactly who this control is for.
          Contributing is the only mutation their device may make, so putting it inside a
          container that swallows pointer events would have shipped a button nobody could
          press.

          The controller sees the progress line too: they are the one who will be refused
          at submit time, so they need to know who they are waiting for. */}
      {contribution.show && (
        <div className="mt-4 rounded-xl border border-glass-border bg-app-raised px-3 py-2.5">
          <p className="text-[13px] text-ink-warm">
            {t.task.contributorsProgress({ done: contribution.done, need: contribution.need })}
          </p>
          {contribution.showButton && (
            <Button
              className="mt-2"
              loading={contributing}
              onClick={() => { void contribute(); }}
              data-testid="task-contribute"
            >
              {t.task.contributeCta}
            </Button>
          )}
        </div>
      )}

      {/* ── The organizer rejected this, and the team used to be told NOTHING ──
          (change: rejection-tells-the-player)

          The verdict and the organizer's words have always reached this device:
          the server writes them onto `taskSubmissions`, and the participant
          sanitizer allow-lists that field. No screen had ever read it, so pressing
          reject changed the team's display by nothing at all and the players stood
          waiting for an approval that was not coming.

          Placed directly ABOVE the entry controls, because the only useful response
          to it is to submit again and that is what sits underneath. A rejection with
          no reason still renders as a decision: an organizer mid-run must be able to
          turn down a photo of somebody's hand without composing a sentence, so the
          empty-note case is the common one, not the degenerate one. */}
      {verdict.rejected && (
        <div
          role="status"
          className="rp-reject-card mt-5 flex items-start gap-3 rounded-xl border border-rp-alert/40 bg-rp-alert/10 px-3 py-3"
          data-testid="submission-rejected"
        >
          {/* The stamp. A verdict that simply appears reads as chrome; one that lands
              reads as something that happened to you. It animates once. */}
          <span
            aria-hidden
            className="rp-reject-stamp mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center
              rounded-full border-2 border-rp-alert text-rp-alert"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}
              strokeLinecap="round" className="h-5 w-5">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-alert">{t.task.rejectedTitle}</p>
            {verdict.reason ? (
              // The organizer's own words, so `dir="auto"`: the run may be Hebrew and
              // the note English, or the other way round.
              <p dir="auto" className="mt-1 text-sm text-zinc-200">{verdict.reason}</p>
            ) : (
              <p className="mt-1 text-sm text-zinc-200">{t.task.rejectedNoReason}</p>
            )}
            {/* What to DO. The notice sits directly above the capture controls, so
                this points at the thing immediately underneath it. */}
            <p className="mt-1.5 text-[13px] font-medium text-ink-warm">{t.task.rejectedTryAgain}</p>
          </div>
        </div>
      )}
      {slot === 'offer' && !isViewer && (
        <HintOffer key={`hint-${task.id}`} label={hintButtonLabel(t, task)} cost={task.hintPenalty ?? 25} disabled={frozen} onReveal={() => { void revealHint(); }} />
      )}
      {readOnly && <ViewerCard senderName={senderName} onTakeOver={onTakeOver} />}
      {!readOnly && <div className={docksAction ? 'contents' : 'mt-5'}>
        {task.type === 'field' || task.type === 'self_report' ? (
          <>
            <div className={DOCK}>
              <Button disabled={frozen} loading={busy} onClick={field} data-testid="task-field-checkin">
                {task.type === 'self_report'
                  ? t.task.markComplete
                  : task.locationHidden ? t.task.hiddenCheckIn : t.task.imHere}
              </Button>
            </div>
            {/* GPS-denied escape hatch — same affordance as the geofence/blocked
                cards. Only appears once a located check-in has failed on GPS
                (fieldGpsFailed is never set for locationless / self_report tasks,
                which submit without a fix), never blocking the normal submit. */}
            {/* The stuck-escape ACTION moved into the overflow; the receipt stays
                here, where the failure happened. */}
            {fieldGpsFailed && helpAlreadySent(helpSentFor, task.id) && (
              <div className="mt-2 text-center">
                <p className="text-xs text-ink-fire font-medium" data-testid="field-help-sent">{t.task.helpSent}</p>
              </div>
            )}
          </>
        ) : task.type === 'smart_station' ? (
          <CodeEntry key={task.id} busy={frozen} label={task.smart?.codeInputLabel ?? t.task.enterStationCode}
            verdict={verdictKind} wrongNonce={wrongNonce}
            prefill={fillFor(task.id)} onSubmit={verify} />
        ) : task.type === 'quiz' ? (
          task.orderItems && task.orderItems.length > 0
            // Ordering quiz: the items arrive server-shuffled (per-team seed);
            // key by task id so a new task reseeds the local arrangement.
            ? <OrderingEntry key={task.id} items={task.orderItems} busy={answerFrozen}
                verdict={verdictKind} wrongNonce={wrongNonce}
                prefillOrder={rehearsal?.taskId === task.id ? rehearsal.order : undefined} onSubmit={submitOrdered} />
            : <QuizEntry key={task.id} task={task} busy={answerFrozen} wrongSoFar={wrongAttempts[task.id] ?? 0}
                verdict={verdictKind} wrongNonce={wrongNonce}
                prefill={fillFor(task.id)} onSubmit={answer} />
        ) : task.type === 'numeric' ? (
          <NumericEntry key={task.id} busy={answerFrozen} verdict={verdictKind} wrongNonce={wrongNonce}
            prefill={fillFor(task.id)} onSubmit={answer} />
        ) : task.type === 'geofence' ? (
          <>
            {/* Key by task id: every piece of this watcher's state (the `fired`
                latch, the stuck timer, the last distance) is per-task, and its
                effects key on coords/radius — which two geofence tasks at the
                SAME stop share. Without this the effects never re-run on a task
                change, the previous task's `fired` latch stays set, and a task
                type with no manual submit can never be completed. */}
            <GeofenceAuto key={task.id} task={task} onArrive={geofenceArrive} onRequestHelp={() => { void requestHelp(task.id); }}
              helpSent={helpAlreadySent(helpSentFor, task.id)} />
          </>
        ) : task.type === 'sequence' ? (
          <SequenceRunner key={task.id} task={task} stepsDone={state.team.taskStepProgress?.[task.id] ?? 0} busy={frozen}
            wrongNonce={wrongNonce}
            prefill={fillFor(task.id)} onSubmit={sequenceStep} />
        ) : task.type === 'survey' ? (
          <SurveyEntry key={task.id} task={task} busy={frozen} onSubmit={answer} />
        ) : showWaitingCard ? (
          // The submission stands (waiting for the organizer, or approved a moment before
          // routing moves on). It REPLACES the capture controls instead of disabling them,
          // and it comes from the server record, so it survives a reload
          // (change: submission-status-truth).
          <SubmissionWaitingCard
            key={task.id}
            phase={phase}
            mediaKind={task.smart?.captureKind === 'audio' ? 'audio' : task.smart?.captureKind === 'video' ? 'video' : 'photo'}
            canReplace={!readOnly}
            onReplace={() => setReplacingFor(task.id)}
            // A viewing phone renders this inside a pointer-events-none wrapper, so a chat
            // button there would look alive and do nothing. Offer it only where it works.
            onOpenChat={readOnly ? undefined : onOpenChat}
            reward={reward}
          />
        ) : task.smart?.captureKind === 'audio' ? (
          <AudioEntry key={task.id} busy={frozen} working={busy} onSubmit={audio}
            onCaptured={(b, type) => { if (b) pending.begin(task.id, b, type); else pending.forget(task.id); }} />
        ) : task.smart?.captureKind === 'video' ? (
          <VideoEntry key={task.id} smart={task.smart} runId={session.runId} busy={frozen} working={busy} onSubmit={video}
            onCaptured={(b, type) => {
              if (b) { pending.begin(task.id, b, type); void posterFor(task.id, b); } else { pending.forget(task.id); posterRef.current = null; dropStream(task.id); }
            }}
            onStreamStart={(type) => startStream(task.id, type)}
            onStreamChunk={(chunk) => streamsRef.current.get(task.id)?.append(chunk)}
            onStreamDiscard={() => dropStream(task.id)}
            isUploaded={(clip) => pending.ready(task.id, clip)} />
        ) : (
          <PhotoEntry
            key={task.id}
            selfie={task.smart?.preferredCamera === 'front'}
            runId={session.runId}
            busy={frozen}
            working={busy}
            onSubmit={photo}
            // Keyed by task id on BOTH sides, so mission B can never be handed
            // mission A's picture - the failure the `key` above exists to prevent.
            restored={capturedRef.current.get(task.id)?.file ?? null}
            // rejected-photo-resend: the picture on screen is the one the organizers rejected.
            rejectedFile={verdict.rejected && capturedRef.current.get(task.id)?.sent ? capturedRef.current.get(task.id)!.file : null}
            rejectedHashes={(state.team as { taskSubmissions?: Record<string, { rejectedHashes?: unknown } | undefined> }).taskSubmissions?.[task.id]?.rejectedHashes}
            onCaptured={(f) => {
              if (f) { capturedRef.current.set(task.id, { file: f }); pending.begin(task.id, f, 'image/jpeg'); }
              else { capturedRef.current.delete(task.id); pending.forget(task.id); }
            }}
          />
        )}
        {/* A wrong answer is said right here, under the inputs the player is looking at, as a pill
            with a drawn x and the tries left (race 10.12 debrief, player feel). Never blocking: the
            inputs stay live for the next try. */}
        {msg?.tone === 'wrong' && <WrongAnswerPill msg={msg} />}
        {/* ONE status line while sending (player-simplify C). Saving the submission says so; before
            that, a transfer running for this mission (it starts at capture) says to stay, because
            iOS pauses network work in a hidden tab (design D6). Never both at once. */}
        {isMediaMission && phase.kind === 'saving' ? (
          <p className="mt-2 text-xs text-zinc-400" role="status" aria-live="polite" data-testid="submission-saving">
            {t.task.phase.saving}
          </p>
        ) : pending.inFlight(task.id) && !readOnly ? (
          <p className="mt-2 text-xs text-zinc-400" role="status" aria-live="polite" data-testid="upload-keep-open">
            {t.task.keepAppOpen}
          </p>
        ) : null}
      </div>}


      {/* The revealed hint is CONTENT and stays inline, right under the answer controls; so is its
          "on its way" line and a free "show it again" (hintBlock, lib/hintSlot.ts). So does a FREE
          hint offer, which the server escalates precisely so a stuck team takes it. Only the PAID
          offer moves into the overflow below. */}
      {hintBlock}
      {slot === 'offerFree' && (
        <div className="mt-3">
          <button onClick={() => { void revealHint(); }} disabled={frozen} aria-label={t.task.hintFreeNow}
            className="inline-flex items-center min-h-[44px] text-xs font-semibold text-ink-fire bg-accent/10 border border-accent/30 rounded-full px-4 py-2 hover:bg-accent/20 disabled:opacity-40">
            <Icon name="gift" className="w-4 h-4 inline-block align-text-bottom" /> {t.task.hintFreeNow}
          </button>
        </div>
      )}

      {/* ONE overflow for the recovery kit (change: play-card-simplification):
          navigate, the paid hint, and the stuck-escape. `helpSent` keeps its
          inline receipt below rather than becoming a repeatable menu item. */}
      {/* key={task.id}: this component owns per-task LOCAL UI state (its overflow
          open/closed), and TaskRunner itself is never remounted between missions
          (no key at its PlayScreen call site — everything here resets via effects
          keyed on taskId instead). Without this key, a menu left open on one
          mission would still be open the instant the poll reassigns the next one.
          Same pattern as ExpiryCountdown/OrderingEntry above — note the key is
          PREFIXED, because ExpiryCountdown is a sibling under the same <Card>. */}
      <MissionExtras
        key={`extras-${task.id}`}
        hasLocation={!!navigationTarget(task)}
        hasHint={slot === 'offerFree'}
        hintFree={!!task.hintFreeNow}
        canRequestHelp={fieldGpsFailed}
        helpSent={helpAlreadySent(helpSentFor, task.id)}
        readOnly={isViewer}
        disabled={frozen}
        navigate={<NavigateHereLink task={task} />}
        onHint={() => { void revealHint(); }}
        onHelp={() => { void requestHelp(task.id); }}
        hintLabel={hintButtonLabel(t, task)}
      />

      {msg && msg.tone !== 'wrong' && <TaskMessageLine msg={msg} />}
    </Card>
  );
}

// Task expiry (change: task-expiry): a ticking "expires in mm:ss" badge once
// fewer than 10 minutes remain, computed from the sanitizer-passthrough
// `expiresAfterMinutes` + the run's launchedAt (both already in the payload).
// On hitting zero it triggers the state refresh, so the server sweep skips the
// closed task and reroutes the team. The server clock decides — this is display.
function ExpiryCountdown({ taskId, leftMs, onExpired }: {
  taskId: string; leftMs?: number | null; onExpired: () => void;
}) {
  const { t } = useT();
  // expiry-countdown-from-server (race 10.12 debrief מ2): the server sends the time left in the
  // mission's window as a DURATION, counted down from when it arrived. It used to be
  // closesAt - Date.now() on the phone's own clock, so phones with a drifted clock disagreed.
  const [anchor, setAnchor] = useState(() => ({ src: leftMs, at: Date.now() }));
  if (anchor.src !== leftMs) setAnchor({ src: leftMs, at: Date.now() });
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const remaining = countdownLeftMs(anchor.src, anchor.at, now);
  const running = remaining != null && remaining > 0;
  // The ring's whole: the longest window this mission has shown (an extension raises it).
  const totalSeen = useRef<number | null>(null);
  if (remaining != null && remaining > 0 && (totalSeen.current == null || remaining > totalSeen.current)) totalSeen.current = remaining;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (remaining === 0 && !fired.current) {
      fired.current = true;
      onExpired();
    }
  }, [remaining, onExpired]);

  useTenSecondBuzz(taskId, remaining, !running);
  if (remaining == null) return null;
  if (remaining <= 0) {
    return <p className="mt-2 text-sm text-ink-alert font-medium flex items-center gap-1.5"><Icon name="hourglass" className="w-4 h-4 shrink-0" />{t.task.taskExpiredNotice}</p>;
  }
  // Always visible while a window exists (debrief: "נשארו 12:30", not only in the last 10 minutes).
  // player-ui-colour (research: a timer must be readable without scrolling, must not cover the main
  // action, and must not rely on colour alone): a ring that drains, big digits, and a word for the
  // phase. Green, then amber at half, then red near the end, with the same thresholds as the fuse.
  // Real urgency (player-notifications-and-real-urgency A): the ring never saw the window's whole
  // (totalSeen is only what this phone saw), so the last minute is red by the plain rule.
  const phase = urgentCountdownPhase(remaining, totalSeen.current, false);
  const tone = RING_TONE[phase === 'up' ? 'final' : phase];
  const frac = countdownFraction(remaining, totalSeen.current) ?? 1;
  return (
    <div data-testid="expiry-ring" data-phase={phase}
      className={`mt-2 flex items-center gap-3 rounded-2xl border-2 px-3 py-2 ${tone.box}`}>
      <CountdownRing fraction={frac} stroke={tone.stroke} />
      <div className="min-w-0">
        <div className={`text-2xl font-black tabular-nums leading-none ${tone.digits}`}>{formatCountdown(remaining)}</div>
        <div className={`mt-1 text-xs font-bold ${tone.label}`}>{t.task.expiresRingLabel}</div>
      </div>
    </div>
  );
}

// The ten second buzz (player-notifications-and-real-urgency A): ONE short vibration when a
// countdown the server enforces crosses ten seconds, once per mission even if the drawn countdown
// switches between the ring and the fuse. Silent when muted, under reduced motion, or unsupported
// (lib/realUrgency.ts `tenSecondBuzz`). A paused clock never crosses anything.
const buzzedTasks = new Set<string>();
function useTenSecondBuzz(taskId: string, left: number | null, paused: boolean): void {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (left === null || paused) { prev.current = left; return; }
    try {
      const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
      const reducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const pattern = tenSecondBuzz(prev.current, left, { alreadyBuzzed: buzzedTasks.has(taskId), soundOn: loadSound(), reducedMotion, supported });
      if (pattern) { buzzedTasks.add(taskId); navigator.vibrate(pattern); }
    } catch {
      /* unsupported or blocked: silent */
    }
    prev.current = left;
  }, [taskId, left, paused]);
}

type RingPhase = 'calm' | 'hurry' | 'critical' | 'final';
const RING_TONE: Record<RingPhase, { box: string; stroke: string; digits: string; label: string }> = {
  calm:     { box: 'border-[#16A34A]/30 bg-[#16A34A]/[0.06]', stroke: '#16A34A', digits: 'text-[#166534]', label: 'text-[#166534]' },
  hurry:    { box: 'border-rp-amber/60 bg-rp-amber/10',        stroke: '#F59E0B', digits: 'text-ink-amber', label: 'text-ink-amber' },
  critical: { box: 'border-rp-alert/60 bg-rp-alert/10',        stroke: '#EF4444', digits: 'text-ink-alert rp-fuse-heartbeat', label: 'text-ink-alert' },
  final:    { box: 'border-rp-alert bg-rp-alert/15',           stroke: '#DC2626', digits: 'text-ink-alert rp-fuse-pop', label: 'text-ink-alert' },
};

/** A 44px ring: the share of time LEFT, drawn clockwise from 12 o'clock. Decorative (the digits speak). */
function CountdownRing({ fraction, stroke }: { fraction: number; stroke: string }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 1));
  return (
    <svg viewBox="0 0 44 44" className="w-11 h-11 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="5" />
      <circle cx="22" cy="22" r={r} fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - f)}
        className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none" />
    </svg>
  );
}

// mission-time-limit: this team's own countdown. The server sends the time LEFT; it is counted down
// from when it arrived (lib/timeLimitCountdown.ts), and at zero the state is refreshed so the
// server's sweep can move the team on.
//
// Drawn as a BURNING FUSE (change: mission-countdown-fuse; Ahiya: "live and cool, a frenzy of
// action"): big digits, a phase line, and a bar that drains with a spark at its tip. Calm, then
// amber at half time, then red with a heartbeat in the final stretch, then the digits pop every
// second at the end. The moments (half time, final stretch, last seconds, time up) are marked ONCE
// each with a cue + haptic (lib/sound, which obeys the mute) and a screen reader line; a refresh
// that adds time back never re-marks one (`countdownMilestone`). Constant height, never an overlay:
// it may not push the answer field or cover SOS. Reduced motion keeps only the colours (index.css).
type FusePhase = Exclude<CountdownPhase, 'up'>;
const FUSE_BOX: Record<FusePhase, string> = {
  calm: 'mt-2 h-16 rounded-xl border border-glass-border bg-app-card px-3 flex flex-col justify-center gap-1.5',
  hurry: 'mt-2 h-16 rounded-xl border border-rp-amber/60 bg-rp-amber/10 px-3 flex flex-col justify-center gap-1.5',
  critical: 'mt-2 h-16 rounded-xl border border-rp-alert/60 bg-rp-alert/10 px-3 flex flex-col justify-center gap-1.5',
  final: 'mt-2 h-16 rounded-xl border-2 border-rp-alert bg-rp-alert/15 shadow-[0_0_18px_rgba(239,68,68,0.45)] px-3 flex flex-col justify-center gap-1.5',
};
const FUSE_DIGITS: Record<FusePhase, string> = {
  calm: 'text-2xl font-black tabular-nums leading-none text-zinc-100',
  hurry: 'text-2xl font-black tabular-nums leading-none text-ink-amber',
  critical: 'text-2xl font-black tabular-nums leading-none text-ink-alert rp-fuse-heartbeat',
  final: 'text-3xl font-black tabular-nums leading-none text-ink-alert rp-fuse-pop',
};
const FUSE_LABEL: Record<FusePhase, string> = {
  calm: 'text-sm font-semibold text-zinc-400',
  hurry: 'text-sm font-bold text-ink-amber',
  critical: 'text-sm font-bold text-ink-alert',
  final: 'text-base font-black text-ink-alert',
};
const FUSE_FILL: Record<FusePhase, string> = {
  calm: 'rp-fuse-fill absolute inset-y-0 rounded-full bg-rp-go',
  hurry: 'rp-fuse-fill absolute inset-y-0 rounded-full bg-rp-amber',
  critical: 'rp-fuse-fill absolute inset-y-0 rounded-full bg-rp-alert',
  final: 'rp-fuse-fill absolute inset-y-0 rounded-full bg-rp-alert',
};
// Drawn icons, never emoji (Ahiya, 2026-10-02): components/FuseIcons.tsx.
const FUSE_ICON: Record<FusePhase, (p: { className?: string }) => JSX.Element> = {
  calm: StopwatchIcon, hurry: FlameIcon, critical: BoltIcon, final: FlameIcon,
};

function TimeLimitCountdown({ taskId, leftMs, totalMs, onTimeUp, paused = false }: {
  taskId: string; leftMs?: number | null; totalMs?: number | null; onTimeUp: () => void;
  /** The team is held: the countdown stands still (Ahiya, 2026-10-06). The server sends the time
   *  left as of the hold, and on resume moves the mission's start forward, so it carries on from
   *  the same value instead of having run down meanwhile and then jumping back up. */
  paused?: boolean;
}) {
  const { t } = useT();
  // Re-anchored every time a fresh value arrives (each poll) AND when a hold starts or ends, which
  // keeps the display honest. Derived state, adjusted during render (React's documented pattern for
  // "reset on prop change").
  // `src` is the server value the anchor was taken from; `leftMs` on the anchor is what to count
  // down FROM. They differ only when a pause starts: then the anchor keeps the value ON SCREEN, not the
  // last server value, which is up to one poll older and made the clock jump UP at the tap (issue 46,
  // measured in a browser: 4:53 on screen became 4:55 frozen).
  const [anchor, setAnchor] = useState(() => ({ leftMs, src: leftMs, at: Date.now(), paused }));
  const [extended, setExtended] = useState<{ minutes: number; at: number } | null>(null);
  useEffect(() => {
    if (!extended) return;
    const id = setTimeout(() => setExtended(null), 8_000);
    return () => clearTimeout(id);
  }, [extended]);
  if (anchor.paused !== paused) {
    const nowMs = Date.now();
    setAnchor({
      leftMs: paused && !anchor.paused ? countdownLeftMs(anchor.leftMs, anchor.at, nowMs) : leftMs,
      src: leftMs, at: nowMs, paused,
    });
  } else if (anchor.src !== leftMs) {
    const nowMs = Date.now();
    // expiry-countdown-from-server (race 10.12 debrief מ2.3): the organizer extended the mission.
    // Say by how much, instead of the clock silently jumping up.
    const added = countdownExtendedByMinutes(countdownLeftMs(anchor.leftMs, anchor.at, nowMs), leftMs);
    if (added !== null) setExtended({ minutes: added, at: nowMs });
    setAnchor({ leftMs, src: leftMs, at: nowMs, paused });
  }
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const left = paused
    ? countdownLeftMs(anchor.leftMs, anchor.at, anchor.at)
    : countdownLeftMs(anchor.leftMs, anchor.at, now);
  const running = left !== null && left > 0;
  // Real urgency (player-notifications-and-real-urgency A): never less urgent than the last minute.
  const phase: CountdownPhase = left === null ? 'calm' : urgentCountdownPhase(left, totalMs);
  // The moments, once each. `prevLeft` is what the previous tick showed; a re-anchor upward is not a
  // crossing. `lastSecond` drives the per-second tick inside the final phase.
  const prevLeft = useRef<number | null>(null);
  const lastSecond = useRef<number | null>(null);
  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    if (!running || paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, paused]);
  useEffect(() => {
    if (left === null) return;
    const moment = urgentMilestone(prevLeft.current, left, totalMs);
    prevLeft.current = left;
    if (moment === 'hurry') { feedback('hurry'); setAnnounce(t.task.fuseAnnounceHurry); }
    else if (moment === 'critical') { feedback('hurry'); setAnnounce(t.task.fuseAnnounceCritical({ time: formatCountdown(left) })); }
    else if (moment === 'final') setAnnounce(t.task.fuseAnnounceFinal);
    else if (moment === 'up') feedback('timeUp');
    if (phase === 'final') {
      const second = Math.ceil(left / 1000);
      // Sound only: the ONE buzz of the last seconds is useTenSecondBuzz's.
      if (lastSecond.current !== second) { lastSecond.current = second; feedbackSoundOnly('tick'); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  useTenSecondBuzz(taskId, left, paused);
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      // A beat later, so the server's clock has passed the limit too.
      const id = setTimeout(onTimeUp, 1500);
      return () => clearTimeout(id);
    }
  }, [left, onTimeUp]);
  if (left === null) return null;
  if (phase === 'up') {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-alert font-bold rp-fuse-shake" data-testid="time-limit-up">
        <HourglassIcon className="w-5 h-5 shrink-0" /> {t.task.timeLimitUpNotice}
      </p>
    );
  }
  const time = formatCountdown(left);
  const fraction = countdownFraction(left, totalMs);
  const label = phase === 'calm' ? t.task.fuseCalm : phase === 'hurry' ? t.task.fuseHurry : phase === 'critical' ? t.task.fuseCritical : t.task.fuseFinal;
  const Icon = FUSE_ICON[phase];
  return (
    <div role="timer" aria-label={t.task.timeLimitLeft({ time })} data-testid="time-limit-countdown" data-phase={phase} className={FUSE_BOX[phase]}>
      <div className="flex items-center justify-between gap-2">
        <span className={`flex items-center gap-1.5 ${FUSE_LABEL[phase]}`}>
          <Icon className={phase === 'final' ? 'w-7 h-7 shrink-0' : 'w-5 h-5 shrink-0'} /> {label}
        </span>
        {/* Re-keyed every second in the final phase, so the pop replays on each number. */}
        <span key={phase === 'final' ? time : 'steady'} dir="ltr" aria-hidden className={FUSE_DIGITS[phase]}>{time}</span>
      </div>
      {fraction !== null && (
        <div aria-hidden className="relative h-2.5 rounded-full bg-zinc-800">
          <div className={FUSE_FILL[phase]} style={{ insetInlineStart: 0, width: `${fraction * 100}%` }} />
          {fraction > 0 && <span className="rp-fuse-spark" style={{ insetInlineStart: `${fraction * 100}%` }} />}
        </div>
      )}
      {extended && (
        <p className="text-sm font-bold text-ink-go" role="status" data-testid="time-limit-extended">
          {t.task.timeExtended({ n: extended.minutes })}
        </p>
      )}
      <span className="sr-only" aria-live="polite">{announce}</span>
    </div>
  );
}

// `warm` (race 10.12 debrief, player feel): on a SEALED located mission the distance is
// the whole game while the team walks, so it is drawn as "getting warmer": a colour step by
// distance, a big number, an arrow once the team has really moved 15 m closer or farther, and
// ONE hurry cue on first crossing into the last 50 m. The decisions live in lib/warmth.ts.
// It keeps its OWN watchPosition, as before: the play screen's fix is not handed to TaskRunner,
// and passing it down would mean editing PlayScreen.
function DistanceBadge({ task, warm = false }: { task: SafeTask; warm?: boolean }) {
  const { t } = useT();
  const [dist, setDist] = useState<number | null>(null);
  const [trend, setTrend] = useState<Trend>({ anchor: null, direction: null });
  const lastMeters = useRef<number | null>(null);
  const hurried = useRef(false);
  const coords = task.locationless ? undefined : (task.smart?.stationCoords ?? task.coordinates);
  useEffect(() => {
    if (!navigator.geolocation || !coords
      || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)
      || (!coords.lat && !coords.lng)) return;
    // Live watch so the badge updates as the participant walks toward the task.
    const id = navigator.geolocation.watchPosition((p) => {
      const km = haversineKm({ lat: p.coords.latitude, lng: p.coords.longitude }, coords);
      setDist(km);
      if (!warm) return;
      const m = km * 1000;
      setTrend((prev) => nextTrend(prev, m));
      if (hurryCrossing(lastMeters.current, m, hurried.current)) { hurried.current = true; feedback('hurry'); }
      lastMeters.current = m;
    });
    return () => navigator.geolocation.clearWatch(id);
    // Key on the coord PRIMITIVES, not the object: `coords` is re-derived from a
    // freshly-fetched task on every poll, so an object dep would tear down and
    // restart the geolocation watch every ~12s even when the target never moved
    // (mirrors GeofenceAuto's primitive-keyed watcher).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords?.lat, coords?.lng, warm]);
  if (dist == null) return null;
  const words = dist < 1 ? t.task.metersAway({ m: Math.round(dist * 1000) }) : t.task.kmAway({ km: dist.toFixed(1) });
  if (!warm) {
    return (
      <div className="text-base font-semibold text-zinc-100 tabular-nums">
        <Icon name="pin" className="w-3.5 h-3.5 inline-block align-text-bottom" /> {words}
      </div>
    );
  }
  const bucket = warmthBucket(dist * 1000);
  return (
    <div className={`my-1 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border-2 px-4 py-2 transition-colors duration-300 ${warmthClass(bucket)}`}
      data-testid="warmth-badge" data-warmth={bucket} data-trend={trend.direction ?? undefined}>
      <span className="sr-only">{words}</span>
      <span aria-hidden="true" className="inline-flex items-baseline gap-1" dir="ltr">
        <Icon name="pin" className="w-5 h-5 shrink-0 self-center" />
        <span className="text-3xl font-black leading-none tabular-nums" data-testid="warmth-number">
          {dist < 1 ? Math.round(dist * 1000) : dist.toFixed(1)}
        </span>
        <span className="text-sm font-bold">{dist < 1 ? t.task.unitMeters : t.task.unitKm}</span>
      </span>
      <span className="text-sm font-extrabold">{t.task.warmth[bucket]}</span>
      {trend.direction && (
        <span className="inline-flex items-center gap-1 text-xs font-bold" data-testid="warmth-trend">
          <Icon name={trend.direction === 'closer' ? 'arrowDown' : 'arrowUp'} className="w-4 h-4 shrink-0" strokeWidth={2.5} />
          {trend.direction === 'closer' ? t.task.trendCloser : t.task.trendFarther}
        </span>
      )}
    </div>
  );
}

// Hand the current task's location to a REAL navigation app
// (change: play-navigate-handoff). Participants previously had no way to do this
// at all: the only waze/maps link in the app belonged to staff. Rendered as a
// sibling of DistanceBadge rather than inside it, because the badge returns null
// until GPS has a fix and a player without a fix needs directions most.
//
// Whether a link may be shown is NOT decided here — navigationTarget() owns that,
// so a hidden-location task (whose coordinates are the puzzle answer) can never
// be handed off no matter where this component is rendered.
function NavigateHereLink({ task }: { task: SafeTask }) {
  const { t } = useT();
  const target = navigationTarget(task);
  if (!target) return null;
  return (
    <div className="flex items-center gap-2 -ms-1" aria-label={t.task.navigateAria}>
      <a
        href={googleMapsUrl(target)}
        target="_blank"
        rel="noreferrer"
        data-testid="task-navigate-maps"
        className="inline-flex items-center gap-1 min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold text-ink-fire hover:underline"
      >
        <Icon name="compass" className="w-4 h-4 inline-block align-text-bottom" /> {t.task.navigateHere}
      </a>
      <a
        href={wazeUrl(target)}
        target="_blank"
        rel="noreferrer"
        data-testid="task-navigate-waze"
        className="inline-flex items-center min-h-[44px] px-2 py-2 rounded-lg text-[13px] text-zinc-500 hover:underline"
      >
        {t.task.navigateMaps}
      </a>
    </div>
  );
}

// The card's ONE status line (change: play-card-simplification). Which notice —
// if any — is `selectMissionNotice`'s call; this only renders it. The old
// `clock-paused-notice` / `answer-cost-notice` testids are preserved so anything
// asserting on them still resolves.
function MissionNoticeLine({ notice }: { notice: MissionNotice | null }) {
  const { t } = useT();
  if (!notice) return null;
  const copy: Record<MissionNotice['kind'], string> = {
    cooldown: `${t.task.answerCooldown({ sec: notice.seconds ?? 0 })}`,
    freeTries: `${t.task.answerCostFreeTries({ n: notice.tries ?? 0 })}`,
    cost: `${t.task.answerCostNotice({ points: notice.points ?? 0, sec: notice.seconds ?? 0 })}`,
    costTime: `${t.task.answerCostNoticeTime({ sec: notice.seconds ?? 0 })}`,
    paused: t.task.clockPaused,
  };
  // A warning must not read like a courtesy. Tone drives the tint, so the one
  // line the player does see is unambiguous at a glance, outdoors.
  const tint = notice.tone === 'warn'
    ? 'text-ink-alert bg-rp-alert/10 border-rp-alert/30'
    : notice.tone === 'good'
      ? 'text-ink-warm bg-app-raised border-glass-border'
      : 'text-zinc-400 bg-app-raised border-glass-border';
  return (
    <p role="status" aria-live="polite" dir="auto"
      data-testid={notice.kind === 'paused' ? 'clock-paused-notice' : 'answer-cost-notice'}
      data-notice={notice.kind}
      className={`mt-3 text-xs rounded-lg border px-3 py-2 ${tint}`}>
      {copy[notice.kind]}
    </p>
  );
}

// The team's stored record for a mission, in any stage, or undefined. Total.
function findTaskRecord(stages: unknown, taskId: string): { earnedScore?: number; status?: string } | undefined {
  if (!Array.isArray(stages)) return undefined;
  for (const st of stages) {
    const tasks = (st as { tasks?: unknown })?.tasks;
    if (!Array.isArray(tasks)) continue;
    const rec = tasks.find((r) => (r as { taskId?: unknown })?.taskId === taskId);
    if (rec) return rec as { earnedScore?: number; status?: string };
  }
  return undefined;
}

// The peak buzz (overnight UX P1, P5): feature detected, silent when muted or under reduced
// motion, never throws. The decision is lib/missionPeak.ts `peakVibration`.
function peakBuzz(kind: 'right' | 'arrival'): void {
  try {
    const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    const reducedMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const pattern = peakVibration(kind, { soundOn: loadSound(), reducedMotion, supported });
    if (pattern) navigator.vibrate(pattern);
  } catch {
    /* unsupported or blocked: silent */
  }
}

// ── The answer verdict, drawn (race 10.12 debrief, player feel) ─────────────────────
// Static class strings, appended whole. `!` because the field and the options carry their own
// border and fill, and the disabled skin in ui.tsx must not grey out the green one.
const FIELD_RIGHT = ' !bg-green-700 !text-white !border-green-700 rp-verdict-ring';
const FIELD_WRONG = ' rp-wrong-shake !border-rp-alert ring-2 !ring-rp-alert/40';
const CHOICE_RIGHT = ' !bg-green-700 !text-white !border-green-700 rp-verdict-ring';
const CHOICE_WRONG = ' rp-wrong-shake !border-rp-alert !bg-rp-alert/10';
type AnswerVerdict = 'right' | 'wrong' | null;

/**
 * True for one shake (WRONG_SHAKE_MS) each time `trigger` takes a new non-zero value. Off for a
 * frame first, so a second wrong answer right after the first restarts the animation.
 */
function useShake(trigger: number): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!trigger) return;
    setOn(false);
    const start = window.setTimeout(() => setOn(true), 16);
    const stop = window.setTimeout(() => setOn(false), WRONG_SHAKE_MS + 80);
    return () => { window.clearTimeout(start); window.clearTimeout(stop); };
  }, [trigger]);
  return on;
}

/** The drawn check that scales in over a field that was answered right. */
function VerdictCheck({ label }: { label: string }) {
  return (
    <span className="rp-verdict-check pointer-events-none absolute inset-y-0 end-3 flex items-center" data-testid="answer-right-check">
      <Icon name="check" className="w-7 h-7 text-white" strokeWidth={3} />
      <span className="sr-only" role="status">{label}</span>
    </span>
  );
}

/** The card's message line; a wrong answer is the pill instead. */
function TaskMessageLine({ msg }: { msg: TaskMessage }) {
  if (msg.tone === 'wrong') return <WrongAnswerPill msg={msg} />;
  return (
    <p role="status" aria-live="polite" dir="auto" className={taskMessageClass(msg.tone)} data-testid={msg.good ? 'step-accepted' : undefined}>
      {msg.good && <Icon name="checkCircle" className="w-4 h-4 inline-block align-text-bottom me-1 text-green-700" />}
      {msg.text}
    </p>
  );
}

/** A wrong answer, said kindly and where the player is looking: a drawn x, the words, the tries left. */
function WrongAnswerPill({ msg }: { msg: TaskMessage }) {
  // player-ux-night-1227: on a short screen the refusal landed below the fold, so the player pressed
  // again with nothing seeming to happen. Bring it into view, only as far as needed.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [msg]);
  return (
    <div ref={ref} role="status" aria-live="polite" className={`${taskMessageClass('wrong')} scroll-mb-4`} data-testid="answer-wrong-pill">
      <Icon name="close" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.5} />
      <span className="min-w-0">
        <span dir="auto" className="block">{msg.text}</span>
        {msg.detail && <span className="block text-xs font-semibold" data-testid="answer-attempts-left">{msg.detail}</span>}
      </span>
    </div>
  );
}

function CodeEntry({ busy, label, prefill, verdict = null, wrongNonce = 0, onSubmit }: {
  busy: boolean; label: string; prefill?: string; verdict?: AnswerVerdict; wrongNonce?: number; onSubmit: (code: string) => void;
}) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // An empty submit ANSWERS (focus + shake) instead of being a dead grey slab.
  const [nudge, setNudge] = useState(0);
  const shaking = useShake(Math.max(wrongNonce, nudge));
  const right = verdict === 'right';
  function send() {
    if (busy || right) return;
    if (isBlankAnswer(code)) { inputRef.current?.focus(); setNudge(Date.now()); return; }
    onSubmit(code);
  }
  // Rehearsal fill: the creator asked for the answer, so stage it — but do NOT
  // submit. Pressing submit stays the human's job, which is the whole point: the
  // real submit/scoring/routing path runs exactly as it does for a player.
  useEffect(() => { if (prefill) setCode(prefill); }, [prefill]);
  const [scanning, setScanning] = useState(false);
  // Only offer the scanner where a camera API exists (feature-detect).
  const canScan = typeof navigator !== 'undefined' && !!navigator.mediaDevices;
  if (scanning) {
    return (
      <Suspense fallback={<LoadingView className="h-64 rounded-2xl bg-app-raised" messages={[t.task.scannerOpeningA, t.task.scannerOpeningB]} />}>
        <QrScanner
          codeLabel={label}
          onClose={() => setScanning(false)}
          onDecode={(scanned) => { setCode(scanned); setScanning(false); onSubmit(scanned); }}
        />
      </Suspense>
    );
  }
  return (
    <div className="space-y-3">
      {/* Enter submits, like every other answer field (change:
          play-web-accessibility) — with the on-screen keyboard up, the verify
          button is exactly the part of the page most likely to be covered. The
          keyboard hints stop a phone auto-correcting or half-capitalising a
          station code typed one handed while walking. */}
      <div className="relative">
        {/* The placeholder is the creator's Hebrew label: keep it in the ordinary font and direction,
            only the typed code is spaced out and left to right. */}
        <Input ref={inputRef} value={code} dir={code ? 'ltr' : undefined} onChange={(e) => setCode(e.target.value)} placeholder={label}
          aria-label={label} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          enterKeyHint="go"
          onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
          // A Hebrew word in the code font came out as a thin serif, so only Latin codes use it.
          className={`text-center ${/[\u0590-\u05FF]/.test(code) ? 'text-lg font-bold' : 'font-mono tracking-widest'} placeholder:font-sans placeholder:tracking-normal${right ? FIELD_RIGHT : shaking ? FIELD_WRONG : ''}`}
          data-testid="task-code-input" data-verdict={verdict ?? undefined} />
        {right && <VerdictCheck label={t.task.answerRight} />}
      </div>
      <Button disabled={busy} loading={busy} onClick={send} data-testid="task-code-submit">{t.task.verify}</Button>
      {canScan && (
        <Button variant="ghost" disabled={busy} onClick={() => setScanning(true)}><span className="inline-flex items-center gap-1.5"><Icon name="camera" className="w-4 h-4 shrink-0" />{t.task.scanQr}</span></Button>
      )}
    </div>
  );
}

/**
 * Label for every "reveal the hint" affordance.
 *
 * A hint has a POINT PRICE, so the label is a score — and on a test-mode run the
 * server reports `hintFreeNow` (the hint really is free there) precisely so this
 * never renders "-25 pts" at a participant who is not allowed to see points. The
 * same flag already covers hint auto-escalation, so free is free either way and
 * there is exactly one place that decides how the button reads.
 */
function hintButtonLabel(
  t: { task: { hintFreeNow: string; hintStuck: (a: { cost: number }) => string } },
  task: { hintFreeNow?: boolean; hintPenalty?: number },
): string {
  return task.hintFreeNow ? t.task.hintFreeNow : t.task.hintStuck({ cost: task.hintPenalty ?? 25 });
}

// Quiz — tap a choice, or type a free-text answer.
function QuizEntry({ task, busy, wrongSoFar, prefill, verdict = null, wrongNonce = 0, onSubmit }: {
  task: SafeTask; busy: boolean; wrongSoFar: number; prefill?: string; verdict?: AnswerVerdict; wrongNonce?: number;
  onSubmit: (a: string) => void;
}) {
  const { t } = useT();
  const [val, setVal] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [nudge, setNudge] = useState(0);
  const shaking = useShake(Math.max(wrongNonce, nudge));
  const right = verdict === 'right';
  function sendText() {
    if (busy || right) return;
    if (isBlankAnswer(val)) { inputRef.current?.focus(); setNudge(Date.now()); return; }
    onSubmit(val.trim());
  }
  // Which option this player just tapped. A choice quiz submits on the tap, so
  // `busy` immediately disables ALL four buttons — and the shared disabled skin
  // (`disabled:bg-zinc-800`, ui.tsx) painted every one of them the same grey.
  // The player got no receipt at all: their pick was indistinguishable from the
  // three they did not touch. Track the tap locally and keep it lit.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { if (prefill) setVal(prefill); }, [prefill]);
  // Derive, never latch: the highlight lives only for the in-flight submit.
  // `busy` is also true during a server retry lockout (nothing was picked then,
  // and all-grey is the correct look), and a submit that never starts — offline
  // gate, presence prompt declined — leaves `busy` false, so this self-heals
  // instead of stranding a highlight on an option that was never sent.
  const selected = busy ? picked : null;
  if (task.choices && task.choices.length > 0) {
    // A choice submits on its own tap, with nothing staged. That is fine while a
    // wrong answer is free, but when the creator set smart.attemptLimit the
    // server refuses at the cap ('resource-exhausted') — so on THAT task alone,
    // one misclick burns a finite attempt and can lock the task for good. Confirm
    // only in that case; an unlimited quiz keeps submitting on the first tap
    // (change: play-touch-rtl-a11y).
    const choose = (c: string) => {
      const guard = quizAttemptGuard(task.smart?.attemptLimit, wrongSoFar);
      if (!guard.needsConfirm) { setPicked(c); onSubmit(c); return; }
      void dialog
        .confirm(t.task.attemptConfirm({ remaining: guard.remaining }), { confirmLabel: t.task.attemptConfirmBtn })
        .then((ok) => { if (ok) { setPicked(c); onSubmit(c); } });
    };
    // Rehearsal: a CHOICE quiz has no field to fill, so "fill answer" marks the
    // right option instead and the creator still taps it. Without this the button
    // looked broken on the single most common quiz shape — the reveal succeeded
    // server-side and the UI had nowhere to put it.
    return (
      <div className="space-y-2">
        {task.choices.map((c, i) => {
          const isAnswer = !!prefill && c === prefill;
          // answer-scored-question D4: the creator chose to show what each answer is worth.
          const worth = Array.isArray(task.choicePoints) && typeof task.choicePoints[i] === 'number' ? task.choicePoints[i] : null;
          const isPicked = selected === c;
          // The verdict on the option this player tapped: green and a check when right, a
          // shake and a red edge when wrong (race 10.12 debrief, player feel).
          const isGreen = right && picked === c;
          const isWrong = !isPicked && !isGreen && shaking && picked === c;
          // The picked option overrides the disabled skin with `!` — the disabled
          // rules in ui.tsx are plain declarations, so importance is what wins,
          // not source order. `ink-fire` (not the brand `rp-fire`) because this
          // now carries white LABEL text: 6.08:1 vs 3.16:1, read in sunlight.
          // The pop is a SQUASH-AND-STRETCH receipt, not an entrance: the button
          // is already on screen, so `answer-pop` dips and overshoots from scale 1
          // rather than growing from nothing (change: test-mode-game-feel). It
          // carries no verdict — it fires on the tap, before the server answers.
          const skin = isGreen ? CHOICE_RIGHT
            : isPicked
              ? ' !bg-ink-fire !text-white !shadow-cta-glow ring-2 ring-rp-fire animate-answer-pop motion-reduce:animate-none'
              : isWrong ? CHOICE_WRONG
                : isAnswer ? ' ring-2 ring-rp-amber' : '';
          // player-ui-colour: each answer its own numbered colour (a number, never colour alone).
          const tone = choiceTone(i);
          return (
            <Button key={c} variant="ghost" disabled={busy || right} loading={isPicked} onClick={() => choose(c)}
              aria-pressed={isPicked || isGreen || undefined} data-verdict={isGreen ? 'right' : isWrong ? 'wrong' : undefined}
              className={`w-full !justify-start gap-3 !px-3 border-2 ${tone.edge}${skin}`}
              data-testid="quiz-choice" data-choice={c} data-picked={isPicked || undefined}
              data-rehearsal-answer={isAnswer || undefined}>
              {isGreen ? (
                <span aria-hidden="true" className="rp-verdict-check shrink-0 grid place-items-center w-8 h-8" data-testid="answer-right-check">
                  <Icon name="check" className="w-6 h-6" strokeWidth={3} />
                </span>
              ) : !isPicked && (
                <span aria-hidden="true" className={`shrink-0 grid place-items-center w-8 h-8 rounded-xl text-sm font-black ${tone.badge}`}>{i + 1}</span>
              )}
              <span dir="auto" className={isGreen || isPicked ? 'flex-1 text-start text-white font-bold' : 'flex-1 text-start text-zinc-100 font-bold'}>{c}</span>
              {worth !== null && (
                <span className="ms-2 text-xs font-semibold opacity-80" data-testid="quiz-choice-points">{t.task.choicePoints({ n: worth })}</span>
              )}
              {isAnswer && !isPicked && <span className="ms-2" aria-label={t.task.rehearseCorrect} title={t.task.rehearseCorrect}><Icon name="checkCircle" className="w-4 h-4 inline-block align-text-bottom text-ink-fire" /></span>}
            </Button>
          );
        })}
        {/* Spoken receipt for the tap — the spinner alone is silent to a screen
            reader, and this is the one task type with no submit button to press. */}
        {selected && (
          <p role="status" className="text-center text-xs text-ink-fire font-medium" data-testid="quiz-choice-sent">
            {t.task.answerSending}
          </p>
        )}
        {right && <p role="status" className="sr-only">{t.task.answerRight}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="relative">
        <Input ref={inputRef} value={val} dir="auto" onChange={(e) => setVal(e.target.value)} placeholder={t.task.yourAnswer} aria-label={t.task.yourAnswer}
          onKeyDown={(e) => { if (e.key === 'Enter') sendText(); }}
          className={right ? FIELD_RIGHT : shaking ? FIELD_WRONG : ''}
          data-testid="quiz-text-input" data-verdict={verdict ?? undefined} />
        {right && <VerdictCheck label={t.task.answerRight} />}
      </div>
      <Button disabled={busy} loading={busy} onClick={sendText} data-testid="quiz-text-submit">{t.task.submitAnswer}</Button>
    </div>
  );
}

// Survey (change: survey-tasks) — a question with no right answer. With
// surveyChoices, tap one option to submit; without, write a free-text response
// (≤ 500 chars). Submits via the same answer() helper as the quiz. No anonymity
// claim (responses are attributed to the team for the creator).
function SurveyEntry({ task, busy, onSubmit }: { task: SafeTask; busy: boolean; onSubmit: (a: string) => void }) {
  const { t } = useT();
  const [val, setVal] = useState('');
  // Same one-tap-submits shape as the quiz, so the same all-four-grey defect —
  // see QuizEntry for why the highlight is derived from `busy` and never latched.
  const [picked, setPicked] = useState<string | null>(null);
  const selected = busy ? picked : null;
  if (task.surveyChoices && task.surveyChoices.length > 0) {
    return (
      <div className="space-y-2">
        {task.surveyChoices.map((c) => {
          const isPicked = selected === c;
          return (
            <Button key={c} variant="ghost" disabled={busy} loading={isPicked} aria-pressed={isPicked || undefined}
              onClick={() => { setPicked(c); onSubmit(c); }}
              className={`w-full${isPicked ? ' !bg-ink-fire !text-white !shadow-cta-glow ring-2 ring-rp-fire animate-answer-pop motion-reduce:animate-none' : ''}`}
              data-testid="survey-choice" data-choice={c} data-picked={isPicked || undefined}>
              <span dir="auto">{c}</span>
            </Button>
          );
        })}
        {selected && (
          <p role="status" className="text-center text-xs text-ink-fire font-medium" data-testid="survey-choice-sent">
            {t.task.answerSending}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <textarea value={val} dir="auto" rows={3} maxLength={500} data-testid="survey-text"
        onChange={(e) => setVal(e.target.value)} placeholder={t.task.surveyPlaceholder} aria-label={t.task.surveyPlaceholder}
        className="w-full px-4 py-3 rounded-2xl text-base bg-white border border-glass-border text-zinc-100 placeholder:text-zinc-500 shadow-[0_1px_4px_rgba(26,10,0,0.06)] focus:outline-none focus:ring-2 focus:ring-rp-fire/30 focus:border-rp-fire/40 transition-all duration-150 resize-none" />
      <Button disabled={busy || !val.trim()} loading={busy} onClick={() => onSubmit(val.trim())} data-testid="survey-submit">{t.task.surveySubmit}</Button>
    </div>
  );
}

// Ordering quiz (change: quiz-ordering) — arrange the server-shuffled items with
// up/down buttons (touch-first, RTL-safe; no drag-and-drop) and submit the
// arrangement. The parent keeps a wrong arrangement on screen (no reset), so the
// team refines instead of restarting.
function OrderingEntry({ items, busy, prefillOrder, verdict = null, wrongNonce = 0, onSubmit }: {
  items: string[]; busy: boolean; prefillOrder?: string[]; verdict?: AnswerVerdict; wrongNonce?: number;
  onSubmit: (arrangement: string[]) => void;
}) {
  const { t } = useT();
  const [arranged, setArranged] = useState<string[]>(items);
  const shaking = useShake(wrongNonce);
  const right = verdict === 'right';
  // Staged, not submitted — same contract as every other rehearsal fill.
  useEffect(() => { if (prefillOrder?.length) setArranged(prefillOrder); }, [prefillOrder]);
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= arranged.length) return;
    const next = arranged.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setArranged(next);
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-500">{t.task.orderingInstruction}</p>
      <ol className={shaking ? 'space-y-1.5 rp-wrong-shake' : 'space-y-1.5'} data-testid="ordering-list" data-verdict={right ? 'right' : shaking ? 'wrong' : undefined}>
        {arranged.map((item, i) => (
          <li key={item} className={right
            ? 'flex items-center gap-2 rounded-lg border px-3 py-2 bg-green-700 border-green-700 rp-verdict-ring'
            : shaking
              ? 'flex items-center gap-2 rounded-lg border px-3 py-2 bg-app-raised border-rp-alert'
              : 'flex items-center gap-2 rounded-lg border px-3 py-2 bg-app-raised border-glass-border'}>
            {right
              ? <span aria-hidden="true" className="rp-verdict-check w-5 shrink-0 text-white" data-testid="answer-right-check"><Icon name="check" className="w-5 h-5" strokeWidth={3} /></span>
              : <span className="text-xs font-bold text-ink-fire w-5 shrink-0 tabular-nums">{i + 1}</span>}
            <span dir="auto" className={right ? 'flex-1 min-w-0 text-sm text-white font-semibold' : 'flex-1 min-w-0 text-sm text-zinc-100'}>{item}</span>
            <button onClick={() => move(i, -1)} disabled={busy || right || i === 0}
              aria-label={`${t.task.orderingMoveUp} ${i + 1}`} data-testid="ordering-up" data-item={item}
              className="shrink-0 w-11 h-11 flex items-center justify-center rounded-lg bg-app-card border border-glass-border text-zinc-300 disabled:opacity-30"><Icon name="arrowUp" className="w-5 h-5" /></button>
            <button onClick={() => move(i, 1)} disabled={busy || right || i === arranged.length - 1}
              aria-label={`${t.task.orderingMoveDown} ${i + 1}`} data-testid="ordering-down" data-item={item}
              className="shrink-0 w-11 h-11 flex items-center justify-center rounded-lg bg-app-card border border-glass-border text-zinc-300 disabled:opacity-30"><Icon name="arrowDown" className="w-5 h-5" /></button>
          </li>
        ))}
      </ol>
      {right && <p role="status" className="sr-only">{t.task.answerRight}</p>}
      <Button disabled={busy || right} onClick={() => onSubmit(arranged)} data-testid="ordering-submit">{t.task.orderingSubmit}</Button>
    </div>
  );
}

// Numeric — enter a number (server checks within tolerance).
function NumericEntry({ busy, prefill, verdict = null, wrongNonce = 0, onSubmit }: {
  busy: boolean; prefill?: string; verdict?: AnswerVerdict; wrongNonce?: number; onSubmit: (a: string) => void;
}) {
  const { t } = useT();
  const [val, setVal] = useState('');
  useEffect(() => { if (prefill) setVal(prefill); }, [prefill]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [nudge, setNudge] = useState(0);
  const shaking = useShake(Math.max(wrongNonce, nudge));
  const right = verdict === 'right';
  function send() {
    if (busy || right) return;
    if (isBlankAnswer(val)) { inputRef.current?.focus(); setNudge(Date.now()); return; }
    onSubmit(val);
  }
  return (
    <div className="space-y-3">
      <div className="relative">
        <Input ref={inputRef} type="number" value={val} onChange={(e) => setVal(e.target.value)} placeholder={t.task.enterNumber} aria-label={t.task.enterNumber} inputMode="decimal"
          className={`text-center text-xl font-mono${right ? FIELD_RIGHT : shaking ? FIELD_WRONG : ''}`}
          data-testid="numeric-input" data-verdict={verdict ?? undefined}
          onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
        {right && <VerdictCheck label={t.task.answerRight} />}
      </div>
      <Button disabled={busy} loading={busy} onClick={send} data-testid="numeric-submit">{t.task.submit}</Button>
    </div>
  );
}

// Geofence — watch position, auto-check-in once inside the radius.
// H2: check-in is auto-only, so flaky GPS could otherwise trap a player on "walk
// closer" forever. On a hard GPS error, or after ~40s still stuck outside the
// radius, we surface a "request help" affordance (raises a host alert) so the
// player is never dead-ended. We never fake location — the server validates.
function GeofenceAuto({ task, onArrive, onRequestHelp, helpSent }: {
  task: SafeTask; onArrive: (lat: number, lng: number, accuracyMeters?: number) => Promise<boolean> | void;
  onRequestHelp?: () => void; helpSent?: boolean;
}) {
  const { t } = useT();
  const [dist, setDist] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState(false);
  const [stuckTooLong, setStuckTooLong] = useState(false);
  const fired = useRef(false);
  // Match the SERVER's default radius (defaultRadiusFor('radius') = 40) so the
  // client never auto-fires at a distance the server will reject (which used to
  // latch `fired` and freeze check-in) — nightly geofence-radius-mismatch fix.
  const radius = task.geofenceRadiusMeters ?? defaultRadiusFor('radius');
  const coords = task.coordinates;
  // After ~40s on this task without an auto check-in, offer the escape hatch.
  useEffect(() => {
    setStuckTooLong(false);
    const id = setTimeout(() => setStuckTooLong(true), 40_000);
    return () => clearTimeout(id);
  }, [coords?.lat, coords?.lng, radius]);
  // Stuck-player guard (change: stuck-player-guards): a geolocation error is
  // TRANSIENT until proven otherwise. This watcher used to clearWatch on any error
  // and never restart — so one routine POSITION_UNAVAILABLE (indoors, a courtyard,
  // a tunnel) permanently killed auto check-in for a task type with no manual
  // submit, and the player could not finish that task for the rest of the run.
  // Now it retries on a bounded backoff and a successful fix clears the error, so
  // walking out of the dead spot (or granting permission later) just resumes.
  const errorCount = useRef(0);
  useEffect(() => {
    if (!navigator.geolocation || !coords) { setGpsError(true); return; }
    // Belt-and-braces reset. Crossing to a different task is handled by the
    // `key={task.id}` at the call site (a fresh mount, so a fresh latch) —
    // this dep array cannot do it alone, because two geofence tasks at the same
    // stop share coords AND radius and would never re-run the effect.
    fired.current = false;
    setGpsError(false);
    errorCount.current = 0;
    let cancelled = false;
    let watchId: number | null = null;
    let retryTimer: number | null = null;

    const startWatch = () => {
      if (cancelled) return;
      watchId = navigator.geolocation.watchPosition(
        (p) => {
          // A fix arrived: whatever went wrong is over.
          errorCount.current = 0;
          setGpsError(false);
          const d = haversineKm({ lat: p.coords.latitude, lng: p.coords.longitude }, coords) * 1000;
          setDist(d);
          if (d <= radius && !fired.current) {
            fired.current = true;
            // Un-latch on a failed arrival so the watcher retries as the player
            // stays in range, instead of freezing after one transient failure.
            void Promise.resolve(onArrive(p.coords.latitude, p.coords.longitude,
              Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : undefined))
              .then((ok) => { if (ok === false) fired.current = false; });
          }
        },
        () => {
          if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
          if (cancelled) return;
          errorCount.current += 1;
          setGpsError(true);
          // Always a finite, bounded delay — there is no state in which we stop
          // looking for the player.
          retryTimer = window.setTimeout(startWatch, gpsRetryDelayMs(errorCount.current));
        },
        { enableHighAccuracy: true, maximumAge: 5000 },
      );
    };
    startWatch();

    return () => {
      cancelled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords?.lat, coords?.lng, radius]);
  // Escape hatch shown on a hard GPS error, or once the player has been stuck
  // outside the radius too long. A "request help" button raises a host alert.
  const helpBlock = onRequestHelp ? (
    <div className="mt-2">
      {helpSent
        ? <p className="text-xs text-ink-fire font-medium" data-testid="geofence-help-sent">{t.task.helpSent}</p>
        : <button
            onClick={onRequestHelp}
            data-testid="geofence-help"
            className="inline-flex items-center min-h-[44px] text-xs font-semibold text-ink-alert bg-rp-alert/10 border border-rp-alert/30 rounded-full px-4 py-2 hover:bg-rp-alert/20">
            {t.task.requestHelp}
          </button>}
    </div>
  ) : null;

  if (gpsError) {
    return (
      <div className="text-center py-2 space-y-2" data-testid="geofence-status" data-gps-error="true" role="status" aria-live="polite">
        <div className="flex justify-center text-zinc-300"><Icon name="antenna" className="w-8 h-8" /></div>
        {/* ONE sentence (player-simplify C), where there used to be three: no signal, and we keep
            trying (the watcher retries on a backoff, so a dead spot or a permission granted
            afterwards recovers on its own). The help button below is the "ask the host". */}
        <p className="text-sm text-ink-alert font-medium">{t.task.gpsUnavailableRetrying}</p>
        {helpBlock}
      </div>
    );
  }
  // blocked-player-guidance: this used to require `dist != null`, so the state where
  // the watcher produced NEITHER a fix nor an error — a permission prompt left open,
  // a webview that silently never calls back — sat on "finding your location" with no
  // button on it, forever, on a task type that has no manual submit. The hatch now
  // opens whenever we are stuck and NOT known to be inside, which cannot fire while
  // the player is standing on the spot.
  const stuckHelp = stuckTooLong && !(dist != null && dist <= radius);
  return (
    <div className="text-center py-2" data-testid="geofence-status" data-inside={dist != null && dist <= radius} role="status" aria-live="polite">
      <div className="mb-2 flex justify-center text-zinc-300"><Icon name="antenna" className="w-8 h-8" /></div>
      {dist == null
        ? <p className="text-sm text-zinc-500">{t.task.findingLocation}</p>
        : dist <= radius
          ? <p className="text-sm text-ink-fire font-medium">{t.task.youreHere}</p>
          : <p className="text-lg font-semibold text-zinc-100 tabular-nums">{t.task.walkCloser({ dist: Math.round(dist), radius })}</p>}
      {stuckHelp && (
        <>
          {/* Never blame a player for a fix that never arrived: that copy is about
              the signal, not about them walking. */}
          <p className="text-xs text-zinc-500 mt-2">{dist == null ? t.task.gpsNoFixHint : t.task.gpsStuckHint}</p>
          {helpBlock}
        </>
      )}
    </div>
  );
}

// Sequence — one ordered step at a time, with progress.
function SequenceRunner({ task, stepsDone, busy, prefill, wrongNonce = 0, onSubmit }: {
  task: SafeTask; stepsDone: number; busy: boolean; prefill?: string; wrongNonce?: number;
  onSubmit: (stepIndex: number, ans: string) => Promise<boolean> | void;
}) {
  const { t } = useT();
  const steps = task.steps ?? [];
  const [val, setVal] = useState('');
  const shaking = useShake(wrongNonce);
  useEffect(() => { if (prefill) setVal(prefill); }, [prefill]);
  const idx = Math.min(stepsDone, steps.length - 1);
  const step = steps[idx];
  // Clear the input only when the step is accepted, so a wrong answer keeps what
  // the participant typed (P3).
  function submitStep() {
    void Promise.resolve(onSubmit(idx, val)).then((ok) => { if (ok) setVal(''); });
  }
  if (!step) return null;
  // A step the creator authored with no answer key is a tap-to-confirm beat, not a
  // question. Telling the player to "leave it blank to confirm" asked them to infer
  // the creator's authoring from an empty box; the server accepts an absent answer
  // either way, so this is purely how the step is PRESENTED.
  const confirmOnly = step.hasAnswer === false;
  return (
    <div className="space-y-3">
      <Progress done={stepsDone} total={steps.length} />
      <div className="text-xs text-zinc-500">{t.task.stepOf({ step: idx + 1, total: steps.length })}</div>
      <p dir="auto" className="text-sm text-zinc-200" data-testid="sequence-prompt">{step.prompt}</p>
      {!confirmOnly && (
        <Input value={val} dir="auto" onChange={(e) => setVal(e.target.value)} placeholder={t.task.stepAnswer}
          onKeyDown={(e) => { if (e.key === 'Enter' && !busy) submitStep(); }} data-testid="sequence-input"
          className={shaking ? FIELD_WRONG : ''} data-verdict={shaking ? 'wrong' : undefined} />
      )}
      <Button disabled={busy} onClick={submitStep} data-testid="sequence-submit">
        {confirmOnly ? t.task.confirmStep : t.task.submitStep}
      </Button>
    </div>
  );
}

const MAX_PHOTO_BYTES = 12 * 1024 * 1024; // 12 MB — the cap on the COMPRESSED upload
// Sanity ceiling on the RAW capture, before compression. Modern high-MP phones
// routinely produce originals well over 12 MB that compress down to ~400 KB, so the
// real limit must be enforced on the compressed output (below), not the raw file —
// this only rejects genuinely absurd inputs early.
const MAX_RAW_PHOTO_BYTES = 40 * 1024 * 1024; // 40 MB

// ─── Upload feedback, shared by every media entry ────────────────────────────
// This used to live INLINE inside PhotoEntry only, so a 20 MB video on a weak
// uplink — the slowest upload in the product, with a 45 s stall detector and a
// 180 s per-attempt ceiling behind it — rendered NOTHING at all and read as a
// frozen app. The progress/retrying values were already published globally by
// uploadResilient() in services/firebase.ts; audio and video simply never
// subscribed. Extracted rather than copied twice so the next media type cannot
// repeat the omission.
//
// It renders whenever `busy`, not only once a percentage exists: on a slow link
// the first progress event can be seconds away, and that gap was itself part of
// the freeze.
// The one upload in flight, as published by uploadResilient() in services/firebase.ts.
// `pct === null` means NOTHING is uploading (the store is cleared in its `finally`), which is
// the fact the bar must follow (change: submission-status-truth). It used to render on the
// entry's `busy`, i.e. on `frozen`, which a post-submit latch and the viewer gate held true
// long after the last byte, so the screen said "starting upload" through a whole review wait.
// How long a submission waits for its poster once the clip itself is up (video-upload-speed D7).
const POSTER_WAIT_MS = 1500;

function useUploadStore(): { pct: number | null; retrying: boolean } {
  const [pct, setPct] = useState<number | null>(getUploadProgress());
  const [retrying, setRetrying] = useState(getUploadRetrying());
  useEffect(() => {
    const un1 = subscribeUploadProgress(setPct);
    const un2 = subscribeUploadRetrying(setRetrying);
    return () => { un1(); un2(); };
  }, []);
  return { pct, retrying };
}

// The label as words (change: video-upload-speed, D5). `live` = time LEFT during an upload;
// otherwise the review screen's "how long sending will take".
function etaText(t: ReturnType<typeof useT>['t'], label: EtaLabel, live: boolean): string {
  switch (label.kind) {
    case 'seconds': return live ? t.task.etaSeconds : t.task.sendEstimateSeconds;
    case 'about': return live ? t.task.etaAbout({ seconds: label.seconds }) : t.task.sendEstimateAbout({ seconds: label.seconds });
    case 'range': return live
      ? t.task.etaRange({ low: label.lowMinutes, high: label.highMinutes })
      : t.task.sendEstimateRange({ low: label.lowMinutes, high: label.highMinutes });
    case 'stalled': return t.task.etaStalled;
    case 'almost-done': return t.task.etaAlmostDone;
  }
}

// Before sending: the clip's REAL size over this phone's best prior (its own last upload, the
// browser's hint, or a pessimistic default). Hidden once an upload is in flight, because the live
// bar below then carries a measured estimate instead.
function SendEstimate({ bytes }: { bytes: number }) {
  const { t } = useT();
  const { pct, retrying } = useUploadStore();
  const label = useMemo(() => {
    const now = Date.now();
    return etaLabel(estimateUploadEta({ totalBytes: bytes, sentBytes: 0, meter: null, prior: currentPrior(now), nowMs: now }));
  }, [bytes]);
  if (pct !== null || retrying) return null;
  return (
    <p className="text-xs text-zinc-400" dir="auto" data-testid="send-estimate">
      {t.task.sendEstimate({ eta: etaText(t, label, false) })}
    </p>
  );
}

function UploadProgress() {
  const { t } = useT();
  const { pct, retrying } = useUploadStore();
  const eta = useUploadEta();
  if (pct === null && !retrying) return null;
  const known = pct !== null && pct > 0;
  return (
    <div className="space-y-1" data-testid="upload-progress">
      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
        <div
          className={known ? 'h-full bg-rp-fire transition-all duration-200' : 'h-full w-1/3 bg-rp-fire rp-indeterminate'}
          style={known ? { width: `${pct}%` } : undefined}
        />
      </div>
      <p className="text-xs text-zinc-400" dir="auto" aria-live="polite">
        {retrying ? t.task.uploadRetrying : known ? t.task.uploadingPercent({ pct: pct as number }) : t.task.uploadStarting}
        {!retrying && eta && <span data-testid="upload-eta"> · {etaText(t, eta, true)}</span>}
      </p>
    </div>
  );
}

// What a team sees while its submission stands (change: submission-status-truth): sent and
// waiting for the organizer, or approved a moment before routing moves on. It REPLACES the
// capture controls rather than greying them, it is built from the server record so a reload
// shows the same thing, and it offers the two useful moves: send a different one, or write to
// the organizer. It names only what really happens; there is no "analysing" step to show.
// The viewing phone's mission area (change: team-phones-simple, D3). Replaces the controls
// instead of greying them out: the field report was "one phone has grey buttons", and a disabled
// control explains nothing. Says WHO is answering and offers the one thing this phone can do
// about it. A media mission never reaches here, because a viewer may send media.
function ViewerCard({ senderName, onTakeOver }: { senderName?: string; onTakeOver?: () => void }) {
  const { t } = useT();
  const name = senderName || t.devices.deviceFallbackName;
  return (
    <div className="mt-5 rounded-2xl border border-glass-border bg-app-raised p-4 text-center" data-testid="viewer-card">
      <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-accent/15 text-lg font-bold text-ink-fire" aria-hidden="true">
        {name.trim().charAt(0).toUpperCase() || <Icon name="device" className="w-5 h-5" />}
      </div>
      <p dir="auto" className="text-sm font-semibold text-zinc-100">{t.devices.viewerSending({ name })}</p>
      <p className="mt-1 text-xs text-zinc-400">{t.devices.viewerHint}</p>
      {onTakeOver && (
        <Button className="mt-3" onClick={onTakeOver} data-testid="viewer-take-over">{t.devices.sendFromMyPhone}</Button>
      )}
    </div>
  );
}

function SubmissionWaitingCard({ phase, mediaKind, canReplace, onReplace, onOpenChat, reward = null }: {
  phase: SubmissionPhase;
  /** What the mission is worth (overnight UX P9), said again while it waits for approval. */
  reward?: { points: number; afterApproval: boolean } | null;
  mediaKind: 'photo' | 'audio' | 'video';
  canReplace: boolean;
  onReplace: () => void;
  onOpenChat?: () => void;
}) {
  const { t, lang } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  if (phase.kind === 'approved') {
    return (
      <div role="status" className="rounded-xl border border-rp-go/40 bg-rp-go/10 px-3 py-3 text-sm font-semibold text-ink-go" data-testid="submission-approved">
        <Icon name="checkCircle" className="w-4 h-4 inline-block align-text-bottom" /> {t.task.phase.approved}
      </div>
    );
  }
  if (phase.kind !== 'waitingForApproval') return null;
  const waitedMin = phase.sentAtMs !== null ? Math.floor((now - phase.sentAtMs) / 60_000) : 0;
  const sentAt = phase.sentAtMs !== null
    ? new Date(phase.sentAtMs).toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : null;
  return (
    <div className="space-y-3 rounded-xl border border-glass-border bg-app-raised px-3 py-3" data-testid="submission-waiting">
      <div role="status" aria-live="polite">
        <p className="text-sm font-bold text-zinc-100 flex items-center gap-1.5"><Icon name="mail" className="w-4 h-4 shrink-0" />{t.task.phase.waitingTitle}</p>
        <p className="mt-1 text-[13px] text-zinc-400">{t.task.phase.waitingBody}</p>
        {reward && (
          <p className="mt-1.5 inline-flex items-baseline gap-1.5 text-sm font-bold text-ink-fire" data-testid="waiting-reward">
            <span dir="ltr" className="tabular-nums">+{reward.points}</span>
            {reward.afterApproval && <span>{t.task.rewardAfterApproval}</span>}
          </p>
        )}
        {sentAt && (
          <p className="mt-1 text-xs text-zinc-500">
            {t.task.phase.sentAt({ time: sentAt })}
            {waitedMin >= 3 ? ` · ${t.task.phase.waitedFor({ min: waitedMin })}` : ''}
          </p>
        )}
      </div>
      {phase.mediaUrl && (
        mediaKind === 'photo' ? (
          <img src={phase.mediaUrl} alt={t.task.phase.whatYouSent} className="w-full max-h-48 rounded-lg object-cover" />
        ) : mediaKind === 'video' ? (
          <video src={phase.mediaUrl} controls preload="metadata" playsInline className="w-full max-h-56 rounded-lg bg-black" />
        ) : (
          <audio src={phase.mediaUrl} controls preload="none" className="w-full" />
        )
      )}
      <div className="flex flex-wrap gap-2">
        {canReplace && (
          <Button variant="ghost" onClick={onReplace} data-testid="submission-replace">{t.task.phase.sendDifferent}</Button>
        )}
        {onOpenChat && (
          <Button variant="ghost" onClick={onOpenChat} data-testid="submission-chat">{t.task.phase.messageOrganizer}</Button>
        )}
      </div>
    </div>
  );
}

function PhotoEntry({ busy, working, onSubmit, restored, onCaptured, selfie = false, runId = '', rejectedFile = null, rejectedHashes }: {
  /** The file last sent for this mission, when the organizers rejected it (rejected-photo-resend). */
  rejectedFile?: File | null;
  /** How many times each picture was rejected for this mission, keyed by its hash. */
  rejectedHashes?: unknown;
  /** Keys the remembered camera side to this run (camera-switch D4). */
  runId?: string;
  /** A "selfie" mission (smart.preferredCamera 'front'): ask the phone camera to open
   *  facing the players. It is only a hint, and the phone's camera app keeps its own
   *  flip button either way (camera-switch D4). */
  selfie?: boolean;
  busy: boolean;
  /** Something is really in flight (not merely a disabled viewer). Drives the "working" label. */
  working: boolean;
  onSubmit: (file: File, mediaHash?: string | null) => void;
  /**
   * A photo already captured for THIS mission, handed back after a remount.
   *
   * Without it the picture died with the component. `task` is null whenever routing
   * has not yet handed back a mission (see the note on the early returns above), and
   * TaskRunner returns early then - so a routing round-trip, a reconnect or any state
   * refresh unmounted PhotoEntry and took the capture with it. Observed in the live
   * run of 2026-09-17: the file reached the server (83KB on disk, complete) and the
   * player was looking at an empty capture screen, so they shot it again. The orphan
   * is still there with no submission attached to it.
   */
  restored: File | null;
  /** Report every capture up, so the copy that survives a remount stays current. */
  onCaptured: (file: File | null) => void;
}) {
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(restored);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileErr, setFileErr] = useState('');
  // A full-size fallback (compression failed) is the difference between a 400 KB
  // and a 5 MB upload — tell the player instead of letting it look like a freeze.
  const [warn, setWarn] = useState('');
  // rejected-photo-resend (issues 23 + 24, Ahiya 2026-10-06). The picture on screen is hashed so the
  // phone knows whether the organizers already rejected it: once, it asks before sending it again;
  // twice, it does not send it (the server refuses it too). And a rejected picture puts RETAKE first.
  const [fileHash, setFileHash] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setFileHash(null);
    void mediaHashOf(file).then((h) => { if (live) setFileHash(h); });
    return () => { live = false; };
  }, [file]);
  const resend = resendVerdict(rejectedHashes, fileHash);
  const retakeFirst = !!file && (resend !== 'new' || (!!rejectedFile && file === rejectedFile));
  const [confirmResend, setConfirmResend] = useState(false);
  useEffect(() => { setConfirmResend(false); }, [file]);
  // Track the live object URL so we can revoke the previous one (and clean up on
  // unmount) — otherwise each re-pick leaks a blob URL.
  const prevPreviewRef = useRef<string | null>(null);

  function setPreviewUrl(next: string | null) {
    if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current);
    prevPreviewRef.current = next;
    setPreview(next);
  }
  useEffect(() => () => { if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current); }, []);
  // A blob: URL does not survive the unmount that revoked it, so a restored photo
  // needs a fresh one. Runs once per mount, only when something was handed back.
  useEffect(() => {
    if (restored) setPreviewUrl(URL.createObjectURL(restored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Camera-capture only (change: fix-photo-camera-capture): a hidden
  // `capture="environment"` input opens the camera; there is no gallery picker and
  // no paste-a-URL field. The captured image is downscaled + JPEG-compressed in the
  // browser BEFORE upload so it doesn't burn mobile data.
  //
  // ── FOUR WAYS THIS USED TO EAT A PHOTO (change: camera-capture-never-eats-a-photo)
  //
  // Reported from the field: "it does not save it, and after I press OK it puts me
  // back on 'take a photo' instead of 'send photo' ... it is as if it deletes it."
  // There was no error on screen, so every one of these was silent:
  //
  //   1. A CANCELLED camera reports an empty `change`, and this cleared the photo
  //      already in hand. That is the literal "it deletes it": back out of the camera
  //      and the picture you just took is gone. `pickedFileVerdict` now answers
  //      "nothing arrived ⇒ change nothing".
  //   2. An EMPTY MIME type - which several Android pickers send - failed
  //      `f.type.startsWith('image/')` and was refused as "not an image".
  //   3. Nothing was wrapped in try/catch. `compressImageWithReport` is written not to
  //      throw, but `URL.createObjectURL`, `new File([...])` and an out-of-memory
  //      canvas all can, and any of them left the component silently empty.
  //   4. `display: none` on a capture input is a known Android quirk where `change`
  //      can fail to fire at all after the camera returns. It is now visually hidden
  //      while still being laid out and focusable.
  //
  // And it says so out loud now: one `[rp:photo]` breadcrumb per change event, so the
  // next report can distinguish "the event never fired" from "it fired and we lost it"
  // instead of guessing between them.
  // The in-app camera (camera-switch 2.4) and the phone's own camera. `nativeOnly` once the in-app
  // camera could not open: then the phone camera is the main button, with a note saying why.
  const [viewfinder, setViewfinder] = useState(false);
  const [nativeOnly, setNativeOnly] = useState(false);

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    e.target.value = ''; // allow re-selecting the same capture
    console.info('[rp:photo] change', f ? { name: f.name, type: f.type, size: f.size } : 'no file');
    await acceptPhoto(f);
  }

  // ONE pipeline for every capture, in-app or native: the same size checks, compression, preview
  // and error wording, so the in-app camera cannot reintroduce a way to lose a photo.
  async function acceptPhoto(f: File | null) {
    const verdict = pickedFileVerdict(f, MAX_RAW_PHOTO_BYTES);
    // NOTHING ARRIVED. Keep the photo, keep the preview, say nothing: the player
    // backed out of the camera, which is not a request to throw their work away.
    if (verdict.action === 'keep') return;

    setFileErr(''); setWarn('');
    if (verdict.action === 'reject') {
      // Refused - but STILL keeps whatever was already captured, for the same reason.
      setFileErr(verdict.reason === 'notAnImage'
        ? t.task.chooseImage
        : t.task.imageTooLarge({ mb: Math.round(MAX_PHOTO_BYTES / 1024 / 1024) }));
      return;
    }

    try {
      // compressImageWithReport reports WHY it fell back instead of silently
      // handing back the full-size capture (Task 11).
      const report = await compressImageWithReport(f!);
      // Enforce the 12 MB ceiling on the COMPRESSED result. Only fails when
      // compression couldn't get under the cap (e.g. it fell back to a still-huge
      // full-size blob), not on the raw capture size.
      if (report.blob.size > MAX_PHOTO_BYTES) {
        setFileErr(t.task.imageTooLarge({ mb: Math.round(MAX_PHOTO_BYTES / 1024 / 1024) }));
        return;
      }
      if (warnsSlowUpload(report)) setWarn(t.task.photoNotCompressed);
      const compressed = new File([report.blob], `photo-${Date.now()}.jpg`, { type: report.blob.type || 'image/jpeg' });
      setFile(compressed);
      setReview(true);
      unrotated.current = { photo: compressed, turns: 0 };
      // Hand it up BEFORE anything else can unmount this component. A NEW capture also
      // invalidates any upload already made for this mission, which is what stops a
      // retry from submitting the picture the player just replaced.
      onCaptured(compressed);
      setPreviewUrl(URL.createObjectURL(compressed));
      console.info('[rp:photo] ready', { bytes: compressed.size, compressed: report.compressed });
    } catch (err) {
      // A throw here used to leave the component looking untouched, which is
      // indistinguishable from "the camera did nothing". Say it failed.
      console.error('[rp:photo] capture failed', err);
      setFileErr(t.task.photoCaptureFailed);
    }
  }

  // jaffa-race-fixes. Turned from the photo as captured, so repeated taps cost no quality. A turned
  // photo is a new capture to everything above (upload, retry), exactly like a retake.
  const unrotated = useRef<{ photo: File; turns: number } | null>(null);
  const [rotating, setRotating] = useState(false);
  // jaffa-race-screens: a NEW photo opens on a full screen of its own, so the team looks before it
  // sends. A photo handed back after a remount does not: the card may have something to say first.
  const [review, setReview] = useState(false);
  // A send that ended with the photo still here did not go through; the reason is on the card behind.
  const wasWorking = useRef(false);
  useEffect(() => {
    if (wasWorking.current && !working) setReview(false);
    wasWorking.current = working;
  }, [working]);
  async function rotate() {
    const from = unrotated.current ?? (file ? { photo: file, turns: 0 } : null);
    if (!from || rotating) return;
    setRotating(true); setFileErr('');
    try {
      const turns = nextTurns(from.turns);
      const turned = await rotatePhoto(from.photo, turns);
      unrotated.current = { photo: from.photo, turns };
      setFile(turned);
      onCaptured(turned);
      setPreviewUrl(URL.createObjectURL(turned));
    } catch (err) {
      console.error('[rp:photo] rotate failed', err);
      setWarn(t.task.rotateFailed);
    } finally {
      setRotating(false);
    }
  }

  // ── An ANSWERING button, not a dead one ────────────────────────────────────
  //
  // Reported: "on the second photo it does upload the picture but does not let me
  // send it, something very strange there." A greyed-out submit cannot say which of
  // its preconditions is missing, so the player is left guessing and so is
  // whoever reads the report - which is exactly the trap CLAUDE.md records for the
  // join screen: "a disabled primary button explains nothing, cannot fire, and
  // therefore cannot tell the user what it wants."
  //
  // It stays enabled and ANSWERS. The server re-validates everything anyway, so the
  // worst a press can do is produce a sentence naming what is missing.
  const submitBlocker: '' | 'busy' | 'fileErr' =
    busy || rotating ? 'busy' : fileErr ? 'fileErr' : '';
  // Take / retake. ONE place, rendered at the top while there is no photo (it IS
  // the next action) and after send once there is one, so on a 375px phone the
  // preview cannot push send below the fold under two retake buttons.
  const captureControls = (
    nativeOnly || !canUseInAppCamera() ? (
      <>
        <Button variant={file && !retakeFirst ? 'ghost' : 'primary'} disabled={busy} onClick={() => inputRef.current?.click()} data-testid="photo-take">
          {file ? t.task.retakePhoto : t.task.takePhoto}
        </Button>
        {nativeOnly && <p className="text-xs text-zinc-400" data-testid="photo-native-note">{t.task.inAppCameraUnavailable}</p>}
      </>
    ) : (
      // ONE capture button (issue 20, Ahiya 2026-10-06): a second "use the phone's camera" link
      // read as two buttons doing the same thing. The phone's camera is the automatic fallback
      // when the in-app one cannot open (onFallback -> nativeOnly), so nobody loses it.
      //
      // The "no gallery" note lives in THIS branch only: the in-app viewfinder has no file
      // picker at all, so the sentence is true by construction. The native fallback above is
      // a `capture` file input, which some browsers/webviews answer with a chooser that
      // includes the gallery, so the note is not shown there.
      <>
        {!file && (
          <p className="flex items-center gap-2 text-sm font-medium text-zinc-200" data-testid="photo-in-app-only">
            <Icon name="camera" className="w-4 h-4 shrink-0 text-ink-fire" />
            {t.task.photoInAppOnly}
          </p>
        )}
        <Button variant={file && !retakeFirst ? 'ghost' : 'primary'} disabled={busy} onClick={() => setViewfinder(true)} data-testid="photo-take">
          {file ? t.task.retakePhoto : t.task.takePhoto}
        </Button>
      </>
    )
  );
  const reviewing = review && !!file && !viewfinder;
  const controls = (
    <>
      {fileErr && <p className="text-ink-alert text-sm">{fileErr}</p>}
      {!fileErr && warn && <p className="text-sm text-zinc-400" data-testid="photo-warn">{warn}</p>}
      <div className={file ? 'hidden' : DOCK}>{!file && captureControls}</div>
      {preview && <img src={preview} alt={t.task.photoPreview} className={reviewing ? 'min-h-0 w-full flex-1 rounded-2xl object-contain bg-app-raised' : 'w-full rounded-lg max-h-56 object-contain bg-app-raised'} />}
      {/* jaffa-race-fixes: the whole photo is shown (it used to be cropped), and one tap turns it. */}
      {preview && (
        <button type="button" data-testid="photo-rotate" disabled={busy || rotating} onClick={() => void rotate()}
          className="mx-auto flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-zinc-300 disabled:opacity-50">
          <Icon name="refresh" className="w-4 h-4" />{t.task.rotatePhoto}
        </button>
      )}
      {reviewing && <p className="text-center text-sm font-semibold text-zinc-200">{t.flow.reviewAsk}</p>}
      {/* player-simplify C: no "save to phone" link after capture. One next action: send. */}
      {/* A slow upload must never look like a frozen app. */}
      <UploadProgress />
      {/* ONE next action (found playing at 375px): with no photo yet the take
          button above is the primary one and there is nothing to send, so no send
          button exists. Once there is a photo, send is primary and still ANSWERS
          rather than going dead if something is in the way. */}
      {/* After a rejection RETAKE is the next action (issue 24), so it comes first and is primary. */}
      {retakeFirst && captureControls}
      {file && confirmResend && resend !== 'rejectedTwice' && (
        <p role="alert" className="text-sm text-ink-amber" data-testid="photo-resend-confirm">{t.task.resendSamePhotoConfirm}</p>
      )}
      {file && resend === 'rejectedTwice' && confirmResend && (
        <p role="alert" className="text-ink-alert text-sm" data-testid="photo-resend-refused">{t.task.resendSamePhotoRefused}</p>
      )}
      {file && (
        <div className={reviewing || retakeFirst ? '' : DOCK}>
        <Button
          variant={retakeFirst ? 'ghost' : 'primary'}
          onClick={() => {
            // The same rejected picture (issue 23): twice rejected is not sent at all; once
            // rejected asks first, and the second press sends it.
            if (resend === 'rejectedTwice') { setConfirmResend(true); return; }
            if (retakeFirst && !confirmResend) { setConfirmResend(true); return; }
            if (submitBlocker === '') { onSubmit(file, fileHash); return; }
            // Name the obstacle instead of doing nothing. `fileErr` is already on
            // screen above, so that case just re-points at it.
            if (submitBlocker === 'busy') setWarn(t.task.photoStillWorking);
            console.info('[rp:photo] submit blocked by', submitBlocker);
          }}
          data-testid="photo-submit"
          aria-busy={working || undefined}
        >
          {/* While sending, the status is said ONCE, in the line under the controls
              (player-simplify C); the button keeps its label and shows a spinner. */}
          {working && (
            <span className="inline-block w-4 h-4 me-2 align-[-2px] rounded-full border-2 border-current/30 border-t-current animate-spin motion-reduce:animate-none" aria-hidden="true" />
          )}
          {confirmResend && resend !== 'rejectedTwice' ? t.task.resendSamePhotoAnyway
            : retakeFirst ? t.task.resendRejectedPhoto
            : t.task.submitPhoto}
        </Button>
        </div>
      )}
      {file && !retakeFirst && captureControls}
    </>
  );
  return (
    <div className="contents space-y-3">
      {/* Visually hidden, NOT `display:none`: on Android a `display:none` capture
          input can fail to fire `change` at all when the camera returns, which is
          one of the four ways this screen used to lose a photo in silence. */}
      <input ref={inputRef} type="file" accept="image/*" capture={selfie ? 'user' : 'environment'} onChange={pickFile}
        data-testid="photo-file" tabIndex={-1} aria-hidden="true"
        className="absolute w-px h-px opacity-0 pointer-events-none -z-10" />
      {viewfinder && (
        <PhotoViewfinder selfie={selfie} runId={runId}
          onShot={(file) => { setViewfinder(false); void acceptPhoto(file); }}
          onClose={() => setViewfinder(false)}
          onFallback={() => { setViewfinder(false); setNativeOnly(true); }} />
      )}
      {reviewing ? (
        <FullSheet title={t.flow.reviewTitle} onClose={working ? undefined : () => setReview(false)} closeLabel={t.flow.close}
          testid="photo-review" bodyClassName="flex flex-col gap-2.5">
          {controls}
        </FullSheet>
      ) : controls}
    </div>
  );
}

// audio-tasks: record a short clip with MediaRecorder — record / stop / re-record
// with a 60s hard cap (auto-stop + live countdown), <audio> playback before
// submit. Prefers audio/webm;codecs=opus, falls back to audio/mp4 (Safari). All
// MediaStream tracks are stopped on unmount so the mic indicator clears.
const MAX_AUDIO_SECONDS = 60;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // mirrors the photo cap; 60s opus « 1MB

// Map a picked file's extension to a content type the server accepts. Only used
// when the File carries an EMPTY `type`, which some Android pickers do — guessing
// one fixed value there would mislabel a .3gp recording as mp3 and the server
// would refuse it on content-type after a successful upload.
// Keys mirror AUDIO_CONTENT_TYPES in @rushpoint/shared.
const AUDIO_EXT_TYPES: Record<string, string> = {
  webm: 'audio/webm', m4a: 'audio/x-m4a', mp4: 'audio/mp4', aac: 'audio/aac',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', '3gp': 'audio/3gpp', '3gpp': 'audio/3gpp',
  amr: 'audio/amr',
};
function audioTypeFromName(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return AUDIO_EXT_TYPES[ext] ?? 'audio/mp4';
}

function pickAudioMimeType(): string | null {
  const rec = (typeof window !== 'undefined' ? window.MediaRecorder : undefined) as
    | (typeof MediaRecorder & { isTypeSupported?: (t: string) => boolean }) | undefined;
  if (!rec) return null;
  const supports = (t: string) => typeof rec.isTypeSupported === 'function' && rec.isTypeSupported(t);
  if (supports('audio/webm;codecs=opus')) return 'audio/webm;codecs=opus';
  if (supports('audio/webm')) return 'audio/webm';
  if (supports('audio/mp4')) return 'audio/mp4'; // Safari
  return null;
}

function AudioEntry({ busy, working, onSubmit, onCaptured }: {
  busy: boolean;
  working: boolean;
  onSubmit: (blob: Blob, contentType: string) => void;
  /** The capture now in review (null once it is discarded): starts its upload right away. */
  onCaptured?: (blob: Blob | null, contentType: string) => void;
}) {
  const { t } = useT();
  const [recording, setRecording] = useState(false);
  const [remaining, setRemaining] = useState(MAX_AUDIO_SECONDS);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [unsupported, setUnsupported] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeRef = useRef<string>('audio/webm');
  // Every path that sets or clears the capture goes through `blob`, so one effect covers record,
  // pick and re-record: the upload starts the moment there is something to send
  // (change: media-upload-reliability).
  const onCapturedRef = useRef(onCaptured);
  onCapturedRef.current = onCaptured;
  // Skips the MOUNT: a fresh entry has nothing captured, and announcing that would abort an
  // upload a send is still awaiting if this entry happened to remount mid-send.
  const announcedRef = useRef(false);
  useEffect(() => {
    if (!announcedRef.current) { announcedRef.current = true; if (!blob) return; }
    onCapturedRef.current?.(blob, mimeRef.current);
  }, [blob]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPreviewRef = useRef<string | null>(null);
  // `onstop` is the ONLY thing that used to leave the recording state, so any
  // browser that swallows it (several Android/in-app webviews do) left the player
  // holding a live mic behind a Stop button that visibly did nothing. Finalizing
  // is now idempotent and watchdog-backed, so stopping always ends the recording.
  const finalizedRef = useRef(true);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setPreview(next: string | null) {
    if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current);
    prevPreviewRef.current = next;
    setPreviewUrl(next);
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }
  function clearTimers() {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (stopTimeoutRef.current) { clearTimeout(stopTimeoutRef.current); stopTimeoutRef.current = null; }
    if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null; }
  }

  // Runs exactly once per recording, from whichever path gets there first:
  // `onstop`, or the watchdog when `onstop` never fires. Releases the mic and
  // leaves the recording state unconditionally — an empty capture routes to the
  // phone-recorder fallback rather than stranding the player.
  function finalize() {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    clearTimers();
    stopTracks();
    setRecording(false);
    const out = new Blob(chunksRef.current, { type: mimeRef.current });
    if (out.size === 0) {
      setErr(t.task.audioUnsupported);
      setUnsupported(true);
      return;
    }
    if (out.size > MAX_AUDIO_BYTES) {
      setErr(t.task.audioTooLarge({ mb: Math.round(MAX_AUDIO_BYTES / 1024 / 1024) }));
      return;
    }
    setBlob(out);
    setPreview(URL.createObjectURL(out));
  }

  // Clean up mic + timers + blob URL on unmount.
  useEffect(() => () => {
    clearTimers();
    try { recorderRef.current?.stop(); } catch { /* already stopped */ }
    stopTracks();
    if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current);
  }, []);

  function stop() {
    clearTimers();
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') { finalize(); return; }
    try {
      recorder.stop();
    } catch {
      finalize();
      return;
    }
    // `stop()` returned, but the final `dataavailable` + `onstop` are queued and
    // some webviews never deliver them. Give them a moment, then finalize anyway.
    watchdogRef.current = setTimeout(() => finalize(), 1500);
  }

  async function start() {
    setErr('');
    const mime = pickAudioMimeType();
    if (!mime || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setUnsupported(true);
      return;
    }
    let stream: MediaStream;
    try {
      // Raced against a deadline (change: media-upload-reliability, D5): some webviews never
      // answer at all, and a mic that never opens must still lead to the phone's own recorder.
      stream = await withCameraDeadline(
        navigator.mediaDevices.getUserMedia({ audio: true }),
        CAMERA_OPEN_DEADLINE_MS,
        (late) => late.getTracks().forEach((tr) => tr.stop()),
      );
    } catch (e) {
      // Denied, OR the embedded browser (WhatsApp / Instagram in-app webview)
      // refuses mic access entirely. Both leave the player stuck on a task they
      // cannot complete, so offer the phone's own recorder as a way through.
      setErr((e as { code?: string })?.code === 'camera/timeout' ? t.task.micSlow : t.task.micDenied);
      setUnsupported(true);
      return;
    }
    streamRef.current = stream;
    mimeRef.current = mime;
    chunksRef.current = [];
    setBlob(null);
    setPreview(null);

    // `new MediaRecorder(...)` and `.start()` throw NotSupportedError on some
    // Android/in-app webviews EVEN AFTER isTypeSupported() said yes and the mic
    // was granted. This whole function is async and is wired straight to onClick,
    // so an uncaught throw here became a floating rejected promise: the tap did
    // nothing at all, with no error and no state change. That is the reported
    // "start recording won't press". Fail loudly into the file-picker fallback.
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime });
    } catch {
      stopTracks();
      setErr(t.task.audioUnsupported);
      setUnsupported(true);
      return;
    }
    recorderRef.current = recorder;
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    recorder.onstop = () => finalize();
    // A recorder that errors mid-capture never reaches `onstop` on some browsers.
    recorder.onerror = () => finalize();

    finalizedRef.current = false;
    setRecording(true);
    setRemaining(MAX_AUDIO_SECONDS);
    try {
      recorder.start();
    } catch {
      // Same class as the constructor throw above — must not escape as a
      // rejected promise, or the button silently does nothing.
      finalizedRef.current = true;
      stopTracks();
      setRecording(false);
      setErr(t.task.audioUnsupported);
      setUnsupported(true);
      return;
    }
    timerRef.current = setInterval(() => {
      setRemaining((r) => (r > 0 ? r - 1 : 0));
    }, 1000);
    // Hard 60s cap — auto-stop.
    stopTimeoutRef.current = setTimeout(() => stop(), MAX_AUDIO_SECONDS * 1000);
  }

  // Fallback path: hand off to the phone's own recorder via a file input.
  // `accept="audio/*"` opens the native recorder/picker on both Android and iOS,
  // and works inside in-app webviews where getUserMedia/MediaRecorder do not.
  // A task the player cannot complete is worse than an extra tap.
  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // let the same file be re-picked after an error
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setErr(t.task.audioTooLarge({ mb: Math.round(MAX_AUDIO_BYTES / 1024 / 1024) }));
      return;
    }
    setErr('');
    // Some Android pickers hand back a File with an EMPTY type. Guessing one
    // fixed value would mislabel a .3gp as mp3 and the server would refuse it on
    // content-type, so fall back to the extension and only then to a default.
    mimeRef.current = file.type || audioTypeFromName(file.name);
    setBlob(file);
    setPreview(URL.createObjectURL(file));
  }

  if (unsupported && !blob) {
    return (
      <div className="space-y-3">
        {err && <p className="text-ink-alert text-sm">{err}</p>}
        <p className="text-sm text-zinc-400">{t.task.audioUnsupported}</p>
        <label className={`${TAP_TARGET} inline-flex items-center justify-center gap-2 rounded-2xl border border-glass-border bg-white/70 px-5 text-sm font-bold text-ink-fire cursor-pointer hover:bg-white transition-colors`}>
          <input type="file" accept="audio/*" className="sr-only" onChange={pickFile} />
          {t.task.audioPickFile}
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {err && <p className="text-ink-alert text-sm">{err}</p>}
      {recording ? (
        <div className="space-y-2">
          <p className="text-sm text-zinc-300">{t.task.recording({ sec: remaining })}</p>
          <Button variant="ghost" onClick={stop}>{t.task.stopRecording}</Button>
        </div>
      ) : blob && previewUrl ? (
        <div className="space-y-2">
          <audio controls src={previewUrl} className="w-full" />
          <div className="flex gap-2">
            {unsupported ? (
              <label className={`${TAP_TARGET} inline-flex items-center justify-center rounded-2xl border border-glass-border bg-white/70 px-5 text-sm font-semibold text-zinc-400 cursor-pointer hover:bg-white transition-colors`}>
                <input type="file" accept="audio/*" className="sr-only" onChange={pickFile} />
                {t.task.reRecord}
              </label>
            ) : (
              <Button variant="ghost" disabled={busy} onClick={start}>{t.task.reRecord}</Button>
            )}
            <Button disabled={busy} onClick={() => onSubmit(blob, mimeRef.current)}>
              {working ? t.task.working : t.task.submitAudio}
            </Button>
          </div>
          <UploadProgress />
        </div>
      ) : (
        <Button disabled={busy} onClick={start}>{t.task.startRecording}</Button>
      )}
    </div>
  );
}

// video-submission-task: film a short clip with MediaRecorder, in a FULLSCREEN
// viewfinder with one shutter button that starts the take and ends it — the shape
// of every phone camera app. Live countdown, auto-stop at the task's configured
// maximum, <video> playback before submit. Mirrors AudioEntry throughout,
// including the native-picker fallback for browsers whose MediaRecorder cannot
// record video (iOS Safari, in-app webviews).
//
// ⚠ The mission's MINIMUM length gates the submit button and NOTHING else. It used
// to disable the stop button until the minimum had elapsed, which meant a player
// who tapped stop early saw a dead grey control and had no way out of a live
// recording — a trap, on the one control whose entire job is escape. A too-short
// clip is now recorded, played back, and refused at submit with a reason and a
// record-again button.
//
// The clip-length range comes from the TASK, resolved through the shared contract
// so the Builder, the server and this recorder can never disagree about it.

function pickVideoMimeType(): string | null {
  const rec = (typeof window !== 'undefined' ? window.MediaRecorder : undefined) as
    | (typeof MediaRecorder & { isTypeSupported?: (t: string) => boolean }) | undefined;
  if (!rec) return null;
  const supports = (t: string) => typeof rec.isTypeSupported === 'function' && rec.isTypeSupported(t);
  if (supports('video/webm;codecs=vp8,opus')) return 'video/webm;codecs=vp8,opus';
  if (supports('video/webm')) return 'video/webm';
  if (supports('video/mp4')) return 'video/mp4'; // Safari, where supported at all
  return null;
}

// Read a picked file's duration without rendering it. Resolves `undefined` when the
// browser cannot determine it — the caller must treat that as "allow", never as
// "too short" (see pickedClipVerdict).
function readVideoDuration(url: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    const done = (v: number | undefined) => { el.src = ''; resolve(v); };
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(undefined);
    // Some containers never fire either event; never leave the caller hanging.
    setTimeout(() => done(undefined), 4000);
    el.src = url;
  });
}

function VideoEntry({ smart, runId, busy, working, onSubmit, onCaptured, onStreamStart, onStreamChunk, onStreamDiscard, isUploaded }: {
  smart: { videoMinSeconds?: number; videoMaxSeconds?: number; preferredCamera?: 'front'; autoApprove?: boolean } | undefined;
  /** Keys the player's remembered camera choice to this run (camera-switch D4). */
  runId?: string;
  busy: boolean;
  /** Something is really in flight (not merely a disabled viewer). Drives the "working" label. */
  working: boolean;
  /** `lengthSeconds` (video-upload-speed D7): the recorder's own count, or a picked file's readable duration. */
  onSubmit: (blob: Blob | File, contentType: string, lengthSeconds?: number) => void;
  /** The clip now in review (null once discarded or too short to send): starts its upload. */
  onCaptured?: (blob: Blob | File | null, contentType: string) => void;
  /** Send while filming (video-upload-speed D4): a take started, a slice arrived, a take was dropped. */
  onStreamStart?: (contentType: string) => void;
  onStreamChunk?: (chunk: Blob) => void;
  onStreamDiscard?: () => void;
  /** Has this clip already finished uploading (sent while filming)? Then there is nothing to estimate. */
  isUploaded?: (clip: Blob) => boolean;
}) {
  const { t } = useT();
  const { minSeconds, maxSeconds } = useMemo(() => resolveVideoDuration(smart), [smart]);
  // Refs, because the recorder's handlers are wired once per take and must call the latest props.
  const streamCbRef = useRef({ onStreamStart, onStreamChunk, onStreamDiscard });
  streamCbRef.current = { onStreamStart, onStreamChunk, onStreamDiscard };

  // 'idle' → the mission card's own footprint. 'camera' → the fullscreen viewfinder
  // (camera live BEFORE the take starts, so the player frames the shot first).
  // 'review' → the recorded clip, playable, with submit / record-again.
  const [mode, setMode] = useState<'idle' | 'camera' | 'review'>('idle');
  const [recording, setRecording] = useState(false);
  // Held mid-take rather than finished (change: clip-length-is-guidance). Pressing
  // the shutter while the clip is still under the minimum PAUSES the recorder
  // instead of ending it, so "keep going" resumes the SAME capture. Appending a
  // second recording's chunks instead would produce a container whose duration and
  // seek table are wrong - the exact defect that made four clips unplayable in run
  // ijI9JMITSf8C9heN1Cwp, and not one to re-introduce from the other end.
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(maxSeconds);
  const [elapsed, setElapsed] = useState(0);
  const [clipSeconds, setClipSeconds] = useState<number | undefined>(undefined);
  // The length sent with the clip for the organizer's badge. Separate from clipSeconds, which a
  // picked clip deliberately leaves unset so it is never re-judged in review.
  const [lengthSeconds, setLengthSeconds] = useState<number | undefined>(undefined);
  // video-must-have-sound (debrief #18): what the phone measured for the clip in review.
  const [sound, setSound] = useState<{ verdict: SoundVerdict; source: 'recorded' | 'picked'; peakRms: number | null } | null>(null);
  const meterRef = useRef<SoundMeter | null>(null);
  const [blob, setBlob] = useState<Blob | File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [opening, setOpening] = useState(false);
  const profileRef = useRef<CaptureProfile>(captureProfileFor(undefined));
  const [unsupported, setUnsupported] = useState(false);
  // camera-switch: which way the open camera faces (drives the mirrored preview),
  // and whether there is a second camera to switch to at all.
  const [facing, setFacing] = useState<Facing>('environment');
  const [canSwitch, setCanSwitch] = useState(false);
  const [switching, setSwitching] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeRef = useRef<string>('video/webm');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPreviewRef = useRef<string | null>(null);
  // Live viewfinder. Filming blind — no picture until playback — is how a player
  // ends up with 30s of their own pocket, so the camera stream is mirrored into a
  // <video> from the moment the camera opens.
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  // Same watchdog contract as AudioEntry: `onstop` is not guaranteed to fire, so
  // finalizing is idempotent and stopping never depends on it alone.
  const finalizedRef = useRef(true);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when the player abandons the take (the X) — finalize then throws the bytes
  // away instead of dropping them into review.
  const discardRef = useRef(false);
  // The running count lives in a ref as well as state: the interval callback
  // closes over the render that STARTED the recording, so a state read there
  // would be stale.
  const elapsedRef = useRef(0);

  function setPreview(next: string | null) {
    if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current);
    prevPreviewRef.current = next;
    setPreviewUrl(next);
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    // capture-rotation: the camera is off, so the game may ask for portrait again.
    applyOrientationIntent('portrait');
  }
  function clearTimers() {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (stopTimeoutRef.current) { clearTimeout(stopTimeoutRef.current); stopTimeoutRef.current = null; }
    if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null; }
  }

  // Runs exactly once per take, from whichever path gets there first: `onstop`,
  // `onerror`, or the watchdog. It leaves the recording state unconditionally — an
  // empty capture routes to the phone-camera fallback rather than stranding the
  // player mid-take.
  function finalize() {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    clearTimers();
    const measured = meterRef.current?.stop() ?? null;
    meterRef.current = null;
    stopTracks();
    setRecording(false);
    setSound(measured ? { verdict: measured.verdict, source: 'recorded', peakRms: measured.peakRms } : null);
    const seconds = elapsedRef.current;
    const parts = chunksRef.current;
    chunksRef.current = [];
    if (discardRef.current) {
      discardRef.current = false;
      streamCbRef.current.onStreamDiscard?.();
      setMode('idle');
      return;
    }
    const out = new Blob(parts, { type: mimeRef.current });
    if (out.size === 0) {
      streamCbRef.current.onStreamDiscard?.();
      setErr(t.task.videoUnsupported);
      setUnsupported(true);
      setMode('idle');
      return;
    }
    if (out.size > MAX_PARTICIPANT_VIDEO_BYTES) {
      streamCbRef.current.onStreamDiscard?.();
      setErr(t.task.videoTooLarge({ mb: Math.round(MAX_PARTICIPANT_VIDEO_BYTES / 1024 / 1024) }));
      setMode('idle');
      return;
    }
    setClipSeconds(seconds);
    setLengthSeconds(seconds);
    // 'short' is not an error - it is sendable, and saying so in the alert colour
    // would read as a refusal. Only a far miss blocks.
    setErr(recordedClipVerdict(seconds, minSeconds) === 'too-short'
      ? tooShortWhy(seconds)
      : '');
    setSendRefusal('');
    setBlob(out);
    setPreview(URL.createObjectURL(out));
    setMode('review');
  }

  // The viewfinder element only exists while the camera is open, so the stream is
  // attached after that render — not inside openCamera(). `play()` is best-effort:
  // the element is muted + playsInline, so autoplay is allowed, but a rejected
  // promise here must never break the take.
  useEffect(() => {
    const el = liveVideoRef.current;
    if (!el) return;
    if (mode === 'camera' && streamRef.current) {
      el.srcObject = streamRef.current;
      void el.play().catch(() => { /* viewfinder only — recording is unaffected */ });
    } else {
      el.srcObject = null;
    }
  }, [mode]);

  // Release the camera + mic on unmount so the device's recording indicator clears.
  useEffect(() => () => {
    clearTimers();
    try { recorderRef.current?.stop(); } catch { /* already stopped */ }
    stopTracks();
    if (prevPreviewRef.current) URL.revokeObjectURL(prevPreviewRef.current);
  }, []);

  // Ending a take is the one action that must ALWAYS work: it is wired to the
  // shutter with no disabled state, it never consults the mission's minimum, and
  // every failure path falls through to finalize() rather than leaving the player
  // inside a recording they cannot end.
  // Hold the take without ending it. Only ever offered while the clip is under the
  // minimum, which is the only situation where "start again from zero" was the
  // alternative. Falls through to a real stop if the browser will not pause.
  function holdTake() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== 'recording' || typeof recorder.pause !== 'function') { stop(); return; }
    try { recorder.pause(); } catch { stop(); return; }
    clearTimers();
    setPaused(true);
    // `recording` deliberately STAYS true. It is what the shutter branches on, and
    // the shutter must keep meaning "end this take" - scripts/test-video-recorder-guards.ts
    // pins that shape because gating it once trapped a player inside a live take
    // with a dead grey button. A paused recorder stops cleanly, so holding changes
    // only whether frames are being captured, never whether the take can be ended.
  }

  function resumeTake() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== 'paused') { setPaused(false); return; }
    try { recorder.resume(); } catch { stop(); return; }
    setPaused(false);
    setRecording(true);
    // The clock continues from where it was held - the clip really is that long.
    timerRef.current = setInterval(() => {
      elapsedRef.current += 1;
      setElapsed(elapsedRef.current);
      setRemaining((r) => (r > 0 ? r - 1 : 0));
    }, 1000);
    stopTimeoutRef.current = setTimeout(() => stop(), Math.max(1, maxSeconds - elapsedRef.current) * 1000);
  }

  function stop() {
    clearTimers();
    setPaused(false);
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') { finalize(); return; }
    try {
      recorder.stop();
    } catch {
      finalize();
      return;
    }
    watchdogRef.current = setTimeout(() => finalize(), 1500);
  }

  // Abandon the take (or just close the viewfinder) without producing a clip.
  function closeCamera() {
    if (recording) {
      discardRef.current = true;
      stop();
      return;
    }
    clearTimers();
    stopTracks();
    setMode(blob && previewUrl ? 'review' : 'idle');
  }

  async function openCamera() {
    setErr('');
    // capture-rotation (field report 2026-09-27): while filming, the phone may be turned.
    applyOrientationIntent('free');
    const mime = pickVideoMimeType();
    if (!mime || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setUnsupported(true);
      return;
    }
    setOpening(true);
    // A lighter frame and bitrate on a weak link (change: media-upload-reliability, D9): the
    // upload IS the wait on 3G. Kept for beginRecording so the recorder matches the frame.
    // video-upload-speed task 0.2: the picture drops ONLY on a weak link. This phone's own recent
    // uplink sample (the only weak signal an iPhone has) decides when it is fresh.
    const recentUplink = readUplinkSample(localStorageOrNull());
    const freshUplink = uplinkPrior({ recent: recentUplink, nowMs: Date.now() }).basis === 'recent' ? recentUplink?.bytesPerSecond : null;
    const profile = captureProfileFor(
      (navigator as Navigator & { connection?: { saveData?: unknown; effectiveType?: unknown } }).connection,
      freshUplink,
    );
    profileRef.current = profile;
    // camera-switch D4: the player's own choice this run, then the mission's selfie
    // default, then the rear camera. Still `ideal`, so a front-only laptop opens.
    const wanted = initialFacing({ explicit: readCameraChoice(safeSessionStorage(), runId ?? ''), taskDefault: smart?.preferredCamera });
    let stream: MediaStream;
    try {
      stream = await withCameraDeadline(navigator.mediaDevices.getUserMedia({
        // The whole capture profile, not just the camera (change:
        // video-capture-profile). This used to ask ONLY for `facingMode`, so the
        // browser captured at the camera's own default - 1080p on essentially every
        // modern phone - and the pinned 2 Mbps was then spread over four times the
        // pixels of 720p. Blocky clip, hot phone, large file, all at once.
        //
        // Every constraint is `ideal`, so a laptop or a front-only device still gets
        // a working camera instead of an OverconstrainedError.
        video: { ...profile.video, facingMode: { ideal: wanted } },
        audio: true,
      }), CAMERA_OPEN_DEADLINE_MS, (late) => late.getTracks().forEach((tr) => tr.stop()));
    } catch (e) {
      // Denied, or an embedded webview that refuses camera access outright - or one that never
      // answers at all (the deadline above). Either way the player is stuck on a mission they
      // cannot complete, so route them to the phone's own camera app instead of leaving them there.
      setOpening(false);
      setErr((e as { code?: string })?.code === 'camera/timeout' ? t.task.videoCameraSlow : t.task.videoCameraDenied);
      setUnsupported(true);
      return;
    }
    setOpening(false);
    streamRef.current = stream;
    setFacing(reportedFacing(stream) ?? wanted);
    // Labels (and so a reliable device count on some browsers) exist only once the
    // page holds permission, which it does now. Failure just means no switch button.
    void navigator.mediaDevices.enumerateDevices?.()
      .then((d) => setCanSwitch(canSwitchCamera(d)))
      .catch(() => setCanSwitch(false));
    mimeRef.current = mime;
    setRemaining(maxSeconds);
    setElapsed(0);
    elapsedRef.current = 0;
    setMode('camera');
  }

  // camera-switch D2. Never during a take (the button is not rendered then). The old
  // tracks are stopped BEFORE asking for the new camera: iOS allows one open camera.
  async function switchCamera() {
    if (recording || switching || !navigator.mediaDevices?.getUserMedia) return;
    setSwitching(true);
    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
      const current = streamRef.current?.getVideoTracks()[0]?.getSettings?.();
      const plan = planCameraSwitch({ devices, currentFacing: facing, currentDeviceId: current?.deviceId ?? null });
      if (!plan) { setCanSwitch(false); return; }
      const base = { ...profileRef.current.video } as MediaTrackConstraints;
      delete base.facingMode;
      const ask = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: true });
      stopTracks();
      let next: MediaStream | null = null;
      try {
        next = await ask(plan.kind === 'deviceId'
          ? { ...base, deviceId: { exact: plan.deviceId } }
          : { ...base, facingMode: { exact: plan.facing } });
      } catch {
        if (plan.kind === 'facing' && plan.fallbackDeviceId) {
          next = await ask({ ...base, deviceId: { exact: plan.fallbackDeviceId } }).catch(() => null);
        }
      }
      // Never leave the player staring at a black viewfinder: if the other camera
      // would not open, reopen the one they had.
      if (!next) {
        next = await ask({ ...base, facingMode: { ideal: facing } }).catch(() => null);
        setErr(t.task.cameraSwitchFailed);
        if (!next) { setMode('idle'); return; }
      }
      streamRef.current = next;
      const nowFacing = reportedFacing(next) ?? plan.facing;
      setFacing(nowFacing);
      writeCameraChoice(safeSessionStorage(), runId ?? '', nowFacing);
      const el = liveVideoRef.current;
      if (el) {
        el.srcObject = next;
        void el.play().catch(() => { /* viewfinder only */ });
      }
    } finally {
      setSwitching(false);
    }
  }

  function beginRecording() {
    const stream = streamRef.current;
    if (!stream) { void openCamera(); return; }
    setErr('');
    chunksRef.current = [];
    discardRef.current = false;
    setBlob(null);
    setPreview(null);
    setClipSeconds(undefined);

    // Same hazard as AudioEntry: the constructor and .start() throw on some
    // Android/in-app webviews even after isTypeSupported() said yes. This function
    // is wired straight to onClick, so an uncaught throw becomes a floating
    // rejection and the tap silently does nothing. Fail into the picker instead.
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: mimeRef.current,
        videoBitsPerSecond: profileRef.current.videoBitsPerSecond,
        audioBitsPerSecond: profileRef.current.audioBitsPerSecond,
      });
    } catch {
      stopTracks();
      setErr(t.task.videoUnsupported);
      setUnsupported(true);
      setMode('idle');
      return;
    }
    recorderRef.current = recorder;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        chunksRef.current.push(e.data);
        // The same bytes, in the same order, go up while the player is still filming.
        try { streamCbRef.current.onStreamChunk?.(e.data); } catch { /* the local clip never depends on the upload */ }
      }
    };
    recorder.onstop = () => finalize();
    // A recorder that errors mid-capture never reaches `onstop` on some browsers.
    recorder.onerror = () => finalize();

    finalizedRef.current = false;
    setRecording(true);
    setRemaining(maxSeconds);
    setElapsed(0);
    elapsedRef.current = 0;
    try {
      // Slices every 4 s where the engine is known to produce valid slices (not WebKit yet):
      // lib/videoCapture.ts recorderTimesliceFor.
      recorder.start(recorderTimesliceFor(recorderEngineFromUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '')));
      try { streamCbRef.current.onStreamStart?.(mimeRef.current); } catch { /* upload is best effort until send */ }
      try { meterRef.current = startSoundMeter(stream); } catch { meterRef.current = null; }
    } catch {
      finalizedRef.current = true;
      stopTracks();
      setRecording(false);
      setErr(t.task.videoUnsupported);
      setUnsupported(true);
      setMode('idle');
      return;
    }
    timerRef.current = setInterval(() => {
      elapsedRef.current += 1;
      setElapsed(elapsedRef.current);
      setRemaining((r) => (r > 0 ? r - 1 : 0));
    }, 1000);
    stopTimeoutRef.current = setTimeout(() => stop(), maxSeconds * 1000);
  }

  // Fallback: hand off to the phone's own camera app. `accept="video/*" capture`
  // opens the camera directly on Android and iOS and works inside in-app webviews
  // where getUserMedia/MediaRecorder do not.
  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // let the same file be re-picked after an error
    if (!file) return;
    // The byte check is exact and matches the server's own cap, so refusing here
    // is strictly kinder than letting a 100MB camera clip upload and be rejected.
    // (Unlike the duration read below, there is nothing uncertain to fail open on.)
    if (file.size > MAX_PARTICIPANT_VIDEO_BYTES) {
      // "Film a shorter clip" is advice that cannot work here (change:
      // video-capture-profile). A native camera at 4K60 makes roughly 400MB a minute,
      // so a TEN SECOND clip can exceed the cap - and the player has no idea their
      // camera is the reason. Point them at the in-app recorder, which pins its own
      // bitrate and therefore cannot produce a file this size. Only when that
      // recorder is unavailable on this device does the length advice stand, because
      // then it is the only lever they have.
      setErr(unsupported
        ? t.task.videoTooLarge({ mb: Math.round(MAX_PARTICIPANT_VIDEO_BYTES / 1024 / 1024) })
        : t.task.videoTooLargeUseRecorder({ mb: Math.round(MAX_PARTICIPANT_VIDEO_BYTES / 1024 / 1024) }));
      return;
    }
    const url = URL.createObjectURL(file);
    // This path cannot enforce the minimum DURING capture, so check afterwards —
    // fail open when the duration is unreadable rather than blocking a participant
    // for their phone's container format.
    const duration = await readVideoDuration(url);
    if (pickedClipVerdict(duration, minSeconds) === 'too-short') {
      URL.revokeObjectURL(url);
      setErr(t.task.videoTooShort({ sec: minSeconds }));
      return;
    }
    setErr('');
    // Some Android pickers hand back a File with an EMPTY type; guessing one fixed
    // value would mislabel a .mov as mp4 and the server would refuse it after a
    // successful upload.
    mimeRef.current = file.type || videoTypeFromName(file.name);
    // A picked clip is never re-judged in review — pickedClipVerdict already made
    // the (fail-open) call on the only duration this path can see.
    setClipSeconds(undefined);
    setLengthSeconds(typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : undefined);
    setSound(null);
    void measurePickedClip(file).then((m) => setSound((cur) => (cur === null ? { verdict: m.verdict, source: 'picked', peakRms: m.peakRms } : cur)));
    setBlob(file);
    setPreview(url);
    setMode('review');
  }

  // The minimum gates the SUBMIT button only. It never gates stopping.
  //
  // And it only BLOCKS on a far miss now (change: clip-length-is-guidance). A clip a
  // little under the asked length is sendable with a warning: nothing downstream
  // reads seconds, so the minimum is advice about what makes a good answer, and
  // refusing a near miss only forced the player to record the whole thing again.
  const clipGrade = recordedClipVerdict(clipSeconds, minSeconds);
  const clipTooShort = clipGrade === 'too-short';
  // A clip that cannot be sent is not uploaded; one that can starts now (media-upload-reliability).
  const onCapturedRef = useRef(onCaptured);
  onCapturedRef.current = onCaptured;
  const announcedRef = useRef(false);
  useEffect(() => {
    const ready = blob && !clipTooShort ? blob : null;
    // Skips the mount, like AudioEntry: nothing captured yet is not a discard.
    if (!announcedRef.current) { announcedRef.current = true; if (!ready) return; }
    onCapturedRef.current?.(ready, mimeRef.current);
  }, [blob, clipTooShort]);
  const canSubmit = !!blob && !busy && !clipTooShort;
  // Issue 22 (Ahiya, 2026-10-06): a too-short clip used to grey the send button out, so a press
  // did nothing and said nothing. The button stays pressable and ANSWERS with the numbers: how long
  // the clip is, what the mission asks, and from what length a clip can still be sent.
  const [sendRefusal, setSendRefusal] = useState('');
  function tooShortWhy(seconds: number | undefined): string {
    return t.task.videoTooShortWhy({
      have: Math.max(0, Math.round(seconds ?? 0)),
      need: minSeconds,
      from: Math.ceil(minSeconds * CLIP_SHORT_FRACTION),
    });
  }
  const autoLength = autoApproveLengthVerdict(lengthSeconds, smart);
  const shortBy = Math.max(0, minSeconds - elapsed);

  if (unsupported && !blob) {
    return (
      <div className="space-y-3">
        {err && <p className="text-ink-alert text-sm">{err}</p>}
        <p className="text-sm text-zinc-400">{t.task.videoUnsupported}</p>
        {minSeconds > 0 && <p className="text-sm text-zinc-400">{t.task.videoMinHint({ sec: minSeconds })}</p>}
        <label className={`${TAP_TARGET} inline-flex items-center justify-center gap-2 rounded-2xl border border-glass-border bg-white/70 px-5 text-sm font-bold text-ink-fire cursor-pointer hover:bg-white transition-colors`}>
          <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={pickFile} />
          {t.task.videoPickFile}
        </label>
      </div>
    );
  }

  // Fullscreen viewfinder — a phone camera, not a thumbnail inside a card. Rendered
  // as a fixed overlay so it escapes the mission card's width and the page scroll.
  if (mode === 'camera') {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col bg-black" role="dialog" aria-modal="true">
        <video
          ref={liveVideoRef}
          muted
          playsInline
          autoPlay
          // Front camera: mirrored like the system camera. The recorded clip is the
          // raw track, so players send what others see (camera-switch D3).
          className={`absolute inset-0 h-full w-full object-cover ${shouldMirror(facing) ? '-scale-x-100' : ''}`}
        />
        <div
          className="relative flex items-start justify-between gap-3 p-4"
          style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
        >
          <button
            type="button"
            onClick={closeCamera}
            aria-label={t.common.cancel}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/50 text-2xl leading-none text-white"
          >
            ✕
          </button>
          {recording ? (
            <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-sm font-bold text-white">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
              {t.task.recording({ sec: remaining })}
            </span>
          ) : (
            <span className="rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white">
              {minSeconds > 0
                ? t.task.videoRangeHint({ min: minSeconds, max: maxSeconds })
                : t.task.videoMaxHint({ sec: maxSeconds })}
            </span>
          )}
        </div>

        <div
          className="relative mt-auto flex flex-col items-center gap-3 p-6"
          style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
        >
          {recording && shortBy > 0 && (
            <span className="rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white">
              {t.task.videoKeepRecording({ sec: shortBy })}
            </span>
          )}
          {/* Front / back (camera-switch D2). Rendered only when a second camera
              exists, and NOT rendered during a take: swapping the track mid-clip
              would end the recording. Opposite corner from the pause control. */}
          {!recording && canSwitch && (
            <button
              type="button"
              onClick={() => void switchCamera()}
              disabled={switching}
              aria-label={t.task.switchCamera}
              title={t.task.switchCamera}
              data-testid="camera-switch"
              className="absolute start-6 bottom-[34px] flex h-12 w-12 items-center justify-center rounded-full
                border-2 border-white/80 bg-black/45 backdrop-blur-sm text-xl text-white transition-transform active:scale-95 disabled:opacity-50"
            >
              <Icon name="refresh" className="w-6 h-6" />
            </button>
          )}
          <button
            type="button"
            onClick={() => (recording ? stop() : beginRecording())}
            aria-label={recording ? t.task.stopRecording : t.task.startRecording}
            className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white/90 bg-transparent transition-transform active:scale-95"
          >
            <span
              className={recording
                ? 'h-6 w-6 rounded-[6px] bg-red-600 transition-all'
                : 'h-14 w-14 rounded-full bg-red-600 transition-all'}
            />
          </button>
          {/* Pause is a SEPARATE control, never the shutter (change:
              clip-length-is-guidance). It exists so a clip that is still too short
              can be continued instead of lost: "start again from zero" was the only
              option before, and players said so. The shutter beside it still ends
              the take on any press, in any state. */}
          {recording && (
            <button
              type="button"
              onClick={() => (paused ? resumeTake() : holdTake())}
              aria-label={paused ? t.task.videoKeepGoing : t.task.videoHold}
              title={paused ? t.task.videoKeepGoing : t.task.videoHold}
              className="absolute end-6 bottom-[34px] flex h-12 w-12 items-center justify-center rounded-full
                border-2 border-white/80 bg-black/45 backdrop-blur-sm text-white transition-transform active:scale-95"
            >
              {/* The phone-camera vocabulary: two bars to hold, a triangle to go on.
                  The previous version was a white pill with white text on a white
                  viewfinder - unreadable, and it did not look like a camera control. */}
              {paused ? (
                <span className="ms-0.5 h-0 w-0 border-y-[9px] border-y-transparent border-s-[15px] border-s-white" />
              ) : (
                <span className="flex gap-[5px]">
                  <span className="block h-[18px] w-[5px] rounded-sm bg-white" />
                  <span className="block h-[18px] w-[5px] rounded-sm bg-white" />
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'review' && blob && previewUrl) {
    return (
      <div className="space-y-3">
        {err && <p className="text-ink-alert text-sm">{err}</p>}
        {/* Short but sendable: a plain note, NOT the alert colour, because the
            submit button beside it is enabled (change: clip-length-is-guidance). */}
        {/* An AUTO-APPROVED mission only approves a clip inside its length range (owner rule,
            2026-09-26). Say so BEFORE sending, so the team can reshoot instead of waiting. */}
        {!err && smart?.autoApprove === true && autoLength !== 'ok' ? (
          <p className="text-sm text-ink-amber" data-testid="video-wont-auto-approve">
            {autoLength === 'long' ? t.task.videoTooLongForAuto({ sec: maxSeconds })
              : autoLength === 'short' ? t.task.videoTooShortForAuto({ sec: minSeconds })
              : t.task.videoLengthUnknownForAuto}
          </p>
        ) : !err && clipGrade === 'short' && (
          <p className="text-sm text-zinc-400">{t.task.videoShortButOk({ sec: minSeconds })}</p>
        )}
        {/* video-must-have-sound (debrief #18): warned only on proof of silence, never blocked. */}
        {sound?.verdict === 'silent' && (
          <div role="status" data-testid="video-no-sound"
            className="flex items-start gap-2.5 rounded-xl border-2 border-[#B45309]/40 bg-[#B45309]/[0.08] px-3 py-2.5">
            <span className="shrink-0 grid place-items-center w-8 h-8 rounded-lg bg-[#B45309] text-white" aria-hidden="true">
              <Icon name="speakerOff" className="w-4 h-4" />
            </span>
            <span className="text-sm leading-snug">
              <span className="block font-black text-[#92400E]">{t.task.videoNoSoundTitle}</span>
              <span className="block text-zinc-300">{t.task.videoNoSoundBody}</span>
            </span>
          </div>
        )}
        <video controls src={previewUrl} className="w-full rounded-xl bg-black" />
        {/* Keep a copy. Players asked to be able to save what they filmed - it is
            their own footage, and an approved clip otherwise only ever lives in the
            organizer's console. `download` on a blob URL is the one path that needs
            no permission and no share sheet. */}
        <div className="flex justify-end">
          <a
            href={previewUrl}
            download={`rushpoint-${Date.now()}.${mimeRef.current.includes('mp4') ? 'mp4' : 'webm'}`}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -my-1 text-[13px] font-medium text-zinc-400 hover:text-ink-fire transition-colors"
          >
            <span aria-hidden>⤓</span>
            {t.task.videoSaveToPhone}
          </a>
        </div>
        <div className="flex gap-2">
          {unsupported ? (
            <label className={`${TAP_TARGET} inline-flex items-center justify-center rounded-2xl border border-glass-border bg-white/70 px-5 text-sm font-semibold text-zinc-400 cursor-pointer hover:bg-white transition-colors`}>
              <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={pickFile} />
              {t.task.reRecord}
            </label>
          ) : (
            <Button variant="ghost" disabled={busy || opening} onClick={() => void openCamera()}>{t.task.reRecord}</Button>
          )}
          <Button disabled={!blob || busy} data-testid="video-submit" onClick={() => {
            if (!blob) return;
            if (clipTooShort) { setSendRefusal(tooShortWhy(clipSeconds)); return; }
            if (canSubmit && sound?.verdict === 'silent') {
              logClientEvent('client.video_sound', `${sound.source}:${blob.size}`, {
                verdict: sound.verdict, source: sound.source, peakRms: sound.peakRms, sentAnyway: true,
              });
            }
            if (canSubmit) onSubmit(blob, mimeRef.current, lengthSeconds);
          }}>
            {working ? t.task.working : t.task.submitVideo}
          </Button>
        </div>
        {sendRefusal && <p role="alert" className="text-ink-alert text-sm" data-testid="video-too-short-why">{sendRefusal}</p>}
        {isUploaded?.(blob)
          ? <p className="text-xs text-zinc-400" data-testid="video-already-up">{t.task.videoAlreadyUp}</p>
          : <SendEstimate bytes={blob.size} />}
        <UploadProgress />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {err && <p className="text-ink-alert text-sm">{err}</p>}
      <p className="text-sm text-zinc-400">
        {minSeconds > 0
          ? t.task.videoRangeHint({ min: minSeconds, max: maxSeconds })
          : t.task.videoMaxHint({ sec: maxSeconds })}
      </p>
      {/* The in-app recorder only (the `unsupported` native-picker view above has neither a
          gallery guarantee nor a pause control): it has no file picker, and its viewfinder
          shows a pause / continue button for the whole take (holdTake / resumeTake). */}
      <p className="flex items-center gap-2 text-sm font-medium text-zinc-200" data-testid="video-in-app-only">
        <Icon name="video" className="w-4 h-4 shrink-0 text-ink-fire" />
        {t.task.videoInAppOnly}
      </p>
      <Button disabled={busy || opening} onClick={() => void openCamera()}>{t.task.startRecording}</Button>
    </div>
  );
}

// camera-switch helpers. sessionStorage can throw on access (private mode, blocked
// site data), and a camera must still open without it.
function safeSessionStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
}

/** The facing a stream's camera reports about itself, when the browser says. */
function reportedFacing(stream: MediaStream): Facing | null {
  try {
    const f = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
    return f === 'user' || f === 'environment' ? f : null;
  } catch { return null; }
}

// The in-app photo camera needs getUserMedia (camera-switch 2.4). Where it is missing the phone's own
// camera is the only button, exactly as before.
function canUseInAppCamera(): boolean {
  try { return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia; } catch { return false; }
}
