import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnterpriseOperations, createBackfillPlan, analyzeOperationsPlatform } from '../src/index.js';

test('operations runtime provides bounded diagnostics and source-backed Studio analysis', async () => {
  const runtime = await createEnterpriseOperations();
  try {
    const records = [{ state: 'READY' }, { state: 'DONE' }];
    const result = await runtime.diagnostics.run('normalize', () => createBackfillPlan(records).run());
    assert.equal(result.state, 'completed');
    assert.deepEqual(records.map((entry) => entry.state), ['ready', 'done']);
    const analysis = await analyzeOperationsPlatform();
    assert.equal(analysis.validation.ok, true);
    assert.equal(analysis.plan.ok, true);
    assert.equal(typeof analysis.manifest.buildId, 'string');
    const snapshot = runtime.diagnostics.snapshot();
    assert.match(snapshot.prometheus, /rawmongo_operations_operations_total/);
    assert.equal(snapshot.traces.retained >= 1, true);
    assert.equal(runtime.studio.host, '127.0.0.1');
    assert.equal(runtime.studio.readOnly, true);
  } finally { await runtime.close(); }
});
