'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HashManager } from '../../index.js';

test('metrics, Prometheus, health, and doctor remain bounded and secret-free', async () => {
  const manager = new HashManager({ profile: 'testing', production: false, pepper: 'secret-pepper', pepperId: 'v1' });
  try {
    const record = await manager.make('secret');
    await manager.verify('secret', record);
    manager.sum('data');
    manager.hmacSign('key', 'data');
    const snapshot = manager.enterpriseStats();
    assert.ok(Object.keys(snapshot.metrics.counters).length > 0);
    const prometheus = manager.prometheus();
    assert.match(prometheus, /rawnode_hash_/);
    assert.doesNotMatch(prometheus, /secret-pepper|\$scrypt\$/);
    const health = manager.health();
    assert.equal(health.ready, true);
    const doctor = await manager.doctor();
    assert.equal(doctor.selfTest.ok, true);
    assert.equal(doctor.keyring.primaryId, 'v1');
  } finally { await manager.dispose(); }
});
