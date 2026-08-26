'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConfig } from '../../index.js';

test('reload atomically publishes the newly compiled candidate', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-config-reload-'));
  const directory = path.join(root, 'config');
  await import('node:fs/promises').then(({ mkdir }) => mkdir(directory, { recursive: true }));
  await writeFile(path.join(directory, 'app.json'), JSON.stringify({ name: 'before', nested: { value: 1 } }));
  const config = createConfig();
  try {
    await config.boot({ cwd: root, dirs: ['config'], watch: false, allowSet: true, profile: 'compat', lastKnownGood: false });
    assert.equal(config.get('app.name'), 'before');
    await writeFile(path.join(directory, 'app.json'), JSON.stringify({ name: 'after', nested: { value: 2 } }));
    const diff = await config.reload();
    assert.equal(config.get('app.name'), 'after');
    assert.equal(config.get('app.nested.value'), 2);
    assert.ok(diff && typeof diff === 'object');
  } finally { await config.close(); await rm(root, { recursive: true, force: true }); }
});
