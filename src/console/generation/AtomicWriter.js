'use strict';

import path from 'node:path';
import { chmod, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PathPolicy } from './PathPolicy.js';

function nonce() { return `${process.pid}.${Date.now()}.${randomBytes(6).toString('hex')}`; }

/** Same-directory temporary writes with optional fsync and rollback-safe replace. */
export class AtomicWriter {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.policy = options.policy || new PathPolicy(this.root, options.pathPolicy);
    this.fsync = options.fsync === true;
    this.mode = options.mode ?? 0o644;
  }

  async write(target, data, options = {}) {
    const absolute = await this.policy.assertNoSymlinkEscape(target);
    await mkdir(path.dirname(absolute), { recursive: true, mode: 0o755 });
    const temporary = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${nonce()}.tmp`);
    const backup = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${nonce()}.bak`);
    const mode = options.mode ?? this.mode;
    let handle = null;
    let movedExisting = false;

    try {
      handle = await open(temporary, 'wx', mode);
      await handle.writeFile(data, options.encoding ? { encoding: options.encoding } : undefined);
      if (options.fsync ?? this.fsync) await handle.sync();
      await handle.close();
      handle = null;

      const exists = await fileExists(absolute);
      if (exists && options.overwrite === false) {
        const error = new Error(`File already exists: ${absolute}`);
        error.code = 'EEXIST';
        throw error;
      }

      if (exists) {
        await rename(absolute, backup);
        movedExisting = true;
      }
      try {
        await rename(temporary, absolute);
      } catch (error) {
        if (movedExisting) await rename(backup, absolute).catch(() => {});
        throw error;
      }
      if (movedExisting) await rm(backup, { force: true });
      if (mode != null) await chmod(absolute, mode).catch(() => {});
      return { path: absolute, bytes: Buffer.byteLength(typeof data === 'string' ? data : Buffer.from(data)), replaced: exists };
    } finally {
      await handle?.close?.().catch(() => {});
      await rm(temporary, { force: true }).catch(() => {});
      if (movedExisting && await fileExists(backup) && !await fileExists(absolute)) {
        await rename(backup, absolute).catch(() => {});
      }
      await rm(backup, { force: true }).catch(() => {});
    }
  }
}

async function fileExists(file) {
  try { return (await stat(file)).isFile() || true; }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

export async function atomicWriteFile(target, data, options = {}) {
  const writer = options.writer || new AtomicWriter({
    root: options.root || process.cwd(),
    policy: options.policy,
    fsync: options.fsync,
    mode: options.mode,
    pathPolicy: options.pathPolicy,
  });
  return await writer.write(target, data, options);
}

export default AtomicWriter;
