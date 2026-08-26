'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');

function run(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'bin/rawnode-phone.js'), ...args], {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'test', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('doctor and providers CLI commands produce machine-readable output without external services', async () => {
  const doctor = await run(['doctor', '--json']);
  assert.equal(doctor.code, 0, doctor.stderr);
  const report = JSON.parse(doctor.stdout);
  assert.equal(typeof report.ok, 'boolean');
  assert.ok(report.health.providers.log);

  const providers = await run(['providers', '--json']);
  assert.equal(providers.code, 0, providers.stderr);
  const list = JSON.parse(providers.stdout);
  assert.ok(list.some((entry) => entry.name === 'log'));
});
