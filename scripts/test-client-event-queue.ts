// run-event-log (race 10.12 debrief #26): the phone's diagnostic queue. A GPS watch can fail many
// times a second, so the queue keeps ONE event per key per minute, never grows without bound, and
// hands the server batches no larger than the callable accepts.
import { shouldRecordClientEvent, enqueueClientEvent, takeClientBatch, CLIENT_EVENT_QUEUE_MAX, CLIENT_EVENT_BATCH_MAX } from '../apps/play-web/src/lib/clientEventQueue';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) console.log(`PASS  ${name}`);
  else { failed++; console.log(`FAIL  ${name}`, detail ?? ''); }
};

{
  const last = new Map<string, number>();
  check('first event of a key is recorded', shouldRecordClientEvent(last, 'gps:denied', 1_000));
  check('the same key inside a minute is not', !shouldRecordClientEvent(last, 'gps:denied', 30_000));
  check('another key is independent', shouldRecordClientEvent(last, 'gps:timeout', 30_000));
  check('the same key after a minute is recorded again', shouldRecordClientEvent(last, 'gps:denied', 61_001));
  check('garbage time never throws and is not recorded', !shouldRecordClientEvent(last, 'x', Number.NaN));
}

{
  let q: ReturnType<typeof enqueueClientEvent> = [];
  for (let i = 0; i < CLIENT_EVENT_QUEUE_MAX + 25; i++) {
    q = enqueueClientEvent(q, { type: 'client.gps', data: { error: `e${i}` } });
  }
  check('the queue is capped, oldest dropped', q.length === CLIENT_EVENT_QUEUE_MAX && q[q.length - 1].data.error === `e${CLIENT_EVENT_QUEUE_MAX + 24}`, q.length);
  const { batch, rest } = takeClientBatch(q);
  check('a batch is at most the callable limit', batch.length === CLIENT_EVENT_BATCH_MAX && rest.length === q.length - CLIENT_EVENT_BATCH_MAX);
  check('takeClientBatch of an empty queue is empty', takeClientBatch([]).batch.length === 0);
  check('a non-client type is never queued', enqueueClientEvent([], { type: 'answer.right' as never, data: {} }).length === 0);
}

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL CLIENT EVENT QUEUE TESTS PASSED');
process.exit(0);
