'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'bin', 'rawnode-faker.js');

test('CLI preview is deterministic and doctor is healthy', async () => {
  const one = await exec(process.execPath, [bin, 'preview', 'name.fullName', '--seed=cli', '--compact'], { cwd: root });
  const two = await exec(process.execPath, [bin, 'preview', 'name.fullName', '--seed=cli', '--compact'], { cwd: root });
  assert.equal(one.stdout, two.stdout);
  assert.equal(typeof JSON.parse(one.stdout), 'string');

  const doctor = await exec(process.execPath, [bin, 'doctor', '--seed=cli'], { cwd: root });
  assert.equal(JSON.parse(doctor.stdout).ok, true);
});

test('CLI lists enterprise surface', async () => {
  const factories = await exec(process.execPath, [bin, 'factories'], { cwd: root });
  const scenarios = await exec(process.execPath, [bin, 'scenarios'], { cwd: root });
  assert.ok(JSON.parse(factories.stdout).includes('User'));
  assert.ok(JSON.parse(scenarios.stdout).some((entry) => entry.name === 'commerce.checkout'));
});


test('CLI seed dry-run stays streaming and reports bounded chunks', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rawnode-faker-cli-'));
  const modulePath = path.join(dir, 'factory.mjs');
  const sourceUrl = new URL('../src/index.js', import.meta.url).href;
  await writeFile(modulePath, `import { FakerFactory } from ${JSON.stringify(sourceUrl)};
export default (faker) => new FakerFactory(faker, 'CliSeed', ({ faker }) => ({ id: faker.uuid() }));
`, 'utf8');

  try {
    const output = await exec(process.execPath, [
      bin,
      'seed',
      modulePath,
      '--count=23',
      '--chunk-size=5',
      '--dry-run',
      '--seed=cli-seed',
    ], { cwd: root });
    const result = JSON.parse(output.stdout);
    assert.deepEqual(result, { ok: true, count: 23, chunks: 5, dryRun: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
