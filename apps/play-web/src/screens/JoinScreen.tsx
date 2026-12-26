import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { FIRESTORE_PATHS, resolveDisplayName, resolveRegistrationFields, validateRequiredFields, type PublicGame, type RegistrationField } from '@rushpoint/shared';
import { db, switchToPlayer, uid } from '../services/firebase';
import { DEMO_GAME_ID } from '../lib/demoEntry';
import { getJoinInfo, joinRun, joinTeamAsDevice, type JoinInfo } from '../services/calls';
import { saveSession, clearStaffSession, loadSound, saveSound, type Session } from '../store';
import { Button, Card, Input, Screen } from '../components/ui';
import { useT } from '../i18nContext';
import { playCue, unlockAudio } from '../lib/sound';
import LegalFooter from '../components/LegalFooter';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { TAP_TARGET } from '../lib/interaction';
import { normalizeJoinCodeInput, joinErrorKey } from '../lib/joinCode';
import { joinReadiness, MEMBER_NAME_FIELD_ID } from '../lib/joinReadiness';
import { creatorUrl } from '../lib/creatorUrl';
import { LoadingView } from '../components/LoadingView';
import { planTestDriveAutoJoin } from '../lib/testDriveAutoJoin';
import { Icon } from '../components/Icon';
import { codeBoxes, codeEntryVerdict } from '../lib/codeBoxes';
import { parseJoinScan } from '../lib/joinScan';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import './joinCode.css';

// The camera and jsQR stay out of the entry chunk (same rule as the mission scanner).
const QrScanner = lazyWithRetry('qrscanner', () => import('../components/QrScanner'));

// The legal footer moved to components/LegalFooter so the Final screen can show
// the same links (a player who finishes without ever re-reading Join still needs
// a route to the privacy policy).

