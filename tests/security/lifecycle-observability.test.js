'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { SecurityManager } from '../../src/security/SecurityManager.js';
import { SecurityHealth } from '../../src/security/observability/SecurityHealth.js';
import { SecurityMetrics } from '../../src/security/observability/SecurityMetrics.js';
import { SecuritySurfaceScanner } from '../../src/security/posture/SecuritySurfaceScanner.js';

class RestartableCluster extends EventEmitter {
  constructor() { super(); this.state = 'idle'; this.stops = 0; }
  async start() { this.state = 'started'; return this; }
  async stop() { this.state = 'idle'; this.stops++; }
  async close() { this.state = 'closed'; }
}

test('manager start rolls back partial lifecycle and can be retried', async () => {
  let postureAttempts = 0;
  const cluster = new RestartableCluster();
  const eventBridge = { started: false, start() { this.started = true; }, async close() { this.started = false; } };
  const capabilities = { revision: 1, discoverTagged() {}, freeze() {}, unfreeze() {}, async close() {} };
  const policies = { revision: 1, freeze() {}, unfreeze() {} };
  const manager = new SecurityManager({
    configuration: { get(key, fallback) { return key === 'posture.runOnBoot' ? true : fallback; } },
    profile: { name: 'enterprise', boot: { runPosture: true, mode: 'warn' }, failClosed: false },
    capabilities,
    policies,
    keys: { async discover() {}, async close() {} },
    eventBridge,
    cluster,
    posture: { async inspect() { postureAttempts++; if (postureAttempts === 1) throw new Error('posture failed'); return { ok: true }; } },
    recorder: { record() {} },
  });
  await assert.rejects(() => manager.start(), /posture failed/);
  assert.equal(manager.started, false);
  assert.equal(cluster.stops, 1);
  assert.equal(eventBridge.started, false);
  await manager.start();
  assert.equal(manager.started, true);
  await manager.close();
});

test('health requires an actual passing posture report when configured', async () => {
  const posture = { lastReport: null, async inspect() { this.lastReport = { ok: true, status: 'healthy', score: 100, checkedAt: new Date().toISOString() }; return this.lastReport; } };
  const health = new SecurityHealth({ posture, requirePosture: true });
  const missing = await health.check();
  assert.equal(missing.ok, false);
  assert.equal(missing.postureMissing, true);
  const refreshed = await health.check({ refreshPosture: true });
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.ready, true);
});

test('metrics preserve zero and negative values while serializing only finite numbers', () => {
  const metrics = new SecurityMetrics({ prefix: 'rawnode_security_test' });
  assert.equal(metrics.inc('counter', 0), 0);
  assert.equal(metrics.inc('counter', -2), -2);
  assert.equal(metrics.gauge('gauge', 0), 0);
  metrics.observe('latency', Number.NaN);
  const text = metrics.prometheus();
  assert.match(text, /rawnode_security_test_counter -2/);
  assert.match(text, /rawnode_security_test_gauge 0/);
  assert.doesNotMatch(text, /NaN|Infinity/);
});

test('surface scanner flags unprotected sensitive mutation routes', async () => {
  const router = {
    list() { return [
      { method: 'POST', path: '/_rawnode/security/keys/rotate', middleware: [] },
      { method: 'GET', path: '/public', middleware: [] },
    ]; },
    middlewareMap: {},
  };
  const app = { resolve(key) { return key === 'router' ? router : null; }, container: { keysTagged() { return []; } } };
  const report = await new SecuritySurfaceScanner({ app }).scan();
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((issue) => issue.code === 'SECURITY_SENSITIVE_MUTATION_ROUTE_UNPROTECTED'));
});
