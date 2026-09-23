import test from 'node:test';
import assert from 'node:assert/strict';
import LatencyHistogram from '../../app/Files/Operations/LatencyHistogram.js';

test('latency histogram retains bounded counters and approximate quantiles', () => {
  const histogram = new LatencyHistogram({ buckets: [10, 50, 100] });
  for (const value of [5, 12, 60, 150]) histogram.observe(value);
  const snapshot = histogram.snapshot();
  assert.equal(snapshot.count, 4);
  assert.equal(snapshot.buckets.length, 3);
  assert.equal(snapshot.counts.length, 4);
  assert.equal(snapshot.max, 150);
  assert.ok(snapshot.p50 >= 10);
  assert.ok(snapshot.p99 >= 100);
});
