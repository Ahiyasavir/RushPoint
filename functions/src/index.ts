// ─── RushPoint v2 — Cloud Functions entry point ───────────────────────────────
// All callables are organised into domain modules; this file imports and
// re-exports them so Firebase can discover them at the top level.

import * as functions from 'firebase-functions';
import { loggedCallable, logBestEffort } from './obs/log';
import { enforceRateLimit } from './rateLimitStore';
import { db, docCachePolicy } from './firebase';
import { cachedGetDoc } from './docCache';
// Ping economy (change: spark-tier-location-load): the pure write verdicts, plus the
// in-process store that answers "what did we last write for this team" without a read.
import { lastFixStore, lastFixKey } from './lastFixStore';
// The movement track lives on the VPS disk when configured (change: vps-track-storage);
// unset means this is inert and the Firestore path below runs exactly as before.
import { trackStore } from './trackStore';
import * as admin from 'firebase-admin';
import { chunk, MAX_BATCH_OPS } from './batchUtil';
import { isValidCoord, requireStorageUrl, shouldLockout, isWithinCooldown, STAFF_RUN_LOCKOUT_LIMIT, STAFF_RUN_COOLDOWN_MS, isOutsideSafeZone, evaluateSafeZoneStatus, DEFAULT_OUT_OF_BOUNDS_GRACE_MS, requireString, optionalString, MAX_MESSAGE_LEN, type SafeZone, buildWebhookPayload, isAllowedWebhookUrl, type WebhookEvent, applyReaction, applyReport, FEED_REPORT_REASONS, FIRESTORE_PATHS, COLLECTIONS, type FeedItem, formatScoreNotice, sanitizeChatText, appendCapped, type ChatMessage, type TeamChatDoc, type StaffChannelMessage, type StaffChannelDoc, isAllowedSubmissionContentType, type MediaKind, isReleased, isExpired, hasScheduleGate, attemptLimitReached, isStationStatus, LIVE_TASK_STATUSES, planTaskStatusChange, type StationStatus, type TaskStatusOverrides, type Task } from '@rushpoint/shared';
// The recorded answer sheet (change: post-run-player-report) — every submission,
// right and wrong, on every run. Owner-only by construction: `answerLog` is never
// added to sanitizeTeamForParticipant's allow-list.
import { buildAnswerLogEntry, appendAnswerLog, type RunTeam } from '@rushpoint/shared';
// Undoing an approval and taking the points back with it (change:
// approval-can-be-undone). Total, and refuses to act on an unreadable award rather
// than guessing at an amount to subtract from a live scoreboard.
import { sosCallbackVerdict } from '@rushpoint/shared';
import { isMediaHash, resendVerdict } from '@rushpoint/shared';
import { planApprovalReversal, appendScoreLedger, validateRunContacts, contactsFor, matchAnswerOutcome, answerTextMatches, answerNearMiss, normalizeAnswerText, mediaDurationForRecord, autoApproveLengthVerdict, type AnswerOutcome } from '@rushpoint/shared';
import { defaultCodeCapabilities, normalizeStaffCapabilities, normalizeStaffCode, resolveStaffAccess, STAFF_REFUSAL_REASON, type StaffCapability, type Game } from '@rushpoint/shared';
import { shouldWritePin, shouldRetainTrackPoint } from '@rushpoint/shared';
import { validate } from './validation';
import { storageOriginOpts } from './storageOriginOpts';
import { recordRunEvent } from './obs/runEvents';

/**
 * Record ONE station-code attempt on the team's stored task record.
 *
 * A correct code records itself through `completeTaskForTeam`'s existing
 * transaction; a WRONG code never reaches that path, so it needs its own append.
 * The stages array is rewritten WHOLE inside a transaction — a dotted path into an
 * array element would coerce the array to a map and break the run, and a
 * non-transactional whole-array write could clobber a concurrent one.
 *
 * Returns quietly when the team has no record for that task (nothing to attach
 * the attempt to) — recording is bookkeeping and must never fail a submission.
 */
async function recordStationCodeAttempt(
  teamRef: FirebaseFirestore.DocumentReference,
  taskId: string,
  code: string,
  correct: boolean,
): Promise<void> {
  const entry = buildAnswerLogEntry({ kind: 'station_code', answer: code, correct, at: new Date().toISOString() });
  if (!entry) return;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(teamRef);
    if (!snap.exists) return;
    const stages = (snap.data() as RunTeam).stages;
    if (!Array.isArray(stages)) return;
    for (const stage of stages) {
      const recs = stage?.tasks;
      if (!Array.isArray(recs)) continue;
      for (const rec of recs) {
        if (rec?.taskId !== taskId) continue;
        rec.answerLog = appendAnswerLog(rec.answerLog, entry);
        tx.update(teamRef, { stages, updatedAt: new Date().toISOString() });
        return;
      }
    }
  });
}


import { createRunStaffInvite, resolveStaffRun } from './runs/staffInvite';
import { completeTaskForTeam, resolveCallerTeam, maybeRefreshLeaderboardSnapshot, assignNextInActiveStage, assertStageActiveForTask, assertTeamHoldsTask, assertTeamMayAdvance, closeTaskForAllTeams, assertWithinTimeLimit, assertRunOpenAt } from './runs/index';
import { nextBonusPenalty } from './scoring/bonusPenalty';
import { flashClaimVerdict, resumedStartedAt, type FlashMissionDoc } from '@rushpoint/shared';
import { shouldFeedTask, type FeedTaskVisibilityInput } from './feedVisibility';

// ─── Domain modules ────────────────────────────────────────────────────────────
export { getMyPlan, setCreatorPlan } from './plans';
export * from './games/index';
// Read-only share links for an unpublished game (change: game-share-link).
export * from './games/share';
export * from './gallery/index';
export { updateMyProfile, exportMyData, deleteMyAccount } from './users/index';
export { createGuestClaim, claimGuestGames } from './users/guestClaim';
export {
  pruneExpiredRunData, pruneExpiredRunDataNow, pruneRunNow, purgeDeletedGamesNow,
  backfillPublicTaskCoordinatesNow,
} from './maintenance/index';
export { listPlatformUsers, recordEngagement, setUserNote } from './admin/index';
export { reportClientEvent } from './obs/clientEvents';
export { recordFunnelEvent } from './obs/funnelEvents';
// Marketing site contact form (change: marketing-site). submitContactMessage is
// UNAUTHENTICATED by necessity and is declared in PUBLIC_CALLABLES with its
// reason; listContactMessages is admin only and audit logged.
export { submitContactMessage, listContactMessages } from './contact/index';
// RushPoint Live team applications (change: rushpoint-live-signup). Same shape and
// the same reasoning as the contact form above: submitLiveApplication is
// UNAUTHENTICATED by necessity and declared in PUBLIC_CALLABLES with its reason,
// while listLiveApplications and getLiveApplicationPhoto are admin only and audit
// logged. The photo is a separate callable because it is the sensitive half.
export {
  submitLiveApplication,
  listLiveApplications,
  getLiveApplicationPhoto,
} from './contact/liveApplication';
// Admin-managed game templates (change: admin-manage-game-templates).
export { setGameTemplateFlag, listAdminTemplates, listGameTemplates, createGameFromTemplate } from './admin/templates';
// Admin edits to the smart-build mission bank (change: admin-editable-mission-bank).
// The bank content itself stays in creator-web's taskBank.ts; these move only the
// per-mission override rows the client-side composer merges over it.
export { listMissionBankOverrides, setMissionBankOverride, clearMissionBankOverride } from './admin/missionBank';
export {
  getWallet, getWalletStatus, purchaseCredits, subscribePro, claimReferral, stripeWebhook,
} from './payments/index';
// Explicit callable re-exports from runs (completeTaskForTeam is an internal
// helper, not a Cloud Function, so it must NOT be re-exported as a trigger).
// skipStage ends the whole stage; skipTaskForTeam removes ONE mission from ONE
// team and keeps them in the same stage (change: skip-single-task).
// setTeamHold parks/resumes ONE team (its clock stops and it cannot advance);
// forceAssignTask sends ONE team to a SPECIFIC task in its current stage
// (change: staff-console-field-ops). returnTeamTo sends ONE team BACK to a skipped or
// completed mission, or to an earlier stage (change: send-team-back).
// listMyRuns + getRunPlayerReport are the run-history and post-run per-player
// report surfaces (change: post-run-player-report) — the only way back into a run
// that has already ENDED, since every other post-run callable is keyed by an
// access code that only the live console holds.
export {
  launchRun, joinRun, getJoinInfo, startTeams, skipStage, skipTaskForTeam, finalizeRun,
  setTeamHold, setTeamRemoved, renameTeam, forceAssignTask, returnTeamTo, getRunOutline, markTeamArrived, requestArrivalByPhoto,
  refreshLeaderboard, getPublicLeaderboard, getRunRecap, getRunReplay, getRunAnalytics, getRunSummary, getRunHeatmap,
  listRunTeams, completeTask, requestNextTask, requestTaskHint, reportArrival,
  submitTaskAnswer, submitSequenceStep, getRecommendedTasks, revealTaskAnswer,
  checkOutTask, getMyTeamState, listLiveRuns, getMyProfile,
  listMyRuns, getRunPlayerReport,
  createTrackable, getRunTrackables, pickUpTrackable, dropTrackable,
  startInstantPlay,
  createZone, deleteZone, getRunZones, captureZone,
  joinTeamAsDevice, transferController, claimController, setTeamReady,
  logRunEvents, exportRunEvents,
  contributeToTask,
  submitRunFeedback, getRunFeedbackSummary,
  getRunSurveyResults,
  requestGuardianConsent, grantGuardianConsent,
  activateHotZone, deactivateHotZone,
  getRunDiscoveryPois, claimDiscoveryPoi,
  openRun, updateRunEventDetails, markRunPrinted, cancelPreparedRun, listPreparedRuns,
} from './runs/index';
// openRun · updateRunEventDetails · markRunPrinted · cancelPreparedRun · listPreparedRuns: a run
// prepared ahead of the day (change: prepared-run).
// onRunFinalized is a Firestore TRIGGER (not a callable) — fires the run's
// post-finalize consolidation (player-profile folds, benchmark aggregate,
// summary email) with the platform's own execution/retry guarantee, off
// finalizeRun's critical path (perf: run-perf-scale, Task 9). Re-exported
// explicitly, alongside the callables above, so Firebase discovers it.
export { onRunFinalized } from './runs/index';
// change: signup-quota-fallback. PUBLIC: a phone past Firebase's per-IP sign-up quota gets its
// account from the API (see runs/playerSession.ts).
export { startPlayerSession } from './runs/playerSession';


// ─── Shared auth helpers ───────────────────────────────────────────────────────

import { requireAuth, assertStaffCan, assertAdmin } from './auth';

// Live-ops actions (announce, flash, ack SOS, review photo, adjust score) are
// performed by EITHER the game owner running their own console OR a staff member
// invited to that run. A staff custom token carries `ownerUid` AND `runId`
// claims — both must match the payload: a PIN minted for run A must not grant
// live-ops power over the owner's OTHER runs (caught by the e2e authz matrix).
//
// The definition itself now lives in ./auth (change: skip-single-task) so the runs
// domain can use the SAME gate without importing this module (which would be an
// import cycle). Imported above; behaviour unchanged.


// ─── Audit trail ──────────────────────────────────────────────────────────────
// The writer now lives in obs/audit.ts so the games domain can record destructive
// actions too (change: recoverable-game-deletion). Behaviour is unchanged.
// Media review is a score-moving human judgement and now leaves a durable record
// too (change: approval-can-be-undone) - hence the three SUBMISSION action types.
import {
  writeAuditLog, auditBestEffort,
  AUDIT_SUBMISSION_APPROVED, AUDIT_SUBMISSION_REJECTED, AUDIT_SUBMISSION_APPROVAL_REVERSED,
  AUDIT_STAFF_CODE_UPDATED, AUDIT_STAFF_REMOVED,
} from './obs/audit';


// ─── Chat integrations (change: chat-integrations) ─────────────────────────────
// Mirror a live-ops broadcast to the game's Slack/Teams incoming webhook, if set.
// Best-effort + SSRF-guarded: a bad/absent webhook NEVER fails the participant-facing
// broadcast (the Firestore write already succeeded before this runs). `gameTitle`
// is filled from the loaded game doc. Requires Blaze egress + Node-20 global fetch.
async function mirrorToChat(
  ownerUid: string,
  gameId: string,
  event: Omit<WebhookEvent, 'gameTitle'>,
): Promise<void> {
  try {
    const gameSnap = await db.doc(`users/${ownerUid}/games/${gameId}`).get();
    const g = gameSnap.data() as
      | { title?: string; integrationWebhookUrl?: string; integrationPlatform?: 'slack' | 'teams' }
      | undefined;
    const url = g?.integrationWebhookUrl;
    if (!url || !isAllowedWebhookUrl(url)) return;
    const body = buildWebhookPayload({ ...event, gameTitle: g?.title ?? 'RushPoint' }, g?.integrationPlatform);
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // wave-h P2 #1: bound the outbound webhook. pushAnnouncement/pushFlashMission
      // AWAIT this mirror, so a slow allow-listed endpoint would otherwise hang the
      // owner-console callable up to the function timeout (and hold a billable
      // instance). AbortSignal.timeout is a Node-20 global. The surrounding
      // try/catch already fails open, so a timeout (AbortError) never breaks the
      // participant-facing broadcast (the Firestore write already committed).
      signal: AbortSignal.timeout(3000),
    });
  } catch (e) {
    functions.logger.warn('mirrorToChat failed', { ownerUid, gameId, err: String(e) });
  }
}


// ─── Staff management ─────────────────────────────────────────────────────────

export const inviteStaff = loggedCallable('inviteStaff', async (data, context) => {
  const uid = requireAuth(context);
  const { ownerUid, gameId, runId, name, capabilities } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    name: string;
    // What people on this code may do (change: staff-capabilities). Absent = the game's
    // `staffDefaults`, and absent there = everything, which is what every code did before.
    capabilities?: unknown;
  };

  // The address is checked BEFORE the owner gate: an admin passes that gate whatever ownerUid
  // says, so a call that left it out used to write an invite under users/undefined/… and return a
  // code no staff console could sign in with (live check 2026-10-26).
  validate(() => { requireString(ownerUid, 'ownerUid'); requireString(gameId, 'gameId'); requireString(runId, 'runId'); });
  // No emulator bypass — anyone who can mint a PIN owns the run's staff surface.
  if (uid !== ownerUid && !context.auth?.token.admin) {
    throw new functions.https.HttpsError('permission-denied', 'Only the game owner can invite staff');
  }
  const cleanName = validate(() => requireString(name, 'name', MAX_MESSAGE_LEN));
  let caps: StaffCapability[];
  if (capabilities === undefined || capabilities === null) {
    const gameSnap = await db.doc(FIRESTORE_PATHS.game(ownerUid, gameId)).get();
    caps = defaultCodeCapabilities((gameSnap.data() as Game | undefined)?.staffDefaults);
  } else {
    const clean = normalizeStaffCapabilities(capabilities);
    if (!clean) throw new functions.https.HttpsError('invalid-argument', 'Unknown staff capability');
    caps = clean;
  }

  // One writer for the invite document, shared with launchSharedRun — see
  // runs/staffInvite.ts. WHO may mint one is decided above; this only writes it.
  if (!(await db.doc(FIRESTORE_PATHS.run(ownerUid, gameId, runId)).get()).exists) {
    throw new functions.https.HttpsError('not-found', 'Run not found');
  }
  const result = await createRunStaffInvite({ ownerUid, gameId, runId, name: cleanName, capabilities: caps });
  return { ...result, capabilities: caps };
});


