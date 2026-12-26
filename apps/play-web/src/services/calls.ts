import { callable, rememberJoinCode } from './firebase';

// change: signup-quota-fallback. The join calls record the code they carry, so a phone past Firebase's
// sign-up quota can ask the API for a session for THAT game even when the code was typed by hand.
function withJoinCode<Req extends { code: string }, Res>(fn: (data?: Req) => Promise<Res>): (data?: Req) => Promise<Res> {
  return (data?: Req) => { rememberJoinCode(data?.code); return fn(data); };
}
import type { RunTeam, GameBranding, RunLeaderboard, LeaderboardEntry, Task, RegistrationField, GameRequirement, RunRecap, HotZone, PlayerProfile, Trackable, CaptureZone, CeremonyFeedItem, ScoringPreset, GameInstructions, AnswerCostDisplay, RehearsalReveal, DevicePresence, MissionPin, RouteBlockers, WaivableKind } from '@rushpoint/shared';

// Cross-run player profile (change: player-profile-badges).
export const getMyProfile = callable<Record<string, never>, { profile: PlayerProfile }>('getMyProfile');

// Marketplace instant play (change: marketplace-instant-play).
export const startInstantPlay = callable<
  { gameId: string; displayName?: string },
  { ownerUid: string; gameId: string; runId: string; accessCode: string }
>('startInstantPlay');

// Trackable collectibles (change: trackable-collectibles).
type TrackableCtx = { ownerUid: string; gameId: string; runId: string };
export const getRunTrackables = callable<TrackableCtx, { trackables: Trackable[] }>('getRunTrackables');
export const pickUpTrackable  = callable<TrackableCtx & { trackableId: string; taskId?: string }, { ok: boolean; trackable: Trackable }>('pickUpTrackable');
export const dropTrackable    = callable<TrackableCtx & { trackableId: string; taskId?: string }, { ok: boolean; trackable: Trackable }>('dropTrackable');

// Territory / contested-zone capture (change: territory-capture).
export const getRunZones = callable<TrackableCtx & { code?: string }, { zones: CaptureZone[] }>('getRunZones');
export const captureZone = callable<TrackableCtx & { zoneId: string; lat: number; lng: number }, { ok: boolean; zone: CaptureZone }>('captureZone');

export interface JoinInfo {
  context: { ownerUid: string; gameId: string; runId: string };
  title: string;
  description: string;
  mode: 'individual' | 'team';
  branding: GameBranding | null;
  registrationFields: RegistrationField[];
  runStatus: string;
  // Test-drive (rehearsal) run flag (change: test-drive-mode): play-web shows a
  // persistent "TEST RUN" banner while playing one. Absent on normal runs → false.
  isTestDrive?: boolean;
  // Accurate GPS requirement derived from task trigger modes (change:
  // fix-live-launch-demo-text). Optional until the server populates it.
  requirement?: GameRequirement;
  // "Add a phone" (team-phones-simple): present only when the link carried a device code.
  // The team's display name, or null when the code matches no team. Nothing else about it.
  deviceTeam?: { displayName: string } | null;
}
export const getJoinInfo = withJoinCode(callable<{ code: string; deviceCode?: string }, JoinInfo>('getJoinInfo'));

// Challenge-a-friend teaser: server-checked, non-scoring answer. Returns only
// whether the answer is correct — the key never reaches the client.
export const checkChallengeAnswer = callable<
  { gameId: string; taskId: string; answer: string },
  { correct: boolean }
>('checkChallengeAnswer');

export interface PublicLeaderboard {
  title: string;
  branding: GameBranding | null;
  runStatus: string;
  published: boolean;
  frozen: boolean;
  updatedAt: string | null;
  rankings: LeaderboardEntry[];
  // Ceremony mode (change: ceremony-mode): server-selected top-liked feed photos,
  // published-gated; [] for unpublished/legacy/pruned runs.
  ceremonyFeed: CeremonyFeedItem[];
  // The `time_only` preset's `score` is a meaningless placeholder (e.g. 500/0) —
  // teams are ranked by time, not points. Public/TV leaderboard surfaces should
  // hide the score column and show elapsed time instead when this is `time_only`.
  scoringPreset: ScoringPreset;
}
export const getPublicLeaderboard = callable<{ code: string }, PublicLeaderboard>('getPublicLeaderboard');

