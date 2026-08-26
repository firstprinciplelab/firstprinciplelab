'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConfig } from '../../index.js';

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-config-'));
  await mkdir(path.join(root, 'config'), { recursive: true });
  return root;
}

test('reload publishes the compiled candidate atomically and returns its diff', async () => {
  const root = await fixture();
  const file = path.join(root, 'config/app.json');
  await writeFile(file, JSON.stringify({ name: 'before', list: [1, 2] }));
  const config = createConfig();
  try {
    const [one, two] = await Promise.all([
      config.boot({ cwd: root, strict: true, watch: false }),
      config.boot({ cwd: root, strict: true, watch: false })
    ]);
    assert.equal(one, two);
    assert.equal(config.get('app.name'), 'before');
    await writeFile(file, JSON.stringify({ name: 'after', list: [3] }));
    const diff = await config.reload();
    assert.equal(config.get('app.name'), 'after');
    assert.deepEqual(config.get('app.list'), [3]);
    assert.deepEqual(diff['app.name'], { from: 'before', to: 'after' });
    assert.equal(config.lifecycle().state, 'ready');
  } finally {
    await config.close();
  }
});

test('JavaScript configuration reload bypasses the ESM evaluation cache', async () => {
  const root = await fixture();
  const file = path.join(root, 'config/app.mjs');
  await writeFile(file, "export default { revision: 1 };\n");
  const config = createConfig();
  try {
    await config.boot({ cwd: root, strict: true, allowJSConfig: true, watch: false });
    assert.equal(config.get('app.revision'), 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await writeFile(file, "export default { revision: 2 };\n");
    await config.reload();
    assert.equal(config.get('app.revision'), 2);
  } finally {
    await config.close();
  }
});
