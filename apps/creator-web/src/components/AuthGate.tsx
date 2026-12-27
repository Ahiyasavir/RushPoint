import { createContext, useContext, useEffect, useState, Suspense, type ReactNode } from 'react';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import type { User } from 'firebase/auth';
import { getAdditionalUserInfo } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import {
  markJustSignedUp, shouldRedirectAfterSignup,
  readStartIntent, markStartIntent, hasStartIntent,
} from '../lib/creatorOnboarding';
import { doc, setDoc } from 'firebase/firestore';
import { startAsGuest,
  watchAuth,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resetPassword,
  signOut as fbSignOut,
  auth,
  db,
} from '../services/firebase';
import { Button, Card, Input, Label, Spinner } from './ui';
import { claimGuestGames, claimReferral, createGuestClaim } from '../services/calls';
import { claimIsFinished, dropGuestClaim, keepGuestClaim, readGuestClaim, guestClaimPending } from '../lib/guestClaim';
import { dialog, DialogHost } from './dialog';
import { authErrorInfo } from '../lib/authError';
import { ToastHost } from './toast';
import { REFERRAL_BONUS_FREE_RUNS, FREE_PARTICIPANTS_PER_FREE_RUN, PAYMENTS_ENABLED, resolvePlayOrigin, CANONICAL_PLAY_URL } from '@rushpoint/shared';
import { useT } from './LanguageContext';
import { TAP_TEXT } from '../lib/interaction';
import { resolvePublicCreatorRoute } from '../lib/publicCreatorPath';
import { Icon, type IconName } from './Icon';
import { defaultAuthMode, hasSignedInBefore, markSignedIn } from '../lib/guestCreator';
import { markStartOccasion, readStartOccasion } from '../lib/quickStart';
import { SMART_BUILD_OCCASIONS } from '../lib/smartBuildWizard';
import type { OccasionId } from '../lib/occasions';
import { track } from '../lib/track';

const LegalPage = lazyWithRetry('legalGate', () => import('../pages/LegalPage'));
// A game shared by link (change: game-share-link). Served WITHOUT an account for
// the same reason the legal pages are: the recipient of a link is very often
// somebody who has never heard of the product, and bouncing them to a sign-up
// form is indistinguishable from a broken link.
const SharedGamePage = lazyWithRetry('sharedGame', () => import('../pages/SharedGamePage'));

// The participant app, for the no-signup "try a sample game" demo link. This
// opens the FLAGSHIP instant-play demo ("אקדמיית הסוכנים"): the `?game=<id>` promo
// route lets a first-time visitor start a fresh solo run through startInstantPlay
// — free, anonymous, staffless, playable from anywhere on earth, no organizer and
// no access code. Seeded (gallery-published, allowInstantPlay:true) by
// scripts/lib/spy-academy-game-def.mjs. Change: flagship-instant-demo.
// Drawn icons for the landing page's lists, in the dictionary's list order (change: no-stock-emoji).
const USE_CASE_ICON: IconName[] = ['party', 'tent', 'handshake', 'sparkle', 'cake', 'building'];
const FEATURE_ICON: IconName[] = ['target', 'map', 'antenna', 'trophy'];
const DEMO_GAME_ID = 'demo-instant-spy';
const PLAY_URL = import.meta.env.DEV
  ? resolvePlayOrigin(window.location.origin)
  : ((import.meta.env.VITE_PLAY_URL as string | undefined) ?? CANONICAL_PLAY_URL);
const DEMO_URL = `${PLAY_URL}/?game=${DEMO_GAME_ID}`;

interface AuthCtx {
  user: User | null;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>({ user: null, signOut: async () => {}, refreshUser: async () => {} });
export const useAuth = () => useContext(Ctx);

const REF_KEY = 'rp_ref';
const incomingRef = new URLSearchParams(window.location.search).get('ref');
if (incomingRef) { try { localStorage.setItem(REF_KEY, incomingRef); } catch { /* private mode */ } }

// "Take me straight to building" (change: marketing-cta-straight-to-build).
// Captured at module load, exactly like the referral above, because it has to
// survive whatever the auth flow does to the URL next — a Google redirect, or the
// post-signup `nav('/', ...)` — and both of those drop the query string.
if (readStartIntent(window.location.search)) markStartIntent();
const siteOccasion = readStartOccasion(window.location.search);
if (siteOccasion) { markStartOccasion(siteOccasion); track('occasion_chosen', { occasion: siteOccasion, from: 'site' }); }

export function AuthProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [, bump] = useState(0); // force a re-render after an in-place user.reload()

