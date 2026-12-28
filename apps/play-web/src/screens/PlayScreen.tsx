import { Suspense, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { FIRESTORE_PATHS, computeStreak, localizedBeatBody, gameInstructionsHasContent, localizedInstructionsBody, isUnlocked, chatSeenMarker, chatMessageSide, countUnreadChatMessages, teamNumberOf, type ChatMessage, type Trackable, type CaptureZone, type RunStageRecord, type GameInstructions } from '@rushpoint/shared';
import { gateSatisfiedTaskIds, senderQuiet, toTelHref, raceElapsedMs } from '@rushpoint/shared';
import { claimController, joinTeamAsDevice } from '../services/calls';
import { haptic } from '../lib/haptics';
import { getMyTeamState, triggerSOS, updateLocation, reportArrival, getRunTrackables, pickUpTrackable, dropTrackable, getRunZones, captureZone, type MyTeamState, type StageNarrative } from '../services/calls';
import { shouldSendPing } from '../lib/pingGate';
import { db, ensureAuth, uid, getRecoveryState, startFreshIdentity, reportIdentityLost } from '../services/firebase';
import { joinErrorKey } from '../lib/joinCode';
import { clearSession, loadChatSeen, saveChatSeen, loadSession, saveSession, loadSound, saveSound, type Session } from '../store';
import { useWakeLock } from '../hooks/useWakeLock';
import { useWideLayout } from '../lib/useWideLayout';
import { completionFinishesRace } from '../lib/finishLine';
import { InstructionsVideo, instructionsHasVideo } from '../components/InstructionsVideo';
import { instructionsImageUrl, introSeenKey, introSeenStorage, markIntroSeen, shouldAutoOpenIntro } from '../lib/instructionsVideoFile';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { syncErrorVerdict } from '../lib/syncError';
import { shareOutcomeFeedback } from '../lib/shareFeedback';
import { loadChunk } from '../lib/loadChunk';
// Why a not-yet-started team is not started (change: held-team-visibility).
import { heldNotice } from '../lib/holdNotice';
// Which sealed hidden missions may be drawn as a search circle
// (change: hidden-mission-search-area).
import { selectSearchAreas } from '../lib/searchAreas';
// Whether to run GPS and draw the map at all. Extracted from this file so the
// decision is unit-testable — it had silently latched ON for every game; see
// lib/locationRelevance.ts (change: locationless-fail-safe-vs-task-gating).
import { computeLocationRelevant } from '../lib/locationRelevance';
import { Button, Progress, Screen, GameScreen } from '../components/ui';
import MissionSheet from '../components/MissionSheet';
import FlashRunner from '../components/FlashRunner';
import { listenWithRetry } from '../lib/liveListen';
import { useOrientationIntent } from '../lib/orientation';
import { useT } from '../i18nContext';
import { dialog } from '../components/dialog';
import TaskRunner from '../components/TaskRunner';
import SosSheet from '../components/SosSheet';
import { LoadingView } from '../components/LoadingView';
import TeamDevicesPanel from '../components/TeamDevicesPanel';
import AddFriendsCard from '../components/AddFriendsCard';
import { phonesChipInvites } from '../lib/addFriends';
import GpsCheckCard from '../components/GpsCheckCard';
import WarmupGame from '../components/WarmupGame';
import InRunAlerts from '../components/InRunAlerts';
// Shared top overlay stack (change: play-top-overlay-stack) — see components/TopOverlays.tsx.
import { TopOverlay } from '../components/TopOverlays';
import type { NavTarget } from '../components/NavMap';
import { currentAssignedRec } from '../lib/currentMission';
import { finalScreenReason, shouldWatchGps } from '../lib/finalReason';
import { lazyWithRetry } from '../lib/lazyWithRetry';
// Lazy-loaded so the heavy MapLibre bundle isn't in the initial download — the
// join screen doesn't need it; it loads when the participant starts racing.
// lazyWithRetry so a stale-shell chunk 404 after a redeploy self-heals instead of
// hanging the map on a spinner for a mid-game player (wave-g robustness #2).
const NavMap = lazyWithRetry('navmap', () => import('../components/NavMap'));
// Live photo feed (live-photo-feed): lazy so the feed chunk loads on first open.
const FeedPanel = lazyWithRetry('feed', () => import('../components/FeedPanel'));
// Team ↔ HQ chat (team-hq-chat): lazy so the chat chunk + listener load on first open.
const ChatPanel = lazyWithRetry('chat', () => import('../components/ChatPanel'));
// player-ux-hooked: the finish screen is its own chunk, fetched in the background once the race
// starts, so it is already there at the finish line and costs nothing at first paint.
const loadFinalScreen = () => import('./FinalScreen');
const FinalScreen = lazyWithRetry('final', loadFinalScreen);
import LiveOps, { LeaderboardPeek } from '../components/LiveOps';
// Which secondary panels exist right now, and which opens first — pure, so the
// "an empty feature must not become an empty tab" rule is testable.
import { planMoreDrawer, type DrawerTabId } from '../lib/moreDrawer';
import { formatDuration } from '../lib/boardTime';
import { feedback, feedbackIfQuiet, isRankUp, unlockAudio } from '../lib/sound';
import { fireConfetti } from '../lib/confetti';
import { newMessageIds } from '../lib/messageCue';
import { missionProgress, type MissionProgress } from '../lib/missionProgress';
import { crossedMilestone, type Milestone } from '../lib/milestones';
import { missionsLeft, lobbyChecklist } from '../lib/goalGradient';
import { rankChangeToast, type RankRow, type RankToast } from '../lib/rankChange';
import { closeRaceLine, closeRaceKey, type CloseRaceLine } from '../lib/closeRace';
import { doneStanding } from '../lib/doneStanding';
import { rememberFix } from '../lib/routingFix';
import { missionKind } from '../lib/missionKind';
import { stageClearedDelayMs, peakMarks } from '../lib/peakOrder';
import { creatorUrl } from '../lib/creatorUrl';
import { closedNoticeKey, shouldShowClosedNotice, type ClosedTaskNotice } from '../lib/closedTaskNotice';
import { Icon } from '../components/Icon';
// player-ui alive pass: the "+N" off the score pill and the stage-cleared card (pure decisions).
import { scoreGain, completedStageIds, newlyClearedStage, stagePoints, stageNumber, stageClearedKey, shouldShowStageCleared, markStageClearedShown, SCORE_FLOAT_MS, storyCoversStage } from '../lib/playCelebrations';
import StageClearedOverlay from '../components/StageClearedOverlay';
import { MissionClosedScreen, MissionDoneScreen } from '../components/MissionMoments';
import { useJuice } from '../lib/juice';
import { kindsKey, missionKinds } from '../lib/missionMemory';
import { phoneJob } from '../lib/phoneJob';
import MessagesSheet from '../components/MessagesSheet';
import ReadyChecks from '../components/ReadyChecks';
import ReadyButton from '../components/ReadyButton';
import { completedTaskIds, newlyCompletedTask, nextIsTimed, opensDoneScreen } from '../lib/missionDone';
import { buildInbox } from '../lib/messageInbox';
import { gpsCourse, pickHeading } from '../lib/heading';
import { useDeviceHeading } from '../lib/useDeviceHeading';
import { webSearchHref } from '../lib/webSearch';
// player-simplify E: back to back story beats become one card (pure plan).
import { planStoryCard } from '../lib/storyBeats';
import { logClientEvent, gpsErrorLabel, startClientEventLog } from '../lib/runEventLog';



// change: self-healing-entry. True when the page is running under a DIFFERENT identity from the one
// that joined: the stored sign-in was wiped (the 14.10 iPhones) and a fresh anonymous user was minted on
// load. That identity is not a member, so every team call fails; those failures must read as "signed
// out of the team", never overwrite it with "sync failed" (which would also pull the rejoin button out
// from under a tap). Module-level: it reads only the saved session and the current uid.
/** The play screen's error KIND for a phone signed out of its team (a state value, not copy). */
const SIGNED_OUT = 'signedOut' as const;

function identityLost(): boolean {
  const joinedAs = loadSession()?.deviceUid;
  const now = uid();
  const lost = !!joinedAs && !!now && now !== joinedAs;
  if (lost) reportIdentityLost();
  return lost;
}

export default function PlayScreen({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const { t, lang } = useT();
  // desktop-layouts-play-staff: on a computer the map and the mission sit side by side.
  const wide = useWideLayout();
  const [state, setState] = useState<MyTeamState | null>(null);
  const [err, setErr] = useState<'' | 'game-gone' | 'sync-failed' | 'signedOut'>('');
  // change: self-healing-entry. The rejoin attempt on the signed-out card: busy flag + its own error.
  const [rejoinBusy, setRejoinBusy] = useState(false);
  const [rejoinErr, setRejoinErr] = useState('');
  // Offline continuity (change: fix-play-offline-continuity): a transient poll
  // failure keeps the last state on screen and flips `reconnecting` (a subtle,
  // non-blocking pill) instead of blanking to the error screen. `hasState` lets the
  // error handler know we already have something worth keeping without adding
  // `state` to refresh()'s deps (which would tear down the poll effect each poll).
  const [reconnecting, setReconnecting] = useState(false);
  const hasState = useRef(false);
  // First-load retry grace (change: fix-play-first-load-retry-grace): count
  // consecutive FIRST-load failures so a single transient tunnel blip degrades to
  // the branded loader + auto-retry instead of the hard "sync failed" screen. Reset
  // on any success and by the manual "try again" button.
  const firstLoadFails = useRef(0);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  // Issue 54: which way the player faces, for the beam on their dot. The compass when the phone has
  // one, else the walking course from the SAME watch below (play-web runs exactly one GPS watch).
  const [course, setCourse] = useState<number | null>(null);
  const { compass, compassAtMs, requestCompass } = useDeviceHeading();
  const heading = pickHeading({ compass, compassAtMs, course, nowMs: Date.now() });
  // Issue 46: the instant the race-ending mission was sent; the race clock stands still from it.
  const [raceFrozenAt, setRaceFrozenAt] = useState<number | null>(null);
  // Fail open: a race clock frozen at the tap that is NOT followed by the finish (an unexpected server
  // answer, a mission that turned out not to be the last) runs again after 15 s instead of standing
  // still for the rest of the game.
  const finishedNow = state?.team?.status === 'finished';
  useEffect(() => {
    if (raceFrozenAt === null || finishedNow) return undefined;
    const id = window.setTimeout(() => setRaceFrozenAt(null), 15_000);
    return () => window.clearTimeout(id);
  }, [raceFrozenAt, finishedNow]);
  const timer = useRef<number>();
  // Territory zones (change: fix-territory-map-visibility): fetched once here so the
  // SAME list feeds both the NavMap circles and the ZonesPanel list, and both
  // refresh together after a capture.
  const [zones, setZones] = useState<CaptureZone[]>([]);
  // Trackables are lifted here for the same reason zones already were
  // (change: play-card-simplification): the "more" drawer must know whether this
  // run HAS collectibles before it offers a tab for them. A tab that opens onto an
  // empty panel is exactly the clutter the drawer exists to remove.
  const [trackables, setTrackables] = useState<Trackable[]>([]);
  // Power-ups (change: power-ups): a transient award toast fired when the team's
  // powerUps.log grows across polls (ref-compared), for both award types.
  const [powerUpToast, setPowerUpToast] = useState<'double_points' | 'bonus_points' | null>(null);
  const powerUpLogLen = useRef<number | null>(null);
  // Outcome of the mid-run brag share (change: share-ladder-unification). This
  // button used to `await shareStoryCard(...)` and ignore the result entirely, so
  // it was silent on EVERY outcome — success included. A player tapped 📸, the
  // card was built, and nothing on screen ever acknowledged it.
  const [shareNote, setShareNote] = useState<'ok' | 'copied' | null>(null);
  // Audio/haptic cue baselines (change: audio-haptic-feedback) — ref-compared
  // across polls, like the power-up toast. null/undefined = not yet observed, so a
  // mid-run reload records the baseline instead of replaying past events.
  const taskDoneCount = useRef<number | null>(null);
  const stageDoneCount = useRef<number | null>(null);
  // Stage-cleared card (player-ui alive pass): the completed stage ids last seen (null = baseline
  // not taken yet, so a reload never replays), and the card currently up.
  const clearedStageIds = useRef<string[] | null>(null);
  const [stageCleared, setStageCleared] = useState<{ key: string; n: number | null; points: number | null } | null>(null);
  const dismissStageCleared = useCallback(() => setStageCleared(null), []);
  const lastRank = useRef<number | undefined>(undefined);
  // overnight-ux P10: the last PUBLISHED board this phone saw (null = baseline not taken, so a
  // reload or a board that has just been published never fires), and the one line toast up now.
  const lastPublishedBoard = useRef<RankRow[] | null>(null);
  const [rankToast, setRankToast] = useState<RankToast | null>(null);
  // Real urgency (player-notifications-and-real-urgency A): the quiet "close race" line, decided by
  // lib/closeRace.ts; the last board it was judged on (so one board shows it once) and its last key
  // (so a board change that says nothing new stays quiet).
  const [closeRace, setCloseRace] = useState<CloseRaceLine | null>(null);
  const closeRaceBoardSig = useRef<string | null>(null);
  const closeRaceShownKey = useRef<string | null>(null);
  // The stage cleared card waits for the right answer's peak to finish (lib/peakOrder.ts).
  const stageClearedTimer = useRef<number | null>(null);
  useEffect(() => () => { if (stageClearedTimer.current !== null) window.clearTimeout(stageClearedTimer.current); }, []);
  // Milestone beats (change: test-mode-game-feel). A sealed run has no score, no
  // streak and no board, so these are the only mid-run acknowledgement a player
  // gets — and they are legitimate in test mode precisely because they measure
  // persistence, identically for a player getting everything right and everything
  // wrong. Ref-compared across polls like the cue baselines above: the first
  // observation only records where the player already is, so a mid-run reload
  // replays nothing.
  const milestoneDone = useRef<number | null>(null);
  // Named `beat`, not `milestone` — computeStreak already owns that name below.
  const [beat, setBeat] = useState<Milestone | null>(null);
  // Whether the team is currently launched/active — read by the geolocation
  // watcher (which mounts once) to decide if it should ping the live map.
  const activeRef = useRef(false);
  // Chat unread, lifted so the CLOSED drawer can badge it. Declared with the other
  // hooks at the top — never below an early return, which is the hooks-order
  // mistake that crashed TaskRunner in production (CLAUDE.md, rules-of-hooks).
  // `session.teamId` is stable for the life of this screen.
  const [viewingTab, setViewingTab] = useState<DrawerTabId | null>(null);
  // Something on the mission card asked for a drawer tab (change: submission-status-truth:
  // "message the organizer" on the waiting card). A nonce so the same tab can be asked twice.
  const [drawerRequest, setDrawerRequest] = useState<{ tab: DrawerTabId; nonce: number } | null>(null);
  // time-up-screen: what the chat box starts with when opened from the time-up sheet.
  const [chatPrefill, setChatPrefill] = useState<{ text: string; nonce: number } | null>(null);
  // play-screen-no-scroll: how much of the map the mission sheet covers, so the camera keeps the
  // mission and the team above it.
  const [sheetHeight, setSheetHeight] = useState(0);
  // jaffa-race-screens: the messages screen. `inboxSince` is when it was last opened, so what arrived
  // after that is marked new for as long as this visit lasts.
  const [inboxSince, setInboxSince] = useState<number | null>(null);
  const [announced, setAnnounced] = useState<{ id: string; text: string; createdAt?: string }[]>([]);
  const { unreadCount: chatUnread, messages: chatMessages } = useTeamChat(session, session.teamId ?? uid() ?? '', viewingTab === 'chat' || inboxSince !== null);
  function openInbox() {
    const key = `rp.inboxSeen.${session.runId}`;
    let since = 0;
    try { since = Number(localStorage.getItem(key)) || 0; localStorage.setItem(key, String(Date.now())); } catch { /* everything reads as new */ }
    setInboxSince(since);
  }
  // Shared team devices: only the CONTROLLING phone pings the live map, so the
  // team's pin follows whoever is actually playing instead of flickering.
  const controllerRef = useRef(true);
  const arrivalProberRef = useRef(true);
  // The last fix this device actually SENT (position + time), not merely the last time we
  // tried. `shouldSendPing` needs the position to judge whether the team has really moved;
  // a bare timestamp could only ever express a fixed throttle (change: participant-read-budget).
  const lastPing = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  // play-task-gating: the id of the team's assigned hidden-location task that is
  // still SEALED (awaiting a server-confirmed arrival), or null. Read by the
  // geolocation watcher (which mounts once) so it can probe reportArrival on the
  // same tick it already has a fix — no extra GPS work, no hot-path server write
  // for teams with nothing sealed.
  const pendingArrivalRef = useRef<string | null>(null);
  const lastArrivalProbe = useRef(0);
  // Latch for the location verdict above. A ref, not state: it must never itself
  // trigger a render, and it is read during render right after it is written.
  const everLocationRelevant = useRef(false);
  // capture-rotation: while playing, ask for portrait where the platform allows it (the manifests
  // no longer lock it, so filming can rotate). A no-op on iPhone and in a browser tab.
  useOrientationIntent(state?.team?.launched ? 'portrait' : 'free');

  const refresh = useCallback(async () => {
    try {
      const s = await getMyTeamState({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId });
      setState(s); hasState.current = true; setErr(''); setReconnecting(false);
      firstLoadFails.current = 0;
      // change: self-healing-entry. Keep the team's device code in the saved session, so a phone that
      // later loses its sign-in can rejoin THIS team with one tap instead of meeting a dead end.
      const code = s.team.deviceJoinCode;
      const saved = loadSession();
      if (code && saved && saved.runId === session.runId && saved.deviceJoinCode !== code) {
        saveSession({ ...saved, deviceJoinCode: code });
      }
    } catch (e) {
      if (identityLost()) { setReconnecting(false); setErr(SIGNED_OUT); return; }
      const code = (e as { code?: string })?.code;
      // A transient blip → keep the game on screen (or the branded loader on first
      // load) and auto-retry via `reconnecting`; only a fatal code, a deleted run,
      // or a first load that has missed FIRST_LOAD_MAX_FAILS times shows a hard
      // screen. Never surface a raw English server message to a Hebrew-default
      // participant — map to the localized gameGone / syncFailed copy.
      if (!hasState.current) firstLoadFails.current += 1;
      const verdict = syncErrorVerdict(code, hasState.current, firstLoadFails.current, getRecoveryState());
      if (verdict === 'reconnect') {
        setReconnecting(true);
      } else {
        setReconnecting(false);
        // Store the verdict KIND, not the localized string, so refresh() no longer
        // closes over `t` — a mid-run language toggle otherwise changes refresh()'s
        // identity and tears down the live team listener + restarts the 12s poll.
        // The copy is localized at render time, so a toggle while this error shows
        // still switches the message.
        setErr(verdict === 'game-gone' ? 'game-gone' : verdict === 'signedOut' ? 'signedOut' : 'sync-failed');
      }
    }
  }, [session]);

  const reloadZones = useCallback(async () => {
    try {
      const r = await getRunZones({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId });
      setZones(r.zones);
    } catch { /* zones are best-effort; keep the last list */ }
  }, [session]);
  useEffect(() => { void reloadZones(); }, [reloadZones]);

  const reloadTrackables = useCallback(async () => {
    try {
      const r = await getRunTrackables({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId });
      setTrackables(r.trackables);
    } catch { /* best-effort, exactly as before; keep the last list */ }
  }, [session]);
  useEffect(() => { void reloadTrackables(); }, [reloadTrackables]);

  useEffect(() => {
    let alive = true;
    let unsubDoc: (() => void) | undefined;

    void refresh(); // immediate first paint

    // Live trigger: our own team doc changes when the host starts the race,
    // routing assigns a task, our score moves, or we finish. Reacting to the
    // snapshot makes those feel instant instead of waiting for the next poll.
    // The snapshot is only a trigger — we still fetch the server-sanitized
    // state via getMyTeamState so answer keys never reach the client.
    void ensureAuth().then(() => {
      if (!alive) return;
      // change: self-healing-entry. The page came back under a DIFFERENT identity from the one that
      // joined: the stored sign-in was wiped (the 14.10 iPhones), and a fresh anonymous user is not a
      // member of the team. Say so and offer the rejoin, instead of a "sync failed" dead end.
      if (identityLost()) { setReconnecting(false); setErr(SIGNED_OUT); return; }
      // Shared team devices: an attached viewer phone's uid is NOT the team id —
      // the session carries the real teamId (legacy sessions fall back to uid).
      const teamId = session.teamId ?? uid();
      if (!teamId) return;
      const ref = doc(db, FIRESTORE_PATHS.team(session.ownerUid, session.gameId, session.runId, teamId));
      // Comes back after an error (issue 27): a dropped trigger would leave only the 12s poll.
      unsubDoc = listenWithRetry('team', (h) => onSnapshot(ref, () => { h.healthy(); void refresh(); }, h.failed));
    }).catch(() => undefined);
    // ensureAuth() deliberately rejects (and clears its cached promise) on a
    // transient first-auth failure, so a reload on flaky signal would otherwise throw
    // an unhandled promise rejection and skip attaching the listener for this mount.
    // Swallow it — the 12s fallback poll below still recovers gameplay state.

    // Slow fallback poll keeps the leaderboard fresh (it arrives via the callable, not our
    // team doc) and recovers if the listener can't attach. Gameplay state does NOT depend on
    // it — the onSnapshot listener above refreshes on every change to our own team document.
    //
    // 60s, not 12s (changes: participant-read-budget, then hot-path-read-cost).
    //
    // getMyTeamState costs ~1.54 Firestore reads per call measured under real production load.
    // At the original 12s that is 375 calls x 120 teams = ~69,000 reads for ONE 75-minute run,
    // against a Spark ceiling of 50,000 READS PER DAY — the fallback poll alone exceeded the
    // whole day's budget. 45s brought it to ~18,500; 60s brings it to ~13,900.
    //
    // The extra step to 60s is not fine-tuning: the first budget was built from per-call costs
    // measured in a COMPRESSED simulation, which understates anything wall-clock-throttled.
    // Re-measured at real time-scale the run needed roughly another 5,000 reads of headroom.
    //
    // Gameplay does not wait for this. The onSnapshot listener above refreshes on every change
    // to this team's own document; the interval exists for the leaderboard and to recover a
    // listener that never attached. If you shorten it, do the arithmetic for the largest run
    // you intend to support and check it against the ceiling — this is a cost decision.
    timer.current = window.setInterval(() => { void refresh(); }, 60_000);

    return () => {
      alive = false;
      unsubDoc?.();
      window.clearInterval(timer.current);
    };
  }, [refresh, session]);

  // Offline continuity: resume the instant the browser reports it's back online
  // (don't wait up to 12s for the fallback poll). We deliberately do NOT flip
  // `reconnecting` on the `offline` event — the globally-mounted ConnectionBanner
  // already owns the offline message, and stacking both produced two overlapping
  // fixed top banners. The ReconnectingPill is reserved for the "online but a
  // poll/sync is failing" case, still driven by refresh() below.
  useEffect(() => {
    const onOnline = () => { void refresh(); };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  }, [refresh]);

  // While reconnecting, retry on a short interval so recovery doesn't wait for the
  // slow fallback poll. Stops as soon as a refresh succeeds (clears reconnecting).
  useEffect(() => {
    if (!reconnecting) return;
    const id = window.setInterval(() => { void refresh(); }, 3_000);
    return () => window.clearInterval(id);
  }, [reconnecting, refresh]);

  // Is location relevant for this render? Drives BOTH the GPS watcher (below) and
  // the map block. A boolean, so the watcher effect only re-mounts when the value
  // actually flips (not on every poll). When a later located stage flips it true,
  // the watcher starts THEN — so an all-locationless demo never prompts for GPS.
  // Sticky: a game does not shed its places mid-run, and re-judging each render
  // would make the map vanish and return in the gap between two missions — a
  // ~224px layout jump twice per mission. See lib/locationRelevance.ts.
  // The latch is deliberately NOT the same value as the verdict: the pre-payload
  // TRUE is a safe default, not an observation, and latching it would pin every
  // game ON from its first render. See lib/locationRelevance.ts.
  const locationVerdict = computeLocationRelevant(state, zones, everLocationRelevant.current);
  const locationRelevant = locationVerdict.relevant;
  everLocationRelevant.current = locationVerdict.latch;
  // The race is over (finished, or the organizer ended the run): the GPS watch stops (7.10 QA).
  const watchGps = shouldWatchGps(locationRelevant, state ? finalScreenReason(state.team, state.run) : null);

  // Track the participant's live position for the navigation map, and report it
  // to the host's live team map (throttled to once per ~20s, only while active).
  useEffect(() => {
    // Locationless-only render: no map, no live ping, no arrival probe — and,
    // crucially, no browser location prompt. When location becomes relevant this
    // effect re-runs (locationRelevant is a dep) and the watcher starts then.
    if (!watchGps) return;
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const lat = p.coords.latitude;
        const lng = p.coords.longitude;
        setMe({ lat, lng });
        rememberFix(lat, lng);
        const c = gpsCourse({ heading: p.coords.heading, speed: p.coords.speed });
        setCourse((prev) => (prev === c || (prev != null && c != null && Math.abs(prev - c) < 3) ? prev : c));
        const now = Date.now();
        // change: participant-read-budget. A flat 20s throttle spent a callable — and a
        // Firestore read, measured at 1.00/call in production — on fixes the server was
        // going to discard anyway. `shouldSendPing` applies the SAME verdict the server
        // uses (so the two cannot drift about what "moved" means) plus a hard silence
        // floor, because the safe-zone check only runs when a ping arrives. A walking
        // team still reports ~76 times per 75-minute run; a stationary one stops paying
        // for fixes nobody writes.
        const accuracyMeters = Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : undefined;
        const gate = shouldSendPing({
          fix: { lat, lng, accuracyMeters },
          lastSent: lastPing.current,
          nowMs: now,
        });
        if (activeRef.current && controllerRef.current && gate.send) {
          lastPing.current = { lat, lng, atMs: now };
          // Send the fix's own error radius (change: out-of-bounds-recovery) so the
          // server's safe-zone verdict can tell "50 m outside, ±5 m" from "50 m
          // outside, ±300 m". Purely a report — the decision stays server-side.
          updateLocation({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId, lat, lng, accuracyMeters })
            .catch(() => undefined);
        }
        // play-task-gating: while the assigned task is a still-sealed hidden
        // location, ask the server (throttled, controller-only) whether we have
        // arrived. The server latches the verdict, so a single success is
        // permanent — we stop probing as soon as the refreshed state clears
        // `arrivalPending`. A failure is silent: the manual button is the
        // fallback and the next tick retries anyway.
        const sealedId = pendingArrivalRef.current;
        if (activeRef.current && arrivalProberRef.current && sealedId && now - lastArrivalProbe.current >= 15_000) {
          lastArrivalProbe.current = now;
          reportArrival({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId, taskId: sealedId, lat, lng, accuracyMeters })
            .then((r) => { if (r.arrived) { pendingArrivalRef.current = null; void refresh(); } })
            .catch(() => undefined);
        }
      },
      // run-event-log (debrief מ4): WHY a phone had no fix is what the 10.12 debrief could not answer.
      (err) => logClientEvent('client.gps', gpsErrorLabel(err?.code), { error: gpsErrorLabel(err?.code) }),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [session, refresh, watchGps]);

  // run-event-log: flush this phone's diagnostics for the run it is playing.
  useEffect(
    () => startClientEventLog({ ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId }),
    [session.ownerUid, session.gameId, session.runId],
  );

  // Keep the screen awake while actively racing (map open, navigating).
  useWakeLock(!!state && state.team.launched && finalScreenReason(state.team, state.run) === null);

  // player-ux-night-1227: the start is a moment. The waiting screen used to turn into the first
  // mission with no sign that the race had begun. Only a change seen on this phone counts, so a
  // reload mid race stays quiet.
  const wasLaunched = useRef<boolean | null>(null);
  useEffect(() => {
    if (!state) return;
    const now = state.team.launched === true;
    if (wasLaunched.current === false && now) { feedback('stage'); fireConfetti({ count: 120 }); }
    wasLaunched.current = now;
  }, [state?.team.launched]);

  // Power-ups: fire a toast when the log grows. The FIRST observation only records
  // the baseline length (so a mid-run reload doesn't replay every past award).
  useEffect(() => {
    const log = state?.team.powerUps?.log ?? [];
    if (powerUpLogLen.current === null) { powerUpLogLen.current = log.length; return; }
    if (log.length > powerUpLogLen.current) {
      const latest = log[log.length - 1];
      if (latest?.type) setPowerUpToast(latest.type);
    }
    powerUpLogLen.current = log.length;
  }, [state?.team.powerUps?.log]);

  // Auto-hide the toast ~4s after it appears. Keyed on the toast value itself, NOT
  // on the team state — the detection effect above re-runs on every poll/snapshot
  // (powerUps.log is a fresh array reference each fetch), so scheduling the timeout
  // there let a refresh arriving inside the 4s window run that effect's cleanup and
  // clear the pending timer, leaving the toast stuck on screen forever.
  useEffect(() => {
    if (!powerUpToast) return;
    const id = window.setTimeout(() => setPowerUpToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [powerUpToast]);

  // Same shape, same reason as the power-up timer above: keyed on the note value
  // itself, so a poll landing inside the window cannot run this effect's cleanup
  // and clear the pending timeout, leaving the note stuck on screen.
  useEffect(() => {
    if (!shareNote) return;
    const id = window.setTimeout(() => setShareNote(null), 2500);
    return () => window.clearTimeout(id);
  }, [shareNote]);

  // Task-complete cue: fire when the total count of completed tasks grows across
  // polls. Counting the server-confirmed 'completed' status (not the callable
  // return) covers every task type from one place AND correctly stays silent for a
  // photo/audio submission that is still pending staff review (not yet completed).
  useEffect(() => {
    const done = state?.team.stages.reduce(
      (n, s) => n + s.tasks.filter((tk) => tk.status === 'completed').length, 0) ?? 0;
    if (taskDoneCount.current === null) { taskDoneCount.current = done; return; }
    // BACKSTOP only. The submit handlers in TaskRunner cue the moment the server
    // answers; this poll sees the same completion again one refresh later, which
    // in a question-after-question run means two blips per answer. `feedbackIfQuiet`
    // swallows the echo and still cues a completion this device did not submit —
    // a staff photo approval, a geofence auto check-in (change: test-mode-game-feel).
    if (done > taskDoneCount.current) feedbackIfQuiet('task');
    taskDoneCount.current = done;
  }, [state?.team.stages]);

  // Mission done (jaffa-race-screens): a full screen that waits for a tap. It takes the place of the
  // short stage card for that completion; the rules are in lib/missionDone.ts.
  const [missionDone, setMissionDone] = useState<{ title: string; points: number | null; taskId: string } | null>(null);
  const juice = useJuice();
  const launchedForPreload = state?.team.launched === true;
  useEffect(() => { if (launchedForPreload) void loadFinalScreen().catch(() => { /* the lazy load retries at the finish */ }); }, [launchedForPreload]);
  const doneIds = useRef<Set<string> | null>(null);
  const seenMissions = useRef(new Map<string, { title: string; type: string; located: boolean }>());
  const doneCovers = useRef<string | null>(null);
  const doneTimer = useRef<number | null>(null);
  const latestState = useRef(state);
  latestState.current = state;
  useEffect(() => () => { if (doneTimer.current !== null) window.clearTimeout(doneTimer.current); }, []);
  useEffect(() => {
    if (!state) return;
    for (const c of state.activeStageTasks) {
      seenMissions.current.set(c.id, {
        title: c.title ?? '', type: c.type ?? '',
        located: !!c.locationHidden || !!(c.coordinates && (c.coordinates.lat !== 0 || c.coordinates.lng !== 0)),
      });
    }
    missionKinds(kindsKey(session.runId, state.team.id), state.activeStageTasks);
    const rec = newlyCompletedTask(doneIds.current, state.team.stages);
    doneIds.current = completedTaskIds(state.team.stages);
    if (!rec) return;
    const known = seenMissions.current.get(rec.taskId);
    const owner = state.team.stages.find((s) => s.tasks.some((tk) => tk.taskId === rec.taskId));
    const opens = opensDoneScreen({
      sealed: state.game.testMode === true,
      storyShown: owner?.status === 'completed' && storyCoversStage(state.stageNarratives, owner.stageId),
      type: known?.type, located: known?.located === true,
    });
    const timedNext = () => {
      const s = latestState.current;
      return nextIsTimed(s?.activeStageTasks.find((c) => c.id === s.team.activeTaskId), s?.activeTaskTimeLeftMs);
    };
    if (!opens || !known || timedNext()) return;
    doneCovers.current = owner?.stageId ?? null;
    const points = state.game.scoringPreset === 'time_only' || typeof rec.earnedScore !== 'number' ? null : rec.earnedScore;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const open = () => {
      const wait = stageClearedDelayMs(peakMarks(), Date.now(), reduced);
      if (wait > 0) { doneTimer.current = window.setTimeout(open, wait); return; }
      doneTimer.current = null;
      if (!timedNext()) setMissionDone({ title: known.title, points, taskId: rec.taskId });
    };
    if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
    open();
  }, [state]);
  // A countdown mission landed under the open screen: step aside, its clock is running.
  const timedMissionNow = nextIsTimed(state?.activeStageTasks.find((c) => c.id === state.team.activeTaskId), state?.activeTaskTimeLeftMs);
  useEffect(() => { if (timedMissionNow) setMissionDone(null); }, [timedMissionNow]);

  // Stage-complete cue: fire when the count of completed stages grows across polls.
  // First observation only records the baseline (a reload mid-run doesn't replay).
  useEffect(() => {
    const done = state?.team.stages.filter((s) => s.status === 'completed').length ?? 0;
    if (stageDoneCount.current === null) { stageDoneCount.current = done; return; }
    if (done > stageDoneCount.current) feedback('stage');
    stageDoneCount.current = done;
  }, [state?.team.stages]);

  // Stage-cleared card: once per stage per team, remembered in sessionStorage so a reload inside
  // the same tab never shows it again. Fails open: no storage just means it may show twice.
  const teamIdForCelebration = state?.team.id;
  const sealedForCelebration = state?.game.testMode === true;
  const storyForCelebration = state?.stageNarratives;
  useEffect(() => {
    const stages = state?.team.stages;
    if (!stages || !teamIdForCelebration) return;
    const cleared = newlyClearedStage(clearedStageIds.current, stages);
    clearedStageIds.current = completedStageIds(stages);
    if (!cleared) return;
    // The creator's story card is this moment already: no second card on top of it.
    if (storyCoversStage(storyForCelebration, cleared.stageId)) return;
    // The mission-done screen already says it for this completion.
    if (doneCovers.current === cleared.stageId) return;
    const key = stageClearedKey(session.runId, teamIdForCelebration, cleared.stageId);
    let store: Storage | null = null;
    try { store = window.sessionStorage; } catch { store = null; }
    if (!shouldShowStageCleared(key, store)) return;
    markStageClearedShown(key, store);
    const card = { key, n: stageNumber(stages, cleared.stageId), points: stagePoints(cleared, sealedForCelebration) };
    // One moment after the other: the green answer banner and its card exit first, then this card.
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const open = () => {
      const wait = stageClearedDelayMs(peakMarks(), Date.now(), reduced);
      if (wait <= 0) { stageClearedTimer.current = null; setStageCleared(card); return; }
      stageClearedTimer.current = window.setTimeout(open, wait);
    };
    if (stageClearedTimer.current !== null) window.clearTimeout(stageClearedTimer.current);
    open();
  }, [state?.team.stages, teamIdForCelebration, sealedForCelebration, storyForCelebration, session.runId]);

  // Rank-up cue: fire only when our leaderboard rank strictly improves. Rank is
  // present only once the board carries our team; undefined ranks never cue.
  useEffect(() => {
    const board = state?.run.leaderboard;
    const teamId = state?.team.id;
    const rank = board?.rankings.find((r) => r.teamId === teamId)?.rank;
    if (isRankUp(lastRank.current, rank)) feedback('rankUp');
    lastRank.current = rank;
  }, [state?.run.leaderboard, state?.team.id]);

  // overnight-ux P10: the live social pull. The decision (live run, published board, never last
  // place, one toast per change) is rankChangeToast's; this only feeds it and shows the result.
  const runStatusForBoard = state?.run.status;
  const teamLaunchedForBoard = state?.team.launched === true;
  const boardTimeOnly = state?.game.scoringPreset === 'time_only';
  const boardSealed = state?.game.testMode === true;
  useEffect(() => {
    const board = state?.run.leaderboard;
    const teamId = state?.team.id;
    if (!board || !teamId || !board.published || boardSealed) { lastPublishedBoard.current = null; closeRaceBoardSig.current = null; return; }
    const next = board.rankings as RankRow[];
    const toast = rankChangeToast(lastPublishedBoard.current, next, teamId,
      { live: runStatusForBoard === 'live' && teamLaunchedForBoard, published: true, timeOnly: boardTimeOnly });
    lastPublishedBoard.current = next;
    if (toast) setRankToast(toast);
    // The close race line: judged once per board CHANGE (a poll that brings the same board is not
    // a change), the first board is a baseline (a reload never replays it), never on top of a
    // rank toast for the same change, and never the same line twice in a row.
    const sig = Array.isArray(next) ? next.map((r) => `${r.teamId}:${r.rank}:${r.score}`).join('|') : '';
    if (sig === closeRaceBoardSig.current) return;
    const firstBoard = closeRaceBoardSig.current === null;
    closeRaceBoardSig.current = sig;
    const line = closeRaceLine(next, teamId,
      { live: runStatusForBoard === 'live' && teamLaunchedForBoard, published: true, timeOnly: boardTimeOnly, sealed: boardSealed });
    const key = closeRaceKey(line);
    if (firstBoard || toast || key === closeRaceShownKey.current) { closeRaceShownKey.current = key; return; }
    closeRaceShownKey.current = key;
    if (line) setCloseRace(line);
  }, [state?.run.leaderboard, state?.team.id, runStatusForBoard, teamLaunchedForBoard, boardTimeOnly, boardSealed]);
  useEffect(() => {
    if (!closeRace) return;
    const id = window.setTimeout(() => setCloseRace(null), 6000);
    return () => window.clearTimeout(id);
  }, [closeRace]);
  // Keyed on the toast itself, like the power-up timer: a poll inside the window cannot cancel it.
  useEffect(() => {
    if (!rankToast) return;
    const id = window.setTimeout(() => setRankToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [rankToast]);

  // Milestone banner: fires when the mission counter crosses a threshold. One
  // banner per crossing even when a partial stage auto-skips several siblings at
  // once, and never at the finish — that celebration belongs to FinalScreen.
  useEffect(() => {
    const { done, total } = missionProgress(state?.team.stages);
    const prev = milestoneDone.current;
    milestoneDone.current = done;
    if (prev === null) return;
    const hit = crossedMilestone(prev, done, total);
    if (hit) setBeat(hit);
  }, [state?.team.stages]);

  // The dismiss timer is keyed on the banner itself, NOT on the effect above.
  // Hung off that effect it was cancelled by its cleanup on the very next poll —
  // a few seconds later, with no crossing to arm a replacement — and the banner
  // then sat on screen for the rest of the run.
  useEffect(() => {
    if (!beat) return;
    const id = window.setTimeout(() => setBeat(null), 3_000);
    return () => window.clearTimeout(id);
  }, [beat]);

  // Hand-over without a dialog (change: team-phones-simple, D4). The role is derived live from the
  // team doc, so a flip shows up on every phone's next snapshot. The phone that LOST it gets a 10 s
  // "X is sending now · take it back" (undo protects against a mistaken tap without taxing every
  // intentional one); the phone that GAINED it gets a short "you're sending now" and a haptic.
  const liveIsController = state ? (state.team.controllerUid ?? state.team.id) === uid() : null;
  const prevIsController = useRef<boolean | null>(null);
  const [handover, setHandover] = useState<{ kind: 'lost' | 'gained'; name: string } | null>(null);
  useEffect(() => {
    if (liveIsController === null) return;
    const prev = prevIsController.current;
    prevIsController.current = liveIsController;
    if (prev === null || prev === liveIsController || !state) return;
    if (liveIsController) {
      haptic('success');
      setHandover({ kind: 'gained', name: '' });
    } else {
      const to = state.team.controllerUid ?? state.team.id;
      setHandover({ kind: 'lost', name: state.team.devices?.find((d) => d.uid === to)?.name ?? '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveIsController]);
  useEffect(() => {
    if (!handover) return;
    const id = window.setTimeout(() => setHandover(null), handover.kind === 'lost' ? 10_000 : 4_000);
    return () => window.clearTimeout(id);
  }, [handover]);
  async function takeOver() {
    haptic('tap');
    setHandover(null);
    try { await claimController(session); await refresh(); }
    catch { await dialog.alert(t.devices.actionFailed); }
  }

  async function leave() {
    // A finished run has nothing left to lose, so skip the "are you sure" prompt
    // (this is the demo-finish exit path via FinalScreen). Mid-run still confirms.
    if (state?.team.status === 'finished') { clearSession(); onLeave(); return; }
    if (await dialog.confirm(t.play.leaveConfirm, { confirmLabel: t.play.leave, danger: true })) { clearSession(); onLeave(); }
  }

  // The SOS sheet (change: sos-callback-and-authorities): every emergency service as a call link,
  // then the organizer alert with a number to call back. It replaces the confirm dialog that
  // offered 101 only (sos-points-to-101); emergency services still come first on the sheet.
  const [sosOpen, setSosOpen] = useState(false);
  async function sos() { setSosOpen(true); }
  async function sendSos(callbackPhone: string | undefined, message?: string) {
    // Resolve a best-effort location first, THEN actually send, and only report "sent" once
    // triggerSOS resolves (the sheet waits on this promise). Reporting success before the call on
    // a SAFETY feature could leave a team in trouble believing the organizers know.
    const coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
      if (!navigator.geolocation) { resolve(null); return; }
      // The SOS must go out even when the browser never answers (7.10 QA: an open permission prompt
      // stops the 8 s timeout, and the alert was never sent). A second resolve is a no-op.
      window.setTimeout(() => resolve(null), 9000);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { timeout: 8000 },
      );
    });
    await triggerSOS({
      ownerUid: session.ownerUid, gameId: session.gameId, runId: session.runId,
      ...(coords ?? {}), ...(callbackPhone ? { callbackPhone } : {}),
      // Issue 34: what is wrong, in the team's words (optional).
      ...(message ? { message } : {}),
    });
    feedback('alert');
  }
  const sosSheet = sosOpen
    ? <SosSheet runId={session.runId} onSend={sendSos} onClose={() => setSosOpen(false)} />
    : null;

  // Mid-race brag card — same branded story image as the finish screen, but with
  // a "we're racing / we're #N" headline. Every share carries the build-your-own
  // CTA, so an in-progress flex doubles as marketing for the creator app.
  async function shareProgress() {
    if (!state) return;
    {
      const { team, game } = state;
      const name = game.branding?.name ?? game.title;
      const done = team.stages.filter((s) => s.status === 'completed').length;
      const board = state.run.leaderboard;
      const rank = board?.published ? board.rankings.find((r) => r.teamId === team.id)?.rank : undefined;
      const headline = rank === 1 ? t.play.headlineFirst : rank && rank <= 3 ? t.play.headlineClimbing({ rank }) : t.play.headlineTrail;
      const text = t.play.shareText({
        team: team.displayName,
        game: name,
        rankPart: rank ? t.play.shareRankPart({ rank }) : '',
        score: team.score,
        url: creatorUrl().replace(/^https?:\/\//, ''),
      });
      // See lib/loadChunk.ts: a redeploy mid-run renames this chunk, and a bare
      // import would reject into nothing at all.
      const mod = await loadChunk(() => import('../lib/storyCard'));
      if (!mod) { setShareNote('copied'); try { await navigator.clipboard.writeText(creatorUrl()); } catch { /* the notice still stands */ } return; }
      const result = await mod.shareStoryCard({
        gameName: name,
        teamName: team.displayName,
        score: team.score,
        rank,
        stagesDone: `${done}/${team.stages.length}`,
        ctaUrl: creatorUrl(),
        headline,
        scoreLabel: t.play.pointsSoFar,
      }, text);
      // 'silent' means the player dismissed the OS sheet — they know. Anything
      // else gets an acknowledgement, so the button is never a no-op again.
      const verdict = shareOutcomeFeedback(result);
      if (verdict === 'fallback') {
        try { await navigator.clipboard.writeText(creatorUrl()); } catch { /* still show the notice */ }
        setShareNote('copied');
      } else if (verdict === 'confirm') {
        setShareNote('ok');
      }
    }
  }

  // In-flight guards (change: wave-b/async-action-guard). SOS was completely
  // unguarded — a panicked double tap fired triggerSOS twice and stacked two
  // confirm dialogs on a SAFETY feature. shareProgress re-entrancy would kick off
  // two canvas renders + two native share sheets.
  const sosAction = useAsyncAction(sos);
  const shareAction = useAsyncAction(shareProgress);
  const sharing = shareAction.busy;

  // A FATAL sync verdict (run deleted/finalized, or the team pruned → "Team not
  // found") must surface even AFTER the first successful load — otherwise a run
  // that ends mid-game froze the player on a stale board with no message and no
  // way out, because this recovery card used to live only inside the `!state`
  // first-load branch below. `err` is set ONLY for fatal verdicts (a transient
  // blip flips `reconnecting`, never `err` — see refresh()), so rendering the
  // recovery card whenever `err !== ''` is safe and never pre-empts the
  // ReconnectingPill. Copy is localized here at render time so a language toggle
  // while it shows still switches the message.
  // change: self-healing-entry. This phone lost its sign-in and it could not be restored. Not
  // "reconnecting" forever (D51) and not a generic failure: say what happened and offer the rejoin of
  // the SAME team with the device code saved at join time.
  async function rejoinTeam() {
    const saved = loadSession();
    if (!saved?.deviceJoinCode) return;
    setRejoinBusy(true);
    setRejoinErr('');
    try {
      await startFreshIdentity();
      // change: rejoin-replaces-lost-phone. Name the identity this phone joined with, so the server
      // puts the new one in its place (no slot used, and the sending role comes back) instead of
      // adding a phone, which a full team refused.
      const lost = saved.deviceUid && saved.deviceUid !== uid() ? saved.deviceUid : undefined;
      await joinTeamAsDevice({
        code: saved.code, teamCode: saved.deviceJoinCode, memberName: saved.displayName || undefined,
        ...(lost ? { replacesUid: lost } : {}),
      });
      saveSession({ ...saved, deviceUid: uid() ?? undefined });
      firstLoadFails.current = 0;
      setErr('');
      setReconnecting(true);
      void refresh();
    } catch (e) {
      const key = joinErrorKey(e);
      setRejoinErr(key === 'full' ? t.devices.teamFull
        : key === 'connection' ? t.join.connectionError
          // The rejoin mints a fresh identity, so the per-network sign-up limit can hit HERE (21.10).
          : key === 'networkBusy' ? t.join.networkBusy
            : key === 'slowDown' ? t.join.slowDown
              : t.join.joinFailed);
    } finally {
      setRejoinBusy(false);
    }
  }

  if (err === 'signedOut') {
    const canRejoin = !!loadSession()?.deviceJoinCode;
    return (
      <Screen>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-2">
          <div className="flex justify-center text-ink-amber"><Icon name="alert" className="w-10 h-10" /></div>
          <p className="text-zinc-100 text-base font-semibold" data-testid="signedOut">{t.play.signedOut}</p>
          <p className="text-zinc-400 text-sm">{canRejoin ? t.play.signedOutRejoinHint : t.play.signedOutNoCode}</p>
          {rejoinErr && <p role="status" aria-live="polite" className="text-ink-alert text-sm font-medium">{rejoinErr}</p>}
          <div className="flex flex-col gap-2 mt-1 w-full max-w-xs">
            {canRejoin && (
              <Button loading={rejoinBusy} disabled={rejoinBusy} onClick={() => void rejoinTeam()} data-testid="rejoin-team">{t.play.rejoinTeam}</Button>
            )}
            <Button variant="ghost" onClick={() => { clearSession(); onLeave(); }}>{t.play.leave}</Button>
          </div>
        </div>
      </Screen>
    );
  }

  if (err) {
    return (
      <Screen>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
          <div className="flex justify-center text-ink-amber"><Icon name="alert" className="w-10 h-10" /></div>
          <p className="text-danger text-sm">{err === 'game-gone' ? t.play.gameGone : t.play.syncFailed}</p>
          <div className="flex gap-2 mt-1">
            <Button variant="ghost" onClick={() => { firstLoadFails.current = 0; setErr(''); setReconnecting(true); void refresh(); }}>{t.common.tryAgain}</Button>
            <Button variant="ghost" onClick={() => { clearSession(); onLeave(); }}>{t.play.leave}</Button>
          </div>
        </div>
      </Screen>
    );
  }

  if (!state) {
    return (
      <Screen>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
          <LoadingView messages={[t.play.loadingWarm, t.play.loadingGame, t.play.syncingProgress, t.play.almostReady]} />
        </div>
      </Screen>
    );
  }

  const { team, game } = state;
  // Ping the live map only while the team is launched and still racing.
  // Not after the organizers ended the run either: pings to a finished run are quota spent on nothing.
  activeRef.current = team.launched && finalScreenReason(team, state.run) === null;
  // Role is DERIVED live from the team doc (never persisted): a transfer flips
  // every phone's UI on the next snapshot. Legacy docs: founding uid controls.
  const myUid = uid();
  const isController = (team.controllerUid ?? team.id) === myUid;
  controllerRef.current = isController;
  // any-phone-arrives (race 10.12 debrief #5): a viewing phone probes arrival too, but only once the
  // answering phone has gone quiet, so a healthy team still costs one probe stream, not three.
  arrivalProberRef.current = isController
    || senderQuiet({ presence: state.devicePresence, controllerUid: team.controllerUid ?? team.id });
  // play-task-gating: which assigned task (if any) is a hidden location the
  // server has not unsealed yet. `arrivalPending` is server-set, so this can
  // never disagree with what the payload actually contains.
  pendingArrivalRef.current =
    state.activeStageTasks.find((c) => c.arrivalPending)?.id ?? null;
  const controllerName = team.devices?.find((d) => d.uid === (team.controllerUid ?? team.id))?.name
    ?? t.devices.deviceFallbackName;
  const hasTeammateDevices = (team.deviceUids?.length ?? 1) > 1 || game.mode === 'team';
  const accent = game.branding?.primaryColor ?? '#F97316';
  // Progress is counted in MISSIONS, not stages (change: test-mode-game-feel). A
  // 24-question assessment is authored as ONE stage, so the stage count drew a
  // single empty segment that never moved until the run ended — twenty answers with
  // no way to tell question 3 from question 17. `missionProgress` is also what makes
  // the "mission 8 of 20" counter honest, which incidentally fixes the OTHER half of
  // that complaint: adaptive routing hands missions out in fit order, so their
  // TITLES jump around; a position in the player's own run never does.
  const progress = missionProgress(team.stages);
  // player-ux-hooked: a job for a phone that is not the sending one.
  const job = isController || !myUid ? null : phoneJob({
    deviceUids: team.devices?.map((d) => d.uid) ?? team.deviceUids,
    controllerUid: team.controllerUid ?? team.id, myUid, missionsDone: progress.done, usesLocation: game.usesLocation !== false,
  });

  const inboxSheet = inboxSince !== null ? (
    <MessagesSheet ctx={session} onClose={() => setInboxSince(null)}
      items={buildInbox(announced, chatMessages.map((m) => ({
        id: m.id, text: m.text, at: m.at, from: chatMessageSide(m, myUid), name: m.senderName,
      })), inboxSince)} />
  ) : null;

  // team-lifecycle-controls: a team the organizers removed sees why, the organizers' numbers and
  // SOS, and nothing else. Checked before "finished": a removed team is not a finisher. Every
  // progress door refuses it server-side (TEAM_REMOVED); this screen is the explanation.
  if (team.removed === true) {
    return (
      <Screen>
        <ReconnectingPill show={reconnecting} text={t.play.reconnecting} />
        <Header game={game} score={team.score} accent={accent} onLeave={leave}
          timeOnly={game.scoringPreset === 'time_only'} startedAt={team.startedAt} hold={team} />
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3" data-testid="team-removed">
          <div className="flex justify-center text-ink-alert" aria-hidden><Icon name="lock" className="w-12 h-12" /></div>
          <h2 className="text-xl font-bold">{t.play.removedTitle}</h2>
          {team.removedReason?.trim() && (
            <p dir="auto" className="text-base text-zinc-300 max-w-sm">{team.removedReason}</p>
          )}
          <p className="text-sm text-zinc-400 max-w-sm">{t.play.removedBody}</p>
        </div>
        {/* Issue 31 (Ahiya, 2026-10-06): a removed team can still write to HQ. The server never
            refused it (sendTeamChatMessage has no removed gate); this screen simply had no chat. */}
        <section className="mb-3 w-full max-w-md mx-auto" data-testid="removed-chat">
          <h3 className="text-sm font-semibold text-zinc-300 mb-2 flex items-center gap-1.5"><Icon name="chat" className="w-4 h-4" />{t.chat.chatTitle}</h3>
          <ChatPanel ctx={session} teamId={team.id} />
        </section>
        {(state.contacts ?? []).map((c) => {
          const href = toTelHref(c.phone);
          return href ? (
            <a key={c.id} href={href}
              className="flex items-center justify-center gap-2 min-h-[48px] rounded-xl border border-glass-border bg-app-card text-sm font-semibold text-zinc-200 mb-2">
              <Icon name="phone" className="w-4 h-4 inline-block align-text-bottom" /> <span dir="auto">{t.play.callContact({ label: c.label })}</span>
            </a>
          ) : null;
        })}
        <Button variant="danger" loading={sosAction.busy} onClick={() => void sosAction.run()}>SOS</Button>
        {sosSheet}
      </Screen>
    );
  }

  // The final screen also opens when the organizers END the run while this team is still playing:
  // "סיום ריצה" never touches team documents, so without reading run.status the phone kept showing a
  // mission (overnight 2026-09-29, found by playing). finalScreenReason is pure and fails open.
  const finalReason = finalScreenReason(team, state.run);
  if (finalReason) {
    return (
      <Suspense fallback={<LoadingView messages={[t.play.syncingProgress]} />}>
        <FinalScreen state={state} session={session} onLeave={leave} runEnded={finalReason === 'runEnded'} />
      </Suspense>
    );
  }

  if (!team.launched) {
    // Held-team visibility (change: held-team-visibility). The server holds back
    // any team it will not start (today: guardian consent) WITHOUT writing to it,
    // so this branch used to tell a held team the host had not started yet, which
    // for them is false and never resolves. `heldNotice` is total: an unknown
    // reason still produces a card, and a missing one claims no hold at all.
    //
    // Read-only. The only affordance is the SOS/host route already on this screen
    // — nothing here can grant, request or bypass the hold. The server releases
    // teams, via the organizer's start path, or nothing does.
    const hold = heldNotice({ launched: team.launched, holdReason: state.holdReason });
    // player-ux-night-1227: the status is the first thing on the screen. It sat under the invite, the GPS
    // check and the readiness cards, so a player could not tell at a glance that the game had not begun.
    const waitHero = hold.held ? (
      <div data-testid="lobby-hero" className="mb-3 flex flex-col items-center gap-3 text-center">
        <div className="flex justify-center text-ink-amber"><Icon name="pause" data-testid="waiting-hourglass" className="w-10 h-10" /></div>
        <h2 dir="auto" className="text-xl font-bold">{t.play.youreIn({ name: team.displayName })}</h2>
        <div className="w-full max-w-sm rounded-xl bg-app-raised border border-rp-amber/40 px-4 py-3 text-start space-y-1.5">
          <p className="text-sm font-bold text-ink-amber">{t.play.heldTitle}</p>
          <p className="text-sm text-zinc-400">
            {hold.kind === 'guardian_consent' ? t.play.heldConsent
              /* change: every-member-plays. The only hold a team can clear
                 themselves, so the copy says HOW rather than just that they are
                 waiting. `offerHelp` stays true underneath it: a team whose sixth
                 member went home must not be trapped. */
              : hold.kind === 'members_offline' ? t.play.heldMembersOffline
                : t.play.heldGeneric}
          </p>
          <p className="text-sm text-zinc-400">{t.play.heldAskHost}</p>
        </div>
      </div>
    ) : (
      /* overnight-ux P7, endowed progress: the race has already begun for them. "Joined" is
         ticked, "waiting for the start" is in progress. No team count: MyTeamState has none. */
      <div data-testid="lobby-hero" className="mb-3 rounded-2xl px-4 py-3.5 text-white shadow-[0_10px_24px_-12px_rgba(194,65,12,0.8)]"
        style={{ background: 'linear-gradient(135deg, #9A3412 0%, #B45309 100%)' }}>
        <div className="flex items-center gap-3">
          <span className="shrink-0 grid place-items-center w-12 h-12 rounded-full bg-white/20" aria-hidden="true">
            <Icon name="hourglass" data-testid="waiting-hourglass" className="w-7 h-7 animate-hourglass-flip motion-reduce:animate-none" />
          </span>
          <div className="min-w-0 text-start">
            <h2 dir="auto" className="text-lg font-black leading-tight truncate">{t.play.youreIn({ name: team.displayName })}</h2>
            <p className="text-sm font-semibold">{t.play.waitingStart}</p>
          </div>
        </div>
        <ol data-testid="lobby-checklist" className="mt-2.5 flex flex-wrap gap-2 text-[13px] font-bold">
          {lobbyChecklist({ held: false }).map((step) => (
            <li key={step.id} data-testid={`lobby-step-${step.id}`} data-state={step.state}
              className={step.state === 'done'
                ? 'inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[#166534]'
                : 'inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1'}>
              {step.state === 'done'
                ? <Icon name="check" className="w-3.5 h-3.5" />
                : <span className="w-2 h-2 rounded-full bg-white animate-pulse motion-reduce:animate-none" aria-hidden="true" />}
              {step.id === 'joined' ? t.play.lobbyStepJoined : t.play.lobbyStepWaiting}
            </li>
          ))}
        </ol>
      </div>
    );
    const waitStatus = (<>
          {/* change: return-to-game. Every team sees this screen before playing, so it is where they
              learn that a rescan brings them back and that searching from the menu keeps the game. */}
          {/* rules-before-start (race 10.12 debrief #32, מ17): teams learned the rules from a
              rejection mid race. Three lines, read while waiting, each with its own colour and icon. */}
          <div data-testid="race-rules" className="w-full max-w-sm rounded-2xl border-2 border-[#7E22CE]/25 bg-[#7E22CE]/[0.05] px-4 py-3 text-start">
            <p className="text-sm font-black text-[#6B21A8] mb-2">{t.play.rulesTitle}</p>
            <ul className="space-y-2">
              {([
                ['checkCircle', 'bg-[#15803D]', t.play.rulesDoAsWritten],
                ['hourglass', 'bg-[#B45309]', t.play.rulesTimeUp],
                ['chat', 'bg-[#1D4ED8]', t.play.rulesStuck],
              ] as const).map(([icon, tone, text]) => (
                <li key={icon} className="flex items-start gap-2.5">
                  <span className={`shrink-0 grid place-items-center w-7 h-7 rounded-lg text-white ${tone}`} aria-hidden="true"><Icon name={icon} className="w-4 h-4" /></span>
                  <span className="text-sm text-zinc-300 leading-snug pt-0.5">{text}</span>
                </li>
              ))}
            </ul>
            {/* player-ui alive pass: the return tip lives inside the rules box (one fewer block). */}
            <div data-testid="return-tip" className="mt-3 pt-3 border-t border-[#7E22CE]/15 flex items-start gap-2.5">
              <span className="shrink-0 grid place-items-center w-7 h-7 rounded-lg text-white bg-[#0F766E]" aria-hidden="true"><Icon name="refresh" className="w-4 h-4" /></span>
              <span className="text-sm leading-snug pt-0.5">
                <span className="block font-bold text-zinc-200">{t.play.returnTipTitle}</span>
                <span className="block text-zinc-400">{t.play.returnTipBody}</span>
              </span>
            </div>
          </div>
    </>);
    // add-friends-first (debrief #6): the invite is the FIRST thing under the header, before the
    // status, the rules and the video; the device controls below stay folded so the QR is not shown twice.
    const addFriends = game.mode === 'team' && myUid ? <AddFriendsCard team={team} ctx={session} /> : null;
    // gps-preflight (debrief #7): only when the game will need location; the server says so (no mission is handed out yet).
    const gpsCheck = game.usesLocation === true ? <GpsCheckCard runId={session.runId} /> : null;
    // player-ux-night-1227: the wait had nothing to do in it. Not for a held team: it has a task (ask the host).
    const warmup = hold.held ? null : <WarmupGame />;
    // jaffa-race-screens: "we are ready" stays at the bottom while the rest scrolls. A team the server
    // is holding back is not asked: its card says what is missing.
    const readyChecks = <ReadyChecks runId={session.runId} />;
    const readyDock = hold.held ? null : (
      <div className="sticky bottom-0 z-10 -mx-5 mt-3 border-t border-glass-border bg-app-bg px-5 pt-3 pb-3">
        <ReadyButton ctx={session} ready={!!team.readyAt} onChanged={() => void refresh()} />
      </div>
    );
    const waitExtras = (<>
        {hasTeammateDevices && myUid && (
          <TeamDevicesPanel team={team} myUid={myUid} ctx={session} onChanged={refresh} defaultOpen={game.mode !== 'team'} />
        )}
        {/* quick-dial-and-actions: the numbers the organizer published for players. */}
        {(state.contacts ?? []).map((c) => {
          const href = toTelHref(c.phone);
          return href ? (
            <a key={c.id} href={href} data-testid="call-contact-waiting"
              className="flex items-center justify-center gap-2 min-h-[48px] rounded-xl border border-glass-border bg-app-card text-sm font-semibold text-zinc-200 mb-2">
              <Icon name="phone" className="w-4 h-4 inline-block align-text-bottom" /> <span dir="auto">{t.play.callContact({ label: c.label })}</span>
            </a>
          ) : null;
        })}
    </>);
    // player-simplify B: no score before the start, and SOS sits in the header exactly where it
    // sits during the race (it used to be a full-width red slab at the bottom of a calm screen).
    const waitHeader = (<>
        <ReconnectingPill show={reconnecting} text={t.play.reconnecting} />
        <Header game={game} score={team.score} accent={accent} onLeave={leave} hideScore
          timeOnly={game.scoringPreset === 'time_only'} startedAt={team.startedAt} hold={team}
          onSos={() => void sosAction.run()} sosBusy={sosAction.busy} />
        <LiveOps ctx={session} leaderboard={state.run.leaderboard} myTeamId={team.id} lang={lang} timeOnly={game.scoringPreset === 'time_only'} showBoard={game.testMode !== true} activeTaskId={team.activeTaskId ?? null} />
    </>);
    // Issue 47, computer: the waiting screen was one 448px column (the video, then the phones panel)
    // that scrolled. Side by side instead: the instructions and video large, the status, phones
    // and numbers beside them (SOS is in the header).
    if (wide) {
      return (
        <div className="min-h-[100dvh] mx-auto w-full max-w-6xl px-6 rp-safe-t rp-safe-b flex flex-col" data-testid="waiting-wide">
          {waitHeader}
          <div className={`flex-1 grid gap-6 py-4 items-start ${gameInstructionsHasContent(game.instructions ?? undefined) ? 'grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]' : 'grid-cols-1 max-w-md w-full mx-auto'}`}>
            {gameInstructionsHasContent(game.instructions ?? undefined) && (
              <HowToPlayCard instructions={game.instructions} lang={lang} wide seenKey={introSeenKey(session.runId, team.id)} />
            )}
            <aside className="flex flex-col gap-3">
              {waitHero}
              {addFriends}
              {gpsCheck}
              {readyChecks}
              {warmup}
              <div className="flex flex-col items-center text-center gap-3 rounded-2xl border border-glass-border bg-app-card px-5 py-6">
                {waitStatus}
              </div>
              {waitExtras}
              {!hold.held && <ReadyButton ctx={session} ready={!!team.readyAt} onChanged={() => void refresh()} />}
            </aside>
          </div>
          {inboxSheet}
          {sosSheet}
        </div>
      );
    }
    return (
      <Screen>
        {waitHeader}
        {waitHero}
        {addFriends}
        {gpsCheck}
        {readyChecks}
        {warmup}
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
          {waitStatus}
          <HowToPlayCard instructions={game.instructions} lang={lang} seenKey={introSeenKey(session.runId, team.id)} />
        </div>
        {waitExtras}
        {readyDock}
        {inboxSheet}
        {sosSheet}
      </Screen>
    );
  }

  const activeStage = team.stages.find((s) => s.status === 'active');

  // Streak/momentum: consecutive completions across the run, in play order. A
  // skip or a long idle gap resets it (computeStreak). Chip hidden below 2.
  // computeStreak counts the TRAILING run and detects idle gaps via lastAt, so it
  // must be fed in completion-TIME order — the stage→task-index order these records
  // sit in can diverge from it (non-linear routing, or a partial-completion stage
  // whose non-chosen tasks auto-skip at the end), which would reset or inflate the
  // streak on the wrong element. Sort by completedAt first.
  const { streak, milestone } = computeStreak(
    team.stages
      .flatMap((s) => s.tasks)
      .filter((rec) => rec.status === 'completed' || rec.status === 'skipped')
      .map((rec) => ({ status: rec.status, completedAt: rec.completedAt }))
      .sort((a, b) => (a.completedAt ? Date.parse(a.completedAt) : 0) - (b.completedAt ? Date.parse(b.completedAt) : 0)),
    { now: new Date().toISOString() },
  );

  // Build map targets from the active stage's not-yet-completed tasks, joining
  // each run-record to its sanitized coordinates. The assigned task is "active".
  // A VISIT (a mission an operator sent the team to in another stage) is the current target too.
  const visitRec = activeStage ? currentAssignedRec(null, team.stages) : undefined;
  const visitExtra = visitRec && activeStage && !activeStage.tasks.some((r) => r.taskId === visitRec.taskId) ? [visitRec] : [];
  const targets: NavTarget[] = activeStage
    ? [...activeStage.tasks, ...visitExtra]
        .filter((t) => t.status !== 'completed' && t.status !== 'skipped')
        .map((rec) => {
          const content = state.activeStageTasks.find((c) => c.id === rec.taskId);
          if (content?.locationless) return null; // general task — not on the map
          // play-task-gating: a hidden spot has no pin only while it is still
          // SEALED. Once the server confirms arrival it releases the coordinates,
          // so a player who wanders off can navigate back to it.
          // located-mission-arrival: a sealed VISIBLE located mission keeps its pin (walking to
          // it is how it opens); only a sealed HIDDEN one has none.
          if (content?.arrivalPending && content?.locationHidden) return null;
          const coords = content?.smart?.stationCoords ?? content?.coordinates;
          return coords && (coords.lat !== 0 || coords.lng !== 0)
            ? { id: rec.taskId, lat: coords.lat, lng: coords.lng, title: content?.title ?? 'Mission', active: rec.status === 'assigned' }
            : null;
        })
        .filter((t): t is NavTarget => t !== null)
    : [];

  // Hidden-mission map (change: hidden-mission-map): while the team's ACTIVE
  // mission is a still-sealed hidden target, the normal map has no pin to show and
  // used to fall back to a placeholder. Instead, plot the SAFE trail of missions
  // they've already completed (server-provided `completedTaskPins`, built from
  // completed records only) plus their own GPS. We do NOT plot the hidden active
  // target — its coordinates stay sealed until reportArrival. For a NORMAL active
  // task these stay empty, so its map is byte-identical to before (its own pin).
  const activeMissionSealed = state.activeStageTasks.some((c) => c.arrivalPending && c.locationHidden);
  const completedPins: NavTarget[] = activeMissionSealed
    ? (state.completedTaskPins ?? []).map((p) => ({
        id: p.id, lat: p.coordinates.lat, lng: p.coordinates.lng, title: p.title, active: false,
      }))
    : [];
  const mapTargets = [...targets, ...completedPins];

  // Sealed hidden missions now also get a coarse SEARCH CIRCLE (change:
  // hidden-mission-search-area) — the server-derived `searchArea`, which contains
  // the real spot but is never it. The pin filter above is unchanged: a sealed
  // mission still gets no pin, only an area. Total selector, so a malformed
  // payload costs a circle and never the screen.
  const searchAreas = selectSearchAreas(state.activeStageTasks);

  const powerUpArmed = team.powerUps?.active === 'double_points';

  // jaffa-race-screens: what comes next, for the screens that announce it.
  const nextTitle = state.activeStageTasks.find((c) => c.id === team.activeTaskId)?.title ?? null;
  const lastHqLine = chatUnread > 0
    ? [...chatMessages].reverse().find((m) => chatMessageSide(m, myUid) === 'hq') : undefined;

  // What the "more" drawer holds right now. A tab appears only for a feature
  // actually in play, so nothing empty can surface.
  const drawerPlan = planMoreDrawer({
    hasBoard: !!state.run.leaderboard?.published && (state.run.leaderboard?.rankings?.length ?? 0) > 0,
    hasFeed: state.game.photoFeedEnabled !== false && !!myUid,
    hasChat: true,
    unreadChat: chatUnread,
    trackableCount: trackables.length,
    zoneCount: zones.length,
    hasTeammateDevices: hasTeammateDevices && !!myUid,
  });

  // The "more" drawer (standings, feed, chat...). On a phone it is a closed drawer under the
  // mission; on a computer (issue 47) it is DOCKED: always open, in the space beside or under the
  // mission, so nothing hides behind a button and the page still never scrolls.
  const moreDrawer = (docked: boolean) => (
      <MoreDrawer
        docked={docked}
        plan={drawerPlan}
          onActiveTabChange={setViewingTab}
          openRequest={drawerRequest}
          renderTab={(id) => {
            if (id === 'board') {
              return state.run.leaderboard
                ? <LeaderboardPeek leaderboard={state.run.leaderboard} myTeamId={team.id} lang={lang} timeOnly={game.scoringPreset === 'time_only'} />
                : null;
            }
            if (id === 'feed') {
              return myUid ? (
                <Suspense fallback={<div className="h-24 rounded-xl bg-app-raised animate-pulse" />}>
                  <FeedPanel ctx={session} myUid={myUid} />
                </Suspense>
              ) : null;
            }
            if (id === 'chat') {
              return (
                <Suspense fallback={<div className="h-24 rounded-xl bg-app-raised animate-pulse" />}>
                  <ChatPanel key={chatPrefill?.nonce ?? 0} ctx={session} teamId={team.id} initialText={chatPrefill?.text} />
                </Suspense>
              );
            }
            if (id === 'trackables') {
              return <TrackablesPanel ctx={session} items={trackables} myTeamId={team.id} isController={isController} onChanged={() => { void reloadTrackables(); }} />;
            }
            if (id === 'zones') {
              return <ZonesPanel zones={zones} myTeamId={team.id} isController={isController} me={me} ctx={session} onCaptured={reloadZones} />;
            }
            return myUid ? (<>
              {/* add-friends-first: the drawer opens on the invite itself, not on a folded panel. */}
              {game.mode === 'team' && <AddFriendsCard team={team} ctx={session} always />}
              <TeamDevicesPanel team={team} myUid={myUid} ctx={session} onChanged={refresh} />
            </>) : null;
          }}
        />
  );

  return (
    <GameScreen wide={wide}>
      <ReconnectingPill show={reconnecting} text={t.play.reconnecting} />
      <StoryInterstitial narratives={state.stageNarratives ?? []} runId={session.runId} lang={lang} />
      <PowerUpToast type={powerUpToast} />
      <RankChangeToast toast={rankToast} />
      {handover && (
        <TopOverlay kind="handover">
          <div role="status" aria-live="polite" data-testid="handover-toast"
            className="max-w-[calc(100%-2rem)] rounded-full bg-zinc-800/90 text-zinc-100 text-sm font-semibold px-4 py-2 shadow-lg flex items-center gap-3">
            <span dir="auto">{handover.kind === 'gained' ? t.devices.nowSending : t.devices.lostSending({ name: handover.name || t.devices.deviceFallbackName })}</span>
            {handover.kind === 'lost' && (
              <button className="min-h-[44px] px-2 text-ink-fire font-bold" onClick={() => void takeOver()}>{t.devices.takeBack}</button>
            )}
          </div>
        </TopOverlay>
      )}
      <ShareNoteToast note={shareNote} />
      {/* ONE compact strip (change: play-card-simplification). Identity, score,
          progress, streak and every utility used to be EIGHT stacked full-width
          rows before the map — so on a phone the player scrolled past their own
          chrome to reach the mission. Now: two lines and an icon row.
          How-to-play and share became icon buttons; both carry aria-labels,
          because an icon-only button with no accessible name is a defect the
          play-web a11y scan fails on. */}
      {/* Test mode (change: test-mode-hidden-scoring): the brag card is withheld —
          storyCard bakes score and rank into the image pixels, and a sealed run
          has neither, so the button would draw blanks. */}
      {sosSheet}
      {missionDone && (
        <MissionDoneScreen title={missionDone.title} points={missionDone.points} nextTitle={nextTitle} onNext={() => setMissionDone(null)}
          progress={progress} streak={game.testMode === true ? 0 : streak}
          score={missionDone.points === null ? null : team.score}
          nextKind={missionKind(state.activeStageTasks.find((c) => c.id === team.activeTaskId)?.type)}
          standing={doneStanding(state.run.leaderboard?.rankings as RankRow[] | undefined, team.id, team.score, {
            live: runStatusForBoard === 'live', published: !!state.run.leaderboard?.published,
            timeOnly: game.scoringPreset === 'time_only', sealed: game.testMode === true,
          })}
          extras={juice && (
            <juice.DoneExtras key={missionDone.taskId} input={juice.badgeInputFrom(state, session.runId)} taskId={missionDone.taskId}
              rankKey={`rp-rank:${session.runId}:${team.id}`}
              rank={doneStanding(state.run.leaderboard?.rankings as RankRow[] | undefined, team.id, team.score, {
                live: runStatusForBoard === 'live', published: !!state.run.leaderboard?.published,
                timeOnly: game.scoringPreset === 'time_only', sealed: game.testMode === true,
              })?.rank ?? null} />
          )} />
      )}
      {inboxSheet}
      {stageCleared && (
        <StageClearedOverlay key={stageCleared.key} stageNo={stageCleared.n} points={stageCleared.points} onDone={dismissStageCleared} />
      )}
      {/* Issue 47: on a computer the header is a framed top bar, not two loose ends of a wide window. */}
      <div className={wide ? 'shrink-0 rounded-2xl border border-glass-border bg-app-card/80 px-4 pt-3 mt-3' : 'contents'}>
      <Header game={game} score={team.score} accent={accent} onLeave={leave} powerUpArmed={powerUpArmed}
        timeOnly={game.scoringPreset === 'time_only'} startedAt={team.startedAt} hold={team} clockFrozenAtMs={raceFrozenAt}
        onSos={() => void sosAction.run()} sosBusy={sosAction.busy}
        callContact={state.contacts?.[0]}
        teamNumber={game.mode === 'team' ? teamNumberOf(team) : null}
        isTestDrive={session.isTestDrive}
        phones={hasTeammateDevices && myUid
          ? { count: team.devices?.length ?? team.deviceUids?.length ?? 1, invite: game.mode === 'team' && phonesChipInvites(team), onOpen: () => setDrawerRequest({ tab: 'devices', nonce: Date.now() }) }
          : undefined}
        streak={streak} streakMilestone={milestone}
        progress={progress.total > 0 ? (
          <MissionProgressRow progress={progress} beat={beat} accent={accent} closeRace={closeRace} />
        ) : undefined}
        howToPlay={{ instructions: game.instructions, lang, seenKey: introSeenKey(session.runId, team.id) }}
        onShare={game.testMode === true ? undefined : () => void shareAction.run()} sharing={sharing}
      />
      </div>
      {/* play-screen-no-scroll (field report 2026-09-27: "no scrolling at all"): the game body is
          the rest of ONE screen. With a map, the map fills it and the mission lives in a sheet over
          it (lib/sheetSnap.ts); without one, the mission fills it. The PAGE never scrolls; the
          sheet or the mission area scrolls inside itself when a mission is longer than the phone. */}
      <div className={wide ? 'relative flex-1 min-h-0 mt-2 flex gap-4' : 'relative flex-1 min-h-0 mt-2'} data-testid="game-body">
      {locationRelevant && (
        <div className={wide ? 'relative flex-1 min-w-0 rounded-2xl overflow-hidden' : 'absolute inset-0 rounded-2xl overflow-hidden'}>
          <Suspense fallback={<div className="h-full rounded-xl bg-app-card border border-glass-border animate-pulse" />}>
            <NavMap targets={mapTargets} me={me} hotZone={state.run.hotZone} zones={zones} searchAreas={searchAreas} myTeamId={team.id} accent={accent} keepMapWithMe={activeMissionSealed} heading={heading} onRecenterTap={requestCompass} pins={state.missionPins ?? []} bottomInset={wide ? 0 : sheetHeight} className="h-full" />
          </Suspense>
        </div>
      )}
      {(() => {
        const content = (<>
      {/* Announcements + flash missions are the organizer TALKING to this team
          mid-race. They used to render below the mission with the other secondary
          panels — i.e. below the fold on a phone. The leaderboard half moved into
          the drawer (showBoard={false}), which is what let the urgent half come up
          here without dragging a scoreboard with it. */}
      <LiveOps ctx={session} leaderboard={state.run.leaderboard} myTeamId={team.id}
        lang={lang} timeOnly={game.scoringPreset === 'time_only'} showBoard={false}
        teamFlashId={team.flashSuspension?.flashId ?? null} myFlashClaims={team.flashClaims ?? null} onFlashClaimed={() => void refresh()}
        activeTaskId={team.activeTaskId ?? null} onOpenMessages={openInbox} onAnnouncements={setAnnounced} />
      {lastHqLine && (
        <button type="button" onClick={openInbox} data-testid="chat-banner"
          className="mb-3 flex w-full items-center gap-2 rounded-xl bg-accent/10 border border-accent/40 px-3 py-2 min-h-[48px] text-start">
          <Icon name="chat" className="w-5 h-5 shrink-0 text-ink-fire" />
          <span dir="auto" className="flex-1 min-w-0 line-clamp-2 text-sm font-semibold text-zinc-200">{lastHqLine.text}</span>
          <span className="shrink-0 text-sm font-bold text-ink-fire">{t.flow.read}</span>
        </button>
      )}
      <InRunAlerts
        hotZone={state.run.hotZone}
        outOfBounds={team.outOfBounds}
        held={team.held}
        heldReason={team.heldReason}
      />


      <div className="mb-4">
        {activeStage ? (
          <>
            <MissionClosedNotice runId={session.runId} notice={(team as { closedTaskNotice?: unknown }).closedTaskNotice} nextTitle={nextTitle} />
            {/* time-up-screen (race 10.12 debrief #29, מ2 מ17): teams whose mission timed out did not
                understand what happened and stood still. A full screen now says it plainly and offers
                the two things to do next: go on, or write to HQ about it. */}
            <TimeUpSheet runId={session.runId} notice={(team as { timeUpNotice?: unknown }).timeUpNotice}
              onNext={() => { void refresh(); }}
              onWrite={(title) => {
                setChatPrefill({ text: t.play.timeUpChatPrefill({ title }), nonce: Date.now() });
                setDrawerRequest({ tab: 'chat', nonce: Date.now() });
              }} />
            {!isController && senderQuiet({ presence: state.devicePresence, controllerUid: team.controllerUid ?? team.id }) && (
              // The answering phone stopped asking for the state minutes ago while this one is
              // active (team-phones-simple D5): it is probably dead, flat or in a bag.
              <div dir="auto" className="mb-3 rounded-2xl border border-accent/40 bg-accent/10 p-3 flex items-center gap-3" role="status" data-testid="sender-quiet">
                <p className="flex-1 text-sm text-zinc-200">{t.devices.senderQuiet({ name: controllerName })}</p>
                <Button className="shrink-0 !w-auto px-4" onClick={() => void takeOver()}>{t.devices.sendFromMyPhone}</Button>
              </div>
            )}
            {/* flash-missions-v2: while the team is out on a flash mission, that is the mission on
                screen; the one it left is suspended on the server and comes back afterwards. */}
            {team.flashSuspension?.flashId ? (
              <FlashRunner ctx={session} flashId={team.flashSuspension.flashId} lang={lang}
                onChanged={() => void refresh()} readOnly={!isController} />
            ) : (
            <TaskRunner
              session={session} state={state} stage={activeStage} onChanged={refresh}
              role={isController ? 'sender' : 'viewer'} senderName={controllerName}
              onTakeOver={() => void takeOver()}
              onCompletionPending={(pending) => setRaceFrozenAt((prev) =>
                (pending && completionFinishesRace(team.stages) ? (prev ?? Date.now()) : null))}
              onOpenChat={drawerPlan.tabs.some((tab) => tab.id === 'chat')
                ? () => setDrawerRequest({ tab: 'chat', nonce: Date.now() })
                : undefined}
            />
            )}
            {juice && job && <juice.JobCard key={job} job={job} />}
            <LockedTasksList stage={activeStage} state={state} />
          </>
        ) : state.nextStageReleaseAt && state.nextStageReleaseAt > Date.now() ? (
          <StageDropCountdown releaseAt={state.nextStageReleaseAt} onOpen={refresh} />
        ) : (
          /* Not a dead end any more (change: play-no-silent-failures): a bare
              sentence gave the player nothing to do. Same recovery shape as the
              load-failure state above. */
          <div className="flex flex-col items-center text-center gap-2 mt-10">
            <div className="flex justify-center text-ink-amber"><Icon name="hourglass" className="w-10 h-10" /></div>
            <p className="text-sm font-semibold text-zinc-200">{t.play.noActiveStageTitle}</p>
            <p className="text-xs text-zinc-500">{t.play.noActiveStageBody}</p>
            <Button variant="ghost" className="mt-1" onClick={() => void refresh()}>{t.common.tryAgain}</Button>
          </div>
        )}
      </div>

      {/* SECONDARY: ONE drawer (change: play-card-simplification). These six were
          six always-mounted, separately-bordered sections competing in one long
          scroll below the mission — standings, photos, chat, collectibles,
          territory, devices. Almost nobody needs more than one at a time, and
          during a race the mission IS the screen, so the drawer starts closed and
          the badge is what keeps that honest (an unread word from the organizer
          still announces itself).
          A tab exists only when its feature is actually in play, so folding them
          together did not resurrect the empty sections that used to self-hide. */}
      {!wide && <div className="mt-1 -mx-1 px-1">{moreDrawer(false)}</div>}
        </>);
        // desktop-layouts-play-staff: on a computer there is room for both, so the mission is its own
        // scrolling column beside the map (no drawer), or a readable centred column with no map.
        if (wide) {
          // Issue 47: the mission on top of its column, the docked drawer filling what is left under
          // it (with a map), or beside it (without one). Each part scrolls inside itself if it must.
          const docked = drawerPlan.empty ? null : (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl border border-glass-border bg-app-card/80 p-3" data-testid="docked-drawer">
              {moreDrawer(true)}
            </div>
          );
          return locationRelevant
            ? (
              <div className="order-first flex w-[min(500px,40%)] shrink-0 flex-col gap-3 h-full min-h-0" data-testid="mission-column">
                <div className="max-h-[68%] shrink-0 overflow-y-auto overflow-x-hidden overscroll-contain px-1" data-testid="mission-scroll">{content}</div>
                {docked}
              </div>
            )
            : (
              <div className="flex h-full min-h-0 w-full gap-4">
                <div className="min-w-0 flex-1 h-full overflow-y-auto overflow-x-hidden overscroll-contain px-1" data-testid="mission-area">
                  <div className="mx-auto max-w-2xl pb-4">{content}</div>
                </div>
                {docked && <div className="flex w-[380px] shrink-0 flex-col h-full min-h-0">{docked}</div>}
              </div>
            );
        }
        return locationRelevant
          // Keyed on the flash mission too: taking one swaps the sheet's content for the flash card
          // while the current mission stays the same, and the sheet must re-fit to show "סיימנו".
          ? <MissionSheet openKey={`${team.activeTaskId ?? ''}|${team.flashSuspension?.flashId ?? ''}`} onHeight={setSheetHeight}
              mapFirst={state.activeStageTasks.some((c) => c.id === team.activeTaskId && c.arrivalPending === true)}>{content}</MissionSheet>
          : <div className="h-full overflow-y-auto overscroll-contain" data-testid="mission-area"><div className="pb-4">{content}</div></div>;
      })()}
      </div>
    </GameScreen>
  );
}

// Scheduled-release (change: scheduled-release): the team finished a chapter but
// the next one is a TIMED DROP. Show a live countdown; when it hits zero, poll so
// the server unlocks the stage and play resumes.

// Offline continuity (change: fix-play-offline-continuity): a small non-blocking
// live-task-close-rules: the organizers closed the mission this team was standing on, and the
// server already routed it on. Says why the mission vanished, once, until the team taps "got it".
function MissionClosedNotice({ runId, notice, nextTitle }: { runId: string; notice: unknown; nextTitle?: string | null }) {
  const [, setDismissedAt] = useState(0);
  const read = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
  if (!shouldShowClosedNotice(notice, Date.now(), read, runId)) return null;
  const n = notice as ClosedTaskNotice;
  return (
    <MissionClosedScreen key={closedNoticeKey(runId, n)} title={n.title} nextTitle={nextTitle} onOk={() => {
      try { localStorage.setItem(closedNoticeKey(runId, n), '1'); } catch { /* memory only */ }
      setDismissedAt(Date.now());
    }} />
  );
}

function TimeUpSheet({ runId, notice, onNext, onWrite }: {
  runId: string; notice: unknown; onNext: () => void; onWrite: (title: string) => void;
}) {
  const { t } = useT();
  const titleId = useId();
  const [, setDismissedAt] = useState(0);
  const read = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
  const show = shouldShowClosedNotice(notice, Date.now(), read, runId);
  useDialogReturnFocus(show);
  if (!show) return null;
  const n = notice as ClosedTaskNotice;
  const dismiss = () => {
    try { localStorage.setItem(closedNoticeKey(runId, n), '1'); } catch { /* memory only */ }
    setDismissedAt(Date.now());
  };
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/45 p-4 rp-safe-t" data-testid="mission-time-up">
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId}
        className="w-full max-w-sm rounded-3xl bg-app-card p-6 text-center shadow-card-hover animate-race-in motion-reduce:animate-none">
        <div className="mx-auto mb-3 grid place-items-center w-20 h-20 rounded-full bg-rp-alert/[0.12] text-ink-alert" aria-hidden="true">
          <Icon name="hourglass" className="w-10 h-10" />
        </div>
        <h2 id={titleId} className="text-2xl font-black text-zinc-100">{t.play.timeUpTitle}</h2>
        <p dir="auto" className="mt-2 text-base text-zinc-300">{t.play.timeUpBody({ title: n.title })}</p>
        <div className="mt-5 space-y-3">
          <Button data-testid="time-up-next" autoFocus onClick={() => { dismiss(); onNext(); }}>{t.play.timeUpNext}</Button>
          <Button variant="ghost" data-testid="time-up-write" onClick={() => { dismiss(); onWrite(n.title); }}>
            <Icon name="chat" className="w-5 h-5 me-2" />{t.play.timeUpWrite}
          </Button>
        </div>
      </div>
    </div>
  );
}

// pill shown while a poll is failing but we still have state — the game stays on
// screen and this reassures the player it's syncing (never a full-screen takeover).
function ReconnectingPill({ show, text }: { show: boolean; text: string }) {
  if (!show) return null;
  // In the shared top stack's TOAST slot (change: play-top-overlay-stack): it
  // floats, because a poll that fails for one cycle and recovers must not shove
  // the mission down and back. It sits BELOW the offline banner when both show,
  // which is the pair that actually co-occurs: losing the radio is what fails the
  // poll, and the two used to be laid out as though only one could ever exist.
  return (
    <TopOverlay kind="reconnecting">
      <div className="flex items-center gap-2 rounded-full bg-zinc-800/90 text-zinc-100 text-xs px-3 py-1.5 shadow" role="status" aria-live="polite">
        <span className="w-3 h-3 rounded-full border-2 border-zinc-400/40 border-t-zinc-100 animate-spin" />
        {text}
      </div>
    </TopOverlay>
  );
}

// Narrative chapters (change: narrative-chapters): a full-card story beat shown when a
// chapter opens (intro) or closes (outro). Outro of the most-recently-completed stage
// takes priority so it appears before the next chapter's intro. Dismissal is local
// (localStorage per run+stage+kind) so each beat shows once.
function StoryInterstitial({ narratives, runId, lang }: { narratives: StageNarrative[]; runId: string; lang: 'he' | 'en' }) {
  const { t } = useT();
  const [, bump] = useState(0);
  const titleId = useId();
  const key = (sid: string, kind: string) => `rp.story.${runId}.${sid}.${kind}`;
  const seen = (sid: string, kind: string) => {
    try { return localStorage.getItem(key(sid, kind)) === '1'; } catch { return false; }
  };

  // player-simplify E: an outro followed at once by the next intro is ONE card, outro first,
  // one tap (lib/storyBeats.ts). A lone beat is a card of one, exactly as before.
  const plan = planStoryCard(narratives, seen);
  // One moment after the other (overnight UX 15.12): a chapter that ends on a right answer waits for
  // the green answer banner and its card exit before the story card covers the screen
  // (lib/peakOrder.ts). A card with no answer in flight here opens on the next frame, as before.
  const planKey = plan ? plan.beats.map((b) => `${b.sid}.${b.kind}`).join('|') : null;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  useEffect(() => {
    if (!planKey || planKey === readyKey) return undefined;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let timer: number | null = null;
    const open = () => {
      const wait = stageClearedDelayMs(peakMarks(), Date.now(), reduced);
      if (wait <= 0) { timer = null; setReadyKey(planKey); return; }
      timer = window.setTimeout(open, wait);
    };
    open();
    return () => { if (timer !== null) window.clearTimeout(timer); };
  }, [planKey, readyKey]);
  const showing = !!plan && planKey === readyKey;
  useDialogReturnFocus(showing);
  if (!plan || !showing) return null;
  const beats = plan.beats;

  function dismiss() {
    for (const b of beats) {
      try { localStorage.setItem(key(b.sid, b.kind), '1'); } catch { /* private mode */ }
    }
    bump((x) => x + 1);
  }
  return (
    <>
    <EscapeKey onEscape={dismiss} />
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-5 animate-fade-up">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="story-card"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-app-card border border-glass-border shadow-task-card">
        {beats.map((b, i) => {
          const body = localizedBeatBody(b.beat, lang);
          return (
            <div key={`${b.sid}-${b.kind}`} data-testid={`story-beat-${b.kind}`} className={i > 0 ? 'border-t border-glass-border' : ''}>
              {b.beat.imageUrl && (
                <img src={b.beat.imageUrl} alt="" className="w-full max-h-48 object-cover" />
              )}
              <div className="p-5 space-y-3">
                <div className="text-xs font-bold text-ink-fire uppercase tracking-wide">
                  {t.play.chapterLabel({ n: b.order + 1 })}
                </div>
                <h2 id={i === 0 ? titleId : undefined} className="text-lg font-bold text-zinc-100" dir="auto">{b.beat.title ?? b.stageTitle}</h2>
                {body && <p className="text-sm text-zinc-300 whitespace-pre-line" dir="auto">{body}</p>}
              </div>
            </div>
          );
        })}
        <div className="px-5 pb-5">
          <Button autoFocus onClick={dismiss} className="w-full">{t.play.storyContinue}</Button>
        </div>
      </div>
    </div>
    </>
  );
}

// A full-screen overlay must be dismissible from the keyboard
// (change: play-touch-rtl-a11y). Kept as a nodeless component so each overlay
// subscribes only while it is actually mounted.
function EscapeKey({ onEscape }: { onEscape: () => void }) {
  const cb = useRef(onEscape);
  cb.current = onEscape;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); cb.current(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  return null;
}

// Move focus back to whatever was focused before a modal overlay opened, so a
// keyboard/screen-reader user is not dumped at the top of the page when it closes.
// Focus INTO the dialog is handled by autoFocus on the primary button.
function useDialogReturnFocus(active: boolean) {
  const prevFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!active) return;
    prevFocus.current = (document.activeElement as HTMLElement | null) ?? null;
    return () => { try { prevFocus.current?.focus?.(); } catch { /* element gone */ } };
  }, [active]);
}

// Game intro primer (change: game-intro-instructions): the game-level "How to play"
// content. The waiting-screen card (below) and the in-run button/modal both reuse
// the narrative StoryInterstitial visual language so players see one consistent
// "read this" surface. Renders nothing when the game has no primer.

// Waiting/pre-start card: a joined player reading the lobby learns the mechanics
// before the run goes live. Static (not an overlay) — it lives inline on the page.
function HowToPlayCard({ instructions, lang, wide = false, seenKey }: { instructions?: GameInstructions | null; lang: 'he' | 'en'; wide?: boolean; seenKey?: string | null }) {
  const { t } = useT();
  // A team that waited here has been shown the film: the sheet must not also open over the game
  // at the starting gun (see HowToPlayDialog). Before the early return: a hook is never conditional.
  const cardHasVideo = instructionsHasVideo(instructions);
  useEffect(() => {
    if (cardHasVideo) markIntroSeen(seenKey, introSeenStorage());
  }, [cardHasVideo, seenKey]);
  if (!gameInstructionsHasContent(instructions ?? undefined)) return null;
  const ins = instructions!;
  const body = localizedInstructionsBody(ins, lang);
  return (
    <div className={`w-full ${wide ? '' : 'max-w-md mt-4'} rounded-2xl bg-app-card border border-glass-border shadow-task-card overflow-hidden text-start`}>
      {/* Issue 48: the video leads, with a line that says why it is there, because the waiting
          screen is exactly when players should watch it. */}
      {instructionsHasVideo(ins) ? (
        <>
          <p className="px-4 pt-3 pb-2 text-sm font-bold text-ink-fire inline-flex items-center gap-1.5">
            <Icon name="play" className="w-4 h-4" aria-hidden />{t.play.howToPlayWatchFirst}
          </p>
          <InstructionsVideo instructions={ins} />
        </>
      ) : instructionsImageUrl(ins) && <img src={instructionsImageUrl(ins)!} alt="" className="w-full max-h-40 object-cover" />}
      <div className="p-4 space-y-2">
        <h3 className="text-base font-bold text-zinc-100" dir="auto">{ins.title ?? t.play.howToPlayTitle}</h3>
        {body && <p className="text-sm text-zinc-300 whitespace-pre-line" dir="auto">{body}</p>}
      </div>
    </div>
  );
}

// In-run button + modal: a confused player can re-read the primer mid-game. The
// modal reuses the StoryInterstitial overlay layout (image header + title +
// pre-line body + close). Available for the whole run.
// player-simplify A: the trigger is an item in the ⋯ menu now. The dialog stays mounted in the
// header (the menu unmounts when it closes), and each tap on the item bumps `openNonce`.
function HowToPlayDialog({ instructions, lang, seenKey, openNonce = 0 }: { instructions?: GameInstructions | null; lang: 'he' | 'en'; seenKey?: string | null; openNonce?: number }) {
  const { t } = useT();
  // The intro film opens by itself ONCE, the first time this team's phone lands in the game
  // (2026-10-13: "שהמשתתפים יראו את זה בכניסה"). A team that is started the moment it joins never
  // sees the waiting screen, so without this the film would sit unseen behind the menu item.
  // It never plays by itself and one tap closes it; a phone that cannot remember does not open it.
  const [open, setOpen] = useState(() => shouldAutoOpenIntro({ hasVideo: instructionsHasVideo(instructions), key: seenKey, storage: introSeenStorage() }));
  const titleId = useId();
  useDialogReturnFocus(open);
  useEffect(() => {
    if (open) markIntroSeen(seenKey, introSeenStorage());
  }, [open, seenKey]);
  useEffect(() => {
    if (openNonce > 0) setOpen(true);
  }, [openNonce]);
  if (!gameInstructionsHasContent(instructions ?? undefined)) return null;
  const ins = instructions!;
  const body = localizedInstructionsBody(ins, lang);
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-5 animate-fade-up">
          <EscapeKey onEscape={() => setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-2xl bg-app-card border border-glass-border shadow-task-card overflow-hidden">
            {instructionsHasVideo(ins)
              ? <InstructionsVideo instructions={ins} />
              : instructionsImageUrl(ins) && <img src={instructionsImageUrl(ins)!} alt="" className="w-full max-h-48 object-cover" />}
            <div className="p-5 space-y-3">
              <h2 id={titleId} className="text-lg font-bold text-zinc-100" dir="auto">{ins.title ?? t.play.howToPlayTitle}</h2>
              {body && <p className="text-sm text-zinc-300 whitespace-pre-line" dir="auto">{body}</p>}
              <Button autoFocus onClick={() => setOpen(false)} className="w-full">{t.play.howToPlayClose}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// Team↔HQ chat state, lifted out of the panel (change: play-card-simplification).
// The drawer badges unread chat while CLOSED, so the count has to live above the
// panel that shows the thread — otherwise the only way to discover a message from
// the organizer is to go looking for it, which is the failure the badge exists to
// prevent. The unread decision is still the shared, unit-tested
// countUnreadChatMessages (ID-anchored, own messages excluded).
function useTeamChat(ctx: Session, teamId: string, viewing: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [seen, setSeen] = useState(() => loadChatSeen(ctx.runId, teamId));
  const myUid = uid();

  useEffect(() => {
    // No team id yet (a session saved before shared devices, mid-restore): do not
    // build a path out of an empty segment — just stay silent until it arrives.
    if (!teamId) return;
    const ref = doc(db, FIRESTORE_PATHS.runChat(ctx.ownerUid, ctx.gameId, ctx.runId, teamId));
    return onSnapshot(ref, (snap) => {
      setMessages((snap.data() as { messages?: ChatMessage[] } | undefined)?.messages ?? []);
    }, () => setMessages([]));
  }, [ctx.ownerUid, ctx.gameId, ctx.runId, teamId]);

  const unreadCount = countUnreadChatMessages(messages, seen, myUid);

  // jaffa-race-fixes: a new message from the organizers plays once, unless the chat is on screen.
  const openedAt = useRef(Date.now());
  const cued = useRef<Set<string>>(new Set());
  useEffect(() => {
    const ids = newMessageIds(
      messages.map((m) => ({ id: m.id, createdAt: m.at, mine: chatMessageSide(m, myUid) !== 'hq' })),
      { sinceMs: openedAt.current, seen: cued.current },
    );
    for (const id of ids) cued.current.add(id);
    if (ids.length > 0 && !viewing) feedback('alert');
  }, [messages, myUid, viewing]);

  // Mirrors the original ChatSection exactly (change: play-card-simplification
  // regression catch): while the thread is actually being VIEWED — the chat tab
  // is the drawer's open tab — keep the seen marker in step with EVERY arriving
  // message, not just the one at the moment the tab opened. Without this, a
  // message that lands while the player is looking straight at it would still
  // read as unread the instant the drawer closes, because `seen` would have been
  // synced once, at open, and never again for the rest of the visit.
  useEffect(() => {
    if (!viewing || !teamId || unreadCount === 0) return;
    const marker = chatSeenMarker(messages);
    saveChatSeen(ctx.runId, teamId, marker);
    setSeen(marker);
  }, [viewing, unreadCount, messages, ctx.runId, teamId]);

  return { unreadCount, messages };
}

// ONE drawer in place of six always-mounted sections (change:
// play-card-simplification). Which tabs exist, and which opens first, is
// `planMoreDrawer` — pure and tested. This renders it and owns only the open/active
// UI state.
//
// Closed by default: during a race the mission is the screen, and everything in
// here is something you go looking for. The badge is what keeps that honest.
function MoreDrawer({ plan, renderTab, onActiveTabChange, openRequest, docked = false }: {
  plan: ReturnType<typeof planMoreDrawer>;
  /** Computer (issue 47): always open, no toggle, never scrolls the page into view. */
  docked?: boolean;
  /** Open the drawer on this tab and bring it into view. A new nonce re-opens. */
  openRequest?: { tab: DrawerTabId; nonce: number } | null;
  renderTab: (id: DrawerTabId) => ReactNode;
  /**
   * Fires with the tab actually ON SCREEN (drawer open + that tab active), or
   * `null` the instant neither is true. `null` matters as much as any id: it is
   * what lets the caller know viewing has STOPPED (change:
   * play-card-simplification), e.g. so the chat hook stops re-marking messages
   * seen the moment the drawer closes.
   */
  onActiveTabChange?: (id: DrawerTabId | null) => void;
}) {
  const { t } = useT();
  const [openState, setOpen] = useState(false);
  const open = docked || openState;
  const [picked, setPicked] = useState<DrawerTabId | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!openRequest) return;
    setPicked(openRequest.tab);
    setOpen(true);
    if (!docked) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [openRequest, docked]);
  // Opening it by its own button brings it into view too (overnight 2026-09-29): on a 375x667 phone
  // the chat opened with its input at y=632-676, cut by the bottom of the screen, inside a mission
  // area that scrolls on its own and gave no sign that there was more below.
  useEffect(() => {
    if (open && !docked) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [open, docked]);

  const label: Record<DrawerTabId, string> = {
    board: t.more.board, feed: t.more.feed, chat: t.more.chat,
    trackables: t.more.trackables, zones: t.more.zones, devices: t.more.devices,
  };

  // The tab a player picked can VANISH mid-race (the last collectible is taken,
  // a run ends its territory phase). Derive the active tab every render instead of
  // trusting stored state, so the drawer can never point at a tab that is gone.
  const active: DrawerTabId | null =
    picked && plan.tabs.some((x) => x.id === picked) ? picked : plan.defaultTab;

  useEffect(() => {
    onActiveTabChange?.(open ? active : null);
  }, [open, active, onActiveTabChange]);

  if (plan.empty) return null;

  return (
    <div className="mt-1" ref={rootRef}>
      {!docked && <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-testid="more-drawer-toggle"
        className="w-full inline-flex items-center justify-between gap-2 min-h-[48px] px-4 rounded-xl bg-app-card border border-glass-border text-sm font-semibold text-zinc-200"
      >
        <span className="inline-flex items-center gap-2">
          {/* player-simplify D: the closed drawer names what is inside when HQ chat is in it, so a
              stuck team finds the way to HQ without opening "more" on a hunch. */}
          {plan.tabs.some((x) => x.id === 'chat') ? t.more.toggleWithChat : t.more.toggle}
          {plan.totalBadge > 0 && (
            // The number alone is meaningless to a screen reader sitting next to
            // "עוד" — aria-label supplies the sentence the visible digit implies.
            <span data-testid="more-drawer-badge" aria-label={t.more.unread({ n: plan.totalBadge })}
              className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-ink-fire text-white text-[13px] font-bold">
              {plan.totalBadge}
            </span>
          )}
        </span>
        <Icon name="chevronDown" data-testid="more-drawer-chevron"
          className={open ? 'w-5 h-5 text-zinc-400 rotate-180 transition-transform duration-200 motion-reduce:transition-none' : 'w-5 h-5 text-zinc-400 transition-transform duration-200 motion-reduce:transition-none'} />
      </button>}

      {open && (
        <div className="mt-2" data-testid="more-drawer-body">
          {plan.tabs.length > 1 && (
            <div role="tablist" aria-label={t.more.tabsAria}
              className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1">
              {plan.tabs.map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active === tab.id}
                  onClick={() => setPicked(tab.id)}
                  data-testid={`more-tab-${tab.id}`}
                  className={`shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                    active === tab.id
                      ? 'bg-rp-fire/15 border-rp-fire/40 text-ink-fire'
                      : 'bg-app-card border-glass-border text-zinc-400'
                  }`}
                >
                  {label[tab.id]}
                  {tab.badge > 0 && (
                    <span aria-label={t.more.unread({ n: tab.badge })}
                      className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-ink-fire text-white text-[12px] font-bold">
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {active && <div data-testid={`more-panel-${active}`}>{renderTab(active)}</div>}
        </div>
      )}
    </div>
  );
}

// Trackable collectibles (change: trackable-collectibles): the run's items with their
// holder status; the controller can pick up an unheld item or drop one it carries.
// The list is now OWNED by PlayScreen (change: play-card-simplification) so the
// drawer can decide whether a collectibles tab should exist at all. This renders
// what it is given and asks the owner to refetch after an action.
function TrackablesPanel({ ctx, items, myTeamId, isController, onChanged }: {
  ctx: Session; items: Trackable[]; myTeamId: string; isController: boolean; onChanged: () => void;
}) {
  const { t } = useT();
  const load = onChanged;

  // Per-row failure copy (change: play-no-silent-failures): this used to be an
  // empty catch, so a rejected pick up looked exactly like nothing happening.
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function act(tr: Trackable, action: 'pickup' | 'drop') {
    setErrors((e) => ({ ...e, [tr.id]: '' }));
    try {
      const args = { ownerUid: ctx.ownerUid, gameId: ctx.gameId, runId: ctx.runId, trackableId: tr.id };
      if (action === 'pickup') await pickUpTrackable(args); else await dropTrackable(args);
      await load();
    } catch {
      setErrors((e) => ({ ...e, [tr.id]: t.play.actionFailed }));
    }
  }
  // Keyed in-flight guard (change: wave-b/async-action-guard): a double-tapped
  // "pick up" fired pickUpTrackable twice; different trackables stay independent.
  const actAction = useAsyncAction<[Trackable, 'pickup' | 'drop'], void>(act, (tr) => tr.id);

  if (!items || items.length === 0) return null;
  return (
    <div className="rounded-xl bg-app-card border border-glass-border p-3">
      <div className="text-sm font-bold text-zinc-100 mb-2 flex items-center gap-1.5"><Icon name="backpack" className="w-4 h-4 shrink-0" />{t.trackables.title}</div>
      <div className="space-y-2">
        {items.map((tr) => {
          const mine = tr.currentHolderTeamId === myTeamId;
          const held = !!tr.currentHolderTeamId;
          return (
            <div key={tr.id}>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm text-zinc-200" dir="auto">
                {tr.name}
                {mine ? ` · ${t.trackables.carrying}` : held ? ` · ${t.trackables.held}` : ''}
              </span>
              {isController && (mine ? (
                <button disabled={actAction.isBusy(tr.id)} onClick={() => void actAction.run(tr, 'drop')}
                  className="inline-flex items-center justify-center min-h-[44px] text-xs font-bold px-4 py-2 rounded-full border border-glass-border text-zinc-200 disabled:opacity-40">
                  {t.trackables.drop}
                </button>
              ) : !held && (
                <button disabled={actAction.isBusy(tr.id)} onClick={() => void actAction.run(tr, 'pickup')}
                  className="inline-flex items-center justify-center min-h-[44px] text-xs font-bold px-4 py-2 rounded-full bg-accent/15 text-ink-fire border border-accent/30 disabled:opacity-40">
                  {t.trackables.pickUp}
                </button>
              ))}
            </div>
            {errors[tr.id] && (
              <p role="status" aria-live="polite" className="mt-1 text-xs font-medium text-ink-alert">{errors[tr.id]}</p>
            )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Territory capture (change: territory-capture): the run's zones with their current
// owner; a controller standing inside a zone can capture (or flip) it for bonus points.
function ZonesPanel({ zones, ctx, myTeamId, isController, me, onCaptured }: { zones: CaptureZone[]; ctx: Session; myTeamId: string; isController: boolean; me: { lat: number; lng: number } | null; onCaptured: () => void }) {
  const { t } = useT();
  // Per-row failure copy (change: play-no-silent-failures): capturing AWARDS
  // POINTS, and both the no-GPS path and the rejection path used to be silent.
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function capture(z: CaptureZone) {
    setErrors((e) => ({ ...e, [z.id]: '' }));
    if (!me) { setErrors((e) => ({ ...e, [z.id]: t.play.locationNotReady })); return; }
    try {
      await captureZone({ ownerUid: ctx.ownerUid, gameId: ctx.gameId, runId: ctx.runId, zoneId: z.id, lat: me.lat, lng: me.lng });
      onCaptured(); // refresh both the map circles and this list
    } catch {
      setErrors((e) => ({ ...e, [z.id]: t.play.actionFailed }));
    }
  }
  // Keyed in-flight guard (change: wave-b/async-action-guard): captureZone awards
  // points, so a double-tapped capture was a real double-award window.
  const captureAction = useAsyncAction(capture, (z: CaptureZone) => z.id);

  if (!zones || zones.length === 0) return null;
  return (
    <div className="rounded-xl bg-app-card border border-glass-border p-3">
      <div className="text-sm font-bold text-zinc-100 mb-2 flex items-center gap-1.5"><Icon name="flag" className="w-4 h-4 shrink-0" />{t.zones.title}</div>
      <div className="space-y-2">
        {zones.map((z) => {
          const mine = z.ownerTeamId === myTeamId;
          return (
            <div key={z.id}>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm text-zinc-200" dir="auto">
                {z.title}
                <span className="text-zinc-500"> · {z.ownerTeamId ? (mine ? t.zones.yours : t.zones.heldBy({ name: z.ownerTeamName ?? '' })) : t.zones.open}</span>
              </span>
              {isController && !mine && (
                /* No longer disabled on a missing fix: a greyed button with no
                   reason is the dead end the audit found. Tapping now explains
                   that GPS has not settled yet, and calls nothing. */
                <button disabled={captureAction.isBusy(z.id)} onClick={() => void captureAction.run(z)}
                  className="inline-flex items-center justify-center min-h-[44px] text-xs font-bold px-4 py-2 rounded-full bg-rp-fire/15 text-ink-fire border border-rp-fire/30 disabled:opacity-40">
                  {t.zones.capture}
                </button>
              )}
            </div>
            {errors[z.id] && (
              <p role="status" aria-live="polite" className="mt-1 text-xs font-medium text-ink-alert">{errors[z.id]}</p>
            )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Unlockable tasks (change: unlockable-tasks): the active stage's still-LOCKED
// tasks, shown under the runner so the chain is visible ("solve the cipher,
// THEN the vault opens"). Locked-ness is computed with the SAME shared
// isUnlocked used by the server routing + completion guard — display only, the
// server independently refuses locked completions.
//
// play-task-gating (wave D): this list is now normally EMPTY by design. The
// product decision is that a player only receives the task routing assigned them
// (plus the ones they finished), so an unassigned/locked task is absent from the
// payload entirely and there is nothing to look up. The component is kept — it
// renders null harmlessly and stays correct for any legacy/completed content —
// but do not "fix" it by re-shipping locked tasks to the client.
function LockedTasksList({ stage, state }: { stage: RunStageRecord; state: MyTeamState }) {
  const { t } = useT();
  // skip-keeps-the-stage: the SAME satisfied-id rule the server gates with (completed +
  // operator-skipped), so a mission an organizer opened by skipping its prerequisite is not
  // shown as locked, and its "after X" line does not name the skipped mission.
  const completedIds = gateSatisfiedTaskIds(state.team.stages);
  const locked = stage.tasks
    .filter((rec) => rec.status === 'unassigned')
    .map((rec) => state.activeStageTasks.find((c) => c.id === rec.taskId))
    .filter((c) => !!c && !isUnlocked(c, completedIds));
  if (locked.length === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      {locked.map((c) => {
        const names = (c!.unlockAfterTaskIds ?? [])
          .filter((id) => !completedIds.includes(id))
          .map((id) => state.activeStageTasks.find((x) => x.id === id)?.title)
          .filter((n): n is string => !!n)
          .join(', ');
        return (
          <div key={c!.id} dir="auto" className="rounded-lg bg-app-raised border border-glass-border px-3 py-2">
            <div className="flex items-center gap-2 text-sm text-zinc-300">
              <Icon name="lock" className="w-4 h-4" />
              <span className="font-medium truncate">{c!.title}</span>
              <span className="ms-auto text-[12px] uppercase tracking-wide text-zinc-500 shrink-0">{t.play.lockedTaskLabel}</span>
            </div>
            {names && <p className="text-xs text-zinc-500 mt-0.5">{t.play.lockedCompleteFirst({ names })}</p>}
          </div>
        );
      })}
    </div>
  );
}

// Guard a skewed device clock from misdriving the scheduled-drop countdown
// (CLAUDE.md: never count an absolute deadline against the phone's clock). The
// payload carries no server `now`, so we defend client-side only: cap the DISPLAYED
// remaining so a clock running far behind the server can't show an absurd multi-day
// wait, and hide the card entirely once the release moment passes — the server's
// advanceTeamStateOnPoll is the real authority and the next poll clears
// nextStageReleaseAt, so a slow phone clock can no longer pin a stale card up.
const MAX_STAGE_DROP_COUNTDOWN_MS = 24 * 60 * 60 * 1000;

function StageDropCountdown({ releaseAt, onOpen }: { releaseAt: number; onOpen: () => void }) {
  const { t } = useT();
  const [remainingMs, setRemainingMs] = useState(() => releaseAt - Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      const left = releaseAt - Date.now();
      setRemainingMs(left);
      if (left <= 0) { clearInterval(id); onOpen(); }
    }, 1000);
    return () => clearInterval(id);
  }, [releaseAt, onOpen]);

  // Past the release instant → stop rendering; don't leave a stuck 00:00 card up.
  if (remainingMs <= 0) return null;
  const shownMs = Math.min(remainingMs, MAX_STAGE_DROP_COUNTDOWN_MS);
  const total = Math.max(0, Math.floor(shownMs / 1000));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = hh > 0 ? `${hh}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;

  return (
    <div dir="auto" className="mt-8 mx-auto max-w-xs text-center rounded-2xl bg-app-card border border-glass-border px-6 py-8 shadow-task-card">
      <div className="mb-3 flex justify-center text-ink-amber"><Icon name="hourglass" className="w-10 h-10" /></div>
      <p className="text-sm text-zinc-400 mb-2">{t.play.nextDropTitle}</p>
      {/* Keyed on the clock so each second remounts the digits and they tick with a small pop. */}
      <p key={clock} data-testid="stage-drop-clock" className="text-3xl font-bold tabular-nums text-ink-fire animate-tick-pop motion-reduce:animate-none">{clock}</p>
      <p className="mt-3 text-xs text-zinc-500">{t.play.nextDropHint}</p>
    </div>
  );
}

// player-simplify A: the in-run header keeps only the name, the score, SOS and this menu. The rare
// actions (call the organizer, the team's phones, how to play, share progress) live here, the call
// first because it is the one a stuck team reaches for.
type MenuPhones = { count: number; invite?: boolean; onOpen: () => void };
type MenuCall = { label: string; phone: string };
function LeaveMenu({ onLeave, callContact, phones, onHowToPlay, onShare, sharing }: {
  onLeave: () => void;
  callContact?: MenuCall;
  phones?: MenuPhones;
  onHowToPlay?: () => void;
  onShare?: () => void; sharing?: boolean;
}) {
  const { t, lang } = useT();
  // player-ux-night-1227: the sound switch was only on the join screen, so a phone that had to be
  // quiet (or wanted the cues back) had no way once the race was on.
  const [sound, setSound] = useState(() => loadSound());
  const callHref = callContact ? toTelHref(callContact.phone) : null;
  const itemBase = 'flex w-full items-center gap-2 min-h-[44px] rounded-lg px-3 text-start text-sm font-semibold hover:bg-app-raised disabled:opacity-50';
  const item = `${itemBase} text-zinc-200`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className="relative -me-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t.play.menu} aria-expanded={open} aria-haspopup="menu"
        data-testid="play-menu"
        className="relative inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-xl leading-none text-zinc-400">⋯
        {/* add-friends-first: phones are still missing. The invite moved into this menu, so the
            menu carries the same nudge as a dot (the item inside names it). */}
        {phones?.invite && <span aria-hidden="true" data-testid="play-menu-dot" className="absolute top-2 end-1.5 w-2.5 h-2.5 rounded-full bg-[#0F766E]" />}
      </button>
      {open && (
        <>
          <button type="button" aria-label={t.play.menuClose} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute end-0 top-full z-50 mt-1 min-w-[14rem] rounded-xl border border-glass-border bg-app-card shadow-task-card p-1">
            {/* quick-dial-and-actions: one tap to call the organizer, when the run published a number. */}
            {callContact && callHref && (
              <a role="menuitem" href={callHref} data-testid="call-contact" onClick={() => setOpen(false)} className={item}>
                <Icon name="phone" className="w-4 h-4 shrink-0" />
                <span dir="auto">{t.play.callContact({ label: callContact.label })}</span>
              </a>
            )}
            {/* team-phones-simple D6: the team's phones, one tap from the devices panel. */}
            {phones && (
              <button type="button" role="menuitem" data-testid={phones.invite ? 'phones-invite-chip' : 'phones-chip'}
                aria-label={phones.invite ? t.devices.phonesInviteAria({ n: phones.count }) : t.devices.phonesChipAria({ n: phones.count })}
                onClick={() => { setOpen(false); phones.onOpen(); }}
                className={phones.invite ? `${itemBase} text-[#0F766E]` : item}>
                <Icon name={phones.invite ? 'plus' : 'device'} className="w-4 h-4 shrink-0" />
                <span className="flex-1">{phones.invite ? t.devices.phonesInviteChip : t.devices.panelTitle}</span>
                <span className="font-mono text-zinc-400">{phones.count}</span>
              </button>
            )}
            {onHowToPlay && (
              <button type="button" role="menuitem" data-testid="how-to-play" onClick={() => { setOpen(false); onHowToPlay(); }} className={item}>
                <Icon name="book" className="w-4 h-4 shrink-0" />
                <span>{t.play.howToPlay}</span>
              </button>
            )}
            {onShare && (
              <button type="button" role="menuitem" data-testid="share-progress" disabled={sharing}
                onClick={() => { setOpen(false); onShare(); }} className={item}>
                <Icon name="share" className="w-4 h-4 shrink-0" />
                <span>{t.play.shareProgress}</span>
              </button>
            )}
            <button type="button" role="menuitemcheckbox" aria-checked={sound} data-testid="menu-sound"
              onClick={() => { const next = !sound; setSound(next); saveSound(next); if (next) unlockAudio(); }} className={item}>
              <Icon name={sound ? 'speaker' : 'speakerOff'} className="w-4 h-4 shrink-0" />
              <span>{sound ? t.common.soundOn : t.common.soundOff}</span>
            </button>
            {/* change: return-to-game. A link to a NEW tab, so searching never navigates the game's
                own tab away (at the 14.10 race people did, and could not find their way back). A
                link rather than window.open: no popup blocker refuses a user's own tap on it. */}
            <a role="menuitem" data-testid="web-search" href={webSearchHref(lang)} target="_blank" rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 min-h-[44px] rounded-lg px-3 text-start text-sm font-semibold text-zinc-200 hover:bg-app-raised">
              <Icon name="search" className="w-4 h-4 shrink-0" />
              <span>{t.play.webSearch}</span>
            </a>
            <button type="button" role="menuitem" data-testid="leave-game"
              onClick={() => { setOpen(false); onLeave(); }}
              className="w-full min-h-[44px] rounded-lg px-3 text-start text-sm font-semibold text-ink-alert hover:bg-app-raised">
              {t.play.leaveOnThisPhone}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Header({
  game, score, accent, onLeave, powerUpArmed, timeOnly, startedAt, hold, clockFrozenAtMs, onSos, sosBusy,
  isTestDrive, streak = 0, streakMilestone, progress, howToPlay, onShare, sharing, phones, callContact, hideScore = false, teamNumber = null,
}: {
  /** The number the organizers know this team by (change: jaffa-race-fixes). Null before play starts. */
  teamNumber?: number | null;
  game: MyTeamState['game']; score: number; accent: string; onLeave: () => void; powerUpArmed?: boolean;
  // time_only runs are ranked purely by time and never award points, so the
  // in-run "score" is a permanent 0 that misreads as a total — show a live
  // elapsed clock instead (mirrors the finish/TV/public boards).
  timeOnly?: boolean; startedAt?: string;
  // The team's hold state, so the race clock subtracts finished holds and stands still during one.
  hold?: ClockStops;
  /** The race clock stands still from this instant: the finishing mission was sent (issue 46). */
  clockFrozenAtMs?: number | null;
  // Always-reachable SOS entry point (active-race branch only). Drives the same
  // shared sosAction as the bottom SOS button, so sosBusy loads/disables both.
  onSos?: () => void; sosBusy?: boolean;
  // Everything below folded UP into this strip (change: play-card-simplification).
  // Each was its own full-width row above the map; together they cost the player a
  // scroll to reach their own mission.
  isTestDrive?: boolean;
  streak?: number; streakMilestone?: number | null;
  progress?: ReactNode;
  // The game's how-to-play primer. Its dialog is mounted here (outside the menu, which closes on
  // tap); the menu only opens it.
  howToPlay?: { instructions?: GameInstructions | null; lang: 'he' | 'en'; seenKey?: string | null };
  /** player-simplify B: the lobby shows no score (nobody has scored before the start). */
  hideScore?: boolean;
  onShare?: () => void; sharing?: boolean;
  // team-phones-simple D6: how many phones the team has, one tap from the devices
  // panel. Omitted for a solo game with a single phone.
  // add-friends-first: `invite` turns the grey count into a coloured "+ phone" pill while phones are missing.
  phones?: { count: number; invite?: boolean; onOpen: () => void };
  // quick-dial-and-actions: one tap to call the organizer, when the run published a number.
  callContact?: { label: string; phone: string };
}) {
  const { t } = useT();
  // Test mode (change: test-mode-hidden-scoring): no score, no streak, no power-up
  // chip — every one of them is a scoring signal. Read off the game rather than
  // threaded as a prop, so a caller cannot forget to pass it. The server has
  // already stripped these values, so this only decides how the absence looks.
  const sealed = game.testMode === true;
  // player-ui alive pass: "+N" rises off the pill when the score goes up. The first value is a
  // baseline (scoreGain(null, …) = 0), so a reload never floats; sealed runs never float.
  const prevScore = useRef<number | null>(null);
  const [gain, setGain] = useState<{ n: number; id: number } | null>(null);
  useEffect(() => {
    const n = scoreGain(prevScore.current, score, sealed);
    if (typeof score === 'number' && Number.isFinite(score)) prevScore.current = score;
    if (n !== 0) setGain((g) => ({ n, id: (g?.id ?? 0) + 1 }));
  }, [score, sealed]);
  useEffect(() => {
    if (!gain) return undefined;
    const id = window.setTimeout(() => setGain(null), SCORE_FLOAT_MS);
    return () => window.clearTimeout(id);
  }, [gain]);
  const [howToNonce, setHowToNonce] = useState(0);
  const hasHowTo = !!howToPlay && gameInstructionsHasContent(howToPlay.instructions ?? undefined);
  return (
    <div className="mb-3 [@media(max-height:640px)]:mb-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div dir="auto" className="font-brand font-extrabold text-lg truncate [@media(max-height:640px)]:sr-only" style={{ color: accent }}>
            {game.branding?.name ?? game.title}
          </div>
          <div className="text-xs text-zinc-500 flex items-center gap-2 flex-wrap">
            {teamNumber !== null && (
              <span data-testid="team-number" className="inline-flex items-center rounded-full bg-app-raised border border-glass-border px-2 py-0.5 text-[13px] font-bold text-zinc-200">
                {t.play.teamNumber({ n: teamNumber })}
              </span>
            )}
            {sealed
              ? <span data-testid="test-mode-chip">{t.play.testModeChip}</span>
              : hideScore
                ? null
              : timeOnly
                ? <span aria-label={t.board.elapsed} className="inline-flex items-center gap-1"><Icon name="stopwatch" className="w-4 h-4" /><ElapsedClock startedAt={startedAt} hold={hold} frozenAtMs={clockFrozenAtMs} /></span>
                : (
                  // player-ui-colour: the score is a gold coin pill, the one number a team keeps checking.
                  // The label is the pill's accessible NAME, not a visually hidden 1px text node (uxcheck
                  // read that node as clipped text at 375px; overnight UX 15.12). role=status keeps the
                  // score a polite live region, as the inner span used to be.
                  <span data-testid="score-pill" role="status" aria-label={`${t.play.score}: ${score}`} className={gain
                    ? 'relative inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] border border-[#F59E0B]/50 px-2 py-0.5 text-base font-bold text-[#92400E] animate-answer-pop motion-reduce:animate-none'
                    : 'relative inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] border border-[#F59E0B]/50 px-2 py-0.5 text-base font-bold text-[#92400E]'}>
                    <Icon name="star" className="w-4 h-4 text-[#D97706]" />
                    <span className="font-mono tabular-nums">{score}</span>
                    {gain && (
                      <span key={gain.id} aria-hidden="true" data-testid="score-gain"
                        dir="ltr" className={gain.n > 0
                          ? 'pointer-events-none inline-block whitespace-nowrap text-sm font-black text-[#15803D] tabular-nums animate-float-up motion-reduce:animate-none'
                          : 'pointer-events-none inline-block whitespace-nowrap text-sm font-black text-[#B91C1C] tabular-nums animate-float-up motion-reduce:animate-none'}>
                        {gain.n > 0 ? `+${gain.n}` : `−${-gain.n}`}
                      </span>
                    )}
                  </span>
                )}
            {!sealed && streak >= 2 && (
              <span
                key={streakMilestone ?? streak}
                data-testid="streak-chip"
                className={`inline-flex items-center rounded-full bg-rp-fire/15 border border-rp-fire/30 px-2 py-0.5 text-[13px] font-bold text-ink-fire ${streakMilestone ? 'animate-score-pop motion-reduce:animate-none' : ''}`}
              >
                {t.play.streak({ n: streak })}
              </span>
            )}
            {!sealed && powerUpArmed && (
              <span className="inline-flex items-center rounded-full bg-accent/15 border border-accent/40 px-2 py-0.5 text-[13px] font-bold text-ink-fire">
                {t.play.powerUpArmedChip}
              </span>
            )}
            {isTestDrive && (
              <span data-testid="test-run-chip"
                className="inline-flex items-center rounded-full bg-app-raised border border-rp-amber/40 px-2 py-0.5 text-[13px] font-bold text-ink-amber">
                <Icon name="flask" className="w-4 h-4 inline-block align-text-bottom" /> {t.play.testRunBanner}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onSos && (
            <button type="button" onClick={onSos} aria-label={t.play.sosAria} disabled={sosBusy}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-bold text-ink-alert border border-rp-alert/40 disabled:opacity-50">
              SOS
            </button>
          )}
          {/* play-screen-no-scroll (field report 2026-09-27): a bare ✕ read as "close this", and
              players could not tell whether it left the mission, the game or the app. Leaving is
              now a labelled item in a menu, with the same confirm as before. */}
          <LeaveMenu onLeave={onLeave} callContact={callContact} phones={phones}
            onHowToPlay={hasHowTo ? () => setHowToNonce((n) => n + 1) : undefined}
            onShare={onShare} sharing={sharing} />
        </div>
      </div>
      {progress && <div className="mt-2 [@media(max-height:640px)]:mt-1">{progress}</div>}
      {howToPlay && <HowToPlayDialog {...howToPlay} openNonce={howToNonce} />}
    </div>
  );
}

// The progress line: a counter and a bar, on ONE row (change: test-mode-game-feel).
//
// A milestone beat takes over the COUNTER for a few seconds instead of arriving as
// its own banner. That was deliberate: this screen already stacks header, live-ops,
// alerts, map and mission on a phone, and a past playtest buried the mission under
// exactly that kind of status row. Two floating pills (power-up, reconnecting) also
// already share the top of the screen, so a third would have had to dodge them.
// Reusing the line progress already owns costs no space, shifts no layout and can
// collide with nothing — and it puts the beat where the player is already looking to
// see how far along they are.
//
// The copy is kept about as wide as the counter it replaces so the bar beside it
// doesn't visibly resize for the three seconds the beat is up.
function MissionProgressRow({ progress, beat, accent, closeRace = null }: {
  progress: MissionProgress; beat: Milestone | null; accent: string;
  /** The quiet close race line (lib/closeRace.ts). Like a beat, it takes over this row for a few
   *  seconds instead of adding one: no new row, no layout shift. A milestone beat wins. */
  closeRace?: CloseRaceLine | null;
}) {
  const { t } = useT();
  const beatLabel: Record<Milestone, string> = {
    quarter: t.play.milestoneQuarter,
    half: t.play.milestoneHalf,
    threeQuarters: t.play.milestoneThreeQuarters,
    lastFive: t.play.milestoneLastFive,
  };
  const left = missionsLeft(progress);
  if (!beat && closeRace) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <span role="status" data-testid="close-race-line" data-kind={closeRace.kind}
          className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-[13px] font-semibold text-zinc-200 animate-answer-pop motion-reduce:animate-none">
          <Icon name={closeRace.kind === 'ahead' ? 'trophy' : 'flag'} className="w-4 h-4 shrink-0 text-ink-fire" />
          <span dir="auto" className="truncate">
            {closeRace.kind === 'ahead'
              ? t.liveOps.closeRaceAhead({ name: closeRace.teamName, n: closeRace.gap })
              : t.liveOps.closeRaceBehind({ name: closeRace.teamName, n: closeRace.gap })}
          </span>
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {beat ? (
        <span
          key={beat}
          role="status"
          data-testid="milestone-beat"
          className="text-[13px] font-bold shrink-0 animate-answer-pop motion-reduce:animate-none"
          style={{ color: accent }}
        >
          {beatLabel[beat]}
        </span>
      ) : (
        <span data-testid="mission-counter" className={`text-[13px] tabular-nums shrink-0 ${left.kind === 'last' ? 'font-bold' : 'text-zinc-500'}`}
          style={left.kind === 'last' ? { color: accent } : undefined}>
          {/* overnight-ux P2, goal gradient: count what is LEFT; the last one says so. */}
          {left.kind === 'left' ? t.play.missionsLeft({ n: left.n })
            : left.kind === 'last' ? t.play.missionLast
              : t.play.missionCounter({ current: progress.current, total: progress.total })}
        </span>
      )}
      <Icon name="finish" className="order-last w-4 h-4 shrink-0 text-ink-fire" />
      <div className="flex-1 min-w-0">
        <Progress done={progress.done} total={progress.total}
          label={t.play.missionProgressLabel({ done: progress.done, total: progress.total })} />
      </div>
    </div>
  );
}

/** What stops the race clock: a staff hold, and waiting for a full station (station-wait-clock). */
type ClockStops = { held?: boolean; heldAt?: string; heldMs?: number; stationWaitSince?: string; stationWaitMs?: number; stages?: { tasks: { excludedMs?: number }[] }[] };

// A live m:ss elapsed clock for time_only runs, ticking on its own so only this
// node re-renders each second (not the whole header/screen). Before the race is
// stamped (startedAt absent) it reads 0:00.
function ElapsedClock({ startedAt, hold, frozenAtMs }: { startedAt?: string; hold?: ClockStops; frozenAtMs?: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  // A hold stops this clock and finished holds are not counted (Ahiya, 2026-10-06): the same rule
  // the standings use, so the clock a player watches agrees with the time they are ranked on.
  // Issue 46: the finishing mission was sent, so the clock stops at the tap, not at the reply.
  const sec = raceElapsedMs({ startedAt, ...hold }, typeof frozenAtMs === 'number' ? Math.min(now, frozenAtMs) : now) / 1000;
  return <span className="text-ink-fire font-mono">{formatDuration(sec)}</span>;
}

// Acknowledges the mid-run brag share. Deliberately the LOWEST-priority overlay:
// the player initiated it a moment ago, so it must never sit above an offline
// banner or a reconnect pill. 'copied' is the honest "that channel failed, here
// is the link instead" — the case the old silent handler could not express.
function ShareNoteToast({ note }: { note: 'ok' | 'copied' | null }) {
  const { t } = useT();
  if (!note) return null;
  return (
    <TopOverlay kind="share">
      <div role="status" aria-live="polite"
        className={`max-w-[calc(100%-2rem)] rounded-full text-sm font-semibold px-4 py-2 shadow-lg ${note === 'ok' ? 'bg-ink-fire text-white' : 'bg-zinc-800/90 text-zinc-100'}`}>
        {note === 'ok' ? t.play.shareSaved : t.play.shareFailed}
      </div>
    </TopOverlay>
  );
}

// overnight-ux P10: one friendly line when the published board moves past or under this team.
// Team names are authored text, so each sits in its own dir="auto" island inside the sentence.
function RankChangeToast({ toast }: { toast: RankToast | null }) {
  const { t } = useT();
  if (!toast) return null;
  const text = toast.kind === 'passed'
    ? t.liveOps.rankPassed({ name: toast.teamName })
    : t.liveOps.rankPassedBy({ name: toast.teamName, n: toast.gap });
  return (
    <TopOverlay kind="rankChange">
      <div role="status" aria-live="polite" data-testid="rank-change-toast"
        className={`max-w-[calc(100%-2rem)] rounded-full text-sm font-bold px-4 py-2 shadow-lg inline-flex items-center gap-2 animate-score-pop motion-reduce:animate-none ${toast.kind === 'passed' ? 'bg-ink-fire text-white' : 'bg-zinc-800/90 text-zinc-100'}`}>
        <Icon name={toast.kind === 'passed' ? 'trophy' : 'flag'} className="w-4 h-4 shrink-0" />
        <span dir="auto" className="truncate">{text}</span>
      </div>
    </TopOverlay>
  );
}

// Power-ups (change: power-ups): a transient award toast at the top of the screen.
function PowerUpToast({ type }: { type: 'double_points' | 'bonus_points' | null }) {
  const { t } = useT();
  if (!type) return null;
  const text = type === 'double_points' ? t.play.powerUpDoubleToast : t.play.powerUpBonusToast;
  return (
    <TopOverlay kind="powerUp">
      <div role="status" aria-live="polite"
        className="max-w-[calc(100%-2rem)] rounded-full bg-ink-fire text-white font-bold text-sm px-4 py-2 shadow-lg animate-score-pop motion-reduce:animate-none">
        {text}
      </div>
    </TopOverlay>
  );
}
