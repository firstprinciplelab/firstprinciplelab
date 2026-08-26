'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ServeCommand } from '../../../src/console/commands/ServeCommand.js';
import { runWithConsoleBootIntent } from '../../../src/console/execution/ConsoleBootContext.js';

class FakeServer extends EventEmitter {
  address() { return { address: '127.0.0.1', port: 3000 }; }
  health() { return { protocols: { http: { active: true }, websocket: { active: true }, tcp: { active: true }, udp: { active: true } } }; }
}

test('ServeCommand starts the canonical unified provider exactly once and closes once', async () => {
  let starts = 0;
  let closes = 0;
  const server = new FakeServer();
  const provider = {
    async start() { starts++; return server; },
    async close() { closes++; server.emit('close'); },
  };
  const services = new Map([
    ['unified.provider', provider],
    ['unified.manager', { start: async () => { throw new Error('duplicate manager start'); } }],
  ]);
  const app = {
    container: { has: () => false, resolve: (key) => services.get(key) },
    resolve: (key) => services.get(key),
    instance() {},
  };
  const controller = new AbortController();
  controller.abort(new Error('test-stop'));
  const command = new ServeCommand(app);
  command.setContext({ signal: controller.signal, command: 'serve' });
  command.setInput({ argument: (_key, fallback) => fallback });
  command.setIO({ info() { return true; }, warning() { return true; }, line() { return true; } });

  const result = await runWithConsoleBootIntent({
    command: 'serve', profile: 'full', processMode: 'long-running',
    allowTransportStart: true, allowTransportAutoStart: false,
    allowBackgroundStart: true, allowBackgroundAutoStart: true,
  }, () => command.handle());

  assert.equal(result.ok, true);
  assert.equal(starts, 1);
  assert.equal(closes, 1);
});