export const staffSignIn = loggedCallable('staffSignIn', async (data, context) => {
  const uid = requireAuth(context);
  const raw = data as {
    // The run address is OPTIONAL since staff-code-from-join-code: a link still carries it
    // (old printed QR codes, old 6-digit codes), but a code alone now finds its own run.
    ownerUid?: string;
    gameId?: string;
    runId?: string;
    pin: string;
    // Optional self-declared display name (change: staff-onboarding-simplification).
    // The staffer types who they are at sign-in; see the staffName claim below for
    // why this is attribution, not authorization.
    name?: string;
  };
  const { name } = raw;
  // Folded the way people type it ("6k3m zw7c"), and refused before it reaches any path or query.
  const pin = normalizeStaffCode(raw.pin);
  if (!pin) throw new functions.https.HttpsError('invalid-argument', 'PIN required');

  let ownerUid = raw.ownerUid ?? '';
  let gameId = raw.gameId ?? '';
  let runId = raw.runId ?? '';
  if (!ownerUid || !gameId || !runId) {
    // No address: the code is the run's join code with two planted characters (design D2). A code
    // built on no join code has no run to count against, so it is refused without a counter (D3).
    const found = await resolveStaffRun(pin);
    if (!found) throw new functions.https.HttpsError('not-found', 'Invalid or already-used PIN');
    ({ ownerUid, gameId, runId } = found);
  }

  // Brute-force throttle (row 40): too many failed PIN attempts within the
  // cooldown window locks this caller out of THIS run — even with a correct PIN.
  const attemptsRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/staffAttempts/${uid}`);
  // Run-wide throttle: per-uid alone is bypassable by minting a fresh anonymous
  // identity per guess (trivial client-side, no server control), which would
  // otherwise let an attacker brute-force the 6-digit PIN space with no real
  // limit. A SECOND counter keyed on the run itself (not the caller) catches
  // that — deliberately a higher threshold so a few different legit staff
  // mistyping a PIN in quick succession never trips it.
  const runAttemptsRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/staffAttempts/_run`);
  const nowMs = Date.now();
  const [aSnap, runSnap] = await Promise.all([attemptsRef.get(), runAttemptsRef.get()]);
  const a = (aSnap.exists ? aSnap.data() : {}) as { count?: number; lastFailedAtMs?: number };
  const prevCount = a.count ?? 0;
  const lastFailedAt = a.lastFailedAtMs ?? 0;
  const r = (runSnap.exists ? runSnap.data() : {}) as { count?: number; lastFailedAtMs?: number };
  const prevRunCount = r.count ?? 0;
  const lastRunFailedAt = r.lastFailedAtMs ?? 0;

  // Per-caller lockout stays a pre-check: a single caller hammering with wrong
  // PINs is hard-stopped early (row 40). This is NOT the run-wide DoS vector —
  // it can't be weaponized by identity-cycling (a fresh uid has count 0).
  if (shouldLockout(prevCount) && isWithinCooldown(lastFailedAt, nowMs)) {
    throw new functions.https.HttpsError('resource-exhausted', 'Too many failed attempts. Try again later.');
  }
  // Cooldown expired → forgive prior failures.
  const baseCount = shouldLockout(prevCount) && !isWithinCooldown(lastFailedAt, nowMs) ? 0 : prevCount;
  const baseRunCount = shouldLockout(prevRunCount, STAFF_RUN_LOCKOUT_LIMIT) && !isWithinCooldown(lastRunFailedAt, nowMs, STAFF_RUN_COOLDOWN_MS) ? 0 : prevRunCount;

  // WO-4: look up the PIN BEFORE consulting the RUN-WIDE lockout. A correct,
  // unused PIN is not a brute-force attempt — it must win even while an attacker
  // has driven the run-wide counter to lockout with fresh anonymous identities.
  // Otherwise any griefer can lock every legit staffer out of a live run.
  const inviteSnap = await db
    .collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/staffInvites`)
    .where('pin', '==', pin)
    .where('used', '==', false)
    .limit(1)
    .get();

  if (inviteSnap.empty) {
    // Wrong/used PIN: NOW apply the run-wide brute-force wall (a correct PIN never
    // reaches here). Throw without incrementing, mirroring the per-caller pre-check.
    if (shouldLockout(prevRunCount, STAFF_RUN_LOCKOUT_LIMIT) && isWithinCooldown(lastRunFailedAt, nowMs, STAFF_RUN_COOLDOWN_MS)) {
      throw new functions.https.HttpsError('resource-exhausted', 'Too many failed attempts for this run. Try again later.');
    }
    await Promise.all([
      attemptsRef.set({ count: baseCount + 1, lastFailedAtMs: nowMs, updatedAt: new Date().toISOString() }, { merge: true }),
      runAttemptsRef.set({ count: baseRunCount + 1, lastFailedAtMs: nowMs, updatedAt: new Date().toISOString() }, { merge: true }),
    ]);
    throw new functions.https.HttpsError('not-found', 'Invalid or already-used PIN');
  }

  const invite = inviteSnap.docs[0].data() as {
    id: string; name: string; permissions?: string[];
    capabilities?: unknown; multiUse?: boolean; disabled?: boolean; version?: number;
  };
  // A disabled code stops NEW sign-ins (change: staff-capabilities); the people already on it keep
  // working until removed. The PIN was right, so this is not a brute-force attempt: no counter.
  if (invite.disabled === true) {
    throw new functions.https.HttpsError('failed-precondition', 'This staff code is closed to new sign ins');
  }
  const grantRef = db.doc(FIRESTORE_PATHS.staffGrant(ownerUid, gameId, runId, uid));
  const priorGrant = await grantRef.get();
  if (priorGrant.exists && (priorGrant.data() as { removed?: boolean }).removed === true) {
    // The organizer removed this person. Rejoining with the same identity is refused; a leaked
    // code is closed by disabling it, which this person cannot get around either.
    throw new functions.https.HttpsError('permission-denied', 'Removed from this run staff', { reason: STAFF_REFUSAL_REASON.removed });
  }
  const multiUse = invite.multiUse === true;

  // Single-use consume MUST be atomic: the where('used','==',false) query above is
  // NON-transactional, so N concurrent callers with the same PIN all read used==false
  // and — without this — each mints a valid token. Re-read the specific invite ref
  // inside a transaction and let exactly one caller flip used:true; the losers see
  // used==true and get the same not-found the query-miss path returns.
  const inviteRef = inviteSnap.docs[0].ref;
  // A multi-use code is never consumed: several marshals share it (change: staff-capabilities).
  if (!multiUse) await db.runTransaction(async (tx) => {
    const fresh = await tx.get(inviteRef);
    const d = fresh.data() as { used?: boolean } | undefined;
    if (!fresh.exists || d?.used === true) {
      throw new functions.https.HttpsError('not-found', 'Invalid or already-used PIN');
    }
    tx.update(inviteRef, {
      used: true,
      usedBy: uid,
      usedAt: new Date().toISOString(),
    });
  });

  // Success (transaction winner only) → reset this caller's failure counter.
  await attemptsRef.set({ count: 0, lastFailedAtMs: 0, updatedAt: new Date().toISOString() }, { merge: true });

  // The person record (change: staff-capabilities): which code they joined with, so the gate can
  // resolve their capabilities LIVE and the organizer can remove just them. Written for legacy
  // single-use invites too, so removal works for them; a legacy code (no capabilities) is full.
  const staffName = (typeof name === 'string' && name.trim() ? name.trim() : invite.name).slice(0, 60);
  const joinedAt = new Date().toISOString();
  await grantRef.set(
    priorGrant.exists
      ? { codeId: invite.id, name: staffName }
      : { codeId: invite.id, name: staffName, removed: false, joinedAt },
    { merge: true },
  );
  const access = resolveStaffAccess({ grant: { codeId: invite.id, removed: false }, code: invite });
  const caps = [...access.capabilities];

  let customToken: string;
  try {
    customToken = await admin.auth().createCustomToken(context.auth!.uid, {
      staff: true,
      // Attribution, NOT authorization: the audit trail should name the human who
      // actually signed in, not whatever placeholder the creator typed when
      // generating the invite ("Staff 1"). Self-declared and therefore untrusted —
      // it never grants anything. Every real permission comes from `permissions`,
      // `ownerUid/gameId/runId` and the single-use PIN, all invite-derived above.
      // Falls back to the invite name when the staffer types nothing. Trimmed and
      // length-capped so a hostile value can't bloat the token or the audit rows.
      staffName,
      // Rules can only see claims: `caps` gates the `teamLocations` read, `codeId` lets the staff
      // console read its own code. Callables never trust these; they resolve live (assertStaffCan).
      caps,
      codeId: invite.id,
      ownerUid,
      gameId,
      runId,
    });
  } catch (e) {
    functions.logger.error('staffSignIn.createCustomToken failed', { uid: context.auth!.uid, runId, err: String(e) });
    throw new functions.https.HttpsError('internal', 'Could not complete staff sign-in. Please try again.');
  }

  // quick-dial-and-actions 2.5: staff cannot read the run document, so the STAFF-visible contacts
  // travel with the session.
  // The address goes back too (design D4): a marshal who typed only a code has no other way to know it.
  return { customToken, name: invite.name, capabilities: caps, codeId: invite.id, ownerUid, gameId, runId, contacts: await staffContacts(ownerUid, gameId, runId) };
});


// ─── Staff codes: edit, remove a person, refresh a session (change: staff-capabilities) ──

/** The run's STAFF-visible contacts (quick-dial-and-actions D2). Never fails a sign in. */
async function staffContacts(ownerUid: string, gameId: string, runId: string) {
  try {
    const snap = await db.doc(FIRESTORE_PATHS.run(ownerUid, gameId, runId)).get();
    return contactsFor((snap.data() as { contacts?: unknown } | undefined)?.contacts, 'staff');
  } catch (e) {
    logBestEffort('staff.contacts', { runId }, e);
    return [];
  }
}

function staffCodeRef(ownerUid: string, gameId: string, runId: string, codeId: string) {
  return db.doc(FIRESTORE_PATHS.staffInvite(ownerUid, gameId, runId, codeId));
}

function requireRunIds(data: unknown): { ownerUid: string; gameId: string; runId: string } {
  const d = (data ?? {}) as { ownerUid?: unknown; gameId?: unknown; runId?: unknown };
  const ownerUid = validate(() => requireString(d.ownerUid, 'ownerUid', 128));
  const gameId = validate(() => requireString(d.gameId, 'gameId', 128));
  const runId = validate(() => requireString(d.runId, 'runId', 128));
  return { ownerUid, gameId, runId };
}

function assertOwnerOrAdmin(context: functions.https.CallableContext, ownerUid: string): string {
  const uid = requireAuth(context);
  if (uid !== ownerUid && !context.auth?.token.admin) {
    throw new functions.https.HttpsError('permission-denied', 'Only the game owner can manage staff');
  }
  return uid;
}

/**
 * Tonight's phone numbers for a run (change: quick-dial-and-actions, D2): "call the organizer"
 * for players, the HQ line for staff. Owner (or platform admin) only, audited. The whole list is
 * replaced on every save, so an empty list clears it. A number that does not parse is REFUSED,
 * never stored: a call button that dials the wrong digits is worse than none.
 */
export const setRunContacts = loggedCallable('setRunContacts', async (data, context) => {
  const d = (data ?? {}) as { ownerUid?: unknown; gameId?: unknown; runId?: unknown; contacts?: unknown };
  const callerUid = requireAuth(context);
  const ownerUid = typeof d.ownerUid === 'string' && d.ownerUid ? d.ownerUid : callerUid;
  const uid = assertOwnerOrAdmin(context, ownerUid);
  const gameId = validate(() => requireString(d.gameId, 'gameId', 128));
  const runId = validate(() => requireString(d.runId, 'runId', 128));
  await enforceRateLimit(uid, 'setRunContacts');
  const verdict = validateRunContacts(d.contacts);
  if (!verdict.ok) {
    const at = verdict.index !== undefined ? ` (contact ${verdict.index + 1})` : '';
    throw new functions.https.HttpsError('invalid-argument', `Invalid contacts: ${verdict.problem}${at}`);
  }
  const runRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}`);
  const before = await db.runTransaction(async (tx) => {
    const snap = await tx.get(runRef);
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Run not found');
    const prev = (snap.data() as { contacts?: unknown }).contacts;
    tx.update(runRef, { contacts: verdict.contacts, updatedAt: new Date().toISOString() });
    return prev;
  });
  await writeAuditLog({
    ownerUid, gameId, runId,
    operatorId: uid,
    actionType: 'run_contacts_set',
    previousValue: JSON.stringify(Array.isArray(before) ? before.length : 0),
    newValue: JSON.stringify(verdict.contacts.map((c) => ({ label: c.label, visibleTo: c.visibleTo }))),
  });
  return { ok: true, count: verdict.contacts.length };
});

/**
 * Edit a code during the run: what its people may do, its label, or disable it. Takes effect on
 * the NEXT staff action (the gate resolves live); `version` is bumped so an open staff console
 * refreshes its session for the rule-gated reads (the live map). Disabling stops new sign-ins
 * only: the marshals already standing at stations keep working until removed.
 */
export const updateStaffCode = loggedCallable('updateStaffCode', async (data, context) => {
  const { ownerUid, gameId, runId } = requireRunIds(data);
  const uid = assertOwnerOrAdmin(context, ownerUid);
  await enforceRateLimit(uid, 'updateStaffCode');
  const d = data as { codeId?: unknown; capabilities?: unknown; disabled?: unknown; label?: unknown };
  const codeId = validate(() => requireString(d.codeId, 'codeId', 128));
  const patch: Record<string, unknown> = {};
  if (d.capabilities !== undefined) {
    const caps = normalizeStaffCapabilities(d.capabilities);
    if (!caps) throw new functions.https.HttpsError('invalid-argument', 'Unknown staff capability');
    patch.capabilities = caps;
  }
  if (d.disabled !== undefined) {
    if (typeof d.disabled !== 'boolean') throw new functions.https.HttpsError('invalid-argument', 'disabled must be a boolean');
    patch.disabled = d.disabled;
  }
  if (d.label !== undefined) {
    patch.label = validate(() => requireString(d.label, 'label', 60));
  }
  if (Object.keys(patch).length === 0) {
    throw new functions.https.HttpsError('invalid-argument', 'Nothing to change');
  }
  const ref = staffCodeRef(ownerUid, gameId, runId, codeId);
  const before = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Staff code not found');
    const cur = snap.data() as { capabilities?: unknown; disabled?: boolean; label?: string; version?: number };
    tx.update(ref, { ...patch, version: (typeof cur.version === 'number' ? cur.version : 1) + 1, updatedAt: new Date().toISOString() });
    return cur;
  });
  await writeAuditLog({
    ownerUid, gameId, runId,
    operatorId: uid,
    actionType: AUDIT_STAFF_CODE_UPDATED,
    previousValue: JSON.stringify({ capabilities: before.capabilities ?? 'full', disabled: before.disabled ?? false }),
    newValue: JSON.stringify(patch),
    codeId,
  });
  return { ok: true };
});

/**
 * Remove ONE person from the run's staff, or everyone on one code (`codeId` without `staffUid`).
 * The gate refuses them on their next action; their refresh tokens are revoked so a console left
 * open also loses its Firestore reads when the ID token expires (at most an hour).
 */
export const removeStaffMember = loggedCallable('removeStaffMember', async (data, context) => {
  const { ownerUid, gameId, runId } = requireRunIds(data);
  const uid = assertOwnerOrAdmin(context, ownerUid);
  await enforceRateLimit(uid, 'removeStaffMember');
  const d = data as { staffUid?: unknown; codeId?: unknown };
  const grants = db.collection(FIRESTORE_PATHS.staffGrantsCol(ownerUid, gameId, runId));
  let targets: string[];
  if (d.staffUid !== undefined) {
    const staffUid = validate(() => requireString(d.staffUid, 'staffUid', 128));
    const snap = await grants.doc(staffUid).get();
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Staff member not found');
    targets = [staffUid];
  } else if (d.codeId !== undefined) {
    const codeId = validate(() => requireString(d.codeId, 'codeId', 128));
    const snap = await grants.where('codeId', '==', codeId).get();
    targets = snap.docs.filter((x) => (x.data() as { removed?: boolean }).removed !== true).map((x) => x.id);
  } else {
    throw new functions.https.HttpsError('invalid-argument', 'staffUid or codeId required');
  }
  const removedAt = new Date().toISOString();
  for (const group of chunk(targets, MAX_BATCH_OPS)) {
    const batch = db.batch();
    for (const id of group) batch.set(grants.doc(id), { removed: true, removedAt, removedBy: uid }, { merge: true });
    await batch.commit();
  }
  for (const id of targets) {
    // Staff sign in ON TOP of the phone's anonymous identity, so on a phone that also PLAYS in this
    // run (an organizer testing on their own phone) revoking would sign that team out. The grant's
    // `removed` flag already refuses every staff action; the revoke only shortens a console's
    // Firestore reads, which is not worth losing a team over.
    const playsHere = (await db.doc(FIRESTORE_PATHS.team(ownerUid, gameId, runId, id)).get()).exists
      || !(await db.collection(FIRESTORE_PATHS.teamsCol(ownerUid, gameId, runId))
        .where('deviceUids', 'array-contains', id).limit(1).get()).empty;
    if (playsHere) continue;
    try { await admin.auth().revokeRefreshTokens(id); }
    catch (e) { functions.logger.warn('removeStaffMember.revoke failed', { runId, staffUid: id, err: String(e) }); }
  }
  await writeAuditLog({
    ownerUid, gameId, runId,
    operatorId: uid,
    actionType: AUDIT_STAFF_REMOVED,
    previousValue: '',
    newValue: targets.join(','),
    codeId: typeof d.codeId === 'string' ? d.codeId : '',
  });
  return { removed: targets.length };
});

/**
 * Re-mint the caller's staff token with the capabilities their code has NOW. Firestore rules can
 * only see token claims, so after an organizer edits a code the staff console calls this to bring
 * its live-map access in line. Callables never needed it: they resolve live.
 */
export const refreshStaffSession = loggedCallable('refreshStaffSession', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'refreshStaffSession');
  const { ownerUid, gameId, runId } = requireRunIds(data);
  const t = context.auth!.token;
  if (!(t.staff && t.ownerUid === ownerUid && t.gameId === gameId && t.runId === runId)) {
    throw new functions.https.HttpsError('permission-denied', 'Staff access for this run required');
  }
  const grantSnap = await db.doc(FIRESTORE_PATHS.staffGrant(ownerUid, gameId, runId, uid)).get();
  const grant = grantSnap.exists ? (grantSnap.data() as { codeId?: string; removed?: boolean; name?: string }) : null;
  const codeSnap = grant?.codeId ? await staffCodeRef(ownerUid, gameId, runId, grant.codeId).get() : null;
  const access = resolveStaffAccess({
    grant,
    code: codeSnap && codeSnap.exists ? (codeSnap.data() as { capabilities?: unknown; disabled?: unknown }) : null,
  });
  if (!access.allowed) throw new functions.https.HttpsError('permission-denied', 'Removed from this run staff', { reason: STAFF_REFUSAL_REASON.removed });
  const caps = [...access.capabilities];
  const customToken = await admin.auth().createCustomToken(uid, {
    staff: true,
    staffName: typeof t.staffName === 'string' ? t.staffName : (grant?.name ?? ''),
    caps,
    codeId: grant?.codeId ?? (typeof t.codeId === 'string' ? t.codeId : ''),
    ownerUid, gameId, runId,
  });
  return { customToken, capabilities: caps, contacts: await staffContacts(ownerUid, gameId, runId) };
});


// ─── updateLocation ────────────────────────────────────────────────────────────

