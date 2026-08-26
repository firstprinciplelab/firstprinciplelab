import test from 'node:test';
import assert from 'node:assert/strict';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
import { createMediaApplication } from '../bootstrap/app.js';
test('lists, streams, paginates, and deletes media', async () => withTemporaryDirectory(async (root) => {
  const app = await createMediaApplication({ root });
  try {
    await app.media.upload({ productId:'p2', filename:'one.svg', contentType:'image/svg+xml', contentLength:6, stream:'<svg/>' }, { userId:'u1' });
    await app.media.upload({ productId:'p2', filename:'two.svg', contentType:'image/svg+xml', contentLength:6, stream:'<svg/>' }, { userId:'u1' });
    const page = await app.media.list('p2', { limit:1 }); assert.equal(page.items.length,1); assert.notEqual(page.nextCursor,null);
    const opened = await app.media.open('products/p2/one.svg'); const chunks=[]; for await(const chunk of opened.stream) chunks.push(chunk); assert.equal(Buffer.concat(chunks).toString(),'<svg/>');
    await app.media.remove('products/p2/one.svg'); assert.equal(await app.app.disk('public').exists('products/p2/one.svg'),false);
  } finally { await app.close(); }
}));
