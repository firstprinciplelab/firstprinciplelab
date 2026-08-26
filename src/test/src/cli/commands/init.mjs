'use strict';

import path from 'node:path';
import { access, writeFile } from 'node:fs/promises';

const TEMPLATE = `import { defineConfig } from 'rawnode-test';

export default defineConfig({
  include: ['tests/**/*.test.js', 'tests/**/*.spec.js'],
  concurrency: 'auto',
  reporters: ['spec'],
  timeouts: { test: '5s', hook: '5s' },
  retries: { tests: 0, files: 0 },
  coverage: {
    enabled: false,
    reporters: ['text', 'json', 'lcov'],
    thresholds: { lines: 0, functions: 0, ranges: 0 },
  },
  snapshots: { update: false, prune: false },
  strictNonBlocking: { mode: 'off', realNetwork: false },
});
`;

export async function initialize(rootDir, { force = false } = {}) {
  const file = path.join(rootDir, 'rawnode.test.mjs');
  try { await access(file); if (!force) throw Object.assign(new Error(`${file} already exists. Use --force to replace it.`), { code: 'RNT_INIT_EXISTS' }); } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'RNT_INIT_EXISTS') throw error; if (error.code === 'RNT_INIT_EXISTS') throw error; }
  await writeFile(file, TEMPLATE, 'utf8');
  return file;
}