export const updateLocation = loggedCallable('updateLocation', async (data, context) => {
  requireAuth(context);
  const uid = context.auth!.uid;
  await enforceRateLimit(uid, 'updateLocation');
  const { lat, lng, accuracyMeters, ownerUid, gameId, runId } = data as {
    lat: number;
    lng: number;
    // Out-of-bounds recovery: the fix's own error radius. Optional and never fatal —
    // an older client that cannot supply it must keep working (it then simply gets no
    // confidence tolerance). Never trusted to *widen* anything beyond the ceiling.
    accuracyMeters?: number;
    ownerUid: string;
    gameId: string;
    runId: string;
  };

  if (!isValidCoord(lat, lng)) {
    throw new functions.https.HttpsError('invalid-argument', 'Invalid coordinates');
  }
  if (!ownerUid || !gameId || !runId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId required');
  }

  // Shared team devices: the team's map pin follows the CONTROLLING phone (the
  // one actually playing) — viewer devices don't ping, so the pin never flickers.
  // `team` and `teamRef` are kept, not discarded (change: spark-tier-location-load): this
  // call ALREADY reads the team document, and the safe-zone block below used to read the
  // very same document a second time. Measurement caught it — the callable cost 3 reads per
  // ping where the code appeared to make 2, and the third was this duplicate. Reusing the
  // snapshot is strictly better than caching it: it needs no cache to be enabled and cannot
  // be stale, since nothing writes the document between the two points.
  const { teamId, team: callerTeam, teamRef } = await resolveCallerTeam(
    uid, { ownerUid, gameId, runId }, { requireController: true },
  );

  const now = new Date().toISOString();
  const nowMs = Date.parse(now);
  const locationRef = db.doc(
    `users/${ownerUid}/games/${gameId}/runs/${runId}/teamLocations/${teamId}`,
  );
  const accuracy = typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters >= 0
    ? accuracyMeters
    : null;

  // ── Ping economy (change: spark-tier-location-load) ──────────────────────────
  // MEASURED: this callable cost 3 reads + 2 writes on EVERY ping, and play-web pings every
  // 20s per controller device. 225 pings x 120 participants projected to 81,000 reads and
  // 54,000 writes against Spark ceilings of 50,000 / 20,000 — location alone put a run over
  // BOTH quotas before a single mission was played.
  //
  // The reference fix comes from the API's own memory, never from Firestore: reading
  // `teamLocations` to decide whether to write `teamLocations` would add back exactly the
  // read being removed. See functions/src/lastFixStore.ts for the single-process
  // precondition that makes that authoritative.
  //
  // ⚠️ NOTE WHAT IS *NOT* CONDITIONAL: everything below this block. The safe-zone evaluation
  // runs on every ping regardless of the verdict, so suppressing a write can never suppress
  // a breach. Keep it that way — a stationary team sitting just outside the boundary is
  // exactly the case where the write is suppressed and the safety check matters most.
  const fixKey = lastFixKey(runId, teamId);
  const known = lastFixStore.get(fixKey);

  const pinVerdict = shouldWritePin({
    fix: { lat, lng, accuracyMeters: accuracy },
    lastFix: known?.pin,
    nowMs,
  });
  if (pinVerdict.write) {
    await locationRef.set({ teamId, lat, lng, accuracyMeters: accuracy, updatedAt: now }, { merge: true });
    lastFixStore.recordPin(fixKey, { lat, lng, atMs: nowMs }, nowMs);
  }

  // Movement heatmap (change: movement-heatmap): retain an append-only GPS track so the
  // creator can see foot-traffic density after the run. teamLocations keeps only the
  // latest point; this keeps history. CF-write-only; pruned with the run's PII at 90 days.
  //
  // Retained by DISTANCE TRAVELLED, not per ping (change: spark-tier-location-load). The
  // aggregator bins onto a ~55m grid, so a point every 20s was far finer than its own
  // consumer's resolution — and time-sampling a *movement* heatmap grows a hot cell
  // wherever teams merely stood still, which is the opposite of what it should show.
  //
  // ...UNLESS the track lives on the VPS's own disk (change: vps-track-storage), in which case
  // the sampling is skipped entirely and EVERY ping is recorded. The distance rule exists only
  // to bound Firestore WRITE QUOTA; a local append costs nothing against it, so keeping the
  // compromise there would be throwing away fidelity for no reason. Which mode is active is a
  // deployment fact (RUSHPOINT_TRACK_DIR), never a per-run one, so a run is recorded wholly in
  // one mode or wholly in the other and the two are never mixed.
  if (trackStore.enabled) {
    // NOT awaited, deliberately. Appends for one run are serialised through a single queue
    // (see trackStore.ts), so awaiting here would put EVERY team in the run behind whichever
    // disk write is currently in flight — and the safe-zone evaluation below sits after this
    // point, so a stalled disk would delay breach detection for the whole field. With
    // Firestore each team's `.add()` was independent and could not do that. The append is
    // best-effort analytics that nothing in this response depends on, and `append` catches
    // internally and never rejects, so letting it drain on its own is strictly safer.
    // Ordering within the run is preserved by the queue regardless of who awaits it.
    void trackStore.append({ ownerUid, gameId, runId }, { lat, lng, teamId, at: now });
  } else {
    const trackVerdict = shouldRetainTrackPoint({ fix: { lat, lng }, lastRetained: known?.track });
    if (trackVerdict.retain) {
      await db.collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/locationTrack`)
        .add({ teamId, lat, lng, at: now })
        .catch(() => undefined); // track is best-effort; never fail the location update
      lastFixStore.recordTrack(fixKey, { lat, lng }, nowMs);
    }
  }

  // Safe-zone breach detection (safe-zone-boundary): server-side only. On a NEW
  // breach raise an alert + flag the team out-of-bounds; on return inside, clear it.
  //
  // Read through the cache: the game template does not change during a run, so re-reading
  // it once per ping was pure waste (it was ~1 read x 27,000 pings for a 120-person run).
  const gameCached = await cachedGetDoc<{ safeZone?: SafeZone }>(
    db, docCachePolicy, `users/${ownerUid}/games/${gameId}`,
  );
  const safeZone = gameCached.data?.safeZone;
  if (!safeZone) return { ok: true, outOfBounds: false };

  // Reuse the snapshot `resolveCallerTeam` already fetched rather than re-reading it. See
  // the note at that call. `teamRef` comes from the same place, so the shared-device path
  // (where the team is found by `deviceUids` rather than by uid) still writes the right doc.
  const teamData = callerTeam as
    { outOfBounds?: boolean; outOfBoundsOverrideUntil?: string; lastBreachAlertAt?: string } | undefined;
  const wasOut = teamData?.outOfBounds === true;
  const overrideUntilMs = teamData?.outOfBoundsOverrideUntil
    ? Date.parse(teamData.outOfBoundsOverrideUntil)
    : null;
  // `nowMs` is parsed once, above, and shared with the ping-economy verdict — the two must
  // reason about the same instant.

  // Out-of-bounds recovery: the flag is now decided by the fail-open evaluator, so a
  // low-confidence fix, a malformed one, or a team a human already released can never
  // latch. `outside` (the raw geometry) is kept separately because the ORGANIZER's
  // breach alert must still fire on a genuine crossing during a staff override — the
  // override releases the player, it does not blind the run console.
  const status = evaluateSafeZoneStatus({
    fix: { lat, lng, accuracyMeters: accuracy, atMs: nowMs },
    safeZone,
    nowMs,
    overrideUntilMs,
  });
  const outside = status.reason === 'outside' || (status.reason === 'override' && isOutsideSafeZone({ lat, lng }, safeZone));

  // Alert dedup: while the flag latches, `wasOut` already suppresses repeats. Under an
  // ACTIVE OVERRIDE the flag never latches, so without a cooldown every 20 s ping from a
  // genuinely-outside team would mint a fresh alert. 10 minutes keeps the organizer
  // informed without burying the alerts panel.
  const lastAlertMs = teamData?.lastBreachAlertAt ? Date.parse(teamData.lastBreachAlertAt) : NaN;
  const alertCooledDown = !Number.isFinite(lastAlertMs) || nowMs - lastAlertMs > 10 * 60 * 1000;
  if (outside && !wasOut && alertCooledDown) {
    const alertRef = db.collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/alerts`).doc();
    await alertRef.set({
      id: alertRef.id, teamId, type: 'safe_zone_breach',
      lat, lng, message: 'Left the play area', acknowledged: false, createdAt: now,
    });
    await teamRef.set({ lastBreachAlertAt: now }, { merge: true });
  }
  if (status.outOfBounds && !wasOut) {
    await teamRef.set({ outOfBounds: true, outOfBoundsAt: now }, { merge: true });
  } else if (!status.outOfBounds && wasOut) {
    await teamRef.set({ outOfBounds: false }, { merge: true });
  }

  return { ok: true, outOfBounds: status.outOfBounds, reason: status.reason };
});


// ─── triggerSOS ───────────────────────────────────────────────────────────────

export const triggerSOS = loggedCallable('triggerSOS', async (data, context) => {
  requireAuth(context);
  const uid = context.auth!.uid;
  await enforceRateLimit(uid, 'triggerSOS');
  const { ownerUid, gameId, runId, lat, lng, message, callbackPhone } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    lat?: number;
    lng?: number;
    message?: string;
    // A team member's number for the organizers to call back (sos-callback-and-authorities).
    callbackPhone?: string;
  };

  if (!ownerUid || !gameId || !runId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId required');
  }
  // Optional: an alert without a number beats no alert. A number that cannot be dialled is
  // refused, because a call-back button that dials the wrong digits is worse than none.
  const callback = sosCallbackVerdict(callbackPhone);
  if (!callback.ok) {
    throw new functions.https.HttpsError('invalid-argument', 'callbackPhone is not a phone number');
  }

  // Shared team devices: ANY attached phone may raise SOS (safety beats role
  // discipline) — the alert is attributed to the team, not the calling uid.
  const { teamId } = await resolveCallerTeam(uid, { ownerUid, gameId, runId });

  const ref = db
    .collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/alerts`)
    .doc();

  await ref.set({
    id: ref.id,
    teamId,
    type: 'sos',
    lat: lat ?? null,
    lng: lng ?? null,
    message: validate(() => optionalString(message, 'message', MAX_MESSAGE_LEN)) ?? '',
    // Swept with the rest of the run's PII (`alerts` is in the retention list, maintenance/index.ts).
    ...(callback.phone ? { callbackPhone: callback.phone } : {}),
    acknowledged: false,
    createdAt: new Date().toISOString(),
  });

  return { alertId: ref.id };
});


// ─── sendTeamChatMessage (team ↔ HQ chat) ─────────────────────────────────────
// A single thread doc per team. EITHER side may send: a participant (any attached
// device — no requireController, same rationale as triggerSOS) writes a `team`
// message attributed to the team; the owner / platform-admin / run-scoped staff
// writes an `hq` message into an explicit teamId's thread. Server-write-only doc;
// clients only read it. Rate-limited per sender uid; rejected on a finished run.
export const sendTeamChatMessage = loggedCallable('sendTeamChatMessage', async (data, context) => {
  requireAuth(context);
  const uid = context.auth!.uid;
  await enforceRateLimit(uid, 'sendTeamChatMessage');

  const { ownerUid, gameId, runId, teamId: rawTeamId, senderName: rawSenderName } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId?: string;
    senderName?: string;
    text?: string;
  };
  if (!ownerUid || !gameId || !runId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId required');
  }

  const text = sanitizeChatText((data as { text?: unknown }).text);
  if (text === null) {
    throw new functions.https.HttpsError('invalid-argument', 'Message must be 1 to 500 characters.');
  }

  // ── Resolve sender role ──────────────────────────────────────────────────────
  // HQ path — owner / platform admin / run-scoped staff. Detect via a non-throwing
  // probe, then enforce with assertStaffCan (the capability check IS the authz; the
  // senderName label is display-only). Everyone else is a participant.
  const token = context.auth!.token as { admin?: boolean; staff?: boolean; ownerUid?: string; runId?: string; staffName?: string };
  const isHq = uid === ownerUid
    || token.admin === true
    || (token.staff === true && token.ownerUid === ownerUid && token.runId === runId);

  let resolvedTeamId: string;
  let from: 'team' | 'hq';
  let senderName: string;
  let deviceUids: string[] | undefined;

  if (isHq) {
    await assertStaffCan(context, ownerUid, runId, 'chat');
    if (rawTeamId === undefined || rawTeamId === '') {
      throw new functions.https.HttpsError('invalid-argument', 'teamId required');
    }
    const cleanTeamId = validate(() => requireString(rawTeamId, 'teamId', 128));
    const teamSnap = await db.doc(FIRESTORE_PATHS.team(ownerUid, gameId, runId, cleanTeamId)).get();
    if (!teamSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Team not found');
    }
    resolvedTeamId = cleanTeamId;
    from = 'hq';
    // Issue 45: the team now sees WHO wrote ("המטה · נועה"), so a marshal's line carries the name
    // from their own token, not one the client chose. The owner's token has none: their client's
    // label, else the generic 'HQ' that phones show as plain "המטה".
    const claimName = token.staff === true && typeof token.staffName === 'string' && token.staffName.trim()
      ? token.staffName.trim().slice(0, 64) : undefined;
    senderName = claimName ?? validate(() => optionalString(rawSenderName, 'senderName', 64)) ?? 'HQ';
    // deviceUids left undefined on the HQ path — preserve the previously mirrored
    // value from the existing doc inside the transaction below.
  } else {
    // Participant path — server-resolved identity only; a supplied teamId is
    // ignored. No requireController (any attached device may chat — triggerSOS
    // rationale: communication beats role discipline, message attributed to team).
    const { teamId, team } = await resolveCallerTeam(uid, { ownerUid, gameId, runId });
    resolvedTeamId = teamId;
    from = 'team';
    senderName = (team as { displayName?: string }).displayName ?? 'Team';
    deviceUids = (team as { deviceUids?: string[] }).deviceUids ?? [];
  }

  // ── Run gate — no chatting on a finished run ─────────────────────────────────
  const runSnap = await db.doc(FIRESTORE_PATHS.run(ownerUid, gameId, runId)).get();
  if (!runSnap.exists) {
    throw new functions.https.HttpsError('not-found', 'Run not found');
  }
  if ((runSnap.data() as { status?: string }).status === 'finished') {
    throw new functions.https.HttpsError('failed-precondition', 'This race has already finished.');
  }

  // ── Transactional append (concurrent sends must not lose messages) ───────────
  const chatRef = db.doc(FIRESTORE_PATHS.runChat(ownerUid, gameId, runId, resolvedTeamId));
  const messageId = db.collection('_').doc().id;
  const at = new Date().toISOString();
  // Stamp the caller uid so a client can attribute each line to its true author
  // regardless of `from` (an owner who plays their own game is stamped from:'hq'
  // yet must still read as themselves). Display-only — authz is the claims check.
  const msg: ChatMessage = { id: messageId, from, senderId: uid, senderName, text, at };

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(chatRef);
    const prev = (snap.data() as TeamChatDoc | undefined)?.messages ?? [];
    // HQ path preserves the mirror already on the doc (defaulting []); participant
    // path re-mirrors the live team deviceUids. Whole-doc set (never merge / dotted
    // array update) — this doc IS the thread, nothing else lives here.
    const mirroredDeviceUids = deviceUids
      ?? (snap.data() as TeamChatDoc | undefined)?.deviceUids
      ?? [];
    tx.set(chatRef, {
      teamId: resolvedTeamId,
      deviceUids: mirroredDeviceUids,
      messages: appendCapped(prev, msg),
      updatedAt: at,
    });
  });

  return { messageId };
});


// ─── sendStaffChannelMessage (change: staff-console-field-ops) ────────────────
//
// ONE shared thread per run between the field marshals and the run's owner. A
// marshal reports a problem or asks for an exception; the organizer answers from
// the desktop console or their own phone. Deliberately NOT a per-marshal DM system
// and NOT a ticketing workflow — it is coordination, and an SOS-severity issue
// still belongs on the existing triggerSOS/alerts path (which has an audio cue).
//
// The SENDER ROLE is decided here, never accepted from the client: uid === ownerUid
// ⇒ 'admin', otherwise 'staff'. `assertStaffOrOwner` is the actual authorization —
// exactly the guard adjustTeamScore and acknowledgeAlert already use — so a
// participant, a stranger, or another run's staff token cannot reach this thread at
// all, and firestore.rules independently denies them the read.
export const sendStaffChannelMessage = loggedCallable('sendStaffChannelMessage', async (data, context) => {
  requireAuth(context);
  const uid = context.auth!.uid;
  await enforceRateLimit(uid, 'sendStaffChannelMessage');

  const { ownerUid, gameId, runId, senderName: rawSenderName } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    senderName?: string;
    text?: string;
  };
  if (!ownerUid || !gameId || !runId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId required');
  }
  // Authorization FIRST — before any read, so an unauthorized caller learns nothing
  // about whether the run exists.
  await assertStaffCan(context, ownerUid, runId, 'staffChannel');

  const text = sanitizeChatText((data as { text?: unknown }).text);
  if (text === null) {
    throw new functions.https.HttpsError('invalid-argument', 'Message must be 1 to 500 characters.');
  }

  // Role is derived from the authenticated identity, never from the payload. A
  // platform admin acting on someone else's run reads as 'admin' too — they are
  // acting in the organizer's seat, which is what a marshal needs to know.
  const token = context.auth!.token as { admin?: boolean; staffName?: string };
  const from: 'staff' | 'admin' = uid === ownerUid || token.admin === true ? 'admin' : 'staff';
  // Attribution mirrors sendTeamChatMessage: the token's own staffName claim is the
  // trustworthy label; the client-supplied name is only a fallback for the owner,
  // whose token carries no staffName. Display-only either way — authz is the claims
  // check above, so a wrong label can never widen access.
  const senderName = token.staffName
    ?? validate(() => optionalString(rawSenderName, 'senderName', 64))
    ?? (from === 'admin' ? 'Admin' : 'Staff');

  // Run gate — same rule as team chat: no coordination thread on a finished run.
  const runSnap = await db.doc(FIRESTORE_PATHS.run(ownerUid, gameId, runId)).get();
  if (!runSnap.exists) {
    throw new functions.https.HttpsError('not-found', 'Run not found');
  }
  if ((runSnap.data() as { status?: string }).status === 'finished') {
    throw new functions.https.HttpsError('failed-precondition', 'This race has already finished.');
  }

  // Transactional append for the same reason team chat is: two marshals sending at
  // once must not lose a message. Whole-doc set — this doc IS the thread.
  const channelRef = db.doc(FIRESTORE_PATHS.runStaffChannel(ownerUid, gameId, runId));
  const messageId = db.collection('_').doc().id;
  const at = new Date().toISOString();
  const msg: StaffChannelMessage = { id: messageId, from, senderId: uid, senderName, text, at };

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(channelRef);
    const prev = (snap.data() as StaffChannelDoc | undefined)?.messages ?? [];
    tx.set(channelRef, {
      runId,
      messages: appendCapped(prev, msg),
      updatedAt: at,
    });
  });

  return { messageId };
});


// ─── acknowledgeAlert ─────────────────────────────────────────────────────────

export const acknowledgeAlert = loggedCallable('acknowledgeAlert', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'safety');
  const { ownerUid, gameId, runId, alertId } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    alertId: string;
  };

  await db
    .doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/alerts/${alertId}`)
    .update({
      acknowledged: true,
      acknowledgedBy: context.auth!.uid,
      acknowledgedAt: new Date().toISOString(),
    });

  return { ok: true };
});


