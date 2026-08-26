'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as esm from 'rawnode-test';
import { packageRoot } from '../helpers/project.mjs';

const require = createRequire(import.meta.url);
const cjs = require('rawnode-test');

const REQUIRED = [
  'describe', 'suite', 'test', 'it', 'beforeAll', 'afterAll', 'beforeEach', 'afterEach',
  'fixture', 'expect', 'assert', 'mock', 'mockModule', 'stubTimers', 'run', 'runRegistered',
  'defineConfig', 'TestApplication', 'HttpHarness', 'TcpHarness', 'UdpHarness', 'WebSocketHarness',
  'SnapshotManager', 'CoverageMerger', 'ReporterBus', 'colors',
];

test('ESM root exposes the production surface', () => {
  for (const name of REQUIRED) assert.ok(name in esm, `missing ESM export ${name}`);
});

test('CJS root preserves the v0-compatible surface', () => {
  for (const name of ['describe', 'suite', 'test', 'it', 'expect', 'assert', 'mock', 'mockModule', 'stubTimers', 'toMatchSnapshot', 'benchmark', 'run']) {
    assert.ok(name in cjs, `missing CJS export ${name}`);
  }
  assert.equal(typeof cjs.mock, 'function');
  assert.equal(typeof cjs.mock.fn, 'function');
});

test('package export targets, types, executables, and zero-dependency contract are valid', async () => {
  const pkg = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies, {});
  assert.deepEqual(pkg.optionalDependencies, {});
  assert.deepEqual(pkg.peerDependencies, {});
  assert.deepEqual(pkg.sideEffects, ['./src/compat/v0/register.cjs']);
  for (const entry of Object.values(pkg.exports)) {
    if (typeof entry === 'string') {
      assert.equal((await stat(path.resolve(packageRoot, entry))).isFile(), true);
      continue;
    }
    for (const target of Object.values(entry)) {
      assert.equal((await stat(path.resolve(packageRoot, target))).isFile(), true, target);
    }
  }
  for (const target of Object.values(pkg.bin)) {
    const file = path.resolve(packageRoot, target);
    const source = await readFile(file, 'utf8');
    const info = await stat(file);
    assert.equal(source.startsWith('#!/usr/bin/env node\n'), true);
    assert.notEqual(info.mode & 0o111, 0);
  }
});
