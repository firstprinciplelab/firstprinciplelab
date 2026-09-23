'use strict';

import path from 'node:path';
import { constants, createReadStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import {
  access, copyFile, link, lstat, mkdir, open, realpath, readdir,
  statfs, unlink,
} from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import FileStore from './FileStore.js';
import HashingFileSink from './HashingFileSink.js';
import { FileConflictError, FileNotFoundError, FilePersistenceError } from '../Errors/FileErrors.js';

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
function safeKey(value) {
  const key = String(value || '').replaceAll('\\', '/');
  if (!key || key.startsWith('/') || key.includes('\0') || key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new FilePersistenceError('Unsafe file storage key.');
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(key)) {
    throw new FilePersistenceError('File storage key contains unsupported characters.');
  }
  return key;
}
async function exists(file) { try { await access(file); return true; } catch { return false; } }

export class FilesystemFileStore extends FileStore {
  constructor(options = {}) {
    super();
    this.root = path.resolve(options.root || 'storage/files');
    this.quarantineRoot = path.resolve(options.quarantineRoot || 'storage/file-quarantine');
    this.fileMode = options.fileMode ?? 0o600;
    this.directoryMode = options.directoryMode ?? 0o700;
    this.fsync = options.fsync === true;
    this.readyPromise = null;
  }

  async ready() {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        await mkdir(this.root, { recursive: true, mode: this.directoryMode });
        await mkdir(this.quarantineRoot, { recursive: true, mode: this.directoryMode });
        this.root = await realpath(this.root);
        this.quarantineRoot = await realpath(this.quarantineRoot);
      })();
    }
    return this.readyPromise;
  }

  async resolve(root, key, createParent = false) {
    await this.ready();
    const normalized = safeKey(key);
    const target = path.resolve(root, normalized);
    if (!inside(root, target)) throw new FilePersistenceError('File storage path escaped its root.');
    if (createParent) {
      await mkdir(path.dirname(target), { recursive: true, mode: this.directoryMode });
      const parent = await realpath(path.dirname(target));
      if (!inside(root, parent)) throw new FilePersistenceError('File storage parent escaped its root.');
    }
    return target;
  }

  async beginQuarantineWrite(versionId) {
    const key = `uploads/${String(versionId)}/${randomUUID()}.part`;
    const filePath = await this.resolve(this.quarantineRoot, key, true);
    const stream = new HashingFileSink(filePath, { mode: this.fileMode });
    return Object.freeze({ key, stream, tempPath: filePath, result: () => stream.result() });
  }
  async commitQuarantine(handle) {
    const result = handle.result();
    if (this.fsync) {
      const descriptor = await open(result.path, 'r');
      try { await descriptor.sync(); } finally { await descriptor.close(); }
    }
    return Object.freeze({
      bytes: result.bytes,
      sha256: result.sha256,
      quarantineKey: handle.key,
    });
  }
  async openQuarantineRead(key) {
    const filePath = await this.resolve(this.quarantineRoot, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) {
      throw new FileNotFoundError('Quarantined file bytes were not found.');
    }
    return createReadStream(filePath, { flags: 'r' });
  }
  async promote(quarantineKey, storageKey) {
    const source = await this.resolve(this.quarantineRoot, quarantineKey);
    const target = await this.resolve(this.root, storageKey, true);
    if (await exists(target)) throw new FileConflictError('File storage key already exists.');
    try {
      await link(source, target);
      await unlink(source);
    } catch (error) {
      if (error?.code === 'EXDEV' || error?.code === 'EPERM') {
        await copyFile(source, target, constants.COPYFILE_EXCL);
        await unlink(source);
      } else throw error;
    }
    return storageKey;
  }
  async openRead(key) {
    const filePath = await this.resolve(this.root, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) throw new FileNotFoundError();
    return createReadStream(filePath, { flags: 'r' });
  }
  async stat(key) { return this.statAt(this.root, key); }
  async statQuarantine(key) { return this.statAt(this.quarantineRoot, key); }
  async statAt(root, key) {
    const filePath = await this.resolve(root, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) throw new FileNotFoundError();
    return Object.freeze({
      key: String(key), bytes: information.size,
      createdAt: information.birthtime.toISOString(),
      modifiedAt: information.mtime.toISOString(),
    });
  }
  async delete(key) { return this.deleteAt(this.root, key); }
  async deleteQuarantine(key) { return this.deleteAt(this.quarantineRoot, key); }
  async deleteAt(root, key) {
    const filePath = await this.resolve(root, key);
    try { await unlink(filePath); return true; }
    catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  }

  async listAt(root, prefix = '', options = {}) {
    await this.ready();
    const limit = Math.max(1, Number(options.limit || 100_000));
    const output = [];
    const stack = [{ directory: root, relative: '' }];
    while (stack.length && output.length < limit) {
      const current = stack.pop();
      const entries = await readdir(current.directory, { withFileTypes: true });
      entries.sort((a, b) => b.name.localeCompare(a.name));
      for (const entry of entries) {
        if (output.length >= limit) break;
        const relative = current.relative ? `${current.relative}/${entry.name}` : entry.name;
        const absolute = path.join(current.directory, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) stack.push({ directory: absolute, relative });
        else if (entry.isFile() && relative.startsWith(prefix)) output.push(relative);
      }
    }
    return output.sort();
  }
  listKeys(prefix = '', options = {}) { return this.listAt(this.root, prefix, options); }
  listQuarantineKeys(prefix = '', options = {}) {
    return this.listAt(this.quarantineRoot, prefix, options);
  }

  async capacity() {
    await this.ready();
    const information = await statfs(this.root);
    const blockSize = Number(information.bsize || information.frsize || 0);
    const totalBytes = Number(information.blocks || 0) * blockSize;
    const freeBytes = Number(information.bavail ?? information.bfree ?? 0) * blockSize;
    return Object.freeze({
      available: true, driver: 'filesystem', root: this.root,
      totalBytes, freeBytes, usedBytes: Math.max(0, totalBytes - freeBytes),
    });
  }

  async probe() {
    const handle = await this.beginQuarantineWrite(`probe-${process.pid}`);
    try {
      handle.stream.end(Buffer.from('fpl-file-store-probe'));
      await finished(handle.stream);
      const committed = await this.commitQuarantine(handle);
      const information = await this.statQuarantine(committed.quarantineKey);
      if (information.bytes !== committed.bytes) {
        throw new FilePersistenceError('Storage probe byte count mismatch.');
      }
      return Object.freeze({
        available: true, writable: true, readable: true, driver: 'filesystem',
        root: this.root, quarantineRoot: this.quarantineRoot,
      });
    } finally {
      await this.deleteQuarantine(handle.key).catch(() => {});
    }
  }
}

export default FilesystemFileStore;
