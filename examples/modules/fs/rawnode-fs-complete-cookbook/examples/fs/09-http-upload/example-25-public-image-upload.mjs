import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { closeServer, listen, request } from '#cookbook/http.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { createUploadServer } from './upload-server.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'public', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { public: { driver: 'local', root: path.join(root, 'public/storage'), visibility: 'public' } } });
    const server = createUploadServer(runtime.app, { maxBytes: 1024 });
    try {
      const address = await listen(server);
      const body = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
      const response = await request({ url: `${address.origin}/media/product.svg`, method: 'POST', body, headers: {
        authorization: 'Bearer media-test-token', 'x-media-ability': 'fs.write', 'content-type': 'image/svg+xml', 'content-length': String(body.length), 'x-request-id': 'req-media-1',
      } });
      const payload = JSON.parse(response.body);
      assert.equal(response.status, 201);
      assert.equal(payload.url, '/assets/images/products/product.svg');
      assert.equal(await runtime.app.disk('public').getText('products/product.svg', { maxBytes: 1024 }), body.toString());
      const denied = await request({ url: `${address.origin}/media/product.svg`, method: 'POST', body, headers: { 'content-type': 'image/svg+xml', 'content-length': String(body.length) } });
      assert.equal(denied.status, 401);
      return { ok: true, status: response.status, url: payload.url, curl: `curl -X POST -H 'Authorization: Bearer media-test-token' -H 'X-Media-Ability: fs.write' -H 'Content-Type: image/svg+xml' --data-binary @product.svg ${address.origin}/media/product.svg` };
    } finally { await closeServer(server); await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
