'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bin = path.join(root, 'bin', 'rnfs.js');

async function run(args, options = {}) {
  return exec(process.execPath, [bin, ...args], { cwd: root, timeout: 5000, maxBuffer: 4 * 1024 * 1024, ...options });
}

test('CLI cat waits for stream completion and exits without background handles', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rnfs-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'hello.txt'), 'hello-cli');
  const result = await run(['cat', 'hello.txt', `--root=${directory}`]);
  assert.equal(result.stdout, 'hello-cli');
  assert.equal(result.stderr, '');
});

test('CLI destructive commands are dry-run by default and machine output is valid JSON', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rnfs-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'keep.txt'), 'keep');
  const dryRun = await run(['remove', 'keep.txt', `--root=${directory}`, '--json', '--compact']);
  const payload = JSON.parse(dryRun.stdout);
  assert.equal(payload.dryRun, true);
  assert.equal(await readFile(path.join(directory, 'keep.txt'), 'utf8'), 'keep');

  const doctor = await run(['doctor', `--root=${directory}`, '--json', '--compact']);
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.health.ready, true);
});

test('CLI unknown commands return stable machine-readable failure', async () => {
  await assert.rejects(
    run(['does:not:exist', '--json', '--compact']),
    (error) => {
      const payload = JSON.parse(error.stdout);
      assert.equal(payload.ok, false);
      assert.equal(payload.error.code, 'RNFS_CLI_UNKNOWN_COMMAND');
      assert.equal(error.code, 2);
      return true;
    },
  );
});
