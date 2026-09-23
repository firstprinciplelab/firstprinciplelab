import test from 'node:test';
import assert from 'node:assert/strict';
import FileProcessingWorker from '../../app/Files/Outbox/FileProcessingWorker.js';

test('file worker renews its lease while a long operation is active', async () => {
  let renewed = 0;
  let completed = 0;
  const repository = {
    claimOutbox: async () => [{
      id: 'outbox-1', event: 'test', payload: {}, fence: 1, attempts: 0,
    }],
    renewOutboxLease: async () => { renewed += 1; return true; },
    completeOutbox: async () => { completed += 1; return true; },
    retryOutbox: async () => true,
    deadLetterOutbox: async () => true,
  };
  const worker = new FileProcessingWorker({
    repository,
    lifecycle: {}, handoffs: {}, retention: {},
    config: {
      batchSize: 1, concurrency: 1, leaseMs: 100, heartbeatMs: 20,
      maxAttempts: 2, retryBaseMs: 10, retryMaxMs: 100, pollMs: 10,
    },
  });
  worker.handle = async () => new Promise((resolve) => setTimeout(resolve, 65));
  await worker.drainOnce();
  assert.ok(renewed >= 2);
  assert.equal(completed, 1);
});