export interface RunRecapResult extends RunRecap {
  title: string;
  branding: GameBranding | null;
  runStatus: string;
  published: boolean;
}
export const getRunRecap = callable<{ code: string }, RunRecapResult>('getRunRecap');

export interface JoinResult {
  teamId: string; runId: string; gameId: string; ownerUid: string; alreadyJoined: boolean;
}
export const joinRun = withJoinCode(callable<
  { code: string; displayName: string; registrationData?: Record<string, unknown>; memberNames?: string[] },
  JoinResult
>('joinRun'));

// Sanitized task shape returned to participants — every answer key is stripped
// server-side (secretCode, hint text, quiz answers, numeric target, step answers).
export type SafeTask = Omit<Task, 'smart' | 'hint' | 'answers' | 'numericAnswer' | 'steps' | 'coordinates' | 'title' | 'type'> & {
  // play-task-gating: a SEALED hidden-location task (see `arrivalPending`) ships
  // as a stub with NO title and NO type — the client must render the clue card
  // and must never assume these exist. They return the moment the server
  // confirms arrival.
  title?: string;
  type?: Task['type'];
  // play-task-gating: true while a hidden-location task has not yet been
  // unsealed by `reportArrival`. Everything but the clue is absent from the
  // payload — this is not a UI-level hide.
  arrivalPending?: boolean;
  hasHint?: boolean;
  hintPenalty?: number;
  // Hint auto escalation: server-computed display flag — the paid hint is FREE
  // right now (time or wrong-attempt threshold met). The charge decision is
  // re-made server-side inside requestTaskHint, so this can never mischarge.
  hintFreeNow?: boolean;
  // Wrong-answer cost (change: wrong-answer-cost): server-computed, display-only.
  // Present only on the team's ACTIVE graded task and only when the creator set a
  // cost level, so a game authored before this change never carries it. Derived
  // from the team's own progress; it says what a wrong answer COSTS, never what
  // the answer is.
  answerCost?: AnswerCostDisplay;
  // Hidden-location tasks have their coordinates stripped server-side and carry
  // `locationHidden`; the client suppresses the pin and shows `locationClue`.
  coordinates?: Task['coordinates'];
  locationHidden?: boolean;
  // Hidden-mission search area (change: hidden-mission-search-area): the ONLY
  // locational value a SEALED hidden task carries. A grid-snapped ~445m circle
  // that is guaranteed to contain the real spot and can never be sharpened by
  // polling. Present only while `arrivalPending` is true; once the server
  // confirms arrival the exact `coordinates` come back and this is absent, so
  // the map never shows two answers for one mission. Rendered via
  // `lib/searchAreas.ts` → NavMap.
  searchArea?: { lat: number; lng: number; radiusMeters: number };
  // `hasAnswer` false ⇒ tap-to-confirm step (the creator authored no answer key).
  steps?: { id: string; prompt: string; hasAnswer?: boolean }[];
  smart?: {
    enabled: boolean;
    verificationType: 'code_verification' | 'photo_upload';
    longInstructions?: string;
    codeInputLabel?: string;
    hasCode?: boolean;
    autoApprove?: boolean;
    // audio-tasks / video-submission-task: on a photo task, capture an audio or
    // video clip instead of a photo.
    captureKind?: 'photo' | 'audio' | 'video';
    // The video mission's clip-length range. Participant-visible by necessity —
    // the recorder cannot enforce a limit it cannot see. Resolved through the
    // shared resolveVideoDuration() so a garbage value can never break a recorder.
    videoMinSeconds?: number;
    videoMaxSeconds?: number;
    // camera-switch: 'front' = a selfie mission, the camera opens facing the players.
    preferredCamera?: 'front';
    stationCoords?: { lat: number; lng: number };
    // How many wrong answers this task allows before submitTaskAnswer refuses
    // with 'resource-exhausted'. Already shipped by sanitizeTaskForParticipant;
    // the client needs it so a single mis-tap can't silently spend one
    // (change: play-touch-rtl-a11y).
    attemptLimit?: number;
  };
};

