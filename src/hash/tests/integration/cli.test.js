'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('CLI exposes machine-readable capabilities and self-test', async () => {
  const cli = path.join(root, 'bin/rawnode-hash.js');
  const capabilities = await exec(process.execPath, [cli, 'hash:capabilities', '--json']);
  const parsed = JSON.parse(capabilities.stdout);
  assert.equal(parsed.scrypt, true);
  const selfTest = await exec(process.execPath, [cli, 'hash:self-test', '--json']);
  assert.equal(JSON.parse(selfTest.stdout).ok, true);
});
