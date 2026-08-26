import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    const written = await fs.write('memory://memory/original.txt', 'integrity');
    const metadata = await fs.getMetadata('memory://memory/original.txt');
    assert.equal(metadata.hashes.sha256, written.hashes.sha256);
    const verified = await fs.verify('memory://memory/original.txt');
    assert.equal(verified.ok, true);
    await fs.copy('memory://memory/original.txt', 'memory://memory/copy.txt');
    assert.equal((await fs.verify('memory://memory/copy.txt')).ok, true);
    const object = fs.mounts.get('memory').driver.objects.get('original.txt');
    object.body[0] ^= 0xff;
    await assert.rejects(fs.verify('memory://memory/original.txt', { expectedSha256: written.hashes.sha256 }), (error) => error.code === 'RNFS_INTEGRITY_FAILED');
    assert.notEqual((await fs.stat('memory://memory/copy.txt')).etag, undefined);
    return { ok: true, algorithm: 'sha256', etagRule: 'provider ETags are concurrency/version tokens, not assumed content hashes' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
