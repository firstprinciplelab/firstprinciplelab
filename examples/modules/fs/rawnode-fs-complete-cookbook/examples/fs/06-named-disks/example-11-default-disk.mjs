import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const previousDefault = process.env.FS_DEFAULT_DISK;
    const previousLegacy = process.env.FILESYSTEM_DISK;
    process.env.FS_DEFAULT_DISK = 'memory';
    delete process.env.FILESYSTEM_DISK;
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: {
      local: { driver: 'local', root: path.join(root, 'local') },
      memory: { driver: 'memory', scheme: 'memory' },
    } });
    try {
      await runtime.app.disk().put('notes/a.txt', 'selected-memory');
      assert.equal(runtime.app.storage().defaultDisk(), 'memory');
      assert.equal(await runtime.app.disk('memory').getText('notes/a.txt', { maxBytes: 64 }), 'selected-memory');
      return { ok: true, selected: 'memory', precedence: 'FS_DEFAULT_DISK then FILESYSTEM_DISK then config.default' };
    } finally {
      await runtime.close();
      if (previousDefault === undefined) delete process.env.FS_DEFAULT_DISK; else process.env.FS_DEFAULT_DISK = previousDefault;
      if (previousLegacy === undefined) delete process.env.FILESYSTEM_DISK; else process.env.FILESYSTEM_DISK = previousLegacy;
    }
  });
}

await runMain(import.meta.url, run);
