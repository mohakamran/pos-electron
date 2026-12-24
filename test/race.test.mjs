import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createRegister } from './helpers.mjs';

let dir;
let pos;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pos-race-')); });
afterEach(() => {
  pos.db.close(); // Windows cannot delete an open database.
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** Runs checkouts from several threads, each with its own connection to one file. */
async function race({ workers, attempts, sharedUuid }) {
  const filename = join(dir, 'pos.db');
  pos = createRegister({ filename });
  const gate = new SharedArrayBuffer(4);
  const threads = Array.from({ length: workers }, () =>
    new Worker(new URL('./race-worker.mjs', import.meta.url), { workerData: { filename, attempts, gate, sharedUuid } }));
  await Promise.all(threads.map((t) => once(t, 'message')));
  const results = threads.map((t) => once(t, 'message'));
  Atomics.store(new Int32Array(gate), 0, 1);
  Atomics.notify(new Int32Array(gate), 0);
  const outcomes = (await Promise.all(results)).flatMap(([list]) => list);
  const count = (name) => outcomes.filter((o) => o === name).length;
  await Promise.all(threads.map((t) => t.terminate()));
  return { outcomes, count };
}

it('never oversells when connections race for the last units', async () => {
  const { outcomes, count } = await race({ workers: 4, attempts: 5 }); // 20 buyers, 8 bottles
  expect(outcomes).toHaveLength(20);
  expect(count('sold')).toBe(8);
  expect(count('INSUFFICIENT_STOCK')).toBe(12);
  expect(pos.product('AL-003').stockQty).toBe(0);
  expect(pos.snapshot().sales).toBe(8);
}, 30_000);

it('records one sale when the same key is submitted concurrently', async () => {
  const { count } = await race({ workers: 4, attempts: 2, sharedUuid: randomUUID() });
  expect(count('sold')).toBe(1);
  expect(count('replayed')).toBe(7);
  expect(pos.snapshot().sales).toBe(1);
}, 30_000);