  useEffect(() => watchAuth((u) => { setUser(u); setReady(true); }), []);
  // Remember that this browser has a real account, so the next visit opens on sign in, not sign up.
  useEffect(() => { if (user && !user.isAnonymous) markSignedIn(); }, [user]);
  // Someone who left a guest game behind to sign in: it comes with them, and they land on it.
  // Nothing renders until it answers: the game is not in this account yet, so the Builder would say it is gone.
  const [claimSettled, setClaimSettled] = useState(false);
  useEffect(() => {
    const code = readGuestClaim();
    if (!user || user.isAnonymous || !code) return;
    setClaimSettled(false);
    void claimGuestGames({ code }).then(({ moved }) => {
      dropGuestClaim();
      if (moved.length > 0) window.location.assign(`${import.meta.env.BASE_URL}build/${moved[moved.length - 1]}`);
      else setClaimSettled(true);
    }, (e: { code?: string }) => { if (claimIsFinished(e?.code)) dropGuestClaim(); setClaimSettled(true); });
  }, [user]);
  // Leaving a guest session by any door takes a claim first: nothing else can reach those games afterwards.
  async function signOutKeepingGames() {
    if (auth.currentUser?.isAnonymous) {
      try { keepGuestClaim((await createGuestClaim()).code); } catch { /* the caller that must not lose it checks readGuestClaim */ }
    }
    await fbSignOut();
  }

  // Re-read the (mutated-in-place) Auth user — used after a profile rename so
  // the header/nav reflect the new display name without a full re-login.
  async function refreshUser() {
    await auth.currentUser?.reload();
    bump((n) => n + 1);
  }

  useEffect(() => {
    if (!user) return;
    let ref: string | null = null;
    try { ref = localStorage.getItem(REF_KEY); } catch { /* private mode */ }
    if (!ref || ref === user.uid) { if (ref) { try { localStorage.removeItem(REF_KEY); } catch { /* */ } } return; }
    try { localStorage.removeItem(REF_KEY); } catch { /* */ }
    claimReferral({ referrerUid: ref })
      .then((r) => { if (r.ok && !r.alreadyClaimed) void dialog.alert(t.common.referralBonusApplied); })
      .catch(() => { /* invalid or expired invite, silently ignore */ });
  }, [user, t]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[--surface-0] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-rp-fire/20 border-t-rp-fire animate-spin" />
      </div>
    );
  }

  if (guestClaimPending({ signedIn: !!user && !user.isAnonymous, code: readGuestClaim(), settled: claimSettled })) {
    return (
      <div className="min-h-screen bg-[--surface-0] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="w-8 h-8 rounded-full border-2 border-rp-fire/20 border-t-rp-fire animate-spin" />
        <p className="text-[16px] font-semibold text-[--ink-1]">{t.saveAccount.movingGame}</p>
      </div>
    );
  }

  // Public routes: served without requiring auth. Resolved by ONE pure function
  // (lib/publicCreatorPath) rather than compared inline, because the pathname
  // carries the router basename — `/creator/terms` behind the playtest proxy —
  // and the old inline comparison silently missed every one of those.
  const publicRoute = !user
    ? resolvePublicCreatorRoute(window.location.pathname, import.meta.env.BASE_URL)
    : null;
  if (publicRoute?.kind === 'legal') {
    return (
      <Suspense fallback={<Spinner label="..." />}>
        <LegalPage type={publicRoute.type} standalone />
      </Suspense>
    );
  }
  if (publicRoute?.kind === 'shared') {
    return (
      <Suspense fallback={<Spinner label="..." />}>
        <div className="min-h-screen bg-[--surface-1] dark:bg-[--surface-0] text-[--ink-1] px-4 py-8">
          <SharedGamePage token={publicRoute.token} signedIn={false} />
        </div>
      </Suspense>
    );
  }

  if (!user) return <LoginScreen />;

  return <Ctx.Provider value={{ user, signOut: signOutKeepingGames, refreshUser }}>{children}</Ctx.Provider>;
}

