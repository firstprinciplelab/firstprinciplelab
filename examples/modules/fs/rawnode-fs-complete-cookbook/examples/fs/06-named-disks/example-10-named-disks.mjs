import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: {
      local: { driver: 'local', root: path.join(root, 'local') },
      public: { driver: 'local', root: path.join(root, 'public'), visibility: 'public' },
      private: { driver: 'local', root: path.join(root, 'private'), visibility: 'private' },
      memory: { driver: 'memory', scheme: 'memory', maxTotalBytes: '1mb' },
    } });
    try {
      for (const name of ['local', 'public', 'private', 'memory']) {
        const disk = runtime.app.disk(name);
        await disk.put('example.txt', name, { visibility: name === 'public' ? 'public' : 'private' });
        assert.equal(await disk.getText('example.txt', { maxBytes: 32 }), name);
      }
      return { ok: true, disks: ['local', 'public', 'private', 'memory'] };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
