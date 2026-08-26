'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryWorkflowStore, WorkflowEngine, defineSaga } from '../../src/microservice/index.js';

test('saga compensates completed steps in reverse order', async () => {
  const calls = [];
  const workflow = new WorkflowEngine({ store: new MemoryWorkflowStore(), clientFactory: { client() { return {}; } } });
  workflow.register(defineSaga('place-order', { steps: [
    { name: 'reserve', async execute() { calls.push('reserve'); return { reservationId: 'r1' }; }, async compensate() { calls.push('release'); } },
    { name: 'charge', async execute() { calls.push('charge'); throw Object.assign(new Error('declined'), { code: 'PAYMENT_DECLINED' }); } },
  ] }));
  await assert.rejects(() => workflow.start('place-order', { id: 'o1' }), { code: 'PAYMENT_DECLINED' });
  assert.deepEqual(calls, ['reserve', 'charge', 'release']);
  const records = await workflow.list({ limit: 10 });
  assert.equal(records[0].state, 'failed');
  await workflow.close();
});


test('workflow retries remain live and receive the timeout AbortSignal', async (t) => {
  const store = new MemoryWorkflowStore();
  const engine = new WorkflowEngine({ store });
  t.after(() => engine.close());
  let attempts = 0;
  let observedAbort = false;

  engine.register(defineSaga('retry-and-timeout', {
    steps: [
      {
        name: 'retry',
        retries: 1,
        retryDelayMs: 5,
        async execute() {
          attempts++;
          if (attempts === 1) throw Object.assign(new Error('transient'), { retryable: true });
          return 'retried';
        },
      },
      {
        name: 'timeout',
        timeoutMs: 5,
        execute(_input, context) {
          return new Promise((_resolve, reject) => {
            context.signal.addEventListener('abort', () => {
              observedAbort = true;
              reject(context.signal.reason);
            }, { once: true });
          });
        },
      },
    ],
  }));

  await assert.rejects(
    () => engine.start('retry-and-timeout'),
    { code: 'MICROSERVICE_WORKFLOW_STEP_TIMEOUT' },
  );
  assert.equal(attempts, 2);
  assert.equal(observedAbort, true);
});