// ─── clearTeamOutOfBounds ─────────────────────────────────────────────────────
//
// The human escape hatch (change: out-of-bounds-recovery). `team.outOfBounds` used to
// be openable by exactly one thing — a later GPS fix proving the team came back — so a
// phone with denied/dead/wildly-inaccurate location left its team behind a blocking
// card for the rest of the run, and NO staff or creator action could free them.
//
// The grace stamp is the point: without it the very next bad fix from the same broken
// phone re-latches the team seconds after the rescue and staff are in a loop they
// cannot win. It is short by design — a rescue, not a permanent exemption — and
// updateLocation keeps raising breach alerts throughout, so the organizer never loses
// the safety signal.

export const clearTeamOutOfBounds = loggedCallable('clearTeamOutOfBounds', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'safety');
  const { ownerUid, gameId, runId, teamId, reason } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId: string;
    reason?: string;
  };
  if (!ownerUid || !gameId || !runId || !teamId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId, teamId required');
  }

  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${teamId}`);
  if (!(await teamRef.get()).exists) {
    throw new functions.https.HttpsError('not-found', 'Team not found');
  }

  const nowMs = Date.now();
  const overrideUntil = new Date(nowMs + DEFAULT_OUT_OF_BOUNDS_GRACE_MS).toISOString();
  await teamRef.set(
    { outOfBounds: false, outOfBoundsOverrideUntil: overrideUntil },
    { merge: true },
  );

  await auditBestEffort({
    ownerUid, gameId, runId, teamId,
    operatorId: context.auth!.uid,
    actionType: 'out_of_bounds_cleared',
    previousValue: 'out_of_bounds',
    newValue: 'released',
    reason: validate(() => optionalString(reason, 'reason', MAX_MESSAGE_LEN)) ?? '',
  });

  return { ok: true, overrideUntil };
});


// ─── Stale live-ops sweep (opportunistic) ─────────────────────────────────────
// WHY THIS EXISTS. Two live-ops docs are written `active`/`isActive: true` and
// then nothing ever turns them off: the `kind:'score'` notice `adjustTeamScore`
// writes (only the CLIENT hides it, on a 10-minute TTL) and a `flashMission`
// past its `expiresAt` (only the client's render filter drops it). Both keep
// matching every participant's `onSnapshot` query forever.
//
// This is NOT the unbounded billing tail it looks like — `LiveOps.tsx` already
// caps both listeners (`limit(30)` / `limit(20)`, `orderBy('createdAt','desc')`),
// so a long run can never cost more than that per attach. What it IS, is a
// CORRECTNESS bug against those bounds: expired docs occupy slots in a
// newest-first window, so a still-relevant global banner can be pushed out of
// the window by a burst of score notices the player is no longer even shown.
// Clearing them keeps the bounded window full of things that still render, and
// as a side effect shrinks each re-attach (a backgrounded PWA re-attaches a lot).
//
// SAFETY — the reason this cannot hide a live announcement: we only deactivate
// documents the client ALREADY refuses to render (a score notice past the same
// TTL the client applies, a flash mission past its own `expiresAt`). A global
// `kind:'announcement'` banner is never touched at any age; it persists until an
// operator calls `deactivateAnnouncement` or a player dismisses it, exactly as
// before. Nothing anywhere reads an INACTIVE doc from either collection (the
// sole reader is `LiveOps.tsx`, on `active == true` / `isActive == true`), and we
// deactivate rather than delete so the history survives for any future recap.
//
// Shape: opportunistic — it piggybacks on the next staff-driven live-ops write
// instead of a new scheduled function (deploy cost) or a new callable (which the
// callable-coverage guard would fail until a test exists).

/**
 * Mirror of `SCORE_NOTICE_TTL_MS` in `apps/play-web/src/components/LiveOps.tsx`.
 * If that TTL ever grows, this must grow with it — a smaller value here would
 * retire a notice the client would still be showing.
 */
const SCORE_NOTICE_TTL_MS = 10 * 60 * 1000;

/**
 * Extra slack on top of the TTL before the server retires a notice. The TTL is
 * evaluated against each PHONE's clock, so a phone running slow could still be
 * counting down a notice the server considers expired; this makes the server the
 * strictly later of the two and keeps the sweep invisible.
 */
const SCORE_NOTICE_SWEEP_GRACE_MS = 60 * 1000;

/**
 * Hard cap on documents examined per collection per sweep. Bounds both the read
 * cost of the sweep itself and the resulting batch: 2 × 40 = 80 writes, far under
 * the 500-op WriteBatch ceiling (`MAX_BATCH_OPS = 450`), so this sweep is bounded
 * by construction and never needs `chunk`/`deleteDocsInChunks`.
 */
const LIVE_OPS_SWEEP_LIMIT = 40;

/**
 * Retire live-ops documents that have outlived their own visibility rules.
 * Best-effort and total: it NEVER throws, because every caller has already
 * completed the operation the staff member actually asked for.
 */
async function sweepStaleLiveOps(ownerUid: string, gameId: string, runId: string): Promise<void> {
  try {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const runPath = FIRESTORE_PATHS.run(ownerUid, gameId, runId);
    const batch = db.batch();
    let ops = 0;

    // Score notices. The `createdAt` range does the filtering server-side so a
    // quiet run reads ZERO documents — the sweep costs nothing when there is
    // nothing to clear. Comparing ISO strings lexicographically is chronological
    // here because every writer stamps `new Date().toISOString()`: fixed-width,
    // always UTC. The range also excludes any legacy doc with no `createdAt`,
    // which is the fail-closed outcome we want (unknown age ⇒ leave it alone).
    // `kind` is filtered in memory rather than in the query on purpose: a third
    // equality would need a new composite index, and the range already keeps the
    // candidate set tiny.
    const noticeCutoff = new Date(now - SCORE_NOTICE_TTL_MS - SCORE_NOTICE_SWEEP_GRACE_MS).toISOString();
    const staleNotices = await db
      .collection(`${runPath}/${COLLECTIONS.ANNOUNCEMENTS}`)
      .where('active', '==', true)
      .where('createdAt', '<', noticeCutoff)
      .orderBy('createdAt', 'asc')
      .limit(LIVE_OPS_SWEEP_LIMIT)
      .get();
    for (const doc of staleNotices.docs) {
      // Only a score notice self-expires. A `kind:'announcement'` doc (or a
      // legacy doc with no `kind` at all, which the type says means
      // 'announcement') stays active however old it is — retiring one of those
      // WOULD be the "hid a live announcement mid-game" failure.
      if ((doc.data() as { kind?: string }).kind !== 'score') continue;
      batch.update(doc.ref, { active: false, deactivatedAt: nowIso });
      ops++;
    }

    // Flash missions. Their lifetime is a per-doc `expiresAt` (the TTL is caller
    // supplied), so there is no `createdAt` cutoff that would be correct for all
    // of them, and no index on (isActive, expiresAt) to range on. Instead we scan
    // the oldest still-active ones and expire in memory. That is self-limiting:
    // because this sweep retires them, the active set stays down to the handful
    // that are genuinely live, so the scan reads a handful too.
    const activeFlashes = await db
      .collection(`${runPath}/${COLLECTIONS.FLASH_MISSIONS}`)
      .where('isActive', '==', true)
      .orderBy('createdAt', 'asc')
      .limit(LIVE_OPS_SWEEP_LIMIT)
      .get();
    for (const doc of activeFlashes.docs) {
      const expiresAt = (doc.data() as { expiresAt?: unknown }).expiresAt;
      if (typeof expiresAt !== 'string') continue;
      const expiresMs = Date.parse(expiresAt);
      // An unparseable stamp is not proof of expiry — leave it live and let the
      // client keep deciding, same fail-open posture as the rest of the app.
      if (!Number.isFinite(expiresMs) || expiresMs > now) continue;
      batch.update(doc.ref, { isActive: false, deactivatedAt: nowIso });
      ops++;
    }

    if (ops > 0) await batch.commit();
  } catch (e) {
    functions.logger.warn('sweepStaleLiveOps skipped', { ownerUid, gameId, runId, err: String(e) });
  }
}


// ─── pushAnnouncement ─────────────────────────────────────────────────────────

export const pushAnnouncement = loggedCallable('pushAnnouncement', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'broadcast');
  const { ownerUid, gameId, runId, message, messageHe, teamId } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    message: string;
    messageHe?: string;
    teamId?: string;   // targeted-announcements: absent ⇒ global broadcast
  };

  // Bound the broadcast text: it is pushed to every participant's screen, so an
  // oversized message would disrupt the whole run (and bloat the doc).
  const cleanMsg = validate(() => requireString(message, 'message', MAX_MESSAGE_LEN));
  const cleanMsgHe = validate(() => optionalString(messageHe, 'messageHe', MAX_MESSAGE_LEN));

  // Targeted announcements (change: targeted-announcements): when a teamId is given,
  // validate it and verify the team doc exists so a typo'd console call fails loud
  // (`not-found`) instead of silently addressing nobody. Client-side visibility is a
  // courtesy, not access control — see `announcementVisibleTo` + the rules comment.
  let cleanTeamId: string | undefined;
  let teamName: string | undefined;
  if (teamId !== undefined && teamId !== '') {
    cleanTeamId = validate(() => requireString(teamId, 'teamId', 128));
    const teamSnap = await db.doc(FIRESTORE_PATHS.team(ownerUid, gameId, runId, cleanTeamId)).get();
    if (!teamSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Team not found');
    }
    teamName = (teamSnap.data() as { displayName?: string } | undefined)?.displayName;
  }

  const ref = db
    .collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/announcements`)
    .doc();

  await ref.set({
    id: ref.id,
    message: cleanMsg,
    messageHe: cleanMsgHe ?? cleanMsg,
    kind: 'announcement',
    active: true,
    createdAt: new Date().toISOString(),
    createdBy: context.auth!.uid,
    ...(cleanTeamId ? { teamId: cleanTeamId } : {}),
  });

  // Mirror to Slack/Teams if the game has a webhook configured (best-effort). A
  // targeted announcement prefixes the addressed team so the ops channel sees who
  // it went to.
  const mirrorMsg = cleanTeamId ? `[→ ${teamName || cleanTeamId}] ${cleanMsg}` : cleanMsg;
  await mirrorToChat(ownerUid, gameId, { kind: 'announcement', message: mirrorMsg });

  // Opportunistic: retire anything that has outlived its own visibility rules, so
  // the banner just pushed isn't competing for a slot in the client's bounded
  // newest-first window with notices nobody is being shown. AFTER the write, so a
  // sweep failure can never cost the announcement itself (it also cannot throw).
  await sweepStaleLiveOps(ownerUid, gameId, runId);

  return { announcementId: ref.id };
});


// ─── deactivateAnnouncement ───────────────────────────────────────────────────

export const deactivateAnnouncement = loggedCallable('deactivateAnnouncement', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'broadcast');
  const { ownerUid, gameId, runId, announcementId } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    announcementId: string;
  };

  await db
    .doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/announcements/${announcementId}`)
    .update({ active: false, deactivatedAt: new Date().toISOString() });

  return { ok: true };
});


// ─── Flash missions v2: take it, do it, get scored, go back (change: flash-missions-v2) ──────
//
// Field report 2026-09-27: the organizer pushed "first team to the farm gets 25 points" and could
// then do nothing with it. A flash mission can now be TAKEN ("לקחתי") by the first team or by any
// team (per mission), done with a button, a photo or a video, approved (or approved automatically),
// awarded to a team by hand, and ended early. It is its own run-scoped object: scoring goes through
// the score ledger and the team's current mission is SUSPENDED (not skipped) while it is out, so
// nothing here touches routing, stage completion or the template.

const FLASH_MODES = ['first', 'many'] as const;
const FLASH_DONE_BY = ['announce', 'button', 'photo', 'video'] as const;

function flashRef(ownerUid: string, gameId: string, runId: string, flashId: string) {
  return db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/flashMissions/${flashId}`);
}

/** In a transaction: bring the team back from `flashId` to the mission it was on, time intact. */
function resumeFromFlash(team: RunTeam, flashId: string, nowMs: number): Partial<RunTeam> & Record<string, unknown> | null {
  const s = team.flashSuspension;
  if (!s || s.flashId !== flashId) return null;
  const stages = team.stages.map((st) => ({
    ...st,
    tasks: st.tasks.map((r) => {
      if (!s.taskId || r.taskId !== s.taskId || r.status !== 'assigned') return r;
      const moved = resumedStartedAt(r.startedAt, s.at, nowMs);
      // composer-v2-phase0: a located mission's limit counts from arrival, so the arrival moves too.
      const movedArrival = r.arrivedAt ? resumedStartedAt(r.arrivedAt, s.at, nowMs) : null;
      return moved ? { ...r, startedAt: moved, ...(movedArrival ? { arrivedAt: movedArrival } : {}) } : r;
    }),
  }));
  return { stages, flashSuspension: admin.firestore.FieldValue.delete() as never };
}

/**
 * The ledger reason for a flash-mission award: the mission's own title, as the organizer wrote it.
 * It used to be the fixed English "flash mission", which the Hebrew console printed under its own
 * "משימת בזק" label (overnight 2026-09-29): it said nothing, in the wrong language.
 */
function flashReason(flash: object | null | undefined): string {
  const f = (flash ?? {}) as { title?: unknown; titleHe?: unknown };
  const he = typeof f.titleHe === 'string' ? f.titleHe.trim() : '';
  const en = typeof f.title === 'string' ? f.title.trim() : '';
  return (he || en).slice(0, 200);
}

/** In a transaction: add `points` to the team as a flash-mission award (ledger kind 'flash'). */
function flashAward(team: RunTeam & { bonusPenalty?: number; scoreLedger?: unknown[] }, points: number, flashId: string, reason: string, by: string, nowIso: string) {
  const p = team.bonusPenalty ?? 0;
  return {
    bonusPenalty: nextBonusPenalty(p, points),
    score: (team.score ?? 0) + points,
    scoreLedger: appendScoreLedger(team.scoreLedger, [{ at: nowIso, delta: points, kind: 'flash', reason, by, flashId }]),
  };
}

export const reviewFlashMission = loggedCallable('reviewFlashMission', async (data, context) => {
  const { ownerUid, gameId, runId, flashId, teamId, action, retry: rawRetry } = data as {
    ownerUid: string; gameId: string; runId: string; flashId: string; teamId: string; action: 'approve' | 'reject' | 'award';
    // flash-reject-choice: on a reject, true = "another try for this team", else "open it up".
    retry?: boolean | null;
  };
  const retry = rawRetry === true;
  const operatorId = await assertStaffCan(context, ownerUid, runId, 'review');
  await enforceRateLimit(operatorId, 'reviewFlashMission');
  const id = validate(() => requireString(flashId, 'flashId', 128));
  const tid = validate(() => requireString(teamId, 'teamId', 128));
  if (!['approve', 'reject', 'award'].includes(action)) throw new functions.https.HttpsError('invalid-argument', 'action must be approve, reject or award');
  const ref = flashRef(ownerUid, gameId, runId, id);
  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${tid}`);
  const by = (context.auth?.token as { staffName?: string } | undefined)?.staffName ?? 'organizer';
  const nowIso = new Date().toISOString();
  let awarded = 0;
  await db.runTransaction(async (tx) => {
    const [f, t] = await Promise.all([tx.get(ref), tx.get(teamRef)]);
    if (!f.exists) throw new functions.https.HttpsError('not-found', 'Flash mission not found');
    if (!t.exists) throw new functions.https.HttpsError('not-found', 'Team not found');
    const flash = f.data() as FlashMissionDoc;
    const team = t.data() as RunTeam & { bonusPenalty?: number; scoreLedger?: unknown[] };
    // D6: the claim lives on the team; the flash document holds only `takenBy` (first mode).
    const claim = team.flashClaims?.[id];
    const points = Math.max(0, Math.round(Number(flash.bonusPoints ?? 0)));
    if (action === 'reject') {
      if (claim?.status !== 'submitted') throw new functions.https.HttpsError('failed-precondition', 'Nothing to reject');
      tx.update(teamRef, {
        [`flashClaims.${id}.status`]: 'rejected', [`flashClaims.${id}.reviewedAt`]: nowIso,
        // flash-reject-choice (Ahiya, 2026-10-06): the organizer chooses another try or opening it up.
        [`flashClaims.${id}.retryAllowed`]: retry ? true : admin.firestore.FieldValue.delete(),
        updatedAt: nowIso,
      });
      // "Open it up" frees a first-team mission for the other teams; "another try" keeps it with
      // this team, so nobody takes it while they film again.
      if (!retry && flash.claimMode === 'first' && flash.takenBy === tid) tx.update(ref, { takenBy: admin.firestore.FieldValue.delete() });
      return;
    }
    if (action === 'approve' && claim?.status !== 'submitted') throw new functions.https.HttpsError('failed-precondition', 'Nothing to approve');
    if (claim?.status === 'approved') throw new functions.https.HttpsError('failed-precondition', 'Already awarded');
    // An award by hand in first mode makes that team the holder, so the phones say it is taken.
    if (flash.claimMode === 'first' && !flash.takenBy) tx.update(ref, { takenBy: tid });
    tx.update(teamRef, {
      [`flashClaims.${id}`]: { ...(claim ?? {}), at: claim?.at ?? nowIso, status: 'approved', reviewedAt: nowIso },
      ...(points > 0 ? flashAward(team, points, id, flashReason(flash), by, nowIso) : {}),
      updatedAt: nowIso,
    });
    if (points > 0) awarded = points;
  });
  await writeAuditLog({
    ownerUid, gameId, runId, teamId: tid, operatorId,
    actionType: action === 'reject' ? 'flash_rejected' : 'flash_awarded',
    previousValue: '', newValue: String(awarded), reason: action === 'reject' && retry ? 'reject:retry' : action, flashId: id,
  });
  if (awarded > 0) await maybeRefreshLeaderboardSnapshot(ownerUid, gameId, runId, { force: true });
  return { ok: true, awarded };
});

export const deactivateFlashMission = loggedCallable('deactivateFlashMission', async (data, context) => {
  const { ownerUid, gameId, runId, flashId } = data as { ownerUid: string; gameId: string; runId: string; flashId: string };
  const operatorId = await assertStaffCan(context, ownerUid, runId, 'broadcast');
  await enforceRateLimit(operatorId, 'deactivateFlashMission');
  const id = validate(() => requireString(flashId, 'flashId', 128));
  const ref = flashRef(ownerUid, gameId, runId, id);
  const snap = await ref.get();
  if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Flash mission not found');
  const now = new Date();
  await ref.update({ isActive: false, endedAt: now.toISOString() });
  // Every team still out on it goes back to its mission. D6: found by its suspension (a single-field
  // equality, served by the automatic index) rather than by a claims map on the flash document.
  const out = await db.collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams`)
    .where('flashSuspension.flashId', '==', id).get();
  for (const d of out.docs) {
    const teamId = d.id;
    const teamRef = d.ref;
    await db.runTransaction(async (tx) => {
      const t = await tx.get(teamRef);
      if (!t.exists) return;
      const back = resumeFromFlash(t.data() as RunTeam, id, now.getTime());
      if (back) tx.update(teamRef, { ...back, updatedAt: now.toISOString() });
    }).catch((e) => functions.logger.warn('deactivateFlashMission resume failed', { runId, teamId, err: String(e) }));
  }
  await writeAuditLog({ ownerUid, gameId, runId, operatorId, actionType: 'flash_ended', previousValue: 'active', newValue: 'ended', reason: '', flashId: id });
  return { ok: true };
});

