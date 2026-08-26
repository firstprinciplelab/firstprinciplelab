'use strict';

import { mkdir, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export async function atomicWriteFile(target, data, options = {}) {
  const absolute = path.resolve(target);
  await mkdir(path.dirname(absolute), { recursive: true, mode: options.dirMode || 0o700 });
  const suffix = options.suffix || `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const temporary = `${absolute}.${suffix}.tmp`;
  let handle;
  try {
    handle = await open(temporary, 'wx', options.mode || 0o600);
    await handle.writeFile(data);
    if (options.fsync !== false) await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporary, absolute);
    if (options.fsyncDir !== false) {
      const directory = await open(path.dirname(absolute), 'r').catch(() => null);
      if (directory) {
        try { await directory.sync(); } finally { await directory.close(); }
      }
    }
    return absolute;
  } catch (error) {
    try { await handle?.close(); } catch {}
    try { await unlink(temporary); } catch {}
    throw error;
  }
}

export default atomicWriteFile;
