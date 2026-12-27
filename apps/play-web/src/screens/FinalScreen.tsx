import { useWideLayout } from '../lib/useWideLayout';
import { useEffect, useRef, useState } from 'react';
import { PAYMENTS_ENABLED } from '@rushpoint/shared';
import type { MyTeamState } from '../services/calls';
import { getMyProfile } from '../services/calls';
import { uid } from '../services/firebase';
import type { Session } from '../store';
import { Button, Card, Screen } from '../components/ui';
import { useAsyncAction } from '../hooks/useAsyncAction';
import PostGameSurvey, { alreadyHandled as surveyAlreadyHandled } from '../components/PostGameSurvey';
import { countMissionsDone, finishShareChoices, finishStats, rankSlot, showPodium, type ShareChoice } from '../lib/finishSummary';
import { freshenBoard } from '../lib/freshBoard';
import { useT } from '../i18nContext';
import { useJuice } from '../lib/juice';
import { selectPodium, finishedRaceSeconds } from '@rushpoint/shared';
import { fireConfetti } from '../lib/confetti';
import { finishCelebrationKey, markFinishCelebrated, podiumColumns, shouldCelebrateFinish } from '../lib/finishReveal';
import './finalScreen.css';
import { feedback } from '../lib/sound';
import { COUNT_UP_MS, countUpValue, staggerDelayMs } from '../lib/countUp';
import { creatorUrl } from '../lib/creatorUrl';
import { shareCardLabels } from '../lib/shareCardLabels';
import { shareOutcomeFeedback, type ShareOutcome } from '../lib/shareFeedback';
import { loadChunk } from '../lib/loadChunk';
import LegalFooter from '../components/LegalFooter';
import { LoadingView } from '../components/LoadingView';
import { Icon, medalFor, type IconName } from '../components/Icon';

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`;
}

const MEDAL_BG = [
  'bg-gradient-to-r from-yellow-400/20 to-amber-300/10 border-yellow-400/30',
  'bg-gradient-to-r from-gray-300/20 to-gray-200/10 border-gray-300/30',
  'bg-gradient-to-r from-orange-400/20 to-orange-300/10 border-orange-400/30',
];

export default function FinalScreen({ state, session, onLeave, runEnded = false }: {
  state: MyTeamState; session: Session; onLeave: () => void;
  /** The organizers ended the run before this team finished every stage (finalScreenReason). */
  runEnded?: boolean;
}) {
  const { t, lang } = useT();
  const juice = useJuice();
  // desktop-layouts-play-staff: the standings get a wider card on a computer.
  const wide = useWideLayout();
  const { team, run, game } = state;
  const accent = game.branding?.primaryColor ?? '#FF5722';
  // Staged reveal (change: manual-leaderboard-reveal): a game may ask for the
  // final standings to stay hidden from players until the creator reveals them.
  // EVERY ranking-derived surface here (rank badge, podium, board, share text)
  // reads this gated `board`, never run.leaderboard directly — before this gate
  // an unpublished board rendered in full. `run.leaderboard` still means "the run
  // was finalized" and keeps driving the badges + waiting state.
  // player-ux-night-1227: the snapshot lags the phone, so this team's own row is brought up to date.
  const board = run.leaderboard?.published
    ? { ...run.leaderboard, rankings: freshenBoard(run.leaderboard.rankings, team.id, team.score,
      { timeOnly: game.scoringPreset === 'time_only', sealed: game.testMode === true }) }
    : null;
  const boardWithheld = !!run.leaderboard && !run.leaderboard.published;
  const myEntry = board?.rankings.find((r) => r.teamId === team.id);
  const myRank = myEntry?.rank;
  const finalScore = myEntry?.score ?? team.score;
  const isTimeOnly = game.scoringPreset === 'time_only';

  // Prefer the server's ranked duration so this matches the TV / ceremony /
  // recap boards exactly (a frozen-before-finish board would otherwise show a
  // different completion time here than everywhere else). Fall back to the raw
  // timestamps only if the team isn't in the snapshot yet.
  // Before the board is published the time comes from the team's own record, with the same
  // exclusions the board applies (a hold, waiting for a station, clock-pausing missions). The raw
  // span showed 1:23 to a team whose clock, and whose board time, said 0:32 (found 2026-10-11).
  const totalSec = myEntry?.durationSeconds ?? finishedRaceSeconds(team);
  // player-simplify (G): what the player lived through (missions, time), never the game's
  // vocabulary ("stages done", "fastest stage", "hints used"). lib/finishSummary.ts decides.
  const missionsDone = countMissionsDone(team.stages);
  const stats = finishStats({ isTimeOnly, totalSec, missionsDone });
  const rankState = rankSlot({ published: !!board, rank: myRank });
  // The survey sits behind ONE tap below the board. Not offered at all once this device answered
  // or dismissed it for this run (the survey itself keeps the same record).
  const [surveyOffered] = useState(() => !surveyAlreadyHandled(session.runId));
  const [surveyOpen, setSurveyOpen] = useState(false);
  // One share button; a choice opens only when there is more than the result to share.
  const [shareChoiceOpen, setShareChoiceOpen] = useState(false);
  // One note for all three share buttons (change: share-ladder-unification).
  // 'ok' = it genuinely landed; 'copied' = the channel failed and we put the link
  // on the clipboard instead; null = nothing to say, which now means ONLY "the
  // player dismissed the OS share sheet". Before this, a cancellation and a real
  // failure both resolved to 'failed' and both stayed silent, so a broken share
  // was indistinguishable from a dead button — on the one screen that carries the
  // whole viral loop.
  const [shareNote, setShareNote] = useState<'ok' | 'copied' | null>(null);
  const shared = shareNote === 'ok';

  // Celebrate the finish once — a brand-colored confetti burst plus the existing
  // mute-gated rank-up sound+haptic, timed to land with the score-pop. Reduced-motion
  // is honored inside fireConfetti() and the mute toggle inside feedback(); the ref
  // guard stops any re-render (live leaderboard updates, survey steps) from re-firing
  // the climax.
  //
  // The score counts up from 0 (lib/countUp.ts) and the climax lands when the
  // count does; the rank line is revealed after it. Once the count is done the
  // card renders `finalScore` itself, never the animated value, so a board that
  // publishes mid-count can never leave a wrong number on screen. Reduced motion
  // and time_only (no score to count) skip straight to the end. The ref is set
  // only when the climax actually fires, so StrictMode's mount-cleanup-mount
  // simply restarts the count instead of swallowing it.
  const climaxFired = useRef(false);
  const [reduceMotion] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const countTargetRef = useRef(finalScore);
  countTargetRef.current = finalScore;
  const [shownScore, setShownScore] = useState(() => (reduceMotion ? finalScore : 0));
  const [countDone, setCountDone] = useState(reduceMotion || isTimeOnly);
  useEffect(() => {
    if (climaxFired.current) return;
    const climax = () => {
      if (climaxFired.current) return;
      climaxFired.current = true;
      setCountDone(true);
      // overnight-ux P8: once per RUN, not per mount. A reload of the finish screen (or coming back
      // to it from the history) used to replay the whole climax. Fails open: no storage, celebrate.
      const store = typeof window !== 'undefined' ? window.localStorage : null;
      const key = finishCelebrationKey(session.runId, team.id);
      if (!shouldCelebrateFinish(store, key)) return;
      markFinishCelebrated(store, key);
      fireConfetti();
      feedback('rankUp');
    };
    if (reduceMotion || isTimeOnly || game.testMode === true) {
      const id = window.setTimeout(climax, 350);
      return () => window.clearTimeout(id);
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const elapsed = now - t0;
      setShownScore(countUpValue(countTargetRef.current, elapsed, COUNT_UP_MS));
      if (elapsed >= COUNT_UP_MS) { climax(); return; }
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
    // Runs once per mount on purpose: the climax is a one-time moment, and the
    // live target is read through countTargetRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-hide, keyed on the note VALUE rather than scheduled inside noteShare.
  // Three buttons share this note, so two shares in quick succession would
  // otherwise leave the first call's pending timeout alive to clear the second
  // call's note early. Same shape as PlayScreen's toast timer, for the same
  // reason recorded there.
  useEffect(() => {
    if (!shareNote) return;
    const id = window.setTimeout(() => setShareNote(null), 2500);
    return () => window.clearTimeout(id);
  }, [shareNote]);

  // A team photo to offer as a branded individual share (share-branding).
  const firstPhotoUrl = (() => {
    const subs = (team as { taskSubmissions?: Record<string, { photoUrl?: string }> }).taskSubmissions;
    if (!subs) return null;
    for (const s of Object.values(subs)) if (s?.photoUrl) return s.photoUrl;
    return null;
  })();

  // Top-3 podium for the reveal + the branded podium share (podium-share-moment). Only with three
  // teams or more: one or two teams drew a lone tower that repeated the board below it.
  const podiumShown = showPodium(board?.rankings.length ?? 0);
  const { podium: podiumAll } = selectPodium(board?.rankings ?? [], team.id);
  const podium = podiumShown ? podiumAll : [];
  const shareChoices = finishShareChoices({ hasPhoto: !!firstPhotoUrl, podiumShown: podium.length > 0 });

  // Every share button reports through here, so no surface can quietly go dead
  // again. `fallbackLink` is what lands on the clipboard when the channel failed.
  async function noteShare(result: ShareOutcome, fallbackLink: string) {
    const verdict = shareOutcomeFeedback(result);
    if (verdict === 'silent') return; // the player dismissed the sheet
    if (verdict === 'fallback') {
      try { await navigator.clipboard.writeText(fallbackLink); } catch { /* still show the notice */ }
      setShareNote('copied');
    } else {
      setShareNote('ok');
    }
  }

  async function sharePodiumFn() {
    if (podium.length === 0) return;
    // A redeploy renames this chunk; a tab on the old shell 404s it. Degrade to
    // the ordinary failure notice rather than an unhandled rejection and a dead
    // button (change: handler-chunk-resilience).
    const mod = await loadChunk(() => import('../lib/podiumCard'));
    if (!mod) { await noteShare('failed', creatorUrl()); return; }
    const result = await mod.sharePodium(podium, {
      gameName: game.branding?.name ?? game.title,
      ctaUrl: creatorUrl(),
      title: shareCardLabels(t.final, isTimeOnly).podiumTitle,
      text: t.final.shareText({
        team: team.displayName, game: game.branding?.name ?? game.title,
        rankPart: '', timePart: '', url: creatorUrl().replace(/^https?:\/\//, ''),
      }),
    });
    await noteShare(result, creatorUrl());
  }

  async function sharePhotoFn() {
    if (!firstPhotoUrl) return;
    const playBase = window.location.origin;
    const mod = await loadChunk(() => import('../lib/sharePhoto'));
    if (!mod) { await noteShare('failed', creatorUrl()); return; }
    const result = await mod.sharePhoto(firstPhotoUrl, {
      playBaseUrl: playBase,
      gameId: (game as { id?: string }).id ?? null,
      urlText: creatorUrl().replace(/^https?:\/\//, ''),
      caption: t.final.shareText({
        team: team.displayName, game: game.branding?.name ?? game.title,
        rankPart: '', timePart: '', url: creatorUrl().replace(/^https?:\/\//, ''),
      }),
    });
    await noteShare(result, creatorUrl());
  }

  async function share() {
    const name = game.branding?.name ?? game.title;
      const rankPart = myRank ? t.final.shareRankPart({ rank: myRank }) : '';
      const timePart = totalSec != null ? t.final.shareTimePart({ time: fmtDuration(totalSec) }) : '';
      const text = t.final.shareText({
        team: team.displayName,
        game: name,
        rankPart,
        timePart,
        url: creatorUrl().replace(/^https?:\/\//, ''),
      });
      const labels = shareCardLabels(t.final, isTimeOnly);
      const mod = await loadChunk(() => import('../lib/storyCard'));
      if (!mod) { await noteShare('failed', creatorUrl()); return; }
      const result = await mod.shareStoryCard({
        gameName: name,
        teamName: team.displayName,
        score: finalScore,
        heroValue: isTimeOnly ? (totalSec != null ? fmtDuration(totalSec) : undefined) : undefined,
        rank: myRank,
        totalTime: totalSec != null ? fmtDuration(totalSec) : undefined,
        // The card's third slot says missions too, like the screen (player-simplify).
        stagesDone: String(missionsDone),
        ctaUrl: creatorUrl(),
        badges: juice?.shareBadges(juice.badgeInputFrom(state, session.runId)),
        headline: labels.headline,
        scoreLabel: labels.scoreLabel,
        rankLabel: labels.rankLabel,
        timeLabel: labels.timeLabel,
        stagesLabel: t.final.statMissions,
        ctaText: labels.ctaText,
      }, text);
      await noteShare(result, creatorUrl());
  }

  // Single-flight guards (mirrors PlayScreen's shareProgress): setBusy is async, so a
  // same-batch ghost double-tap could otherwise pass the busy===false check twice and
  // fire two canvas renders + two native share sheets / downloads before the disabled
  // re-render lands. useAsyncAction rejects the re-entrant tap synchronously.
  const shareAction = useAsyncAction(share);
  const sharePhotoAction = useAsyncAction(sharePhotoFn);
  const sharePodiumAction = useAsyncAction(sharePodiumFn);
  const busy = shareAction.busy || sharePhotoAction.busy || sharePodiumAction.busy;

  // ── Test mode (change: test-mode-hidden-scoring) ───────────────────────────
  // A neutral finish: completion only — no score, no rank, no podium, no board,
  // no share card. An EARLY RETURN rather than a dozen `!sealed &&` guards, so no
  // scoring surface below can be reintroduced by accident; the payload is already
  // empty of scores, so everything under here would render blanks anyway.
  //
  // Placed AFTER every hook on purpose. Returning above them would run one hook
  // fewer on this render than the last, which is React error #300 — the exact
  // crash `react-hooks/rules-of-hooks` exists to catch.
  if (game.testMode === true) {
    return (
      <Screen>
        <div data-testid="final-screen-test-mode" className="flex-1 flex flex-col items-center justify-center text-center gap-5">
          <div className="animate-score-pop">
            <div
              className="w-24 h-24 rounded-3xl flex items-center justify-center text-5xl mx-auto mb-3"
              style={{ background: `radial-gradient(circle at 40% 35%, ${accent}30, ${accent}08)`, boxShadow: `0 0 40px ${accent}40` }}
            >
              <Icon name="checkCircle" className="w-12 h-12" />
            </div>
            <h1 className="font-brand text-4xl font-extrabold" style={{ color: accent }}>{t.play.testModeDoneTitle}</h1>
            <p dir="auto" className="text-zinc-400 mt-1">{t.final.subtitle({ name: team.displayName })}</p>
          </div>
          <Card className="p-6 w-full" style={{ borderColor: `${accent}30` }}>
            <p className="text-zinc-400">{t.play.testModeDoneBody}</p>
          </Card>
          <Button variant="ghost" onClick={onLeave} className="w-full">{t.final.leave}</Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen wide={wide}>
      {/* Computer (issue 47): the trophy across the top, the cards in two columns, so the finish
          is one screen instead of a long column. */}
      <div data-testid="final-screen" className={wide
        ? 'flex-1 columns-2 gap-5 text-center py-6 [&>*]:break-inside-avoid [&>*]:mb-5 [&>*]:w-full'
        : 'flex-1 flex flex-col items-center justify-center text-center gap-5'}>

        {/* Trophy + title */}
        <div className={`animate-score-pop ${wide ? '[column-span:all]' : ''}`}>
          <div
            className="w-24 h-24 rounded-3xl flex items-center justify-center text-5xl mx-auto mb-3"
            style={{ background: `radial-gradient(circle at 40% 35%, ${accent}30, ${accent}08)`, boxShadow: `0 0 40px ${accent}40` }}
          >
            <Icon name="trophy" className="w-12 h-12" />
          </div>
          <h1 className="font-brand text-4xl font-extrabold" style={{ color: accent }}>{runEnded ? t.final.titleRunEnded : t.final.title}</h1>
          <p className="text-zinc-400 mt-1">{runEnded ? t.final.endedBody : t.final.madeIt}</p>
        </div>

        {/* Score card — a time_only run isn't ranked by points (the "score" is just
            a completion bonus and misreads as a leaderboard total), so the hero
            metric there is the finish time instead. */}
        <Card className="p-6 w-full" style={{ borderColor: `${accent}30` }}>
          {/* overnight-ux P12: the card is the TEAM's. Its own name leads it, large, in the game's
              colour, so the screenshot a team shares says whose result this is. */}
          <div data-testid="final-team-name" className="mb-4">
            <div className="text-[13px] font-semibold text-zinc-500">{t.final.yourTeam}</div>
            <div dir="auto" className="font-brand text-2xl font-extrabold leading-tight break-words line-clamp-2" style={{ color: accent }}>
              {team.displayName}
            </div>
          </div>
          <div className="text-xs text-zinc-500 uppercase tracking-widest mb-1">{isTimeOnly ? t.final.finishTimeLabel : t.final.scoreLabel}</div>
          <div
            data-testid="final-score"
            className="text-6xl font-brand font-extrabold my-2 tabular-nums animate-score-pop bg-gradient-to-r bg-clip-text text-transparent"
            style={{ backgroundImage: `linear-gradient(135deg, ${accent}, ${accent}99)` }}
          >
            {isTimeOnly ? (totalSec != null ? fmtDuration(totalSec) : '—') : (countDone ? finalScore : shownScore)}
          </div>
          {/* The rank row keeps its height while the board can still arrive, so the card does not
              jump when the rank lands (player-simplify; lib/finishSummary.ts rankSlot). */}
          {rankState === 'rank' && myRank ? (
            // overnight-ux P8: the rank LANDS (a short drop and settle, finalScreen.css) once the
            // count is done, as a pill big enough to be the moment, not a footnote.
            <div data-testid="final-rank" className="flex justify-center min-h-[40px]">
              <div className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 border ${countDone ? 'rp-rank-land' : 'invisible'}`}
                style={{ borderColor: `${accent}40`, background: `${accent}12` }}>
                {medalFor(myRank - 1, 'w-7 h-7') ?? <Icon name="medal" className="w-7 h-7" />}
                <span className="text-lg font-brand font-extrabold text-zinc-100">{t.final.rankLabel({ rank: myRank })}</span>
              </div>
            </div>
          ) : rankState === 'reserve' ? (
            <div aria-hidden className="min-h-[40px]" />
          ) : null}
          {/* player-ux-night-1227: the share sits with the result it shares, above the fold on a small
              phone; it used to be under the recap card. */}
          {/* ONE share button (player-simplify). With a team photo or a podium to offer, the same
              button opens a short choice, result first; otherwise it shares the result at once. */}
          <Button className="mt-4" disabled={busy} data-testid="final-share"
            aria-expanded={shareChoices.mode === 'choose' ? shareChoiceOpen : undefined}
            onClick={() => {
              if (shareChoices.mode === 'direct') void shareAction.run();
              else setShareChoiceOpen((o) => !o);
            }}>
            {busy ? t.final.shareCreating : shared ? t.final.shareSaved : t.final.shareBtn}
          </Button>
          {shareChoices.mode === 'choose' && shareChoiceOpen && (
            <div className="mt-2 flex flex-col gap-1 animate-fade-up motion-reduce:animate-none" data-testid="final-share-choices">
              {shareChoices.choices.map((c: ShareChoice) => (
                <button key={c} type="button" disabled={busy}
                  onClick={() => {
                    setShareChoiceOpen(false);
                    if (c === 'result') void shareAction.run();
                    else if (c === 'photo') void sharePhotoAction.run();
                    else void sharePodiumAction.run();
                  }}
                  className="w-full min-h-[44px] rounded-xl text-sm font-semibold text-ink-fire hover:bg-white/60 disabled:opacity-50">
                  {c === 'result' ? t.final.shareResult : c === 'photo' ? t.final.sharePhoto : t.final.sharePodium}
                </button>
              ))}
            </div>
          )}
          {/* A share that FAILED now says so and tells the player what we did
              instead. A cancelled one still says nothing — see noteShare. */}
          {shareNote === 'copied' && (
            <p role="status" className="mt-2 text-center text-sm font-semibold text-zinc-400">{t.final.shareFailed}</p>
          )}
        </Card>

        {/* Race recap */}
        <Card className="p-4 w-full">
          <div className="text-sm font-semibold text-zinc-300 mb-3 text-start flex items-center gap-1.5"><Icon name="image" className="w-4 h-4 shrink-0" />{t.final.recapTitle}</div>
          <div className={`grid gap-2.5 ${stats.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {stats.map((s, i) => s.kind === 'missions'
              ? <Stat key="missions" index={i} label={t.final.statMissions} value={String(s.count)} accent={accent} />
              : <Stat key="time" index={i} label={t.final.statTotalTime} value={totalSec != null ? fmtDuration(totalSec) : t.final.statNotFinished} accent={accent} />)}
          </div>
        </Card>

        {/* player-ux-hooked: what the team collected on this run. */}
        {juice && <juice.AlbumCard input={juice.badgeInputFrom(state, session.runId)} />}

        <BadgesCard finalized={!!run.leaderboard} />

        {/* Podium reveal: top 3 rise onto a 1-2-3 podium (motion-reduce → instant) */}
        {podium.length > 0 && (
          <Card className="p-4 w-full">
            <div className="flex items-end justify-center gap-2 pt-1">
              {/* overnight-ux P8: drawn second, first, third; revealed third, then second, then first
                  (lib/finishReveal.ts), so the winner is the last to land. */}
              {podiumColumns(podium, reduceMotion).map(({ place, entry: e, delayMs }) => {
                if (!e) return <div key={place} className="flex-1" />;
                const h = place === 1 ? 'h-24' : place === 2 ? 'h-16' : 'h-12';
                const isMe = e.teamId === team.id;
                return (
                  <div key={place}
                    className="flex-1 flex flex-col items-center justify-end rp-podium-rise"
                    style={{ animationDelay: `${delayMs}ms` }}>
                    <div className="leading-none">{medalFor(place - 1, 'w-8 h-8')}</div>
                    <div dir="auto" className={`text-xs font-semibold truncate max-w-full ${isMe ? 'text-ink-fire' : 'text-zinc-200'}`}>{e.teamName}</div>
                    <div className="text-[13px] text-zinc-400 mb-1">
                      {isTimeOnly
                        ? (() => { const d = board?.rankings.find((x) => x.teamId === e.teamId)?.durationSeconds; return d != null ? fmtDuration(d) : '—'; })()
                        : e.score}
                    </div>
                    <div className={`w-full ${h} rounded-t-lg flex items-start justify-center pt-1 font-brand font-extrabold ${isMe ? 'bg-rp-fire/30 border border-rp-fire/40 text-ink-fire' : 'bg-app-raised border border-glass-border text-zinc-300'}`}>{place}</div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Leaderboard */}
        {board && board.rankings.length > 0 && (
          <Card className="p-4 w-full">
            <div className="text-sm font-semibold text-zinc-300 mb-3 text-start flex items-center gap-1.5"><Icon name="trophy" className="w-4 h-4 shrink-0" />{t.final.leaderboardTitle}</div>
            <div className="space-y-1.5">
              {board.rankings.slice(0, 10).map((r, i) => {
                const isMe = r.teamId === team.id;
                const medalBg = i < 3 ? MEDAL_BG[i] : '';
                return (
                  <div
                    key={r.teamId}
                    className={`
                      flex items-center gap-3 text-sm px-3 py-2 rounded-xl border
                      animate-fade-up
                      ${isMe ? 'border-rp-fire/30 bg-rp-fire/8 text-zinc-100' : `${medalBg || 'border-transparent'} text-zinc-400`}
                    `}
                    style={{ animationDelay: `${i * 60}ms` }}
                  >
                    <span className="w-6 flex items-center justify-center">
                      {medalFor(i, 'w-6 h-6') ?? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white/10 text-zinc-400 text-xs font-mono font-semibold">{r.rank}</span>
                      )}
                    </span>
                    <span dir="auto" className="flex-1 text-start font-medium">{r.teamName}</span>
                    {/* fair-final-score: the published speed bonus is shown, never folded in silently. */}
                    {!isTimeOnly && (r.speedBonus ?? 0) > 0 && (
                      <span className="text-[11px] text-zinc-500">{t.final.scoreWithSpeed({ points: r.points ?? r.score, bonus: r.speedBonus ?? 0 })}</span>
                    )}
                    <span className={`font-mono text-xs font-semibold${isMe ? ' text-ink-fire' : ''}`}>
                      {isTimeOnly ? (r.durationSeconds != null ? fmtDuration(r.durationSeconds) : '—') : r.score}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Finalized, but the host is staging the reveal — say so plainly instead
            of showing a blank space where the board would be. */}
        {boardWithheld && (
          <Card className="p-6 w-full text-center">
            <div className="mb-2 flex justify-center text-zinc-400"><Icon name="eyeOff" className="w-10 h-10" /></div>
            <div className="text-sm font-semibold text-zinc-300">{t.final.notRevealedTitle}</div>
            <p className="text-zinc-500 text-sm mt-1">{t.final.notRevealedBody}</p>
          </Card>
        )}

        {!run.leaderboard && (
          <LoadingView
            className="py-2"
            messages={[t.final.waitingFinalize, t.final.finalizingTally, t.final.finalizingRanks]}
          />
        )}

        {/* Post-game feedback survey (post-game-feedback), behind ONE tap below the board
            (player-simplify). Offered from the moment the team finishes, including the wait for
            the host to finalize; never once this device answered or dismissed it. */}
        {surveyOffered && (surveyOpen
          ? <div className="w-full"><PostGameSurvey session={session} lang={lang} /></div>
          : (
            <button type="button" data-testid="final-survey-open" onClick={() => setSurveyOpen(true)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-2xl border border-glass-border bg-white/70 text-sm font-semibold text-zinc-300 hover:bg-white transition-colors">
              <Icon name="face4" className="w-5 h-5" aria-hidden />
              {t.final.surveyOpen}
            </button>
          ))}
      </div>

      {/* Viral footer — hidden only for Pro runs (white-label). The create-your-own
          INVITE shows in both free and paid mode so every finisher gets a next step.
          The ?ref REWARD (a free run credited to the host when a finisher signs up as
          a creator) is a payments concept, so it is only appended when payments are on;
          in free mode the CTA links to the plain creator URL (no dead ?ref param). */}
      {run.billingType !== 'pro' && (
        <a href={PAYMENTS_ENABLED ? `${creatorUrl()}/?ref=${team.ownerUid}` : creatorUrl()} target="_blank" rel="noreferrer"
          className="block mt-2 rounded-2xl border border-glass-border bg-white/70 px-4 py-3 text-center hover:bg-white transition-colors">
          <div className="flex items-center justify-center gap-1.5 text-[13px] text-zinc-500 mb-0.5">
            <Icon name="bolt" className="w-4 h-4" /> {t.final.poweredBy}
          </div>
          <div className="text-sm font-semibold" style={{ color: accent }}>
            {t.final.buildOwn}
          </div>
        </a>
      )}
      <Button variant="ghost" onClick={onLeave} className="mt-2">{t.final.leave}</Button>
      {/* Same legal links as the Join screen. Once a player has finished they
          never pass through Join again, so without this the privacy policy
          would be unreachable from the last screen they actually look at. */}
      <LegalFooter />
    </Screen>
  );
}

function Stat({ label, value, accent, index }: { label: string; value: string; accent: string; index: number }) {
  // Staggered in 80 ms steps (lib/countUp.ts staggerDelayMs); reduced motion shows them at once.
  return (
    <div data-testid="final-stat" className="bg-app-raised rounded-xl px-3 py-2.5 text-start animate-fade-up motion-reduce:animate-none"
      style={{ animationDelay: `${staggerDelayMs(index)}ms` }}>
      <div className="text-[13px] text-zinc-400 mb-0.5">{label}</div>
      {/* overnight-ux: the value in ink, not the game accent: a creator's accent on this light tile
          measured 2.84:1. The accent stays on the tile's start edge, where it carries no text. */}
      <div className="text-base font-bold font-brand tabular-nums text-zinc-100 border-s-4 ps-2 -ms-1" style={{ borderColor: accent }}>{value}</div>
    </div>
  );
}

// Cross-run badges (change: player-profile-badges): the player's earned badges,
// with any newly-unlocked this game highlighted. Reads the server-written profile
// (recorded on finish); newness is tracked locally so it only celebrates once.
const BADGE_ICON: Record<string, IconName> = {
  first_finish: 'finish', explorer: 'compass', pathfinder: 'map', veteran: 'medal', high_scorer: 'hundred', legend: 'crown',
};

// Badges are written by the async onRunFinalized trigger AFTER finalize completes, so
// on a solo instant-play finish (where run.leaderboard is already set at first mount,
// so `finalized` never flips) the first fetch races the trigger and comes back empty.
// A small bounded poll closes that gap without ever spamming the callable.
const MAX_BADGE_POLLS = 3;
const BADGE_POLL_INTERVAL_MS = 2000;

function BadgesCard({ finalized }: { finalized: boolean }) {
  const { t } = useT();
  const [badges, setBadges] = useState<string[] | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  // Profiles are recorded when the organizer finalizes the run, so (re)fetch on mount
  // and again once the run is finalized — that's when new badges actually appear. If
  // finalized but the list is still empty (the trigger hasn't landed yet), retry a
  // bounded few times a couple of seconds apart, then stop.
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let attempts = 0;

    const poll = () => {
      attempts += 1;
      getMyProfile({})
        .then((res) => {
          if (!alive) return;
          const earned = res.profile.badges ?? [];
          // Per-player key: on a shared device, each player's "already seen" set is
          // separate so player B doesn't inherit player A's highlighted-badge state.
          const seenKey = `rp.badges.seen.${uid() ?? 'anon'}`;
          let seen: string[] = [];
          try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch { /* ignore */ }
          const seenSet = new Set(seen);
          setFresh(new Set(earned.filter((b) => !seenSet.has(b))));
          setBadges(earned);
          try { localStorage.setItem(seenKey, JSON.stringify(earned)); } catch { /* ignore */ }
          // Bounded eventual-consistency retry: only while finalized, still empty, and
          // under the attempt cap. Stops the moment badges arrive or the cap is hit.
          if (finalized && earned.length === 0 && attempts < MAX_BADGE_POLLS) {
            timer = window.setTimeout(poll, BADGE_POLL_INTERVAL_MS);
          }
        })
        .catch(() => { if (alive) setBadges((b) => b ?? []); });
    };

    poll();
    return () => { alive = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [finalized]);

  if (!badges || badges.length === 0) return null;
  const label = (id: string): string => {
    const map = t.badges as unknown as Record<string, string>;
    return map[id] ?? id;
  };
  return (
    <Card className="p-4 w-full">
      <div className="text-sm font-bold text-zinc-100 mb-3">{t.badges.title}</div>
      <div className="flex flex-wrap gap-2">
        {badges.map((b) => (
          <div
            key={b}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 border text-sm ${
              fresh.has(b)
                ? 'border-accent bg-accent/10 text-ink-fire animate-score-pop motion-reduce:animate-none'
                : 'border-glass-border text-zinc-300'
            }`}
          >
            <Icon name={BADGE_ICON[b] ?? 'medal'} className="w-4 h-4 shrink-0" />
            <span dir="auto">{label(b)}</span>
            {fresh.has(b) && <span className="text-[12px] font-bold uppercase">{t.badges.new}</span>}
          </div>
        ))}
      </div>
    </Card>
  );
}