export const GOOGLE_SVG = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

function LoginScreen() {
  const t = useT();
  // creator-web is URL-driven and this screen never navigated after a successful
  // sign-in, so whatever path was in the address bar when auth flipped is what
  // rendered — which is why signing up from /settings "redirected to settings"
  // (change: post-signup-redirect). AuthProvider is mounted INSIDE BrowserRouter
  // (main.tsx), so a navigate here is safe.
  const nav = useNavigate();
  // A stranger opens on sign UP; a browser that has signed in before, on sign in (change:
  // creator-acquisition-and-return). Opening every stranger on "welcome back" was asking them to
  // find the small sign-up link first.
  const [mode, setMode] = useState<'in' | 'up'>(() => defaultAuthMode(hasSignedInBefore()));
  // "Build a game" from the marketing site: a stranger goes straight in as a guest and lands in the
  // new-game wizard; the account is asked for at launch, once there is a game worth saving.
  const [startingGuest, setStartingGuest] = useState(() => hasStartIntent() && !hasSignedInBefore());
  useEffect(() => {
    if (!startingGuest) return;
    startAsGuest().catch(() => setStartingGuest(false));
  }, [startingGuest]);

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  const [err, setErr]   = useState('');
  const [busy, setBusy] = useState(false);

  function switchMode(next: 'in' | 'up') {
    setMode(next); setErr(''); setPassword('');
  }

  // Every auth failure is shown as a popup, not raw red text under the field
  // (change: friendly-auth-errors). "No account with those details" offers a
  // one-tap jump to sign-up; "email already in use" offers a jump to sign-in;
  // everything else is a plain, translated alert instead of
  // "Error (auth/api-key-not-valid…)".
  async function handleAuthError(e: unknown) {
    const info = authErrorInfo(e);
    if (info.silent) return; // the user closed / blocked the Google popup
    const ae = t.auth.errors;
    setErr('');
    if (info.suggestSignUp) {
      if (await dialog.confirm(ae.noMatchTitle, ae.createAccountCta)) switchMode('up');
      return;
    }
    if (info.suggestSignIn) {
      if (await dialog.confirm(ae.emailInUse, ae.goToSignInCta)) switchMode('in');
      return;
    }
    await dialog.alert((ae as Record<string, string>)[info.key] ?? ae.unknown);
  }

  function validateSignUp(): string | null {
    if (!fullName.trim()) return t.auth.validationName;
    if (!email.trim())    return t.auth.validationEmail;
    if (password.length < 8) return t.auth.validationPwdLen;
    return null;
  }

  async function submit() {
    setErr('');
    if (mode === 'up') {
      const ve = validateSignUp();
      if (ve) { setErr(ve); return; }
    }
    setBusy(true);
    try {
      if (mode === 'in') {
        await signInWithEmail(email, password);
      } else {
        const cred = await signUpWithEmail(email, password, fullName.trim());
        await setDoc(doc(db, 'users', cred.user.uid), {
          uid: cred.user.uid,
          displayName: fullName.trim(),
          email: cred.user.email,
          createdAt: new Date().toISOString(),
        }, { merge: true });
        // The email/password SIGN-UP branch is a new account by construction.
        landAfterAuth(true);
      }
    } catch (e) {
      await handleAuthError(e);
    } finally {
      setBusy(false);
    }
  }

  // Send a genuinely NEW creator to the dashboard, and leave everyone else exactly
  // where they were: yanking a returning creator off a page they deliberately
  // opened would be a worse bug than the one this fixes. `replace` so Back does not
  // return to the (now dead) login screen.
  function landAfterAuth(isNewUser: boolean) {
    if (!shouldRedirectAfterSignup({ isNewUser })) return;
    markJustSignedUp();
    nav('/', { replace: true });
  }

  async function google() {
    setErr(''); setBusy(true);
    try {
      const cred = await signInWithGoogle();
      // Google covers BOTH signup and sign-in through one button, so "new" has to
      // come from the credential itself. If the metadata is missing, isNewUser is
      // undefined → treated as returning → no redirect (fail-safe).
      landAfterAuth(getAdditionalUserInfo(cred)?.isNewUser === true);
    }
    catch (e) {
      await handleAuthError(e);
    }
    finally { setBusy(false); }
  }

  async function forgotPassword() {
    setErr('');
    if (!email.trim()) { setErr(t.auth.resetNeedEmail); return; }
    setBusy(true);
    try {
      await resetPassword(email.trim());
      await dialog.alert(t.auth.resetSent(email.trim()));
    } catch (e) {
      await handleAuthError(e);
    } finally {
      setBusy(false);
    }
  }

  const isSignInReady = email.trim() && password;
  const isSignUpReady = fullName.trim() && email.trim() && password;

  const l = t.landing;

  const authCard = (
    <Card className="w-full max-w-sm relative overflow-hidden">
      <div className="h-1 w-full bg-gradient-to-r from-rp-fire to-rp-amber" />
      <div className="p-6">
        <div className="mb-5 text-center">
          <div
            className="w-12 h-12 rounded-2xl mx-auto mb-3.5 flex items-center justify-center text-2xl"
            style={{ background: 'linear-gradient(135deg,#FF5722,#FFB300)', boxShadow: '0 4px 16px rgba(255,87,34,0.35)' }}
          ><Icon name="finish" className="w-6 h-6 text-white" /></div>
          <h2 className="font-brand text-xl font-extrabold text-[--ink-1] tracking-tight">
            {mode === 'in' ? t.auth.welcomeBack : t.auth.createAccount}
          </h2>
          <p className="text-[--ink-3] text-sm mt-1">
            {mode === 'in' ? t.auth.welcomeBackSub : t.auth.createAccountSub}
          </p>
        </div>

        <Button variant="ghost" className="w-full !py-2.5 mb-4" disabled={busy} onClick={google}>
          <span className="flex items-center justify-center gap-2.5 font-semibold text-sm">
            {GOOGLE_SVG} {t.auth.continueWithGoogle}
          </span>
        </Button>

        <div className="flex items-center gap-3 text-[--ink-3] text-xs mb-4">
          <div className="flex-1 h-px bg-[--rp-border]" />
          <span>{t.auth.orWithEmail}</span>
          <div className="flex-1 h-px bg-[--rp-border]" />
        </div>

        <div className="space-y-3">
          {mode === 'up' && (
            <div>
              <Label>{t.auth.fullName}</Label>
              <Input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)}
                placeholder="ישראל ישראלי" autoComplete="name" /> {/* i18n-ignore mockup sample */}
            </div>
          )}

          <div>
            <Label>{t.auth.email}</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com" autoComplete="email" />
          </div>

          <div>
            <Label>{t.auth.password}</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              onKeyDown={(e) => e.key === 'Enter' && submit()} />
            {mode === 'up' && password && (
              <div className="flex gap-1 mt-1.5">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className={`flex-1 h-1 rounded-full transition-all duration-200 ${
                    password.length >= [8, 10, 14, 18][i]
                      ? ['bg-rp-alert', 'bg-rp-amber', 'bg-rp-amber', 'bg-rp-go'][i]
                      : 'bg-[--surface-2]'
                  }`} />
                ))}
              </div>
            )}
          </div>

          {mode === 'in' && (
            <div className="text-end -mt-1.5">
              <button type="button" onClick={forgotPassword} disabled={busy}
                className={`${TAP_TEXT} px-2 -me-2 text-xs text-[--ink-3] hover:text-ink-fire transition-colors disabled:opacity-40`}>
                {t.auth.forgotPassword}
              </button>
            </div>
          )}

          {err && (
            <div className="rounded-lg bg-rp-alert/8 border border-rp-alert/20 px-3 py-2">
              <p className="text-ink-alert text-xs font-medium">{err}</p>
            </div>
          )}

          <Button className="w-full !mt-4"
            disabled={busy || (mode === 'in' ? !isSignInReady : !isSignUpReady)}
            onClick={submit}>
            {busy
              ? (mode === 'in' ? t.auth.signingIn : t.auth.creating)
              : (mode === 'in' ? t.auth.signInBtn : t.auth.createBtn)}
          </Button>

          {mode === 'up' && (
            <p className="text-center text-[12px] text-[--ink-3] leading-relaxed pt-1">
              {t.auth.agreeToTermsLead}
              <a href="/terms" target="_blank" rel="noreferrer" className="underline hover:text-ink-fire">{l.termsLink}</a>
              {t.auth.agreeToTermsBetween}
              <a href="/privacy" target="_blank" rel="noreferrer" className="underline hover:text-ink-fire">{l.privacyLink}</a>
            </p>
          )}

          <p className="text-center text-xs text-[--ink-3] pt-1">
            {mode === 'in' ? t.auth.noAccount : t.auth.haveAccount}{' '}
            <button className={`${TAP_TEXT} -my-2 px-1 text-ink-fire font-semibold hover:underline`}
              onClick={() => switchMode(mode === 'in' ? 'up' : 'in')}>
              {mode === 'in' ? t.auth.signUpFree : t.auth.signIn}
            </button>
          </p>
        </div>
      </div>
    </Card>
  );

  // The logged-in App mounts its own DialogHost/ToastHost, but the logged-out screen
  // renders instead of App — so without these, dialog.*/toast.* calls made here (the
  // forgot-password confirmation, the referral-bonus alert) silently no-op. Mounting
  // them here makes that pre-signin feedback actually render. These two branches are
  // mutually exclusive with App, so the module-singleton host is never double-owned.
  // A visitor who arrived from the marketing CTA has already read the pitch and
  // clicked anyway — showing them the landing page again is asking them to
  // decide twice (change: marketing-cta-straight-to-build). They get the auth
  // card on its own; everyone else gets the full landing page, unchanged.
  //
  // Read, never consumed, here: this screen re-renders on a failed password or a
  // switch to sign-up, and each of those still needs the bare layout. The
  // Dashboard is what spends the intent, once, when it acts on it.
  if (startingGuest) {
    return (
      <div className="min-h-screen bg-[--surface-0] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-rp-fire/20 border-t-rp-fire animate-spin" />
      </div>
    );
  }

  return (
    <>
      {hasStartIntent() ? <BareSignIn authCard={authCard} /> : <Landing authCard={authCard} onStart={(occasion) => {
        markStartIntent();
        if (occasion) { markStartOccasion(occasion); track('occasion_chosen', { occasion, from: 'landing' }); }
        // The landing also answers a game link opened by a stranger. Starting a game must leave that
        // address, or the new guest lands on someone else's game.
        nav('/', { replace: true });
        setStartingGuest(true);
      }} />}
      <DialogHost />
      <ToastHost />
    </>
  );
}

