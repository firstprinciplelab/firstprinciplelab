import assert from 'node:assert/strict';
import { FileSystem, Files, Storage } from '#fs';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', failFast: true, audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { local: { driver: 'local', root } } });
    try {
      const engines = ['fs', 'rnfs', 'RNFS', 'filesystem', 'FileSystem'].map((key) => runtime.app.resolve(key));
      const managers = ['storage', 'storage.manager', 'Storage', 'files', 'Files'].map((key) => runtime.app.resolve(key));
      assert.ok(engines.every((value) => value === engines[0]));
      assert.ok(managers.every((value) => value === managers[0]));
      assert.equal(runtime.app.fs(), engines[0]);
      assert.equal(runtime.app.storage(), managers[0]);
      assert.equal(Storage.engine(), engines[0]);
      assert.equal(Files.engine(), engines[0]);
      assert.equal(FileSystem, FileSystem);
      const health = await runtime.provider.health({ probe: false });
      assert.equal(health.ready, true);
      return { ok: true, engineAliases: 5, managerAliases: 5, health: health.status };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
