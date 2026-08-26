'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { installRuntimeStartGuard } from '../../../src/foundation/lifecycle/RuntimeStartGuard.js';
import {
  runWithConsoleBootIntent,
  runWithConsoleServerHandoff,
} from '../../../src/console/execution/ConsoleBootContext.js';

installRuntimeStartGuard();

test('finite command cannot manufacture a server handoff by naming itself serve', async () => {
  await runWithConsoleBootIntent({
    command: 'live:doctor', profile: 'application', allowTransportStart: false,
  }, async () => {
    assert.throws(
      () => runWithConsoleServerHandoff({}, { command: 'live:doctor' }, () => null),
      { code: 'CONSOLE_TRANSPORT_OWNERSHIP_DENIED' },
    );
  });
});

test('serve and explicitly owned future commands receive a temporary handoff', async () => {
  for (const command of ['serve', 'gateway:serve']) {
    await runWithConsoleBootIntent({
      command, profile: 'full', processMode: 'long-running', allowTransportStart: true,
    }, async () => {
      const server = await runWithConsoleServerHandoff({}, { command }, async () => {
        const value = net.createServer();
        value.listen(0, '127.0.0.1');
        await once(value, 'listening');
        return value;
      });
      assert.ok(server.address().port > 0);
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    });
  }
});
