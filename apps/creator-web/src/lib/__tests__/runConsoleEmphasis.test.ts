import { describe, expect, it } from 'vitest';
import {
  consolePrimaryAction, controlVariant, splitPinnedForHero, showJoinHero, teamsWaitingToStart,
} from '../runConsoleEmphasis';
import { summaryChips } from '../runConsoleLayout';

// overnight-ux-2026-12-15 (creator audit): the console's top showed three equally loud orange
// buttons (start all teams, refresh standings, invite staff), a tiny join code off to the side and
// rail tabs that counted "cards". One primary action at a time, decided here, never in the JSX.

const base = { status: 'live' as const, teamsLoaded: true, teamCount: 3, waitingToStart: 0 };

describe('consolePrimaryAction', () => {
  it('makes "start all teams" the one primary while teams wait to start', () => {
    expect(consolePrimaryAction({ ...base, waitingToStart: 2 })).toBe('startTeams');
  });
  it('makes sharing the join code the primary while nobody has joined a live run', () => {
    expect(consolePrimaryAction({ ...base, teamCount: 0 })).toBe('shareJoin');
  });
  it('has no primary at all once every team is racing', () => {
    expect(consolePrimaryAction(base)).toBeNull();
  });
  it('has no primary on a finished run, even with stale waiting counts', () => {
    expect(consolePrimaryAction({ ...base, status: 'finished', waitingToStart: 4 })).toBeNull();
    expect(consolePrimaryAction({ ...base, status: 'finished', teamCount: 0 })).toBeNull();
  });
  it('does not guess before the teams have loaded', () => {
    expect(consolePrimaryAction({ ...base, teamsLoaded: false, teamCount: 0 })).toBeNull();
    expect(consolePrimaryAction({ ...base, teamsLoaded: false, waitingToStart: 3 })).toBeNull();
  });
  it('reads junk counts as zero rather than inventing a primary', () => {
    expect(consolePrimaryAction({ ...base, waitingToStart: Number.NaN })).toBeNull();
    expect(consolePrimaryAction({ ...base, waitingToStart: -1 })).toBeNull();
  });
});

describe('controlVariant', () => {
  it('gives the primary look to exactly the decided control, outline to the rest', () => {
    const ids = ['startTeams', 'refreshStandings', 'inviteStaff'] as const;
    for (const primary of ['startTeams', 'shareJoin', null] as const) {
      const variants = ids.map((id) => controlVariant(id, primary));
      expect(variants.filter((v) => v === 'primary').length).toBe(primary === 'startTeams' ? 1 : 0);
      for (const v of variants) expect(['primary', 'ghost']).toContain(v);
    }
    expect(controlVariant('shareJoin', 'shareJoin')).toBe('primary');
    expect(controlVariant('shareJoin', 'startTeams')).toBe('ghost');
  });
});

describe('teamsWaitingToStart', () => {
  it('counts joined teams that have not started, ignoring removed and finished ones', () => {
    expect(teamsWaitingToStart([
      { launched: false }, { launched: true }, { launched: false, removed: true },
      { launched: false, finished: true }, { launched: false, removed: false },
    ])).toBe(2);
  });
  it('is total on junk', () => {
    expect(teamsWaitingToStart(undefined as never)).toBe(0);
  });
});

describe('the join hero', () => {
  it('shows on a live or draft run, never on a finished one', () => {
    expect(showJoinHero('live')).toBe(true);
    expect(showJoinHero('draft')).toBe(true);
    expect(showJoinHero('finished')).toBe(false);
  });
  it('takes the invite out of the lanes and keeps an open SOS above itself', () => {
    const split = splitPinnedForHero(['invite', 'alerts', 'startTeams'], true);
    expect(split.aboveHero).toEqual(['alerts']);
    expect(split.lanes).toEqual(['startTeams']);
  });
  it('changes nothing when the hero is not shown', () => {
    const split = splitPinnedForHero(['alerts', 'startTeams', 'invite'], false);
    expect(split.aboveHero).toEqual([]);
    expect(split.lanes).toEqual(['alerts', 'startTeams', 'invite']);
  });
  it('never drops a panel', () => {
    const ids = ['alerts', 'inbox', 'startTeams', 'invite'] as const;
    const split = splitPinnedForHero([...ids], true);
    expect([...split.aboveHero, ...split.lanes, 'invite'].sort()).toEqual([...ids].sort());
  });
});

describe('rail tabs speak in plain words', () => {
  it('says nothing for a quiet section instead of counting its cards', () => {
    expect(summaryChips({ panelCount: 7 })).toEqual([]);
  });
});
