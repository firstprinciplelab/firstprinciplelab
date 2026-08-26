import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: { driver: 'memory', maxRecordBytes: 2048, maxDepth: 8, maxKeys: 32 },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  try {
    const written = await fs.write('memory://memory/photo.svg', '<svg/>', {
      contentType: 'image/svg+xml', visibility: 'public', ownerId: 'user-1', tags: ['fixture', 'svg'], metadata: { productId: 'p-1' },
    });
    const first = await fs.getMetadata('memory://memory/photo.svg');
    assert.equal(first.contentType, 'image/svg+xml');
    assert.equal(first.visibility, 'public');
    assert.equal(first.ownerId, 'user-1');
    assert.deepEqual(first.tags, ['fixture', 'svg']);
    const updated = await fs.setMetadata('memory://memory/photo.svg', { tags: ['fixture', 'featured'], customMeta: { productId: 'p-1', alt: 'Product' } }, { metadataRevision: first.metadataRevision });
    assert.equal(updated.metadataRevision, first.metadataRevision + 1);
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { tags: ['stale'] }, { metadataRevision: first.metadataRevision }), (error) => error.code === 'RNFS_METADATA_REVISION_CONFLICT');
    const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { customMeta: polluted }), /not allowed/i);
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { customMeta: { huge: 'x'.repeat(4096) } }), (error) => error.code === 'RNFS_TOO_LARGE');
    return { ok: true, sha256: written.hashes.sha256, revision: updated.metadataRevision };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
