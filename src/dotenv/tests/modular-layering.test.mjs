import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Dotenv, createSourcePlan } from '../src/index.js';

async function fixture(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-dotenv-'));
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, { mode: relative.includes('secret') ? 0o600 : 0o644 });
  }
  return root;
}

function options(root, extra = {}) {
  return {
    root,
    env: 'testing',
    baseFile: '.env',
    fragmentDirectory: '.env.d',
    environmentDirectory: '.env.environments',
    localFile: '.env.local',
    envLocalFile: '.env.testing.local',
    secretFiles: ['.env.secrets.local'],
    processEnvPrecedence: false,
    enforcePolicy: false,
    ...extra,
  };
}

test('layered loading is deterministic and interpolation is deferred', async (t) => {
  const root = await fixture({
    '.env': 'APP_ENV=testing\nROOT=base\n',
    '.env.d/10-app.env': 'VALUE=fragment\nCROSS=${LATE_SECRET}\n',
    '.env.environments/testing.env': 'VALUE=environment\n',
    '.env.local': 'VALUE=local\n',
    '.env.testing.local': 'VALUE=environment-local\n',
    '.env.secrets.local': 'LATE_SECRET=available-late\nVALUE=secret\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
  const result = await loader.configLayeredStream(options(root));

  assert.equal(result.error, undefined);
  assert.equal(result.parsed.VALUE, 'secret');
  assert.equal(result.parsed.CROSS, 'available-late');
  assert.deepEqual(result.plan.sources.map((source) => source.role), [
    'bootstrap', 'fragment', 'environment', 'local', 'environment-local', 'secret',
  ]);
  assert.equal(loader.explain('VALUE').source.role, 'secret');
  assert.equal(loader.explain('VALUE').chain.length, 5);
});

test('external process environment has final precedence without importing unrelated keys', async (t) => {
  const root = await fixture({
    '.env': 'APP_ENV=testing\nVALUE=file\nSECRET_FROM_PM=placeholder\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const baseline = { VALUE: 'process', SECRET_FROM_PM: 'injected', PATH: '/not-in-snapshot' };
  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: baseline });
  const result = await loader.configLayeredStream(options(root, {
    fragments: false,
    envFile: false,
    localFile: false,
    envLocalFile: false,
    secretFiles: [],
    processEnvPrecedence: true,
  }));

  assert.equal(result.parsed.VALUE, 'process');
  assert.equal(result.parsed.SECRET_FROM_PM, 'injected');
  assert.equal(Object.hasOwn(result.parsed, 'PATH'), false);
  assert.equal(loader.explain('VALUE').source.role, 'process');
});

test('same-file duplicate is rejected before process.env or last-good snapshot changes', async (t) => {
  const root = await fixture({ '.env': 'APP_ENV=testing\nDUP=one\nDUP=two\n' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const previous = process.env.DUP;
  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
  const result = await loader.configLayeredStream(options(root, {
    fragments: false,
    envFile: false,
    localFile: false,
    envLocalFile: false,
    secretFiles: [],
    sameFileDuplicatePolicy: 'error',
  }));

  assert.equal(result.rejected, true);
  assert.equal(result.diagnostics.some((item) => item.code === 'DOTENV_DUPLICATE_IN_SOURCE'), true);
  assert.equal(loader.snapshot(), null);
  assert.equal(process.env.DUP, previous);
});

test('failed reload retains the last-good immutable snapshot', async (t) => {
  const root = await fixture({ '.env': 'APP_ENV=testing\nA=one\nB=${A}\n' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
  const opts = options(root, {
    fragments: false,
    envFile: false,
    localFile: false,
    envLocalFile: false,
    secretFiles: [],
  });
  const first = await loader.configLayeredStream(opts);
  const checksum = first.snapshot.checksum;

  await writeFile(path.join(root, '.env'), 'APP_ENV=testing\nA=${B}\nB=${A}\n');
  const rejected = await loader.configLayeredStream(opts);

  assert.equal(rejected.rejected, true);
  assert.equal(rejected.diagnostics.some((item) => item.code === 'DOTENV_EXPAND_CYCLE'), true);
  assert.equal(loader.snapshot().checksum, checksum);
  assert.equal(loader.lastGoodSnapshot().checksum, checksum);
  assert.equal(loader.get('A'), 'one');
});

test('production policy rejects unsafe config before snapshot commit', async (t) => {
  const root = await fixture({ '.env': 'APP_ENV=production\nAPP_DEBUG=true\nAPP_KEY=not-a-placeholder-but-strong\n' });
  await chmod(path.join(root, '.env'), 0o600);
  t.after(() => rm(root, { recursive: true, force: true }));

  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
  const result = await loader.configLayeredStream(options(root, {
    env: 'production',
    fragments: false,
    envFile: false,
    localFile: false,
    envLocalFile: false,
    secretFiles: [],
    production: true,
    enforcePolicy: true,
  }));

  assert.equal(result.rejected, true);
  assert.equal(result.diagnostics.some((item) => item.code === 'DOTENV_DEBUG_ENABLED_IN_PRODUCTION'), true);
  assert.equal(loader.snapshot(), null);
});

test('source plan watches topology as well as existing files', async (t) => {
  const root = await fixture({ '.env': 'APP_ENV=testing\n' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const plan = await createSourcePlan(options(root, { secretFiles: ['.env.secrets.local'] }));
  const rootWatch = plan.watchTargets.find((target) => target.path === root);
  assert.ok(rootWatch);
  assert.equal(rootWatch.names.includes('.env.d'), true);
  assert.equal(rootWatch.names.includes('.env.environments'), true);
  assert.equal(rootWatch.names.includes('.env.secrets.local'), true);
});

test('authenticated encrypted secret layers load through the ESM decryptor registry', async (t) => {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const plaintext = Buffer.from('ENCRYPTED_SECRET=available\n');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = [
    'dotenv+aesgcm:v1',
    `iv=${iv.toString('base64')}`,
    `tag=${tag.toString('base64')}`,
    `data=${ciphertext.toString('base64')}`,
  ].join(';');

  const root = await fixture({
    '.env': 'APP_ENV=testing\n',
    '.env.secrets.local.enc': envelope,
  });
  const previousKey = process.env.DOTENV_KEY;
  process.env.DOTENV_KEY = `hex:${key.toString('hex')}`;

  t.after(async () => {
    if (previousKey === undefined) delete process.env.DOTENV_KEY;
    else process.env.DOTENV_KEY = previousKey;
    await rm(root, { recursive: true, force: true });
  });

  const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
  const result = await loader.configLayeredStream(options(root, {
    fragments: false,
    envFile: false,
    localFile: false,
    envLocalFile: false,
    secretFiles: ['.env.secrets.local.enc'],
  }));

  assert.equal(result.error, undefined);
  assert.equal(result.parsed.ENCRYPTED_SECRET, 'available');
  assert.equal(loader.explain('ENCRYPTED_SECRET').source.encrypted, true);
  assert.equal(loader.explain('ENCRYPTED_SECRET').source.role, 'secret');
});