/** The auth card alone, centred, on the same ambient background the Landing uses. */
function BareSignIn({ authCard }: { authCard: ReactNode }) {
  return (
    <div className="min-h-screen bg-[--surface-1] text-[--ink-1] relative overflow-hidden flex items-center justify-center p-4">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-40 -right-40 w-[46rem] h-[46rem] rounded-full opacity-70"
          style={{ background: 'radial-gradient(circle, rgba(255,87,34,0.16) 0%, transparent 62%)', filter: 'blur(90px)' }} />
        <div className="absolute bottom-0 left-1/3 w-[36rem] h-[36rem] rounded-full opacity-40"
          style={{ background: 'radial-gradient(circle, rgba(255,179,0,0.12) 0%, transparent 62%)', filter: 'blur(90px)' }} />
      </div>
      <div className="relative flex justify-center w-full">{authCard}</div>
    </div>
  );
}

function Landing({ authCard, onStart }: { authCard: ReactNode; onStart: (occasion?: OccasionId) => void }) {
  const t = useT();
  const l = t.landing;

  return (
    <div className="min-h-screen bg-[--surface-1] text-[--ink-1] relative overflow-hidden">
      {/* Ambient depth */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-40 -right-40 w-[46rem] h-[46rem] rounded-full opacity-70"
          style={{ background: 'radial-gradient(circle, rgba(255,87,34,0.16) 0%, transparent 62%)', filter: 'blur(90px)' }} />
        <div className="absolute top-1/3 -left-48 w-[40rem] h-[40rem] rounded-full opacity-50"
          style={{ background: 'radial-gradient(circle, rgba(124,58,237,0.12) 0%, transparent 62%)', filter: 'blur(90px)' }} />
        <div className="absolute bottom-0 left-1/3 w-[36rem] h-[36rem] rounded-full opacity-40"
          style={{ background: 'radial-gradient(circle, rgba(255,179,0,0.12) 0%, transparent 62%)', filter: 'blur(90px)' }} />
        <div className="absolute inset-0"
          style={{
            backgroundImage: 'linear-gradient(to right, rgba(10,12,26,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(10,12,26,0.04) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, #000 0%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, #000 0%, transparent 70%)',
          }} />
      </div>

      <div className="relative max-w-6xl mx-auto px-5">
        {/* Top bar */}
        <div className="h-16 flex items-center justify-between">
          <span className="font-brand text-xl font-extrabold bg-gradient-to-r from-rp-fire to-rp-amber bg-clip-text text-transparent">
            RushPoint
          </span>
          <a href="#signin" className={`${TAP_TEXT} px-2 -mx-2 text-sm text-[--ink-3] hover:text-[--ink-1] transition-colors font-medium`}>{l.signInNav}</a>
        </div>

        {/* Hero */}
        <div className="grid md:grid-cols-2 gap-12 items-center min-h-[calc(100vh-4rem)] pb-16">
          <div className="animate-fade-up">
            {incomingRef ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-rp-fire/40 bg-rp-fire/8 px-3.5 py-1.5 text-xs text-ink-fire font-semibold mb-5">
                {l.referralBadge(REFERRAL_BONUS_FREE_RUNS)}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full border border-[--rp-border] bg-[--surface-0]/70 backdrop-blur px-3.5 py-1.5 text-xs text-[--ink-2] font-medium mb-5 shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rp-fire opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-rp-fire" />
                </span>
                {l.badge}
              </div>
            )}
            <h1 className="font-brand text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.02]">
              {l.heroLine1}<br />
              <span className="bg-gradient-to-r from-rp-fire via-rp-amber to-rp-amber bg-clip-text text-transparent">
                {l.heroLine2}
              </span>
            </h1>
            <p className="text-[--ink-2] text-lg sm:text-xl mt-6 max-w-md leading-relaxed">{l.heroSub}</p>
            {/* The first question of the generator IS the call to action: answering it is starting. */}
            <p className="mt-7 font-brand text-xl font-extrabold text-[--ink-1]">{l.chipsTitle}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 max-w-md" data-testid="start-chips">
              {SMART_BUILD_OCCASIONS.map((o) => (
                <button key={o} type="button" onClick={() => onStart(o)}
                  className="min-h-[52px] rounded-2xl border-2 border-rp-fire/40 bg-[--surface-0] px-3 text-[15px] font-bold text-[--ink-1] hover:bg-rp-fire/10 active:scale-95 transition motion-reduce:transform-none">
                  {t.dashboard.wizard.occasionOptions[o]}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <a href={DEMO_URL} target="_blank" rel="noreferrer" className="text-sm font-semibold text-ink-fire hover:bg-rp-fire/10 px-3 py-2.5 rounded-xl transition-colors">{l.tryDemo}</a>
              <a href="#how" className="text-sm font-medium text-[--ink-2] hover:text-[--ink-1] px-3 py-2.5 rounded-xl hover:bg-[--surface-2] transition-colors">{l.ctaSecondary}</a>
            </div>
            <p className="mt-3 text-[14px] font-medium text-[--ink-2]">{l.noSignupNote}</p>
            {/* The return half of the cross-app link (change: cross-app-discovery).
                play-web's join screen points here for would-be organizers; this
                points back for a player who followed a creator link by mistake.
                Deliberately the bare join screen, not the demo — they have a code. */}
            <p className="mt-4 text-sm text-[--ink-3]">
              {l.playerCta}{' '}
              <a href={PLAY_URL} className={`${TAP_TEXT} -my-2 px-1 font-semibold text-ink-fire underline underline-offset-2 hover:opacity-80`}>
                {l.playerLink}
              </a>
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-7 text-xs text-[--ink-3] font-medium">
              <span className="flex items-center gap-1.5"><span className="text-ink-go">✓</span> {l.trustNoCc}</span>
              <span className="flex items-center gap-1.5"><span className="text-ink-go">✓</span> {l.trustDemo}</span>
              <span className="flex items-center gap-1.5"><span className="text-ink-go">✓</span> {PAYMENTS_ENABLED ? l.trustFreePlayers(FREE_PARTICIPANTS_PER_FREE_RUN) : l.trustAllFree(FREE_PARTICIPANTS_PER_FREE_RUN)}</span>
            </div>

            {/* Use-case strip — leads with the launch wedges (events) */}
            <div className="mt-8">
              <p className="text-[13px] uppercase tracking-widest text-[--ink-3] font-semibold mb-2.5">{l.useCasesTitle}</p>
              <div className="flex flex-wrap gap-2">
                {l.useCases.map((u, i) => (
                  <span key={u.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[--rp-border] bg-[--surface-0]/60 px-3 py-1.5 text-xs font-medium text-[--ink-2]">
                    <Icon name={USE_CASE_ICON[i] ?? 'sparkle'} className="w-4 h-4 text-ink-fire" /> {u.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex md:justify-end justify-center animate-fade-up" style={{ animationDelay: '120ms' }}>
            <PhoneMockup />
          </div>
        </div>

        {/* Sign-up band */}
        <div id="signin" className="scroll-mt-20 flex flex-col items-center pb-20">
          <h2 className="font-brand text-2xl font-bold text-[--ink-1]">{l.signupBandTitle}</h2>
          <p className="text-[--ink-3] text-sm mt-1 mb-7">{l.signupBandSub}</p>
          {authCard}
        </div>

        {/* Features */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-16">
          {l.features.map((f, i) => (
            <Card key={f.title} className="p-5 hover:-translate-y-1 transition-transform duration-200">
              <div className="mb-3 text-ink-fire"><Icon name={FEATURE_ICON[i] ?? 'sparkle'} className="w-7 h-7" /></div>
              <div className="font-brand font-bold text-[--ink-1]">{f.title}</div>
              <p className="text-sm text-[--ink-3] mt-1.5 leading-relaxed">{f.body}</p>
            </Card>
          ))}
        </div>

        {/* How it works */}
        <div id="how" className="scroll-mt-20 pb-20">
          <h2 className="text-center font-brand text-2xl font-bold text-[--ink-1] mb-10">{l.howTitle}</h2>
          <div className="grid sm:grid-cols-3 gap-5">
            {l.steps.map((s) => (
              <Card key={s.n} className="p-6">
                <div
                  className="w-9 h-9 rounded-xl text-white font-bold text-sm flex items-center justify-center mb-4"
                  style={{ background: 'linear-gradient(135deg, #FF5722, #FFB300)', boxShadow: '0 2px 12px rgba(255,87,34,0.3)' }}
                >
                  {s.n}
                </div>
                <div className="font-brand font-bold text-[--ink-1] text-base">{s.title}</div>
                <p className="text-sm text-[--ink-3] mt-1.5 leading-relaxed">{s.body}</p>
              </Card>
            ))}
          </div>
          <div className="text-center mt-10">
            <Button className="!px-8 !py-2.5" onClick={() => onStart()}>{l.ctaPrimary}</Button>
          </div>
        </div>

        <footer className="border-t border-[--rp-border] py-6 text-center text-xs text-[--ink-3] space-y-2">
          <p>{l.footerText}</p>
          <p className="flex items-center justify-center gap-3">
            <a href="/privacy" target="_blank" rel="noreferrer" className={`${TAP_TEXT} px-1 hover:text-[--ink-1] hover:underline transition-colors`}>{l.privacyLink}</a>
            <span aria-hidden="true">·</span>
            <a href="/terms" target="_blank" rel="noreferrer" className={`${TAP_TEXT} px-1 hover:text-[--ink-1] hover:underline transition-colors`}>{l.termsLink}</a>
            <span aria-hidden="true">·</span>
            <a href="mailto:admin.rushpoint@gmail.com" className={`${TAP_TEXT} px-1 hover:text-[--ink-1] hover:underline transition-colors`}>admin.rushpoint@gmail.com</a>
          </p>
        </footer>
      </div>
    </div>
  );
}

function PhoneMockup() {
  const board = [
    { rank: 1, name: 'הפלאפל פייב', score: 740, me: false },
    { rank: 2, name: 'שועלי המדבר', score: 690, me: true },
    { rank: 3, name: 'מנהרי השער', score: 615, me: false },
  ];
  // Colours in this mockup are LITERAL on purpose, twice over.
  //  1. creator-web REVERSES the zinc scale (tailwind.config.js), so `text-zinc-800`
  //     resolves to #e7e5e4 — near-white. These cards are white, so the two bold
  //     labels below rendered at ~1.1:1 and were simply invisible, and `bg-zinc-200`
  //     (#292524) painted the *incomplete* progress segment near-BLACK, so it read
  //     as complete. This is the first thing every prospective creator sees.
  //  2. `--ink-*` would be wrong here too: those tokens INVERT under `html.dark`,
  //     while this mockup's surfaces are hardcoded light (it depicts the
  //     light-themed player app), so a token puts #E8EAFF back on #FFFFFF the
  //     moment a creator flips the theme.
  return (
    <div className="relative w-[290px] shrink-0" aria-hidden="true">
      <div className="absolute -inset-8 rounded-[3rem] bg-orange-500/25 blur-3xl" />
      <div className="relative rounded-[2.5rem] border border-white/10 bg-[#18181b] p-2.5 shadow-2xl">
        <div className="rounded-[2rem] overflow-hidden bg-orange-50">
          <div className="h-6 bg-orange-50 flex items-center justify-center">
            <div className="w-16 h-1.5 rounded-full bg-black/20" />
          </div>
          <div className="px-4 pt-1 pb-3">
            <div className="text-[13px] font-extrabold text-orange-600">מסע אוצר העיר העתיקה</div> {/* i18n-ignore mockup sample */}
            <div className="text-[12px] text-[#3D4259]">ניקוד: <span className="font-mono text-orange-600">690</span></div> {/* i18n-ignore mockup sample */}
            <div className="mt-2 flex gap-1">
              <div className="h-1.5 flex-1 rounded-full bg-orange-500" />
              <div className="h-1.5 flex-1 rounded-full bg-orange-500" />
              <div className="h-1.5 flex-1 rounded-full bg-orange-200" />
            </div>
          </div>
          <div className="relative mx-4 h-28 rounded-xl overflow-hidden bg-gradient-to-br from-amber-100 to-orange-200">
            <svg viewBox="0 0 200 110" className="absolute inset-0 w-full h-full">
              <path d="M20 90 C 60 70, 80 40, 130 35 S 180 25, 185 18" fill="none" stroke="#ea580c" strokeWidth="3" strokeDasharray="6 6" strokeLinecap="round" />
              <circle cx="20" cy="90" r="6" fill="#16a34a" />
              <circle cx="130" cy="35" r="5" fill="#ea580c" />
              <circle cx="185" cy="18" r="5" fill="#f97316" />
            </svg>
            <div className="absolute bottom-1.5 right-1.5 text-[9px] bg-white/80 rounded px-1.5 py-0.5 text-[#3D4259]">240מ להמשך</div> {/* i18n-ignore mockup sample */}
          </div>
          <div className="m-4 mt-3 rounded-xl border border-orange-200 bg-white p-3">
            <div className="text-[13px] font-semibold text-[#0A0C1A] flex items-center gap-1"><Icon name="camera" className="w-3.5 h-3.5" />תמונה בשער יפו</div> {/* i18n-ignore mockup sample */}
            <div className="text-[12px] text-[#3D4259] mt-0.5">צלמו את כל הקבוצה מתחת לקשת.</div> {/* i18n-ignore mockup sample */}
            <div className="mt-2 h-6 rounded-lg bg-orange-500 text-white text-[12px] font-bold flex items-center justify-center">שלח תמונה</div> {/* i18n-ignore mockup sample */}
          </div>
          <div className="mx-4 mb-4 rounded-xl bg-white border border-orange-100 p-2.5">
            <div className="text-[12px] font-semibold text-[#0A0C1A] mb-1.5 flex items-center gap-1"><Icon name="trophy" className="w-3.5 h-3.5" />לוח תוצאות</div> {/* i18n-ignore mockup sample */}
            {board.map((r) => (
              <div key={r.rank} className={`flex items-center justify-between text-[12px] py-0.5 ${r.me ? 'text-orange-600 font-bold' : 'text-[#3D4259]'}`}>
                <span className="truncate"><span className="font-mono me-1.5">{r.rank}</span>{r.name}</span>
                <span className="font-mono">{r.score}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuthProvider;
