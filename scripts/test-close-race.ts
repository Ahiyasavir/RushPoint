// Pure-logic tests for the "close race" line (change: player-notifications-and-real-urgency,
// Part A; overnight UX 15.12). From the PUBLISHED live board only, one quiet line when the team
// directly behind is within reach of this team, or this team is within reach of the team directly
// ahead. Players are minors: never about last place, never in test mode or a time-only game, only
// during a live run, at most once per board change. Run by scripts/run-unit-tests.mjs.
import { closeRaceLine, closeRaceMargin, closeRaceKey } from '../apps/play-web/src/lib/closeRace';
import type { RankRow } from '../apps/play-web/src/lib/rankChange';

let passed = 0;
let failed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; } else { failed++; console.error(`  x ${msg}`); }
}
function total<T>(fn: () => T, msg: string): T | undefined {
  try { return fn(); } catch (e) { ok(false, `${msg} threw: ${String(e)}`); return undefined; }
}

const row = (teamId: string, rank: number, score: number, teamName = teamId): RankRow => ({ teamId, rank, score, teamName });
const LIVE = { live: true, published: true, timeOnly: false, sealed: false };

// me 2nd: lions ahead by 8, wolves behind by 30, owls last.
const board = [row('lions', 1, 208, 'האריות'), row('me', 2, 200), row('wolves', 3, 170, 'הזאבים'), row('owls', 4, 20, 'הינשופים')];
const ahead = closeRaceLine(board, 'me', LIVE);
ok(ahead?.kind === 'ahead' && ahead.teamName === 'האריות' && ahead.gap === 8, 'within reach of the team directly ahead');

// The team directly behind is close (and nobody ahead is close).
const b2 = [row('lions', 1, 400), row('me', 2, 200), row('wolves', 3, 195, 'הזאבים'), row('owls', 4, 10)];
const behind = closeRaceLine(b2, 'me', LIVE);
ok(behind?.kind === 'behind' && behind.teamName === 'הזאבים' && behind.gap === 5, 'the team directly behind is close');

// Both close: the overtake line wins (it is something the team can do).
const both = [row('lions', 1, 205, 'האריות'), row('me', 2, 200), row('wolves', 3, 196), row('owls', 4, 10)];
ok(closeRaceLine(both, 'me', LIVE)?.kind === 'ahead', 'both close: the overtake line');

// Nobody close: nothing.
const far = [row('lions', 1, 500), row('me', 2, 200), row('wolves', 3, 50), row('owls', 4, 10)];
ok(closeRaceLine(far, 'me', LIVE) === null, 'nobody within reach: no line');

// Level is not "behind" or "ahead".
const level = [row('lions', 1, 200), row('me', 2, 200), row('wolves', 3, 120), row('owls', 4, 10)];
ok(closeRaceLine(level, 'me', LIVE) === null, 'level on points: no line');

// ── Never about last place ───────────────────────────────────────────────────────
const meLast = [row('lions', 1, 300), row('wolves', 2, 205, 'הזאבים'), row('me', 3, 200)];
ok(closeRaceLine(meLast, 'me', LIVE) === null, 'this team is last: no line at all');
const sharedLast = [row('lions', 1, 300), row('wolves', 2, 205), row('me', 3, 200), row('owls', 3, 200)];
ok(closeRaceLine(sharedLast, 'me', LIVE) === null, 'sharing last place: no line');
const behindIsLast = [row('lions', 1, 900), row('me', 2, 200), row('wolves', 3, 195)];
ok(closeRaceLine(behindIsLast, 'me', LIVE) === null, 'the team behind is last: it is not named');

// ── Only a published live board, never sealed, never time only ───────────────────
ok(closeRaceLine(board, 'me', { ...LIVE, published: false }) === null, 'unpublished board: nothing');
ok(closeRaceLine(board, 'me', { ...LIVE, live: false }) === null, 'not a live run: nothing');
ok(closeRaceLine(board, 'me', { ...LIVE, sealed: true }) === null, 'test mode: nothing');
ok(closeRaceLine(board, 'me', { ...LIVE, timeOnly: true }) === null, 'time only game: nothing');

// ── Directly adjacent only ───────────────────────────────────────────────────────
const gapRank = [row('lions', 1, 205), row('tigers', 2, 204), row('me', 3, 200), row('wolves', 4, 100), row('owls', 5, 1)];
const adj = closeRaceLine(gapRank, 'me', LIVE);
ok(adj?.kind === 'ahead' && adj.teamName === 'tigers' && adj.gap === 4, 'names the team DIRECTLY ahead');

// An unnamed team is never shown as a blank.
const unnamed = [row('lions', 1, 205, '  '), row('me', 2, 200), row('wolves', 3, 100), row('owls', 4, 1)];
ok(closeRaceLine(unnamed, 'me', LIVE) === null, 'no name: no line');

// ── The margin: small, and scaled ────────────────────────────────────────────────
ok(closeRaceMargin(0, 0) >= 10, 'a floor, so an early race still has a margin');
ok(closeRaceMargin(1000, 1020) >= 50 && closeRaceMargin(1000, 1020) <= 150, 'about a tenth of the scores at play');
const bigGame = [row('lions', 1, 1090, 'האריות'), row('me', 2, 1000), row('wolves', 3, 500), row('owls', 4, 1)];
ok(closeRaceLine(bigGame, 'me', LIVE)?.gap === 90, '90 behind in a 1,000 point race is close');
const smallGame = [row('lions', 1, 90), row('me', 2, 50), row('wolves', 3, 1), row('owls', 4, 0)];
ok(closeRaceLine(smallGame, 'me', LIVE) === null, '40 behind in a 50 point race is not close');

// ── Once per board change: a key that names the line ─────────────────────────────
ok(closeRaceKey(ahead) === closeRaceKey(closeRaceLine(board, 'me', LIVE)), 'the same line has the same key');
ok(closeRaceKey(ahead) !== closeRaceKey(behind), 'a different line, a different key');
ok(closeRaceKey(null) === null, 'no line, no key');

// ── Total ────────────────────────────────────────────────────────────────────────
for (const junk of [null, undefined, 'x', [null, 5, {}]]) {
  ok(total(() => closeRaceLine(junk as never, 'me', LIVE), 'junk rows') === null, `junk rows (${JSON.stringify(junk)}): nothing`);
}
ok(total(() => closeRaceLine(board, 'nobody', LIVE), 'missing me') === null, 'this team not on the board: nothing');
ok(total(() => closeRaceLine(board, 'me', undefined as never), 'no opts') === null, 'no options: nothing');
const nanScore = [row('lions', 1, NaN), row('me', 2, 200), row('wolves', 3, 195), row('owls', 4, 1)];
ok(closeRaceLine(nanScore, 'me', LIVE)?.kind === 'behind', 'a junk score ahead is skipped, the real one behind still counts');

console.log(`close-race: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
