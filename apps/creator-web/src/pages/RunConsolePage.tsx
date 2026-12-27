import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import type { Query, DocumentData, QuerySnapshot } from 'firebase/firestore';
import QRCode from 'qrcode';
import type { Run, HotZone, StationStatus, RunFeedback, RunFeedbackSummary, RunSummary, FeedbackRatingKey, FeedbackIssue, Trackable, CaptureZone } from '@rushpoint/shared';
import { hotZoneMultiplier, effectiveTaskStatus, FEEDBACK_ISSUES, FIRESTORE_PATHS, CHAT_TEXT_MAX_LEN, resolvePlayOrigin, CANONICAL_PLAY_URL, MAX_RUN_DEVICES, isRunDeviceCapActive, chatSeenMarker, countUnreadChatMessages, parseChatSeen, serializeChatSeen, chatSeenStorageKey, staffChannelMessageSide, type ChatMessage, type ChatSeenMarker, type StaffChannelMessage, mediaDownloadUrl, approvedAutomatically, skipPreviewLines, type SkipPreviewLine } from '@rushpoint/shared';
import { db } from '../services/firebase';
import { useAuth } from '../components/AuthGate';
import {
  listRunTeams, startTeams, finalizeRun, refreshLeaderboard, pushAnnouncement, pushFlashMission,
  updateGame,
  skipStage, skipTaskForTeam, returnTeamTo, adjustTeamScore, setTeamHold, setTeamRemoved, renameTeam, forceAssignTask, markTeamArrived,
  deactivateFlashMission, reviewFlashMission, acknowledgeAlert, clearTeamOutOfBounds, activateHotZone, deactivateHotZone,
  getRunAnalytics, exportRunEvents, getRunSummary, getRunHeatmap, getRunFeedbackSummary, createTrackable, getRunTrackables,
  createZone, deleteZone, getRunZones, hideFeedItem, getRunSurveyResults, getGame, launchRun,
  sendTeamChatMessage, sendStaffChannelMessage, reviewStationSubmission, setRunTaskStatus,
  type RunTeamRow, type RunAnalyticsResult, type RunHeatmapResult, type SurveyResultRow,
} from '../services/calls';
// Photo approval queue (wave-e task 13) — pure queue logic shared with the
// play-web StaffConsole so the two review surfaces can never disagree.
import {
  buildSubmissionQueues, submissionKey, isRenderableMedia,
  newPendingKeys, pendingLateJoiners, reviewWaitAlarm, reviewRowTone, REVIEW_ALARM_MS,
  OTHER_REASON, reasonsForDelta, resolveReason, isScoreReasonId, toTelHref, type ScoreReasonId,
  type SubmissionRow, type SubmissionTeamDoc, type RawSubmission,
} from '@rushpoint/shared';
// Review triage (change: photo-review-throughput): wait time, "who is actually
// blocked" priority, decision legality and the per-row failure map — all pure.
import {
  buildReviewQueueView, decideReview, moveFocus, recordFailure, clearFailure,
  type ReviewFailures,
} from '../lib/photoReviewQueue';
// Run media gallery (change: run-media-gallery-and-video-feed): every renderable
// submission, any review status — reuses the same flatten the review queue uses
// so the two views can never disagree about what counts as "this team's media".
import { buildRunMediaGallery } from '../lib/runMediaGallery';
import MomentsFeed from '../components/MomentsFeed';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useModalDismiss } from '../hooks/useModalDismiss';
import { Badge, Button, Card, Input, Label, Spinner } from '../components/ui';
// send-team-back: the "where to?" picker and what it may offer.
import SendBackPicker, { type SendBackChoice } from '../components/SendBackPicker';
import RoutePicker from '../components/RoutePicker';
import { buildInbox, consoleClockMs, inboxRowAction, prioritizeFollowed, type InboxKind } from '../lib/runConsoleInbox';
import FollowedStrip, { type FollowedCard } from '../components/FollowedStrip';
import { useFollowedTeams } from '../lib/useFollowedTeams';
import { buildRoutePicker } from '../lib/routePicker';
import type { WaivableKind, FlashDoneBy, FlashClaimMode, FlashMissionDoc } from '@rushpoint/shared';
import { flashMissionState, flashClaimsByFlash, type FlashClaim } from '@rushpoint/shared';
import { followedTeamStatus, followedTeamAction, neighbourFollowed, sortFollowedFirst } from '@rushpoint/shared';
import ConsoleTabs from '../components/ConsoleTabs';
import { searchTeams, type TeamFilter, type TeamSort } from '../lib/teamSearch';
import { buildTeamDossier } from '../lib/teamDossier';
import TeamPage from '../components/TeamPage';
import ClipTile from '../components/ClipTile';
import TeamChatThread from '../components/TeamChatThread';
import { printsUrl } from '../lib/printDocs';
import RunContactsEditor from '../components/RunContactsEditor';
import QuickActionsBar from '../components/QuickActionsBar';
import StaffCodesPanel from '../components/StaffCodesPanel';
import { defaultCodeCapabilities, type StaffCapability } from '@rushpoint/shared';
import { sendBackTargets } from '../lib/sendBackTargets';
import RichTooltip from '../components/RichTooltip';
// Progressive disclosure (change: run-console-progressive-disclosure): the
// console's layout, action severity, share links and human labels are pure
// decisions that live in lib/ with tests, so the chrome and the summary badges
// cannot drift apart.
// Density + section navigation (change: run-console-density): the accordions are
// gone. A Builder style rail picks ONE section; the incident controls stay pinned
// above it; and which panel sits in which lane is decided by the same pure module
// so no panel can be silently unreachable.
import {
  buildRunConsolePlan, sectionStateKey,
  buildRunConsoleSections, resolveSectionWithReason, buildPinnedLayout, assignPanelColumns, panelPlacement,
  sectionHasNew,
  consoleColumnCount, sectionColumnCount, gridTemplateClass, columnSpanClass,
  summaryChips, CONSOLE_MEDIUM_QUERY, CONSOLE_WIDE_QUERY,
  type PanelId, type RunStatus, type GroupSummary, type SectionId, type RunConsoleSection,
  type ColumnLayout, type SummaryChipKey,
  sectionIndexPanels, isLobbyWaiting, pinnedPanelIds, layoutPinnedList,
} from '../lib/runConsoleLayout';
import {
  consolePrimaryAction, controlVariant, splitPinnedForHero, showJoinHero, teamsWaitingToStart,
  type ConsolePrimary,
} from '../lib/runConsoleEmphasis';
import { downloadCsv as saveCsv, downloadUrl } from '../lib/downloadFile';
import { useMediaQuery } from '../hooks/useMediaQuery';
import {
  runActionVariant, runActionConsequence, runActionNeedsConfirm, teamRowActions,
  classifyRunAction, parseScoreDelta, FLASH_MISSION_TTL_SECONDS, FLASH_MISSION_TTL_MINUTES,
  type RunActionId,
} from '../lib/runConsoleActions';
import { buildShareArtifacts, SHARE_ARTIFACT_IDS, type ShareArtifactId } from '../lib/runShareArtifacts';
import { resolveTeamLabel, resolveTaskLabel, resolveEnumLabel, shortId } from '../lib/runConsoleLabels';
// Clarity + navigation (change: run-console-clarity): what needs the organizer
// right now, and the copy contract every panel renders through. Both pure.
import { pendingArrivalPhotos } from '../lib/arrivalPhotoRequests';
import { buildRunSignals, type RunSignal } from '../lib/runConsoleSignals';
import { endRunCall } from '../lib/endRunCall';
// Live-stream freshness (change: run-console-live-stream-resilience): the pure,
// total "is the teams board stale" verdict, so a failed poll surfaces instead of
// freezing the board silently.
import { isTeamsStale, secondsSinceSync } from '../lib/streamFreshness';
import { teamsFingerprint, teamsPollDelayFor } from '../lib/runConsolePolling';
import { panelCopy } from '../lib/runConsolePanelMeta';
// "Is anyone in trouble right now?" (change: run-console-attention) — a pure,
// quiet-by-default verdict over the row data listRunTeams already returns.
import {
  buildAttentionContext, classifyTeamAttention,
  type AttentionReason, type TeamAttention,
} from '../lib/teamAttention';
import { dialog } from '../components/dialog';
import { toast } from '../components/toast';
import { trackFunnel } from '../lib/funnelEvents';
import { openPlayTab, handOffTestDrive, closePlayTab, testDriveUrl } from '../lib/testDriveHandoff';
import { TAP_TEXT } from '../lib/interaction';
import { describeCallFailure } from '../lib/callFeedback';
import { playAlert, unlockAudio, playUrgent, audioState } from '../lib/sound';
import { useT, useLanguage } from '../components/LanguageContext';
import LiveTeamMap from '../components/LiveTeamMap';
import HeatmapMap from '../components/HeatmapMap';
import LocationStep from '../components/LocationStep';
import { isPlacedCoord, type LatLng } from '../lib/mapAnchor';
import { inboxAge } from '../lib/inboxAge';
import { flashWinners, splitFlashes } from '../lib/flashConsoleList';
import { isValidCoord } from '@rushpoint/shared';
import { Icon, type IconName } from '../components/Icon';

// Where the participant app lives (for the shareable join link/QR).
const PLAY_URL = import.meta.env.DEV
  ? resolvePlayOrigin(window.location.origin)
  : ((import.meta.env.VITE_PLAY_URL as string | undefined) ?? CANONICAL_PLAY_URL);

// Newest-N feed cards this console's listener will ever hold — matches the
// participant panel's window so the two surfaces never disagree about what
// "recent" means. Rationale for bounding at all lives on the listener below.
// Note the feed rail's badge count is therefore capped at this number; it is a
// "there is activity" cue, not an audited total, so a saturated badge is fine.
const FEED_WINDOW = 100;

// One way for this console to say "that did not work"
// (change: creator-no-silent-failures). Several live-ops handlers here used to
// have an empty catch, a `.catch(() => undefined)`, or a `finally` with no
// `catch` at all — so a rejected score adjustment, a rejected feed hide and a
// rejected standings publish all looked exactly like success. A toast (not a
// dialog) on purpose: these fire mid-event, and a host must not have to dismiss
// a modal to keep running the game. The original error is logged, never shown.
function useCallFailureToast() {
  const t = useT();
  return useCallback((e: unknown, where: string) => {
    console.error(`[runConsole] ${where} failed:`, e);
    toast.error(t.callFailure[describeCallFailure(e, { online: navigator.onLine }).key]);
  }, [t]);
}

// Clipboard copy that never fails in silence (item 3). Three share cards used to
// swallow a rejected `navigator.clipboard.writeText` in an empty catch, so the
// "Copied!" state never flipped and the host walked away with an empty clipboard
// believing they had the join link. On success flip the local copied state; on
// failure surface it on the same toast channel the rest of the console uses.
async function copyToClipboard(text: string, onCopied: () => void, failMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    onCopied();
  } catch (e) {
    console.error('[runConsole] clipboard copy failed:', e);
    toast.error(failMessage);
  }
}