export const claimFlashMission = loggedCallable('claimFlashMission', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'claimFlashMission');
  const { flashId, ownerUid, gameId, runId, code } = data as { flashId?: string; ownerUid?: string; gameId?: string; runId?: string; code?: string };
  const id = validate(() => requireString(flashId, 'flashId', 128));
  const { ctx, teamId, teamRef } = await resolveCallerTeam(uid, { ownerUid, gameId, runId, code }, { requireController: true });
  const ref = flashRef(ctx.ownerUid, ctx.gameId, ctx.runId, id);
  const nowIso = new Date().toISOString();
  await db.runTransaction(async (tx) => {
    const [f, t] = await Promise.all([tx.get(ref), tx.get(teamRef)]);
    if (!f.exists) throw new functions.https.HttpsError('not-found', 'Flash mission not found');
    const flash = f.data() as FlashMissionDoc;
    const team = t.data() as RunTeam;
    const verdict = flashClaimVerdict({ flash, flashId: id, teamId, team, nowMs: Date.now() });
    if (verdict !== 'ok') throw new functions.https.HttpsError('failed-precondition', `FLASH_${verdict.toUpperCase()}`);
    // D6: ONLY first mode writes the flash document (its holder), so a "many" flash costs every
    // listening phone nothing per claim, and many teams claiming at once never contend on one doc.
    // Two first-mode claims racing both write `takenBy`: the transaction retries the loser, which
    // then reads the holder and is refused 'taken'.
    if (flash.claimMode === 'first') tx.update(ref, { takenBy: teamId });
    tx.update(teamRef, {
      [`flashClaims.${id}`]: { at: nowIso, status: 'claimed' },
      flashSuspension: { flashId: id, taskId: team.activeTaskId ?? null, at: nowIso },
      updatedAt: nowIso,
    });
  });
  return { ok: true };
});

export const releaseFlashMission = loggedCallable('releaseFlashMission', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'releaseFlashMission');
  const { flashId, ownerUid, gameId, runId, code } = data as { flashId?: string; ownerUid?: string; gameId?: string; runId?: string; code?: string };
  const id = validate(() => requireString(flashId, 'flashId', 128));
  const { ctx, teamId, teamRef } = await resolveCallerTeam(uid, { ownerUid, gameId, runId, code }, { requireController: true });
  const ref = flashRef(ctx.ownerUid, ctx.gameId, ctx.runId, id);
  const now = new Date();
  await db.runTransaction(async (tx) => {
    const [f, t] = await Promise.all([tx.get(ref), tx.get(teamRef)]);
    const team = t.data() as RunTeam;
    const claim = team?.flashClaims?.[id];
    const flash = f.data() as FlashMissionDoc | undefined;
    if (claim?.status === 'claimed' && flash?.takenBy === teamId) tx.update(ref, { takenBy: admin.firestore.FieldValue.delete() });
    const back = resumeFromFlash(team, id, now.getTime());
    if (back || claim?.status === 'claimed') {
      tx.update(teamRef, {
        ...(back ?? {}),
        ...(claim?.status === 'claimed' ? { [`flashClaims.${id}.status`]: 'released' } : {}),
        updatedAt: now.toISOString(),
      });
    }
  });
  return { ok: true };
});

export const submitFlashMission = loggedCallable('submitFlashMission', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'submitFlashMission');
  const { flashId, ownerUid, gameId, runId, code, mediaUrl: rawMedia, posterUrl: rawPoster } = data as {
    flashId?: string; ownerUid?: string; gameId?: string; runId?: string; code?: string; mediaUrl?: string; posterUrl?: string;
  };
  const id = validate(() => requireString(flashId, 'flashId', 128));
  const { ctx, teamId, teamRef } = await resolveCallerTeam(uid, { ownerUid, gameId, runId, code }, { requireController: true });
  const ref = flashRef(ctx.ownerUid, ctx.gameId, ctx.runId, id);
  const pre = (await ref.get()).data() as FlashMissionDoc | undefined;
  if (!pre) throw new functions.https.HttpsError('not-found', 'Flash mission not found');
  const needsMedia = pre.doneBy === 'photo' || pre.doneBy === 'video';
  if (needsMedia) validate(() => requireStorageUrl(rawMedia, ctx.runId, uid, storageOriginOpts()));
  const poster = typeof rawPoster === 'string' && rawPoster.trim() ? rawPoster.trim() : undefined;
  if (poster) validate(() => requireStorageUrl(poster, ctx.runId, uid, storageOriginOpts()));
  const now = new Date();
  const nowIso = now.toISOString();
  let approved = false;
  await db.runTransaction(async (tx) => {
    const [f, t] = await Promise.all([tx.get(ref), tx.get(teamRef)]);
    const flash = f.data() as FlashMissionDoc;
    const team = t.data() as RunTeam & { bonusPenalty?: number; scoreLedger?: unknown[] };
    const claim = team.flashClaims?.[id];
    if (claim?.status !== 'claimed') {
      throw new functions.https.HttpsError('failed-precondition', 'FLASH_NOT_CLAIMED');
    }
    approved = flash?.requiresApproval !== true;
    const back = resumeFromFlash(team, id, now.getTime()) ?? {};
    const points = Math.max(0, Math.round(Number(flash?.bonusPoints ?? 0)));
    const award = approved && points > 0 ? flashAward(team, points, id, flashReason(flash), 'auto', nowIso) : {};
    // D6: the sending is recorded on the TEAM only; the flash document is not written.
    tx.update(teamRef, {
      [`flashClaims.${id}`]: {
        at: claim.at ?? nowIso, status: approved ? 'approved' : 'submitted', submittedAt: nowIso,
        ...(needsMedia ? { mediaUrl: String(rawMedia) } : {}), ...(poster ? { posterUrl: poster } : {}),
        ...(approved ? { reviewedAt: nowIso } : {}),
      },
      ...back, ...award, updatedAt: nowIso,
    });
  });
  // THROTTLED, never forced (overnight 2026-09-29): a "many" flash mission sends every team's
  // submission within seconds, and a forced refresh reads every team each time (measured 20 reads
  // per sending at 12 teams; ~10,000 for one flash at 100 teams). The 20 s refresh carries it.
  if (approved) await maybeRefreshLeaderboardSnapshot(ctx.ownerUid, ctx.gameId, ctx.runId);
  return { ok: true, approved };
});

// ─── pushFlashMission ─────────────────────────────────────────────────────────