export default function JoinScreen({ initialCode, initialDeviceCode, autoJoin, onJoined, onStaff, onDemo }: {
  /**
   * The access code carried by the link, already resolved by lib/playRoute.ts.
   * The URL is parsed in exactly ONE place now: a screen re-reading
   * `window.location` is how a stale session ended up beating the link code.
   */
  initialCode?: string | null;
  /**
   * The link asked us to join without showing the form — the creator's own
   * rehearsal (`?code=X&testdrive`, change: test-drive-straight-to-play). Only a
   * REQUEST: `planTestDriveAutoJoin` still refuses unless the SERVER says this
   * code belongs to a test-drive run, so this can never skip a real
   * participant's registration.
   */
  autoJoin?: boolean;
  /**
   * The team's device code from an "add a phone" link (change: team-phones-simple, D1). The
   * screen opens in attach mode, pre-filled, and says "join team <name>" with one field.
   */
  initialDeviceCode?: string;
  onJoined: (s: Session) => void;
  onStaff?: () => void;
  /**
   * Open the flagship instant-play demo (change: cold-launch-demo-entry). Passed
   * by App.tsx ONLY for a bare cold launch — no code in the URL and no stored
   * session — so a participant with a real link never sees it. Undefined means
   * "not that situation", and this screen renders exactly as it always has.
   */
  onDemo?: () => void;
}) {
  const { t, toggleLang, lang, colorblind, setColorblind } = useT();
  // Snapshot at mount, not at module-parse time (P9).
  const [linkCode] = useState<string>(() => normalizeJoinCodeInput(initialCode));
  const [code, setCode] = useState(linkCode);
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<string[]>(['']);
  const [err, setErr] = useState('');
  // Issue #16: which action the server refused because this browser is signed in as staff, so the
  // switch button can rerun exactly that action once the browser is a player.
  const [staffBlocked, setStaffBlocked] = useState<false | 'join' | 'attach'>(false);
  const [switching, setSwitching] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Set<string>>(new Set());
  // Shared team devices: team-mode games offer "my team is already in" — this
  // phone attaches to an existing team via its device join code.
  const [joinMode, setJoinMode] = useState<'create' | 'attach'>(initialDeviceCode ? 'attach' : 'create');
  const [teamCode, setTeamCode] = useState(initialDeviceCode ?? '');
  const [memberName, setMemberName] = useState('');
  // player-ux-night-1227: reading the team phone's QR (or the event link) with the camera.
  const [scanning, setScanning] = useState(false);
  const canScan = typeof navigator !== 'undefined' && !!navigator.mediaDevices;
  // Auto-focus the code field and animate/focus a newly-added member row.
  const codeRef = useRef<HTMLInputElement>(null);
  // Ties the visible Hebrew label to the code field. Declared with the other
  // hooks at the top of the component — NOT beside its use below the `if (!info)`
  // early return, which is exactly the hooks-order mistake that crashed
  // TaskRunner in production (see CLAUDE.md, react-hooks/rules-of-hooks).
  const codeInputId = useId();
  // overnight-ux P4: the boxes mark the one waiting for the next character only while the field has focus.
  const [codeFocused, setCodeFocused] = useState(false);
  // The "code is missing / not complete" answer is about what WAS typed; once the player types
  // again it is stale, so it goes. Any other error (a wrong code, the network) stays as before.
  useEffect(() => {
    setErr((e) => (e === t.join.codeEmpty || e === t.join.codeIncomplete ? '' : e));
  }, [code, t.join.codeEmpty, t.join.codeIncomplete]);
  const memberRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [justAdded, setJustAdded] = useState<number | null>(null);
  // Sound/haptic feedback preference (change: audio-haptic-feedback). Persisted in
  // the store; `feedback()` reads it live, so this state only drives the toggle UI.
  const [sound, setSound] = useState<boolean>(() => loadSound());
  function toggleSound() {
    const next = !sound;
    setSound(next);
    saveSound(next);
    if (next) unlockAudio(); // turning it on is a gesture — unlock so cues are audible
  }
  // The sound chip under the join button: one tap unlocks audio (it is a
  // gesture) and plays the mission cue, so the player HEARS whether surprises
  // will reach them instead of reading a sentence about it. The cue is played a
  // beat later because resuming a suspended AudioContext is asynchronous and
  // playCue drops (never queues) until it is running. After the test the volume
  // advice appears, for the player who heard nothing.
  const [soundTested, setSoundTested] = useState(false);
  function testSound() {
    unlockAudio();
    window.setTimeout(() => playCue('task'), 80);
    setSoundTested(true);
  }

  // Is the flagship demo actually there? (change: cold-launch-demo-entry)
  //
  // The demo button must never lead to a dead end: a backend with no demo seeded
  // would otherwise answer a first-ever tap with a "game not found" card, which is
  // worse than the code gate this change removes. So we PROBE the world-readable
  // `publicGames/{id}` doc — public read, no callable, no auth requirement beyond
  // the anonymous session App already established — and render the button only
  // once the game is confirmed present AND instant-play eligible (without
  // `allowInstantPlay` the promo screen has no "Play now" and the trip is
  // pointless). Any failure — offline, rules, missing doc — simply leaves the
  // button hidden and the join screen byte-identical to today.
  const [demoReady, setDemoReady] = useState(false);

  // The game screen is a lazy chunk the phone needs the moment the join succeeds. Fetch it now,
  // while the player is still typing, so a slow or stuck download cannot leave a child who is
  // already in the team looking at an empty screen (2026-10-22, production stress of the join).
  // Best effort: the real import after the join still has its own deadline and reload.
  useEffect(() => {
    const t = window.setTimeout(() => { void import('./PlayScreen').catch(() => undefined); }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!onDemo) return;
    let alive = true;
    getDoc(doc(db, FIRESTORE_PATHS.publicGame(DEMO_GAME_ID)))
      .then((snap) => {
        if (!alive) return;
        const g = snap.exists() ? (snap.data() as PublicGame) : null;
        setDemoReady(!!g && g.allowInstantPlay === true);
      })
      .catch(() => { /* no demo offer; the join screen is unchanged */ });
    return () => { alive = false; };
  }, [onDemo]);

  useEffect(() => {
    if (linkCode.length >= 4) void lookup();
    // Only grab focus on the code step (no deep link took us to registration).
    else codeRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Focus the freshly-added member input so it's obvious which field is new.
  useEffect(() => {
    if (justAdded == null) return;
    memberRefs.current[justAdded]?.focus({ preventScroll: true });
  }, [justAdded]);

  function addMember() {
    setJustAdded(members.length);
    setMembers([...members, '']);
  }

  // Map a callable failure to ONE localized, actionable sentence (change:
  // join-flow-resilience). The decision is the pure `joinErrorKey`; this is only
  // the copy table. A raw server message must never reach a participant: the
  // finished-run and revoked-code throws carry English prose written for the
  // host, and this screen is Hebrew by default.
  function joinError(e: unknown): string {
    switch (joinErrorKey(e)) {
      case 'invalidCode': return t.join.invalidCode;
      case 'revoked': return t.join.codeRevoked;
      case 'finished': return t.join.finished;
      case 'staffSession': return t.join.staffSession;
      case 'full': return t.join.gameFull;
      case 'connection': return t.join.connectionError;
      // change: self-healing-entry. The phone lost its sign-in and recovery failed: say so, and offer
      // the one action that works (reload), never "check your reception".
      case 'signIn': return t.join.signInLost;
      case 'slowDown': return t.join.slowDown;
      case 'networkBusy': return t.join.networkBusy;
      default: return t.join.joinFailed;
    }
  }

  async function lookup(codeArg: string = code, deviceArg: string | undefined = initialDeviceCode) {
    unlockAudio(); // first user gesture — satisfy the iOS/Safari autoplay policy
    setErr('');
    try {
      const i = await getJoinInfo({
        code: normalizeJoinCodeInput(codeArg),
        ...(deviceArg ? { deviceCode: deviceArg } : {}),
      });
      if (i.runStatus === 'finished') { setErr(t.join.finished); return; }
      setInfo(i);
      // A device code that matches no team: keep the ordinary attach form, pre-filled, and say why.
      if (deviceArg && i.deviceTeam === null) setErr(t.devices.linkTeamNotFound);
    } catch (e) {
      setErr(joinError(e));
    }
  }

  // The continue button ANSWERS rather than sitting disabled (CLAUDE.md: an answering button):
  // with no code or half a code it says what is missing and puts the player back in the boxes.
  function continueWithCode() {
    const verdict = codeEntryVerdict(code);
    if (verdict !== 'ready') {
      setErr(verdict === 'empty' ? t.join.codeEmpty : t.join.codeIncomplete);
      codeRef.current?.focus({ preventScroll: true });
      return;
    }
    void lookupAction.run();
  }

  function onScan(raw: string) {
    setScanning(false);
    // On the attach form a typed code is the team's device code, not a run code.
    if (info && !raw.includes('://')) { setTeamCode(normalizeJoinCodeInput(raw)); return; }
    const scan = parseJoinScan(raw);
    if (!scan) { setErr(t.join.scanForeign); return; }
    setCode(scan.code);
    setTeamCode(scan.deviceCode ?? '');
    setJoinMode(scan.deviceCode ? 'attach' : 'create');
    void lookupAction.run(scan.code, scan.deviceCode ?? '');
  }

  async function submit() {
    if (!info) return;
    setErr('');
    // Validate required registration fields client-side so participants see
    // exactly which fields to fill instead of waiting for a cold server error.
    const allFields = resolveRegistrationFields(info.mode, info.registrationFields);
    // The member 'name' field is collected via the members list (memberNames),
    // NOT `values` — so validate the remaining custom fields against `values`,
    // and require at least one non-empty member name separately. (Validating
    // 'name' against `values` here used to block every join: the name lives in
    // `members`, so values['name'] was always empty.)
    const memberNames = members.map((m) => m.trim()).filter(Boolean);
    const errors = validateRequiredFields(allFields.filter((f) => f.id !== MEMBER_NAME_FIELD_ID), values);

    // The button is no longer disabled when something is missing (it explained
    // nothing and simply refused to respond — see lib/joinReadiness.ts), so this
    // is now the ONLY thing standing between a half-filled form and the server.
    // It must say what is missing, mark every offending field, and put the cursor
    // in the first one.
    const verdict = joinReadiness({
      isSolo: info.mode !== 'team',
      members,
      teamName: values.teamName ?? '',
      emptyFieldIds: [...errors],
    });
    if (!verdict.ready) {
      setFieldErrors(new Set(verdict.missingIds));
      setErr(
        verdict.reason === 'teamName' ? t.join.needTeamName
          : verdict.reason === 'numberOnlyName' ? t.join.numberOnlyName
          : verdict.reason === 'memberName' ? (info.mode !== 'team' ? t.join.needYourName : t.join.needMemberName)
            : t.join.needRequiredFields,
      );
      focusMissing(verdict.focusId);
      return;
    }

    setFieldErrors(new Set());
    await sendJoin(info, values, memberNames);
  }

  /** Put the cursor in the first thing we are waiting for, so the player never
   *  has to hunt for it on a scrolled form. Best-effort: a field that is not
   *  rendered simply gets no focus, and the message above still names it. */
  function focusMissing(fieldId: string | null) {
    if (!fieldId) return;
    if (fieldId === MEMBER_NAME_FIELD_ID) { memberRefs.current[0]?.focus({ preventScroll: false }); return; }
    const el = document.querySelector<HTMLElement>(`[data-field="${fieldId}"]`);
    el?.focus({ preventScroll: false });
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // The one place that actually joins. Shared by the form path above and the
  // rehearsal auto-join below so the two can never drift on what a Session holds
  // (notably `isTestDrive`, which every test-drive affordance downstream reads).
  async function sendJoin(
    j: JoinInfo,
    registrationData: Record<string, string>,
    memberNames: string[],
  ): Promise<void> {
    try {
      const displayName = resolveDisplayName(j.mode, registrationData, memberNames);
      const canonicalCode = normalizeJoinCodeInput(code);
      const res = await joinRun({ code: canonicalCode, displayName, registrationData, memberNames });
      const session: Session = {
        deviceUid: uid() ?? undefined,
        ownerUid: res.ownerUid, gameId: res.gameId, runId: res.runId,
        code: canonicalCode, displayName,
        teamId: res.teamId,
        isTestDrive: j.isTestDrive ?? false,
      };
      saveSession(session);
      onJoined(session);
    } catch (e) {
      setErr(joinError(e));
      setStaffBlocked(joinErrorKey(e) === 'staffSession' ? 'join' : false);
    }
  }

  // Attach this phone to a team that already joined (shared-team-devices).
  async function attach() {
    if (!info) return;
    setErr('');
    const canonicalCode = normalizeJoinCodeInput(code);
    try {
      const res = await joinTeamAsDevice({
        code: canonicalCode,
        teamCode: normalizeJoinCodeInput(teamCode),
        memberName: memberName.trim() || undefined,
      });
      const session: Session = {
        deviceUid: uid() ?? undefined,
        ownerUid: res.ownerUid, gameId: res.gameId, runId: res.runId,
        code: canonicalCode, displayName: memberName.trim(),
        teamId: res.teamId,
        isTestDrive: info.isTestDrive ?? false,
      };
      saveSession(session);
      onJoined(session);
    } catch (e) {
      // A network blip here used to read as a wrong team code. Everything else
      // keeps the attach-specific copy, which already says what to check.
      const key = joinErrorKey(e);
      setStaffBlocked(key === 'staffSession' ? 'attach' : false);
      // D05 (14.10): a FULL team read "check the device code" although the code was right. Name the
      // real cause. A lost sign-in gets its own honest sentence too (change: self-healing-entry).
      setErr(key === 'connection' ? t.join.connectionError
        : key === 'staffSession' ? t.join.staffSession
          : key === 'full' ? t.devices.teamFull
            : key === 'signIn' ? t.join.signInLost
              : key === 'slowDown' ? t.join.slowDown
                : key === 'networkBusy' ? t.join.networkBusy
                  : t.devices.attachFailed);
    }
  }

  async function switchAndRetry() {
    const retry = staffBlocked;
    setSwitching(true);
    try {
      await switchToPlayer();
      clearStaffSession();
      setStaffBlocked(false);
      setErr('');
      if (retry === 'join') await submit();
      else if (retry === 'attach') await attach();
    } catch (e) {
      setErr(joinError(e));
    } finally {
      setSwitching(false);
    }
  }
  const staffSwitch = staffBlocked ? (
    <button type="button" onClick={switchAndRetry} disabled={switching}
      className="block w-full min-h-[44px] px-3 -mt-1 mb-3 text-sm font-semibold text-ink-fire underline">
      {t.join.staffSessionSwitch}
    </button>
  ) : null;

  const scanner = scanning ? (
    <Suspense fallback={<LoadingView messages={[t.task.scannerOpeningA, t.task.scannerOpeningB]} />}>
      <QrScanner
        codeLabel={info ? t.devices.teamCodePlaceholder : t.join.codeLabel}
        typeLabel={t.join.scanTypeInstead}
        hint={t.join.scanHint}
        foreignText={t.join.scanForeign}
        parse={(raw) => (parseJoinScan(raw) ? raw : null)}
        onClose={() => setScanning(false)}
        onDecode={onScan}
      />
    </Suspense>
  ) : null;
  const scanButton = (label: string, testid: string) => (canScan ? (
    <Button variant="ghost" type="button" disabled={busy} onClick={() => { unlockAudio(); setErr(''); setScanning(true); }} data-testid={testid}>
      <span className="inline-flex items-center gap-2"><Icon name="camera" className="w-5 h-5 shrink-0" />{label}</span>
    </Button>
  ) : null);

  // In-flight guards (change: wave-b/async-action-guard). The old shared `busy`
  // useState could not stop a second tap landing in the same React batch — a real
  // risk here, since a double-tapped Join would fire joinRun twice and could
  // register the same phone as two teams.
  const lookupAction = useAsyncAction(lookup);
  const submitAction = useAsyncAction(submit);
  const attachAction = useAsyncAction(attach);
  const autoJoinAction = useAsyncAction(sendJoin);
  const busy = lookupAction.busy || submitAction.busy || attachAction.busy || autoJoinAction.busy;

  // ── Rehearsal auto-join (change: test-drive-straight-to-play) ───────────────
  // "בדיקה" in the builder opens this screen on the test run's own code with
  // `?testdrive`. The creator is looking at THEIR OWN game, so making them type a
  // name into a registration form first is pure friction — that form is for
  // participants. Once the lookup returns we join on their behalf and PlayScreen
  // takes over, which is the whole point: they see exactly what a player sees.
  //
  // Three things keep this from becoming a way around registration:
  //   * the planner refuses unless the SERVER reported this code as a test drive;
  //   * it refuses whenever the game has a required field a human must type;
  //   * `attempted` makes it fire at most once per mount, so a failed join lands
  //     on the ordinary form with its ordinary error instead of retry-looping.
  const attempted = useRef(false);
  // Mirrors `attempted` into render: while this is true the screen shows a short
  // "opening your game" state instead of flashing the registration form the
  // creator is never going to fill in.
  const [autoJoining, setAutoJoining] = useState(false);
  useEffect(() => {
    if (!info || attempted.current) return;
    const plan = planTestDriveAutoJoin({
      requested: !!autoJoin,
      isTestDrive: info.isTestDrive ?? false,
      runStatus: info.runStatus,
      mode: info.mode,
      registrationFields: info.registrationFields,
      playerName: t.join.testDrivePlayerName,
    });
    if (plan.kind !== 'join') return;
    attempted.current = true;
    setAutoJoining(true);
    // On success `onJoined` unmounts this screen; on failure `sendJoin` has
    // already set the error, so drop back to the normal form to show it.
    void autoJoinAction.run(info, plan.values, plan.memberNames)
      .finally(() => setAutoJoining(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, autoJoin]);

  // ── Rehearsal: joining on the creator's behalf ─────────────────────────────
  // Placed AHEAD of both step renders so neither the code field nor the
  // registration form flashes on the way into the game. `autoJoining` is false
  // again the moment the join settles, so a failure falls straight through to the
  // ordinary screens below with `err` already set.
  if (autoJoining) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <LoadingView messages={[t.join.testDriveEntering]} />
      </div>
    );
  }

  // ── Step 1: enter access code ──────────────────────────────────────────────
  if (!info) {
    return (
      <div className="min-h-screen flex flex-col max-w-md mx-auto w-full animate-race-in rp-safe-t-flush">

        {/* Full-bleed gradient hero */}
        {/* Tightened from pt-16/pb-12 (change: join-screen-fits-one-phone). The
            hero alone ate ~180px of vertical space, which is what pushed the
            join screen just past the fold and gave it that short, janky scroll. */}
        <div className="relative flex flex-col items-center justify-center px-6 pt-3 pb-5 text-center overflow-hidden">
          {/* Background glow */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#FFF0E0] via-[#FFFCF7] to-transparent" />
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-48 bg-gradient-radial from-rp-fire/20 to-transparent blur-3xl" />

          {/* Language + accessibility toggles. In NORMAL FLOW, not `absolute`:
              an absolutely-positioned cluster has no width of its own, so it
              shrink-wrapped ~170px of controls and grew inward until it sat on
              top of the centred hero icon (measured 11x20px overlap in Hebrew,
              5x20px in English — both directions, so not an RTL bug). A flex row
              cannot overlap its sibling, and it costs no extra height because
              the hero's top padding shrank by the same amount. */}
          {/* player-simplify: the three toggles stay (contrast is accessibility, the
              language switch is how an English speaker gets in) but they are quiet:
              no outlines, small glyphs, still a real 44px box each. */}
          <div className="relative w-full flex items-center justify-end gap-0.5 mb-1">
            <button
              onClick={toggleSound}
              role="switch"
              aria-checked={sound}
              aria-label={sound ? t.common.soundOn : t.common.soundOff}
              title={sound ? t.common.soundOn : t.common.soundOff}
              className="rounded-full w-11 h-11 flex items-center justify-center text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <Icon name={sound ? 'speaker' : 'speakerOff'} className="w-[18px] h-[18px]" />
            </button>
            <button
              onClick={() => setColorblind(!colorblind)}
              role="switch"
              aria-checked={colorblind}
              aria-label={t.common.colorblindMode}
              title={t.common.colorblindMode}
              className={`rounded-full w-11 h-11 flex items-center justify-center transition-colors ${
                colorblind ? 'text-zinc-300' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon name="contrast" className="w-[18px] h-[18px]" aria-hidden />
            </button>
            <button
              onClick={toggleLang}
              aria-label={t.join.langToggleAria}
              className="text-zinc-500 text-xs font-semibold rounded-full inline-flex items-center justify-center min-h-[44px] px-2 hover:text-zinc-300 transition-colors"
            >
              {lang === 'he' ? 'English' : 'עברית'} {/* i18n-ignore — language switcher shows the target language in its own script */}
            </button>
          </div>

          <div className="relative">
            {/* App icon */}
            <div
              className="w-14 h-14 rounded-3xl flex items-center justify-center text-3xl mx-auto mb-3"
              style={{
                background: 'linear-gradient(135deg, #FF5722 0%, #FFB300 100%)',
                boxShadow: '0 8px 32px rgba(255,87,34,0.45), 0 2px 8px rgba(255,87,34,0.3)',
              }}
            >
              <Icon name="finish" className="w-9 h-9 text-white" />
            </div>

            <h1 className="font-brand text-4xl font-extrabold tracking-tight leading-none mb-1.5"
              style={{ background: 'linear-gradient(135deg, #FF5722 0%, #FF8A00 50%, #FFB300 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              RushPoint
            </h1>
            {/* player-simplify: no subtitle. The code is explained ONCE, by the
                field's own label right below. */}
          </div>

        </div>

        {/* Code input section */}
        <div className="flex-1 flex flex-col px-5 rp-safe-b">
          {/* The Hebrew hint is a real LABEL, never the placeholder: the field is
              dir="ltr" with tracking-[0.5em] so the Latin code reads as separated
              glyphs, and that same styling shredded Hebrew placeholder text into
              spaced-out, reversed-looking letters. A visible label also gives the
              field an accessible name that does not vanish once typing starts. */}
          <label htmlFor={codeInputId} className="block text-sm font-bold text-zinc-300 mb-2 text-center">
            {t.join.codeLabel}
          </label>
          {/* overnight-ux P4: the code drawn as separate boxes, like a game PIN. ONE real input lies
              over the boxes, transparent, so paste (a whole code or a join link fills every box),
              autofill, the keyboard's own backspace and every script that types into the field work
              exactly as before; the boxes only draw its value (lib/codeBoxes.ts). dir="ltr" so the
              Latin code still reads left to right on a Hebrew screen. The caret is pinned to the end:
              a tap on a middle box must not start typing in the middle of the code. */}
          <div dir="ltr" className="relative mb-3">
            <div aria-hidden className="flex justify-center gap-1.5">
              {codeBoxes(code, codeFocused).map((b, i) => (
                <div
                  key={i}
                  className={`flex-1 min-w-0 max-w-[52px] h-16 rounded-2xl bg-white border-2 flex items-center justify-center text-3xl font-mono font-bold text-zinc-100 shadow-[0_2px_12px_rgba(26,10,0,0.07)] transition-colors duration-150 ${
                    b.active ? 'border-rp-fire ring-4 ring-rp-fire/15' : b.filled ? 'border-rp-fire/40' : 'border-glass-border'
                  }`}
                >
                  {b.filled
                    ? <span key={b.char} className="rp-code-pop">{b.char}</span>
                    : b.active ? <span className="rp-code-caret block w-0.5 h-8 rounded-full bg-rp-fire" /> : null}
                </div>
              ))}
            </div>
            <input
              ref={codeRef}
              id={codeInputId}
              value={code}
              dir="ltr"
              onChange={(e) => setCode(normalizeJoinCodeInput(e.target.value))}
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              onSelect={(e) => {
                const el = e.currentTarget;
                const end = el.value.length;
                if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
              }}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              enterKeyHint="go"
              aria-invalid={err === t.join.codeEmpty || err === t.join.codeIncomplete ? true : undefined}
              className="absolute inset-0 w-full h-full opacity-0 text-3xl cursor-text"
              // No maxLength: the browser truncates a PASTE before onChange runs,
              // so an 8-char cap turned a pasted join link into "HTTPS://". The
              // cap lives in normalizeJoinCodeInput instead.
              onKeyDown={(e) => { if (e.key === 'Enter') continueWithCode(); }}
            />
          </div>

          {err && (
            <p role="status" aria-live="polite" className="text-ink-alert text-sm text-center mb-4 font-medium animate-fade-up">{err}</p>
          )}
          {err === t.join.signInLost && <ReloadAction label={t.join.reloadCta} />}

          {/* Whole groups were signing in phone-by-phone and then could not work
              out why they were separate teams (change: one-device-per-team-clarity).
              Say it BEFORE the code is entered, not in the registration step. */}
          <p className="text-[13px] text-zinc-500 text-center mb-3 leading-snug px-2">
            {t.join.oneDeviceNote}
          </p>

          <Button
            disabled={busy}
            loading={lookupAction.busy}
            onClick={continueWithCode}
            className="!py-4 !text-lg !rounded-2xl"
          >
            {busy ? t.join.lookingUp : t.join.continue}
          </Button>
          {/* A teammate without the link: the team phone shows a QR, this reads it. */}
          {canScan && <div className="mt-2.5">{scanButton(t.join.scanCta, 'join-scan')}</div>}
          {scanner}

          {/* The no-code way in (change: cold-launch-demo-entry). Deliberately a
              SECONDARY affordance under the primary code CTA: a real participant
              arrives with a code and must not be pulled sideways, while a Play
              Store installer with nothing to enter still has somewhere to go. */}
          {onDemo && demoReady && (
            // overnight-ux P13: still ONE tap and still under continue, but it reads as an
            // invitation now (a card with what it is and that it needs no code), not a footnote.
            <div className="mt-5 animate-fade-up motion-reduce:animate-none">
              <p className="text-center text-[13px] font-semibold text-zinc-500 mb-2">{t.join.demoNoCode}</p>
              <button
                type="button"
                onClick={onDemo}
                data-testid="join-demo"
                className="w-full flex items-center gap-3 min-h-[60px] px-4 py-2.5 rounded-2xl border border-rp-fire/25 bg-white/80 text-start shadow-[0_2px_12px_rgba(26,10,0,0.06)] hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/50"
              >
                <span className="w-10 h-10 rounded-full flex items-center justify-center bg-rp-fire/10 text-ink-fire shrink-0">
                  <Icon name="play" className="w-5 h-5" aria-hidden />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-ink-fire leading-tight">{t.join.tryDemo}</span>
                  <span className="block text-[13px] text-zinc-500 leading-snug">{t.join.demoHint}</span>
                </span>
              </button>
            </div>
          )}

          {/* The other-audience shelf, as ONE quiet line (player-simplify): build a
              game, then the organizer entry, then the legal links. Pushed to the
              bottom so the code box, continue and the demo are all a player sees.
              Each entry keeps a REAL 44px tap target: styled down to inline text
              these measured 17px, and organizers hit them outdoors, one-handed. */}
          <div className="mt-auto pt-6 text-center">
            <div className="flex flex-wrap items-center justify-center gap-x-1 text-[13px] text-zinc-500">
              <a
                href={creatorUrl()}
                className="inline-flex items-center justify-center min-h-[44px] px-2 font-semibold text-zinc-500 underline underline-offset-2 hover:text-zinc-300"
              >
                {t.join.createOwnLink}
              </a>
              {onStaff && (
                <>
                  <span aria-hidden>·</span>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center min-h-[44px] px-2 font-semibold text-zinc-500 underline underline-offset-2 hover:text-zinc-300 transition-colors"
                    onClick={onStaff}
                  >
                    {t.join.staff}
                  </button>
                </>
              )}
            </div>
            <LegalFooter />
          </div>
        </div>
      </div>
    );
  }

  // ── Step 2: registration form ──────────────────────────────────────────────
  const accent = info.branding?.primaryColor ?? '#FF5722';
  const isSolo = info.mode !== 'team';
  // Solo play = one entity, so collapse to a single name field (change:
  // solo-mode-registration). Team mode is returned unchanged.
  const fields = resolveRegistrationFields(info.mode, info.registrationFields);
  const teamFields = fields.filter((f) => f.level === 'team');
  const memberFields = fields.filter((f) => f.level === 'member');
  const description = (info.description ?? '').trim();

  return (
    <Screen>
      {/* Game hero */}
      <div className="mb-4 animate-race-in">
        <div
          className="h-1 w-12 rounded-full mb-2 shadow-stage-badge"
          style={{ background: `linear-gradient(90deg, ${accent}, ${accent}80)` }}
        />
        <h1 dir="auto" className="font-brand text-3xl font-extrabold tracking-tight leading-snug" style={{ color: accent }}>
          {info.branding?.name ?? info.title}
        </h1>
        {/* Real description, or a neutral non-demo empty state (change:
            fix-live-launch-demo-text). Never demo placeholder copy. */}
        <p dir="auto" className="text-zinc-400 text-sm mt-2 leading-relaxed">
          {description || t.promo.noDescription}
        </p>
        {info.requirement && (
          <div className="inline-flex items-center text-xs font-medium text-zinc-500 bg-app-card border border-glass-border rounded-full px-3 py-1 mt-3">
            {info.requirement === 'gps' ? t.promo.reqGps : t.promo.reqAnywhere}
          </div>
        )}
      </div>

      {/* player-ux-night-1227: the choice sits on TOP. As a link under the join button it was below
          the fold, so a teammate with the event code opened a second team. A phone that arrived by
          the team's link already chose. */}
      {!isSolo && !info.deviceTeam && (
        <div role="radiogroup" aria-label={t.devices.joinChoiceAria} data-testid="join-choice" className="grid grid-cols-2 gap-2 mb-4">
          {(['create', 'attach'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={joinMode === m} data-testid={`join-choice-${m}`}
              onClick={() => { setJoinMode(m); setErr(''); }}
              className={joinMode === m
                ? 'flex flex-col items-center justify-center gap-1 min-h-[68px] rounded-2xl border-2 border-[#0F766E] bg-[#0F766E] px-2 py-2 text-center text-sm font-bold leading-tight text-white shadow-[0_6px_16px_-8px_rgba(15,118,110,0.7)]'
                : 'flex flex-col items-center justify-center gap-1 min-h-[68px] rounded-2xl border-2 border-glass-border bg-white px-2 py-2 text-center text-sm font-bold leading-tight text-zinc-300'}>
              <Icon name={m === 'create' ? 'plus' : 'users'} className="w-5 h-5 shrink-0" />
              <span>{m === 'create' ? t.devices.joinModeCreate : t.devices.joinModeAttach}</span>
            </button>
          ))}
        </div>
      )}
      {scanner}

      {!isSolo && joinMode === 'attach' ? (
        <>
          <div className="space-y-4 flex-1">
            <Card className="p-5">
              {info?.deviceTeam ? (
                // Arrived by the team's own link: the code is already known and correct, so
                // the only thing left to ask is this phone's name.
                <p dir="auto" className="text-base font-semibold text-zinc-100 mb-4 leading-relaxed" data-testid="join-team-by-link">
                  {t.devices.joinTeamByLink({ team: info.deviceTeam.displayName })}
                </p>
              ) : (
                <>
                  <p className="text-sm text-zinc-400 mb-3 leading-relaxed">{t.devices.attachExplain}</p>
                  {canScan && (
                    <div className="mb-3">
                      {scanButton(t.devices.scanTeamQr, 'attach-scan')}
                      <p className="mt-2 text-center text-[13px] text-zinc-500">{t.devices.orTypeCode}</p>
                    </div>
                  )}
                  <Input
                    value={teamCode}
                    dir="ltr"
                    onChange={(e) => setTeamCode(normalizeJoinCodeInput(e.target.value))}
                    placeholder={t.devices.teamCodePlaceholder}
                    className="text-center font-mono text-xl tracking-[0.4em] placeholder:font-sans placeholder:text-base placeholder:tracking-normal mb-3"
                    maxLength={6}
                  />
                </>
              )}
              <Input
                value={memberName}
                dir="auto"
                onChange={(e) => setMemberName(e.target.value)}
                placeholder={t.devices.memberNamePlaceholder}
              />
            </Card>
          </div>
          {err && <p role="status" aria-live="polite" className="text-ink-alert text-sm text-center my-3 font-medium animate-fade-up">{err}</p>}
          {err === t.join.signInLost && <ReloadAction label={t.join.reloadCta} />}
          {staffSwitch}
          <Button
            disabled={busy || teamCode.trim().length < 6}
            loading={attachAction.busy}
            onClick={() => void attachAction.run()}
            className="mt-5 !py-4 !text-lg !rounded-2xl"
          >
            {busy ? t.devices.attaching : t.devices.attachCta}
          </Button>
          {info.deviceTeam && (
            <button
              type="button"
              onClick={() => { setJoinMode('create'); setInfo({ ...info, deviceTeam: undefined }); setErr(''); }}
              className="mx-auto mt-4 block min-h-[44px] px-2 text-sm font-semibold text-ink-fire underline-offset-2"
            >
              {t.devices.joinModeCreate}
            </button>
          )}
        </>
      ) : (
      <>
      <div className="space-y-4 flex-1">
        {teamFields.map((f) => (
          <FieldInput key={f.id} field={f} value={values[f.id] ?? ''} onChange={(v) => setValues({ ...values, [f.id]: v })} hasError={fieldErrors.has(f.id)} />
        ))}

        {/* Team mode: each team picks its own name instead of defaulting to the
            first member's name. Skipped if the creator already added a custom
            teamName registration field (rendered above via teamFields). */}
        {!isSolo && !teamFields.some((f) => f.id === 'teamName') && (
          <Card className="p-4">
            <div className="text-sm font-bold text-zinc-200 mb-2 flex items-center gap-2">
              <Icon name="tag" className="w-4 h-4" />
              {t.join.teamName} *
            </div>
            <Input
              value={values.teamName ?? ''}
              dir="auto"
              placeholder={t.join.teamNamePlaceholder}
              data-testid="join-team-name"
              // Focus anchor for focusMissing() — the join button now points the
              // player at whatever it is waiting for instead of going quiet.
              data-field="teamName"
              aria-invalid={fieldErrors.has('teamName') || undefined}
              className={fieldErrors.has('teamName') ? 'border-rp-alert' : ''}
              onChange={(e) => setValues({ ...values, teamName: e.target.value })}
            />
          </Card>
        )}

        <Card className="p-4">
          <div className="text-sm font-bold text-zinc-200 mb-2 flex items-center gap-2">
            <Icon name={isSolo ? 'user' : 'users'} className="w-4 h-4" />
            {isSolo ? t.join.yourName : t.join.teamMembers} *
          </div>
          {isSolo ? (
            // Solo: exactly one name input. No member list, no add-member.
            <Input
              ref={(el: HTMLInputElement | null) => { memberRefs.current[0] = el; }}
              value={members[0] ?? ''} placeholder={t.join.yourName} data-testid="join-name"
              data-field={MEMBER_NAME_FIELD_ID}
              aria-invalid={fieldErrors.has(MEMBER_NAME_FIELD_ID) || undefined}
              className={fieldErrors.has(MEMBER_NAME_FIELD_ID) ? 'border-rp-alert' : ''}
              onChange={(e) => setMembers([e.target.value])} />
          ) : (
            <>
              {members.map((m, i) => (
                <div key={i} className={`flex gap-2 mb-2.5 ${i === justAdded ? 'animate-task-appear motion-reduce:animate-none' : ''}`}>
                  <Input
                    ref={(el: HTMLInputElement | null) => { memberRefs.current[i] = el; }}
                    value={m} placeholder={t.join.memberPlaceholder(i + 1)}
                    data-testid="join-member"
                    {...(i === 0 ? { 'data-field': MEMBER_NAME_FIELD_ID } : {})}
                    aria-invalid={(i === 0 && fieldErrors.has(MEMBER_NAME_FIELD_ID)) || undefined}
                    className={i === 0 && fieldErrors.has(MEMBER_NAME_FIELD_ID) ? 'border-rp-alert' : ''}
                    onChange={(e) => setMembers(members.map((x, j) => (j === i ? e.target.value : x)))} />
                  {members.length > 1 && (
                    <button aria-label={t.join.removeMember(m)} className={`${TAP_TARGET} shrink-0 flex items-center justify-center text-ink-alert font-bold`} onClick={() => setMembers(members.filter((_, j) => j !== i))}>✕</button>
                  )}
                </div>
              ))}
              <button className="text-ink-fire text-sm mt-1 font-bold inline-flex items-center gap-1 min-h-[44px] px-2 -ms-2" onClick={addMember}>
                ＋ {t.join.addMember}
              </button>
            </>
          )}
          {memberFields.filter((f) => f.id !== 'name').map((f) => (
            <div key={f.id} className="mt-4">
              <FieldInput field={f} value={values[f.id] ?? ''} onChange={(v) => setValues({ ...values, [f.id]: v })} hasError={fieldErrors.has(f.id)} />
            </div>
          ))}
        </Card>
      </div>

      {/* jaffa-race-screens: join, and why it was refused, stay on screen however long the form is. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-3 border-t border-glass-border bg-app-bg px-5 pt-3 pb-3">
      {err && <p role="status" aria-live="polite" className="text-ink-alert text-sm text-center mb-2 font-medium animate-fade-up">{err}</p>}
      {err === t.join.signInLost && <ReloadAction label={t.join.reloadCta} />}
          {staffSwitch}

      <Button
        // Disabled ONLY while a join is genuinely in flight. An incomplete form
        // no longer disables it: `submit()` answers the tap by naming what is
        // missing and focusing it. See lib/joinReadiness.ts for why a silent
        // unresponsive primary button was the worse failure.
        disabled={busy}
        loading={submitAction.busy}
        onClick={() => void submitAction.run()}
        data-testid="join-submit"
        className="!py-4 !text-lg !rounded-2xl"
      >
        {busy ? t.join.joining : t.join.joinCta}
      </Button>
      </div>
      {/* flash-missions-v2 (field report 2026-09-27): surprises arrive with a sound. iOS silences web
          audio on the ringer switch, so the hint names both the volume and silent mode. */}
      <div className="mt-3 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={testSound}
          aria-label={t.join.soundTestAria}
          data-testid="sound-test-chip"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full border border-glass-border bg-app-card text-[13px] font-semibold text-zinc-300 active:scale-95 transition-transform motion-reduce:transition-none"
        >
          <Icon name="speaker" className="w-4 h-4" />
          {t.join.soundTest}
        </button>
        {soundTested && <p role="status" className="text-center text-[13px] text-zinc-500" data-testid="volume-hint">{t.join.volumeHint}</p>}
      </div>
      </>
      )}
      {/* Also on the registration step: a deep link with a code skips step 1
          entirely, so this is the only legal surface those players ever see. */}
      <LegalFooter />
    </Screen>
  );
}

function FieldInput({ field, value, onChange, hasError }: { field: RegistrationField; value: string; onChange: (v: string) => void; hasError?: boolean }) {
  const errRing = hasError ? ' border-rp-alert' : '';
  // The visible <label> was never associated with its control (change:
  // play-web-accessibility): a screen reader fell back to the placeholder, and
  // tapping the label did nothing, throwing away a free second tap target on a
  // form filled one handed outdoors.
  const id = useId();
  if (field.type === 'checkbox') {
    return (
      <label className={`flex items-center gap-3 text-sm text-zinc-300 bg-white border border-glass-border rounded-xl px-4 py-3${errRing}`}>
        <input type="checkbox" data-field={field.id} aria-invalid={hasError || undefined}
          checked={value === 'true'} onChange={(e) => onChange(String(e.target.checked))} className="w-4 h-4" />
        {field.label}{field.required && ' *'}
      </label>
    );
  }
  if (field.type === 'select') {
    return (
      <div>
        <label htmlFor={id} className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-1.5">{field.label}{field.required && ' *'}</label>
        <select id={id} data-field={field.id} aria-invalid={hasError || undefined} value={value} onChange={(e) => onChange(e.target.value)}
          className={`w-full px-4 py-4 rounded-2xl bg-white border border-glass-border text-zinc-100 focus:outline-none focus:border-rp-fire/40${errRing}`}>
          <option value="">…</option>
          {(field.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-1.5">{field.label}{field.required && ' *'}</label>
      <Input
        id={id}
        // Focus anchor: the join button points the player at the first thing it
        // is waiting for rather than refusing silently (lib/joinReadiness.ts).
        data-field={field.id}
        aria-invalid={hasError || undefined}
        type={field.type === 'number' ? 'number' : field.type === 'phone' ? 'tel' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.label}
        className={hasError ? 'border-rp-alert' : undefined}
      />
    </div>
  );
}

// change: self-healing-entry. When the phone's sign-in is gone for good, a reload is the one action
// that works (a fresh page restores or creates the identity). A real button, not an instruction.
function ReloadAction({ label }: { label: string }) {
  return (
    <div className="mb-4 flex justify-center">
      <Button variant="ghost" type="button" className="max-w-xs" onClick={() => window.location.reload()}>
        <Icon name="refresh" className="w-4 h-4 me-2" /> {label}
      </Button>
    </div>
  );
}
