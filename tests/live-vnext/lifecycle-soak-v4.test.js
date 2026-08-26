'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveLifecycleBus } from '../../resources/assets/js/live/runtime/LiveLifecycleBus.js';
import { LiveComponentScope } from '../../resources/assets/js/live/runtime/LiveComponentScope.js';

test('repeated lifecycle scopes and listeners release all resources', async () => {
  for (let iteration = 0; iteration < 250; iteration++) {
    const bus = new LiveLifecycleBus({ maxListeners: 8, historyLimit: 4 });
    let calls = 0;
    const off = bus.on('tick', () => { calls++; });
    await bus.emit('tick');
    off();
    const scope = new LiveComponentScope({ id: `scope-${iteration}` });
    let disposed = false;
    scope.use(() => { disposed = true; });
    await scope.close();
    bus.close();
    assert.equal(calls, 1);
    assert.equal(disposed, true);
    assert.equal(scope.snapshot().closed, true);
  }
});
