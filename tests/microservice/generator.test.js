'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MicroserviceGenerator } from '../../src/microservice/index.js';

test('generator confines output to root and does not overwrite by default', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-microservice-'));
  try {
    const generator = new MicroserviceGenerator({ root });
    const first = await generator.service('Catalog');
    const second = await generator.service('Catalog');
    assert.equal(first.state, 'created');
    assert.equal(second.state, 'exists');
    assert.match(await readFile(path.join(root, first.file), 'utf8'), /defineService\('catalog'/);
    await assert.rejects(() => generator.service('Escape', { path: '../escape.js' }), /outside/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