export interface StoryBeatSafe { title?: string; body?: string; bodyHe?: string; imageUrl?: string }
export interface StageNarrative {
  stageId: string;
  order: number;
  title: string;
  status: 'active' | 'completed';
  narrative: { intro?: StoryBeatSafe; outro?: StoryBeatSafe };
}

export interface MyTeamState {
  team: RunTeam;
  // Seconds since each of this team's phones last asked for the state (team-phones-simple D5).
  // Server memory only: absent after a restart, which the quiet verdict reads as "not quiet".
  devicePresence?: DevicePresence[];
  /** quick-dial-and-actions: the run's numbers marked for players. */
  contacts?: { id: string; label: string; phone: string }[];
  // Why this team has not been started, or null when nothing is holding it
  // (change: held-team-visibility). A REASON only: no guardian name, contact or
  // token. Optional on the wire so a console/app talking to a backend that
  // predates it degrades to "nothing known", never to a fabricated hold.
  holdReason?: 'guardian_consent' | null;
  run: { id: string; status: string; accessCode: string; billingType: 'free' | 'credit' | 'pro'; launchedAt?: string | null; leaderboard: RunLeaderboard | null; hotZone: HotZone | null; autoApproveAllMedia?: boolean };
  // `testMode` (change: test-mode-hidden-scoring): render the sealed chrome — no
  // score header, no right/wrong feedback, no board, a neutral finish. Optional on
  // the wire so a bundle talking to a backend that predates it degrades to a normal
  // game. Presentation only: on a sealed run the server has ALREADY stripped every
  // score from this payload, so this flag decides how the absence looks, never
  // whether the data is withheld.
  game: { id: string; title: string; mode: string; scoringPreset: string; branding: GameBranding | null; stageCount: number; photoFeedEnabled?: boolean; instructions?: GameInstructions | null; testMode?: boolean; usesLocation?: boolean };
  activeStageTasks: SafeTask[];
  // Completed-mission pins (change: hidden-mission-map): the coordinates + title of
  // every mission this team has ALREADY COMPLETED, across all stages — a trail of
  // where they've been. Built server-side by construction from completed task
  // records only, so it can never carry a hidden-not-arrived / unassigned / sealed
  // task's location. The play map plots these + the client's own GPS while the
  // active mission is a still-sealed hidden target. Locationless/coordinate-less
  // completed tasks are omitted, so this can be shorter than the completed count.
  completedTaskPins: { id: string; coordinates: { lat: number; lng: number }; title: string }[];
  // located-mission-arrival: every located mission of the game, locked ones too (hidden excluded).
  // Optional: an older backend sends none and the map simply shows fewer pins.
  missionPins?: MissionPin[];
  // wave-f (next-task-regression, Bug A): ids of active-stage tasks that are
  // GENUINELY gated (release-scheduled and not yet released, or unlock-gated with
  // an unmet prerequisite) — i.e. routing cannot hand them out yet. Ids only, no
  // content. The play UI uses this to distinguish "all remaining tasks are locked"
  // from "unassigned because routing hasn't picked one yet", since wave D omits
  // non-assigned task content from `activeStageTasks`.
  lockedTaskIds?: string[];
  // Narrative chapters: intro/outro beats for stages the team has reached (active or
  // completed). The play UI shows an intro when a chapter opens, an outro when it ends.
  stageNarratives?: StageNarrative[];
  // Scheduled-release: when the team is waiting on a timed stage "drop", the ms
  // epoch it unlocks (else null) — drives the "next chapter unlocks in…" countdown.
  nextStageReleaseAt?: number | null;
  /** mission-time-limit: time this team has left on the held mission, as a duration. null = no limit. */
  activeTaskTimeLeftMs?: number | null;
  /** expiry-countdown-from-server: time until the held mission's window closes, as a duration. null = no window. */
  activeTaskExpiresInMs?: number | null;
  // Shared team devices: this caller's role on the team (controller = may
  // submit; viewer = read-only until control is transferred/claimed).
  myRole: 'controller' | 'viewer' | null;
  context: { ownerUid: string; gameId: string; runId: string };
}
export const getMyTeamState = callable<
  { ownerUid?: string; gameId?: string; runId?: string; code?: string },
  MyTeamState
