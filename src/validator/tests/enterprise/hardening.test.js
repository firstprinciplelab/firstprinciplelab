'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../../index.cjs');

test('production profile is opt-in and legacy defaults remain unchanged', () => {
  const legacy = new api.ValidatorConfiguration({ profile: 'legacy' });
  const production = new api.ValidatorConfiguration({ profile: 'production' });
  assert.equal(legacy.get('profile'), 'legacy');
  assert.equal(legacy.get('unknownKeys'), 'preserve');
  assert.equal(production.get('unknownKeys'), 'error');
  assert.equal(production.get('observability.enabled'), true);
});

test('compiler cache is bounded by entries and bytes', async (t) => {
  const manager = new api.ValidatorManager({ profile: 'strict', compilerCacheMax: 16, compilerCacheMaxBytes: 4096 });
  t.after(() => manager.close());
  for (let index = 0; index < 40; index++) manager.compile({ [`field_${index}`]: 'required|string|maxLength:20' });
  const stats = manager.compilerCacheStats();
  assert.ok(stats.size <= 16);
  assert.ok(stats.bytes <= stats.maxBytes);
  assert.ok(stats.evictions > 0);
});

test('metrics series cardinality is bounded', () => {
  const metrics = new api.ValidatorMetrics({ enabled: true, maxSeriesPerMetric: 2, historyLimit: 10, historyMaxBytes: 2048 });
  metrics.increment('test_total', { schema: 'a' });
  metrics.increment('test_total', { schema: 'b' });
  metrics.increment('test_total', { schema: 'c' });
  const snapshot = metrics.snapshot();
  assert.ok(snapshot.droppedSeries >= 1 || snapshot.stats?.droppedSeries >= 1);
});
