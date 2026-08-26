'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cli = path.join(root, 'bin', 'rawnode-http.js');

test('doctor validates zero dependencies, runtime support and every package target', async () => {
  const result = await exec(process.execPath, [cli, 'doctor', '--json'], { cwd: root });
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.zeroDependencies, true);
  assert.ok(report.exports.length > 10);
  assert.ok(report.exports.every((entry) => entry.exists));
});

test('config emits immutable enterprise defaults', async () => {
  const result = await exec(process.execPath, [cli, 'config', 'enterprise', '--json'], { cwd: root });
  const config = JSON.parse(result.stdout);
  assert.equal(config.profile, 'enterprise');
  assert.equal(config.requestContext, true);
  assert.equal(config.server.rejectNewRequestsWhileDraining, true);
});

test('routes and route:explain load an application module without starting a listener', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-http-cli-'));
  const fixture = path.join(directory, 'app.mjs');
  const moduleUrl = new URL('../../src/index.js', import.meta.url).href;
  await writeFile(fixture, `import rawnodeHttp from ${JSON.stringify(moduleUrl)};\nconst app = rawnodeHttp({ profile: 'safe' });\napp.get('/users/:id', (_req, res) => res.send('ok')).name('users.show').whereNumber('id');\nexport default app;\n`, 'utf8');
  try {
    const routes = await exec(process.execPath, [cli, 'routes', fixture, '--json'], { cwd: root });
    const list = JSON.parse(routes.stdout);
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'users.show');

    const explain = await exec(process.execPath, [cli, 'route:explain', fixture, 'GET', '/users/42', '--json'], { cwd: root });
    const detail = JSON.parse(explain.stdout);
    assert.equal(detail.routes[0].accepted, true);
    assert.equal(detail.routes[0].params.id, '42');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
