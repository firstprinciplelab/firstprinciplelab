'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import Config from '../../src/submodules/config/config.js';

test('advanced Config keeps observable loadSnapshot API and routes publication through enterprise kernel', async () => {
  const config = new Config({ profile: 'strict', allowSet: true, lastKnownGood: false });
  try {
    const returned = await config.loadSnapshot({ app: { name: 'advanced' } }, { profile: 'strict', allowSet: true });
    assert.equal(returned, config);
    assert.equal(config.get('app.name'), 'advanced');
    assert.equal(config.enterprise.kernel.get('app.name'), 'advanced');
    assert.equal(typeof config.loadSnapshotAsyncLegacy, 'function');
    assert.equal(Object.isFrozen(config.enterprise.kernel.current()), true);
    const detached = config.snapshot();
    detached.app.name = 'mutated';
    assert.equal(config.get('app.name'), 'advanced');
  } finally { await config.close(); }
});
