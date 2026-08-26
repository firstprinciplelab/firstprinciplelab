import assert from 'node:assert/strict';
import { createRNFS, parseURI } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const local = parseURI('local://local/docs/a.txt');
  assert.equal(local.scheme, 'local');
  assert.equal(local.mount, 'local');
  assert.equal(local.path, '/docs/a.txt');
  assert.equal(parseURI('memory://memory/nested/a.json').path, '/nested/a.json');
  for (const invalid of [
    'local://local/../escape',
    'local://local/%2e%2e/escape',
    'local://local/%252e%252e/escape',
    'local://local/%00bad',
    `local://local/control-${String.fromCharCode(1)}`,
  ]) assert.throws(() => parseURI(invalid), /RNFS|URI|traversal|null|control|path/i);

  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ compatibility: { profile: 'strict' }, audit: { enabled: false }, mounts: {
      local: { driver: 'local', scheme: 'local', root },
      memory: { driver: 'memory', scheme: 'memory' },
    } });
    try {
      await assert.rejects(fs.stat('local://missing/a.txt'), (error) => error.code === 'RNFS_MOUNT_UNKNOWN');
      await assert.rejects(fs.write('memory://local/a.txt', 'x'), (error) => error.code === 'RNFS_SCHEME_MOUNT_MISMATCH');
      return { ok: true, strictScheme: true };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