export default function RunConsolePage() {
  const { gameId, runId } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const t = useT();
  const { lang } = useLanguage();
  const reportFailure = useCallFailureToast();
  const ownerUid = user!.uid;
  const [run, setRun] = useState<Run | null>(null);
  // Run-doc resolution flags (change: run-console-run-not-found). notFound fires
  // ONLY after a real snapshot reports !exists() (never before the first
  // snapshot), so a normal pre-first-snapshot null is not misread as not-found.
  const [runNotFound, setRunNotFound] = useState(false);
  const [runLoadErr, setRunLoadErr] = useState(false);
  const [teams, setTeams] = useState<RunTeamRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [staffPin, setStaffPin] = useState<string | null>(null);
  const [staffPanelWanted, setStaffPanelWanted] = useState(false);
  // Whether this run already has staff codes (staff-capabilities). Without it an organizer who
  // reloads mid-event could not see or edit the codes already handed out: the panel only
  // appeared after pressing "invite staff" in the same session. ONE document, so one read.
  const [hasStaffCodes, setHasStaffCodes] = useState(false);
  useEffect(() => {
    if (!ownerUid || !gameId || !runId) return undefined;
    return onSnapshot(
      query(collection(db, `${FIRESTORE_PATHS.run(ownerUid, gameId, runId)}/staffInvites`), limit(1)),
      (snap) => setHasStaffCodes(!snap.empty),
      () => undefined,
    );
  }, [ownerUid, gameId, runId]);
  const [alerts, setAlerts] = useState<{ id: string; teamId: string; type: string; message: string; lat: number | null; lng: number | null; createdAt: string; callbackPhone: string }[]>([]);
  // Live-stream resilience (change: run-console-live-stream-resilience). The teams
  // poll and the alerts listener are the console's live picture; when either
  // degrades the board must SAY so instead of freezing at last-known state.
  const [teamsStale, setTeamsStale] = useState(false);
  const [lastTeamsSyncAt, setLastTeamsSyncAt] = useState<number | null>(null);
  // followed-teams: "הקבוצות שלי", per run and per person on this device (Ahiya, 2026-09-30).
  const follow = useFollowedTeams(runId, ownerUid, lastTeamsSyncAt == null ? null : teams.map((tm) => tm.id));
  const [alertsStreamError, setAlertsStreamError] = useState(false);
  // A single low-frequency wall-clock ticker for time-derived render (the
  // "reconnecting · updated Xs ago" staleness age). On the 2nd+ consecutive
  // failed teams poll, setTeamsStale(true) is a no-op (already true) so React
  // bails out — and with zero unacknowledged alerts nothing else re-renders, so
  // an age read from a render-time Date.now() froze at ~5s during a sustained
  // outage, UNDERSTATING staleness. This drives a re-render every 5s so the age
  // counts up. One shared ticker (change: run-console-action-feedback).
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  // Live run doc (owner can read directly)
  useEffect(() => {
    if (!gameId || !runId) return;
    const ref = doc(db, `users/${ownerUid}/games/${gameId}/runs/${runId}`);
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) { setRun(snap.data() as Run); setRunNotFound(false); setRunLoadErr(false); }
        else { setRunNotFound(true); }
      },
      (e) => { console.warn('[runConsole] run-doc listener failed:', e); setRunLoadErr(true); },
    );
  }, [gameId, runId, ownerUid]);

  // Live unacknowledged SOS / alerts (owner reads its own run's alerts).
  // Safety path: when a NEW alert arrives the organizer gets an audible cue + a
  // document.title flash so a raised SOS never sits silent on a busy console.
  // Ref-baseline the seen ids (null until the first snapshot) so a fresh mount
  // doesn't replay existing alerts. Mirrors the StaffConsole cue.
  const seenAlertIds = useRef<Set<string> | null>(null);
  const baseTitle = useRef<string>(document.title);
  useEffect(() => {
    if (!gameId || !runId) return;
    // A swallowed listener error was the one place the console read "no SOS" when
    // the truth was "cannot tell". Mirror the photo listener: clear on the good
    // path, raise a visible flag on a persistent failure.
    setAlertsStreamError(false);
    const ref = query(
      collection(db, `users/${ownerUid}/games/${gameId}/runs/${runId}/alerts`),
      where('acknowledged', '==', false),
    );
    return onSnapshot(ref, (snap) => {
      setAlertsStreamError(false);
      const rows = snap.docs.map((d) => {
        const a = d.data() as Partial<{ teamId: string; type: string; message: string; lat: number; lng: number; createdAt: string; callbackPhone: string }>;
        return { id: d.id, teamId: a.teamId ?? '', type: a.type ?? 'sos', message: a.message ?? '', lat: a.lat ?? null, lng: a.lng ?? null, createdAt: a.createdAt ?? '', callbackPhone: a.callbackPhone ?? '' };
      });
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const ids = new Set(rows.map((r) => r.id));
      if (seenAlertIds.current === null) {
        seenAlertIds.current = ids; // baseline: don't cue on first paint
      } else if (rows.some((r) => !seenAlertIds.current!.has(r.id))) {
        playAlert();
      }
      seenAlertIds.current = ids;
      setAlerts(rows);
    }, (err) => {
      console.warn('[RunConsole] alerts listener error', err);
      setAlertsStreamError(true);
    });
  }, [gameId, runId, ownerUid]);

  // Flash the browser-tab title while any alert is unacknowledged so the
  // organizer notices even on another tab; restore it when all are cleared.
  useEffect(() => {
    if (alerts.length === 0) { document.title = baseTitle.current; return; }
    const id = setInterval(() => {
      document.title = document.title === baseTitle.current
        ? t.runConsole.newAlertTitleFlash({ n: alerts.length })
        : baseTitle.current;
    }, 1000);
    return () => { clearInterval(id); document.title = baseTitle.current; };
  }, [alerts.length, t]);

  // Unlock the SOS audio context on the creator's FIRST interaction with the page,
  // whatever it is (change: run-console-live-stream-resilience). unlockAudio() was
  // only called from Start-all / Invite-staff, so a creator who opens an ALREADY
  // live run and never presses those never unlocked audio, and every SOS cue
  // silently dropped (sound.ts autoplay gate). unlockAudio() is idempotent and a
  // no-op where Web Audio is unavailable, so this is safe; detach after first fire.
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Poll pacing (perf: run-console-poll-cost) — policy in lib/runConsolePolling.ts.
  // Refs, not state: the scheduler must read the latest values without re-rendering
  // the console or re-subscribing its effect on every poll.
  const teamsFingerprintRef = useRef<string | null>(null);
  const quietPollsRef = useRef(0);

  const loadTeams = useCallback(async () => {
    if (!gameId || !runId) return;
    // The teams poll is the console's SINGLE live picture (the table, every score,
    // the attention verdict, the signal chips). A rejection (token refresh blip,
    // network drop, function cold start) used to reject unhandled and freeze the
    // whole board at last-known state with zero signal. Keep the last-known rows
    // (do NOT call setTeams on failure) and mark the board stale instead.
    try {
      const { teams } = await listRunTeams({ gameId, runId });
      // Did anything actually move? Only a provably unchanged board accrues back-off.
      const fingerprint = teamsFingerprint(teams);
      quietPollsRef.current = teamsFingerprintRef.current === fingerprint
        ? quietPollsRef.current + 1
        : 0;
      teamsFingerprintRef.current = fingerprint;
      setTeams(teams);            // last-known replaced only on SUCCESS
      setLastTeamsSyncAt(Date.now());
      setTeamsStale(false);
    } catch (e) {
      console.warn('[RunConsole] teams poll failed', e);
      // A failed poll says nothing about whether the field moved, so it must not
      // accrue back-off — that would slow the console down exactly when it is
      // already struggling to see the run.
      quietPollsRef.current = 0;
      setTeamsStale(true);        // keep the last board on screen, just mark it stale
    }
  }, [gameId, runId]);

  // Self-rescheduling instead of a flat setInterval, because the delay is a function
  // of what the last poll saw. Pauses entirely on a hidden tab and on a finished run;
  // returning to the tab polls immediately at full speed rather than waiting out a
  // back-off that was earned while nobody was watching.
  useEffect(() => {
    if (!gameId || !runId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const schedule = () => {
      if (cancelled) return;
      const delay = teamsPollDelayFor({
        hidden: isHidden(), runStatus: run?.status, quietPolls: quietPollsRef.current,
      });
      // null = paused. The visibilitychange listener and this effect's own
      // run?.status dependency are what re-arm it.
      if (delay === null) return;
      timer = setTimeout(() => void tick(), delay);
    };

    const tick = async () => {
      await loadTeams();
      schedule();
    };

    const onVisibility = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      if (isHidden()) return;
      quietPollsRef.current = 0;
      void tick();
    };

    void tick();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadTeams, gameId, runId, run?.status]);

  // Keep the leaderboard snapshot fresh mid-run so the teams table + live
  // standings panel (both read the snapshot, the SAME source the TV/public board
  // uses) don't look "stuck" between manual refreshes. Skips a finished run and a
  // frozen board (the freeze feature must win — refreshLeaderboard recomputes even
  // when frozen, so we simply don't call it while frozen). No busy flag: this must
  // not disable the action buttons every interval.
  useEffect(() => {
    if (!gameId || !runId) return;
    if (run?.status === 'finished' || run?.leaderboard?.frozen) return;
    const id = setInterval(() => {
      refreshLeaderboard({ ownerUid, gameId, runId }).catch(() => undefined);
    }, 15000);
    return () => clearInterval(id);
  }, [gameId, runId, ownerUid, run?.status, run?.leaderboard?.frozen]);

  // A FINISHED run's teams / feed / chat no longer change, so a live listener on
  // them is pure cost that never fires again — and these three were lifted to the
  // page, so they now open for every console visit rather than only when someone
  // expanded the panel. Read once when the run is over, subscribe only while it
  // is live. Returns an unsubscribe (or undefined for the one-shot read).
  const watchOrRead = (
    ref: Query<DocumentData>,
    live: boolean,
    onData: (snap: QuerySnapshot<DocumentData>) => void,
    onError: (err: unknown) => void = () => undefined,
  ): (() => void) | undefined => {
    if (!live) {
      let cancelled = false;
      getDocs(ref).then((snap) => { if (!cancelled) onData(snap); }).catch(onError);
      return () => { cancelled = true; };
    }
    return onSnapshot(ref, onData, onError);
  };
  const runLive = run?.status !== 'finished';

  // ── Moderation + report feeds (change: run-console-progressive-disclosure) ──
  // These listeners live HERE and not inside their panels. The disclosure plan
  // decides whether a FOLDED group renders and what its header badge says, and a
  // collapsed group renders no children, so a panel that never mounted could
  // never report its own count. One place owns the numbers; the panels render.
  const [teamDocs, setTeamDocs] = useState<SubmissionTeamDoc[]>([]);
  // send-team-back: each team's stage records, from the SAME listener (the full documents already
  // arrive; this used to keep only the name and the submissions).
  const [teamStages, setTeamStages] = useState<Map<string, unknown>>(new Map());
  // team-dossier-and-search D1: the FULL team documents. The bytes already arrive
  // on this listener; it used to keep only the name and the submissions.
  const [teamFullDocs, setTeamFullDocs] = useState<Map<string, Record<string, unknown>>>(new Map());
  // The open team page lives in the URL (?team=), so a refresh keeps it open and
  // the browser's back button closes it.
  const [searchParams, setSearchParams] = useSearchParams();
  const openTeamId = searchParams.get('team');
  // The moments feed lives in the URL too (?moments=1), so the "finished" notification can open it and
  // the back button closes it (change: creator-engagement-loop).
  const momentsOpen = searchParams.get('moments') === '1';
  const setMoments = useCallback((on: boolean) => {
    setSearchParams((prev) => { const n = new URLSearchParams(prev); if (on) n.set('moments', '1'); else n.delete('moments'); return n; });
  }, [setSearchParams]);
  const openTeamPage = useCallback((id: string) => {
    setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('team', id); return n; });
  }, [setSearchParams]);
  const closeTeamPage = useCallback(() => {
    setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('team'); return n; });
  }, [setSearchParams]);
  const [teamPageReviewBusy, setTeamPageReviewBusy] = useState<Set<string>>(new Set());
  const [sendBackFor, setSendBackFor] = useState<RunTeamRow | null>(null);
  // A read failure must NOT look like "no pending photos": at a live event a
  // manager would silently miss submissions. The listener auto retries, so this
  // clears itself on the next good snapshot.
  const [photoLoadError, setPhotoLoadError] = useState(false);
  useEffect(() => {
    if (!gameId || !runId) return;
    setPhotoLoadError(false);
    const ref = collection(db, FIRESTORE_PATHS.teamsCol(ownerUid, gameId, runId));
    return watchOrRead(ref, runLive, (snap) => {
      setPhotoLoadError(false);
      setTeamDocs(snap.docs.map((d) => {
        const data = d.data() as { displayName?: string; taskSubmissions?: Record<string, RawSubmission> };
        return { id: d.id, displayName: data.displayName, taskSubmissions: data.taskSubmissions };
      }));
      setTeamStages(new Map(snap.docs.map((d) => [d.id, (d.data() as { stages?: unknown }).stages])));
      setTeamFullDocs(new Map(snap.docs.map((d) => [d.id, { ...(d.data() as Record<string, unknown>), id: d.id }])));
    }, (err) => {
      console.warn('[RunConsole] submissions listener error', err);
      setPhotoLoadError(true);
    });
  }, [gameId, runId, ownerUid, runLive]);
  const photoQueues = useMemo(() => buildSubmissionQueues(teamDocs), [teamDocs]);
  // The same recent flash missions the flash panel lists (one shared listener target in the SDK),
  // so the inbox can show a flash mission a team sent that waits for approval.
  const recentFlashes = useRecentFlashMissions(ownerUid, gameId, runLive ? runId : undefined);
  // Design D6: each team's flash claims live on its own document, which this page already streams.
  const flashClaims = useMemo(() => flashClaimsByFlash([...teamFullDocs.values()] as never), [teamFullDocs]);

  // A submission arriving is the ONE event an organizer is blocked on and cannot
  // see (change: live-ops-feedback-loop). The SOS listener above has cued since it
  // was written; this queue never did, so in run ijI9JMITSf8C9heN1Cwp the organizer
  // learned a team was waiting by happening to look, and players asked for faster
  // approvals. Same shape as `seenAlertIds`: a ref baselined to null so the first
  // snapshot is silent however many items are already pending, and a refresh with
  // it. `newPendingKeys` owns the "what is actually new" decision and is total —
  // its failure mode is silence, never an exception inside a render path.
  const seenPendingKeys = useRef<Set<string> | null>(null);
  // Reset the baseline when the LISTENER re-subscribes, not merely when the data
  // changes: switching runs must not replay the new run's backlog as arrivals.
  useEffect(() => { seenPendingKeys.current = null; }, [gameId, runId, ownerUid, runLive]);
  useEffect(() => {
    const keys = photoQueues.pending.map(submissionKey);
    const verdict = newPendingKeys(seenPendingKeys.current, keys);
    seenPendingKeys.current = new Set(keys);
    if (verdict.shouldCue) playAlert();
  }, [photoQueues]);

  // A team has just started waiting for a free station (change: station-wait-clock): say so once,
  // by name. Baselined to null like `seenPendingKeys`, so opening the console on a run that already
  // has teams waiting is silent, and a team that waits a second time is announced again.
  const seenStationWaits = useRef<Set<string> | null>(null);
  useEffect(() => { seenStationWaits.current = null; }, [gameId, runId, ownerUid]);
  useEffect(() => {
    const waiting = teams.filter((tm) => !!tm.waitingForStationSince && !tm.finished);
    const keys = new Set(waiting.map((tm) => `${tm.id}@${tm.waitingForStationSince}`));
    const seen = seenStationWaits.current;
    seenStationWaits.current = keys;
    if (seen === null) return;
    const fresh = waiting.filter((tm) => !seen.has(`${tm.id}@${tm.waitingForStationSince}`));
    if (fresh.length === 0) return;
    for (const tm of fresh.slice(0, 3)) toast.info(t.runConsole.waitingForStationToast({ team: tm.displayName }));
    playAlert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams]);

  // ── The review-wait alarm (change: review-wait-alarm) ──────────────────────────
  // Field report 2026-09-27: "alert strongly if I don't approve a photo for more than 20 seconds".
  // A 1 s clock runs only while something is waiting; the verdict is pure (reviewWaitAlarm). The
  // urgent cue repeats every 20 s while anything is over the line and the sound is not muted.
  // The same clock drives the "now" list's ages and its 20 s urgency (overnight 2026-09-29: it used to
  // tick only while a MISSION photo waited, so a waiting flash mission never turned urgent and every
  // age froze). Cadence is pure: consoleClockMs.
  const hasPendingReview = photoQueues.pending.length > 0;
  const pendingFlashCount = Object.values(flashClaims).reduce(
    (n, byTeam) => n + Object.values(byTeam).filter((c) => c?.status === 'submitted').length, 0);
  const clockMs = consoleClockMs({
    pendingReviews: photoQueues.pending.length,
    pendingFlash: pendingFlashCount,
    inboxItems: alerts.length + teams.length,
  });
  const [reviewNow, setReviewNow] = useState(() => Date.now());
  useEffect(() => {
    if (clockMs == null) return;
    setReviewNow(Date.now());
    const id = window.setInterval(() => setReviewNow(Date.now()), clockMs);
    return () => window.clearInterval(id);
  }, [clockMs]);
  const [alarmMutedUntil, setAlarmMutedUntil] = useState<number | null>(null);
  const reviewAlarm = reviewWaitAlarm(hasPendingReview ? photoQueues.pending : [], reviewNow, { mutedUntilMs: alarmMutedUntil });
  const lastUrgentAt = useRef(0);
  useEffect(() => {
    if (reviewAlarm.level === 'none') { lastUrgentAt.current = 0; return; }
    if (!reviewAlarm.playSound) return;
    if (reviewNow - lastUrgentAt.current >= REVIEW_ALARM_MS) {
      lastUrgentAt.current = reviewNow;
      playUrgent();
    }
  }, [reviewAlarm.level, reviewAlarm.playSound, reviewNow]);
  // The tab title carries it too: the console is often a background tab while the organizer talks.
  useEffect(() => {
    if (reviewAlarm.level !== 'alarm') return;
    const prev = document.title;
    document.title = t.runConsole.reviewAlarmTabTitle({ n: reviewAlarm.overCount });
    return () => { document.title = prev; };
  }, [reviewAlarm.level, reviewAlarm.overCount, t]);
  // A browser notification when the console is hidden, once per alarm, only if already allowed.
  const notifiedFor = useRef<string | null>(null);
  useEffect(() => {
    const key = reviewAlarm.oldest?.key ?? null;
    if (!key) { notifiedFor.current = null; return; }
    if (notifiedFor.current === key || !document.hidden) return;
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        notifiedFor.current = key;
        new Notification(t.runConsole.reviewAlarmNotification({ n: reviewAlarm.overCount }));
      }
    } catch { /* notifications unsupported — the banner and the title still carry it */ }
  }, [reviewAlarm.oldest?.key, reviewAlarm.overCount, t]);
  // Sound readiness: until the page may play audio, every cue is dropped silently. Say so.
  const [soundState, setSoundState] = useState(() => audioState());
  useEffect(() => {
    const check = () => setSoundState(audioState());
    const id = window.setInterval(check, 2000);
    window.addEventListener('pointerdown', check);
    return () => { window.clearInterval(id); window.removeEventListener('pointerdown', check); };
  }, []);
  function enableSound() {
    unlockAudio();
    playAlert();
    try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* unsupported */ }
    window.setTimeout(() => setSoundState(audioState()), 300);
  }
  // Everything the review queue's pending/reviewed split does NOT show on its
  // own: an autoApproved item, an already-rejected one — same source snapshot,
  // no extra listener.
  const mediaGalleryRows = useMemo(() => buildRunMediaGallery(teamDocs), [teamDocs]);
  // A finished team's submission still scores, but nobody is blocked on it, so
  // the review queue must not let it sit in front of a team still in the street.
  const finishedTeamIds = useMemo(() => teams.filter((t) => t.finished).map((t) => t.id), [teams]);

  const [feedItems, setFeedItems] = useState<FeedItemRow[]>([]);
  useEffect(() => {
    if (!gameId || !runId) return;
    const ref = query(
      collection(db, `users/${ownerUid}/games/${gameId}/runs/${runId}/feedItems`),
      where('active', '==', true),
      // COST BOUND (why, not what): Firestore reads cannot be hard-capped on
      // Blaze — no user-lowerable read quota exists — so an unbounded listener
      // over a collection that grows for the whole run is the uncapped billing
      // tail. This console is left OPEN on a laptop for hours, and every
      // reconnect re-reads the feed from doc one. The panel is a recency wall of
      // photos, so the newest 100 is everything a moderator acts on.
      // The orderBy is load-bearing: feed docs carry Firestore auto-IDs, so a
      // bare limit() would order by __name__ and return an ARBITRARY 100 —
      // dropping the photo that just landed, which is exactly the one being
      // moderated. `createdAt` is the ISO string stamped by writeFeedItem.
      // ⚠ DEPLOY ORDER: `active` + `createdAt` needs the composite index in
      // firestore.indexes.json, and the emulator auto-indexes so a missing one
      // is invisible in dev and fails only in production. Indexes must ship
      // BEFORE this code: `deploy:all` is safe (deploy:backend precedes
      // deploy:hosting); a hosting-only deploy against an unindexed project is
      // not. (`watchOrRead` degrades a finished run to a one-shot getDocs — same
      // query, so the same index and the same bound apply there.)
      orderBy('createdAt', 'desc'),
      limit(FEED_WINDOW),
    );
    return watchOrRead(ref, runLive, (snap) => {
      const rows = snap.docs.map((d) => ({ ...(d.data() as Omit<FeedItemRow, 'id'>), id: d.id }));
      rows.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
      setFeedItems(rows);
    }, () => undefined);
  }, [gameId, runId, ownerUid, runLive]);

  const [chatThreads, setChatThreads] = useState<ChatThreadRow[]>([]);
  // Issue 25: the SOS card's chat button opens that team's thread in the chat panel.
  const [chatFocus, setChatFocus] = useState<{ teamId: string; nonce: number } | null>(null);
  // Seen markers, PERSISTED per run+team (change: team-chat-unread-accuracy).
  // They used to live in React state alone, so reloading the console (or simply
  // remounting this page) reset them to {} and re-flagged EVERY non-empty
  // thread as unread — including threads whose only new message was HQ's own
  // reply. Read lazily per thread; written when a thread is opened/read.
  const [chatSeen, setChatSeen] = useState<Record<string, ChatSeenMarker>>({});
  useEffect(() => {
    if (!gameId || !runId) return;
    const ref = collection(db, FIRESTORE_PATHS.runChatCol(ownerUid, gameId, runId));
    return watchOrRead(ref, runLive, (snap) => {
      const rows = snap.docs.map((d) => {
        const data = d.data() as { messages?: ChatMessage[]; updatedAt?: string };
        return { teamId: d.id, messages: data.messages ?? [], updatedAt: data.updatedAt ?? '' };
      });
      rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setChatThreads(rows);
    }, () => undefined);
  }, [gameId, runId, ownerUid, runLive]);
  // Storage access stays best-effort (private mode / storage off ⇒ "nothing
  // seen", the safe direction: a spurious badge beats a missed message).
  const chatMarkerFor = useCallback((teamId: string): ChatSeenMarker => {
    if (chatSeen[teamId]) return chatSeen[teamId];
    try { return parseChatSeen(localStorage.getItem(chatSeenStorageKey(runId ?? '', teamId))); }
    catch { return {}; }
  }, [chatSeen, runId]);
  const markChatRead = useCallback((teamId: string, messages: ChatMessage[]) => {
    const marker = chatSeenMarker(messages);
    try { localStorage.setItem(chatSeenStorageKey(runId ?? '', teamId), serializeChatSeen(marker)); }
    catch { /* storage off */ }
    setChatSeen((s) => (s[teamId]?.lastSeenId === marker.lastSeenId ? s : { ...s, [teamId]: marker }));
  }, [runId]);
  // The open team page's last known place (team-dossier-and-search 2.6): ONE document, listened to
  // only while that page is open, so a closed page costs nothing.
  const [openTeamLocation, setOpenTeamLocation] = useState<{ lat?: unknown; lng?: unknown; updatedAt?: unknown } | null>(null);
  useEffect(() => {
    setOpenTeamLocation(null);
    if (!gameId || !runId || !openTeamId) return;
    return onSnapshot(doc(db, FIRESTORE_PATHS.teamLocation(ownerUid, gameId, runId, openTeamId)),
      (snap) => setOpenTeamLocation(snap.exists() ? (snap.data() as { lat?: unknown; lng?: unknown; updatedAt?: unknown }) : null),
      () => setOpenTeamLocation(null));
  }, [gameId, runId, ownerUid, openTeamId]);
  const unreadChatThreads = chatThreads.reduce(
    (n, th) => n + (countUnreadChatMessages(th.messages, chatMarkerFor(th.teamId), ownerUid) > 0 ? 1 : 0), 0);

  // Survey results, loaded here for the same reason (a folded group's panel
  // cannot load them and then say how many there are).
  const [surveyResults, setSurveyResults] = useState<SurveyResultRow[] | null>(null);
  const [surveyLoading, setSurveyLoading] = useState(false);
  // A swallowed error left this card permanently blank, with a spinner line and
  // no way to tell "no surveys in this game" from "the load failed"
  // (change: run-console-clarity).
  const [surveyError, setSurveyError] = useState(false);
  const loadSurvey = useCallback(() => {
    if (!gameId || !runId) return;
    setSurveyLoading(true);
    setSurveyError(false);
    getRunSurveyResults({ gameId, runId })
      .then((d) => setSurveyResults(d.results))
      .catch(() => setSurveyError(true))
      .finally(() => setSurveyLoading(false));
  }, [gameId, runId]);
  useEffect(() => { loadSurvey(); }, [loadSurvey]);

  // Task titles, so the review queue shows a task's NAME where it used to print
  // a raw Firestore id. One owner scoped read of a game the owner already holds.
  const [taskTitles, setTaskTitles] = useState<Map<string, string>>(new Map());
  // answer-scored-question: `taskId:outcomeId` -> the outcome's authored text, for the team page.
  const [outcomeLabels, setOutcomeLabels] = useState<Map<string, string>>(new Map());
  // Which game is live, for the console header. Display only — the same
  // owner-scoped read that builds taskTitles already returns it.
  const [gameTitle, setGameTitle] = useState('');
  // Whether late joiners already start themselves (change: late-joiner-autostart,
  // revised). Held here so "start all teams" can OFFER it at the one moment it is
  // obviously relevant - the setting lives in the Builder, which is not where anybody
  // is standing when a team turns up late. `null` = not loaded yet, so the offer is
  // never made on a guess.
  const [autoStartLate, setAutoStartLate] = useState<boolean | null>(null);
  // Where this game actually happens, so the hot-zone and zone pickers open on
  // the neighbourhood instead of on central Israel (change:
  // location-picker-game-anchor). Collected in the read that already walks every
  // task for taskTitles above — no extra Firestore read.
  const [gameAnchors, setGameAnchors] = useState<readonly LatLng[]>([]);
  // send-team-back: stage and mission titles for the "send back" picker, from the SAME read.
  const [gameStagesLite, setGameStagesLite] = useState<{ id: string; title: string; tasks: { id: string; title: string }[] }[]>([]);
  // route-team-to-mission: the FULL stages (gates, capacity, release/expiry) the route picker needs.
  const [gameStagesFull, setGameStagesFull] = useState<{ id: string; title?: string; tasks?: ({ id: string; title?: string } & Record<string, unknown>)[] }[]>([]);
  const [routeFor, setRouteFor] = useState<RunTeamRow | null>(null);
  // staff-capabilities: what a new staff code starts with (the game's default; absent = everything).
  const [staffDefaultCaps, setStaffDefaultCaps] = useState<StaffCapability[]>(() => defaultCodeCapabilities(undefined));
  // quick-dial-and-actions D3: the game's phone-type registration fields, from the SAME read.
  const [phoneFields, setPhoneFields] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    if (!gameId) return;
    let alive = true;
    getGame({ gameId })
      .then(({ game }) => {
        if (!alive) return;
        setGameTitle(game.title ?? '');
        setAutoStartLate(game.autoStartLateJoiners === true);
        setStaffDefaultCaps(defaultCodeCapabilities(game.staffDefaults));
        setPhoneFields((game.registrationFields ?? []).filter((f) => f?.type === 'phone').map((f) => ({ id: f.id, label: f.label })));
        const map = new Map<string, string>();
        const outcomes = new Map<string, string>();
        const anchors: LatLng[] = [];
        for (const stage of game.stages ?? []) {
          for (const task of stage.tasks ?? []) {
            map.set(task.id, task.title);
            for (const o of task.answerOutcomes ?? []) {
              const text = (o.label ?? '').trim() || (o.accepts ?? []).find((a) => a.trim()) || (o.range ? `${o.range.min}-${o.range.max}` : '');
              if (o.id && text) outcomes.set(`${task.id}:${o.id}`, text);
            }
            if (isPlacedCoord(task.coordinates)) anchors.push(task.coordinates);
          }
        }
        setTaskTitles(map);
        setOutcomeLabels(outcomes);
        setGameAnchors(anchors);
        setGameStagesLite((game.stages ?? []).map((s) => ({
          id: s.id, title: s.title ?? '', tasks: (s.tasks ?? []).map((tk) => ({ id: tk.id, title: tk.title ?? '' })),
        })));
        setGameStagesFull((game.stages ?? []) as never);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [gameId]);

  // Which section of the rail this creator was last on for this run. A display
  // preference only (run docs are server write only); malformed or stale storage
  // degrades to the default section (resolveSectionWithReason) instead of throwing, and
  // never leaves the console showing nothing.
  const [sectionPref, setSectionPref] = useState<string | null>(null);
  const [seenSummaries, setSeenSummaries] = useState<Partial<Record<SectionId, GroupSummary>>>({});
  const sectionSummariesRef = useRef<{ active: SectionId | null; summaries: Partial<Record<SectionId, GroupSummary>> }>({ active: null, summaries: {} });
  const sectionBaselineRef = useRef<Partial<Record<SectionId, GroupSummary>>>({});
  // Team search (team-dossier-and-search D4). Hooks live HERE, above the page's
  // early return. The box shows itself past 6 teams; `/` opens it at any size.
  const [teamQuery, setTeamQuery] = useState('');
  // The "עכשיו" screen's own team picker (follow from the inbox, Ahiya 2026-10-05). Separate from
  // teamQuery so typing here never filters the Teams section behind the organizer's back.
  const [pickQuery, setPickQuery] = useState('');
  // team-lifecycle-controls: teams taken out of the game sit behind this switch, not in the list.
  const [showRemovedTeams, setShowRemovedTeams] = useState(false);
  const [teamFilter, setTeamFilter] = useState<TeamFilter>('all');
  const [teamSort, setTeamSort] = useState<TeamSort>('rank');
  const [teamSearchOpen, setTeamSearchOpen] = useState(false);
  const teamSearchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.preventDefault();
      setTeamSearchOpen(true);
      window.setTimeout(() => teamSearchRef.current?.focus(), 0);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!runId) return;
    try { setSectionPref(localStorage.getItem(sectionStateKey(runId))); }
    catch { setSectionPref(null); }
  }, [runId]);
  // OPENING A SECTION TAKES YOU TO IT
  // (change: run-console-signal-actually-goes-there).
  //
  // `goToPanel` scrolled + flashed for a PINNED target and, for a section one,
  // called this and returned. So on a phone the triage chip was a dead press:
  // measured on a live run at 375x812, tapping "1 קבוצות תקועות ›" at y=178 grew
  // the document by 214px and left `scrollY` at 0, with the panel it had just
  // opened sitting at y=1541 — two screens down, nothing on screen changed. On a
  // three-column desktop the opened section is usually already in view, which is
  // why this survived: the defect is invisible at the width it was built at.
  //
  // Every caller of this is a deliberate act — the section rail, a triage chip,
  // and the staff invite whose own comment says "a host must never have to hunt
  // for what they just created" — so the reveal belongs HERE rather than at each
  // call site. The localStorage restore on mount sets `sectionPref` directly and
  // does NOT come through here, so opening the console never yanks the page.
  //
  // A NONCE, not the section id, drives the effect: asking for the section that
  // is already active must still take you there, and keying on `activeSection`
  // alone would do nothing in exactly that case — which is the most common one
  // during a live run, when the chip and the panel belong to the same section.
  const sectionPaneRef = useRef<HTMLElement | null>(null);
  // The PANEL a reveal is for, when the caller named one (goToPanel). Overnight 2026-09-29: the
  // inbox's "פתיחה" on a flash mission waiting for approval opened the Game section and stopped at
  // its top, with the flash panel ~1,800px further down: a dead-looking press. The reveal now lands
  // on the panel itself (PanelShell stamps `data-panel`), and on the section when none was named.
  const revealPanelRef = useRef<PanelId | null>(null);
  const [revealNonce, setRevealNonce] = useState(0);
  const openSection = useCallback((id: SectionId) => {
    // Record what the organizer saw in the section they are leaving and the one
    // they are opening: that is "looked at" for the new-since dots.
    const { active, summaries } = sectionSummariesRef.current;
    setSeenSummaries((prev) => ({
      ...prev,
      ...(active && summaries[active] ? { [active]: summaries[active] } : {}),
      ...(summaries[id] ? { [id]: summaries[id] } : {}),
    }));
    setSectionPref(id);
    setRevealNonce((n) => n + 1);
    try { localStorage.setItem(sectionStateKey(runId ?? ''), id); } catch { /* storage off */ }
  }, [runId]);
  useEffect(() => {
    if (revealNonce === 0) return; // mount, or a restore — never scroll for those
    const panel = revealPanelRef.current;
    revealPanelRef.current = null;
    const target = panel ? document.querySelector<HTMLElement>(`[data-panel="${panel}"]`) : null;
    if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    // `nearest` moves the minimum: on a desktop where the pane is already in
    // view this is a no-op, so the fix costs the wide layout nothing.
    sectionPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // (The tabs no longer need to scroll themselves into view: they are always on
    // screen now - run-console-tabs-up-front.)
  }, [revealNonce]);
  // Live DOM handles for the PINNED panels, so a chip whose target is pinned can
  // scroll it into view + flash it. The registry is populated as the pinned lanes
  // render (see the pinned <PanelLanes panelRef=…>); a section-lane panel is never
  // registered here because navigating to it opens its section instead.
  const pinnedPanelRefs = useRef<Partial<Record<PanelId, HTMLElement | null>>>({});
  const [flashedPanel, setFlashedPanel] = useState<PanelId | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  // A triage chip navigates to the panel that ANSWERS it. Where a panel lives is
  // answered by the layout module, never re-decided here, so a chip can never
  // point at a section that does not hold its panel. A pinned target is already
  // mounted but may be below the fold on a phone or a long console, so tapping
  // (e.g.) SOS must SCROLL to it and flash it — never be a dead click.
  const goToPanel = useCallback((panel: PanelId) => {
    const where = panelPlacement(panel);
    if (where !== 'pinned') { revealPanelRef.current = panel; openSection(where); return; }
    const el = pinnedPanelRefs.current[panel];
    if (!el) return;
    // Scroll the CARD (it carries the scroll margin), not the lane wrapper: measured at 375px, the
    // wrapper landed the SOS panel's title under the sticky header (overnight 2026-09-29).
    const card = el.querySelector<HTMLElement>(`[data-panel="${panel}"]`) ?? el;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    try { el.focus({ preventScroll: true }); } catch { /* focus is best effort */ }
    setFlashedPanel(panel);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashedPanel(null), 1600);
  }, [openSection]);

  // How many lanes this viewport can carry. One mechanism only (useMediaQuery,
  // from the mobile-responsive pass) and it answers "phone" with no `window`.
  const mediumViewport = useMediaQuery(CONSOLE_MEDIUM_QUERY);
  const wideViewport = useMediaQuery(CONSOLE_WIDE_QUERY);
  const columns = consoleColumnCount({ medium: mediumViewport, wide: wideViewport });


  const ctx = { ownerUid, gameId: gameId!, runId: runId! };

  async function startAll() {
    // Unlock audio on this user gesture so the SOS cue can play later (autoplay).
    unlockAudio();
    // Starting every team's race clock used to fire with nothing said, while
    // "End run" one row below did confirm (change: run-console-clarity).
    if (!(await confirmAction('startTeams'))) return;
    setBusy(true);
    // A team held for guardian consent used to be subtracted from `launched` with
    // nothing said, so this toasted unqualified success over a no-op (change:
    // expose-enforced-settings). The server now reports the hold; say so.
    try {
      const res = await startTeams({ gameId: gameId!, runId: runId! });
      await loadTeams();
      const heldForConsent = res?.heldForConsent ?? 0;
      if (heldForConsent > 0) {
        toast.info(t.runConsole.heldForConsent({ launched: res?.launched ?? 0, held: heldForConsent }));
      } else {
        toast.success(t.runConsole.startedAllTeams);
      }
      // ── Offer the thing that stops this happening twice ────────────────────
      //
      // "Start all teams" is a point-in-time action: it launches the teams that exist
      // when it runs, and a team joining a minute later waits forever unless somebody
      // presses it again. That cost team GILAD 27 minutes and every mission of their
      // run. The cure already shipped - `autoStartLateJoiners` - but it lives in the
      // BUILDER, and nobody is in the Builder at the moment they press start, which is
      // why Ahiya could not find it at all.
      //
      // So it is offered HERE, once, at the only moment it is obviously relevant, and
      // only when it is actually off. The server re-reads this flag on every joinRun,
      // so accepting takes effect immediately for the rest of THIS run - it is not a
      // setting for next time.
      if (autoStartLate === false) {
        if (await dialog.confirm(
          t.runConsole.offerAutoStartBody, t.runConsole.offerAutoStartCta,
          false, { title: t.runConsole.offerAutoStartTitle },
        )) {
          try {
            await updateGame({ gameId: gameId!, autoStartLateJoiners: true });
            setAutoStartLate(true);
            toast.success(t.runConsole.offerAutoStartDone);
          } catch {
            // Never fails the start that just succeeded: the teams ARE running, and
            // the console's stranded-team strip still catches a late joiner by hand.
            toast.error(t.runConsole.offerAutoStartFailed);
          }
        } else {
          // Declining is a real answer - do not ask again this session.
          setAutoStartLate(true);
        }
      }
    }
    catch { await dialog.alert(t.runConsole.startFailed); }
    finally { setBusy(false); }
  }
  // Flip `autoStartLateJoiners` from the console. Optimistic, then reconciled: the
  // switch must move under the finger, but it must never keep a position the server
  // did not accept - an organizer who believes late joiners are covered when they are
  // not is worse off than one who sees the flip fail.
  async function toggleAutoStartLate(next: boolean) {
    const previous = autoStartLate;
    setAutoStartLate(next);
    try {
      await updateGame({ gameId: gameId!, autoStartLateJoiners: next });
      toast.success(next ? rc.offerAutoStartDone : rc.autoStartToggleOff);
    } catch {
      setAutoStartLate(previous);
      toast.error(rc.offerAutoStartFailed);
    }
  }

  async function finalize() {
    // Ending the run is the one irreversible, everyone affecting action. Warn how
    // many teams are still racing (launched, not finished) so the host cannot end
    // it out from under a field full of players (item 2). Zero ⇒ the plain copy.
    const stillRacing = teams.filter((tm) => tm.launched && !tm.finished).length;
    const message = stillRacing > 0
      ? t.runConsole.finalizeConfirmMessageWithRacing({ n: stillRacing })
      : t.runConsole.finalizeConfirmMessage;
    if (!(await dialog.confirm(message, t.runConsole.finalizeConfirmTitle, true))) return;
    setBusy(true);
    try {
      await finalizeRun({ gameId: gameId!, runId: runId! });
      toast.success(t.runConsole.finalizedRun);
      // The end is the peak: open the run's moments straight away when there are any.
      if (mediaGalleryRows.length > 0) setMoments(true);
    }
    catch { await dialog.alert(t.runConsole.finalizeFailed); }
    finally { setBusy(false); }
  }
  async function invite() {
    // A click gesture — also unlock audio for the SOS cue.
    unlockAudio();
    // staff-capabilities: a code now carries a label and its own permissions, so it is created in
    // the staff codes panel (name + checklist pre-filled from the game default) rather than from a
    // bare name prompt that silently granted everything. Open it, with the new-code form showing.
    setStaffPanelWanted(true);
    // To the PANEL, not just its section (Ahiya, 2026-10-05: "לוקח אותי לשום מקום"). openSection
    // alone stopped at the section's top, with the staff codes below the join code, the station QR
    // codes and the screens, so on a phone nothing on screen changed.
    goToPanel('staffInvite');
  }
  async function refreshStandings(publish?: boolean) {
    // Turning the board ON is a PUBLIC act: one click and every player, plus
    // anyone holding the public link, sees the live standings. Turning it off
    // takes nothing away that was not already seen, so it is not confirmed.
    if (publish === true && !(await confirmAction('publishStandings'))) return;
    setBusy(true);
    // Was a `finally` with no `catch`, called un-awaited from two buttons — so a
    // failed publish to the teams/TV screen was an unhandled rejection and the
    // creator saw nothing. It also had no success signal, which made a working
    // refresh indistinguishable from a dead button.
    try {
      await refreshLeaderboard({ ...ctx, ...(publish === undefined ? {} : { publish }) });
      toast.success(t.runConsole.standingsRefreshed);
    }
    catch (e) { reportFailure(e, 'refreshLeaderboard'); }
    finally { setBusy(false); }
  }
  async function ack(alertId: string) {
    // "Acknowledge" reads as "seen", but the alerts listener queries
    // `acknowledged == false`, so the row never comes back. Say so first
    // (change: run-console-clarity).
    if (!(await confirmAction('acknowledgeAlert'))) return;
    // An SOS acknowledgement is not a place for an unexplained non-event: the
    // alert simply staying on screen is a hint, not a message.
    try { await acknowledgeAlert({ ...ctx, alertId }); }
    catch (e) { reportFailure(e, 'acknowledgeAlert'); }
  }
  // In-flight guard, keyed per alert id, so a double-tap on a raised SOS between
  // the tap and the next snapshot can't double-fire acknowledgeAlert — while a
  // different alert row can still act (change: run-console-action-feedback).
  const ackAction = useAsyncAction(ack, (alertId: string) => alertId);
  // In-flight guard, keyed per team id, so a double-tap on a held team's release
  // can't double-fire clearTeamOutOfBounds — while a different team row can still
  // act. Mirrors ackAction; the sibling row actions are guarded by their confirm
  // modals, but this one fires immediately on click. Declared here (before any
  // early return) so the hook order is stable — letTeamBackIn is a hoisted
  // function declaration, so referencing it above its definition is fine.
  const letBackInAction = useAsyncAction(letTeamBackIn, (team: RunTeamRow) => team.id);
  // Sharing a board/TV link implies the audience should see standings — publish
  // on share so the projection screen never sits on "not yet available".
  // EXCEPTION (change: manual-leaderboard-reveal): once the run is finished the
  // published flag IS the staged-reveal decision finalizeRun made from the game
  // setting. Auto publishing here would silently reveal the winner the moment the
  // host copies the TV/ceremony link — which is exactly the link they are meant to
  // open BEFORE revealing. After finish, reveal is only ever the explicit button.
  async function ensureBoardPublished() {
    if (run?.leaderboard?.published) return;
    if (run?.status === 'finished') return;
    // This used to be a bare `catch {}`: the host copied the TV link, walked to
    // the projector and found "not yet available" with nothing ever having said
    // the publish failed (change: run-console-clarity).
    try { await refreshLeaderboard({ ...ctx, publish: true }); }
    catch (e) { reportFailure(e, 'publishOnShare'); }
  }
  async function revealStandings() {
    if (!(await confirmAction('revealStandings'))) return;
    setBusy(true);
    try { await refreshLeaderboard({ ...ctx, publish: true }); toast.success(t.runConsole.standingsRevealed); }
    catch { await dialog.alert(t.runConsole.revealFailed); }
    finally { setBusy(false); }
  }

  if (!run) {
    if (runNotFound || runLoadErr) {
      return (
        <div className="max-w-2xl mx-auto animate-fade-up">
          <Card className="p-8 text-center">
            <div className="mb-3 flex justify-center text-ink-amber"><Icon name="alert" className="w-8 h-8" /></div>
            <p className="text-sm text-[--ink-2] mb-4">{t.runConsole.runNotFound}</p>
            <Button onClick={() => nav('/live')}>{t.runConsole.backToRuns}</Button>
          </Card>
        </div>
      );
    }
    return <Spinner label={t.runConsole.loadingRun} />;
  }

  const finished = run.status === 'finished';
  const rc = t.runConsole;
  // Narrowed once, so the panel renderers below do not each need a non null assertion.
  const activeRun = run;

  // Single source of truth for the number we show organizers: the ranked score
  // from the (auto-refreshed) leaderboard snapshot — the SAME value the live
  // standings panel, the TV screen, and the public board render. The teams
  // table joins each row to its ranking entry by teamId so it can never show a
  // different number than the panel right below it.
  const rankedScoreById = new Map<string, number>(
    (run.leaderboard?.rankings ?? []).map((r) => [r.teamId, r.score]),
  );

  // Who is in trouble RIGHT NOW (change: run-console-attention). The table used
  // to render a team standing still for 25 minutes exactly like a team deep in a
  // long task. Recomputed on each render (the rows repoll every 5s) and never
  // persisted: the verdict is a view of the current projection, not state.
  const attentionNow = Date.now();
  const attentionCtx = buildAttentionContext(teams, attentionNow);
  const attentionById = new Map<string, TeamAttention>(
    teams.map((tm) => [tm.id, classifyTeamAttention(tm, attentionCtx, attentionNow)]),
  );
  const attentionCount = teams.reduce(
    (n, tm) => n + (attentionById.get(tm.id)?.level !== 'ok' ? 1 : 0), 0,
  );

  // ── followed-teams ("הקבוצות שלי") ─────────────────────────────────────────
  function toggleFollow(teamId: string) {
    if (follow.toggle(teamId) === 'full') void dialog.alert(rc.follow.full);
  }
  /** The mission this team holds but has not opened by arriving (arrival-gated runs only). */
  function sealedTaskOf(teamId: string): string | null {
    if ((run as { arrivalGate?: boolean } | null)?.arrivalGate !== true) return null;
    const rec = ((teamStages.get(teamId) as { tasks?: { taskId: string; status?: string; arrivedAt?: string }[] }[] | undefined) ?? [])
      .flatMap((st) => st.tasks ?? []).find((r) => r.status === 'assigned' && !r.arrivedAt);
    return rec?.taskId ?? null;
  }
  function buildFollowedCards(nowMsCards: number): FollowedCard[] {
    const sosTeamIds = alerts.filter((a) => !/bounds/i.test(a.type)).map((a) => a.teamId);
    const f = rc.follow;
    const fmt = (ms: number) => { const sec = Math.floor(ms / 1000); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
    return follow.list.flatMap((id) => {
      const row = teams.find((tm) => tm.id === id);
      if (!row) return [];
      const doc = (teamFullDocs.get(id) ?? {}) as Record<string, unknown>;
      const status = followedTeamStatus({
        team: {
          ...doc, id, launched: row.launched, held: row.held, removed: row.removed, outOfBounds: row.outOfBounds,
          status: row.finished ? 'finished' : doc.status,
        } as never,
        nowMs: nowMsCards,
        sosTeamIds,
        stuck: attentionById.get(id)?.level === 'stuck',
      });
      const act = followedTeamAction(status, { review: true, route: true, hold: true, start: true, safety: true }, { sealedTaskId: sealedTaskOf(id) });
      let action: FollowedCard['action'] = null;
      if (act?.kind === 'approve') {
        const item = act.item;
        action = {
          label: f.action.approve,
          run: () => {
            if (item.kind === 'task') void reviewFromTeamPage(id, item.id, true);
            else void reviewFlashMission({ ...ctx, flashId: item.id, teamId: id, action: 'approve' })
              .then(() => toast.success(rc.flashV2.approved)).catch(() => void dialog.alert(rc.flashV2.actionFailed));
          },
        };
      } else if (act?.kind === 'openAlert') action = { label: f.action.openAlert, run: () => goToPanel('alerts') };
      else if (act?.kind === 'resume') action = { label: f.action.resume, run: () => void resumeOneTeam(row) };
      else if (act?.kind === 'start') action = { label: f.action.start, run: () => void startOneTeam(row) };
      else if (act?.kind === 'letIn') { const taskId = act.taskId; action = { label: f.action.letIn, run: () => void letTeamIn(row, taskId) }; }
      const activeTaskId = typeof doc.activeTaskId === 'string' ? doc.activeTaskId : null;
      const line = status.kind === 'waitingReview' && status.waiting
        ? `${f.status.waitingReview} · ${fmt(status.waiting.ageMs)}`
        : status.kind === 'playing'
          ? (activeTaskId && taskTitles.get(activeTaskId)) || f.status.playing
          : f.status[status.kind];
      return [{ id, name: row.displayName, status, line, action }];
    });
  }
  // Alert types are STORED enum values. A new one must never reach a human as
  // its raw string (change: run-console-clarity).
  const ALERT_TYPE_LABELS: Record<string, string> = {
    sos: rc.alertTypeSos, technical: rc.alertTypeTechnical, stationary: rc.alertTypeStationary,
  };
  const attentionReasonLabel: Record<AttentionReason, string> = {
    outOfBounds: rc.attentionOutOfBounds,
    answerLockout: rc.attentionAnswerLockout,
    gpsSilent: rc.attentionGpsSilent,
    idle: rc.attentionIdle,
    awaitingReview: rc.attentionAwaitingReview,
  };

  // ONE pass decides which panels render, which group each sits in, and what a
  // folded group reports on its header, so a badge and its panel can never
  // disagree (change: run-console-progressive-disclosure). Panel visibility is
  // decided ONLY here: no `{!finished && …}` conditions in the body.
  const runStatus: RunStatus = run.status === 'finished' ? 'finished'
    : run.status === 'draft' ? 'draft' : 'live';
  // Stops taken out of play for THIS run only (change: live-task-pause). The
  // number is a state the organizer chose and used to be visible only by
  // opening the availability panel.
  const pausedTaskCount = Object.values(activeRun.taskStatusOverrides ?? {})
    .filter((s) => s !== 'active').length;
  // Submissions whose team has been standing still past the overdue tier: the
  // only queue in the console that BLOCKS a player.
  const overduePhotoCount = buildReviewQueueView(photoQueues.pending, {
    nowMs: attentionNow, finishedTeamIds, failures: {},
  }).filter((i) => i.tier === 'overdue' && !i.teamFinished).length;
  const SHARE_LINK_COUNT = SHARE_ARTIFACT_IDS.length;

  const plan = buildRunConsolePlan({
    status: runStatus,
    teamCount: teams.length,
    alertCount: alerts.length,
    pendingPhotoCount: photoQueues.pendingCount,
    photoQueueCount: photoQueues.pending.length + photoQueues.reviewed.length + (photoLoadError ? 1 : 0),
    feedItemCount: feedItems.length,
    mediaGalleryCount: mediaGalleryRows.length,
    chatThreadCount: chatThreads.length,
    unreadChatThreads,
    hotZoneActive: !!run.hotZone && hotZoneMultiplier(run.hotZone, run.hotZone.center, Date.now()) > 1,
    hasLeaderboard: (run.leaderboard?.rankings.length ?? 0) > 0,
    hasStaffPin: !!staffPin || staffPanelWanted || hasStaffCodes,
    surveyResultCount: surveyResults === null ? null : surveyResults.length,
    // A rail entry that reports nothing is a rail entry nobody opens
    // (change: run-console-clarity).
    attentionTeamCount: attentionCount,
    pausedTaskCount: pausedTaskCount,
    shareLinkCount: SHARE_LINK_COUNT,
  });
  // The SOS card's "chat with the team" opens the chat panel, which exists only while the run is
  // live. In a finished run the button did nothing (QA 7.10), so it is not offered there.
  const chatPanelShown = plan.groups.some((g) => g.panels.includes('chat'));
  // The rail's destinations, the one that is showing, and the lane layouts for
  // the pinned zone and for that section. All decided by the pure module.
  const sections = buildRunConsoleSections(plan);
  // Not just WHICH section, but WHY: a section that emptied under the
  // organizer's feet used to be replaced silently, which reads as the app
  // losing their place (change: run-console-clarity).
  const resolution = resolveSectionWithReason(sections, sectionPref, runStatus, teams.length);
  const activeSection = resolution.id;
  // overnight-ux-2026-12-15: the join code is the hero at the top, so the invite
  // leaves the pinned lanes, and an open SOS is the one thing drawn above it.
  const heroShown = showJoinHero(runStatus) && !!activeRun.accessCode;
  const pinnedSplit = splitPinnedForHero(pinnedPanelIds(plan, { teamCount: teams.length }), heroShown);
  const pinnedLayout = heroShown
    ? layoutPinnedList(pinnedSplit.lanes, columns)
    : buildPinnedLayout(plan, columns, { teamCount: teams.length });
  // ONE primary action at a time (runConsoleEmphasis): never three orange buttons.
  const primaryAction: ConsolePrimary = consolePrimaryAction({
    status: runStatus,
    teamsLoaded: lastTeamsSyncAt != null || teamsStale,
    teamCount: teams.filter((tm) => tm.removed !== true).length,
    waitingToStart: teamsWaitingToStart(teams),
  });
  const sectionPanels = sections.find((s) => s.id === activeSection)?.panels ?? [];
  const sectionLayout = assignPanelColumns(sectionPanels, sectionColumnCount(columns));
  // "New since you looked" (run-console-tabs-up-front D3). NO hook here: this runs
  // below the `if (!run) return`, and a hook after an early return is React #300.
  // The summaries are mirrored into a ref (plain assignment) so `openSection` can
  // record what the organizer saw when they opened or LEFT a section; a section
  // never opened is compared with what it said when the console first rendered it.
  const summaryMap: Partial<Record<SectionId, GroupSummary>> = {};
  for (const sec of sections) {
    summaryMap[sec.id] = sec.summary;
    if (!(sec.id in sectionBaselineRef.current)) sectionBaselineRef.current[sec.id] = sec.summary;
  }
  sectionSummariesRef.current = { active: activeSection, summaries: summaryMap };
  const sectionIsNew = (id: SectionId) =>
    id !== activeSection && sectionHasNew(seenSummaries[id] ?? sectionBaselineRef.current[id], summaryMap[id]);

  const groupTitles: Record<SectionId, string> = {
    teamsAndScores: rc.groupTeams,
    moderation: rc.groupModeration,
    gameMechanics: rc.groupMechanics,
    shareAndScreens: rc.groupShare,
    afterTheRun: rc.groupAfter,
  };

  // ── What needs the organizer right now (change: run-console-clarity) ───────
  // Pure verdict, rendered as one chip row under the header so it is visible
  // whatever section the rail is showing. A quiet run produces [] and this
  // renders nothing at all.
  const startedCount = teams.filter((tm) => tm.launched).length;
  const finishedCount = teams.filter((tm) => tm.launched && tm.finished).length;
  const endCall = endRunCall({ status: run.status, started: startedCount, finished: finishedCount });
  const signals = buildRunSignals({
    status: runStatus,
    alertCount: alerts.length,
    outOfBoundsCount: teams.filter((tm) => tm.outOfBounds).length,
    overduePhotoCount: overduePhotoCount,
    pendingPhotoCount: photoQueues.pendingCount,
    pendingFlashCount,
    stuckTeamCount: teams.filter((tm) => attentionById.get(tm.id)?.level === 'stuck').length,
    heldForConsentCount: teams.filter((tm) => tm.heldForConsent).length,
    waitingForStationCount: teams.filter((tm) => !!tm.waitingForStationSince && !tm.finished).length,
    unreadChatThreads,
    pausedTaskCount,
    // Unknown until the first team poll lands: an empty list before then is not "nobody joined".
    teamCount: lastTeamsSyncAt == null ? null : teams.length,
    unstartedTeamCount: teams.filter((tm) => !tm.launched && !tm.finished).length,
    // The safety net for the defect that cost one team its whole run (change:
    // late-joiner-autostart). Deliberately NOT gated on the auto start setting:
    // the organizer who never turned it on is exactly the one whose team sat
    // 27 minutes. `run.teamsStartedAt` absent ⇒ play has not begun ⇒ nobody is
    // stranded, and the calmer `notStarted` signal covers that case instead.
    // Teams with a KNOWN shortfall between declared people and attached phones
    // (change: every-member-plays). `membersNotConnected` is null when the headcount is
    // unknowable, and a null must never be counted as a shortfall - that is the whole
    // reason it is null rather than zero.
    teamsWithMembersOffline: teams.filter(
      (tm) => !tm.finished && typeof tm.membersNotConnected === 'number' && tm.membersNotConnected > 0,
    ).length,
    strandedLateJoinerCount: pendingLateJoiners(
      teams.filter((tm) => !tm.finished), run?.teamsStartedAt,
    ).length,
    // Check-ins the server accepted without the fix proving it (change:
    // arrival-needs-a-usable-fix). Summed across teams, because one team arriving
    // this way at every stop is the only pattern worth walking over for.
    unverifiedArrivalCount: teams.reduce((n, tm) => n + (tm.unverifiedArrivals ?? 0), 0),
  });
  const signalLabel = (s: RunSignal): string => rc.signal[s.id]({ n: s.count });
  // photo-instead-of-gps (race 10.12 debrief #8): teams at a mission's door that sent a photo
  // because GPS could not prove it. Oldest first; each row lets the organizer look and let them in.
  // Only teams the console already knows: the stages stream can land before the team list, and a
  // row with a raw id and no "let them in" button is worse than a row a second later.
  const arrivalPhotos = pendingArrivalPhotos(teamStages, new Map(teams.map((tm) => [tm.id, tm.displayName])))
    .filter((r) => teams.some((tm) => tm.id === r.teamId));
  // The single most urgent signal, for the polite live region (item 6). `signals`
  // is already severity sorted, so the first critical entry is the top one.
  const criticalSignal = signals.find((s) => s.severity === 'critical') ?? null;

  // What a rail entry says about a section the organizer is NOT looking at.
  // The chips themselves are DECIDED by the layout module (summaryChips), so a
  // section can never render a blank badge; this only turns a key into copy.
  const CHIP_COLOR: Record<'neutral' | 'warn' | 'alert', 'zinc' | 'gold' | 'red'> = {
    neutral: 'zinc', warn: 'gold', alert: 'red',
  };
  const chipText: Record<SummaryChipKey, (n: number) => string> = {
    attention: (n) => rc.chip.attention({ n }),
    pendingPhotos: (n) => rc.chip.pendingPhotos({ n }),
    unreadChats: (n) => rc.chip.unreadChats({ n }),
    hotZone: () => rc.chip.hotZone(),
    pausedTasks: (n) => rc.chip.pausedTasks({ n }),
    teams: (n) => rc.chip.teams({ n }),
    shareLinks: (n) => rc.chip.shareLinks({ n }),
    reports: (n) => rc.chip.reports({ n }),
  };
  function groupMeta(s: GroupSummary) {
    // A quiet section says nothing: the tab's name is enough.
    if (summaryChips(s).length === 0) return null;
    return (
      <span className="flex flex-wrap items-center gap-1">
        {summaryChips(s).map((chip) => (
          <Badge key={chip.key} color={CHIP_COLOR[chip.tone]}>{chipText[chip.key](chip.value)}</Badge>
        ))}
      </span>
    );
  }

  /**
   * Ask before an action that reaches every team or the public, using the ONE
   * consequence table so the sentence in the dialog and the classification that
   * demanded it can never disagree (change: run-console-clarity).
   */
  async function confirmAction(id: RunActionId): Promise<boolean> {
    if (!runActionNeedsConfirm(id)) return true;
    const key = runActionConsequence(id).copyKey as keyof typeof rc.consequence;
    // The BUTTON names the action; the heading is the heading. These were the same
    // string until now (change: confirm-button-says-what-it-does), so "start all
    // teams", "publish the standings" and "end the run" all offered a button
    // reading "Before you go ahead" — on the screen a host uses mid-event, for the
    // actions the console itself classifies as irreversible.
    const cta = (rc.confirmCta as Partial<Record<string, string>>)[key];
    return dialog.confirm(
      rc.consequence[key],
      cta,
      classifyRunAction(id) === 'destructive',
      { title: rc.confirmTitle },
    );
  }

  // Review from inside the team page (team-dossier-and-search D5). The SAME rules
  // as the photo queue: a reversal is confirmed, a rejection may carry a reason,
  // and the toast says what it cost. No optimistic change: the snapshot updates it.
  async function reviewFromTeamPage(teamId: string, taskId: string, approved: boolean) {
    const teamName = teams.find((tm) => tm.id === teamId)?.displayName ?? teamId;
    const status = (teamFullDocs.get(teamId)?.taskSubmissions as Record<string, { status?: string }> | undefined)?.[taskId]?.status;
    const isReversal = !approved && status === 'approved';
    if (isReversal && !(await dialog.confirm(
      rc.reverseApprovalConfirm({ team: teamName }),
      rc.reverseApprovalCta, true, { title: rc.reverseApprovalTitle },
    ))) return;
    let note = '';
    if (!approved) {
      const answer = await dialog.prompt(rc.photoReviewRejectPrompt, '', rc.photoReviewRejectCta);
      if (answer === null) return;
      note = answer;
    }
    const key = `${teamId}:${taskId}`;
    setTeamPageReviewBusy((prev) => new Set(prev).add(key));
    try {
      const res = await reviewStationSubmission({ ...ctx, teamId, taskId, approved, ...(note ? { note } : {}) });
      const delta = typeof res?.scoreDelta === 'number' ? res.scoreDelta : 0;
      toast.success(approved ? rc.photoReviewApproved
        : isReversal ? rc.reverseApprovalDone({ team: teamName, points: Math.abs(delta) })
          : rc.photoReviewRejected);
    } catch {
      toast.error(rc.photoReviewFailed);
    } finally {
      setTeamPageReviewBusy((prev) => { const n = new Set(prev); n.delete(key); return n; });
    }
  }

  async function adjustScore(team: RunTeamRow) {
    const raw = await dialog.prompt(rc.scoreAdjustmentPrompt);
    // `parseInt(v) || 0` used to send a zero delta for any garbage input,
    // writing a permanent audit entry for a change that never happened.
    //
    // DELIBERATELY still `parseScoreDelta` and NOT the staff console's
    // `parseAdjustAmount` (change: live-ops-feedback-loop). Unifying them looked like
    // tidy-up and is a REGRESSION: this one normalises the four dashes a Hebrew or
    // typographic keyboard produces (a Unicode minus is what an organizer's phone
    // actually types), accepts a leading '+', and rounds a decimal instead of
    // refusing it. `parseAdjustAmount` rejects all three and caps at 10 000 rather
    // than 100 000. Two parsers is a real inconsistency, but the fix is to decide
    // which behaviour is right for BOTH consoles on merit — not to silently make the
    // creator's console reject input it accepts today. See the change's design doc.
    const delta = parseScoreDelta(raw);
    if (delta === null) { if (raw != null && raw.trim() !== '') await dialog.alert(rc.scoreAdjustmentInvalid); return; }
    const signed = delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
    // Show the arithmetic (item 8): this is irreversible, audit logged and can
    // decide a winner, yet it used to ask for a blind signed delta. The current
    // number is the SAME ranked score the row renders, so the anchor can never
    // disagree with what the operator is looking at.
    const current = rankedScoreById.get(team.id) ?? team.score;

    // WHY this adjustment was made (change: live-ops-feedback-loop). Every manual
    // award in run ijI9JMITSf8C9heN1Cwp was recorded as the literal 'manual', and
    // those awards fully reversed the standings — the trail for the decisions that
    // chose the winner said nothing. The vocabulary is shared with the staff
    // console so the two write ids an organizer can group afterwards.
    //
    // OPTIONAL by design, and the "" option is what makes that true without a
    // disabled control: picking it carries on with no reason, while Cancel (null)
    // abandons the adjustment. A host correcting a score mid-event must never be
    // blocked by a question they do not want to answer.
    const presets = reasonsForDelta(delta);
    const picked = await dialog.choose(
      rc.adjustScoreReasonPrompt({ team: team.displayName, delta: signed }),
      [
        ...presets.map((id) => ({ id, label: rc[id] })),
        { id: OTHER_REASON, label: rc[OTHER_REASON] },
        { id: '', label: rc.adjustScoreReasonSkip },
      ],
      { title: rc.reasonLabel },
    );
    if (picked === null) return; // cancelled the whole adjustment
    let reason = '';
    if (picked === OTHER_REASON) {
      const typed = await dialog.prompt(rc.reasonOtherPlaceholder);
      if (typed === null) return;
      reason = resolveReason(OTHER_REASON, typed);
    } else if (picked !== '') {
      reason = resolveReason(picked as ScoreReasonId, '');
    }

    if (!(await dialog.confirm(
      rc.adjustScoreConfirmWithScore({ team: team.displayName, delta: signed, current, result: current + delta }),
      rc.adjustScoreConfirmTitle, true,
    ))) return;
    // This had NO try/catch and was invoked as `void adjustScore(team)`: a
    // rejection was an unhandled promise rejection, `loadTeams()` never ran, the
    // table kept the old number — and the creator believed the correction landed.
    // At a live event that is a wrong winner.
    try {
      await adjustTeamScore({ ...ctx, teamId: team.id, delta, reason });
      await loadTeams();
      toast.success(rc.adjustScoreApplied({ team: team.displayName, delta: signed }));
    } catch (e) {
      reportFailure(e, 'adjustTeamScore');
    }
  }

  // Out-of-bounds recovery: the ONLY human escape hatch from the safe-zone latch.
  // Before this existed, a team whose phone could not produce a good fix inside the
  // zone was blocked from receiving tasks for the rest of the run and nobody —
  // staff or creator — could do anything about it.
  async function letTeamBackIn(team: RunTeamRow) {
    try {
      await clearTeamOutOfBounds({ ...ctx, teamId: team.id, reason: 'staff release' });
      await loadTeams();
      toast.success(rc.letBackInDone({ team: team.displayName }));
    }
    catch { await dialog.alert(rc.letBackInFailed); }
  }

  async function skipTeamStage(team: RunTeamRow) {
    // The label said "skip"; it skipped the team's WHOLE STAGE. The consequence
    // table now says so out loud (change: run-console-clarity).
    // With or without the consolation (Ahiya, 2026-10-05: skip "ללא הוספת ניקוד"). The choice is
    // the confirmation: Cancel abandons the skip.
    const pick = await dialog.choose(rc.skipStageChoose({ team: team.displayName }), [
      { id: 'none', label: rc.skipStageNoPoints },
      { id: 'award', label: rc.skipStageWithPoints },
    ], { title: rc.confirmTitle });
    if (pick !== 'none' && pick !== 'award') return;
    try {
      await skipStage({ gameId: gameId!, runId: runId!, teamId: team.id, noPoints: pick === 'none' });
      await loadTeams();
      toast.success(rc.skipStageDone({ team: team.displayName }));
    }
    catch { await dialog.alert(rc.skipFailed); }
  }

  // Skip ONE mission (change: skip-single-task). The stage-wide skip above used to
  // be the only option, so removing one unreachable stop also destroyed every other
  // stop the team still had. No taskId is sent: the server resolves the mission the
  // team is holding right now, which is what the operator is looking at.
  async function skipTeamTask(team: RunTeamRow) {
    // skip-keeps-the-stage: ask the server what THIS skip will do (a dry run: nothing written) and
    // say it in the confirm. The fixed sentence it replaces promised "the team stays in the stage"
    // while the server ended the stage (production run 2026-09-22). A failed preview falls back to
    // that generic confirm: a preview must never block the action it describes.
    let lines: SkipPreviewLine[] | null = null;
    try {
      lines = skipPreviewLines(await skipTaskForTeam({ ...ctx, teamId: team.id, dryRun: true }));
    } catch (e) {
      // The one refusal worth stating up front: between missions there is nothing to skip, and
      // asking "are you sure?" first would only lead to a failure after the operator said yes.
      if (/not on a mission right now/i.test(String((e as Error)?.message ?? ''))) {
        await dialog.alert(rc.skipNoMission({ team: team.displayName }));
        return;
      }
      lines = null;
    }
    const confirmed = lines
      ? await dialog.confirm(renderSkipPreview(lines), rc.confirmCta.skipTask, false, { title: rc.confirmTitle })
      : await confirmAction('skipTask');
    if (!confirmed) return;
    try {
      const res = await skipTaskForTeam({ ...ctx, teamId: team.id, reason: 'staff skip' });
      await loadTeams();
      const opened = (res.dependentsOpened ?? []).map((d) => d.title).filter(Boolean);
      toast.success(opened.length > 0
        ? rc.skipOpenedDone({ team: team.displayName, titles: opened.join(', ') })
        : rc.skipTaskDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.skipTaskFailed); }
  }
  // ── team-lifecycle-controls: start ONE team, pause/resume it, take it out and back ─────────
  // Field report 2026-09-27: every one of these was done by hand on the server during a live run.
  async function startOneTeam(team: RunTeamRow) {
    try {
      const res = await startTeams({ gameId: gameId!, runId: runId!, teamIds: [team.id] });
      await loadTeams();
      if (res.launched > 0) toast.success(rc.startTeamDone({ team: team.displayName }));
      else if ((res.heldForConsent ?? 0) > 0) await dialog.alert(rc.startTeamHeldConsent({ team: team.displayName }));
      else if ((res.heldForMembers ?? 0) > 0) await dialog.alert(rc.startTeamHeldMembers({ team: team.displayName }));
      else toast.success(rc.startTeamNothing({ team: team.displayName }));
    } catch (e) { reportFailure(e, 'startTeams'); }
  }
  async function holdOneTeam(team: RunTeamRow) {
    const reason = await dialog.prompt(rc.holdTeamPrompt({ team: team.displayName }), '', rc.holdTeamCta);
    if (reason === null) return;
    try {
      await setTeamHold({ ...ctx, teamId: team.id, held: true, reason: reason.trim() });
      await loadTeams();
      toast.success(rc.holdTeamDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  async function resumeOneTeam(team: RunTeamRow) {
    try {
      await setTeamHold({ ...ctx, teamId: team.id, held: false });
      await loadTeams();
      toast.success(rc.resumeTeamDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  async function removeOneTeam(team: RunTeamRow) {
    // The prompt IS the confirm: it names the consequence, and its button names the action.
    const reason = await dialog.prompt(rc.removeTeamPrompt({ team: team.displayName }), '', rc.confirmCta.removeTeam);
    if (reason === null) return;
    try {
      await setTeamRemoved({ ...ctx, teamId: team.id, removed: true, reason: reason.trim() });
      await loadTeams();
      toast.success(rc.removeTeamDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  async function routeOneTeam(team: RunTeamRow, taskId: string, accept: WaivableKind[], when: 'now' | 'after') {
    setRouteFor(null);
    const title = taskTitles.get(taskId) ?? taskId;
    try {
      const res = await forceAssignTask({ ...ctx, teamId: team.id, taskId, accept, when });
      await loadTeams();
      toast.success(res.queued ? rc.routeQueued({ team: team.displayName, title }) : rc.routeDone({ team: team.displayName, title }));
    } catch (e) {
      // The list moved between the look and the click: say so and let them choose again.
      if (/ROUTE_BLOCKERS_CHANGED/.test(String((e as Error)?.message ?? ''))) {
        await dialog.alert(rc.routeChanged);
        setRouteFor(team);
      } else {
        await dialog.alert(rc.routeFailed);
      }
    }
  }
  // located-mission-arrival: "let them in" when the team is at the door and GPS cannot prove it.
  async function letTeamIn(team: RunTeamRow, taskId: string) {
    try {
      await markTeamArrived({ ...ctx, teamId: team.id, taskId, reason: 'organizer' });
      // Refresh now, like restore: until the next poll the "let them in" button stayed and invited a
      // second tap (harmless, the latch is idempotent, but it reads as "did that work?").
      await loadTeams();
      toast.success(rc.letInDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  // D70 (race 14.10): a team under an offensive name asked to change it and there was no way.
  async function renameOneTeam(team: RunTeamRow) {
    const next = await dialog.prompt(rc.renameTeamPrompt({ team: team.displayName }), team.displayName, rc.confirmCta.renameTeam);
    const name = next?.trim();
    if (!name || name === team.displayName) return;
    try {
      const res = await renameTeam({ ...ctx, teamId: team.id, displayName: name });
      await loadTeams();
      toast.success(rc.renameTeamDone({ team: res.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  async function restoreOneTeam(team: RunTeamRow) {
    try {
      await setTeamRemoved({ ...ctx, teamId: team.id, removed: false });
      await loadTeams();
      toast.success(rc.restoreTeamDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.teamActionFailed); }
  }
  // send-team-back: the picker hands back a target; the server's dry run says what it will do; the
  // organizer confirms; the real call runs. A failed preview falls back to the generic consequence.
  async function sendTeamBack(team: RunTeamRow, choice: SendBackChoice, scope: 'only' | 'fromHere' = 'only') {
    setSendBackFor(null);
    setRouteFor(null);
    const target = choice.kind === 'task' ? { kind: 'task' as const, taskId: choice.taskId } : { kind: 'stage' as const, stageId: choice.stageId };
    const fromHere = choice.kind === 'task' && scope === 'fromHere';
    let message = rc.consequence.sendBack;
    try {
      const dry = await returnTeamTo({ ...ctx, teamId: team.id, target, dryRun: true, ...(fromHere ? { scope } : {}) });
      const pv = rc.sendBackPreview;
      const lines = [
        choice.kind === 'task' ? pv.toTask({ title: dry.taskTitle || choice.title }) : pv.toStage({ stage: dry.stageTitle || choice.title }),
      ];
      const reopened = (dry.reopened ?? []).map((r) => r.title).filter(Boolean);
      if (choice.kind === 'stage' && reopened.length > 0) lines.push(pv.reopens({ titles: reopened.join(', ') }));
      // "From this mission on": name everything that reopens besides the mission itself.
      const alsoReopened = (dry.reopened ?? []).filter((r) => r.id !== (choice.kind === 'task' ? choice.taskId : '')).map((r) => r.title).filter(Boolean);
      if (fromHere && alsoReopened.length > 0) lines.push(pv.reopens({ titles: alsoReopened.join(', ') }));
      if ((dry.pointsRemoved ?? 0) > 0) lines.push(pv.points({ n: dry.pointsRemoved }));
      if ((dry.relockedStages ?? []).length > 0) lines.push((fromHere ? pv.relocksFromHere : pv.relocks)({ stages: dry.relockedStages.join(', ') }));
      if (dry.reactivatesTeam) lines.push(pv.reactivates);
      message = lines.join('\n');
    } catch { /* keep the generic consequence */ }
    if (!(await dialog.confirm(message, rc.confirmCta.sendBack, false, { title: rc.confirmTitle }))) return;
    try {
      const res = await returnTeamTo({ ...ctx, teamId: team.id, target, reason: 'console send back', ...(fromHere ? { scope } : {}) });
      await loadTeams();
      toast.success(res.queued ? rc.sendBackQueued({ team: team.displayName }) : rc.sendBackDone({ team: team.displayName }));
    } catch { await dialog.alert(rc.sendBackFailed); }
  }
  function renderSkipPreview(lines: SkipPreviewLine[]): string {
    return lines.map((l) => {
      switch (l.key) {
        case 'skips': return rc.skipPreview.skips({ title: l.title });
        case 'opens': return rc.skipPreview.opens({ titles: l.titles.join(', ') });
        case 'endsStage': return rc.skipPreview.endsStage;
        case 'staysInStage': return rc.skipPreview.staysInStage;
        case 'requirementLowered': return rc.skipPreview.requirementLowered({ n: l.required });
        case 'consolation': return rc.skipPreview.consolation({ n: l.points });
      }
    }).join('\n');
  }

  function renderPanel(panel: PanelId) {
    switch (panel) {
      // ── Pinned zone. Addressed by id like every other panel so the lane
      //    layout (not a hardcoded span) decides where each one sits.
      // The run's phone numbers sit under the join card: both are what players get
      // from the organizer (quick-dial-and-actions).
      case 'joinShare': return (
        <>
          <JoinShare accessCode={activeRun.accessCode} />
          {!finished && <RunContactsEditor ctx={ctx} contacts={activeRun.contacts} />}
        </>
      );
      case 'stationQr': return <StationQrPrint gameId={gameId!} runId={runId!} />;
      // 'invite' is lifted out of the lanes into the JoinHero at the top.
      case 'broadcast': return <AnnouncementCard ctx={ctx} teams={teams} />;

      // Live SOS / alerts — the organizer sees these the moment a team raises one.
      case 'alerts':
        return (
          <PanelShell panel="alerts" tone="alert" badge={<Badge color="red">{rc.activeAlerts({ n: alerts.length })}</Badge>}>
            <div className="space-y-2">
              {alerts.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 text-sm">
                  {/* A new alert type must not reach a human as its stored enum
                      value in whatever language the database holds it. */}
                  <span className="text-ink-alert font-medium">
                    {resolveEnumLabel(a.type, ALERT_TYPE_LABELS, (id) => rc.unknownAlertType({ id }))}
                  </span>
                  {/* A host cannot act on a truncated document id: show the team's name. */}
                  <span dir="auto" className="text-[--ink-3] text-xs">
                    {resolveTeamLabel(a.teamId, teams, (id) => rc.unknownTeam({ id }))}
                  </span>
                  {a.message && <span dir="auto" className="text-[--ink-2] flex-1 truncate">{a.message}</span>}
                  {a.lat != null && a.lng != null && (
                    <a className="text-ink-fire text-xs underline" href={`https://www.google.com/maps?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer">{rc.map}</a>
                  )}
                  {/* sos-callback-and-authorities: the number the team left to call back. */}
                  {a.callbackPhone && toTelHref(a.callbackPhone) && (
                    <a href={toTelHref(a.callbackPhone)!} data-testid="sos-callback"
                      className="inline-flex items-center gap-1 min-h-[44px] rounded-lg bg-ink-alert px-3 text-xs font-bold text-white">
                      <Icon name="phone" className="w-3.5 h-3.5" /> {rc.sosCallback({ phone: a.callbackPhone })}
                    </a>
                  )}
                  {/* Issue 25 (Ahiya, 2026-10-06): write to the team straight from its SOS. */}
                  {chatPanelShown && (
                    <button type="button" data-testid="sos-chat"
                      onClick={() => { setChatFocus({ teamId: a.teamId, nonce: Date.now() }); goToPanel('chat'); }}
                      className="inline-flex items-center gap-1 min-h-[44px] rounded-lg border border-ink-alert px-3 text-xs font-bold text-ink-alert">
                      <Icon name="chat" className="w-3.5 h-3.5" /> {rc.sosChat}
                    </button>
                  )}
                  <Button
                    variant={runActionVariant('acknowledgeAlert')}
                    className="min-h-0 px-2.5 py-1 text-xs rounded-lg ms-auto"
                    disabled={ackAction.isBusy(a.id)}
                    onClick={() => void ackAction.run(a.id)}
                  >
                    {rc.acknowledge}
                  </Button>
                </div>
              ))}
            </div>
          </PanelShell>
        );

      // Routine live-ops actions. Ending the run is NOT here: it sits in its own
      // separated end-of-run row at the bottom of the console.
      case 'startTeams':
        return (
          <PanelShell panel="startTeams">
            {/* One primary at a time (runConsoleEmphasis); the rest are outlines. Ending the
                run is an outline in danger colour at the far end, still behind its confirm. */}
            <div className="flex flex-wrap items-center gap-2" data-testid="run-controls">
              <Button variant={controlVariant('startTeams', primaryAction)} disabled={busy} onClick={startAll}>{rc.startAllTeams}</Button>
              <Button variant={controlVariant('refreshStandings', primaryAction)} disabled={busy} onClick={() => refreshStandings()}>{rc.refreshStandings}</Button>
              <Button variant={controlVariant('inviteStaff', primaryAction)} onClick={invite}>{rc.inviteStaffPin}</Button>
              {!finished && (
                <button type="button" disabled={busy} onClick={finalize} data-testid="end-run"
                  title={rc.endOfRunHelp}
                  className="ms-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-rp-alert/50 bg-transparent text-sm font-semibold text-ink-alert hover:bg-rp-alert/10 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-alert/50">
                  <Icon name="finish" className="w-4 h-4 shrink-0" aria-hidden />
                  {t.liveRuns.endRun}
                </button>
              )}
            </div>
            {/* ── A standing switch, not only a one-time offer ────────────────
                The offer that fires on "start all teams" is good for the moment it
                fires and useless afterwards: an organizer who declined it, or who
                only realises at minute twenty that stragglers keep arriving, had to
                go back to the Builder to change it. This is the same flag, where
                they already are. The server re-reads it on every joinRun, so a flip
                applies to the rest of THIS run immediately.
                `null` while the game doc is still loading: rendering an OFF switch
                for a setting that is actually on would invite a flip that turns it
                off. */}
            {autoStartLate !== null && (
              <label className="mt-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[--rp-fire]"
                  checked={autoStartLate}
                  disabled={busy}
                  onChange={(e) => { void toggleAutoStartLate(e.target.checked); }}
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-[--ink-1]">{rc.autoStartToggleLabel}</span>
                  <span className="block text-[12px] leading-snug text-[--ink-3]">{rc.autoStartToggleHelp}</span>
                </span>
              </label>
            )}
          </PanelShell>
        );

      // Live team map — where every team is right now, fed by GPS pings.
      case 'liveMap':
        return (
          <PanelShell panel="liveMap">
            <LiveTeamMap ownerUid={ownerUid} gameId={gameId!} runId={runId!} teams={teams} className="h-80" onTeamClick={openTeamPage}
              followed={follow.list} mineOnly={follow.mineOnly} />
          </PanelShell>
        );

      case 'teams':
        return (
          <PanelShell
            panel="teams"
            /* The count answers the organizer's actual mid-event question
               before they read a single row. Absent when nobody is flagged, so
               a clean run stays visually clean. */
            badge={attentionCount > 0 ? <Badge color="gold">{rc.attentionCount({ n: attentionCount })}</Badge> : undefined}
          >
            {/* Live-stream resilience: a failed teams poll keeps the last-known
                rows below and only marks the board out of date. Unobtrusive,
                role="status", never gates or disables anything. */}
            {isTeamsStale(lastTeamsSyncAt, nowMs, teamsStale) && (
              <p role="status" className="text-[13px] text-ink-amber mb-2 px-1">
                {rc.teamsReconnecting}
                {(() => {
                  const secs = secondsSinceSync(lastTeamsSyncAt, nowMs);
                  return secs != null ? ` · ${rc.lastUpdatedAgo({ seconds: secs })}` : '';
                })()}
              </p>
            )}
            {teams.length > 0 && (teams.length > 6 || teamSearchOpen || teamQuery || teamFilter !== 'all') && (
              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={teamSearchRef}
                    type="search"
                    value={teamQuery}
                    onChange={(e) => setTeamQuery(e.target.value)}
                    placeholder={rc.teamSearchPlaceholder}
                    aria-label={rc.teamSearchPlaceholder}
                    dir="auto"
                    className="flex-1 min-w-[12rem] min-h-[44px] rounded-lg border border-[--rp-border] bg-[--surface-0] px-3 text-sm text-[--ink-1]"
                  />
                  <select
                    value={teamSort}
                    onChange={(e) => setTeamSort(e.target.value as TeamSort)}
                    aria-label={rc.teamSortLabel}
                    className="min-h-[44px] rounded-lg border border-[--rp-border] bg-[--surface-0] px-2 text-sm text-[--ink-1]"
                  >
                    <option value="rank">{rc.teamSortRank}</option>
                    <option value="name">{rc.teamSortName}</option>
                    <option value="activity">{rc.teamSortActivity}</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={rc.teamFilterLabel}>
                  {(['all', 'attention', 'review', 'notStarted', 'finished'] as const).map((f) => (
                    <button key={f} type="button" onClick={() => setTeamFilter(f)} aria-pressed={teamFilter === f}
                      className={`min-h-[36px] rounded-full border px-3 text-[13px] font-semibold ${teamFilter === f
                        ? 'border-rp-fire bg-rp-fire/10 text-ink-fire' : 'border-[--rp-border] text-[--ink-2] hover:bg-[--surface-2]'}`}>
                      {rc.teamFilter[f]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {lastTeamsSyncAt == null && !teamsStale && teams.length === 0 ? (
              // Not loaded yet is not "no teams" (overnight 2026-09-29, same fix as the signal strip).
              <Spinner label={t.runConsole.loadingTeams} />
            ) : teams.length === 0 ? (
              // creator-activation-funnel: a live, loaded, empty lobby is a waiting state with a job.
              isLobbyWaiting({ status: runStatus, teamCount: 0, teamsLoaded: lastTeamsSyncAt != null || teamsStale })
                ? <LobbyWaiting accessCode={activeRun.accessCode} gameId={gameId!} runId={runId!} />
                : <PanelEmpty panel="teams" />
            ) : (() => {
              const rankIndex = new Map((activeRun.leaderboard?.rankings ?? []).map((r, i) => [r.teamId, i + 1]));
              const removedCount = teams.filter((tm) => tm.removed === true).length;
              const listedTeams = showRemovedTeams ? teams : teams.filter((tm) => tm.removed !== true);
              const removedToggle = removedCount > 0 && (
                <button type="button" className="text-[13px] underline text-[--ink-3] hover:text-ink-fire min-h-[44px] px-1"
                  aria-pressed={showRemovedTeams}
                  onClick={() => setShowRemovedTeams((v) => !v)}>
                  {showRemovedTeams ? rc.removedTeamsHide : rc.removedTeamsShow({ n: removedCount })}
                </button>
              );
              const shownTeams = searchTeams(listedTeams, {
                query: teamQuery,
                filter: teamFilter,
                sort: teamSort,
                needsAttention: (id) => { const lv = attentionById.get(id)?.level; return !!lv && lv !== 'ok'; },
                rankOf: (id) => rankIndex.get(id) ?? null,
                locale: lang,
              });
              // followed-teams: my teams first; "mine only" shows just them.
              const shownTeamsRaw = shownTeams;
              const shownTeamsMine = sortFollowedFirst(
                follow.mineOnly ? shownTeamsRaw.filter((tm) => follow.isFollowed(tm.id)) : shownTeamsRaw, follow.list);
              if (shownTeamsMine.length === 0) {
                return (
                  <>
                    <p role="status" className="text-sm text-[--ink-3] px-1">
                      {rc.teamSearchNoMatch}{' '}
                      <button type="button" className="underline text-ink-fire min-h-[44px]"
                        onClick={() => { setTeamQuery(''); setTeamFilter('all'); follow.setMineOnly(false); }}>{rc.teamSearchClear}</button>
                    </p>
                    {removedToggle}
                  </>
                );
              }
              return (
              <div className="space-y-2">
                {follow.mineOnly && (
                  <p role="status" className="text-[13px] text-[--ink-2] px-1" data-testid="follow-mine-note">
                    <Icon name="star" className="w-3.5 h-3.5 inline-block align-text-bottom fill-current text-[#4f46e5]" /> {rc.follow.mineOnlyOn}{' '}
                    <button type="button" className="underline text-ink-fire min-h-[44px]" onClick={() => follow.setMineOnly(false)}>{rc.follow.showAll}</button>
                  </p>
                )}
                {shownTeamsMine.length !== listedTeams.length && (
                  <p className="text-[13px] text-[--ink-3] px-1">{rc.teamSearchCount({ shown: shownTeamsMine.length, total: listedTeams.length })}</p>
                )}
                {shownTeamsMine.map((team) => (
                  <div key={team.id} className="flex flex-wrap items-center gap-3 p-2 rounded-lg bg-[--surface-2]">
                    <button type="button" onClick={() => toggleFollow(team.id)} aria-pressed={follow.isFollowed(team.id)}
                      data-testid="follow-star"
                      aria-label={follow.isFollowed(team.id) ? rc.follow.unfollowAria({ team: team.displayName }) : rc.follow.followAria({ team: team.displayName })}
                      title={follow.isFollowed(team.id) ? rc.follow.unfollowAria({ team: team.displayName }) : rc.follow.followAria({ team: team.displayName })}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[--surface-1] text-2xl ${follow.isFollowed(team.id) ? 'text-[#4f46e5]' : 'text-[--ink-3]'}`}>
                      <Icon name="star" className={follow.isFollowed(team.id) ? 'w-6 h-6 fill-current' : 'w-6 h-6'} />
                    </button>
                    <div className="flex-1 min-w-[10rem]">
                      {/* team-dossier-and-search: the name opens everything about the team. */}
                      <button type="button" onClick={() => openTeamPage(team.id)}
                        aria-label={rc.openTeamAria({ team: team.displayName })}
                        className="text-start text-sm font-semibold text-[--ink-1] underline decoration-dotted underline-offset-4 hover:text-ink-fire min-h-[44px]">
                        {team.teamNumber ? <span className="me-1.5 inline-block rounded-full bg-[--surface-1] px-2 font-mono text-[13px]">{team.teamNumber}</span> : null}
                        <span dir="auto">{team.displayName}</span>
                        {team.ready && !team.launched ? <span className="ms-1.5 text-[13px] font-bold text-[#15803D]">{rc.teamReadyChip}</span> : null}
                      </button>
                      <div className="text-[13px] text-[--ink-3]">
                        {team.removed === true && <span className="font-semibold text-ink-alert">{rc.teamRemovedBadge}{' · '}</span>}
                        {team.held === true && team.removed !== true && <span className="font-semibold text-ink-amber">{rc.teamPausedBadge}{' · '}</span>}
                        {team.finished
                          ? rc.teamStatusFinished
                          : !team.launched
                            ? rc.teamStatusWaiting
                            : team.activeStageOrder != null
                              ? rc.teamStageLabel({ n: team.activeStageOrder + 1 })
                              : rc.teamStatusBetween}
                        {' · '}{rc.stageDone({ n: team.completedStages })}
                      </div>
                      {team.outOfBounds && (
                        <div className="mt-1 text-[13px] text-ink-amber">{rc.outOfBoundsBadge}</div>
                      )}
                      {/* Held-team visibility (change: held-team-visibility).
                          `startTeams` reports how MANY teams it held back; a count
                          with no names is not actionable with a dozen teams milling
                          around. Its own line rather than an attention reason: this
                          is not a temporal signal, and it applies to unlaunched
                          teams, which the attention classifier suppresses by design. */}
                      {team.heldForConsent && (
                        <div className="mt-1 text-[13px] text-ink-amber">{rc.heldForConsentBadge}</div>
                      )}
                      {/* station-wait-clock: every station open to this team is full. route-after-waits: or the
                          one station the organizer sent it to "after this mission" is, and the badge names it. */}
                      {!!team.waitingForStationSince && !team.finished && (
                        <div className="mt-1 text-[13px] text-ink-amber">
                          {team.queuedRouteTaskId && taskTitles.get(team.queuedRouteTaskId)
                            ? rc.waitingForRoutedStationBadge({ title: taskTitles.get(team.queuedRouteTaskId) ?? '' })
                            : rc.waitingForStationBadge}
                        </div>
                      )}
                      {!!team.queuedRouteTaskId && !!taskTitles.get(team.queuedRouteTaskId) && !team.waitingForStationSince && !team.finished && (
                        <div className="mt-1 text-[13px] text-[--ink-3]" dir="auto">{rc.queuedRouteBadge({ title: taskTitles.get(team.queuedRouteTaskId) ?? '' })}</div>
                      )}
                      {/* One badge, carrying the REASON: "needs attention" with
                          no cause is a puzzle, not a signal. Suppressed when the
                          safe-zone latch is the only reason, because that already
                          has its own line and its own rescue button on this row. */}
                      {(() => {
                        const at = attentionById.get(team.id);
                        if (!at || at.level === 'ok') return null;
                        if (at.reasons.length === 1 && at.reasons[0] === 'outOfBounds') return null;
                        return (
                          <div className="mt-1">
                            <Badge color={at.level === 'stuck' ? 'red' : 'gold'}>
                              {[
                                at.level === 'stuck' ? rc.attentionStuck : rc.attentionWatch,
                                ...at.reasons.map((r) => attentionReasonLabel[r]),
                              ].join(' · ')}
                            </Badge>
                          </div>
                        );
                      })()}
                    </div>
                    {/* Ranked score from the leaderboard snapshot — identical to
                        the live-standings panel + TV. Falls back to the raw earned
                        tally only until the first snapshot exists for this activeRun. */}
                    <div className="text-ink-fire font-mono font-semibold">
                      {rankedScoreById.get(team.id) ?? team.score}
                    </div>
                    {/* WHICH control sits on the row and which goes behind the
                        overflow is a pure decision (teamRowActions), not a
                        rendering accident: the row had grown to four buttons and
                        was unusable on the phone an organizer actually holds
                        (change: run-console-clarity). */}
                    {(() => {
                      const at = attentionById.get(team.id) ?? { level: 'ok' as const, reasons: [] };
                      const rowActions = teamRowActions(team, at);
                      const render = (id: RunActionId) => {
                        const props = {
                          clearTeamOutOfBounds: {
                            label: rc.letBackIn,
                            aria: rc.letBackInAria({ team: team.displayName }),
                            run: () => void letBackInAction.run(team),
                            disabled: letBackInAction.isBusy(team.id),
                          },
                          skipTask: {
                            label: rc.skipTask,
                            aria: rc.skipTaskAria({ team: team.displayName }),
                            run: () => void skipTeamTask(team),
                            disabled: false,
                          },
                          skipStage: {
                            label: rc.skipStage,
                            aria: rc.skipStageAria({ team: team.displayName }),
                            run: () => void skipTeamStage(team),
                            disabled: false,
                          },
                          sendBack: {
                            label: rc.sendBack,
                            aria: rc.sendBackAria({ team: team.displayName }),
                            run: () => setSendBackFor(team),
                            disabled: false,
                          },
                          adjustTeamScore: {
                            label: rc.adjustScore,
                            aria: rc.adjustScoreAria({ team: team.displayName }),
                            run: () => void adjustScore(team),
                            disabled: false,
                          },
                          startTeam: {
                            label: rc.startTeam,
                            aria: rc.startTeamAria({ team: team.displayName }),
                            run: () => void startOneTeam(team),
                            disabled: false,
                          },
                          holdTeam: {
                            label: rc.holdTeam,
                            aria: rc.holdTeamAria({ team: team.displayName }),
                            run: () => void holdOneTeam(team),
                            disabled: false,
                          },
                          resumeTeam: {
                            label: rc.resumeTeam,
                            aria: rc.resumeTeamAria({ team: team.displayName }),
                            run: () => void resumeOneTeam(team),
                            disabled: false,
                          },
                          removeTeam: {
                            label: rc.removeTeam,
                            aria: rc.removeTeamAria({ team: team.displayName }),
                            run: () => void removeOneTeam(team),
                            disabled: false,
                          },
                          restoreTeam: {
                            label: rc.restoreTeam,
                            aria: rc.restoreTeamAria({ team: team.displayName }),
                            run: () => void restoreOneTeam(team),
                            disabled: false,
                          },
                          renameTeam: {
                            label: rc.renameTeam,
                            aria: rc.renameTeamAria({ team: team.displayName }),
                            run: () => void renameOneTeam(team),
                            disabled: false,
                          },
                          routeTeam: {
                            label: rc.routeTeam,
                            aria: rc.routeTeamAria({ team: team.displayName }),
                            run: () => setRouteFor(team),
                            disabled: false,
                          },
                        }[id as 'clearTeamOutOfBounds' | 'skipTask' | 'skipStage' | 'sendBack' | 'adjustTeamScore'
                          | 'startTeam' | 'holdTeam' | 'resumeTeam' | 'removeTeam' | 'restoreTeam' | 'routeTeam' | 'renameTeam'];
                        return (
                          <Button
                            key={id}
                            variant={runActionVariant(id)}
                            className="min-h-0 px-2.5 py-1 text-[13px] rounded-lg"
                            aria-label={props.aria}
                            disabled={props.disabled}
                            onClick={props.run}
                          >
                            {props.label}
                          </Button>
                        );
                      };
                      return (
                        <div className="flex items-center gap-1.5">
                          {/* At most ONE control is ever immediate, and which one
                              is `teamRowActions`' call: the safety release for a
                              held team, otherwise the per-task skip for a team the
                              attention verdict flags as stuck. Everything else is
                              behind the menu. */}
                          {rowActions.inline.map((id) => render(id))}
                          {/* run-console-simplify D4: no ⋯ on the row. Every other action lives on
                              the team page, grouped; this opens it (so does the team's name). */}
                          <Button
                            variant="subtle"
                            className="min-h-0 px-2.5 py-1 text-[13px] rounded-lg"
                            aria-label={rc.moreActionsAria({ team: team.displayName })}
                            onClick={() => openTeamPage(team.id)}
                          >
                            {rc.moreActions}
                          </Button>
                        </div>
                      );
                    })()}
                  </div>
                ))}
                {removedToggle}
              </div>
              );
            })()}
          </PanelShell>
        );

      case 'liveStandings':
        return (
          <PanelShell
            panel="liveStandings"
            badge={(
              <Badge color={activeRun.leaderboard!.published ? 'green' : 'zinc'}>
                {activeRun.leaderboard!.published ? rc.standingsVisibleToTeams : rc.standingsHiddenFromTeams}
              </Badge>
            )}
            /* This used to be a raw <button> whose LABEL WAS ITS CURRENT STATE:
               no verb, no aria-pressed, no confirm, and one click from showing
               live standings to every player (change: run-console-clarity). */
            actions={(
              <Button
                variant={runActionVariant('publishStandings')}
                className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
                aria-pressed={activeRun.leaderboard!.published}
                disabled={busy}
                onClick={() => refreshStandings(!activeRun.leaderboard!.published)}
              >
                {activeRun.leaderboard!.published ? rc.standingsHideAction : rc.standingsPublishAction}
              </Button>
            )}
          >
            {/* Show ALL teams — at 20 teams a slice(0,12) hid ranks 13-20 mid-activeRun. */}
            <div className="space-y-1">
              {activeRun.leaderboard!.rankings.map((r) => (
                <div key={r.teamId} className="flex items-center gap-3 text-sm">
                  <span className="w-6 text-[--ink-3]">{r.rank}</span>
                  <span dir="auto" className="flex-1 text-[--ink-2]">{r.teamName}</span>
                  <span className="text-[13px] text-[--ink-3]">{rc.stageDone({ n: r.completedStages })}</span>
                  {/* fair-final-score: the published speed bonus is shown, never folded in silently. */}
                  {(r.speedBonus ?? 0) > 0 && <span className="text-[12px] text-[--ink-3]">{rc.scoreWithSpeed({ points: r.points ?? r.score, bonus: r.speedBonus ?? 0 })}</span>}
                  <span className="text-ink-fire font-mono">{r.score}</span>
                </div>
              ))}
            </div>
            <div className="text-[13px] text-[--ink-3] mt-2">
              {rc.organizerOnlyUpdated({ time: new Date(activeRun.leaderboard!.updatedAt).toLocaleTimeString() })}
            </div>
          </PanelShell>
        );

      // The organizer ALWAYS sees the final standings (this reads the run doc
      // directly); `published` only controls the participant surfaces — with
      // manual reveal on, finalizeRun leaves the board unpublished and this
      // button is how the host reveals it.
      case 'finalStandings':
        return (
          <PanelShell
            panel="finalStandings"
            badge={activeRun.leaderboard!.published
              ? <Badge color="green">{rc.standingsVisibleToTeams}</Badge>
              : <Badge color="gold">{rc.standingsHiddenFromTeams}</Badge>}
            actions={!activeRun.leaderboard!.published ? (
              <Button
                variant={runActionVariant('revealStandings')}
                className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
                disabled={busy}
                onClick={() => void revealStandings()}
              >
                {rc.revealStandings}
              </Button>
            ) : undefined}
          >
            {!activeRun.leaderboard!.published && (
              <div className="text-[13px] text-ink-amber mb-3">{rc.standingsHiddenUntilReveal}</div>
            )}
            <div className="space-y-1">
              {activeRun.leaderboard!.rankings.map((r) => (
                <div key={r.teamId} className="flex items-center gap-3 text-sm">
                  <span className="w-6 text-[--ink-3]">{r.rank}</span>
                  <span dir="auto" className="flex-1 text-[--ink-2]">{r.teamName}</span>
                  {(r.speedBonus ?? 0) > 0 && <span className="text-[12px] text-[--ink-3]">{rc.scoreWithSpeed({ points: r.points ?? r.score, bonus: r.speedBonus ?? 0 })}</span>}
                  <span className="text-ink-fire font-mono">{r.score}</span>
                </div>
              ))}
            </div>
          </PanelShell>
        );

      case 'hotZone': return <HotZonePanel ctx={ctx} hotZone={activeRun.hotZone ?? null} gameAnchors={gameAnchors} />;
      case 'inbox': {
        // run-console-simplify: "עכשיו", everything waiting for the organizer in ONE list, urgent first,
        // then the oldest (lib/runConsoleInbox.ts). Every row has one action; most open the team page,
        // where every action for that team now lives.
        const nameOf = (id: string) => teams.find((tm) => tm.id === id)?.displayName ?? id;
        const items = buildInbox({
          nowMs: reviewNow,
          alerts: alerts.map((a) => ({ id: a.id, teamId: a.teamId, teamName: nameOf(a.teamId), createdAt: a.createdAt,
            kind: /bounds/i.test(a.type) ? 'outOfBounds' as const : 'sos' as const })),
          pending: photoQueues.pending,
          flashPending: recentFlashes.flatMap((f) => Object.entries(flashClaims[f.id] ?? {})
            .filter(([, c]) => c?.status === 'submitted')
            .map(([teamId, c]) => ({ flashId: f.id, teamId, teamName: nameOf(teamId), title: f.title, submittedAt: c.submittedAt ?? c.at }))),
          unreadChats: chatThreads
            .filter((th) => countUnreadChatMessages(th.messages, chatMarkerFor(th.teamId), ownerUid) > 0)
            .map((th) => ({ teamId: th.teamId, teamName: nameOf(th.teamId), lastAt: th.messages[th.messages.length - 1]?.at })),
          stuck: teams.filter((tm) => attentionById.get(tm.id)?.level === 'stuck' && tm.removed !== true)
            .map((tm) => ({ teamId: tm.id, teamName: tm.displayName, since: tm.updatedAt ?? undefined })),
          waiting: teams.filter((tm) => tm.launched === false && tm.removed !== true)
            .map((tm) => ({ teamId: tm.id, teamName: tm.displayName, joinedAt: tm.joinedAt ?? undefined })),
        });
        const shownItems = prioritizeFollowed(items, follow.list, follow.mineOnly);
        const ib = rc.inbox;
        const fmtAge = (ms: number) => {
          const age = inboxAge(ms);
          return age.kind === 'clock' ? age.text : age.kind === 'hours' ? ib.hours({ n: age.n }) : ib.days({ n: age.n });
        };
        return (
          <PanelShell panel="inbox">
            <FollowedStrip cards={buildFollowedCards(reviewNow)} mineOnly={follow.mineOnly} onMineOnly={follow.setMineOnly} onOpen={openTeamPage}
              picker={(() => {
                const active = teams.filter((tm) => tm.removed !== true);
                return {
                  teams: searchTeams(active, { query: pickQuery, sort: 'name', locale: lang })
                    .map((tm) => ({ id: tm.id, name: tm.displayName, followed: follow.isFollowed(tm.id) })),
                  total: active.length,
                  query: pickQuery,
                  onQuery: setPickQuery,
                  onToggle: toggleFollow,
                };
              })()} />
            {shownItems.length === 0 ? (
              <p className="text-sm text-[--ink-3]" role="status" data-testid="inbox-empty">{rc.panel.inbox.empty}</p>
            ) : (
              <ul className="space-y-2" data-testid="inbox-list">
                {shownItems.map((it) => {
                  const row = teams.find((tm) => tm.id === it.teamId);
                  // Where the row goes is pure (inboxRowAction): an SOS to the alerts panel, not to a
                  // team page that cannot acknowledge it.
                  const to = inboxRowAction(it.kind);
                  const action = 'startTeam' in to
                    ? (row ? { label: rc.startTeam, run: () => void startOneTeam(row) } : null)
                    : 'panel' in to
                      ? { label: ib.open, run: () => goToPanel(to.panel) }
                    : it.teamId ? { label: ib.open, run: () => openTeamPage(it.teamId!) } : null;
                  return (
                    <li key={it.key} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${
                      it.severity === 'urgent' ? 'border-rp-alert bg-rp-alert/5' : 'border-[--rp-border] bg-[--surface-2]'}`}>
                      <Icon name={INBOX_ICON[it.kind]} className={`w-5 h-5 shrink-0 ${it.severity === 'urgent' ? 'text-ink-alert' : 'text-[--ink-3]'}`} />
                      <span dir="auto" className="flex-1 min-w-[10rem] text-sm text-[--ink-1]">
                        <span className="font-semibold">{it.teamName ?? ''}</span>{it.teamName ? ' · ' : ''}{ib.kind[it.kind]}
                        {it.taskId ? <span className="text-[--ink-3]"> · {taskTitles.get(it.taskId) ?? it.taskId}</span> : null}
                        {it.flashTitle ? <span className="text-[--ink-3]"> · {it.flashTitle}</span> : null}
                      </span>
                      <span className={`text-[13px] font-mono ${it.severity === 'urgent' ? 'text-ink-alert font-bold' : 'text-[--ink-3]'}`}>{fmtAge(it.ageMs)}</span>
                      {action && (
                        <Button className="min-h-0 px-3 py-1.5 text-xs rounded-lg" variant={it.severity === 'urgent' ? 'primary' : 'ghost'} onClick={action.run}>
                          {action.label}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelShell>
        );
      }
      case 'flashMission': return <FlashMissionCard ctx={ctx} teams={teams} claimsByFlash={flashClaims} />;
      case 'trackables': return <TrackablesConsole ownerUid={ownerUid} gameId={gameId!} runId={runId!} teams={teams} />;
      case 'zones': return <ZonesConsole ownerUid={ownerUid} gameId={gameId!} runId={runId!} gameAnchors={gameAnchors} />;
      case 'taskAvailability':
        return <TaskAvailabilityConsole ctx={ctx} overrides={activeRun.taskStatusOverrides} />;

      case 'photoReview':
        return (
          <PhotoReviewConsole
            ctx={ctx}
            pending={photoQueues.pending}
            reviewed={photoQueues.reviewed}
            pendingCount={photoQueues.pendingCount}
            loadError={photoLoadError}
            taskTitles={taskTitles}
            finishedTeamIds={finishedTeamIds}
            onReviewed={() => { void loadTeams(); }}
          />
        );
      case 'feed': return <FeedConsole ownerUid={ownerUid} gameId={gameId!} runId={runId!} items={feedItems} />;
      case 'mediaGallery': return <RunMediaGalleryConsole rows={mediaGalleryRows} taskTitles={taskTitles} onOpenMoments={() => setMoments(true)} />;
      case 'chat':
        return (
          <ChatConsole
            ctx={ctx}
            teams={teams}
            threads={chatThreads}
            selfUid={ownerUid}
            markerFor={chatMarkerFor}
            onRead={markChatRead}
            focus={chatFocus}
          />
        );
      case 'staffChannel':
        return <StaffChannelConsole ctx={ctx} selfUid={ownerUid} />;

      case 'shareScreens':
        return (
          <ShareScreens
            accessCode={activeRun.accessCode}
            ctx={ctx}
            status={finished ? 'finished' : 'live'}
            // The card warns "copying this publishes the standings" — so it has to
            // know they are already published, or it cries wolf for the rest of the
            // run (change: post-review-fixes B). Same flag the publish toggle above
            // renders from, and the same one ensureBoardPublished already no-ops on.
            published={!!activeRun.leaderboard?.published}
            hasStaffPin={!!staffPin || staffPanelWanted || hasStaffCodes}
            onShareBoard={ensureBoardPublished}
          />
        );
      case 'staffInvite': return (
        <StaffInviteCard ctx={ctx}>
          <StaffCodesPanel
            ctx={ctx}
            defaultCapabilities={staffDefaultCaps}
            startCreating={staffPanelWanted && !staffPin}
            onCreated={(pin) => setStaffPin(pin)}
          />
        </StaffInviteCard>
      );

      case 'runSummary': return (
        <RunSummaryPanel
          accessCode={activeRun.accessCode}
          // Per-player report (change: post-run-player-report). The summary panel
          // is an AGGREGATE — standings, completion rate, a feedback digest — and
          // the question it always raised next was "what did THIS player actually
          // answer?". That lives on its own route, which unlike this console is
          // still reachable once the run is over and the console is closed.
          reportHref={`/report/${gameId}/${runId}`}
        />
      );
      case 'analytics': return <AnalyticsPanel accessCode={activeRun.accessCode} gameId={gameId ?? ''} runId={runId ?? ''} />;
      case 'heatmap': return <HeatmapPanel accessCode={activeRun.accessCode} />;
      case 'feedback': return <FeedbackPanel gameId={gameId} runId={runId} />;
      case 'survey': return <SurveyResultsPanel results={surveyResults} loading={surveyLoading} loadError={surveyError} onRefresh={loadSurvey} />;

      // The primary zone is rendered inline below, never through this switch.
      default: return null;
    }
  }

  return (
    // pb-24 below lg: room for the fixed bottom tab bar (ConsoleTabs), so the end-of-run
    // row and the last panel never hide underneath it.
    <div className="space-y-4 pb-24 lg:pb-0">
      {/* An open SOS is drawn above everything, the join hero included. */}
      {pinnedSplit.aboveHero.map((p) => (
        <div key={p} ref={(el) => { pinnedPanelRefs.current[p] = el; }}
          className={flashedPanel === p ? 'rounded-2xl ring-2 ring-rp-alert ring-offset-2 ring-offset-[--surface-0]' : undefined}>
          {renderPanel(p)}
        </div>
      ))}
      {/* Header: the run on one side, the join code as the hero on the other (a phone stacks them). */}
      {/* DOM order is title, hero, the rest: a phone reads the code right under the title,
          a computer puts the hero beside both rows. */}
      <div className="grid gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:items-start">
      <div className="min-w-0 flex flex-wrap items-start justify-between gap-3 lg:col-start-1 lg:row-start-1">
        <div>
          <h1 dir="auto" className="font-brand text-2xl font-extrabold tracking-tight text-[--ink-1]">{gameTitle || rc.liveRun}</h1>
          {gameTitle && (
            <div className="text-[13px] font-semibold uppercase tracking-wider text-[--ink-3] mt-0.5">{rc.liveRun}</div>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <Badge color={finished ? 'zinc' : 'green'}>
              {run.status === 'draft' ? rc.statusDraft
                : run.status === 'finished' ? rc.statusFinished
                : rc.statusLive}
            </Badge>
            {run.billingType && (
              <span className="inline-flex items-center gap-1">
                <Badge color={run.billingType === 'test' ? 'gold' : run.billingType === 'pro' ? 'green' : run.billingType === 'credit' ? 'cyan' : 'zinc'}>
                  {run.billingType === 'test' ? rc.testRun
                    : run.billingType === 'free' ? rc.freeRun
                    : run.billingType === 'pro' ? rc.proRun
                    : rc.creditRun}
                </Badge>
                {/* The four billing chips used to sit beside the status with
                    nothing anywhere explaining what they mean. */}
                <RichTooltip concept="runBilling" />
              </span>
            )}
            <span className="text-[--ink-3] text-sm">
              {rc.participants({ n: run.participantCount ?? teams.length, max: String(run.maxParticipants ?? '∞') })}
            </span>
          </div>
        </div>
        {/* Prints (issue 44): the host sheet with this run's join code and staff codes, the station QR
            cards and the join sign, one visible button in the header instead of the last card of
            "sharing and staff". */}
        {gameId && runId && !heroShown && (
          <Button variant="ghost" onClick={() => nav(printsUrl(gameId, runId))} data-testid="console-prints" className="border border-[--rp-border]">
            <span className="inline-flex items-center gap-2"><Icon name="printer" className="w-4 h-4" aria-hidden />{t.hostSheet.printsButton}</span>
          </Button>
        )}
      </div>
      {heroShown && (
        <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <JoinHero accessCode={activeRun.accessCode} teamCount={teams.length} primary={primaryAction === 'shareJoin'}
            gameId={gameId!} runId={runId!} onPrints={() => nav(printsUrl(gameId!, runId!))} printsLabel={t.hostSheet.printsButton} />
        </div>
      )}
      {/* Signals, shortcuts and the sound line sit in the run's own column, beside the hero
          on a computer, so the top of the console is one band instead of five rows. */}
      <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-2">
        {/* ── THE CALL TO END ────────────────────────────────────────────────────
            Ahiya, 30.10: hosts do not end their runs. Once the teams are done, ending is the reveal,
            not a risk, so it moves to the top and says what it gives (lib/endRunCall.ts). */}
        {endCall !== 'none' && (
          <div data-testid="end-run-call" className={`rounded-2xl p-4 sm:p-5 flex flex-wrap items-center gap-4 ${endCall === 'ready'
            ? 'bg-gradient-to-l from-rp-fire to-rp-amber text-white shadow-lg shadow-rp-fire/30'
            : 'border-2 border-rp-fire/40 bg-rp-fire/8'}`}>
            <Icon name="trophy" className={`w-9 h-9 shrink-0 ${endCall === 'ready' ? 'text-white' : 'text-ink-fire'}`} aria-hidden />
            <div className="flex-1 min-w-[14rem]">
              <div className={`text-[17px] font-extrabold leading-snug ${endCall === 'ready' ? 'text-white' : 'text-[--ink-1]'}`}>
                {endCall === 'ready' ? rc.endCallReady : rc.endCallMostly({ n: finishedCount, total: startedCount })}
              </div>
              <p className={`text-[14px] mt-1 leading-snug ${endCall === 'ready' ? 'text-white/90' : 'text-[--ink-2]'}`}>{rc.endCallSub}</p>
            </div>
            <button type="button" disabled={busy} onClick={finalize}
              className={`min-h-[48px] px-6 rounded-2xl text-[16px] font-extrabold transition-transform active:scale-95 disabled:opacity-60 ${endCall === 'ready'
                ? 'bg-white text-ink-fire shadow-md'
                : 'bg-gradient-to-l from-rp-fire to-rp-amber text-white shadow-md shadow-rp-fire/30'}`}>
              {rc.endCallCta}
            </button>
          </div>
        )}
        {signals.length > 0 && (
          <nav aria-label={rc.signalsTitle} className="flex flex-wrap items-center gap-2">
            {/* A raised SOS already gets an audio cue + a tab title flash, but the
                on screen strip said nothing to a screen reader. This companion
                region announces the single most urgent signal politely, so a screen
                reader operator hears it without the whole strip being read on every
                recompute (change: run-console-hardening, item 6). */}
            <p className="sr-only" role="status" aria-live="polite">
              {criticalSignal ? signalLabel(criticalSignal) : ''}
            </p>
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[--ink-3]">{rc.signalsTitle}</span>
            {signals.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goToPanel(s.panel)}
                aria-label={rc.goToSignal({ label: signalLabel(s) })}
                title={rc.goToSignal({ label: signalLabel(s) })}
                className={`inline-flex items-center gap-1 cursor-pointer rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors ${
                  s.severity === 'critical'
                    ? 'border-rp-alert/40 bg-rp-alert/10 text-ink-alert hover:bg-rp-alert/20'
                    : s.severity === 'warn'
                      ? 'border-rp-amber/40 bg-rp-amber/10 text-ink-amber hover:bg-rp-amber/20'
                      : 'border-[--rp-border] bg-[--surface-2] text-[--ink-2] hover:bg-[--surface-0]'
                }`}
              >
                <span>{signalLabel(s)}</span>
                {/* Marks the chip as a jump target, not a read only badge. Flips with
                    the reading direction so it always points "onward". */}
                <span aria-hidden="true" className="rtl:-scale-x-100">›</span>
              </button>
            ))}
          </nav>
        )}

        {/* ── QUICK ACTIONS (change: quick-dial-and-actions) ───────────────────────
            The organizer's own shortcuts. Every id maps to a handler the console
            already has; nothing here is new behaviour, only a shorter way to it. */}
        {!finished && (
          <QuickActionsBar
            uid={user?.uid ?? null}
            teams={teams}
            handlers={{
              available: (id) => {
                if (id === 'callContact') return !!(activeRun.contacts ?? []).find((c) => toTelHref(c.phone));
                if (id === 'broadcast') return sections.some((sec) => sec.id === 'gameMechanics');
                if (id === 'photoQueue') return sections.some((sec) => sec.id === 'moderation');
                return true;
              },
              run: (id) => {
                if (id === 'broadcast') openSection('gameMechanics');
                else if (id === 'photoQueue') openSection('moderation');
                else if (id === 'startTeams') void startAll();
                else if (id === 'refreshStandings') void refreshStandings();
                else if (id === 'callContact') {
                  const href = toTelHref((activeRun.contacts ?? []).find((c) => toTelHref(c.phone))?.phone);
                  if (href) window.location.href = href;
                }
              },
              runWithTeam: (id, teamId) => {
                const row = teams.find((tm) => tm.id === teamId);
                if (!row) return;
                if (id === 'adjustScore') void adjustScore(row);
                else if (id === 'findTeam') openTeamPage(teamId);
              },
            }}
          />
        )}

        {/* ── Sound and the review-wait alarm (change: review-wait-alarm) ─────────────
            Above the tabs, so it is on screen in EVERY section. */}
        {soundState === 'locked' && runLive && (
          <button type="button" onClick={enableSound} data-testid="enable-sound"
            className="inline-flex items-center gap-2 min-h-[44px] rounded-lg px-2 text-[13px] text-[--ink-2] hover:bg-[--surface-2] hover:text-[--ink-1]">
            <Icon name="speakerOff" className="w-4 h-4 shrink-0" aria-hidden />
            <span>{t.runConsole.soundsOffLine}</span>
            <span className="font-semibold text-ink-fire">{t.runConsole.soundsOnAction}</span>
          </button>
        )}
      </div>
      </div>

      {/* ── WHAT NEEDS YOU RIGHT NOW ────────────────────────────────────────────
          One chip row, decided entirely by `buildRunSignals`, sitting under the
          header so it is visible whatever section the rail is showing. Urgency
          used to be computed on every render and then rendered ONLY inside the
          teams panel, so the console could say "6 teams" while three of them
          were stuck and a queue that was BLOCKING players sat off screen. A
          quiet run produces no signals and this renders nothing at all. */}
      {arrivalPhotos.length > 0 && (
        <section aria-labelledby="arrival-photos-title" data-testid="arrival-photos"
          className="rounded-2xl border-2 border-[#7C3AED]/30 bg-[#7C3AED]/[0.05] p-3 space-y-2">
          <h2 id="arrival-photos-title" className="text-sm font-black text-[#5B21B6]">{rc.arrivalPhotos.title({ n: arrivalPhotos.length })}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {arrivalPhotos.map((r) => {
              const row = teams.find((tm) => tm.id === r.teamId);
              return (
                <li key={`${r.teamId}:${r.taskId}`} className="flex items-center gap-3 rounded-xl bg-[--surface-0] border border-[--rp-border] p-2">
                  <a href={r.url} target="_blank" rel="noreferrer" className="shrink-0" aria-label={rc.arrivalPhotos.open({ team: r.teamName })}>
                    <img src={r.url} alt={rc.arrivalPhotos.alt({ team: r.teamName })} className="w-20 h-20 rounded-lg object-cover bg-[--surface-2]" />
                  </a>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[--ink-1] truncate" dir="auto">{r.teamName}</p>
                    <p className="text-[13px] text-[--ink-2] truncate" dir="auto">{taskTitles.get(r.taskId) ?? ''}</p>
                    {row && (
                      <button type="button" onClick={() => void letTeamIn(row, r.taskId)} data-testid="arrival-photo-let-in"
                        className="mt-1 min-h-[40px] rounded-lg bg-[#7C3AED] px-3 text-[13px] font-black text-white">
                        {rc.arrivalPhotos.letIn}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {reviewAlarm.level === 'alarm' && reviewAlarm.oldest && (() => {
        const [alarmTeamId, alarmTaskId] = reviewAlarm.oldest.key.split(':');
        const alarmTeam = teams.find((tm) => tm.id === alarmTeamId)?.displayName ?? alarmTeamId;
        const secs = Math.floor(reviewAlarm.oldest.waitedMs / 1000);
        return (
          <div role="alert" data-testid="review-alarm"
            className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border-2 border-rp-alert bg-rp-alert/10 px-4 py-2 animate-pulse">
            <Icon name="hourglass" className="w-5 h-5 shrink-0" />
            <span dir="auto" className="flex-1 min-w-[12rem] text-sm font-bold text-ink-alert">
              {t.runConsole.reviewAlarm({ team: alarmTeam, task: taskTitles.get(alarmTaskId) ?? alarmTaskId, time: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, n: reviewAlarm.overCount })}
            </span>
            <Button className="min-h-0 px-3 py-1.5 text-xs rounded-lg" onClick={() => openSection('moderation')}>
              {t.runConsole.reviewAlarmOpen}
            </Button>
            {reviewAlarm.playSound ? (
              <Button variant="ghost" className="min-h-0 px-3 py-1.5 text-xs rounded-lg" onClick={() => setAlarmMutedUntil(Date.now() + 5 * 60_000)}>
                {t.runConsole.reviewAlarmMute}
              </Button>
            ) : (
              <span className="text-xs text-[--ink-3]">{t.runConsole.reviewAlarmMuted}</span>
            )}
          </div>
        );
      })()}

      {/* ── SECTIONS NAVIGATION (change: run-console-tabs-up-front) ───────────────
          Directly under the header and ABOVE the pinned zone. It used to render
          after five pinned panels - 1,665 px down on a phone - and organizers
          never found it. On a phone it is a fixed bottom bar. */}
      {activeSection && (
        <ConsoleTabs
          tabs={sections.map((sec: RunConsoleSection) => ({ id: sec.id, summary: sec.summary }))}
          active={activeSection}
          onOpen={openSection}
          longName={(id) => groupTitles[id]}
          shortName={(id) => rc.sectionShort[id]}
          meta={groupMeta}
          hasNew={sectionIsNew}
          newLabel={rc.sectionHasNew}
          shortcutTitle={(name, key) => rc.sectionShortcut({ name, key })}
          navLabel={rc.sectionsHeader}
        />
      )}

      {/* ── PINNED ZONE ─────────────────────────────────────────────────────────
          Always on screen, whatever section the rail is showing: an SOS must
          never be one navigation away. The lanes come from the layout module, so
          a run that has just launched no longer leaves two thirds of the widest
          part of the page empty. */}
      {/* The alerts panel only mounts when alertCount > 0, so a dead SOS stream
          sitting at zero alerts would be invisible there. Surface the degraded
          state in the always-rendered pinned zone (change:
          run-console-live-stream-resilience). */}
      {alertsStreamError && (
        <p role="status" className="text-xs text-ink-alert rounded-lg border border-rp-alert/40 bg-rp-alert/5 px-3 py-2">
          {rc.alertsStreamInterrupted}
        </p>
      )}
      <PanelLanes
        layout={pinnedLayout}
        render={renderPanel}
        panelRef={(panel, el) => { pinnedPanelRefs.current[panel] = el; }}
        flashedPanel={flashedPanel}
      />

      {/* ── SECTIONS ────────────────────────────────────────────────────────────
          The accordions are gone. A Builder style rail (StageRail's pattern: a
          vertical rail on a wide screen, a horizontally scrolling strip on a
          phone) picks ONE section and only that section renders. Every panel is
          still reachable: buildRunConsoleSections covers the catalogue. */}
      {activeSection && (
        <div>
          <section ref={sectionPaneRef} aria-label={groupTitles[activeSection]} className="flex-1 min-w-0 space-y-3">
            {/* Named in the pane too: on a phone the rail scrolls out of view. */}
            <h2 className="text-sm font-semibold text-[--ink-1] px-1">{groupTitles[activeSection]}</h2>
            {/* What this section holds, one tap from each (change: console-section-index). A
                section opened on its first panel with nothing saying the rest existed, which read
                as "the wrong place" (Ahiya, 2026-10-05). */}
            {sectionIndexPanels(sectionPanels).length > 0 && (
              <nav aria-label={rc.sectionIndexLabel({ section: groupTitles[activeSection] })} className="flex flex-wrap gap-2 px-1" data-testid="section-index">
                {sectionIndexPanels(sectionPanels).map((p) => (
                  <button key={p} type="button" onClick={() => goToPanel(p)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] rounded-full border border-[--rp-border] bg-[--surface-2] px-3 text-[13px] font-medium text-[--ink-2] hover:text-ink-fire hover:border-ink-fire">
                    <Icon name={panelCopy(p).icon} className="w-4 h-4 shrink-0" aria-hidden />
                    {(rc.panel[p] as { title: string }).title}
                  </button>
                ))}
              </nav>
            )}
            {/* The console used to TELEPORT: a section that emptied under the
                organizer's feet was replaced with no explanation, which reads as
                the app losing their place (change: run-console-clarity). */}
            {resolution.reason === 'sectionEmptied' && (
              <p role="status" className="text-[13px] text-[--ink-3] px-1">
                {rc.sectionEmptiedNotice({ section: groupTitles[activeSection] })}
              </p>
            )}
            <PanelLanes layout={sectionLayout} render={renderPanel} />
          </section>
        </div>
      )}

      {momentsOpen && (
        <MomentsFeed runId={runId ?? ''} gameTitle={gameTitle} rows={mediaGalleryRows}
          taskLabel={(id) => resolveTaskLabel(id, taskTitles, (x) => rc.unknownTask({ id: x }))}
          onClose={() => setMoments(false)} onNextGame={() => nav('/')} />
      )}

      {openTeamId && (() => {
        const row = teams.find((tm) => tm.id === openTeamId);
        const rankIndex = (activeRun.leaderboard?.rankings ?? []).findIndex((r) => r.teamId === openTeamId);
        const dossier = buildTeamDossier({
          teamDoc: teamFullDocs.get(openTeamId),
          taskTitle: (id) => taskTitles.get(id) ?? '',
          outcomeLabel: (taskId, outcomeId) => outcomeLabels.get(`${taskId}:${outcomeId}`) ?? '',
          location: openTeamLocation,
          stageTitle: (order) => rc.teamPage.stage({ n: order + 1 }),
          // A preset reason is stored as its code (the staff console's picker sends
          // ids); a free-text reason is shown as written.
          reasonLabel: (r) => (isScoreReasonId(r) ? rc[r] : r),
          phoneFields,
          nowMs,
          rank: rankIndex >= 0 ? rankIndex + 1 : null,
        });
        // Not loaded yet, or a stale ?team= for a team not in this run: nothing to show.
        if (!dossier || !row) return null;
        return (
          <TeamPage
            dossier={dossier}
            onClose={closeTeamPage}
            onAdjust={() => void adjustScore(row)}
            onSkip={!finished && row.launched && !row.finished ? () => void skipTeamTask(row) : undefined}
            onSendBack={!finished ? () => setSendBackFor(row) : undefined}
            lifecycleActions={finished ? [] : (() => {
              // The same decision as the row (teamRowActions), so the page and the row cannot
              // offer different lifecycle actions for the same team.
              const { inline, overflow } = teamRowActions(row, attentionById.get(row.id) ?? null);
              const handlers: Partial<Record<RunActionId, { label: string; run: () => void }>> = {
                startTeam: { label: rc.startTeam, run: () => void startOneTeam(row) },
                holdTeam: { label: rc.holdTeam, run: () => void holdOneTeam(row) },
                resumeTeam: { label: rc.resumeTeam, run: () => void resumeOneTeam(row) },
                removeTeam: { label: rc.removeTeam, run: () => void removeOneTeam(row) },
                routeTeam: { label: rc.routeTeam, run: () => setRouteFor(row) },
                restoreTeam: { label: rc.restoreTeam, run: () => void restoreOneTeam(row) },
                renameTeam: { label: rc.renameTeam, run: () => void renameOneTeam(row) },
                // D4: the row's ⋯ is gone, so everything it offered must be here.
                skipStage: { label: rc.skipStage, run: () => void skipTeamStage(row) },
                clearTeamOutOfBounds: { label: rc.letBackIn, run: () => void letBackInAction.run(row) },
              };
              const acts: { key: string; label: string; onClick: () => void; variant: 'primary' | 'ghost' | 'danger' | 'subtle' }[] = [...inline, ...overflow].flatMap((id) => {
                const h = handlers[id];
                return h ? [{ key: id, label: h.label, onClick: h.run, variant: runActionVariant(id) }] : [];
              });
              // located-mission-arrival: the team holds a mission it has not opened by arriving.
              const heldRec = ((teamStages.get(row.id) as { tasks?: { taskId: string; status?: string; arrivedAt?: string }[] }[] | undefined) ?? [])
                .flatMap((s) => s.tasks ?? []).find((r) => r.status === 'assigned' && !r.arrivedAt);
              if (heldRec && (run as { arrivalGate?: boolean } | null)?.arrivalGate === true) {
                acts.unshift({ key: 'letIn', label: rc.letIn, onClick: () => void letTeamIn(row, heldRec.taskId), variant: 'primary' as const });
              }
              return acts;
            })()}
            onReview={(taskId, approved) => void reviewFromTeamPage(row.id, taskId, approved)}
            reviewBusy={(taskId) => teamPageReviewBusy.has(`${row.id}:${taskId}`)}
            follow={{
              on: follow.isFollowed(row.id),
              toggle: () => toggleFollow(row.id),
              prev: neighbourFollowed(follow.list, row.id, -1) ? () => openTeamPage(neighbourFollowed(follow.list, row.id, -1)!) : undefined,
              next: neighbourFollowed(follow.list, row.id, 1) ? () => openTeamPage(neighbourFollowed(follow.list, row.id, 1)!) : undefined,
            }}
            chat={{
              messages: chatThreads.find((th) => th.teamId === row.id)?.messages ?? [],
              onSend: async (text) => {
                try {
                  await sendTeamChatMessage({ ownerUid, gameId: gameId!, runId: runId!, teamId: row.id, text });
                  return true;
                } catch (e) {
                  reportFailure(e, 'sendTeamChatMessage');
                  return false;
                }
              },
              onSeen: (messages) => markChatRead(row.id, messages),
            }}
          />
        );
      })()}

      {routeFor && (
        <RoutePicker
          teamName={routeFor.displayName}
          stages={buildRoutePicker({
            stages: gameStagesFull,
            team: teamStages.has(routeFor.id) ? { stages: teamStages.get(routeFor.id) as never, held: routeFor.held, removed: routeFor.removed } : null,
            run: run ? { status: run.status, launchedAt: (run as { launchedAt?: string }).launchedAt, taskStatusOverrides: (run as { taskStatusOverrides?: never }).taskStatusOverrides, taskCounts: (run as { taskCounts?: Record<string, number> }).taskCounts } : null,
            nowMs: Date.now(),
          })}
          teamBusy={((teamStages.get(routeFor.id) as { tasks?: { status?: string }[] }[] | undefined) ?? []).some((s) => (s.tasks ?? []).some((tk) => tk.status === 'assigned'))}
          onRoute={(taskId, accept, when) => void routeOneTeam(routeFor, taskId, accept, when)}
          onSendBack={(taskId, title, scope) => void sendTeamBack(routeFor, { kind: 'task', taskId, title }, scope)}
          onClose={() => setRouteFor(null)}
        />
      )}
      {sendBackFor && (
        <SendBackPicker
          teamName={sendBackFor.displayName}
          stages={sendBackTargets(teamStages.get(sendBackFor.id) as never, gameStagesLite)}
          onPick={(choice) => void sendTeamBack(sendBackFor, choice)}
          onClose={() => setSendBackFor(null)}
        />
      )}

      {/* End of run: now an outline danger button inside the run controls
          (overnight-ux-2026-12-15), still behind its confirm, never a full-width band. */}
    </div>
  );
}


// Renders a computed lane layout (change: run-console-density). The component
// owns NO layout decisions: which panel sits in which lane, how wide each lane
// is and how many lanes there are all come from `runConsoleLayout`, so a panel
// cannot be dropped by a rendering accident. Classes are static lookups because
// Tailwind cannot see an interpolated `grid-cols-${n}`.
function PanelLanes({ layout, render, panelRef, flashedPanel }: {
  layout: ColumnLayout;
  render: (panel: PanelId) => ReactNode;
  // When provided (the pinned zone), each panel wrapper registers its DOM node so
  // a triage chip can scroll + flash it. Section lanes pass neither.
  panelRef?: (panel: PanelId, el: HTMLElement | null) => void;
  flashedPanel?: PanelId | null;
}) {
  if (layout.columns.length === 0) return null;
  return (
    <div className={gridTemplateClass(layout.gridColumns)}>
      {/* A lane is keyed by its POSITION, never by what it holds: a content key gave the lane a new
          identity whenever a panel joined or left it, which remounted every panel in it. The live
          map lost the organizer's zoom each time a team joined (issue 52, 7.10 re-check). */}
      {layout.columns.map((lane, i) => (
        <div key={i} className={`space-y-4 min-w-0 ${columnSpanClass(layout.spans[i])}`}>
          {lane.map((panel) => (
            <div
              key={panel}
              ref={panelRef ? (el) => panelRef(panel, el) : undefined}
              tabIndex={panelRef ? -1 : undefined}
              className={`rounded-2xl outline-none transition-shadow ${
                panel === flashedPanel ? 'ring-2 ring-rp-alert ring-offset-2 ring-offset-[--surface-0]' : ''
              }`}
            >
              {render(panel)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── The one panel chrome (change: run-console-clarity) ───────────────────────
//
// Every panel used to invent its own header: an ad hoc inline string, sometimes
// with an emoji baked into the TRANSLATED value, and seven panels had no
// explanation at all. The structure (icon, has an explanation, has an empty
// state) is decided by `runConsolePanelMeta` and the words live in one nested
// dictionary block, so a panel cannot ship unnamed, unexplained, or with an
// empty state that looks exactly like a failure.
function usePanelCopy(panel: PanelId) {
  const t = useT();
  return {
    meta: panelCopy(panel),
    copy: t.runConsole.panel[panel] as { title: string; help: string; empty?: string },
  };
}

function PanelShell({ panel, badge, actions, tone, children }: {
  panel: PanelId;
  badge?: ReactNode;
  actions?: ReactNode;
  tone?: 'alert';
  children?: ReactNode;
}) {
  const { meta, copy } = usePanelCopy(panel);
  return (
    // scroll-mt: a reveal lands the panel BELOW the sticky header (+ the section bar on wide screens,
    // 144px measured at 1280), not under it with its title hidden.
    <Card dataPanel={panel} className={`p-4 scroll-mt-24 lg:scroll-mt-40 ${tone === 'alert' ? 'border-rp-alert/40' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className={`text-sm font-medium flex flex-wrap items-center gap-1.5 ${tone === 'alert' ? 'text-ink-alert' : 'text-[--ink-1]'}`}>
            <Icon name={meta.icon} className="w-4 h-4 shrink-0" />
            <span>{copy.title}</span>
            {badge}
          </div>
          <p className="text-[13px] text-[--ink-3] leading-relaxed mt-1">{copy.help}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children != null && <div className="mt-3">{children}</div>}
    </Card>
  );
}

/** The one empty state. "Nothing here" must never look like "this broke". */
// One quiet line (2026-10-07): the panel's own header already says what the panel is, so a big icon,
// the title AGAIN and 64px of padding above and below made every empty panel ~330px tall and pushed
// the console into a long scroll on a computer.
function PanelEmpty({ panel }: { panel: PanelId }) {
  const { meta, copy } = usePanelCopy(panel);
  return (
    <p className="flex items-center gap-2 rounded-xl bg-[--surface-2] px-3 py-3 text-sm text-[--ink-3]" data-testid="panel-empty">
      <Icon name={meta.icon} className="w-4 h-4 shrink-0" aria-hidden />
      <span>{copy.empty}</span>
    </p>
  );
}

// Access code + shareable join link + QR — participants scan to land in the app
// with the code pre-filled (JoinScreen reads ?code= and auto-looks-up).
// Only the two first-five-minutes artifacts live here now: the code a host reads
// out and the join link/QR players scan. The public board, ceremony, TV, recap
// and staff links moved to the one consolidated "Share and screens" surface
// (change: run-console-progressive-disclosure).
function JoinShare({ accessCode }: { accessCode: string }) {
  const t = useT();
  const link = `${PLAY_URL}/?code=${accessCode}`;
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 200 }).then(setQr).catch(() => setQr(''));
  }, [link]);
  async function copy() {
    await copyToClipboard(link, () => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, t.runConsole.copyFailed);
  }
  return (
    <PanelShell panel="joinShare">
      <div className="text-center">
      <div className="text-2xl font-mono font-bold text-ink-fire tracking-[0.3em] mb-2">{accessCode}</div>
      {qr && <img src={qr} alt={t.runConsole.joinQrCode} className="mx-auto rounded-lg bg-white p-1.5 w-36 h-36" />}
      <div className="mt-2 flex flex-col gap-1">
        <button className="text-xs text-ink-fire hover:underline" onClick={copy}>
          {copied ? t.runConsole.linkCopied : t.runConsole.copyJoinLink}
        </button>
      </div>
      {/* Temporary per-run phone ceiling (run-device-cap). Reads the SAME shared
          constant the server enforces, so the number is always correct; hides
          itself automatically once the cap is raised to Infinity (removed). */}
      {isRunDeviceCapActive() && (
        <p dir="auto" className="mt-3 pt-3 border-t border-[--rp-border] text-[13px] leading-relaxed text-ink-amber flex items-start gap-1.5">
          <Icon name="alert" className="w-4 h-4 shrink-0" />
          <span>{t.runConsole.deviceCapNote({ max: MAX_RUN_DEVICES })}</span>
        </p>
      )}
      </div>
    </PanelShell>
  );
}

// ── Invite and empty lobby (change: creator-activation-funnel) ─────────────────
// 2026-11-08: four new creators on phones, zero players. One launched and polled an empty lobby
// for three and a half minutes with nothing on screen saying what to do. The invite now LEADS a
// live run: full while nobody has joined (code, share, copy, QR, try it alone), a one row chip
// once a team is in. The WhatsApp share is a plain link, so dismissing it can never raise an error.
function whatsAppHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// The join code as the console's hero (overnight-ux-2026-12-15). The audit found PLAY01, the thing a
// host reads out most, in a small card off to the side. Now: the big code, its QR, the player link,
// copy and share in one place. Share is the primary only while nobody has joined (runConsoleEmphasis);
// after that it is an outline, so "start all teams" can be the one loud button when it matters.
function JoinHero({ accessCode, teamCount, primary, gameId, runId, onPrints, printsLabel }: {
  accessCode: string; teamCount: number; primary: boolean; gameId: string; runId: string;
  onPrints: () => void; printsLabel: string;
}) {
  const t = useT();
  const inv = t.runConsole.invite;
  const link = `${PLAY_URL}/?code=${accessCode}`;
  const shownLink = link.replace(/^https?:\/\//, '');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { trackFunnel('invite_shown', { gameId, runId }); }, [gameId, runId]);
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(''));
  }, [link]);
  async function copy() {
    await copyToClipboard(link, () => {
      trackFunnel('join_code_copied', { gameId, runId });
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    }, t.runConsole.copyFailed);
  }
  const share = whatsAppHref(inv.shareMessage({ code: accessCode, link }));
  const onShare = () => trackFunnel('join_code_shared', { gameId, runId });
  const empty = !(Number.isFinite(teamCount) && teamCount > 0);
  return (
    <section aria-labelledby="join-hero-label" data-testid="join-hero" data-panel="invite"
      className="rounded-2xl border border-[--rp-border] bg-[--surface-0] p-4 shadow-sm">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <h2 id="join-hero-label" className="text-[13px] font-semibold text-[--ink-3]">{inv.codeLabel}</h2>
          <div className="font-mono text-4xl lg:text-5xl font-black leading-tight tracking-[0.15em] text-ink-fire" data-testid="join-hero-code">
            <span dir="ltr">{accessCode}</span>
          </div>
          <a href={link} target="_blank" rel="noopener noreferrer" dir="ltr"
            className="flex min-h-11 max-w-full items-center text-[13px] text-[--ink-2] underline underline-offset-2 hover:text-ink-fire">
            <span className="truncate">{shownLink}</span>
          </a>
        </div>
        {qr && <img src={qr} alt={t.runConsole.joinQrCode} className="shrink-0 rounded-lg bg-white p-1 w-24 h-24 lg:w-28 lg:h-28" />}
      </div>
      {empty && <p dir="auto" className="mt-2 text-sm text-[--ink-2]">{inv.instruction}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href={share} target="_blank" rel="noopener noreferrer" onClick={onShare} data-testid="join-hero-share"
          className={primary
            ? `${TAP_TEXT} gap-2 rounded-xl bg-gradient-to-r from-rp-fire to-rp-amber px-4 text-sm font-semibold text-white`
            : `${TAP_TEXT} gap-2 rounded-xl border border-[--rp-border] px-4 text-sm font-semibold text-[--ink-1] hover:bg-[--surface-2]`}>
          <Icon name="chat" className="w-4 h-4 shrink-0" aria-hidden />
          {inv.shareWhatsApp}
        </a>
        <Button variant="ghost" className="min-h-11" onClick={copy} data-testid="join-hero-copy">
          <span className="inline-flex items-center gap-2">
            <Icon name={copied ? 'check' : 'link'} className="w-4 h-4 shrink-0" aria-hidden />
            {copied ? t.runConsole.linkCopied : inv.copyLink}
          </span>
        </Button>
        {/* Prints (issue 44): the host sheet carries this same code, so it sits with it. */}
        <Button variant="ghost" className="min-h-11" onClick={onPrints} data-testid="console-prints">
          <span className="inline-flex items-center gap-2"><Icon name="printer" className="w-4 h-4 shrink-0" aria-hidden />{printsLabel}</span>
        </Button>
      </div>
      {empty && (
        <div className="mt-3 pt-3 border-t border-[--rp-border]">
          <TryAloneButton gameId={gameId} runId={runId} />
        </div>
      )}
    </section>
  );
}

/** The teams panel while a live run is empty: the code again, what to do, and a way to see the
 *  player side right now. Reads only what the console already has; adds no polling. */
function LobbyWaiting({ accessCode, gameId, runId }: { accessCode: string; gameId: string; runId: string }) {
  const t = useT();
  const inv = t.runConsole.invite;
  useEffect(() => { trackFunnel('lobby_empty_seen', { gameId, runId }); }, [gameId, runId]);
  return (
    <div className="rounded-xl bg-[--surface-2] px-3 py-3 text-center" data-testid="lobby-waiting">
      <p className="text-sm font-medium text-[--ink-1]">{inv.waitingTitle}</p>
      <div className="text-2xl font-mono font-bold text-ink-fire tracking-[0.3em] my-1" dir="ltr">{accessCode}</div>
      <p dir="auto" className="text-[13px] text-[--ink-3] mb-2">{inv.instruction}</p>
      <TryAloneButton gameId={gameId} runId={runId} />
    </div>
  );
}

/** Opens the player side of the same game through the existing test drive launch, with the
 *  Builder's hand-off: tab opened inside the click, this tab used if the browser blocks it. */
function TryAloneButton({ gameId, runId }: { gameId: string; runId: string }) {
  const t = useT();
  const inv = t.runConsole.invite;
  const [busy, setBusy] = useState(false);
  async function tryAlone() {
    trackFunnel('try_alone_clicked', { gameId, runId });
    const playTab = openPlayTab();
    setBusy(true);
    try {
      const { accessCode } = await launchRun({ gameId, testDrive: true });
      handOffTestDrive(playTab, testDriveUrl(PLAY_URL, accessCode));
    } catch (e) {
      closePlayTab(playTab);
      console.error('[runConsole] try alone failed:', e);
      toast.error(inv.tryAloneFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button variant="subtle" className="min-h-11" loading={busy} onClick={tryAlone}>
        <Icon name="play" className="w-4 h-4 shrink-0" aria-hidden />
        {inv.tryAlone}
      </Button>
      <p dir="auto" className="text-[13px] text-[--ink-3] mt-1">{inv.tryAloneHint}</p>
    </>
  );
}

// Staff onboarding card — instead of hand-typing three Firebase IDs + the PIN,
// the organizer shares a link/QR that lands staff in the play app's staff sign-in
// with the run context pre-filled (StaffSignIn reads it from the single ?staff param). The PIN is
// deliberately NOT in the link (it's a secret + play-web doesn't read it from the
// URL) — staff read it off this card and type it once.
function StaffInviteCard({ ctx, children }: { ctx: { ownerUid: string; gameId: string; runId: string }; children?: ReactNode }) {
  const t = useT();
  // ONE param, and deliberately no `game=` key: the public promo route reads `game`
  // too, so the old multi-param shape re-resolved to GamePromoScreen (which offers
  // instant play) and turned staff into participants. A valueless `?staff` key was
  // also droppable by QR scanners / link previewers, which misrouted the FIRST scan.
  // Shape must stay in sync with parseStaffParam() in apps/play-web/src/lib/playRoute.ts;
  // that parser still accepts the legacy shape, so links already in the wild keep working.
  const link = `${PLAY_URL}/?staff=${encodeURIComponent(`${ctx.ownerUid}.${ctx.gameId}.${ctx.runId}`)}`;
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 160 }).then(setQr).catch(() => setQr(''));
  }, [link]);
  async function copy() {
    await copyToClipboard(link, () => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, t.runConsole.copyFailed);
  }
  return (
    <PanelShell panel="staffInvite">
      <div className="text-sm flex flex-wrap items-center gap-4">
        {qr && <img src={qr} alt={t.runConsole.staffLinkQrAlt} className="rounded-lg bg-white p-1.5 w-28 h-28 shrink-0" />}
        <div className="flex-1 min-w-[12rem] space-y-1.5">
          {/* Each code's PIN is shown on its own row below (staff-capabilities). */}
          <button className="text-xs text-ink-fire hover:underline" onClick={copy}>
            {copied ? t.runConsole.linkCopied : t.runConsole.staffLinkCopy}
          </button>
          <div className="text-[--ink-3] text-xs leading-relaxed">{t.runConsole.staffLinkNote}</div>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </PanelShell>
  );
}

// Printable station QR sheet (change: qr-station-scan). One-shot owner-scoped
// getGame (the owner already legally holds the secret codes), then a printable
// window listing every smart_station: title + QR (RP1: payload the play-web
// scanner decodes) + the human-readable code beneath as a manual fallback. No
// new callable, no sanitizer change — the QR only carries the existing code.
function StationQrPrint({ gameId, runId }: { gameId: string; runId: string }) {
  const navigate = useNavigate();
  const t = useT();
  // Both open the prints page (issue 44): the station QR cards are one of its documents now, laid
  // out for A4 two to a row, instead of a pop-up window a blocker could stop.
  return (
    <PanelShell panel="stationQr">
      <div className="flex flex-wrap gap-2">
        <Button variant={runActionVariant('printStationQr')} onClick={() => navigate(printsUrl(gameId, runId, 'stations'))}>
          {t.runConsole.printQr}
        </Button>
        <Button variant="ghost" onClick={() => navigate(printsUrl(gameId, runId))}>
          {t.hostSheet.printsButton}
        </Button>
      </div>
    </PanelShell>
  );
}

// The announcement is a first-five-minutes control, so it lives in the primary
// zone. Its label used to read "Announcement (persists)", leaking an
// implementation detail where an explanation belongs: the persistence is now
// explained by a tooltip (change: run-console-progressive-disclosure).
function AnnouncementCard({ ctx, teams }: { ctx: { ownerUid: string; gameId: string; runId: string }; teams: RunTeamRow[] }) {
  const t = useT();
  const [msg, setMsg] = useState('');
  const [teamTarget, setTeamTarget] = useState('');   // '' ⇒ all teams (global)
  const [busyMsg, setBusyMsg] = useState(false);

  async function sendAnnouncement() {
    setBusyMsg(true);
    try {
      await pushAnnouncement({ ...ctx, message: msg, ...(teamTarget ? { teamId: teamTarget } : {}) });
      setMsg('');
      toast.success(t.runConsole.announcementSent);
    }
    catch { await dialog.alert(t.runConsole.broadcastFailed); }
    finally { setBusyMsg(false); }
  }

  return (
    <PanelShell panel="broadcast" actions={<RichTooltip concept="announcementPersistence" />}>
      <div className="space-y-2">
      <select
        aria-label={t.runConsole.announceTargetLabel}
        className="w-full rounded-md border border-[--rp-border] bg-zinc-900 px-3 py-2 text-sm text-[--ink-1]"
        value={teamTarget}
        onChange={(e) => setTeamTarget(e.target.value)}
      >
        <option value="">{t.runConsole.announceAllTeams}</option>
        {teams.map((team) => (
          <option key={team.id} value={team.id}>{t.runConsole.announceToTeam({ name: team.displayName })}</option>
        ))}
      </select>
      <Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t.runConsole.announcementPlaceholder} dir="auto" />
      <Button variant={runActionVariant('broadcastAnnouncement')} className="w-full" disabled={!msg || busyMsg} onClick={sendAnnouncement}>
        {t.runConsole.broadcast}
      </Button>
      </div>
    </PanelShell>
  );
}

// A flash mission is an optional game system, not a first-five-minutes control,
// so it sits in the "game systems" group. Its lifetime used to be a bare
// `ttlSeconds: 600` at the call site, knowable only by reading the source: the
// payload and the copy now read the same exported constant.
type RecentFlash = FlashMissionDoc & { id: string; title?: string };

/** The run's 8 most recent flash missions, live. Nothing is read until all three ids are known. */
function useRecentFlashMissions(ownerUid: string | undefined, gameId: string | undefined, runId: string | undefined): RecentFlash[] {
  const [live, setLive] = useState<RecentFlash[]>([]);
  useEffect(() => {
    if (!ownerUid || !gameId || !runId) { setLive([]); return undefined; }
    const q = query(collection(db, `users/${ownerUid}/games/${gameId}/runs/${runId}/flashMissions`), orderBy('createdAt', 'desc'), limit(8));
    return onSnapshot(q, (snap) => setLive(snap.docs.map((d) => ({ id: d.id, ...(d.data() as FlashMissionDoc & { title?: string }) }))), () => setLive([]));
  }, [ownerUid, gameId, runId]);
  return live;
}

function FlashMissionCard({ ctx, teams, claimsByFlash }: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  teams: RunTeamRow[];
  /** Design D6: who took which flash mission, read off the team documents. */
  claimsByFlash: Record<string, Record<string, FlashClaim>>;
}) {
  const t = useT();
  const fm = t.runConsole.flashV2;
  const [flash, setFlash] = useState('');
  const [pts, setPts] = useState(50);
  const [doneBy, setDoneBy] = useState<FlashDoneBy>('photo');
  const [claimMode, setClaimMode] = useState<FlashClaimMode>('first');
  const [needsApproval, setNeedsApproval] = useState(true);
  const [busyFlash, setBusyFlash] = useState(false);
  // flash-missions-v2: the organizer sees every recent flash mission, who took it and where it stands.
  const live = useRecentFlashMissions(ctx.ownerUid, ctx.gameId, ctx.runId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  async function sendFlash() {
    setBusyFlash(true);
    try {
      await pushFlashMission({
        ...ctx, title: flash, bonusPoints: Math.max(0, pts), ttlSeconds: FLASH_MISSION_TTL_SECONDS,
        ...(doneBy === 'announce' ? {} : { doneBy, claimMode, requiresApproval: needsApproval }),
      });
      setFlash('');
      toast.success(t.runConsole.flashSent);
    }
    catch { await dialog.alert(t.runConsole.broadcastFailed); }
    finally { setBusyFlash(false); }
  }
  const nameOf = (id: string) => teams.find((tm) => tm.id === id)?.displayName ?? id;
  async function act(run: () => Promise<unknown>, done: string) {
    try { await run(); toast.success(done); } catch { await dialog.alert(fm.actionFailed); }
  }

  const DONE_BY: FlashDoneBy[] = ['announce', 'button', 'photo', 'video'];
  // Current flashes in full, settled ones folded (change: flash-console-history).
  const { current, past } = splitFlashes(live, claimsByFlash, now);
  return (
    <PanelShell panel="flashMission" actions={<RichTooltip concept="flashMission" />}>
      <div className="space-y-2">
        <p className="text-[13px] text-[--ink-3]">{t.runConsole.flashMissionTtlNote({ minutes: FLASH_MISSION_TTL_MINUTES })}</p>
        <Input value={flash} onChange={(e) => setFlash(e.target.value)} placeholder={t.runConsole.flashMissionPlaceholder} dir="auto" />
        <label className="block text-[13px] text-[--ink-2]">
          {fm.doneByLabel}
          <select className="mt-1 w-full min-h-[44px] rounded-lg border border-[--rp-border] bg-[--surface-1] px-2 text-sm"
            value={doneBy} onChange={(e) => setDoneBy(e.target.value as FlashDoneBy)}>
            {DONE_BY.map((d) => <option key={d} value={d}>{fm.doneBy[d]}</option>)}
          </select>
        </label>
        {doneBy !== 'announce' && (
          <div className="flex flex-wrap gap-3 text-[13px] text-[--ink-2]">
            <label className="inline-flex items-center gap-1.5 min-h-[44px]">
              <input type="radio" name="flash-claim-mode" checked={claimMode === 'first'} onChange={() => setClaimMode('first')} /> {fm.claimFirst}
            </label>
            <label className="inline-flex items-center gap-1.5 min-h-[44px]">
              <input type="radio" name="flash-claim-mode" checked={claimMode === 'many'} onChange={() => setClaimMode('many')} /> {fm.claimMany}
            </label>
            <label className="inline-flex items-center gap-1.5 min-h-[44px]">
              <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} /> {fm.needsApproval}
            </label>
          </div>
        )}
        <div className="flex gap-2">
          <Input type="number" min="0" value={pts} onChange={(e) => setPts(Math.max(0, parseInt(e.target.value) || 0))} aria-label={fm.points} />
          <Button variant={runActionVariant('pushFlashMission')} disabled={!flash || busyFlash} onClick={sendFlash}>
            {t.runConsole.push}
          </Button>
        </div>

        {current.length > 0 && (
          <ul className="mt-3 space-y-2" data-testid="flash-live">
            {current.map((f) => {
              const state = flashMissionState(f, now);
              const left = f.expiresAt ? Math.max(0, Math.round((Date.parse(f.expiresAt) - now) / 60000)) : 0;
              const claims = Object.entries(claimsByFlash[f.id] ?? {});
              const active = state === 'open' || state === 'taken';
              return (
                <li key={f.id} className="rounded-xl border border-[--rp-border] p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="auto" className="flex-1 min-w-[10rem] text-sm font-semibold text-[--ink-1] inline-flex items-center gap-1.5"><Icon name="bolt" className="w-4 h-4 shrink-0" />{f.title}</span>
                    <span className="text-[13px] text-[--ink-3]">{fm.state[state]}{active ? ` · ${fm.minutesLeft({ n: left })}` : ''}</span>
                    {active && (
                      <Button variant="ghost" className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
                        onClick={() => void act(() => deactivateFlashMission({ ...ctx, flashId: f.id }), fm.ended)}>
                        {fm.endNow}
                      </Button>
                    )}
                  </div>
                  {claims.length === 0 ? (
                    <p className="text-[13px] text-[--ink-3]">{f.claimMode ? fm.noTakers : fm.announceOnly}</p>
                  ) : (
                    <ul className="space-y-1">
                      {claims.map(([teamId, c]) => (
                        <li key={teamId} className="flex flex-wrap items-center gap-2 text-[13px]">
                          <span dir="auto" className="font-medium text-[--ink-1]">{nameOf(teamId)}</span>
                          <span className="text-[--ink-3]">{fm.claimStatus[c.status]}</span>
                          {c.mediaUrl && <a href={c.mediaUrl} target="_blank" rel="noreferrer" className="underline text-ink-fire">{fm.openMedia}</a>}
                          {c.status === 'submitted' && (
                            <>
                              <Button className="min-h-0 px-3 py-1 text-xs rounded-lg"
                                onClick={() => void act(() => reviewFlashMission({ ...ctx, flashId: f.id, teamId, action: 'approve' }), fm.approved)}>{fm.approve}</Button>
                              {/* Issue 26: the organizer chooses another try or no more tries. */}
                              <Button variant="subtle" className="min-h-0 px-3 py-1 text-xs rounded-lg" data-testid="flash-reject-retry"
                                onClick={() => void act(() => reviewFlashMission({ ...ctx, flashId: f.id, teamId, action: 'reject', retry: true }), fm.rejectedRetry)}>{fm.rejectRetry}</Button>
                              <Button variant="subtle" className="min-h-0 px-3 py-1 text-xs rounded-lg" data-testid="flash-reject-close"
                                onClick={() => void act(() => reviewFlashMission({ ...ctx, flashId: f.id, teamId, action: 'reject' }), fm.rejected)}>{fm.rejectClose}</Button>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {/* Award by hand: for an announcement ("first to the gate…"), or to any team. */}
                  {(f.bonusPoints ?? 0) > 0 && (
                    <label className="flex flex-wrap items-center gap-2 text-[13px] text-[--ink-2]">
                      {fm.awardTo({ points: f.bonusPoints ?? 0 })}
                      <select className="min-h-[44px] rounded-lg border border-[--rp-border] bg-[--surface-1] px-2 text-sm" value=""
                        onChange={(e) => { const teamId = e.target.value; if (teamId) void act(() => reviewFlashMission({ ...ctx, flashId: f.id, teamId, action: 'award' }), fm.awarded({ team: nameOf(teamId) })); }}>
                        <option value="">{fm.chooseTeam}</option>
                        {teams.filter((tm) => tm.removed !== true && claimsByFlash[f.id]?.[tm.id]?.status !== 'approved').map((tm) => (
                          <option key={tm.id} value={tm.id}>{tm.displayName}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {past.length > 0 && (
          <details className="mt-3 rounded-xl border border-[--rp-border] px-3 py-2" data-testid="flash-past">
            <summary className="cursor-pointer min-h-[44px] flex items-center text-[13px] font-medium text-[--ink-2]">
              {fm.pastSummary({ n: past.length })}
            </summary>
            <p className="text-[13px] text-[--ink-3] mb-2">{fm.pastHint}</p>
            <ul className="space-y-1.5">
              {past.map((f) => {
                const winners = flashWinners(claimsByFlash[f.id]);
                return (
                  <li key={f.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                    <Icon name="bolt" className="w-3.5 h-3.5 shrink-0 text-[--ink-3]" />
                    <span dir="auto" className="font-medium text-[--ink-1]">{f.title}</span>
                    <span className="text-[--ink-3]">
                      {winners.length > 0 ? fm.pastWonBy({ teams: winners.map(nameOf).join(', ') }) : fm.pastNobody}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
    </PanelShell>
  );
}


// ── Hot Zone activate panel (hot-zone-bonus) ──────────────────────────────────
function HotZonePanel({ ctx, hotZone, gameAnchors }: { ctx: { ownerUid: string; gameId: string; runId: string }; hotZone: HotZone | null; gameAnchors?: readonly LatLng[] }) {
  const t = useT();
  const [lat, setLat] = useState(0);
  const [lng, setLng] = useState(0);
  const [radius, setRadius] = useState(200);
  const [mult, setMult] = useState(2);
  const [minutes, setMinutes] = useState(10);
  const [busy, setBusy] = useState(false);
  const reportFailure = useCallFailureToast();

  const active = !!hotZone && hotZoneMultiplier(hotZone, hotZone.center, Date.now()) > 1;

  async function activate() {
    // A hot zone is inherently geographic — require a real point (0,0 = unset).
    if (!isValidCoord(lat, lng) || (lat === 0 && lng === 0)) { void dialog.alert(t.runConsole.hotZoneNeedsCenter); return; }
    setBusy(true);
    // Both of these were a `finally` with no `catch`: a hot zone that failed to
    // start (or to stop) said nothing, and the panel just kept its old state.
    try {
      await activateHotZone({ gameId: ctx.gameId, runId: ctx.runId, center: { lat, lng }, radiusMeters: radius, multiplier: mult, durationMinutes: minutes });
    }
    catch (e) { reportFailure(e, 'activateHotZone'); }
    finally { setBusy(false); }
  }
  async function deactivate() {
    setBusy(true);
    try { await deactivateHotZone({ gameId: ctx.gameId, runId: ctx.runId }); }
    catch (e) { reportFailure(e, 'deactivateHotZone'); }
    finally { setBusy(false); }
  }

  return (
    <PanelShell
      panel="hotZone"
      actions={<RichTooltip concept="hotZone" />}
      badge={active ? <Badge color="red">{t.runConsole.chip.hotZone()}</Badge> : undefined}
    >
      <div className="space-y-3">
      {active && hotZone ? (
        <div className="space-y-2 text-sm">
          <div className="text-ink-fire font-medium">{t.runConsole.hotZoneActive({ mult: hotZone.multiplier })}</div>
          <div className="text-[--ink-3]">{t.runConsole.hotZoneExpires({ time: new Date(hotZone.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</div>
          {/* Switching the zone off is CAUTIONARY, not destructive: it was
              rendered `danger` while classified `cautionary`, so the console's
              colour stopped predicting consequence (change: run-console-clarity). */}
          <Button variant={runActionVariant('deactivateHotZone')} disabled={busy} onClick={deactivate}>{t.runConsole.deactivate}</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Label>{t.runConsole.hotZoneCenter}</Label>
          <LocationStep coordinates={{ lat, lng }} onChange={(la, ln) => { setLat(la); setLng(ln); }} mapClassName="h-[min(48dvh,360px)] min-h-[260px]" anchors={gameAnchors} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div><Label>{t.runConsole.hotZoneRadius}</Label><Input type="number" value={radius} onChange={(e) => setRadius(Math.max(1, Number(e.target.value)))} /></div>
            <div><Label>{t.runConsole.hotZoneMultiplier}</Label><Input type="number" value={mult} min={2} max={5} onChange={(e) => setMult(Math.min(5, Math.max(2, Number(e.target.value))))} /></div>
            <div><Label>{t.runConsole.hotZoneDuration}</Label><Input type="number" value={minutes} min={1} onChange={(e) => setMinutes(Math.max(1, Number(e.target.value)))} /></div>
          </div>
          <Button variant={runActionVariant('activateHotZone')} disabled={busy} onClick={activate}>{t.runConsole.activate}</Button>
        </div>
      )}
      </div>
    </PanelShell>
  );
}

// ── One share surface (change: run-console-progressive-disclosure) ────────────
// A run has SEVEN shareable artifacts, and they used to be spread across three
// cards, two of them labelled with nothing but the emoji '🔗'. Now every one has
// a name, a line saying who it is for, and a named copy action; the URLs come
// from buildShareArtifacts so they are identical to the ones hosts already have.
function ShareScreens({ accessCode, ctx, status, published, hasStaffPin, onShareBoard }: {
  accessCode: string;
  ctx: { ownerUid: string; gameId: string; runId: string };
  status: RunStatus;
  published: boolean;
  hasStaffPin: boolean;
  onShareBoard?: () => Promise<void>;
}) {
  const rc = useT().runConsole;
  const [copied, setCopied] = useState<ShareArtifactId | ''>('');
  const artifacts = buildShareArtifacts({
    playUrl: PLAY_URL, accessCode, ownerUid: ctx.ownerUid, gameId: ctx.gameId, runId: ctx.runId,
    hasStaffPin, status, published,
  });

  const NAME: Record<ShareArtifactId, string> = {
    accessCode: rc.shareAccessCodeName, joinLink: rc.shareJoinName, boardLink: rc.shareBoardName,
    ceremonyLink: rc.shareCeremonyName, tvScreen: rc.shareTvName, recap: rc.shareRecapName,
    staffLink: rc.shareStaffName,
  };
  const DESC: Record<ShareArtifactId, string> = {
    accessCode: rc.shareAccessCodeDesc, joinLink: rc.shareJoinDesc, boardLink: rc.shareBoardDesc,
    ceremonyLink: rc.shareCeremonyDesc, tvScreen: rc.shareTvDesc, recap: rc.shareRecapDesc,
    staffLink: rc.shareStaffDesc,
  };

  async function copy(entry: ReturnType<typeof buildShareArtifacts>[number]) {
    // Copy synchronously with the click (the clipboard needs the user gesture),
    // THEN publish the board for the audience facing links. A failed copy now
    // surfaces (item 3) instead of a dead "Copied!"; the publish still runs.
    await copyToClipboard(entry.copyValue, () => { setCopied(entry.id); setTimeout(() => setCopied(''), 2000); }, rc.copyFailed);
    if (entry.requiresPublish) await onShareBoard?.();
  }

  return (
    <PanelShell panel="shareScreens">
      <div className="space-y-2">
        {artifacts.map((entry) => (
          <div key={entry.id} className="rounded-lg bg-[--surface-2] p-3 flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[12rem]">
              <div className="text-sm text-[--ink-2]">{NAME[entry.id]}</div>
              <div className="text-[13px] text-[--ink-3] leading-relaxed">{DESC[entry.id]}</div>
              {/* Copying the TV link to preview it used to publish the standings
                  to every player, silently. Say so BEFORE the click
                  (change: run-console-clarity). */}
              {entry.publishesOnShare && (
                <div className="text-[13px] text-ink-amber/90 mt-0.5">{rc.sharePublishesNote}</div>
              )}
              {!entry.available && (
                <div className="text-[13px] text-ink-amber/90 mt-0.5">
                  {entry.unavailableUntilFinished ? rc.shareAfterRunOnly
                    : entry.unavailableAfterFinish ? rc.shareWhileOpenOnly
                    : rc.shareStaffLocked}
                </div>
              )}
            </div>
            {entry.id === 'accessCode' && (
              <span className="font-mono text-ink-fire tracking-[0.2em] text-sm">{accessCode}</span>
            )}
            <Button
              variant={runActionVariant('copyShareLink')}
              className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
              disabled={!entry.available}
              aria-label={rc.shareCopyAria({ name: NAME[entry.id] })}
              onClick={() => void copy(entry)}
            >
              {copied === entry.id ? rc.linkCopied : rc.shareCopyAction}
            </Button>
            {entry.url && (
              <Button
                variant={runActionVariant('copyShareLink')}
                className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
                disabled={!entry.available}
                aria-label={rc.shareOpenAria({ name: NAME[entry.id] })}
                onClick={async () => { window.open(entry.url!, '_blank'); if (entry.requiresPublish) await onShareBoard?.(); }}
              >
                {rc.shareOpenAction}
              </Button>
            )}
          </div>
        ))}
      </div>
    </PanelShell>
  );
}


// ── Post-run per-task analytics (run-analytics-heatmap) ───────────────────────
// Drawn icons per "now" row kind (change: no-stock-emoji).
const INBOX_ICON: Record<InboxKind, IconName> = {
  sos: 'sos', outOfBounds: 'zone', review: 'camera', flashReview: 'bolt', staffMessage: 'badge',
  teamMessage: 'chat', stuckTeam: 'pause', waitingToStart: 'hourglass',
};

const TYPE_ICON: Record<string, IconName> = {
  smart_station: 'key', photo: 'camera', quiz: 'info', numeric: 'hundred',
  field: 'pin', self_report: 'checkCircle', geofence: 'antenna', sequence: 'clipboard', survey: 'ballot',
};
function fmtMs(ms: number): string {
  if (!ms) return '—';
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
}
// Trackable collectibles console (change: trackable-collectibles): author items and
// see which team is carrying each. Coordinates/holders aren't secret.
function TrackablesConsole({ ownerUid, gameId, runId, teams }: { ownerUid: string; gameId: string; runId: string; teams: RunTeamRow[] }) {
  const rc = useT().runConsole;
  const [items, setItems] = useState<Trackable[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const reportFailure = useCallFailureToast();
  // This used to print a raw Firestore uid where a team's name belongs, because
  // it hand rolled the lookup instead of asking the resolver every other surface
  // uses (change: run-console-clarity).
  const nameOf = (id?: string | null) =>
    resolveTeamLabel(id ?? '', teams, (short) => rc.unknownTeam({ id: short }));

  useEffect(() => {
    let alive = true;
    getRunTrackables({ ownerUid, gameId, runId })
      .then((r) => { if (alive) setItems(r.trackables); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [ownerUid, gameId, runId, tick]);

  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    // The input is cleared only on success, so a failed create never looks like
    // one — and now it also says so out loud.
    try { await createTrackable({ gameId, runId, name: name.trim() }); setName(''); setTick((x) => x + 1); }
    catch (e) { reportFailure(e, 'createTrackable'); }
    finally { setBusy(false); }
  }

  return (
    <PanelShell panel="trackables">
      <div className="flex gap-2 mb-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={rc.trackablesPlaceholder} dir="auto" className="flex-1" />
        <Button variant={runActionVariant('createTrackable')} disabled={busy || !name.trim()} onClick={create}>{rc.trackablesAdd}</Button>
      </div>
      {items.length === 0 ? (
        <PanelEmpty panel="trackables" />
      ) : (
        <div className="space-y-1.5">
          {items.map((tr) => (
            <div key={tr.id} className="flex items-center justify-between text-sm">
              <span className="text-[--ink-2]" dir="auto">{tr.name}</span>
              <span className="text-[--ink-3] text-xs">
                {tr.currentHolderTeamId ? rc.trackablesHeldBy({ name: nameOf(tr.currentHolderTeamId) }) : rc.trackablesUnheld}
              </span>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
}

// Territory zones console (change: territory-capture): author capturable zones and
// see which team currently holds each. Center is picked on the map; leaving it
// unset (0,0) makes a locationless zone. Capturing is validated server-side
// against the player's GPS.
function ZonesConsole({ ownerUid, gameId, runId, gameAnchors }: { ownerUid: string; gameId: string; runId: string; gameAnchors?: readonly LatLng[] }) {
  const rc = useT().runConsole;
  const [zones, setZones] = useState<CaptureZone[]>([]);
  const [title, setTitle] = useState('');
  const [lat, setLat] = useState(0);
  const [lng, setLng] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const reportFailure = useCallFailureToast();

  useEffect(() => {
    let alive = true;
    getRunZones({ ownerUid, gameId, runId })
      .then((r) => { if (alive) setZones(r.zones); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [ownerUid, gameId, runId, tick]);

  async function create() {
    // No map pick (0,0) is allowed on purpose — it authors a locationless zone.
    if (!title.trim() || !isValidCoord(lat, lng)) return;
    setBusy(true);
    try { await createZone({ gameId, runId, title: title.trim(), lat, lng }); setTitle(''); setLat(0); setLng(0); setTick((x) => x + 1); }
    catch (e) { reportFailure(e, 'createZone'); }
    finally { setBusy(false); }
  }
  async function remove(zoneId: string) {
    if (!(await dialog.confirm(rc.zonesDeleteConfirm, undefined, true))) return;
    // The refetch below made a failed delete look like an unexplained
    // reappearance. Now the reappearance has a reason attached.
    try { await deleteZone({ gameId, runId, zoneId }); }
    catch (e) { reportFailure(e, 'deleteZone'); }
    setTick((x) => x + 1);
  }

  return (
    <PanelShell panel="zones">
      <div className="flex flex-wrap gap-2 mb-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={rc.zonesTitlePlaceholder} dir="auto" className="flex-1 min-w-[8rem]" />
        <Button variant={runActionVariant('createZone')} disabled={busy || !title.trim()} onClick={create}>{rc.zonesAdd}</Button>
      </div>
      <div className="mb-3">
        <LocationStep coordinates={{ lat, lng }} onChange={(la, ln) => { setLat(la); setLng(ln); }} mapClassName="h-[min(48dvh,360px)] min-h-[260px]" anchors={gameAnchors} />
      </div>
      {zones.length === 0 ? (
        <PanelEmpty panel="zones" />
      ) : (
        <div className="space-y-1.5">
          {zones.map((z) => (
            <div key={z.id} className="flex items-center justify-between text-sm gap-2">
              <span className="text-[--ink-2] flex-1" dir="auto">{z.title}</span>
              {/* A holder with no denormalized name used to render "held by "
                  with nothing after it (change: run-console-clarity). */}
              <span className="text-[--ink-3] text-xs">
                {z.ownerTeamId
                  ? rc.zonesHeldBy({
                    name: (z.ownerTeamName ?? '').trim() || rc.unknownTeam({ id: shortId(z.ownerTeamId) }),
                  })
                  : rc.zonesOpen}
              </span>
              <Button
                variant={runActionVariant('deleteZone')}
                className="min-h-0 px-2.5 py-1 text-[13px] rounded-lg"
                aria-label={rc.zonesDeleteAria({ name: z.title })}
                onClick={() => remove(z.id)}
              >
                {rc.zonesDelete}
              </Button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
}

// Live task availability (change: live-task-pause). `Task.status` was enforced by
// routing in three places and written by NOTHING, so when a stop died mid event the
// organizer could only keep routing teams to it or end the run. This is the control.
//
// Run scoped: the server writes `run.taskStatusOverrides`, never the game template,
// so a stop closed today is not closed for tomorrow's run. The current availability
// is read from the run document THIS PAGE ALREADY SUBSCRIBES TO, so a pause pushed
// by staff in the field appears here without a reload. A team already holding the
// task keeps it; the server reports how many that is.
function TaskAvailabilityConsole({ ctx, overrides }: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  overrides: Record<string, StationStatus> | undefined;
}) {
  const rc = useT().runConsole;
  const [stages, setStages] = useState<{ id: string; title: string; tasks: { id: string; title: string; status?: StationStatus }[] }[] | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const reportFailure = useCallFailureToast();

  useEffect(() => {
    let alive = true;
    getGame({ gameId: ctx.gameId })
      .then(({ game }) => {
        if (!alive) return;
        setStages((game.stages ?? []).map((st) => ({
          id: st.id,
          title: st.title ?? '',
          tasks: (st.tasks ?? []).map((tk) => ({ id: tk.id, title: tk.title, status: tk.status })),
        })));
      })
      .catch(() => { if (alive) setStages([]); });
    return () => { alive = false; };
  }, [ctx.gameId]);

  async function apply(taskId: string, status: StationStatus) {
    // live-task-close-rules: a closure is final for every team already playing, so it is said
    // before it happens, naming the mission.
    if (status === 'closed') {
      const title = stages?.flatMap((st) => st.tasks).find((tk) => tk.id === taskId)?.title ?? '';
      const ok = await dialog.confirm(rc.taskAvailCloseConfirm({ title }), rc.confirmCta.closeTask, true, { title: rc.confirmTitle });
      if (!ok) return;
    }
    setBusyTaskId(taskId);
    try {
      const res = await setRunTaskStatus({ ...ctx, taskId, status });
      const notes = [rc.taskAvailUpdated];
      if (status === 'closed' && (res.teamsMoved ?? 0) > 0) notes.push(rc.taskAvailClosedMoved({ n: res.teamsMoved ?? 0 }));
      if (status === 'paused' && res.teamsHolding > 0) notes.push(rc.taskAvailHolding({ n: res.teamsHolding }));
      if (status === 'paused' && (res.dependentsLocked?.length ?? 0) > 0) notes.push(rc.taskAvailPausedLocks({ n: res.dependentsLocked?.length ?? 0 }));
      // pause-never-strands: a pause the stage cannot spare is no longer refused; a team that runs
      // out of missions because of it moves on past it. Say so, so nobody waits for it to "unlock".
      if (status === 'paused' && res.stageUnwinnable) notes.push(rc.taskAvailPausedMovesOn);
      toast.success(notes.join('. '));
    } catch (e) {
      reportFailure(e, 'setRunTaskStatus');
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <PanelShell panel="taskAvailability">
      {stages === null ? (
        <div className="text-sm text-[--ink-3]">{rc.taskAvailLoading}</div>
      ) : stages.every((st) => st.tasks.length === 0) ? (
        <PanelEmpty panel="taskAvailability" />
      ) : (
        <div className="space-y-3">
          {stages.filter((st) => st.tasks.length > 0).map((st) => (
            <div key={st.id} className="space-y-1.5">
              <div dir="auto" className="text-[13px] uppercase tracking-widest text-[--ink-3]">{st.title}</div>
              {st.tasks.map((tk) => {
                const status = effectiveTaskStatus(tk, overrides);
                const label = status === 'paused' ? rc.taskAvailStatusPaused
                  : status === 'closed' ? rc.taskAvailStatusClosed
                    : rc.taskAvailStatusActive;
                const busy = busyTaskId === tk.id;
                return (
                  <div key={tk.id} className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-[--surface-2]">
                    <span dir="auto" className="flex-1 min-w-[8rem] text-sm text-[--ink-2]">{tk.title}</span>
                    <Badge color={status === 'active' ? 'zinc' : 'gold'}>{label}</Badge>
                    {status === 'active' ? (
                      <>
                        <Button variant={runActionVariant('pauseTask')} disabled={busy} onClick={() => apply(tk.id, 'paused')}>
                          {rc.taskAvailPause}
                        </Button>
                        <Button variant={runActionVariant('closeTask')} disabled={busy} onClick={() => apply(tk.id, 'closed')}>
                          {rc.taskAvailClose}
                        </Button>
                      </>
                    ) : (
                      <Button variant={runActionVariant('resumeTask')} disabled={busy} onClick={() => apply(tk.id, 'active')}>
                        {rc.taskAvailResume}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
}

// Photo approval queue (wave-e task 13): the manager's live review panel.
//
// Why a `teams` collection listener and not a query: `submitStationPhoto` stores a
// submission as a MAP FIELD on the team doc (`taskSubmissions[taskId]`), so there
// is nothing to index or filter on — a queue must read the team docs and flatten
// them. One listener covers the whole run; team docs already change constantly, so
// this is cheaper than the 5s listRunTeams poll this page already runs, and it is
// bounded by the per-run device cap. The flattening/ordering/status rules live in
// @rushpoint/shared (photoQueue) so this panel and the play-web StaffConsole can
// never disagree about what is pending or which actions are legal.
//
// The owner already has rules-level read on every team doc of its own run
// (firestore.rules, match /teams/{teamId}), so no rules or index change is needed.
//
// The queue itself is now computed by the page (the disclosure plan needs the
// pending count for a FOLDED group's badge, and a collapsed group renders no
// children), so this panel is presentational.
function PhotoReviewConsole({
  ctx, pending, reviewed, pendingCount, loadError, taskTitles, finishedTeamIds, onReviewed,
}: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  pending: SubmissionRow[];
  reviewed: SubmissionRow[];
  pendingCount: number;
  loadError: boolean;
  taskTitles: ReadonlyMap<string, string>;
  /** Teams past the finish line: their submissions still score, but block nobody. */
  finishedTeamIds: string[];
  /** Re-read the teams NOW, so a judged row leaves the queue at once. */
  onReviewed: () => void;
}) {
  const rc = useT().runConsole;

  // A per-row failure that OUTLIVES the toast. The row already stayed in the
  // queue on failure (there is no optimistic removal), but it looked exactly
  // like a row nobody had touched, so the organizer believed they had handled it
  // while the team was still standing still.
  const [failures, setFailures] = useState<ReviewFailures>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);

  // The wait clock. A minute tick is enough resolution for a queue measured in
  // minutes, and it keeps the panel from re-rendering the whole grid every second.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const items = useMemo(
    () => buildReviewQueueView(pending, { nowMs, finishedTeamIds, failures }),
    [pending, nowMs, finishedTeamIds, failures],
  );

  async function review(row: SubmissionRow, approved: boolean) {
    const key = submissionKey(row);
    // Legality first. Reject-after-approve is now LEGAL (change:
    // approval-can-be-undone) - the server removes exactly what the approval awarded,
    // so the old objection ("it would flip a status string while the points silently
    // stayed") no longer holds. Approve-after-approve is still a refused no op.
    const decision = decideReview(row.status, approved ? 'approve' : 'reject');
    if (!decision.send) {
      toast.error(decision.reason === 'alreadyApproved' ? rc.photoReviewRejectDisabled : rc.photoReviewAlreadyRejected);
      return;
    }
    // Undoing an approval MOVES A SCORE, so unlike an ordinary reject it asks first
    // and names the consequence. An ordinary pending reject costs nothing yet and
    // keeps its single note prompt.
    const isReversal = !approved && row.status === 'approved';
    if (isReversal && !(await dialog.confirm(
      rc.reverseApprovalConfirm({ team: row.displayName }),
      rc.reverseApprovalCta, true, { title: rc.reverseApprovalTitle },
    ))) return;
    let note = '';
    if (!approved) {
      // The reason is optional and the label says so, but the confirm button used to
      // read a generic "submit", which leaves an organizer mid-run unsure whether an
      // empty box will be taken. Naming the action makes the no-reason path obvious:
      // press it empty and the team is told they were rejected, with no reason given.
      const answer = await dialog.prompt(rc.photoReviewRejectPrompt, '', rc.photoReviewRejectCta);
      if (answer === null) return; // cancelled
      note = answer;
    }
    try {
      const res = await reviewStationSubmission({
        ...ctx, teamId: row.teamId, taskId: row.taskId, approved, ...(note ? { note } : {}),
      });
      setFailures((prev) => clearFailure(prev, key));
      // Say what it COST. An organizer who reverses an approval needs to see the
      // points come off, or they cannot tell a reversal from a status flip - which is
      // precisely the failure the server change exists to prevent.
      const delta = typeof res?.scoreDelta === 'number' ? res.scoreDelta : 0;
      toast.success(approved ? rc.photoReviewApproved
        : isReversal ? rc.reverseApprovalDone({ team: row.displayName, points: Math.abs(delta) })
          : rc.photoReviewRejected);
    } catch {
      toast.error(rc.photoReviewFailed);
      setFailures((prev) => recordFailure(prev, key, rc.photoReviewRowFailed({ team: row.displayName })));
    }
    // No optimistic removal: the row disappears because the snapshot says the
    // status left 'pending'. Optimism here would hide a failed review.
    //
    // But it must not wait for the next poll either. Measured in the running console:
    // the callable returned ok in 797ms and the row sat there for SECONDS afterwards,
    // while the only other signal - a toast - had already auto-dismissed at ~3.4s. An
    // organizer who pressed Reject, looked at the photo rather than the corner, and
    // then saw the row unchanged concluded nothing had happened. Ahiya reported exactly
    // that. So: re-read the teams immediately. Still the server's answer, just now
    // instead of later - which is why this is a refresh and not optimism.
    onReviewed();
  }

  // Per-row in-flight guard — a double-tapped Approve must fire ONE callable.
  // Keyed exactly like the StaffConsole so another row can still act meanwhile.
  const reviewAction = useAsyncAction<[SubmissionRow, boolean], void>(review, (row) => submissionKey(row));

  function clock(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString();
  }

  function Media({ row }: { row: SubmissionRow }) {
    if (!isRenderableMedia(row.photoUrl)) {
      return <div className="text-[13px] text-[--ink-3]">{rc.photoReviewNoPhoto}</div>;
    }
    if (row.mediaKind === 'audio') {
      return <audio controls preload="none" src={row.photoUrl} className="w-full" aria-label={rc.photoReviewAudio} />;
    }
    // A video submission fed to <img> renders as nothing at all — the reviewer saw
    // a bare link and had to leave the console to judge it. ClipTile shows the poster
    // and fetches nothing until play (video-upload-speed D7).
    if (row.mediaKind === 'video') {
      return (
        <ClipTile src={row.photoUrl} posterUrl={row.posterUrl} durationSec={row.mediaDurationSec}
          ariaLabel={rc.photoReviewVideo} className="w-full h-32 object-cover rounded-md bg-black" />
      );
    }
    return (
      <a href={row.photoUrl} target="_blank" rel="noreferrer">
        <img src={row.photoUrl} alt={rc.photoReviewAlt} loading="lazy" className="w-full h-32 object-cover rounded-md" />
      </a>
    );
  }

  // The task's NAME, not the raw Firestore id the queue used to print where a
  // task's name belongs (change: run-console-progressive-disclosure).
  const taskLabel = (taskId: string) => resolveTaskLabel(taskId, taskTitles, (id) => rc.unknownTask({ id }));

  // How long this team has been standing still, in words. The panel used to
  // print a wall-clock time and leave the organizer to subtract, per row, on a
  // phone, while walking — so in practice nobody knew who had waited longest.
  function waitLabel(waitMinutes: number | null): string {
    if (waitMinutes === null) return rc.photoReviewWaitingUnknown;
    if (waitMinutes < 1) return rc.photoReviewWaitingJustNow;
    return rc.photoReviewWaiting({ minutes: waitMinutes });
  }
  const WAIT_TONE = {
    fresh: 'text-[--ink-3]',
    waiting: 'text-ink-amber',
    overdue: 'text-ink-alert font-medium',
  } as const;

  // Keyboard, scoped to the queue container and NEVER to `document`: a creator
  // typing an announcement elsewhere on this page must not be able to approve a
  // photograph by typing the letter "a".
  function onQueueKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const k = e.key.toLowerCase();
    if (k === 'j' || k === 'k') {
      const next = moveFocus(items, focusKey, k === 'j' ? 1 : -1);
      if (next) { e.preventDefault(); setFocusKey(next); }
      return;
    }
    if (k !== 'a' && k !== 'r') return;
    const item = items.find((i) => i.key === focusKey);
    if (!item || reviewAction.isBusy(item.key)) return;
    e.preventDefault();
    void reviewAction.run(item.row, k === 'a').catch(() => undefined);
  }

  return (
    <PanelShell
      panel="photoReview"
      badge={pendingCount > 0 ? <Badge color="gold">{rc.photoReviewCount({ n: pendingCount })}</Badge> : undefined}
    >
      {/* A failed load must NOT look like an empty queue: at a live event that is
          a manager silently missing submissions (change: run-console-clarity). */}
      {loadError && (
        <p className="text-[13px] text-ink-alert mb-3" role="status">{rc.photoReviewLoadError}</p>
      )}

      {items.length === 0
        ? (loadError ? null : <PanelEmpty panel="photoReview" />)
        : (
          <>
            <p className="text-[13px] text-[--ink-3] mb-2">{rc.photoReviewKeyboardHint}</p>
            <div
              role="list"
              aria-label={rc.photoReviewQueueLabel}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              onKeyDown={onQueueKeyDown}
            >
              {items.map((item) => {
                const row = item.row;
                const key = item.key;
                const focused = key === focusKey;
                return (
                  <div
                    key={key}
                    role="listitem"
                    tabIndex={focused || (focusKey === null && item === items[0]) ? 0 : -1}
                    onFocus={() => setFocusKey(key)}
                    className={`rounded-lg bg-[--surface-2] p-2 outline-none ${focused ? 'ring-2 ring-rp-amber' : ''} ${
                      /* review-wait-alarm: the card itself ages, amber from 20 s, red from 60 s. */
                      ({ fresh: '', amber: 'border-2 border-rp-amber', red: 'border-2 border-rp-alert' } as const)[
                        reviewRowTone(Date.now() - Date.parse(row.submittedAt || ''))]}`}
                  >
                    <Media row={row} />
                    <div dir="auto" className="text-xs text-[--ink-2] truncate mt-2">{row.displayName}</div>
                    {row.senderName && <div dir="auto" className="text-[13px] text-[--ink-3] truncate">{rc.mediaSentBy({ name: row.senderName })}</div>}
                    {/* One formatter, not a bare prefix glued to a name: the old
                        concatenation rendered "task Old Market". */}
                    <div dir="auto" className="text-[13px] text-[--ink-3] truncate">
                      {rc.photoReviewTaskLine({ name: taskLabel(row.taskId) })}
                    </div>
                    <div className={`text-[13px] ${WAIT_TONE[item.tier]}`}>
                      {waitLabel(item.waitMinutes)}
                    </div>
                    {item.tier === 'overdue' && !item.teamFinished && (
                      <div className="text-[13px] text-ink-alert">{rc.photoReviewOverdue}</div>
                    )}
                    {item.teamFinished && (
                      <div className="text-[13px] text-[--ink-3]">{rc.photoReviewTeamFinished}</div>
                    )}
                    {row.submittedAt && (
                      <div className="text-[13px] text-[--ink-3]">
                        {rc.photoReviewSubmittedAt({ time: clock(row.submittedAt) })}
                      </div>
                    )}
                    {item.failure && (
                      <p dir="auto" className="text-[13px] text-ink-alert mt-1" role="alert">{item.failure}</p>
                    )}
                    <div className="flex items-center gap-2 mt-2">
                      <Button
                        variant={runActionVariant('approvePhoto')}
                        className="flex-1"
                        disabled={reviewAction.isBusy(key)}
                        onClick={() => { void reviewAction.run(row, true).catch(() => undefined); }}
                      >
                        {item.failure ? rc.photoReviewRetry : rc.photoReviewApprove}
                      </Button>
                      <Button
                        variant={runActionVariant('rejectPhoto')}
                        className="flex-1"
                        disabled={reviewAction.isBusy(key)}
                        onClick={() => { void reviewAction.run(row, false).catch(() => undefined); }}
                      >
                        {rc.photoReviewReject}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

      {reviewed.length > 0 && (
        <div className="mt-4">
          <div className="text-[13px] text-[--ink-3] mb-2">{rc.photoReviewRecent}</div>
          <div className="space-y-1">
            {reviewed.map((row) => {
              const key = submissionKey(row);
              // An APPROVED row can now be UNDONE (change: approval-can-be-undone).
              // This button used to be hardcoded `disabled`, and its reason said the
              // server had no score clawback - which was true when it was written and
              // is not any more. Leaving it disabled would have shipped a server
              // feature nobody could reach: bank photo missions default to
              // autoApprove, so "approved" was the state a photo of somebody's hand
              // ended up in, with the only button greyed out.
              //
              // An already-REJECTED row stays disabled: re-rejecting really is a no op
              // that would only re-open the note prompt and fire a pointless callable.
              const canUndo = row.status === 'approved';
              return (
                <div key={key} className="flex items-center gap-2 text-[13px]">
                  <span className={row.status === 'approved' ? 'text-ink-fire' : 'text-ink-alert'}>
                    {row.status === 'approved' ? rc.photoReviewTagApproved : rc.photoReviewTagRejected}
                  </span>
                  <span dir="auto" className="text-[--ink-2] truncate flex-1">{row.displayName}</span>
                  <span dir="auto" className="text-[--ink-3] truncate">{taskLabel(row.taskId)}</span>
                  <button
                    // A real hit area WITHOUT a forced width: the house TAP_INLINE is
                    // a fixed 44x44 square, correct for a glyph and wrong for a text
                    // label, which it would clip. `min-h` plus padding and a negative
                    // margin gives the same 44px target while the row keeps its
                    // density - the same shape play-web uses for its text controls.
                    className={canUndo
                      ? 'inline-flex items-center min-h-[44px] px-2 -my-2 shrink-0 text-ink-alert font-medium hover:underline disabled:opacity-50'
                      : 'text-[--ink-3] disabled:text-[--ink-4] disabled:cursor-not-allowed'}
                    disabled={!canUndo || reviewAction.busy}
                    onClick={canUndo ? () => { void reviewAction.run(row, false); } : undefined}
                    title={canUndo ? rc.reverseApprovalTitle : rc.photoReviewAlreadyRejected}
                  >
                    {canUndo ? rc.reverseApprovalCta : rc.photoReviewAlreadyRejected}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </PanelShell>
  );
}

// Live photo feed console (change: live-photo-feed): the run's active feed items
// (owner reads the collection directly; server writes only) with a hide action.
// The feed listener moved to the page so a FOLDED moderation group can report
// its contents; this panel renders what it is given.
type FeedItemRow = {
  id: string; taskTitle: string; teamName: string; photoUrl: string;
  mediaKind?: 'photo' | 'audio' | 'video';
  posterUrl?: string; mediaDurationSec?: number;
  reactions?: Record<string, number>; createdAt?: string;
};

function FeedConsole({ ownerUid, gameId, runId, items }: { ownerUid: string; gameId: string; runId: string; items: FeedItemRow[] }) {
  const rc = useT().runConsole;
  const reportFailure = useCallFailureToast();

  async function hide(itemId: string) {
    if (!(await dialog.confirm(rc.feedHideConfirm, undefined, true))) return;
    // A creator hiding a photo from a PROJECTED feed and being told nothing when
    // it fails is the worst shape this bug takes: they walk away believing the
    // picture is gone while it is still on the wall.
    try { await hideFeedItem({ ownerUid, gameId, runId, itemId }); }
    catch (e) { reportFailure(e, 'hideFeedItem'); }
  }

  return (
    <PanelShell
      panel="feed"
      badge={items.length > 0 ? <Badge>{rc.feedCount({ n: items.length })}</Badge> : undefined}
    >
      {items.length === 0 && <PanelEmpty panel="feed" />}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {items.map((item) => (
          <div key={item.id} className="rounded-lg bg-[--surface-2] overflow-hidden">
            {item.mediaKind === 'video' ? (
              <ClipTile src={item.photoUrl} posterUrl={item.posterUrl} durationSec={item.mediaDurationSec}
                className="w-full h-28 object-cover bg-black" />
            ) : (
              <img src={item.photoUrl} alt="" loading="lazy" className="w-full h-28 object-cover" />
            )}
            <div className="p-2">
              <div dir="auto" className="text-xs text-[--ink-2] truncate">{item.teamName}</div>
              <div dir="auto" className="text-[13px] text-[--ink-3] truncate">{item.taskTitle}</div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[13px] text-[--ink-3] font-mono">
                  {Object.values(item.reactions ?? {}).reduce((a, n) => a + n, 0) || ''}
                  {Object.values(item.reactions ?? {}).reduce((a, n) => a + n, 0) > 0 ? <Icon name="heart" className="w-3.5 h-3.5 inline-block align-text-bottom ms-1 fill-current" /> : null}
                </span>
                {/* Hiding a player's photo is cautionary, so it is classified
                    like every other console control rather than styled ad hoc. */}
                <Button
                  variant={runActionVariant('hideFeedPhoto')}
                  className="min-h-0 px-2 py-0.5 text-[13px] rounded-lg"
                  onClick={() => void hide(item.id)}
                >
                  {rc.feedHideAction}
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </PanelShell>
  );
}

// Run media gallery (change: run-media-gallery-and-video-feed): every renderable
// photo/video submission for the run, ANY review status — the thing the photo
// review queue's pending/reviewed split structurally cannot show (an
// autoApproved item never enters `pending`; `reviewed` is capped and text-only).
// A manager tool, not a work queue: no approve/reject here, that stays in
// PhotoReviewConsole. This panel only shows what exists and lets it be
// downloaded.
const MEDIA_DOWNLOAD_DELAY_MS = 250;

function RunMediaGalleryConsole({ rows, taskTitles, onOpenMoments }: { rows: SubmissionRow[]; taskTitles: ReadonlyMap<string, string>; onOpenMoments: () => void }) {
  const rc = useT().runConsole;
  const tm = useT().moments;
  const [downloading, setDownloading] = useState(false);
  const taskLabel = (taskId: string) => resolveTaskLabel(taskId, taskTitles, (id) => rc.unknownTask({ id }));

  const STATUS_LABEL: Record<SubmissionRow['status'], string> = {
    pending: rc.mediaGalleryStatusPending,
    approved: rc.mediaGalleryStatusApproved,
    rejected: rc.mediaGalleryStatusRejected,
  };
  const STATUS_TONE: Record<SubmissionRow['status'], string> = {
    pending: 'text-ink-amber',
    approved: 'text-ink-fire',
    rejected: 'text-ink-alert',
  };

  // One file at a time, spaced out: a burst of same-tick downloads reads to some
  // browsers as a popup flood and gets throttled to fewer files than were asked
  // for. This is a manager power tool run occasionally, not a hot path, so a
  // small delay per file costs nothing anyone will notice.
  async function downloadAll() {
    if (downloading || rows.length === 0) return;
    setDownloading(true);
    try {
      for (const row of rows) {
        // A row still uploading has no file to save yet (background-media-upload).
        if (!isRenderableMedia(row.photoUrl)) continue;
        // This was the ONE call site that already did it correctly (attach → click
        // → remove); it is now the shared helper, so the correctness travels.
        // `?download=1` is what actually saves it: the `download` attribute inside
        // downloadUrl is IGNORED cross-origin, so without the server's own
        // Content-Disposition this opened each file in a tab instead
        // (change: download-actually-downloads).
        downloadUrl(mediaDownloadUrl(row.photoUrl), `${row.teamId}-${row.taskId}`);
        await new Promise((resolve) => setTimeout(resolve, MEDIA_DOWNLOAD_DELAY_MS));
      }
    } finally {
      setDownloading(false);
    }
  }

  function Media({ row }: { row: SubmissionRow }) {
    if (!isRenderableMedia(row.photoUrl)) {
      return row.mediaPending
        ? <div className="h-32 rounded-md bg-[--surface-2] flex items-center justify-center p-2 text-center text-[13px] text-[--ink-2]" dir="auto" data-testid="media-uploading">{rc.mediaGalleryUploading}</div>
        : <div className="text-[13px] text-[--ink-3]">{rc.mediaGalleryNoMedia}</div>;
    }
    if (row.mediaKind === 'audio') {
      return <audio controls preload="none" src={row.photoUrl} className="w-full" />;
    }
    if (row.mediaKind === 'video') {
      return (
        <ClipTile src={row.photoUrl} posterUrl={row.posterUrl} durationSec={row.mediaDurationSec}
          ariaLabel={rc.mediaGalleryVideoAria} className="w-full h-32 object-cover rounded-md bg-black" />
      );
    }
    return <img src={row.photoUrl} alt={rc.mediaGalleryAlt} loading="lazy" className="w-full h-32 object-cover rounded-md" />;
  }

  // Only files that exist can be downloaded; a row still uploading is shown but not counted here.
  const readyCount = rows.filter((r) => isRenderableMedia(r.photoUrl)).length;
  return (
    <PanelShell
      panel="mediaGallery"
      badge={rows.length > 0 ? <Badge>{rc.mediaGalleryCount({ n: rows.length })}</Badge> : undefined}
      actions={readyCount > 0 ? (
        <div className="flex items-center gap-2">
          <Button className="min-h-0 px-3 py-1.5 text-xs rounded-lg" onClick={onOpenMoments}>
            <Icon name="play" className="w-3.5 h-3.5 me-1" />{tm.open}
          </Button>
          <Button
            variant="subtle"
            className="min-h-0 px-3 py-1.5 text-xs rounded-lg"
            disabled={downloading}
            onClick={() => void downloadAll()}
          >
            {rc.mediaGalleryDownloadAll({ n: readyCount })}
          </Button>
        </div>
      ) : undefined}
    >
      {rows.length === 0
        ? <PanelEmpty panel="mediaGallery" />
        : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {rows.map((row) => {
              const key = submissionKey(row);
              return (
                <div key={key} className="rounded-lg bg-[--surface-2] p-2">
                  <Media row={row} />
                  <div dir="auto" className="text-xs text-[--ink-2] truncate mt-2">{row.displayName}</div>
                  {row.senderName && <div dir="auto" className="text-[13px] text-[--ink-3] truncate">{rc.mediaSentBy({ name: row.senderName })}</div>}
                  <div dir="auto" className="text-[13px] text-[--ink-3] truncate">
                    {rc.mediaGalleryTaskLine({ name: taskLabel(row.taskId) })}
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span className={`text-[13px] ${STATUS_TONE[row.status]}`}>
                      {approvedAutomatically(row) ? rc.mediaGalleryStatusApprovedAuto : STATUS_LABEL[row.status]}
                    </span>
                    {isRenderableMedia(row.photoUrl) && (
                      <a
                        href={mediaDownloadUrl(row.photoUrl)}
                        download={`${row.teamId}-${row.taskId}`}
                        rel="noreferrer"
                        className="text-[13px] font-semibold text-ink-fire hover:underline"
                      >
                        {rc.mediaGalleryDownloadOne}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </PanelShell>
  );
}

// Team ↔ HQ chat (change: team-hq-chat): per-team threads. The owner reads the
// whole chat collection (rules grant it) via one snapshot and replies as HQ. A
// thread with new messages since it was last opened shows an unread badge (local).
interface ChatThreadRow { teamId: string; messages: ChatMessage[]; updatedAt: string }

// The thread listener and the read/unread bookkeeping moved to the page, which
// needs the unread count for the folded moderation badge.
function ChatConsole({ ctx, teams, threads: storedThreads, selfUid, markerFor, onRead, focus }: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  teams: RunTeamRow[];
  threads: ChatThreadRow[];
  selfUid: string;
  markerFor: (teamId: string) => ChatSeenMarker;
  onRead: (teamId: string, messages: ChatMessage[]) => void;
  /** Open this team's thread now (issue 25: the chat button on an SOS card). */
  focus?: { teamId: string; nonce: number } | null;
}) {
  const rc = useT().runConsole;
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  // A team that has never written has no thread document yet; the one HQ was sent to still gets an
  // empty thread to write in (sendTeamChatMessage creates the document).
  const threads = focus && !storedThreads.some((th) => th.teamId === focus.teamId)
    ? [{ teamId: focus.teamId, messages: [], updatedAt: '' } as ChatThreadRow, ...storedThreads]
    : storedThreads;
  useEffect(() => { if (focus) setOpenTeam(focus.teamId); }, [focus]);
  const reportFailure = useCallFailureToast();

  // Keep the currently-open thread marked read as its message count grows — an HQ
  // reply (or a message that arrives while HQ is watching) must not re-badge the
  // very thread being read. Without this, sending a reply flags it "unread".
  useEffect(() => {
    if (!openTeam) return;
    const th = threads.find((x) => x.teamId === openTeam);
    if (!th) return;
    onRead(openTeam, th.messages);
  }, [openTeam, threads, onRead]);

  // A team's NAME, never a truncated document id.
  const nameFor = (teamId: string) => resolveTeamLabel(teamId, teams, (id) => rc.unknownTeam({ id }));

  function expand(teamId: string, messages: ChatMessage[]) {
    setOpenTeam((cur) => {
      const next = cur === teamId ? null : teamId;
      if (next) onRead(teamId, messages);
      return next;
    });
  }

  // Keeping the draft for a retry was right; saying nothing about why it is still
  // sitting there was not. TeamChatThread keeps the draft when this returns false.
  async function reply(teamId: string, text: string): Promise<boolean> {
    try {
      await sendTeamChatMessage({ ...ctx, teamId, text });
      return true;
    } catch (e) {
      reportFailure(e, 'sendTeamChatMessage');
      return false;
    }
  }

  const totalUnread = threads.reduce(
    (n, th) => n + (countUnreadChatMessages(th.messages, markerFor(th.teamId), selfUid) > 0 ? 1 : 0), 0);

  return (
    <PanelShell
      panel="chat"
      badge={totalUnread > 0 ? <Badge color="cyan">{rc.chip.unreadChats({ n: totalUnread })}</Badge> : undefined}
    >
      {/* The chat destination is present for the whole live run now, so it has to
          say "nobody has written" rather than vanish (change: run-console-clarity). */}
      {threads.length === 0 && <PanelEmpty panel="chat" />}
      <div className="space-y-2">
        {threads.map((th) => {
          const last = th.messages[th.messages.length - 1];
          const unread = countUnreadChatMessages(th.messages, markerFor(th.teamId), selfUid) > 0;
          const expanded = openTeam === th.teamId;
          return (
            <div key={th.teamId} className="rounded-lg bg-[--surface-2] p-3">
              <button className="w-full text-start" onClick={() => expand(th.teamId, th.messages)}>
                <div className="flex items-center justify-between gap-2">
                  <span dir="auto" className="text-sm font-medium text-[--ink-2] truncate">{nameFor(th.teamId)}</span>
                  {unread && <span className="shrink-0 inline-flex items-center rounded-full bg-neon-blue/20 text-neon-blue px-2 py-0.5 text-[13px] font-semibold">{rc.chatUnread}</span>}
                </div>
                {last && <div dir="auto" className="text-[13px] text-[--ink-3] truncate mt-0.5">{last.from === 'hq' ? `${rc.chatHq}: ` : ''}{last.text}</div>}
              </button>
              {expanded && (
                <div className="mt-2">
                  <TeamChatThread messages={th.messages} onSend={(text) => reply(th.teamId, text)} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </PanelShell>
  );
}

// ─── Staff ↔ admin channel, organizer side (staff-console-field-ops) ─────────
//
// The counterpart to the section in play-web's StaffConsole. ONE shared thread per
// run, so unlike ChatConsole above there is no per-team list and no thread picker —
// the whole panel is the conversation.
//
// Kept separate from the team chat on purpose: this is where marshals report field
// problems and ask for exceptions, and firestore.rules deliberately excludes
// participants from it. Merging the two surfaces would make that boundary a
// rendering detail rather than a rule.
function StaffChannelConsole({ ctx, selfUid }: {
  ctx: { ownerUid: string; gameId: string; runId: string };
  selfUid: string;
}) {
  const rc = useT().runConsole;
  const [messages, setMessages] = useState<StaffChannelMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const reportFailure = useCallFailureToast();

  useEffect(() => {
    const ref = doc(db, FIRESTORE_PATHS.runStaffChannel(ctx.ownerUid, ctx.gameId, ctx.runId));
    return onSnapshot(ref, (snap) => {
      const data = snap.data() as { messages?: StaffChannelMessage[] } | undefined;
      setMessages(data?.messages ?? []);
    }, () => setMessages([]));
  }, [ctx.ownerUid, ctx.gameId, ctx.runId]);

  async function send() {
    const clean = draft.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await sendStaffChannelMessage({ ...ctx, text: clean });
      setDraft('');
    }
    // Same rule as the team chat: keep the draft, but say why it is still there.
    catch (e) { reportFailure(e, 'sendStaffChannelMessage'); }
    finally { setBusy(false); }
  }

  return (
    <PanelShell panel="staffChannel">
      {messages.length === 0 && <PanelEmpty panel="staffChannel" />}
      <div className="space-y-2">
        {messages.length > 0 && (
          <div className="max-h-64 overflow-y-auto flex flex-col gap-1.5">
            {messages.map((m) => {
              // The organizer reading this panel IS the admin, so their own lines
              // sit right and everything else (every marshal) sits left.
              const mine = staffChannelMessageSide(m, selfUid) === 'me';
              return (
                <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <span className="text-[13px] text-[--ink-3]">{mine ? rc.chatHq : m.senderName}</span>
                  <div
                    dir="auto"
                    className={`max-w-[80%] rounded-2xl px-3 py-1.5 text-sm text-start ${
                      mine
                        ? 'bg-neon-blue/15 border border-neon-blue/40 text-[--ink-1]'
                        : 'bg-app-card border border-[--rp-border] text-[--ink-2]'
                    }`}
                  >{m.text}</div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void send(); } }}
            maxLength={CHAT_TEXT_MAX_LEN}
            dir="auto"
            disabled={busy}
            placeholder={rc.staffChannelPlaceholder}
            className="flex-1"
          />
          <Button variant={runActionVariant('sendChatReply')} onClick={() => void send()} disabled={busy || !draft.trim()}>
            {rc.chatSend}
          </Button>
        </div>
      </div>
    </PanelShell>
  );
}

// Movement heatmap panel (change: movement-heatmap): on demand, loads the run's
// foot-traffic density and renders it as a MapLibre heat layer over the play area.
function HeatmapPanel({ accessCode }: { accessCode: string }) {
  const t = useT();
  const [data, setData] = useState<RunHeatmapResult | null>(null);
  const [busy, setBusy] = useState(false);
  // Surface a failed load instead of a silent blank (change: fix-post-run-analytics-visibility).
  // Kept opt-in (the GPS track can be heavy) — no auto-load.
  const [err, setErr] = useState('');

  async function load() {
    setBusy(true);
    setErr('');
    try { setData(await getRunHeatmap({ code: accessCode })); }
    catch { setErr(t.runConsole.analyticsError); }
    finally { setBusy(false); }
  }

  return (
    <PanelShell
      panel="heatmap"
      actions={!data
        ? <Button variant={runActionVariant('loadHeatmap')} disabled={busy} onClick={load}>{t.runConsole.heatmapLoad}</Button>
        : undefined}
    >
      {err && !data && <div className="text-sm text-danger" role="status">{err}</div>}
      {data && (
        data.pointCount === 0
          ? <PanelEmpty panel="heatmap" />
          : (
            <div className="space-y-2">
              <div className="text-sm text-[--ink-3]">{t.runConsole.heatmapPoints({ n: data.pointCount })}</div>
              <HeatmapMap cells={data.cells} className="h-80" />
            </div>
          )
      )}
    </PanelShell>
  );
}

// ─── Post-run summary panel (run-summary-report) ──────────────────────────────
// Auto-loads once the run is finished: a one-glance organizer report folding
// standings + completion + feedback digest, plus a note that the same summary is
// emailed to the organizer. Mirrors AnalyticsPanel's load pattern.
function RunSummaryPanel({ accessCode, reportHref }: { accessCode: string; reportHref: string }) {
  const t = useT();
  const [data, setData] = useState<RunSummary | null>(null);
  const [err, setErr] = useState('');
  // Localized issue labels (same mapping as FeedbackPanel) so a Hebrew UI never
  // shows the raw English issue enum.
  const issueLabel: Record<string, string> = {
    gps: t.runConsole.feedbackIssueGps, photo: t.runConsole.feedbackIssuePhoto,
    station_code: t.runConsole.feedbackIssueStationCode, task_unclear: t.runConsole.feedbackIssueTaskUnclear,
    slow: t.runConsole.feedbackIssueSlow, other: t.runConsole.feedbackIssueOther,
  };

  useEffect(() => {
    let alive = true;
    getRunSummary({ code: accessCode })
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setErr(t.runConsole.analyticsError); });
    return () => { alive = false; };
  }, [accessCode, t]);

  return (
    <PanelShell panel="runSummary">
      {/* The way through to the per-player report and its spreadsheet export
          (change: post-run-player-report). Rendered ABOVE the aggregate and
          regardless of whether the aggregate loaded: this link is the only route
          into the report from inside the console, and a failed summary fetch must
          not take it down with it. */}
      <a
        href={reportHref}
        className="inline-flex items-center gap-1.5 mb-3 text-sm font-medium text-ink-fire hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60"
      >
        <Icon name="chart" className="w-4 h-4" /> {t.runConsole.summaryOpenReport}
      </a>
      {/* A failed load and an empty report are different things and used to be
          the same grey line (change: run-console-clarity). */}
      {err && !data && <div className="text-sm text-danger" role="status">{err}</div>}
      {!data && !err && <PanelEmpty panel="runSummary" />}
      {data && (
        <div className="space-y-3">
          {/* Standings */}
          <div>
            <div className="text-xs text-[--ink-3] mb-1">{t.runConsole.summaryStandings}</div>
            {data.standings.length === 0 ? (
              <div className="text-sm text-[--ink-3]">{t.runConsole.summaryNoData}</div>
            ) : (
              <ol className="space-y-0.5">
                {data.standings.slice(0, 5).map((s) => (
                  <li key={s.teamId} className="flex items-center justify-between text-sm">
                    <span dir="auto">{s.rank}. {s.teamName}</span>
                    <span className="font-mono text-[--ink-3]">{s.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          {/* Completion headline */}
          <div>
            <div className="text-xs text-[--ink-3] mb-1">{t.runConsole.summaryCompletion}</div>
            <div className="text-sm text-[--ink-3]">
              {t.runConsole.summaryTeams({ n: data.completion.teamCount })}
              {' · '}
              {t.runConsole.summaryCompletionRate({ pct: Math.round(data.completion.overallCompletionRate * 100) })}
              {' · '}
              {t.runConsole.summaryPhotos({ n: data.completion.photoCount })}
            </div>
          </div>
          {/* Feedback digest */}
          <div>
            <div className="text-xs text-[--ink-3] mb-1">{t.runConsole.summaryFeedback}</div>
            <div className="text-sm text-[--ink-3] space-y-1">
              <div>
                {t.runConsole.feedbackResponseRate({ n: data.feedback.responseCount, total: data.feedback.participantCount })}
                {' · '}
                {t.runConsole.feedbackRecommend({ pct: Math.round(data.feedback.recommendScore * 100) })}
              </div>
              {data.feedback.topIssues.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {data.feedback.topIssues.map((it) => (
                    <Badge key={it.issue}>
                      {resolveEnumLabel(it.issue, issueLabel, (id) => t.runConsole.unknownIssue({ id }))} · {it.count}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="text-xs text-[--ink-3]">{t.runConsole.summaryEmailNote}</div>
        </div>
      )}
    </PanelShell>
  );
}


function AnalyticsPanel({ accessCode, gameId, runId }: { accessCode: string; gameId: string; runId: string }) {
  const t = useT();
  const b = t.builder;
  // Localized task-type labels — never show raw English enum values in a Hebrew UI.
  const TYPE_LABEL: Record<string, string> = {
    field: b.typeField, self_report: b.typeSelfReport, smart_station: b.typeStation,
    photo: b.typePhoto, quiz: b.typeQuiz, numeric: b.typeNumeric,
    geofence: b.typeGeofence, sequence: b.typeSequence, survey: b.typeSurvey,
  };
  const [data, setData] = useState<RunAnalyticsResult | null>(null);
  const [busy, setBusy] = useState(false);
  // Post-run visibility (change: fix-post-run-analytics-visibility): surface load
  // failures instead of leaving a silently-blank card, and auto-load on mount so
  // the creator sees the numbers without hunting for a button.
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    try { setData(await getRunAnalytics({ code: accessCode })); }
    catch { setErr(t.runConsole.analyticsError); }
    finally { setBusy(false); }
  }, [accessCode, t]);

  useEffect(() => { void load(); }, [load]);

  // run-event-log (race 10.12 debrief #26): every answer typed, every arrival verdict, every GPS
  // failure, as one CSV the organizer can sort. The server caps it and says when it did.
  const [logNote, setLogNote] = useState('');
  const [logBusy, setLogBusy] = useState(false);
  async function exportEventLog() {
    setLogBusy(true);
    setLogNote(t.runConsole.eventLogBusy);
    try {
      const r = await exportRunEvents({ gameId, runId });
      if (r.count === 0) { setLogNote(t.runConsole.eventLogEmpty); return; }
      // The server's CSV already starts with a BOM; the helper adds its own.
      saveCsv(r.csv.replace(/^\uFEFF/, ''), `run-events-${accessCode}.csv`);
      setLogNote(r.truncated ? t.runConsole.eventLogTruncated(r.count) : t.runConsole.eventLogDone(r.count));
    } catch {
      setLogNote(t.runConsole.eventLogError);
    } finally {
      setLogBusy(false);
    }
  }

  // Export the loaded per-task analytics as a CSV file (pure client-side; no
  // callable). One row per task, header row included; downloaded via a blob URL.
  function exportCsv() {
    if (!data) return;
    // Deliberately NOT translated: these are machine readable column names that
    // a spreadsheet or a script keys on, not UI copy. Translating them would
    // silently break every saved analysis. // i18n-ignore machine-columns
    const header = ['task_id', 'type', 'attempts', 'completions', 'completion_rate', 'median_ms', 'p90_ms', 'hints', 'skips'];
    const esc = (v: string | number) => {
      let s = String(v);
      // Neutralize spreadsheet formula injection: a leading =,+,-,@ makes Excel treat a
      // (creator-authored) task id as a formula. Prefix a quote to force literal text.
      if (/^[=+\-@]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = data.tasks.map((task) => [
      task.taskId, task.type, task.attempts, task.completions,
      task.completionRate.toFixed(4), task.medianMs, task.p90Ms, task.hintCount, task.skips,
    ]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    // The helper owns the UTF-8 BOM (so Excel opens Hebrew correctly) and the
    // deferred revoke (so the file actually arrives outside Chrome).
    saveCsv(csv, `run-analytics-${accessCode}.csv`);
  }

  return (
    <PanelShell
      panel="analytics"
      actions={(
        <>
          {data && data.tasks.length > 0 && (
            <Button variant={runActionVariant('exportAnalyticsCsv')} onClick={exportCsv}>{t.runConsole.analyticsExport}</Button>
          )}
          {!data && <Button variant={runActionVariant('loadAnalytics')} disabled={busy} onClick={load}>{t.runConsole.analyticsLoad}</Button>}
          <Button variant={runActionVariant('exportAnalyticsCsv')} disabled={logBusy} onClick={() => { void exportEventLog(); }}>{t.runConsole.eventLogExport}</Button>
        </>
      )}
    >
      {logNote && <div className="text-sm text-[--ink-2]" role="status">{logNote}</div>}
      {err && !data && <div className="text-sm text-danger" role="status">{err}</div>}
      {data && (
        data.tasks.length === 0 ? (
          <PanelEmpty panel="analytics" />
        ) : (
          <div className="space-y-2">
            <div className="text-sm text-[--ink-3]">{t.runConsole.analyticsOverall({ pct: Math.round(data.overallCompletionRate * 100) })}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[--ink-3] text-xs text-start">
                  <tr>
                    <th className="text-start font-medium py-1">{t.runConsole.colTask}</th>
                    <th className="text-start font-medium py-1">{t.runConsole.colDone}</th>
                    <th className="text-start font-medium py-1">{t.runConsole.colRate}</th>
                    <th className="text-start font-medium py-1">{t.runConsole.colMedian}</th>
                    <th className="text-start font-medium py-1">{t.runConsole.colHints}</th>
                    <th className="text-start font-medium py-1">{t.runConsole.colSkips}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.tasks.map((task) => (
                    <tr key={task.taskId} className="border-t border-[--rp-border]">
                      <td className="py-1.5">
                        <Icon name={TYPE_ICON[task.type] ?? 'puzzle'} className="w-4 h-4 inline-block align-text-bottom" />{' '}
                        {resolveEnumLabel(task.type, TYPE_LABEL, (id) => t.runConsole.unknownTaskType({ id }))}
                      </td>
                      <td className="py-1.5">{task.completions}/{task.attempts}</td>
                      <td className="py-1.5">{Math.round(task.completionRate * 100)}%</td>
                      <td className="py-1.5 font-mono">{fmtMs(task.medianMs)}</td>
                      <td className="py-1.5">{task.hintCount}</td>
                      <td className="py-1.5">{task.skips}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </PanelShell>
  );
}


// ─── Post-game feedback panel (post-game-feedback) ────────────────────────────
// Auto-loads once the run is finished: response rate, per-dimension averages,
// difficulty/smoothness breakdowns, reported issues, and every free comment,
// with per-respondent drill-down to the full individual response.
const FIVE_DIMS: FeedbackRatingKey[] = ['overall', 'content', 'bonding', 'recommend'];

function FeedbackPanel({ gameId, runId }: { gameId?: string; runId?: string }) {
  const t = useT();
  const [data, setData] = useState<{ summary: RunFeedbackSummary; responses: RunFeedback[] } | null>(null);
  const [open, setOpen] = useState<RunFeedback | null>(null);
  // Escape closes the drill-down. `active` is the open flag: this component keeps
  // rendering the panel behind the modal, so an always-on listener would fire
  // with nothing open.
  useModalDismiss(() => setOpen(null), undefined, open !== null);
  // Surface a failed load instead of a silent blank (change: fix-post-run-analytics-visibility).
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!gameId || !runId) return;
    let alive = true;
    setErr('');
    getRunFeedbackSummary({ gameId, runId })
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setErr(t.runConsole.analyticsError); });
    return () => { alive = false; };
  }, [gameId, runId, t]);

  const dimLabel: Record<FeedbackRatingKey, string> = {
    overall: t.runConsole.feedbackDimOverall, content: t.runConsole.feedbackDimContent,
    bonding: t.runConsole.feedbackDimBonding, recommend: t.runConsole.feedbackDimRecommend,
    difficulty: t.runConsole.feedbackDifficulty, smoothness: t.runConsole.feedbackSmoothness,
  };
  const issueLabel: Record<FeedbackIssue, string> = {
    gps: t.runConsole.feedbackIssueGps, photo: t.runConsole.feedbackIssuePhoto,
    station_code: t.runConsole.feedbackIssueStationCode, task_unclear: t.runConsole.feedbackIssueTaskUnclear,
    slow: t.runConsole.feedbackIssueSlow, other: t.runConsole.feedbackIssueOther,
  };

  const s = data?.summary;
  const responses = data?.responses ?? [];
  const comments = responses.filter((r) => r.comment && r.comment.trim());

  return (
    <PanelShell
      panel="feedback"
      actions={s ? <span className="text-xs text-[--ink-3]">{t.runConsole.feedbackResponseRate({ n: s.responseCount, total: s.participantCount })}</span> : undefined}
    >
      {err && !s && <div className="text-sm text-danger" role="status">{err}</div>}
      {!s ? null : s.responseCount === 0 ? (
        <PanelEmpty panel="feedback" />
      ) : (
        <div className="space-y-4">
          {s.ratings.recommend && (
            <div className="text-sm text-ink-fire">{t.runConsole.feedbackRecommend({ pct: Math.round(s.recommendScore * 100) })}</div>
          )}

          {/* 1–5 dimension tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FIVE_DIMS.filter((k) => s.ratings[k]).map((k) => (
              <div key={k} className="bg-[--rp-raised] rounded-xl px-3 py-2.5">
                <div className="text-[13px] text-[--ink-3] mb-0.5">{dimLabel[k]}</div>
                <div className="text-lg font-bold text-ink-fire">
                  {s.ratings[k]!.avg.toFixed(1)}
                  <span className="text-xs font-normal text-[--ink-3]"> / 5 · {s.ratings[k]!.count}</span>
                </div>
              </div>
            ))}
          </div>

          {/* difficulty + smoothness distributions */}
          <div className="grid sm:grid-cols-2 gap-3">
            {s.ratings.difficulty && (
              <Distribution
                title={t.runConsole.feedbackDifficulty}
                bars={[
                  [t.runConsole.feedbackDiffEasy, s.ratings.difficulty.distribution[0] ?? 0],
                  [t.runConsole.feedbackDiffRight, s.ratings.difficulty.distribution[1] ?? 0],
                  [t.runConsole.feedbackDiffHard, s.ratings.difficulty.distribution[2] ?? 0],
                ]}
              />
            )}
            {s.ratings.smoothness && (
              <Distribution
                title={t.runConsole.feedbackSmoothness}
                bars={[
                  [t.runConsole.feedbackSmoothGood, s.ratings.smoothness.distribution[2] ?? 0],
                  [t.runConsole.feedbackSmoothSome, s.ratings.smoothness.distribution[1] ?? 0],
                  [t.runConsole.feedbackSmoothBad, s.ratings.smoothness.distribution[0] ?? 0],
                ]}
              />
            )}
          </div>

          {/* reported issues */}
          {FEEDBACK_ISSUES.some((i) => (s.issueCounts[i] ?? 0) > 0) && (
            <div>
              <div className="text-xs text-[--ink-3] mb-1.5">{t.runConsole.feedbackIssuesTitle}</div>
              <div className="flex flex-wrap gap-2">
                {FEEDBACK_ISSUES.filter((i) => (s.issueCounts[i] ?? 0) > 0).map((i) => (
                  <span key={i} className="rounded-full bg-rp-alert/10 border border-rp-alert/30 text-ink-alert text-xs px-2.5 py-1">
                    {issueLabel[i]} · {s.issueCounts[i]}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* comments + drill-down list */}
          <div>
            <div className="text-xs text-[--ink-3] mb-1.5">{t.runConsole.feedbackCommentsTitle({ n: comments.length })}</div>
            {responses.length === 0 ? (
              <div className="text-sm text-[--ink-3]">{t.runConsole.feedbackNoComments}</div>
            ) : (
              <div className="space-y-1.5">
                {responses.map((r) => (
                  <button key={r.uid} onClick={() => setOpen(r)}
                    className="w-full text-start rounded-lg bg-[--rp-raised] hover:bg-[--rp-card] px-3 py-2 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <span dir="auto" className="text-sm font-medium truncate">
                        {r.teamName}{r.memberName ? ` · ${r.memberName}` : ''}
                      </span>
                      <span className="text-xs text-[--ink-3] shrink-0">{t.runConsole.feedbackViewResponse}</span>
                    </div>
                    {r.comment && <div dir="auto" className="text-sm text-[--ink-3] truncate mt-0.5">“{r.comment}”</div>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {open && (
        <div role="dialog" aria-modal="true" aria-label={t.runConsole.feedbackResponseTitle} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(null)}>
          <div className="max-w-md w-full" onClick={(e) => e.stopPropagation()}>
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div dir="auto" className="font-semibold">{open.teamName}{open.memberName ? ` · ${open.memberName}` : ''}</div>
              <button onClick={() => setOpen(null)} className="text-[--ink-3] text-sm">{t.runConsole.feedbackClose}</button>
            </div>
            <div className="text-xs text-[--ink-3]">{t.runConsole.feedbackResponseTitle}</div>
            <div className="space-y-1.5">
              {(['overall', 'content', 'bonding', 'difficulty', 'smoothness', 'recommend'] as FeedbackRatingKey[]).map((k) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-[--ink-3]">{dimLabel[k]}</span>
                  <span className="font-medium">{open.ratings[k] ?? <span className="text-[--ink-3]">{t.runConsole.feedbackNoAnswer}</span>}</span>
                </div>
              ))}
            </div>
            {open.issues && open.issues.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {open.issues.map((i) => (
                  <span key={i} className="rounded-full bg-rp-alert/10 border border-rp-alert/30 text-ink-alert text-xs px-2 py-0.5">{issueLabel[i]}</span>
                ))}
              </div>
            )}
            {open.comment && <p dir="auto" className="text-sm bg-[--rp-raised] rounded-lg px-3 py-2">{open.comment}</p>}
          </Card>
          </div>
        </div>
      )}
    </PanelShell>
  );
}

function Distribution({ title, bars }: { title: string; bars: [string, number][] }) {
  const max = Math.max(1, ...bars.map(([, n]) => (Number.isFinite(n) ? n : 0)));
  return (
    <div className="bg-[--rp-raised] rounded-xl px-3 py-2.5">
      <div className="text-[13px] text-[--ink-3] mb-2">{title}</div>
      <div className="space-y-1.5">
        {bars.map(([label, rawN]) => {
          const n = Number.isFinite(rawN) ? rawN : 0;
          return (
          <div key={label} className="flex items-center gap-2 text-xs">
            <span className="w-24 shrink-0 text-[--ink-3] truncate">{label}</span>
            <div className="flex-1 h-2 rounded-full bg-black/20 overflow-hidden">
              <div className="h-full rounded-full bg-rp-fire/60" style={{ width: `${(n / max) * 100}%` }} />
            </div>
            <span className="w-5 text-end text-[--ink-3]">{n}</span>
          </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Survey results (change: survey-tasks) — owner/staff read-only aggregation ──
// Per-choice bar counts for choice surveys; a {teamName, response} list for
// free-text. Fetched on mount + a manual refresh (live poll results during a run).
// Loading moved to the page: a collapsed group's panel cannot load the results
// and then report how many there are, which is what the plan needs to decide
// whether the group renders at all. Rendering is unchanged.
function SurveyResultsPanel({ results, loading, loadError, onRefresh }: {
  results: SurveyResultRow[] | null;
  loading: boolean;
  loadError: boolean;
  onRefresh: () => void;
}) {
  const t = useT();

  return (
    <PanelShell
      panel="survey"
      actions={(
        <Button variant={runActionVariant('refreshSurvey')} className="text-xs" disabled={loading} onClick={onRefresh}>
          {loading ? t.runConsole.surveyRefreshing : t.runConsole.surveyRefresh}
        </Button>
      )}
    >
      {loadError ? (
        // Its own copy: this card used to report the ANALYTICS panel's failure,
        // which teaches an operator to distrust the error text on every card
        // (change: post-review-fixes D).
        <div className="text-sm text-danger" role="status">{t.runConsole.surveyError}</div>
      ) : results === null ? (
        <div className="text-sm text-[--ink-3]">{t.runConsole.surveyLoading}</div>
      ) : results.length === 0 ? (
        // This card could sit permanently blank: the loader swallowed its errors
        // and the panel had no zero results branch at all
        // (change: run-console-clarity).
        <PanelEmpty panel="survey" />
      ) : (
        <div className="space-y-5">
          {results.map((r) => (
            <div key={r.taskId} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div dir="auto" className="text-sm font-medium truncate">{r.title}</div>
                <div className="text-xs text-[--ink-3] shrink-0">{t.runConsole.surveyResponseCount({ n: r.responseCount })}</div>
              </div>
              {r.counts && r.surveyChoices ? (
                <Distribution
                  title={t.runConsole.surveyChoiceCounts}
                  bars={r.surveyChoices.map((c) => [c, r.counts![c] ?? 0])}
                />
              ) : r.responseCount === 0 ? (
                <div className="text-sm text-[--ink-3]">{t.runConsole.surveyNoResponses}</div>
              ) : (
                <div className="space-y-1.5">
                  {(r.responses ?? []).map((row, i) => (
                    <div key={i} className="rounded-lg bg-[--rp-raised] px-3 py-2">
                      <div dir="auto" className="text-xs text-[--ink-3] mb-0.5 truncate">{row.teamName}</div>
                      <div dir="auto" className="text-sm">{row.response}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
}
