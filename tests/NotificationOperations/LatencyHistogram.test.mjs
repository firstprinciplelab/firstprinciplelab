'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import LatencyHistogram from '../../app/Notifications/Operations/LatencyHistogram.js';

test('latency histogram remains bounded and reports deterministic quantile buckets', () => {
  const histogram = new LatencyHistogram([10, 50, 100]);
  for (const value of [5, 10, 11, 49, 50, 99, 100, 101]) histogram.observe(value);
  assert.equal(histogram.observe(-1), false);
  assert.equal(histogram.observe(Number.NaN), false);

  const snapshot = histogram.snapshot();
  assert.equal(snapshot.count, 8);
  assert.equal(snapshot.sumMs, 425);
  assert.equal(snapshot.meanMs, 53.125);
  assert.equal(snapshot.maxMs, 101);
  assert.deepEqual(snapshot.buckets.map((entry) => entry.count), [2, 5, 7]);
  assert.equal(snapshot.overflow, 1);
  assert.equal(snapshot.quantiles.p50Ms, 50);
  assert.equal(snapshot.quantiles.p95Ms, Number.POSITIVE_INFINITY);
  assert.equal(Object.isFrozen(snapshot), true);
});

test('latency histogram merges persisted worker snapshots without retaining samples', () => {
  const first = new LatencyHistogram([10, 50, 100]);
  const second = new LatencyHistogram([10, 50, 100]);
  [5, 20, 70].forEach((value) => first.observe(value));
  [8, 45, 150].forEach((value) => second.observe(value));

  const merged = LatencyHistogram.merge([first.snapshot(), second.snapshot()]);
  assert.equal(merged.count, 6);
  assert.equal(merged.sumMs, 298);
  assert.equal(merged.maxMs, 150);
  assert.deepEqual(merged.buckets.map((entry) => entry.count), [2, 4, 5]);
  assert.equal(merged.overflow, 1);
});
