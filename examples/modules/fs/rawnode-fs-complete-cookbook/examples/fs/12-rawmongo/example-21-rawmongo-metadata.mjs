import assert from 'node:assert/strict';
import { createRNFS, RawMongoMetadata } from '#fs';
import { FakeRawMongoClient } from '#cookbook/fake-rawmongo.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const client = new FakeRawMongoClient();
  const metadata = new RawMongoMetadata({ client, database: 'cookbook', collection: 'rnfs_objects', maxSearchLimit: 2 });
  const fs = createRNFS({ audit: { enabled: false }, metadata, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.init();
    const collection = client.collection('rnfs_objects', 'cookbook');
    assert.equal(collection.indexes.length, 7);
    await fs.write('memory://memory/a.json', '{"a":1}', { contentType: 'application/json', ownerId: 'u1', tags: ['rawmongo'] }, { tenantId: 't1' });
    const first = await fs.getMetadata('memory://memory/a.json');
    const updated = await fs.setMetadata('memory://memory/a.json', { tags: ['rawmongo', 'updated'] }, { metadataRevision: first.metadataRevision });
    assert.equal(updated.metadataRevision, first.metadataRevision + 1);
    const page = await fs.search({ tenantId: 't1', tags: ['rawmongo'] }, { page: true, limit: 2, projection: ['uri', 'tags'] });
    assert.equal(page.items.length, 1);
    await fs.remove('memory://memory/a.json');
    assert.equal(await metadata.getByURI('memory://memory/a.json'), null);
    return { ok: true, database: 'cookbook', collection: 'rnfs_objects', indexes: collection.indexes.map((entry) => entry.options.name), revision: updated.metadataRevision };
  } finally {
    await fs.close();
    await client.close();
  }
}

await runMain(import.meta.url, run);
