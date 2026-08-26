'use strict';

import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';

async function syncDirectory(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Directory syncing is not available on every supported platform.
  } finally {
    await handle?.close().catch(() => {});
  }
}

export class JsonCache {
  constructor(file, defaults = {}) {
    this.file = file;
    this.defaults = defaults;
    this.value = null;
    this.dirty = false;
  }

  async load() {
    if (this.value) return this.value;
    try { this.value = { ...this.defaults, ...JSON.parse(await readFile(this.file, 'utf8')) }; }
    catch { this.value = { ...this.defaults }; }
    return this.value;
  }

  async get(key, fallback = undefined) { const value = await this.load(); return value[key] === undefined ? fallback : value[key]; }
  async set(key, item) { const value = await this.load(); value[key] = item; this.dirty = true; return item; }
  async delete(key) { const value = await this.load(); const deleted = delete value[key]; this.dirty ||= deleted; return deleted; }

  async save() {
    if (!this.dirty || !this.value) return false;
    const directory = path.dirname(this.file);
    await mkdir(directory, { recursive: true });
    const temporary = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
    let handle;
    try {
      handle = await open(temporary, 'w', 0o600);
      await handle.writeFile(`${JSON.stringify(this.value, null, 2)}\n`, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await rename(temporary, this.file);
      await syncDirectory(directory);
      this.dirty = false;
      return true;
    } catch (error) {
      await handle?.close().catch(() => {});
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }
}
