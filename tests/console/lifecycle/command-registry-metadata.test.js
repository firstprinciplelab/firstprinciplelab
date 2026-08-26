'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CommandRegistry } from '../../../src/console/CommandRegistry.js';

class TaggedDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'live:doctor {--json}';
    this.description = 'Inspect Live without opening transports.';
    this.aliases = ['live:diagnose'];
    this.boot = 'application';
    this.requires = ['live'];
    this.processMode = 'finite';
    this.allowTransportStart = false;
    this.allowBackgroundStart = false;
  }
  async handle() { return { ok: true }; }
}

function fixture() {
  const command = new TaggedDoctorCommand(null);
  const values = new Map([['command.live.doctor', command]]);
  const owners = new Map([['command.live.doctor', 'LiveServiceProvider']]);
  const container = {
    has: (key) => values.has(key),
    bound: (key) => values.has(key),
    resolve: (key) => values.get(key),
    resolveAsync: async (key) => values.get(key),
    keysTagged: (tag) => tag === 'console.command' ? ['command.live.doctor'] : [],
    bindingOwner: (key) => owners.get(key),
  };
  const app = {
    container,
    resolve: container.resolve,
    resolveAsync: container.resolveAsync,
  };
  command.app = app;
  return { app, command };
}

test('tagged binding registration preserves command lifecycle metadata', async () => {
  const { app } = fixture();
  const registry = new CommandRegistry(app, { strict: true });
  await registry.refresh(app, { includeConfigured: false, includeProviderCommands: false });

  const meta = registry.inspect('live:doctor');
  assert.equal(meta.binding, 'command.live.doctor');
  assert.equal(meta.owner, 'LiveServiceProvider');
  assert.equal(meta.signature, 'live:doctor {--json}');
  assert.deepEqual(meta.aliases, ['live:diagnose']);
  assert.equal(meta.boot, 'application');
  assert.ok(meta.requires.includes('live'));
  assert.equal(meta.processMode, 'finite');
  assert.equal(meta.allowTransportStart, false);
  assert.equal(meta.allowBackgroundStart, false);
  assert.equal(registry.resolveName('live:diagnose'), 'live:doctor');
});

test('exact matching does not permit namespace-prefix collisions', () => {
  const registry = new CommandRegistry(null, { strict: true });
  registry.add({ signature: 'make:model {name}', handle() {} });
  registry.add({ signature: 'make:model-cache {name}', handle() {} });
  assert.equal(registry.resolveName('make:model'), 'make:model');
  assert.equal(registry.resolveName('make:model-cache'), 'make:model-cache');
  assert.equal(registry.resolveName('make'), null);
});
