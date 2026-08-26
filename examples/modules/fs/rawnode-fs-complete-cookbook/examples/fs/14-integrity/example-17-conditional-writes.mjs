import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: {
    memory: { driver: 'memory', scheme: 'memory' },
    cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } },
  } });
  try {
    const first = await fs.write('memory://memory/versioned.txt', 'one', { ifNoneMatch: '*' });
    await assert.rejects(fs.write('memory://memory/versioned.txt', 'duplicate', { ifNoneMatch: '*' }), (error) => error.code === 'RNFS_PRECONDITION_FAILED');
    const etag = (await fs.stat('memory://memory/versioned.txt')).etag;
    await fs.write('memory://memory/versioned.txt', 'two', { ifMatch: etag });
    await assert.rejects(fs.write('memory://memory/versioned.txt', 'stale', { ifMatch: etag }), (error) => error.code === 'RNFS_PRECONDITION_FAILED');
    await assert.rejects(fs.write('http://cdn/versioned.txt', 'x'), (error) => error.code === 'RNFS_READONLY');
    const conditionalDelete = fs.capabilities('memory').capabilities.includes('conditional.delete');
    assert.equal(conditionalDelete, false);
    return { ok: true, createdSha256: first.hashes.sha256, createOnly: true, ifMatch: true, conditionalDelete: 'not exposed by the current capability contract' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
