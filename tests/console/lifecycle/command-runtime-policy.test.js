'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMAND_PROCESS_MODES,
  commandRuntimePolicy,
} from '../../../src/console/contracts/CommandRuntimePolicy.js';
import { CommandDescriptor } from '../../../src/console/contracts/CommandDescriptor.js';
import { defineCommand } from '../../../src/console/contracts/CommandDefinitionBuilder.js';

test('finite commands never inherit transport or background ownership', () => {
  for (const signature of ['live:doctor', 'mongo:migrate', 'view:warm', 'session:doctor']) {
    const policy = commandRuntimePolicy({ signature });
    assert.equal(policy.processMode, COMMAND_PROCESS_MODES.FINITE, signature);
    assert.equal(policy.allowTransportStart, false, signature);
    assert.equal(policy.allowTransportAutoStart, false, signature);
    assert.equal(policy.allowBackgroundStart, false, signature);
    assert.equal(policy.allowBackgroundAutoStart, false, signature);
  }
});

test('boot depth and ownership are independent dimensions', () => {
  const serve = commandRuntimePolicy({ signature: 'serve {port}' });
  assert.equal(serve.boot, 'full');
  assert.equal(serve.processMode, 'long-running');
  assert.equal(serve.allowTransportStart, true);
  assert.equal(serve.allowTransportAutoStart, false);
  assert.equal(serve.allowBackgroundStart, true);
  assert.equal(serve.allowBackgroundAutoStart, true);
  assert.ok(serve.requires.includes('unified.manager'));

  const watch = commandRuntimePolicy({ signature: 'assets:watch' });
  assert.equal(watch.boot, 'none');
  assert.equal(watch.processMode, 'long-running');
  assert.equal(watch.allowTransportStart, false);
  assert.equal(watch.allowBackgroundStart, true);
});

test('environment, config, application and capability profiles are inferred', () => {
  assert.equal(commandRuntimePolicy({ signature: 'env:show' }).boot, 'environment');
  assert.equal(commandRuntimePolicy({ signature: 'env:reload' }).boot, 'application');
  assert.equal(commandRuntimePolicy({ signature: 'config:show' }).boot, 'config');
  assert.equal(commandRuntimePolicy({ signature: 'make:model User' }).boot, 'none');
  assert.equal(commandRuntimePolicy({ signature: 'storage:doctor' }).boot, 'application');
  assert.ok(commandRuntimePolicy({ signature: 'storage:doctor' }).requires.includes('storage'));
});

test('future command names never infer long-running or background ownership from suffixes', () => {
  for (const signature of ['custom:watch', 'queue:work', 'audit:tail', 'socket:listen', 'jobs:consume']) {
    const policy = commandRuntimePolicy({ signature });
    assert.equal(policy.processMode, COMMAND_PROCESS_MODES.FINITE, signature);
    assert.equal(policy.allowTransportStart, false, signature);
    assert.equal(policy.allowBackgroundStart, false, signature);
  }

  const explicit = commandRuntimePolicy({
    signature: 'custom:watch',
    processMode: 'long-running',
    allowBackgroundStart: true,
  });
  assert.equal(explicit.processMode, COMMAND_PROCESS_MODES.LONG_RUNNING);
  assert.equal(explicit.allowBackgroundStart, true);
});

test('future commands may opt into explicit transport ownership without auto-start', () => {
  const descriptor = defineCommand('gateway:serve')
    .signature('gateway:serve')
    .boot('full')
    .longRunning()
    .transports()
    .background()
    .build();

  assert.ok(descriptor instanceof CommandDescriptor);
  assert.equal(descriptor.allowTransportStart, true);
  assert.equal(descriptor.allowTransportAutoStart, false);
  assert.equal(descriptor.allowBackgroundStart, true);
  assert.equal(descriptor.processMode, 'long-running');
});
