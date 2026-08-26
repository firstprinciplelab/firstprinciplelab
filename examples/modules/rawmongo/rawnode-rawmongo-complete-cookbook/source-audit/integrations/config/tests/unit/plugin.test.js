'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PluginManager } from '../../index.js';

test('plugin manager owns deterministic install/start/stop/dispose lifecycle', async () => {
  const calls = [];
  const manager = new PluginManager({ duplicate: 'reject', errorPolicy: 'propagate' });
  const plugin = {
    name: 'sample', version: '1.0.0',
    setup() { calls.push('setup'); }, start() { calls.push('start'); }, stop() { calls.push('stop'); }, dispose() { calls.push('dispose'); },
    hooks: { afterPrepare() { calls.push('hook'); } },
  };
  await manager.install(plugin);
  await manager.start();
  await manager.run('afterPrepare', {});
  await manager.close();
  assert.deepEqual(calls, ['setup', 'start', 'hook', 'stop', 'dispose']);
});
