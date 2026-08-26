import assert from 'node:assert/strict';
import { createRNFS, StorageCapability } from '#fs';
import { collect } from '#cookbook/streams.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.write('memory://memory/alphabet.txt', 'abcdefghijklmnopqrstuvwxyz');
    const descriptor = fs.capabilities('memory');
    assert.ok(descriptor.capabilities.includes(StorageCapability.RANGE_READ));
    const stream = await fs.read('memory://memory/alphabet.txt', { range: { start: 5, end: 9 } });
    const body = (await collect(stream, 32)).toString();
    assert.equal(body, 'fghij');
    assert.equal(stream.rnfsRange.start, 5);
    assert.equal(stream.rnfsRange.end, 9);
    const openEnded = await fs.read('memory://memory/alphabet.txt', { range: 'bytes=20-' });
    assert.equal((await collect(openEnded, 32)).toString(), 'uvwxyz');
    await assert.rejects(fs.read('memory://memory/alphabet.txt', { range: { start: 100, end: 101 } }), (error) => error.code === 'RNFS_RANGE_NOT_SATISFIABLE');
    return { ok: true, body, range: stream.rnfsRange };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