>('getMyTeamState');

export type Ctx = { ownerUid: string; gameId: string; runId: string };
// run-event-log: phone diagnostics (client.* only; the server drops anything else).
export const logRunEvents = callable<
  Ctx & { events: { type: string; taskId?: string; data: Record<string, string | number | boolean | null> }[] },
  { stored: number; dropped: number }
>('logRunEvents');

// `reason` explains why routing handed back no task: 'stationsFull' (transient —
// every eligible station is at cap; wait and retry), 'allLocked' (only gated
// tasks remain), or 'none'. `already` marks an idempotent replay (WO-3).
export type NoAssignmentReason = 'stationsFull' | 'allLocked' | 'none';

// Safe-zone verdicts (`evaluateSafeZoneStatus`). `requestNextTask` reuses `reason`
// for them when it answers `outOfBounds: true`, so the two spaces are distinguished
// by that flag, never by the string. Typed as an open string on the wire because the
// server may be a version ahead; `blockedGuidance()` is the total mapping.
export type SafeZoneBlockReason =
  | 'outside' | 'low_confidence' | 'stale_fix' | 'no_fix' | 'invalid_fix'
  | 'override' | 'inside' | 'no_zone' | 'unverifiable';

export const completeTask = callable<
  Ctx & { taskId: string; lat?: number; lng?: number; accuracyMeters?: number },
  { ok: boolean; nextTaskId: string | null; already?: boolean; nextReason?: NoAssignmentReason | null }
>('completeTask');

export const requestNextTask = callable<
  Ctx & { lat?: number; lng?: number },
  {
    taskId: string | null;
    // `string & Record<never, never>` is the widen-to-string-but-keep-autocomplete
    // idiom. Spelled the long way because the usual `string & {}` trips ban-types.
    reason?: NoAssignmentReason | SafeZoneBlockReason | (string & Record<never, never>) | null;
    // Safe-zone soft-pause: the server refused to route because the team is out of
    // bounds. `metersOutside` is metres BEYOND the boundary (never the zone itself),
    // present only on a confirmed breach.
    outOfBounds?: boolean;
    metersOutside?: number | null;
  }
>('requestNextTask');

export const requestTaskHint = callable<
  Ctx & { taskId: string },
  { hint: string; penalty: number; alreadyUsed: boolean; free?: boolean }
>('requestTaskHint');

// play-task-gating: ask the server whether we have ARRIVED at a hidden-location
// task. The server re-checks GPS against the secret coordinates with the same
// rule as a check-in and latches the verdict, so a reload / GPS dropout can
// never re-seal a spot the team already found. Never returns a distance.
// flash-missions-v2: take a flash mission, do it, or give it up.
export const claimFlashMission = callable<Ctx & { flashId: string }, { ok: boolean }>('claimFlashMission');
export const releaseFlashMission = callable<Ctx & { flashId: string }, { ok: boolean }>('releaseFlashMission');
export const submitFlashMission = callable<Ctx & { flashId: string; mediaUrl?: string; posterUrl?: string }, { ok: boolean; approved: boolean }>('submitFlashMission');
// Staff app (overnight 2026-09-29): approve/reject a sent flash mission (capability `review`) and end
// one early (capability `broadcast`), the same callables the console uses.
export const reviewFlashMission = callable<Ctx & { flashId: string; teamId: string; action: 'approve' | 'reject'; retry?: boolean }, { ok: boolean; awarded: number }>('reviewFlashMission');
export const deactivateFlashMission = callable<Ctx & { flashId: string }, { ok: boolean }>('deactivateFlashMission');
export const reportArrival = callable<
  // accuracyMeters: the fix's own error radius. Without it the server reads the fix as precise and
  // cannot refuse a coarse one (overnight 2026-09-29; scripts/test-arrival-sends-accuracy.ts).
  Ctx & { taskId: string; lat?: number; lng?: number; accuracyMeters?: number },
  { arrived: boolean; reason?: string; retriable?: boolean }
