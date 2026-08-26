import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver, ReconciliationRegistry } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { MemoryEventBus } from '#cookbook/framework-app.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const registry = new ReconciliationRegistry({ maxItems:10 });
  const events = new MemoryEventBus();
  const app = { resolve(key) { return key === 'events' ? events : null; } };
  const sourceDriver = new FaultInjectionDriver(new MemoryDriver(), { remove:{ failAt:[1], phase:'before', code:'EXAMPLE_DELETE_FAILED' } });
  const fs = createRNFS({ app, audit:{ enabled:false }, reconciliation:registry, mounts:{ source:{ driver:'memory', scheme:'memory', instance:sourceDriver }, destination:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://source/a.txt', 'repair-me');
    await assert.rejects(fs.move('memory://source/a.txt', 'memory://destination/a.txt'), (error) => error.code === 'RNFS_PARTIAL_COMMIT');
    const [entry] = await fs.reconciliationStatus({ state:'pending' });
    assert.equal(await registry.count({ state:'pending' }), 1);
    await fs.remove('memory://source/a.txt');
    const resolved = await registry.resolve(entry.id, { action:'source-removed-after-copy-verification', repairedAt:new Date().toISOString() });
    assert.equal(resolved.state, 'resolved');
    const unresolved = await registry.record({ operation:'move', state:'pending', reason:'manual-review-required', source:'memory://source/missing', destination:'memory://destination/missing' });
    assert.equal((await registry.list({ state:'pending' }))[0].id, unresolved.id);
    const metrics = fs.snapshotMetrics();
    const partialFailures = Object.entries(metrics.counters).filter(([key]) => key.startsWith('partial_failures_total')).reduce((sum, [, value]) => sum + value, 0);
    assert.ok(partialFailures >= 1);
    assert.ok(events.events.some((event) => event.name === 'fs:reconciliation:required'));
    return { ok:true, resolvedId:resolved.id, unresolvedId:unresolved.id, pending:await registry.count({ state:'pending' }), partialFailures, event:'fs:reconciliation:required' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
