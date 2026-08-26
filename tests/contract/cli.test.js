'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bin = path.join(root, 'bin/rawnode-session.js');
const environment = {
  ...process.env,
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
};

test('standalone CLI normalizes and redacts configuration', async () => {
  const result = await exec(process.execPath, [bin, 'config', '--profile=test'], { cwd: root, env: environment });
  const output = JSON.parse(result.stdout);
  assert.equal(output.ok, true);
  assert.equal(output.configuration.profile, 'test');
  assert.equal(output.configuration.secret, '[redacted]');
});

test('standalone CLI validates keys and runs doctor', async () => {
  const keys = JSON.parse((await exec(process.execPath, [bin, 'keys:check'], { cwd: root, env: environment })).stdout);
  assert.equal(keys.ok, true);
  assert.deepEqual(keys.keys, [{ id: 'k0' }]);

  const doctor = JSON.parse((await exec(process.execPath, [bin, 'doctor', '--profile=test'], { cwd: root, env: environment })).stdout);
  assert.equal(doctor.ok, true);
  assert.equal(doctor.summary.failed, 0);
});

test('standalone CLI benchmark returns bounded JSON', async () => {
  const benchmark = JSON.parse((await exec(process.execPath, [bin, 'bench', '--iterations=100'], { cwd: root, env: environment })).stdout);
  assert.equal(benchmark.ok, true);
  assert.equal(benchmark.iterations, 100);
  assert.ok(benchmark.serializer.operationsPerSecond > 0);
  assert.ok(benchmark.token.operationsPerSecond > 0);
});