>('reportArrival');

// photo-instead-of-gps (race 10.12 debrief #8): a photo from the spot for the organizer to let the team in.
export const requestArrivalByPhoto = callable<Ctx & { taskId: string; photoUrl: string }, { ok: boolean; alreadyArrived?: boolean }>('requestArrivalByPhoto');

export const submitTaskAnswer = callable<
  // quiz/numeric take `answer`; an ordering quiz takes `orderedAnswer` (the
  // player's arrangement) instead — the server rejects a mixed/missing payload.
  Ctx & { taskId: string; answer?: string; orderedAnswer?: string[]; lat?: number; lng?: number },
  {
    // Test mode (change: test-mode-hidden-scoring): OPTIONAL, because a sealed run
    // omits it entirely rather than sending a fixed value — an always-true
    // `correct` would be a false statement on the wire. Callers MUST branch on
    // `recorded` FIRST: treating an absent `correct` as falsy reads every answer
    // on a sealed run as wrong.
    correct?: boolean;
    // Present (and true) only on a sealed run: "your answer was recorded", which
    // is the entire verdict a participant gets there.
    recorded?: boolean;
    nextTaskId?: string | null;
    // Wrong-answer cost (change: wrong-answer-cost). Present on the wrong path
    // only, and only when the creator set a cost level. `penalty` is the points
    // just charged (always 0 under the time_only preset, which has no points),
    // `retryAfterMs` drives the retry countdown, and `replay` marks a duplicate
    // submission that was deliberately NOT charged.
    penalty?: number;
    // retry-lockout-clock-skew: milliseconds LEFT, computed server-side against
    // the server clock. The client turns it into a deadline on its OWN clock, so
    // a device with a wrong clock still counts down the right number of seconds.
    retryAfterMs?: number;
    // Deprecated: an ABSOLUTE server instant. Comparing it to the device clock is
    // the bug retry-lockout-clock-skew removed. Kept only as a fallback for a
    // server that has not been redeployed yet.
    cooldownUntil?: number;
    retryAfterSeconds?: number;
    attemptsUsed?: number;
    replay?: boolean;
  }
>('submitTaskAnswer');

export const submitSequenceStep = callable<
  Ctx & { taskId: string; stepIndex: number; answer?: string; lat?: number; lng?: number },
  {
    // Test mode (change: test-mode-hidden-scoring): a sealed run omits `stepCorrect`
    // and sends `recorded` instead, so callers MUST branch on `recorded` first —
    // reading an absent `stepCorrect` as falsy reports every step as wrong.
    stepCorrect?: boolean;
    recorded?: boolean;
    stepsDone: number; totalSteps: number; taskComplete: boolean;
  }
>('submitSequenceStep');

// Rehearsal control (change: test-drive-rehearsal-control). Refused with
// permission-denied unless the RUN says isTestDrive — the flag is read from the
// run document server-side, never from this request.
export const revealTaskAnswer = callable<
  Ctx & { taskId: string; stepIndex?: number },
  RehearsalReveal
>('revealTaskAnswer');

export const verifyStationCode = callable<
  Ctx & { teamId: string; taskId: string; code: string },
  { verified: boolean }
>('verifyStationCode');

