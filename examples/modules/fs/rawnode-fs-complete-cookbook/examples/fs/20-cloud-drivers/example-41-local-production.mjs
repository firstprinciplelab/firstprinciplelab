import assert from 'node:assert/strict';
import path from 'node:path';
import { chmod, lstat, readdir, symlink, writeFile } from 'node:fs/promises';
import { createRNFS } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({
      compatibility: { profile: 'production' },
      audit: { enabled: false },
      mounts: { local: { driver: 'local', root, fsync: true, followSymlinks: false, mode: 0o640, dirMode: 0o750 } },
    });
    try {
      const first = await fs.write('local://local/docs/report.txt', 'v1');
      assert.equal(first.atomic, true);
      assert.equal(first.durability, 'file+directory-fsync');
      const replaced = await fs.write('local://local/docs/report.txt', 'v2', { overwrite: true });
      assert.equal(replaced.atomic, true);
      assert.equal(await fs.getText('local://local/docs/report.txt', { maxBytes: 16 }), 'v2');
      const diskStat = await lstat(path.join(root, 'docs/report.txt'));
      if (process.platform !== 'win32') assert.equal(diskStat.mode & 0o777, 0o640);

      await assert.rejects(fs.read('local://local/../escape.txt'), /traversal|invalid/i);
      await assert.rejects(fs.remove('local://local/', { recursive: true }), (error) => error.code === 'RNFS_BAD_REQUEST');

      const outside = path.join(path.dirname(root), `${path.basename(root)}-outside.txt`);
      await writeFile(outside, 'outside');
      let symlinkTest = 'supported';
      try {
        await symlink(outside, path.join(root, 'escape-link'));
        await assert.rejects(fs.read('local://local/escape-link'), (error) => error.code === 'RNFS_LOCAL_SYMLINK_DENIED');
      } catch (error) {
        if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) symlinkTest = 'unsupported-on-host';
        else throw error;
      }

      const leftovers = (await readdir(path.join(root, 'docs'))).filter((name) => name.startsWith('.rnfs.') && name.endsWith('.tmp'));
      assert.deepEqual(leftovers, []);
      return {
        ok: true,
        atomicTemporaryWrite: true,
        replacement: true,
        durability: replaced.durability,
        mode: process.platform === 'win32' ? 'platform-defined' : '0640',
        symlinkTest,
        crashCleanup: 'temporary files are removed on caught write failure; orphan cleanup after process crash is an operational scan',
        windows: 'rename and directory-fsync semantics depend on the filesystem; ACLs may supersede POSIX mode bits',
      };
    } finally {
      await fs.close();
    }
  }, 'rnfs-local-production-');
}

await runMain(import.meta.url, run);
