import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';
import MemoryFileStore from '../../app/Files/Storage/MemoryFileStore.js';
import FileWorkerHealthService from '../../app/Files/Operations/FileWorkerHealthService.js';

test('worker health combines durable heartbeat, outbox, capacity, and scanner evidence', async () => {
  const repository = new MemoryFileRepository();
  const store = new MemoryFileStore({ totalBytes: 1024 * 1024 });
  const health = new FileWorkerHealthService({ repository, store, scanners: { health: async () => ({ status: 'HEALTHY', scanners: [] }) }, capacity: { warningPercent: 80, criticalPercent: 95, minimumFreeBytes: 0 } });
  const worker = { snapshot: () => ({ owner: 'worker-1', startedAt: new Date().toISOString(), inflight: 0, config: {}, metrics: { claimed: 1, delivered: 1 } }) };
  await health.record(worker, 'RUNNING');
  const result = await health.snapshot();
  assert.equal(result.status, 'HEALTHY');
  assert.equal(result.activeWorkers.length, 1);
});
