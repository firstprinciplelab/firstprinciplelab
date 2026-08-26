'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('documented package subpaths resolve through self-reference', async () => {
  const rootModule = await import('@rawnode/session');
  const sessionModule = await import('@rawnode/session/session');
  const testing = await import('@rawnode/session/testing');
  const provider = await import('@rawnode/session/provider');
  const facade = await import('@rawnode/session/facade');
  const context = await import('@rawnode/session/context');
  const config = await import('@rawnode/session/config');

  assert.equal(rootModule.default, rootModule.createSessionMiddleware);
  assert.equal(sessionModule.SessionManager, rootModule.SessionManager);
  assert.equal(typeof testing.SessionRequestHarness, 'function');
  assert.equal(provider.SessionServiceProvider, rootModule.SessionServiceProvider);
  assert.equal(facade.default, rootModule.Session);
  assert.equal(context.sessionContext, rootModule.sessionContext);
  assert.equal(typeof config.default, 'object');
});

test('package remains runtime dependency-free and publishes declarations', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.deepEqual(pkg.optionalDependencies || {}, {});
  assert.deepEqual(pkg.peerDependencies || {}, {});
  for (const entry of Object.values(pkg.exports)) {
    if (!entry || typeof entry !== 'object' || !entry.types) continue;
    await access(path.resolve(root, entry.types));
  }
});

test('standalone CLI has a valid shebang and executable mode', async () => {
  const filename = path.join(root, 'bin/rawnode-session.js');
  const source = await readFile(filename, 'utf8');
  const info = await stat(filename);
  assert.equal(source.startsWith('#!/usr/bin/env node\n'), true);
  assert.notEqual(info.mode & 0o111, 0);
});
