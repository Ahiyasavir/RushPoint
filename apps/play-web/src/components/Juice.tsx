// The collectible, climbing and helper moments (player-ux-hooked). This whole file is a separate
// chunk (lib/juice.ts): it is an extra on top of a screen that already works, so a phone that could
// not load it simply plays without it.
import { useEffect, useRef, useState } from 'react';
import type { IconName } from '@rushpoint/shared';
import { useT } from '../i18nContext';
import { feedback } from '../lib/sound';
import { albumBadges, newBadges, type Badge, type BadgeId, type BadgeInput } from '../lib/badges';
import { rankClimb } from '../lib/rankClimb';
import type { PhoneJob } from '../lib/phoneJob';
import { kindsKey, missionKinds } from '../lib/missionMemory';
import { missionProgress } from '../lib/missionProgress';
import type { MyTeamState } from '../services/calls';
import { Icon } from './Icon';

const BADGE_LOOK: Record<BadgeId, { icon: IconName; hex: string }> = {
  start: { icon: 'flag', hex: '#C2410C' },
  camera: { icon: 'camera', hex: '#BE185D' },
  solver: { icon: 'bulb', hex: '#7E22CE' },
  streak: { icon: 'flame', hex: '#B91C1C' },
  explorer: { icon: 'compass', hex: '#0369A1' },
  half: { icon: 'target', hex: '#1D4ED8' },
  crew: { icon: 'users', hex: '#0F766E' },
  flash: { icon: 'bolt', hex: '#B45309' },
  finish: { icon: 'trophy', hex: '#15803D' },
};

const JOB_ICON: Record<PhoneJob, IconName> = { read: 'megaphone', navigate: 'map', check: 'checkCircle', scout: 'eye' };

function Medallion({ badge, size }: { badge: Badge; size: string }) {
  const look = BADGE_LOOK[badge.id];
  return (
    <span aria-hidden="true" className={`grid place-items-center rounded-full ${size} ${badge.earned ? 'text-white shadow-md' : 'border-2 border-dashed border-[#D6C7B8] text-[#A8998A]'}`}
      style={badge.earned ? { background: look.hex } : undefined}>
      <Icon name={look.icon} className="w-1/2 h-1/2" />
    </span>
  );
}

/** The album's input, from what the phone already holds. */
export function badgeInputFrom(state: MyTeamState, runId: string): BadgeInput {
  const { team, game } = state;
  const stages = Array.isArray(team.stages) ? team.stages : [];
  return {
    records: stages.flatMap((s) => s.tasks ?? []),
    kinds: missionKinds(kindsKey(runId, team.id), state.activeStageTasks),
    phones: team.devices?.length ?? team.deviceUids?.length ?? 1,
    teamMode: game.mode === 'team',
    flashWon: Object.values(team.flashClaims ?? {}).some((c) => c?.status === 'approved'),
    sealed: game.testMode === true,
    progress: missionProgress(stages),
  };
}

/** What the share card draws: the look of every badge the team earned. */
export const shareBadges = (input: BadgeInput) => albumBadges(input).filter((b) => b.earned).map((b) => BADGE_LOOK[b.id]);

const rankKeyRead = (key: string): number | null => {
  try { const v = Number(sessionStorage.getItem(key)); return Number.isInteger(v) && v > 0 ? v : null; } catch { return null; }
};

