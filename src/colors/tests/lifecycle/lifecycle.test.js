'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors, ColorsDisposedError, MemoryTTY } from '../../index.js';

test('runtime disposal is idempotent and closes managed resources', async () => {
  const stream = new MemoryTTY();
  const colors = createColors({ legacy: false, stream, terminal: { manageSignals: false } });
  const session = colors.terminal({ handleSignals: false });
  await session.write('hello');
  await colors.dispose();
  await colors.dispose();
  assert.equal(session.disposed, true);
  assert.throws(() => colors.render(colors.text('x')), ColorsDisposedError);
});

test('plugin and hook cleanup run during runtime disposal', async () => {
  const colors = createColors({ legacy: false });
  let pluginDisposed = 0;
  const handle = colors.use(({ onDispose }) => onDispose(() => { pluginDisposed++; }), { name: 'cleanup' });
  await handle.ready;
  colors.hooks.on('sample', () => {});
  await colors.dispose();
  assert.equal(pluginDisposed, 1);
  assert.deepEqual(colors.runtime.hooks.snapshot(), {});
});
