'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bin = path.join(root, 'bin', 'index.js');

test('CLI doctor and capabilities produce machine-readable reports', async () => {
  const doctor = await exec(process.execPath, [bin, 'doctor', '--json'], { cwd: root });
  const doctorReport = JSON.parse(doctor.stdout);
  assert.equal(doctorReport.ok, true);
  assert.equal(doctorReport.package, 'rawnode-colors');

  const capabilities = await exec(process.execPath, [bin, 'capabilities', '--json'], { cwd: root });
  const capabilityReport = JSON.parse(capabilities.stdout);
  assert.equal(Number.isInteger(capabilityReport.level), true);
});

test('CLI demo, inspect, validation, and help commands execute', async () => {
  const demo = await exec(process.execPath, [bin, 'demo', '--level=0'], { cwd: root });
  assert.match(demo.stdout, /RawNode Colors Enterprise/);

  const inspect = await exec(process.execPath, [bin, 'inspect', '\\x1b[31mred', '--json'], { cwd: root });
  assert.equal(typeof JSON.parse(inspect.stdout).visibleLength, 'number');

  const validate = await exec(process.execPath, [bin, 'theme:validate', 'default', '--json'], { cwd: root });
  assert.equal(JSON.parse(validate.stdout).ok, true);

  const help = await exec(process.execPath, [bin, 'help'], { cwd: root });
  assert.match(help.stdout, /Usage:/);
});
