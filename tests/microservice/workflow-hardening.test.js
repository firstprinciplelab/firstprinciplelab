'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryWorkflowStore,
  WorkflowEngine,
  defineSaga,
} from '../../src/microservice/index.js';

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const abort = () => { clearTimeout(timer); reject(signal.reason || new Error('aborted')); };
    if (signal?.aborted) abort();
    else signal?.addEventListener?.('abort', abort, { once: true });
  });
}

test('workflow-level deadline bounds the complete saga and propagates cancellation', async (t) => {
  const store = new MemoryWorkflowStore();
  const engine = new WorkflowEngine({ store, closeTimeoutMs: 500 });
  t.after(() => engine.close());
  let aborted = false;
  engine.register(defineSaga('deadline.saga', {
    timeoutMs: 25,
    steps: [{
      name: 'slow',
      timeoutMs: 1_000,
      async execute(_input, context) {
        try { await abortableDelay(500, context.signal); }
        catch (error) { aborted = context.signal.aborted; throw error; }
      },
    }],
  }));
  await assert.rejects(
    () => engine.start('deadline.saga', {}, { id: 'deadline-workflow' }),
    { code: 'MICROSERVICE_WORKFLOW_TIMEOUT' },
  );
  assert.equal(aborted, true);
  const record = await store.get('deadline-workflow');
  assert.equal(record.state, 'failed');
  assert.equal(engine.snapshot().stats.workflowTimeouts, 1);
});

test('recovery scanner claims an orphaned workflow with a new fencing token', async (t) => {
  const store = new MemoryWorkflowStore();
  const now = Date.now();
  await store.create({
    id: 'orphan-1', name: 'recovery.saga', version: '1.0.0', state: 'running',
    input: { value: 4 }, context: {}, currentStep: 0, steps: [], result: null,
    error: null, revision: 0, fencingToken: 2, leaseOwner: 'dead-worker',
    leaseUntil: now - 1, deadlineAt: now + 10_000, createdAt: now,
    updatedAt: now - 5_000, expiresAt: now + 60_000,
  });
  const engine = new WorkflowEngine({
    store, owner: 'recovery-worker', leaseTtlMs: 1_000, renewEveryMs: 250,
    recovery: { enabled: false, batchSize: 10 },
  });
  t.after(() => engine.close());
  engine.register(defineSaga('recovery.saga', {
    steps: [{
      name: 'complete',
      async execute(input, context) {
        assert.equal(context.owner, 'recovery-worker');
        assert.ok(context.fencingToken > 2);
        assert.equal(context.idempotencyKey('call'), 'orphan-1:complete:call');
        return input.value * 2;
      },
    }],
  }));
  const result = await engine.recoverNow();
  assert.equal(result.recovered, 1);
  const record = await store.get('orphan-1');
  assert.equal(record.state, 'completed');
  assert.equal(record.result, 8);
  assert.ok(record.fencingToken > 2);
});

test('two workflow engines cannot execute the same active lease concurrently', async (t) => {
  const store = new MemoryWorkflowStore();
  const first = new WorkflowEngine({ store, owner: 'worker-a', leaseTtlMs: 1_000, renewEveryMs: 250 });
  const second = new WorkflowEngine({ store, owner: 'worker-b', leaseTtlMs: 1_000, renewEveryMs: 250 });
  t.after(() => Promise.allSettled([first.close(), second.close()]));
  const saga = defineSaga('exclusive.saga', {
    steps: [{ name: 'hold', async execute(_input, context) { await abortableDelay(80, context.signal); return 'done'; } }],
  });
  first.register(saga);
  second.register(saga);
  const running = first.start('exclusive.saga', {}, { id: 'exclusive-1' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await assert.rejects(
    () => second.resume('exclusive-1'),
    { code: 'MICROSERVICE_WORKFLOW_ALREADY_CLAIMED' },
  );
  assert.equal(await running, 'done');
});
