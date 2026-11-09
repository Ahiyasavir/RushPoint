// Creator funnel events (change: creator-activation-funnel).
//
// On 2026-11-08 four new creators reached "built a game" and none reached "a player is in my
// run", and the log could only half tell why. The console now reports a CLOSED set of funnel
// steps. The payload is untrusted, so the contract pinned here is: a known event name, two
// optional bounded ids, and nothing else (no free text that could carry a name or an email).
//
// The callable itself must never cost a document, so this also pins STRUCTURALLY that the
// module defining it does not import the database at all.
//   npx tsx scripts/test-funnel-events.ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FUNNEL_EVENTS,
  parseFunnelEvent,
  MAX_FUNNEL_ID_LEN,
} from '../packages/shared/src/funnelEvents';

let failures = 0;
function check(label: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? ' :: ' + detail : ''}`);
  if (!cond) failures++;
}

// ── The set is exactly the spec's nine steps ─────────────────────────────────
const EXPECTED = [
  'builder_opened', 'launch_clicked', 'invite_shown', 'join_code_copied', 'join_code_shared',
  'share_link_created', 'share_link_copied', 'try_alone_clicked', 'lobby_empty_seen',
];
check('FUNNEL_EVENTS is exactly the nine spec events',
  FUNNEL_EVENTS.length === EXPECTED.length && EXPECTED.every((e) => (FUNNEL_EVENTS as readonly string[]).includes(e)),
  JSON.stringify(FUNNEL_EVENTS));

// ── Happy path ───────────────────────────────────────────────────────────────
for (const event of FUNNEL_EVENTS) {
  check(`accepts ${event} with no ids`, parseFunnelEvent({ event })?.event === event);
}
const full = parseFunnelEvent({ event: 'launch_clicked', gameId: 'g1', runId: 'r1' });
check('keeps both ids', full?.gameId === 'g1' && full?.runId === 'r1', JSON.stringify(full));
check('an id at exactly the bound is accepted',
  parseFunnelEvent({ event: 'invite_shown', runId: 'x'.repeat(MAX_FUNNEL_ID_LEN) }) !== null);
check('an absent id stays absent, not an empty string',
  !('gameId' in (parseFunnelEvent({ event: 'builder_opened' }) ?? {})));

// ── Rejections ───────────────────────────────────────────────────────────────
check('rejects an unknown event', parseFunnelEvent({ event: 'game_deleted' }) === null);
check('rejects a missing event', parseFunnelEvent({ gameId: 'g1' }) === null);
check('rejects a non string event', parseFunnelEvent({ event: 7 }) === null);
check('rejects an over long gameId',
  parseFunnelEvent({ event: 'launch_clicked', gameId: 'x'.repeat(MAX_FUNNEL_ID_LEN + 1) }) === null);
check('rejects an over long runId',
  parseFunnelEvent({ event: 'invite_shown', runId: 'x'.repeat(MAX_FUNNEL_ID_LEN + 1) }) === null);
check('rejects a non string id', parseFunnelEvent({ event: 'invite_shown', runId: 12 }) === null);
check('rejects an empty id', parseFunnelEvent({ event: 'invite_shown', runId: '' }) === null);
check('rejects a free text field (no PII channel)',
  parseFunnelEvent({ event: 'builder_opened', note: 'my name is Dana' }) === null);
check('rejects a uid in the payload (uid comes from the token only)',
  parseFunnelEvent({ event: 'builder_opened', uid: 'someone-else' }) === null);
for (const bad of [null, undefined, 'launch_clicked', 42, [], ['launch_clicked']]) {
  check(`rejects non object input ${JSON.stringify(bad)}`, parseFunnelEvent(bad) === null);
}

// ── Structural: the callable module never touches Firestore ──────────────────
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(ROOT, 'functions/src/obs/funnelEvents.ts'), 'utf8');
check('recordFunnelEvent is defined with loggedCallable',
  /export const recordFunnelEvent = loggedCallable\('recordFunnelEvent'/.test(src));
check('the funnel module imports no database handle',
  !/from ['"]\.\.\/firebase['"]/.test(src) && !/firebase-admin/.test(src) && !/\bdb\./.test(src));
const index = readFileSync(path.join(ROOT, 'functions/src/index.ts'), 'utf8');
check('recordFunnelEvent is re-exported for deploy', /recordFunnelEvent/.test(index));

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall funnel event checks passed');