export const submitStationPhoto = callable<
  // audio-tasks: contentType is optional (photo clients may omit it) and is
  // validated server-side against the task's captureKind.
  // video-upload-speed D7: posterUrl + mediaDurationSec are OMITTED when absent, never null.
  // background-media-upload D1: `mediaDeferred` with NO photoUrl asks the server to approve first;
  // `deferred: true` in the reply means it did and the file follows via attachSubmissionMedia.
  Ctx & { teamId: string; taskId: string; photoUrl?: string; mediaDeferred?: boolean; contentType?: string; posterUrl?: string; mediaDurationSec?: number; mediaHash?: string },
  // lengthHold: an auto-approved clip outside the mission's length range waits for the organizers.
  { submitted: boolean; autoApproved: boolean; deferred?: boolean; lengthHold?: 'short' | 'long' | 'unknown' }
>('submitStationPhoto');

// Not idempotent — creates a fresh auto-id alert doc each call, so a retry after
// a timeout would post a DUPLICATE SOS. Opt out of the client retry wrapper.
export const triggerSOS = callable<
  // callbackPhone: a team member's number for the organizers (sos-callback-and-authorities).
  Ctx & { lat?: number; lng?: number; message?: string; callbackPhone?: string },
  { alertId: string }
>('triggerSOS', { retry: false });

// `accuracyMeters` is the fix's own error radius (change: out-of-bounds-recovery). It
// is REPORTING, not authority: the server still decides whether a team is out of
// bounds — it just stops treating a 500 m-accuracy fix as proof of a 5 m violation.
export const updateLocation = callable<Ctx & { lat: number; lng: number; accuracyMeters?: number }, { ok: boolean }>('updateLocation');

// ── Team ↔ HQ chat (change: team-hq-chat) ──
// Participants (any attached device, no controller gating like SOS) send with just
// text — the server resolves their team and sets from:'team'. The STAFF console
// (also hosted in play-web) sends as HQ with an explicit teamId + senderName; the
// server enforces the role, so these fields are optional on the wrapper.
export const sendTeamChatMessage = callable<
  Ctx & { text: string; teamId?: string; senderName?: string },
  { messageId: string }
>('sendTeamChatMessage');

// ── Shared team devices (change: shared-team-devices) ──
// Attach this phone to an existing team via the run access code + the team's
// device join code (shown on the phones already attached).
export const joinTeamAsDevice = withJoinCode(callable<
  // replacesUid (change: rejoin-replaces-lost-phone): the identity this phone held before it lost its
  // sign-in. The server swaps it for the new one instead of adding a phone.
  { code: string; teamCode: string; memberName?: string; replacesUid?: string },
  { ownerUid: string; gameId: string; runId: string; teamId: string; role: 'controller' | 'viewer' | null; alreadyAttached: boolean; replaced?: boolean }
>('joinTeamAsDevice'));

// ── Everyone does their part (change: every-member-plays) ──
// The ONLY mutation a non-controller device may make. It records that THIS phone did
// its part of a mission; it does not complete it, score it or route anybody. The
// controller still submits - this only decides whether they are allowed to yet.
export const contributeToTask = callable<
  { ownerUid?: string; gameId?: string; runId?: string; code?: string; taskId: string },
  {
    ok: boolean; taskId: string; teamId: string;
    /** This device had already contributed; the call was a no op. */
    already: boolean;
    /** Distinct devices that have contributed so far. */
    contributors: number;
    /** How many are needed, already reduced to the devices this team actually has. */
    required: number;
    satisfied: boolean;
  }
>('contributeToTask');

export const transferController = callable<
  Ctx & { toUid: string },
  { ok: boolean; controllerUid: string }
>('transferController');

export const setTeamReady = callable<Ctx, { ok: boolean }>('setTeamReady');
export const claimController = callable<Ctx, { ok: boolean; controllerUid: string }>('claimController');

// ── Post-game feedback (change: post-game-feedback) ──
// One survey response per player; the server rejects a repeat with already:true.
export const submitRunFeedback = callable<
  Ctx & {
    ratings: Record<string, number>;
    issues?: string[];
    comment?: string;
    lang: string;
  },
  { ok: boolean; already: boolean }
