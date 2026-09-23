import test from 'node:test';
import assert from 'node:assert/strict';
import FileCapacityPolicy from '../../app/Files/Operations/FileCapacityPolicy.js';

test('capacity policy distinguishes healthy, degraded, and unhealthy stores', () => {
  const policy = new FileCapacityPolicy({ warningPercent: 70, criticalPercent: 90, minimumFreeBytes: 50 });
  assert.equal(policy.evaluate({ available: true, totalBytes: 1000, freeBytes: 250 }).status, 'DEGRADED');
  assert.equal(policy.evaluate({ available: true, totalBytes: 1000, freeBytes: 40 }).status, 'UNHEALTHY');
  assert.equal(policy.evaluate({ available: true, totalBytes: 1000, freeBytes: 500 }).status, 'HEALTHY');
});
