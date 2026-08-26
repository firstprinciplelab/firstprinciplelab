'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CommandRegistry } from '../../../src/console/CommandRegistry.js';
import { CommandManifest } from '../../../src/console/registry/CommandManifest.js';
import { CONSOLE_COMMAND_CATALOG } from '../../../src/console/commands/catalog.js';

test('catalog defines transport ownership explicitly for every built-in command', () => {
  assert.ok(CONSOLE_COMMAND_CATALOG.length > 50);
  const owners = [];
  for (const descriptor of CONSOLE_COMMAND_CATALOG) {
    assert.equal(typeof descriptor.boot, 'string', descriptor.name);
    assert.equal(typeof descriptor.processMode, 'string', descriptor.name);
    assert.equal(typeof descriptor.allowTransportStart, 'boolean', descriptor.name);
    assert.equal(typeof descriptor.allowTransportAutoStart, 'boolean', descriptor.name);
    assert.equal(typeof descriptor.allowBackgroundStart, 'boolean', descriptor.name);
    if (descriptor.allowTransportStart) owners.push(descriptor.name);
    assert.equal(descriptor.allowTransportAutoStart, false, descriptor.name);
  }
  assert.deepEqual(owners, ['serve']);
});

test('manifest round-trip preserves boot, capability and ownership metadata', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-console-manifest-'));
  const file = path.join(root, 'console-manifest.json');
  const integrityPath = path.join(root, 'console-manifest.sha256');
  const app = { rootPath: root, has: () => true, bound: () => true };
  const registry = new CommandRegistry(app, { strict: true });
  registry.addBinding('command.gateway.serve', {
    signature: 'gateway:serve {port?}',
    aliases: ['gateway:start'],
    boot: 'full',
    requires: ['unified.manager'],
    processMode: 'long-running',
    allowTransportStart: true,
    allowTransportAutoStart: false,
    allowBackgroundStart: true,
    owner: 'GatewayServiceProvider',
  });

  try {
    await CommandManifest.write(registry, { root, path: file, integrityPath, strictLoadable: true });
    const loaded = await CommandManifest.load({ root, path: file, integrityPath, strictIntegrity: true });
    const restored = new CommandRegistry(app, { strict: true });
    restored.loadManifest(loaded.manifest);
    const meta = restored.inspect('gateway:start');
    assert.equal(meta.name, 'gateway:serve');
    assert.equal(meta.boot, 'full');
    assert.deepEqual(meta.requires, ['unified.manager']);
    assert.equal(meta.processMode, 'long-running');
    assert.equal(meta.allowTransportStart, true);
    assert.equal(meta.allowTransportAutoStart, false);
    assert.equal(meta.allowBackgroundStart, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
