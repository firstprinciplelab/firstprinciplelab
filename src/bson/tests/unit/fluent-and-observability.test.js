'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('fluent builders, metrics, health and diagnostics compose cleanly', async () => {
  const runtime = bson.createBSON({ profile: 'production', observability: { enabled: true, slowMs: 1000 } });
  const bytes = runtime.encoder().ignoreUndefined().encode({ a: 1, skipped: undefined });
  assert.deepEqual(runtime.decoder().decode(bytes), { a: 1 });
  const metrics = runtime.metrics.snapshot();
  assert.equal(metrics.counters.encodeDocuments, 1);
  assert.equal(metrics.counters.decodeDocuments, 1);
  assert.equal(runtime.health.check().ok, true);
  assert.match(runtime.metrics.prometheus(), /rawnode_bson_encode_documents_total 1/);
  assert.equal(runtime.diagnostics().profile.name, 'production');
  await runtime.close();
});
