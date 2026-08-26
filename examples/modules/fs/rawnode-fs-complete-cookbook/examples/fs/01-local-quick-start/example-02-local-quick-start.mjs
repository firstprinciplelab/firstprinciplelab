import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { collect } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ audit: { enabled: false }, mounts: { local: { driver: 'local', root } } });
    try {
      await fs.init();
      const written = await fs.write('local://local/docs/hello.txt', 'hello RawNode FS', { contentType: 'text/plain' });
      const stream = await fs.read('local://local/docs/hello.txt');
      const text = (await collect(stream, 1024)).toString('utf8');
      const stat = await fs.stat('local://local/docs/hello.txt');
      const page = await fs.list('local://local/docs', { limit: 10 });
      assert.equal(text, 'hello RawNode FS');
      assert.equal(stat.size, 16);
      assert.equal(page.items[0].name, 'hello.txt');
      await fs.remove('local://local/docs/hello.txt');
      assert.equal(await fs.exists('local://local/docs/hello.txt'), false);
      return { ok: true, sha256: written.hashes.sha256, listed: page.items.length };
    } finally { await fs.close(); }
  }, 'rnfs-quick-start-');
}

await runMain(import.meta.url, run);
