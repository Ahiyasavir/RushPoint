// change: routing-spread (race 10.12 debrief, finding מ1 / action #1).
//
// On 10.12 every team that reached the city stage got the SAME four missions: 14 of 18
// were never played. Cause: every locationless mission scores the same in priorityScore
// (load 1, transit 0, same difficulty), the sort is stable, so the first one in the list
// always wins. The same tie happens for located missions when the team has no GPS fix
// (verifyStationCode routes with {0,0}, so every distance caps at 30 minutes).
import { expect, test, describe } from 'vitest';
import type { Task, GeoPoint } from '@rushpoint/shared';
import { chooseTask, isUnknownTeamLocation, SPREAD_WEIGHT } from './assignNextTask';

function locationless(id: string): Task {
  return {
    id, title: id, type: 'photo', coordinates: { lat: 0, lng: 0 }, locationless: true,
    difficulty: 3, estimatedMinutes: 5, pointValue: 200, maxConcurrentTeams: 10,
  } as Task;
}
function located(id: string, lat: number, lng: number): Task {
  return {
    id, title: id, type: 'photo', coordinates: { lat, lng },
    difficulty: 3, estimatedMinutes: 5, pointValue: 200, maxConcurrentTeams: 10,
  } as Task;
}

const HERE: GeoPoint = { lat: 31.7857, lng: 35.2119 };
const NOW = Date.parse('2026-12-10T18:00:00Z');

function ctx(teamId: string, assignTotals: Record<string, number> = {}, teamLocation: GeoPoint = HERE) {
  return { teamId, teamLocation, skillRatio: 0, taskCounts: {}, assignTotals, hotZone: null, nowMs: NOW };
}

describe('routing spread: teams do not all get the same missions', () => {
  test('10 teams, 18 locationless missions, 2 each: no mission reaches more than 40% of teams', () => {
    const pool = Array.from({ length: 18 }, (_, i) => locationless(`city-${i}`));
    const totals: Record<string, number> = {};
    const given: Record<string, number> = {};
    for (let team = 0; team < 10; team++) {
      const done: string[] = [];
      for (let k = 0; k < 2; k++) {
        const left = pool.filter((t) => !done.includes(t.id));
        const chosen = chooseTask(left, ctx(`team-${team}`, totals));
        done.push(chosen.id);
        totals[chosen.id] = (totals[chosen.id] ?? 0) + 1;
        given[chosen.id] = (given[chosen.id] ?? 0) + 1;
      }
    }
    expect(Math.max(...Object.values(given))).toBeLessThanOrEqual(4);
    // and most of the written missions are actually played
    expect(Object.keys(given).length).toBeGreaterThanOrEqual(14);
  });

  test('with no history, two teams facing the same tie do not both get the first mission', () => {
    const pool = Array.from({ length: 6 }, (_, i) => locationless(`m-${i}`));
    const picks = new Set(Array.from({ length: 8 }, (_, i) => chooseTask(pool, ctx(`t${i}`)).id));
    expect(picks.size).toBeGreaterThan(1);
  });

  test('the tie breaker is stable for one team (a retried request gets the same answer)', () => {
    const pool = Array.from({ length: 6 }, (_, i) => locationless(`m-${i}`));
    expect(chooseTask(pool, ctx('team-x')).id).toBe(chooseTask(pool, ctx('team-x')).id);
  });

  test('a mission many teams already got loses to one nobody got', () => {
    const pool = [locationless('popular'), locationless('fresh')];
    expect(chooseTask(pool, ctx('t1', { popular: 5, fresh: 0 })).id).toBe('fresh');
  });

  test('spread is a nudge: a much closer located mission still beats a far fresh one', () => {
    const near = located('near', 31.7858, 35.2120);   // ~15 m
    const far = located('far', 31.8100, 35.2500);     // ~4.5 km, beyond the 30 min cap
    expect(chooseTask([far, near], ctx('t1', { near: 1, far: 0 })).id).toBe('near');
    expect(SPREAD_WEIGHT).toBeLessThan(0.3);
  });
});

describe('routing with no GPS fix', () => {
  test('{0,0} and invalid fixes are unknown locations', () => {
    expect(isUnknownTeamLocation({ lat: 0, lng: 0 })).toBe(true);
    expect(isUnknownTeamLocation({ lat: NaN, lng: 35 })).toBe(true);
    expect(isUnknownTeamLocation(undefined)).toBe(true);
    expect(isUnknownTeamLocation(HERE)).toBe(false);
  });

  test('an unknown location does not make every located mission tie on the first one', () => {
    const pool = [located('a', 31.78, 35.21), located('b', 31.79, 35.22), located('c', 31.77, 35.23)];
    const unknown: GeoPoint = { lat: 0, lng: 0 };
    const totals: Record<string, number> = {};
    for (let i = 0; i < 6; i++) {
      const c = chooseTask(pool, ctx(`team-${i}`, totals, unknown));
      totals[c.id] = (totals[c.id] ?? 0) + 1;
    }
    expect(Object.keys(totals).length).toBe(3);
  });
});
