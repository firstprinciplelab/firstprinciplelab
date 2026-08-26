'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import rawnodeHttp, { SignalManager, manageSignals } from '../../src/index.js';

test('signal manager is opt-in, idempotent and removes installed listeners', async () => {
  const target = new EventEmitter();
  let closes = 0;
  const app = {
    async close(options) {
      closes++;
      return { ok: true, options };
    },
  };
  const manager = new SignalManager(app, { target, signals: ['SIGTERM'], timeoutMs: 25 }).install();
  assert.equal(target.listenerCount('SIGTERM'), 1);

  target.emit('SIGTERM');
  const first = await manager._closePromise;
  const second = await manager.handle('SIGINT');
  assert.equal(closes, 1);
  assert.deepEqual(second, first);
  assert.equal(manager.snapshot().lastSignal, 'SIGTERM');
  assert.equal(manager.snapshot().closed, true);
  assert.equal(target.listenerCount('SIGTERM'), 0);
});

test('application signal integration participates in diagnostics and graceful close', async () => {
  const target = new EventEmitter();
  const app = rawnodeHttp({ profile: 'enterprise' });
  const manager = app.manageSignals({ target, signals: ['TERM'], timeoutMs: 50 });
  assert.equal(app.diagnostics().signalManagers.length, 1);
  target.emit('TERM');
  await manager._closePromise;
  assert.equal(app.health().live, false);
  assert.equal(target.listenerCount('TERM'), 0);
});

test('manageSignals helper installs a standalone manager', () => {
  const target = new EventEmitter();
  const app = { close: async () => ({ ok: true }) };
  const manager = manageSignals(app, { target, signals: 'STOP' });
  assert.equal(manager.installed, true);
  assert.equal(target.listenerCount('STOP'), 1);
  manager.uninstall();
});
