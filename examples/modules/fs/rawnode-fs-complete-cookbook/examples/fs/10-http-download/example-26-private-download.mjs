import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { closeServer, listen, request } from '#cookbook/http.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { createDownloadServer } from './download-server.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default:'private', audit:{ enabled:false }, health:{ heartbeatMs:0 }, mounts:{ private:{ driver:'local', root:path.join(root,'private'), visibility:'private' } } });
    const server = createDownloadServer(runtime.app);
    try {
      await runtime.app.disk('private').put('reports/report.txt', '0123456789', { contentType:'text/plain', ownerId:'download-user' });
      const address = await listen(server);
      const headers = { authorization:'Bearer private-download-token' };
      const full = await request({ url:`${address.origin}/private/reports/report.txt`, headers });
      assert.equal(full.status, 200); assert.equal(full.body.toString(), '0123456789');
      const partial = await request({ url:`${address.origin}/private/reports/report.txt`, headers:{ ...headers, range:'bytes=2-5' } });
      assert.equal(partial.status, 206); assert.equal(partial.body.toString(), '2345'); assert.equal(partial.headers['content-range'], 'bytes 2-5/10');
      const conditional = await request({ url:`${address.origin}/private/reports/report.txt`, headers:{ ...headers, 'if-none-match':full.headers.etag } });
      assert.equal(conditional.status, 304);
      assert.equal((await request({ url:`${address.origin}/private/reports/missing.txt`, headers })).status, 404);
      assert.equal((await request({ url:`${address.origin}/private/reports/report.txt` })).status, 401);
      return { ok:true, fullStatus:full.status, rangeStatus:partial.status, etag:full.headers.etag };
    } finally { await closeServer(server); await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