/** Under the "mission done" banner: a climb on the board, a badge just unlocked, and the album. */
export function DoneExtras({ input, taskId, rank, rankKey }: { input: BadgeInput; taskId: string; rank: number | null; rankKey: string }) {
  const { t } = useT();
  const [before] = useState(() => rankKeyRead(rankKey));
  const climb = rankClimb(before, rank);
  useEffect(() => {
    if (rank === null) return;
    try { sessionStorage.setItem(rankKey, String(rank)); } catch { /* storage blocked */ }
  }, [rank, rankKey]);
  const badges = albumBadges(input);
  const fresh = newBadges(input, taskId);
  const surprise = fresh.length > 0 || climb !== null;
  const cued = useRef(false);
  useEffect(() => {
    if (!surprise || cued.current) return undefined;
    // After the mission's own chime, so the two are heard as two good things.
    const id = window.setTimeout(() => { cued.current = true; feedback('rankUp'); }, 900);
    return () => window.clearTimeout(id);
  }, [surprise]);
  return (
    <>
      {climb && (
        <p role="status" data-testid="rank-climb" className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#7E22CE] px-4 py-3 text-base font-black text-white animate-badge-in motion-reduce:animate-none">
          <Icon name="arrowUp" className="w-5 h-5" />{t.juice.climbed(climb)}
        </p>
      )}
      {badges.length > 0 && (
        <div className="w-full rounded-2xl border border-glass-border bg-white px-3 py-3" data-testid="badge-strip">
          {fresh.map((id) => (
            <div key={id} data-testid="badge-new" className="mb-3 flex items-center gap-3 rounded-2xl px-3 py-2 text-start animate-badge-in motion-reduce:animate-none"
              style={{ backgroundColor: `${BADGE_LOOK[id].hex}14` }}>
              <Medallion badge={{ id, earned: true }} size="w-12 h-12 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-bold" style={{ color: BADGE_LOOK[id].hex }}>{t.juice.newBadge}</span>
                <span className="block text-lg font-black leading-tight text-zinc-100">{t.juice.badges[id].name}</span>
              </span>
            </div>
          ))}
          <p className="mb-2 flex items-center justify-between gap-2 text-sm font-bold text-zinc-200">
            <span>{t.juice.albumTitle}</span>
            <span className="tabular-nums">{t.juice.albumCount({ n: badges.filter((b) => b.earned).length, of: badges.length })}</span>
          </p>
          {/* One row on every phone: the medals shrink rather than leave the last one alone below. */}
          <ul className="flex justify-center gap-1">
            {badges.map((b) => (
              <li key={b.id} title={t.juice.badges[b.id].name} className="flex-1 min-w-0 max-w-9">
                <Medallion badge={b} size="w-full aspect-square" />
                <span className="sr-only">{t.juice.badges[b.id].name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** The whole album with names, for the finish screen. A locked slot says how it is earned. */
export function AlbumCard({ input }: { input: BadgeInput }) {
  const { t } = useT();
  const badges = albumBadges(input);
  if (badges.length === 0) return null;
  return (
    <div className="w-full rounded-2xl border border-glass-border bg-white px-3 py-4" data-testid="album-card">
      <p className="mb-3 flex items-center justify-between gap-2 text-base font-black text-zinc-100">
        <span>{t.juice.albumTitle}</span>
        <span className="tabular-nums">{t.juice.albumCount({ n: badges.filter((b) => b.earned).length, of: badges.length })}</span>
      </p>
      <ul className="grid grid-cols-3 gap-3 text-center">
        {badges.map((b) => (
          <li key={b.id} data-testid={b.earned ? 'album-earned' : 'album-locked'} className="flex flex-col items-center gap-1">
            <Medallion badge={b} size="w-14 h-14" />
            <span className={`text-xs font-bold leading-tight ${b.earned ? 'text-zinc-100' : 'text-zinc-500'}`}>{t.juice.badges[b.id].name}</span>
            {!b.earned && <span className="text-[11px] leading-tight text-zinc-500">{t.juice.badges[b.id].how}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What this phone does while another one sends the answer. */
export function JobCard({ job }: { job: PhoneJob }) {
  const { t } = useT();
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#0F766E] px-4 py-3 text-start text-white animate-badge-in motion-reduce:animate-none" data-testid="phone-job" data-job={job}>
      <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-[#0F766E]">
        <Icon name={JOB_ICON[job]} className="h-6 w-6" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold">{t.juice.jobTitle}</span>
        <span className="block text-lg font-black leading-tight">{t.juice.jobs[job].name}</span>
        <span className="block text-sm">{t.juice.jobs[job].body}</span>
      </span>
    </div>
  );
}
