'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import * as ConsoleBootContext from '../../../src/console/execution/ConsoleBootContext.js';
import * as InvocationStore from '../../../src/console/execution/InvocationStore.js';
import * as ProcessExitGuard from '../../../src/console/execution/ProcessExitGuard.js';
import * as OutputCapture from '../../../src/console/io/OutputCapture.js';
import * as ServerHandoff from '../../../src/console/execution/ServerHandoff.js';
import * as EnvCommandSupport from '../../../src/console/commands/EnvCommandSupport.js';
import { ReactiveComponentScaffolder } from '../../../src/console/generation/ReactiveComponentScaffolder.js';

const REQUIRED_CONTEXT_EXPORTS = Object.freeze([
  'currentConsoleBootIntent',
  'isConsoleServerCommand',
  'runWithConsoleApplicationBootEmbargo',
  'runWithConsoleBootIntent',
  'runWithConsoleServerHandoff',
  'runWithConsoleTransportStartPermission',
]);

test('console lifecycle modules expose every named API consumed by the upgraded graph', () => {
  for (const name of REQUIRED_CONTEXT_EXPORTS) {
    assert.equal(typeof ConsoleBootContext[name], 'function', `ConsoleBootContext.${name}`);
  }
  assert.equal(typeof InvocationStore.runOutsideInvocation, 'function');
  assert.equal(typeof ProcessExitGuard.runOutsideProcessExitGuard, 'function');
  assert.equal(typeof OutputCapture.runOutsideOutputCapture, 'function');
  assert.equal(typeof ServerHandoff.runWithDetachedServerStart, 'function');
  assert.equal(typeof EnvCommandSupport.envMigrationManager, 'function');
});

test('environment command support creates the canonical migration manager without full application boot', () => {
  const manager = EnvCommandSupport.envMigrationManager({ app: null });
  assert.equal(typeof manager.modularize, 'function');
  assert.equal(typeof manager.verify, 'function');
  assert.equal(typeof manager.rollback, 'function');
});

test('reactive scaffolder uses the atomic writer exported by its actual module', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-reactive-scaffold-'));
  try {
    const scaffolder = new ReactiveComponentScaffolder({ root });
    const result = await scaffolder.scaffold({
      name: 'LifecycleProbe',
      template: 'blank',
      dryRun: false,
    });
    assert.equal(result.dryRun, false);
    assert.ok(result.files.length >= 2);
    for (const file of result.files) {
      const source = await readFile(file.absolute, 'utf8');
      assert.ok(source.length > 0, file.path);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