export const pushFlashMission = loggedCallable('pushFlashMission', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'broadcast');
  const {
    ownerUid, gameId, runId,
    title, titleHe, description, descriptionHe,
    bonusPoints, ttlSeconds, claimMode, doneBy, requiresApproval,
  } = data as {
    claimMode?: unknown; doneBy?: unknown; requiresApproval?: unknown;
    ownerUid: string;
    gameId: string;
    runId: string;
    title: string;
    titleHe?: string;
    description?: string;
    descriptionHe?: string;
    bonusPoints: number;
    ttlSeconds: number;
  };
  // Nothing is scored on a prepared run (change: prepared-run).
  await assertRunOpenAt(ownerUid, gameId, runId);

  // Bound the broadcast text (shown to every participant).
  const cleanTitle = validate(() => requireString(title, 'title', MAX_MESSAGE_LEN));
  const cleanTitleHe = validate(() => optionalString(titleHe, 'titleHe', MAX_MESSAGE_LEN));
  const cleanDesc = validate(() => optionalString(description, 'description', MAX_MESSAGE_LEN));
  const cleanDescHe = validate(() => optionalString(descriptionHe, 'descriptionHe', MAX_MESSAGE_LEN));
  const ttl     = Number(ttlSeconds) > 0 ? Number(ttlSeconds) : 300;
  const bonus   = Number(bonusPoints) >= 0 ? Number(bonusPoints) : 0;
  const nowIso  = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

  const ref = db
    .collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/flashMissions`)
    .doc();

  await ref.set({
    id: ref.id,
    title: cleanTitle,
    titleHe: cleanTitleHe ?? cleanTitle,
    description: cleanDesc ?? '',
    descriptionHe: cleanDescHe ?? cleanDesc ?? '',
    bonusPoints: bonus,
    expiresAt,
    isActive: true,
    createdAt: nowIso,
    createdBy: context.auth!.uid,
    // flash-missions-v2: how it is taken and done. Absent (an older console) = announce only, as before.
    ...((FLASH_MODES as readonly unknown[]).includes(claimMode) && (FLASH_DONE_BY as readonly unknown[]).includes(doneBy)
      ? { claimMode, doneBy, requiresApproval: requiresApproval === true }
      : {}),
  });

  // Mirror to Slack/Teams if the game has a webhook configured (best-effort).
  await mirrorToChat(ownerUid, gameId, {
    kind: 'flashMission', title: cleanTitle, message: cleanDesc ?? '', bonusPoints: bonus,
  });

  // Opportunistic sweep (see sweepStaleLiveOps): this is the write that most often
  // follows a batch of missions having quietly expired, so it is the cheapest
  // moment to retire them. Never throws; the mission above is already live.
  await sweepStaleLiveOps(ownerUid, gameId, runId);

  return { id: ref.id, expiresAt };
});





// ─── Live photo feed (change: live-photo-feed) ─────────────────────────────────
// Broadcast an APPROVED photo to the run's shared feed. Best-effort: a feed
// failure must never fail (or slow-fail) the photo approval itself — the task
// completion already happened. Plain `.set()` on a brand-new doc; no transaction
// is added to the photo-approval paths (hot-path lesson: never txn in the
// completeTask path).
async function writeFeedItem(
  ownerUid: string,
  gameId: string,
  runId: string,
  entry: {
    taskId: string; taskTitle: string; teamId: string; teamName: string; photoUrl: string;
    // run-media-gallery-and-video-feed: only ever 'video' in practice (a 'photo'
    // caller can simply omit it — absent already means photo on read).
    mediaKind?: MediaKind;
    // video-upload-speed D7: omitted (never null) when absent.
    posterUrl?: string;
    mediaDurationSec?: number;
  },
): Promise<void> {
  try {
    const ref = db.collection(FIRESTORE_PATHS.feedItemsCol(ownerUid, gameId, runId)).doc();
    const item: FeedItem = {
      id: ref.id,
      taskId: entry.taskId,
      taskTitle: entry.taskTitle,
      teamId: entry.teamId,
      teamName: entry.teamName,
      photoUrl: entry.photoUrl,
      ...(entry.mediaKind && entry.mediaKind !== 'photo' ? { mediaKind: entry.mediaKind } : {}),
      ...(entry.posterUrl ? { posterUrl: entry.posterUrl } : {}),
      ...(entry.mediaDurationSec !== undefined ? { mediaDurationSec: entry.mediaDurationSec } : {}),
      reactions: {},
      reactedBy: {},
      active: true,
      createdAt: new Date().toISOString(),
    };
    await ref.set(item);
  } catch (e) {
    functions.logger.warn('writeFeedItem failed (feed is best-effort)', { runId, err: String(e) });
  }
}


// Run membership shared by every feed callable (change: feed-ugc-safety
// refactor — reactToFeedItem and reportFeedItem had identical copy-pasted
// try/catch bodies; this is the single source of truth for both). A
// participant of THIS run (any attached device) is allowed and their teamId
// is returned; the owner and run-scoped staff are also allowed (returns
// undefined — they have no team); a stranger is denied. Authz semantics are
// IDENTICAL to the pre-refactor inline bodies.
async function assertRunMemberOrStaff(
  uid: string,
  context: functions.https.CallableContext,
  ctx: { ownerUid: string; gameId: string; runId: string },
): Promise<string | undefined> {
  try {
    const { teamId } = await resolveCallerTeam(uid, ctx);
    return teamId;
  } catch {
    await assertStaffCan(context, ctx.ownerUid, ctx.runId, 'broadcast');
    return undefined;
  }
}

// ─── reactToFeedItem (change: live-photo-feed) ─────────────────────────────────
// One emoji reaction per uid per feed item; re-reacting switches the emoji and
// never double-counts (pure applyReaction reducer inside a transaction).
export const reactToFeedItem = loggedCallable('reactToFeedItem', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'reactToFeedItem');
  const { ownerUid, gameId, runId, itemId, emoji } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    itemId: string;
    emoji: string;
  };
  if (!ownerUid || !gameId || !runId || !itemId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId, itemId required');
  }

  // Run membership: a participant of THIS run (any attached device) may react;
  // the owner and run-scoped staff may too. Strangers are denied.
  await assertRunMemberOrStaff(uid, context, { ownerUid, gameId, runId });

  const itemRef = db.doc(FIRESTORE_PATHS.feedItem(ownerUid, gameId, runId, itemId));
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(itemRef);
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Feed item not found');
    const item = snap.data() as FeedItem;
    if (item.active === false) throw new functions.https.HttpsError('not-found', 'Feed item not found');
    let applied;
    try {
      applied = applyReaction(item, uid, emoji);
    } catch {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid reaction emoji');
    }
    if (applied.changed) {
      // Real nested objects (whole-map replace) — never dotted .set({merge}) keys.
      tx.update(itemRef, { reactions: applied.reactions, reactedBy: applied.reactedBy });
    }
    return { changed: applied.changed, reactions: applied.reactions };
  });

  return { ok: true, ...result };
});


// ─── reportFeedItem (change: feed-ugc-safety) ──────────────────────────────────
// Any run participant (any device on any team), staff, or the owner may report a
// feed item from a closed reason set. Reports auto-hide an item at
// FEED_AUTO_HIDE_REPORTS distinct reporterKeys via the pure applyReport reducer.
//
// DESIGN AMENDMENT: reportedBy is keyed by the caller's **teamId**, not uid —
// shared team devices (multiple uids per team) would otherwise let one team
// reach the auto-hide threshold by itself. A staff/owner reporter (no team) is
// keyed by the sentinel `staff:<uid>`.
export const reportFeedItem = loggedCallable('reportFeedItem', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'reportFeedItem');
  const { ownerUid, gameId, runId, itemId, reason } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    itemId: string;
    reason: string;
  };
  if (!ownerUid || !gameId || !runId || !itemId) {
    throw new functions.https.HttpsError('invalid-argument', 'ownerUid, gameId, runId, itemId required');
  }
  if (!(FEED_REPORT_REASONS as readonly string[]).includes(reason)) {
    throw new functions.https.HttpsError('invalid-argument', 'Invalid report reason');
  }

  // Run membership: a participant of THIS run (any attached device) may report;
  // the owner and run-scoped staff may too. Strangers are denied. Resolve the
  // reporter's teamId for the distinctness key (see DESIGN AMENDMENT above); a
  // staff/owner reporter has no team, so falls back to the sentinel below.
  const teamId = await assertRunMemberOrStaff(uid, context, { ownerUid, gameId, runId });
  const reporterKey = teamId ?? `staff:${uid}`;

  const itemRef = db.doc(FIRESTORE_PATHS.feedItem(ownerUid, gameId, runId, itemId));
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(itemRef);
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Feed item not found');
    const item = snap.data() as FeedItem;
    // Unlike reactToFeedItem, an already-inactive item still accepts reports —
    // reporting an item a rival already got auto-hidden must stay idempotent.
    const applied = applyReport(item, reporterKey, reason);
    // Whole nested map (never dotted .set({merge}) keys); scalars alongside.
    const update: Record<string, unknown> = {
      reportedBy: applied.reportedBy,
      reportCount: applied.reportCount,
      active: applied.active,
    };
    if (applied.hidden) {
      update.hiddenAt = applied.hiddenAt;
      update.hiddenBy = applied.hiddenBy;
    }
    tx.update(itemRef, update);
    return { reportCount: applied.reportCount, hidden: applied.hidden };
  });

  return { ok: true, ...result };
});


// ─── hideFeedItem (change: live-photo-feed) ────────────────────────────────────
// Moderation: staff/owner hides a feed item (listener filters active == true).
// Same shape as deactivateAnnouncement. `restore` (change: feed-ugc-safety)
// reverses an auto-hide (or a staff hide) and disarms future auto-hiding for
// this item via `reportsCleared` — authz stays identical for both directions.
export const hideFeedItem = loggedCallable('hideFeedItem', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'feed');
  const { ownerUid, gameId, runId, itemId, restore } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    itemId: string;
    restore?: boolean;
  };
  if (!itemId) throw new functions.https.HttpsError('invalid-argument', 'itemId required');

  const itemRef = db.doc(FIRESTORE_PATHS.feedItem(ownerUid, gameId, runId, itemId));
  if (restore) {
    await itemRef.update({
      active: true,
      hiddenAt: admin.firestore.FieldValue.delete(),
      hiddenBy: admin.firestore.FieldValue.delete(),
      reportsCleared: true,
    });
  } else {
    await itemRef.update({ active: false, hiddenAt: new Date().toISOString(), hiddenBy: context.auth!.uid });
  }

  return { ok: true };
});


// ─── Station callables ────────────────────────────────────────────────────────

export const verifyStationCode = loggedCallable('verifyStationCode', async (data, context) => {
  requireAuth(context);
  const uid = context.auth!.uid;
  await enforceRateLimit(uid, 'verifyStationCode');
  const { ownerUid, gameId, runId, teamId, taskId, code } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId: string;
    taskId: string;
    code: string;
  };

  if (!code?.trim()) throw new functions.https.HttpsError('invalid-argument', 'code required');
  // Shared team devices: resolve the team this uid is ATTACHED to (founding
  // device or an attached phone) and require the controller role to mutate.
  const { teamId: resolvedTeamId, team } = await resolveCallerTeam(
    uid, { ownerUid, gameId, runId }, { requireController: true },
  );
  // Staff hold (staff-console-field-ops) — before the code comparison, so a held
  // team cannot use this path as a code oracle while parked.
  assertTeamMayAdvance(team);
  // IDOR guard (auth-anticheat row 38): a participant may only verify for their
  // OWN team. A payload teamId that isn't the caller's team is rejected.
  if (teamId && teamId !== resolvedTeamId) {
    throw new functions.https.HttpsError('permission-denied', 'Cannot act on another team');
  }
  // WO-2: close the locked/future-stage oracle BEFORE the code comparison — a
  // wrong code and a correct code on a locked stage now throw the identical
  // "stage not active" error instead of 'Incorrect code' vs a stage error.
  assertStageActiveForTask(team, taskId);
  // Only the station the team was handed (deploy check 2026-10-23), also before the comparison.
  assertTeamHoldsTask(team, taskId);

  const gameSnap = await db.doc(`users/${ownerUid}/games/${gameId}`).get();
  if (!gameSnap.exists) throw new functions.https.HttpsError('not-found', 'Game not found');

  const game = gameSnap.data() as {
    stages: {
      tasks: {
        id: string;
        hintAutoRevealAttempts?: number;
        releaseAt?: string;
        releaseAfterMinutes?: number;
        expiresAfterMinutes?: number;
        expiresAt?: string;
        timeLimitMinutes?: number;
        smart?: { secretCode?: string; attemptLimit?: number };
        type?: string;
        answerOutcomes?: AnswerOutcome[];
        unmatchedPoints?: number | null;
      }[];
    }[];
  };
  let stationTask: (typeof game.stages)[number]['tasks'][number] | undefined;
  for (const stage of game.stages) {
    const task = stage.tasks.find((t) => t.id === taskId);
    if (task) { stationTask = task; break; }
  }

  if (!stationTask) {
    throw new functions.https.HttpsError('not-found', 'Task not found in game');
  }

  // wave-h #2: an EXPIRED / not-yet-RELEASED smart_station is refused by its own
  // completion callable, exactly as completeTask does — the shared
  // completeTaskForTeam choke point never carried this gate, so each wrapper must.
  // Otherwise a station that expires WHILE a team holds it could still be scored by
  // POSTing the code afterward (or a scheduled station completed before its window).
  // Loads the run once, only when the task actually carries a schedule/expiry gate.
  // mission-time-limit: this team's own countdown.
  assertWithinTimeLimit(team, stationTask);
  if (hasScheduleGate(stationTask)) {
    const runSnap = await db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}`).get();
    const launchedAt = (runSnap.data() as { launchedAt?: string } | undefined)?.launchedAt;
    if (!isReleased(stationTask, launchedAt, Date.now())) {
      throw new functions.https.HttpsError('failed-precondition', 'This task is not available yet');
    }
    if (isExpired(stationTask, launchedAt, Date.now())) {
      throw new functions.https.HttpsError('failed-precondition', 'This task has expired');
    }
  }

  // wave-h #1: enforce the station's attemptLimit (mirrors submitTaskAnswer's cap at
  // runs/index.ts). The per team/task wrong-code count already lives in
  // team.taskAttempts[taskId] (incremented below); refuse once the cap is reached
  // BEFORE the compare — even a correct code is blocked once locked, so a short /
  // numeric secretCode can't be brute-forced. Previously the cap was only COUNTED
  // here, never enforced (a silent no-op vs the same control on a quiz).
  const stationAttemptLimit = stationTask.smart?.attemptLimit;
  if (stationAttemptLimit && stationAttemptLimit > 0) {
    const attempts = (team as { taskAttempts?: Record<string, number> }).taskAttempts?.[taskId] ?? 0;
    if (attemptLimitReached(attempts, stationAttemptLimit)) {
      throw new functions.https.HttpsError('resource-exhausted', 'No attempts left for this task');
    }
  }

  const expectedCode = stationTask.smart?.secretCode;
  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${resolvedTeamId}`);
  // answer-scored-question: a station with SEVERAL codes, each worth its own points
  // (the operator decides which code to hand out). One code keeps today's exact
  // comparison, so no live station is silently re-graded.
  const hasOutcomes = Array.isArray(stationTask.answerOutcomes) && stationTask.answerOutcomes.length > 0;
  const outcome = hasOutcomes ? matchAnswerOutcome({ ...stationTask, type: 'smart_station' }, code) : null;
  // lenient-answers (race 10.12, 38 of 41 refused): spacing, punctuation, niqqud, final
  // letters and joined words no longer decide. Never stricter than the old exact compare.
  const codeOk = hasOutcomes
    ? !!outcome && 'outcomeId' in outcome
    : !!expectedCode && answerTextMatches(code, expectedCode);
  if (!codeOk) {
    // lenient-answers: an answer that is almost right says so (which word, never what it
    // should be) and is not a guess, so it does not spend an attempt.
    const nearMiss = !hasOutcomes && expectedCode ? answerNearMiss(code, expectedCode) : null;
    // Hint auto escalation (change: hint-auto-escalation): a wrong station code
    // is a wrong ATTEMPT — record it (real nested map, never a dotted key in
    // .set({merge})) before rejecting, so a struggling team's free-hint
    // threshold can be reached at a station too. Tracked when a consumer needs
    // it: the task's escalation threshold or its attemptLimit (counting only —
    // enforcing a station attempt cap stays out of scope).
    if (!nearMiss && ((stationTask.hintAutoRevealAttempts ?? 0) > 0 || (stationTask.smart?.attemptLimit ?? 0) > 0)) {
      await teamRef.set(
        { taskAttempts: { [taskId]: admin.firestore.FieldValue.increment(1) } },
        { merge: true },
      );
    }
    // post-run-player-report: the wrong code is recorded too. Best-effort and
    // AFTER the attempt counter: a bookkeeping failure must not turn a wrong code
    // into a 500 — the participant still gets the same 'Incorrect code' refusal.
    await recordStationCodeAttempt(teamRef, taskId, code, false)
      .catch(() => { /* recording is never allowed to fail a submission */ });
    // run-event-log: the run wide record (the answerLog above keeps 6 per team and task).
    await recordRunEvent({ ownerUid, gameId, runId }, 'answer.wrong', {
      teamId: resolvedTeamId, deviceUid: uid, taskId,
      data: {
        typed: code, normalized: normalizeAnswerText(code), callable: 'verifyStationCode',
        nearMiss: nearMiss ? nearMiss.kind : null,
      },
    });
    throw new functions.https.HttpsError('failed-precondition', 'Incorrect code', nearMiss ? { nearMiss } : undefined);
  }

  await recordRunEvent({ ownerUid, gameId, runId }, 'answer.right', {
    teamId: resolvedTeamId, deviceUid: uid, taskId,
    data: { typed: code, normalized: normalizeAnswerText(code), callable: 'verifyStationCode' },
  });
  const now = new Date().toISOString();
  // NB: nest under the `taskVerifications` map via a real nested object. Dotted
  // keys in .set({merge}) become *literal* top-level field names, not map paths.
  await teamRef.set(
    {
      taskVerifications: { [taskId]: { verified: true, verifiedAt: now, verifiedBy: uid } },
    },
    { merge: true },
  );

  // Correct code = task complete → score it, RELEASE the held station slot, and
  // advance the team (WO-1). Mirrors submitStationPhoto/completeTask: without the
  // releaseTask a capped smart_station leaks a slot on every verified check-in, so
  // the next team gets {taskId:null} forever. Guarded on `completed` (idempotent
  // replay must not over-release) and `heldSlot` (never drain a slot this team
  // never reserved). `verifyStationCode` carries no lat/lng → route locationless.
  const { completed } = await completeTaskForTeam(
    ownerUid, gameId, runId, resolvedTeamId, taskId, now,
    // post-run-player-report: the accepted code rides the completion transaction
    // that already rewrites this stage — no extra read, no extra transaction.
    {
      answerLog: buildAnswerLogEntry({ kind: 'station_code', answer: code, correct: true, at: now }),
      ...(outcome && 'outcomeId' in outcome ? { awardOverride: outcome.points, outcomeId: outcome.outcomeId } : {}),
    },
  );
  const outcomeMessage = outcome && 'outcomeId' in outcome ? outcome.message : undefined;
  if (!completed) return { verified: true, already: true, nextTaskId: null };
  // WO Fix 1: the held station slot is released atomically inside completeTaskForTeam.
  const next = await assignNextInActiveStage(ownerUid, gameId, runId, resolvedTeamId, { lat: 0, lng: 0 }, now);
  return { verified: true, nextTaskId: next.taskId ?? null, ...(outcomeMessage ? { message: outcomeMessage } : {}) };
});


export const submitStationPhoto = loggedCallable('submitStationPhoto', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'submitStationPhoto');
  const { ownerUid, gameId, runId, teamId, taskId, photoUrl: rawPhotoUrl, contentType, posterUrl: rawPosterUrl, mediaDurationSec: rawDuration, mediaDeferred: rawDeferred, mediaHash: rawMediaHash } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId: string;
    taskId: string;
    photoUrl?: string;
    // background-media-upload D1: approve now, the file follows through attachSubmissionMedia.
    // Honoured only when the submission would be auto-approved anyway; otherwise nothing is
    // written and the phone uploads first.
    mediaDeferred?: boolean | null;
    // rejected-photo-resend: SHA-256 of the file, hex. Anything else is ignored, never refused.
    mediaHash?: string | null;
    // video-upload-speed D7: a poster frame + the clip's length, both optional. null (an older
    // client, or the callable transport's undefined) is ABSENT, never a refusal.
    posterUrl?: string | null;
    mediaDurationSec?: number | null;
    // audio-tasks: the declared blob content-type. Validated against the task's
    // captureKind below. Photo clients that never send it stay accepted.
    contentType?: string;
  };

  // Shared team devices (team-phones-simple D2): ANY attached phone may send media, not only the
  // one answering for the team. A photo is evidence, not a guess, so two phones sending is at worst
  // two candidates for the organizer (the latest pending one wins). Graded answers stay on one phone:
  // two phones guessing at once would race the same attempt counter and lockout. resolveCallerTeam
  // still refuses a phone that is not attached to the team at all.
  const { teamId: resolvedTeamId, team } = await resolveCallerTeam(
    uid, { ownerUid, gameId, runId }, { requireController: false },
  );
  const senderDevice = (team.devices ?? []).find((d) => d.uid === uid);
  const submittedBy = { uid, name: String(senderDevice?.name ?? (uid === team.id ? team.displayName : '') ?? '').slice(0, 60) };
  // Staff hold (staff-console-field-ops) — a parked team cannot bank a submission.
  assertTeamMayAdvance(team);
  // IDOR guard (auth-anticheat row 38): a participant may only submit for their
  // OWN team. A payload teamId that isn't the caller's team is rejected.
  if (teamId && teamId !== resolvedTeamId) {
    throw new functions.https.HttpsError('permission-denied', 'Cannot act on another team');
  }
  // row 41: the photo must live under the caller's OWN run/team Storage folder
  // (not just any bucket URL) — scoped to runId + uid. Throws invalid-argument.
  // wave-c: against the Storage EMULATOR (dev + playtest tunnel) getDownloadURL()
  // returns an emulator-hosted /v0/b/<bucket>/o/<path> URL, not a production
  // firebasestorage.googleapis.com one — so this guard rejected EVERY real upload
  // locally ("the photo upload has never worked"). FUNCTIONS_EMULATOR is set only by
  // the Functions emulator and is absent in deployed functions, so production keeps
  // the exact old accept-set. The runs/{runId}/teams/{uid}/ prefix (the IDOR guard)
  // is enforced in both modes. See docs/wave-c/photo-upload-fix.md.
  const deferred = rawDeferred === true;
  if (!deferred) validate(() => requireStorageUrl(rawPhotoUrl, runId, uid, storageOriginOpts()));
  const photoUrl: string = deferred ? '' : String(rawPhotoUrl);
  // The poster obeys the SAME folder rule as the media: this run, this phone's own folder.
  const posterUrl = typeof rawPosterUrl === 'string' && rawPosterUrl.trim() ? rawPosterUrl.trim() : undefined;
  if (posterUrl && !deferred) validate(() => requireStorageUrl(posterUrl, runId, uid, storageOriginOpts()));
  // A display hint: out of range is dropped, never refused.
  const mediaDurationSec = mediaDurationForRecord(rawDuration);

  // Check the task's smart config for autoApprove (staffless events). The same
  // snapshot also yields the task title + the photoFeedEnabled gate for the
  // live photo feed (live-photo-feed) — no extra read on this hot path.
  const gameSnap = await db.doc(`users/${ownerUid}/games/${gameId}`).get();
  let autoApprove = false;
  // Kept separate so the log and the return value can say WHICH rule approved this:
  // an organizer who turned the run-wide switch on mid-event needs to be able to tell
  // that from a mission the game itself declared staffless.
  let perTaskAutoApprove = false;
  // The mission's clip length range, for the auto-approve length rule below.
  let taskVideoRange: { videoMinSeconds?: number; videoMaxSeconds?: number } = {};
  let taskTitle = '';
  let feedEnabled = true;
  // wave-f S1: the resolved task's hidden-location flag decides whether its
  // photo may enter the run-wide live feed (shouldFeedTask). Left undefined when
  // the task can't be resolved — shouldFeedTask then fails closed.
  let feedTask: FeedTaskVisibilityInput | undefined;
  // audio-tasks: the task's captureKind rides the SAME snapshot (no extra read).
  let kind: MediaKind = 'photo';
  // wave-h #3: the task's schedule/expiry gate rides the SAME snapshot too — no
  // extra read on the common (no-gate) path. Undefined when the task can't resolve.
  let scheduleGate: { releaseAt?: string; releaseAfterMinutes?: number; expiresAfterMinutes?: number; expiresAt?: string } | undefined;
  // mission-time-limit: the per team countdown, from the same snapshot.
  let timeLimitMinutes: number | undefined;
  // composer-v2-phase0: the pin fields decide whether the limit counts from arrival.
  let limitPlace: { coordinates?: unknown; triggerMode?: unknown; locationless?: boolean; hideLocation?: boolean } = {};
  if (gameSnap.exists) {
    const game = gameSnap.data() as {
      photoFeedEnabled?: boolean;
      stages: { tasks: { id: string; title?: string; hideLocation?: boolean; coordinates?: unknown; triggerMode?: unknown; locationless?: boolean; releaseAt?: string; releaseAfterMinutes?: number; expiresAfterMinutes?: number; expiresAt?: string; timeLimitMinutes?: number; smart?: { autoApprove?: boolean; captureKind?: MediaKind; videoMinSeconds?: number; videoMaxSeconds?: number } }[] }[];
    };
    feedEnabled = game.photoFeedEnabled !== false;
    for (const stage of game.stages) {
      const task = stage.tasks.find((t) => t.id === taskId);
      if (task) {
        autoApprove = task.smart?.autoApprove === true;
        perTaskAutoApprove = autoApprove;
        taskVideoRange = { videoMinSeconds: task.smart?.videoMinSeconds, videoMaxSeconds: task.smart?.videoMaxSeconds };
        taskTitle = task.title ?? '';
        feedTask = { hideLocation: task.hideLocation };
        kind = task.smart?.captureKind === 'audio' || task.smart?.captureKind === 'video'
          ? task.smart.captureKind
          : 'photo';
        scheduleGate = { releaseAt: task.releaseAt, releaseAfterMinutes: task.releaseAfterMinutes, expiresAfterMinutes: task.expiresAfterMinutes, expiresAt: task.expiresAt };
        timeLimitMinutes = task.timeLimitMinutes;
        limitPlace = { coordinates: task.coordinates, triggerMode: task.triggerMode, locationless: task.locationless, hideLocation: task.hideLocation };
        break;
      }
    }
  }

  // The RUN-wide approval switch (change: late-joiner-autostart). In production run
  // ijI9JMITSf8C9heN1Cwp every media submission had to be approved by hand, so the
  // organizer became a full time review queue for a creative-content game and the
  // players' own feedback was "let the host approve the missions faster".
  // `smart.autoApprove` already existed and the server already honoured it, but it
  // is PER TASK — there was no way to say "this run, approve everything".
  //
  // Read from the RUN, never from the game, and only when the task did not already
  // decide: an operational choice written on the template is replayed by every later
  // run. `cachedGetDoc` because the flag is stamped at launch and cannot change
  // during the run, so re-reading it on every submission would be pure waste on a
  // path CLAUDE.md calls out as read-cost sensitive.
  if (!autoApprove) {
    const runCached = await cachedGetDoc<{ autoApproveAllMedia?: boolean }>(
      db, docCachePolicy, FIRESTORE_PATHS.run(ownerUid, gameId, runId),
    );
    autoApprove = runCached.data?.autoApproveAllMedia === true;
  }
  // Owner (2026-09-26): an auto-approved CLIP must still meet the mission's length range. Outside
  // it, or with no length to check, it is not approved automatically: it waits for the organizers,
  // and `lengthHold` tells the phone why. Judged on the length the phone reported; the organizer
  // sees the clip itself before approving.
  let lengthHold: 'short' | 'long' | 'unknown' | undefined;
  if (autoApprove && kind === 'video') {
    const verdict = autoApproveLengthVerdict(rawDuration, taskVideoRange);
    if (verdict !== 'ok') {
      lengthHold = verdict;
      autoApprove = false;
      perTaskAutoApprove = false;
    }
  }
  /** Which rule approved this, for the caller and the structured log. */
  const approvalSource = (): 'task' | 'run' | 'none' =>
    (perTaskAutoApprove ? 'task' : autoApprove ? 'run' : 'none');

  // audio-tasks: the declared content-type must match the task's captureKind. An
  // audio task requires a declared audio type; a photo task rejects an audio type
  // (a photo task with contentType omitted stays accepted — back-compat). The
  // actual uploaded bytes are gated by storage.rules against the same allowlist.
  validate(() => {
    if (!isAllowedSubmissionContentType(kind, contentType)) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        `Submission content-type does not match the task's capture kind (${kind})`,
      );
    }
  });

  // WO Fix 4: gate the taskSubmissions write BEFORE it happens. The record was
  // previously written unconditionally, ahead of any completion/idempotency/stage
  // check — which (a) stored an orphan `approved` record for a locked/future stage,
  // and (b) let a re-submit flip an already-approved submission back to `pending`
  // (moderation bypass). Guard on the freshly-resolved team state:
  //  1. stage must be active for this task (rejects locked/future/completed stages);
  //  2. if the task is already completed, or its submission is already approved,
  //     return an idempotent no-op WITHOUT writing.
  assertStageActiveForTask(team, taskId);
  //  3. only the mission the team was handed (deploy check 2026-10-23): no submission row, pending
  //     or approved, for a mission another team holds or routing never gave this one.
  assertTeamHoldsTask(team, taskId);
  // wave-h #3: an EXPIRED / not-yet-RELEASED photo task is refused, same gate as
  // completeTask/verifyStationCode (the shared completeTaskForTeam choke point never
  // carried it). Placed here so the existing stage-active / idempotency / slot
  // guards are untouched; loads the run once, only when the task is actually gated.
  // mission-time-limit: judged at SUBMISSION, so a photo sent in time still counts when reviewed later.
  assertWithinTimeLimit(team, { id: taskId, timeLimitMinutes, ...limitPlace } as Parameters<typeof assertWithinTimeLimit>[1]);
  if (scheduleGate && hasScheduleGate(scheduleGate)) {
    const runSnap = await db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}`).get();
    const launchedAt = (runSnap.data() as { launchedAt?: string } | undefined)?.launchedAt;
    if (!isReleased(scheduleGate, launchedAt, Date.now())) {
      throw new functions.https.HttpsError('failed-precondition', 'This task is not available yet');
    }
    if (isExpired(scheduleGate, launchedAt, Date.now())) {
      throw new functions.https.HttpsError('failed-precondition', 'This task has expired');
    }
  }
  const priorSubmission = (team as { taskSubmissions?: Record<string, { status?: string; rejectedHashes?: Record<string, number> }> })
    .taskSubmissions?.[taskId];
  const taskAlreadyCompleted = team.stages.some((s) =>
    s.tasks.some((t) => t.taskId === taskId && t.status === 'completed'),
  );
  if (taskAlreadyCompleted) {
    return { submitted: true, autoApproved: autoApprove, autoApproveSource: approvalSource(), already: true };
  }
  // Approved, and the mission is still in hand: the approval was stamped and the completion never
  // landed (the two are separate writes, and the second can be lost to a restart or a run too busy
  // to take it). Answering "already" here left the team on that mission for good, so the resend
  // finishes what the first call started. completeTaskForTeam is idempotent and keeps every guard.
  if (priorSubmission?.status === 'approved') {
    const { completed } = await completeTaskForTeam(ownerUid, gameId, runId, resolvedTeamId, taskId, new Date().toISOString());
    return { submitted: true, autoApproved: autoApprove, autoApproveSource: approvalSource(), ...(completed ? {} : { already: true }) };
  }
  // rejected-photo-resend (Ahiya, 2026-10-06): the same picture rejected twice is not taken a
  // third time. A new photo is different bytes; a missing or junk hash is never a refusal.
  const mediaHash = isMediaHash(rawMediaHash) ? rawMediaHash : undefined;
  if (resendVerdict(priorSubmission?.rejectedHashes, mediaHash) === 'rejectedTwice') {
    throw new functions.https.HttpsError('failed-precondition', 'same-media-rejected-twice');
  }
  // background-media-upload D1: a deferral the server would not auto-approve writes NOTHING. The
  // phone then uploads and submits the ordinary way, so the review path never sees a fileless row.
  if (deferred && !autoApprove) {
    return { submitted: false, deferred: false, autoApproved: false, autoApproveSource: approvalSource(), ...(lengthHold ? { lengthHold } : {}) };
  }
  // Whether the live feed would receive this item. Decided once, here, from the same snapshot; a
  // deferred submission stores it as `feedPending` and the feed item is written on attach.
  const feedEligible = feedEnabled && (kind === 'photo' || kind === 'video') && shouldFeedTask(feedTask);

  const now = new Date().toISOString();
  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${resolvedTeamId}`);
  await teamRef.set(
    {
      taskSubmissions: {
        [taskId]: {
          // A deferred submission has no file yet; `mediaPending` says so until attach.
          photoUrl: deferred ? admin.firestore.FieldValue.delete() : photoUrl.trim(),
          mediaPending: deferred ? true : admin.firestore.FieldValue.delete(),
          feedPending: deferred && feedEligible ? true : admin.firestore.FieldValue.delete(),
          submittedAt: now,
          status: autoApprove ? 'approved' : 'pending',
          // audio-tasks: server-derived from the task (never client-claimed) so
          // review UIs know whether to render an <img> or an <audio> player.
          mediaKind: kind,
          // Which phone sent it (team-phones-simple D2), from the team's own device list.
          submittedBy,
          // video-upload-speed D7. Only for a video: a photo IS its own poster. A resubmission
          // without a poster must not keep the previous clip's frame, so the key is deleted.
          posterUrl: kind === 'video' && posterUrl && !deferred ? posterUrl : admin.firestore.FieldValue.delete(),
          mediaDurationSec: kind !== 'photo' && mediaDurationSec !== undefined ? mediaDurationSec : admin.firestore.FieldValue.delete(),
          mediaHash: mediaHash ?? admin.firestore.FieldValue.delete(),
        },
      },
    },
    { merge: true },
  );

  // autoApprove: the submission is logged but does not block progression.
  let alreadyCompleted = false;
  if (autoApprove) {
    const { completed } = await completeTaskForTeam(ownerUid, gameId, runId, resolvedTeamId, taskId, now);
    // Idempotent replay (WO-3): a duplicate autoApprove submission is a no-op —
    // `completed` is false. Surface `already:true` so a replay is observable.
    alreadyCompleted = !completed;
    // WO Fix 1: the completed task's own station slot is now released ATOMICALLY
    // inside completeTaskForTeam's transaction (along with any auto-skipped
    // siblings), so no post-commit releaseTask is needed here.
    // Live photo feed (live-photo-feed): broadcast the approved photo. Skipped
    // when the game disables the feed; best-effort (never fails the submission).
    // audio-tasks: audio submissions never enter the feed. video-submission-task
    // (change: run-media-gallery-and-video-feed): video now DOES, on the same
    // terms as photo — this stays an ALLOWLIST (photo, video), not a deny-list,
    // so a future capture kind still cannot leak into the feed just by not being
    // named here.
    // WO Fix 4: gated on `completed` (like the sibling releaseTask) so a duplicate
    // autoApprove submission — which returns completed:false — cannot flood the feed.
    // wave-f S1: a HIDDEN-LOCATION task is excluded from the feed entirely — its
    // photo (taken AT the secret spot) would leak the location to teams still
    // hunting it, defeating the wave-D hidden-task gating.
    if (completed && feedEligible && !deferred) {
      await writeFeedItem(ownerUid, gameId, runId, {
        taskId,
        taskTitle,
        teamId: resolvedTeamId,
        teamName: team.displayName ?? '',
        photoUrl: photoUrl.trim(),
        mediaKind: kind,
        ...(kind === 'video' && posterUrl ? { posterUrl } : {}),
        ...(kind !== 'photo' && mediaDurationSec !== undefined ? { mediaDurationSec } : {}),
      });
    }
  }

  return { submitted: true, autoApproved: autoApprove, autoApproveSource: approvalSource(), ...(deferred ? { deferred: true } : {}), ...(alreadyCompleted ? { already: true } : {}), ...(lengthHold ? { lengthHold } : {}) };
});

