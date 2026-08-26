'use strict';

import path from 'node:path';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { ensureWithin } from '../internal/paths.mjs';

async function syncDirectory(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Some platforms/filesystems do not allow fsync on directories.
  } finally {
    await handle?.close().catch(() => {});
  }
}

export class ArtifactWriter {
  constructor(root) { this.root = path.resolve(root); }

  resolve(name) { return ensureWithin(this.root, path.join(this.root, name)); }

  async write(name, content, options = {}) {
    const file = this.resolve(name);
    const directory = path.dirname(file);
    await mkdir(directory, { recursive: true });
    const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
    let handle;
    try {
      handle = await open(temporary, 'w', options.mode || 0o600);
      await handle.writeFile(content, { encoding: options.encoding || 'utf8' });
      await handle.sync();
      await handle.close();
      handle = null;
      await rename(temporary, file);
      await syncDirectory(directory);
      return file;
    } catch (error) {
      await handle?.close().catch(() => {});
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }
}
