'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Dotenv from '../../src/dotenv/src/submodules/app/index.js';

async function fixture(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-dotenv-layers-'));
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content, 'utf8');
  }
  return root;
}

function layers(root, names) {
  return names.map((name) => ({ path: path.join(root, name), strategy: 'override' }));
}

function preserveProcessEnv(keys) {
  const before = new Map(keys.map((key) => [key, process.env[key]]));
  return () => {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test('layered loader preserves precedence, forward interpolation, and source graph', async () => {
  const keys = ['RN_LAYER_BASE', 'RN_LAYER_FORWARD', 'RN_LAYER_LATER', 'RN_LAYER_SECRET', 'RN_LAYER_REF', 'RN_LAYER_DUP', 'RN_LAYER_ENV', 'RN_LAYER_LOCAL'];
  const restore = preserveProcessEnv(keys);
  const root = await fixture({
    '.env': 'RN_LAYER_BASE=base\nRN_LAYER_FORWARD=${RN_LAYER_LATER}\n',
    '.env.secrets.local': 'RN_LAYER_SECRET=secret-value\n',
    '.env.d/10-one.env': 'RN_LAYER_REF=${RN_LAYER_SECRET}\nRN_LAYER_DUP=first\n',
    '.env.d/20-two.env': 'RN_LAYER_LATER=resolved\nRN_LAYER_DUP=second\n',
    '.env.environments/development.env': 'RN_LAYER_ENV=development\n',
    '.env.local': 'RN_LAYER_LOCAL=local\n',
  });

  process.env.RN_LAYER_DUP = 'external';
  const dotenv = new Dotenv({ enableMetrics: false });
  dotenv.on('error', () => {});

  try {
    const result = await dotenv.layeredConfigStream({
      rootPath: root,
      layers: layers(root, [
        '.env',
        '.env.secrets.local',
        '.env.d/10-one.env',
        '.env.d/20-two.env',
        '.env.environments/development.env',
        '.env.local',
      ]),
      duplicatePolicy: 'warn',
      missingFilePolicy: 'ignore',
      processEnvPrecedence: true,
      override: false,
      enforcePolicy: false,
    });

    assert.equal(result.error, undefined);
    assert.equal(result.parsed.RN_LAYER_BASE, 'base');
    assert.equal(result.parsed.RN_LAYER_FORWARD, 'resolved');
    assert.equal(result.parsed.RN_LAYER_REF, 'secret-value');
    assert.equal(result.parsed.RN_LAYER_DUP, 'external');
    assert.equal(result.parsed.RN_LAYER_ENV, 'development');
    assert.equal(result.parsed.RN_LAYER_LOCAL, 'local');
    assert.equal(result.snapshot.sourceGraph.length, 6);
    assert.ok(result.diagnostics.some((item) => item.code === 'DOTENV_DUPLICATE_KEY' && item.key === 'RN_LAYER_DUP'));
  } finally {
    restore();
    await rm(root, { recursive: true, force: true });
  }
});

test('duplicate error rejects the reload and preserves the last good snapshot', async () => {
  const key = 'RN_LAYER_ROLLBACK';
  const restore = preserveProcessEnv([key]);
  delete process.env[key];
  const root = await fixture({
    'good.env': `${key}=good\n`,
    'one.env': `${key}=one\n`,
    'two.env': `${key}=two\n`,
  });
  const dotenv = new Dotenv({ enableMetrics: false });
  dotenv.on('error', () => {});

  try {
    const good = await dotenv.layeredConfigStream({
      rootPath: root,
      layers: layers(root, ['good.env']),
      enforcePolicy: false,
    });
    assert.equal(good.parsed[key], 'good');

    const rejected = await dotenv.layeredConfigStream({
      rootPath: root,
      layers: layers(root, ['one.env', 'two.env']),
      duplicatePolicy: 'error',
      enforcePolicy: false,
    });

    assert.equal(rejected.error?.code, 'DOTENV_DUPLICATE_KEY');
    assert.equal(dotenv.snapshot().get(key), 'good');
  } finally {
    restore();
    await rm(root, { recursive: true, force: true });
  }
});

test('optional missing layers are ignored and setOnly preserves earlier values', async () => {
  const keys = ['RN_LAYER_SET_ONLY', 'RN_LAYER_PRESENT'];
  const restore = preserveProcessEnv(keys);
  for (const key of keys) delete process.env[key];
  const root = await fixture({
    'base.env': 'RN_LAYER_SET_ONLY=base\nRN_LAYER_PRESENT=yes\n',
    'later.env': 'RN_LAYER_SET_ONLY=later\n',
  });
  const dotenv = new Dotenv({ enableMetrics: false });
  dotenv.on('error', () => {});

  try {
    const result = await dotenv.layeredConfigStream({
      rootPath: root,
      layers: [
        { path: path.join(root, 'base.env'), strategy: 'override' },
        { path: path.join(root, 'missing.env'), strategy: 'override' },
        { path: path.join(root, 'later.env'), strategy: 'setOnly' },
      ],
      duplicatePolicy: 'allow',
      missingFilePolicy: 'ignore',
      enforcePolicy: false,
    });

    assert.equal(result.parsed.RN_LAYER_SET_ONLY, 'base');
    assert.equal(result.parsed.RN_LAYER_PRESENT, 'yes');
  } finally {
    restore();
    await rm(root, { recursive: true, force: true });
  }
});
