'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryWorkflowStore,
  WorkflowEngine,
  defineSaga,
} from '../../src/microservice/index.js';

test('two workers sharing a store cannot execute one workflow under the same lease', async (t) => {
  const store = new MemoryWorkflowStore();
  const first = new WorkflowEngine({ store, owner: 'worker-a', leaseTtlMs: 2_000, renewEveryMs: 500 });
  const second = new WorkflowEngine({ store, owner: 'worker-b', leaseTtlMs: 2_000, renewEveryMs: 500 });
  t.after(async () => { await first.close(); await second.close(); });

  let release;
  let entered;
  const enteredPromise = new Promise((resolve) => { entered = resolve; });
  const releasePromise = new Promise((resolve) => { release = resolve; });
  const saga = defineSaga('exclusive', {
    steps: [{
      name: 'hold',
      async execute() {
        entered();
        await releasePromise;
        return 'done';
      },
    }],
  });
  first.register(saga);
  second.register(saga);

  const running = first.start('exclusive', {}, { id: 'exclusive-1' });
  await enteredPromise;
  await assert.rejects(
    () => second.resume('exclusive-1'),
    { code: 'MICROSERVICE_WORKFLOW_ALREADY_CLAIMED' },
  );
  release();
  assert.equal(await running, 'done');
});

test('an orphaned workflow is claimed with a new fencing token and recovered', async (t) => {
  const store = new MemoryWorkflowStore();
  const engine = new WorkflowEngine({ store, owner: 'recovery-worker', recovery: { enabled: false } });
  t.after(() => engine.close());
  let executions = 0;
  engine.register(defineSaga('recoverable', {
    steps: [{ name: 'finish', async execute() { executions++; return 'recovered'; } }],
  }));

  const now = Date.now();
  await store.create({
    id: 'orphan-1',
    name: 'recoverable',
    version: '1.0.0',
    state: 'running',
    input: {},
    context: {},
    currentStep: 0,
    steps: [],
    result: null,
    error: null,
    revision: 0,
    fencingToken: 7,
    leaseOwner: 'dead-worker',
    leaseUntil: now - 1,
    deadlineAt: now + 10_000,
    createdAt: now - 1_000,
    updatedAt: now - 1_000,
    expiresAt: now + 60_000,
  });

  const result = await engine.recoverNow();
  assert.equal(result.recovered, 1);
  assert.equal(executions, 1);
  const record = await store.get('orphan-1');
  assert.equal(record.state, 'completed');
  assert.ok(record.fencingToken > 7);
});

test('lease loss aborts active workflow work instead of allowing an unfenced completion', async (t) => {
  class LosingStore extends MemoryWorkflowStore {
    async renewClaim() { return false; }
  }
  const store = new LosingStore();
  const engine = new WorkflowEngine({
    store,
    owner: 'losing-worker',
    leaseTtlMs: 1_000,
    renewEveryMs: 250,
  });
  t.after(() => engine.close());
  let observedAbort = false;
  engine.register(defineSaga('lease-loss', {
    timeoutMs: 5_000,
    steps: [{
      name: 'wait',
      execute(_input, context) {
        return new Promise((_resolve, reject) => {
          context.signal.addEventListener('abort', () => {
            observedAbort = true;
            reject(context.signal.reason);
          }, { once: true });
        });
      },
    }],
  }));

  await assert.rejects(
    () => engine.start('lease-loss', {}, { id: 'lease-loss-1' }),
    { code: 'MICROSERVICE_WORKFLOW_LEASE_LOST' },
  );
  assert.equal(observedAbort, true);
  assert.equal(engine.snapshot().stats.leaseLosses, 1);
});
