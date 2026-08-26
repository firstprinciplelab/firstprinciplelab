'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  AdmissionController,
  OperationContext,
  OperationExecutor,
  abortableSleep,
  createRNFS,
} from '../src/fs/index.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

test('admission control bounds concurrency, queue depth, queued bytes, and queued cancellation', async () => {
  const admission = new AdmissionController({
    maxConcurrent: 1,
    maxQueued: 1,
    maxInFlightBytes: 10,
    maxQueuedBytes: 10,
    defaultReservationBytes: 1,
  });
  const firstOperation = new OperationContext({ operation: 'first' });
  const first = await admission.acquire(firstOperation, { bytes: 5 });

  const controller = new AbortController();
  const queuedOperation = new OperationContext({ operation: 'queued', signal: controller.signal });
  const queued = admission.acquire(queuedOperation, { bytes: 5 });
  assert.equal(admission.snapshot().current.queued, 1);

  const rejectedOperation = new OperationContext({ operation: 'rejected' });
  await assert.rejects(admission.acquire(rejectedOperation, { bytes: 1 }), (error) => error.code === 'RNFS_ADMISSION_REJECTED');

  controller.abort(new Error('cancel queued'));
  await assert.rejects(queued, /cancel queued|aborted/i);
  assert.equal(admission.snapshot().current.queued, 0);
  first.release();
  assert.equal(admission.snapshot().current.inFlight, 0);
});

test('operation executor enforces total deadline and preserves caller context fields', async () => {
  const executor = new OperationExecutor({ defaultTimeoutMs: 25, maxConcurrent: 1 });
  await assert.rejects(
    executor.execute({
      name: 'slow',
      subject: 'memory://memory/slow',
      options: { correlationId: 'corr-1', requestId: 'req-1', tenantId: 'tenant-1' },
      run: async ({ deadline }) => abortableSleep(500, { deadline }),
    }),
    (error) => error.code === 'RNFS_DEADLINE_EXCEEDED',
  );
  const entry = executor.snapshot().history.at(-1);
  assert.equal(entry.correlationId, 'corr-1');
  assert.equal(entry.requestId, 'req-1');
  assert.equal(entry.tenantId, 'tenant-1');
  await executor.close();
});

test('read operation remains active until the returned stream is consumed', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { memory: { driver: 'memory', maxBytes: 1024 * 1024 } },
  });
  await fs.write('memory://memory/lifecycle.txt', Readable.from(['stream-lifecycle']));
  const stream = await fs.read('memory://memory/lifecycle.txt');
  assert.equal(fs.executionSnapshot().active.length, 1);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  await turn();
  assert.equal(Buffer.concat(chunks).toString(), 'stream-lifecycle');
  assert.equal(fs.executionSnapshot().active.length, 0);
  assert.equal(fs.executionSnapshot().history.at(-1).outcome, 'success');
  await fs.close();
});

test('queued RNFS operations abort without reaching the driver', async () => {
  const gate = deferred();
  let calls = 0;
  const driver = {
    name: 'blocking',
    capabilities: new Set(['read', 'write', 'exists', 'stat', 'list', 'remove', 'mkdir']),
    async init() {},
    async close() {},
    async write({ stream }) {
      calls++;
      for await (const _chunk of stream) {}
      await gate.promise;
      return { size: 1 };
    },
    async read() { return Readable.from(['x']); },
    async exists() { return false; },
    async stat() { return { type: 'file', size: 1 }; },
    async list() { return { items: [], nextCursor: null }; },
    async remove() { return true; },
    async mkdir() { return true; },
  };
  const fs = createRNFS({
    audit: { enabled: false },
    execution: { maxConcurrent: 1, maxQueued: 1, defaultReservationBytes: 1 },
    mounts: { block: { driver: 'memory', scheme: 'memory', instance: driver } },
  });
  const first = fs.write('memory://block/a', 'a', { contentLength: 1 });
  await turn();
  const controller = new AbortController();
  const second = fs.write('memory://block/b', 'b', { contentLength: 1, signal: controller.signal });
  await turn();
  controller.abort(new Error('queued cancellation'));
  await assert.rejects(second, /queued cancellation|aborted/i);
  assert.equal(calls, 1);
  gate.resolve();
  await first;
  await fs.close();
});