/**
 * The file for a DEFERRED submission (change: background-media-upload, D2). Only the phone that
 * sent the submission may attach, because only it holds the file and the folder rule already ties
 * the url to the caller. Idempotent: once the file is attached a repeat moves nothing, so a retry
 * after a lost reply is safe. The feed item is written here, exactly once, when the submission
 * asked for one and is still approved.
 */
export const attachSubmissionMedia = loggedCallable('attachSubmissionMedia', async (data, context) => {
  const uid = requireAuth(context);
  await enforceRateLimit(uid, 'attachSubmissionMedia');
  const { ownerUid, gameId, runId, taskId, photoUrl, contentType, posterUrl: rawPosterUrl } = data as {
    ownerUid: string; gameId: string; runId: string; taskId: string;
    photoUrl: string; contentType?: string | null; posterUrl?: string | null;
  };
  validate(() => requireStorageUrl(photoUrl, runId, uid, storageOriginOpts()));
  const posterUrl = typeof rawPosterUrl === 'string' && rawPosterUrl.trim() ? rawPosterUrl.trim() : undefined;
  if (posterUrl) validate(() => requireStorageUrl(posterUrl, runId, uid, storageOriginOpts()));
  if (typeof taskId !== 'string' || !taskId) {
    throw new functions.https.HttpsError('invalid-argument', 'taskId is required');
  }
  const { teamId, team } = await resolveCallerTeam(uid, { ownerUid, gameId, runId }, { requireController: false });
  type Sub = { status?: string; mediaKind?: MediaKind; mediaPending?: boolean; feedPending?: boolean; photoUrl?: string; submittedBy?: { uid?: string }; mediaDurationSec?: number };
  const known = (team as { taskSubmissions?: Record<string, Sub> }).taskSubmissions?.[taskId];
  if (!known) throw new functions.https.HttpsError('not-found', 'No submission for this mission');
  if (known.submittedBy?.uid !== uid) {
    throw new functions.https.HttpsError('permission-denied', 'Another phone sent this submission');
  }
  const kind: MediaKind = known.mediaKind === 'audio' || known.mediaKind === 'video' ? known.mediaKind : 'photo';
  validate(() => {
    if (!isAllowedSubmissionContentType(kind, contentType ?? undefined)) {
      throw new functions.https.HttpsError('invalid-argument', `Content-type does not match the submission (${kind})`);
    }
  });

  const teamRef = db.doc(`${FIRESTORE_PATHS.run(ownerUid, gameId, runId)}/teams/${teamId}`);
  const cleanUrl = photoUrl.trim();
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(teamRef);
    const sub = (snap.data() as { taskSubmissions?: Record<string, Sub> } | undefined)?.taskSubmissions?.[taskId];
    if (!sub) throw new functions.https.HttpsError('not-found', 'No submission for this mission');
    if (sub.mediaPending !== true) return { attached: false as const, feed: false, sub };
    tx.update(teamRef, {
      [`taskSubmissions.${taskId}.photoUrl`]: cleanUrl,
      [`taskSubmissions.${taskId}.mediaPending`]: admin.firestore.FieldValue.delete(),
      [`taskSubmissions.${taskId}.feedPending`]: admin.firestore.FieldValue.delete(),
      ...(kind === 'video' && posterUrl ? { [`taskSubmissions.${taskId}.posterUrl`]: posterUrl } : {}),
    });
    return { attached: true as const, feed: sub.feedPending === true && sub.status === 'approved', sub };
  });
  if (!result.attached) return { attached: false, already: true };

  if (result.feed) {
    let taskTitle = '';
    const game = await cachedGetDoc<{ stages?: { tasks?: { id: string; title?: string }[] }[] }>(
      db, docCachePolicy, `users/${ownerUid}/games/${gameId}`,
    );
    for (const stage of game.data?.stages ?? []) {
      const task = (stage.tasks ?? []).find((t) => t.id === taskId);
      if (task) { taskTitle = task.title ?? ''; break; }
    }
    const mediaDurationSec = result.sub.mediaDurationSec;
    await writeFeedItem(ownerUid, gameId, runId, {
      taskId,
      taskTitle,
      teamId,
      teamName: team.displayName ?? '',
      photoUrl: cleanUrl,
      mediaKind: kind,
      ...(kind === 'video' && posterUrl ? { posterUrl } : {}),
      ...(kind !== 'photo' && typeof mediaDurationSec === 'number' ? { mediaDurationSec } : {}),
    });
  }
  return { attached: true };
});


/**
 * What a team's task record was stamped with for this task (change:
 * approval-can-be-undone).
 *
 * Returns `undefined` when it cannot be found, which `planApprovalReversal` reads as
 * "unknown award" and refuses to act on. That is deliberate: guessing at an amount and
 * subtracting it from a live scoreboard is worse than declining, because nobody would
 * be able to tell it happened.
 */
function findTaskRecordScore(
  stages: { tasks?: { taskId: string; earnedScore?: number }[] }[] | undefined,
  taskId: string,
): number | undefined {
  for (const stage of stages ?? []) {
    for (const rec of stage.tasks ?? []) {
      if (rec.taskId === taskId) return rec.earnedScore;
    }
  }
  return undefined;
}

