import assert from 'node:assert/strict';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { local: { driver: 'local', root } } });
    try {
      await runtime.app.fs().write('local://local/docs/engine.txt', 'engine');
      await runtime.app.disk('local').put('docs/disk.txt', 'disk');
      assert.equal(await runtime.app.fs().getText('local://local/docs/engine.txt', { maxBytes: 32 }), 'engine');
      assert.equal(await runtime.app.disk('local').getText('docs/disk.txt', { maxBytes: 32 }), 'disk');
      return { ok: true, engine: 'explicit URI and full low-level surface', disk: 'concise framework path facade' };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
