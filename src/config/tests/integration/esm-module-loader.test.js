'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createConfig,
} from '../../src/index.js';

async function fixture(files) {
  const root = await mkdtemp(
    path.join(tmpdir(), 'rawnode-config-esm-'),
  );

  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
    }),
  );

  const directory = path.join(root, 'config');
  await mkdir(directory, { recursive: true });

  for (const [name, source] of Object.entries(files)) {
    await writeFile(
      path.join(directory, name),
      source,
      'utf8',
    );
  }

  return {
    root,
    directory,
    async close() {
      await rm(root, {
        recursive: true,
        force: true,
      });
    },
  };
}

function bootOptions(root) {
  return {
    cwd: root,
    dirs: ['config'],
    env: 'test',
    watch: false,
    strict: true,
    allowJSConfig: true,
    filenameNamespace: true,
    envOverlay: false,
  };
}

function causeCodes(error) {
  const codes = [];
  let current = error;

  while (current) {
    if (current.code) codes.push(current.code);
    current = current.cause;
  }

  return codes;
}

test('loads .js configuration strictly through ESM import', async () => {
  const files = await fixture({
    'auth.js': `
      export default {
        enabled: true,
        guard: 'web',
      };
    `,
  });

  const config = createConfig();

  try {
    await config.boot(bootOptions(files.root));
    assert.equal(config.get('auth.enabled'), true);
    assert.equal(config.get('auth.guard'), 'web');
  } finally {
    await config.close();
    await files.close();
  }
});

test('preserves the original ESM evaluation error instead of require fallback', async () => {
  const files = await fixture({
    'events.js': `
      const error = new Error('intentional ESM evaluation failure');
      error.code = 'INTENTIONAL_ESM_FAILURE';
      throw error;
      export default {};
    `,
  });

  const config = createConfig();

  try {
    await assert.rejects(
      config.boot(bootOptions(files.root)),
      (error) => {
        const codes = causeCodes(error);
        assert.ok(codes.includes('CONFIG_MODULE_LOAD_FAILED'));
        assert.ok(codes.includes('INTENTIONAL_ESM_FAILURE'));
        assert.equal(codes.includes('ERR_REQUIRE_ESM'), false);
        assert.equal(codes.includes('ERR_INTERNAL_ASSERTION'), false);
        return true;
      },
    );
  } finally {
    await config.close().catch(() => {});
    await files.close();
  }
});

test('continues to support explicit CommonJS .cjs configuration', async () => {
  const files = await fixture({
    'legacy.cjs': `
      module.exports = {
        enabled: true,
      };
    `,
  });

  const config = createConfig();

  try {
    await config.boot(bootOptions(files.root));
    assert.equal(config.get('legacy.enabled'), true);
  } finally {
    await config.close();
    await files.close();
  }
});
