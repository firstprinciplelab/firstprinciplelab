'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupportTestApplication } from '../../src/support/testing/index.js';

test('SupportManager exposes health, doctor, metrics and a bounded benchmark', async () => {
  const fixture = createSupportTestApplication({}, { profile: 'test' });
  await fixture.manager.start();
  try {
    assert.equal(fixture.manager.health().ready, true);
    const doctor = await fixture.manager.doctor();
    assert.equal(doctor.ok, true);
    const benchmark = await fixture.manager.benchmark({ iterations: 100, depth: 2 });
    assert.equal(benchmark.iterations, 100);
    assert.ok(benchmark.operationsPerSecond > 0);
    assert.match(fixture.manager.prometheus(), /rawnode_support/);
  } finally {
    const health = await fixture.manager.close();
    assert.equal(health.state, 'closed');
  }
});
