'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const configUrl = new URL('../../config/ws.js', import.meta.url).href;

async function load(env) {
  const script = `import(${JSON.stringify(configUrl)}).then(m => process.stdout.write(JSON.stringify(m.default)))`;
  const result = await exec(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ...env,
    },
  });
  return JSON.parse(result.stdout);
}

test('development configuration preserves current compatibility defaults', async () => {
  const config = await load({ APP_ENV: 'development', NODE_ENV: 'development' });
  assert.equal(config.profile, 'compat');
  assert.equal(config.dynamicNamespaces, true);
  assert.equal(config.allowNamespaceFromPath, true);
  assert.equal(config.failFast, false);
  assert.equal(config.cluster.enabled, false);
});

test('production configuration is bounded and origin-aware by default', async () => {
  const config = await load({
    APP_ENV: 'production',
    NODE_ENV: 'production',
    APP_URL: 'https://app.example.test',
    PUBLIC_SITE_URL: 'https://www.example.test/path',
  });

  assert.equal(config.profile, 'production');
  assert.equal(config.dynamicNamespaces, false);
  assert.equal(config.allowNamespaceFromPath, false);
  assert.equal(config.allowMissingOrigin, false);
  assert.equal(config.maxConnections, 100_000);
  assert.deepEqual(config.allowedOrigins, [
    'https://app.example.test',
    'https://www.example.test',
  ]);
});

test('production cluster defaults require signed packets and bounded readiness', async () => {
  const config = await load({
    APP_ENV: 'production',
    NODE_ENV: 'production',
    WS_CLUSTER_ENABLED: 'true',
    WS_CLUSTER_SECRET: '0123456789abcdef0123456789abcdef',
  });

  assert.equal(config.cluster.enabled, true);
  assert.equal(config.cluster.required, true);
  assert.equal(config.cluster.requireSignedPackets, true);
  assert.equal(config.lifecycle.waitForDependencies, true);
  assert.ok(config.cluster.maxQueueBytes > 0);
});