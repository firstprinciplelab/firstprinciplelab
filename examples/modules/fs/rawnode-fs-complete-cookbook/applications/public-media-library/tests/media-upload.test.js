import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createFaker } from '../../../vendor/rawnode-faker/src/index.js';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
import { createMediaApplication } from '../bootstrap/app.js';
test('streams validated media and deterministic Faker fixtures to the public disk', async () => withTemporaryDirectory(async (root) => {
  const app = await createMediaApplication({ root }); const faker = createFaker({ seed: 'media-app', mode: 'deterministic' });
  try {
    const payload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const uploaded = await app.media.upload({ productId:'p1', filename:'hero.svg', contentType:'image/svg+xml', contentLength:payload.length, stream:Readable.from([payload]) }, { userId:'u1', roles:['editor'], correlationId:'test-upload' });
    assert.equal(uploaded.url, '/assets/images/products/p1/hero.svg');
    assert.equal(uploaded.sha256.length, 64);
    await assert.rejects(app.media.upload({ productId:'p1', filename:'bad.exe', contentType:'application/x-msdownload', contentLength:1, stream:'x' }, { userId:'u1' }), (error) => error.code === 'MEDIA_MIME_INVALID');
    const fixtures = await app.media.seedProducts(faker, 3, { userId:'seed', roles:['admin'] });
    assert.equal(fixtures.length, 3);
    assert.equal(Object.keys(app.app.fs().snapshotMetrics().counters).length > 0, true);
  } finally { faker.close(); await app.close(); }
}));
