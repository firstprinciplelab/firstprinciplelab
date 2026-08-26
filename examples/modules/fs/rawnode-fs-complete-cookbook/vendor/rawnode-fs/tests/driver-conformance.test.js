'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRNFS, StorageCapability } from '../src/fs/index.js';

async function readText(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

const cases = [
  {
    name: 'memory',
    async create() {
      const fs = createRNFS({ audit: { enabled: false }, mounts: { disk: { driver: 'memory', scheme: 'memory', maxBytes: '2mb' } } });
      return { fs, uri: (name) => `memory://disk/${name}`, cleanup: async () => fs.close() };
    },
  },
  {
    name: 'local',
    async create() {
      const root = await mkdtemp(path.join(os.tmpdir(), 'rnfs-conformance-'));
      const fs = createRNFS({ audit: { enabled: false }, mounts: { disk: { driver: 'local', scheme: 'local', root } } });
      return { fs, uri: (name) => `local://disk/${name}`, cleanup: async () => { await fs.close(); await rm(root, { recursive: true, force: true }); } };
    },
  },
];

for (const entry of cases) {
  test(`${entry.name} driver conforms to the shared mutable-storage contract`, async (t) => {
    const fixture = await entry.create();
    t.after(fixture.cleanup);
    const { fs, uri } = fixture;
    await fs.write(uri('a.txt'), 'abcdef', { ifNoneMatch: '*' });
    assert.equal(await fs.exists(uri('a.txt')), true);
    assert.equal(await readText(await fs.read(uri('a.txt'), { range: { start: 1, end: 3 } })), 'bcd');
    await assert.rejects(fs.write(uri('a.txt'), 'duplicate', { ifNoneMatch: '*' }), /precondition|exist|condition/i);
    const stat = await fs.stat(uri('a.txt'));
    assert.equal(stat.size, 6);
    await fs.copy(uri('a.txt'), uri('b.txt'));
    assert.equal(await fs.getText(uri('b.txt'), { maxBytes: 64 }), 'abcdef');
    const moved = await fs.move(uri('b.txt'), uri('c.txt'));
    assert.equal(moved.copied, true);
    assert.equal(await fs.exists(uri('b.txt')), false);
    assert.equal(await fs.exists(uri('c.txt')), true);
    const page = await fs.list(uri(''), { limit: 1 });
    assert.equal(page.items.length, 1);
    await fs.remove(uri('c.txt'));
    assert.equal(await fs.exists(uri('c.txt')), false);
    const capabilities = fs.capabilities('disk');
    assert.equal(capabilities.capabilities.includes(StorageCapability.READ), true);
    assert.equal(capabilities.capabilities.includes(StorageCapability.WRITE), true);
  });
}

test('unsupported operation fails with stable capability error before driver stub execution', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } } },
  });
  const descriptor = fs.capabilities('cdn');
  assert.equal(descriptor.readOnly, true);
  await assert.rejects(fs.write('http://cdn/a.txt', 'x'), (error) => error.code === 'RNFS_READONLY');
  await fs.close();
});