>('submitRunFeedback');

// ── Live photo feed (change: live-photo-feed) ──
// One emoji reaction per uid per item; re-reacting switches the emoji.
export const reactToFeedItem = callable<
  Ctx & { itemId: string; emoji: string },
  { ok: boolean; changed: boolean; reactions: Record<string, number> }
>('reactToFeedItem');

// Staff/owner moderation: hide a feed item (listeners filter active == true).
// `restore` (change: feed-ugc-safety) reverses a hide (auto or staff) and
// disarms future auto-hiding for the item; authz is unchanged (staff/owner).
export const hideFeedItem = callable<
  Ctx & { itemId: string; restore?: boolean },
  { ok: boolean }
>('hideFeedItem');

// Any run participant (or staff/owner) reports a feed item from a closed
// reason set (change: feed-ugc-safety). Idempotent per caller's team; a
// second distinct team's report may auto-hide the item (`hidden: true`).
export const reportFeedItem = callable<
  Ctx & { itemId: string; reason: 'inappropriate' | 'harassment' | 'privacy' | 'other' },
  { ok: boolean; reportCount: number; hidden: boolean }
>('reportFeedItem');

export const staffSignIn = callable<
  // `name` is the staffer's self-declared display name (attribution only — the
  // server treats it as untrusted and it grants nothing). Omitted ⇒ the invite's name.
  // The run address is optional (staff-code-from-join-code): a code alone finds its run, and the
  // address comes back in the result.
  { ownerUid?: string; gameId?: string; runId?: string; pin: string; name?: string },
  // contacts: the run's staff-visible numbers (quick-dial-and-actions 2.5).
  {
    customToken: string; name: string; capabilities: string[]; codeId: string;
    ownerUid: string; gameId: string; runId: string;
    contacts?: { id: string; label: string; phone: string }[];
  }
>('staffSignIn');

// Re-mint this staff member's token with their code's CURRENT capabilities (staff-capabilities).
// Called when the organizer edits the code, so rule-gated reads (the live map) follow the edit.
export const refreshStaffSession = callable<
  { ownerUid: string; gameId: string; runId: string },
  { customToken: string; capabilities: string[]; contacts?: { id: string; label: string; phone: string }[] }
>('refreshStaffSession');

// ── Staff console actions ──
export const reviewStationSubmission = callable<
  Ctx & { teamId: string; taskId: string; approved: boolean; note?: string },
  { ok: boolean; approved: boolean }
>('reviewStationSubmission');

export const acknowledgeAlert = callable<
  Ctx & { alertId: string },
  { ok: boolean }
>('acknowledgeAlert');

export const pushAnnouncement = callable<
  Ctx & { message: string; messageHe?: string },
  { announcementId: string }
>('pushAnnouncement');

// Manual bonus / deduction from the staff console (server-authoritative; the
// staff custom token satisfies assertStaffOrOwner). Positive delta = bonus.
export const adjustTeamScore = callable<
  Ctx & { teamId: string; delta: number; reason?: string },
  { ok: boolean; newBonusPenalty: number }
>('adjustTeamScore');

// ── Staff field-ops (change: staff-console-field-ops) ──
// All four are authorized by the same assertStaffOrOwner the console's existing
// actions use; the staff custom token is scoped to one run, so none of them can
// reach another organizer's event.

// Park / release ONE team. While held the team's clock stops and every
// progress-advancing callable refuses; `heldMsAdded` is what the resume settled.
export const setTeamHold = callable<
  Ctx & { teamId: string; held: boolean; reason?: string },
  { ok: boolean; held: boolean; heldMsAdded: number }
>('setTeamHold');

// Send ONE team to a SPECIFIC mission in its current stage. `override` bypasses
// only the unlock / scheduled-release / expiry gates — never a station's capacity.
export const forceAssignTask = callable<
  Ctx & { teamId: string; taskId: string; override?: boolean; reason?: string },
  { ok: boolean; taskId: string; displacedTaskId: string | null; override: boolean }
