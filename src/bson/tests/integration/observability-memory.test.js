'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');

test('production metrics, health and arena reuse remain bounded', async () => {
  const runtime = BSON.createBSON({
    profile: 'production',
    memory: { maxRetainedBytes: 256 * 1024, maxBuffersPerBin: 2 },
    toBSONAllowlist: [],
  });
  for (let index = 0; index < 100; index++) {
    const bytes = runtime.serialize({ index, value: 'x'.repeat(1_000) });
    runtime.deserialize(bytes);
  }
  const diagnostics = runtime.diagnostics();
  assert.equal(diagnostics.health.ok, true);
  assert.equal(diagnostics.arena.leasedBytes, 0);
  assert.equal(diagnostics.arena.retainedBytes <= 256 * 1024, true);
  assert.equal(diagnostics.metrics.counters.encodeDocuments, 100);
  assert.match(runtime.metrics.prometheus(), /rawnode_bson_encode_documents_total 100/);
  await runtime.close();
});