export const reviewStationSubmission = loggedCallable('reviewStationSubmission', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'review');
  const { ownerUid, gameId, runId, teamId, taskId, approved, note } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId: string;
    taskId: string;
    approved: boolean;
    note?: string;
  };

  const now = new Date().toISOString();
  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${teamId}`);
  // Existence guard: unlike submitStationPhoto (which resolves the caller's OWN
  // team server-side and so is guaranteed to exist), this teamId is staff-
  // supplied. Without this check a typo'd/stale teamId would `.set({merge})` a
  // brand-new, malformed team doc into existence (only a `taskSubmissions` field,
  // missing displayName/score/stages/…) — a phantom team that then corrupts
  // listRunTeams / the leaderboard for the rest of the run. Fail loud instead.
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) {
    throw new functions.https.HttpsError('not-found', 'Team not found');
  }
  // rejected-photo-resend: a rejection counts the picture it rejects, once per submission (a second
  // reject of an already-rejected submission must not count it twice).
  const reviewedSub = (teamSnap.data() as { taskSubmissions?: Record<string, { status?: string; mediaHash?: unknown }> } | undefined)
    ?.taskSubmissions?.[taskId];
  // review-needs-a-submission (found by the 420-phone load test, 2026-10-10): a review of a mission
  // the team never submitted used to WRITE a fresh 'approved'/'rejected' record. For an approval it
  // then failed to complete the still-locked task, leaving it half-finished - approved on the
  // record, assigned on the stage, the team's phone waiting for ever. Nothing submitted, nothing to
  // review: refuse before anything is written. (Re-approving an existing submission stays a no-op.)
  if (!reviewedSub) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'no-submission: this team has not submitted anything for this mission',
      { reason: 'no-submission' },
    );
  }
  const countRejectedHash = !approved && reviewedSub?.status !== 'rejected' && isMediaHash(reviewedSub?.mediaHash)
    ? reviewedSub!.mediaHash as string : undefined;
  // ── Reversing an approval (change: approval-can-be-undone) ────────────────
  //
  // `approved + reject` used to be refused outright, because there was no way to take
  // the score back and flipping the status alone would have left the submission and
  // the scoreboard disagreeing. Bank photo missions default to autoApprove and the
  // alternative BLOCKS the team, so "approved" was effectively "unreviewable" - which
  // is how a photo of somebody's hand scored full points in run ijI9JMITSf8C9heN1Cwp
  // with nothing an organizer could do about it.
  //
  // The clawback is a TRANSACTION over the team document so a concurrent completion
  // cannot interleave with it, and `planApprovalReversal` is total and biased hard
  // toward doing nothing: an unreadable award removes NOTHING rather than guessing at
  // an amount and silently moving a live scoreboard.
  let reversal: { outcome: string; scoreDelta: number } | null = null;
  if (!approved) {
    reversal = await db.runTransaction(async (tx) => {
      const snap = await tx.get(teamRef);
      const team = snap.data() as {
        score?: number;
        stages?: { tasks?: { taskId: string; earnedScore?: number; status?: string }[] }[];
        taskSubmissions?: Record<string, { status?: string }>;
        scoreLedger?: unknown[];
      } | undefined;
      const plan = planApprovalReversal({
        submissionStatus: team?.taskSubmissions?.[taskId]?.status,
        earnedScore: findTaskRecordScore(team?.stages, taskId),
        teamScore: team?.score,
      });
      if (plan.outcome !== 'reversed') return { outcome: plan.outcome, scoreDelta: 0 };
      // The award is removed from the team's total AND zeroed on the task record, so
      // the live board (which reads `score`) and the final ranking (which sums the
      // stored records) can never disagree - the live/final parity rule in CLAUDE.md.
      const stages = (team?.stages ?? []).map((s) => {
        const tasks = (s.tasks ?? []).map((t) => (t.taskId === taskId ? { ...t, earnedScore: 0 } : t));
        // Keep the stage total consistent with the tasks under it. Nothing RANKS on
        // this field - every scorer iterates `stageRec.tasks` and reads the task-level
        // earnedScore, which is why the stale value never corrupted a leaderboard - but
        // `runs/helpers.ts` recomputes it as exactly this sum on every completion, so
        // leaving it high here would make the stored document disagree with itself and
        // hand a wrong number to the first surface that ever reads it.
        const earnedScore = tasks.reduce((sum, t) => sum + (t.earnedScore ?? 0), 0);
        return { ...s, tasks, earnedScore };
      });
      // Whole-array rewrite, never a dotted update into an array.
      tx.update(teamRef, {
        score: plan.nextTeamScore,
        stages,
        // team-dossier-and-search D2: the clawback and the reviewer's note, on the team.
        scoreLedger: appendScoreLedger(team?.scoreLedger, [{
          at: now, delta: plan.scoreDelta, kind: 'reversal', taskId,
          reason: typeof note === 'string' ? note : undefined,
          by: (context.auth?.token as { staffName?: string } | undefined)?.staffName ?? 'organizer',
        }]),
        updatedAt: now,
      });
      return { outcome: plan.outcome, scoreDelta: plan.scoreDelta };
    });
  }

  // Validated BEFORE completion: a bad note must not fail the call after the mission was scored.
  const reviewNote = validate(() => optionalString(note, 'note', MAX_MESSAGE_LEN)) ?? '';

  // Approved photo = task complete → score it + advance the team. This runs BEFORE the approval
  // is recorded (review-needs-a-submission): if completion refuses - a locked task, a stage that is
  // not active - the submission stays pending and the reviewer sees the error, instead of a record
  // that says approved over a mission that never completed. Pinned by
  // scripts/test-review-approval-order.ts.
  // allowUnheld: the photo was sent while the team held the mission (submitStationPhoto refuses it
  // otherwise); a reviewer approving it after the team was routed elsewhere is an organizer decision.
  const completed = approved
    ? (await completeTaskForTeam(ownerUid, gameId, runId, teamId, taskId, now, { allowUnheld: true })).completed
    : false;

  // merge:true deep-merges this into the existing submission, preserving
  // photoUrl/submittedAt while updating the review subfields.
  await teamRef.set(
    {
      taskSubmissions: {
        [taskId]: {
          status: approved ? 'approved' : 'rejected',
          reviewedAt: now,
          reviewedBy: context.auth!.uid,
          reviewNote,
          // A nested object, not a dotted key: this is a .set({merge}) (CLAUDE.md footgun).
          ...(countRejectedHash ? { rejectedHashes: { [countRejectedHash]: admin.firestore.FieldValue.increment(1) } } : {}),
        },
      },
    },
    { merge: true },
  );

  if (approved) {
    // WO Fix 1: the completed task's station slot is released atomically inside
    // completeTaskForTeam's transaction.

    // Live photo feed (live-photo-feed): broadcast the approved photo. This path
    // adds a game-doc read (staff review, not a hot path) for the task title +
    // the photoFeedEnabled gate; best-effort — never fails the review.
    try {
      const gameSnap = await db.doc(`users/${ownerUid}/games/${gameId}`).get();
      const game = gameSnap.data() as {
        photoFeedEnabled?: boolean;
        stages?: { tasks: { id: string; title?: string; hideLocation?: boolean }[] }[];
      } | undefined;
      if (game && game.photoFeedEnabled !== false) {
        let taskTitle = '';
        // wave-f S1: same hidden-location feed-exclusion decision as the
        // submitStationPhoto autoApprove path — shared via shouldFeedTask so the
        // two write sites cannot diverge. Undefined ⇒ fails closed.
        let feedTask: FeedTaskVisibilityInput | undefined;
        for (const stage of game.stages ?? []) {
          const task = stage.tasks.find((t) => t.id === taskId);
          if (task) { taskTitle = task.title ?? ''; feedTask = { hideLocation: task.hideLocation }; break; }
        }
        const teamData = (await teamRef.get()).data() as {
          displayName?: string;
          taskSubmissions?: Record<string, { photoUrl?: string; mediaKind?: MediaKind; posterUrl?: string; mediaDurationSec?: number }>;
        } | undefined;
        const submission = teamData?.taskSubmissions?.[taskId];
        const submittedPhotoUrl = submission?.photoUrl;
        // audio-tasks: audio submissions never enter the feed. video-submission-task
        // (change: run-media-gallery-and-video-feed): video now DOES, on the same
        // allowlist as the autoApprove site above. An absent mediaKind is a
        // pre-audio-tasks record, which could only have been a photo.
        // WO Fix 4: gated on `completed` — a re-approval of an already-completed
        // task returns completed:false and must not re-emit a feed item.
        // wave-f S1: a HIDDEN-LOCATION task is excluded from the feed entirely
        // (photo would leak the secret spot to teams still hunting it).
        const submissionKind = submission?.mediaKind ?? 'photo';
        if (completed && submittedPhotoUrl && (submissionKind === 'photo' || submissionKind === 'video') && shouldFeedTask(feedTask)) {
          await writeFeedItem(ownerUid, gameId, runId, {
            taskId,
            taskTitle,
            teamId,
            teamName: teamData?.displayName ?? '',
            photoUrl: submittedPhotoUrl,
            mediaKind: submissionKind,
            ...(typeof submission?.posterUrl === 'string' && submission.posterUrl ? { posterUrl: submission.posterUrl } : {}),
            ...(typeof submission?.mediaDurationSec === 'number' ? { mediaDurationSec: submission.mediaDurationSec } : {}),
          });
        }
      }
    } catch (e) {
      functions.logger.warn('reviewStationSubmission: feed write skipped', { runId, err: String(e) });
    }
  }

  // ── The durable record (change: approval-can-be-undone) ───────────────────
  //
  // `reviewStationSubmission` wrote NO audit record at all, and it decides whether a
  // team keeps points: an approval scores the mission, a reversal takes that score
  // back. Both are a human's privileged judgement on a specific team.
  //
  // The REVERSAL is the one that made this mandatory. Bank photo missions default to
  // autoApprove, so "approved" is where a weak submission lands by default, and
  // undoing it removes points the team already saw on the board. Without this, the
  // organizer's own console could not answer "who took those points off, and why" -
  // which is the same accountability hole that made every manual adjustment read as
  // the literal 'manual' before live-ops-feedback-loop.
  //
  // `auditBestEffort`, never `writeAuditLog`: a failed audit write must not abort the
  // review the organizer just made, or the accountability fix becomes a new outage.
  // The score movement is already committed by this point, so the record is written
  // AFTER it and can only ever be missing, never wrong.
  const reversed = reversal?.outcome === 'reversed';
  await auditBestEffort({
    ownerUid, gameId, runId, teamId,
    operatorId: context.auth!.uid,
    actionType: reversed ? AUDIT_SUBMISSION_APPROVAL_REVERSED
      : approved ? AUDIT_SUBMISSION_APPROVED
        : AUDIT_SUBMISSION_REJECTED,
    // The score the team LOST, as a positive number, so a reader does not have to
    // reason about the sign of a delta. Absent on every path that moved no score.
    ...(reversed ? { pointsRemoved: Math.abs(reversal?.scoreDelta ?? 0) } : {}),
    previousValue: reversed ? 'approved' : null,
    newValue: approved ? 'approved' : 'rejected',
    reason: validate(() => optionalString(note, 'note', MAX_MESSAGE_LEN)) ?? '',
    taskId,
  });

  // A reversal is a privileged act that MOVES A SCORE, so it is reported like one
  // (change: approval-can-be-undone). `reversal` is null on the approve path and on a
  // no-op, so an ordinary review returns exactly what it always did.
  return {
    ok: true,
    approved,
    ...(reversal && reversal.outcome !== 'notApproved'
      ? { reversal: reversal.outcome, scoreDelta: reversal.scoreDelta }
      : {}),
  };
});


// ─── adjustTeamScore ──────────────────────────────────────────────────────────

export const adjustTeamScore = loggedCallable('adjustTeamScore', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'score');
  const { ownerUid, gameId, runId, teamId, delta, reason } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    teamId: string;
    delta: number;
    reason?: string;
  };
  // Nothing is scored on a prepared run (change: prepared-run).
  await assertRunOpenAt(ownerUid, gameId, runId);

  // `typeof NaN === 'number'` and `typeof Infinity === 'number'`, so a bare type
  // check lets a non-finite delta through → it would write a non-finite
  // bonusPenalty that bricks refreshLeaderboard/finalizeRun (parseRunTeam rejects
  // it) and poisons run.leaderboard. Require a finite number (nightly hardening).
  // The finite check below guards the INPUT; nextBonusPenalty (used inside the
  // transaction) additionally validates the ACCUMULATED result — two large finite
  // deltas can still sum to ±Infinity across calls — and clamps its magnitude.
  if (typeof delta !== 'number' || !Number.isFinite(delta)) {
    throw new functions.https.HttpsError('invalid-argument', 'delta must be a finite number');
  }

  // Validated BEFORE the transaction now, because the reason is also written into
  // the team's score ledger inside it (team-dossier-and-search D2).
  const cleanReason = validate(() => optionalString(reason, 'reason', MAX_MESSAGE_LEN)) ?? '';
  const operatorName = (context.auth?.token as { staffName?: string } | undefined)?.staffName ?? 'organizer';

  const teamRef = db.doc(`users/${ownerUid}/games/${gameId}/runs/${runId}/teams/${teamId}`);
  // Transactional read-modify-write so a concurrent captureZone / requestTaskHint (both
  // transactional) can't lose this adjustment via a stale bonusPenalty (scoring integrity).
  const { prev, newPenalty } = await db.runTransaction(async (tx) => {
    const teamSnap = await tx.get(teamRef);
    if (!teamSnap.exists) throw new functions.https.HttpsError('not-found', 'Team not found');
    const teamData = teamSnap.data() as { bonusPenalty?: number; score?: number; scoreLedger?: unknown[] };
    const nowIso = new Date().toISOString();
    const p = teamData.bonusPenalty ?? 0;
    const np = nextBonusPenalty(p, delta);
    tx.update(teamRef, {
      bonusPenalty: np,
      // DISPLAY channel: team.score is what the participant's own PlayScreen
      // header + StaffConsole show DIRECTLY (getMyTeamState returns the raw
      // team doc, not a ranking). buildRankings ignores team.score and derives
      // the ranked score from bonusPenalty instead, so bumping both here can't
      // double-count on the leaderboard/final board — it only keeps the
      // player's own live score badge from silently freezing until finalizeRun.
      score: (teamData.score ?? 0) + delta,
      // WHY the score moved, on the document the organizer's console already streams.
      // auditLogs is unreadable by clients, so it could never answer that.
      scoreLedger: appendScoreLedger(teamData.scoreLedger, [
        { at: nowIso, delta, kind: 'adjust', reason: cleanReason, by: operatorName },
      ]),
      updatedAt: nowIso,
    });
    return { prev: p, newPenalty: np };
  });

  await writeAuditLog({
    ownerUid, gameId, runId, teamId,
    operatorId: context.auth!.uid,
    actionType: delta >= 0 ? 'bonus' : 'fine',
    previousValue: -prev,
    newValue: -newPenalty,
    reason: cleanReason,
  });

  // Targeted announcements (change: targeted-announcements): make the adjustment
  // visible to the team. AFTER the scoring transaction + audit log (both untouched —
  // score integrity first), write a team-targeted `kind:'score'` notice into the run's
  // existing announcements collection so play-web renders a toast. Plain create, no
  // transaction added, no `buildRankings` change; best-effort (the adjustment already
  // landed even if this write fails).
  try {
    const nowIso = new Date().toISOString();
    const noticeRef = db
      .collection(`users/${ownerUid}/games/${gameId}/runs/${runId}/announcements`)
      .doc();
    await noticeRef.set({
      id: noticeRef.id,
      kind: 'score',
      teamId,
      delta,
      reason: cleanReason,
      message: formatScoreNotice(delta, cleanReason, 'en'),
      messageHe: formatScoreNotice(delta, cleanReason, 'he'),
      active: true,
      createdAt: nowIso,
      createdBy: context.auth!.uid,
    });
  } catch (e) {
    functions.logger.warn('adjustTeamScore score-notice write failed', { ownerUid, gameId, runId, teamId, err: String(e) });
  }

  // This callable is the ONLY producer of `kind:'score'` notices, so it is also
  // the natural place to retire the ones that have aged out — a run where staff
  // adjust scores repeatedly is exactly the run where the notices accumulate.
  // Runs after the notice write and, like it, cannot throw.
  await sweepStaleLiveOps(ownerUid, gameId, runId);

  // The operator expects the adjustment on the board NOW — forced (unthrottled)
  // refresh; still skipped for a frozen board and best-effort like the notice.
  await maybeRefreshLeaderboardSnapshot(ownerUid, gameId, runId, { force: true });

  return { ok: true, newBonusPenalty: newPenalty };
});


// ─── setRunTaskStatus (change: live-task-pause) ───────────────────────────────
// Take ONE task out of play for ONE live run, or put it back. `Task.status`
// (StationStatus) was already enforced by routing in three places and written by
// nothing, so when a stop died mid event (shop closed, street blocked, host gone,
// weather) the organizer could only keep routing teams to it or end the run.
//
// RUN scoped on purpose: the override lives on the run document, never on the game
// template, because the template is replayed by later runs, duplicated, exported and
// published to the gallery, and is rewritten wholesale by the Builder. See
// openspec/changes/live-task-pause/design.md D1.
//
// A team already HOLDING the task keeps it: the override is read by the assignment
// filters only, never by the completion path, so a team standing at the station
// finishes and scores it (D2). The response reports how many teams that is.
export const setRunTaskStatus = loggedCallable('setRunTaskStatus', async (data, context) => {
  await assertStaffCan(context, (data as { ownerUid: string }).ownerUid, (data as { runId?: string }).runId, 'tasks');
  const { ownerUid, gameId, runId, taskId, status, reason } = data as {
    ownerUid: string;
    gameId: string;
    runId: string;
    taskId: string;
    status: StationStatus;
    reason?: string;
  };

  const ids = validate(() => ({
    gameId: requireString(gameId, 'gameId', 200),
    runId: requireString(runId, 'runId', 200),
    taskId: requireString(taskId, 'taskId', 200),
  }));
  if (!isStationStatus(status)) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      `status must be one of ${LIVE_TASK_STATUSES.join(', ')}`,
    );
  }
  const cleanReason = validate(() => optionalString(reason, 'reason', MAX_MESSAGE_LEN)) ?? '';

  const runRef = db.doc(`users/${ownerUid}/games/${ids.gameId}/runs/${ids.runId}`);
  const [gameSnap, runSnap] = await Promise.all([
    db.doc(`users/${ownerUid}/games/${ids.gameId}`).get(),
    runRef.get(),
  ]);
  if (!gameSnap.exists) throw new functions.https.HttpsError('not-found', 'Game not found');
  if (!runSnap.exists) throw new functions.https.HttpsError('not-found', 'Run not found');
  const game = gameSnap.data() as { stages?: { id: string; title?: string; requiredTaskCount?: number; tasks?: Task[]; exclusiveGroups?: { id: string; taskIds: string[] }[] }[] };
  const run = runSnap.data() as { taskStatusOverrides?: TaskStatusOverrides };

  const stage = (game.stages ?? []).find((s) => (s.tasks ?? []).some((t) => t?.id === ids.taskId));
  if (!stage) throw new functions.https.HttpsError('not-found', 'Task not found in this game');
  const task = (stage.tasks ?? []).find((t) => t?.id === ids.taskId)!;

  // How many teams are on it RIGHT NOW. Reported, never acted on: this call must
  // not revoke a task from a team that already walked to the stop.
  let teamsHolding = 0;
  try {
    const holders = await db
      .collection(`users/${ownerUid}/games/${ids.gameId}/runs/${ids.runId}/teams`)
      .where('activeTaskId', '==', ids.taskId)
      .select()
      .get();
    teamsHolding = holders.size;
  } catch (e) {
    // A count is informational; never fail the operator's action over it.
    logBestEffort('setRunTaskStatus.holders', { gameId: ids.gameId, runId: ids.runId, taskId: ids.taskId }, e);
  }

  const plan = planTaskStatusChange({
    taskId: ids.taskId,
    // The unlock graph and the exclusive groups ride along (live-task-close-rules): what waits for a
    // paused mission is unavailable too, and a group yields one completion.
    stage: { tasks: stage.tasks ?? [], requiredTaskCount: stage.requiredTaskCount, exclusiveGroups: stage.exclusiveGroups },
    overrides: run.taskStatusOverrides,
    next: status,
    teamsHolding,
  });
  if (!plan.ok) {
    // emptyStage / taskNotInStage are structural; unknownStatus was screened above.
    throw new functions.https.HttpsError('failed-precondition', `Cannot change this task: ${plan.reason}`);
  }

  // A pause is never refused, even one the stage cannot spare (change: pause-never-strands). On
  // 14.10 such pauses were refused, then forced, and the forced pause stranded 16 teams in stage 1.
  // Routing now owns that case: a team that runs out of missions because of a pause moves on past
  // it (`setAsidePausedTasks`, runs/index.ts), so `stageUnwinnable` is only reported, never a wall.

  // Whole-map write inside a transaction. Deliberately NOT a dotted path: task ids
  // are opaque strings and this repo has been bitten by dotted-key writes twice.
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(runRef);
    if (!cur.exists) throw new functions.https.HttpsError('not-found', 'Run not found');
    const overrides = { ...((cur.data() as { taskStatusOverrides?: TaskStatusOverrides }).taskStatusOverrides ?? {}) };
    overrides[ids.taskId] = status;
    tx.update(runRef, { taskStatusOverrides: overrides, updatedAt: new Date().toISOString() });
  });

  // live-task-close-rules: a CLOSURE takes the mission from every team that has not finished it,
  // moves the ones standing on it, opens what waited for it and shrinks each team's stage. A pause
  // stays temporary and touches no team.
  let teamsMoved = 0;
  if (status === 'closed' && plan.from !== 'closed') {
    ({ teamsMoved } = await closeTaskForAllTeams(ownerUid, ids.gameId, ids.runId, ids.taskId, gameSnap.data() as Game));
  }

  // Durable, like adjustTeamScore: taking a task out of play changes what every
  // team in the run can score.
  await writeAuditLog({
    ownerUid, gameId: ids.gameId, runId: ids.runId,
    operatorId: context.auth!.uid,
    actionType: 'task_status_changed',
    previousValue: plan.from,
    newValue: plan.to,
    reason: cleanReason,
    taskId: ids.taskId,
    taskTitle: task.title ?? '',
    // Kept in the record shape for old readers; a pause can no longer be forced (pause-never-strands).
    forced: false,
    stageUnwinnable: plan.stageUnwinnable === true,
  });

  return {
    ok: true,
    taskId: ids.taskId,
    status: plan.to,
    previousStatus: plan.from,
    noop: plan.noop,
    teamsHolding: plan.teamsHolding,
    availableCount: plan.availableAfter,
    requiredCount: plan.requiredCount,
    stageUnwinnable: plan.stageUnwinnable,
    teamsMoved,
    dependentsOpened: plan.dependentsOpened,
    dependentsLocked: plan.dependentsLocked,
  };
});


// ─── listAuditLogs ────────────────────────────────────────────────────────────

export const listAuditLogs = loggedCallable('listAuditLogs', async (data, context) => {
  assertAdmin(context);
  const { limit = 100 } = data as { limit?: number };
  const snap = await db
    .collection('auditLogs')
    .orderBy('timestamp', 'desc')
    .limit(Math.min(limit, 500))
    .get();
  return { logs: snap.docs.map((d) => d.data()) };
});