>('forceAssignTask');
// route-team-to-mission, staff half: the same callable, asked first (dryRun, nothing written) and
// then told exactly which blockers the marshal accepted and when. The server recomputes the list and
// refuses if it changed in between.
export const previewRoute = callable<
  Ctx & { teamId: string; taskId: string; dryRun: true },
  { dryRun: true; blockers: RouteBlockers; missingTitles: string[]; teamBusy: boolean }
>('forceAssignTask');
export const routeTeam = callable<
  Ctx & { teamId: string; taskId: string; accept: WaivableKind[]; when: 'now' | 'after'; reason?: string },
  { ok: true; taskId: string; displacedTaskId: string | null; waived: WaivableKind[]; queued: boolean }
>('forceAssignTask');

// Send ONE team back to a skipped/completed mission or an earlier stage (change: send-team-back).
export type SendBackTarget = { kind: 'task'; taskId: string } | { kind: 'stage'; stageId: string };
export const returnTeamTo = callable<
  Ctx & { teamId: string; target: SendBackTarget; reason?: string; dryRun?: boolean; scope?: 'only' | 'fromHere' },
  {
    ok: boolean; dryRun?: boolean; targetKind: 'task' | 'stage'; stageTitle: string; taskTitle: string;
    reopened: { id: string; title: string }[]; relockedStages: string[]; pointsRemoved: number;
    reactivatesTeam: boolean; assignedTaskId?: string | null; queued?: boolean; finished?: boolean;
  }
>('returnTeamTo');

// Stage and mission NAMES for this run (change: send-team-back). Staff cannot read the game
// document, so without this every mission appeared as a raw id.
export const getRunOutline = callable<
  Ctx,
  { stages: { id: string; title: string; tasks: { id: string; title: string }[] }[]; phoneFields?: { id: string; label: string }[]; arrivalGate?: boolean }
>('getRunOutline');

// located-mission-arrival: open a located mission for a team whose GPS will not (indoors, bad fix).
// Sticky and idempotent on the server; audited.
export const markTeamArrived = callable<
  Ctx & { teamId: string; taskId: string; reason?: string },
  { ok: true; changed: boolean }
>('markTeamArrived');

// Release a team from the safety-zone latch — previously reachable only from the
// desktop run console, which meant a marshal had to find a laptop to unstick a team.
export const clearTeamOutOfBounds = callable<
  Ctx & { teamId: string },
  { ok: boolean }
>('clearTeamOutOfBounds');

// Skip ONE mission for ONE team, keeping them in the same stage. Same callable the
// desktop console uses; `taskId` omitted means "whatever they're holding now".
export const skipTaskForTeam = callable<
  // `dryRun` (change: skip-keeps-the-stage): plan only, nothing written; the confirm shows it.
  Ctx & { teamId: string; taskId?: string; reason?: string; dryRun?: boolean },
  {
    ok: boolean; taskId: string; stageCompleted?: boolean;
    requiredTaskCount: number; requirementLowered: boolean;
    dryRun?: boolean; taskTitle?: string; stageCompletes?: boolean; consolation?: number;
    dependentsOpened?: { id: string; title: string }[];
    nextTaskId?: string | null; nextReason?: string | null;
  }
>('skipTaskForTeam');

// The run's ONE shared staff↔admin thread. The server decides whether this lands
// as 'staff' or 'admin' from the caller's identity.
export const sendStaffChannelMessage = callable<
  Ctx & { text: string; senderName?: string },
  { messageId: string }
>('sendStaffChannelMessage');

// background-media-upload D2: the file for a submission that was approved before it existed.
// Idempotent on the server (a repeat answers `already`), so the transport retry is safe.
export const attachSubmissionMedia = callable<
  Ctx & { taskId: string; photoUrl: string; contentType: string; posterUrl?: string },
  { attached: boolean; already?: boolean }
>('attachSubmissionMedia');
